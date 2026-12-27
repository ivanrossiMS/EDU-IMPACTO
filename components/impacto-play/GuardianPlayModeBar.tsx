'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Eye, Gamepad2, Loader2, Sparkles, Users } from 'lucide-react'
import { toast } from 'sonner'
import { useApp } from '@/lib/context'
import {
  GUARDIAN_MODE_CHANGE_EVENT,
  fetchGuardianPlayMode,
  resolveClientPlayFamilyContext,
  setGuardianPlayMode,
  type GuardianModeChangeDetail,
  type GuardianModeStatus,
} from '@/lib/impacto-play/guardianModeClient'
import { UserAvatar } from '@/components/UserAvatar'
import { playSfx } from '@/lib/impacto-play/soundEffects'

export function GuardianPlayModeBar() {
  const { currentUser } = useApp()
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const reducedMotion = useReducedMotion()

  const playCtx = resolveClientPlayFamilyContext(currentUser, searchParams)
  const isResponsible = playCtx.isResponsible

  const requestedAlunoId = searchParams?.get('alunoId') || playCtx.activeAlunoId || ''

  const [status, setStatus] = useState<GuardianModeStatus | null>(null)
  const [switching, setSwitching] = useState(false)

  const syncStatus = useCallback(async () => {
    if (!isResponsible) {
      setStatus(null)
      return
    }
    const next = await fetchGuardianPlayMode(requestedAlunoId || undefined, {
      mirrorMode: playCtx.mirrorMode,
      espelharResponsavelId: playCtx.mirrorResponsavelId,
    }).catch(() => null)
    if (next) setStatus(next)
  }, [isResponsible, requestedAlunoId, playCtx.mirrorMode, playCtx.mirrorResponsavelId])

  useEffect(() => {
    void syncStatus()
  }, [syncStatus])

  useEffect(() => {
    if (!isResponsible || typeof window === 'undefined') return
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<GuardianModeChangeDetail>).detail
      setStatus(prev =>
        prev
          ? {
              ...prev,
              isGuardianPlayMode: Boolean(detail?.enabled),
              isGuardianReadOnly: !detail?.enabled,
              activeAlunoId: detail?.alunoId || prev.activeAlunoId,
            }
          : prev
      )
      void syncStatus()
    }
    window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, handler)
    return () => window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, handler)
  }, [isResponsible, syncStatus])

  if (!isResponsible || !status || !status.isGuardianUser || !status.guardianAccessEnabled) {
    return null
  }

  const isHomePage = pathname === '/impacto-play'
  // On the main /impacto-play page in read-only mode, the Hero Launch Dock already handles the CTA cleanly.
  if (!status.isGuardianPlayMode && isHomePage) {
    return null
  }

  const activeStudent =
    status.linkedStudents.find(s => s.id === (requestedAlunoId || status.activeAlunoId)) ||
    status.linkedStudents[0]
  const activeStudentId = activeStudent?.id || requestedAlunoId || status.activeAlunoId
  const activeStudentName = activeStudent?.nome || status.displayName || 'Estudante'
  const firstName = activeStudentName.split(' ')[0]

  const handleToggle = async (enable: boolean) => {
    if (switching) return
    setSwitching(true)
    try {
      await setGuardianPlayMode({
        enabled: enable,
        alunoId: activeStudentId,
        espelharResponsavelId: playCtx.mirrorResponsavelId || undefined,
      })
      if (enable) {
        playSfx.power()
        toast.success(`Visão de aluno ativada! Agora você está jogando com ${firstName}.`)
      } else {
        playSfx.click()
        toast.info('Visão Família restaurada.')
      }
      router.refresh()
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível alternar o modo.')
    } finally {
      setSwitching(false)
    }
  }

  const handleStudentSwitch = async (nextId: string) => {
    if (!nextId || switching) return
    setSwitching(true)
    try {
      if (status.isGuardianPlayMode) {
        await setGuardianPlayMode({
          enabled: true,
          alunoId: nextId,
          espelharResponsavelId: playCtx.mirrorResponsavelId || undefined,
        })
      }
      playSfx.click()
      const params = new URLSearchParams(searchParams?.toString() || '')
      params.set('alunoId', nextId)
      router.push(`${pathname}?${params.toString()}`)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao trocar estudante.')
    } finally {
      setSwitching(false)
    }
  }

  if (status.isGuardianPlayMode) {
    return (
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        role="region"
        aria-label="Controle de jogo com o aluno"
        className="mb-4 sm:mb-6 rounded-2xl border border-emerald-400/40 bg-gradient-to-r from-emerald-500/14 via-violet-500/14 to-cyan-500/14 px-3.5 py-2.5 sm:px-5 sm:py-3 shadow-[0_14px_34px_-18px_rgba(16,185,129,0.55)] backdrop-blur-xl"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative shrink-0">
              <UserAvatar
                userId={activeStudentId}
                name={activeStudentName}
                fotoUrl={activeStudent?.foto || undefined}
                size={36}
                style={{ borderRadius: 12 }}
              />
              <span
                aria-hidden="true"
                className="play-arena-beacon absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 text-emerald-400 ring-2 ring-[#070b1a]"
              />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[10px] font-black uppercase tracking-wider">
                  <Gamepad2 size={11} aria-hidden="true" />
                  Jogando com {firstName}
                </span>
                <span className="text-[11px] font-semibold text-slate-300 hidden md:inline">
                  Visão do aluno ativa • Todos os jogos, salas e loja liberados
                </span>
              </div>
              <p className="text-xs font-bold text-white truncate mt-0.5">{activeStudentName}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {status.linkedStudents.length > 1 && (
              <select
                aria-label="Selecionar estudante para jogar junto"
                value={activeStudentId}
                disabled={switching}
                onChange={e => handleStudentSwitch(e.target.value)}
                className="rounded-xl px-3 py-2 text-xs font-bold text-white bg-slate-950/85 border border-white/15 cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400"
              >
                {status.linkedStudents.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.nome}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              disabled={switching}
              onClick={() => handleToggle(false)}
              className="min-h-[38px] px-3.5 py-2 rounded-xl bg-slate-950/85 hover:bg-slate-900 border border-white/20 hover:border-cyan-400/50 text-slate-100 hover:text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2"
            >
              {switching ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <Eye size={14} className="text-cyan-300" aria-hidden="true" />
              )}
              <span>Voltar à Visão Família</span>
            </button>
          </div>
        </div>
      </motion.div>
    )
  }

  // Compact banner shown on subpages when the guardian is still in read-only Visão Família
  return (
    <div
      role="region"
      aria-label="Acompanhamento familiar com opção de jogar com o aluno"
      className="mb-4 sm:mb-6 rounded-2xl border border-cyan-400/30 bg-gradient-to-r from-cyan-500/12 via-slate-900/90 to-violet-500/14 px-3.5 py-2.5 sm:px-5 sm:py-3 backdrop-blur-xl"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-cyan-500/20 border border-cyan-400/35 text-cyan-300 flex items-center justify-center shrink-0">
            <Users size={15} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-black text-white truncate">
              Visão Família • Acompanhando {firstName}
            </div>
            <p className="text-[11px] text-slate-300 truncate">
              Ative a visão do aluno para jogar partidas, entrar em salas ao vivo e personalizar juntos.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={switching}
          onClick={() => handleToggle(true)}
          className="play-power-sheen min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-500 hover:brightness-110 text-white text-xs font-black inline-flex items-center justify-center gap-2 shadow-lg shadow-violet-900/40 transition-all cursor-pointer disabled:opacity-60 active:scale-[0.98] shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2"
        >
          {switching ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <Gamepad2 size={15} aria-hidden="true" />
          )}
          <span>Jogar com o aluno</span>
          <Sparkles size={13} className="text-amber-200" aria-hidden="true" />
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

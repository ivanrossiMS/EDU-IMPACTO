'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Eye, Gamepad2, Loader2, Sparkles, Users } from 'lucide-react'
import { toast } from 'sonner'
import { useApp } from '@/lib/context'
import {
  GUARDIAN_MODE_CHANGE_EVENT,
  buildPlayRouteWithContext,
  fetchGuardianPlayMode,
  isStudentOnlyPlayRoute,
  resolveClientPlayFamilyContext,
  setGuardianPlayMode,
  writePlayFamilyContextCookie,
  type GuardianModeChangeDetail,
  type GuardianModeStatus,
} from '@/lib/impacto-play/guardianModeClient'
import { UserAvatar } from '@/components/UserAvatar'
import { PlaySelect, type PlaySelectOption } from '@/components/impacto-play/PlayFormControls'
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
  const syncSeqRef = useRef(0)

  const syncStatus = useCallback(async () => {
    const seq = ++syncSeqRef.current
    if (!isResponsible) {
      setStatus(null)
      return
    }
    const next = await fetchGuardianPlayMode(requestedAlunoId || undefined, {
      mirrorMode: playCtx.mirrorMode,
      espelharResponsavelId: playCtx.mirrorResponsavelId,
    }).catch(() => null)
    if (seq !== syncSeqRef.current) return
    if (next) setStatus(next)
  }, [isResponsible, requestedAlunoId, playCtx.mirrorMode, playCtx.mirrorResponsavelId])

  useEffect(() => {
    void syncStatus()
  }, [syncStatus])

  useEffect(() => {
    if (!isResponsible || typeof window === 'undefined') return
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<GuardianModeChangeDetail>).detail
      syncSeqRef.current += 1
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

  const studentOptions: PlaySelectOption[] = useMemo(
    () =>
      (status?.linkedStudents || []).map(s => ({
        value: s.id,
        label: s.nome,
        description: s.turma || s.serie || undefined,
      })),
    [status?.linkedStudents]
  )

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
        router.refresh()
      } else {
        playSfx.click()
        toast.info('Visão Família restaurada.')
        if (isStudentOnlyPlayRoute(pathname)) {
          router.replace(
            buildPlayRouteWithContext('/impacto-play', {
              alunoId: activeStudentId,
              mirrorMode: playCtx.mirrorMode,
              espelharResponsavelId: playCtx.mirrorResponsavelId,
            })
          )
        } else {
          router.refresh()
        }
      }
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível alternar o modo.')
    } finally {
      setSwitching(false)
    }
  }

  const handleStudentSwitch = async (nextId: string) => {
    if (!nextId || nextId === activeStudentId || switching) return
    setSwitching(true)
    try {
      writePlayFamilyContextCookie(nextId)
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
    const hasMultipleStudents = status.linkedStudents.length > 1

    return (
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        role="region"
        aria-label="Controle de jogo com o aluno"
        className="mb-3 sm:mb-4 rounded-xl sm:rounded-2xl border border-white/10 bg-slate-900/70 px-2.5 py-2 sm:px-3.5 sm:py-2 shadow-[0_8px_24px_-16px_rgba(0,0,0,0.75)] backdrop-blur-md"
      >
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="relative shrink-0">
              <UserAvatar
                userId={activeStudentId}
                name={activeStudentName}
                fotoUrl={activeStudent?.foto || undefined}
                size={30}
                style={{ borderRadius: 10 }}
              />
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-slate-900"
              />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold text-emerald-300/90 leading-none mb-0.5">
                <Gamepad2 size={10} className="shrink-0" aria-hidden="true" />
                <span className="truncate">
                  Modo Aluno
                  <span className="hidden md:inline text-slate-400 font-medium">
                    {' '}• Jogando com {firstName}
                  </span>
                </span>
              </div>

              {hasMultipleStudents ? (
                <PlaySelect
                  ariaLabel="Selecionar estudante para jogar junto"
                  size="xs"
                  value={activeStudentId}
                  disabled={switching}
                  onValueChange={val => void handleStudentSwitch(val)}
                  options={studentOptions}
                  className="h-7 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-xs max-w-[210px] sm:max-w-[260px]"
                />
              ) : (
                <p className="text-xs sm:text-[13px] font-bold text-white truncate leading-tight">
                  {activeStudentName}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={switching}
            onClick={() => void handleToggle(false)}
            title="Voltar à Visão Família"
            className="min-h-[34px] px-2.5 sm:px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 hover:border-cyan-400/35 text-slate-200 hover:text-white text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 active:scale-[0.98] shrink-0 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2"
          >
            {switching ? (
              <Loader2 size={13} className="animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Eye size={13} className="text-cyan-300 shrink-0" aria-hidden="true" />
            )}
            <span className="sm:hidden">Visão Família</span>
            <span className="hidden sm:inline">Voltar à Visão Família</span>
          </button>
        </div>
      </motion.div>
    )
  }

  // Compact banner shown on subpages when the guardian is still in read-only Visão Família
  return (
    <div
      role="region"
      aria-label="Acompanhamento familiar com opção de jogar com o aluno"
      className="mb-3 sm:mb-4 rounded-xl sm:rounded-2xl border border-cyan-400/25 bg-slate-900/75 px-3 py-2 sm:px-4 sm:py-2.5 backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 flex items-center justify-center shrink-0">
            <Users size={14} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">
              Visão Família • {firstName}
            </div>
            <p className="hidden sm:block text-[11px] text-slate-400 truncate">
              Ative a visão do aluno para jogar partidas, entrar em salas ao vivo e personalizar juntos.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={switching}
          onClick={() => void handleToggle(true)}
          className="play-power-sheen min-h-[34px] sm:min-h-[36px] px-3 sm:px-3.5 py-1.5 rounded-lg sm:rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-500 hover:brightness-110 text-white text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-md shadow-violet-900/35 transition-all cursor-pointer disabled:opacity-60 active:scale-[0.98] shrink-0 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2"
        >
          {switching ? (
            <Loader2 size={13} className="animate-spin" aria-hidden="true" />
          ) : (
            <Gamepad2 size={14} aria-hidden="true" />
          )}
          <span className="sm:hidden">Jogar junto</span>
          <span className="hidden sm:inline">Jogar com o aluno</span>
          <Sparkles size={12} className="hidden sm:inline text-amber-200" aria-hidden="true" />
          <ArrowRight size={13} className="hidden sm:inline" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

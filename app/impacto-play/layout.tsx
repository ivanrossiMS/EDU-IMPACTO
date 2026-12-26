'use client'

import React, { Suspense, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useApp } from '@/lib/context'
import { DataProvider, useGlobalData } from '@/lib/dataContext'
import { isFamilyOrStudent, getAgendaDigitalDestination } from '@/lib/auth/moduleRouting'
import { SidebarImpactoPlay } from '@/components/impacto-play/SidebarImpactoPlay'
import { GuardianPlayModeBar } from '@/components/impacto-play/GuardianPlayModeBar'
import './play.css'

export default function ImpactoPlayLayout({ children }: { children: React.ReactNode }) {
  const { hydrated, currentUser } = useApp()
  const pathname = usePathname()

  if (!hydrated) {
    return (
      <div data-theme="dark" className="play-root flex items-center justify-center min-h-screen">
        <div className="w-10 h-10 rounded-full border-4 border-violet-500/30 border-t-violet-400 animate-spin" />
      </div>
    )
  }

  // Telas imersivas de partida ativa ocultam a sidebar para foco total
  const isImmersiveMatch =
    pathname?.startsWith('/impacto-play/solo') ||
    /^\/impacto-play\/arena\/[^/]+$/.test(pathname || '') ||
    /^\/impacto-play\/duelos\/[^/]+$/.test(pathname || '')

  // Família/Aluno não usa dados globais do ERP (evita chamadas 403 e contensão na rede)
  const shouldLoadErpData = Boolean(currentUser) && !isFamilyOrStudent(currentUser)

  return (
    <DataProvider enabled={shouldLoadErpData}>
      <ImpactoPlayLayoutInner hideSidebar={Boolean(isImmersiveMatch)}>
        {children}
      </ImpactoPlayLayoutInner>
    </DataProvider>
  )
}

function ImpactoPlayLayoutInner({
  children,
  hideSidebar,
}: {
  children: React.ReactNode
  hideSidebar: boolean
}) {
  const { currentUser, hydrated, setLoadingPath } = useApp()
  const { perfis, perfisLoading } = useGlobalData()
  const router = useRouter()
  const pathname = usePathname()
  const [accessState, setAccessState] = useState<'checking' | 'allowed' | 'denied'>('checking')

  useEffect(() => {
    setLoadingPath(null)
  }, [pathname, setLoadingPath])

  useEffect(() => {
    if (!hydrated) return

    const emergencyTimer = setTimeout(() => {
      setAccessState(prev => (prev === 'checking' ? 'allowed' : prev))
    }, 1500)

    if (!currentUser) {
      return () => clearTimeout(emergencyTimer)
    }

    if (isFamilyOrStudent(currentUser)) {
      setAccessState('allowed')
      clearTimeout(emergencyTimer)
      return
    }

    if (perfisLoading) return

    const userPerfilObj = (perfis || []).find(p => p.nome === currentUser.perfil)
    const isBlocked = userPerfilObj?.bloqueadoImpactoPlay === true
    setAccessState(isBlocked ? 'denied' : 'allowed')
    clearTimeout(emergencyTimer)
    return () => clearTimeout(emergencyTimer)
  }, [hydrated, currentUser, perfis, perfisLoading])

  const isStaffUser = Boolean(currentUser) && !isFamilyOrStudent(currentUser)
  const isStaffPlayerRoute =
    isStaffUser &&
    Boolean(
      pathname &&
        ['/impacto-play/solo', '/impacto-play/duelos', '/impacto-play/avatar', '/impacto-play/missoes'].some(
          p => pathname === p || pathname.startsWith(p + '/')
        )
    )

  useEffect(() => {
    if (accessState === 'allowed' && isStaffPlayerRoute) {
      router.replace('/impacto-play')
    }
  }, [accessState, isStaffPlayerRoute, router])

  if (accessState === 'checking' || isStaffPlayerRoute) {
    return (
      <div data-theme="dark" className="play-root flex items-center justify-center min-h-screen">
        <div className="w-10 h-10 rounded-full border-4 border-violet-500/30 border-t-violet-400 animate-spin" />
      </div>
    )
  }

  if (accessState === 'denied') {
    const isFam = isFamilyOrStudent(currentUser)
    return (
      <div data-theme="dark" className="play-root flex flex-col items-center justify-center min-h-screen p-6 text-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-3xl">
          🎮
        </div>
        <h1 className="text-2xl font-black text-white play-display">Acesso Restrito ao Impacto Play</h1>
        <p className="text-sm text-slate-400 max-w-md">
          Seu perfil não possui permissão para acessar este módulo no momento.
        </p>
        <button
          onClick={() =>
            router.push(isFam ? getAgendaDigitalDestination(currentUser) : '/login?step=choose_system')
          }
          className="px-6 py-3 rounded-2xl bg-gradient-to-r from-violet-600 to-pink-600 text-white font-bold text-sm cursor-pointer"
        >
          ← Voltar
        </button>
      </div>
    )
  }

  if (hideSidebar) {
    return <div data-theme="dark" className="play-root min-h-screen w-full overflow-x-hidden">{children}</div>
  }

  return (
    <div data-theme="dark" className="play-root flex h-[100dvh] w-full overflow-hidden">
      <Suspense fallback={null}>
        <SidebarImpactoPlay />
      </Suspense>
      <main
        className="flex-1 h-[100dvh] overflow-y-auto overflow-x-hidden no-scrollbar"
        style={{
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 90px)',
          scrollPaddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 90px)',
        }}
      >
        <div className="max-w-7xl mx-auto px-3 py-3.5 sm:p-6 lg:p-8">
          <Suspense fallback={null}>
            <GuardianPlayModeBar />
          </Suspense>
          {children}
        </div>
      </main>
    </div>
  )
}

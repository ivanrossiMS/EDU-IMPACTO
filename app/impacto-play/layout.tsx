'use client'

import React, { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useApp } from '@/lib/context'
import { DataProvider, useGlobalData } from '@/lib/dataContext'
import { isFamilyOrStudent, getAgendaDigitalDestination, resolveUserPerfil } from '@/lib/auth/moduleRouting'
import {
  buildPlayRouteWithContext,
  clearPlayFamilyContextCookie,
  clearPlayFamilyContextOnServer,
  resolveClientPlayFamilyContext,
  writePlayFamilyContextCookie,
  writePlayMirrorCookies,
} from '@/lib/impacto-play/guardianModeClient'
import { SidebarImpactoPlay } from '@/components/impacto-play/SidebarImpactoPlay'
import { GuardianPlayModeBar } from '@/components/impacto-play/GuardianPlayModeBar'
import { MirrorPlayModeBar } from '@/components/impacto-play/MirrorPlayModeBar'
import { LevelUpCinematicOverlay } from '@/components/impacto-play/LevelUpCinematicOverlay'
import { PlayPullToRefresh } from '@/components/impacto-play/PlayPullToRefresh'
import { notifyPlayHudRefresh, triggerPlayPullRefresh } from '@/lib/impacto-play/hudEvents'
import './play.css'

export default function ImpactoPlayLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div data-theme="dark" className="play-root play-immersive-root flex items-center justify-center min-h-[100dvh]">
          <div className="w-10 h-10 rounded-full border-4 border-violet-500/30 border-t-violet-400 animate-spin" />
        </div>
      }
    >
      <ImpactoPlayLayoutRoot>{children}</ImpactoPlayLayoutRoot>
    </Suspense>
  )
}

function ImpactoPlayLayoutRoot({ children }: { children: React.ReactNode }) {
  const { hydrated, currentUser, setCurrentUser } = useApp()
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()

  const origem = searchParams?.get('origem') || ''
  const urlAlunoId = (searchParams?.get('alunoId') || '').trim()
  const urlEspelharAluno = searchParams?.get('espelhar_aluno') === 'true'
  const urlEspelharResp = (searchParams?.get('espelhar_responsavel') || '').trim()
  const isModuleEntry = origem === 'modulo'
  const moduleClearTriggeredRef = useRef(false)
  const authRecoveryAttemptedRef = useRef(false)

  // Clear client cookies synchronously before any child useEffect dispatches /api/impacto-play/* requests
  useLayoutEffect(() => {
    if (!hydrated || !isModuleEntry) return
    clearPlayFamilyContextCookie()
  }, [hydrated, isModuleEntry])

  useEffect(() => {
    if (!hydrated) return

    if (isModuleEntry) {
      clearPlayFamilyContextCookie()

      // Strip ?origem=modulo locally without triggering a blocking Next.js RSC roundtrip
      if (typeof window !== 'undefined') {
        try {
          const nextParams = new URLSearchParams(window.location.search)
          if (nextParams.has('origem')) {
            nextParams.delete('origem')
            const qs = nextParams.toString()
            const cleanUrl = `${pathname || '/impacto-play'}${qs ? `?${qs}` : ''}${window.location.hash || ''}`
            window.history.replaceState(null, '', cleanUrl)
          }
        } catch {
          router.replace(pathname || '/impacto-play')
        }
      }

      if (currentUser && !isFamilyOrStudent(currentUser) && !moduleClearTriggeredRef.current) {
        moduleClearTriggeredRef.current = true
        void clearPlayFamilyContextOnServer()
      }
      return
    }

    moduleClearTriggeredRef.current = false

    if (currentUser && !isFamilyOrStudent(currentUser) && (urlEspelharAluno || urlEspelharResp)) {
      writePlayMirrorCookies({
        mode: urlEspelharAluno ? 'student' : 'guardian',
        alunoId: urlAlunoId || undefined,
        responsavelId: urlEspelharResp || undefined,
      })
      return
    }

    if (
      currentUser &&
      urlAlunoId &&
      (isFamilyOrStudent(currentUser) || Boolean(currentUser.hasDualRole || currentUser.responsavel_id))
    ) {
      writePlayFamilyContextCookie(urlAlunoId)
    }
  }, [hydrated, currentUser, isModuleEntry, urlAlunoId, urlEspelharAluno, urlEspelharResp, pathname, router])

  // Recover session from /api/auth/me or redirect to /login if hydrated without currentUser
  useEffect(() => {
    if (!hydrated) return
    if (currentUser) {
      authRecoveryAttemptedRef.current = false
      return
    }
    if (authRecoveryAttemptedRef.current) return

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    const timeoutId = controller ? setTimeout(() => controller.abort(), 4000) : null
    let cancelled = false

    fetch('/api/auth/me', {
      cache: 'no-store',
      credentials: 'include',
      ...(controller ? { signal: controller.signal } : {}),
    })
      .then(async res => {
        if (cancelled) return
        authRecoveryAttemptedRef.current = true
        if (res.ok) {
          const json = await res.json().catch(() => null)
          if (json?.user?.id) {
            setCurrentUser(json.user)
            return
          }
        }
        if (res.status === 401 || res.status === 403) {
          const loginNext = encodeURIComponent(pathname || '/impacto-play')
          const loginUrl = `/login?next=${loginNext}`
          router.replace(loginUrl)
          setTimeout(() => {
            if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
              window.location.replace(loginUrl)
            }
          }, 1500)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (timeoutId) clearTimeout(timeoutId)
      })

    return () => {
      cancelled = true
      if (timeoutId) clearTimeout(timeoutId)
      controller?.abort()
    }
  }, [hydrated, currentUser, setCurrentUser, pathname, router])

  const [immersiveFromPage, setImmersiveFromPage] = useState(false)

  useEffect(() => {
    setImmersiveFromPage(false)
  }, [pathname])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onImmersive = (e: Event) => {
      const detail = (e as CustomEvent<{ active?: boolean }>).detail
      setImmersiveFromPage(Boolean(detail?.active))
    }
    window.addEventListener('impacto-play:immersive', onImmersive)
    return () => window.removeEventListener('impacto-play:immersive', onImmersive)
  }, [])

  if (!hydrated) {
    return (
      <div data-theme="dark" className="play-root play-immersive-root flex items-center justify-center min-h-[100dvh]">
        <div className="w-10 h-10 rounded-full border-4 border-violet-500/30 border-t-violet-400 animate-spin" />
      </div>
    )
  }

  const isSnakeCanvasMatch = /^\/impacto-play\/snake\/[^/]+$/.test(pathname || '')
  const isGeoGuessMatch =
    /^\/impacto-play\/geo\/[^/]+$/.test(pathname || '') &&
    !String(pathname || '').startsWith('/impacto-play/geo/admin')

  // Telas imersivas de partida ativa ocultam a sidebar para foco total
  const isImmersiveMatch =
    immersiveFromPage ||
    /^\/impacto-play\/arena\/[^/]+$/.test(pathname || '') ||
    /^\/impacto-play\/duelos\/[^/]+$/.test(pathname || '') ||
    isSnakeCanvasMatch ||
    isGeoGuessMatch

  const playCtx = resolveClientPlayFamilyContext(currentUser, searchParams)

  // Família/Aluno (ou colaborador no contexto familiar/espelhar pela Agenda Digital) não usa dados globais do ERP
  const shouldLoadErpData = Boolean(currentUser) && !playCtx.isFamily

  return (
    <DataProvider enabled={shouldLoadErpData}>
      <ImpactoPlayLayoutInner
        hideSidebar={Boolean(isImmersiveMatch)}
        isFullBleedCanvas={Boolean(isSnakeCanvasMatch || isGeoGuessMatch)}
        isFamilyContext={playCtx.isFamily}
        activeAlunoId={playCtx.activeAlunoId}
        mirrorMode={playCtx.mirrorMode}
        mirrorResponsavelId={playCtx.mirrorResponsavelId}
      >
        {children}
      </ImpactoPlayLayoutInner>
    </DataProvider>
  )
}

function ImpactoPlayLayoutInner({
  children,
  hideSidebar,
  isFullBleedCanvas,
  isFamilyContext,
  activeAlunoId,
  mirrorMode,
  mirrorResponsavelId,
}: {
  children: React.ReactNode
  hideSidebar: boolean
  isFullBleedCanvas: boolean
  isFamilyContext: boolean
  activeAlunoId: string
  mirrorMode: 'student' | 'guardian' | null
  mirrorResponsavelId: string
}) {
  const { currentUser, hydrated, setLoadingPath } = useApp()
  const { perfis, perfisLoading } = useGlobalData()
  const router = useRouter()
  const pathname = usePathname()
  const [accessState, setAccessState] = useState<'checking' | 'allowed' | 'denied'>('checking')
  const mainScrollRef = useRef<HTMLElement | null>(null)

  const handlePullRefresh = () => {
    triggerPlayPullRefresh()
    notifyPlayHudRefresh()
    router.refresh()
  }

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

    if (isFamilyContext || isFamilyOrStudent(currentUser)) {
      setAccessState('allowed')
      clearTimeout(emergencyTimer)
      return
    }

    if (perfisLoading) return

    const userPerfilObj = resolveUserPerfil(perfis, undefined, currentUser)
    const isBlocked = userPerfilObj?.bloqueadoImpactoPlay === true
    setAccessState(isBlocked ? 'denied' : 'allowed')
    clearTimeout(emergencyTimer)
    return () => clearTimeout(emergencyTimer)
  }, [hydrated, currentUser, isFamilyContext, perfis, perfisLoading])

  const isStaffUser = Boolean(currentUser) && !isFamilyContext
  const isStaffPlayerRoute =
    isStaffUser &&
    Boolean(
      pathname &&
        ['/impacto-play/solo', '/impacto-play/duelos', '/impacto-play/avatar', '/impacto-play/missoes'].some(
          p => pathname === p || pathname.startsWith(p + '/')
        )
    )
  const isFamilyStaffOnlyRoute =
    isFamilyContext &&
    Boolean(
      pathname &&
        ['/impacto-play/professor', '/impacto-play/banco', '/impacto-play/configuracoes', '/impacto-play/geo/admin'].some(
          p => pathname === p || pathname.startsWith(p + '/')
        )
    )

  useEffect(() => {
    if (accessState !== 'allowed') return
    if (isStaffPlayerRoute) {
      router.replace('/impacto-play')
      const fallback = setTimeout(() => {
        if (typeof window !== 'undefined' && window.location.pathname !== '/impacto-play') {
          window.location.replace('/impacto-play')
        }
      }, 2000)
      return () => clearTimeout(fallback)
    }
    if (isFamilyStaffOnlyRoute) {
      const target = buildPlayRouteWithContext('/impacto-play', {
        alunoId: activeAlunoId,
        mirrorMode,
        espelharResponsavelId: mirrorResponsavelId,
      })
      router.replace(target)
      const fallback = setTimeout(() => {
        if (typeof window !== 'undefined' && window.location.pathname !== '/impacto-play') {
          window.location.replace(target)
        }
      }, 2000)
      return () => clearTimeout(fallback)
    }
  }, [accessState, isStaffPlayerRoute, isFamilyStaffOnlyRoute, activeAlunoId, mirrorMode, mirrorResponsavelId, router])

  if (accessState === 'checking' || isStaffPlayerRoute || isFamilyStaffOnlyRoute) {
    return (
      <div data-theme="dark" className="play-root play-immersive-root flex items-center justify-center min-h-[100dvh]">
        <div className="w-10 h-10 rounded-full border-4 border-violet-500/30 border-t-violet-400 animate-spin" />
      </div>
    )
  }

  if (accessState === 'denied') {
    const isFam = isFamilyContext || isFamilyOrStudent(currentUser)
    return (
      <div data-theme="dark" className="play-root play-immersive-root flex flex-col items-center justify-center min-h-[100dvh] p-6 text-center gap-4">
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

  return (
    <div
      data-theme="dark"
      className={
        isFullBleedCanvas
          ? 'play-root h-[100dvh] w-full overflow-hidden'
          : hideSidebar
            ? 'play-root play-immersive-root min-h-[100dvh] w-full overflow-x-hidden'
            : 'play-root flex h-[100dvh] w-full overflow-hidden'
      }
    >
      {!hideSidebar && (
        <Suspense fallback={null}>
          <SidebarImpactoPlay />
        </Suspense>
      )}
      {hideSidebar && (
        <div
          aria-hidden="true"
          className="play-mobile-statusbar-shield play-mobile-statusbar-shield--fixed md:hidden"
        />
      )}
      <main
        ref={mainScrollRef}
        className={
          isFullBleedCanvas
            ? 'w-full h-[100dvh] overflow-hidden'
            : hideSidebar
              ? 'w-full'
              : 'play-main-scroll flex-1 h-[100dvh] overflow-y-auto overflow-x-hidden no-scrollbar'
        }
        style={
          hideSidebar
            ? undefined
            : {
                paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 90px)',
                scrollPaddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 90px)',
              }
        }
      >
        {!hideSidebar && <div aria-hidden="true" className="play-mobile-statusbar-shield md:hidden" />}
        {!hideSidebar && !isFullBleedCanvas && (
          <PlayPullToRefresh
            scrollContainerRef={mainScrollRef}
            enabled={!hideSidebar && !isFullBleedCanvas}
            onRefresh={handlePullRefresh}
          />
        )}
        <div
          className={
            isFullBleedCanvas
              ? 'w-full h-full'
              : hideSidebar
                ? 'w-full'
                : 'play-main-inner max-w-7xl mx-auto px-3 pb-4 sm:p-6 lg:p-8'
          }
        >
          <Suspense fallback={null}>
            <MirrorPlayModeBar compact={hideSidebar} />
          </Suspense>
          {!hideSidebar && (
            <Suspense fallback={null}>
              <GuardianPlayModeBar />
            </Suspense>
          )}
          {children}
        </div>
      </main>
      <LevelUpCinematicOverlay />
    </div>
  )
}

'use client'

import React, { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { motion } from 'framer-motion'
import {
  Gamepad2,
  Zap,
  Swords,
  Trophy,
  Target,
  Sparkles,
  Tv,
  ArrowLeft,
  LayoutDashboard,
  LogOut,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Users,
  Library,
  Settings,
  History,
  Eye,
} from 'lucide-react'
import { toast } from 'sonner'
import { useApp } from '@/lib/context'
import { useIsMobile } from '@/lib/hooks/useIsMobile'
import { getAgendaDigitalDestination, isFamilyOrStudent } from '@/lib/auth/moduleRouting'
import { performLogout } from '@/lib/auth/logout'
import { TrocarModuloModal } from '@/components/layout/TrocarModuloModal'
import { UserAvatar } from '@/components/UserAvatar'
import { isPlayAdminRole } from '@/lib/impacto-play/playConfig'
import { isPlayMuted, setPlayMuted, playSfx } from '@/lib/impacto-play/soundEffects'
import {
  GUARDIAN_MODE_CHANGE_EVENT,
  fetchGuardianPlayMode,
  setGuardianPlayMode,
  type GuardianModeChangeDetail,
  type GuardianModeStatus,
} from '@/lib/impacto-play/guardianModeClient'

interface NavItem {
  label: string
  shortLabel: string
  href: string
  icon: React.ReactNode
}

export function SidebarImpactoPlay() {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const isMobile = useIsMobile()
  const { currentUser, currentUserPerfil } = useApp()

  const [collapsed, setCollapsed] = useState(false)
  const [muted, setMuted] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [isTrocarModuloOpen, setIsTrocarModuloOpen] = useState(false)
  const [guardianStatus, setGuardianStatus] = useState<GuardianModeStatus | null>(null)
  const [switchingGuardianMode, setSwitchingGuardianMode] = useState(false)

  useEffect(() => {
    setMuted(isPlayMuted())
  }, [])

  const isStudent =
    currentUser?.cargo === 'Aluno' ||
    currentUser?.perfil === 'Aluno' ||
    Boolean(currentUser?.aluno_id && currentUser?.cargo !== 'Responsável')
  const isFamily = isFamilyOrStudent(currentUser)
  const isResponsible = isFamily && !isStudent
  const isStaff = !isFamily
  const isAdmin =
    isStaff &&
    isPlayAdminRole({
      perfil: [currentUser?.perfil, currentUserPerfil].filter(Boolean).join(' '),
      cargo: currentUser?.cargo,
      isStaff,
    })

  const alunoParam = searchParams?.get('alunoId') || currentUser?.aluno_id || guardianStatus?.activeAlunoId || ''
  const withAlunoParam = (href: string) => {
    if (!alunoParam || !isFamily) return href
    return href.includes('?') ? `${href}&alunoId=${encodeURIComponent(alunoParam)}` : `${href}?alunoId=${encodeURIComponent(alunoParam)}`
  }

  const syncGuardianStatus = useCallback(async () => {
    if (!isResponsible) {
      setGuardianStatus(null)
      return
    }
    const status = await fetchGuardianPlayMode(searchParams?.get('alunoId') || undefined).catch(() => null)
    if (status) setGuardianStatus(status)
  }, [isResponsible, searchParams])

  useEffect(() => {
    void syncGuardianStatus()
  }, [syncGuardianStatus])

  useEffect(() => {
    if (!isResponsible || typeof window === 'undefined') return
    const onModeChange = (ev: Event) => {
      const detail = (ev as CustomEvent<GuardianModeChangeDetail>).detail
      setGuardianStatus(prev =>
        prev
          ? {
              ...prev,
              isGuardianPlayMode: Boolean(detail?.enabled),
              isGuardianReadOnly: !detail?.enabled,
              activeAlunoId: detail?.alunoId || prev.activeAlunoId,
            }
          : prev
      )
      void syncGuardianStatus()
    }
    window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, onModeChange)
    return () => window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, onModeChange)
  }, [isResponsible, syncGuardianStatus])

  const guardianPlayMode = isResponsible && Boolean(guardianStatus?.isGuardianPlayMode)
  const effectiveResponsibleReadOnly = isResponsible && !guardianPlayMode
  const activeStudentFirstName = String(guardianStatus?.displayName || 'Aluno').split(' ')[0]

  const handleToggleGuardianPlayMode = async () => {
    if (!isResponsible || switchingGuardianMode) return
    const nextEnable = !guardianPlayMode
    setSwitchingGuardianMode(true)
    try {
      const targetId = searchParams?.get('alunoId') || guardianStatus?.activeAlunoId || currentUser?.aluno_id
      await setGuardianPlayMode({ enabled: nextEnable, alunoId: targetId ? String(targetId) : undefined })
      if (nextEnable) {
        playSfx.power()
        toast.success(`Visão de aluno ativada! Bora jogar com ${activeStudentFirstName}!`)
      } else {
        playSfx.click()
        toast.info('Visão Família restaurada.')
      }
      router.refresh()
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível alternar o modo.')
    } finally {
      setSwitchingGuardianMode(false)
    }
  }

  const agendaReturnHref =
    alunoParam && isFamily
      ? `/agenda-digital/${alunoParam}/comunicados`
      : getAgendaDigitalDestination(currentUser)

  const navItems: NavItem[] = effectiveResponsibleReadOnly
    ? [
        { label: 'Resumo do Filho', shortLabel: 'Resumo', href: '/impacto-play', icon: <Users size={19} /> },
        { label: 'Ranking Escolar', shortLabel: 'Ranking', href: '/impacto-play/ranking', icon: <Trophy size={19} /> },
        { label: 'Duelos', shortLabel: 'Duelos', href: '/impacto-play/duelos', icon: <Swords size={19} /> },
        { label: 'Histórico', shortLabel: 'Histórico', href: '/impacto-play/historico', icon: <History size={19} /> },
        { label: 'Missões & Troféus', shortLabel: 'Troféus', href: '/impacto-play/missoes', icon: <Target size={19} /> },
      ]
    : isStaff
      ? [
          { label: 'Painel Docente', shortLabel: 'Início', href: '/impacto-play', icon: <Gamepad2 size={19} /> },
          { label: 'Banco de Questões', shortLabel: 'Banco', href: '/impacto-play/banco', icon: <Library size={19} /> },
          { label: 'Arena Kahoot (Turma)', shortLabel: 'Kahoot', href: '/impacto-play/professor', icon: <Tv size={19} /> },
          { label: 'Entrar por PIN', shortLabel: 'Salas', href: '/impacto-play/arena', icon: <Zap size={19} /> },
          { label: 'Ranking Escolar', shortLabel: 'Ranking', href: '/impacto-play/ranking', icon: <Trophy size={19} /> },
          { label: 'Histórico das Salas', shortLabel: 'Histórico', href: '/impacto-play/historico', icon: <History size={19} /> },
          ...(isAdmin
            ? [{ label: 'Configurações', shortLabel: 'Config.', href: '/impacto-play/configuracoes', icon: <Settings size={19} /> }]
            : []),
        ]
      : [
          { label: 'Início Arena', shortLabel: 'Arena', href: '/impacto-play', icon: <Gamepad2 size={19} /> },
          { label: 'Salas Ao Vivo', shortLabel: 'Ao Vivo', href: '/impacto-play/arena', icon: <Tv size={19} /> },
          { label: 'Treino Solo', shortLabel: 'Solo', href: '/impacto-play/solo', icon: <Zap size={19} /> },
          { label: 'Duelos', shortLabel: 'Duelos', href: '/impacto-play/duelos', icon: <Swords size={19} /> },
          { label: 'Histórico', shortLabel: 'Histórico', href: '/impacto-play/historico', icon: <History size={19} /> },
          { label: 'Capivara & Loja', shortLabel: 'Avatar', href: '/impacto-play/avatar', icon: <Sparkles size={19} /> },
          { label: 'Missões', shortLabel: 'Missões', href: '/impacto-play/missoes', icon: <Target size={19} /> },
          { label: 'Ranking', shortLabel: 'Ranking', href: '/impacto-play/ranking', icon: <Trophy size={19} /> },
        ]

  const toggleMute = () => {
    const next = !muted
    setPlayMuted(next)
    setMuted(next)
    if (!next) playSfx.click()
  }

  const handleLogout = async () => {
    setIsLoggingOut(true)
    try {
      await performLogout()
    } catch {
      window.location.replace('/login')
    }
  }

  if (isMobile) {
    return (
      <>
        {isLoggingOut && (
          <div className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-md flex flex-col items-center justify-center gap-3">
            <Loader2 className="animate-spin text-violet-400" size={40} />
            <span className="text-white font-bold text-sm">Saindo...</span>
          </div>
        )}
        <nav
          aria-label="Navegação Impacto Play"
          style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 90,
            background: 'linear-gradient(180deg, rgba(10,14,34,0.96) 0%, rgba(5,7,18,0.99) 100%)',
            backdropFilter: 'blur(20px)',
            borderTop: '1px solid rgba(255,255,255,0.09)',
            padding: '6px max(6px, env(safe-area-inset-right, 0px)) calc(env(safe-area-inset-bottom, 0px) + 6px) max(6px, env(safe-area-inset-left, 0px))',
          }}
        >
          <div className="overflow-x-auto no-scrollbar">
            <div className="flex items-center justify-between gap-0.5 min-w-full">
              {navItems.map(item => {
                const targetHref = withAlunoParam(item.href)
                const isActive =
                  pathname === item.href || (item.href !== '/impacto-play' && pathname.startsWith(item.href))
                return (
                  <Link
                    key={item.href}
                    href={targetHref}
                    onClick={() => playSfx.click()}
                    className={`flex-1 min-w-[48px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1.5 py-1 rounded-xl text-[10px] font-bold whitespace-nowrap transition-all ${
                      isActive
                        ? 'text-violet-300 bg-violet-500/20 border border-violet-400/35'
                        : 'text-slate-400 border border-transparent'
                    }`}
                  >
                    {item.icon}
                    <span>{item.shortLabel}</span>
                  </Link>
                )
              })}

              {isResponsible && guardianStatus?.guardianAccessEnabled !== false && (
                <button
                  type="button"
                  disabled={switchingGuardianMode}
                  onClick={handleToggleGuardianPlayMode}
                  aria-label={guardianPlayMode ? 'Voltar à Visão Família' : 'Jogar com o aluno'}
                  className={`flex-1 min-w-[54px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1.5 py-1 rounded-xl text-[10px] font-black whitespace-nowrap cursor-pointer border ${
                    guardianPlayMode
                      ? 'text-emerald-200 bg-emerald-500/20 border-emerald-400/40'
                      : 'text-white bg-gradient-to-r from-violet-600/80 to-cyan-500/80 border-violet-300/40'
                  }`}
                >
                  {switchingGuardianMode ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : guardianPlayMode ? (
                    <Eye size={18} />
                  ) : (
                    <Gamepad2 size={18} />
                  )}
                  <span>{guardianPlayMode ? 'Família' : 'Jogar'}</span>
                </button>
              )}

              {isFamily ? (
                <Link
                  href={agendaReturnHref}
                  onClick={() => playSfx.click()}
                  className="flex-1 min-w-[48px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1.5 py-1 rounded-xl text-[10px] font-bold text-cyan-300 whitespace-nowrap"
                >
                  <ArrowLeft size={19} />
                  <span>Agenda</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsTrocarModuloOpen(true)}
                  className="flex-1 min-w-[48px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1.5 py-1 rounded-xl text-[10px] font-bold text-slate-400 whitespace-nowrap cursor-pointer"
                >
                  <LayoutDashboard size={19} />
                  <span>Módulos</span>
                </button>
              )}
            </div>
          </div>
        </nav>

        {!isFamily && (
          <TrocarModuloModal isOpen={isTrocarModuloOpen} onClose={() => setIsTrocarModuloOpen(false)} />
        )}
      </>
    )
  }

  return (
    <>
      <aside
        style={{
          width: collapsed ? 82 : 264,
          transition: 'width 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
          height: '100vh',
          background: 'linear-gradient(175deg, #0b0f26 0%, #070b1a 60%, #040712 100%)',
          borderRight: '1px solid rgba(255,255,255,0.08)',
        }}
        className="relative z-40 flex flex-col justify-between shrink-0"
      >
        {/* Collapse Toggle */}
        <button
          type="button"
          onClick={() => setCollapsed(c => !c)}
          className="absolute -right-3 top-7 w-6 h-6 rounded-full bg-slate-900 border border-white/15 text-slate-300 hover:text-violet-300 flex items-center justify-center shadow-lg z-50 cursor-pointer"
          title={collapsed ? 'Expandir' : 'Recolher'}
        >
          {collapsed ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
        </button>

        <div>
          {/* Brand */}
          <div className="p-5 border-b border-white/8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-500 via-purple-600 to-pink-500 flex items-center justify-center shadow-lg shadow-violet-600/35 shrink-0">
                <Gamepad2 size={22} className="text-white" />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="text-base font-black text-white leading-tight play-display">Impacto Play</div>
                  <div className="text-[10px] font-extrabold uppercase tracking-widest text-violet-300 truncate">
                    {guardianPlayMode
                      ? `Jogando • ${activeStudentFirstName}`
                      : effectiveResponsibleReadOnly
                        ? 'Visão Família'
                        : isAdmin
                          ? 'Administração'
                          : isStaff
                            ? 'Arena Docente'
                            : 'Arena Educacional'}
                  </div>
                </div>
              )}
            </div>
            {!collapsed && (
              <button
                type="button"
                onClick={toggleMute}
                title={muted ? 'Ativar sons' : 'Silenciar sons'}
                className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              </button>
            )}
          </div>

          {/* Guardian Quick Switcher: Jogar com o aluno / Voltar à Visão Família */}
          {isResponsible && guardianStatus?.guardianAccessEnabled !== false && (
            <div className="px-3 pt-3">
              <button
                type="button"
                disabled={switchingGuardianMode}
                onClick={handleToggleGuardianPlayMode}
                title={guardianPlayMode ? 'Voltar à Visão Família' : 'Jogar com o aluno'}
                className={`w-full rounded-2xl transition-all cursor-pointer disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2 ${
                  collapsed ? 'p-3 flex items-center justify-center' : 'px-3.5 py-3 flex items-center justify-between gap-2.5'
                } ${
                  guardianPlayMode
                    ? 'bg-emerald-500/15 hover:bg-emerald-500/22 border border-emerald-400/40 text-emerald-100 shadow-lg shadow-emerald-950/30'
                    : 'play-power-sheen bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-500 hover:brightness-110 border border-white/25 text-white shadow-lg shadow-violet-900/45'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {switchingGuardianMode ? (
                    <Loader2 size={18} className="animate-spin shrink-0" aria-hidden="true" />
                  ) : guardianPlayMode ? (
                    <Eye size={18} className="text-emerald-300 shrink-0" aria-hidden="true" />
                  ) : (
                    <Gamepad2 size={18} className="shrink-0" aria-hidden="true" />
                  )}
                  {!collapsed && (
                    <span className="text-left min-w-0">
                      <span className="block text-xs font-black leading-tight truncate">
                        {guardianPlayMode ? 'Voltar à Visão Família' : 'Jogar com o aluno'}
                      </span>
                      <span className="block text-[10px] font-semibold opacity-85 truncate">
                        {guardianPlayMode ? `Sair do modo de ${activeStudentFirstName}` : `Visão completa de ${activeStudentFirstName}`}
                      </span>
                    </span>
                  )}
                </span>
                {!collapsed && !switchingGuardianMode && (
                  <Sparkles
                    size={14}
                    className={guardianPlayMode ? 'text-emerald-300 shrink-0' : 'text-amber-200 shrink-0'}
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          )}

          {/* Nav items */}
          <div className="p-3 space-y-1.5">
            {navItems.map(item => {
              const targetHref = withAlunoParam(item.href)
              const isActive =
                pathname === item.href || (item.href !== '/impacto-play' && pathname.startsWith(item.href))
              return (
                <Link
                  key={item.href}
                  href={targetHref}
                  onClick={() => playSfx.click()}
                  title={collapsed ? item.label : undefined}
                  className={`relative flex items-center gap-3 rounded-2xl transition-colors whitespace-nowrap ${
                    collapsed ? 'justify-center p-3' : 'px-4 py-3'
                  } ${
                    isActive
                      ? 'text-white'
                      : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="play-sidebar-active-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-2xl bg-gradient-to-r from-violet-500/25 to-pink-500/12 border border-violet-400/40 shadow-lg shadow-violet-950/50"
                    />
                  )}
                  <span className={`relative z-10 shrink-0 ${isActive ? 'text-violet-300' : 'text-slate-400'}`}>
                    {item.icon}
                  </span>
                  {!collapsed && <span className="relative z-10 text-sm font-bold truncate">{item.label}</span>}
                </Link>
              )
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-white/8 space-y-2.5">
          <div className="rounded-2xl bg-white/5 border border-white/10 p-3 space-y-3">
            <div className={`flex items-center gap-2.5 ${collapsed ? 'justify-center' : ''}`}>
              <UserAvatar
                userId={currentUser?.id}
                name={currentUser?.nome || 'Usuário'}
                fotoUrl={currentUser?.foto}
                size={36}
                style={{ borderRadius: 12 }}
              />
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-extrabold text-white truncate">{currentUser?.nome || 'Usuário'}</div>
                  <div className="text-[10px] font-semibold text-slate-400 truncate">
                    {currentUserPerfil || currentUser?.cargo || 'Estudante'}
                  </div>
                </div>
              )}
            </div>

            {!collapsed ? (
              <div className="grid grid-cols-2 gap-1.5 bg-black/30 p-1 rounded-xl">
                {isFamily ? (
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    onClick={() => router.push(agendaReturnHref)}
                    className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-bold text-cyan-300 hover:bg-cyan-500/15 cursor-pointer"
                  >
                    <ArrowLeft size={13} />
                    <span>Agenda</span>
                  </motion.button>
                ) : (
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    onClick={() => setIsTrocarModuloOpen(true)}
                    className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-bold text-cyan-300 hover:bg-cyan-500/15 cursor-pointer"
                  >
                    <LayoutDashboard size={13} />
                    <span>Módulos</span>
                  </motion.button>
                )}

                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-bold text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                >
                  <LogOut size={13} />
                  <span>Sair</span>
                </motion.button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1.5">
                {isFamily ? (
                  <button
                    type="button"
                    onClick={() => router.push(agendaReturnHref)}
                    title="Voltar à Agenda Digital"
                    className="p-2 rounded-lg text-cyan-300 hover:bg-cyan-500/15 cursor-pointer"
                  >
                    <ArrowLeft size={16} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsTrocarModuloOpen(true)}
                    title="Trocar Módulo"
                    className="p-2 rounded-lg text-cyan-300 hover:bg-cyan-500/15 cursor-pointer"
                  >
                    <LayoutDashboard size={16} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Sair"
                  className="p-2 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                >
                  <LogOut size={16} />
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {!isFamily && (
        <TrocarModuloModal isOpen={isTrocarModuloOpen} onClose={() => setIsTrocarModuloOpen(false)} />
      )}
    </>
  )
}

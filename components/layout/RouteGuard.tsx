'use client'
import { performLogout } from "@/lib/auth/logout";

import { usePathname, useRouter } from 'next/navigation'
import { useGlobalData } from '@/lib/dataContext'
import { useApp } from '@/lib/context'
import { ALL_NAV_GROUPS } from './Sidebar'
import { useEffect, useState } from 'react'
import { isFamilyOrStudent } from '@/lib/auth/moduleRouting'

const toSlug = (str: string) => str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, '-')

// Pages that are always accessible (never blocked)
const ALWAYS_ACCESSIBLE = ['/dashboard', '/tarefas', '/calendario']

function AccessDeniedPage({ pathname, isFamilyOrStudent }: { pathname: string, isFamilyOrStudent?: boolean }) {
  const router = useRouter()
  const { currentUser, setCurrentUser } = useApp()
  const [mounted, setMounted] = useState(false)
  
  useEffect(() => {
    setMounted(true)
  }, [])

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 9999,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      background: 'linear-gradient(160deg, #08101e 0%, #090d1f 50%, #0a0e1c 100%)',
    }}>
      {/* Background grid */}
      <div style={{
        position: 'absolute',
        inset: 0,
        backgroundImage: `
          linear-gradient(rgba(239,68,68,0.04) 1px, transparent 1px),
          linear-gradient(90deg, rgba(239,68,68,0.04) 1px, transparent 1px)
        `,
        backgroundSize: '60px 60px',
        maskImage: 'radial-gradient(ellipse 80% 80% at 50% 50%, black 40%, transparent 100%)',
      }} />

      {/* Glow orbs */}
      <div style={{
        position: 'absolute',
        width: 400,
        height: 400,
        borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(239,68,68,0.12) 0%, transparent 70%)',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        filter: 'blur(40px)',
      }} />
      <div style={{
        position: 'absolute',
        width: 200,
        height: 200,
        borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(239,68,68,0.08) 0%, transparent 70%)',
        top: '30%',
        left: '30%',
        filter: 'blur(60px)',
      }} />

      <div style={{
        position: 'relative',
        zIndex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        padding: '48px 32px',
        maxWidth: 560,
        opacity: mounted ? 1 : 0,
        transform: mounted ? 'translateY(0)' : 'translateY(20px)',
        transition: 'all 0.6s cubic-bezier(0.4,0,0.2,1)',
      }}>

        {/* Shield icon with animated ring */}
        <div style={{ position: 'relative', marginBottom: 32 }}>
          {/* Outer pulse ring */}
          <div style={{
            position: 'absolute',
            inset: -16,
            borderRadius: '50%',
            border: '1px solid rgba(239,68,68,0.2)',
            animation: 'pulse 2s ease-in-out infinite',
          }} />
          {/* Middle ring */}
          <div style={{
            position: 'absolute',
            inset: -8,
            borderRadius: '50%',
            border: '1px solid rgba(239,68,68,0.3)',
          }} />
          {/* Icon container */}
          <div style={{
            width: 88,
            height: 88,
            borderRadius: '50%',
            background: 'linear-gradient(135deg, rgba(239,68,68,0.15) 0%, rgba(239,68,68,0.05) 100%)',
            border: '1px solid rgba(239,68,68,0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backdropFilter: 'blur(12px)',
          }}>
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="rgba(239,68,68,0.9)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
        </div>

        {/* Error code */}
        <div style={{
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: '0.2em',
          color: 'rgba(239,68,68,0.7)',
          textTransform: 'uppercase',
          marginBottom: 12,
          fontFamily: 'monospace',
        }}>
          ERRO 403 · ACESSO RESTRITO
        </div>

        {/* Title */}
        <h1 style={{
          fontSize: 36,
          fontWeight: 200,
          letterSpacing: '-0.02em',
          color: 'rgba(255,255,255,0.95)',
          margin: '0 0 12px',
          lineHeight: 1.2,
        }}>
          Acesso Negado
        </h1>

        {/* Subtitle */}
        <p style={{
          fontSize: 15,
          color: 'rgba(255,255,255,0.45)',
          lineHeight: 1.7,
          margin: '0 0 8px',
          fontWeight: 300,
        }}>
          Você não tem permissão para acessar esta página.
        </p>
        <p style={{
          fontSize: 13,
          color: 'rgba(255,255,255,0.25)',
          lineHeight: 1.6,
          margin: '0 0 36px',
          fontFamily: 'monospace',
        }}>
          {pathname}
        </p>

        {/* Divider */}
        <div style={{
          width: '100%',
          height: 1,
          background: 'linear-gradient(90deg, transparent, rgba(239,68,68,0.2), transparent)',
          marginBottom: 36,
        }} />

        {/* Info box */}
        <div style={{
          background: 'rgba(239,68,68,0.05)',
          border: '1px solid rgba(239,68,68,0.15)',
          borderRadius: 12,
          padding: '14px 20px',
          marginBottom: 36,
          display: 'flex',
          gap: 12,
          alignItems: 'flex-start',
          textAlign: 'left',
          width: '100%',
        }}>
          <div style={{ marginTop: 1, flexShrink: 0 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(239,68,68,0.6)" strokeWidth="2">
              <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', margin: 0, lineHeight: 1.6 }}>
            Esta página foi desativada ou restrita no seu perfil de acesso. Entre em contato com o <strong style={{ color: 'rgba(255,255,255,0.6)', fontWeight: 500 }}>Diretor Geral</strong> para solicitar permissão.
          </p>
        </div>

        {/* Buttons */}
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
          {currentUser && (
            <button
              onClick={() => router.back()}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '12px 28px',
                background: 'linear-gradient(135deg, rgba(59,130,246,0.9) 0%, rgba(37,99,235,0.9) 100%)',
                border: 'none',
                borderRadius: 10,
                color: 'white',
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
                letterSpacing: '0.01em',
                boxShadow: '0 4px 24px rgba(59,130,246,0.3)',
                transition: 'all 0.2s ease',
              }}
              onMouseEnter={e => {
                ;(e.currentTarget as HTMLElement).style.transform = 'translateY(-2px)'
                ;(e.currentTarget as HTMLElement).style.boxShadow = '0 8px 32px rgba(59,130,246,0.4)'
              }}
              onMouseLeave={e => {
                ;(e.currentTarget as HTMLElement).style.transform = 'translateY(0)'
                ;(e.currentTarget as HTMLElement).style.boxShadow = '0 4px 24px rgba(59,130,246,0.3)'
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
              Voltar
            </button>
          )}

          <button
            onClick={async () => {
              try {
                await performLogout()
              } catch (err) {
                window.location.replace('/login')
              }
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '12px 28px',
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.2)',
              borderRadius: 10,
              color: '#ef4444',
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
              letterSpacing: '0.01em',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={e => {
              ;(e.currentTarget as HTMLElement).style.transform = 'translateY(-2px)'
              ;(e.currentTarget as HTMLElement).style.background = 'rgba(239, 68, 68, 0.15)'
            }}
            onMouseLeave={e => {
              ;(e.currentTarget as HTMLElement).style.transform = 'translateY(0)'
              ;(e.currentTarget as HTMLElement).style.background = 'rgba(239, 68, 68, 0.1)'
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            Sair do Sistema
          </button>
        </div>
      </div>

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 0.5; transform: scale(1); }
          50% { opacity: 1; transform: scale(1.05); }
        }
      `}</style>
    </div>
  )
}

export function RouteGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { perfis, perfisLoading } = useGlobalData()
  const { currentUserPerfil, currentUser, hydrated } = useApp()
  const [showDenied, setShowDenied] = useState(false)
  const [isPerfisLoadingTimeout, setIsPerfisLoadingTimeout] = useState(false)

  useEffect(() => {
    setShowDenied(false)
    const timer = setTimeout(() => {
      setShowDenied(true)
    }, 800)
    return () => clearTimeout(timer)
  }, [currentUserPerfil, pathname])

  // Safety timeout: force continuation after 4.5s even if perfis is taking long
  useEffect(() => {
    if (perfisLoading) {
      const timer = setTimeout(() => {
        setIsPerfisLoadingTimeout(true)
      }, 4500)
      return () => clearTimeout(timer)
    } else {
      setIsPerfisLoadingTimeout(false)
    }
  }, [perfisLoading])

  const normalize = (s: string) => (s || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim()
  const activePerfilName = currentUserPerfil || currentUser?.perfil || currentUser?.cargo || ''
  const userPerfilObj = (perfis || []).find(p => 
    p.nome === activePerfilName || 
    normalize(p.nome) === normalize(activePerfilName) ||
    (currentUser?.perfil && (p.nome === currentUser.perfil || normalize(p.nome) === normalize(currentUser.perfil))) ||
    (currentUser?.cargo && (p.nome === currentUser.cargo || normalize(p.nome) === normalize(currentUser.cargo)))
  )
  const hasResolvedPerfil = Boolean(userPerfilObj) || (perfis && perfis.length > 0)

  // ── Wait for localStorage hydration ───────────────────────────────────────
  // Before hydration, currentUserPerfil = 'Diretor Geral' (false default).
  // We MUST wait to avoid incorrectly granting/denying access.
  if (!hydrated || (perfisLoading && !hasResolvedPerfil && !isPerfisLoadingTimeout)) {
    return (
      <div style={{
        position: 'fixed', inset: 0, zIndex: 9998,
        background: 'linear-gradient(160deg, #08101e 0%, #090d1f 50%, #0a0e1c 100%)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <div style={{
          width: 28, height: 28, borderRadius: '50%',
          border: '2px solid rgba(255,255,255,0.08)',
          borderTopColor: 'rgba(59,130,246,0.7)',
          animation: 'spin 0.8s linear infinite',
        }} />
        <style>{`@keyframes spin { 100% { transform: rotate(360deg); } }`}</style>
      </div>
    )
  }

  const userPerms = userPerfilObj?.permissoes || []
  const isFamilyOrStudentUser =
    ['familia', 'aluno', 'responsavel'].includes(normalize(activePerfilName)) ||
    isFamilyOrStudent(currentUser)
  const perfisFailedOrEmpty = (!perfis || perfis.length === 0) && !userPerfilObj && !isFamilyOrStudentUser

  // Família, Responsável e Aluno nunca acessam rotas administrativas/ERP
  if (isFamilyOrStudentUser) {
    return <AccessDeniedPage pathname={pathname} isFamilyOrStudent />
  }

  // ── Step 2.4: Check for CredImpacto Module Access ──
  const isCredImpactoRoute = pathname.startsWith('/credimpacto')
  if (isCredImpactoRoute) {
    if (userPerfilObj?.bloqueadoCredImpacto) {
      if (!showDenied) {
        return (
          <div style={{
            position: 'fixed', inset: 0, zIndex: 9998,
            background: 'linear-gradient(160deg, #08101e 0%, #090d1f 50%, #0a0e1c 100%)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <div style={{
              width: 28, height: 28, borderRadius: '50%',
              border: '2px solid rgba(255,255,255,0.08)',
              borderTopColor: 'rgba(59,130,246,0.7)',
              animation: 'spin 0.8s linear infinite',
            }} />
            <style>{`@keyframes spin { 100% { transform: rotate(360deg); } }`}</style>
          </div>
        )
      }
      return <AccessDeniedPage pathname={pathname} />
    }
    // Quando marcado / liberado no perfil, o acesso é garantido
    return <>{children}</>
  }

  // ── Step 1: Collect ALL protected hrefs from sidebar definition ────────────
  const protectedRoutes: string[] = []

  for (const g of ALL_NAV_GROUPS) {
    if (g.title === 'Principal') continue
    if (g.href) protectedRoutes.push(g.href)
    for (const item of g.items) {
      if (item.children) {
        for (const child of item.children) {
          if (child.href) protectedRoutes.push(child.href)
        }
      } else if (item.href) {
        protectedRoutes.push(item.href)
      }
    }
  }

  // ── Step 2: Find the BEST (most specific = longest) matching route ─────────
  const matchedRoute = protectedRoutes
    .filter(route =>
      pathname === route ||
      pathname.startsWith(route + '/')
    )
    .sort((a, b) => b.length - a.length)[0]

  // ── Step 2.5: Check for Gestão Escolar Block (Applies to all ERP routes) ──
  // Exceptions: /simulados, /provas, /redacao-enem, /provas-online, /credimpacto are separate modules. /meu-perfil is global.
  const isStandaloneModuleRoute = 
    pathname.startsWith('/simulados') || 
    pathname.startsWith('/provas') || 
    pathname.startsWith('/redacao-enem') || 
    pathname.startsWith('/provas-online') ||
    pathname.startsWith('/credimpacto')
  const isMeuPerfilRoute = pathname.startsWith('/meu-perfil')
  
  if (userPerfilObj?.bloqueadoGestaoEscolar && !isStandaloneModuleRoute && !isMeuPerfilRoute) {
    if (!showDenied) {
      return (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 9998,
          background: 'linear-gradient(160deg, #08101e 0%, #090d1f 50%, #0a0e1c 100%)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{
            width: 28, height: 28, borderRadius: '50%',
            border: '2px solid rgba(255,255,255,0.08)',
            borderTopColor: 'rgba(59,130,246,0.7)',
            animation: 'spin 0.8s linear infinite',
          }} />
          <style>{`@keyframes spin { 100% { transform: rotate(360deg); } }`}</style>
        </div>
      )
    }
    return <AccessDeniedPage pathname={pathname} />
  }

  // ── Step 3: If route is protected and not in permissions → deny ───────────
  const hasMatriculaInheritedAccess =
    (matchedRoute === '/matriculas/negociacoes' || matchedRoute === '/matriculas/conciliacao-isaac') &&
    (userPerms.includes('/matriculas/negociacoes') ||
     userPerms.includes('/matriculas/conciliacao-isaac') ||
     userPerms.includes('matriculas') ||
     userPerms.includes('/matriculas/valores') ||
     userPerms.includes('/matriculas/digital') ||
     userPerms.includes('financeiro') ||
     userPerms.includes('/financeiro/receber'))

  const hasFinanceiroInheritedAccess =
    (matchedRoute === '/financeiro/pagar' || pathname.startsWith('/financeiro/pagar') || pathname.startsWith('/financeiro/contas-a-pagar') || matchedRoute === '/financeiro/movimentacoes' || pathname.startsWith('/financeiro/movimentacoes') || pathname.startsWith('/financeiro/movimentacao') || matchedRoute === '/configuracoes/financeiro/centro-custo' || pathname.startsWith('/configuracoes/financeiro/centro-custo') || matchedRoute === '/configuracoes/financeiro/caixas' || pathname.startsWith('/configuracoes/financeiro/caixas') || pathname.startsWith('/configuracoes/financeiro/caixa')) &&
    (userPerms.includes('/financeiro/pagar') ||
     userPerms.includes('/financeiro/movimentacoes') ||
     userPerms.includes('/financeiro/movimentacao') ||
     userPerms.includes('/configuracoes/financeiro/caixas') ||
     userPerms.includes('/configuracoes/financeiro/caixa') ||
     userPerms.includes('/configuracoes/financeiro/centro-custo') ||
     userPerms.includes('/configuracoes/financeiro/plano-contas') ||
     userPerms.includes('configuracoes') ||
     userPerms.includes('financeiro') ||
     userPerms.includes('/financeiro/receber') ||
     userPerms.includes('/financeiro/dre') ||
     userPerms.includes('/financeiro/renegociacao'))

  const hasAdministrativoGeradorAccess =
    (matchedRoute === '/administrativo/gerador-horario' || pathname.startsWith('/administrativo/gerador-horario')) &&
    (userPerms.includes('/administrativo/gerador-horario') ||
     userPerms.includes('administrativo') ||
     userPerms.includes('/configuracoes/pedagogico/horario') ||
     userPerms.includes('/academico/turmas') ||
     ['diretor geral', 'administrador', 'administrador master', 'coordenador'].includes(normalize(activePerfilName)))

  const hasAdministrativoValidacaoAccess =
    (matchedRoute === '/administrativo/validacao' || pathname.startsWith('/administrativo/validacao')) &&
    (userPerms.includes('/administrativo/validacao') ||
     userPerms.includes('administrativo') ||
     userPerms.includes('/configuracoes/logs') ||
     userPerms.includes('financeiro') ||
     userPerms.includes('/secretaria/documentos') ||
     ['diretor geral', 'administrador', 'administrador master', 'coordenador', 'financeiro', 'secretaria'].includes(normalize(activePerfilName)))

  const hasAcademicoAtaResultadosAccess =
    (matchedRoute === '/academico/ata-resultados' || pathname.startsWith('/academico/ata-resultados')) &&
    (userPerms.includes('/academico/ata-resultados') ||
     userPerms.includes('/academico/notas') ||
     userPerms.includes('/academico/conselho') ||
     userPerms.includes('/secretaria/documentos') ||
     userPerms.includes('academico') ||
     ['diretor geral', 'administrador', 'administrador master', 'coordenador', 'secretaria'].includes(normalize(activePerfilName)))

  const hasAtendimentoIaAccess =
    pathname.startsWith('/atendimento-ia') &&
    (userPerms.includes('/atendimento-ia') ||
     userPerms.includes('atendimento-ia') ||
     userPerms.includes('matriculas') ||
     userPerms.includes('/matriculas/digital') ||
     ['diretor geral', 'administrador', 'administrador master', 'coordenador', 'secretaria', 'ti'].includes(normalize(activePerfilName)))

  if (matchedRoute && !userPerms.includes(matchedRoute) && !hasMatriculaInheritedAccess && !hasFinanceiroInheritedAccess && !hasAdministrativoGeradorAccess && !hasAdministrativoValidacaoAccess && !hasAcademicoAtaResultadosAccess && !hasAtendimentoIaAccess && !perfisFailedOrEmpty) {
    if (!showDenied) {
      return (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 9998,
          background: 'linear-gradient(160deg, #08101e 0%, #090d1f 50%, #0a0e1c 100%)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{
            width: 28, height: 28, borderRadius: '50%',
            border: '2px solid rgba(255,255,255,0.08)',
            borderTopColor: 'rgba(59,130,246,0.7)',
            animation: 'spin 0.8s linear infinite',
          }} />
          <style>{`@keyframes spin { 100% { transform: rotate(360deg); } }`}</style>
        </div>
      )
    }
    return <AccessDeniedPage pathname={pathname} />
  }

  return <>{children}</>
}

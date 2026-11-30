'use client'

import React, { useState, useEffect } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { useApp } from '@/lib/context'
import { DataProvider, useGlobalData } from '@/lib/dataContext'
import { PeopleSidebar } from '@/components/gestao-pessoas/layout/PeopleSidebar'
import { useIsMobile } from '@/lib/hooks/useIsMobile'
import { resolveUserPerfil, isPlataformaShaiBlocked } from '@/lib/auth/moduleRouting'

export default function GestaoPessoasLayout({ children }: { children: React.ReactNode }) {
  const { currentUser, hydrated } = useApp()
  const router = useRouter()
  const pathname = usePathname()

  const isDirectFormPage =
    pathname.startsWith('/gestao-pessoas/formularios/') &&
    pathname !== '/gestao-pessoas/formularios' &&
    pathname !== '/gestao-pessoas/formularios/novo'

  if (!hydrated) {
    return <div style={{ minHeight: '100vh', background: isDirectFormPage ? '#f8fafc' : '#0A0F24' }} />
  }

  return (
    <DataProvider>
      <GestaoPessoasLayoutInner>
        {children}
      </GestaoPessoasLayoutInner>
    </DataProvider>
  )
}

function GestaoPessoasLayoutInner({ children }: { children: React.ReactNode }) {
  const { currentUser, currentUserPerfil, hydrated, loadingPath, setLoadingPath, setCurrentUser } = useApp()
  const { perfis, perfisLoading } = useGlobalData()
  const router = useRouter()
  const pathname = usePathname()
  const isMobile = useIsMobile()
  const [mounted, setMounted] = React.useState(false)

  const isDirectFormPage =
    pathname.startsWith('/gestao-pessoas/formularios/') &&
    pathname !== '/gestao-pessoas/formularios' &&
    pathname !== '/gestao-pessoas/formularios/novo'

  const [accessState, setAccessState] = React.useState<'checking' | 'allowed' | 'denied'>(
    isDirectFormPage ? 'allowed' : 'checking'
  )
  
  React.useEffect(() => {
    setMounted(true)
  }, [])

  React.useEffect(() => {
    setLoadingPath(null)
  }, [pathname, setLoadingPath])

  // Se currentUser for null no mount, tenta restaurar via /api/auth/me (exceto em links diretos de formulários que podem ser públicos)
  React.useEffect(() => {
    if (isDirectFormPage) {
      // Em links de formulários diretos, tenta obter usuário caso exista sessão ativa, mas NUNCA redireciona para /login
      if (hydrated && !currentUser) {
        fetch('/api/auth/me', { cache: 'no-store' })
          .then(r => (r.ok ? r.json() : null))
          .then(data => {
            if (data?.user) {
              setCurrentUser(data.user)
            }
          })
          .catch(() => {})
      }
      return
    }

    if (hydrated && !currentUser) {
      fetch('/api/auth/me', { cache: 'no-store' })
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          if (data?.user) {
            setCurrentUser(data.user)
          } else {
            router.replace('/login')
          }
        })
        .catch(() => {
          // Em caso de erro de rede, permite acesso a usuários locais ou redireciona
        })
    }
  }, [hydrated, currentUser, setCurrentUser, router, isDirectFormPage])

  // Checagem principal de permissões com timeout de emergência (1.5s)
  React.useEffect(() => {
    if (!hydrated) return

    const restrictedPaths = ['/gestao-pessoas/colaboradores', '/gestao-pessoas/sst']
    const isTryingToAccessRestricted = restrictedPaths.some(p => pathname.startsWith(p))
    const isTryingToAccessShai = pathname.startsWith('/gestao-pessoas/shai')
    const pLow = String(currentUser?.perfil || '').toLowerCase()
    const cLow = String(currentUser?.cargo || '').toLowerCase()
    const isAdmin =
      currentUser?.cargo === 'Administrador Master' ||
      currentUser?.perfil === 'Administrador' ||
      currentUser?.perfil === 'Diretor Geral' ||
      currentUser?.cargo === 'Diretor Geral' ||
      currentUser?.perfil === 'Administrador Master' ||
      currentUser?.cargo === 'Administrador' ||
      pLow === 'rh' ||
      pLow === 'gestor rh' ||
      cLow.includes('rh') ||
      cLow.includes('recursos humanos')

    // Timeout de emergência: se após 1.5s o acesso não foi resolvido (ex: perfis travado),
    // libera o acesso para funcionários internos (respeitando restrictedPaths) e nega para família/alunos.
    const emergencyTimer = setTimeout(() => {
      setAccessState(prev => {
        if (prev !== 'checking') return prev
        if (isDirectFormPage) return 'allowed'
        const isFamily = currentUser?.perfil === 'Família' || currentUser?.cargo === 'Aluno' || currentUser?.cargo === 'Responsável'
        if (isFamily) return 'denied'
        if (!isAdmin && isTryingToAccessRestricted) return 'denied'
        const fallbackPerfil = resolveUserPerfil(perfis, currentUserPerfil, currentUser)
        if (isTryingToAccessShai && isPlataformaShaiBlocked(fallbackPerfil)) return 'denied'
        return 'allowed'
      })
    }, 1500)

    if (!currentUser) {
      if (isDirectFormPage) {
        setAccessState('allowed')
        clearTimeout(emergencyTimer)
        return
      }
      return () => clearTimeout(emergencyTimer)
    }

    // Alunos e Familiares não têm acesso a Gestão de Pessoas por padrão,
    // mas podem acessar formulários diretos caso o formulário esteja liberado
    const isFamily = currentUser.perfil === 'Família' || currentUser.cargo === 'Aluno' || currentUser.cargo === 'Responsável'
    if (isFamily) {
      if (isDirectFormPage) {
        setAccessState('allowed')
      } else {
        setAccessState('denied')
      }
      clearTimeout(emergencyTimer)
      return
    }

    if (perfisLoading) return

    const userPerfilObj = resolveUserPerfil(perfis, currentUserPerfil, currentUser)
    
    // Se o perfil não foi encontrado na tabela, por padrão PERMITE acesso a funcionários internos (exceto rotas restritas)
    const hasAccess = userPerfilObj ? !userPerfilObj.bloqueadoGestaoPessoas : true

    if (hasAccess) {
      if (!isAdmin && isTryingToAccessRestricted) {
        setAccessState('denied')
      } else if (isTryingToAccessShai && isPlataformaShaiBlocked(userPerfilObj)) {
        setAccessState('denied')
      } else {
        setAccessState('allowed')
      }
    } else {
      // Se não possui acesso ao módulo, mas está acessando um link direto de formulário,
      // permite renderizar a página (a API e a página do formulário validarão a permissão do form)
      if (isDirectFormPage) {
        setAccessState('allowed')
      } else {
        setAccessState('denied')
      }
    }

    clearTimeout(emergencyTimer)
    return () => clearTimeout(emergencyTimer)
  }, [hydrated, currentUser, currentUserPerfil, pathname, perfisLoading, perfis])

  if (accessState === 'checking') {
    return (
      <div style={{
        minHeight: '100vh',
        background: '#0A0F24',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
        <div style={{
          width: 32,
          height: 32,
          borderRadius: '50%',
          border: '3px solid rgba(255,255,255,0.1)',
          borderTopColor: '#10b981',
          animation: 'spin 0.8s linear infinite',
        }} />
        <style>{`@keyframes spin { 100% { transform: rotate(360deg); } }`}</style>
      </div>
    )
  }

  if (accessState === 'denied') {
    return (
      <div style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        background: 'linear-gradient(160deg, #0f172a 0%, #020617 100%)',
        textAlign: 'center', gap: 16,
      }}>
        <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 32 }}>🚫</span>
        </div>
        <p style={{ fontFamily: 'monospace', fontSize: 11, fontWeight: 700, letterSpacing: '0.2em', color: 'rgba(239,68,68,0.7)', textTransform: 'uppercase' }}>ERRO 403 · ACESSO RESTRITO</p>
        <h1 style={{ fontSize: 32, fontWeight: 200, color: 'white', margin: 0 }}>Acesso Negado</h1>
        <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.4)', maxWidth: 400, margin: 0 }}>Você não possui acesso ao Módulo de Gestão de Pessoas.</p>
        <button onClick={() => router.push('/dashboard')} style={{ marginTop: 16, padding: '12px 28px', background: 'rgba(16,185,129,0.9)', border: 'none', borderRadius: 10, color: 'white', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
          ← Voltar
        </button>
      </div>
    )
  }

  if (!mounted) return <div style={{ minHeight: '100vh', background: isDirectFormPage ? '#f8fafc' : '#0A0F24' }} />

  const userPerfilObj = resolveUserPerfil(perfis, currentUserPerfil, currentUser)
  const isFamily = currentUser?.perfil === 'Família' || currentUser?.cargo === 'Aluno' || currentUser?.cargo === 'Responsável'
  const hasModuleAccess = Boolean(currentUser && !isFamily && (userPerfilObj ? !userPerfilObj.bloqueadoGestaoPessoas : true))

  // Para páginas diretas de formulários quando o usuário não possui permissão ao módulo GP:
  // Renderiza a página do formulário sem a barra lateral do RH
  if (isDirectFormPage && !hasModuleAccess) {
    return (
      <div style={{ minHeight: '100vh', width: '100vw', overflowY: 'auto', background: '#f8fafc' }}>
        {children}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', height: '100vh', width: '100vw', overflow: 'hidden', background: '#f8fafc' }}>
      <PeopleSidebar />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative' }}>
        <main style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', paddingBottom: isMobile ? 'calc(env(safe-area-inset-bottom, 0px) + 85px)' : 0 }}>
          {children}
        </main>
      </div>
    </div>
  )
}


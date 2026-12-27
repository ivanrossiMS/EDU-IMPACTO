'use client'
import { performLogout } from "@/lib/auth/logout";

import { motion, AnimatePresence } from 'framer-motion'
import { compressImage } from '@/lib/mediaCompressor'
import { uploadFileToSupabase } from '@/lib/upload/uploadClient'
import { 
  LayoutDashboard, 
  BookOpen, 
  Users,
  Bell,
  MessageCircle,
  Inbox,
  Image as ImageIcon,
  Calendar,
  FileText, 
  DollarSign, 
  ClipboardList, 
  Grid,
  Settings, 
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  LogOut,
  Sparkles,
  Sun,
  Moon,
  MessageSquare,
  BarChart2,
  AlertTriangle,
  GraduationCap,
  UserCog,
  Camera,
  Loader2,
  MonitorSmartphone,
  Radio,
  FileCheck2,
  UserCircle,
  ArrowLeftRight,
  ShieldCheck,
  Gamepad2
} from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { useApp, saveSetting } from '@/lib/context'
import { useIsMobile } from '@/lib/hooks/useIsMobile'

const SIDEBAR_LAYOUT_STYLES = `
  .no-scrollbar::-webkit-scrollbar { display: none; }
  .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
  .ad-nav-mobile-wrapper { display: none; }
  .ad-nav-desktop-wrapper { display: block; height: 100%; }
  .ad-play-badge {
    line-height: 1;
    text-box: trim-both cap alphabetic;
  }
  @keyframes adPlayBadgePulse {
    0%, 100% { transform: scale(1); opacity: 1; }
    50% { transform: scale(1.25); opacity: 0.65; }
  }
  .ad-play-badge-dot {
    animation: adPlayBadgePulse 1.8s ease-in-out infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    .ad-play-badge-dot { animation: none; }
  }
  @media (max-width: 768px) {
    .ad-nav-mobile-wrapper { display: block; }
    .ad-nav-desktop-wrapper { display: none; }
  }
`
import { UserAvatar } from '@/components/UserAvatar'
import { useAgendaDigital } from '@/lib/agendaDigitalContext'
import { useQuery } from '@tanstack/react-query'
import { TrocarModuloModal } from '@/components/layout/TrocarModuloModal'
import { isFamilyOrStudent, isStandaloneStudentSession } from '@/lib/auth/moduleRouting'
import { triggerHaptic } from '@/lib/utils/haptics'
import { useEquipeMenuPermissions } from '@/lib/agenda/useEquipeMenuPermissions'
import { getColaboradorSidebarPageKey, getSidebarMenuPageKey } from '@/lib/agenda/equipePerfis'
import { useImpactoPlayBadge } from '../hooks/useImpactoPlayBadge'

const menuItems = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, href: '/agenda-digital/admin' },
  { id: 'turmas', label: 'Turmas', icon: BookOpen, href: '/agenda-digital/admin/turmas' },
  { id: 'pessoas', label: 'Usuários', icon: Users, href: '/agenda-digital/admin/pessoas' },
  { id: 'espelhar', label: 'Espelhar Agenda', icon: MonitorSmartphone, href: '/agenda-digital/admin/espelhar' },
  { id: 'chat', label: 'Chat & Moderação', icon: MessageSquare, href: '/agenda-digital/admin/chat' },
  { id: 'comunicados', label: 'Comunicados', icon: Bell, href: '/agenda-digital/admin/comunicados' },
  { id: 'autorizacoes', label: 'Autorizações', icon: ShieldCheck, href: '/agenda-digital/admin/autorizacoes' },
  { id: 'momentos', label: 'Galeria', icon: ImageIcon, href: '/agenda-digital/admin/momentos' },
  { id: 'calendario', label: 'Calendário', icon: Calendar, href: '/agenda-digital/admin/calendario' },
  { id: 'relatorios', label: 'Relatórios/Formulários', icon: FileText, href: '/agenda-digital/admin/relatorios' },
  { id: 'cobrancas', label: 'Cobranças', icon: DollarSign, href: '/agenda-digital/admin/cobrancas' },
  { id: 'push-teste', label: 'Testar Notificações', icon: Radio, href: '/agenda-digital/admin/push-teste' },
  { id: 'ajustes', label: 'Ajustes', icon: Settings, href: '/agenda-digital/admin/ajustes' },
]

function abbreviateName(name: string) {
  if (!name) return '';
  const parts = name.trim().split(' ');
  if (parts.length <= 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1]}`;
}

export function ADSidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  
  const espelharRespId = searchParams?.get('espelhar_responsavel')
  const espelharAluno = searchParams?.get('espelhar_aluno') === 'true'
  const espelharColabId = searchParams?.get('espelhar_colaborador')
  const espelharColabNome = searchParams?.get('espelhar_nome')
  const espelharColabCargo = searchParams?.get('espelhar_cargo')
  const espelharColabFoto = searchParams?.get('espelhar_foto')
  const espelharColabPerfil = searchParams?.get('espelhar_perfil')
  const isMirroring = !!espelharRespId || espelharAluno || !!espelharColabId

  const { currentUser, setCurrentUser, setLoadingPath } = useApp()
  const { adConfig } = useAgendaDigital()
  const {
    canAccessColaboradorPage,
    canAccessAdminPage,
    hasAnyAdminPageAccess,
    isRoleAdmin,
  } = useEquipeMenuPermissions()
  const isMobile = useIsMobile()
  const [isCollapsed, setIsCollapsed] = useState(false)

  const mirrorParamsStr = useMemo(() => {
    if (!isMirroring) return ''
    const params = new URLSearchParams()
    if (espelharRespId) params.append('espelhar_responsavel', espelharRespId)
    if (espelharAluno) params.append('espelhar_aluno', 'true')
    if (espelharColabId) params.append('espelhar_colaborador', espelharColabId)
    if (espelharColabNome) params.append('espelhar_nome', espelharColabNome)
    if (espelharColabCargo) params.append('espelhar_cargo', espelharColabCargo)
    if (espelharColabFoto) params.append('espelhar_foto', espelharColabFoto)
    if (espelharColabPerfil) params.append('espelhar_perfil', espelharColabPerfil)
    return params.toString()
  }, [isMirroring, espelharRespId, espelharAluno, espelharColabId, espelharColabNome, espelharColabCargo, espelharColabFoto, espelharColabPerfil])

  const appendMirrorParams = useCallback((href: string) => {
    if (!mirrorParamsStr) return href
    return href.includes('?') ? `${href}&${mirrorParamsStr}` : `${href}?${mirrorParamsStr}`
  }, [mirrorParamsStr])

  const baseRespId = (currentUser as any)?.responsavel_id || (currentUser as any)?.dados?.responsavel_id || (currentUser as any)?.user_metadata?.responsavel_id || currentUser?.id || ''
  const respId = espelharRespId || baseRespId
  const isAlunoLogado = Boolean(
    espelharAluno ||
    isStandaloneStudentSession(currentUser as any)
  )

  // Extrair ID do aluno ou rota de colaborador (ex: /agenda-digital/4697/... ou /agenda-digital/colaborador/...)
  const segments = pathname.split('/')
  const nonSlugSegments = ['admin', 'selecionar-aluno', 'selecionar-perfil-admin']
  const isSlugPath = segments[1] === 'agenda-digital' && segments[2] && !nonSlugSegments.includes(segments[2])
  const alunoId = isSlugPath ? segments[2] : ''

  const playMirrorMode = espelharAluno ? 'student' : espelharRespId ? 'guardian' : null

  const playBadge = useImpactoPlayBadge({
    alunoId,
    enabled: Boolean(alunoId && alunoId !== 'colaborador' && adConfig?.permissoes?.visualizarImpactoPlay !== false),
    isMirroring,
    mirrorMode: playMirrorMode,
    espelharRespId,
    pathname,
  })

  const { data: profileData } = useQuery({
    queryKey: ['agenda', 'perfil-acesso', alunoId, respId, isAlunoLogado],
    queryFn: async () => {
       if (!alunoId || !respId || alunoId === 'colaborador') return null;
       const res = await fetch(`/api/agenda/perfil-acesso?slug=${alunoId}&responsavel_id=${respId}&is_aluno_profile=${isAlunoLogado}`);
       if (!res.ok) throw new Error('Falha ao carregar perfil');
       return res.json();
    },
    enabled: !!(alunoId && alunoId !== 'colaborador' && respId),
    staleTime: 5 * 60 * 1000,
  })

  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const [canScrollRight, setCanScrollRight] = useState(true)

  const p = (currentUser?.perfil || '').toLowerCase();
  const c = (currentUser?.cargo || '').toLowerCase();
  const isFamily = p.includes('família') || p.includes('familia') || c.includes('aluno') || c.includes('responsável') || c.includes('responsavel')
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false)
  const [isTrocarModuloOpen, setIsTrocarModuloOpen] = useState(false)

  const isAdminUser = [
    'Direção',
    'Administrador',
    'Diretor Geral',
    'Administrador Master'
  ].includes(currentUser?.perfil || '') || [
    'Direção',
    'Administrador',
    'Diretor Geral',
    'Administrador Master'
  ].includes(currentUser?.cargo || '')

  const isCollaboratorAgenda = pathname?.startsWith('/agenda-digital/colaborador') || alunoId === 'colaborador'
  const isAdminSection = pathname?.startsWith('/agenda-digital/admin')
  const canSwitchAdminProfile = Boolean(isAdminUser || isRoleAdmin || hasAnyAdminPageAccess)
  const shouldShowSwitchProfile = Boolean(
    (!isCollaboratorAgenda && (canSwitchAdminProfile || isAdminSection)) ||
    (isCollaboratorAgenda && !isMirroring && canSwitchAdminProfile)
  )
  const canOpenColabProfile = canAccessColaboradorPage('perfil')

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !currentUser) return
    
    setIsUploadingPhoto(true)
    try {
      const fileToUpload = await compressImage(file, {
        maxWidth: 300,
        maxHeight: 300,
        quality: 0.85,
        format: 'image/webp'
      });

      const uploadRes = await uploadFileToSupabase({
        bucket: 'comunicados-midia',
        folder: 'avatars',
        file: fileToUpload,
        usageType: 'fixed'
      })

      if (!uploadRes.ok || !uploadRes.url) {
        throw new Error(uploadRes.error || 'Falha no envio da foto.')
      }

      const fotoUrl = uploadRes.url
      
      const updateReq = await fetch('/api/user-photo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ userId: currentUser.id, fotoUrl })
      })

      if (!updateReq.ok) {
        const updateErr = await updateReq.json().catch(() => ({}))
        throw new Error(updateErr.error || 'Erro ao salvar a foto de perfil.')
      }

      saveSetting(`edu-user-photo-${currentUser.id}`, fotoUrl)
      if (currentUser.system_user_id && currentUser.system_user_id !== currentUser.id) {
        saveSetting(`edu-user-photo-${currentUser.system_user_id}`, fotoUrl)
      }
      setCurrentUser({ ...currentUser, foto: fotoUrl })
      
    } catch (err: any) {
      alert('Erro ao atualizar foto: ' + err.message)
    } finally {
      setIsUploadingPhoto(false)
    }
  }



  const mobileTabs = useMemo(() => {
    // On student/family slug paths, always show only family tabs — never admin tabs
    if (!isFamily && !isSlugPath && alunoId !== "colaborador" && !alunoId) {
      return [
        { id: 'dashboard', label: 'Início', icon: LayoutDashboard, href: '/agenda-digital/admin' },
        { id: 'turmas', label: 'Turmas', icon: BookOpen, href: '/agenda-digital/admin/turmas' },
        { id: 'pessoas', label: 'Usuários', icon: Users, href: '/agenda-digital/admin/pessoas' },
        { id: 'espelhar', label: 'Espelhar', icon: MonitorSmartphone, href: '/agenda-digital/admin/espelhar' },
        { id: 'chat', label: 'Chat', icon: MessageSquare, href: '/agenda-digital/admin/chat' },
        { id: 'comunicados', label: 'comunicados', icon: Bell, href: '/agenda-digital/admin/comunicados' },
        { id: 'autorizacoes', label: 'Autorizações', icon: ShieldCheck, href: '/agenda-digital/admin/autorizacoes' },
        { id: 'momentos', label: 'Galeria', icon: ImageIcon, href: '/agenda-digital/admin/momentos' },
        { id: 'calendario', label: 'Agenda', icon: Calendar, href: '/agenda-digital/admin/calendario' },
        { id: 'relatorios', label: 'Relatórios', icon: FileText, href: '/agenda-digital/admin/relatorios' },
        { id: 'cobrancas', label: 'Cobranças', icon: DollarSign, href: '/agenda-digital/admin/cobrancas' },
        { id: 'push-teste', label: 'Testar Push', icon: Radio, href: '/agenda-digital/admin/push-teste' },
        { id: 'ajustes', label: 'Ajustes', icon: Settings, href: '/agenda-digital/admin/ajustes' },
        { id: 'modulos', label: 'Trocar Módulo', icon: Grid, href: '/login?step=choose_system' }
      ].filter(item => {
        if (item.id === 'modulos') return true
        const pageKey = getSidebarMenuPageKey(item.id)
        return pageKey ? canAccessAdminPage(pageKey) : true
      })
    }
    if (alunoId) {
      const perms = adConfig?.permissoes
      return [
        { id: 'comunicados', label: 'comunicados', icon: Bell, href: `/agenda-digital/${alunoId}/comunicados` },
        { id: 'momentos', label: 'Galeria', icon: ImageIcon, href: `/agenda-digital/${alunoId}/momentos` },
        { id: 'calendario', label: 'Agenda', icon: Calendar, href: `/agenda-digital/${alunoId}/calendario` },
        { id: 'financeiro', label: 'Financeiro', icon: DollarSign, href: `/agenda-digital/${alunoId}/financeiro` },
        { id: 'frequencia', label: 'Frequência', icon: BarChart2, href: `/agenda-digital/${alunoId}/frequencia` },
        { id: 'ocorrencias', label: 'Ocorrências', icon: AlertTriangle, href: `/agenda-digital/${alunoId}/ocorrencias` },
        { id: 'notas', label: 'Notas', icon: GraduationCap, href: `/agenda-digital/${alunoId}/notas` },
        { id: 'provas-online', label: 'Provas Online', icon: FileCheck2, href: `/agenda-digital/${alunoId}/provas-online` },
        { id: 'impacto-play', label: 'Impacto Play', icon: Gamepad2, href: `/impacto-play?alunoId=${alunoId}` },
        { id: 'perfil', label: 'Perfil', icon: UserCog, href: `/agenda-digital/${alunoId}/perfil` },
        { id: 'modulos', label: 'Trocar Módulo', icon: Grid, href: '/login?step=choose_system' }
      ].filter(item => {
        if (alunoId === 'colaborador') {
          if (item.id === 'impacto-play') return false
          if (item.id === 'modulos') return true
          const colabKey = getColaboradorSidebarPageKey(item.id)
          return colabKey ? canAccessColaboradorPage(colabKey) : false
        }
        // Ocultar sempre "Trocar Módulo" na visão de aluno/família
        if (item.label === 'Trocar Módulo') return false
        if (item.label === 'Financeiro' && perms?.visualizarFinanceiro === false) return false
        if (item.label === 'Frequência' && perms?.visualizarFrequencia === false) return false
        if (item.label === 'Ocorrências' && perms?.visualizarOcorrencias === false) return false
        if (item.label === 'Notas' && perms?.visualizarNotas === false) return false
        if (item.label === 'Provas Online' && perms?.visualizarProvasOnline === false) return false
        if (item.id === 'impacto-play' && perms?.visualizarImpactoPlay === false) return false
        return true
      })
    }
    return []
  }, [isFamily, isSlugPath, alunoId, adConfig?.permissoes, canAccessAdminPage, canAccessColaboradorPage])

  useEffect(() => {
    const handleScroll = () => {
      if (scrollContainerRef.current) {
        const { scrollLeft, scrollWidth, clientWidth } = scrollContainerRef.current
        const nextCanScroll = scrollLeft < scrollWidth - clientWidth - 5
        setCanScrollRight(prev => (prev === nextCanScroll ? prev : nextCanScroll))
      }
    }
    
    const el = scrollContainerRef.current
    let initTimer: ReturnType<typeof setTimeout> | null = null
    if (el) {
      el.addEventListener('scroll', handleScroll, { passive: true })
      initTimer = setTimeout(handleScroll, 100)
    }
    return () => {
      if (el) el.removeEventListener('scroll', handleScroll)
      if (initTimer) clearTimeout(initTimer)
    }
  }, [alunoId])

    return (
      <>
      <div className="ad-nav-mobile-wrapper">
        <div style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
          borderTop: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: '24px 24px 0 0',
          zIndex: 9999,
          boxShadow: '0 -6px 22px rgba(0, 0, 0, 0.45)',
          display: 'block',
          overflow: 'hidden',
          paddingBottom: 'env(safe-area-inset-bottom)'
        }}>
          {/* Indicador estático leve de rolagem */}
          {canScrollRight && (
            <div
              style={{
                position: 'absolute',
                top: 0, bottom: 0, right: 0,
                width: '44px',
                background: 'linear-gradient(to right, transparent, rgba(15, 23, 42, 0.96))',
                pointerEvents: 'none',
                zIndex: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                paddingRight: '6px'
              }}
            >
              <ChevronRight size={18} color="white" strokeWidth={2.5} />
            </div>
          )}

          <div ref={scrollContainerRef} className="no-scrollbar" style={{
            display: 'flex',
            alignItems: 'center',
            overflowX: 'auto',
            padding: '12px 16px 8px 16px',
            width: '100%',
            gap: 0,
            scrollSnapType: 'x mandatory',
            WebkitOverflowScrolling: 'touch'
          }}>
            {mobileTabs.map((item, idx) => {
              const isActive = pathname === item.href || (item.href !== '/agenda-digital' && pathname.startsWith(item.href))
              
              return (
                <div key={item.id} style={{ display: 'flex', alignItems: 'center', minWidth: '76px', scrollSnapAlign: 'start', zIndex: 1, position: 'relative' }}>
                  {idx > 0 && (
                    <div style={{ position: 'absolute', left: 0, width: 1, height: 28, background: 'rgba(255,255,255,0.15)' }} />
                  )}
                  <Link 
                    href={appendMirrorParams(item.href)} 
                    onClick={(e) => {
                      void triggerHaptic('selection')
                      if (item.id === 'modulos') {
                        e.preventDefault()
                        window.location.href = '/login?step=choose_system'
                      }
                    }}
                    style={{ textDecoration: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, gap: 4, position: 'relative', overflow: 'visible' }}>
                    <div
                      style={{
                        position: 'relative',
                        width: 36, height: 36,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        color: 'white',
                      }}
                    >
                      {isActive && (
                        <div
                          style={{
                            position: 'absolute',
                            width: 44, height: 44,
                            borderRadius: '50%',
                            background: 'radial-gradient(circle, rgba(121,40,202,0.5) 0%, transparent 70%)',
                            zIndex: 0
                          }}
                        />
                      )}
                      <item.icon size={20} strokeWidth={isActive ? 2.5 : 2} style={{ zIndex: 1 }} />
                      {item.id === 'impacto-play' && playBadge.totalPendingCount > 0 && (
                        <span
                          className="ad-play-badge"
                          aria-label={playBadge.summaryLabel}
                          title={playBadge.summaryLabel}
                          style={{
                            position: 'absolute',
                            top: -4,
                            right: -7,
                            minWidth: 18,
                            height: 18,
                            padding: '0 4px',
                            borderRadius: 9999,
                            background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                            color: '#ffffff',
                            fontSize: 10,
                            fontWeight: 800,
                            lineHeight: 1,
                            fontVariantNumeric: 'tabular-nums',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            border: '2px solid #0f172a',
                            boxShadow: '0 2px 10px rgba(239, 68, 68, 0.7)',
                            zIndex: 3,
                          }}
                        >
                          {playBadge.totalPendingCount > 99 ? '99+' : playBadge.totalPendingCount}
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: 9, fontWeight: isActive ? 800 : 500, color: 'white', textTransform: 'uppercase', letterSpacing: 0.3, whiteSpace: 'nowrap' }}>
                      {item.label}
                    </span>
                    
                    {isActive && (
                      <div
                        style={{
                          position: 'absolute',
                          bottom: -6,
                          width: 14,
                          height: 3,
                          borderRadius: 2,
                          background: '#a855f7',
                        }}
                      />
                    )}
                  </Link>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      
      {!isMobile && (
      <div className="ad-nav-desktop-wrapper" style={{ height: '100%' }}>
      <motion.aside
      initial={false}
      animate={{ width: isCollapsed ? 90 : 280 }}
      transition={{ type: 'spring', stiffness: 200, damping: 25 }}
      style={{
        height: '100vh',
        background: 'linear-gradient(165deg, #0f1129 0%, #060814 100%)',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        zIndex: 50,
        overflow: 'hidden',
        borderRight: '1px solid rgba(255,255,255,0.08)'
      }}
    >
      {/* GLOW ATMOSPHERE - Matching the image's nebula/cosmic feel */}
      <div style={{ position: 'absolute', top: '-10%', left: '-20%', width: '100%', height: '60%', background: 'radial-gradient(circle, rgba(121, 40, 202, 0.15) 0%, transparent 70%)', zIndex: 0, pointerEvents: 'none', filter: 'blur(40px)' }} />
      <div style={{ position: 'absolute', bottom: '-10%', right: '-20%', width: '100%', height: '60%', background: 'radial-gradient(circle, rgba(0, 210, 255, 0.1) 0%, transparent 70%)', zIndex: 0, pointerEvents: 'none', filter: 'blur(40px)' }} />
      <div style={{ position: 'absolute', top: '30%', left: '40%', width: '80%', height: '50%', background: 'radial-gradient(circle, rgba(255, 0, 128, 0.05) 0%, transparent 70%)', zIndex: 0, pointerEvents: 'none', filter: 'blur(60px)' }} />
      
      {/* VERY SUBTLE EDGE NEON LIGHT */}
      <div style={{ position: 'absolute', top: 0, left: 0, bottom: 0, width: 1.5, background: 'linear-gradient(to bottom, transparent, #FF0080, #7928CA, #00D2FF, transparent)', opacity: 0.4 }} />

      <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', height: '100%' }}>
          {/* Header / Logo */}
          <div style={{ padding: '40px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            {!isCollapsed && (
              <motion.div 
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                style={{ display: 'flex', alignItems: 'center', gap: 14 }}
              >
                <div style={{ position: 'relative', width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                   {/* Background Glow for Logo */}
                   <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg, #FF0080, #7928CA)', borderRadius: 14, opacity: 0.3, filter: 'blur(12px)' }} />
                   <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
                      <path d="M10 32L18 8L26 32" stroke="#FF0080" strokeWidth="4.5" strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 8px #FF0080)' }} />
                      <path d="M24 32L32 8L40 32" stroke="#00D2FF" strokeWidth="4.5" strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 8px #00D2FF)' }} />
                   </svg>
                </div>
                <div>
                   <div style={{ fontSize: 11, fontWeight: 800, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.18em', textTransform: 'uppercase' }}>Colégio</div>
                   <div style={{ fontSize: 22, fontWeight: 900, color: 'white', letterSpacing: '0.01em', marginTop: -2 }}>IMPACTO</div>
                </div>
              </motion.div>
            )}
            
            <button 
              onClick={() => setIsCollapsed(!isCollapsed)}
              style={{ 
                width: 40, height: 40, borderRadius: '50%', 
                background: 'rgba(255, 255, 255, 0.08)', 
                border: '1px solid rgba(255, 255, 255, 0.15)', 
                display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
                color: 'white', transition: 'all 0.3s',
                boxShadow: '0 0 20px rgba(0,210,255,0.15)'
              }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.15)'}
              onMouseLeave={e => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)'}
            >
              <motion.div animate={{ rotate: isCollapsed ? 180 : 0 }}>
                <ChevronLeft size={20} />
              </motion.div>
            </button>
          </div>

          {/* Navigation */}
          <div style={{ flex: 1, padding: '0 16px', overflowY: 'auto', overflowX: 'hidden' }} className="no-scrollbar">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {/* Seção ERP/Admin — hidden on student slug paths; only shown on /agenda-digital/admin/* */}
              {!isFamily && !isSlugPath && alunoId !== "colaborador" && menuItems
                .filter(item => {
                  const pageKey = getSidebarMenuPageKey(item.id)
                  return pageKey ? canAccessAdminPage(pageKey) : true
                })
                .map((item) => {
                const isActive = pathname === item.href || (item.href !== '/agenda-digital' && pathname.startsWith(item.href))
                return (
                  <Link key={item.id} href={item.href} onClick={() => void triggerHaptic('selection')} style={{ textDecoration: 'none' }}>
                    <motion.div
                      whileHover={{ x: 6, background: 'rgba(255,255,255,0.04)' }}
                      whileTap={{ scale: 0.98 }}
                      style={{
                        padding: isCollapsed ? '12px' : '12px 20px',
                        borderRadius: 20,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 16,
                        position: 'relative',
                        background: isActive ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0)',
                        border: isActive ? '1px solid rgba(121, 40, 202, 0.5)' : '1px solid transparent',
                        color: isActive ? 'white' : 'rgba(255,255,255,0.5)',
                        cursor: 'pointer',
                        transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
                        boxShadow: isActive ? '0 8px 32px rgba(0,0,0,0.3), 0 0 15px rgba(121, 40, 202, 0.2)' : 'none'
                      }}
                    >
                      <div style={{ 
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        color: isActive ? '#FF0080' : 'inherit',
                        filter: isActive ? 'drop-shadow(0 0 10px #FF0080)' : 'none',
                        position: 'relative'
                      }}>
                        <item.icon size={18} strokeWidth={2} />
                      </div>
                      
                      {!isCollapsed && (
                        <span style={{ 
                          fontWeight: 400, 
                          fontSize: 13, 
                          letterSpacing: '0.01em',
                          textTransform: 'uppercase'
                        }}>
                          {item.label}
                        </span>
                      )}

                      {isActive && !isCollapsed && (
                        <div style={{ marginLeft: 'auto', opacity: 0.4 }}>
                           <ChevronRight size={18} />
                        </div>
                      )}
                    </motion.div>
                  </Link>
                )
              })}

              {/* Nova Seção: Agenda Digital / Portal do Responsável */}
              {alunoId && (
                <>
                  {!isFamily && <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '16px 0' }} />}
                  {!isCollapsed ? (
                    <div style={{ 
                      fontSize: 10, 
                      fontWeight: 800, 
                      color: 'rgba(255,255,255,0.3)', 
                      letterSpacing: '0.15em', 
                      textTransform: 'uppercase',
                      padding: '8px 20px 4px 20px'
                    }}>
                      Agenda Digital
                    </div>
                  ) : (
                    <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '8px 0' }} />
                  )}

                  {[
                    { label: 'Comunicados', href: `/agenda-digital/${alunoId}/comunicados`, icon: Bell },
                    { label: 'Galeria', href: `/agenda-digital/${alunoId}/momentos`, icon: ImageIcon },
                    { label: 'Calendário', href: `/agenda-digital/${alunoId}/calendario`, icon: Calendar },
                    { label: 'Financeiro', href: `/agenda-digital/${alunoId}/financeiro`, icon: DollarSign },
                    { label: 'Frequência', href: `/agenda-digital/${alunoId}/frequencia`, icon: BarChart2 },
                    { label: 'Ocorrências', href: `/agenda-digital/${alunoId}/ocorrencias`, icon: AlertTriangle },
                    { label: 'Notas', href: `/agenda-digital/${alunoId}/notas`, icon: GraduationCap },
                    { label: 'Provas Online', href: `/agenda-digital/${alunoId}/provas-online`, icon: FileCheck2 },
                    { label: 'Impacto Play', href: `/impacto-play?alunoId=${alunoId}`, icon: Gamepad2 },
                    { label: 'Meu Perfil', href: `/agenda-digital/${alunoId}/perfil`, icon: UserCog },
                  ].filter(item => {
                    if (alunoId === 'colaborador') {
                      if (item.label === 'Impacto Play') return false
                      const colabKey = getColaboradorSidebarPageKey(item.label)
                      return colabKey ? canAccessColaboradorPage(colabKey) : false
                    }
                    
                    let isFin = false;
                    if (currentUser?.perfil === 'Administrador' || currentUser?.perfil === 'Gestor' || currentUser?.perfil === 'Direção' || currentUser?.perfil === 'Secretaria') {
                       isFin = true;
                    } else if (profileData?.vinculo) {
                       isFin = !!profileData.vinculo.resp_financeiro;
                    }

                    if (item.label === 'Financeiro') {
                       if (adConfig?.permissoes?.visualizarFinanceiro === false) return false;
                    }
                    if (item.label === 'Frequência' && adConfig?.permissoes?.visualizarFrequencia === false) return false
                    if (item.label === 'Ocorrências' && adConfig?.permissoes?.visualizarOcorrencias === false) return false
                    if (item.label === 'Notas' && adConfig?.permissoes?.visualizarNotas === false) return false
                    if (item.label === 'Provas Online' && adConfig?.permissoes?.visualizarProvasOnline === false) return false
                    if (item.label === 'Impacto Play' && adConfig?.permissoes?.visualizarImpactoPlay === false) return false
                    return true
                  }).map((item, idx) => {
                    const isActive = pathname.startsWith(item.href)
                    const isPlayItem = item.label === 'Impacto Play'
                    const showPlayBadge = isPlayItem && playBadge.totalPendingCount > 0
                    return (
                      <Link 
                        key={idx} 
                        href={appendMirrorParams(item.href)} 
                        title={showPlayBadge ? playBadge.summaryLabel : undefined}
                        onClick={(e) => {
                          void triggerHaptic('selection')
                          if (item.label === 'Trocar Módulo' || (item as any).id === 'modulos') {
                            e.preventDefault()
                            window.location.href = '/login?step=choose_system'
                          }
                        }}
                        style={{ textDecoration: 'none' }}>
                        <motion.div
                          whileHover={{ x: 6, background: 'rgba(255,255,255,0.04)' }}
                          whileTap={{ scale: 0.98 }}
                          style={{
                            padding: isCollapsed ? '12px' : '12px 20px',
                            borderRadius: 20,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 16,
                            position: 'relative',
                            background: isActive ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0)',
                            border: isActive ? '1px solid rgba(0, 210, 255, 0.5)' : '1px solid transparent',
                            color: isActive ? 'white' : 'rgba(255,255,255,0.5)',
                            cursor: 'pointer',
                            transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
                            boxShadow: isActive ? '0 8px 32px rgba(0,0,0,0.3), 0 0 15px rgba(0, 210, 255, 0.2)' : 'none'
                          }}
                        >
                          <div style={{ 
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            color: isActive ? '#00D2FF' : 'inherit',
                            filter: isActive ? 'drop-shadow(0 0 10px #00D2FF)' : 'none',
                            position: 'relative'
                          }}>
                            <item.icon size={18} strokeWidth={2} />
                            {isCollapsed && showPlayBadge && (
                              <span
                                className="ad-play-badge"
                                aria-label={playBadge.summaryLabel}
                                style={{
                                  position: 'absolute',
                                  top: -7,
                                  right: -8,
                                  minWidth: 18,
                                  height: 18,
                                  padding: '0 4px',
                                  borderRadius: 9999,
                                  background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                                  color: '#ffffff',
                                  fontSize: 10,
                                  fontWeight: 800,
                                  lineHeight: 1,
                                  fontVariantNumeric: 'tabular-nums',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  border: '2px solid #0b0e22',
                                  boxShadow: '0 0 10px rgba(239, 68, 68, 0.65)',
                                }}
                              >
                                {playBadge.totalPendingCount > 99 ? '99+' : playBadge.totalPendingCount}
                              </span>
                            )}
                          </div>
                          
                          {!isCollapsed && (
                            <span style={{ 
                              fontWeight: 400, 
                              fontSize: 13, 
                              letterSpacing: '0.01em',
                              textTransform: 'uppercase'
                            }}>
                              {item.label}
                            </span>
                          )}

                          {!isCollapsed && (showPlayBadge || isActive) && (
                            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
                              {showPlayBadge && (
                                <span
                                  className="ad-play-badge"
                                  aria-label={playBadge.summaryLabel}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 5,
                                    minWidth: 22,
                                    height: 22,
                                    padding: '0 7px',
                                    borderRadius: 9999,
                                    background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                                    color: '#ffffff',
                                    fontSize: 11,
                                    fontWeight: 800,
                                    lineHeight: 1,
                                    fontVariantNumeric: 'tabular-nums',
                                    border: '1px solid rgba(254, 202, 202, 0.5)',
                                    boxShadow: '0 0 12px rgba(239, 68, 68, 0.55)',
                                  }}
                                >
                                  <span
                                    aria-hidden="true"
                                    className="ad-play-badge-dot"
                                    style={{
                                      width: 6,
                                      height: 6,
                                      borderRadius: '50%',
                                      background: '#fecaca',
                                    }}
                                  />
                                  <span>{playBadge.totalPendingCount > 99 ? '99+' : playBadge.totalPendingCount}</span>
                                </span>
                              )}
                              {isActive && (
                                <div style={{ opacity: 0.4 }}>
                                  <ChevronRight size={18} />
                                </div>
                              )}
                            </div>
                          )}
                        </motion.div>
                      </Link>
                    )
                  })}
                </>
              )}
            </div>
          {/* User Profile / Ações Rápidas Footer */}
          <div style={{ padding: '16px 12px', borderTop: '1px solid rgba(255, 255, 255, 0.05)' }}>
            {(() => {
              const espelharRespId = searchParams?.get('espelhar_responsavel');
              const espelharAluno = searchParams?.get('espelhar_aluno') === 'true';
              const espelharColabId = searchParams?.get('espelhar_colaborador');
              const espelharColabNome = searchParams?.get('espelhar_nome');
              const espelharColabCargo = searchParams?.get('espelhar_cargo');
              const espelharColabFoto = searchParams?.get('espelhar_foto');
              const isMirroring = !!(espelharRespId || espelharAluno || espelharColabId);
              
              const mirroredResp = espelharRespId && profileData?.aluno?.responsaveis ? profileData.aluno.responsaveis.find((r: any) => String(r.id) === String(espelharRespId)) : null;
              const displayNome = isMirroring ? (espelharAluno ? (profileData?.aluno?.nome || 'Aluno') : (espelharColabId ? (espelharColabNome || 'Colaborador') : (mirroredResp?.nome || 'Responsável'))) : (currentUser?.nome || 'Usuário');
              const displayFoto = isMirroring ? (espelharAluno ? profileData?.aluno?.foto : (espelharColabId ? espelharColabFoto : (mirroredResp?.foto || null))) : currentUser?.foto;
              const displayId = isMirroring ? (espelharAluno ? profileData?.aluno?.id : (espelharColabId ? espelharColabId : (mirroredResp?.id || 'r'))) : currentUser?.id;
              const displayCargo = isMirroring ? (espelharAluno ? 'ALUNO' : (espelharColabId ? (espelharColabCargo || 'COLABORADOR') : 'RESPONSÁVEL')) : (currentUser?.cargo || currentUser?.perfil || 'Colaborador');

              const normalizedCargo = (displayCargo || '')
                .trim()
                .toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '');

              const isResponsibleOrStudent = Boolean(
                isFamily ||
                isAlunoLogado ||
                isFamilyOrStudent(currentUser) ||
                espelharAluno ||
                Boolean(espelharRespId) ||
                normalizedCargo === 'responsavel' ||
                normalizedCargo === 'aluno' ||
                normalizedCargo === 'familia'
              );

              return (
                <div 
                  style={{
                    background: 'rgba(255, 255, 255, 0.04)',
                    backdropFilter: 'blur(16px)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    borderRadius: 20,
                    padding: isCollapsed ? '10px 6px' : (isResponsibleOrStudent ? '12px' : '12px 12px 10px'),
                    display: 'flex',
                    flexDirection: 'column',
                    gap: isResponsibleOrStudent ? 0 : 10,
                    boxShadow: '0 10px 30px rgba(0,0,0,0.3)',
                    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
                  }}
                >
                  {/* Top row: Avatar + Name/Role + Notification */}
                  <div 
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      width: '100%',
                      justifyContent: isCollapsed ? 'center' : 'flex-start'
                    }}
                  >
                    <div style={{ position: 'relative', flexShrink: 0 }}>
                      <UserAvatar 
                        key={displayFoto || 'default'}
                        userId={displayId} 
                        name={displayNome} 
                        fotoUrl={displayFoto}
                        size={isCollapsed ? 36 : 40} 
                        style={{ borderRadius: 12, border: '1px solid rgba(255,255,255,0.12)', opacity: isUploadingPhoto ? 0.5 : 1 }} 
                      />
                      {isUploadingPhoto && (
                        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Loader2 className="animate-spin" size={14} color="#fff" />
                        </div>
                      )}
                      <label 
                        style={{ position: 'absolute', inset: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15,23,42,0.85)', opacity: 0, transition: 'opacity 0.2s', borderRadius: 12 }} 
                        onMouseEnter={e => e.currentTarget.style.opacity = '1'} 
                        onMouseLeave={e => e.currentTarget.style.opacity = '0'}
                      >
                        <Camera size={14} color="#fff" />
                        <input type="file" accept="image/*" style={{ display: 'none' }} disabled={isUploadingPhoto} onChange={handlePhotoUpload} />
                      </label>
                      <div style={{ position: 'absolute', bottom: -1, right: -1, width: 10, height: 10, borderRadius: '50%', background: '#10b981', border: '2px solid #060814', boxShadow: '0 0 8px #10b981' }} />
                    </div>
                    
                    {!isCollapsed && (
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 800, color: 'white', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', letterSpacing: '-0.01em' }}>
                          {abbreviateName(displayNome)}
                        </div>
                        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {displayCargo}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Bottom Actions Row: Trocar Perfil / Meu Perfil, Trocar Módulo, Sair - DENTRO DO CARD */}
                  {!isResponsibleOrStudent && (
                    !isCollapsed ? (
                      <div 
                        style={{ 
                          display: 'grid', 
                          gridTemplateColumns: shouldShowSwitchProfile 
                            ? 'minmax(0, 1.25fr) minmax(0, 1fr) minmax(0, 0.85fr)' 
                            : 'repeat(3, 1fr)', 
                          gap: 3, 
                          background: 'rgba(0, 0, 0, 0.22)',
                          padding: '3px',
                          borderRadius: 12,
                          border: '1px solid rgba(255, 255, 255, 0.04)'
                        }}
                      >
                        {/* 1. Trocar Perfil / Meu Perfil */}
                        <motion.button
                          whileHover={{ scale: 1.02, backgroundColor: 'rgba(168, 85, 247, 0.16)', color: '#ffffff' }}
                          whileTap={{ scale: 0.97 }}
                          onClick={() => {
                            if (shouldShowSwitchProfile) {
                              router.push('/agenda-digital/selecionar-perfil-admin');
                            } else if (isCollaboratorAgenda) {
                              router.push(appendMirrorParams(canOpenColabProfile ? '/agenda-digital/colaborador/perfil' : '/meu-perfil'));
                            } else {
                              router.push('/meu-perfil');
                            }
                          }}
                          title={shouldShowSwitchProfile ? "Trocar perfil" : "Meu Perfil"}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 4,
                            padding: '6px 3px',
                            borderRadius: 9,
                            background: 'transparent',
                            border: 'none',
                            color: 'rgba(255, 255, 255, 0.8)',
                            cursor: 'pointer',
                            fontSize: shouldShowSwitchProfile ? 10.5 : 11,
                            fontWeight: 600,
                            letterSpacing: '0.01em',
                            transition: 'all 0.15s ease',
                            whiteSpace: 'nowrap',
                            minWidth: 0
                          }}
                        >
                          {shouldShowSwitchProfile ? (
                            <ArrowLeftRight size={13} color="#a855f7" style={{ filter: 'drop-shadow(0 0 5px rgba(168, 85, 247, 0.4))', flexShrink: 0 }} />
                          ) : (
                            <UserCircle size={14} color="#a855f7" style={{ filter: 'drop-shadow(0 0 5px rgba(168, 85, 247, 0.4))', flexShrink: 0 }} />
                          )}
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {shouldShowSwitchProfile ? 'Trocar perfil' : 'Perfil'}
                          </span>
                        </motion.button>

                        {/* 2. Trocar Módulo */}
                        <motion.button
                          whileHover={{ scale: 1.02, backgroundColor: 'rgba(6, 182, 212, 0.16)', color: '#ffffff' }}
                          whileTap={{ scale: 0.97 }}
                          onClick={() => setIsTrocarModuloOpen(true)}
                          title="Trocar Módulo"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 4,
                            padding: '6px 3px',
                            borderRadius: 9,
                            background: 'transparent',
                            border: 'none',
                            color: 'rgba(255, 255, 255, 0.8)',
                            cursor: 'pointer',
                            fontSize: 10.5,
                            fontWeight: 600,
                            letterSpacing: '0.01em',
                            transition: 'all 0.15s ease',
                            whiteSpace: 'nowrap',
                            minWidth: 0
                          }}
                        >
                          <LayoutDashboard size={13} color="#06b6d4" style={{ filter: 'drop-shadow(0 0 5px rgba(6, 182, 212, 0.4))', flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>Módulos</span>
                        </motion.button>

                        {/* 3. Sair */}
                        <motion.button
                          whileHover={{ scale: 1.02, backgroundColor: 'rgba(244, 63, 94, 0.16)', color: '#ffffff' }}
                          whileTap={{ scale: 0.97 }}
                          onClick={async () => {
                            setLoadingPath('logout')
                            try {
                              await performLogout();
                            } catch (err) {
                              window.location.replace('/login');
                            }
                          }}
                          title="Sair do sistema"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 4,
                            padding: '6px 3px',
                            borderRadius: 9,
                            background: 'transparent',
                            border: 'none',
                            color: 'rgba(255, 255, 255, 0.8)',
                            cursor: 'pointer',
                            fontSize: 10.5,
                            fontWeight: 600,
                            letterSpacing: '0.01em',
                            transition: 'all 0.15s ease',
                            whiteSpace: 'nowrap',
                            minWidth: 0
                          }}
                        >
                          <LogOut size={13} color="#f43f5e" style={{ filter: 'drop-shadow(0 0 5px rgba(244, 63, 94, 0.4))', flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>Sair</span>
                        </motion.button>
                      </div>
                    ) : (
                      <div 
                        style={{ 
                          display: 'flex', 
                          flexDirection: 'column', 
                          alignItems: 'center', 
                          gap: 5, 
                          background: 'rgba(0, 0, 0, 0.22)',
                          padding: '3px',
                          borderRadius: 10,
                          width: '100%' 
                        }}
                      >
                        <motion.button
                          whileHover={{ scale: 1.1, backgroundColor: 'rgba(168, 85, 247, 0.18)' }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => {
                            if (shouldShowSwitchProfile) {
                              router.push('/agenda-digital/selecionar-perfil-admin');
                            } else if (isCollaboratorAgenda) {
                              router.push(appendMirrorParams(canOpenColabProfile ? '/agenda-digital/colaborador/perfil' : '/meu-perfil'));
                            } else {
                              router.push('/meu-perfil');
                            }
                          }}
                          title={shouldShowSwitchProfile ? "Trocar perfil" : "Meu Perfil"}
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 8,
                            background: 'transparent',
                            border: 'none',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            color: '#a855f7'
                          }}
                        >
                          {shouldShowSwitchProfile ? (
                            <ArrowLeftRight size={14} />
                          ) : (
                            <UserCircle size={15} />
                          )}
                        </motion.button>
                        <motion.button
                          whileHover={{ scale: 1.1, backgroundColor: 'rgba(6, 182, 212, 0.18)' }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => setIsTrocarModuloOpen(true)}
                          title="Trocar Módulo"
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 8,
                            background: 'transparent',
                            border: 'none',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            color: '#06b6d4'
                          }}
                        >
                          <LayoutDashboard size={15} />
                        </motion.button>
                        <motion.button
                          whileHover={{ scale: 1.1, backgroundColor: 'rgba(244, 63, 94, 0.18)' }}
                          whileTap={{ scale: 0.95 }}
                          onClick={async () => {
                            setLoadingPath('logout')
                            try {
                              await performLogout();
                            } catch (err) {
                              window.location.replace('/login');
                            }
                          }}
                          title="Sair"
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 8,
                            background: 'transparent',
                            border: 'none',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            color: '#f43f5e'
                          }}
                        >
                          <LogOut size={15} />
                        </motion.button>
                      </div>
                    )
                  )}
                </div>
              );
            })()}
          </div>
          </div>
        </div>
      </motion.aside>
      </div>
      )}
      <style dangerouslySetInnerHTML={{ __html: SIDEBAR_LAYOUT_STYLES }} />
      <TrocarModuloModal 
        isOpen={isTrocarModuloOpen} 
        onClose={() => setIsTrocarModuloOpen(false)} 
      />
      </>
    )
}

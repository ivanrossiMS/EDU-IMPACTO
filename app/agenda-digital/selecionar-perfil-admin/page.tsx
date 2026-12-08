'use client'
import { performLogout } from "@/lib/auth/logout";
import { useApp } from '@/lib/context'
import { getInitials } from '@/lib/utils'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, Briefcase, Sparkles, Shield, LayoutDashboard, Loader2, Target, Settings, Building, Bell, LogOut, ArrowLeft, Users, GraduationCap } from 'lucide-react'
import { LoadingGlass } from '@/components/LoadingGlass'
import { ImpactoLoader } from '@/components/ui/ImpactoLoader'
import { triggerHaptic } from '@/lib/utils/haptics'
import { getMeusAlunosDedup } from '@/lib/api/meusAlunosClient'
import { useEquipeMenuPermissions } from '@/lib/agenda/useEquipeMenuPermissions'

// Helper function to abbreviate Portuguese surnames to fit single line
function formatShortName(name: string): string {
  if (!name) return '';
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 2) return name;
  
  const connectors = ['de', 'da', 'do', 'dos', 'das', 'e'];
  
  let firstName = parts[0];
  let startIndex = 1;
  
  if (parts[1] && !connectors.includes(parts[1].toLowerCase()) && parts[1][0] === parts[1][0].toUpperCase()) {
    firstName = `${parts[0]} ${parts[1]}`;
    startIndex = 2;
  }
  
  const lastName = parts[parts.length - 1];
  
  const middleInitials: string[] = [];
  for (let i = startIndex; i < parts.length - 1; i++) {
    const part = parts[i];
    if (connectors.includes(part.toLowerCase())) {
      continue;
    }
    if (part.length > 0) {
      middleInitials.push(`${part[0].toUpperCase()}.`);
    }
  }
  
  if (middleInitials.length > 0) {
    return `${firstName} ${middleInitials.join(' ')} ${lastName}`;
  }
  return `${firstName} ${lastName}`;
}

const ADMIN_FOOTER_ACTION_STYLES = `
  /* ── Modern Side-by-Side Action Buttons ── */
  .ad-footer-actions {
    margin-top: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    width: 100%;
    max-width: 480px;
    padding: 0 16px 40px 16px;
    position: relative;
    z-index: 10;
    margin-left: auto;
    margin-right: auto;
    box-sizing: border-box;
  }

  .ad-action-btn {
    flex: 1;
    height: 50px;
    min-width: 0;
    max-width: 230px;
    padding: 0 14px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    border-radius: 16px;
    font-family: 'Outfit', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-size: 13.5px;
    font-weight: 700;
    letter-spacing: -0.01em;
    white-space: nowrap;
    cursor: pointer;
    transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.2s ease, background-color 0.2s ease;
    user-select: none;
    outline: none;
    box-sizing: border-box;
    text-decoration: none;
  }

  .ad-btn-icon-wrap {
    width: 30px;
    height: 30px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), background-color 0.2s ease;
  }

  /* Botão Trocar Módulo */
  .ad-btn-switch {
    background: rgba(255, 255, 255, 0.96);
    border: 1.5px solid rgba(99, 102, 241, 0.2);
    color: #4f46e5;
    box-shadow: 0 4px 14px -2px rgba(99, 102, 241, 0.1), 0 2px 6px rgba(0, 0, 0, 0.03);
  }
  .ad-btn-switch .ad-btn-icon-wrap {
    background: rgba(99, 102, 241, 0.08);
    border: 1px solid rgba(99, 102, 241, 0.16);
    color: #6366f1;
  }
  .ad-btn-switch:hover {
    background: #ffffff;
    border-color: rgba(99, 102, 241, 0.45);
    transform: translateY(-2px);
  }
  .ad-btn-switch:hover .ad-btn-icon-wrap {
    transform: translateX(-2px);
    background: rgba(99, 102, 241, 0.15);
  }
  .ad-btn-switch:active {
    transform: translateY(0) scale(0.97);
  }

  /* Botão Sair da Conta */
  .ad-btn-logout {
    background: rgba(255, 255, 255, 0.96);
    border: 1.5px solid rgba(244, 63, 94, 0.22);
    color: #e11d48;
    box-shadow: 0 4px 14px -2px rgba(244, 63, 94, 0.1), 0 2px 6px rgba(0, 0, 0, 0.03);
  }
  .ad-btn-logout .ad-btn-icon-wrap {
    background: rgba(244, 63, 94, 0.08);
    border: 1px solid rgba(244, 63, 94, 0.16);
    color: #f43f5e;
  }
  .ad-btn-logout:hover {
    background: #fff5f6;
    border-color: rgba(244, 63, 94, 0.45);
    transform: translateY(-2px);
  }
  .ad-btn-logout:hover .ad-btn-icon-wrap {
    transform: translateX(2px);
    background: rgba(244, 63, 94, 0.15);
  }
  .ad-btn-logout:active {
    transform: translateY(0) scale(0.97);
  }

  /* Dark mode */
  .dark .ad-btn-switch {
    background: rgba(30, 41, 59, 0.95);
    border-color: rgba(99, 102, 241, 0.32);
    color: #a5b4fc;
    box-shadow: 0 4px 14px -2px rgba(0, 0, 0, 0.35);
  }
  .dark .ad-btn-switch .ad-btn-icon-wrap {
    background: rgba(99, 102, 241, 0.18);
    border-color: rgba(99, 102, 241, 0.25);
    color: #818cf8;
  }
  .dark .ad-btn-switch:hover {
    background: rgba(30, 41, 59, 0.98);
    border-color: rgba(99, 102, 241, 0.5);
  }

  .dark .ad-btn-logout {
    background: rgba(30, 41, 59, 0.95);
    border-color: rgba(244, 63, 94, 0.32);
    color: #fb7185;
    box-shadow: 0 4px 14px -2px rgba(0, 0, 0, 0.35);
  }
  .dark .ad-btn-logout .ad-btn-icon-wrap {
    background: rgba(244, 63, 94, 0.18);
    border-color: rgba(244, 63, 94, 0.25);
    color: #fb7185;
  }
  .dark .ad-btn-logout:hover {
    background: rgba(244, 63, 94, 0.15);
    border-color: rgba(244, 63, 94, 0.5);
  }

  @media (max-width: 480px) {
    .ad-footer-actions {
      gap: 10px;
      padding: 0 12px 36px 12px;
      margin-top: 20px;
    }
    .ad-action-btn {
      height: 48px;
      padding: 0 10px;
      font-size: 13px;
      gap: 8px;
      border-radius: 14px;
    }
    .ad-btn-icon-wrap {
      width: 28px;
      height: 28px;
      border-radius: 9px;
    }
  }
`

function SelecionarPerfilAdminContent() {
  const { currentUser, setCurrentUser, setLoadingPath } = useApp()
  const searchParams = useSearchParams()
  const rawRedirect = searchParams.get('redirect')
  const redirectTarget = rawRedirect || 'comunicados'
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [meusAlunos, setMeusAlunos] = useState<any[]>([])
  const {
    isRoleAdmin,
    hasAnyAdminPageAccess,
    firstAllowedAdminPage,
    firstAllowedColaboradorPage,
    userEquipes,
  } = useEquipeMenuPermissions()
  const canAccessAdminPanel = isRoleAdmin || hasAnyAdminPageAccess
  const adminHref = rawRedirect
    ? `/agenda-digital/admin/${rawRedirect}`
    : isRoleAdmin
      ? `/agenda-digital/admin/${redirectTarget}`
      : (firstAllowedAdminPage?.href || `/agenda-digital/admin/${redirectTarget}`)
  const colabHref = rawRedirect
    ? `/agenda-digital/colaborador/${rawRedirect}`
    : (firstAllowedColaboradorPage?.href || `/agenda-digital/colaborador/${redirectTarget}`)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/auth/me', { signal: controller.signal, background: true } as any)
      .then(r => r.json())
      .then(data => {
        if (data?.user?.id) {
          const su = data.user
          if (
            (su.foto && su.foto !== currentUser?.foto) ||
            Boolean(su.hasDualRole) !== Boolean(currentUser?.hasDualRole) ||
            (su.responsavel_id || '') !== (currentUser?.responsavel_id || '')
          ) {
            setCurrentUser({ ...currentUser, ...su, ...(su.foto ? { foto: su.foto } : {}) } as any)
          }
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [currentUser?.id])

  useEffect(() => {
    if (!currentUser?.id) return
    const hasFamilyLink = Boolean(currentUser.hasDualRole || currentUser.responsavel_id)
    if (!hasFamilyLink) {
      setMeusAlunos([])
      return
    }

    const userCacheKey = `edu-meus-alunos-${currentUser.id}`
    try {
      const cached = localStorage.getItem(userCacheKey)
      if (cached) {
        const parsed = JSON.parse(cached)
        const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.data) ? parsed.data : null)
        if (list && list.length > 0) {
          setMeusAlunos(list)
        }
      }
    } catch (_) {}

    let cancelled = false
    getMeusAlunosDedup()
      .then((data) => {
        if (cancelled || !Array.isArray(data)) return
        setMeusAlunos(data)
        if (data.length > 0) {
          try {
            localStorage.setItem(userCacheKey, JSON.stringify(data))
          } catch (_) {}
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [currentUser?.id, currentUser?.hasDualRole, currentUser?.responsavel_id])

  const firstName = currentUser?.nome ? currentUser.nome.split(' ')[0] : 'Administrador';
  const activeAlunos = meusAlunos.filter((student) => {
    const s = student.status?.toLowerCase()
    return !(s === 'inativo' || s === 'cancelado' || s === 'transferido' || student.dados?.ativo === 'Não' || student.dados?.ativo === false)
  })

  return (
    <>
      <div className="premium-selector-container">
        {/* Dynamic styles block for modern theme design */}
        <style dangerouslySetInnerHTML={{__html: `
        /* Make parent wrappers transparent so portal background shows through */
        .ad-main-scroll {
          background: transparent !important;
        }

        .premium-selector-container {
          max-width: 800px;
          width: 100%;
          box-sizing: border-box;
          margin: 0 auto;
          padding: 40px 24px 80px 24px;
          font-family: 'Outfit', 'Inter', sans-serif;
          min-height: 90vh;
          display: flex;
          flex-direction: column;
          gap: 36px;
          position: relative;
          z-index: 1;
        }

        /* Animations */
        @keyframes revealUp {
          0% { opacity: 0; transform: translateY(16px); }
          100% { opacity: 1; transform: translateY(0); }
        }

        .animate-reveal {
          animation: revealUp 0.45s cubic-bezier(0.16, 1, 0.3, 1) both;
        }
        .delay-1 { animation-delay: 0.08s; }
        .delay-2 { animation-delay: 0.16s; }

        @media (prefers-reduced-motion: reduce) {
          .animate-reveal {
            animation: none !important;
            opacity: 1 !important;
            transform: none !important;
          }
        }

        /* Premium Welcome Header Card */
        .premium-welcome-card {
          background: linear-gradient(135deg, rgba(255, 255, 255, 0.94) 0%, rgba(255, 255, 255, 0.88) 100%);
          border: 1px solid rgba(255, 255, 255, 0.75);
          border-radius: 32px;
          padding: 32px;
          display: flex;
          align-items: center;
          gap: 28px;
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.05);
          position: relative;
          overflow: hidden;
          margin-top: 24px;
        }

        .dark .premium-welcome-card {
          background: linear-gradient(135deg, rgba(30, 41, 59, 0.92) 0%, rgba(15, 23, 42, 0.88) 100%);
          border-color: rgba(255, 255, 255, 0.08);
          box-shadow: 0 14px 36px rgba(0, 0, 0, 0.25);
        }

        .welcome-avatar-wrapper {
          position: relative;
          width: 96px;
          height: 96px;
          flex-shrink: 0;
        }

        .welcome-avatar-glow {
          position: absolute;
          inset: -4px;
          border-radius: 28px;
          background: linear-gradient(135deg, #6366f1, #a855f7);
          padding: 2px;
          -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
          -webkit-mask-composite: xor;
          mask-composite: exclude;
          opacity: 0.85;
        }

        .welcome-avatar-img {
          width: 100%;
          height: 100%;
          border-radius: 26px;
          object-fit: cover;
          border: 2px solid white;
          background: white;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);
        }
        .dark .welcome-avatar-img {
          border-color: #1e293b;
          background: #1e293b;
        }

        .welcome-initials {
          width: 100%;
          height: 100%;
          border-radius: 26px;
          background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%);
          color: white;
          font-size: 32px;
          font-weight: 800;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 2px solid white;
          box-shadow: 0 8px 24px rgba(99, 102, 241, 0.2);
        }
        .dark .welcome-initials {
          border-color: #1e293b;
        }

        .welcome-content {
          flex: 1;
        }

        .welcome-greeting {
          font-size: 32px;
          font-weight: 900;
          margin: 0 0 6px;
          letter-spacing: -0.03em;
          line-height: 1.1;
          color: #0f172a;
        }
        .dark .welcome-greeting {
          color: #f8fafc;
        }

        .welcome-tagline {
          font-size: 15px;
          color: #64748b;
          margin: 0;
          line-height: 1.5;
          font-weight: 500;
        }
        .dark .welcome-tagline {
          color: #94a3b8;
        }

        .welcome-sparkle {
          position: absolute;
          top: 16px;
          right: 16px;
          color: rgba(99, 102, 241, 0.35);
        }

        /* Portal Sections Grid Layout */
        .portal-sections-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 36px;
          width: 100%;
          box-sizing: border-box;
        }

        .portal-section-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 16px;
          padding: 0 6px;
          gap: 10px;
        }

        .portal-section-title {
          font-size: 14px;
          font-weight: 800;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: #64748b;
          margin: 0;
          display: flex;
          align-items: center;
          gap: 8px;
          white-space: nowrap;
          min-width: 0;
          flex-shrink: 0;
        }
        .dark .portal-section-title {
          color: #94a3b8;
        }

        .portal-section-badge {
          font-size: 11.5px;
          font-weight: 700;
          color: #6366f1;
          background: rgba(99, 102, 241, 0.08);
          padding: 3px 10px;
          border-radius: 20px;
          border: 1px solid rgba(99, 102, 241, 0.12);
          white-space: nowrap;
          flex-shrink: 0;
        }

        .cards-column {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        /* Modern Cards */
        .portal-modern-card {
          background: rgba(255, 255, 255, 0.96);
          border: 1px solid rgba(255, 255, 255, 0.75);
          border-radius: 24px;
          padding: 20px 24px;
          display: flex;
          align-items: center;
          gap: 20px;
          cursor: pointer;
          transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.2s ease;
          position: relative;
          overflow: hidden;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.03);
          text-decoration: none !important;
          width: 100%;
          box-sizing: border-box;
        }

        .dark .portal-modern-card {
          background: rgba(30, 41, 59, 0.88);
          border-color: rgba(255, 255, 255, 0.06);
          box-shadow: 0 4px 18px rgba(0, 0, 0, 0.16);
        }

        .portal-modern-card::before {
          content: '';
          position: absolute;
          inset: 0;
          background: linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.06) 50%, transparent 100%);
          transform: translateX(-100%);
          transition: transform 0.6s ease;
          pointer-events: none;
        }

        .portal-modern-card:hover {
          transform: translateY(-4px) scale(1.01);
          border-color: rgba(99, 102, 241, 0.35);
          box-shadow: 0 16px 36px rgba(99, 102, 241, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.2);
        }
        .dark .portal-modern-card:hover {
          border-color: rgba(139, 92, 246, 0.3);
          box-shadow: 0 16px 36px rgba(139, 92, 246, 0.15);
        }

        .portal-modern-card:hover::before {
          transform: translateX(100%);
        }

        /* Avatar styling inside card */
        .card-avatar-container {
          position: relative;
          width: 60px;
          height: 60px;
          border-radius: 18px;
          overflow: hidden;
          background: linear-gradient(135deg, #a855f7 0%, #ec4899 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          color: white;
          font-weight: 800;
          font-size: 22px;
          flex-shrink: 0;
          box-shadow: 0 6px 16px rgba(168, 85, 247, 0.2);
          transition: transform 0.3s;
        }
        .portal-modern-card:hover .card-avatar-container {
          transform: scale(1.05);
        }

        .card-avatar-img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }

        /* Admin/Master Card Specifics */
        .portal-modern-card.admin-theme {
          background: linear-gradient(135deg, rgba(255, 255, 255, 0.9) 0%, rgba(245, 243, 255, 0.7) 100%);
          border-color: rgba(139, 92, 246, 0.25);
        }
        .dark .portal-modern-card.admin-theme {
          background: linear-gradient(135deg, rgba(30, 41, 59, 0.6) 0%, rgba(15, 23, 42, 0.4) 100%);
          border-color: rgba(139, 92, 246, 0.12);
        }
        .portal-modern-card.admin-theme:hover {
          border-color: rgba(139, 92, 246, 0.6);
          box-shadow: 0 16px 36px rgba(139, 92, 246, 0.12);
        }

        .card-avatar-container.admin-avatar {
          background: linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%);
          box-shadow: 0 6px 16px rgba(139, 92, 246, 0.2);
        }

        /* Collaborator Card Specifics */
        .portal-modern-card.collaborator-theme {
          background: linear-gradient(135deg, rgba(255, 255, 255, 0.9) 0%, rgba(240, 246, 255, 0.7) 100%);
          border-color: rgba(59, 130, 246, 0.25);
        }
        .dark .portal-modern-card.collaborator-theme {
          background: linear-gradient(135deg, rgba(30, 41, 59, 0.6) 0%, rgba(15, 23, 42, 0.4) 100%);
          border-color: rgba(59, 130, 246, 0.12);
        }
        .portal-modern-card.collaborator-theme:hover {
          border-color: rgba(59, 130, 246, 0.6);
          box-shadow: 0 16px 36px rgba(59, 130, 246, 0.12);
        }

        .card-avatar-container.collaborator-avatar {
          background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%);
          box-shadow: 0 6px 16px rgba(59, 130, 246, 0.2);
        }

        /* Card Content layout */
        .card-info {
          flex: 1;
          min-width: 0;
        }

        .card-title {
          font-size: 18px;
          font-weight: 800;
          color: #0f172a;
          margin: 0 0 4px;
          letter-spacing: -0.01em;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .dark .card-title {
          color: #f8fafc;
        }

        .card-subtitle {
          font-size: 13px;
          color: #64748b;
          margin: 0;
          font-weight: 600;
          display: flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
          min-width: 0;
          overflow: hidden;
        }
        .dark .card-subtitle {
          color: #94a3b8;
        }

        .card-subtitle-tag {
          white-space: nowrap;
          flex-shrink: 0;
        }

        .card-dot-separator {
          width: 3px;
          height: 3px;
          border-radius: 50%;
          background: #cbd5e1;
          display: inline-block;
          flex-shrink: 0;
        }
        .dark .card-dot-separator {
          background: #475569;
        }

        .card-subtitle-desc {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          min-width: 0;
          flex-shrink: 1;
        }

        /* Badges & Indicators */
        .card-actions-wrapper {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-shrink: 0;
        }

        .chevron-circle-btn {
          width: 36px;
          height: 36px;
          border-radius: 12px;
          border: 1px solid rgba(0, 0, 0, 0.05);
          background: rgba(0, 0, 0, 0.02);
          color: #94a3b8;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 0.35s;
        }
        .dark .chevron-circle-btn {
          border-color: rgba(255, 255, 255, 0.05);
          background: rgba(255, 255, 255, 0.02);
        }
        .portal-modern-card:hover .chevron-circle-btn {
          transform: translateX(4px);
        }
        .portal-modern-card.admin-theme:hover .chevron-circle-btn {
          color: #8b5cf6;
          background: rgba(139, 92, 246, 0.05);
          border-color: rgba(139, 92, 246, 0.2);
        }
        .portal-modern-card.collaborator-theme:hover .chevron-circle-btn {
          color: #3b82f6;
          background: rgba(59, 130, 246, 0.05);
          border-color: rgba(59, 130, 246, 0.2);
        }

        /* Mobile Adjustments */
        @media (max-width: 768px) {
          .premium-selector-container {
            padding: 24px 12px 64px 12px;
            gap: 28px;
          }
          .premium-welcome-card {
            padding: 20px;
            gap: 18px;
            border-radius: 24px;
            margin-top: 16px;
          }
          .ad-has-banner .premium-welcome-card {
            margin-top: 8px !important;
          }
          .welcome-avatar-wrapper {
            width: 72px;
            height: 72px;
          }
          .welcome-greeting {
            font-size: 24px;
          }
          .welcome-tagline {
            font-size: 13px;
          }
          .portal-sections-grid {
            gap: 24px;
          }
          .portal-section-header {
            margin-bottom: 12px;
            padding: 0 4px;
            gap: 6px;
          }
          .portal-section-title {
            font-size: 12.5px;
            letter-spacing: 0.04em;
            gap: 6px;
            white-space: nowrap;
            flex-shrink: 0;
          }
          .portal-section-badge {
            font-size: 10.5px;
            padding: 2.5px 8px;
            white-space: nowrap;
            flex-shrink: 0;
          }
          .portal-modern-card {
            padding: 12px 14px;
            gap: 12px;
            border-radius: 20px;
          }
          .card-avatar-container {
            width: 48px;
            height: 48px;
            border-radius: 14px;
            flex-shrink: 0;
          }
          .card-avatar-container svg {
            width: 24px;
            height: 24px;
          }
          .card-info {
            flex: 1;
            min-width: 0;
          }
          .card-title {
            font-size: 15.5px;
            margin: 0 0 3px;
          }
          .card-subtitle {
            font-size: 11.5px;
            gap: 5px;
            white-space: nowrap;
            min-width: 0;
          }
          .card-subtitle-tag {
            white-space: nowrap;
            flex-shrink: 0;
          }
          .card-dot-separator {
            width: 3px;
            height: 3px;
            flex-shrink: 0;
          }
          .card-subtitle-desc {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            min-width: 0;
            flex-shrink: 1;
          }
          .card-actions-wrapper {
            gap: 6px !important;
            flex-shrink: 0;
          }
          .chevron-circle-btn {
            width: 28px !important;
            height: 28px !important;
            border-radius: 8px !important;
            flex-shrink: 0;
          }
          .chevron-circle-btn svg {
            width: 14px !important;
            height: 14px !important;
          }
        }

        @media (max-width: 375px) {
          .portal-section-title {
            font-size: 11px;
            letter-spacing: 0.02em;
          }
          .portal-modern-card {
            padding: 10px 10px;
            gap: 10px;
          }
          .card-avatar-container {
            width: 44px;
            height: 44px;
          }
          .card-avatar-container svg {
            width: 22px;
            height: 22px;
          }
          .card-title {
            font-size: 14.5px;
          }
          .card-subtitle {
            font-size: 10.5px;
            gap: 4px;
          }
        }
      `}} />

      {/* Header section */}
      <header className="premium-welcome-card animate-reveal">
        <Sparkles className="welcome-sparkle" size={24} />
        <div className="welcome-avatar-wrapper">
          <div className="welcome-avatar-glow" />
          {currentUser?.foto ? (
            <img src={currentUser.foto} alt="Avatar" decoding="async" className="welcome-avatar-img" />
          ) : (
            <div className="welcome-initials">
              {getInitials(currentUser?.nome || 'Admin')}
            </div>
          )}
        </div>
        <div className="welcome-content">
          <h1 className="welcome-greeting">
            Olá, {firstName}!
          </h1>
          <p className="welcome-tagline">
            Seja bem-vindo(a) à Agenda Digital do Impacto. Selecione o ambiente de acesso desejado para continuar.
          </p>
        </div>
      </header>

      {/* Main content Area */}
      <main className="portal-sections-grid">
        {/* SECTION 1: ADMIN MASTER / EQUIPE COM ACESSO ADMIN */}
        {canAccessAdminPanel && (
          <section className="animate-reveal delay-1">
            <div className="portal-section-header">
              <h2 className="portal-section-title">
                <Shield size={16} strokeWidth={2.5} style={{ color: '#8b5cf6' }} />
                Acesso Administração
              </h2>
              <span className="portal-section-badge" style={{ color: '#8b5cf6', background: 'rgba(139, 92, 246, 0.08)', borderColor: 'rgba(139, 92, 246, 0.15)' }}>
                {isRoleAdmin ? 'Master' : (userEquipes[0]?.nome || 'Equipe')}
              </span>
            </div>

            <div className="cards-column">
              <Link
                href={adminHref}
                onClick={() => void triggerHaptic('selection')}
                className="portal-modern-card admin-theme"
              >
                <div className="card-avatar-container admin-avatar">
                  <LayoutDashboard size={28} color="white" />
                </div>

                <div className="card-info">
                  <h3 className="card-title">Gestão Geral da Agenda</h3>
                  <div className="card-subtitle">
                    <span className="card-subtitle-tag" style={{ color: '#8b5cf6', fontWeight: 800 }}>
                      {isRoleAdmin ? 'Acesso Irrestrito' : 'Acesso da Equipe'}
                    </span>
                    <span className="card-dot-separator" />
                    <span className="card-subtitle-desc">
                      {isRoleAdmin ? 'Painel de Controle' : (firstAllowedAdminPage?.label || 'Painel Administrativo')}
                    </span>
                  </div>
                </div>

                <div className="card-actions-wrapper">
                  <div className="chevron-circle-btn">
                    <ChevronRight size={18} strokeWidth={2.5} />
                  </div>
                </div>
              </Link>
            </div>
          </section>
        )}

        {/* SECTION 2: COLABORADOR / STAFF */}
        <section className="animate-reveal delay-2">
          <div className="portal-section-header">
            <h2 className="portal-section-title">
              <Briefcase size={16} strokeWidth={2.5} style={{ color: '#3b82f6' }} />
              Acesso Institucional
            </h2>
            <span className="portal-section-badge" style={{ color: '#3b82f6', background: 'rgba(59, 130, 246, 0.08)', borderColor: 'rgba(59, 130, 246, 0.15)' }}>
              Colaborador
            </span>
          </div>

          <div className="cards-column">
            <Link
              href={colabHref}
              onClick={() => void triggerHaptic('selection')}
              className="portal-modern-card collaborator-theme"
            >
              <div className="card-avatar-container collaborator-avatar" style={{ padding: 0 }}>
                {currentUser?.foto ? (
                  <img src={currentUser.foto} alt={currentUser.nome} loading="lazy" decoding="async" className="card-avatar-img" />
                ) : (
                  getInitials(currentUser?.nome || 'Colaborador')
                )}
              </div>

              <div className="card-info">
                <h3 className="card-title">{formatShortName(currentUser?.nome || 'Colaborador')}</h3>
                <div className="card-subtitle">
                  <span className="card-subtitle-tag" style={{ color: '#3b82f6', fontWeight: 800 }}>Acesso da Equipe</span>
                  <span className="card-dot-separator" />
                  <span className="card-subtitle-desc">{currentUser?.cargo || currentUser?.perfil || 'Membro da Equipe'}</span>
                </div>
              </div>

              <div className="card-actions-wrapper">
                <div className="chevron-circle-btn">
                  <ChevronRight size={18} strokeWidth={2.5} />
                </div>
              </div>
            </Link>
          </div>
        </section>

        {/* SECTION 3: ESTUDANTES / FAMÍLIA (Quando o administrador também é responsável por aluno) */}
        {activeAlunos.length > 0 && (
          <section className="animate-reveal delay-2">
            <div className="portal-section-header">
              <h2 className="portal-section-title">
                <Users size={16} strokeWidth={2.5} style={{ color: '#10b981' }} />
                Acesso Familiar
              </h2>
              <span className="portal-section-badge" style={{ color: '#10b981', background: 'rgba(16, 185, 129, 0.08)', borderColor: 'rgba(16, 185, 129, 0.15)' }}>
                {activeAlunos.length} Aluno{activeAlunos.length !== 1 && 's'}
              </span>
            </div>

            <div className="cards-column">
              {activeAlunos.map((student) => {
                const rawName = student.turmaNome || student.turma || 'S/T'
                const cleanTurma = rawName.split('-')[0].trim().replace(/^Turma\s+/i, '').trim()

                return (
                  <Link
                    key={student.id}
                    href={`/agenda-digital/${student.id}/${redirectTarget}`}
                    onClick={() => void triggerHaptic('selection')}
                    className="portal-modern-card"
                  >
                    <div className="card-avatar-container" style={{ padding: 0 }}>
                      {student.foto ? (
                        <img src={student.foto} alt={student.nome} loading="lazy" decoding="async" className="card-avatar-img" />
                      ) : (
                        getInitials(student.nome || 'Aluno')
                      )}
                    </div>

                    <div className="card-info">
                      <h3 className="card-title">{formatShortName(student.nome)}</h3>
                      <div className="card-subtitle">
                        <span className="card-subtitle-tag" style={{ color: '#10b981', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <GraduationCap size={12} strokeWidth={2.3} />
                          Aluno
                        </span>
                        <span className="card-dot-separator" />
                        <span className="card-subtitle-desc">{cleanTurma || 'Estudante'}</span>
                      </div>
                    </div>

                    <div className="card-actions-wrapper">
                      <div className="chevron-circle-btn">
                        <ChevronRight size={18} strokeWidth={2.5} />
                      </div>
                    </div>
                  </Link>
                )
              })}
            </div>
          </section>
        )}

        {/* ACTION BUTTONS (LADO A LADO) */}
        <div className="ad-footer-actions animate-reveal delay-2" style={{ marginTop: 24, paddingBottom: 32 }}>
          <button 
            onClick={() => window.location.href = '/login?step=choose_system'}
            className="ad-action-btn ad-btn-switch"
            title="Trocar Módulo do Sistema"
          >
            <div className="ad-btn-icon-wrap">
              <ArrowLeft size={16} strokeWidth={2.5} />
            </div>
            <span>Trocar Módulo</span>
          </button>
          <button
            onClick={async () => {
              setIsLoggingOut(true);
              setLoadingPath('logout');
              try {
                const { removeSettingAsync } = await import('@/lib/context');
                await removeSettingAsync('currentUser');
                await removeSettingAsync('activeModule');
                await performLogout();
              } catch (err) {
                window.location.replace('/login');
              }
            }}
            className="ad-action-btn ad-btn-logout"
            title="Sair da Conta com segurança"
            disabled={isLoggingOut}
          >
            <div className="ad-btn-icon-wrap">
              <LogOut size={16} strokeWidth={2.5} />
            </div>
            <span>Sair da Conta</span>
          </button>
        </div>
      </main>

      <style dangerouslySetInnerHTML={{ __html: ADMIN_FOOTER_ACTION_STYLES }} />
    </div>
    </>
  )
}

export default function SelecionarPerfilAdmin() {
  return (
    <Suspense fallback={<LoadingGlass />}>
      <SelecionarPerfilAdminContent />
    </Suspense>
  )
}

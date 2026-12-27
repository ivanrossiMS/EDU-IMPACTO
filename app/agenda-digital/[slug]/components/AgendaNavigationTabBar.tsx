'use client'

import React, { useCallback, useMemo } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { 
  Bell, Image as ImageIcon, Calendar, DollarSign, 
  BarChart2, AlertTriangle, GraduationCap, UserCog, FileCheck2, Gamepad2 
} from 'lucide-react'
import { triggerHaptic } from '@/lib/utils/haptics'
import { useImpactoPlayBadge } from '../../hooks/useImpactoPlayBadge'

interface AgendaNavigationTabBarProps {
  alunoId: string
  adConfig: any
  userAccessRole: { isFin: boolean; isPed: boolean; parentesco: string }
}

export const AgendaNavigationTabBar = React.memo(function AgendaNavigationTabBar({
  alunoId,
  adConfig,
}: AgendaNavigationTabBarProps) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const espelharRespId = searchParams?.get('espelhar_responsavel')
  const espelharAluno = searchParams?.get('espelhar_aluno') === 'true'
  const isMirroring = Boolean(espelharRespId || espelharAluno)
  const playMirrorMode = espelharAluno ? 'student' : espelharRespId ? 'guardian' : null

  const appendMirrorParams = useCallback(
    (href: string) => {
      if (!isMirroring) return href
      const qs = new URLSearchParams()
      if (espelharRespId) qs.set('espelhar_responsavel', espelharRespId)
      if (espelharAluno) qs.set('espelhar_aluno', 'true')
      const suffix = qs.toString()
      if (!suffix) return href
      return href.includes('?') ? `${href}&${suffix}` : `${href}?${suffix}`
    },
    [isMirroring, espelharRespId, espelharAluno]
  )

  const playBadge = useImpactoPlayBadge({
    alunoId,
    enabled: Boolean(alunoId && alunoId !== 'colaborador' && adConfig?.permissoes?.visualizarImpactoPlay !== false),
    isMirroring,
    mirrorMode: playMirrorMode,
    espelharRespId,
    pathname,
  })

  const filteredNavItems = useMemo(() => {
    const perms = adConfig?.permissoes
    const items = [
      { label: 'Comunicados', href: `/agenda-digital/${alunoId}/comunicados`, icon: <Bell size={18} /> },
      { label: 'Galeria', href: `/agenda-digital/${alunoId}/momentos`, icon: <ImageIcon size={18} /> },
      { label: 'Calendário', href: `/agenda-digital/${alunoId}/calendario`, icon: <Calendar size={18} /> },
      { label: 'Financeiro', href: `/agenda-digital/${alunoId}/financeiro`, icon: <DollarSign size={18} /> },
      { label: 'Frequência', href: `/agenda-digital/${alunoId}/frequencia`, icon: <BarChart2 size={18} /> },
      { label: 'Ocorrências', href: `/agenda-digital/${alunoId}/ocorrencias`, icon: <AlertTriangle size={18} /> },
      { label: 'Notas', href: `/agenda-digital/${alunoId}/notas`, icon: <GraduationCap size={18} /> },
      { label: 'Provas Online', href: `/agenda-digital/${alunoId}/provas-online`, icon: <FileCheck2 size={18} /> },
      { label: 'Impacto Play', href: `/impacto-play?alunoId=${alunoId}`, icon: <Gamepad2 size={18} /> },
      { label: 'Meu Perfil', href: `/agenda-digital/${alunoId}/perfil`, icon: <UserCog size={18} /> },
    ]
    return items.filter(item => {
      if (item.label === 'Frequência' && perms?.visualizarFrequencia === false) return false
      if (item.label === 'Ocorrências' && perms?.visualizarOcorrencias === false) return false
      if (item.label === 'Notas' && perms?.visualizarNotas === false) return false
      if (item.label === 'Provas Online' && perms?.visualizarProvasOnline === false) return false
      if (item.label === 'Impacto Play' && perms?.visualizarImpactoPlay === false) return false
      if (item.label === 'Financeiro' && perms?.visualizarFinanceiro === false) return false
      return true
    })
  }, [alunoId, adConfig?.permissoes])

  return (
    <nav className="ad-quick-nav-bar" style={{ display: 'none' }}>
      {filteredNavItems.map(item => {
        const isActive = pathname?.startsWith(item.href)
        const showPlayBadge = item.label === 'Impacto Play' && playBadge.totalPendingCount > 0
        return (
          <Link
            key={item.href}
            href={appendMirrorParams(item.href)}
            title={showPlayBadge ? playBadge.summaryLabel : undefined}
            onClick={() => triggerHaptic('selection')}
            className={`ad-quick-nav-item ${isActive ? 'active' : ''}`}
          >
            {item.icon}
            <span>{item.label}</span>
            {showPlayBadge && (
              <span
                aria-label={playBadge.summaryLabel}
                style={{
                  marginLeft: 4,
                  minWidth: 18,
                  height: 18,
                  padding: '0 5px',
                  borderRadius: 9999,
                  background: '#ef4444',
                  color: '#ffffff',
                  fontSize: 10,
                  fontWeight: 800,
                  lineHeight: 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {playBadge.totalPendingCount > 99 ? '99+' : playBadge.totalPendingCount}
              </span>
            )}
          </Link>
        )
      })}
    </nav>
  )
})

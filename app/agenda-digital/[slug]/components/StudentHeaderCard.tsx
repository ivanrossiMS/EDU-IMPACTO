'use client'

import React from 'react'
import { useRouter, usePathname, useParams, useSearchParams } from 'next/navigation'
import { GraduationCap, Calendar, Users, LogOut, CheckCircle2, XCircle, Camera, AlertTriangle, Loader2 } from 'lucide-react'
import { getInitials, resolveValidStudentPhoto } from '@/lib/utils'
import { resolveStudentAutorizadoSairSozinho } from '@/lib/portariaUtils'
import { resolveFotoBiometriaStatus } from '@/lib/portariaFotoStatus'
import { triggerHaptic } from '@/lib/utils/haptics'

export function abbreviateName(name: string): string {
  if (!name) return ''
  const parts = name.trim().split(/\s+/)
  if (parts.length <= 2) return name
  const first = parts[0]
  const last = parts[parts.length - 1]
  const middle = parts.slice(1, -1).map(p => {
    if (['de', 'da', 'do', 'dos', 'das'].includes(p.toLowerCase())) return p
    return p.charAt(0).toUpperCase() + '.'
  }).join(' ')
  return `${first} ${middle} ${last}`
}

interface StudentHeaderCardProps {
  aluno: any
  cleanTurma: string
  cleanTurno: string
  currentUser: any
  isMirroringAluno: boolean
  espelharRespId: string | null
  isMirrorModeActive?: boolean
  profileData: any
  userAccessRole: { isFin: boolean; isPed: boolean; parentesco: string }
  onLogout: () => void
  isAlunoAccess?: boolean
}

export const StudentHeaderCard = React.memo(function StudentHeaderCard({
  aluno,
  cleanTurma,
  cleanTurno,
  currentUser,
  isMirroringAluno,
  espelharRespId,
  isMirrorModeActive,
  profileData,
  userAccessRole,
  onLogout,
  isAlunoAccess
}: StudentHeaderCardProps) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useParams<{ slug?: string }>()
  const searchParams = useSearchParams()

  const targetSlug = String(params?.slug || aluno?.id || aluno?.matricula || '').trim()
  const showCameraBadge = Boolean(aluno?.id) && !isMirrorModeActive && !isMirroringAluno && !espelharRespId
  const canNavigateToPerfil = Boolean(targetSlug)
  const resolvedFoto = resolveValidStudentPhoto(aluno)
  const hasValidFoto = Boolean(resolvedFoto)
  const fotoBiometriaStatus = resolveFotoBiometriaStatus(aluno)
  const isFotoRecusada = Boolean(
    hasValidFoto && (fotoBiometriaStatus?.estado === 'recusada' || fotoBiometriaStatus?.recusada)
  )
  const isFotoAnalisando = Boolean(
    hasValidFoto &&
      !isFotoRecusada &&
      (fotoBiometriaStatus?.estado === 'analisando' || fotoBiometriaStatus?.analisando)
  )

  const handleAvatarClick = () => {
    if (!targetSlug) return
    triggerHaptic('selection')
    const perfilBase = `/agenda-digital/${targetSlug}/perfil`
    if (pathname?.startsWith(perfilBase)) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('ad:focus-aluno-foto-section'))
      }
      return
    }
    const qs = searchParams?.toString()
    router.push(qs ? `${perfilBase}?${qs}` : perfilBase)
  }
  const isAluno = Boolean(
    isAlunoAccess ||
    isMirroringAluno ||
    currentUser?.cargo === 'Aluno' ||
    currentUser?.perfil === 'Aluno' ||
    currentUser?.userType === 'aluno' ||
    (currentUser?.aluno_id && currentUser?.cargo !== 'Responsável' && !currentUser?.responsavel_id)
  )

  const mirroredResp = espelharRespId && profileData?.aluno?.responsaveis 
    ? profileData.aluno.responsaveis.find((r: any) => String(r.id) === String(espelharRespId)) 
    : null
  const rawName = mirroredResp?.nome || currentUser?.nome || (aluno as any)?.responsavel || 'Responsável'
  const respFullName = abbreviateName(rawName)
  const podeSairSozinho = aluno ? resolveStudentAutorizadoSairSozinho(aluno, aluno?.dados) : null

  return (
    <div className="ad-premium-card-header-flex" style={{ display: 'flex', alignItems: 'stretch', gap: 14, width: '100%' }}>
      {/* 1. Coluna da Foto + Selo Discreto de Saída */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, flexShrink: 0 }}>
        {/* Avatar do Aluno com Moldura Perfeita e Live Status */}
        <div
          onClick={handleAvatarClick}
          role={canNavigateToPerfil ? 'button' : undefined}
          tabIndex={canNavigateToPerfil ? 0 : undefined}
          onKeyDown={(e) => {
            if (canNavigateToPerfil && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault()
              handleAvatarClick()
            }
          }}
          aria-label={
            canNavigateToPerfil
              ? isFotoRecusada
                ? 'Foto recusada pela catraca — clique para abrir o perfil e refazer a foto'
                : isFotoAnalisando
                ? 'Foto em análise pela catraca — clique para abrir o perfil'
                : 'Abrir perfil do aluno'
              : undefined
          }
          title={
            canNavigateToPerfil
              ? isFotoRecusada
                ? 'Foto recusada pela catraca — clique para refazer'
                : isFotoAnalisando
                ? 'Nova foto sendo analisada pela catraca'
                : 'Clique para abrir o perfil do aluno'
              : undefined
          }
          style={{
            position: 'relative',
            flexShrink: 0,
            cursor: canNavigateToPerfil ? 'pointer' : 'default',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          {isFotoRecusada ? (
            <span className="ad-header-refazer-badge" aria-hidden="true">
              <AlertTriangle size={9} strokeWidth={2.8} />
              <span>REFAZER</span>
            </span>
          ) : isFotoAnalisando ? (
            <span className="ad-header-analisando-badge" aria-hidden="true">
              <Loader2 size={9} strokeWidth={2.8} className="animate-spin" />
              <span>ANALISANDO</span>
            </span>
          ) : null}

          <div 
            className="ad-premium-card-avatar" 
            style={{ 
              width: 106, 
              height: 106, 
              borderRadius: 22, 
              background: 'linear-gradient(135deg, #e0e7ff 0%, #f3e8ff 100%)', 
              boxShadow: isFotoRecusada
                ? '0 0 0 3px rgba(239, 68, 68, 0.2), 0 8px 22px rgba(220, 38, 38, 0.24)'
                : isFotoAnalisando
                ? '0 0 0 3px rgba(245, 158, 11, 0.2), 0 8px 22px rgba(217, 119, 6, 0.2)'
                : '0 8px 24px rgba(99,102,241,0.16)', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center', 
              color: '#4f46e5', 
              fontWeight: 900, 
              fontSize: 30, 
              fontFamily: 'Outfit, sans-serif',
              flexShrink: 0,
              position: 'relative',
              overflow: 'hidden',
              border: isFotoRecusada
                ? '2.5px solid #ef4444'
                : isFotoAnalisando
                ? '2.5px solid #f59e0b'
                : '1.5px solid rgba(199, 210, 254, 0.7)',
            }}
          >
            {hasValidFoto && resolvedFoto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img 
                key={resolvedFoto}
                src={resolvedFoto} 
                alt={aluno?.nome || ''} 
                decoding="async"
                style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center', display: 'block' }} 
              />
            ) : (
              getInitials(aluno?.nome || '')
            )}

            {showCameraBadge && (
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  bottom: 5,
                  left: 5,
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  background: isFotoRecusada
                    ? 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)'
                    : isFotoAnalisando
                    ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)'
                    : 'rgba(79, 70, 229, 0.92)',
                  color: '#ffffff',
                  border: '1.5px solid #ffffff',
                  boxShadow: '0 2px 6px rgba(15, 23, 42, 0.25)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Camera size={12} strokeWidth={2.5} />
              </span>
            )}
            
            {/* Anel de Status de Presença */}
            <span 
              style={{
                position: 'absolute',
                bottom: 4,
                right: 4,
                width: 13,
                height: 13,
                borderRadius: '50%',
                backgroundColor: '#10b981',
                border: '2px solid #ffffff',
                boxShadow: '0 1px 4px rgba(0,0,0,0.2)'
              }}
              title="Presente na Escola"
            />
          </div>
        </div>

        {/* Selo discreto abaixo da foto */}
        {podeSairSozinho !== null && (
          <div
            title={
              podeSairSozinho
                ? 'Autorizado(a) a sair sozinho(a) da escola'
                : 'Não autorizado(a) a sair sozinho(a) — requer responsável'
            }
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              padding: '3px 7px',
              borderRadius: 999,
              background: podeSairSozinho
                ? 'rgba(16, 185, 129, 0.1)'
                : 'rgba(244, 63, 94, 0.08)',
              border: podeSairSozinho
                ? '1px solid rgba(16, 185, 129, 0.28)'
                : '1px solid rgba(244, 63, 94, 0.22)',
              color: podeSairSozinho ? '#047857' : '#be123c',
              fontSize: '9.5px',
              fontWeight: 800,
              letterSpacing: '0.01em',
              lineHeight: 1.15,
              whiteSpace: 'nowrap',
              maxWidth: '100%',
            }}
          >
            {podeSairSozinho ? (
              <CheckCircle2 size={11} strokeWidth={2.5} color="#10b981" aria-hidden="true" style={{ flexShrink: 0 }} />
            ) : (
              <XCircle size={11} strokeWidth={2.5} color="#ef4444" aria-hidden="true" style={{ flexShrink: 0 }} />
            )}
            <span>Sair Sozinho</span>
          </div>
        )}
      </div>
      
      {/* 2. Coluna da Direita: Nome, Chips e Card do Responsável ao lado da foto */}
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minWidth: 0, flex: 1, maxWidth: '100%', padding: '1px 0' }}>
        <div>
          {/* Nome e Badge de Verificado Moderno */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, width: '100%' }}>
            <h2 className="ad-premium-student-name" style={{ fontSize: 19, fontWeight: 900, color: '#0f172a', margin: 0, fontFamily: 'Outfit, sans-serif', display: 'flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap', minWidth: 0, lineHeight: 1.15 }}>
              <span style={{ whiteSpace: 'nowrap', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {abbreviateName(aluno?.nome || 'Carregando...')}
              </span>
              
              {/* Badge de Verificado Holográfico Moderno */}
              <span 
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 17,
                  height: 17,
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #38bdf8 0%, #6366f1 50%, #a855f7 100%)',
                  padding: 1.2,
                  boxShadow: '0 0 8px rgba(99,102,241,0.35)',
                  flexShrink: 0
                }}
                title="Aluna Verificada"
              >
                <span 
                  style={{
                    width: '100%',
                    height: '100%',
                    borderRadius: '50%',
                    background: '#4f46e5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
              </span>
            </h2>
          </div>

          {/* Chips: Turma + Turno */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, width: '100%' }}>
            {/* Turma */}
            <div className="ad-modern-badge badge-turma" title={`Turma: ${cleanTurma}`} style={{ flex: 1, minWidth: 0, height: 26, padding: '2px 7px 2px 3px' }}>
              <div className="ad-badge-icon-box turma-icon" style={{ width: 20, height: 20 }}>
                <GraduationCap size={11} strokeWidth={2.4} />
              </div>
              <span className="ad-badge-text" style={{ fontSize: 11 }}>{cleanTurma}</span>
            </div>

            {/* Turno */}
            <div className="ad-modern-badge badge-turno" title={`Turno: ${cleanTurno}`} style={{ flex: 1, minWidth: 0, height: 26, padding: '2px 7px 2px 3px' }}>
              <div className="ad-badge-icon-box turno-icon" style={{ width: 20, height: 20 }}>
                <Calendar size={11} strokeWidth={2.4} />
              </div>
              <span className="ad-badge-text" style={{ fontSize: 11 }}>{cleanTurno}</span>
            </div>
          </div>
        </div>

        {/* Botão de Sair exclusivo para o Aluno (Abaixo do Turno) */}
        {isAluno && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 5, width: '100%' }}>
            <button 
              onClick={onLogout}
              title="Sair da Conta"
              className="ad-student-logout-btn"
            >
              <LogOut size={12.5} strokeWidth={2.4} />
              <span>Sair</span>
            </button>
          </div>
        )}

        {/* 3. Card do Responsável Compacto ao lado da foto */}
        {(!isAluno && !isMirroringAluno) && (
          <div 
            className="ad-modern-resp-card"
            title={`Responsável: ${rawName}`}
            style={{
              marginTop: 6,
              padding: '6px 9px',
              borderRadius: 12,
              background: '#f8fafc',
              border: '1px solid rgba(226, 232, 240, 0.95)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              boxSizing: 'border-box'
            }}
          >
            {/* Linha 1: Label RESPONSÁVEL na esquerda + Badges Fin/Ped alinhados à direita */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4, width: '100%', lineHeight: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <Users size={11} style={{ color: '#059669', flexShrink: 0 }} />
                <span style={{ fontSize: '7.5px', fontWeight: 800, color: '#64748b', letterSpacing: '0.4px', textTransform: 'uppercase' }}>
                  RESPONSÁVEL
                </span>
              </div>

              {/* Badges Fin e Ped na mesma linha alinhados à direita */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                {userAccessRole.isFin && (
                  <span 
                    title="Responsável Financeiro"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 2,
                      padding: '2px 5px',
                      borderRadius: 6,
                      fontSize: '7.5px',
                      fontWeight: 800,
                      background: 'rgba(16, 185, 129, 0.12)',
                      color: '#047857',
                      border: '1px solid rgba(16, 185, 129, 0.25)',
                      lineHeight: 1
                    }}
                  >
                    <span style={{ width: 4, height: 4, borderRadius: '50%', background: '#10b981' }} />
                    $ Fin
                  </span>
                )}
                {userAccessRole.isPed && (
                  <span 
                    title="Responsável Pedagógico"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 2,
                      padding: '2px 5px',
                      borderRadius: 6,
                      fontSize: '7.5px',
                      fontWeight: 800,
                      background: 'rgba(99, 102, 241, 0.12)',
                      color: '#4338ca',
                      border: '1px solid rgba(99, 102, 241, 0.25)',
                      lineHeight: 1
                    }}
                  >
                    <span style={{ width: 4, height: 4, borderRadius: '50%', background: '#6366f1' }} />
                    📖 Ped
                  </span>
                )}
              </div>
            </div>

            {/* Linha 2: Nome do Responsável */}
            <div style={{ marginTop: 3 }}>
              <p style={{ margin: 0, fontSize: '11px', fontWeight: 800, color: '#0f172a', lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {respFullName}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
})

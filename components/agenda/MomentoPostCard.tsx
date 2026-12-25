import { useState, useEffect, useRef, useMemo } from 'react'
import {
  MoreHorizontal,
  MessageSquare,
  Heart,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Maximize2,
  Users,
} from 'lucide-react'
import { ADMomento, useAgendaDigital } from '@/lib/agendaDigitalContext'
import { usePedagogicoData } from '@/lib/dataContext'
import { useApp } from '@/lib/context'
import { useSupabaseArray } from '@/lib/useSupabaseCollection'
import { formatDateTime } from '@/lib/utils'
import {
  resolveMomentoRecipientGroups,
  formatMomentoTargetLabel,
  type ResolvedMomentoGroup,
  type ResolvedMomentoMember,
} from '@/lib/agenda/momentoRecipients'
import { canStaffManageMomentoResend } from '@/lib/agenda/momentoResendHelpers'
import { MomentoDestinatariosModal } from '@/components/agenda/MomentoDestinatariosModal'
import { MomentoLightbox } from '@/components/agenda/MomentoLightbox'
import { MomentoVideoPlayer } from '@/components/agenda/MomentoVideoPlayer'

export {
  resolveMomentoRecipientGroups,
  formatMomentoTargetLabel,
  type ResolvedMomentoGroup,
  type ResolvedMomentoMember,
}

// Paleta de temas ultra-modernos com cabeçalho em gradiente, bordas 3D e sombras em camadas
const CARD_HEADER_THEMES = [
  {
    headerGradient: 'linear-gradient(135deg var(--in-oklab, ), #4338ca 0%, #6366f1 52%, #8b5cf6 100%)',
    borderLight: '#c7d2fe',
    borderMid: '#a5b4fc',
    border3D: '#4f46e5',
    shadowRest:
      '0 14px 30px -8px rgba(79, 70, 229, 0.20), 0 6px 14px -4px rgba(15, 23, 42, 0.08), 0 2px 4px rgba(15, 23, 42, 0.05)',
    shadowHover:
      '0 22px 42px -10px rgba(79, 70, 229, 0.30), 0 10px 20px -6px rgba(15, 23, 42, 0.12), 0 4px 8px rgba(15, 23, 42, 0.06)',
    accentColor: '#4f46e5',
    accentBg: '#eef2ff',
  },
  {
    headerGradient: 'linear-gradient(135deg var(--in-oklab, ), #7e22ce 0%, #a855f7 50%, #ec4899 100%)',
    borderLight: '#e9d5ff',
    borderMid: '#d8b4fe',
    border3D: '#9333ea',
    shadowRest:
      '0 14px 30px -8px rgba(147, 51, 234, 0.20), 0 6px 14px -4px rgba(15, 23, 42, 0.08), 0 2px 4px rgba(15, 23, 42, 0.05)',
    shadowHover:
      '0 22px 42px -10px rgba(147, 51, 234, 0.30), 0 10px 20px -6px rgba(15, 23, 42, 0.12), 0 4px 8px rgba(15, 23, 42, 0.06)',
    accentColor: '#9333ea',
    accentBg: '#faf5ff',
  },
  {
    headerGradient: 'linear-gradient(135deg var(--in-oklab, ), #1d4ed8 0%, #2563eb 50%, #06b6d4 100%)',
    borderLight: '#bfdbfe',
    borderMid: '#93c5fd',
    border3D: '#2563eb',
    shadowRest:
      '0 14px 30px -8px rgba(37, 99, 235, 0.20), 0 6px 14px -4px rgba(15, 23, 42, 0.08), 0 2px 4px rgba(15, 23, 42, 0.05)',
    shadowHover:
      '0 22px 42px -10px rgba(37, 99, 235, 0.30), 0 10px 20px -6px rgba(15, 23, 42, 0.12), 0 4px 8px rgba(15, 23, 42, 0.06)',
    accentColor: '#2563eb',
    accentBg: '#eff6ff',
  },
  {
    headerGradient: 'linear-gradient(135deg var(--in-oklab, ), #047857 0%, #059669 50%, #14b8a6 100%)',
    borderLight: '#a7f3d0',
    borderMid: '#6ee7b7',
    border3D: '#059669',
    shadowRest:
      '0 14px 30px -8px rgba(5, 150, 105, 0.20), 0 6px 14px -4px rgba(15, 23, 42, 0.08), 0 2px 4px rgba(15, 23, 42, 0.05)',
    shadowHover:
      '0 22px 42px -10px rgba(5, 150, 105, 0.30), 0 10px 20px -6px rgba(15, 23, 42, 0.12), 0 4px 8px rgba(15, 23, 42, 0.06)',
    accentColor: '#059669',
    accentBg: '#ecfdf5',
  },
  {
    headerGradient: 'linear-gradient(135deg var(--in-oklab, ), #c2410c 0%, #ea580c 50%, #f59e0b 100%)',
    borderLight: '#fed7aa',
    borderMid: '#fdba74',
    border3D: '#ea580c',
    shadowRest:
      '0 14px 30px -8px rgba(234, 88, 12, 0.20), 0 6px 14px -4px rgba(15, 23, 42, 0.08), 0 2px 4px rgba(15, 23, 42, 0.05)',
    shadowHover:
      '0 22px 42px -10px rgba(234, 88, 12, 0.30), 0 10px 20px -6px rgba(15, 23, 42, 0.12), 0 4px 8px rgba(15, 23, 42, 0.06)',
    accentColor: '#ea580c',
    accentBg: '#fff7ed',
  },
  {
    headerGradient: 'linear-gradient(135deg var(--in-oklab, ), #be123c 0%, #e11d48 50%, #ec4899 100%)',
    borderLight: '#fecdd3',
    borderMid: '#fda4af',
    border3D: '#e11d48',
    shadowRest:
      '0 14px 30px -8px rgba(225, 29, 72, 0.20), 0 6px 14px -4px rgba(15, 23, 42, 0.08), 0 2px 4px rgba(15, 23, 42, 0.05)',
    shadowHover:
      '0 22px 42px -10px rgba(225, 29, 72, 0.30), 0 10px 20px -6px rgba(15, 23, 42, 0.12), 0 4px 8px rgba(15, 23, 42, 0.06)',
    accentColor: '#e11d48',
    accentBg: '#fff1f2',
  },
]

type Props = {
  post: ADMomento
  index: number
  onDelete: (id: string | number) => void
  alunos?: any[]
  turmas?: any[]
  colaboradores?: any[]
  equipes?: any[]
}

export function MomentoPostCard({
  post,
  index,
  onDelete,
  alunos: propAlunos,
  turmas: propTurmas,
  colaboradores: propColaboradores,
  equipes: propEquipes,
}: Props) {
  const [slide, setSlide] = useState(0)
  const [showComments, setShowComments] = useState(false)
  const [showTargets, setShowTargets] = useState(false)
  const [isDescExpanded, setIsDescExpanded] = useState(false)
  const [showLightbox, setShowLightbox] = useState(false)

  const { adConfirm, chatGroups = [] } = useAgendaDigital()
  const { turmas: contextTurmas = [] } = usePedagogicoData()
  const shouldFetchFallbackAlunos = !propAlunos || propAlunos.length === 0
  const [fallbackAlunos = []] = useSupabaseArray<any>('alunos/lightweight?limit=2000', [], { enabled: shouldFetchFallbackAlunos })
  const hasStaffTargets = Boolean(
    (post.funcionariosIds && post.funcionariosIds.length > 0) ||
    ((post as any).colaboradoresIds && (post as any).colaboradoresIds.length > 0) ||
    (post.dados?.funcionariosIds && post.dados.funcionariosIds.length > 0) ||
    (post.dados?.colaboradoresIds && post.dados.colaboradoresIds.length > 0) ||
    (post.grupos && post.grupos.length > 0) ||
    (post.dados?.grupos && post.dados.grupos.length > 0)
  )
  const shouldFetchFallbackColabs = (!propColaboradores || propColaboradores.length === 0) && hasStaffTargets
  const shouldFetchFallbackEquipes = (!propEquipes || propEquipes.length === 0) && hasStaffTargets
  const [fallbackColaboradores = []] = useSupabaseArray<any>('configuracoes/usuarios?type=colaboradores&limit=1000', [], { enabled: shouldFetchFallbackColabs })
  const [fallbackEquipes = []] = useSupabaseArray<any>('agenda/equipes', [], { enabled: shouldFetchFallbackEquipes })
  const { currentUser } = useApp()

  const effectiveTurmas = propTurmas && propTurmas.length > 0 ? propTurmas : contextTurmas
  const effectiveAlunos = propAlunos && propAlunos.length > 0 ? propAlunos : fallbackAlunos
  const effectiveColaboradores = propColaboradores && propColaboradores.length > 0 ? propColaboradores : fallbackColaboradores
  const effectiveEquipes = propEquipes && propEquipes.length > 0 ? propEquipes : fallbackEquipes

  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const isSwipingCardRef = useRef(false)

  const medias = post.media || []
  const hasMultiple = medias.length > 1
  const currentMedia = medias[slide]

  // Proactive preloading of next slide
  useEffect(() => {
    if (!medias || medias.length <= 1) return
    const nextIdx = (slide + 1) % medias.length
    const nextMed = medias[nextIdx]
    if (nextMed && nextMed.type !== 'video' && nextMed.url) {
      const img = new Image()
      img.src = nextMed.url
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {})
      }
    }
  }, [slide, medias])

  const handleCardTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
      isSwipingCardRef.current = false
    }
  }

  const handleCardTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current || e.touches.length !== 1) return
    const dx = e.touches[0].clientX - touchStartRef.current.x
    if (Math.abs(dx) > 8) {
      isSwipingCardRef.current = true
    }
  }

  const handleCardTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current || !hasMultiple) return
    const touch = e.changedTouches[0]
    const dx = touch.clientX - touchStartRef.current.x
    const dy = touch.clientY - touchStartRef.current.y

    if (Math.abs(dx) > 35 && Math.abs(dx) > Math.abs(dy)) {
      e.stopPropagation()
      if (dx < 0) {
        setSlide(s => (s === medias.length - 1 ? 0 : s + 1))
      } else {
        setSlide(s => (s === 0 ? medias.length - 1 : s - 1))
      }
    }
    touchStartRef.current = null
  }

  const displayTime = (() => {
    const dt = (post as any).created_at || (post as any).date
    if (dt) {
      try {
        return formatDateTime(dt)
      } catch {
        return post.time || 'Agora'
      }
    }
    return post.time || 'Agora'
  })()

  const authorName =
    !post.author || post.author === 'Administração'
      ? currentUser?.nome || 'Administração'
      : post.author
  const authorInitial = authorName.charAt(0).toUpperCase()
  const theme = CARD_HEADER_THEMES[index % CARD_HEADER_THEMES.length]

  const { isAllSchool, groups: resolvedGroups } = useMemo(
    () =>
      resolveMomentoRecipientGroups(
        post,
        effectiveTurmas,
        chatGroups,
        effectiveAlunos,
        effectiveColaboradores,
        effectiveEquipes
      ),
    [post, effectiveTurmas, chatGroups, effectiveAlunos, effectiveColaboradores, effectiveEquipes]
  )

  const targetLabel = useMemo(
    () => formatMomentoTargetLabel(isAllSchool, resolvedGroups),
    [isAllSchool, resolvedGroups]
  )

  const isClickable = !isAllSchool && resolvedGroups.length > 0
  const canResend = useMemo(
    () => canStaffManageMomentoResend({ user: currentUser, momentoDados: post }),
    [currentUser, post]
  )

  const handleOpenTargetsModal = () => {
    if (!isClickable) return
    setShowTargets(true)
  }

  const descText = (post.desc || '').trim()
  const isLongDesc = descText.length > 140 || descText.split('\n').length > 3

  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `
            :root {
              --in-oklab: ;
            }
            @supports (background: linear-gradient(in oklab, white, black)) {
              :root {
                --in-oklab: in oklab;
              }
            }
          `,
        }}
      />

      {/* Card com Bordas 3D, Sombras em Camadas e Cabeçalho Gradiente */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: 20,
          borderTop: `1.5px solid ${theme.borderLight}`,
          borderLeft: `1.5px solid ${theme.borderLight}`,
          borderRight: `1.5px solid ${theme.borderMid}`,
          borderBottom: `5px solid ${theme.border3D}`,
          boxShadow: theme.shadowRest,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          transition: 'transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.25s ease',
        }}
        onMouseEnter={e => {
          const el = e.currentTarget as HTMLDivElement
          el.style.transform = 'translateY(-5px)'
          el.style.boxShadow = theme.shadowHover
        }}
        onMouseLeave={e => {
          const el = e.currentTarget as HTMLDivElement
          el.style.transform = 'none'
          el.style.boxShadow = theme.shadowRest
        }}
      >
        {/* Header em Gradiente Ultra Moderno */}
        <div
          style={{
            position: 'relative',
            padding: '14px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            background: theme.headerGradient,
            boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.32), 0 2px 10px rgba(15, 23, 42, 0.08)',
            overflow: 'hidden',
          }}
        >
          {/* Brilho suave decorativo no topo direito do cabeçalho */}
          <div
            style={{
              position: 'absolute',
              top: -28,
              right: -18,
              width: 96,
              height: 96,
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(255,255,255,0.24) 0%, transparent 70%)',
              pointerEvents: 'none',
            }}
          />

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 11,
              minWidth: 0,
              flex: 1,
              position: 'relative',
              zIndex: 1,
            }}
          >
            {/* Avatar com efeito Glass 3D */}
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                flexShrink: 0,
                background: 'rgba(255, 255, 255, 0.22)',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
                border: '1.5px solid rgba(255, 255, 255, 0.55)',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
                fontWeight: 800,
                fontSize: 15,
              }}
            >
              {authorInitial}
            </div>

            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: 14,
                  lineHeight: 1.2,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  textShadow: '0 1px 2px rgba(0, 0, 0, 0.16)',
                }}
                title={authorName}
              >
                {authorName}
              </div>

              <div
                style={{
                  marginTop: 5,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  flexWrap: 'wrap',
                }}
              >
                <button
                  type="button"
                  onClick={handleOpenTargetsModal}
                  style={{
                    background: 'rgba(255, 255, 255, 0.20)',
                    backdropFilter: 'blur(6px)',
                    WebkitBackdropFilter: 'blur(6px)',
                    border: '1px solid rgba(255, 255, 255, 0.38)',
                    borderRadius: 999,
                    padding: '2.5px 9px',
                    margin: 0,
                    color: '#ffffff',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: isClickable ? 'pointer' : 'default',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontFamily: 'inherit',
                    maxWidth: 195,
                    boxShadow: '0 2px 6px rgba(0, 0, 0, 0.10)',
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={e => {
                    if (isClickable) {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.32)'
                      e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.6)'
                    }
                  }}
                  onMouseLeave={e => {
                    if (isClickable) {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.20)'
                      e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.38)'
                    }
                  }}
                  title={isClickable ? 'Clique para ver as turmas/grupos e alunos destinatários' : ''}
                >
                  <Users size={11} style={{ flexShrink: 0 }} />
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {targetLabel}
                  </span>
                  {isClickable && <ChevronDown size={11} style={{ flexShrink: 0, opacity: 0.9 }} />}
                </button>
              </div>

              <div
                style={{
                  marginTop: 3,
                  color: 'rgba(255, 255, 255, 0.82)',
                  fontSize: 10.5,
                  fontWeight: 500,
                  whiteSpace: 'nowrap',
                }}
              >
                {displayTime}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => adConfirm('Apagar este momento?', 'Apagar', () => onDelete(post.id))}
            style={{
              position: 'relative',
              zIndex: 1,
              background: 'rgba(255, 255, 255, 0.18)',
              border: '1px solid rgba(255, 255, 255, 0.30)',
              borderRadius: 10,
              padding: 6,
              cursor: 'pointer',
              color: '#ffffff',
              display: 'flex',
              flexShrink: 0,
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.85)'
              e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.5)'
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = 'rgba(255, 255, 255, 0.18)'
              e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.30)'
            }}
            title="Opções do momento"
          >
            <MoreHorizontal size={17} />
          </button>
        </div>

        {/* Media Frame */}
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: 260,
            overflow: 'hidden',
            background: '#0f172a',
            flexShrink: 0,
            cursor: 'pointer',
            touchAction: 'pan-y',
          }}
          onTouchStart={handleCardTouchStart}
          onTouchMove={handleCardTouchMove}
          onTouchEnd={handleCardTouchEnd}
          onClick={() => {
            if (isSwipingCardRef.current) {
              isSwipingCardRef.current = false
              return
            }
            setShowLightbox(true)
          }}
        >
          {currentMedia ? (
            currentMedia.type === 'video' ||
            /\.(mp4|webm|mov|m4v|3gp|mkv|ogv)$/i.test((currentMedia.url || '').split('?')[0]) ? (
              <MomentoVideoPlayer
                src={currentMedia.url}
                poster={currentMedia.thumbnail_url || (currentMedia as any).thumbnail || null}
                objectFit="cover"
                onExpand={() => setShowLightbox(true)}
              />
            ) : (
              <img
                src={currentMedia.url}
                alt="Momento"
                loading="lazy"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            )
          ) : (
            <div
              style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#94a3b8',
                fontSize: 13,
              }}
            >
              Sem Mídia
            </div>
          )}

          {/* Hover overlay hint (apenas para imagens; vídeos já possuem controles e botão de expandir próprios) */}
          {currentMedia && !(currentMedia.type === 'video' || /\.(mp4|webm|mov|m4v|3gp|mkv|ogv)$/i.test((currentMedia.url || '').split('?')[0])) && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: 'rgba(15, 23, 42, 0.18)',
                opacity: 0,
                transition: 'opacity 0.2s',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              onMouseEnter={e => (e.currentTarget.style.opacity = '1')}
              onMouseLeave={e => (e.currentTarget.style.opacity = '0')}
            >
              <div
                style={{
                  background: 'rgba(15, 23, 42, 0.65)',
                  borderRadius: '50%',
                  padding: 10,
                  backdropFilter: 'blur(4px)',
                }}
              >
                <Maximize2 size={20} color="#fff" />
              </div>
            </div>
          )}

          {/* Counter */}
          {medias.length > 1 && (
            <div
              style={{
                position: 'absolute',
                top: 10,
                right: 10,
                background: 'rgba(15, 23, 42, 0.72)',
                backdropFilter: 'blur(6px)',
                color: '#fff',
                fontSize: 11,
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: 999,
                border: '1px solid rgba(255, 255, 255, 0.2)',
                zIndex: 10,
              }}
            >
              {slide + 1}/{medias.length}
            </div>
          )}

          {/* Nav arrows */}
          {hasMultiple && (
            <>
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation()
                  setSlide(s => (s === 0 ? medias.length - 1 : s - 1))
                }}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.65)',
                  cursor: 'pointer',
                  background: 'rgba(255, 255, 255, 0.90)',
                  boxShadow: '0 4px 10px rgba(15, 23, 42, 0.20)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#1e293b',
                  zIndex: 10,
                }}
                aria-label="Mídia anterior"
              >
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation()
                  setSlide(s => (s === medias.length - 1 ? 0 : s + 1))
                }}
                style={{
                  position: 'absolute',
                  right: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.65)',
                  cursor: 'pointer',
                  background: 'rgba(255, 255, 255, 0.90)',
                  boxShadow: '0 4px 10px rgba(15, 23, 42, 0.20)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#1e293b',
                  zIndex: 10,
                }}
                aria-label="Próxima mídia"
              >
                <ChevronRight size={17} />
              </button>
            </>
          )}
        </div>

        {/* Body */}
        <div
          style={{
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            background: '#ffffff',
          }}
        >
          {descText ? (
            <div
              style={{
                background: 'linear-gradient(145deg, #f8fafc 0%, rgba(241, 245, 249, 0.65) 100%)',
                border: '1px solid rgba(226, 232, 240, 0.9)',
                borderLeft: `3.5px solid ${theme.accentColor}`,
                borderRadius: 11,
                padding: '10px 13px',
                boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.9)',
              }}
            >
              <p
                style={{
                  margin: 0,
                  color: '#1e293b',
                  fontFamily: "'Plus Jakarta Sans', 'Inter', 'Outfit', -apple-system, BlinkMacSystemFont, sans-serif",
                  fontSize: '0.875rem',
                  fontWeight: 500,
                  lineHeight: 1.65,
                  letterSpacing: '-0.011em',
                  textAlign: 'start',
                  whiteSpace: 'pre-line',
                  textWrap: 'pretty',
                  overflowWrap: 'break-word',
                  WebkitFontSmoothing: 'antialiased',
                  MozOsxFontSmoothing: 'grayscale',
                  display: isDescExpanded ? 'block' : '-webkit-box',
                  WebkitLineClamp: isDescExpanded ? undefined : 3,
                  WebkitBoxOrient: isDescExpanded ? undefined : 'vertical',
                  overflow: isDescExpanded ? 'visible' : 'hidden',
                }}
              >
                {descText}
              </p>
              {isLongDesc && (
                <button
                  type="button"
                  onClick={() => setIsDescExpanded(v => !v)}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: '5px 0 0',
                    margin: 0,
                    color: theme.accentColor,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  {isDescExpanded ? 'Ver menos' : 'Ver mais'}
                </button>
              )}
            </div>
          ) : (
            <p style={{ margin: 0, color: '#94a3b8', fontSize: 13, fontStyle: 'italic' }}>
              Sem descrição
            </p>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            borderTop: '1px solid #f1f5f9',
            padding: '10px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            background: '#f8fafc',
            marginTop: 'auto',
          }}
        >
          <button
            type="button"
            onClick={() => setShowComments(s => !s)}
            style={{
              background: showComments ? theme.accentBg : 'transparent',
              border: 'none',
              borderRadius: 8,
              padding: '4px 8px',
              marginLeft: -8,
              cursor: 'pointer',
              color: showComments ? theme.accentColor : '#64748b',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12.5,
              fontWeight: 600,
              fontFamily: 'inherit',
              transition: 'all 0.15s ease',
            }}
          >
            <MessageSquare size={15} /> {(post.comments || []).length} Comentários
          </button>
          <div
            style={{
              color: (post.likes || []).length > 0 ? '#f43f5e' : '#64748b',
              background: (post.likes || []).length > 0 ? '#fff1f2' : 'transparent',
              padding: '4px 10px',
              borderRadius: 999,
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 12.5,
              fontWeight: 700,
            }}
          >
            <Heart size={15} fill={(post.likes || []).length > 0 ? '#f43f5e' : 'none'} />
            {(post.likes || []).length} Curtidas
          </div>
        </div>

        {showComments && (
          <div
            style={{
              padding: '10px 16px 14px',
              background: '#f8fafc',
              borderTop: '1px solid #f1f5f9',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {(post.comments || []).length === 0 ? (
              <div style={{ color: '#94a3b8', fontSize: 12, textAlign: 'center', padding: '6px 0' }}>
                Nenhum comentário ainda.
              </div>
            ) : (
              (post.comments || []).map(c => (
                <div
                  key={c.id}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 10,
                    padding: '8px 12px',
                  }}
                >
                  <span style={{ color: '#0f172a', fontWeight: 700, fontSize: 12 }}>{c.author}</span>
                  <span style={{ color: '#94a3b8', fontSize: 11 }}> • {c.time}</span>
                  <div style={{ color: '#334155', fontSize: 12.5, marginTop: 2 }}>{c.text}</div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Modal: Grupos / Turmas Selecionados com expansão de integrantes */}
      <MomentoDestinatariosModal
        isOpen={showTargets}
        onClose={() => setShowTargets(false)}
        groups={resolvedGroups}
        theme={theme}
        momentoId={post.id}
        canResend={canResend}
      />

      {/* Lightbox: Media View com Zoom */}
      <MomentoLightbox
        isOpen={showLightbox && medias.length > 0}
        onClose={() => setShowLightbox(false)}
        media={medias}
        initialIndex={slide}
        author={authorName}
        description={post.desc}
      />
    </>
  )
}

'use client'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter, useSearchParams, useParams } from 'next/navigation'
import { useQueryMomentos } from '@/lib/hooks/useAgendaQueries';
import { getAlunoTodasTurmasEGrupos, canStudentViewMomento, isAlunoCursandoTurma, getAlunoVinculosComPeriodo, resolveTurmaForGrupo } from '@/lib/studentTurmaUtils';


import { useAgendaDigital } from '@/lib/agendaDigitalContext'
import { useData } from '@/lib/dataContext'
import React, { use, useState, useEffect, useMemo, useRef } from 'react'
import { Image as ImageIcon, Heart, MessageCircle, Send, Sparkles, Star, Smile, Camera, Loader2, ChevronLeft, ChevronRight, X, Maximize2, ShieldAlert, AlertCircle, RotateCw, Download } from 'lucide-react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { useApp } from '@/lib/context'
import { EmptyStateCard } from '../../components/EmptyStateCard'
import { getInitials, formatDateTime, downloadMediaFile } from '@/lib/utils'
import { useSelectedStudent } from '@/lib/selectedStudentContext'
import { MomentoSkeleton } from '../../components/MomentoSkeleton'
import { MomentoLightbox } from '@/components/agenda/MomentoLightbox'
import { MomentoVideoPlayer } from '@/components/agenda/MomentoVideoPlayer'
import { useScreenshotProtection } from '@/hooks/useScreenshotProtection'
import { PrivacyProtectionModal } from '@/components/agenda/PrivacyProtectionModal'

export default function ADMomentosPage({ params }: { params: Promise<{ slug: string }>}) {
  const queryClient = useQueryClient()
  // removido const { fetchMomentos } = useAgendaDigital()
  const { adConfig, chatGroups: grupos = [] } = useAgendaDigital()
  const { aluno: contextAluno } = useSelectedStudent()
  const resolvedParams = useParams() as { slug: string }
  
  const { currentUser } = useApp()
  const aluno = contextAluno
  
  const isProtected = adConfig?.permissoes?.ambienteSeguroMomentos !== false

  // Proteção ultra moderna contra prints, capturas e gravações de tela
  const {
    isModalOpen: isPrivacyModalOpen,
    closeModal: closePrivacyModal,
    triggerModal: triggerPrivacyModal,
    handleContextMenu,
    handleDragStart
  } = useScreenshotProtection({ enabled: isProtected, autoEnablePrivacyScreen: isProtected })
  

  
  const searchParams = useSearchParams()
  const espelharRespId = searchParams?.get('espelhar_responsavel');
  const espelharAluno = searchParams?.get('espelhar_aluno') === 'true';
  const isMirroring = !!(espelharRespId || espelharAluno);
  
  const endpoint = resolvedParams?.slug ? `/api/agenda/momentos?aluno_id=${resolvedParams.slug}` : null
  const { data: fetchMomentosData, isLoading: loading, isError, error, refetch, hasNextPage, fetchNextPage } = useQueryMomentos(endpoint, 20)
  const fetchMomentos = useMemo(() => fetchMomentosData?.pages?.flat() || [], [fetchMomentosData])

  const dataCtx = useData();
  const turmas = dataCtx?.turmas || [];
  const preloadedMediaUrlsRef = useRef<Set<string>>(new Set());
  const preloadMomentoMediaUrl = React.useCallback((url?: string | null) => {
    if (typeof window === 'undefined' || !url || preloadedMediaUrlsRef.current.has(url)) return;
    if (preloadedMediaUrlsRef.current.size > 60) preloadedMediaUrlsRef.current.clear();
    preloadedMediaUrlsRef.current.add(url);
    const img = new Image();
    img.src = url;
  }, []);

  // Flag de permissão: se falso, esconde todos os comentários e o input
  const canComment = adConfig?.permissoes?.comentariosMural !== false

  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({})
  const [currentMediaIndex, setCurrentMediaIndex] = useState<Record<string, number>>({})
  const [visibleCount, setVisibleCount] = useState(5)
  const [failedMediaUrls, setFailedMediaUrls] = useState<Record<string, boolean>>({})

  // Suporte a swipe nos cards da timeline
  const touchStartMapRef = useRef<Record<string, { x: number; y: number }>>({})
  const isSwipingCardMapRef = useRef<Record<string, boolean>>({})

  const handleCardTouchStart = (e: React.TouchEvent, id: string | number) => {
    if (e.touches.length === 1) {
      touchStartMapRef.current[String(id)] = { x: e.touches[0].clientX, y: e.touches[0].clientY }
      isSwipingCardMapRef.current[String(id)] = false
    }
  }

  const handleCardTouchMove = (e: React.TouchEvent, id: string | number) => {
    const start = touchStartMapRef.current[String(id)]
    if (!start || e.touches.length !== 1) return
    const dx = e.touches[0].clientX - start.x
    if (Math.abs(dx) > 8) {
      isSwipingCardMapRef.current[String(id)] = true
    }
  }

  const handleCardTouchEnd = (e: React.TouchEvent, id: string | number, mediaLength: number) => {
    const key = String(id)
    const start = touchStartMapRef.current[key]
    if (!start || mediaLength <= 1) return
    const touch = e.changedTouches[0]
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y

    if (Math.abs(dx) > 35 && Math.abs(dx) > Math.abs(dy)) {
      e.stopPropagation()
      if (dx < 0) {
        // swipe left -> next slide
        setCurrentMediaIndex(p => ({ ...p, [key]: (p[key] || 0) < mediaLength - 1 ? (p[key] || 0) + 1 : 0 }))
      } else {
        // swipe right -> prev slide
        setCurrentMediaIndex(p => ({ ...p, [key]: (p[key] || 0) > 0 ? (p[key] || 0) - 1 : mediaLength - 1 }))
      }
    }
    delete touchStartMapRef.current[key]
  }

  const queryItemId = searchParams?.get('id') || searchParams?.get('item_id') || searchParams?.get('momentoId');
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const hasScrolledToItem = React.useRef(false);

  // Estado para o Lightbox/Galeria
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [lightboxMedia, setLightboxMedia] = useState<{ url: string, type: string }[]>([])
  const [lightboxIndex, setLightboxIndex] = useState(0)
  const [isMounted, setIsMounted] = useState(false)

  useEffect(() => { setIsMounted(true) }, [])

  // Prevenir scroll do body quando modal está aberto
  useEffect(() => {
    if (lightboxOpen) document.body.style.overflow = 'hidden';
    else document.body.style.overflow = '';
    return () => { document.body.style.overflow = ''; }
  }, [lightboxOpen]);

  useEffect(() => {
    const handleUpdate = () => {
      refetch()
    }
    window.addEventListener('ad:momentos-insert', handleUpdate)
    window.addEventListener('ad:momentos-update', handleUpdate)
    window.addEventListener('ad:momentos-delete', handleUpdate)
    return () => {
      window.removeEventListener('ad:momentos-insert', handleUpdate)
      window.removeEventListener('ad:momentos-update', handleUpdate)
      window.removeEventListener('ad:momentos-delete', handleUpdate)
    }
  }, [refetch])

  const handleLike = async (momentId: number | string) => {
    const myName = currentUser?.nome || 'Você'
    
    // Otimistic UI
    queryClient.setQueriesData({ queryKey: ['agenda', 'momentos'] }, (old: any) => {
      if (!old || !old.pages) return old;
      return {
        ...old,
        pages: old.pages.map((page: any[]) => page.map((m: any) => {
          if (m.id !== momentId) return m;
          const likesArray = m.likes || []
          const isLiked = likesArray.includes(myName)
          return {
            ...m,
            likes: isLiked ? likesArray.filter((name: string) => name !== myName) : [...likesArray, myName]
          }
        }))
      };
    });

    // Salvar no backend e disparar push
    try {
      await fetch('/api/agenda/momentos/interacoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ momentId, action: 'like', authorName: myName })
      })
    } catch (err) {
      console.error("Error updating like:", err)
    }
  }

  const handlePublishComment = async (momentId: number | string) => {
    if (!canComment) return
    const text = commentInputs[momentId]
    if (!text?.trim()) return

    const myName = currentUser?.nome || 'Você'

    // Otimistic UI
    queryClient.setQueriesData({ queryKey: ['agenda', 'momentos'] }, (old: any) => {
      if (!old || !old.pages) return old;
      return {
        ...old,
        pages: old.pages.map((page: any[]) => page.map((m: any) => {
          if (m.id !== momentId) return m;
          const commentsArray = m.comments || []
          return {
            ...m,
            comments: [...commentsArray, { id: Date.now().toString(), author: myName, text, time: 'Agora' }]
          }
        }))
      };
    });
    setCommentInputs(prev => ({ ...prev, [momentId]: '' }))

    // Salvar no backend e disparar push
    try {
      await fetch('/api/agenda/momentos/interacoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ momentId, action: 'comment', value: text, authorName: myName })
      })
    } catch (err) {
      console.error("Error updating comment:", err)
    }
  }

  const handleDeleteComment = async (momentId: string | number, commentId: string) => {
    queryClient.setQueriesData({ queryKey: ['agenda', 'momentos'] }, (old: any) => {
      if (!old || !old.pages) return old;
      return {
        ...old,
        pages: old.pages.map((page: any[]) => page.map((m: any) => {
          if (m.id !== momentId) return m;
          return {
            ...m,
            comments: (m.comments || []).filter((c: any) => c.id !== commentId)
          }
        }))
      };
    });
    
    try {
      await fetch('/api/agenda/momentos/interacoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ momentId, action: 'delete_comment', commentId })
      })
    } catch (err) {
      console.error("Error deleting momento comment:", err)
    }
  }

  const turmaNameMap = useMemo(() => {
    const map = new Map<string, string>()
    turmas.forEach((t: any) => {
      if (t?.id != null) map.set(String(t.id), t.nome)
      if (t?.codigo != null) map.set(String(t.codigo), t.nome)
      if (t?.nome) map.set(String(t.nome), t.nome)
    })
    return map
  }, [turmas])


  // Momentos filtrados e autorizados com segurança pelo backend e checagem defensiva para este aluno
  const meusMomentos = React.useMemo(() => {
    const cleanId = String(aluno?.id || resolvedParams?.slug || '').replace(/^(a_|_ALU)/, '');
    
    // Conjuntos de turmas e grupos do aluno
    const studentTurmaNames = new Set<string>();
    const studentTurmaIds = new Set<string>();
    const studentGroupNames = new Set<string>();
    const studentGroupIds = new Set<string>();

    if (aluno) {
      if (aluno.turma) studentTurmaIds.add(String(aluno.turma).trim());
      if (aluno.turma_nome) studentTurmaNames.add(String(aluno.turma_nome).trim());

      const vinculos = getAlunoVinculosComPeriodo(aluno, undefined, turmas);
      vinculos.forEach(v => {
        if (v.turmaNome) studentTurmaNames.add(String(v.turmaNome).trim());
        if (v.turmaId) studentTurmaIds.add(String(v.turmaId).trim());
      });

      turmas.forEach((t: any) => {
        if (isAlunoCursandoTurma(aluno, t, t.ano, turmas)) {
          if (t.nome) studentTurmaNames.add(String(t.nome).trim());
          if (t.id != null) studentTurmaIds.add(String(t.id).trim());
          if (t.codigo) studentTurmaIds.add(String(t.codigo).trim());
        }
      });

      grupos.forEach((g: any) => {
        let aIds = g.alunosIds || g.dados?.alunosIds || [];
        if (typeof aIds === 'string') {
          try { aIds = JSON.parse(aIds); } catch { aIds = []; }
        }
        const isMember = (Array.isArray(aIds) ? aIds : []).some(
          (id: any) => String(id).replace(/^(a_|_ALU)/, '') === cleanId
        );
        const gSyncRaw = String(g.syncId || g.dados?.syncId || '').trim();
        const gSyncId = gSyncRaw.replace(/^sync-/, '');
        const isSyncedGroup = Boolean(gSyncRaw || String(g.id || '').startsWith('sync-'));
        const gNome = g.nome || g.dados?.nome;
        const gAno = String(g.ano ?? g.dados?.ano ?? '').trim();
        const gTurmaRef = resolveTurmaForGrupo(g, turmas);
        const isCursando = gTurmaRef ? isAlunoCursandoTurma(aluno, gTurmaRef, g.ano || g.dados?.ano || gTurmaRef.ano, turmas) : false;
        const isHistoricalGroup = vinculos.some(v => {
          if (isSyncedGroup || gTurmaRef) {
            return (
              (gSyncRaw && (gSyncRaw === `sync-${v.turmaId}` || g.id === `sync-${v.turmaId}` || gSyncId === String(v.turmaId))) ||
              (gTurmaRef && String(gTurmaRef.id) === String(v.turmaId))
            );
          }
          const sameYear = !gAno || !v.anoLetivo || gAno === String(v.anoLetivo).trim();
          return sameYear && Boolean(v.turmaNome && v.turmaNome === gNome);
        });

        if (isMember || isCursando || isHistoricalGroup) {
          if (gNome) studentGroupNames.add(String(gNome).trim());
          if (g.id != null) {
            const rawGId = String(g.id).trim();
            studentGroupIds.add(rawGId);
            studentGroupIds.add(rawGId.replace(/^(?:t_|g_|sync-)+/i, '').trim());
          }
          if (gSyncId) studentGroupIds.add(gSyncId);
        }
      });
    }

    const filtered = fetchMomentos.filter(m => {
      if (!cleanId) return true;
      return canStudentViewMomento(m, cleanId, studentTurmaNames, studentTurmaIds, studentGroupNames, studentGroupIds, aluno, turmas);
    });

    return [...filtered].sort((a, b) => {
      const dateA = new Date((a as any).date || (a as any).created_at || 0).getTime();
      const dateB = new Date((b as any).date || (b as any).created_at || 0).getTime();
      return dateB - dateA;
    });
  }, [fetchMomentos, aluno, turmas, grupos, resolvedParams?.slug]);

  useEffect(() => {
    if (!aluno?.id || meusMomentos.length === 0) return;
    
    const isFamily = currentUser?.perfil === 'Família' || currentUser?.perfil === 'Responsável' || currentUser?.cargo === 'Aluno' || currentUser?.cargo === 'Responsável';
    const currentReaderId = isMirroring ? (espelharRespId || resolvedParams.slug) : (currentUser?.id || '');
    if (!currentReaderId) return;

    const legacyResponsavelId = isMirroring ? espelharRespId : ((currentUser as any)?.responsavel_id || (currentUser as any)?.user_metadata?.responsavel_id || '');
    const legacyAlunoId = isMirroring ? (espelharAluno ? resolvedParams.slug : '') : ((currentUser as any)?.aluno_id || (currentUser as any)?.user_metadata?.aluno_id || '');
    const readerIdWithSlug = legacyResponsavelId ? `${legacyResponsavelId}_${aluno.id}` : '';
    const currentReaderWithSlug = `${currentReaderId}_${aluno.id}`;

    // Check which ones are unread
    const unreadIds = meusMomentos
      .filter(m => {
        const leituras = (m as any).leituras || {};
        const isRead = !!(
          leituras[currentReaderId] || 
          (legacyResponsavelId && leituras[legacyResponsavelId]) || 
          (legacyAlunoId && leituras[legacyAlunoId]) ||
          (readerIdWithSlug && leituras[readerIdWithSlug]) ||
          leituras[currentReaderWithSlug]
        );
        return !isRead;
      })
      .map(m => m.id);

    // If mirroring, skip marking as read
    if (isMirroring) return;

    if (unreadIds.length > 0) {
      queryClient.setQueriesData({ queryKey: ['agenda', 'momentos'] }, (old: any) => {
        if (!old || !old.pages) return old;
        const nowIso = new Date().toISOString();
        return {
          ...old,
          pages: old.pages.map((page: any[]) => page.map((m: any) => {
            if (unreadIds.includes(m.id)) {
              return {
                ...m,
                leituras: {
                  ...(m.leituras || {}),
                  ...(isFamily ? {} : { [currentReaderId]: nowIso, [aluno.id]: nowIso }),
                  ...(isFamily && readerIdWithSlug ? { [readerIdWithSlug]: nowIso } : {}),
                  ...(isFamily ? { [currentReaderWithSlug]: nowIso } : {})
                }
              }
            }
            return m;
          }))
        };
      });

      fetch('/api/agenda/notificacoes/marcar-lido', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: 'momento',
          ids: unreadIds,
          alunoId: aluno.id
        })
      })
      .then(res => {
        if (res.ok) {
          window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'))
        }
      })
      .catch(err => console.error('Failed to mark momentos as read:', err));
    }
  }, [meusMomentos, aluno?.id]);

  // Auto-scroll e destaque visual imediato para o item da notificação push (?id=...)
  useEffect(() => {
    if (!queryItemId || hasScrolledToItem.current || meusMomentos.length === 0) return;

    const rawTarget = String(queryItemId).trim();
    const cleanTarget = rawTarget.replace(/^momento_/, '');

    const index = meusMomentos.findIndex((m: any) => {
      const mId = String(m.id).trim();
      const cleanMId = mId.replace(/^momento_/, '');
      return (
        mId === rawTarget ||
        cleanMId === cleanTarget ||
        mId.includes(cleanTarget) ||
        cleanTarget.includes(cleanMId)
      );
    });

    if (index !== -1) {
      const targetItem = meusMomentos[index];
      if (index >= visibleCount) {
        setVisibleCount(index + 5);
      }
      setHighlightedId(String(targetItem.id));
      hasScrolledToItem.current = true;

      let retryTimer: ReturnType<typeof setTimeout> | null = null;
      const tryScroll = (attempts = 0) => {
        const el = document.getElementById(`momento-${targetItem.id}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (attempts < 5) {
          retryTimer = setTimeout(() => tryScroll(attempts + 1), 150);
        }
      };

      const initTimer = setTimeout(() => tryScroll(0), 120);

      const timer = setTimeout(() => {
        setHighlightedId(null);
      }, 6000);
      return () => {
        clearTimeout(initTimer);
        if (retryTimer) clearTimeout(retryTimer);
        clearTimeout(timer);
      };
    }
  }, [queryItemId, meusMomentos, visibleCount]);

  return (
    <div style={{
      position: 'relative',
      minHeight: '100vh',
      paddingBottom: 60,
      background: 'transparent',
      overflow: 'visible'
    }}>
      <style dangerouslySetInnerHTML={{__html: `
        /* Inject dynamic, highly colorful full-viewport premium warm-cool pastel gradient */
        .ad-main-scroll {
          background: transparent !important;
          position: relative !important;
        }

        .polaroid-card {
          background: #ffffff !important;
          padding: 18px 18px 24px 18px !important;
          border-radius: 16px !important;
          border: 1px solid rgba(255, 255, 255, 0.9) !important;
          box-shadow: 0 12px 28px rgba(0,0,0,0.06), 0 1px 3px rgba(0,0,0,0.02) !important;
          width: 100% !important;
          max-width: 480px !important;
          display: flex !important;
          flex-direction: column !important;
          transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.25s ease !important;
          cursor: pointer !important;
        }
        @media (hover: hover) {
          .polaroid-card:hover {
            transform: rotate(0deg) scale(1.03) translateY(-6px) !important;
            border-color: rgba(99, 102, 241, 0.3) !important;
          }
        }

        .media-item-hover .expand-overlay {
          opacity: 0;
          transition: opacity 0.2s ease;
        }
        .media-item-hover:hover .expand-overlay {
          opacity: 1;
        }

        .ad-familiar-momentos-header {
          margin: 24px 16px 32px 16px;
          padding: 22px 28px;
          background: linear-gradient(135deg, rgba(255, 255, 255, 0.96), rgba(248, 250, 252, 0.94));
          border-radius: 24px;
          border: 1px solid rgba(226, 232, 240, 0.9);
          box-shadow: 0 12px 24px rgba(15, 23, 42, 0.04);
          display: flex;
          align-items: center;
          gap: 24px;
          position: relative;
          overflow: hidden;
        }

        .ad-familiar-momentos-icon {
          background: linear-gradient(135deg, rgba(99, 102, 241, 0.12), rgba(236, 72, 153, 0.12));
          width: 64px;
          height: 64px;
          border-radius: 20px;
          display: flex;
          align-items: center;
          justifyContent: center;
          border: 1px solid rgba(255, 255, 255, 0.8);
          box-shadow: 0 8px 18px rgba(99, 102, 241, 0.1);
          transform: rotate(-5deg);
          transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
          flex-shrink: 0;
        }

        .ad-familiar-momentos-title {
          font-size: clamp(22px, 3.5vw, 30px);
          font-weight: 900;
          font-family: 'Outfit', sans-serif;
          margin: 0 0 6px 0;
          letter-spacing: -0.03em;
          background: linear-gradient(135deg, #1e293b 0%, #4338ca 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          filter: drop-shadow(0 2px 4px rgba(0,0,0,0.04));
          line-height: 1.2;
        }

        .ad-familiar-momentos-desc {
          font-size: 15px;
          color: #475569;
          margin: 0;
          font-family: 'Outfit', sans-serif;
          line-height: 1.5;
          font-weight: 500;
        }

        @media (max-width: 768px) {
          .ad-familiar-momentos-header {
            margin: 12px 14px 20px 14px !important;
            padding: 16px 18px !important;
            gap: 16px !important;
            flex-direction: row !important;
            align-items: center !important;
            border-radius: 20px !important;
            box-shadow: 0 10px 25px rgba(15, 23, 42, 0.05), inset 0 1px 0 rgba(255, 255, 255, 1) !important;
          }
          .ad-familiar-momentos-icon {
            width: 52px !important;
            height: 52px !important;
            border-radius: 16px !important;
            transform: rotate(-4deg) !important;
          }
          .ad-familiar-momentos-icon span {
            font-size: 26px !important;
          }
          .ad-familiar-momentos-title {
            font-size: 18px !important;
            margin: 0 0 4px 0 !important;
            line-height: 1.25 !important;
            letter-spacing: -0.02em !important;
            white-space: normal !important;
          }
          .ad-familiar-momentos-desc {
            display: block !important;
            font-size: 12.5px !important;
            line-height: 1.45 !important;
            color: #475569 !important;
          }
          .ad-momentos-feed-container {
            gap: 32px !important;
            padding: 16px 12px !important;
          }
          .polaroid-card {
            padding: 14px 14px 20px 14px !important;
            border-radius: 18px !important;
            box-shadow: 0 12px 30px rgba(0,0,0,0.06), 0 1px 3px rgba(0,0,0,0.02) !important;
          }
          .ad-hide-mobile { display: none !important; }
        }
      `}} />

      {/* Decorative Static Ambient Layers replaced for performance */}
      <div style={{ position: 'relative', zIndex: 10 }}>
        {/* ULTRA MODERN HEADER */}
        <div className="ad-familiar-momentos-header">
          {/* Subtle static gradient overlay inside the header */}
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, background: 'linear-gradient(135deg, rgba(99,102,241,0.04) 0%, rgba(236,72,153,0.04) 50%, rgba(245,158,11,0.03) 100%)', pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '5px', background: 'linear-gradient(180deg, #3b82f6, #8b5cf6, #ec4899, #f59e0b)', borderRadius: '20px 0 0 20px' }} />
          
          <div 
            className="ad-familiar-momentos-icon"
            onMouseEnter={e => e.currentTarget.style.transform = 'rotate(5deg) scale(1.08)'}
            onMouseLeave={e => e.currentTarget.style.transform = 'rotate(-5deg) scale(1)'}
          >
            <span style={{ fontSize: 30, filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.15))' }}>📸</span>
          </div>

          <div style={{ flex: 1, zIndex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 4 }}>
              <h2 className="ad-familiar-momentos-title" style={{ margin: 0 }}>
                Fotos/Vídeos da Turma
              </h2>
              {isProtected ? (
                <button
                  type="button"
                  onClick={triggerPrivacyModal}
                  title="Informações de Privacidade e Proteção contra Prints"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 12px',
                    borderRadius: 20,
                    background: 'rgba(99, 102, 241, 0.1)',
                    border: '1px solid rgba(99, 102, 241, 0.25)',
                    color: '#4f46e5',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    boxShadow: '0 2px 8px rgba(99, 102, 241, 0.08)'
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.background = 'rgba(99, 102, 241, 0.18)'
                    e.currentTarget.style.transform = 'scale(1.03)'
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.background = 'rgba(99, 102, 241, 0.1)'
                    e.currentTarget.style.transform = 'scale(1)'
                  }}
                >
                  <ShieldAlert size={14} color="#4f46e5" />
                  <span>Ambiente Protegido</span>
                </button>
              ) : (
                <div
                  title="O salvamento de fotos/vídeos e capturas de tela foram liberados pela administração escolar"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 12px',
                    borderRadius: 20,
                    background: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    color: '#059669',
                    fontSize: 12,
                    fontWeight: 700,
                    boxShadow: '0 2px 8px rgba(16, 185, 129, 0.08)'
                  }}
                >
                  <Download size={14} color="#059669" />
                  <span>Downloads & Prints Liberados</span>
                </div>
              )}
            </div>
            <p className="ad-familiar-momentos-desc">
              Acompanhe o dia a dia, sorrisos e as atividades incríveis.
            </p>
          </div>
        </div>

        {meusMomentos.length === 0 ? (
          <div style={{ padding: '0 24px' }}>
            {loading || !aluno ? (
              <MomentoSkeleton count={2} />
            ) : isError ? (
              <div
                style={{
                  background: '#ffffff',
                  padding: '50px 24px',
                  borderRadius: 32,
                  textAlign: 'center',
                  border: '1px solid #fee2e2',
                  boxShadow: '0 10px 24px rgba(239, 68, 68, 0.05)',
                  maxWidth: 480,
                  margin: '0 auto',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  animation: 'adFadeIn 0.25s ease'
                }}
              >
                <div style={{
                  width: 60,
                  height: 60,
                  borderRadius: '50%',
                  background: '#fef2f2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 16,
                  color: '#ef4444'
                }}>
                  <AlertCircle size={32} />
                </div>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#1f2937', marginBottom: 8 }}>
                  Não foi possível carregar os momentos
                </h3>
                <p style={{ fontSize: '0.875rem', color: '#6b7280', maxWidth: 360, margin: '0 auto 20px', lineHeight: 1.5 }}>
                  Ocorreu uma instabilidade na conexão ou na autorização. Toque abaixo para tentar novamente.
                </p>
                <button
                  type="button"
                  onClick={() => refetch()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '12px 24px',
                    borderRadius: 16,
                    background: 'linear-gradient(135deg, #ec4899 0%, #db2777 100%)',
                    color: '#ffffff',
                    fontWeight: 600,
                    fontSize: '0.875rem',
                    border: 'none',
                    cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(219, 39, 119, 0.25)'
                  }}
                >
                  <RotateCw size={15} /> Tentar novamente
                </button>
              </div>
            ) : (
              <div
                style={{
                  background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
                  padding: '80px 40px',
                  borderRadius: 32,
                  textAlign: 'center',
                  border: '1px solid rgba(226, 232, 240, 0.85)',
                  boxShadow: '0 16px 32px rgba(15, 23, 42, 0.04)',
                  position: 'relative',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  maxWidth: 500,
                  margin: '0 auto',
                  animation: 'adFadeIn 0.25s ease'
                }}
              >
                <div
                  style={{
                    width: 80,
                    height: 80,
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #fdf2f8 0%, #fce7f3 100%)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 24,
                    position: 'relative',
                    zIndex: 1,
                    boxShadow: '0 8px 20px rgba(236, 72, 153, 0.14)'
                  }}
                >
                  <Camera size={40} color="#db2777" strokeWidth={1.5} />
                  <div
                    style={{ position: 'absolute', inset: -10, border: '1px dashed rgba(236, 72, 153, 0.3)', borderRadius: '50%' }}
                  />
                  <div
                    style={{ position: 'absolute', top: -4, right: -4, background: '#fff', borderRadius: '50%', padding: 4, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}
                  >
                    <Sparkles size={16} color="#ec4899" />
                  </div>
                </div>

                <h3
                  style={{ fontSize: 24, fontWeight: 800, color: '#0f172a', marginBottom: 12, letterSpacing: '-0.02em', position: 'relative', zIndex: 1 }}
                >
                  Nenhum Momento Registrado
                </h3>

                <p
                  style={{ fontSize: 15, color: '#64748b', lineHeight: 1.6, margin: 0, maxWidth: 400, position: 'relative', zIndex: 1 }}
                >
                  Ainda não há fotos publicadas hoje. Fique de olho, em breve novidades aparecerão por aqui!
                </p>
              </div>
            )}
          </div>
        ) : (
          <div 
            className={`ad-momentos-feed-container ${isProtected ? 'momentos-protected-content' : ''}`}
            onContextMenu={isProtected ? handleContextMenu : undefined}
            style={{ 
              display: 'flex', 
              flexDirection: 'column',
              alignItems: 'center',
              gap: 48, 
              padding: '24px 16px', 
            }}
          >
            {meusMomentos.slice(0, visibleCount).map((m, index) => {
              // Associa uma rotação inicial sutil e fixa com base no index
              const initialRotation = ((index * 3) % 5) - 2;
              const displayTime = (() => {
                const dt = (m as any).created_at || (m as any).date;
                if (dt) {
                  try {
                    return formatDateTime(dt);
                  } catch (e) {
                    return m.time || 'Agora';
                  }
                }
                return m.time || 'Agora';
              })()
              const isHighlighted = highlightedId === String(m.id);
              return (
                <div 
                  key={m.id} 
                  id={`momento-${m.id}`}
                  className="polaroid-card"
                  style={{ 
                    transform: isHighlighted ? 'scale(1.02)' : `rotate(${initialRotation}deg)`,
                    ...(isHighlighted ? {
                      boxShadow: '0 0 0 4px #8b5cf6, 0 20px 40px rgba(139, 92, 246, 0.4)',
                      transition: 'all 0.4s cubic-bezier(0.16, 1, 0.3, 1)'
                    } : {})
                  }}
                >
                  {isHighlighted && (
                    <div style={{
                      position: 'absolute',
                      top: -12,
                      right: 20,
                      background: 'linear-gradient(135deg, #7c3aed, #ec4899)',
                      color: '#ffffff',
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '4px 12px',
                      borderRadius: 999,
                      boxShadow: '0 4px 12px rgba(124, 58, 237, 0.4)',
                      zIndex: 20,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5
                    }}>
                      <Sparkles size={12} />
                      Notificação
                    </div>
                  )}
                  {/* Header Simplificado para caber no formato polaroid */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                    <div className="avatar" style={{ width: 36, height: 36, borderRadius: '50%', background: 'linear-gradient(135deg, #7928CA, #FF0080)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: 13, boxShadow: '0 4px 10px rgba(121,40,202,0.2)' }}>
                      {getInitials(m.author)}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.author}</div>
                      <div style={{ fontSize: 11, color: '#64748b', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '340px' }}>
                        {(() => {
                          const hasAlunos = m.alunosIds && m.alunosIds.length > 0;
                          const label = (() => {
                            if (hasAlunos) {
                              const names = m.alunosNomes || [];
                              if (names.length > 0) {
                                if (names.length > 2) return `${names.length} Alunos`;
                                return names.join(', ');
                              }
                              return `${m.alunosIds?.length || 0} Aluno(s)`;
                            }
                            const classes = m.targetClasses || [];
                            if (classes.some((c: string) => c.toLowerCase() === 'todos' || c.toLowerCase() === 'toda a escola' || c.toLowerCase() === 'todas')) return 'Toda a Escola';
                            const classNames = classes.map((c: string) => turmaNameMap.get(String(c)) || c);
                            if (classNames.length > 2) return `${classNames.length} Turmas`;
                            return classNames.join(', ');
                          })()
                          return `${hasAlunos ? 'Alunos' : 'Turma'}: ${label}`;
                        })()} • {displayTime}
                      </div>
                    </div>
                  </div>

                  {/* Mídia estilo Filme Polaroid */}
                  <div style={{ 
                    width: '100%', 
                    aspectRatio: '1/1', // quadrada formato polaroid
                    background: '#0a0e17', 
                    overflow: 'hidden',
                    borderRadius: 12,
                    marginBottom: 16,
                    display: 'flex',
                    boxShadow: 'inset 0 4px 12px rgba(0,0,0,0.3)',
                    border: '1px solid rgba(0,0,0,0.1)',
                    position: 'relative'
                  }}>
                    {(() => {
                      const mediaList = m.media || []
                      if (mediaList.length === 0) return null
                      const activeIndex = currentMediaIndex[m.id] || 0
                      const med = mediaList[activeIndex]

                      return (
                        <div style={{ width: '100%', height: '100%' }}>
                          <div 
                            className="media-item-hover"
                            style={{ width: '100%', height: '100%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', cursor: 'pointer', touchAction: 'pan-y' }}
                            onTouchStart={(e) => handleCardTouchStart(e, m.id)}
                            onTouchMove={(e) => handleCardTouchMove(e, m.id)}
                            onTouchEnd={(e) => handleCardTouchEnd(e, m.id, mediaList.length)}
                            onClick={() => {
                              if (isSwipingCardMapRef.current[m.id]) {
                                delete isSwipingCardMapRef.current[m.id]
                                return
                              }
                              setLightboxMedia(m.media.map((item: any) => ({
                                url: item.url,
                                type: item.type === 'video' || /\.(mp4|webm|mov|m4v|3gp|mkv|ogv)$/i.test((item.url || '').split('?')[0]) ? 'video' : 'image',
                                poster: item.thumbnail_url || item.thumbnail || null
                              })))
                              setLightboxIndex(activeIndex)
                              setLightboxOpen(true)
                            }}
                          >
                            {(() => {
                              if (failedMediaUrls[med?.url]) {
                                return (
                                  <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#0a0e17', color: '#94a3b8', gap: 8, padding: 16, textAlign: 'center' }}>
                                    <ImageIcon size={36} style={{ opacity: 0.35, color: '#64748b' }} />
                                    <span style={{ fontSize: 13, fontWeight: 500, color: '#94a3b8' }}>Foto indisponível</span>
                                  </div>
                                );
                              }

                              const isVideo = med.type === 'video' || /\.(mp4|webm|mov|m4v|3gp|mkv|ogv)$/i.test((med.url || '').split('?')[0]);
                              if (isVideo) {
                                return (
                                  <MomentoVideoPlayer
                                    src={med.url}
                                    poster={med.thumbnail_url || med.thumbnail || null}
                                    isProtected={isProtected}
                                    onContextMenu={isProtected ? handleContextMenu : undefined}
                                    onClick={(e) => e?.stopPropagation()}
                                    onExpand={() => {
                                      setLightboxMedia(m.media.map((item: any) => ({
                                        url: item.url,
                                        type: item.type === 'video' || /\.(mp4|webm|mov|m4v|3gp|mkv|ogv)$/i.test((item.url || '').split('?')[0]) ? 'video' : 'image',
                                        thumbnail_url: item.thumbnail_url || item.thumbnail || null
                                      })));
                                      setLightboxIndex(activeIndex);
                                      setLightboxOpen(true);
                                    }}
                                  />
                                );
                              }
                              return (
                                <>
                                  <img 
                                    src={med.url} 
                                    alt="Momento Escolar" 
                                    loading="lazy"
                                    decoding="async"
                                    draggable={!isProtected}
                                    onDragStart={isProtected ? handleDragStart : undefined}
                                    onContextMenu={isProtected ? handleContextMenu : undefined}
                                    style={{ width: '100%', height: '100%', objectFit: 'contain', transition: 'transform 0.5s ease' }} 
                                    onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.06)'}
                                    onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
                                    onError={() => {
                                      setFailedMediaUrls(prev => ({ ...prev, [med.url]: true }));
                                    }}
                                  />
                                  <div className="expand-overlay" style={{ position: 'absolute', inset: 0, background: 'rgba(15,23,42,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <Maximize2 color="white" size={32} />
                                  </div>
                                </>
                              );
                            })()}
                          </div>

                          {mediaList.length > 1 && (
                            <>
                              <button 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const prevIdx = activeIndex > 0 ? activeIndex - 1 : mediaList.length - 1;
                                  const nextAfter = prevIdx > 0 ? prevIdx - 1 : mediaList.length - 1;
                                  const prefetchCandidate = mediaList[nextAfter];
                                  if (prefetchCandidate && prefetchCandidate.type !== 'video') preloadMomentoMediaUrl(prefetchCandidate.url);
                                  setCurrentMediaIndex(p => ({ ...p, [m.id]: prevIdx }));
                                }}
                                style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', background: 'rgba(15,23,42,0.85)', color: 'white', border: 'none', borderRadius: '50%', width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 10, transition: 'background 0.2s' }}
                                onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.7)'}
                                onMouseLeave={e => e.currentTarget.style.background = 'rgba(15,23,42,0.85)'}
                              >
                                <ChevronLeft size={20} />
                              </button>
                              <button 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const nextIdx = activeIndex < mediaList.length - 1 ? activeIndex + 1 : 0;
                                  const prefetchCandidate = mediaList[(nextIdx + 1) % mediaList.length];
                                  if (prefetchCandidate && prefetchCandidate.type !== 'video') preloadMomentoMediaUrl(prefetchCandidate.url);
                                  setCurrentMediaIndex(p => ({ ...p, [m.id]: nextIdx }));
                                }} 
                                style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'rgba(15,23,42,0.85)', color: 'white', border: 'none', borderRadius: '50%', width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 10, transition: 'background 0.2s' }}
                                onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.7)'}
                                onMouseLeave={e => e.currentTarget.style.background = 'rgba(15,23,42,0.85)'}
                              >
                                <ChevronRight size={20} />
                              </button>
                              <div style={{ position: 'absolute', bottom: 12, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 6, zIndex: 10, background: 'rgba(15,23,42,0.85)', padding: '4px 8px', borderRadius: 12 }}>
                                {mediaList.map((_: any, idx: number) => (
                                  <div key={idx} style={{ width: 6, height: 6, borderRadius: '50%', background: idx === activeIndex ? 'white' : 'rgba(255,255,255,0.4)', transition: 'background 0.3s' }} />
                                ))}
                              </div>
                            </>
                          )}
                        </div>
                      )
                    })()}
                  </div>

                  {/* Rodapé Polaroid */}
                  <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '0 4px' }}>
                    
                    {m.desc && m.desc.trim() && (
                      <div
                        style={{
                          background: 'linear-gradient(145deg, #f8fafc 0%, rgba(241, 245, 249, 0.65) 100%)',
                          border: '1px solid rgba(226, 232, 240, 0.9)',
                          borderLeft: '3.5px solid #6366f1',
                          borderRadius: 12,
                          padding: '12px 15px',
                          marginBottom: 16,
                          boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 1px 2px rgba(15, 23, 42, 0.02)',
                        }}
                      >
                        <p
                          style={{
                            margin: 0,
                            fontSize: 'clamp(0.9rem, 0.875rem + 0.15vw, 0.95rem)',
                            lineHeight: 1.65,
                            color: '#1e293b',
                            fontFamily: "'Plus Jakarta Sans', 'Inter', 'Outfit', -apple-system, BlinkMacSystemFont, sans-serif",
                            fontWeight: 500,
                            letterSpacing: '-0.011em',
                            textAlign: 'start',
                            whiteSpace: 'pre-line',
                            textWrap: 'pretty',
                            overflowWrap: 'break-word',
                            WebkitFontSmoothing: 'antialiased',
                            MozOsxFontSmoothing: 'grayscale',
                          }}
                        >
                          {m.desc.trim()}
                        </p>
                      </div>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
                       <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                         <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6 }}>
                           <Heart 
                             size={20} 
                             color={(m.likes || []).includes(currentUser?.nome || 'Você') ? '#ef4444' : '#64748b'} 
                             fill={(m.likes || []).includes(currentUser?.nome || 'Você') ? '#ef4444' : 'none'}
                             cursor="pointer" 
                             onClick={() => handleLike(m.id)}
                             style={{ transition: 'all 0.2s', filter: (m.likes || []).includes(currentUser?.nome || 'Você') ? 'drop-shadow(0 4px 6px rgba(239,68,68,0.3))' : 'none' }}
                           />
                           <span style={{ fontSize: 13, fontWeight: 700, color: '#64748b' }}>{(m.likes || []).length}</span>
                         </div>
                         {canComment && (
                           <div style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }} onClick={() => { document.getElementById(`comment-input-${m.id}`)?.focus() }}>
                             <MessageCircle size={20} color="#64748b" />
                             <span style={{ fontSize: 13, fontWeight: 700, color: '#64748b' }}>{(m.comments || []).length}</span>
                           </div>
                         )}
                       </div>

                       {!isProtected && (
                         <button
                           type="button"
                           onClick={(e) => {
                             e.stopPropagation()
                             const mediaList = m.media || []
                             const activeIdx = currentMediaIndex[m.id] || 0
                             const med = mediaList[activeIdx]
                             if (med?.url) {
                               toast.success('Iniciando download da mídia...')
                               downloadMediaFile(med.url, `momento-${m.id}-${activeIdx + 1}`)
                             }
                           }}
                           title="Baixar esta foto/vídeo para seu dispositivo"
                           style={{
                             display: 'inline-flex',
                             alignItems: 'center',
                             gap: 5,
                             background: 'rgba(16, 185, 129, 0.08)',
                             color: '#059669',
                             border: '1px solid rgba(16, 185, 129, 0.25)',
                             borderRadius: 16,
                             padding: '4px 10px',
                             fontSize: 12,
                             fontWeight: 700,
                             cursor: 'pointer',
                             transition: 'all 0.2s'
                           }}
                           onMouseEnter={e => {
                             e.currentTarget.style.background = 'rgba(16, 185, 129, 0.16)'
                             e.currentTarget.style.transform = 'scale(1.03)'
                           }}
                           onMouseLeave={e => {
                             e.currentTarget.style.background = 'rgba(16, 185, 129, 0.08)'
                             e.currentTarget.style.transform = 'scale(1)'
                           }}
                         >
                           <Download size={14} />
                           <span>Salvar Mídia</span>
                         </button>
                       )}
                    </div>

                    {/* Comentários Minimais */}
                    {canComment && (m.comments || []).length > 0 && (
                      <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 110, overflowY: 'auto', paddingRight: 4, background: '#f8fafc', padding: 8, borderRadius: 10, border: '1px solid #f1f5f9' }}>
                        {(m.comments || []).map((c: any) => (
                          <div key={c.id} style={{ fontSize: 12, lineHeight: 1.4, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <div>
                              <span style={{ fontWeight: 700, marginRight: 6, color: '#1e293b' }}>{c.author}</span>
                              <span style={{ color: '#475569' }}>{c.text}</span>
                            </div>
                            {c.author === (currentUser?.nome || 'Você') && (
                              <button 
                                onClick={() => handleDeleteComment(m.id, c.id)}
                                title="Excluir meu comentário"
                                style={{ 
                                  background: 'none', 
                                  border: 'none', 
                                  cursor: 'pointer', 
                                  color: '#ef4444', 
                                  padding: '2px', 
                                  opacity: 0.7,
                                  display: 'flex'
                                }}
                                onMouseOver={e => e.currentTarget.style.opacity = '1'}
                                onMouseOut={e => e.currentTarget.style.opacity = '0.7'}
                              >
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {canComment && (
                      <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed #e2e8f0', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input 
                          id={`comment-input-${m.id}`}
                          type="text" 
                          value={commentInputs[m.id] || ''}
                          onChange={e => setCommentInputs(p => ({ ...p, [m.id]: e.target.value }))}
                          placeholder="Adicione um comentário..." 
                          style={{ flex: 1, border: 'none', background: 'transparent', fontSize: 13, outline: 'none', color: '#1e293b' }}
                          onKeyDown={e => { if (e.key === 'Enter') handlePublishComment(m.id) }}
                        />
                        <button 
                          onClick={() => handlePublishComment(m.id)}
                          style={{ background: 'none', border: 'none', color: '#4f46e5', fontWeight: 700, cursor: 'pointer', fontSize: 13, opacity: commentInputs[m.id]?.trim() ? 1 : 0.5, transition: 'opacity 0.2s' }}
                          disabled={!commentInputs[m.id]?.trim()}
                        >
                          Publicar
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            
            {(visibleCount < meusMomentos.length || hasNextPage) && (
              <button 
                onClick={() => {
                  if (visibleCount >= meusMomentos.length && hasNextPage && fetchNextPage) {
                    fetchNextPage()
                  }
                  setVisibleCount(prev => prev + 5)
                }}
                className="btn btn-secondary" 
                style={{ 
                  marginTop: 20, 
                  padding: '12px 24px', 
                  borderRadius: 20, 
                  fontWeight: 700, 
                  background: 'white', 
                  boxShadow: '0 4px 14px rgba(0,0,0,0.05)',
                  border: '1px solid hsl(var(--border-subtle))'
                }}
              >
                Carregar Mais
              </button>
            )}
          </div>
        )}
      </div>
      
      {/* LIGHTBOX / GALLERY MODAL COM SUPORTE A ZOOM */}
      <MomentoLightbox
        isOpen={lightboxOpen && lightboxMedia.length > 0}
        onClose={() => setLightboxOpen(false)}
        media={lightboxMedia}
        initialIndex={lightboxIndex}
        isProtected={isProtected}
      />

      {/* MODAL ULTRA MODERNO DE PRIVACIDADE CONTRA PRINTS */}
      <PrivacyProtectionModal
        isOpen={isPrivacyModalOpen && isProtected}
        onClose={closePrivacyModal}
      />
    </div>
  )
}

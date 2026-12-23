'use client'
import { useSearchParams } from 'next/navigation'
import { useSupabaseArray } from '@/lib/useSupabaseCollection';


import { useAgendaDigital, ADMomento, ADMedia } from '@/lib/agendaDigitalContext'
import { useData } from '@/lib/dataContext'
import React, { useState, useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X, Expand, Play, Heart, MessageCircle, Share2, Filter, Upload, Trash2, Camera, Download, PlayCircle, MoreVertical, Image as ImageIcon, Sparkles, Smile, Star, Send, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Maximize2, Plus, Check, Loader2, Video, Users, Globe, ShieldAlert } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { TurmaDropdown } from '../components/TurmaDropdown'
import { useApp } from '@/lib/context'
import { EmptyStateCard } from '../../components/EmptyStateCard'
import { getInitials, formatDateTime } from '@/lib/utils'
import { uploadFileToSupabase } from '@/lib/upload/uploadClient'
import { apiFetch } from '@/lib/api/apiClient'
import { compressImage, compressVideo, formatFileSize, extractVideoThumbnail, thumbnailDataUrlToFile } from '@/lib/mediaCompressor'
import { DestinatariosModal } from '@/components/agenda/DestinatariosModal'
import { MomentoVideoPlayer } from '@/components/agenda/MomentoVideoPlayer'
import { resolveMomentoRecipientGroups, formatMomentoTargetLabel, ResolvedMomentoGroup } from '@/components/agenda/MomentoPostCard'
import { isAlunoCursandoTurma, resolveGrupoForTurma } from '@/lib/studentTurmaUtils'

import { useQueryClient } from '@tanstack/react-query'
import { useAgendaRealtime } from '@/hooks/useAgendaRealtime'
import { MomentoSkeleton } from '../../components/MomentoSkeleton'
import { MomentoLightbox } from '@/components/agenda/MomentoLightbox'
import { useScreenshotProtection } from '@/hooks/useScreenshotProtection'
import { PrivacyProtectionModal } from '@/components/agenda/PrivacyProtectionModal'
import { useQueryMomentos } from '@/lib/hooks/useAgendaQueries'

const ClientPortal = ({ children }: { children: React.ReactNode }) => {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, []);
  return mounted ? createPortal(children, document.body) : null;
};

export default function ADMomentosPage() {
  const queryClient = useQueryClient()
  const { 
    momentosFeed: globalMomentosFeed, 
    isDataLoading, 
    hasNextPageMomentos: globalHasNextPageMomentos, 
    fetchNextPageMomentos: globalFetchNextPageMomentos, 
    setMomentosFeed, 
    setMomentosFeedLocally, 
    adAlert,
    adConfig 
  } = useAgendaDigital()
  
  const isProtected = adConfig?.permissoes?.ambienteSeguroMomentos !== false

  // Proteção ultra moderna contra prints, capturas e gravações de tela
  const {
    isModalOpen: isPrivacyModalOpen,
    closeModal: closePrivacyModal,
    triggerModal: triggerPrivacyModal,
    handleContextMenu,
    handleDragStart
  } = useScreenshotProtection({ enabled: isProtected, autoEnablePrivacyScreen: isProtected })
  const { currentUser } = useApp()

  const searchParams = useSearchParams()
  const espelharColabId = searchParams?.get('espelhar_colaborador')
  const espelharPerfil = searchParams?.get('espelhar_perfil')
  const isMirroring = !!espelharColabId

  const { turmas = [], cfgCalendarioLetivo = [] } = useData()
  const [alunos] = useSupabaseArray<any>('alunos/lightweight?limit=2000')
  const [colaboradores = []] = useSupabaseArray<any>('configuracoes/usuarios?type=colaboradores&limit=1000')

  const mirroredColab = useMemo(() => {
    if (!isMirroring || !espelharColabId) return null
    const cleanId = String(espelharColabId).replace(/^f_?/, '').trim().toLowerCase()
    return (colaboradores || []).find((c: any) => {
      const cId = String(c.id || c.dados?.id || '').replace(/^f_?/, '').trim().toLowerCase()
      const cAuth = String(c.auth_id || c.dados?.auth_id || '').replace(/^f_?/, '').trim().toLowerCase()
      const cLegacy = String(c.uid_legacy || c.dados?.uid_legacy || '').replace(/^f_?/, '').trim().toLowerCase()
      return cId === cleanId || cAuth === cleanId || cLegacy === cleanId
    })
  }, [isMirroring, espelharColabId, colaboradores])

  const effectiveUser = useMemo(() => {
    if (espelharColabId) {
      return {
        ...currentUser,
        id: espelharColabId,
        nome: searchParams?.get('espelhar_nome') || mirroredColab?.nome || 'Colaborador',
        cargo: searchParams?.get('espelhar_cargo') || mirroredColab?.cargo || 'Colaborador',
        perfil: espelharPerfil || mirroredColab?.perfil || 'colaborador',
        email: mirroredColab?.email || mirroredColab?.dados?.email || '',
        auth_id: mirroredColab?.auth_id || mirroredColab?.dados?.auth_id || '',
        uid_legacy: mirroredColab?.uid_legacy || mirroredColab?.dados?.uid_legacy || ''
      }
    }
    return currentUser
  }, [currentUser, espelharColabId, espelharPerfil, searchParams, mirroredColab])

  // Flag de permissão: se falso, desativa comentários no mural
  const canComment = adConfig?.permissoes?.comentariosMural !== false

  const endpointMomentos = espelharColabId 
    ? `/api/agenda/momentos?colaborador_id=${encodeURIComponent(espelharColabId)}` 
    : '/api/agenda/momentos'

  const {
    data: localMomentosData,
    isLoading: localMomentosLoading,
    isFetching: localMomentosFetching,
    fetchNextPage: localFetchNextPageMomentos,
    hasNextPage: localHasNextPageMomentos,
    isFetchingNextPage: localIsFetchingNextPage
  } = useQueryMomentos(endpointMomentos, 20, { enabled: true })

  const momentosFeed = useMemo(() => {
    if (localMomentosData?.pages && localMomentosData.pages.length > 0) {
      return localMomentosData.pages.flat();
    }
    return globalMomentosFeed || []
  }, [localMomentosData?.pages, globalMomentosFeed])

  const momentosLoading = localMomentosLoading || localMomentosFetching
  const fetchNextPageMomentos = localFetchNextPageMomentos || globalFetchNextPageMomentos
  const hasNextPageMomentos = localHasNextPageMomentos ?? globalHasNextPageMomentos
  
  const [showModal, setShowModal] = useState(false)
  const [showDestModal, setShowDestModal] = useState(false)
  const [showAllDestinatarios, setShowAllDestinatarios] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({})
  const [mediaThumbnails, setMediaThumbnails] = useState<Record<string, string>>({})
  const [mediaOriginalSizes, setMediaOriginalSizes] = useState<Record<string, number>>({})
  const [isProcessingMedia, setIsProcessingMedia] = useState(false)
  const [newPost, setNewPost] = useState({
    mediaFiles: [] as File[],
    targetClasses: [] as { id: string; name: string; type: 'turma' | 'funcionario' | 'aluno' | 'grupo' }[],
    desc: ''
  })

  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({})
  const [currentMediaIndex, setCurrentMediaIndex] = useState<Record<string, number>>({})
  const [isDeleting, setIsDeleting] = useState<string | null>(null)
  const [activeTargetsGroups, setActiveTargetsGroups] = useState<ResolvedMomentoGroup[] | null>(null)
  const [expandedTargetGroups, setExpandedTargetGroups] = useState<Record<string, boolean>>({})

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

  // Estado para o Lightbox/Galeria
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [lightboxMedia, setLightboxMedia] = useState<{ url: string, type: string }[]>([])
  const [lightboxIndex, setLightboxIndex] = useState(0)
  const [isMounted, setIsMounted] = useState(false)
  const [highlightedId, setHighlightedId] = useState<string | null>(null)

  const queryId = searchParams?.get('id')
  const hasAutoOpenedMomento = useRef(false)

  useEffect(() => {
    if (!queryId || hasAutoOpenedMomento.current) return

    const openMomento = (target: any) => {
      hasAutoOpenedMomento.current = true
      setHighlightedId(String(target.id))
      setVisibleCount(prev => Math.max(prev, 15))
      const targetMedia = target.media || target.midias || []
      if (targetMedia && targetMedia.length > 0) {
        setLightboxMedia(targetMedia.map((item: any) => ({
          url: item.url,
          type: item.type === 'video' || /\.(mp4|webm|mov|m4v|3gp|mkv|ogv)$/i.test((item.url || '').split('?')[0]) ? 'video' : 'image',
          poster: item.thumbnail_url || item.thumbnailUrl || item.poster || undefined
        })))
        setLightboxIndex(0)
        setLightboxOpen(true)
      }
      setTimeout(() => {
        const el = document.getElementById(`momento-${target.id}`)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }, 400)
    }

    const target = (momentosFeed || []).find((m: any) => String(m.id) === String(queryId))
    if (target) {
      openMomento(target)
    } else {
      fetch(`/api/agenda/momentos?id=${encodeURIComponent(queryId)}`)
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (data && Array.isArray(data) && data.length > 0) {
            openMomento(data[0])
          }
        })
        .catch(err => console.error('Erro ao buscar momento alvo:', err))
    }
  }, [queryId, momentosFeed])

  useEffect(() => { setIsMounted(true) }, [])

  // Prevenir scroll do body quando modal está aberto
  useEffect(() => {
    if (lightboxOpen) document.body.style.overflow = 'hidden';
    else document.body.style.overflow = '';
    return () => { document.body.style.overflow = ''; }
  }, [lightboxOpen]);

  useAgendaRealtime({
    table: 'momentos',
    toastConfig: {
      enabled: true,
      insertMessage: (doc) => `Novo momento de ${doc.author || doc.dados?.author || 'alguém'}!`,
      updateMessage: (doc) => `Momento atualizado!`,
      icon: <Camera size={18} color="#00D2FF" />
    },
    onInsert: ({ new: newMomento }) => {
      const merged = { ...newMomento, ...(newMomento?.dados || {}), _isNew: true };
      if (setMomentosFeedLocally) {
        setMomentosFeedLocally((prev: any[]) => {
          if (prev.some((p: any) => String(p.id) === String(merged.id))) return prev;
          const newFeed = [merged, ...prev].sort((a: any, b: any) => {
            const dateA = new Date(a.date || a.created_at || 0).getTime();
            const dateB = new Date(b.date || b.created_at || 0).getTime();
            return dateB - dateA;
          });
          return newFeed;
        });
      }
    },
    onUpdate: ({ new: updatedMomento }) => {
      const merged = { ...updatedMomento, ...(updatedMomento?.dados || {}) };
      if (setMomentosFeedLocally) {
        setMomentosFeedLocally((prev: any[]) => prev.map((p: any) => String(p.id) === String(merged.id) ? { ...p, ...merged } : p));
      }
    },
    onDelete: ({ old }) => {
      if (setMomentosFeedLocally && old?.id) {
        setMomentosFeedLocally((prev: any[]) => prev.filter((p: any) => String(p.id) !== String(old.id)));
      }
    }
  });

  useEffect(() => {
    const handleSync = () => {
      queryClient.invalidateQueries({ queryKey: ['agenda', 'momentos'] });
    };
    window.addEventListener('ad:momentos-insert', handleSync);
    window.addEventListener('ad:momentos-update', handleSync);
    window.addEventListener('ad:momentos-delete', handleSync);
    return () => {
      window.removeEventListener('ad:momentos-insert', handleSync);
      window.removeEventListener('ad:momentos-update', handleSync);
      window.removeEventListener('ad:momentos-delete', handleSync);
    };
  }, [queryClient]);

  const { chatGroups } = useAgendaDigital()
  const [equipesList = []] = useSupabaseArray<any>('agenda/equipes')
  const [selectedTurmaId, setSelectedTurmaId] = useState<string>('all')
  const [selectedYear, setSelectedYear] = useState<string>('')
  const hasUserSelectedYearRef = React.useRef(false)
  const [visibleCount, setVisibleCount] = useState(5)

  // 1. Identificação precisa se o usuário atual é Administrador Master
  const isMasterAdmin = useMemo(() => {
    if (isMirroring) return false;
    if (!effectiveUser) return false;
    const perfil = String(effectiveUser.perfil || '').toLowerCase().trim();
    const cargo = String(effectiveUser.cargo || '').toLowerCase().trim();
    const masterRoles = ['administrador master', 'administrador', 'admin', 'diretor geral', 'diretora geral', 'master'];
    const isTeacher = cargo.includes('prof') || perfil.includes('prof');
    return !isTeacher && (masterRoles.includes(cargo) || masterRoles.includes(perfil));
  }, [effectiveUser, isMirroring]);

  // Identificadores possíveis do colaborador logado (Auth UUID, ID numérico do system_users, etc.)
  const candidateColabIds = useMemo(() => {
    const ids = new Set<string>();
    const effId = String(effectiveUser?.id || '').replace(/^f_?/, '').trim().toLowerCase();
    if (effId) ids.add(effId);
    if (!isMirroring) {
      const curId = String(currentUser?.id || '').replace(/^f_?/, '').trim().toLowerCase();
      if (curId) ids.add(curId);
      if ((currentUser as any)?.colaborador_id) ids.add(String((currentUser as any).colaborador_id).replace(/^f_?/, '').trim().toLowerCase());
      if ((currentUser as any)?.system_user_id) ids.add(String((currentUser as any).system_user_id).replace(/^f_?/, '').trim().toLowerCase());
    }
    if ((effectiveUser as any)?.colaborador_id) ids.add(String((effectiveUser as any).colaborador_id).replace(/^f_?/, '').trim().toLowerCase());
    if ((effectiveUser as any)?.system_user_id) ids.add(String((effectiveUser as any).system_user_id).replace(/^f_?/, '').trim().toLowerCase());
    if ((effectiveUser as any)?.auth_id) ids.add(String((effectiveUser as any).auth_id).replace(/^f_?/, '').trim().toLowerCase());
    if ((effectiveUser as any)?.uid_legacy) ids.add(String((effectiveUser as any).uid_legacy).replace(/^f_?/, '').trim().toLowerCase());

    const effEmail = (effectiveUser?.email || (!isMirroring ? currentUser?.email : '') || '').trim().toLowerCase();
    const effNome = (effectiveUser?.nome || (!isMirroring ? currentUser?.nome : '') || '').trim().toLowerCase();

    (colaboradores || []).forEach((c: any) => {
      const cEmail = (c.email || c.dados?.email || '').trim().toLowerCase();
      const cNome = (c.nome || c.dados?.nome || '').trim().toLowerCase();
      const cId = String(c.id || c.usuarioId || '').replace(/^f_?/, '').trim().toLowerCase();
      const cAuthId = String(c.auth_id || c.dados?.auth_id || '').replace(/^f_?/, '').trim().toLowerCase();

      const match = (
        (effEmail && cEmail && cEmail === effEmail) ||
        (effNome && cNome && cNome === effNome) ||
        (effId && (cId === effId || cAuthId === effId))
      );

      if (match) {
        if (c.id) ids.add(String(c.id).replace(/^f_?/, '').trim().toLowerCase());
        if (c.usuarioId) ids.add(String(c.usuarioId).replace(/^f_?/, '').trim().toLowerCase());
        if (c.uid_legacy) ids.add(String(c.uid_legacy).replace(/^f_?/, '').trim().toLowerCase());
        if (c.auth_id) ids.add(String(c.auth_id).replace(/^f_?/, '').trim().toLowerCase());
        if (c.dados?.auth_id) ids.add(String(c.dados.auth_id).replace(/^f_?/, '').trim().toLowerCase());
      }
    });

    return Array.from(ids);
  }, [colaboradores, effectiveUser, currentUser, isMirroring]);

  // Helper para verificar se o colaborador atual é membro explícito de um grupo de agenda_grupos
  const isExplicitColabInGroup = React.useCallback((g: any) => {
    if (!g) return false;
    const normalizeName = (s: any) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
    const myName = normalizeName(isMirroring ? effectiveUser?.nome : (effectiveUser?.nome || currentUser?.nome));

    const checkList = (raw: any) => {
      if (!raw) return false;
      let arr = raw;
      if (typeof arr === 'string') {
        try { arr = JSON.parse(arr); } catch { arr = [arr]; }
      }
      if (!Array.isArray(arr)) arr = [arr];
      return arr.some((cid: any) => {
        if (!cid) return false;
        const clean = String(typeof cid === 'object' ? (cid.id || cid.usuarioId || cid.colaborador_id || '') : cid).replace(/^f_?/, '').trim().toLowerCase();
        const cNome = typeof cid === 'object' ? normalizeName(cid.nome || cid.name) : '';
        return (clean && candidateColabIds.includes(clean)) || (myName && cNome && cNome === myName);
      });
    };

    return (
      checkList(g.colaboradoresIds || g.dados?.colaboradoresIds) ||
      checkList(g.membrosIds || g.dados?.membrosIds) ||
      checkList(g.funcionariosIds || g.dados?.funcionariosIds) ||
      checkList(g.usuariosIds || g.dados?.usuariosIds) ||
      checkList(g.colaboradores || g.dados?.colaboradores) ||
      checkList(g.professoresIds || g.dados?.professoresIds)
    );
  }, [candidateColabIds, effectiveUser, currentUser, isMirroring]);

  // Helper para verificar se o colaborador atual é membro de um grupo de agenda_grupos (inclui acesso global)
  const isColabInGroup = React.useCallback((g: any) => {
    if (!g) return false;
    if (g.isGlobalAccess === true || g.isGlobalAccess === 'true' || g.isGlobalAccess === 1 || g.dados?.isGlobalAccess === true) {
      return true;
    }
    return isExplicitColabInGroup(g);
  }, [isExplicitColabInGroup]);

  // Helper para verificar se o colaborador atual é membro de uma equipe em agenda_equipes
  const isColabInEquipe = React.useCallback((e: any) => {
    if (!e) return false;
    let colabs = e.membrosIds || e.colaboradoresIds || e.dados?.membrosIds || e.dados?.colaboradoresIds || [];
    if (typeof colabs === 'string') {
      try { colabs = JSON.parse(colabs); } catch (err) { colabs = []; }
    }
    if (!Array.isArray(colabs)) colabs = [];

    const myName = String((isMirroring ? effectiveUser?.nome : (effectiveUser?.nome || currentUser?.nome)) || '').trim().toLowerCase();
    return colabs.some((cid: any) => {
      const clean = String(typeof cid === 'object' ? (cid.id || cid.usuarioId || '') : cid).replace(/^f_?/, '').trim().toLowerCase();
      const cNome = typeof cid === 'object' ? String(cid.nome || '').trim().toLowerCase() : '';
      return (clean && candidateColabIds.includes(clean)) || (myName && cNome && cNome === myName);
    });
  }, [candidateColabIds, effectiveUser, currentUser, isMirroring]);

  // Identifica se o colaborador atual pertence à Equipe Escolar (acesso completo às turmas/grupos para envio de Momentos)
  const isEquipeEscolar = useMemo(() => {
    if (isMasterAdmin) return true;
    if (!effectiveUser?.id && !currentUser?.id) return false;

    const normalizeRole = (v: any) =>
      String(v || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();

    const userPerfil = normalizeRole(isMirroring ? effectiveUser?.perfil : (effectiveUser?.perfil || currentUser?.perfil));
    const userCargo = normalizeRole(isMirroring ? effectiveUser?.cargo : (effectiveUser?.cargo || currentUser?.cargo));
    const userAcesso = normalizeRole(isMirroring ? (effectiveUser as any)?.acesso : ((effectiveUser as any)?.acesso || (currentUser as any)?.acesso));

    const isTeacher = userCargo.includes('professor') || userPerfil.includes('professor');

    const staffRoles = [
      'administrador master', 'administrador', 'admin', 'master',
      'diretor geral', 'diretora geral', 'diretor', 'diretora', 'direcao', 'diretoria',
      'coordenador geral', 'coordenadora geral', 'coordenador', 'coordenadora',
      'coordenador pedagogico', 'coordenadora pedagogica', 'coordenacao',
      'orientador', 'orientadora', 'orientador pedagogico', 'orientadora pedagogica',
      'secretaria', 'secretario', 'auxiliar administrativo',
      'financeiro', 'tesouraria', 'recepcao', 'recepcionista',
      'inspetor', 'inspetora', 'inspetores',
      'apoio pedagogico', 'apoio', 'equipe escolar', 'institucional', 'gestor', 'gestora'
    ];

    const hasStaffRole = !isTeacher && (
      staffRoles.some(r => userPerfil.includes(r) || userCargo.includes(r)) ||
      userAcesso === 'institucional' ||
      Boolean((effectiveUser as any)?.isMasterAdmin || (!isMirroring && (currentUser as any)?.isMasterAdmin))
    );

    if (hasStaffRole) return true;

    const isInEquipeGroup = (chatGroups || []).some((g: any) => {
      if (!g) return false;
      const syncId = String(g.syncId || g.dados?.syncId || g.id || '');
      const gNomeNorm = normalizeRole(g.nome || g.dados?.nome);
      const gAnoNorm = normalizeRole(g.ano || g.dados?.ano);
      const gCatNorm = normalizeRole(g.categoria || g.dados?.categoria);
      const isExplicitEquipe = (
        g.isEquipeEscolar === true || g.isEquipeEscolar === 'true' || g.isEquipeEscolar === 1 || g.dados?.isEquipeEscolar === true ||
        g.isGlobalAccess === true || g.isGlobalAccess === 'true' || g.isGlobalAccess === 1 || g.dados?.isGlobalAccess === true ||
        gAnoNorm === 'equipe escolar' ||
        gCatNorm.includes('equipe') ||
        g.tipo === 'equipe'
      );
      const isNamedStaffGroup = !syncId.startsWith('sync-') && (
        gNomeNorm.includes('equipe escolar') ||
        gNomeNorm.includes('coordenacao') ||
        gNomeNorm.includes('direcao') ||
        gNomeNorm.includes('inspetor') ||
        gNomeNorm.includes('secretaria') ||
        gNomeNorm.includes('financeiro') ||
        gNomeNorm.includes('recepcao')
      );
      if (!isExplicitEquipe && !isNamedStaffGroup) return false;
      return isExplicitColabInGroup(g);
    });

    if (isInEquipeGroup) return true;

    return (equipesList || []).some((e: any) => isColabInEquipe(e));
  }, [isMasterAdmin, effectiveUser, currentUser, isMirroring, chatGroups, equipesList, isExplicitColabInGroup, isColabInEquipe]);

  // Grupos e turmas aos quais o colaborador atual pertence ou tem vínculo
  const myStaffGroups = useMemo(() => {
    const list: { id: string; nome: string; raw?: any; tipo: 'equipe' | 'grupo' | 'turma'; ano?: string }[] = [];
    const seen = new Set<string>();

    const addGroup = (id: string, nome: string, tipo: 'equipe' | 'grupo' | 'turma', raw?: any) => {
      const nomeClean = String(nome || '').trim();
      if (!nomeClean) return;
      const cleanId = String(id || nomeClean).replace(/^(?:t_|g_|sync-)+/i, '').trim().toLowerCase();
      // Isolar por tipo + ID (ou nome para equipes sem ID único) para não colidir turmas homônimas de 2026 vs 2027
      const key = tipo === 'equipe' ? `equipe:${nomeClean.toLowerCase()}` : `academic:${cleanId}`;
      const rawAno = raw?.ano ?? raw?.anoLetivo ?? raw?.dados?.ano ?? raw?.dados?.anoLetivo ?? '';
      const anoStr = rawAno && String(rawAno).toLowerCase() !== 'todos' && String(rawAno).toLowerCase() !== 'equipe escolar' ? String(rawAno).trim() : '';
      if (!seen.has(key)) {
        seen.add(key);
        list.push({ id: String(id || nomeClean), nome: nomeClean, tipo, raw, ano: anoStr });
      }
    };

    // 1. Turmas vinculadas aos grupos onde o colaborador atua (prioridade sobre o grupo sincronizado para manter o ID da turma)
    (turmas || []).forEach((t: any) => {
      const matchedG = resolveGrupoForTurma(t, chatGroups || []);
      if (matchedG && isColabInGroup(matchedG)) {
        addGroup(t.id, t.nome, 'turma', t);
      }
    });

    // 2. Grupos de agenda_grupos onde o colaborador é membro
    (chatGroups || []).forEach((g: any) => {
      if (isColabInGroup(g)) {
        const isEq = g.isEquipeEscolar || g.dados?.isEquipeEscolar || g.ano === 'Equipe Escolar' || g.dados?.ano === 'Equipe Escolar';
        addGroup(g.id, g.nome || g.dados?.nome, isEq ? 'equipe' : 'grupo', g);
      }
    });

    // 3. Equipes de agenda_equipes onde o colaborador é membro
    (equipesList || []).forEach((e: any) => {
      if (isColabInEquipe(e)) {
        addGroup(e.id, e.nome || e.dados?.nome, 'equipe', e);
      }
    });

    return list.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [chatGroups, equipesList, turmas, isColabInGroup, isColabInEquipe]);

  // Turmas acadêmicas às quais o colaborador atual está efetivamente vinculado
  const myLinkedTurmaIds = useMemo(() => {
    const linkedIds = new Set<string>();
    const myName = String(effectiveUser?.nome || currentUser?.nome || '').trim().toLowerCase();

    // 1. Turmas já identificadas como vinculadas em myStaffGroups
    (myStaffGroups || []).forEach(item => {
      if (item.tipo === 'turma' && item.id) {
        linkedIds.add(String(item.id));
      }
    });

    (turmas || []).forEach((t: any) => {
      const tId = String(t.id);
      const tNome = String(t.nome || '').trim().toLowerCase();
      const tProf = String(t.professor || t.dados?.professor || '').trim().toLowerCase();
      const tProfId = String(t.professorId || t.professor_id || t.dados?.professorId || t.dados?.professor_id || '').replace(/^f_?/, '').trim().toLowerCase();

      // 2. Professor titular da turma
      if (tProf && (tProf === myName || candidateColabIds.includes(tProf))) {
        linkedIds.add(tId);
        return;
      }
      if (tProfId && candidateColabIds.includes(tProfId)) {
        linkedIds.add(tId);
        return;
      }

      // 3. Professor de disciplina da turma
      const disciplinas = t.disciplinas || t.dados?.disciplinas || [];
      if (Array.isArray(disciplinas)) {
        const isDiscProf = disciplinas.some((d: any) => {
          const dProfId = String(d.professorId || d.professor_id || d.funcionarioId || '').replace(/^f_?/, '').trim().toLowerCase();
          const dProfNome = String(d.professorNome || d.professor_nome || d.professor || '').trim().toLowerCase();
          return (dProfId && candidateColabIds.includes(dProfId)) || (myName && dProfNome && dProfNome === myName);
        });
        if (isDiscProf) {
          linkedIds.add(tId);
          return;
        }
      }

      // 4. Grupos sincronizados com a turma onde o colaborador atua
      const matchedGroup = resolveGrupoForTurma(t, chatGroups || []);

      if (matchedGroup) {
        if (isColabInGroup(matchedGroup)) {
          linkedIds.add(tId);
          return;
        }

        // Vínculo via equipe pedagógica vinculada ao grupo da turma
        let eqIds = (matchedGroup as any).equipesIds || (matchedGroup as any).dados?.equipesIds || [];
        if (typeof eqIds === 'string') {
          try { eqIds = JSON.parse(eqIds); } catch (e) { eqIds = []; }
        }
        if (Array.isArray(eqIds) && eqIds.length > 0) {
          const isMemberOfLinkedEquipe = (equipesList || []).some((e: any) => {
            const eqId = String(e.id);
            if (!eqIds.map(String).includes(eqId)) return false;
            return isColabInEquipe(e);
          });
          if (isMemberOfLinkedEquipe) {
            linkedIds.add(tId);
            return;
          }
        }
      }
    });

    // 5. Grupos de turmas digitais onde o colaborador atua diretamente
    (chatGroups || []).forEach((g: any) => {
      if (isExplicitColabInGroup(g)) {
        if (g.id) linkedIds.add(String(g.id));
        if (g.syncId) linkedIds.add(String(g.syncId).replace(/^sync-/, ''));
      }
    });

    return Array.from(linkedIds);
  }, [myStaffGroups, turmas, chatGroups, equipesList, candidateColabIds, effectiveUser, currentUser, isColabInGroup, isExplicitColabInGroup, isColabInEquipe]);

  // Todos os grupos da Equipe Escolar cadastrados (para o Admin Master e fallback)
  const equipeEscolarGrupos = useMemo(() => {
    const list: { id: string; nome: string; raw: any; colabs: any[] }[] = [];
    const seen = new Set<string>();

    const addGroup = (id: string, nome: string, raw: any, colabs: any[] = []) => {
      const nomeClean = String(nome || '').trim();
      if (!nomeClean) return;
      const key = nomeClean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push({
          id: String(id || nomeClean),
          nome: nomeClean,
          raw,
          colabs
        });
      }
    };

    (equipesList || []).forEach((e: any) => {
      const nome = e.nome || e.dados?.nome;
      const colabs = e.membrosIds || e.colaboradoresIds || e.dados?.membrosIds || e.dados?.colaboradoresIds || [];
      if (nome) addGroup(e.id, nome, e, Array.isArray(colabs) ? colabs : []);
    });

    (chatGroups || []).forEach((g: any) => {
      if (!g || !g.nome) return;
      const syncId = String(g.syncId || g.dados?.syncId || g.id || '');
      // Grupos sincronizados de turmas acadêmicas são turmas, não equipes
      if (syncId.startsWith('sync-')) return;

      const isEquipe = g.isEquipeEscolar === true || g.dados?.isEquipeEscolar === true || g.tipo === 'equipe';
      const isStaffDept = ['coordenação', 'direção', 'secretaria', 'financeiro', 'inspetor', 'recepção', 'equipe', 'professores', 'ti'].some(d => g.nome.toLowerCase().includes(d));
      if (!isEquipe && !isStaffDept) return;

      let colabs = g.colaboradoresIds || g.dados?.colaboradoresIds || [];
      if (typeof colabs === 'string') {
        try { colabs = JSON.parse(colabs); } catch { colabs = []; }
      }
      addGroup(g.id, g.nome, g, Array.isArray(colabs) ? colabs : []);
    });

    (momentosFeed || []).forEach((m: any) => {
      const targets = [
        ...(m.targetClasses || []),
        ...(m.dados?.targetClasses || []),
        ...(m.grupos || []),
        ...(m.dados?.grupos || [])
      ];
      targets.forEach((t: any) => {
        if (typeof t === 'string') {
          const tl = t.toLowerCase();
          if (
            (tl.includes('coordenação') || tl.includes('direção') || tl.includes('secretaria') || tl.includes('financeiro') || tl.includes('inspetor') || tl.includes('recepção') || tl.includes('equipe')) &&
            !tl.includes('ano') && !tl.includes('série') && !tl.includes('nível')
          ) {
            addGroup(t, t, { id: t, nome: t });
          }
        }
      });
    });

    return list.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [chatGroups, equipesList, momentosFeed]);

  // Determinar o Ano Vigente oficial da escola
  const anoVigente = React.useMemo(() => {
    // 1. Procurar no calendário letivo oficial do ERP (prioriza isVigente === true, depois status === 'Aberto')
    const list = cfgCalendarioLetivo || [];
    const vigenteConfig =
      list.find((c: any) => c?.isVigente === true || c?.isVigente === 'true') ||
      list.find((c: any) => String(c?.status || '').toLowerCase() === 'aberto');
    if (vigenteConfig?.ano) return String(vigenteConfig.ano);

    // 2. Ano com o maior número de turmas acadêmicas cadastradas
    const yearCounts: Record<string, number> = {};
    (turmas || []).forEach((t: any) => {
      const y = String(t.ano || t.anoLetivo || t.ano_letivo || t.dados?.anoLetivo || '');
      if (y) yearCounts[y] = (yearCounts[y] || 0) + 1;
    });
    const sortedByTurmas = Object.entries(yearCounts).sort((a, b) => b[1] - a[1]);
    if (sortedByTurmas.length > 0 && sortedByTurmas[0][1] > 0) {
      return sortedByTurmas[0][0];
    }

    // 3. Fallback: ano corrente do sistema
    return new Date().getFullYear().toString();
  }, [cfgCalendarioLetivo, turmas]);

  const anosLetivos = React.useMemo(() => {
    const anos = new Set<string>();
    (cfgCalendarioLetivo || []).forEach((c: any) => c.ano && anos.add(String(c.ano)));
    (turmas || []).forEach((t: any) => {
      if (t.ano) anos.add(String(t.ano));
      if (t.ano_letivo) anos.add(String(t.ano_letivo));
      if (t.dados?.anoLetivo) anos.add(String(t.dados.anoLetivo));
    });
    if (anoVigente) anos.add(anoVigente);
    return Array.from(anos).sort().reverse();
  }, [turmas, cfgCalendarioLetivo, anoVigente]);

  // Inicialização inteligente do ano: SEMPRE prioriza o ano vigente da gestão escolar até que o usuário altere manualmente
  useEffect(() => {
    if (hasUserSelectedYearRef.current) return;
    if (anoVigente && anosLetivos.includes(anoVigente)) {
      if (selectedYear !== anoVigente) setSelectedYear(anoVigente);
    } else if (!selectedYear) {
      if (anosLetivos.length > 0) {
        setSelectedYear(anosLetivos[0]);
      } else {
        setSelectedYear('todos');
      }
    }
  }, [anosLetivos, selectedYear, anoVigente]);

  useEffect(() => {
    setSelectedTurmaId('all');
  }, [selectedYear]);

  // Turmas acadêmicas filtradas pelo ano letivo selecionado
  const filteredAcademicTurmas = React.useMemo(() => {
    if (!selectedYear || selectedYear === 'todos') return turmas;
    return turmas.filter((t: any) => {
      const year = String(t.ano || t.anoLetivo || t.ano_letivo || t.dados?.anoLetivo || '');
      return year === selectedYear;
    });
  }, [turmas, selectedYear]);

  // Opções para o filtro do Administrador Master:
  // - Grupos da Equipe Escolar (sempre visíveis)
  // - Turmas acadêmicas do ano selecionado (ou todas se 'todos')
  const masterFilterOptions = React.useMemo(() => {
    const equipeOpts = equipeEscolarGrupos.map(g => ({
      id: `grupo_${g.id}`,
      nome: g.nome,
      categoria: 'Equipe Escolar',
      badge: 'Equipe'
    }));

    const turmaCatLabel = selectedYear && selectedYear !== 'todos' ? `Turmas (${selectedYear})` : 'Turmas';
    const turmasOpts = filteredAcademicTurmas.map(t => ({
      id: `turma_${t.id}`,
      nome: t.nome,
      categoria: turmaCatLabel
    }));

    return [...equipeOpts, ...turmasOpts];
  }, [equipeEscolarGrupos, filteredAcademicTurmas, selectedYear]);

  // Opções para o filtro de Colaborador regular (seus próprios grupos e turmas)
  const colabFilterOptions = React.useMemo(() => {
    return myStaffGroups.map(g => ({
      id: g.tipo === 'turma' ? `turma_${g.id}` : `grupo_${g.id}`,
      nome: g.ano ? `${g.nome} (${g.ano})` : g.nome,
      categoria: g.tipo === 'equipe' ? 'Equipe Escolar' : (g.tipo === 'turma' ? 'Minhas Turmas' : 'Meus Grupos'),
      badge: g.tipo === 'equipe' ? 'Equipe' : undefined
    }));
  }, [myStaffGroups]);

  const activeFilterOptions = isMasterAdmin ? masterFilterOptions : colabFilterOptions;

  const selectedFilterName = React.useMemo(() => {
    if (selectedTurmaId === 'all') {
      return isMasterAdmin ? 'Todos (Equipe e Turmas)' : 'Todos (Meus Grupos e Turmas)';
    }
    const rawId = selectedTurmaId.replace(/^(grupo_|turma_)/, '');
    const g = myStaffGroups.find(x => x.id === rawId || x.nome === rawId) || equipeEscolarGrupos.find(x => x.id === rawId || x.nome === rawId);
    if (g) return g.nome;
    const anyOpt = activeFilterOptions.find(o => o.id === selectedTurmaId);
    return anyOpt ? anyOpt.nome : 'Filtro Selecionado';
  }, [selectedTurmaId, isMasterAdmin, myStaffGroups, equipeEscolarGrupos, activeFilterOptions]);

  const handleMediaSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return
    const rawFiles = Array.from(e.target.files)
    e.target.value = ''

    const MAX_LIMIT = 100 * 1024 * 1024 // 100MB (limite de seleção antes da compressão)
    const validFiles: File[] = []

    for (const f of rawFiles) {
      if (f.size > MAX_LIMIT) {
        adAlert(`O arquivo "${f.name}" (${formatFileSize(f.size)}) excede o limite máximo de 100MB permitido para seleção. Escolha um arquivo menor ou reduza a resolução.`, 'Arquivo muito grande')
        continue
      }
      validFiles.push(f)
    }

    if (validFiles.length === 0) return

    setIsProcessingMedia(true)
    try {
      const processedFiles: File[] = []
      for (const file of validFiles) {
        const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name)
        const isVideo = file.type.startsWith('video/') || file.type.includes('video') || /\.(mp4|mov|webm|m4v|3gp|mkv|avi)$/i.test(file.name)

        setMediaOriginalSizes(prev => ({ ...prev, [file.name]: file.size }))

        if (isImage) {
          // Pré-comprime a foto na seleção de forma rápida e converte para WebP
          const compressed = await compressImage(file, { maxWidth: 1920, maxHeight: 1920, quality: 0.75 })
          setMediaOriginalSizes(prev => ({ ...prev, [compressed.name]: file.size }))
          processedFiles.push(compressed)
          setMediaThumbnails(prev => ({ ...prev, [compressed.name]: URL.createObjectURL(compressed) }))
        } else if (isVideo) {
          processedFiles.push(file)
          const { thumbnailUrl } = await extractVideoThumbnail(file)
          if (thumbnailUrl) {
            setMediaThumbnails(prev => ({ ...prev, [file.name]: thumbnailUrl }))
          }
        } else {
          processedFiles.push(file)
        }
      }

      setNewPost(p => ({
        ...p,
        mediaFiles: [...p.mediaFiles, ...processedFiles]
      }))
    } catch (err) {
      console.error('[Momentos] Erro ao processar mídias:', err)
    } finally {
      setIsProcessingMedia(false)
    }
  }

  const submitPost = async () => {
    if (isSubmitting) return
    if (!newPost.mediaFiles.length) return adAlert('Selecione ao menos uma foto ou vídeo para publicar.', 'Atenção')
    if (!newPost.targetClasses.length) return adAlert('Por favor, selecione ao menos um destinatário (Turma, Grupo ou Aluno) para publicar o momento.', 'Destinatários obrigatórios')
    
    // Validar tamanho máximo antes de comprimir (100MB)
    const MAX_VIDEO_SIZE = 100 * 1024 * 1024 // 100MB antes da compressão
    for (const f of newPost.mediaFiles) {
      if ((f.type.includes('video') || /\.(mp4|mov|webm|m4v|3gp|mkv|avi)$/i.test(f.name)) && f.size > MAX_VIDEO_SIZE) {
        return adAlert(`O vídeo "${f.name}" (${formatFileSize(f.size)}) ultrapassa o limite máximo de 100MB permitido. Escolha um vídeo com menor duração ou reduza a resolução na câmera.`, 'Arquivo muito grande')
      }
    }

    setIsSubmitting(true)
    setUploadProgress({})
    
    try {
      const uploadedMediaReport: { name: string; type: string; originalSize: number; finalSize: number }[] = []
      const mediaArray: ADMedia[] = []
      const totalFiles = newPost.mediaFiles.length

      // Processamento e envio sequencial: evita congestionamento de sockets TCP,
      // economiza memória RAM do aparelho e permite retry cirúrgico em caso de instabilidade móvel
      for (let i = 0; i < totalFiles; i++) {
        const file = newPost.mediaFiles[i]
        const bucket = 'comunicados-midia'
        let fileToUpload: File = file
        const originalSize = mediaOriginalSizes[file.name] || file.size

        const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name)
        const isVideo = file.type.startsWith('video/') || file.type.includes('video') || /\.(mp4|mov|webm|m4v|3gp|mkv|avi)$/i.test(file.name)

        setUploadProgress(prev => ({ ...prev, [file.name]: 25 }))

        if (isImage) {
          // Se já for WebP e menor que 2.5MB, já foi devidamente otimizado na seleção
          if (file.type !== 'image/webp' || file.size > 2.5 * 1024 * 1024) {
            fileToUpload = await compressImage(file, { quality: 0.75, format: 'image/webp' })
          }
          setUploadProgress(prev => ({ ...prev, [file.name]: 50 }))
        } else if (isVideo) {
          // Otimiza e padroniza todo vídeo para MP4 (H.264 + AAC, 720p30, FastStart),
          // garantindo reprodução fluida e sincronizada (vídeos pequenos já no padrão são mantidos/remuxados rapidamente).
          setUploadProgress(prev => ({ ...prev, [file.name]: 5 }))
          const compressed = await compressVideo(file, (percent) => {
            const scaled = Math.round(5 + (percent * 0.50))
            setUploadProgress(prev => ({ ...prev, [file.name]: scaled }))
          })
          fileToUpload = compressed
          setUploadProgress(prev => ({ ...prev, [file.name]: 55 }))
        }

        if (fileToUpload.size > 50 * 1024 * 1024) {
          throw new Error(`O arquivo "${file.name}" (${formatFileSize(fileToUpload.size)} após otimização) ultrapassa o limite final de 50MB suportado pelo servidor. Escolha um vídeo menor ou reduza a resolução na câmera.`)
        }

        setUploadProgress(prev => ({ ...prev, [file.name]: 60 }))

        // Upload centralizado com auto-retry resiliente
        let uploadRes = await uploadFileToSupabase({
          bucket,
          file: fileToUpload,
          usageType: 'common'
        })

        if (!uploadRes.ok) {
          console.warn(`[Momentos Upload] Tentativa 1 falhou para "${file.name}", aguardando para retentar...`, uploadRes.error)
          setUploadProgress(prev => ({ ...prev, [file.name]: 70 }))
          await new Promise(r => setTimeout(r, 1200))
          uploadRes = await uploadFileToSupabase({
            bucket,
            file: fileToUpload,
            usageType: 'common'
          })
        }

        if (!uploadRes.ok || !uploadRes.url) {
          throw new Error(uploadRes.error || `Falha no envio de "${file.name}".`)
        }
        
        uploadedMediaReport.push({
          name: file.name,
          type: isVideo ? 'video' : 'image',
          originalSize,
          finalSize: fileToUpload.size
        })

        // Sucesso deste arquivo
        setUploadProgress(prev => ({ ...prev, [file.name]: 100 }))

        let thumbUrl: string | null = null
        if (isVideo) {
          try {
            const rawThumb = mediaThumbnails[file.name] || (await extractVideoThumbnail(fileToUpload)).thumbnailUrl
            if (rawThumb) {
              const thumbFile = await thumbnailDataUrlToFile(rawThumb, `thumb_${file.name.replace(/\.[^/.]+$/, '')}`)
              if (thumbFile) {
                const thumbUpload = await uploadFileToSupabase({
                  bucket: 'comunicados-midia',
                  folder: 'thumbnails',
                  file: thumbFile,
                  usageType: 'common'
                })
                if (thumbUpload.ok && thumbUpload.url) {
                  thumbUrl = thumbUpload.url
                }
              }
            }
          } catch (tErr) {
            console.warn('[Video Thumbnail Upload] Falha ao enviar capa do vídeo:', tErr)
          }
        }

        mediaArray.push({
          type: isVideo ? 'video' : 'image',
          url: uploadRes.url,
          thumbnail_url: thumbUrl || null
        })
      }

      const isSelected = newPost.targetClasses.length > 0;
      const selectedTurmas = isSelected ? newPost.targetClasses.filter(t => t.type === 'turma' || t.type === 'grupo') : [];
      const selectedAlunos = isSelected ? newPost.targetClasses.filter(t => t.type === 'aluno') : [];
      const selectedFuncionarios = isSelected ? newPost.targetClasses.filter(t => t.type === 'funcionario') : [];

      const targetClasses = selectedTurmas.length > 0 
        ? selectedTurmas.map(t => t.name) 
        : [];
        
      const targetClassesIds = selectedTurmas.flatMap(t => {
        const rawId = String(t.id);
        const cleanId = rawId.replace(/^[tg]_?/, '');
        return [rawId, cleanId];
      });
      const alunosIds = selectedAlunos.map(t => String(t.id).replace(/^a_?/, ''));
      const alunosNomes = selectedAlunos.map(t => t.name);
      const funcionariosIds = selectedFuncionarios.map(t => String(t.id).replace(/^f_?/, ''));
      const selectedGruposNames = selectedTurmas.filter(t => t.type === 'grupo').map(t => t.name);
      const selectedGruposIds = selectedTurmas.filter(t => t.type === 'grupo').map(t => String(t.id).replace(/^[tg]_?/, ''));

      const nowIso = new Date().toISOString()
      const post: ADMomento = {
        id: `momento_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        author: effectiveUser?.nome || 'Administração',
        authorId: effectiveUser?.id,
        targetClasses,
        targetClassesIds: Array.from(new Set(targetClassesIds)),
        alunosIds,
        alunosNomes,
        funcionariosIds,
        media: mediaArray,
        desc: newPost.desc,
        status: 'approved',
        time: 'Agora',
        date: nowIso,
        created_at: nowIso,
        likes: [],
        comments: [],
        dados: {
          grupos: selectedGruposNames,
          gruposIds: selectedGruposIds,
          targetGrupos: selectedGruposNames
        }
      }

      // Atualização imediata local (otimista)
      setMomentosFeedLocally?.(prev => [post, ...prev])
      setShowModal(false)
      setShowAllDestinatarios(false)
      setNewPost({ mediaFiles: [], targetClasses: [], desc: '' })
      setMediaThumbnails({})
      setMediaOriginalSizes({})

      const finalSizeDetails = uploadedMediaReport.map(item => {
        const rotulo = item.type === 'video' ? '🎬 Vídeo' : '📷 Foto'
        if (item.originalSize > item.finalSize) {
          return `${rotulo}: ${formatFileSize(item.originalSize)} → ${formatFileSize(item.finalSize)} (final)`
        }
        return `${rotulo}: ${formatFileSize(item.finalSize)} (final)`
      }).join('\n')

      adAlert(`Momento publicado com sucesso!\n\nTamanho final das mídias:\n${finalSizeDetails}`, '🎉 Sucesso')

      try {
        const res = await apiFetch('/api/agenda/momentos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(post)
        })
        if (res.ok) {
          const savedData = await res.json()
          if (savedData && savedData.id) {
            setMomentosFeedLocally?.((prev: any[]) =>
              prev.map(item => String(item.id) === String(post.id) ? { ...post, ...savedData, ...(savedData.dados || {}) } : item)
            )
          }
        } else {
          console.error("Error creating momento: status", res.status)
        }
      } catch (err) {
        console.error("Error creating momento:", err)
      } finally {
        queryClient.invalidateQueries({ queryKey: ['agenda', 'momentos'] })
      }
    } catch (e: any) {
      console.error('[Momentos Upload] Error:', e)
      const rawMsg = e.message || 'Erro desconhecido'
      const friendlyMsg = rawMsg.includes('Failed to fetch') || rawMsg.includes('Network')
        ? 'Falha de conexão com a internet durante o envio das mídias. Verifique seu sinal e tente novamente.'
        : rawMsg
      adAlert(`Erro ao enviar mídias: ${friendlyMsg}`, 'Erro')
    } finally {
      setIsSubmitting(false)
      setUploadProgress({})
    }
  }

  const handleLike = async (momentId: number | string) => {
    const myName = effectiveUser?.nome || 'Você'
    setMomentosFeedLocally?.(prev => prev.map(m => {
      if (m.id !== momentId) return m
      const likesArray = m.likes || []
      const isLiked = likesArray.includes(myName)
      return {
        ...m,
        likes: isLiked ? likesArray.filter(name => name !== myName) : [...likesArray, myName]
      }
    }))
    
    try {
      await fetch('/api/agenda/momentos/interacoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ momentId, action: 'like', authorName: myName })
      })
    } catch (err) {
      console.error("Error updating momento likes:", err)
    }
  }

  const handlePublishComment = async (momentId: number | string) => {
    if (!canComment) return
    const text = commentInputs[momentId]
    if (!text?.trim()) return

    const myName = effectiveUser?.nome || 'Você'
    setMomentosFeedLocally?.(prev => prev.map(m => {
      if (m.id !== momentId) return m
      const commentsArray = m.comments || []
      return {
        ...m,
        comments: [...commentsArray, { id: Date.now().toString(), author: myName, text, time: 'Agora' }]
      }
    }))
    setCommentInputs(prev => ({ ...prev, [momentId]: '' }))
    
    try {
      await fetch('/api/agenda/momentos/interacoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ momentId, action: 'comment', value: text, authorName: myName })
      })
    } catch (err) {
      console.error("Error updating momento comments:", err)
    }
  }

  const handleDeleteComment = async (momentId: string | number, commentId: string) => {
    setMomentosFeedLocally?.(prev => prev.map(m => {
      if (m.id !== momentId) return m
      const commentsArray = m.comments || []
      return {
        ...m,
        comments: commentsArray.filter(c => c.id !== commentId)
      }
    }))
    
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

  const handleDeleteMomento = async (id: string) => {
    if (!window.confirm('Tem certeza que deseja excluir esta mídia? Esta ação não pode ser desfeita.')) return;
    setIsDeleting(id);
    try {
      const res = await fetch(`/api/agenda/momentos?id=${id}`, { method: 'DELETE' });
      if (res.ok) {
        setMomentosFeedLocally?.(prev => prev.filter(m => String(m.id) !== String(id)));
        queryClient.invalidateQueries({ queryKey: ['agenda', 'momentos'] });
        window.dispatchEvent(new CustomEvent('ad:momentos-delete', { detail: { id, old: { id } } }));
        adAlert('Momento excluído com sucesso!', 'Sucesso');
      } else {
        throw new Error('Erro ao excluir momento');
      }
    } catch (err: any) {
      console.error(err);
      adAlert(err.message || 'Ocorreu um erro ao excluir o momento.', 'Erro');
    } finally {
      setIsDeleting(null);
    }
  }
  
  // Filtrar momentos conforme o perfil de acesso institucional:
  // Administrador Master: filtra pelo grupo da equipe escolar ou turma selecionada (ou vê todos)
  // Outros Colaboradores: vê momentos do seu grupo/turma (equipe escolar), globais, marcados diretamente e os enviados por ele
  const meusMomentos = React.useMemo(() => {
    return (momentosFeed || []).filter(m => {
      // 1. Checa se o usuário atual é autor deste momento
      const mAuthorId = String(m.authorId || m.dados?.authorId || '').replace(/^f_?/, '').trim().toLowerCase();
      const mAuthor = String(m.author || m.dados?.author || '').trim().toLowerCase();
      const myName = String(effectiveUser?.nome || currentUser?.nome || '').trim().toLowerCase();

      const isAuthor = Boolean(
        (effectiveUser?.id && (mAuthorId === String(effectiveUser.id).replace(/^f_?/, '').trim().toLowerCase())) ||
        (!isMirroring && currentUser?.id && (mAuthorId === String(currentUser.id).replace(/^f_?/, '').trim().toLowerCase())) ||
        (mAuthorId && candidateColabIds.includes(mAuthorId)) ||
        (myName && mAuthor && (mAuthor === myName || mAuthor.includes(myName) || myName.includes(mAuthor)))
      );

      // Destinatários do momento
      const targetClasses = [
        ...(m.targetClasses || []),
        ...(m.dados?.targetClasses || [])
      ].map((tc: any) => String(tc).trim());

      const targetClassesIds = [
        ...(m.targetClassesIds || []),
        ...(m.dados?.targetClassesIds || [])
      ].map((tId: any) => String(tId).trim());

      const targetAlunos = [
        ...(m.alunosIds || []),
        ...(m.dados?.alunosIds || []),
        ...((m as any).targetStudents || [])
      ].map((aId: any) => String(aId).replace(/^(a_|_ALU)/, '').trim());

      const targetFuncs = [
        ...(m.funcionariosIds || []),
        ...(m.dados?.funcionariosIds || []),
        ...((m as any).colaboradoresIds || []),
        ...(m.dados?.colaboradoresIds || [])
      ].map((f: any) => String(f).replace(/^f_?/, '').trim().toLowerCase());

      const extraGrupos = [
        ...(m.grupos || []),
        ...(m.dados?.grupos || []),
        ...(m.targetGrupos || []),
        ...(m.dados?.targetGrupos || []),
        ...((m as any).gruposIds || []),
        ...(m.dados?.gruposIds || [])
      ];

      // É momento global da escola ou institucional? (Somente se explicitamente declarado para todos)
      const isGlobalMomento = targetClasses.some(tc => {
        const tcl = tc.toLowerCase();
        return ['todos', 'toda a escola', 'todas', 'todas as turmas', 'institucional'].includes(tcl);
      }) || ((m as any).destino === 'todos' || m.dados?.destino === 'todos');

      // É momento direcionado diretamente para a Equipe Escolar genérica?
      const isEquipeEscolarTarget = targetClasses.some(tc => {
        const tcl = tc.toLowerCase();
        return tcl === 'equipe escolar' || tcl === 'equipe' || tcl === 'funcionários' || tcl === 'colaboradores';
      });

      // É momento direcionado diretamente ao colaborador como funcionário?
      const isDirectlyTargeted = targetFuncs.some(fId => candidateColabIds.includes(fId));

      // ── CASO 1: ADMINISTRADOR MASTER ──
      if (isMasterAdmin) {
        // Se selecionou "Todos", visualiza todos os momentos (respeitando o ano letivo se houver filtro de ano ativo)
        if (selectedTurmaId === 'all') {
          if (selectedYear && selectedYear !== 'todos') {
            if (isEquipeEscolarTarget || isGlobalMomento) return true;

            // É momento direcionado à Equipe Escolar? Sempre exibe no "Todos"
            const isEquipeMomento = equipeEscolarGrupos.some(eg => {
              const egNome = eg.nome.toLowerCase().trim();
              const egId = String(eg.id).toLowerCase().trim();
              const cleanEgId = egId.replace(/^[tg]_?/, '');
              return (
                targetClasses.some(tc => {
                  const tcl = tc.toLowerCase().trim();
                  return tcl === egNome || tcl.includes(egNome) || egNome.includes(tcl);
                }) ||
                targetClassesIds.some(tId => {
                  const clean = tId.replace(/^[tg]_?/, '').toLowerCase().trim();
                  return clean === cleanEgId || tId.toLowerCase().trim() === egId;
                })
              );
            });
            if (isEquipeMomento) return true;

            // É turma acadêmica pertencente ao ano selecionado?
            const isAnoTurma = filteredAcademicTurmas.some(at => {
              const atNome = at.nome.toLowerCase().trim();
              const atId = String(at.id).toLowerCase().trim();
              const atCod = String(at.codigo || '').toLowerCase().trim();
              const idMatch = targetClassesIds.some(tId => {
                const clean = tId.replace(/^[tg]_?/, '').toLowerCase().trim();
                return clean === atId || clean === atCod || tId.toLowerCase().trim() === atId;
              });
              if (idMatch) return true;
              if (targetClassesIds.length > 0) return false;
              return targetClasses.some(tc => {
                const tcl = tc.toLowerCase().trim();
                return tcl === atNome || tcl.includes(atNome) || atNome.includes(tcl);
              });
            });
            if (isAnoTurma) return true;

            // Somente momentos legados sem turma/grupo acadêmico usam o ano da data de criação
            const hasExplicitClassTarget = targetClassesIds.length > 0 || targetClasses.length > 0;
            if (!hasExplicitClassTarget) {
              const momentoYear = m.date ? new Date(m.date).getFullYear().toString() : (m.created_at ? new Date(m.created_at).getFullYear().toString() : '');
              if (momentoYear && momentoYear === selectedYear) {
                return true;
              }
            }

            return false;
          }
          return true;
        }

        // Se o Administrador Master selecionou um Grupo da Equipe Escolar
        if (selectedTurmaId.startsWith('grupo_')) {
          const rawId = selectedTurmaId.replace('grupo_', '');
          const targetGroup = equipeEscolarGrupos.find(x => x.id === rawId || x.nome === rawId);
          if (!targetGroup) return false;

          const gNome = targetGroup.nome.toLowerCase().trim();
          const gId = String(targetGroup.id).toLowerCase().trim();
          const cleanGId = gId.replace(/^[tg]_?/, '');

          return (
            targetClasses.some(tc => {
              const tcl = String(tc).toLowerCase().trim();
              return tcl === gNome || tcl.includes(gNome) || gNome.includes(tcl);
            }) ||
            targetClassesIds.some(tId => {
              const clean = String(tId).replace(/^[tg]_?/, '').toLowerCase().trim();
              return clean === cleanGId || String(tId).toLowerCase().trim() === gId || String(tId).toLowerCase().trim() === `g_${cleanGId}`;
            }) ||
            extraGrupos.some((eg: any) => {
              if (typeof eg === 'string') {
                const egl = eg.trim().toLowerCase();
                return egl === gNome || egl.includes(gNome) || gNome.includes(egl) || eg === gId || eg === cleanGId;
              }
              if (eg && typeof eg === 'object') {
                return String(eg.id) === gId || String(eg.nome || '').trim().toLowerCase() === gNome;
              }
              return false;
            })
          );
        }

        // Se o Administrador Master selecionou uma Turma acadêmica
        if (selectedTurmaId.startsWith('turma_')) {
          const rawId = selectedTurmaId.replace('turma_', '');
          const targetTurma = turmas.find(x => String(x.id) === rawId || String(x.codigo) === rawId || x.nome === rawId);
          if (!targetTurma) return false;

          const tNome = targetTurma.nome.toLowerCase().trim();
          const tId = String(targetTurma.id).toLowerCase().trim();
          const tCod = String(targetTurma.codigo || '').toLowerCase().trim();

          const targetAlunos = (m.alunosIds || []) as string[];
          if (targetAlunos.length > 0) {
            const matchedAlunos = (alunos || []).filter((a: any) => 
              targetAlunos.some((idRaw: string) => String(idRaw).replace(/^_*(ALU)?/, '') === String(a.id).replace(/^_*(ALU)?/, ''))
            );
            if (matchedAlunos.some((a: any) => isAlunoCursandoTurma(a, targetTurma, targetTurma.ano, turmas))) {
              return true;
            }
          }

          const idMatch = targetClassesIds.some(tcId => {
            const clean = String(tcId).replace(/^[tg]_?/, '').toLowerCase().trim();
            return clean === tId || clean === tCod || String(tcId).toLowerCase().trim() === tId;
          });
          if (idMatch) return true;
          if (targetClassesIds.length > 0) return false;

          return targetClasses.some(tc => {
            const tcl = String(tc).toLowerCase().trim();
            return tcl === tNome || tcl.includes(tNome) || tNome.includes(tcl);
          });
        }

        return true;
      }

      // ── CASO 2: OUTROS COLABORADORES (ACESSO INSTITUCIONAL) ──
      // 1. Momento enviado pelo próprio colaborador
      if (isAuthor) {
        return true;
      }

      // 2. Momento onde o colaborador foi marcado diretamente
      if (isDirectlyTargeted) {
        return true;
      }

      // 3. Se selecionou "Todos" (comportamento padrão)
      if (selectedTurmaId === 'all') {
        if (isGlobalMomento || isEquipeEscolarTarget) {
          return true;
        }

        // Checar se algum grupo ou turma do colaborador foi marcado
        const matchesStaffGroup = myStaffGroups.some(g => {
          const gNome = g.nome.toLowerCase().trim();
          const gId = String(g.id).toLowerCase().trim();
          const cleanGId = gId.replace(/^[tg]_?/, '');

          const idMatch = targetClassesIds.some(tId => {
            const clean = tId.replace(/^[tg]_?/, '').toLowerCase().trim();
            return clean === cleanGId || clean === gId || tId.toLowerCase().trim() === gId || tId.toLowerCase().trim() === `g_${cleanGId}` || tId.toLowerCase().trim() === `t_${cleanGId}`;
          });
          if (idMatch) return true;

          // Se o momento especificou targetClassesIds explícitos, não vazar por nome para turma homônima de outro ano
          if (targetClassesIds.length === 0) {
            const nameMatch = targetClasses.some(tc => {
              const tcl = tc.toLowerCase().trim();
              return tcl === gNome || tcl.includes(gNome) || gNome.includes(tcl);
            });
            if (nameMatch) return true;
          }

          const extraMatch = extraGrupos.some((eg: any) => {
            if (typeof eg === 'string') {
              const egl = eg.trim().toLowerCase();
              const cleanEg = egl.replace(/^[tg]_?/, '');
              return egl === gNome || egl.includes(gNome) || gNome.includes(egl) || cleanEg === cleanGId || egl === gId;
            }
            if (eg && typeof eg === 'object') {
              const egId = String(eg.id || '').replace(/^[tg]_?/, '').toLowerCase();
              const egNome = String(eg.nome || '').trim().toLowerCase();
              return egId === cleanGId || egNome === gNome || (egNome && gNome.includes(egNome));
            }
            return false;
          });
          if (extraMatch) return true;

          return false;
        });

        if (matchesStaffGroup) return true;

        // Se o momento tem alunos específicos, verificar se o colaborador leciona para eles
        if (targetAlunos.length > 0) {
          const matchedAlunos = (alunos || []).filter((a: any) => 
            targetAlunos.some((idRaw: string) => String(idRaw).replace(/^_*(ALU)?/, '') === String(a.id).replace(/^_*(ALU)?/, ''))
          );
          const hasColabTurma = matchedAlunos.some((a: any) => {
            const aTurma = String(a.turma || '').toLowerCase().trim();
            return myStaffGroups.some(g => {
              const gId = String(g.id).toLowerCase().trim();
              const gNome = String(g.nome).toLowerCase().trim();
              const cleanG = gId.replace(/^[tg]_?/, '');
              return aTurma === gId || aTurma === cleanG || aTurma === gNome;
            });
          });
          if (hasColabTurma) return true;
        }

        // Fallback direto em chatGroups (caso o grupo não tenha sido mapeado em myStaffGroups)
        const directGroupMatch = (chatGroups || []).some((cg: any) => {
          if (!isColabInGroup(cg)) return false;
          const cgNome = String(cg.nome || cg.dados?.nome || '').toLowerCase().trim();
          const cgId = String(cg.id || '').toLowerCase().trim();
          const cleanCgId = cgId.replace(/^(?:t_|g_|sync-)+/i, '');
          const cgSyncClean = String(cg.syncId || cg.dados?.syncId || '').replace(/^sync-/, '').toLowerCase().trim();

          const idMatched = targetClassesIds.some(tId => {
            const clean = tId.replace(/^(?:t_|g_|sync-)+/i, '').toLowerCase().trim();
            return clean === cleanCgId || clean === cgId || (cgSyncClean && clean === cgSyncClean) || tId.toLowerCase().trim() === cgId;
          });
          if (idMatched) return true;
          if (targetClassesIds.length > 0) return false;

          return targetClasses.some(tc => {
            const tcl = tc.toLowerCase().trim();
            return tcl === cgNome || tcl.includes(cgNome) || cgNome.includes(tcl);
          });
        });

        return directGroupMatch;
      }

      // Se o colaborador selecionou um grupo/turma específico no filtro
      const targetId = selectedTurmaId.replace(/^(grupo_|turma_)/, '');
      const selectedGroup = myStaffGroups.find(x => x.id === targetId || x.nome === targetId);
      if (!selectedGroup) return false;

      const gNome = selectedGroup.nome.toLowerCase().trim();
      const gId = String(selectedGroup.id).toLowerCase().trim();
      const cleanGId = gId.replace(/^(?:t_|g_|sync-)+/i, '');

      // Se o momento possui alunos específicos, verificar se pertencem à turma/grupo selecionado
      if (targetAlunos.length > 0) {
        const matchedAlunos = (alunos || []).filter((a: any) => 
          targetAlunos.some((idRaw: string) => String(idRaw).replace(/^_*(ALU)?/, '') === String(a.id).replace(/^_*(ALU)?/, ''))
        );
        if (matchedAlunos.some((a: any) => {
          const aTurma = String(a.turma || '').toLowerCase().trim();
          return aTurma === gId || aTurma === cleanGId || aTurma === gNome;
        })) {
          return true;
        }
      }

      const idMatched = targetClassesIds.some(tId => {
        const clean = String(tId).replace(/^(?:t_|g_|sync-)+/i, '').toLowerCase().trim();
        return clean === cleanGId || clean === gId || String(tId).toLowerCase().trim() === gId || String(tId).toLowerCase().trim() === `g_${cleanGId}` || String(tId).toLowerCase().trim() === `t_${cleanGId}`;
      }) || extraGrupos.some((eg: any) => {
        if (typeof eg === 'string') {
          const egl = eg.trim().toLowerCase();
          const cleanEg = egl.replace(/^(?:t_|g_|sync-)+/i, '');
          return cleanEg === cleanGId || egl === gId;
        }
        if (eg && typeof eg === 'object') {
          const egId = String(eg.id || '').replace(/^(?:t_|g_|sync-)+/i, '').toLowerCase();
          return egId === cleanGId;
        }
        return false;
      });
      if (idMatched) return true;
      if (targetClassesIds.length > 0) return false;

      return (
        targetClasses.some(tc => {
          const tcl = String(tc).toLowerCase().trim();
          return tcl === gNome || tcl.includes(gNome) || gNome.includes(tcl);
        }) ||
        extraGrupos.some((eg: any) => {
          if (typeof eg === 'string') {
            const egl = eg.trim().toLowerCase();
            return egl === gNome || egl.includes(gNome) || gNome.includes(egl);
          }
          if (eg && typeof eg === 'object') {
            const egNome = String(eg.nome || '').trim().toLowerCase();
            return egNome === gNome;
          }
          return false;
        })
      );
    }).sort((a, b) => {
      const dateA = new Date((a as any).date || (a as any).created_at || 0).getTime();
      const dateB = new Date((b as any).date || (b as any).created_at || 0).getTime();
      return dateB - dateA;
    });
  }, [momentosFeed, isMasterAdmin, selectedTurmaId, selectedYear, equipeEscolarGrupos, filteredAcademicTurmas, myStaffGroups, candidateColabIds, chatGroups, turmas, alunos, effectiveUser, currentUser, isColabInGroup]);

  // Marcação de lidos com proteção contra repetição infinita
  const markedMomentoIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!effectiveUser?.id || meusMomentos.length === 0) return;
    
    // Identifica quais IDs não constam como lidos para este colaborador e ainda não foram disparados
    const unreadIds = meusMomentos
      .filter(m => {
        const mId = String(m.id);
        if (markedMomentoIdsRef.current.has(mId)) return false;
        const leituras = (m as any).leituras || {};
        return !leituras[effectiveUser.id];
      })
      .map(m => String(m.id));

    if (unreadIds.length > 0) {
      unreadIds.forEach(id => markedMomentoIdsRef.current.add(id));

      fetch('/api/agenda/notificacoes/marcar-lido', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: 'momento',
          ids: unreadIds,
          alunoId: effectiveUser.id // API usa esse campo como ID de quem leu
        })
      })
      .then(res => {
        if (res.ok) {
          window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'))
        }
      })
      .catch(err => console.error('Failed to mark momentos as read:', err));
    }
  }, [meusMomentos, effectiveUser?.id]);

  return (
    <div style={{
      position: 'relative',
      minHeight: '100vh',
      paddingBottom: 60,
      background: 'transparent',
      overflow: 'visible'
    }}>

      {/* Decorative Blur Blobs */}
      <div style={{
        position: 'absolute',
        top: '15%',
        left: '5%',
        width: '320px',
        height: '320px',
        borderRadius: '50%',
        background: 'rgba(236, 72, 153, 0.15)',
        filter: 'blur(80px)',
        pointerEvents: 'none',
        zIndex: 0
      }} />
      <div style={{
        position: 'absolute',
        bottom: '25%',
        right: '5%',
        width: '360px',
        height: '360px',
        borderRadius: '50%',
        background: 'rgba(99, 102, 241, 0.15)',
        filter: 'blur(90px)',
        pointerEvents: 'none',
        zIndex: 0
      }} />

      {/* Floating Modern Icons Background Layer */}
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 1 }}>
        <div className="floating-icon" style={{ top: '8%', left: '8%', color: 'rgba(99, 102, 241, 0.35)', animation: 'floatRandom 14s ease-in-out infinite' }}><Heart size={28} fill="rgba(99, 102, 241, 0.15)" /></div>
        <div className="floating-icon" style={{ top: '15%', left: '85%', color: 'rgba(236, 72, 153, 0.4)', animation: 'floatRandom 16s ease-in-out infinite 1s' }}><Sparkles size={24} /></div>
        <div className="floating-icon" style={{ top: '40%', left: '5%', color: 'rgba(245, 158, 11, 0.35)', animation: 'floatRandom 12s ease-in-out infinite 2s' }}><Smile size={30} /></div>
        <div className="floating-icon" style={{ top: '60%', left: '90%', color: 'rgba(16, 185, 129, 0.3)', animation: 'floatRandom 15s ease-in-out infinite 0.5s' }}><Camera size={26} /></div>
        <div className="floating-icon" style={{ top: '75%', left: '10%', color: 'rgba(139, 92, 246, 0.35)', animation: 'floatRandom 18s ease-in-out infinite 2.5s' }}><Star size={26} fill="rgba(139, 92, 246, 0.15)" /></div>
        <div className="floating-icon" style={{ top: '85%', left: '80%', color: 'rgba(239, 68, 68, 0.35)', animation: 'floatRandom 13s ease-in-out infinite 3.5s' }}><Heart size={28} fill="rgba(239, 68, 68, 0.15)" /></div>
        <div className="floating-icon" style={{ top: '5%', left: '70%', color: 'rgba(59, 130, 246, 0.35)', animation: 'floatRandom 15s ease-in-out infinite 1.5s' }}><Sparkles size={26} /></div>
        <div className="floating-icon" style={{ top: '28%', left: '92%', color: 'rgba(236, 72, 153, 0.4)', animation: 'floatRandom 17s ease-in-out infinite 0.3s' }}><Camera size={24} /></div>
        <div className="floating-icon" style={{ top: '52%', left: '12%', color: 'rgba(245, 158, 11, 0.35)', animation: 'floatRandom 14s ease-in-out infinite 2.8s' }}><Star size={28} fill="rgba(245, 158, 11, 0.15)" /></div>
      </div>

      <style dangerouslySetInnerHTML={{ __html: `
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Outfit:wght@300;400;600;800&display=swap');

        .media-item-hover .expand-overlay {
          opacity: 0 !important;
          transition: opacity 0.2s ease !important;
          pointer-events: none !important;
        }
        .media-item-hover:hover .expand-overlay {
          opacity: 1 !important;
        }

        .ad-momentos-header {
          margin: 20px 16px 16px 16px !important;
          padding: 16px 22px !important;
          background: linear-gradient(135deg, rgba(255, 255, 255, 0.94) 0%, rgba(246, 248, 255, 0.86) 100%) !important;
          backdrop-filter: blur(20px) !important;
          -webkit-backdrop-filter: blur(20px) !important;
          border-radius: 22px !important;
          border: 1.5px solid rgba(255, 255, 255, 0.95) !important;
          box-shadow: 0 14px 34px -8px rgba(99, 102, 241, 0.12), 0 4px 12px rgba(0, 0, 0, 0.02), inset 0 1.5px 0 #ffffff !important;
          display: flex !important;
          justify-content: space-between !important;
          align-items: center !important;
          gap: 16px !important;
          position: relative !important;
          overflow: visible !important;
          z-index: 30 !important;
        }

        .ad-momentos-icon-box {
          background: linear-gradient(135deg, #ffffff 0%, #e0e7ff 100%) !important;
          width: 42px !important;
          height: 42px !important;
          border-radius: 14px !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          border: 1.5px solid rgba(255, 255, 255, 1) !important;
          box-shadow: 0 4px 12px rgba(99, 102, 241, 0.12) !important;
          flex-shrink: 0 !important;
          font-size: 20px !important;
        }

        .ad-badge-ambiente-protegido {
          display: inline-flex !important;
          align-items: center !important;
          gap: 4px !important;
          padding: 2.5px 8px !important;
          border-radius: 999px !important;
          background: rgba(99, 102, 241, 0.08) !important;
          border: 1px solid rgba(99, 102, 241, 0.2) !important;
          color: #4f46e5 !important;
          font-size: 10px !important;
          font-weight: 700 !important;
          letter-spacing: 0.02em !important;
          cursor: pointer !important;
          transition: all 0.2s ease !important;
          box-shadow: 0 1px 2px rgba(99, 102, 241, 0.05) !important;
        }
        .ad-badge-ambiente-protegido:hover {
          background: rgba(99, 102, 241, 0.16) !important;
          border-color: rgba(99, 102, 241, 0.35) !important;
          transform: translateY(-0.5px) !important;
        }

        .ad-momentos-title {
          font-size: 20px !important;
          font-weight: 900 !important;
          font-family: 'Outfit', sans-serif !important;
          margin: 0 !important;
          letter-spacing: -0.02em !important;
          line-height: 1.25 !important;
          background: linear-gradient(135deg, #0f172a 0%, #4f46e5 100%) !important;
          -webkit-background-clip: text !important;
          -webkit-text-fill-color: transparent !important;
        }

        .ad-momentos-desc {
          font-size: 12.5px !important;
          color: #64748b !important;
          margin: 3px 0 0 0 !important;
          font-family: 'Outfit', sans-serif !important;
          line-height: 1.4 !important;
          font-weight: 500 !important;
        }

        .ad-momentos-btn-novo {
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          gap: 6px !important;
          height: 32px !important;
          min-height: 32px !important;
          border-radius: 999px !important;
          padding: 0 14px !important;
          font-size: 12px !important;
          font-weight: 700 !important;
          letter-spacing: 0.02em !important;
          background: linear-gradient(135deg, #7c3aed 0%, #9333ea 50%, #ec4899 100%) !important;
          color: #ffffff !important;
          border: none !important;
          box-shadow: 0 4px 14px rgba(124, 58, 237, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.35) !important;
          cursor: pointer !important;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;
          white-space: nowrap !important;
          flex-shrink: 0 !important;
        }
        .ad-momentos-btn-novo:hover {
          transform: translateY(-1px) scale(1.02) !important;
          box-shadow: 0 6px 18px rgba(124, 58, 237, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.4) !important;
        }
        .ad-momentos-btn-novo:active {
          transform: scale(0.97) !important;
        }

        @media (max-width: 768px) {
          .ad-momentos-header {
            margin: 12px 10px 14px 10px !important;
            padding: 12px 14px !important;
            border-radius: 18px !important;
            flex-direction: row !important;
            flex-wrap: wrap !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 8px 10px !important;
          }
          .ad-momentos-icon-box {
            width: 36px !important;
            height: 36px !important;
            border-radius: 11px !important;
            font-size: 18px !important;
          }
          .ad-badge-ambiente-protegido {
            font-size: 9px !important;
            padding: 1.5px 6px !important;
          }
          .ad-momentos-title {
            font-size: 15px !important;
            letter-spacing: -0.01em !important;
            line-height: 1.2 !important;
          }
          .ad-momentos-desc {
            font-size: 11.5px !important;
            line-height: 1.35 !important;
          }
          .ad-momentos-btn-novo {
            width: auto !important;
            height: 30px !important;
            min-height: 30px !important;
            padding: 0 12px !important;
            font-size: 11.5px !important;
            border-radius: 999px !important;
          }
        }
      `}} />

      <div style={{ position: 'relative', zIndex: 10 }}>
        {/* ULTRA MODERN HEADER CARD */}
        <div className="ad-momentos-header">
          {/* Background Gradients Layer */}
          <div style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', overflow: 'hidden', pointerEvents: 'none' }}>
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, background: 'linear-gradient(135deg, rgba(99,102,241,0.03) 0%, rgba(236,72,153,0.03) 50%, rgba(245,158,11,0.02) 100%)', pointerEvents: 'none' }} />
            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '4px', background: 'linear-gradient(180deg, #3b82f6, #8b5cf6, #ec4899, #f59e0b)' }} />
          </div>
          
          {/* Main Info: Icon + Badge + Title + Description */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, position: 'relative', zIndex: 1, minWidth: 0, flex: 1 }}>
            <div className="ad-momentos-icon-box">
              <span>📸</span>
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                {isProtected ? (
                  <button
                    type="button"
                    onClick={triggerPrivacyModal}
                    title="Informações de Privacidade e Proteção contra Prints"
                    className="ad-badge-ambiente-protegido"
                  >
                    <ShieldAlert size={11} strokeWidth={2.5} />
                    <span>Ambiente Protegido</span>
                  </button>
                ) : (
                  <div
                    title="O salvamento de fotos/vídeos e capturas de tela foram liberados pela administração escolar"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '3px 8px',
                      borderRadius: 12,
                      background: 'rgba(16, 185, 129, 0.1)',
                      border: '1px solid rgba(16, 185, 129, 0.3)',
                      color: '#059669',
                      fontSize: 11,
                      fontWeight: 700
                    }}
                  >
                    <Download size={11} strokeWidth={2.5} />
                    <span>Downloads & Prints Liberados</span>
                  </div>
                )}
              </div>

              <h2 className="ad-momentos-title">
                {isMasterAdmin ? 'Fotos/Vídeos Institucionais' : 'Fotos/Vídeos da Equipe Escolar'}
              </h2>

              <p className="ad-momentos-desc ad-desktop-only">
                {isMasterAdmin ? (
                  selectedTurmaId === 'all' ? (
                    <>Publicações da <strong style={{ color: '#4f46e5', fontWeight: 700 }}>Equipe Escolar</strong> e de todas as turmas.</>
                  ) : (
                    <>Publicações de <strong style={{ color: '#4f46e5', fontWeight: 700 }}>{selectedFilterName}</strong>.</>
                  )
                ) : (
                  selectedTurmaId === 'all' ? (
                    <>Fotos e vídeos compartilhados com seus grupos e enviados por você.</>
                  ) : (
                    <>Fotos e vídeos de <strong style={{ color: '#4f46e5', fontWeight: 700 }}>{selectedFilterName}</strong>.</>
                  )
                )}
              </p>
            </div>
          </div>

          {/* Action Button: Compact + Novo */}
          {!isMirroring && (
            <button 
              onClick={() => setShowModal(true)} 
              className="ad-momentos-btn-novo"
              type="button"
            >
              <Plus size={14} strokeWidth={2.5} /> 
              <span className="ad-desktop-only">Novo Foto/Vídeo</span>
              <span className="ad-mobile-only">Novo</span>
            </button>
          )}

          {/* Mobile Description spanning under top row */}
          <p className="ad-momentos-desc ad-mobile-only" style={{ width: '100%', margin: '4px 0 0 0', paddingLeft: 48 }}>
            {isMasterAdmin ? (
              selectedTurmaId === 'all' ? (
                <>Publicações da <strong style={{ color: '#4f46e5', fontWeight: 700 }}>Equipe Escolar</strong> e de todas as turmas.</>
              ) : (
                <>Publicações de <strong style={{ color: '#4f46e5', fontWeight: 700 }}>{selectedFilterName}</strong>.</>
              )
            ) : (
              selectedTurmaId === 'all' ? (
                <>Fotos e vídeos compartilhados com seus grupos e enviados por você.</>
              ) : (
                <>Fotos e vídeos de <strong style={{ color: '#4f46e5', fontWeight: 700 }}>{selectedFilterName}</strong>.</>
              )
            )}
          </p>
        </div>

        {/* FILTRO DE EXIBIÇÃO (Abaixo do card, antes dos momentos) */}
        {(isMasterAdmin || colabFilterOptions.length > 0) && (
          <div className="ad-momentos-filter-container" style={{ 
            margin: '0 16px 20px 16px',
            position: 'relative',
            zIndex: 40,
            display: 'flex',
            alignItems: 'center'
          }}>
            <div style={{ width: '100%', maxWidth: 440 }}>
              <TurmaDropdown 
                turmaOptions={activeFilterOptions} 
                selectedTurmaId={selectedTurmaId} 
                setSelectedTurmaId={setSelectedTurmaId} 
                selectedTurmaName={selectedFilterName} 
                anosLetivos={isMasterAdmin ? anosLetivos : []}
                selectedAno={selectedYear}
                setSelectedAno={(ano) => { hasUserSelectedYearRef.current = true; setSelectedYear(ano); }}
                anoVigente={anoVigente}
                allLabel={isMasterAdmin ? "Todos (Equipe e Turmas)" : "Todos (Meus Grupos e Turmas)"}
              />
            </div>
          </div>
        )}

        {meusMomentos.length === 0 ? (
          <div style={{ padding: '0 24px' }}>
            {isDataLoading || !effectiveUser ? (
              <MomentoSkeleton count={2} />
            ) : (
              <EmptyStateCard 
                title="Nenhum Momento Registrado"
                description={
                  isMasterAdmin 
                    ? (selectedTurmaId === 'all' 
                        ? 'Ainda não há fotos publicadas no mural institucional.' 
                        : `Ainda não há fotos publicadas para ${selectedFilterName}.`)
                    : (selectedTurmaId === 'all'
                        ? 'Ainda não há fotos ou vídeos compartilhados com seus grupos de equipe ou enviados por você.'
                        : `Ainda não há fotos ou vídeos compartilhados com ${selectedFilterName}.`)
                }
                icon={<ImageIcon size={48} style={{ opacity: 0.2 }} />}
              />
            )}
          </div>
        ) : (
          <div style={{ 
            display: 'flex', 
            flexDirection: 'column',
            alignItems: 'center',
            gap: 48, 
            padding: '24px 16px', 
          }}>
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

              const isTargeted = highlightedId === String(m.id);
              return (
                <div 
                  key={m.id} 
                  id={`momento-${m.id}`}
                  className="polaroid-card"
                  style={{ 
                    transform: `rotate(${initialRotation}deg)`,
                    border: isTargeted ? '3px solid #7928CA' : undefined,
                    boxShadow: isTargeted ? '0 0 25px rgba(121,40,202,0.45)' : undefined,
                    transition: 'all 0.3s ease'
                  }}
                >
                  {/* Header Simplificado para caber no formato polaroid */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                    <div className="avatar" style={{ width: 36, height: 36, borderRadius: '50%', background: 'linear-gradient(135deg, #7928CA, #FF0080)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: 13, boxShadow: '0 4px 10px rgba(121,40,202,0.2)' }}>
                      {getInitials(m.author)}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.author}</div>
                      <div style={{ fontSize: 11, color: '#64748b', fontWeight: 500, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', maxWidth: '340px' }}>
                        {(() => {
                          const { isAllSchool, groups: resolvedGroups } = resolveMomentoRecipientGroups(m, turmas, chatGroups, alunos || []);
                          const label = formatMomentoTargetLabel(isAllSchool, resolvedGroups);
                          const isClickable = !isAllSchool && resolvedGroups.length > 0;
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                if (!isClickable) return;
                                setExpandedTargetGroups({});
                                setActiveTargetsGroups(resolvedGroups);
                              }}
                              style={{
                                background: isClickable ? '#eef2ff' : 'transparent',
                                border: isClickable ? '1px solid #e0e7ff' : 'none',
                                borderRadius: 6,
                                padding: isClickable ? '1px 7px' : 0,
                                margin: 0,
                                color: isClickable ? '#4f46e5' : '#64748b',
                                fontSize: 11,
                                fontWeight: 600,
                                cursor: isClickable ? 'pointer' : 'default',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                                fontFamily: 'inherit',
                                maxWidth: 220,
                              }}
                              title={isClickable ? 'Clique para ver as turmas/grupos e alunos destinatários' : ''}
                            >
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
                              {isClickable && <ChevronDown size={11} style={{ flexShrink: 0 }} />}
                            </button>
                          );
                        })()}
                        <span>• {displayTime}</span>
                      </div>
                    </div>
                    {/* Delete Button (ultra modern) */}
                    {(effectiveUser?.id === (m as any).authorId || effectiveUser?.nome === m.author || effectiveUser?.perfil === 'administrador' || String(effectiveUser?.cargo).toLowerCase().includes('diretor') || String(effectiveUser?.cargo).toLowerCase().includes('admin')) && (
                      <div style={{ display: 'flex', alignItems: 'center' }}>
                        {isDeleting === m.id ? (
                          <Loader2 size={20} style={{ animation: 'spin 1s linear infinite', color: '#94a3b8' }} />
                        ) : (
                          <button 
                            onClick={() => handleDeleteMomento(m.id as string)}
                            title="Excluir Momento"
                            style={{ 
                              width: 32, height: 32, borderRadius: '10px', border: 'none', background: 'transparent',
                              display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                              color: '#cbd5e1'
                            }}
                            onMouseEnter={e => { e.currentTarget.style.background = '#fef2f2'; e.currentTarget.style.color = '#ef4444'; e.currentTarget.style.transform = 'scale(1.1) rotate(5deg)'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(239, 68, 68, 0.15)'; }}
                            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = '#cbd5e1'; e.currentTarget.style.transform = 'scale(1) rotate(0deg)'; e.currentTarget.style.boxShadow = 'none'; }}
                          >
                            <Trash2 size={16} strokeWidth={2.5} />
                          </button>
                        )}
                      </div>
                    )}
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
                      
                      // Pré-carrega a próxima mídia do card
                      if (typeof window !== 'undefined' && mediaList.length > 1) {
                        const nextMed = mediaList[(activeIndex + 1) % mediaList.length]
                        if (nextMed && nextMed.type !== 'video' && nextMed.url) {
                          const img = new Image()
                          img.src = nextMed.url
                          if (typeof img.decode === 'function') img.decode().catch(() => {})
                        }
                      }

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
                                      style={{ width: '100%', height: '100%', objectFit: 'contain', transition: 'transform 0.5s ease' }} 
                                      onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.06)'}
                                      onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
                                      onError={(e) => {
                                        e.currentTarget.onerror = null;
                                        e.currentTarget.src = 'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?w=600&q=80';
                                      }}
                                    />
                                    <div className="expand-overlay" style={{ position: 'absolute', inset: 0, background: 'rgba(15,23,42,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'none' }}>
                                      <Maximize2 color="white" size={32} />
                                    </div>
                                  </>
                                );
                              })()}
                            </div>

                          {mediaList.length > 1 && (
                            <>
                              <button 
                                onClick={(e) => { e.stopPropagation(); setCurrentMediaIndex(p => ({ ...p, [m.id]: activeIndex > 0 ? activeIndex - 1 : mediaList.length - 1 })) }} 
                                style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', background: 'rgba(15,23,42,0.85)', color: 'white', border: 'none', borderRadius: '50%', width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 10, transition: 'background 0.2s' }}
                                onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.7)'}
                                onMouseLeave={e => e.currentTarget.style.background = 'rgba(15,23,42,0.85)'}
                              >
                                <ChevronLeft size={20} />
                              </button>
                              <button 
                                onClick={(e) => { e.stopPropagation(); setCurrentMediaIndex(p => ({ ...p, [m.id]: activeIndex < mediaList.length - 1 ? activeIndex + 1 : 0 })) }} 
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

                    <div style={{ display: 'flex', gap: 16, marginBottom: 12 }}>
                       <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6 }}>
                         <Heart 
                           size={20} 
                           color={(m.likes || []).includes(effectiveUser?.nome || 'Você') ? '#ef4444' : '#64748b'} 
                           fill={(m.likes || []).includes(effectiveUser?.nome || 'Você') ? '#ef4444' : 'none'}
                           cursor="pointer" 
                           onClick={() => handleLike(m.id)}
                           style={{ transition: 'all 0.2s', filter: (m.likes || []).includes(effectiveUser?.nome || 'Você') ? 'drop-shadow(0 4px 6px rgba(239,68,68,0.3))' : 'none' }}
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

                    {/* Comentários Minimais */}
                    {canComment && (m.comments || []).length > 0 && (
                      <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 110, overflowY: 'auto', paddingRight: 4, background: '#f8fafc', padding: 8, borderRadius: 10, border: '1px solid #f1f5f9' }}>
                        {(m.comments || []).map((c: any) => (
                          <div key={c.id} className="group" style={{ fontSize: 12, lineHeight: 1.4, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <div>
                              <span style={{ fontWeight: 700, marginRight: 6, color: '#1e293b' }}>{c.author}</span>
                              <span style={{ color: '#475569' }}>{c.text}</span>
                            </div>
                            <button 
                              onClick={() => handleDeleteComment(m.id, c.id)}
                              title="Excluir comentário"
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
            
            {(visibleCount < meusMomentos.length || hasNextPageMomentos) && (
              <button 
                onClick={() => {
                  if (visibleCount >= meusMomentos.length && hasNextPageMomentos && fetchNextPageMomentos) {
                    fetchNextPageMomentos()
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

      {/* MODAL: GRUPOS / TURMAS DESTINATÁRIOS COM EXPANSÃO DE ALUNOS */}
      {isMounted && activeTargetsGroups && (
        <ClientPortal>
          <div
            onClick={() => setActiveTargetsGroups(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.55)',
              backdropFilter: 'blur(4px)',
              zIndex: 9999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 20,
            }}
          >
            <div
              onClick={e => e.stopPropagation()}
              style={{
                background: '#ffffff',
                borderRadius: 20,
                padding: 24,
                width: '100%',
                maxWidth: 460,
                border: '1px solid #e2e8f0',
                boxShadow: '0 24px 60px rgba(15, 23, 42, 0.2)',
                display: 'flex',
                flexDirection: 'column',
                maxHeight: '82vh',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, gap: 12 }}>
                <div>
                  <h3 style={{ margin: 0, color: '#0f172a', fontSize: 16, fontWeight: 800 }}>
                    Grupos / Turmas Selecionados
                  </h3>
                  <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: 12 }}>
                    {activeTargetsGroups.length}{' '}
                    {activeTargetsGroups.length === 1 ? 'grupo/turma neste momento' : 'grupos/turmas neste momento'} • Clique na turma para ver os alunos
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTargetsGroups(null)}
                  style={{ background: '#f1f5f9', border: 'none', borderRadius: 8, padding: 8, cursor: 'pointer', color: '#64748b', display: 'flex' }}
                >
                  <X size={16} />
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto', paddingRight: 2 }}>
                {activeTargetsGroups.map((group, i) => {
                  const isExpanded = !!expandedTargetGroups[group.name];
                  return (
                    <div
                      key={`${group.name}_${i}`}
                      style={{
                        borderRadius: 12,
                        border: isExpanded ? '1.5px solid #818cf8' : '1px solid #e2e8f0',
                        background: '#ffffff',
                        overflow: 'hidden',
                      }}
                    >
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedTargetGroups(prev => ({ ...prev, [group.name]: !prev[group.name] }))}
                        style={{
                          width: '100%',
                          padding: '12px 14px',
                          background: isExpanded ? '#eef2ff' : '#f8fafc',
                          border: 'none',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          textAlign: 'left',
                          fontFamily: 'inherit',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                          <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#6366f1', flexShrink: 0 }} />
                          <span style={{ color: isExpanded ? '#312e81' : '#1e293b', fontSize: 13.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {group.name}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                          <span style={{ fontSize: 11, fontWeight: 600, color: '#4f46e5', background: isExpanded ? '#ffffff' : '#eef2ff', border: '1px solid #e0e7ff', padding: '2px 8px', borderRadius: 999 }}>
                            {group.students.length} aluno{group.students.length !== 1 ? 's' : ''}
                          </span>
                          {isExpanded ? <ChevronUp size={16} color="#4f46e5" /> : <ChevronDown size={16} color="#64748b" />}
                        </div>
                      </button>
                      {isExpanded && (
                        <div style={{ borderTop: '1px solid #e2e8f0', padding: '10px 12px', background: '#ffffff', display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
                          {group.students.length > 0 ? (
                            group.students.map((studentName, sIdx) => (
                              <div key={sIdx} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 8, background: '#f8fafc', border: '1px solid #f1f5f9' }}>
                                <span style={{ color: '#4f46e5', fontSize: 11, fontWeight: 700, minWidth: 18 }}>{sIdx + 1}.</span>
                                <span style={{ color: '#334155', fontSize: 12.5, fontWeight: 500 }}>{studentName}</span>
                              </div>
                            ))
                          ) : (
                            <div style={{ color: '#94a3b8', fontSize: 12, textAlign: 'center', padding: '8px 0' }}>
                              Nenhum aluno listado nesta turma.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </ClientPortal>
      )}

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

      {/* === MODAL: NOVO MOMENTO === */}
      {isMounted && showModal && (
        <ClientPortal>
          <AnimatePresence>
          <motion.div className="ad-momento-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="ad-momento-content" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 15 }} transition={{ duration: 0.2 }}
              style={{ background: '#ffffff', display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative' }}>

              {isSubmitting && (
                <div style={{ position: 'absolute', inset: 0, background: 'rgba(255,255,255,0.96)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', zIndex: 100, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32, textAlign: 'center' }}>
                  <div style={{ position: 'relative', width: 84, height: 84 }}>
                    <Loader2 size={84} color="#7c3aed" style={{ animation: 'spin 1.5s linear infinite', opacity: 0.25 }} />
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, color: '#7c3aed', fontSize: 20 }}>
                      {Math.round((Object.values(uploadProgress).reduce((a, b) => a + b, 0) / (newPost.mediaFiles.length || 1)) || 0)}%
                    </div>
                  </div>
                  <div style={{ fontWeight: 800, color: '#0f172a', fontSize: 19 }}>Publicando Momento...</div>
                  <div style={{ color: '#64748b', fontSize: 13.5, maxWidth: 320, lineHeight: 1.4 }}>
                    Otimizando e enviando {newPost.mediaFiles.length} mídia{newPost.mediaFiles.length !== 1 ? 's' : ''}. Aguarde alguns instantes.
                  </div>
                  
                  {/* Lista de arquivos com status em tempo real */}
                  <div style={{ width: '100%', maxWidth: 320, display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12, maxHeight: 220, overflowY: 'auto' }}>
                    {newPost.mediaFiles.map((f, i) => {
                      const prog = uploadProgress[f.name] || 0
                      const isComplete = prog === 100
                      const isInProgress = prog > 0 && prog < 100

                      return (
                        <div key={i} style={{ 
                          display: 'flex', 
                          alignItems: 'center', 
                          gap: 10, 
                          background: isComplete ? '#f0fdf4' : (isInProgress ? '#f5f3ff' : '#f8fafc'), 
                          padding: '9px 14px', 
                          borderRadius: 12, 
                          border: isComplete ? '1px solid #bbf7d0' : (isInProgress ? '1px solid #ddd6fe' : '1px solid #e2e8f0'),
                          transition: 'all 0.2s ease'
                        }}>
                          {f.type.includes('video') || /\.(mp4|mov|webm|m4v|3gp|mkv|avi)$/i.test(f.name) ? <Video size={16} color="#6366f1" /> : <ImageIcon size={16} color="#ec4899" />}
                          <div style={{ flex: 1, textAlign: 'left', fontSize: 12, fontWeight: 600, color: '#334155', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</div>
                          {isComplete ? (
                            <Check size={16} color="#10b981" />
                          ) : isInProgress ? (
                            <span style={{ fontSize: 11, fontWeight: 700, color: '#7c3aed', display: 'flex', alignItems: 'center', gap: 4 }}>
                              <Loader2 size={12} className="animate-spin" color="#7c3aed" />
                              {prog}%
                            </span>
                          ) : (
                            <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 500 }}>Aguardando</span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Modal Header: Gradiente Ultra Moderno */}
              <div className="ad-momento-modal-header" style={{ 
                padding: '22px 24px', 
                flexShrink: 0,
                background: 'linear-gradient(135deg, #4338ca 0%, #6366f1 45%, #8b5cf6 75%, #ec4899 100%)',
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center',
                position: 'relative',
                overflow: 'hidden'
              }}>
                {/* Glow decorativo de fundo */}
                <div style={{ position: 'absolute', top: -30, right: 20, width: 120, height: 120, borderRadius: '50%', background: 'rgba(255, 255, 255, 0.15)', filter: 'blur(20px)', pointerEvents: 'none' }} />
                
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, position: 'relative', zIndex: 1 }}>
                  <div style={{ 
                    width: 44, height: 44, borderRadius: 14, 
                    background: 'rgba(255, 255, 255, 0.2)', 
                    backdropFilter: 'blur(8px)',
                    border: '1px solid rgba(255, 255, 255, 0.35)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', 
                    color: '#ffffff',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                  }}>
                    <Camera size={22} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: '#ffffff', letterSpacing: '-0.02em', lineHeight: 1.2 }}>Novo Momento</h3>
                    <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'rgba(255, 255, 255, 0.9)', fontWeight: 500 }}>Publique fotos e vídeos no mural da turma</p>
                  </div>
                </div>

                <button 
                  onClick={() => { setShowModal(false); setShowAllDestinatarios(false); }} 
                  style={{ 
                    background: 'rgba(255, 255, 255, 0.2)', 
                    border: '1px solid rgba(255, 255, 255, 0.3)', 
                    borderRadius: 12, 
                    width: 36, 
                    height: 36, 
                    cursor: 'pointer', 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    color: '#ffffff',
                    position: 'relative',
                    zIndex: 1,
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.32)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.2)'}
                >
                  <X size={18} />
                </button>
              </div>

              {/* Modal Body */}
              <div style={{ flex: 1, minHeight: 0, padding: '22px 24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
                {/* Media upload */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{ width: 26, height: 26, borderRadius: 8, background: '#ede9fe', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#7c3aed' }}>
                        <ImageIcon size={15} />
                      </div>
                      <label htmlFor="upload-midia" style={{ fontSize: 13.5, fontWeight: 700, color: '#1e293b', cursor: 'pointer' }}>
                        Mídias (Fotos ou Vídeos)
                      </label>
                    </div>
                    {newPost.mediaFiles.length > 0 ? (
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: '#6366f1', background: '#e0e7ff', padding: '2px 10px', borderRadius: 12 }}>
                        {newPost.mediaFiles.length} selecionada{newPost.mediaFiles.length > 1 ? 's' : ''}
                      </span>
                    ) : (
                      <span style={{ fontSize: 11, fontWeight: 600, color: '#ef4444', background: '#fee2e2', padding: '2px 8px', borderRadius: 12 }}>
                        Obrigatório
                      </span>
                    )}
                  </div>

                  <input type="file" multiple accept="image/*,video/*" id="upload-midia" style={{ display: 'none' }}
                    onChange={handleMediaSelect} />
                  
                  {isProcessingMedia && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', background: '#f5f3ff', borderRadius: 12, border: '1px solid #ddd6fe', marginBottom: 12, fontSize: 12, color: '#6d28d9', fontWeight: 600 }}>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Otimizando mídias selecionadas...</span>
                    </div>
                  )}

                  {newPost.mediaFiles.length === 0 ? (
                    <label htmlFor="upload-midia" style={{ 
                      display: 'flex', 
                      flexDirection: 'column', 
                      alignItems: 'center', 
                      justifyContent: 'center', 
                      padding: '28px 16px', 
                      borderRadius: 18, 
                      border: '2px dashed #cbd5e1', 
                      background: 'linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%)', 
                      cursor: 'pointer', 
                      transition: 'all 0.2s ease', 
                      textAlign: 'center', 
                      gap: 8 
                    }}>
                      <div style={{ 
                        width: 48, height: 48, borderRadius: 14, 
                        background: 'linear-gradient(135deg, #ede9fe 0%, #fce7f3 100%)', 
                        display: 'flex', alignItems: 'center', justifyContent: 'center', 
                        color: '#7c3aed', 
                        boxShadow: '0 4px 14px rgba(124, 58, 237, 0.12)' 
                      }}>
                        <Upload size={22} />
                      </div>
                      <div>
                        <span style={{ fontSize: 13.5, fontWeight: 700, color: '#334155' }}>Toque para escolher fotos ou vídeos</span>
                        <p style={{ fontSize: 11.5, color: '#64748b', margin: '3px 0 0' }}>JPG, PNG, MP4 ou MOV (máximo 100MB)</p>
                      </div>
                    </label>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 10 }}>
                      {newPost.mediaFiles.map((file, i) => {
                        const isVid = file.type.includes('video') || /\.(mp4|mov|webm|m4v|3gp|mkv|avi)$/i.test(file.name);
                        const thumb = mediaThumbnails[file.name] || (file.type.startsWith('image/') ? URL.createObjectURL(file) : null);
                        const origSize = mediaOriginalSizes[file.name];
                        const showDiff = origSize && origSize > file.size;

                        return (
                          <div key={i} style={{ 
                            aspectRatio: '1/1', 
                            borderRadius: 14, 
                            overflow: 'hidden', 
                            position: 'relative', 
                            background: '#0f172a', 
                            border: '1.5px solid #e2e8f0', 
                            boxShadow: '0 2px 8px rgba(0,0,0,0.06)' 
                          }}>
                            {isVid ? (
                              thumb ? (
                                <div style={{ width: '100%', height: '100%', position: 'relative' }}>
                                  <img src={thumb} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="Video Preview" />
                                  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.25)' }}>
                                    <PlayCircle size={26} color="#ffffff" style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.6))' }} />
                                  </div>
                                </div>
                              ) : (
                                <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg, #1e1b4b, #312e81)' }}>
                                  <Video size={24} color="#a5b4fc" />
                                  <span style={{ fontSize: 9, fontWeight: 700, color: '#c7d2fe', marginTop: 4, textTransform: 'uppercase' }}>Vídeo</span>
                                </div>
                              )
                            ) : (
                              <img src={thumb || URL.createObjectURL(file)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="Preview" />
                            )}

                            {/* Badge de Tamanho */}
                            <div style={{ 
                              position: 'absolute', bottom: 0, left: 0, right: 0, 
                              background: 'linear-gradient(180deg, transparent 0%, rgba(15,23,42,0.85) 100%)', 
                              padding: '10px 4px 3px', 
                              display: 'flex', justifyContent: 'center', alignItems: 'center',
                              pointerEvents: 'none'
                            }}>
                              <span style={{ fontSize: 9, fontWeight: 700, color: '#ffffff', textShadow: '0 1px 2px rgba(0,0,0,0.8)' }}>
                                {isVid ? `Vídeo • ${formatFileSize(file.size)}` : (showDiff ? `${formatFileSize(file.size)}` : formatFileSize(file.size))}
                              </span>
                            </div>

                            {/* Botão de Excluir */}
                            <button 
                              type="button"
                              onClick={() => setNewPost(p => ({ ...p, mediaFiles: p.mediaFiles.filter((_, idx) => idx !== i) }))}
                              style={{ 
                                position: 'absolute', top: 5, right: 5, 
                                width: 22, height: 22, borderRadius: '50%', 
                                background: 'rgba(15, 23, 42, 0.8)', 
                                backdropFilter: 'blur(4px)',
                                border: '1px solid rgba(255,255,255,0.25)', 
                                color: '#ffffff', 
                                cursor: 'pointer', 
                                display: 'flex', alignItems: 'center', justifyContent: 'center', 
                                boxShadow: '0 2px 6px rgba(0,0,0,0.2)' 
                              }}
                            >
                              <X size={12} />
                            </button>
                          </div>
                        );
                      })}

                      {/* Botão de Adicionar Mais */}
                      <label htmlFor="upload-midia" style={{ 
                        aspectRatio: '1/1', 
                        borderRadius: 14, 
                        border: '2px dashed #c7d2fe', 
                        background: '#f5f3ff', 
                        display: 'flex', 
                        flexDirection: 'column', 
                        alignItems: 'center', 
                        justifyContent: 'center', 
                        gap: 4, 
                        cursor: 'pointer', 
                        color: '#7c3aed', 
                        transition: 'all 0.15s ease' 
                      }}>
                        <Plus size={22} strokeWidth={2.5} />
                        <span style={{ fontSize: 11, fontWeight: 700 }}>Mais</span>
                      </label>
                    </div>
                  )}
                </div>

                {/* Description */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{ width: 26, height: 26, borderRadius: 8, background: '#fdf2f8', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#db2777' }}>
                        <Smile size={15} />
                      </div>
                      <label style={{ fontSize: 13.5, fontWeight: 700, color: '#1e293b' }}>Legenda do Momento</label>
                    </div>
                    {newPost.desc.trim() ? (
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#10b981', background: '#d1fae5', padding: '2px 8px', borderRadius: 12 }}>
                        Preenchido
                      </span>
                    ) : (
                      <span style={{ fontSize: 11, fontWeight: 600, color: '#64748b', background: '#f1f5f9', padding: '2px 8px', borderRadius: 12 }}>
                        Opcional
                      </span>
                    )}
                  </div>

                  <textarea 
                    rows={3} 
                    value={newPost.desc} 
                    onChange={e => setNewPost({ ...newPost, desc: e.target.value })}
                    placeholder="Escreva uma legenda inspiradora para este momento (opcional)..."
                    style={{ 
                      width: '100%', 
                      borderRadius: 16, 
                      border: '1.5px solid #e2e8f0', 
                      background: '#f8fafc',
                      padding: '12px 16px', 
                      fontSize: 14, 
                      lineHeight: 1.45,
                      resize: 'none', 
                      outline: 'none', 
                      fontFamily: 'inherit', 
                      boxSizing: 'border-box', 
                      color: '#0f172a',
                      transition: 'border-color 0.2s ease, box-shadow 0.2s ease'
                    }}
                    onFocus={e => {
                      e.currentTarget.style.borderColor = '#8b5cf6'
                      e.currentTarget.style.boxShadow = '0 0 0 3px rgba(139, 92, 246, 0.12)'
                      e.currentTarget.style.background = '#ffffff'
                    }}
                    onBlur={e => {
                      e.currentTarget.style.borderColor = '#e2e8f0'
                      e.currentTarget.style.boxShadow = 'none'
                      e.currentTarget.style.background = '#f8fafc'
                    }}
                  />
                </div>

                {/* Target Classes / Destinatários */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{ width: 26, height: 26, borderRadius: 8, background: '#e0e7ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#4f46e5' }}>
                        <Users size={15} />
                      </div>
                      <label style={{ fontSize: 13.5, fontWeight: 700, color: '#1e293b' }}>Visibilidade</label>
                      {newPost.targetClasses.length > 0 ? (
                        <span style={{ fontSize: 11, fontWeight: 700, color: '#4f46e5', background: '#e0e7ff', padding: '2px 8px', borderRadius: 12 }}>
                          {newPost.targetClasses.length} selecionado{newPost.targetClasses.length > 1 ? 's' : ''}
                        </span>
                      ) : (
                        <span style={{ fontSize: 11, fontWeight: 600, color: '#ef4444', background: '#fee2e2', padding: '2px 8px', borderRadius: 12 }}>
                          Obrigatório
                        </span>
                      )}
                    </div>
                    <button 
                      type="button"
                      onClick={() => setShowDestModal(true)} 
                      style={{ 
                        background: '#ffffff', 
                        border: '1px solid #c7d2fe', 
                        borderRadius: 10, 
                        padding: '5px 12px', 
                        fontSize: 12, 
                        fontWeight: 700, 
                        cursor: 'pointer', 
                        color: '#4338ca',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                        transition: 'all 0.15s ease'
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = '#f5f3ff'}
                      onMouseLeave={e => e.currentTarget.style.background = '#ffffff'}
                    >
                      <Plus size={13} strokeWidth={2.5} />
                      <span>{newPost.targetClasses.length === 0 ? 'Selecionar Destinatários' : 'Alterar Destinatários'}</span>
                    </button>
                  </div>

                  <div 
                    onClick={() => { if (newPost.targetClasses.length === 0) setShowDestModal(true) }}
                    style={{ 
                      background: '#f8fafc', 
                      padding: 12, 
                      borderRadius: 16, 
                      border: newPost.targetClasses.length === 0 ? '1.5px dashed #cbd5e1' : '1.5px solid #e2e8f0',
                      minHeight: 48,
                      display: 'flex',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 8,
                      cursor: newPost.targetClasses.length === 0 ? 'pointer' : 'default',
                      maxHeight: showAllDestinatarios ? 180 : 'none',
                      overflowY: showAllDestinatarios ? 'auto' : 'visible',
                      transition: 'all 0.15s ease'
                    }}
                    onMouseEnter={e => {
                      if (newPost.targetClasses.length === 0) {
                        e.currentTarget.style.borderColor = '#818cf8'
                        e.currentTarget.style.background = '#f5f3ff'
                      }
                    }}
                    onMouseLeave={e => {
                      if (newPost.targetClasses.length === 0) {
                        e.currentTarget.style.borderColor = '#cbd5e1'
                        e.currentTarget.style.background = '#f8fafc'
                      }
                    }}
                  >
                    {newPost.targetClasses.length === 0 ? (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%', padding: '2px 4px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{ width: 28, height: 28, borderRadius: 8, background: '#e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', flexShrink: 0 }}>
                            <Users size={15} />
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <span style={{ color: '#475569', fontSize: 13, fontWeight: 600 }}>Nenhum destinatário selecionado</span>
                            <span style={{ color: '#94a3b8', fontSize: 11, fontWeight: 500 }}>Clique para escolher turmas, grupos ou alunos</span>
                          </div>
                        </div>
                        <span style={{ fontSize: 12, fontWeight: 700, color: '#4f46e5', display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                          Selecionar <ChevronRight size={14} />
                        </span>
                      </div>
                    ) : (
                      <>
                        {(showAllDestinatarios ? newPost.targetClasses : newPost.targetClasses.slice(0, 3)).map(t => (
                          <span key={t.id} style={{ 
                            background: '#ffffff', 
                            color: '#4f46e5', 
                            border: '1px solid #c7d2fe',
                            padding: '4px 10px', 
                            borderRadius: 20, 
                            fontSize: 12, 
                            fontWeight: 700, 
                            display: 'flex', 
                            alignItems: 'center', 
                            gap: 6,
                            boxShadow: '0 1px 3px rgba(99,102,241,0.06)'
                          }}>
                            {t.name}
                            <button 
                              type="button"
                              onClick={() => setNewPost(p => ({ ...p, targetClasses: p.targetClasses.filter(x => x.id !== t.id) }))}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6366f1', display: 'flex', padding: 0 }}
                            >
                              <X size={13} />
                            </button>
                          </span>
                        ))}
                        {newPost.targetClasses.length > 3 && (
                          <button
                            type="button"
                            onClick={() => setShowAllDestinatarios(!showAllDestinatarios)}
                            style={{
                              background: '#EEF2FF',
                              color: '#4F46E5',
                              border: '1px solid #C7D2FE',
                              padding: '4px 12px',
                              borderRadius: 20,
                              fontSize: 12,
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              cursor: 'pointer',
                              boxShadow: '0 1px 2px rgba(79, 70, 229, 0.08)',
                              transition: 'all 0.15s ease'
                            }}
                            onMouseEnter={e => e.currentTarget.style.background = '#E0E7FF'}
                            onMouseLeave={e => e.currentTarget.style.background = '#EEF2FF'}
                          >
                            {showAllDestinatarios ? (
                              <>
                                <ChevronUp size={13} strokeWidth={2.5} />
                                <span>Mostrar menos</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown size={13} strokeWidth={2.5} />
                                <span>Mostrar todos ({newPost.targetClasses.length})</span>
                              </>
                            )}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Modal Footer: Botões Reorganizados e de Leitura Leve */}
              <div style={{ 
                padding: '16px 24px calc(16px + env(safe-area-inset-bottom, 0px)) 24px', 
                flexShrink: 0,
                borderTop: '1px solid #f1f5f9', 
                display: 'flex', 
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                background: '#ffffff'
              }}>
                <button 
                  type="button"
                  onClick={() => { setShowModal(false); setShowAllDestinatarios(false); }} 
                  disabled={isSubmitting}
                  style={{ 
                    padding: '12px 20px', 
                    borderRadius: 14, 
                    border: '1.5px solid #e2e8f0', 
                    background: '#f8fafc', 
                    color: '#64748b', 
                    fontWeight: 700, 
                    cursor: 'pointer', 
                    fontSize: 14,
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.background = '#f1f5f9'
                    e.currentTarget.style.color = '#1e293b'
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.background = '#f8fafc'
                    e.currentTarget.style.color = '#64748b'
                  }}
                >
                  Cancelar
                </button>

                <button 
                  type="button"
                  onClick={submitPost} 
                  disabled={isSubmitting || !newPost.mediaFiles.length || !newPost.targetClasses.length}
                  style={{ 
                    padding: '12px 24px', 
                    borderRadius: 14, 
                    border: 'none', 
                    background: (!newPost.mediaFiles.length || !newPost.targetClasses.length) 
                      ? '#cbd5e1' 
                      : 'linear-gradient(135deg, #7c3aed 0%, #9333ea 50%, #ec4899 100%)', 
                    color: '#ffffff', 
                    fontWeight: 800, 
                    fontSize: 14, 
                    cursor: (!newPost.mediaFiles.length || !newPost.targetClasses.length) ? 'not-allowed' : 'pointer', 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: 8, 
                    boxShadow: (!newPost.mediaFiles.length || !newPost.targetClasses.length) ? 'none' : '0 6px 20px rgba(124,58,237,0.35)',
                    transition: 'all 0.2s ease'
                  }}
                  onMouseEnter={e => {
                    if (newPost.mediaFiles.length && newPost.targetClasses.length) {
                      e.currentTarget.style.transform = 'translateY(-1px)'
                      e.currentTarget.style.boxShadow = '0 8px 24px rgba(124,58,237,0.45)'
                    }
                  }}
                  onMouseLeave={e => {
                    if (newPost.mediaFiles.length && newPost.targetClasses.length) {
                      e.currentTarget.style.transform = 'translateY(0)'
                      e.currentTarget.style.boxShadow = '0 6px 20px rgba(124,58,237,0.35)'
                    }
                  }}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Publicando...</span>
                    </>
                  ) : (
                    <>
                      <Send size={16} />
                      <span>Publicar no Mural</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
            </motion.div>
          </AnimatePresence>
        </ClientPortal>
      )}

      <DestinatariosModal
        isOpen={showDestModal}
        onClose={() => setShowDestModal(false)}
        initialSelected={newPost.targetClasses}
        onAdd={res => setNewPost({ ...newPost, targetClasses: res as any })}
        allowedTurmasIds={isEquipeEscolar ? undefined : myLinkedTurmaIds}
        initialAno={selectedYear && selectedYear !== 'todos' ? selectedYear : anoVigente}
        currentUserId={effectiveUser?.id}
        hideFilterTabs={true}
        hideAllColabsButton={true}
      />

    </div>
  )
}

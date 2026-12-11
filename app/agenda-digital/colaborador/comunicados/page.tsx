'use client'
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import { supabase } from '@/lib/supabase';

import { useAgendaDigital } from '@/lib/agendaDigitalContext'
import { useQueryComunicados } from '@/lib/hooks/useAgendaQueries'
import { Bell, Search, Filter, Pin, CheckCircle2, X, Paperclip, FileText, FileBarChart, DollarSign, Image as ImageIcon, Video, ShieldAlert, Calendar, Trash2, Edit2, Loader2, ChevronDown } from 'lucide-react'
import { EmptyStateCard } from '../../components/EmptyStateCard'
import { UserAvatar } from '@/components/UserAvatar'

import { useState, useEffect, useRef, useMemo, Suspense, useCallback } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { useFormularios, FormTemplate } from '@/lib/formulariosContext'
import { useSupabaseArray } from '@/lib/useSupabaseCollection'
import { useApp } from '@/lib/context'
import { Plus, RotateCw, ChevronRight, ChevronLeft, HelpCircle, Users, ArrowRight, Send, Send as SendIcon, Clock, Bold, Italic, Link as LinkIcon, List, Underline, Smile, BadgeDollarSign, ClipboardList, Vote, FileCheck2, MessageSquare } from 'lucide-react'
import { useData } from '@/lib/dataContext'
import Portal from '@/components/Portal'
import { ComunicadoChat } from '@/components/ComunicadoChat'
import { ComunicadoViewModal, type ComunicadoReminderMode } from '@/components/agenda/ComunicadoViewModal'
import { ImagePinchZoomModal } from '@/components/agenda/ImagePinchZoomModal'
import { seedComunicadosRespostasCache, prefetchComunicadoMessages, getGlobalCachedMessages } from '@/lib/comunicadosRespostasCache'
import { DestinatariosModal } from '../../components/agenda/DestinatariosModal'
import { ComunicadoDestinatariosModal } from '@/components/agenda/ComunicadoDestinatariosModal'
import NovoComunicadoModal from '../../components/agenda/NovoComunicadoModal'
import { AgendaLuxuryLoader } from '@/components/agenda/AgendaLuxuryLoader'
import { ReportsSelectionModal } from '@/components/agenda/ReportsSelectionModal'
import { ReportFillerModal } from '@/components/agenda/ReportFillerModal'
import { ReportPayloadView } from '@/components/DynamicReports/ReportPayloadView'
import { useLocalStorage } from '@/lib/useLocalStorage'
import { uploadFileToSupabase } from '@/lib/upload/uploadClient'
import { compressImage, compressVideo } from '@/lib/mediaCompressor'
import { ComunicadoSkeleton } from '../../components/ComunicadoSkeleton'
import { apiFetch } from '@/lib/api/apiClient'
import { ComunicadoCurtidasPill } from '@/components/agenda/ComunicadoCurtidasPill'

// Helper to abbreviate names for mobile
function abbreviateName(name: string): string {
  if (!name) return '';
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 2) return name;
  const first = parts[0];
  const last = parts[parts.length - 1];
  const middle = parts.slice(1, -1).map(p => {
    if (['de', 'da', 'do', 'dos', 'das'].includes(p.toLowerCase())) return p;
    return p.charAt(0).toUpperCase() + '.';
  }).join(' ');
  return `${first} ${middle} ${last}`;
}

// Helper parsers for attachments formatted as "name|url|mime|size"
const parseAnexo = (anexoStr: any) => {
  if (!anexoStr) return null;
  if (typeof anexoStr === 'object') {
    return { name: anexoStr.name || '', url: anexoStr.url || '', mime: anexoStr.mime || '', size: anexoStr.size || anexoStr.tamanho || null };
  }
  try {
    const str = typeof anexoStr === 'string' ? anexoStr : String(anexoStr);
    let name = '';
    let url = '';
    let mime = '';
    let size = null;
    if (str.endsWith('|report-payload')) {
      const firstPipe = str.indexOf('|');
      const lastPipe = str.lastIndexOf('|');
      name = str.substring(0, firstPipe);
      url = str.substring(firstPipe + 1, lastPipe);
      mime = 'report-payload';
    } else {
      const parts = (str && typeof str.split === 'function') ? str.split('|') : [str];
      name = parts[0] || '';
      url = parts[1] || '';
      mime = parts[2] || '';
      size = parts[3] ? parseInt(parts[3], 10) : null;
    }
    return { name, url, mime, size };
  } catch(e) {
    return null;
  }
};

const getAnexoType = (anexoStr: any) => {
  if (!anexoStr) return null;
  const parsed = parseAnexo(anexoStr);
  if (!parsed) return null;
  const { name, url, mime } = parsed;
  
  if (name.startsWith('Autorização:') || mime === 'autorizacao' || url.startsWith('autorizacao:')) {
    return { label: 'Autorização', icon: <FileCheck2 size={13} strokeWidth={2} color="#059669" />, color: 'rgba(16,185,129,0.1)', textColor: '#059669' };
  }
  if (name.startsWith('Enquete:') || mime === 'enquete' || url.startsWith('enquete:')) {
    return { label: 'Enquete', icon: <Vote size={13} strokeWidth={2} color="#f59e0b" />, color: 'rgba(245,158,11,0.1)', textColor: '#d97706' };
  }
  if (name.startsWith('Formulário:')) {
    return { label: 'Formulário', icon: <FileText size={13} strokeWidth={2} color="#3b82f6" />, color: 'rgba(59,130,246,0.1)', textColor: '#3b82f6' };
  }
  if (name.startsWith('Tarefa de Relatório:')) {
    return { label: 'Tarefa de Relatório', icon: <ClipboardList size={13} strokeWidth={2} color="#10b981" />, color: 'rgba(16,185,129,0.1)', textColor: '#10b981' };
  }
  if (name.startsWith('Relatório:') || name.startsWith('Relatório Personalizado:') || url.startsWith('payload:')) {
    return { label: 'Relatório', icon: <FileBarChart size={13} strokeWidth={2} color="#8b5cf6" />, color: 'rgba(139,92,246,0.1)', textColor: '#8b5cf6' };
  }
  if (name.startsWith('Cobrança:') || name.startsWith('Cobranca:') || mime === 'cobranca' || mime === 'cobrança' || url.startsWith('cobranca:') || name.startsWith('Fatura:')) {
    return { label: 'Cobrança', icon: <DollarSign size={13} strokeWidth={2.5} color="#059669" />, color: 'rgba(16,185,129,0.1)', textColor: '#059669' };
  }
  if (name.toLowerCase().endsWith('.pdf')) {
    return { label: 'PDF', icon: <FileText size={13} strokeWidth={2} color="#ef4444" />, color: 'rgba(239,68,68,0.1)', textColor: '#ef4444' };
  }
  const isImg = url.startsWith('data:image/') || mime.startsWith('image/') || name.toLowerCase().endsWith('.png') || name.toLowerCase().endsWith('.jpg') || name.toLowerCase().endsWith('.jpeg') || name.toLowerCase().endsWith('.webp') || name.toLowerCase().endsWith('.gif');
  if (isImg) {
    return { label: 'Imagem', icon: <ImageIcon size={13} strokeWidth={2} color="#10b981" />, color: 'rgba(16,185,129,0.1)', textColor: '#10b981' };
  }
  const isVid = mime.startsWith('video/') || url.includes('.mov') || url.includes('.mp4') || name.toLowerCase().endsWith('.mov') || name.toLowerCase().endsWith('.mp4');
  if (isVid) {
    return { label: 'Vídeo', icon: <Video size={13} strokeWidth={2} color="#f59e0b" />, color: 'rgba(245,158,11,0.1)', textColor: '#f59e0b' };
  }
  
  return { label: 'Anexo', icon: <Paperclip size={13} strokeWidth={2} color="#64748b" />, color: 'rgba(100,116,139,0.1)', textColor: '#64748b' };
};

function ColaboradorComunicadosContent() {
  const { currentUser } = useApp()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const { turmas = [] } = useData()
  const [showComposer, setShowComposer] = useState(false)
  const [isPreparingNovo, setIsPreparingNovo] = useState(false)
  const [destinatario, setDestinatario] = useState<any>(null) // Legacy

  // Modal Composer States
  const [editComId, setEditComId] = useState<string | null>(null)
  const [forwardComData, setForwardComData] = useState<any>(null)
  const [selectedDest, setSelectedDest] = useState<{id: string, name: string, type: 'turma' | 'funcionario' | 'aluno' | 'grupo'}[]>([])
  const [showDestModal, setShowDestModal] = useState(false)
  const [anexos, setAnexos] = useState<string[]>([])
  const [dataAgendamento, setDataAgendamento] = useState('')
      const [showEmojiPicker, setShowEmojiPicker] = useState(false)
      const EMOJIS = ['😊', '😂', '👍', '🙏', '😍', '👏', '😉', '✅', '❌', '❤️']
  
  const [showCobrancaModal, setShowCobrancaModal] = useState(false)
  const [cobrancaForm, setCobrancaForm] = useState({ motivo: '', valor: '', vencimento: '', tipo: 'pix' })
  const [appCharges, setAppCharges] = useLocalStorage<any[]>('edu-app-charges-v1', [])
  
  const [showFormsModal, setShowFormsModal] = useState(false)
  const [showRelsModal, setShowRelsModal] = useState(false)
  const [openedReportTaskStr, setOpenedReportTaskStr] = useState<string | null>(null)
  const [showNovoMenu, setShowNovoMenu] = useState(false)
  const novoMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!showNovoMenu) return
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (novoMenuRef.current && !novoMenuRef.current.contains(e.target as Node)) {
        setShowNovoMenu(false)
      }
    }
    const timer = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside)
      document.addEventListener('touchstart', handleClickOutside)
    }, 10)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('touchstart', handleClickOutside)
    }
  }, [showNovoMenu])


  const espelharColabId = searchParams?.get('espelhar_colaborador')
  const espelharPerfil = searchParams?.get('espelhar_perfil')
  const isMirroring = !!espelharColabId

  const [isClient, setIsClient] = useState(false)
  const [visibleCount, setVisibleCount] = useState(10)
  const [isFetchingMore, setIsFetchingMore] = useState(false)
  const [hasSettled, setHasSettled] = useState(false)

  useEffect(() => {
    setIsClient(true)
    const timer = setTimeout(() => {
      setHasSettled(true)
    }, 350)
    return () => clearTimeout(timer)
  }, [])

  const [alunos, , { loading: alunosLoading }] = useSupabaseArray<any>('alunos/lightweight?limit=2000', [], { enabled: hasSettled })
  const [colaboradores, , { loading: colabLoading }] = useSupabaseArray<any>('configuracoes/usuarios?type=colaboradores&limit=1000', [], { enabled: isMirroring || hasSettled })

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

  const userSlug = effectiveUser?.id || 'colaborador';
  const { adAlert, chatGroups, adConfig } = useAgendaDigital()
  const { forms, setSubmissions, setDisparos, submissions } = useFormularios()

  const candidateColabIds = useMemo(() => {
    const ids = new Set<string>();
    const addClean = (val: any) => {
      if (!val) return;
      const s = String(val).trim().toLowerCase();
      if (!s) return;
      ids.add(s);
      const clean = s.replace(/^f_?/, '');
      if (clean) {
        ids.add(clean);
        ids.add(`f_${clean}`);
      }
    };

    if (isMirroring) {
      addClean(espelharColabId);
      addClean(effectiveUser?.id);
      addClean((effectiveUser as any)?.auth_id);
      addClean((effectiveUser as any)?.uid_legacy);
      addClean(mirroredColab?.id);
      addClean(mirroredColab?.dados?.id);
      addClean(mirroredColab?.auth_id);
      addClean(mirroredColab?.dados?.auth_id);
      addClean(mirroredColab?.uid_legacy);
      addClean(mirroredColab?.dados?.uid_legacy);
      addClean(mirroredColab?.colaborador_id);
    } else {
      addClean(currentUser?.id);
      addClean((currentUser as any)?.uid_legacy);
      addClean((currentUser as any)?.auth_id);
      addClean((currentUser as any)?.colaborador_id);
      addClean((currentUser as any)?.dados?.auth_id);
      addClean((currentUser as any)?.dados?.uid_legacy);

      const effEmail = String(currentUser?.email || '').trim().toLowerCase();
      const colab = (colaboradores || []).find((c: any) => 
        (effEmail && c.email && String(c.email).toLowerCase() === effEmail) ||
        (currentUser?.id && String(c.id).toLowerCase() === String(currentUser.id).toLowerCase()) ||
        (currentUser?.id && String(c.auth_id).toLowerCase() === String(currentUser.id).toLowerCase())
      );
      if (colab) {
        addClean(colab.id);
        addClean(colab.auth_id);
        addClean(colab.dados?.auth_id);
        addClean(colab.uid_legacy);
        addClean(colab.dados?.uid_legacy);
      }
    }

    return Array.from(ids);
  }, [colaboradores, effectiveUser, currentUser, isMirroring, espelharColabId, mirroredColab]);

  const effectiveColabId = useMemo(() => {
    return candidateColabIds[0] || effectiveUser?.id;
  }, [candidateColabIds, effectiveUser]);

  const userGroups = useMemo(() => {
    if (candidateColabIds.length === 0) return [];
    return (chatGroups || []).filter((g: any) => {
      let colabs = g.colaboradoresIds;
      if (typeof colabs === 'string') {
        try { colabs = JSON.parse(colabs); } catch(e) { colabs = []; }
      }
      if (!Array.isArray(colabs)) colabs = [];
      return colabs.some((id: any) => candidateColabIds.includes(String(id).replace(/^f_?/, '').trim().toLowerCase()));
    });
  }, [chatGroups, candidateColabIds]);

  const isMasterAdmin = useMemo(() => {
    if (!effectiveUser?.id) return false;
    const perfisAdmin = ['Diretor Geral', 'Administrador', 'Admin', 'Coordenador', 'Coordenadora', 'Secretaria', 'Secretário', 'Auxiliar Administrativo', 'Diretor', 'Diretora']; 
    const cargosAdmin = ['Administrador Master', 'Diretor Geral', 'Coordenador', 'Coordenadora', 'Secretaria', 'Secretário', 'Auxiliar Administrativo', 'Diretor', 'Diretora']; 
    const perfilStr = effectiveUser?.perfil || ''; 
    const cargoStr = effectiveUser?.cargo || ''; 
    const isTeacher = cargoStr.toUpperCase().includes('PROFESSOR') || perfilStr.toUpperCase().includes('PROFESSOR');
    return !isTeacher && (effectiveUser.perfil === 'administrador' || effectiveUser.perfil === 'admin' || perfisAdmin.some(p => p.toLowerCase() === perfilStr.toLowerCase()) || cargosAdmin.some(c => c.toLowerCase() === cargoStr.toLowerCase()));
  }, [effectiveUser]);

  const isUserAdmin = useMemo(() => {
    const adminRoles = [
      'administrador master',
      'master',
      'administrador',
      'admin',
      'diretor geral',
      'diretora geral',
      'diretor',
      'diretora',
      'direcao',
      'diretoria'
    ];
    const check = (u: any) => {
      if (!u) return false;
      const p = String(u.perfil || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const c = String(u.cargo || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return adminRoles.some(r => p === r || c === r || p.includes('administrador') || c.includes('administrador master') || p.includes('diretor geral') || c.includes('diretor geral'));
    };
    return check(currentUser) || check(effectiveUser);
  }, [currentUser, effectiveUser]);

  const allUserIds = useMemo(() => {
    return [
      userSlug,
      effectiveUser?.id,
      (effectiveUser as any)?.auth_id,
      (effectiveUser as any)?.uid_legacy,
      currentUser?.id,
      (currentUser as any)?.auth_id,
      (currentUser as any)?.uid_legacy,
      espelharColabId
    ].filter(Boolean).map(id => String(id).replace(/^f_?/, '').trim().toLowerCase());
  }, [userSlug, effectiveUser, currentUser, espelharColabId]);

  const checkIsComunicadoAuthor = useCallback((comunicadoItem: any) => {
    if (!comunicadoItem) return false;
    const authorIdClean = String(comunicadoItem.autorId || comunicadoItem.dados?.autorId || comunicadoItem.dados?.autor_id || '').replace(/^f_?/, '').trim().toLowerCase();
    const authorNameClean = String(comunicadoItem.autor || comunicadoItem.dados?.autor || comunicadoItem.dados?.autorNome || '').trim().toLowerCase();
    const effNameClean = String(effectiveUser?.nome || '').trim().toLowerCase();
    const curNameClean = String(currentUser?.nome || '').trim().toLowerCase();

    return Boolean(
      (authorIdClean && candidateColabIds.includes(authorIdClean)) ||
      (authorIdClean && allUserIds.includes(authorIdClean)) ||
      (authorNameClean && effNameClean && (authorNameClean === effNameClean || effNameClean.includes(authorNameClean) || authorNameClean.includes(effNameClean))) ||
      (authorNameClean && curNameClean && (authorNameClean === curNameClean || curNameClean.includes(authorNameClean) || authorNameClean.includes(curNameClean)))
    );
  }, [candidateColabIds, allUserIds, effectiveUser?.nome, currentUser?.nome]);

  const canManageComunicadoComments = useCallback((comunicadoItem: any) => {
    if (!comunicadoItem) return false;
    const isAuthor = checkIsComunicadoAuthor(comunicadoItem);
    const visibilidade = adConfig?.permissoes?.visibilidadeComentariosComunicados || 'autor';
    if (visibilidade === 'autor') {
      return Boolean(isAuthor);
    }
    if (visibilidade === 'autor_admin') {
      return Boolean(isAuthor || (!isMirroring && isUserAdmin));
    }
    if (visibilidade === 'todos_marcados') {
      const markedIds = [
        ...(Array.isArray(comunicadoItem.colaboradoresIds) ? comunicadoItem.colaboradoresIds : []),
        ...(Array.isArray(comunicadoItem.funcionariosIds) ? comunicadoItem.funcionariosIds : []),
        ...(Array.isArray(comunicadoItem.dados?.colaboradoresIds) ? comunicadoItem.dados.colaboradoresIds : []),
        ...(Array.isArray(comunicadoItem.dados?.funcionariosIds) ? comunicadoItem.dados.funcionariosIds : []),
      ].map((id: any) => String(id || '').replace(/^f_?/, '').trim().toLowerCase()).filter(Boolean);
      const isMarked = markedIds.some((mId: string) => candidateColabIds.includes(mId) || allUserIds.includes(mId));
      return Boolean(isAuthor || (!isMirroring && isUserAdmin) || isMarked);
    }
    return Boolean(isAuthor);
  }, [checkIsComunicadoAuthor, adConfig?.permissoes?.visibilidadeComentariosComunicados, isMirroring, isUserAdmin, candidateColabIds, allUserIds]);

  const turmaOptions = useMemo(() => {
    if (!effectiveUser?.id) return [];
    if (isMasterAdmin) return turmas;
    
    const globalGroups = userGroups.filter((g: any) => g.isGlobalAccess === true || g.isGlobalAccess === 'true' || g.isGlobalAccess === 1);
    const hasGlobalWithoutYear = globalGroups.some((g: any) => {
      const a = g.ano !== undefined ? String(g.ano) : (g.anoLetivo || g.ano_letivo || g.dados?.anoLetivo || '');
      return a === '';
    });
    
    if (hasGlobalWithoutYear) return turmas;
    
    const globalYears = new Set(globalGroups.map((g: any) => {
      return g.ano !== undefined ? String(g.ano) : (g.anoLetivo || g.ano_letivo || g.dados?.anoLetivo || '');
    }).filter((a: string) => a !== ''));

    const accessibleTurmas = turmas.filter((t: any) => {
       const tAno = t.ano !== undefined ? String(t.ano) : (t.anoLetivo || t.ano_letivo || t.dados?.anoLetivo || '');
       if (globalYears.has(tAno)) return true;
       return userGroups.some((g: any) => String(g.syncId || g.id) === `sync-${t.id}` || String(g.nome).trim().toLowerCase() === String(t.nome).trim().toLowerCase())
    });
    return accessibleTurmas
  }, [turmas, userGroups, effectiveUser])

  const allowedTurmasIds = useMemo(() => {
    return isMasterAdmin ? undefined : turmaOptions.map(t => String(t.id))
  }, [isMasterAdmin, turmaOptions])

  const allowedGruposIds = useMemo(() => {
    const isSpecialAdmin = effectiveUser?.perfil === 'administrador' || 
      String(effectiveUser?.cargo || '').toLowerCase().includes('admin') || 
      String(effectiveUser?.cargo || '').toLowerCase().includes('diretor')
    return isSpecialAdmin ? undefined : userGroups.map(g => String(g.id))
  }, [effectiveUser, userGroups])

  const feedTurmaOptions = useMemo(() => {
    if (!effectiveUser?.id) return [];
    const perfisAdmin = ['Diretor Geral', 'Administrador', 'Admin']; 
    const cargosAdmin = ['Administrador Master', 'Diretor Geral']; 
    const perfilStr = effectiveUser?.perfil || ''; 
    const cargoStr = effectiveUser?.cargo || ''; 
    const isMaster = perfisAdmin.some(p => p.toLowerCase() === perfilStr.toLowerCase()) || cargosAdmin.some(c => c.toLowerCase() === cargoStr.toLowerCase());
    // Removido o retorno de todas as turmas para admins na visão de colaborador
    

    const globalGroups = userGroups.filter((g: any) => g.isGlobalAccess === true || g.isGlobalAccess === 'true' || g.isGlobalAccess === 1);
    const hasGlobalWithoutYear = globalGroups.some((g: any) => {
      const a = g.ano !== undefined ? String(g.ano) : (g.anoLetivo || g.ano_letivo || g.dados?.anoLetivo || '');
      return a === '';
    });
    
    if (hasGlobalWithoutYear) return turmas;
    let allowedTurmasIds: string[] = [];
    
    globalGroups.forEach((g: any) => {
      if (!g.ano && !g.anoLetivo) return; // global global
      const syncId = String(g.syncId || g.id).replace('sync-', '');
      allowedTurmasIds.push(syncId);
    });
    
    userGroups.forEach((g: any) => {
      let colabs = g.colaboradoresIds;
      if (typeof colabs === 'string') {
        try { colabs = JSON.parse(colabs); } catch(e) { colabs = []; }
      }
      if (!Array.isArray(colabs)) colabs = [];
      if (colabs.some((id: any) => candidateColabIds.includes(String(id).replace(/^f_?/, '').trim().toLowerCase()))) {
        const syncId = String(g.syncId || g.id).replace('sync-', '');
        allowedTurmasIds.push(syncId);
        if (g.turmaId) allowedTurmasIds.push(String(g.turmaId));
      }
    });

    return turmas.filter((t: any) => {
      const tid = String(t.id);
      return allowedTurmasIds.includes(tid) || userGroups.some((g: any) => String(g.nome).trim().toLowerCase() === String(t.nome).trim().toLowerCase());
    });
  }, [turmas, userGroups, effectiveUser, candidateColabIds])
  
  const { setComunicados, setComunicadosLocally, isDataLoading, chatGroupsLoading } = useAgendaDigital()
  
  const endpoint = espelharColabId 
    ? `/api/comunicados?colaborador_id=${encodeURIComponent(espelharColabId)}` 
    : '/api/comunicados'
  
  const { 
    data: comunicadosData, 
    isLoading: comunicadosLoadingLocal, 
    isPending: comunicadosPendingLocal,
    isFetching: comunicadosFetchingLocal, 
    refetch: refetchComunicados, 
    hasNextPage: hasNextPageComunicados, 
    fetchNextPage: fetchNextPageComunicados, 
    isFetchingNextPage: isFetchingNextPageComunicados 
  } = useQueryComunicados(endpoint, 20, { enabled: true })

  const comunicados = useMemo<any[]>(() => {
    if (Array.isArray(comunicadosData?.pages)) return comunicadosData.pages.flat()
    if (Array.isArray((comunicadosData as any)?.items)) return (comunicadosData as any).items
    return []
  }, [comunicadosData])
  const comunicadosLoading = !currentUser || comunicadosPendingLocal || comunicadosLoadingLocal || (comunicadosFetchingLocal && comunicados.length === 0)

  useEffect(() => {
    if (comunicados && comunicados.length > 0) {
      seedComunicadosRespostasCache(comunicados);
    }
  }, [comunicados]);

  const alunosAtivos = (alunos || []).filter((a: any) => a.status === 'matriculado' || a.status === 'ativo')

  const [isRefreshing, setIsRefreshing] = useState(false)

  const handleRefresh = useCallback(async () => {
    if (isRefreshing) return
    setIsRefreshing(true)
    try {
      await refetchComunicados()
    } finally {
      setTimeout(() => setIsRefreshing(false), 500)
    }
  }, [isRefreshing, refetchComunicados])

  useEffect(() => {
    window.addEventListener('ad:pull-to-refresh', handleRefresh)
    return () => window.removeEventListener('ad:pull-to-refresh', handleRefresh)
  }, [handleRefresh])

  // Escuta de eventos em tempo real com injeção otimista em 0ms e sincronização com debounce
  useEffect(() => {
    let syncTimer: ReturnType<typeof setTimeout> | null = null
    const triggerDebouncedSync = () => {
      if (syncTimer) clearTimeout(syncTimer)
      syncTimer = setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['agenda', 'comunicados'], refetchType: 'active' })
      }, 1000)
    }

    const handleInsert = (e: any) => {
      const payload = e.detail
      const rawItem = payload?.item || payload?.new || payload
      if (rawItem && rawItem.id) {
        const normalized = {
          ...rawItem,
          id: String(rawItem.id),
          titulo: rawItem.titulo || '',
          conteudo: rawItem.conteudo || rawItem.texto || '',
          autor: rawItem.autor || '',
          dataEnvio: rawItem.dataEnvio || rawItem.data || rawItem.created_at || new Date().toISOString(),
          status: rawItem.status || 'enviado',
          turmas: Array.isArray(rawItem.turmas) ? rawItem.turmas : [],
          alunosIds: Array.isArray(rawItem.alunosIds) ? rawItem.alunosIds : [],
          funcionariosIds: Array.isArray(rawItem.funcionariosIds) ? rawItem.funcionariosIds : [],
          anexos: Array.isArray(rawItem.anexos) ? rawItem.anexos : [],
          leituras: rawItem.leituras && typeof rawItem.leituras === 'object' ? rawItem.leituras : {},
          ciencias: rawItem.ciencias && typeof rawItem.ciencias === 'object' ? rawItem.ciencias : {},
          destino: rawItem.destino || 'todos'
        }
        setComunicadosLocally?.((prev: any) => {
          const list = Array.isArray(prev) ? prev : []
          if (list.some((c: any) => String(c.id) === String(normalized.id))) {
            return list.map((c: any) => String(c.id) === String(normalized.id) ? { ...c, ...normalized } : c)
          }
          return [normalized, ...list]
        })
      }
      triggerDebouncedSync()
    }

    const handleUpdate = (e: any) => {
      const payload = e.detail
      const rawItem = payload?.item || payload?.new || payload
      if (rawItem && rawItem.id) {
        setComunicadosLocally?.((prev: any) => {
          const list = Array.isArray(prev) ? prev : []
          return list.map((c: any) => {
            if (String(c.id) !== String(rawItem.id)) return c
            const merged = { ...c, ...rawItem }
            if (rawItem.dados && typeof rawItem.dados === 'object') {
              merged.dados = { ...(c?.dados || {}), ...rawItem.dados }
            }
            if (rawItem.dados?.autorizacao || rawItem.autorizacao) {
              merged.autorizacao = rawItem.dados?.autorizacao || rawItem.autorizacao
            }
            if (rawItem.dados?.enquete || rawItem.enquete) {
              merged.enquete = rawItem.dados?.enquete || rawItem.enquete
            }
            return merged
          })
        })
      }
      if (!payload?.source) {
        triggerDebouncedSync()
      }
    }

    const handleDelete = (e: any) => {
      const payload = e.detail
      const id = payload?.id || payload?.old?.id
      const ids = payload?.ids || (id ? [id] : [])
      if (ids.length > 0) {
        const idSet = new Set(ids.map(String))
        setComunicadosLocally?.((prev: any) => {
          const list = Array.isArray(prev) ? prev : []
          return list.filter((c: any) => !idSet.has(String(c.id)))
        })
      }
      triggerDebouncedSync()
    }

    window.addEventListener('ad:comunicados-insert', handleInsert)
    window.addEventListener('ad:comunicados-update', handleUpdate)
    window.addEventListener('ad:comunicados-delete', handleDelete)

    const handleVisibilityOrOnline = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        triggerDebouncedSync()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityOrOnline)
    window.addEventListener('online', handleVisibilityOrOnline)

    // Contingência leve a cada 60s apenas se a aba estiver visível e em primeiro plano
    const pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        triggerDebouncedSync()
      }
    }, 60000)

    return () => {
      if (syncTimer) clearTimeout(syncTimer)
      window.removeEventListener('ad:comunicados-insert', handleInsert)
      window.removeEventListener('ad:comunicados-update', handleUpdate)
      window.removeEventListener('ad:comunicados-delete', handleDelete)
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline)
      window.removeEventListener('online', handleVisibilityOrOnline)
      clearInterval(pollTimer)
    }
  }, [queryClient, setComunicadosLocally])

  const handleEnviar = (data: any, asRascunho = false) => {
    const { titulo, conteudo, anexos, dataAgendamento, cobranca, cobrancas, enquete, autorizacao } = data;
    const newTitulo = titulo || '';
    const newConteudo = conteudo || '';
    if (!newTitulo.trim()) {
      adAlert('Por favor, preencha o título do comunicado.', 'Atenção')
      return
    }
    
    if (selectedDest.length === 0 && !String(editComId || '').startsWith('AD-COM-REL-')) {
      adAlert('Por favor, selecione pelo menos um destinatário (Turma/Aluno) para o comunicado.', 'Atenção')
      return
    }

    if (isMirroring) {
      adAlert('Você está em modo de espelhamento e não pode enviar comunicados.', 'Ação não permitida')
      return
    }

    const grupoDest = selectedDest.filter(d => d.type === 'grupo');
    const extraFuncsFromGroups: string[] = [];
    const extraAlunosFromGroups: string[] = [];

    if (grupoDest.length > 0 && Array.isArray(chatGroups)) {
      grupoDest.forEach(gd => {
        const matched = chatGroups.find((g: any) => 
          String(g.id) === String(gd.id) || 
          String(g.nome).trim().toLowerCase() === String(gd.name).trim().toLowerCase()
        );
        if (matched) {
          let colabs = matched.colaboradoresIds;
          if (typeof colabs === 'string') {
            try { colabs = JSON.parse(colabs); } catch(e) { colabs = []; }
          }
          if (Array.isArray(colabs)) {
            colabs.forEach((cid: any) => {
              const clean = String(cid).replace(/^f_/, '').trim();
              if (clean && !extraFuncsFromGroups.includes(clean)) extraFuncsFromGroups.push(clean);
            });
          }
          let stus = matched.alunosIds;
          if (typeof stus === 'string') {
            try { stus = JSON.parse(stus); } catch(e) { stus = []; }
          }
          if (Array.isArray(stus)) {
            stus.forEach((aid: any) => {
              const clean = String(aid).replace(/^a_/, '').trim();
              if (clean && !extraAlunosFromGroups.includes(clean)) extraAlunosFromGroups.push(clean);
            });
          }
        }
      });
    }

    const directFuncs = selectedDest.filter(d => d.type === 'funcionario').map(d => String(d.id).replace(/^f_/, ''));
    const allResolvedFuncs = Array.from(new Set([...directFuncs, ...extraFuncsFromGroups]));

    const directAlunos = selectedDest.filter(d => d.type === 'aluno').map(d => String(d.id).replace(/^a_/, ''));
    const allResolvedAlunos = Array.from(new Set([...directAlunos, ...extraAlunosFromGroups]));

    if (editComId) {
      const existingCom = comunicados.find((c: any) => c.id === editComId);
      const isRelColab = String(editComId).startsWith('AD-COM-REL-COLAB-');
      const origAutor = existingCom?.autor || existingCom?.dados?.autor || effectiveUser?.nome || 'Usuário ERP';
      const origAutorCargo = existingCom?.autorCargo || existingCom?.dados?.autorCargo || effectiveUser?.cargo || effectiveUser?.perfil || 'Colaborador';
      const origAutorId = existingCom?.autorId || existingCom?.dados?.autorId || effectiveUser?.id || '';
      const origAutorFoto = existingCom?.autorFoto ?? existingCom?.dados?.autorFoto ?? effectiveUser?.foto ?? null;
      const updatedTurmas = selectedDest.filter(d => d.type === 'turma').map(d => d.name);
      const updatedGrupos = selectedDest.filter(d => d.type === 'grupo').map(d => d.name);
      const updatedCom = {
        titulo: newTitulo,
        conteudo: newConteudo,
        autor: origAutor,
        autorCargo: origAutorCargo,
        autorId: origAutorId,
        autorFoto: origAutorFoto,
        anexos: anexos,
        cobranca: cobranca || (cobrancas && cobrancas[0]) || null,
        cobrancas: cobrancas || (cobranca ? [cobranca] : []),
        enquete: enquete || null,
        autorizacao: autorizacao || null,
        dataAgendamento: dataAgendamento || null,
        status: asRascunho ? 'rascunho' : dataAgendamento ? 'agendado' : 'enviado',
        turmas: isRelColab && updatedTurmas.length === 0 ? (existingCom?.turmas || existingCom?.dados?.turmas || []) : updatedTurmas,
        alunosIds: isRelColab && allResolvedAlunos.length === 0 ? (existingCom?.alunosIds || existingCom?.dados?.alunosIds || []) : allResolvedAlunos,
        grupos: isRelColab && updatedGrupos.length === 0 ? (existingCom?.grupos || existingCom?.dados?.grupos || []) : updatedGrupos,
        funcionariosIds: isRelColab && allResolvedFuncs.length === 0 ? (existingCom?.funcionariosIds || existingCom?.dados?.funcionariosIds || []) : allResolvedFuncs,
        destino: isRelColab ? 'interno' : 'selecionados'
      };
      
      setComunicadosLocally?.((prev: any) => prev.map((c: any) => c.id === editComId ? { ...c, ...updatedCom } : c));
      
      // Update directly via API to avoid sending the whole array
      if (existingCom) {
        apiFetch('/api/comunicados', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: editComId, dados: { ...existingCom, ...updatedCom } })
        })
          .then(() => {
            queryClient.invalidateQueries({ queryKey: ['agenda', 'comunicados'], refetchType: 'active' });
          })
          .catch(err => console.error("Error updating comunicado:", err));
      }
    } else {
      const newCom: any = {
        id: `AD-COM-COLAB-${Date.now()}`,
        titulo: newTitulo,
        conteudo: newConteudo,
        tipo: ((cobrancas && cobrancas.length > 0) || cobranca ? 'cobrança' : autorizacao ? 'autorização' : enquete ? 'enquete' : 'texto'),
        autor: effectiveUser?.nome || 'Usuário ERP',
        autorCargo: effectiveUser?.cargo || effectiveUser?.perfil || 'Colaborador',
        autorId: effectiveUser?.id || '',
        autorFoto: effectiveUser?.foto || null,
        turmas: selectedDest.filter(d => d.type === 'turma').map(d => d.name),
        alunosIds: allResolvedAlunos,
        grupos: selectedDest.filter(d => d.type === 'grupo').map(d => d.name),
        funcionariosIds: allResolvedFuncs,
        destino: 'selecionados',
        prioridade: 'normal',
        fixado: false,
        exigeCiencia: false,
        permiteResposta: true,
        dataEnvio: new Date().toISOString(),
        dataAgendamento: dataAgendamento || null,
        anexos: anexos,
        cobranca: cobranca || (cobrancas && cobrancas[0]) || null,
        cobrancas: cobrancas || (cobranca ? [cobranca] : []),
        enquete: enquete || null,
        autorizacao: autorizacao || null,
        leituras: {},
        ciencias: {},
        status: asRascunho ? 'rascunho' : dataAgendamento ? 'agendado' : 'enviado'
      }
      // 1) Exibe imediatamente na lista (atualização otimista)
      setComunicadosLocally?.((prev: any) => [newCom, ...prev])
      
      // 2) Persiste no servidor e substitui o ID temporário pelo ID real do banco
      apiFetch('/api/comunicados', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newCom)
      })
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          const saved = await res.json().catch(() => null)
          if (saved && saved.id && saved.id !== newCom.id) {
            // Substitui a entrada otimista pelo dado real retornado pela API
            setComunicadosLocally?.((prev: any) =>
              prev.map((c: any) => (c.id === newCom.id ? { ...c, ...saved } : c))
            )
          }
        })
        .catch((err) => {
          console.error('Erro ao criar comunicado:', err)
          // Rollback: remove a entrada otimista se a API falhou
          setComunicadosLocally?.((prev: any) =>
            prev.filter((c: any) => c.id !== newCom.id)
          )
          adAlert('Não foi possível enviar o comunicado. Tente novamente.', 'Erro')
        })
      
      // Auto-register form dispatches if it contains forms
      if (!asRascunho) {
         const appendedForms = anexos.filter((a: any) => a.startsWith('Formulário: ')).map((a: any) => a.replace('Formulário: ', ''))
         if (appendedForms.length > 0) {
            const targets = alunosAtivos.filter((a: any) => {
               if (newCom.turmas.includes(a.turma)) return true;
               const aIdPlain = a.id.replace(/^_*(ALU)?/, '')
               return newCom.alunosIds.some((idRaw: any) => idRaw.replace(/^_*(ALU)?/, '') === aIdPlain)
            })

            const newDisparos: any[] = []
            appendedForms.forEach((formName: string) => {
               const f = forms.find(x => x.name === formName)
               if (f) {
                  targets.forEach((t: any) => {
                     newDisparos.push({
                        id: `D-AUTO-${Date.now()}-${t.id}`,
                        formId: f.id,
                        targetId: t.id,
                        targetName: t.nome,
                        status: 'pendente',
                        sentAt: new Date().toISOString()
                     })
                  })
               }
            })
            if (newDisparos.length > 0) {
               setDisparos(prev => [...prev, ...newDisparos])
            }
         }
      }
    }
    setShowComposer(false)
    
    
    
  }

  const isRecipientsDataLoading = Boolean(
    alunosLoading ||
    colabLoading ||
    !alunos ||
    alunos.length === 0 ||
    !colaboradores ||
    colaboradores.length === 0
  )

  const handleNovo = () => {
    setEditComId(null)
    setSelectedDest([])
    
    if (isRecipientsDataLoading) {
      setIsPreparingNovo(true)
    } else {
      setShowComposer(true)
    }
  }

  // Monitora o carregamento dos dados e avança para o editor assim que tudo estiver carregado
  useEffect(() => {
    if (!isPreparingNovo) return

    if (!isRecipientsDataLoading) {
      const timer = setTimeout(() => {
        setIsPreparingNovo(false)
        setShowComposer(true)
      }, 350)
      return () => clearTimeout(timer)
    }

    const failsafe = setTimeout(() => {
      setIsPreparingNovo(false)
      setShowComposer(true)
    }, 5000)
    return () => clearTimeout(failsafe)
  }, [isPreparingNovo, isRecipientsDataLoading])

  const handleEditComunicado = (c: any) => {
    setEditComId(c.id)
    setForwardComData(null)
    
    const dests: any[] = []
    const seenIds = new Set<string>()
    const pushUnique = (item: { type: 'turma' | 'funcionario' | 'aluno' | 'grupo', id: string, name: string }) => {
      if (!item.id || seenIds.has(item.id)) return
      seenIds.add(item.id)
      dests.push(item)
    }

    const turmasList = c.turmas || c.dados?.turmas || []
    const alunosList = c.alunosIds || c.dados?.alunosIds || []
    const gruposList = c.grupos || c.dados?.grupos || []
    const funcsList = c.funcionariosIds || c.dados?.funcionariosIds || []

    turmasList.forEach((t: string) => pushUnique({ type: 'turma', id: `t_${t}`, name: t }))
    alunosList.forEach((id: string) => {
       const cleanTarget = String(id).replace(/^a_/, '')
       const al = alunosAtivos.find((a: any) => {
         const cleanA = String(a.id).replace(/^a_/, '')
         return cleanA === cleanTarget || cleanA.replace(/^a_?/, '') === cleanTarget.replace(/^a_?/, '')
       })
       if (al) {
         const rawAlId = String(al.id).replace(/^a_/, '')
         pushUnique({ type: 'aluno', id: `a_${rawAlId}`, name: al.nome })
       }
    })
    gruposList.forEach((g: string) => pushUnique({ type: 'grupo', id: `g_${g}`, name: g }))
    funcsList.forEach((id: string) => {
       const cleanTarget = String(id).replace(/^f_/, '')
       const col = colaboradores.find((colItem: any) => {
         const cleanCol = String(colItem.id).replace(/^f_/, '')
         return cleanCol === cleanTarget || cleanCol.replace(/^f_?/, '') === cleanTarget.replace(/^f_?/, '')
       })
       if (col) {
         const rawColId = String(col.id).replace(/^f_/, '')
         pushUnique({ type: 'funcionario', id: `f_${rawColId}`, name: col.nome })
       }
    })
    setSelectedDest(dests)
    setShowComposer(true)
  }

  const handleForwardComunicado = (c: any) => {
    setEditComId(null)
    setForwardComData({
      titulo: c.titulo.startsWith('ENC:') ? c.titulo : `ENC: ${c.titulo}`,
      conteudo: c.conteudo,
      anexos: c.anexos || [],
      cobranca: null // Não copiamos cobrança
    })
    setSelectedDest([]) // Força a selecionar novos destinatários
    setShowComposer(true)
  }

  const [isDeletingComunicado, setIsDeletingComunicado] = useState(false);

  const handleDeleteComunicado = (cId: string) => {
    setComunicadoToDelete(cId);
  }

  const confirmDeleteComunicado = async () => {
    if (!comunicadoToDelete || isDeletingComunicado) return;
    const cId = comunicadoToDelete;
    setIsDeletingComunicado(true);

    try {
      const res = await fetch(`/api/comunicados?id=${cId}`, { method: 'DELETE' });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        setComunicadosLocally?.((prev: any) => prev.filter((c: any) => c.id !== cId));
        if (selectedComunicado?.id === cId) setSelectedComunicado(null);
        setComunicadoToDelete(null);

        queryClient.invalidateQueries({ queryKey: ['agenda', 'comunicados'] });
        queryClient.invalidateQueries({ queryKey: ['ocorrencias'] });
        queryClient.invalidateQueries({ queryKey: ['ocorrencias-colaborador'] });
        queryClient.invalidateQueries({ queryKey: ['ocorrencias-familia'] });
        window.dispatchEvent(new CustomEvent('ad:comunicados-delete', { 
          detail: { 
            id: cId, 
            ids: data.deletedIds || [cId],
            old: { id: cId } 
          } 
        }));

        if (cId.startsWith('AD-COM-REL-')) {
          adAlert('Relatório e relatórios individuais dos alunos excluídos com sucesso!', 'Sucesso');
        } else {
          adAlert('Comunicado excluído com sucesso!', 'Sucesso');
        }
      } else {
        const data = await res.json().catch(() => ({ error: 'Erro desconhecido' }));
        console.error("Erro ao deletar comunicado:", data.error);
        adAlert(`Erro ao excluir: ${data.error || 'Erro no servidor'}`, 'Erro');
      }
    } catch (e: any) {
      console.error("Erro na requisição DELETE comunicado:", e);
      adAlert(`Erro ao excluir: ${e.message}`, 'Erro');
    } finally {
      setIsDeletingComunicado(false);
    }
  }

  const [comunicadoToDelete, setComunicadoToDelete] = useState<string | null>(null)
  const [selectedComunicado, setSelectedComunicado] = useState<any>(null)
  const [viewingDestCom, setViewingDestCom] = useState<any>(null)
  const [viewingDestInitialFilter, setViewingDestInitialFilter] = useState<'todos' | 'liked'>('todos')
  const [openReminderOnView, setOpenReminderOnView] = useState(false)
  const [locallyReadIds, setLocallyReadIds] = useState<Set<string>>(() => new Set())
  const [searchTerm, setSearchTerm] = useState('')

  useEffect(() => {
    setVisibleCount(10)
  }, [searchTerm])

  const router = useRouter()
  const queryId = searchParams?.get('id')

  const markComunicadoAsReadColab = useCallback((comunicadoItem: any) => {
    if (!comunicadoItem || !comunicadoItem.id) return;
    const cId = String(comunicadoItem.id);

    setLocallyReadIds(prev => {
      if (prev.has(cId)) return prev;
      const next = new Set(prev);
      next.add(cId);
      return next;
    });

    const nowIso = new Date().toISOString();
    const updated = {
      ...comunicadoItem,
      leituras: {
        ...(comunicadoItem.leituras || {}),
        [userSlug]: nowIso,
        ...(effectiveUser?.id ? { [effectiveUser.id]: nowIso } : {})
      },
      conversas_info: {
        ...(comunicadoItem.conversas_info || {}),
        tem_conversas: Boolean(
          comunicadoItem.conversas_info?.tem_conversas ||
          (comunicadoItem.conversas_info?.total && comunicadoItem.conversas_info.total > 0) ||
          (Array.isArray(comunicadoItem.respostas) && comunicadoItem.respostas.length > 0) ||
          (getGlobalCachedMessages(comunicadoItem.id)?.length)
        ),
        has_unread: false,
        nao_lidas: 0
      },
      _has_unread_reply: false
    };

    setSelectedComunicado((curr: any) => {
      if (curr && String(curr.id) === cId) {
        return { 
          ...curr, 
          leituras: updated.leituras,
          conversas_info: updated.conversas_info,
          _has_unread_reply: false
        };
      }
      return curr;
    });

    const updateFn = (prev: any) => (prev || []).map((x: any) => String(x.id) === cId ? updated : x);
    if (setComunicadosLocally) {
      setComunicadosLocally(updateFn);
    } else if (setComunicados) {
      setComunicados(updateFn);
    }

    fetch('/api/agenda/notificacoes/marcar-lido', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tipo: 'comunicado',
        ids: [cId]
      })
    })
    .then(res => {
      if (res.ok) {
        window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'));
      }
    })
    .catch(err => console.error('Failed to mark comunicado as read:', err));
  }, [userSlug, effectiveUser?.id, setComunicadosLocally, setComunicados]);

  useEffect(() => {
    if (selectedComunicado?.id) {
      markComunicadoAsReadColab(selectedComunicado);
    }
  }, [selectedComunicado?.id, markComunicadoAsReadColab]);

  useEffect(() => {
    const handleConversasUpdated = (e: any) => {
      const detail = e.detail;
      if (!detail || !detail.comunicadoId) return;
      const cId = String(detail.comunicadoId);
      const updateFn = (prev: any) => (prev || []).map((x: any) => {
        if (String(x.id) === cId) {
          return {
            ...x,
            respostas: detail.messages || x.respostas,
            conversas_info: {
              ...(x.conversas_info || {}),
              tem_conversas: true,
              total: detail.total || (detail.messages ? detail.messages.length : 1),
            }
          };
        }
        return x;
      });
      if (setComunicadosLocally) setComunicadosLocally(updateFn);
      if (setComunicados) setComunicados(updateFn);
    };
    window.addEventListener('agenda-digital:conversas-updated', handleConversasUpdated);
    return () => window.removeEventListener('agenda-digital:conversas-updated', handleConversasUpdated);
  }, [setComunicadosLocally, setComunicados]);

  // Auto-open comunicado if queryId is present in URL or via custom event
  const lastAutoOpenedQueryIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (!queryId) {
      lastAutoOpenedQueryIdRef.current = null;
      return;
    }
    if (lastAutoOpenedQueryIdRef.current === queryId) return;

    const target = (comunicados || []).find((c: any) => String(c.id) === String(queryId));
    if (target) {
      setSelectedComunicado(target);
      lastAutoOpenedQueryIdRef.current = queryId;
      try {
        const urlParams = new URLSearchParams(window.location.search);
        urlParams.delete('id');
        const newUrl = window.location.pathname + (urlParams.toString() ? `?${urlParams.toString()}` : '');
        router.replace(newUrl, { scroll: false });
      } catch(e) {}
      return;
    }

    let isCancelled = false;
    apiFetch(`/api/comunicados?id=${encodeURIComponent(queryId)}`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (isCancelled || !data) return;
        const item = Array.isArray(data) ? data[0] : (data?.data?.[0] || data);
        if (item && (item.id || item.titulo)) {
          setSelectedComunicado(item);
          lastAutoOpenedQueryIdRef.current = queryId;
          try {
            const urlParams = new URLSearchParams(window.location.search);
            urlParams.delete('id');
            const newUrl = window.location.pathname + (urlParams.toString() ? `?${urlParams.toString()}` : '');
            router.replace(newUrl, { scroll: false });
          } catch(e) {}
        }
      })
      .catch(err => console.error("Error auto-opening single comunicado:", err));

    return () => {
      isCancelled = true;
    };
  }, [queryId, comunicados, router]);

  useEffect(() => {
    const handleOpenCustom = (e: any) => {
      const comId = e.detail?.id;
      if (!comId) return;
      const target = (comunicados || []).find((c: any) => String(c.id) === String(comId));
      if (target) {
        setSelectedComunicado(target);
      } else {
        apiFetch(`/api/comunicados?id=${encodeURIComponent(comId)}`)
          .then(res => (res.ok ? res.json() : null))
          .then(data => {
            if (!data) return;
            const item = Array.isArray(data) ? data[0] : (data?.data?.[0] || data);
            if (item && (item.id || item.titulo)) {
              setSelectedComunicado(item);
            }
          })
          .catch(console.error);
      }
    };
    window.addEventListener('ad:open-comunicado', handleOpenCustom);
    return () => window.removeEventListener('ad:open-comunicado', handleOpenCustom);
  }, [comunicados]);

  if (!effectiveUser) return null;

  
  const [openedFormStr, setOpenedFormStr] = useState<string | null>(null)
  const [openedReportPayloadStr, setOpenedReportPayloadStr] = useState<string | null>(null)
  const [openedReportEditMode, setOpenedReportEditMode] = useState(false)
  const [maximizedImageStr, setMaximizedImageStr] = useState<string | null>(null)
  const [maximizedVideoStr, setMaximizedVideoStr] = useState<string | null>(null)
  const [maximizedPdfStr, setMaximizedPdfStr] = useState<string | null>(null)
  const [formResp, setFormResp] = useState<Record<string, any>>({})

  const handleSaveIndividualReport = async (updatedAttachmentStr: string, updatedPayload: any, studentId: string) => {
    if (isMirroring) {
      adAlert('Você está em modo de espelhamento e não pode editar relatórios.', 'Ação não permitida');
      return;
    }
    if (!selectedComunicado?.id) return;

    try {
      const res = await apiFetch('/api/comunicados', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedComunicado.id,
          updatedStudentReport: {
            studentId,
            studentPayload: updatedPayload,
            updatedAnexoStr: updatedAttachmentStr
          }
        })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Falha ao atualizar o relatório individual.');
      }

      const updatedCom = await res.json();
      setOpenedReportPayloadStr(updatedAttachmentStr);
      setOpenedReportEditMode(false);

      setSelectedComunicado((prev: any) => {
        if (!prev) return prev;
        const newAnexos = updatedCom?.anexos || prev.anexos;
        return {
          ...prev,
          ...updatedCom,
          anexos: newAnexos,
          dados: {
            ...(prev.dados || {}),
            ...(updatedCom?.dados || {}),
            anexos: newAnexos
          }
        };
      });

      setComunicadosLocally?.((prev: any) =>
        (prev || []).map((c: any) => {
          if (String(c.id) !== String(selectedComunicado.id)) return c;
          const newAnexos = updatedCom?.anexos || c.anexos;
          return {
            ...c,
            ...updatedCom,
            anexos: newAnexos,
            dados: {
              ...(c.dados || {}),
              ...(updatedCom?.dados || {}),
              anexos: newAnexos
            }
          };
        })
      );

      queryClient.invalidateQueries({ queryKey: ['agenda', 'comunicados'], refetchType: 'active' });
      queryClient.invalidateQueries({ queryKey: ['ocorrencias'] });
      queryClient.invalidateQueries({ queryKey: ['ocorrencias-colaborador'] });
      queryClient.invalidateQueries({ queryKey: ['ocorrencias-familia'] });
      adAlert('Relatório individual atualizado com sucesso!', 'Sucesso');
    } catch (e: any) {
      console.error('Erro ao salvar relatório individual:', e);
      adAlert(e?.message || 'Erro ao atualizar o relatório individual.', 'Atenção');
      throw e;
    }
  }
  const openedFormObj: FormTemplate | undefined = forms.find(x => x.name === openedFormStr?.replace('Formulário: ', ''))

  const previousSubmission = openedFormObj 
    ? submissions.find(sub => sub.formId === openedFormObj.id && sub.studentName === userSlug)
    : null;
  const hasResponded = !!previousSubmission;

  
  const handleCiencia = async (comunicadoId: string) => {
    const nowIso = new Date().toISOString()
    const updateFn = (prev: any) => prev.map((c: any) => {
      if (c.id === comunicadoId) {
        const updated = { ...c, ciencias: { ...(c.ciencias || {}), [userSlug]: nowIso } }
        if (selectedComunicado && selectedComunicado.id === comunicadoId) {
          setSelectedComunicado(updated)
        }
        return updated
      }
      return c
    })
    
    if (setComunicadosLocally) {
      setComunicadosLocally(updateFn)
    } else {
      setComunicados(updateFn)
    }
    
    try {
      await fetch('/api/agenda/notificacoes/marcar-ciencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
           tipo: 'comunicado',
           id: comunicadoId,
           alunoId: userSlug
        })
      });
    } catch (e) { console.error('Failed to save ciencia', e) }
  }

  const handleDownload = (filename: string) => {
    try {
      const isImg = filename.toLowerCase().endsWith('.png') || filename.toLowerCase().endsWith('.jpg') || filename.toLowerCase().endsWith('.jpeg') || filename.toLowerCase().endsWith('.gif') || filename.toLowerCase().endsWith('.webp')
      let finalName = filename;
      
      const a = document.createElement('a')
      if (isImg) {
         // Red 1x1 PNG pixel to ensure it's not seen as generic transparent null data by previewers
         a.href = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
      } else {
         const content = `Arquivo simulado para o sistema EDU-IMPACTO.\nNome original do anexo: ${filename}`
         const blob = new Blob([content], { type: 'text/plain' })
         a.href = URL.createObjectURL(blob)
         if (!filename.includes('.txt')) finalName = filename + '.txt'
      }
      
      a.download = finalName
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    } catch {
       adAlert(`Falha ao baixar ${filename}`, 'Erro')
    }
  }

  const renderConteudo = (text: string) => {
    if (!text) return null;
    const lines = text.split('\n');
    return lines.map((line, i) => {
      const boldParts = line.split(/(\*\*.*?\*\*)/g);
      return (
        <span key={i}>
          {boldParts.map((part, j) => {
            if (part.startsWith('**') && part.endsWith('**')) return <strong key={j}>{part.slice(2, -2)}</strong>;
            if (part) {
              const italicParts = part.split(/(\*.*?\*)/g);
              return italicParts.map((ip, k) => {
                if (ip.startsWith('*') && ip.endsWith('*')) return <em key={`${j}-${k}`}>{ip.slice(1, -1)}</em>;
                const linkParts = ip.split(/(\[.*?\]\(.*?\))/g);
                return linkParts.map((lp, l) => {
                   if (lp.startsWith('[') && lp.endsWith(')')) {
                      const endBracket = lp.indexOf('](')
                      const textDesc = lp.slice(1, endBracket)
                      const url = lp.slice(endBracket + 2, -1)
                      return <a key={`${j}-${k}-${l}`} href={url} target="_blank" rel="noreferrer" style={{ color: '#3b82f6', textDecoration: 'underline' }} onClick={e => e.stopPropagation()}>{textDesc}</a>
                   }
                   return lp
                })
              });
            }
            return part;
          })}
          <br />
        </span>
      );
    });
  }

  const isMasterFeed = useMemo(() => {
    if (!effectiveUser?.id) return false;
    const perfilStr = String(effectiveUser?.perfil || '').toLowerCase();
    const cargoStr = String(effectiveUser?.cargo || '').toLowerCase();
    const isTeacher = cargoStr.includes('professor') || perfilStr.includes('professor');
    if (isTeacher) return false;
    
    return (
      perfilStr === 'administrador' ||
      perfilStr === 'admin' ||
      perfilStr.includes('diretor') ||
      perfilStr.includes('coordenad') ||
      perfilStr.includes('secretar') ||
      perfilStr.includes('auxiliar administrativo') ||
      cargoStr.includes('administrador') ||
      cargoStr.includes('admin') ||
      cargoStr.includes('diretor') ||
      cargoStr.includes('coordenad') ||
      cargoStr.includes('secretar') ||
      cargoStr.includes('auxiliar administrativo')
    );
  }, [effectiveUser]);
  const myTurmaNamesFeed = useMemo(() => feedTurmaOptions.map((t: any) => t.nome), [feedTurmaOptions])
  const myGroupsFeed = useMemo(() => (chatGroups || []).filter((g: any) => {
    let colabs = g.colaboradoresIds;
    if (typeof colabs === 'string') {
      try { colabs = JSON.parse(colabs); } catch(e) { colabs = []; }
    }
    if (!Array.isArray(colabs)) colabs = [];
    return colabs.some((id: any) => candidateColabIds.includes(String(id).replace(/^f_?/, '').trim().toLowerCase()));
  }).map((g: any) => g.nome), [chatGroups, candidateColabIds])

  const filterAndSortComunicados = useCallback((rawList: any[]) => {
    const seenIds = new Set<string>()
    const uniqueComunicados = (rawList || []).filter((c: any) => {
      if (!c.id || seenIds.has(c.id)) return false
      seenIds.add(c.id)
      return true
    })

    return uniqueComunicados.filter((c: any) => {
      if (c.id?.startsWith('AD-COM-REL-STU')) return false;
      const authorIdClean = String(c.autorId || c.dados?.autorId || '').replace(/^f_?/, '').trim().toLowerCase();
      const authorNameClean = String(c.autor || c.dados?.autor || '').trim().toLowerCase();
      const effNameClean = String(effectiveUser?.nome || '').trim().toLowerCase();
      const isAuthor = 
        (authorIdClean && candidateColabIds.includes(authorIdClean)) ||
        (authorNameClean && effNameClean && (authorNameClean === effNameClean || effNameClean.includes(authorNameClean) || authorNameClean.includes(effNameClean)));
      if ((c.status === 'rascunho' || c.status === 'agendado') && !isAuthor) return false;
      const isTodos = c.destino === 'todos';
      
      const targetFuncs = c.funcionariosIds || (c.dados?.funcionariosIds) || [];
      const targetGrupos = c.grupos || (c.dados?.grupos) || [];
      const targetTurmas = c.turmas || (c.dados?.turmas) || [];
      
      const inFuncs = targetFuncs.some((id: any) => candidateColabIds.includes(String(id).replace(/^f_?/, '').trim().toLowerCase()));
      const inGrupos = targetGrupos.some((g: string) => {
        const gClean = String(g).toLowerCase().trim();
        return myGroupsFeed.some((m: string) => {
          const mClean = String(m).toLowerCase().trim();
          return mClean === gClean || mClean.includes(gClean) || gClean.includes(mClean);
        });
      });
      const inTurmas = targetTurmas.some((t: string) => {
        const tClean = String(t).toLowerCase().trim();
        return myTurmaNamesFeed.some((m: string) => String(m).toLowerCase().trim() === tClean) ||
               myGroupsFeed.some((m: string) => String(m).toLowerCase().trim() === tClean);
      });
      
      if (!isAuthor && !isTodos && !inFuncs && !inGrupos && !inTurmas && !isMasterFeed) {
        return false;
      }
      if (!searchTerm) return true;
      const term = searchTerm.toLowerCase();
      const titulo = c.titulo?.toLowerCase() || '';
      const remetente = c.remetente?.toLowerCase() || '';
      const conteudo = c.conteudo?.toLowerCase() || '';
      return titulo.includes(term) || remetente.includes(term) || conteudo.includes(term);
    }).sort((a: any, b: any) => {
      const dateA = new Date(a.dataEnvio || a.data || a.created_at || 0).getTime();
      const dateB = new Date(b.dataEnvio || b.data || b.created_at || 0).getTime();
      return dateB - dateA;
    });
  }, [effectiveUser, candidateColabIds, myGroupsFeed, myTurmaNamesFeed, isMasterFeed, searchTerm])

  const filteredComunicados = useMemo(() => {
    return filterAndSortComunicados(comunicados);
  }, [comunicados, filterAndSortComunicados]);

  const paginatedComunicados = useMemo(() => {
    return filteredComunicados.slice(0, visibleCount);
  }, [filteredComunicados, visibleCount]);

  const hasMoreToDisplay = filteredComunicados.length > visibleCount || Boolean(hasNextPageComunicados);

  const isFeedLoading = 
    !hasSettled ||
    !effectiveUser ||
    isDataLoading ||
    !!comunicadosLoading ||
    !!colabLoading ||
    !!chatGroupsLoading;

  const handleLoadMore = useCallback(async () => {
    if (isFetchingMore || isFetchingNextPageComunicados) return;
    setIsFetchingMore(true);
    try {
      const targetCount = visibleCount + 10;
      
      // 1. Se já temos itens suficientes em memória, apenas expande a visualização sem requisição extra
      if (filteredComunicados.length >= targetCount) {
        setVisibleCount(targetCount);
        return;
      }

      // 2. Se precisamos de mais dados da API e há mais páginas:
      if (hasNextPageComunicados && fetchNextPageComunicados) {
        let currentPages = comunicadosData?.pages || [];
        let attempts = 0;
        const maxAttempts = 3;

        while (attempts < maxAttempts && Boolean(hasNextPageComunicados)) {
          attempts++;
          const prevPagesCount = currentPages.length;
          const res: any = await fetchNextPageComunicados();
          if (!res || !res.data) break;

          currentPages = res.data.pages || [];
          if (currentPages.length <= prevPagesCount) break;

          const nextFiltered = filterAndSortComunicados(currentPages.flat());
          if (nextFiltered.length >= targetCount || !res.hasNextPage) {
            break;
          }
        }
      }

      setVisibleCount(targetCount);
    } catch (e) {
      console.error('Erro ao carregar mais comunicados:', e);
    } finally {
      setIsFetchingMore(false);
    }
  }, [isFetchingMore, isFetchingNextPageComunicados, visibleCount, filteredComunicados.length, comunicadosData?.pages, hasNextPageComunicados, fetchNextPageComunicados, filterAndSortComunicados]);

  return (
    <>
      <div className="ad-mobile-only" style={{ marginBottom: 10, width: '100%' }}>
        <div className="ad-com-search" style={{ position: 'relative', display: 'flex', alignItems: 'center', width: '100%' }}>
          <div style={{
            position: 'absolute',
            left: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            zIndex: 3
          }}>
            <Search size={18} style={{ color: '#6366f1', filter: 'drop-shadow(0 2px 4px rgba(99, 102, 241, 0.25))' }} />
          </div>
          <input 
            className="ad-search-input-ultra" 
            placeholder="Buscar comunicados..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Limpar busca"
              style={{
                position: 'absolute',
                right: 14,
                width: 26,
                height: 26,
                borderRadius: '50%',
                border: 'none',
                background: 'rgba(99, 102, 241, 0.1)',
                color: '#6366f1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                zIndex: 3,
                transition: 'all 0.2s'
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>
    <div className="ad-comunicados-wrapper" style={{ position: 'relative', minHeight: '85vh', padding: '32px', margin: '-32px', borderRadius: '32px', overflow: 'hidden', background: 'transparent' }}>
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes pulseGlow {
          0%, 100% {
            transform: scale(1);
            box-shadow: 0 0 0 3px rgba(0, 210, 255, 0.15), 0 0 10px rgba(0, 210, 255, 0.5), 0 0 5px rgba(255, 0, 128, 0.4);
          }
          50% {
            transform: scale(1.1);
            box-shadow: 0 0 0 6px rgba(0, 210, 255, 0.3), 0 0 20px rgba(0, 210, 255, 0.8), 0 0 12px rgba(255, 0, 128, 0.7);
          }
        }
        @keyframes pulseGlowRead {
          0%, 100% {
            transform: scale(1);
            box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.1), 0 0 6px rgba(99, 102, 241, 0.2);
          }
          50% {
            transform: scale(1.05);
            box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.2), 0 0 10px rgba(99, 102, 241, 0.4);
          }
        }
        @keyframes neonLaserFlow {
          0% {
            background-position: 0% 0%;
            box-shadow: 0 0 6px rgba(0, 210, 255, 0.5), 0 0 12px rgba(255, 0, 128, 0.3);
          }
          50% {
            background-position: 0% 100%;
            box-shadow: 0 0 14px rgba(0, 210, 255, 0.8), 0 0 24px rgba(255, 0, 128, 0.6);
          }
          100% {
            background-position: 0% 0%;
            box-shadow: 0 0 6px rgba(0, 210, 255, 0.5), 0 0 12px rgba(255, 0, 128, 0.3);
          }
        }
        @keyframes neonLaserFlowRead {
          0% {
            background-position: 0% 0%;
            box-shadow: 0 0 4px rgba(99, 102, 241, 0.2);
          }
          50% {
            background-position: 0% 100%;
            box-shadow: 0 0 8px rgba(99, 102, 241, 0.4), 0 0 12px rgba(168, 85, 247, 0.2);
          }
          100% {
            background-position: 0% 0%;
            box-shadow: 0 0 4px rgba(99, 102, 241, 0.2);
          }
        }
        @keyframes floatBg {
          0% { transform: translateY(0px) rotate(0deg) scale(1); }
          50% { transform: translateY(-15px) rotate(6deg) scale(1.08); }
          100% { transform: translateY(0px) rotate(0deg) scale(1); }
        }
        @keyframes pulseGlowAmbient {
          0%, 100% { opacity: 0.3; transform: scale(1) translate(0px, 0px); }
          50% { opacity: 0.55; transform: scale(1.2) translate(-30px, 30px); }
        }
        @keyframes pulseGlowAmbientTwo {
          0%, 100% { opacity: 0.3; transform: scale(1) translate(0, 0); }
          50% { opacity: 0.45; transform: scale(1.15) translate(30px, -30px); }
        }
        .ad-search-input-ultra {
          width: 100% !important;
          height: 34px !important;
          min-height: 34px !important;
          padding-left: 36px !important;
          padding-right: 32px !important;
          border-radius: 9999px !important;
          border: 1.5px solid rgba(203, 213, 225, 0.8) !important;
          background: rgba(255, 255, 255, 0.85) !important;
          backdrop-filter: blur(12px) !important;
          box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.04) !important;
          font-size: 13px !important;
          font-weight: 500 !important;
          color: #0f172a !important;
          letter-spacing: -0.01em !important;
          outline: none !important;
          transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1) !important;
          box-sizing: border-box !important;
        }
        .ad-search-input-ultra::placeholder {
          color: #94a3b8 !important;
          font-weight: 400 !important;
          font-size: 12.5px !important;
        }
        .ad-search-input-ultra:focus {
          background: #ffffff !important;
          border-color: #6366f1 !important;
          box-shadow: 0 4px 14px -2px rgba(99, 102, 241, 0.18), 0 0 0 2.5px rgba(99, 102, 241, 0.12) !important;
        }
        .badge-status {
          font-size: 7.5px !important;
          padding: 2px 6px !important;
          line-height: 1.15 !important;
          white-space: nowrap !important;
          flex-shrink: 0 !important;
        }
        .ad-com-author {
          font-size: 11px !important;
        }
        .ad-page-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          background: linear-gradient(135deg, rgba(255, 255, 255, 0.88) 0%, rgba(245, 247, 255, 0.72) 100%) !important;
          backdrop-filter: blur(20px) !important;
          -webkit-backdrop-filter: blur(20px) !important;
          border: 1.5px solid rgba(255, 255, 255, 0.95) !important;
          box-shadow: 0 16px 36px -10px rgba(99, 102, 241, 0.14), 0 4px 12px rgba(0, 0, 0, 0.02), inset 0 1.5px 0 #ffffff !important;
          border-radius: 24px !important;
          padding: 14px 20px !important;
          margin-bottom: 24px !important;
          gap: 16px !important;
          position: relative !important;
          z-index: 50 !important;
          box-sizing: border-box !important;
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1) !important;
        }

        .ad-com-header-icon-box {
          width: 42px !important;
          height: 42px !important;
          border-radius: 14px !important;
          background: linear-gradient(135deg, #ffffff 0%, #e0e7ff 100%) !important;
          border: 1.5px solid rgba(255, 255, 255, 1) !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          box-shadow: 0 6px 16px rgba(99, 102, 241, 0.16) !important;
          color: #4f46e5 !important;
          flex-shrink: 0 !important;
          transition: transform 0.25s ease !important;
        }
        .ad-com-header-icon-box:hover {
          transform: scale(1.06) !important;
        }

        .ad-com-header-title {
          font-size: 24px !important;
          font-weight: 900 !important;
          font-family: 'Outfit', sans-serif !important;
          margin: 0 !important;
          line-height: 1.15 !important;
          letter-spacing: -0.02em !important;
          background: linear-gradient(135deg, #0f172a 40%, #4f46e5 100%) !important;
          -webkit-background-clip: text !important;
          -webkit-text-fill-color: transparent !important;
        }

        .ad-com-filter-btn {
          height: 32px !important;
          min-height: 32px !important;
          border-radius: 9999px !important;
          border: 1.5px solid rgba(224, 231, 255, 0.9) !important;
          background: rgba(255, 255, 255, 0.8) !important;
          box-shadow: 0 2px 8px rgba(99, 102, 241, 0.06) !important;
          display: flex !important;
          align-items: center !important;
          gap: 6px !important;
          padding: 0 14px !important;
          font-size: 12px !important;
          font-weight: 600 !important;
          color: #475569 !important;
          cursor: pointer !important;
          transition: all 0.2s !important;
        }
        .ad-com-filter-btn:hover {
          background: #ffffff !important;
          color: #1e293b !important;
          border-color: #6366f1 !important;
          transform: translateY(-1px) !important;
        }

        .ad-com-btn-refresh {
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          width: 32px !important;
          height: 32px !important;
          min-width: 32px !important;
          min-height: 32px !important;
          border-radius: 50% !important;
          padding: 0 !important;
          background: rgba(255, 255, 255, 0.75) !important;
          color: #64748b !important;
          border: 1px solid rgba(226, 232, 240, 0.9) !important;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03) !important;
          cursor: pointer !important;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;
          backdrop-filter: blur(8px) !important;
          -webkit-backdrop-filter: blur(8px) !important;
          flex-shrink: 0 !important;
        }
        .ad-com-btn-refresh:hover:not(:disabled) {
          background: #ffffff !important;
          color: #4f46e5 !important;
          border-color: #cbd5e1 !important;
          transform: translateY(-1px) scale(1.05) !important;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.06) !important;
        }
        .ad-com-btn-refresh:active:not(:disabled) {
          transform: scale(0.95) !important;
        }
        .ad-com-btn-refresh:disabled {
          opacity: 0.6 !important;
          cursor: not-allowed !important;
        }
        .ad-com-btn-refresh.is-loading {
          color: #4f46e5 !important;
          border-color: rgba(99, 102, 241, 0.3) !important;
        }
        @keyframes adSpin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .ad-spin-icon {
          animation: adSpin 0.75s linear infinite !important;
        }

        .ad-com-btn-novo {
          display: flex !important;
          align-items: center !important;
          gap: 6px !important;
          height: 32px !important;
          min-height: 32px !important;
          border-radius: 999px !important;
          padding: 0 14px !important;
          font-size: 12px !important;
          font-weight: 700 !important;
          letter-spacing: 0.02em !important;
          background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%) !important;
          color: #ffffff !important;
          border: none !important;
          box-shadow: 0 4px 14px rgba(79, 70, 229, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.35) !important;
          cursor: pointer !important;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;
          white-space: nowrap !important;
        }
        .ad-com-btn-novo:hover {
          transform: translateY(-1px) scale(1.02) !important;
          box-shadow: 0 6px 18px rgba(79, 70, 229, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.4) !important;
        }
        .ad-com-btn-novo:active {
          transform: scale(0.97) !important;
        }

        .ad-feed-card {
          backdrop-filter: blur(16px) !important;
          -webkit-backdrop-filter: blur(16px) !important;
          transition: all 0.35s cubic-bezier(0.16, 1, 0.3, 1) !important;
        }
        .ad-feed-card:hover {
          transform: translateY(-2px) !important;
          box-shadow: 0 16px 36px -6px rgba(99, 102, 241, 0.14), inset 0 1px 1px #ffffff !important;
        }

        .ad-mobile-only { display: none !important; }
        .ad-desktop-only { display: block !important; }
        @media (max-width: 768px) {
          .ad-mobile-only { display: block !important; }
          .ad-desktop-only { display: none !important; }
        }
        @media (max-width: 768px) {
          .ad-comunicados-wrapper {
            padding: 0 !important;
            margin: 0 !important;
            border-radius: 16px !important;
            width: 100% !important;
            box-sizing: border-box !important;
          }
          .ad-comunicados-wrapper .ad-page-header { 
            margin-top: 0 !important; 
            margin-bottom: 16px !important; 
            align-items: center !important; 
            flex-direction: row !important; 
            width: 100% !important;
            justify-content: space-between !important;
            border-radius: 18px !important;
            padding: 10px 14px !important;
            gap: 10px !important;
            position: relative !important;
            z-index: 50 !important;
          }
          .ad-page-header > div:first-child {
            order: 1 !important;
            display: flex !important;
            justify-content: flex-start !important;
          }
          .ad-page-header > div:last-child {
            order: 2 !important;
          }
          .ad-com-filter-btn { display: none !important; }
          .ad-com-actions { 
            width: auto !important; 
            flex-direction: row !important; 
            align-items: center !important; 
            justify-content: flex-end !important;
            gap: 8px !important; 
            margin-top: 0 !important; 
          }
          .ad-com-actions > button {
            align-self: center !important;
          }
          .ad-com-search {
            width: 100% !important;
          }
          .ad-com-search input,
          .ad-search-input-ultra {
            padding-left: 48px !important;
          }
          .ad-com-search svg {
            width: 18px !important;
            height: 18px !important;
            color: #6366f1 !important;
          }
          .ad-com-header-icon-box {
            display: flex !important;
            width: 36px !important;
            height: 36px !important;
            border-radius: 11px !important;
          }
          .ad-com-header-icon-box svg {
            width: 17px !important;
            height: 17px !important;
          }
          .ad-com-header-title {
            font-size: 19px !important;
            font-weight: 800 !important;
          }
          .ad-com-btn-refresh {
            width: 30px !important;
            height: 30px !important;
            min-width: 30px !important;
            min-height: 30px !important;
            padding: 0 !important;
          }
          .ad-com-btn-novo {
            height: 30px !important;
            min-height: 30px !important;
            padding: 0 12px !important;
            font-size: 11.5px !important;
          }
          
          .ad-com-timeline-node { width: 36px !important; margin-right: 8px !important; }
          .ad-com-date-box { width: 36px !important; padding-right: 8px !important; }
          .ad-com-date-box > div:nth-child(1) { font-size: 14px !important; }
          .ad-com-date-box > div:nth-child(2) { font-size: 7px !important; }
          .ad-com-date-box > div:nth-child(3) { font-size: 8px !important; }
          
          .ad-com-timeline-line { left: 32px !important; }
          .ad-com-timeline-dot { right: -4px !important; width: 8px !important; height: 8px !important; top: 28px !important; border-width: 2px !important; }
          
          .ad-feed-card { padding: 12px 12px !important; gap: 8px !important; }
          .ad-com-card-title { font-size: 14px !important; }
          .ad-com-author { font-size: 11px !important; }
          
          /* Badges smaller */
          .badge-status {
            font-size: 7.5px !important;
            padding: 2px 5.5px !important;
            line-height: 1.15 !important;
            white-space: nowrap !important;
            flex-shrink: 0 !important;
          }
        }
      `}} />

      {/* Floating Animated Nebula Glows */}
      <div style={{
        position: 'absolute',
        top: '5%',
        left: '10%',
        width: 380,
        height: 380,
        background: 'radial-gradient(circle, rgba(0, 210, 255, 0.25) 0%, transparent 70%)',
        filter: 'blur(60px)',
        animation: 'pulseGlowAmbient 10s ease-in-out infinite',
        pointerEvents: 'none',
        zIndex: 0
      }} />
      <div style={{
        position: 'absolute',
        bottom: '10%',
        right: '5%',
        width: 450,
        height: 450,
        background: 'radial-gradient(circle, rgba(255, 0, 128, 0.18) 0%, transparent 70%)',
        filter: 'blur(70px)',
        animation: 'pulseGlowAmbientTwo 14s ease-in-out infinite',
        pointerEvents: 'none',
        zIndex: 0
      }} />



      <div style={{ position: 'relative', zIndex: showNovoMenu ? 9999 : 1 }}>

        <div className="ad-page-header" style={{ position: 'relative', zIndex: showNovoMenu ? 9999 : 50 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="ad-com-header-icon-box">
              <Bell size={20} strokeWidth={2.2} />
            </div>
            <div>
              <h2 className="ad-com-header-title">Comunicados</h2>
            </div>
          </div>
          
          <div className="ad-com-actions" style={{ display: 'flex', alignItems: 'center', gap: 10, position: 'relative', zIndex: showNovoMenu ? 10000 : 2 }}>
            <div className="ad-com-search ad-desktop-only" style={{ position: 'relative', display: 'flex', alignItems: 'center', width: 230 }}>
              <div style={{
                position: 'absolute',
                left: 12,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
                zIndex: 3
              }}>
                <Search size={15} style={{ color: '#6366f1' }} />
              </div>
              <input 
                className="ad-search-input-ultra" 
                placeholder="Buscar comunicados..." 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Limpar busca"
                  style={{
                    position: 'absolute',
                    right: 8,
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    border: 'none',
                    background: 'rgba(99, 102, 241, 0.1)',
                    color: '#6366f1',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    zIndex: 3,
                    transition: 'all 0.2s'
                  }}
                >
                  <X size={11} />
                </button>
              )}
            </div>
            <button className="ad-com-filter-btn" type="button">
              <Filter size={14} /> Filtros
            </button>
            {!isMirroring && (
              <div ref={novoMenuRef} style={{ position: 'relative', zIndex: showNovoMenu ? 10001 : 2 }}>
                <button 
                  className="ad-com-btn-novo" 
                  onClick={() => setShowNovoMenu(prev => !prev)} 
                  type="button"
                  aria-expanded={showNovoMenu}
                  aria-haspopup="true"
                >
                  <Plus size={14} strokeWidth={2.5} style={{ transform: showNovoMenu ? 'rotate(45deg)' : 'none', transition: 'transform 0.2s ease' }} />
                  <span>Novo</span>
                  <ChevronDown size={12} strokeWidth={2.5} style={{ transform: showNovoMenu ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease', marginLeft: -2 }} />
                </button>

                <AnimatePresence>
                  {showNovoMenu && (
                    <motion.div
                      initial={{ opacity: 0, y: -6, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.95 }}
                      transition={{ duration: 0.15, ease: 'easeOut' }}
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 8px)',
                        right: 0,
                        width: 184,
                        background: '#FFFFFF',
                        borderRadius: 14,
                        padding: 5,
                        boxShadow: '0 20px 45px -10px rgba(15, 23, 42, 0.28), 0 0 0 1px rgba(226, 232, 240, 0.95)',
                        zIndex: 10002,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2
                      }}
                    >
                      {/* OPÇÃO 1: NOVO COMUNICADO */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setShowNovoMenu(false);
                          handleNovo();
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 10px',
                          borderRadius: 10,
                          border: 'none',
                          background: 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          width: '100%',
                          transition: 'background 0.15s ease'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#F8FAFC'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                      >
                        <div style={{
                          width: 28,
                          height: 28,
                          borderRadius: 8,
                          background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.12) 0%, rgba(139, 92, 246, 0.14) 100%)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#6366F1',
                          flexShrink: 0
                        }}>
                          <Send size={14} />
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap' }}>Novo Comunicado</span>
                      </button>

                      <div style={{ height: 1, background: '#F1F5F9', margin: '1px 6px' }} />

                      {/* OPÇÃO 2: NOVO RELATÓRIO */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setShowNovoMenu(false);
                          setShowRelsModal(true);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 10px',
                          borderRadius: 10,
                          border: 'none',
                          background: 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          width: '100%',
                          transition: 'background 0.15s ease'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#F8FAFC'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                      >
                        <div style={{
                          width: 28,
                          height: 28,
                          borderRadius: 8,
                          background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.12) 0%, rgba(2, 132, 199, 0.14) 100%)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#0284C7',
                          flexShrink: 0
                        }}>
                          <FileBarChart size={14} />
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap' }}>Novo Relatório</span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>



      <div className="ad-feed-list" style={{ display: 'flex', flexDirection: 'column' }}>
        <AnimatePresence mode="wait">
        {(() => {
          if ((isFeedLoading && filteredComunicados.length === 0) || !effectiveUser) {
            return (
              <motion.div
                key="feed-skeleton-loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25 }}
                style={{ width: '100%' }}
              >
                <ComunicadoSkeleton count={10} />
              </motion.div>
            );
          }
          
          if (paginatedComunicados.length === 0) {
            return (
              <motion.div
                key="feed-empty-state"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                style={{ width: '100%' }}
              >
                <EmptyStateCard 
                  title={searchTerm ? "Nenhum resultado encontrado" : "Nenhum comunicado"}
                  description={searchTerm ? "Nenhum comunicado corresponde à sua busca." : "Você está em dia com as comunicações pedagógicas e avisos gerais."}
                  icon={<Bell size={48} style={{ opacity: 0.2 }} />}
                />
              </motion.div>
            );
          }
          
          return (
            <motion.div
              key="feed-loaded-content"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.3 }}
              style={{ width: '100%', display: 'flex', flexDirection: 'column' }}
            >
              {paginatedComunicados.map((c: any, index: number) => {
                const rawDate = c.dataEnvio || (c as any).data || (c as any).created_at || new Date().toISOString();
            let parsedDate = new Date();
            try {
              const d = new Date(rawDate);
              if (!isNaN(d.getTime())) parsedDate = d;
            } catch(e) {}
            
            const day = parsedDate.toLocaleDateString('pt-BR', { day: '2-digit' });
            const month = parsedDate.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '').toUpperCase();
            const time = parsedDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            
            const isCardAuthor = checkIsComunicadoAuthor(c);
            const isCardAdminOrAuthor = canManageComunicadoComments(c);

            const userCleanSlug = String(userSlug || '').trim().toLowerCase();
            const userCandidateIdSet = new Set([userCleanSlug, ...allUserIds]);
            const userMessages = (c.respostas || []).filter((r: any) => 
              userCandidateIdSet.has(String(r.remetente_id || '').replace(/^f_?/, '').trim().toLowerCase())
            );

            const hasConversas = isCardAdminOrAuthor 
              ? Boolean(
                  c.conversas_info?.tem_conversas || 
                  (c.conversas_info?.total && c.conversas_info.total > 0) ||
                  (Array.isArray(c.respostas) && c.respostas.length > 0) ||
                  (getGlobalCachedMessages(c.id)?.length)
                )
              : Boolean(
                  (userMessages.length > 0) ||
                  (c.conversas_info?.tem_conversas && (c.conversas_info?.total && c.conversas_info.total > 0))
                );

            const hasUnreadConversation = isCardAdminOrAuthor
              ? Boolean(
                  c.conversas_info?.has_unread || 
                  (c.conversas_info?.nao_lidas && c.conversas_info.nao_lidas > 0) ||
                  c._has_unread_reply
                )
              : Boolean(
                  (c.conversas_info?.has_unread && userMessages.length > 0) || 
                  (c.conversas_info?.nao_lidas && c.conversas_info.nao_lidas > 0 && userMessages.length > 0) ||
                  (c._has_unread_reply && userMessages.length > 0)
                );

            const isRead = !hasUnreadConversation && (locallyReadIds.has(String(c.id)) || !!(
              (c.leituras || {})[userSlug] ||
              (effectiveUser?.id && (c.leituras || {})[effectiveUser.id])
            ));
            const isCiencia = !!(
              (c.ciencias || {})[userSlug] ||
              (effectiveUser?.id && (c.ciencias || {})[effectiveUser.id])
            );

            return (
              <motion.div 
                key={c.id} 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.05 }}
                style={{ display: 'flex', position: 'relative', paddingBottom: index !== paginatedComunicados.length - 1 ? 8 : 0 }}
              >
                {/* Timeline Laser Connector */}
                {index !== paginatedComunicados.length - 1 && (
                  <div className="ad-com-timeline-line" style={{ 
                    position: 'absolute', 
                    top: 48, 
                    bottom: -4, 
                    left: 88, 
                    width: 2, 
                    backgroundImage: isRead 
                      ? 'linear-gradient(to bottom, rgba(99,102,241,0.05), rgba(99,102,241,0.3), rgba(168, 85, 247, 0.3), rgba(99,102,241,0.05))' 
                      : 'linear-gradient(to bottom, rgba(0, 210, 255, 0.1), #00d2ff, #ff0080, rgba(255, 0, 128, 0.1))',
                    backgroundSize: '100% 200%',
                    animation: isRead ? 'neonLaserFlowRead 4s ease-in-out infinite' : 'neonLaserFlow 3s ease-in-out infinite',
                    zIndex: 0,
                    borderRadius: 2
                  }} />
                )}
                
                {/* Ultra-Modern Minimalist Date Node */}
                <div className="ad-com-timeline-node" style={{ 
                  marginRight: 16, 
                  zIndex: 1,
                  display: 'flex',
                  alignItems: 'flex-start',
                  paddingTop: 24,
                  width: 88,
                  position: 'relative'
                }}>
                  <div className="ad-com-date-box" style={{ width: 72, textAlign: 'right', paddingRight: 16 }}>
                    <div style={{ fontSize: 24, fontWeight: 900, color: isRead ? 'rgba(15,23,42,0.4)' : '#0f172a', lineHeight: 1, letterSpacing: -1 }}>{day}</div>
                    <div style={{ fontSize: 10, fontWeight: 800, color: isRead ? 'rgba(15,23,42,0.3)' : '#4f46e5', textTransform: 'uppercase', letterSpacing: 1.5, marginTop: 4 }}>{month}</div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'rgba(15,23,42,0.4)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{time}</div>
                  </div>
                  
                  {/* Glowing Dot on the Line */}
                  <div className="ad-com-timeline-dot" style={{ 
                    position: 'absolute',
                    right: -7,
                    top: 28,
                    width: 14, 
                    height: 14, 
                    borderRadius: '50%', 
                    background: isRead ? 'linear-gradient(135deg, rgba(99, 102, 241, 0.4), rgba(168, 85, 247, 0.4))' : 'linear-gradient(135deg, #00d2ff, #ff0080)', 
                    border: '3px solid #f8fafc',
                    animation: isRead ? 'pulseGlowRead 3s ease-in-out infinite' : 'pulseGlow 1.5s cubic-bezier(0.4, 0, 0.6, 1) infinite',
                    zIndex: 2 
                  }} />
                </div>

                {/* Right side: Modern Glassmorphic Card */}
                <div 
                  className="card ad-feed-card" 
                  style={{ 
                    flex: 1,
                    cursor: 'pointer', 
                    transition: 'all 0.4s cubic-bezier(0.16, 1, 0.3, 1)', 
                    position: 'relative',
                    background: isRead 
                      ? 'linear-gradient(145deg, rgba(255, 255, 255, 0.7) 0%, rgba(248, 250, 255, 0.6) 100%)' 
                      : 'linear-gradient(145deg, rgba(255, 255, 255, 0.92) 0%, rgba(248, 250, 255, 0.8) 100%)',
                    backdropFilter: 'blur(16px)',
                    WebkitBackdropFilter: 'blur(16px)',
                    border: '1.5px solid',
                    borderColor: isRead ? 'rgba(224, 231, 255, 0.7)' : 'rgba(224, 231, 255, 0.95)',
                    boxShadow: isRead 
                      ? '0 4px 14px -3px rgba(99, 102, 241, 0.05), inset 0 1px 1px #ffffff' 
                      : '0 12px 28px -6px rgba(99, 102, 241, 0.09), inset 0 1px 1px #ffffff',
                    display: 'flex', 
                    flexDirection: 'column', 
                    padding: '24px 28px',
                    borderRadius: 22,
                    gap: 16,
                    overflow: 'hidden'
                  }}
                  onPointerDown={() => {
                    prefetchComunicadoMessages(c, isCardAdminOrAuthor, userSlug, espelharColabId);
                  }}
                  onClick={() => {
                    markComunicadoAsReadColab(c);
                    setSelectedComunicado(c);
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.transform = 'translateY(-3px)';
                    e.currentTarget.style.borderColor = '#6366f1';
                    e.currentTarget.style.boxShadow = isRead 
                      ? '0 10px 24px rgba(99,102,241,0.08), inset 0 1px 1px #ffffff' 
                      : '0 18px 36px -6px rgba(99, 102, 241, 0.16), inset 0 1px 1px #ffffff';
                    const overlay = e.currentTarget.querySelector('.card-hover-overlay') as HTMLElement;
                    if (overlay) overlay.style.opacity = '1';
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.transform = 'translateY(0)';
                    e.currentTarget.style.borderColor = isRead ? 'rgba(224, 231, 255, 0.7)' : 'rgba(224, 231, 255, 0.95)';
                    e.currentTarget.style.boxShadow = isRead 
                      ? '0 4px 14px -3px rgba(99, 102, 241, 0.05), inset 0 1px 1px #ffffff' 
                      : '0 12px 28px -6px rgba(99, 102, 241, 0.09), inset 0 1px 1px #ffffff';
                    const overlay = e.currentTarget.querySelector('.card-hover-overlay') as HTMLElement;
                    if (overlay) overlay.style.opacity = '0';
                  }}
                >
                  {/* Subtle animated background mesh for unread items */}
                  {!isRead && (
                    <div style={{
                      position: 'absolute', top: 0, left: 0, right: 0, height: '100%',
                      background: 'radial-gradient(circle at top right, rgba(99,102,241,0.06), transparent 50%)',
                      pointerEvents: 'none', zIndex: 0
                    }} />
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, position: 'relative', zIndex: 1 }}>
                    <div style={{ display: 'flex', gap: 14, alignItems: 'center', flex: 1, minWidth: 0 }}>
                      <UserAvatar userId={c.autorId} name={c.autor} fotoUrl={c.autorFoto} size={56} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                          {c.fixado && <Pin size={13} color="#f59e0b" style={{ fill: '#f59e0b', flexShrink: 0 }} />}
                          <h3 className="ad-com-card-title" style={{ fontSize: 16, fontWeight: 800, margin: 0, color: '#0f172a', lineHeight: 1.2, letterSpacing: -0.3 }}>{c.titulo}</h3>
                        </div>
                        <div className="ad-com-author" style={{ fontSize: 11, color: '#64748b', display: 'flex', flexWrap: 'nowrap', gap: 4, alignItems: 'center', lineHeight: 1.2, minWidth: 0 }}>
                          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Por <strong style={{ color: '#334155', fontWeight: 600 }}>{abbreviateName(c.autor)}</strong></span>
                        </div>
                      </div>
                    </div>
                    
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                       <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                         {/* Priority badges */}
                         {c.prioridade === 'alta' && <span className="badge badge-status" style={{ background: 'rgba(239,68,68,0.1)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.2)', padding: '2px 6px', fontSize: '7.5px', whiteSpace: 'nowrap', flexShrink: 0 }}>Alta Prioridade</span>}
                         {c.prioridade === 'urgente' && <span className="badge badge-status" style={{ background: 'rgba(249,115,22,0.1)', color: '#f97316', border: '1px solid rgba(249,115,22,0.2)', padding: '2px 6px', fontSize: '7.5px', whiteSpace: 'nowrap', flexShrink: 0 }}>Urgente</span>}
                         
                         {/* Status Badge */}
                         {!isRead ? (
                           <span 
                             className="badge badge-status" 
                             style={{ 
                               background: 'linear-gradient(135deg, #00d2ff, #ff0080)', 
                               color: '#fff', 
                               border: 'none', 
                               boxShadow: '0 2px 8px rgba(0,210,255,0.25)', 
                               padding: hasUnreadConversation ? '2px 5.5px' : '2px 7px', 
                               fontSize: hasUnreadConversation ? '7.5px' : '8px', 
                               fontWeight: 800, 
                               letterSpacing: hasUnreadConversation ? 0.2 : 0.4, 
                               lineHeight: 1.15,
                               whiteSpace: 'nowrap',
                               flexShrink: 0,
                               borderRadius: 6 
                             }}
                           >
                             {hasUnreadConversation ? 'NÃO LIDO' : 'NOVO'}
                           </span>
                         ) : (
                           <span 
                             className="badge badge-neutral badge-status" 
                             style={{ 
                               background: 'transparent', 
                               color: '#64748b', 
                               border: '1px solid rgba(0,0,0,0.12)', 
                               padding: '2px 7px', 
                               fontSize: '8px', 
                               fontWeight: 600, 
                               letterSpacing: 0.4, 
                               lineHeight: 1.15,
                               whiteSpace: 'nowrap',
                               flexShrink: 0,
                               borderRadius: 6 
                             }}
                           >
                             LIDO
                           </span>
                         )}

                         {/* Ícone de Conversa Privada ao lado do Badge de Lido / Não Lido */}
                         {hasConversas && (
                           hasUnreadConversation ? (
                             <div 
                               title={c.conversas_info?.nao_lidas ? `${c.conversas_info.nao_lidas} nova(s) conversa(s) privada(s)` : 'Novas mensagens privadas neste comunicado'}
                               style={{
                                 display: 'inline-flex',
                                 alignItems: 'center',
                                 justifyContent: 'center',
                                 gap: 3.5,
                                 padding: '2px 6px',
                                 borderRadius: 6,
                                 background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.16) 0%, rgba(168, 85, 247, 0.22) 100%)',
                                 border: '1px solid rgba(139, 92, 246, 0.45)',
                                 boxShadow: '0 2px 8px rgba(124, 58, 237, 0.22)',
                                 cursor: 'pointer',
                                 transition: 'all 0.25s ease'
                               }}
                               onPointerDown={() => {
                                 prefetchComunicadoMessages(c, isCardAdminOrAuthor, userSlug, espelharColabId);
                               }}
                               onClick={(e) => {
                                 e.stopPropagation();
                                 markComunicadoAsReadColab(c);
                                 setSelectedComunicado(c);
                               }}
                             >
                               <MessageSquare size={11} color="#7c3aed" style={{ fill: '#8b5cf6', filter: 'drop-shadow(0 1px 2px rgba(124, 58, 237, 0.35))' }} />
                               <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#ec4899', boxShadow: '0 0 6px #ec4899', display: 'inline-block' }} />
                             </div>
                           ) : (
                             <div 
                               title="Conversas privadas neste comunicado (abertas / lidas)"
                               style={{
                                 display: 'inline-flex',
                                 alignItems: 'center',
                                 justifyContent: 'center',
                                 padding: '2px 5px',
                                 borderRadius: 6,
                                 background: 'rgba(241, 245, 249, 0.75)',
                                 border: '1px solid rgba(203, 213, 225, 0.7)',
                                 color: '#94a3b8',
                                 cursor: 'pointer',
                                 transition: 'all 0.25s ease'
                               }}
                               onPointerDown={() => {
                                 prefetchComunicadoMessages(c, isCardAdminOrAuthor, userSlug, espelharColabId);
                               }}
                               onClick={(e) => {
                                 e.stopPropagation();
                                 markComunicadoAsReadColab(c);
                                 setSelectedComunicado(c);
                               }}
                             >
                               <MessageSquare size={11} color="#94a3b8" strokeWidth={2} />
                             </div>
                           )
                         )}
                       </div>

                       {/* Attachments Section */}
                       {(() => {
                         const effectiveAnexos = [...(c.anexos || [])];
                         const cobrancasArr = Array.isArray(c.cobrancas || (c as any).dados?.cobrancas)
                           ? (c.cobrancas || (c as any).dados?.cobrancas)
                           : (c.cobranca || (c as any).dados?.cobranca ? [c.cobranca || (c as any).dados?.cobranca] : []);
                         const cobrancaObj = c.cobranca || (c as any).dados?.cobranca;
                         
                         if (cobrancasArr.length > 0) {
                           if (!effectiveAnexos.some((a: any) => {
                             const str = typeof a === 'string' ? a : (a?.name || '');
                             return str.startsWith('Cobrança:') || str.startsWith('Cobranca:') || str.includes('|cobranca');
                           })) {
                             cobrancasArr.forEach((cobItem: any) => {
                               const tituloCob = cobItem?.titulo || 'Cobrança';
                               const valorCob = cobItem?.valor || '';
                               effectiveAnexos.push(`Cobrança: ${tituloCob}|cobranca:${valorCob}|cobranca`);
                             });
                           }
                         } else if ((cobrancaObj || c.tipo === 'cobrança' || c.tipo === 'cobranca') && !effectiveAnexos.some((a: any) => {
                           const str = typeof a === 'string' ? a : (a?.name || '');
                           return str.startsWith('Cobrança:') || str.startsWith('Cobranca:') || str.includes('|cobranca');
                         })) {
                           const tituloCob = cobrancaObj?.titulo || 'Cobrança';
                           const valorCob = cobrancaObj?.valor || '';
                           effectiveAnexos.push(`Cobrança: ${tituloCob}|cobranca:${valorCob}|cobranca`);
                         }
                         const enqueteObj = c.enquete || (c as any).dados?.enquete;
                         if ((enqueteObj || c.tipo === 'enquete') && !effectiveAnexos.some((a: any) => {
                           const str = typeof a === 'string' ? a : (a?.name || '');
                           return str.startsWith('Enquete:') || str.includes('|enquete');
                         })) {
                           effectiveAnexos.push(`Enquete: ${enqueteObj?.pergunta || enqueteObj?.titulo || 'Enquete'}|enquete:${enqueteObj?.id || 'poll'}|enquete`);
                         }
                         const autorizacaoObj = c.autorizacao || (c as any).dados?.autorizacao;
                         if ((autorizacaoObj || c.tipo === 'autorização' || c.tipo === 'autorizacao') && !effectiveAnexos.some((a: any) => {
                           const str = typeof a === 'string' ? a : (a?.name || '');
                           return str.startsWith('Autorização:') || str.includes('|autorizacao');
                         })) {
                           effectiveAnexos.push(`Autorização: ${autorizacaoObj?.titulo || 'Autorização'}|autorizacao:${autorizacaoObj?.id || 'auth'}|autorizacao`);
                         }

                         if (effectiveAnexos.length === 0) return null;

                         let reportCount = 0;
                         let firstReportTypeInfo: any = null;

                         const otherAnexos: { anexo: string, idx: number, typeInfo: any }[] = [];

                         effectiveAnexos.forEach((anexo: any, idx: number) => {
                            const typeInfo = getAnexoType(anexo);
                            if (!typeInfo) return;
                            
                            const anexoStr = typeof anexo === 'string' ? anexo : anexo?.name || '';
                            if (anexoStr.endsWith('|report-payload') || anexoStr.includes('Relatório Personalizado:')) {
                              reportCount++;
                              if (!firstReportTypeInfo) {
                                firstReportTypeInfo = typeInfo;
                              }
                            } else {
                              otherAnexos.push({ anexo, idx, typeInfo });
                            }
                          });

                         return (
                           <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                             {reportCount <= 1 ? (
                               effectiveAnexos.map((anexo: string, idx: number) => {
                                 const typeInfo = getAnexoType(anexo);
                                 if (!typeInfo) return null;
                                 return (
                                   <div key={idx} title={typeInfo.label} style={{ 
                                      background: typeInfo.color, 
                                      display: 'flex', 
                                      alignItems: 'center', 
                                      justifyContent: 'center', 
                                      width: 24, 
                                      height: 24, 
                                      borderRadius: '7px', 
                                      border: `1px solid ${typeInfo.textColor}3a`, 
                                      boxShadow: `0 2px 6px ${typeInfo.color}`, 
                                   }}> 
                                     {typeInfo.icon} 
                                   </div>
                                 );
                               })
                             ) : (
                               <>
                                 {otherAnexos.map(({ anexo, idx, typeInfo }) => (
                                   <div key={`other-${idx}`} title={typeInfo.label} style={{ 
                                      background: typeInfo.color, 
                                      display: 'flex', 
                                      alignItems: 'center', 
                                      justifyContent: 'center', 
                                      width: 24, 
                                      height: 24, 
                                      borderRadius: '7px', 
                                      border: `1px solid ${typeInfo.textColor}3a`, 
                                      boxShadow: `0 2px 6px ${typeInfo.color}`, 
                                   }}> 
                                     {typeInfo.icon} 
                                   </div>
                                 ))}

                                 <div 
                                     title={firstReportTypeInfo?.label || 'Relatório'} 
                                     style={{ 
                                       background: firstReportTypeInfo?.color || 'rgba(99,102,241,0.1)', 
                                       display: 'flex', 
                                       alignItems: 'center', 
                                       justifyContent: 'center', 
                                       width: 24, 
                                       height: 24, 
                                       borderRadius: '7px', 
                                       border: `1px solid ${firstReportTypeInfo?.textColor || '#6366f1'}3a`, 
                                       boxShadow: `0 2px 6px ${firstReportTypeInfo?.color || 'rgba(99,102,241,0.2)'}`, 
                                    }}> 
                                     {firstReportTypeInfo?.icon} 
                                 </div>
                               </>
                             )}
                           </div>
                         );
                       })()}

                       <ComunicadoCurtidasPill
                         comunicado={c}
                         candidateIds={[
                           userSlug,
                           effectiveUser?.id,
                           (effectiveUser as any)?.colaborador_id,
                         ]}
                         onClick={
                           (isCardAuthor || isUserAdmin || isMasterAdmin)
                             ? () => {
                                 setViewingDestInitialFilter('liked');
                                 setViewingDestCom(c);
                               }
                             : undefined
                         }
                       />

                    </div>
                  </div>
                  
                  {/* Hover Action Overlay */}
                  <div className="card-hover-overlay" style={{
                    position: 'absolute', bottom: 24, right: 28, opacity: 0,
                    transition: 'all 0.3s ease', display: 'flex', alignItems: 'center', gap: 8, zIndex: 2
                  }}>
                    <div style={{ width: 28, height: 28, borderRadius: '50%', background: '#4f46e5', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 12px rgba(79,70,229,0.3)' }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                    </div>
                  </div>
                </div>
              </motion.div>
            )
          })}
              {hasMoreToDisplay && (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', marginTop: 32, marginBottom: 24, gap: 10 }}>
                  <motion.button 
                    whileHover={!(isFetchingMore || isFetchingNextPageComunicados) ? { scale: 1.02, translateY: -1 } : {}}
                    whileTap={!(isFetchingMore || isFetchingNextPageComunicados) ? { scale: 0.98 } : {}}
                    onClick={handleLoadMore} 
                    disabled={isFetchingMore || isFetchingNextPageComunicados}
                    className="ad-btn-load-more"
                    style={{ 
                      background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)', 
                      color: '#ffffff', 
                      padding: '12px 28px', 
                      borderRadius: 100, 
                      border: 'none', 
                      fontWeight: 700, 
                      fontSize: 13.5,
                      letterSpacing: -0.2,
                      cursor: (isFetchingMore || isFetchingNextPageComunicados) ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      boxShadow: '0 8px 20px -4px rgba(79, 70, 229, 0.4), 0 2px 6px rgba(0, 0, 0, 0.06)',
                      transition: 'all 0.2s ease',
                      opacity: (isFetchingMore || isFetchingNextPageComunicados) ? 0.75 : 1,
                    }}
                  >
                    {isFetchingMore || isFetchingNextPageComunicados ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Carregando...</span>
                      </>
                    ) : (
                      <>
                        <span>Carregar mais</span>
                        <ChevronDown size={16} strokeWidth={2.5} />
                      </>
                    )}
                  </motion.button>
                </div>
              )}
              {!hasMoreToDisplay && paginatedComunicados.length >= 10 && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  marginTop: 20,
                  marginBottom: 24,
                  color: '#94a3b8',
                  fontSize: 12.5,
                  fontWeight: 600,
                }}>
                  <CheckCircle2 size={15} style={{ opacity: 0.7, color: '#10b981' }} />
                  <span>Todos os comunicados foram carregados</span>
                </div>
              )}
            </motion.div>
          )
        })()}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {selectedComunicado && (() => {
          const authorIdClean = String(selectedComunicado.autorId || selectedComunicado.dados?.autorId || '').replace(/^f_?/, '').trim().toLowerCase();
          const allUserIds = [
            userSlug,
            effectiveUser?.id,
            (effectiveUser as any)?.auth_id,
            (effectiveUser as any)?.uid_legacy,
            currentUser?.id,
            (currentUser as any)?.auth_id,
            (currentUser as any)?.uid_legacy,
            espelharColabId
          ].filter(Boolean).map(id => String(id).replace(/^f_?/, '').trim().toLowerCase());

          const authorNameClean = String(selectedComunicado.autor || selectedComunicado.dados?.autor || '').trim().toLowerCase();
          const effNameClean = String(effectiveUser?.nome || '').trim().toLowerCase();
          const curNameClean = String(currentUser?.nome || '').trim().toLowerCase();

          // Identificar se o usuário atual é Administrador institucional
          const adminRoles = [
            'administrador master',
            'master',
            'administrador',
            'admin',
            'diretor geral',
            'diretora geral',
            'diretor',
            'diretora',
            'direcao',
            'diretoria'
          ];
          const checkAdmin = (u: any) => {
            if (!u) return false;
            const p = String(u.perfil || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            const c = String(u.cargo || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            return adminRoles.some(r => p === r || c === r || p.includes('administrador') || c.includes('administrador master') || p.includes('diretor geral') || c.includes('diretor geral'));
          };

          const isUserAdmin = checkAdmin(currentUser) || checkAdmin(effectiveUser);

          // Identificar se o usuário atual é quem enviou o comunicado (autor)
          const isAuthor = checkIsComunicadoAuthor(selectedComunicado);
          const canManageCommentsSelected = canManageComunicadoComments(selectedComunicado);

          // Os botões de editar e excluir só devem aparecer para quem enviou o comunicado, e para o administrador
          const canDeleteSelected = Boolean(isUserAdmin || isAuthor);
          const canEditSelected = Boolean(!isMirroring && (isUserAdmin || isAuthor));
          const canEditReportSelected = Boolean(!isMirroring && (isUserAdmin || isAuthor));
          // Permissões de lembrete (alinhadas ao backend: Admin, Direção, Coordenação, Gestão, Secretaria ou Autor)
          const checkCanRemindRole = (u: any) => {
            if (!u) return false;
            const p = String(u.perfil || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            const c = String(u.cargo || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            return (
              checkAdmin(u) ||
              p.includes('coordenad') ||
              c.includes('coordenad') ||
              p.includes('gestor') ||
              c.includes('gestor') ||
              p === 'auxiliar administrativo' ||
              c === 'auxiliar administrativo' ||
              p.startsWith('secretari') ||
              c.startsWith('secretari')
            );
          };

          const canSendReminderSelected = Boolean(
            !isMirroring &&
            (isUserAdmin || isMasterAdmin || isAuthor || checkCanRemindRole(currentUser) || checkCanRemindRole(effectiveUser)) &&
            selectedComunicado?.status !== 'rascunho' &&
            selectedComunicado?.status !== 'agendado'
          );

          const handleSendReminderSelected = async (
            comunicadoTarget: any,
            options: { mode: ComunicadoReminderMode; customMessage?: string }
          ) => {
            const res = await apiFetch('/api/comunicados/lembrete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                id: comunicadoTarget.id,
                mode: options.mode,
                customMessage: options.customMessage,
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              return {
                ok: false,
                error: data?.error || 'Não foi possível enviar o lembrete.',
              };
            }
            return data;
          };

          return (
            <ComunicadoViewModal
              comunicado={selectedComunicado}
              allComunicados={comunicados}
              onClose={() => {
                setSelectedComunicado(null);
                setOpenReminderOnView(false);
              }}
              initialOpenReminder={openReminderOnView}
              onCiencia={handleCiencia}
              currentUserSlug={userSlug}
              currentUserName={effectiveUser?.nome || 'Colaborador'}
              currentUserAvatar={effectiveUser?.foto || (effectiveUser as any)?.fotoUrl || (effectiveUser as any)?.foto_url}
              isAdminMode={canManageCommentsSelected}
              isStaff={true}
              canManageAutorizacao={canEditSelected}
              setOpenedFormStr={setOpenedFormStr}
              setMaximizedImageStr={setMaximizedImageStr}
              setMaximizedVideoStr={setMaximizedVideoStr}
              setMaximizedPdfStr={setMaximizedPdfStr}
              setOpenedReportTask={setOpenedReportTaskStr}
              setOpenedReportPayload={(str) => {
                setOpenedReportEditMode(false);
                setOpenedReportPayloadStr(str);
              }}
              onEditReportPayload={canEditReportSelected ? (str) => {
                setOpenedReportEditMode(true);
                setOpenedReportPayloadStr(str);
              } : undefined}
              alunos={alunos}
              colaboradores={colaboradores}
              turmas={turmas}
              onEdit={canEditSelected ? (c) => {
                 setSelectedComunicado(null);
                 handleEditComunicado(c);
              } : undefined}
              onDelete={canDeleteSelected ? (id) => {
                 handleDeleteComunicado(id);
              } : undefined}
              onForward={(c) => {
                 setSelectedComunicado(null);
                 handleForwardComunicado(c);
              }}
              onSendReminder={canSendReminderSelected ? handleSendReminderSelected : undefined}
              onReminderSent={(updatedCom) => {
                setSelectedComunicado(updatedCom);
                const updateFn = (prev: any) =>
                  (prev || []).map((x: any) => (String(x.id) === String(updatedCom.id) ? updatedCom : x));
                if (setComunicadosLocally) setComunicadosLocally(updateFn);
                else if (setComunicados) setComunicados(updateFn);
              }}
            />
          );
        })()}
      </AnimatePresence>

      <ComunicadoDestinatariosModal
        isOpen={!!viewingDestCom}
        comunicado={viewingDestCom}
        initialFilter={viewingDestInitialFilter}
        onClose={() => setViewingDestCom(null)}
        alunos={alunos}
        canEditReportOverride={Boolean(
          viewingDestCom && (!isMirroring && (isMasterAdmin || checkIsComunicadoAuthor(viewingDestCom)))
        )}
        onOpenStudentReport={(payload) => {
          setOpenedReportEditMode(payload.editMode);
          setOpenedReportPayloadStr(payload.string);
        }}
        onOpenReminderModal={
          viewingDestCom &&
          viewingDestCom.status !== 'rascunho' &&
          viewingDestCom.status !== 'agendado' &&
          (isMasterAdmin || isUserAdmin || checkIsComunicadoAuthor(viewingDestCom))
            ? () => {
                const target = viewingDestCom;
                setViewingDestCom(null);
                setOpenReminderOnView(true);
                setSelectedComunicado(target);
              }
            : undefined
        }
      />

      <ReportFillerModal
        isOpen={!!openedReportTaskStr}
        anexoStr={openedReportTaskStr}
        onClose={() => setOpenedReportTaskStr(null)}
        onBack={() => { setOpenedReportTaskStr(null); setShowRelsModal(true); }}
        currentUser={effectiveUser}
        alunos={alunos}
        turmas={turmas}
      />

      <ReportPayloadView
        isOpen={!!openedReportPayloadStr}
        onClose={() => {
          setOpenedReportPayloadStr(null);
          setOpenedReportEditMode(false);
        }}
        attachmentString={openedReportPayloadStr || ''}
        alunos={alunos}
        canEdit={Boolean(!isMirroring && selectedComunicado && (isMasterAdmin || checkIsComunicadoAuthor(selectedComunicado)))}
        initialEditMode={openedReportEditMode}
        onSaveReport={handleSaveIndividualReport}
      />

      <AnimatePresence>
{/* Formulário/Relatório Simulado */}
      {openedFormStr && (
        <Portal>
<motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15,23,42,0.85)', zIndex: 2147483647, transform: 'translateZ(9999px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setOpenedFormStr(null)}>
           <motion.div initial={{scale:0.95, opacity:0, y:20}} animate={{scale:1, opacity:1, y:0}} exit={{scale:0.95, opacity:0, y:20}} transition={{ type: "spring", stiffness: 300, damping: 25 }} className="card" style={{ padding: 40, width: '100%', maxWidth: 700, maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24, borderBottom: '1px solid hsl(var(--border-subtle))', paddingBottom: 16 }}>
                 <div style={{ width: 48, height: 48, borderRadius: 24, background: 'rgba(59,130,246,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <FileText color="#3b82f6" />
                 </div>
                 <div>
                    <h2 style={{ fontSize: 20, fontWeight: 800 }}>
                      {openedFormStr.replace('Formulário: ', '').replace('Relatório: ', '')}
                    </h2>
                    <p style={{ color: 'hsl(var(--text-muted))', fontSize: 13 }}>
                      {openedFormObj?.description || 'Formulário gerado pelo documento anexo.'}
                    </p>
                 </div>
              </div>

              {hasResponded && (
                <div style={{ background: '#f0fdf4', border: '1px solid #16a34a', borderRadius: 8, padding: 16, marginBottom: 24, display: 'flex', gap: 12, alignItems: 'center' }}>
                  <CheckCircle2 color="#16a34a" size={24} />
                  <div>
                    <strong style={{ color: '#16a34a', display: 'block', fontSize: 14 }}>Formulário já Respondido</strong>
                    <span style={{ fontSize: 12, color: '#15803d' }}>Você concluiu e enviou este formulário em {new Date(previousSubmission!.createdAt).toLocaleDateString()}. Novas respostas foram bloqueadas para evitar duplicidade.</span>
                  </div>
                </div>
              )}

              {!openedFormObj ? (
                  <div style={{ padding: 16, background: 'hsl(var(--bg-overlay))', borderRadius: 8, marginBottom: 24 }}>
                     <div style={{ fontWeight: 600 }}>Formulário Misto Simulado</div>
                     <p style={{ fontSize: 13, color: 'hsl(var(--text-secondary))' }}>Na versão de produção, o conteúdo interativo seria carregado aqui.</p>
                  </div>
              ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 24, marginBottom: 32 }}>
                    {openedFormObj.sections.map((sec, idx) => (
                       <div key={sec.id}>
                          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12, color: 'hsl(var(--primary))' }}>{sec.title}</h3>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            {sec.fields.map(f => {
                               const show = !f.conditionalRule || formResp[f.conditionalRule.fieldId] === f.conditionalRule.value
                               if (!show) return null

                               return (
                                  <div key={f.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                     <label style={{ fontSize: 14, fontWeight: 600 }}>{f.label} {f.required && <span style={{color: 'red'}}>*</span>}</label>
                                     {f.type === 'texto-curto' && <input type="text" className="form-input" disabled={hasResponded} onChange={e => setFormResp({...formResp, [f.id]: e.target.value})} />}
                                     {f.type === 'texto-longo' && <textarea className="form-input" style={{height: 80}} disabled={hasResponded} onChange={e => setFormResp({...formResp, [f.id]: e.target.value})} />}
                                     {f.type === 'numero' && <input type="number" className="form-input" disabled={hasResponded} onChange={e => setFormResp({...formResp, [f.id]: e.target.value})} />}
                                     {f.type === 'data' && <input type="date" className="form-input" disabled={hasResponded} onChange={e => setFormResp({...formResp, [f.id]: e.target.value})} />}
                                     {f.type === 'hora' && <input type="time" className="form-input" disabled={hasResponded} onChange={e => setFormResp({...formResp, [f.id]: e.target.value})} />}
                                     
                                     {f.type === 'imagem' && (
                                        <div style={{ padding: 16, border: '1px dashed hsl(var(--border-subtle))', borderRadius: 8, background: 'rgba(0,0,0,0.02)', textAlign: 'center', opacity: hasResponded ? 0.6 : 1 }}>
                                           <div style={{ fontSize: 13, color: 'hsl(var(--text-muted))', marginBottom: 8 }}>{hasResponded ? 'Arquivo Anexado' : 'Clique para anexar arquivo ou imagem'}</div>
                                           <input type="file" disabled={hasResponded} onChange={e => setFormResp({...formResp, [f.id]: e.target.files?.[0]?.name})} />
                                        </div>
                                     )}

                                     {f.type === 'sim-nao' && (
                                        <div style={{ display: 'flex', gap: 12 }}>
                                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: hasResponded ? 0.7 : 1 }}><input disabled={hasResponded} type="radio" name={f.id} value="Sim" onChange={e => setFormResp({...formResp, [f.id]: e.target.value})} /> Sim</label>
                                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: hasResponded ? 0.7 : 1 }}><input disabled={hasResponded} type="radio" name={f.id} value="Não" onChange={e => setFormResp({...formResp, [f.id]: e.target.value})} /> Não</label>
                                        </div>
                                     )}

                                     {f.type === 'unica-escolha' && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                          {f.options?.map(opt => (
                                             <label key={opt} style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: hasResponded ? 0.7 : 1 }}>
                                                <input disabled={hasResponded} type="radio" name={f.id} value={opt} onChange={e => setFormResp({...formResp, [f.id]: e.target.value})} /> {opt}
                                             </label>
                                          ))}
                                        </div>
                                     )}

                                     {f.type === 'multipla-escolha' && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                          {f.options?.map(opt => (
                                             <label key={opt} style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: hasResponded ? 0.7 : 1 }}>
                                                <input disabled={hasResponded} type="checkbox" onChange={e => {
                                                   const prev = formResp[f.id] || []
                                                   if (e.target.checked) setFormResp({...formResp, [f.id]: [...prev, opt]})
                                                   else setFormResp({...formResp, [f.id]: prev.filter((p: string) => p !== opt)})
                                                }} /> {opt}
                                             </label>
                                          ))}
                                        </div>
                                     )}
                                  </div>
                               )
                            })}
                          </div>
                          {idx < openedFormObj.sections.length - 1 && <hr style={{ border: 0, borderBottom: '1px solid hsl(var(--border-subtle))', margin: '24px 0 0 0' }}/>}
                       </div>
                    ))}
                  </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
                 <button className="btn btn-secondary" onClick={() => setOpenedFormStr(null)}>
                    {hasResponded ? 'Fechar' : 'Cancelar'}
                 </button>
                 {openedFormStr.includes('Formulário') && !hasResponded && (
                   <button className="btn btn-primary" onClick={() => {
                      if (openedFormObj) {
                         const submission = {
                           id: `SUB-${Date.now()}`,
                           formId: openedFormObj.id,
                           version: openedFormObj.version,
                           authorName: 'Responsável (Via Comunicado)',
                           studentName: userSlug,
                           data: formResp,
                           signedAt: new Date().toISOString(),
                           createdAt: new Date().toISOString()
                         }
                         setSubmissions(prev => [...prev, submission])
                         setDisparos(prev => [
                           ...prev,
                           { id: `D-LAZY-${Date.now()}`, formId: openedFormObj.id, targetId: userSlug, targetName: 'Família Connectada', status: 'respondido', sentAt: new Date().toISOString() }
                         ])
                      }
                      adAlert('Respostas enviadas com sucesso para a escola!', 'Sucesso')
                      setOpenedFormStr(null)
                      setFormResp({})
                   }}>Enviar Respostas Seguras</button>
                 )}
              </div>
           </motion.div>
        </motion.div>
        </Portal>
      )}
      </AnimatePresence>

      <AnimatePresence>
        {/* Modal de Imagem Maximizada com Pinch Zoom (Pinça) */}
        {maximizedImageStr && (
          <ImagePinchZoomModal
            src={maximizedImageStr}
            onClose={() => setMaximizedImageStr(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {/* Modal de Vídeo */}
        {maximizedVideoStr && (
          <Portal>
          <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.9)', backdropFilter: 'none', zIndex: 100000, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setMaximizedVideoStr(null)}>
            <button className="btn btn-secondary" style={{ position: 'absolute', top: 'max(24px, calc(env(safe-area-inset-top, 0px) + 16px))', right: 'max(24px, calc(env(safe-area-inset-right, 0px) + 16px))', width: 48, height: 48, padding: 0, borderRadius: '50%', background: 'rgba(15,23,42,0.85)', border: '2px solid rgba(255,255,255,0.8)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 12px rgba(15,23,42,0.85)', zIndex: 100001 }} onMouseEnter={e => { e.currentTarget.style.background = 'rgba(0,0,0,0.8)'; e.currentTarget.style.borderColor = '#fff'; }} onMouseLeave={e => { e.currentTarget.style.background = 'rgba(15,23,42,0.85)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.8)'; }} onClick={(e) => { e.stopPropagation(); setMaximizedVideoStr(null); }}>
              <X size={24} />
            </button>
            <motion.video 
              src={maximizedVideoStr} 
              initial={{scale:0.8, opacity:0}} animate={{scale:1, opacity:1}} exit={{scale:0.8, opacity:0}} transition={{ type: "spring", stiffness: 300, damping: 25 }}
              style={{ maxWidth: '95vw', maxHeight: '95vh', borderRadius: 16, boxShadow: '0 32px 128px rgba(15,23,42,0.85)', background: '#000' }} 
              controls autoPlay
              onClick={e => e.stopPropagation()} 
            />
          </motion.div>
          </Portal>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {/* Modal de PDF Maximizada */}
        {maximizedPdfStr && (
          <Portal>
          <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.9)', backdropFilter: 'none', zIndex: 100000, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setMaximizedPdfStr(null)}>
            <button className="btn btn-secondary" style={{ position: 'absolute', top: 'max(24px, calc(env(safe-area-inset-top, 0px) + 16px))', right: 'max(24px, calc(env(safe-area-inset-right, 0px) + 16px))', width: 48, height: 48, padding: 0, borderRadius: '50%', background: 'rgba(15,23,42,0.85)', border: '2px solid rgba(255,255,255,0.8)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 12px rgba(15,23,42,0.85)', zIndex: 100001 }} onClick={(e) => { e.stopPropagation(); setMaximizedPdfStr(null); }}>
              <X size={24} />
            </button>
            <motion.div 
              initial={{scale:0.8, opacity:0}} animate={{scale:1, opacity:1}} exit={{scale:0.8, opacity:0}} transition={{ type: "spring", stiffness: 300, damping: 25 }}
              style={{ width: '95vw', height: '95vh', borderRadius: 16, boxShadow: '0 32px 128px rgba(15,23,42,0.85)', background: '#fff', overflow: 'hidden' }} 
              onClick={e => e.stopPropagation()} 
            >
              <iframe src={maximizedPdfStr} style={{ width: '100%', height: '100%', border: 'none' }} title="Visualizador de PDF" />
            </motion.div>
          </motion.div>
          </Portal>
        )}
      </AnimatePresence>

      {/* Loader luxuoso ao clicar em Novo Comunicado enquanto dados ainda estiverem carregando */}
      <AgendaLuxuryLoader
        isLoading={isPreparingNovo}
        statusText="Carregando destinatários, turmas e contatos..."
        subtitle="NOVO COMUNICADO"
        minDisplayTimeMs={650}
        onFinished={() => {
          setIsPreparingNovo(false)
          setShowComposer(true)
        }}
      />

      {/* Modal Composer */}
      <NovoComunicadoModal
        isOpen={showComposer}
        onClose={() => { setShowComposer(false); setSelectedDest([]); setForwardComData(null); }}
        initialData={editComId ? comunicados.find(c => c.id === editComId) : forwardComData}
        currentUser={effectiveUser}
        selectedDest={selectedDest}
        allowedTurmasIds={allowedTurmasIds}
        onClickSelectDest={() => setShowDestModal(true)}
        onRemoveDest={id => setSelectedDest(prev => prev.filter(x => x.id !== id))}
        onSave={(data, isDraft) => handleEnviar(data, isDraft)}
        onFillDirectly={(payload) => {
          setShowComposer(false)
          setSelectedDest([])
          setOpenedReportTaskStr(`Tarefa de Relatório|payload:${JSON.stringify(payload)}|report-payload`)
        }}
      />

      {/* Destinatarios Universal Modal */}
      <DestinatariosModal 
        isOpen={showDestModal}
        onClose={() => setShowDestModal(false)}
        initialSelected={selectedDest}
        onAdd={(res) => setSelectedDest(res as any)}
        allowedTurmasIds={allowedTurmasIds}
        allowedGruposIds={allowedGruposIds}
        currentUserId={effectiveUser?.id}
        hideFilterTabs={true}
        hideAllColabsButton={true}
      />

      <AnimatePresence>
        {/* Cobranca Modal */}
        {showCobrancaModal && (
          <motion.div className="ad-cobranca-modal-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.85)', backdropFilter: 'none', zIndex: 10002, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <motion.div className="card ad-cobranca-modal-card" initial={{ scale: 0.95, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 20 }} transition={{ type: "spring", stiffness: 300, damping: 25 }} style={{ width: 480, padding: 24, boxShadow: '0 40px 100px rgba(15,23,42,0.85)', borderRadius: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 800 }}>Criar Nova Cobrança</h3>
                  <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>Este pagamento ficará disponível no App Central.</div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => setShowCobrancaModal(false)}><X size={18} /></button>
              </div>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <label className="form-label">Motivo (Produto/Serviço)</label>
                  <input className="form-input" placeholder="Ex: Livro Didático Extra" value={cobrancaForm.motivo} onChange={e => setCobrancaForm(f => ({...f, motivo: e.target.value}))}/>
                </div>
                <div style={{ display: 'flex', gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label className="form-label">Valor (R$)</label>
                    <input className="form-input" type="number" placeholder="0.00" value={cobrancaForm.valor} onChange={e => setCobrancaForm(f => ({...f, valor: e.target.value}))}/>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label className="form-label">Data de Vencimento</label>
                    <input className="form-input" type="date" value={cobrancaForm.vencimento} onChange={e => setCobrancaForm(f => ({...f, vencimento: e.target.value}))}/>
                  </div>
                </div>
                <div>
                  <label className="form-label">Forma de Pagamento Aceita</label>
                  <select className="form-input" value={cobrancaForm.tipo} onChange={e => setCobrancaForm(f => ({...f, tipo: e.target.value}))}>
                    <option value="pix">Exclusivo PIX</option>
                    <option value="boleto">PIX + Boleto</option>
                    <option value="cartao">PIX + Cartão de Crédito</option>
                  </select>
                </div>
                
                <div style={{ borderTop: '1px solid hsl(var(--border-subtle))', marginTop: 8, paddingTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
                  <button className="btn btn-secondary" onClick={() => setShowCobrancaModal(false)}>Cancelar</button>
                  <button className="btn btn-primary" style={{ background: '#10b981', borderColor: '#10b981' }} onClick={() => {
                    if (!cobrancaForm.motivo || !cobrancaForm.valor) return adAlert('Preencha motivo e valor.', 'Atenção');
                    const novaCob = {
                      id: `app-cob-${Date.now()}`,
                      aluno: selectedDest.length > 0 ? selectedDest.map(d=>d.name).join(', ') : 'Toda a Escola',
                      motivo: cobrancaForm.motivo,
                      valor: parseFloat(cobrancaForm.valor),
                      vencimento: cobrancaForm.vencimento.split('-').reverse().join('/'),
                      status: 'pendente',
                      tipo: cobrancaForm.tipo
                    }
                    setAppCharges(prev => [novaCob, ...prev])
                    
                    const txtCob = `\n\n[Aviso de Fatura Gerada] Acesse o link para pagamento no seu app:\n **${cobrancaForm.motivo}** - R$ ${novaCob.valor.toFixed(2)}\n`
                    
                        
                    setCobrancaForm({ motivo: '', valor: '', vencimento: '', tipo: 'pix' })
                    setShowCobrancaModal(false)
                  }}>Gerar Cobrança e Inserir no Texto</button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ReportsSelectionModal 
        isOpen={showRelsModal} 
        onClose={() => setShowRelsModal(false)} 
        selectedDest={selectedDest} 
        currentUser={effectiveUser}
        allowedTurmasIds={allowedTurmasIds}
        onAdd={(text, payload) => alert('Atenção: Adicione o relatório anexando o PDF gerado ou insira o link no corpo do comunicado.')} 
        onFillDirectly={(payload) => {
          setOpenedReportTaskStr(`ReportTask|payload:${JSON.stringify(payload)}`);
          setShowRelsModal(false);
        }}
      />

      <AnimatePresence>
        {/* Forms Selection Modal */}
        {showFormsModal && (
          <motion.div className="ad-forms-modal-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ position: 'fixed', inset: 0, zIndex: 10002, background: 'rgba(15,23,42,0.85)', backdropFilter: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <motion.div className="card ad-forms-modal-card" initial={{ scale: 0.95, opacity: 0, y: 30 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 30 }} transition={{ type: "spring", stiffness: 400, damping: 30 }} style={{ width: '100%', maxWidth: 550, padding: 40, borderRadius: 40, boxShadow: '0 50px 100px rgba(15,23,42,0.85)', border: '1px solid rgba(255,255,255,0.3)', position: 'relative' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 32 }}>
                <div>
                  <h3 style={{ fontSize: 24, fontWeight: 900, color: '#0f172a', letterSpacing: '-0.02em', marginBottom: 8 }}>📝 Anexar Formulário</h3>
                  <p style={{ fontSize: 14, color: '#64748b', fontWeight: 600, maxWidth: '90%' }}>Envie uma pesquisa, formulário de coleta de dados ou autorização para os pais.</p>
                </div>
                <button className="btn" onClick={() => setShowFormsModal(false)} style={{ background: '#f1f5f9', width: 40, height: 40, borderRadius: '50%', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', border: 'none' }}><X size={20} /></button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 420, overflowY: 'auto', paddingRight: 8, margin: '0 -8px' }}>
                {forms.filter(f => f.status !== 'arquivado').map(f => (
                  <motion.button 
                    whileHover={{ scale: 1.02, backgroundColor: '#f8fafc' }}
                    whileTap={{ scale: 0.98 }}
                    key={f.id} 
                    className="btn"
                    style={{ 
                      justifyContent: 'flex-start', textAlign: 'left', minHeight: 80, padding: '16px 20px', borderRadius: 24, 
                      background: '#fff', border: '1px solid #e2e8f0', display: 'flex', gap: 18, cursor: 'pointer',
                      transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)', boxShadow: '0 4px 12px rgba(0,0,0,0.02)'
                    }}
                    onClick={() => { ; setShowFormsModal(false) }}
                  >
                    <div style={{ width: 48, height: 48, borderRadius: 14, background: 'rgba(59, 130, 246, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#3b82f6', flexShrink: 0 }}>
                      <FileText size={24} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 16, fontWeight: 900, color: '#1e293b', marginBottom: 2 }}>{f.name}</div>
                      <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>{(f as any).questions?.length || 0} perguntas no total</div>
                    </div>
                    <div style={{ width: 32, height: 32, borderRadius: '50%', background: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid #e2e8f0' }}>
                      <Plus size={16} color="#3b82f6" />
                    </div>
                  </motion.button>
                ))}
                {forms.filter(f => f.status !== 'arquivado').length === 0 && (
                  <div style={{ padding: '60px 20px', textAlign: 'center', background: '#f8fafc', borderRadius: 32, border: '2px dashed #e2e8f0' }}>
                    <div style={{ fontSize: 48, marginBottom: 16, opacity: 0.5 }}>📋</div>
                    <h4 style={{ fontSize: 16, fontWeight: 900, color: '#475569', marginBottom: 8 }}>Nenhum formulário ativo</h4>
                  </div>
                )}
              </div>
              <button className="btn" style={{ width: '100%', marginTop: 32, height: 56, borderRadius: 20, fontWeight: 900, background: '#0f172a', border: 'none', color: '#fff', fontSize: 15, boxShadow: '0 10px 20px rgba(15, 23, 42, 0.2)' }} onClick={() => setShowFormsModal(false)}>Fechar</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {comunicadoToDelete && (
          <Portal>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              style={{
                position: 'fixed',
                top: 0, left: 0, right: 0, bottom: 0,
                background: 'rgba(15, 23, 42, 0.6)',
                backdropFilter: 'blur(4px)',
                zIndex: 9999999,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 20
              }}
              onClick={() => setComunicadoToDelete(null)}
            >
              <style dangerouslySetInnerHTML={{__html: `body { overflow: hidden !important; }`}} />
              <motion.div
                initial={{ scale: 0.9, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.9, opacity: 0, y: 20 }}
                onClick={e => e.stopPropagation()}
                style={{
                  background: '#ffffff',
                  borderRadius: 24,
                  width: '100%',
                  maxWidth: 400,
                  padding: 32,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  boxShadow: '0 24px 48px rgba(0,0,0,0.2)',
                  textAlign: 'center'
                }}
              >
                <div style={{
                  width: 64, height: 64, borderRadius: '50%', background: '#fee2e2', color: '#ef4444', 
                  display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 20
                }}>
                  <Trash2 size={32} />
                </div>
                <h3 style={{ margin: '0 0 12px 0', fontSize: 20, fontWeight: 800, color: '#0f172a' }}>
                  {comunicadoToDelete?.startsWith('AD-COM-REL-') ? 'Excluir Relatórios da Turma?' : 'Excluir Comunicado?'}
                </h3>
                <p style={{ margin: '0 0 24px 0', fontSize: 14, color: '#475569', lineHeight: 1.5 }}>
                  {comunicadoToDelete?.startsWith('AD-COM-REL-')
                    ? 'Tem certeza que deseja excluir este relatório? Esta ação excluirá este registro e também TODOS os relatórios individuais enviados para cada aluno da turma. Esta ação não pode ser desfeita.'
                    : 'Tem certeza que deseja excluir este comunicado? Esta ação não pode ser desfeita e ele será removido da caixa de entrada de todos os destinatários.'}
                </p>
                <div style={{ display: 'flex', gap: 12, width: '100%' }}>
                  <button
                    onClick={() => setComunicadoToDelete(null)}
                    disabled={isDeletingComunicado}
                    style={{
                      flex: 1, padding: '12px 0', borderRadius: 12, background: '#f1f5f9', color: '#475569',
                      border: 'none', fontWeight: 700, fontSize: 15, cursor: isDeletingComunicado ? 'not-allowed' : 'pointer', transition: 'background 0.2s'
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = '#e2e8f0'}
                    onMouseLeave={e => e.currentTarget.style.background = '#f1f5f9'}
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={confirmDeleteComunicado}
                    disabled={isDeletingComunicado}
                    style={{
                      flex: 1, padding: '12px 0', borderRadius: 12, background: '#ef4444', color: '#ffffff',
                      border: 'none', fontWeight: 700, fontSize: 15, cursor: isDeletingComunicado ? 'not-allowed' : 'pointer', transition: 'background 0.2s',
                      boxShadow: '0 4px 12px rgba(239, 68, 68, 0.3)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                      opacity: isDeletingComunicado ? 0.75 : 1
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = '#dc2626'}
                    onMouseLeave={e => e.currentTarget.style.background = '#ef4444'}
                  >
                    {isDeletingComunicado ? (
                      <>
                        <Loader2 size={18} className="animate-spin" />
                        <span>Excluindo...</span>
                      </>
                    ) : (
                      'Sim, Excluir'
                    )}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          </Portal>
        )}
      </AnimatePresence>

  

      
      </div>
      <style jsx global>{`
        .mobile-text {
          display: none;
        }
        .desktop-text {
          display: inline;
        }

        @media (max-width: 768px) {
          .mobile-content-wrapper { padding-left: 0 !important; padding-right: 0 !important; }
          
          .mobile-text {
            display: inline !important;
          }
          .desktop-text {
            display: none !important;
          }

          /* Composer Fullscreen Mobile Styles */
          .ad-composer-overlay {
            background: #fff !important;
            z-index: 100100 !important;
            position: fixed !important;
            inset: 0 !important;
            display: block !important;
            overflow-y: auto !important;
          }
          
          .ad-composer-card {
            width: 100% !important;
            max-width: 100% !important;
            height: 100% !important;
            max-height: 100vh !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            border: none !important;
            display: flex !important;
            flex-direction: column !important;
          }

          .ad-composer-header {
            padding: 16px 20px !important;
            border-bottom: 1px solid hsl(var(--border-subtle)) !important;
          }

          .ad-composer-body {
            padding: 16px 20px !important;
            flex: 1 !important;
            overflow-y: auto !important;
          }

          .ad-composer-footer {
            padding: 16px 20px !important;
            border-radius: 0 !important;
            border-top: 1px solid hsl(var(--border-subtle)) !important;
            flex-wrap: wrap !important;
            gap: 12px !important;
            justify-content: space-between !important;
            background: hsl(var(--bg-overlay)) !important;
          }

          /* Elevate child modals z-indexes so they render on top of fullscreen composer and bottom nav */
          .ad-destinatarios-modal-overlay,
          .ad-cobranca-modal-overlay,
          .ad-reports-modal-overlay,
          .ad-forms-modal-overlay,
          .ad-schedule-modal-overlay,
          .ad-expanded-comunicado-overlay {
            z-index: 9999999 !important;
          }
          
          /* Mobile modal card adjustments */
          .ad-destinatarios-modal-card,
          .ad-cobranca-modal-card,
          .ad-forms-modal-card,
          .ad-schedule-modal-card,
          .ad-expanded-comunicado-card {
            width: 95% !important;
            max-width: 550px !important;
            max-height: 90vh !important;
            border-radius: 24px !important;
            overflow-y: auto !important;
          }
        }
      `}</style>
    </div>
    </>
  )
}

export default function ColaboradorComunicadosPage() {
  return (
    <Suspense fallback={<div>Carregando...</div>}>
      <ColaboradorComunicadosContent />
    </Suspense>
  )
}

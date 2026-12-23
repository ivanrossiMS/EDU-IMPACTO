'use client'
import { useSupabaseArray, invalidateCache } from '@/lib/useSupabaseCollection';
import { motion, AnimatePresence } from 'framer-motion';

import { useData } from '@/lib/dataContext'
import { apiFetch } from '@/lib/api/apiClient'
import { useState, useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { LoadingGlass } from '@/components/LoadingGlass'
import { isAlunoCursandoTurma, compareTurmasBySerie, getTurmaSerieWeight, resolveTurmaForGrupo, normalizeTurmaText } from '@/lib/studentTurmaUtils'
import { copyCollaboratorsBetweenYears } from '@/lib/turmaGrupoSyncPlanner'
import { 
  BookOpen, Users, Search, Plus, 
  ArrowLeft, ArrowRight, X, Trash2, Check,
  Layers, Link2, UserCheck, ChevronRight,
  Shield, Building, GraduationCap, DollarSign,
  Phone, FileText, Pencil, CheckCircle2, AlertCircle,
  Unlink, UserPlus, CheckSquare, Square, Filter, Sparkles,
  Copy, Calendar
} from 'lucide-react'
import { UserAvatar } from '@/components/UserAvatar'

// ─── Tipos ───────────────────────────────────────────────────────────────────
type GrupoDigital = {
  id: string;
  nome: string;
  cor: string;
  alunosIds: string[];
  colaboradoresIds: string[];
  equipesIds?: string[]; // Equipes vinculadas a este grupo de turma
  ano?: string;
  syncId?: string; // ID de sincronização com ERP
  isGlobalAccess?: boolean; // Visível a todos os usuários e com acesso a todas as turmas
  isEquipeEscolar?: boolean; // Visível a todos colaboradores
}

type EquipeGrupo = {
  id: string;
  nome: string;
  cor: string;
  icone: string; // nome do ícone
  descricao?: string;
  membrosIds: string[]; // IDs dos colaboradores/funcionários
}

// ─── Constantes ──────────────────────────────────────────────────────────────
const DEFAULT_COLORS = [
  '#4f46e5', '#7c3aed', '#ec4899', '#f43f5e', '#f97316', 
  '#eab308', '#10b981', '#06b6d4', '#3b82f6', '#64748b'
]

const ICONES_EQUIPE = [
  { id: 'Shield', label: 'Direção', icon: Shield },
  { id: 'GraduationCap', label: 'Coordenação', icon: GraduationCap },
  { id: 'FileText', label: 'Secretaria', icon: FileText },
  { id: 'DollarSign', label: 'Financeiro', icon: DollarSign },
  { id: 'Phone', label: 'Recepção', icon: Phone },
  { id: 'Building', label: 'Diretoria', icon: Building },
  { id: 'Users', label: 'Equipe', icon: Users },
  { id: 'UserCheck', label: 'Suporte', icon: UserCheck },
]

function getIconComponent(iconeId: string) {
  const found = ICONES_EQUIPE.find(i => i.id === iconeId)
  const Comp = found?.icon || Users
  return Comp
}

// ─── Sugestões pré-configuradas de equipes ────────────────────────────────────
const EQUIPES_PREDEFINIDAS = [
  { nome: 'Coordenação Pedagógica', icone: 'GraduationCap', cor: '#4f46e5' },
  { nome: 'Secretaria Escolar', icone: 'Building', cor: '#06b6d4' },
  { nome: 'Direção Escolar', icone: 'Shield', cor: '#7c3aed' },
  { nome: 'Financeiro', icone: 'DollarSign', cor: '#10b981' },
  { nome: 'Inspetores & Apoio', icone: 'Users', cor: '#f97316' },
  { nome: 'Recepção', icone: 'Phone', cor: '#f59e0b' },
]

// ─── Componente Principal ─────────────────────────────────────────────────────
export default function ADAdminTurmas() {
  const { turmas: contextTurmas = [], cfgCalendarioLetivo = [] } = useData();
  const [turmasFresh, , { refresh: refreshTurmas }] = useSupabaseArray<any>('turmas');
  const turmas = (turmasFresh && turmasFresh.length > 0) ? turmasFresh : contextTurmas;
  const [alunos] = useSupabaseArray<any>('alunos/lightweight?limit=2000');
  const [grupos, setGrupos, { loading: gruposLoading, setLocal: setLocalGrupos, refresh: refreshGrupos }] = useSupabaseArray<GrupoDigital>('agenda/grupos');
  const [equipes, setEquipes] = useSupabaseArray<EquipeGrupo>('agenda/equipes');
  const [funcionarios] = useSupabaseArray<any>('configuracoes/usuarios?type=colaboradores&limit=1000');
  const [mounted, setMounted] = useState(false);
  const autoReconcileRanRef = useRef(false);
  const manuallyDeletedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setMounted(true);
    invalidateCache('turmas');
    invalidateCache('agenda/grupos');
    refreshTurmas?.();
    refreshGrupos?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Estado de navegação ─────────────────────────────────────────────────────
  const [telaAtual, setTelaAtual] = useState<'lista' | 'detalhe-grupo'>('lista')
  const [abaLista] = useState<'turmas'>('turmas')
  const [activeGrupoId, setActiveGrupoId] = useState<string | null>(null)
  const [tabDetalheGrupo, setTabDetalheGrupo] = useState<'alunos' | 'colaboradores'>('alunos')

  // ── Estado de formulários ────────────────────────────────────────────────────
  const [anoParaImportar, setAnoParaImportar] = useState<string>('')
  const [showNovoGrupo, setShowNovoGrupo] = useState(false)
  const [showNovaEquipe, setShowNovaEquipe] = useState(false)
  const [novoNome, setNovoNome] = useState('')
  const [novoAno, setNovoAno] = useState('')
  const [novoIsGlobal, setNovoIsGlobal] = useState(false)
  const [novoIsEquipeEscolar, setNovoIsEquipeEscolar] = useState(false)
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  const [novaCor, setNovaCor] = useState(DEFAULT_COLORS[0])
  const [novoIcone, setNovoIcone] = useState('Users')
  const [novaDescricao, setNovaDescricao] = useState('')
  const [buscaAluno, setBuscaAluno] = useState('')
  const [buscaColab, setBuscaColab] = useState('')
  const [isLoaded, setIsLoaded] = useState(false)

  // ── Estado de Atribuição em Massa de Colaboradores ──────────────────────────
  const [showVincularMassa, setShowVincularMassa] = useState(false)
  const [modoMassa, setModoMassa] = useState<'vincular' | 'copiar'>('vincular')
  const [anoMassa, setAnoMassa] = useState<string>('')
  const [colabSelecionadoId, setColabSelecionadoId] = useState<string | null>(null)
  const [turmasSelecionadasIds, setTurmasSelecionadasIds] = useState<string[]>([])
  const [buscaColabMassa, setBuscaColabMassa] = useState('')
  const [buscaTurmaMassa, setBuscaTurmaMassa] = useState('')
  const [segmentoFiltroMassa, setSegmentoFiltroMassa] = useState<'todos' | 'infantil' | 'fund1' | 'fund2' | 'medio' | 'equipe'>('todos')
  const [salvandoMassa, setSalvandoMassa] = useState(false)
  const [sucessoMassa, setSucessoMassa] = useState<string | null>(null)
  // Estado de Cópia entre Anos Letivos
  const [anoOrigemCopia, setAnoOrigemCopia] = useState<string>('')
  const [anoDestinoCopia, setAnoDestinoCopia] = useState<string>('')
  const [modoCopia, setModoCopia] = useState<'merge' | 'replace'>('merge')
  const [copiaFiltrarColabs, setCopiaFiltrarColabs] = useState(false)
  const [colabsCopiaIds, setColabsCopiaIds] = useState<string[]>([])
  const [buscaColabCopia, setBuscaColabCopia] = useState('')
  const [sincronizandoErp, setSincronizandoErp] = useState(false)
  const [syncFeedback, setSyncFeedback] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null)

  // Travar o scroll da tela e da página quando o modal de vincular em massa estiver aberto
  useEffect(() => {
    if (!showVincularMassa) return;

    const originalOverflow = document.body.style.overflow;
    const originalHtmlOverflow = document.documentElement.style.overflow;
    const scrollContainer = document.querySelector('.ad-main-scroll') as HTMLElement | null;
    const originalScrollOverflow = scrollContainer?.style.overflowY || '';

    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    if (scrollContainer) {
      scrollContainer.style.overflowY = 'hidden';
    }

    return () => {
      document.body.style.overflow = originalOverflow;
      document.documentElement.style.overflow = originalHtmlOverflow;
      if (scrollContainer) {
        scrollContainer.style.overflowY = originalScrollOverflow;
      }
    };
  }, [showVincularMassa]);

  // Filtro seguro exclusivo para colaboradores ativos (garante que alunos, responsáveis e inativos jamais apareçam)
  const apenasColaboradores = useMemo(() => {
    return (funcionarios || []).filter((f: any) => {
      if (!f || !f.id || !f.nome) return false;
      if (String(f.status || 'ativo').trim().toLowerCase() === 'inativo') return false;
      const idStr = String(f.id);
      if (idStr.startsWith('virtual-') || idStr.startsWith('resp-')) return false;
      const p = String(f.perfil || '').toLowerCase();
      const c = String(f.cargo || '').toLowerCase();
      if (p.includes('aluno') || p.includes('família') || p.includes('familia') || p.includes('responsável') || p.includes('responsavel')) return false;
      if (c.includes('aluno') || c.includes('família') || c.includes('familia') || c.includes('responsável') || c.includes('responsavel')) return false;
      return true;
    });
  }, [funcionarios]);

  // ── Dados derivados ──────────────────────────────────────────────────────────
  const activeGrupo = useMemo(() => (grupos || []).find(g => g.id === activeGrupoId), [grupos, activeGrupoId])

  // Lista geral de grupos ordenados por série
  const allGruposOrdenados = useMemo(() => {
    return [...(grupos || [])].sort(compareTurmasBySerie)
  }, [grupos])

  // Anos letivos acadêmicos disponíveis (ordenados do mais recente para o mais antigo)
  const anosLetivosDisponiveis = useMemo(() => {
    const set = new Set<string>()
    ;(cfgCalendarioLetivo || []).forEach((c: any) => {
      const a = String(c?.ano ?? '').trim()
      if (a && a.toLowerCase() !== 'equipe escolar') set.add(a)
    })
    ;(grupos || []).forEach((g: any) => {
      if (g?.isEquipeEscolar) return
      const a = String(g?.ano ?? '').trim()
      if (a && a.toLowerCase() !== 'equipe escolar') set.add(a)
    })
    return Array.from(set).sort((a, b) => b.localeCompare(a))
  }, [cfgCalendarioLetivo, grupos])

  const effectiveAnoMassa = useMemo(() => {
    if (anoMassa) return anoMassa
    if (anoParaImportar) return String(anoParaImportar)
    return anosLetivosDisponiveis[0] || ''
  }, [anoMassa, anoParaImportar, anosLetivosDisponiveis])

  const isColabInGrupo = (g: GrupoDigital, colab: any): boolean => {
    if (!g || !colab) return false
    const cols = (g.colaboradoresIds || []).map(String)
    return cols.includes(String(colab.id)) || (Boolean(colab.auth_id) && cols.includes(String(colab.auth_id)))
  }

  const grupoPertenceAoAnoMassa = (g: GrupoDigital, anoSel: string): boolean => {
    if (!g) return false
    if (!anoSel) return true
    if (anoSel === 'Equipe Escolar') {
      return Boolean(g.isEquipeEscolar || String(g.ano || '').trim().toLowerCase() === 'equipe escolar')
    }
    if (g.isEquipeEscolar || String(g.ano || '').trim().toLowerCase() === 'equipe escolar') {
      return false
    }
    return String(g.ano || '').trim() === String(anoSel).trim()
  }

  // Colaborador atualmente selecionado para atribuição em massa
  const colabSelecionadoInfo = useMemo(() => {
    if (!colabSelecionadoId) return null
    return apenasColaboradores.find((f: any) => f.id === colabSelecionadoId) || null
  }, [colabSelecionadoId, apenasColaboradores])

  // Turmas originais do colaborador selecionado NO ANO LETIVO em questão (para comparar alterações sem misturar anos)
  const turmasOriginaisDoColab = useMemo(() => {
    if (!colabSelecionadoId || !colabSelecionadoInfo) return []
    return (grupos || [])
      .filter(g => grupoPertenceAoAnoMassa(g, effectiveAnoMassa) && isColabInGrupo(g, colabSelecionadoInfo))
      .map(g => g.id)
  }, [colabSelecionadoId, colabSelecionadoInfo, grupos, effectiveAnoMassa])

  const qtdAdicionadas = useMemo(() => {
    return turmasSelecionadasIds.filter(id => !turmasOriginaisDoColab.includes(id)).length
  }, [turmasSelecionadasIds, turmasOriginaisDoColab])

  const qtdRemovidas = useMemo(() => {
    return turmasOriginaisDoColab.filter(id => !turmasSelecionadasIds.includes(id)).length
  }, [turmasSelecionadasIds, turmasOriginaisDoColab])

  // Filtragem de turmas para o modal de massa (restrita ao ano letivo selecionado)
  const turmasFiltradasMassa = useMemo(() => {
    return allGruposOrdenados.filter(g => {
      if (!grupoPertenceAoAnoMassa(g, effectiveAnoMassa)) {
        return false
      }
      if (buscaTurmaMassa.trim()) {
        const q = buscaTurmaMassa.toLowerCase().trim()
        const nomeMatch = (g.nome || '').toLowerCase().includes(q)
        const anoMatch = (g.ano || '').toLowerCase().includes(q)
        if (!nomeMatch && !anoMatch) return false
      }
      if (segmentoFiltroMassa !== 'todos') {
        const peso = getTurmaSerieWeight(g)
        if (segmentoFiltroMassa === 'infantil' && (peso < 10 || peso > 59)) return false
        if (segmentoFiltroMassa === 'fund1' && (peso < 101 || peso > 105)) return false
        if (segmentoFiltroMassa === 'fund2' && (peso < 106 || peso > 109)) return false
        if (segmentoFiltroMassa === 'medio' && (peso < 200 || peso > 299)) return false
        if (segmentoFiltroMassa === 'equipe' && !g.isEquipeEscolar && peso < 900) return false
      }
      return true
    })
  }, [allGruposOrdenados, effectiveAnoMassa, buscaTurmaMassa, segmentoFiltroMassa])

  // Anos com vínculos do colaborador selecionado (para botão rápido "Copiar de {ano}" no Passo 2)
  const anosOrigemParaColabSelecionado = useMemo(() => {
    if (!colabSelecionadoInfo || !effectiveAnoMassa || effectiveAnoMassa === 'Equipe Escolar') return []
    return anosLetivosDisponiveis
      .filter(a => a !== effectiveAnoMassa)
      .map(a => {
        const linked = (grupos || []).filter(g => !g.isEquipeEscolar && String(g.ano || '').trim() === a && isColabInGrupo(g, colabSelecionadoInfo))
        return { ano: a, count: linked.length, grupos: linked }
      })
      .filter(x => x.count > 0)
  }, [colabSelecionadoInfo, effectiveAnoMassa, anosLetivosDisponiveis, grupos])

  // Prévia em tempo real da cópia em lote entre anos letivos
  const copiaPreview = useMemo(() => {
    const colabFilter: string[] = []
    if (copiaFiltrarColabs) {
      colabsCopiaIds.forEach(cid => {
        colabFilter.push(cid)
        const c = apenasColaboradores.find((f: any) => f.id === cid)
        if (c?.auth_id) colabFilter.push(String(c.auth_id))
      })
    }
    return copyCollaboratorsBetweenYears({
      grupos: grupos || [],
      sourceAno: anoOrigemCopia,
      targetAno: anoDestinoCopia,
      mode: modoCopia,
      collaboratorIds: copiaFiltrarColabs ? colabFilter : undefined,
    })
  }, [grupos, anoOrigemCopia, anoDestinoCopia, modoCopia, copiaFiltrarColabs, colabsCopiaIds, apenasColaboradores])

  // Ações do modal em massa
  const handleAbrirVincularMassa = () => {
    const defaultTargetAno = anoParaImportar && anoParaImportar !== 'Equipe Escolar'
      ? String(anoParaImportar)
      : (anosLetivosDisponiveis[0] || '')
    const defaultSourceAno = anosLetivosDisponiveis.find(a => a !== defaultTargetAno) || ''

    setAnoMassa(anoParaImportar ? String(anoParaImportar) : defaultTargetAno)
    setModoMassa('vincular')
    setColabSelecionadoId(null)
    setTurmasSelecionadasIds([])
    setBuscaColabMassa('')
    setBuscaTurmaMassa('')
    setSegmentoFiltroMassa('todos')
    setSucessoMassa(null)
    setAnoDestinoCopia(defaultTargetAno)
    setAnoOrigemCopia(defaultSourceAno)
    setModoCopia('merge')
    setCopiaFiltrarColabs(false)
    setColabsCopiaIds([])
    setBuscaColabCopia('')
    setShowVincularMassa(true)
  }

  const handleChangeAnoMassa = (novoAno: string) => {
    setAnoMassa(novoAno)
    setSucessoMassa(null)
    if (colabSelecionadoId) {
      const colab = apenasColaboradores.find((f: any) => f.id === colabSelecionadoId)
      const turmasDoColabNoAno = (grupos || [])
        .filter(g => grupoPertenceAoAnoMassa(g, novoAno) && (colab ? isColabInGrupo(g, colab) : (g.colaboradoresIds || []).includes(colabSelecionadoId)))
        .map(g => g.id)
      setTurmasSelecionadasIds(turmasDoColabNoAno)
    }
  }

  const handleSelectColabParaMassa = (id: string) => {
    setColabSelecionadoId(id)
    const colab = apenasColaboradores.find((f: any) => f.id === id)
    const turmasDoColab = (grupos || [])
      .filter(g => grupoPertenceAoAnoMassa(g, effectiveAnoMassa) && (colab ? isColabInGrupo(g, colab) : (g.colaboradoresIds || []).includes(id)))
      .map(g => g.id)
    setTurmasSelecionadasIds(turmasDoColab)
    setBuscaTurmaMassa('')
    setSegmentoFiltroMassa('todos')
  }

  const handleCopiarTurmasDeAnoParaColab = (gruposOrigem: GrupoDigital[]) => {
    const nomesOrigem = new Set(gruposOrigem.map(g => normalizeTurmaText(g.nome)).filter(Boolean))
    const idsDestinoCorrespondentes = (grupos || [])
      .filter(g => grupoPertenceAoAnoMassa(g, effectiveAnoMassa) && nomesOrigem.has(normalizeTurmaText(g.nome)))
      .map(g => g.id)
    setTurmasSelecionadasIds(prev => Array.from(new Set([...prev, ...idsDestinoCorrespondentes])))
  }

  const handleToggleTurmaMassa = (grupoId: string) => {
    setTurmasSelecionadasIds(prev => 
      prev.includes(grupoId) ? prev.filter(id => id !== grupoId) : [...prev, grupoId]
    )
  }

  const handleSelecionarTodasVisiveis = () => {
    const idsVisiveis = turmasFiltradasMassa.map(g => g.id)
    setTurmasSelecionadasIds(prev => Array.from(new Set([...prev, ...idsVisiveis])))
  }

  const handleDesmarcarTodasVisiveis = () => {
    const idsVisiveisSet = new Set(turmasFiltradasMassa.map(g => g.id))
    setTurmasSelecionadasIds(prev => prev.filter(id => !idsVisiveisSet.has(id)))
  }

  const handleSalvarVinculosMassa = async () => {
    if (!colabSelecionadoId) return
    setSalvandoMassa(true)
    try {
      const colabIdsToMatch = [colabSelecionadoId, colabSelecionadoInfo?.auth_id].filter(Boolean).map(String)
      const novosGrupos = (grupos || []).map(g => {
        // Garantir que alterações afetem APENAS os grupos do ano letivo em questão
        if (!grupoPertenceAoAnoMassa(g, effectiveAnoMassa)) {
          return g
        }
        const deveEstar = turmasSelecionadasIds.includes(g.id)
        const colsAtuais = (g.colaboradoresIds || []).map(String)
        const esta = colsAtuais.some(cid => colabIdsToMatch.includes(cid))

        if (deveEstar && !esta) {
          return { ...g, colaboradoresIds: [...colsAtuais, colabSelecionadoId] }
        } else if (!deveEstar && esta) {
          return { ...g, colaboradoresIds: colsAtuais.filter((id: string) => !colabIdsToMatch.includes(id)) }
        }
        return g
      })
      await setGrupos(novosGrupos)
      setSucessoMassa(`Vínculos de ${effectiveAnoMassa || 'turmas'} atualizados com sucesso!`)
      setTimeout(() => {
        setSucessoMassa(null)
        setShowVincularMassa(false)
        setColabSelecionadoId(null)
      }, 900)
    } catch (err) {
      console.error('Erro ao salvar vínculos em massa:', err)
    } finally {
      setSalvandoMassa(false)
    }
  }

  const handleExecutarCopiaEntreAnos = async () => {
    if (!anoOrigemCopia || !anoDestinoCopia || anoOrigemCopia === anoDestinoCopia) return
    if (copiaFiltrarColabs && colabsCopiaIds.length === 0) return
    setSalvandoMassa(true)
    try {
      await setGrupos(copiaPreview.updatedGrupos)
      setAnoMassa(anoDestinoCopia)
      setSucessoMassa(
        `Cópia concluída (${anoOrigemCopia} → ${anoDestinoCopia}): ${copiaPreview.copiedLinksCount} ${copiaPreview.copiedLinksCount === 1 ? 'vínculo aplicado' : 'vínculos aplicados'} em ${copiaPreview.matchedTurmasCount} ${copiaPreview.matchedTurmasCount === 1 ? 'turma' : 'turmas'}.`
      )
      setTimeout(() => {
        setModoMassa('vincular')
      }, 700)
    } catch (err) {
      console.error('Erro ao copiar vínculos entre anos:', err)
    } finally {
      setSalvandoMassa(false)
    }
  }

  // ── Resolver colaboradores efetivos de um grupo ───────────────────────────────
  const resolveColaboradoresGrupo = (grupo: GrupoDigital): string[] => {
    const diretos = grupo.colaboradoresIds || []

    // Apenas equipes explicitamente vinculadas via equipesIds (se houver)
    const deEquipes: string[] = []
    if (grupo.equipesIds && Array.isArray(grupo.equipesIds) && grupo.equipesIds.length > 0) {
      grupo.equipesIds.forEach(eqId => {
        const eqG = (grupos || []).find(g => g.id === eqId)
        if (eqG && eqG.colaboradoresIds) {
          deEquipes.push(...eqG.colaboradoresIds)
        } else {
          const eqOld = (equipes || []).find(e => e.id === eqId)
          if (eqOld && eqOld.membrosIds) {
            deEquipes.push(...eqOld.membrosIds)
          }
        }
      })
    }

    const todosRaw = [...diretos, ...deEquipes]

    // Mapear para o ID canônico de apenasColaboradores para evitar duplicidades se tiver id e auth_id
    const resolvedIds = todosRaw.map(rawId => {
      const u = (apenasColaboradores || []).find((f: any) => f.id === rawId || (f.auth_id && f.auth_id === rawId))
      return u?.id || rawId
    })
    return Array.from(new Set(resolvedIds))
  }

  useEffect(() => {
    if (turmas.length > 0 && (alunos || []).length > 0) setIsLoaded(true)
  }, [turmas, alunos, grupos])

  // Resolve os alunos ativos vinculados a um grupo digital respeitando rigorosamente o ano letivo
  const getAlunosDoGrupo = (g: GrupoDigital) => {
    if (!g || g.isEquipeEscolar || String(g.ano || '').trim().toLowerCase() === 'equipe escolar') {
      return []
    }
    const turmaERP = resolveTurmaForGrupo(g, turmas, g.ano)
    if (turmaERP) {
      return (alunos || []).filter((a: any) =>
        isAlunoCursandoTurma(a, turmaERP, g.ano || turmaERP?.ano, turmas)
      )
    }
    const storedIds = new Set((g.alunosIds || []).map(String))
    const hasExplicitSync = Boolean(g.syncId || String(g.id || '').startsWith('sync-'))
    return (alunos || []).filter((a: any) => {
      if (storedIds.has(String(a.id))) return true
      return !hasExplicitSync && isAlunoCursandoTurma(a, g, g.ano, turmas)
    })
  }

  // ─── Sincronização com ERP (via servidor: cria novas, atualiza existentes e remove órfãs) ──
  const runServerSync = async (options?: { ano?: string; pruneOrphans?: boolean; isAuto?: boolean }) => {
    setSincronizandoErp(true)
    if (!options?.isAuto) setSyncFeedback(null)
    try {
      const res = await apiFetch('/api/agenda/grupos/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ano: options?.ano || undefined,
          pruneOrphans: options?.pruneOrphans ?? true,
        }),
      })
      const result = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(result?.error || 'Falha ao sincronizar turmas com o ERP.')
      }

      if (Array.isArray(result.grupos)) {
        setLocalGrupos?.(result.grupos)
      }
      invalidateCache('turmas')
      invalidateCache('agenda/grupos')
      await Promise.all([refreshTurmas?.(), refreshGrupos?.()])

      const created = Number(result.createdCount || 0)
      const removed = Number(result.removedOrphansCount || 0)
      const synced = Number(result.syncedCount || 0)

      if (!options?.isAuto || created > 0 || removed > 0) {
        const partes: string[] = [`${synced} ${synced === 1 ? 'turma sincronizada' : 'turmas sincronizadas'}`]
        if (created > 0) partes.push(`${created} ${created === 1 ? 'nova adicionada' : 'novas adicionadas'}`)
        if (removed > 0) partes.push(`${removed} ${removed === 1 ? 'removida por exclusão no ERP' : 'removidas por exclusão no ERP'}`)
        setSyncFeedback({
          type: 'success',
          text: `${options?.isAuto ? 'Sincronização automática concluída' : 'Sincronização concluída'}: ${partes.join(' · ')}.`
        })
      }
    } catch (err) {
      console.error('Erro ao sincronizar ERP:', err)
      if (!options?.isAuto) {
        setSyncFeedback({ type: 'error', text: 'Erro ao sincronizar turmas com o ERP. Tente novamente.' })
      }
    } finally {
      setSincronizandoErp(false)
    }
  }

  // Reconciliação automática ao abrir Gestão de Turmas caso falte alguma turma criada no ERP ou exista grupo órfão
  useEffect(() => {
    if (autoReconcileRanRef.current || gruposLoading || sincronizandoErp) return
    if (!turmas || turmas.length === 0 || !Array.isArray(grupos)) return

    const turmaById = new Map<string, any>()
    turmas.forEach((t: any) => {
      if (t?.id != null) turmaById.set(String(t.id).trim(), t)
    })

    const syncedTurmaIdsPresent = new Set<string>()
    let hasOrphanOrStale = false

    for (const g of grupos) {
      if (!g || g.isEquipeEscolar || String(g.ano || '').trim().toLowerCase() === 'equipe escolar') continue
      const syncRaw = g.syncId || (String(g.id || '').startsWith('sync-') ? String(g.id) : '')
      const syncTurmaId = syncRaw ? String(syncRaw).replace(/^sync-/, '').trim() : ''
      if (!syncTurmaId) continue

      syncedTurmaIdsPresent.add(syncTurmaId)
      const erpTurma = turmaById.get(syncTurmaId)
      if (!erpTurma) {
        hasOrphanOrStale = true
        break
      }
      if (
        String(g.nome || '').trim() !== String(erpTurma.nome || '').trim() ||
        String(g.ano || '').trim() !== String(erpTurma.ano || '').trim()
      ) {
        hasOrphanOrStale = true
        break
      }
    }

    const hasMissingTurma = turmas.some((t: any) => {
      const tId = String(t.id || '').trim()
      if (!tId) return false
      if (manuallyDeletedIdsRef.current.has(tId) || manuallyDeletedIdsRef.current.has(`sync-${tId}`)) return false
      return !syncedTurmaIdsPresent.has(tId)
    })

    if (hasMissingTurma || hasOrphanOrStale) {
      autoReconcileRanRef.current = true
      runServerSync({ pruneOrphans: true, isAuto: true })
    } else {
      autoReconcileRanRef.current = true
    }
  }, [turmas, grupos, gruposLoading, sincronizandoErp]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleAutoSync = async () => {
    if (!turmas?.length) return
    if (anoParaImportar === 'Equipe Escolar') {
      setSyncFeedback({ type: 'info', text: 'Selecione um ano letivo ou "Todos Anos" para sincronizar turmas do ERP.' })
      return
    }
    const anoFiltro = anoParaImportar ? String(anoParaImportar).trim() : undefined
    await runServerSync({ ano: anoFiltro, pruneOrphans: true, isAuto: false })
  }

  // ─── Ações de Grupo de Turma ─────────────────────────────────────────────────
  const excluirGrupo = (id: string) => {
    if (confirm('Tem certeza que deseja excluir este grupo digital?')) {
      const target = (grupos || []).find(g => g.id === id)
      manuallyDeletedIdsRef.current.add(id)
      if (target?.syncId) manuallyDeletedIdsRef.current.add(String(target.syncId).replace(/^sync-/, ''))
      setGrupos((grupos || []).filter(g => g.id !== id))
      setTelaAtual('lista')
    }
  }

  const adicionarAluno = (id: string) => {
    if (!activeGrupo || (activeGrupo.alunosIds || []).includes(id)) return
    setGrupos((grupos || []).map(g => g.id === activeGrupo.id ? { ...g, alunosIds: [...(g.alunosIds || []), id] } : g))
    setBuscaAluno('')
  }

  const removerAluno = (id: string) => {
    if (!activeGrupo) return
    setGrupos((grupos || []).map(g => g.id === activeGrupo.id ? { ...g, alunosIds: (g.alunosIds || []).filter(aid => aid !== id) } : g))
  }

  const adicionarColaboradorDireto = (id: string) => {
    if (!activeGrupo || (activeGrupo.colaboradoresIds || []).includes(id)) return
    setGrupos((grupos || []).map(g => g.id === activeGrupo.id ? { ...g, colaboradoresIds: [...(g.colaboradoresIds || []), id] } : g))
    setBuscaColab('')
  }

  const removerColaboradorDireto = (id: string) => {
    if (!activeGrupo) return
    const colabInfo = (apenasColaboradores || []).find((f: any) => f.id === id || f.auth_id === id)
    const removeIds = [id, colabInfo?.id, colabInfo?.auth_id].filter(Boolean)
    setGrupos((grupos || []).map(g => g.id === activeGrupo.id ? { ...g, colaboradoresIds: (g.colaboradoresIds || []).filter(c => !removeIds.includes(c)) } : g))
  }

  // Busca colaboradores
  const searchResultsAlunos = buscaAluno.length > 2 ? (alunos || []).filter(a => a.nome.toLowerCase().includes(buscaAluno.toLowerCase())).slice(0, 5) : []
  const searchResultsColabs = buscaColab.length > 0 ? (apenasColaboradores || []).filter((f: any) => f.nome.toLowerCase().includes(buscaColab.toLowerCase())).slice(0, 10) : []

  if (!isLoaded) return (
    <div className="flex items-center justify-center h-full text-slate-500 font-medium">
      <LoadingGlass />
    </div>
  )



  // ═══════════════════════════════════════════════════════════════════
  // TELA DETALHE DO GRUPO DE TURMA
  // ═══════════════════════════════════════════════════════════════════
  if (telaAtual === 'detalhe-grupo' && activeGrupo) {
    // Filtrar para exibir apenas alunos cuja turma CURSANDO seja este grupo/turma (ignora turmas de HISTÓRICO ANTERIOR e outros anos letivos)
    const alunosVinculados = getAlunosDoGrupo(activeGrupo)
    const colsDiretos = (apenasColaboradores || []).filter((u: any) => (activeGrupo.colaboradoresIds || []).includes(u.id) || (u.auth_id && (activeGrupo.colaboradoresIds || []).includes(u.auth_id)))
    const todosCols = resolveColaboradoresGrupo(activeGrupo)
    const todosFuncionarios = (apenasColaboradores || []).filter((u: any) => todosCols.includes(u.id) || (u.auth_id && todosCols.includes(u.auth_id)))

    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        {/* Header */}
        <div className="ad-turmas-detalhe-header" style={{ marginBottom: 32, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            <button onClick={() => { setTelaAtual('lista'); }} style={{ width: 44, height: 44, borderRadius: 22, border: '1px solid hsl(var(--border-subtle))', background: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
              <ArrowLeft size={20} />
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 12, height: 12, borderRadius: 6, background: activeGrupo.cor, flexShrink: 0 }} />
              <div>
                <h2 style={{ fontSize: 24, fontWeight: 900, fontFamily: 'Outfit, sans-serif', textTransform: 'uppercase', margin: 0, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  {activeGrupo.nome}
                  {activeGrupo.ano && !activeGrupo.isEquipeEscolar && <span style={{ fontSize: 12, padding: '3px 9px', background: 'rgba(15, 23, 42, 0.06)', color: '#475569', borderRadius: 20, textTransform: 'none', fontWeight: 700, letterSpacing: 'normal' }}>{activeGrupo.ano}</span>}
                  {activeGrupo.isEquipeEscolar && <span style={{ fontSize: 12, padding: '3px 9px', background: 'rgba(79, 70, 229, 0.1)', color: '#4f46e5', borderRadius: 20, textTransform: 'none', fontWeight: 700, letterSpacing: 'normal' }}>Equipe Escolar</span>}
                </h2>
                <p style={{ color: 'hsl(var(--text-muted))', fontSize: 13, margin: 0 }}>{alunosVinculados.length} alunos · {todosFuncionarios.length} colaboradores</p>
              </div>
            </div>
          </div>
          <div className="ad-turmas-detalhe-header-actions" style={{ display: 'flex', gap: 12 }}>
            <button onClick={() => { setEditingGroupId(activeGrupo.id); setNovoNome(activeGrupo.nome); setNovoAno(activeGrupo.ano || ''); setNovaCor(activeGrupo.cor); setNovoIsGlobal(!!activeGrupo.isGlobalAccess); setNovoIsEquipeEscolar(!!activeGrupo.isEquipeEscolar); setShowNovoGrupo(true); }} className="btn btn-secondary" style={{ border: '1px solid hsl(var(--border-subtle))', background: 'white', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Pencil size={16} /> Editar Grupo
            </button>
            <button onClick={() => excluirGrupo(activeGrupo.id)} className="btn btn-secondary" style={{ color: '#ef4444', border: '1px solid rgba(239,68,68,0.2)', background: 'rgba(239,68,68,0.05)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Trash2 size={16} /> Excluir Grupo
            </button>
          </div>
        </div>

        <div className="ad-turmas-detalhe-grid" style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: 24, flex: 1 }}>
          {/* Tabs */}
          <div className="ad-turmas-detalhe-tabs" style={{ background: 'white', border: '1px solid hsl(var(--border-subtle))', borderRadius: 24, padding: 12, display: 'flex', flexDirection: 'column', gap: 6, height: 'fit-content' }}>
            {[
              { id: 'alunos', label: 'Alunos', count: alunosVinculados.length, icon: Users, color: '#6366f1' },
              { id: 'colaboradores', label: 'Colaboradores', count: colsDiretos.length, icon: UserCheck, color: '#10b981' },
            ].map(t => {
              const IconT = t.icon
              const isActive = tabDetalheGrupo === t.id as any
              return (
                <div key={t.id} onClick={() => setTabDetalheGrupo(t.id as any)} style={{ padding: '12px 14px', borderRadius: 14, display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: isActive ? `${t.color}12` : 'transparent', color: isActive ? t.color : 'hsl(var(--text-muted))', transition: 'all 0.2s', position: 'relative' }}>
                  <IconT size={16} strokeWidth={isActive ? 2.5 : 2} />
                  <span style={{ fontWeight: isActive ? 800 : 600, fontSize: 14, flex: 1 }}>{t.label}</span>
                  <span style={{ fontSize: 11, fontWeight: 700, background: isActive ? `${t.color}20` : 'rgba(0,0,0,0.05)', color: isActive ? t.color : 'hsl(var(--text-muted))', padding: '2px 7px', borderRadius: 8 }}>{t.count}</span>
                </div>
              )
            })}

            {/* Resumo visual */}
            <div className="ad-turmas-detalhe-resumo" style={{ marginTop: 16, padding: '14px', borderRadius: 14, background: 'rgba(0,0,0,0.02)', border: '1px solid hsl(var(--border-subtle))' }}>
              <p style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>Resumo</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <span style={{ color: 'hsl(var(--text-muted))' }}>Colaboradores</span>
                  <strong>{todosFuncionarios.length}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <span style={{ color: 'hsl(var(--text-muted))' }}>Alunos</span>
                  <strong>{alunosVinculados.length}</strong>
                </div>
              </div>
            </div>
          </div>

          {/* Content Area */}
          <div style={{ background: 'white', border: '1px solid hsl(var(--border-subtle))', borderRadius: 24, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

            {/* ── Tab ALUNOS ────────────────────────────────── */}
            {tabDetalheGrupo === 'alunos' && (
              <>
                <div style={{ padding: '28px 28px 0' }}>
                  <h3 style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>Alunos Participantes</h3>
                  <p style={{ color: 'hsl(var(--text-muted))', fontSize: 13, marginBottom: 20 }}>Famílias que recebem mensagens deste canal digital.</p>
                  <div style={{ position: 'relative', width: '100%', maxWidth: 460, marginBottom: 20 }}>
                    <Search size={15} style={{ position: 'absolute', left: 14, top: 12, color: 'hsl(var(--text-muted))' }} />
                    <input className="form-input" placeholder="Adicionar aluno extra..." value={buscaAluno} onChange={e => setBuscaAluno(e.target.value)} style={{ paddingLeft: 40, width: '100%', borderRadius: 12 }} />
                    {searchResultsAlunos.length > 0 && (
                      <div style={{ position: 'absolute', top: 46, left: 0, right: 0, background: 'white', border: '1px solid hsl(var(--border-subtle))', borderRadius: 12, overflow: 'hidden', boxShadow: '0 16px 32px rgba(0,0,0,0.1)', zIndex: 100 }}>
                        {searchResultsAlunos.map((a: any) => (
                          <div key={a.id} onClick={() => adicionarAluno(a.id)} style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid hsl(var(--border-subtle))', cursor: 'pointer' }}>
                            <div style={{ fontWeight: 700, fontSize: 13 }}>{a.nome}</div>
                            {(activeGrupo.alunosIds || []).includes(a.id) ? <Check size={14} color="#10b981" /> : <Plus size={14} />}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ padding: '0 28px 28px', flex: 1, overflowY: 'auto' }}>
                  {alunosVinculados.length === 0 ? (
                    <div style={{ padding: '40px 0', textAlign: 'center', color: 'hsl(var(--text-muted))' }}>
                      <Users size={36} style={{ opacity: 0.2, marginBottom: 12 }} />
                      <p>Nenhum aluno vinculado.</p>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gap: 8 }}>
                      {alunosVinculados.map((a: any) => (
                        <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'rgba(0,0,0,0.02)', borderRadius: 12 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            {a.foto ? <img src={a.foto} alt={a.nome} style={{ width: 36, height: 36, borderRadius: 10, objectFit: 'cover' }} /> : (
                              <div style={{ width: 36, height: 36, borderRadius: 10, background: 'hsl(var(--bg-muted))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 13, color: 'hsl(var(--text-muted))' }}>{a.nome?.[0]?.toUpperCase() || '?'}</div>
                            )}
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 14 }}>{a.nome}</div>
                              <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>{a.turma}</div>
                            </div>
                          </div>
                          <button onClick={() => removerAluno(a.id)} style={{ width: 30, height: 30, borderRadius: 8, background: 'rgba(239,68,68,0.08)', border: 'none', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                            <X size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* ── Tab COLABORADORES ─────────────────────────── */}
            {tabDetalheGrupo === 'colaboradores' && (
              <>
                <div style={{ padding: '28px 28px 0' }}>
                  <h3 style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>Colaboradores</h3>
                  <p style={{ color: 'hsl(var(--text-muted))', fontSize: 13, marginBottom: 20 }}>Adicione colaboradores vinculados a esta turma.</p>
                  <div style={{ position: 'relative', width: '100%', maxWidth: 460, marginBottom: 20 }}>
                    <Search size={15} style={{ position: 'absolute', left: 14, top: 12, color: 'hsl(var(--text-muted))' }} />
                    <input className="form-input" placeholder="Buscar colaborador..." value={buscaColab} onChange={e => setBuscaColab(e.target.value)} style={{ paddingLeft: 40, width: '100%', borderRadius: 12 }} />
                    {searchResultsColabs.length > 0 && (
                      <div style={{ position: 'absolute', top: 46, left: 0, right: 0, background: 'white', border: '1px solid hsl(var(--border-subtle))', borderRadius: 12, overflow: 'hidden', boxShadow: '0 16px 32px rgba(0,0,0,0.1)', zIndex: 100 }}>
                        {searchResultsColabs.map((f: any) => (
                          <div key={f.id} onClick={() => adicionarColaboradorDireto(f.id)} style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid hsl(var(--border-subtle))', cursor: 'pointer' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <UserAvatar userId={f.id} name={f.nome} size={30} fotoUrl={f.foto || f.fotoUrl || f.avatarUrl} />
                              <div>
                                <div style={{ fontWeight: 700, fontSize: 13 }}>{f.nome}</div>
                                <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>{f.cargo}</div>
                              </div>
                            </div>
                            {(activeGrupo.colaboradoresIds || []).includes(f.id) ? <Check size={14} color="#10b981" /> : <Plus size={14} />}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ padding: '0 28px 28px', flex: 1, overflowY: 'auto' }}>
                  {colsDiretos.length === 0 ? (
                    <div style={{ padding: '40px 0', textAlign: 'center', color: 'hsl(var(--text-muted))' }}>
                      <UserCheck size={36} style={{ opacity: 0.2, marginBottom: 12 }} />
                      <p>Nenhum colaborador direto.</p>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gap: 8 }}>
                      {colsDiretos.map((u: any) => (
                        <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'rgba(0,0,0,0.02)', borderRadius: 12 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <UserAvatar userId={u.id} name={u.nome} size={36} fotoUrl={u.foto || u.fotoUrl || u.avatarUrl} />
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 14 }}>{u.nome}</div>
                              <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>{u.cargo || 'Colaborador'}</div>
                            </div>
                          </div>
                          <button onClick={() => removerColaboradorDireto(u.id)} style={{ width: 30, height: 30, borderRadius: 8, background: 'rgba(239,68,68,0.08)', border: 'none', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                            <X size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
        <AnimatePresence>
          {showNovoGrupo && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15,23,42,0.85)', backdropFilter: 'none', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <motion.div initial={{ scale: 0.95, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 10 }} style={{ background: 'white', borderRadius: 24, width: 440, padding: 32, boxShadow: '0 24px 64px rgba(0,0,0,0.15)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                  <h3 style={{ fontSize: 22, fontWeight: 900, margin: 0 }}>Editar Grupo Digital</h3>
                  <button onClick={() => { setShowNovoGrupo(false); setNovoAno(''); setEditingGroupId(null); }} style={{ width: 32, height: 32, borderRadius: 16, border: '1px solid hsl(var(--border-subtle))', background: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={14} /></button>
                </div>
                <form onSubmit={e => { e.preventDefault(); if (editingGroupId) { setGrupos((grupos || []).map(g => g.id === editingGroupId ? { ...g, nome: novoNome, cor: novaCor, ano: novoAno, isGlobalAccess: novoIsGlobal, isEquipeEscolar: novoIsEquipeEscolar } : g)) } setNovoNome(''); setNovoAno(''); setNovoIsGlobal(false); setNovoIsEquipeEscolar(false); setEditingGroupId(null); setShowNovoGrupo(false) }} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  <input className="form-input" placeholder="Nome do Grupo" autoFocus value={novoNome} onChange={e => setNovoNome(e.target.value)} required />
                  
                  <div>
                    <p style={{ fontSize: 12, fontWeight: 700, marginBottom: 10, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Ano Letivo</p>
                    <select 
                      className="form-input" 
                      value={novoAno} 
                      onChange={e => setNovoAno(e.target.value)}
                      style={{ width: '100%', borderRadius: 12, fontSize: 14 }}
                    >
                      <option value="">Todos / Sem Ano Letivo</option>
                      {cfgCalendarioLetivo.map((c: any) => (
                        <option key={c.ano} value={c.ano}>{c.ano}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <p style={{ fontSize: 12, fontWeight: 700, marginBottom: 10, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Cor</p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {DEFAULT_COLORS.map(c => (
                        <div key={c} onClick={() => setNovaCor(c)} style={{ width: 32, height: 32, borderRadius: 16, background: c, cursor: 'pointer', border: novaCor === c ? `3px solid ${c}` : '3px solid transparent', boxShadow: novaCor === c ? `0 0 0 2px white, 0 0 0 4px ${c}` : 'none', transition: 'all 0.15s' }} />
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', background: 'rgba(99,102,241,0.05)', borderRadius: 14, border: '1px solid rgba(99,102,241,0.1)' }}>
                    <input 
                      type="checkbox" 
                      id="isGlobalAccessEdit" 
                      checked={novoIsGlobal} 
                      onChange={e => setNovoIsGlobal(e.target.checked)}
                      style={{ width: 18, height: 18, cursor: 'pointer' }}
                    />
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <label htmlFor="isGlobalAccessEdit" style={{ fontSize: 14, fontWeight: 800, color: '#1e293b', cursor: 'pointer' }}>Acesso Global</label>
                      <span style={{ fontSize: 11, color: '#64748b' }}>Visível a todos usuários e tem acesso a todas turmas (menos comunicados, só se for destinatário).</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', background: 'rgba(234,179,8,0.05)', borderRadius: 14, border: '1px solid rgba(234,179,8,0.1)' }}>
                    <input 
                      type="checkbox" 
                      id="isEquipeEscolarEdit" 
                      checked={novoIsEquipeEscolar} 
                      onChange={e => setNovoIsEquipeEscolar(e.target.checked)}
                      style={{ width: 18, height: 18, cursor: 'pointer' }}
                    />
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <label htmlFor="isEquipeEscolarEdit" style={{ fontSize: 14, fontWeight: 800, color: '#1e293b', cursor: 'pointer' }}>Equipe Escolar</label>
                      <span style={{ fontSize: 11, color: '#64748b' }}>Visível a todos os colaboradores para envio de comunicados/momentos.</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                    <button type="button" onClick={() => { setShowNovoGrupo(false); setNovoAno(''); setNovoIsGlobal(false); setNovoIsEquipeEscolar(false); setEditingGroupId(null); }} className="btn btn-secondary">Cancelar</button>
                    <button type="submit" className="btn btn-primary" style={{ background: novaCor, border: 'none' }}>Salvar Alterações</button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    )
  }

  // ═══════════════════════════════════════════════════════════════════
  // TELA PRINCIPAL — Lista de Turmas / Lista de Equipes
  // ═══════════════════════════════════════════════════════════════════
  return (
    <div>
      <style dangerouslySetInnerHTML={{__html: `
        @media (max-width: 768px) {
          .ad-turmas-header {
            flex-direction: column !important;
            align-items: flex-start !important;
            gap: 14px !important;
            margin-bottom: 20px !important;
          }
          .ad-turmas-header h2 {
            font-size: 22px !important;
            line-height: 1.2 !important;
          }
          .ad-turmas-header p {
            font-size: 13px !important;
          }
          .ad-turmas-actions {
            width: 100% !important;
            flex-wrap: wrap !important;
            gap: 8px !important;
            justify-content: flex-start !important;
          }
          .ad-turmas-actions select,
          .ad-turmas-actions button {
            flex: 1 1 calc(50% - 8px) !important;
            justify-content: center !important;
            font-size: 12px !important;
            padding: 8px 10px !important;
          }
          .ad-turmas-table-wrap {
            display: none !important;
          }
          .ad-turmas-cards-wrap {
            display: flex !important;
            flex-direction: column !important;
            gap: 10px !important;
          }
          .ad-turmas-detalhe-header {
            flex-direction: column !important;
            align-items: flex-start !important;
            gap: 14px !important;
            margin-bottom: 20px !important;
          }
          .ad-turmas-detalhe-header-actions {
            width: 100% !important;
            justify-content: flex-start !important;
          }
          .ad-turmas-detalhe-grid {
            grid-template-columns: 1fr !important;
            gap: 16px !important;
          }
          .ad-turmas-detalhe-tabs {
            flex-direction: row !important;
            overflow-x: auto !important;
            padding: 8px !important;
            border-radius: 16px !important;
          }
          .ad-turmas-detalhe-tabs > div {
            flex: 1 !important;
            justify-content: center !important;
            white-space: nowrap !important;
          }
          .ad-turmas-detalhe-resumo {
            display: none !important;
          }
        }
        @media (min-width: 769px) {
          .ad-turmas-cards-wrap {
            display: none !important;
          }
        }
      `}} />

      {/* ── Header ──────────────────────────────────────────────── */}
      <div className="ad-turmas-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 32 }}>
        <div>
          <h2 style={{ fontSize: 32, fontWeight: 900, fontFamily: 'Outfit, sans-serif', textTransform: 'uppercase', letterSpacing: '-0.02em', margin: 0 }}>Gestão de Turmas</h2>
          <p style={{ color: 'hsl(var(--text-muted))', marginTop: 4 }}>Organize grupos digitais de turmas para comunicação eficiente.</p>
        </div>
        <div className="ad-turmas-actions" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <select className="form-input" style={{ width: 150, borderRadius: 20, fontSize: 13 }} value={anoParaImportar} onChange={e => setAnoParaImportar(e.target.value)}>
            <option value="">Todos Anos</option>
            {cfgCalendarioLetivo.map((c: any) => <option key={c.ano} value={c.ano}>{c.ano}</option>)}
            <option value="Equipe Escolar">Equipe Escolar</option>
          </select>
          <motion.button 
            whileHover={{ scale: 1.04 }} 
            whileTap={{ scale: 0.96 }} 
            onClick={handleAbrirVincularMassa} 
            className="btn btn-secondary" 
            style={{ display: 'flex', alignItems: 'center', gap: 8, borderRadius: 20, fontWeight: 700, border: '1.5px solid #c7d2fe', background: 'rgba(99, 102, 241, 0.08)', color: '#4f46e5' }}
            title="Selecionar um colaborador e atribuir múltiplas turmas de uma vez"
          >
            <UserPlus size={16} /> Vincular em Massa
          </motion.button>
          <button onClick={handleAutoSync} disabled={sincronizandoErp} className="btn btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: 8, borderRadius: 20, fontWeight: 700, opacity: sincronizandoErp ? 0.7 : 1 }}>
            <DownloadCloud size={16} /> {sincronizandoErp ? 'Sincronizando...' : 'Sincronizar ERP'}
          </button>
          <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} onClick={() => { setEditingGroupId(null); setNovoNome(''); setNovoAno(''); setNovaCor(DEFAULT_COLORS[0]); setNovoIsGlobal(false); setNovoIsEquipeEscolar(false); setShowNovoGrupo(true) }} className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: 8, borderRadius: 20, background: 'linear-gradient(135deg, #4f46e5, #7c3aed)', border: 'none', fontWeight: 800 }}>
            <Plus size={16} /> Novo Grupo
          </motion.button>
        </div>
      </div>

      {syncFeedback && (
        <div style={{
          marginBottom: 20,
          padding: '12px 16px',
          borderRadius: 14,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          fontSize: 13,
          fontWeight: 700,
          background: syncFeedback.type === 'success' ? 'rgba(16, 185, 129, 0.1)' : syncFeedback.type === 'error' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(99, 102, 241, 0.1)',
          border: `1px solid ${syncFeedback.type === 'success' ? 'rgba(16, 185, 129, 0.25)' : syncFeedback.type === 'error' ? 'rgba(239, 68, 68, 0.25)' : 'rgba(99, 102, 241, 0.25)'}`,
          color: syncFeedback.type === 'success' ? '#047857' : syncFeedback.type === 'error' ? '#dc2626' : '#4338ca'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {syncFeedback.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{syncFeedback.text}</span>
          </div>
          <button type="button" onClick={() => setSyncFeedback(null)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'inherit', display: 'flex', alignItems: 'center' }}>
            <X size={15} />
          </button>
        </div>
      )}

      {/* ── ABA TURMAS ──────────────────────────────────────────────────────── */}
      {abaLista === 'turmas' && (() => {
        // Agrupar turmas por ano letivo
        const gruposPorAno: Record<string, GrupoDigital[]> = {};
        ;(grupos || []).forEach(g => {
          const turmaERP = resolveTurmaForGrupo(g, turmas)
          const ano = g.ano !== undefined && g.ano !== null ? String(g.ano).trim() : (turmaERP?.ano ? String(turmaERP.ano) : '')
          const grupoAno = g.isEquipeEscolar ? 'Equipe Escolar' : (ano || 'Outros / Sem Ano Letivo')
          if (!gruposPorAno[grupoAno]) gruposPorAno[grupoAno] = []
          gruposPorAno[grupoAno].push(g)
        });

        // Garantir que equipes de agenda/equipes apareçam em Equipe Escolar caso ainda não estejam em grupos
        ;(equipes || []).forEach((eq: any) => {
          if (!gruposPorAno['Equipe Escolar']) gruposPorAno['Equipe Escolar'] = []
          const jaExiste = gruposPorAno['Equipe Escolar'].some(g => g.id === eq.id || g.nome === eq.nome)
          if (!jaExiste) {
            gruposPorAno['Equipe Escolar'].push({
              id: eq.id,
              nome: eq.nome,
              cor: eq.cor || '#4f46e5',
              alunosIds: [],
              colaboradoresIds: eq.membrosIds || [],
              ano: 'Equipe Escolar',
              isEquipeEscolar: true
            })
          }
        })

        // Ordenar anos em ordem decrescente (2027, 2026, etc.), deixando Equipe Escolar e "Outros" organizados
        let anosOrdenados = Object.keys(gruposPorAno).sort((a, b) => {
          if (a === 'Equipe Escolar') return 1;
          if (b === 'Equipe Escolar') return -1;
          if (a === 'Outros / Sem Ano Letivo') return 1;
          if (b === 'Outros / Sem Ano Letivo') return -1;
          return b.localeCompare(a);
        })

        if (anoParaImportar) {
          const anoFiltrado = String(anoParaImportar)
          anosOrdenados = [anoFiltrado]
          
          if (!gruposPorAno[anoFiltrado]) gruposPorAno[anoFiltrado] = []
          
          const gruposSemAno = gruposPorAno['Outros / Sem Ano Letivo'] || []
          gruposSemAno.forEach(g => {
            if (!gruposPorAno[anoFiltrado].some(existing => existing.id === g.id)) {
              gruposPorAno[anoFiltrado].push(g)
            }
          })
        }

        // Ordenar as turmas de cada ano rigorosamente por ordem de série / nível escolar
        Object.keys(gruposPorAno).forEach(chave => {
          gruposPorAno[chave].sort(compareTurmasBySerie)
        })

        if ((grupos || []).length === 0) {
          return (
            <div style={{ background: 'white', borderRadius: 24, border: '1px solid hsl(var(--border-subtle))', overflow: 'hidden', boxShadow: '0 4px 24px rgba(0,0,0,0.02)', padding: '60px 0', textAlign: 'center' }}>
              <BookOpen size={40} color="hsl(var(--text-muted))" style={{ opacity: 0.2, marginBottom: 16 }} />
              <p style={{ color: 'hsl(var(--text-muted))' }}>Nenhum grupo encontrado. Clique em "Sincronizar ERP".</p>
            </div>
          )
        }

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
            {anosOrdenados.map(ano => (
              <div key={ano}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                  <div style={{ padding: '6px 16px', background: 'hsl(var(--bg-muted))', borderRadius: 20, fontSize: 12, fontWeight: 800, color: 'hsl(var(--text-main))', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    {ano === 'Equipe Escolar' ? 'Equipe Escolar' : `Ano Letivo: ${ano}`}
                  </div>
                  <div style={{ flex: 1, height: 1, background: 'hsl(var(--border-subtle))' }} />
                </div>
                
                {/* Desktop Table View */}
                <div className="ad-turmas-table-wrap" style={{ background: 'white', borderRadius: 24, border: '1px solid hsl(var(--border-subtle))', overflow: 'hidden', boxShadow: '0 4px 24px rgba(0,0,0,0.02)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid hsl(var(--border-subtle))', background: 'rgba(0,0,0,0.01)' }}>
                        {['Grupo / Turma', ano === 'Equipe Escolar' ? null : 'Alunos', 'Colaboradores', 'Status', ''].filter(Boolean).map(h => (
                          <th key={h as string} style={{ padding: '14px 20px', fontSize: 10, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{h as string}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {gruposPorAno[ano].map(g => {
                        const todosColabs = resolveColaboradoresGrupo(g).filter(colId => (apenasColaboradores || []).some((f: any) => f.id === colId || (f.auth_id && f.auth_id === colId)))
                        const alunosDoGrupoCount = getAlunosDoGrupo(g).length

                        return (
                          <tr key={g.id} onClick={() => { setActiveGrupoId(g.id); setTelaAtual('detalhe-grupo'); setTabDetalheGrupo('alunos') }} style={{ borderBottom: '1px solid hsl(var(--border-subtle))', cursor: 'pointer', transition: 'background 0.15s' }}
                            onMouseEnter={e => e.currentTarget.style.background = 'rgba(99,102,241,0.02)'}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                            <td style={{ padding: '16px 20px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                                <div style={{ width: 40, height: 40, borderRadius: 12, background: g.cor, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', boxShadow: `0 4px 12px ${g.cor}40` }}>
                                  <BookOpen size={18} />
                                </div>
                                <div>
                                  <div style={{ fontWeight: 800, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                                    {g.nome}
                                    {g.isEquipeEscolar && <span style={{ fontSize: 10, padding: '2px 8px', background: 'rgba(79, 70, 229, 0.1)', color: '#4f46e5', borderRadius: 10, fontWeight: 700 }}>Equipe Escolar</span>}
                                  </div>
                                  <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>Mural Digital Ativo</div>
                                </div>
                              </div>
                            </td>
                            {ano !== 'Equipe Escolar' && (
                              <td style={{ padding: '16px 20px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <Users size={14} color="hsl(var(--text-muted))" />
                                  <span style={{ fontWeight: 700, fontSize: 14 }}>{alunosDoGrupoCount}</span>
                                </div>
                              </td>
                            )}
                            <td style={{ padding: '16px 20px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: -6 }}>
                                {todosColabs.slice(0, 4).map((colId, idx) => {
                                  const info = (apenasColaboradores || []).find((f: any) => f.id === colId || (f.auth_id && f.auth_id === colId))
                                  return <div key={colId} style={{ marginLeft: idx > 0 ? -10 : 0, border: '2px solid white', borderRadius: '50%', zIndex: 10 - idx }}><UserAvatar userId={colId} name={info?.nome || 'C'} size={28} fotoUrl={info?.foto || info?.fotoUrl || info?.avatarUrl} /></div>
                                })}
                                {todosColabs.length > 4 && <div style={{ marginLeft: -10, width: 28, height: 28, borderRadius: 14, background: 'hsl(var(--bg-muted))', border: '2px solid white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 800 }}>+{todosColabs.length - 4}</div>}
                                {todosColabs.length === 0 && <span style={{ fontSize: 12, color: 'hsl(var(--text-muted))', fontStyle: 'italic' }}>Nenhum</span>}
                              </div>
                            </td>
                            <td style={{ padding: '16px 20px' }}>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 9px', borderRadius: 100, background: 'rgba(16,185,129,0.1)', color: '#10b981', fontSize: 11, fontWeight: 800 }}>
                                <Check size={11} strokeWidth={3} /> Sincronizado
                              </div>
                            </td>
                            <td style={{ padding: '16px 20px', textAlign: 'right' }}>
                              <button className="btn btn-secondary btn-sm" style={{ padding: '5px 12px', borderRadius: 10, fontSize: 12, fontWeight: 700 }}>Gerenciar</button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards View */}
                <div className="ad-turmas-cards-wrap">
                  {gruposPorAno[ano].map(g => {
                    const todosColabs = resolveColaboradoresGrupo(g).filter(colId => (apenasColaboradores || []).some((f: any) => f.id === colId || (f.auth_id && f.auth_id === colId)))
                    const alunosDoGrupoCount = getAlunosDoGrupo(g).length

                    return (
                      <div
                        key={g.id}
                        onClick={() => { setActiveGrupoId(g.id); setTelaAtual('detalhe-grupo'); setTabDetalheGrupo('alunos') }}
                        style={{
                          background: '#ffffff',
                          borderRadius: 16,
                          border: '1px solid hsl(var(--border-subtle))',
                          padding: '14px 16px',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                          boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <div style={{ width: 40, height: 40, borderRadius: 12, background: g.cor, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', flexShrink: 0, boxShadow: `0 4px 12px ${g.cor}40` }}>
                              <BookOpen size={18} />
                            </div>
                            <div>
                              <div style={{ fontWeight: 800, fontSize: 15, color: 'hsl(var(--text-main))', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                {g.nome}
                                {g.isEquipeEscolar && <span style={{ fontSize: 10, padding: '2px 7px', background: 'rgba(79, 70, 229, 0.1)', color: '#4f46e5', borderRadius: 8, fontWeight: 700 }}>Equipe Escolar</span>}
                              </div>
                              <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', marginTop: 1 }}>Mural Digital Ativo</div>
                            </div>
                          </div>
                          <ChevronRight size={18} color="hsl(var(--text-muted))" />
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid hsl(var(--border-subtle))', paddingTop: 10 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                            {ano !== 'Equipe Escolar' && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: 'hsl(var(--text-secondary))' }}>
                                <Users size={14} color="#6366f1" />
                                <span>{alunosDoGrupoCount} alunos</span>
                              </div>
                            )}
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: 'hsl(var(--text-secondary))' }}>
                              <UserCheck size={14} color="#10b981" />
                              <span>{todosColabs.length} colab.</span>
                            </div>
                          </div>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 8px', borderRadius: 100, background: 'rgba(16,185,129,0.1)', color: '#10b981', fontSize: 10, fontWeight: 800 }}>
                            <Check size={10} strokeWidth={3} /> Sincronizado
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )
      })()}


      {/* ── Modal Novo Grupo de Turma ─────────────────────────── */}
      <AnimatePresence>
        {showNovoGrupo && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15,23,42,0.85)', backdropFilter: 'none', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <motion.div initial={{ scale: 0.95, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 10 }} style={{ background: 'white', borderRadius: 24, width: 440, padding: 32, boxShadow: '0 24px 64px rgba(0,0,0,0.15)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                <h3 style={{ fontSize: 22, fontWeight: 900, margin: 0 }}>{editingGroupId ? 'Editar Grupo Digital' : 'Criar Grupo Digital'}</h3>
                <button onClick={() => { setShowNovoGrupo(false); setNovoAno(''); setEditingGroupId(null); }} style={{ width: 32, height: 32, borderRadius: 16, border: '1px solid hsl(var(--border-subtle))', background: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={14} /></button>
              </div>
              <form onSubmit={e => { e.preventDefault(); if (editingGroupId) { setGrupos((grupos || []).map(g => g.id === editingGroupId ? { ...g, nome: novoNome, cor: novaCor, ano: novoAno, isGlobalAccess: novoIsGlobal, isEquipeEscolar: novoIsEquipeEscolar } : g)) } else { const novo: GrupoDigital = { id: crypto.randomUUID(), nome: novoNome, cor: novaCor, alunosIds: [], colaboradoresIds: [], equipesIds: [], ano: novoAno, isGlobalAccess: novoIsGlobal, isEquipeEscolar: novoIsEquipeEscolar }; setGrupos([...(grupos || []), novo]); } setNovoNome(''); setNovoAno(''); setNovoIsGlobal(false); setNovoIsEquipeEscolar(false); setEditingGroupId(null); setShowNovoGrupo(false) }} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <input className="form-input" placeholder="Nome do Grupo" autoFocus value={novoNome} onChange={e => setNovoNome(e.target.value)} required />
                
                <div>
                  <p style={{ fontSize: 12, fontWeight: 700, marginBottom: 10, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Ano Letivo</p>
                  <select 
                    className="form-input" 
                    value={novoAno} 
                    onChange={e => setNovoAno(e.target.value)}
                    style={{ width: '100%', borderRadius: 12, fontSize: 14 }}
                  >
                    <option value="">Todos / Sem Ano Letivo</option>
                    {cfgCalendarioLetivo.map((c: any) => (
                      <option key={c.ano} value={c.ano}>{c.ano}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <p style={{ fontSize: 12, fontWeight: 700, marginBottom: 10, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Cor</p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {DEFAULT_COLORS.map(c => (
                      <div key={c} onClick={() => setNovaCor(c)} style={{ width: 32, height: 32, borderRadius: 16, background: c, cursor: 'pointer', border: novaCor === c ? `3px solid ${c}` : '3px solid transparent', boxShadow: novaCor === c ? `0 0 0 2px white, 0 0 0 4px ${c}` : 'none', transition: 'all 0.15s' }} />
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', background: 'rgba(99,102,241,0.05)', borderRadius: 14, border: '1px solid rgba(99,102,241,0.1)' }}>
                  <input 
                    type="checkbox" 
                    id="isGlobalAccess" 
                    checked={novoIsGlobal} 
                    onChange={e => setNovoIsGlobal(e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer' }}
                  />
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <label htmlFor="isGlobalAccess" style={{ fontSize: 14, fontWeight: 800, color: '#1e293b', cursor: 'pointer' }}>Acesso Global</label>
                    <span style={{ fontSize: 11, color: '#64748b' }}>Visível a todos usuários e tem acesso a todas turmas (menos comunicados, só se for destinatário).</span>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', background: 'rgba(234,179,8,0.05)', borderRadius: 14, border: '1px solid rgba(234,179,8,0.1)' }}>
                  <input 
                    type="checkbox" 
                    id="isEquipeEscolar" 
                    checked={novoIsEquipeEscolar} 
                    onChange={e => setNovoIsEquipeEscolar(e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer' }}
                  />
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <label htmlFor="isEquipeEscolar" style={{ fontSize: 14, fontWeight: 800, color: '#1e293b', cursor: 'pointer' }}>Equipe Escolar</label>
                    <span style={{ fontSize: 11, color: '#64748b' }}>Visível a todos os colaboradores para envio de comunicados/momentos.</span>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button type="button" onClick={() => { setShowNovoGrupo(false); setNovoAno(''); setNovoIsGlobal(false); setNovoIsEquipeEscolar(false); setEditingGroupId(null); }} className="btn btn-secondary">Cancelar</button>
                  <button type="submit" className="btn btn-primary" style={{ background: novaCor, border: 'none' }}>{editingGroupId ? 'Salvar Alterações' : 'Criar Grupo'}</button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Modal Atribuição de Colaborador em Massa ────────────── */}
      {mounted && typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showVincularMassa && (
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              style={{ 
                position: 'fixed', 
                top: 0, left: 0, right: 0, bottom: 0, 
                width: '100vw',
                height: '100vh',
                background: 'rgba(15, 23, 42, 0.85)', 
                backdropFilter: 'blur(8px)', 
                WebkitBackdropFilter: 'blur(8px)',
                zIndex: 9999999, 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                padding: 20,
                boxSizing: 'border-box'
              }}
              onClick={e => {
                if (e.target === e.currentTarget) {
                  setShowVincularMassa(false);
                  setColabSelecionadoId(null);
                  setSucessoMassa(null);
                }
              }}
            >
              <motion.div 
                initial={{ scale: 0.95, y: 16 }} 
                animate={{ scale: 1, y: 0 }} 
                exit={{ scale: 0.95, y: 16 }} 
                transition={{ duration: 0.2 }}
                style={{ 
                  background: 'white', 
                  borderRadius: 24, 
                  width: '100%', 
                  maxWidth: 720, 
                  maxHeight: '90vh',
                  display: 'flex',
                  flexDirection: 'column',
                  boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
                  overflow: 'hidden',
                  position: 'relative'
                }}
                onClick={e => e.stopPropagation()}
              >
              {/* Top Modal Header */}
              <div style={{ 
                padding: '20px 24px', 
                borderBottom: '1px solid #f1f5f9', 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center',
                gap: 12,
                background: 'linear-gradient(180deg, #f8fafc 0%, #ffffff 100%)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ 
                    width: 40, height: 40, borderRadius: 12, 
                    background: 'linear-gradient(135deg, #4f46e5, #7c3aed)', 
                    display: 'flex', alignItems: 'center', justifyContent: 'center', 
                    color: 'white', boxShadow: '0 4px 12px rgba(79, 70, 229, 0.3)',
                    flexShrink: 0
                  }}>
                    {modoMassa === 'copiar' ? <Copy size={20} /> : <UserPlus size={20} />}
                  </div>
                  <div>
                    <h3 style={{ fontSize: 18, fontWeight: 900, margin: 0, color: '#0f172a', fontFamily: 'Outfit, sans-serif' }}>
                      {modoMassa === 'copiar' ? 'Copiar Vínculos Entre Anos' : 'Vincular Colaborador em Massa'}
                    </h3>
                    <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>
                      {modoMassa === 'copiar'
                        ? 'Replique os vínculos de colaboradores de um ano letivo anterior para outro ano'
                        : colabSelecionadoInfo
                          ? `Selecione as turmas de ${effectiveAnoMassa || 'todos os anos'} para ${colabSelecionadoInfo.nome}`
                          : 'Escolha o ano letivo e um colaborador para gerenciar seus vínculos'
                      }
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => { setShowVincularMassa(false); setColabSelecionadoId(null); setSucessoMassa(null); }} 
                  style={{ 
                    width: 32, height: 32, borderRadius: 16, 
                    border: '1px solid #e2e8f0', background: 'white', 
                    display: 'flex', alignItems: 'center', justifyContent: 'center', 
                    cursor: 'pointer', color: '#64748b', flexShrink: 0
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              {/* Barra de Modo e Seletor de Ano Letivo */}
              <div style={{
                padding: '12px 24px',
                borderBottom: '1px solid #f1f5f9',
                background: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap'
              }}>
                <div style={{ display: 'flex', gap: 6, background: '#e2e8f0', padding: 3, borderRadius: 12 }}>
                  <button
                    type="button"
                    onClick={() => { setModoMassa('vincular'); setSucessoMassa(null); }}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 9,
                      border: 'none',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      background: modoMassa === 'vincular' ? '#ffffff' : 'transparent',
                      color: modoMassa === 'vincular' ? '#4f46e5' : '#475569',
                      boxShadow: modoMassa === 'vincular' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none'
                    }}
                  >
                    <UserPlus size={14} /> Vincular Colaborador
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModoMassa('copiar')
                      setSucessoMassa(null)
                      if (!anoDestinoCopia && effectiveAnoMassa && effectiveAnoMassa !== 'Equipe Escolar') {
                        setAnoDestinoCopia(effectiveAnoMassa)
                      }
                      if (!anoOrigemCopia) {
                        const targetRef = anoDestinoCopia || effectiveAnoMassa
                        setAnoOrigemCopia(anosLetivosDisponiveis.find(a => a !== targetRef) || '')
                      }
                    }}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 9,
                      border: 'none',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      background: modoMassa === 'copiar' ? '#ffffff' : 'transparent',
                      color: modoMassa === 'copiar' ? '#4f46e5' : '#475569',
                      boxShadow: modoMassa === 'copiar' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none'
                    }}
                  >
                    <Copy size={14} /> Copiar de Outro Ano
                  </button>
                </div>

                {modoMassa === 'vincular' && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Calendar size={13} color="#4f46e5" /> Ano Letivo:
                    </span>
                    <select
                      className="form-input"
                      value={effectiveAnoMassa}
                      onChange={e => handleChangeAnoMassa(e.target.value)}
                      style={{
                        borderRadius: 10,
                        fontSize: 13,
                        fontWeight: 700,
                        height: 34,
                        padding: '0 12px',
                        minWidth: 135,
                        borderColor: '#c7d2fe',
                        color: '#1e1b4b',
                        background: 'white'
                      }}
                    >
                      {anosLetivosDisponiveis.map(a => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                      <option value="Equipe Escolar">Equipe Escolar</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Success Notification Alert */}
              {sucessoMassa && (
                <div style={{ 
                  margin: '12px 24px 0', 
                  padding: '10px 16px', 
                  borderRadius: 12, 
                  background: 'rgba(16, 185, 129, 0.1)', 
                  border: '1px solid rgba(16, 185, 129, 0.25)', 
                  color: '#059669', 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: 8, 
                  fontSize: 13, 
                  fontWeight: 700 
                }}>
                  <CheckCircle2 size={16} />
                  {sucessoMassa}
                </div>
              )}

              {/* Modal Body */}
              <div style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
                {modoMassa === 'copiar' ? (
                  /* ─── MODO CÓPIA DE VÍNCULOS ENTRE ANOS LETIVOS ─── */
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr auto 1fr',
                      alignItems: 'end',
                      gap: 12,
                      padding: 16,
                      borderRadius: 16,
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0'
                    }}>
                      <div>
                        <label style={{ display: 'block', fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>
                          Copiar do Ano (Origem)
                        </label>
                        <select
                          className="form-input"
                          value={anoOrigemCopia}
                          onChange={e => setAnoOrigemCopia(e.target.value)}
                          style={{ width: '100%', borderRadius: 12, fontSize: 13, fontWeight: 700, height: 40, background: 'white' }}
                        >
                          <option value="">Selecione o ano...</option>
                          {anosLetivosDisponiveis.map(a => (
                            <option key={a} value={a}>{a}</option>
                          ))}
                        </select>
                      </div>

                      <div style={{ paddingBottom: 10, color: '#4f46e5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <ArrowRight size={20} />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>
                          Para o Ano (Destino)
                        </label>
                        <select
                          className="form-input"
                          value={anoDestinoCopia}
                          onChange={e => setAnoDestinoCopia(e.target.value)}
                          style={{ width: '100%', borderRadius: 12, fontSize: 13, fontWeight: 700, height: 40, background: 'white' }}
                        >
                          <option value="">Selecione o ano...</option>
                          {anosLetivosDisponiveis.map(a => (
                            <option key={a} value={a}>{a}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {anoOrigemCopia && anoDestinoCopia && anoOrigemCopia === anoDestinoCopia && (
                      <div style={{ padding: '10px 14px', borderRadius: 12, background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)', color: '#b45309', fontSize: 12, fontWeight: 700 }}>
                        Selecione anos diferentes para origem e destino.
                      </div>
                    )}

                    {/* Modo de Cópia: Mesclar vs Substituir */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      {[
                        {
                          id: 'merge',
                          title: 'Mesclar vínculos',
                          desc: `Mantém vínculos já existentes em ${anoDestinoCopia || 'destino'} e adiciona os de ${anoOrigemCopia || 'origem'}.`
                        },
                        {
                          id: 'replace',
                          title: 'Substituir vínculos',
                          desc: `Limpa os vínculos atuais em ${anoDestinoCopia || 'destino'} (dos colaboradores selecionados) e aplica os de ${anoOrigemCopia || 'origem'}.`
                        }
                      ].map(opt => {
                        const active = modoCopia === opt.id
                        return (
                          <div
                            key={opt.id}
                            onClick={() => setModoCopia(opt.id as 'merge' | 'replace')}
                            style={{
                              padding: '12px 14px',
                              borderRadius: 14,
                              border: active ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                              background: active ? '#eef2ff' : '#ffffff',
                              cursor: 'pointer'
                            }}
                          >
                            <div style={{ fontSize: 13, fontWeight: 800, color: active ? '#312e81' : '#1e293b', display: 'flex', alignItems: 'center', gap: 6 }}>
                              <div style={{ width: 14, height: 14, borderRadius: 7, border: active ? '4px solid #4f46e5' : '2px solid #cbd5e1', background: 'white' }} />
                              {opt.title}
                            </div>
                            <p style={{ margin: '4px 0 0', fontSize: 11, color: '#64748b', lineHeight: 1.35 }}>{opt.desc}</p>
                          </div>
                        )
                      })}
                    </div>

                    {/* Escopo de Colaboradores */}
                    <div style={{ border: '1px solid #e2e8f0', borderRadius: 14, padding: 12, background: '#ffffff' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: copiaFiltrarColabs ? 10 : 0 }}>
                        <span style={{ fontSize: 12, fontWeight: 800, color: '#1e293b' }}>Quais colaboradores copiar?</span>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => setCopiaFiltrarColabs(false)}
                            style={{
                              padding: '4px 10px', borderRadius: 10, fontSize: 11, fontWeight: 700, cursor: 'pointer',
                              border: !copiaFiltrarColabs ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                              background: !copiaFiltrarColabs ? '#4f46e5' : '#f8fafc',
                              color: !copiaFiltrarColabs ? 'white' : '#64748b'
                            }}
                          >
                            Todos os Colaboradores
                          </button>
                          <button
                            type="button"
                            onClick={() => setCopiaFiltrarColabs(true)}
                            style={{
                              padding: '4px 10px', borderRadius: 10, fontSize: 11, fontWeight: 700, cursor: 'pointer',
                              border: copiaFiltrarColabs ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                              background: copiaFiltrarColabs ? '#4f46e5' : '#f8fafc',
                              color: copiaFiltrarColabs ? 'white' : '#64748b'
                            }}
                          >
                            Escolher Específicos ({colabsCopiaIds.length})
                          </button>
                        </div>
                      </div>

                      {copiaFiltrarColabs && (
                        <div>
                          <div style={{ position: 'relative', marginBottom: 8 }}>
                            <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#94a3b8' }} />
                            <input
                              className="form-input"
                              placeholder="Filtrar colaboradores..."
                              value={buscaColabCopia}
                              onChange={e => setBuscaColabCopia(e.target.value)}
                              style={{ paddingLeft: 32, width: '100%', borderRadius: 10, fontSize: 12, height: 34 }}
                            />
                          </div>
                          <div style={{ maxHeight: 160, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {apenasColaboradores
                              .filter((f: any) => !buscaColabCopia.trim() || (f.nome || '').toLowerCase().includes(buscaColabCopia.toLowerCase().trim()))
                              .sort((a: any, b: any) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR'))
                              .map((f: any) => {
                                const countOrigem = (grupos || []).filter(g => !g.isEquipeEscolar && String(g.ano || '').trim() === anoOrigemCopia && isColabInGrupo(g, f)).length
                                const checked = colabsCopiaIds.includes(f.id)
                                return (
                                  <div
                                    key={f.id}
                                    onClick={() => setColabsCopiaIds(prev => prev.includes(f.id) ? prev.filter(id => id !== f.id) : [...prev, f.id])}
                                    style={{
                                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                      padding: '6px 10px', borderRadius: 8, cursor: 'pointer',
                                      background: checked ? '#eef2ff' : '#f8fafc',
                                      border: checked ? '1px solid #a5b4fc' : '1px solid transparent'
                                    }}
                                  >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                      <div style={{
                                        width: 16, height: 16, borderRadius: 4,
                                        border: checked ? '2px solid #4f46e5' : '2px solid #cbd5e1',
                                        background: checked ? '#4f46e5' : 'white',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white'
                                      }}>
                                        {checked && <Check size={11} strokeWidth={3} />}
                                      </div>
                                      <span style={{ fontSize: 12, fontWeight: 700, color: '#1e293b' }}>{f.nome}</span>
                                    </div>
                                    <span style={{ fontSize: 11, fontWeight: 700, color: countOrigem > 0 ? '#4f46e5' : '#94a3b8' }}>
                                      {countOrigem} em {anoOrigemCopia || 'origem'}
                                    </span>
                                  </div>
                                )
                              })}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Prévia da Cópia */}
                    {anoOrigemCopia && anoDestinoCopia && anoOrigemCopia !== anoDestinoCopia && (
                      <div style={{
                        padding: '14px 16px',
                        borderRadius: 14,
                        background: 'rgba(79, 70, 229, 0.05)',
                        border: '1px solid rgba(79, 70, 229, 0.2)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6
                      }}>
                        <div style={{ fontSize: 13, fontWeight: 800, color: '#312e81' }}>
                          Prévia da cópia ({anoOrigemCopia} → {anoDestinoCopia})
                        </div>
                        <div style={{ fontSize: 12, color: '#475569' }}>
                          <strong>{copiaPreview.matchedTurmasCount}</strong> {copiaPreview.matchedTurmasCount === 1 ? 'turma correspondida' : 'turmas correspondidas'} ·{' '}
                          <strong>{copiaPreview.copiedLinksCount}</strong> {copiaPreview.copiedLinksCount === 1 ? 'vínculo de colaborador será aplicado' : 'vínculos de colaboradores serão aplicados'} ·{' '}
                          <strong>{copiaPreview.updatedGroupsCount}</strong> {copiaPreview.updatedGroupsCount === 1 ? 'grupo atualizado' : 'grupos atualizados'}.
                        </div>
                        {copiaPreview.unmatchedSourceTurmas.length > 0 && (
                          <div style={{ fontSize: 11, color: '#b45309', marginTop: 2 }}>
                            Sem correspondente em {anoDestinoCopia}: {copiaPreview.unmatchedSourceTurmas.join(', ')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : !colabSelecionadoInfo ? (
                  /* ─── PASSO 1: ESCOLHER COLABORADOR ─── */
                  <div>
                    <div style={{ position: 'relative', marginBottom: 16 }}>
                      <Search size={16} style={{ position: 'absolute', left: 14, top: 12, color: '#94a3b8' }} />
                      <input
                        className="form-input"
                        placeholder="Buscar colaborador por nome, cargo ou perfil..."
                        value={buscaColabMassa}
                        onChange={e => setBuscaColabMassa(e.target.value)}
                        style={{ paddingLeft: 42, width: '100%', borderRadius: 14, fontSize: 13, height: 42 }}
                        autoFocus
                      />
                      {buscaColabMassa && (
                        <button 
                          onClick={() => setBuscaColabMassa('')}
                          style={{ position: 'absolute', right: 12, top: 12, border: 'none', background: 'none', color: '#94a3b8', cursor: 'pointer' }}
                        >
                          <X size={15} />
                        </button>
                      )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 420, overflowY: 'auto' }}>
                      {(() => {
                        const listaFiltrada = (apenasColaboradores || [])
                          .filter((f: any) => {
                            if (!buscaColabMassa.trim()) return true
                            const q = buscaColabMassa.toLowerCase().trim()
                            return (f.nome || '').toLowerCase().includes(q) || 
                                   (f.cargo || '').toLowerCase().includes(q) || 
                                   (f.email || '').toLowerCase().includes(q) ||
                                   (f.perfil || '').toLowerCase().includes(q)
                          })
                          .sort((a: any, b: any) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR'))

                        if (listaFiltrada.length === 0) {
                          return (
                            <div style={{ padding: '36px 16px', textAlign: 'center', color: '#64748b' }}>
                              <Users size={32} style={{ opacity: 0.3, margin: '0 auto 8px' }} />
                              <p style={{ margin: 0, fontWeight: 700, fontSize: 13 }}>Nenhum colaborador encontrado</p>
                              <p style={{ margin: '4px 0 0', fontSize: 11, color: '#94a3b8' }}>Verifique os termos da busca.</p>
                            </div>
                          )
                        }

                        return listaFiltrada.map((f: any) => {
                          const turmasDoColabCount = (grupos || []).filter(g => grupoPertenceAoAnoMassa(g, effectiveAnoMassa) && isColabInGrupo(g, f)).length
                          return (
                            <div
                              key={f.id}
                              onClick={() => handleSelectColabParaMassa(f.id)}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '12px 16px',
                                borderRadius: 14,
                                border: '1px solid #f1f5f9',
                                background: '#ffffff',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease'
                              }}
                              onMouseEnter={e => {
                                e.currentTarget.style.background = '#f8fafc'
                                e.currentTarget.style.borderColor = '#c7d2fe'
                              }}
                              onMouseLeave={e => {
                                e.currentTarget.style.background = '#ffffff'
                                e.currentTarget.style.borderColor = '#f1f5f9'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                <UserAvatar userId={f.id} name={f.nome} size={38} fotoUrl={f.foto || f.fotoUrl || f.avatarUrl} />
                                <div>
                                  <div style={{ fontWeight: 800, fontSize: 14, color: '#1e293b' }}>{f.nome}</div>
                                  <div style={{ fontSize: 12, color: '#64748b', display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <span>{f.cargo || f.perfil || 'Colaborador'}</span>
                                    {f.email && <span style={{ opacity: 0.6 }}>· {f.email}</span>}
                                  </div>
                                </div>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <span style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  padding: '4px 10px',
                                  borderRadius: 20,
                                  background: turmasDoColabCount > 0 ? 'rgba(79, 70, 229, 0.08)' : 'rgba(148, 163, 184, 0.1)',
                                  color: turmasDoColabCount > 0 ? '#4f46e5' : '#64748b'
                                }}>
                                  {turmasDoColabCount} {effectiveAnoMassa === 'Equipe Escolar' ? (turmasDoColabCount === 1 ? 'equipe' : 'equipes') : (turmasDoColabCount === 1 ? 'turma' : 'turmas')}
                                  {effectiveAnoMassa && effectiveAnoMassa !== 'Equipe Escolar' ? ` (${effectiveAnoMassa})` : ''}
                                </span>
                                <ChevronRight size={16} color="#94a3b8" />
                              </div>
                            </div>
                          )
                        })
                      })()}
                    </div>
                  </div>
                ) : (
                  /* ─── PASSO 2: SELECIONAR TURMAS PARA O COLABORADOR ─── */
                  <div>
                    {/* Card do Colaborador Ativo */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 16px',
                      borderRadius: 16,
                      background: 'linear-gradient(135deg, rgba(79, 70, 229, 0.06) 0%, rgba(124, 58, 237, 0.06) 100%)',
                      border: '1.5px solid rgba(99, 102, 241, 0.2)',
                      marginBottom: 16,
                      gap: 10,
                      flexWrap: 'wrap'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <UserAvatar userId={colabSelecionadoInfo.id} name={colabSelecionadoInfo.nome} size={40} fotoUrl={colabSelecionadoInfo.foto || colabSelecionadoInfo.fotoUrl || colabSelecionadoInfo.avatarUrl} />
                        <div>
                          <div style={{ fontWeight: 900, fontSize: 14, color: '#1e293b' }}>
                            {colabSelecionadoInfo.nome}
                          </div>
                          <div style={{ fontSize: 12, color: '#4f46e5', fontWeight: 600 }}>
                            {colabSelecionadoInfo.cargo || colabSelecionadoInfo.perfil || 'Colaborador'} · {effectiveAnoMassa || 'Todos'}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {anosOrigemParaColabSelecionado.map(item => (
                          <button
                            key={item.ano}
                            type="button"
                            onClick={() => handleCopiarTurmasDeAnoParaColab(item.grupos)}
                            style={{
                              fontSize: 11.5,
                              fontWeight: 700,
                              color: '#059669',
                              background: 'rgba(16, 185, 129, 0.1)',
                              border: '1px solid rgba(16, 185, 129, 0.3)',
                              padding: '6px 10px',
                              borderRadius: 10,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 5
                            }}
                            title={`Copiar turmas que ${colabSelecionadoInfo.nome} tinha em ${item.ano} para ${effectiveAnoMassa}`}
                          >
                            <Copy size={13} /> Copiar de {item.ano} ({item.count})
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setColabSelecionadoId(null)}
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: '#4f46e5',
                            background: 'white',
                            border: '1px solid #c7d2fe',
                            padding: '6px 12px',
                            borderRadius: 10,
                            cursor: 'pointer'
                          }}
                        >
                          Trocar Colaborador
                        </button>
                      </div>
                    </div>

                    {/* Barra de Filtros e Busca de Turmas */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
                      <div style={{ display: 'flex', gap: 10 }}>
                        <div style={{ position: 'relative', flex: 1 }}>
                          <Search size={15} style={{ position: 'absolute', left: 12, top: 11, color: '#94a3b8' }} />
                          <input
                            className="form-input"
                            placeholder="Filtrar turmas pelo nome ou turno (ex: Nível 4, Matutino, 8º)..."
                            value={buscaTurmaMassa}
                            onChange={e => setBuscaTurmaMassa(e.target.value)}
                            style={{ paddingLeft: 38, width: '100%', borderRadius: 12, fontSize: 12.5, height: 38 }}
                          />
                          {buscaTurmaMassa && (
                            <button 
                              onClick={() => setBuscaTurmaMassa('')}
                              style={{ position: 'absolute', right: 10, top: 10, border: 'none', background: 'none', color: '#94a3b8', cursor: 'pointer' }}
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={handleSelecionarTodasVisiveis}
                          className="btn btn-secondary"
                          style={{ fontSize: 12, fontWeight: 700, padding: '0 14px', borderRadius: 12, whiteSpace: 'nowrap' }}
                        >
                          Marcar Todas ({turmasFiltradasMassa.length})
                        </button>
                        <button
                          type="button"
                          onClick={handleDesmarcarTodasVisiveis}
                          className="btn btn-secondary"
                          style={{ fontSize: 12, fontWeight: 700, padding: '0 14px', borderRadius: 12, whiteSpace: 'nowrap' }}
                        >
                          Desmarcar
                        </button>
                      </div>

                      {/* Pills por Segmento Escolar */}
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {[
                          { id: 'todos', label: 'Todas' },
                          { id: 'infantil', label: 'Educação Infantil' },
                          { id: 'fund1', label: 'Ens. Fundamental I' },
                          { id: 'fund2', label: 'Ens. Fundamental II' },
                          { id: 'medio', label: 'Ensino Médio' },
                          { id: 'equipe', label: 'Equipe Escolar' }
                        ].map(seg => {
                          const isCurrent = segmentoFiltroMassa === seg.id
                          return (
                            <button
                              key={seg.id}
                              type="button"
                              onClick={() => setSegmentoFiltroMassa(seg.id as any)}
                              style={{
                                padding: '4px 10px',
                                borderRadius: 14,
                                fontSize: 11,
                                fontWeight: isCurrent ? 800 : 600,
                                border: isCurrent ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                                background: isCurrent ? '#4f46e5' : '#f8fafc',
                                color: isCurrent ? '#ffffff' : '#64748b',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease'
                              }}
                            >
                              {seg.label}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {/* Lista Ordenada de Turmas com Checkboxes */}
                    <div style={{ 
                      maxHeight: 380, 
                      overflowY: 'auto', 
                      display: 'flex', 
                      flexDirection: 'column', 
                      gap: 6,
                      border: '1px solid #f1f5f9',
                      borderRadius: 16,
                      padding: 8,
                      background: '#fbfcfd'
                    }}>
                      {turmasFiltradasMassa.length === 0 ? (
                        <div style={{ padding: '32px 0', textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>
                          Nenhuma turma encontrada para o filtro atual.
                        </div>
                      ) : (
                        turmasFiltradasMassa.map(g => {
                          const isSelected = turmasSelecionadasIds.includes(g.id)
                          const wasOriginallyLinked = turmasOriginaisDoColab.includes(g.id)
                          
                          return (
                            <div
                              key={g.id}
                              onClick={() => handleToggleTurmaMassa(g.id)}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '10px 14px',
                                borderRadius: 12,
                                border: isSelected ? '1.5px solid #a5b4fc' : '1px solid #e2e8f0',
                                background: isSelected ? '#eef2ff' : '#ffffff',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                                <div style={{
                                  width: 22, height: 22, borderRadius: 6,
                                  border: isSelected ? '2px solid #4f46e5' : '2px solid #cbd5e1',
                                  background: isSelected ? '#4f46e5' : '#ffffff',
                                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                                  color: 'white', flexShrink: 0
                                }}>
                                  {isSelected && <Check size={14} strokeWidth={3} />}
                                </div>

                                <div style={{
                                  width: 32, height: 32, borderRadius: 10,
                                  background: g.cor || '#6366f1',
                                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                                  color: 'white', flexShrink: 0
                                }}>
                                  <BookOpen size={16} />
                                </div>

                                <div style={{ minWidth: 0 }}>
                                  <div style={{
                                    fontWeight: 800, fontSize: 13,
                                    color: isSelected ? '#1e1b4b' : '#1e293b',
                                    display: 'flex', alignItems: 'center', gap: 8
                                  }}>
                                    <span>{g.nome}</span>
                                    {g.ano && (
                                      <span style={{ fontSize: 10, color: '#64748b', background: '#f1f5f9', padding: '1px 6px', borderRadius: 6, fontWeight: 700 }}>
                                        {g.ano}
                                      </span>
                                    )}
                                    {g.isEquipeEscolar && (
                                      <span style={{ fontSize: 10, color: '#4f46e5', background: 'rgba(79, 70, 229, 0.1)', padding: '1px 6px', borderRadius: 6, fontWeight: 700 }}>
                                        Equipe Escolar
                                      </span>
                                    )}
                                  </div>
                                  <div style={{ fontSize: 11, color: '#64748b' }}>
                                    {getAlunosDoGrupo(g).length} alunos vinculados
                                  </div>
                                </div>
                              </div>

                              <div>
                                {wasOriginallyLinked && isSelected && (
                                  <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 8, background: 'rgba(16, 185, 129, 0.1)', color: '#059669' }}>
                                    Já vinculado
                                  </span>
                                )}
                                {!wasOriginallyLinked && isSelected && (
                                  <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 8, background: 'rgba(79, 70, 229, 0.15)', color: '#4338ca' }}>
                                    + Adicionar
                                  </span>
                                )}
                                {wasOriginallyLinked && !isSelected && (
                                  <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 8, background: 'rgba(239, 68, 68, 0.1)', color: '#dc2626' }}>
                                    Remover
                                  </span>
                                )}
                              </div>
                            </div>
                          )
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              {modoMassa === 'copiar' ? (
                <div style={{
                  padding: '16px 24px',
                  borderTop: '1px solid #f1f5f9',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: '#f8fafc'
                }}>
                  <div style={{ fontSize: 12.5, color: '#475569' }}>
                    {anoOrigemCopia && anoDestinoCopia && anoOrigemCopia !== anoDestinoCopia
                      ? <>Destino: <strong>{anoDestinoCopia}</strong> ({modoCopia === 'merge' ? 'Mesclar' : 'Substituir'})</>
                      : 'Selecione os anos de origem e destino'}
                  </div>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button
                      type="button"
                      onClick={() => setModoMassa('vincular')}
                      className="btn btn-secondary"
                      style={{ borderRadius: 12, fontWeight: 700 }}
                      disabled={salvandoMassa}
                    >
                      Voltar
                    </button>
                    <button
                      type="button"
                      onClick={handleExecutarCopiaEntreAnos}
                      className="btn btn-primary"
                      style={{
                        borderRadius: 12,
                        fontWeight: 800,
                        background: 'linear-gradient(135deg, #4f46e5, #7c3aed)',
                        border: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        boxShadow: '0 4px 14px rgba(79, 70, 229, 0.3)',
                        opacity: (!anoOrigemCopia || !anoDestinoCopia || anoOrigemCopia === anoDestinoCopia || (copiaFiltrarColabs && colabsCopiaIds.length === 0) || salvandoMassa) ? 0.6 : 1
                      }}
                      disabled={!anoOrigemCopia || !anoDestinoCopia || anoOrigemCopia === anoDestinoCopia || (copiaFiltrarColabs && colabsCopiaIds.length === 0) || salvandoMassa}
                    >
                      <Copy size={15} />
                      <span>{salvandoMassa ? 'Copiando...' : `Copiar para ${anoDestinoCopia || 'Destino'}`}</span>
                    </button>
                  </div>
                </div>
              ) : colabSelecionadoInfo && (
                <div style={{
                  padding: '16px 24px',
                  borderTop: '1px solid #f1f5f9',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: '#f8fafc'
                }}>
                  <div style={{ fontSize: 13, color: '#475569' }}>
                    Total selecionado: <strong style={{ color: '#1e293b' }}>{turmasSelecionadasIds.length} turmas</strong>
                    {qtdAdicionadas > 0 && (
                      <span style={{ color: '#059669', fontWeight: 700, marginLeft: 6 }}>
                        (+{qtdAdicionadas} {qtdAdicionadas === 1 ? 'nova' : 'novas'})
                      </span>
                    )}
                    {qtdRemovidas > 0 && (
                      <span style={{ color: '#dc2626', fontWeight: 700, marginLeft: 6 }}>
                        (-{qtdRemovidas} {qtdRemovidas === 1 ? 'removida' : 'removidas'})
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 10 }}>
                    <button
                      type="button"
                      onClick={() => { setShowVincularMassa(false); setColabSelecionadoId(null); }}
                      className="btn btn-secondary"
                      style={{ borderRadius: 12, fontWeight: 700 }}
                      disabled={salvandoMassa}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleSalvarVinculosMassa}
                      className="btn btn-primary"
                      style={{
                        borderRadius: 12,
                        fontWeight: 800,
                        background: 'linear-gradient(135deg, #4f46e5, #7c3aed)',
                        border: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        boxShadow: '0 4px 14px rgba(79, 70, 229, 0.3)'
                      }}
                      disabled={salvandoMassa}
                    >
                      {salvandoMassa ? (
                        <span>Salvando...</span>
                      ) : (
                        <>
                          <Check size={16} strokeWidth={3} />
                          <span>Salvar Vínculos</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body
    )}
    </div>
  )
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function DownloadCloud(props: any) {
  return (
    <svg {...props} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/>
      <path d="M12 12v9"/>
      <path d="m8 17 4 4 4-4"/>
    </svg>
  )
}

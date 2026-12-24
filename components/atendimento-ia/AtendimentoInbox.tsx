'use client'

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import {
  Search,
  Plus,
  Bot,
  PauseCircle,
  PlayCircle,
  Smartphone,
  UserCheck,
  Send,
  Paperclip,
  Calculator,
  CalendarPlus,
  ArrowRightLeft,
  Clock,
  CheckCheck,
  Check,
  AlertCircle,
  StickyNote,
  FileText,
  Image as ImageIcon,
  Video,
  Mic,
  Sparkles,
  ShieldCheck,
  ChevronLeft,
  Info,
  X,
  RefreshCw,
  Building2,
  GraduationCap,
  Lock,
  Trash2,
  Loader2,
} from 'lucide-react'
import { WhatsAppFormattedText } from './WhatsAppFormattedText'
import { apiFetch } from '@/lib/api/apiClient'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import {
  AtendimentoConversation,
  AtendimentoDepartment,
  AtendimentoLead,
  AtendimentoMediaKitItem,
  AtendimentoMessage,
  AtendimentoVisit,
  LEAD_STAGES,
} from '@/lib/atendimento-ia/types'
import { AtendimentoShell } from './AtendimentoShell'
import { useIsMobile } from '@/lib/hooks/useIsMobile'

function fmtTime(iso?: string | null) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

function fmtDateShort(iso?: string | null) {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    const today = new Date()
    if (d.toDateString() === today.toDateString()) return fmtTime(iso)
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  } catch {
    return ''
  }
}

function getAiBadge(aiStatus: string) {
  switch (aiStatus) {
    case 'active':
      return { label: 'IA Ativa', color: '#10b981', bg: 'rgba(16, 185, 129, 0.14)', icon: Bot }
    case 'paused_phone_echo':
      return { label: 'Pausada (Celular)', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.14)', icon: Smartphone }
    case 'paused_handoff':
      return { label: 'Transferida', color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.14)', icon: ArrowRightLeft }
    case 'paused_human':
      return { label: 'Atendimento Humano', color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.14)', icon: UserCheck }
    default:
      return { label: 'IA Desativada', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.14)', icon: PauseCircle }
  }
}

export function AtendimentoInbox() {
  const isTabletOrMobile = useIsMobile(1024)
  const isDesktopWide = !useIsMobile(1280)

  const [migrationRequired, setMigrationRequired] = useState(false)
  const [loadingList, setLoadingList] = useState(true)
  const [conversations, setConversations] = useState<AtendimentoConversation[]>([])
  const [departments, setDepartments] = useState<AtendimentoDepartment[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('conversationId')
    }
    return null
  })

  const [filterStatus, setFilterStatus] = useState<string>('todos')
  const [filterAi, setFilterAi] = useState<string>('todos')
  const [filterDept, setFilterDept] = useState<string>('todos')
  const [searchQ, setSearchQ] = useState('')

  // Detalhe da conversa ativa
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [activeConv, setActiveConv] = useState<AtendimentoConversation | null>(null)
  const [messages, setMessages] = useState<AtendimentoMessage[]>([])
  const [lead, setLead] = useState<AtendimentoLead | null>(null)
  const [visits, setVisits] = useState<AtendimentoVisit[]>([])
  const [linkedFamily, setLinkedFamily] = useState<{
    responsavelNome: string
    alunos: Array<{ id: string; nome: string; turma: string; status: string }>
  } | null>(null)

  // Composer e Popovers
  const [composerText, setComposerText] = useState('')
  const [isInternalNote, setIsInternalNote] = useState(false)
  const [sendingMsg, setSendingMsg] = useState(false)
  const [runningAiNow, setRunningAiNow] = useState(false)

  // Painéis / Modais auxiliares
  const [showContextDrawer, setShowContextDrawer] = useState(false)
  const [showNewConvModal, setShowNewConvModal] = useState(false)
  const [newPhone, setNewPhone] = useState('')
  const [newName, setNewName] = useState('')
  const [showTransferModal, setShowTransferModal] = useState(false)
  const [transferDeptId, setTransferDeptId] = useState('')
  const [transferNote, setTransferNote] = useState('')
  const [showMediaKitModal, setShowMediaKitModal] = useState(false)
  const [mediaKitItems, setMediaKitItems] = useState<AtendimentoMediaKitItem[]>([])
  const [showProposalModal, setShowProposalModal] = useState(false)
  const [impactoData, setImpactoData] = useState<any>(null)
  const [showVisitModal, setShowVisitModal] = useState(false)
  const [visitDate, setVisitDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10))
  const [visitTime, setVisitTime] = useState('10:00')
  const [visitAluno, setVisitAluno] = useState('')
  const [visitSerie, setVisitSerie] = useState('')

  const messagesEndRef = useRef<HTMLDivElement>(null)

  const loadConversations = useCallback(async () => {
    try {
      const params = new URLSearchParams()
      if (filterStatus !== 'todos') params.set('status', filterStatus)
      if (filterAi !== 'todos') params.set('ai_status', filterAi)
      if (filterDept !== 'todos') params.set('department_id', filterDept)
      if (searchQ.trim()) params.set('q', searchQ.trim())

      const res = await apiFetch(`/api/atendimento-ia/conversas?${params.toString()}`)
      const data = await res.json()
      if (data.migrationRequired) {
        setMigrationRequired(true)
        setConversations([])
        return
      }
      setMigrationRequired(false)
      setConversations(data.conversations || [])
      setDepartments(data.departments || [])
      if (!selectedId && !isTabletOrMobile && data.conversations?.length > 0) {
        setSelectedId(data.conversations[0].id)
      }
    } catch {
      // silent
    } finally {
      setLoadingList(false)
    }
  }, [filterStatus, filterAi, filterDept, searchQ, selectedId, isTabletOrMobile])

  const loadConversationDetail = useCallback(async (id: string) => {
    setLoadingDetail(true)
    try {
      const res = await apiFetch(`/api/atendimento-ia/conversas/${id}`)
      const data = await res.json()
      if (res.ok && data.conversation) {
        setActiveConv(data.conversation)
        setMessages(data.messages || [])
        setLead(data.lead || null)
        setVisits(data.visits || [])
        setLinkedFamily(data.linkedFamilySummary || null)
        if (data.lead?.aluno_nome) setVisitAluno(data.lead.aluno_nome)
        if (data.lead?.serie_interesse) setVisitSerie(data.lead.serie_interesse)
      }
    } catch {
      toast.error('Falha ao carregar mensagens da conversa.')
    } finally {
      setLoadingDetail(false)
    }
  }, [])

  useEffect(() => {
    loadConversations()
  }, [loadConversations])

  useEffect(() => {
    if (selectedId) {
      loadConversationDetail(selectedId)
    }
  }, [selectedId, loadConversationDetail])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, selectedId])

  // Realtime + Polling resiliente a cada 8s para garantir atualização instantânea
  useEffect(() => {
    if (migrationRequired) return
    const channel = supabase
      .channel(`aia-inbox-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'atendimento_ia_conversations' },
        () => {
          loadConversations()
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'atendimento_ia_messages' },
        (payload: any) => {
          if (payload?.new?.conversation_id === selectedId) {
            loadConversationDetail(selectedId!)
          }
          loadConversations()
        }
      )
      .subscribe()

    const timer = setInterval(() => {
      loadConversations()
      if (selectedId) loadConversationDetail(selectedId)
    }, 10_000)

    return () => {
      clearInterval(timer)
      try {
        supabase.removeChannel(channel)
      } catch {}
    }
  }, [migrationRequired, selectedId, loadConversations, loadConversationDetail])

  const window24hOpen = useMemo(() => {
    if (!activeConv?.window_24h_expires_at) return false
    return new Date(activeConv.window_24h_expires_at).getTime() > Date.now()
  }, [activeConv])

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!selectedId || !composerText.trim() || sendingMsg) return
    const textToSend = composerText.trim()
    const tempId = `opt_inbox_${Date.now()}`
    setComposerText('')
    setSendingMsg(true)
    setMessages((prev) => [
      ...prev,
      {
        id: tempId,
        conversation_id: selectedId,
        direction: isInternalNote ? 'internal' : 'outbound',
        sender_type: isInternalNote ? 'system' : 'human_system',
        sender_name: 'Você',
        message_type: isInternalNote ? 'note' : 'text',
        content: textToSend,
        delivery_status: 'sent',
        processed_by_ai: true,
        created_at: new Date().toISOString(),
      },
    ])
    try {
      const res = await apiFetch(`/api/atendimento-ia/conversas/${selectedId}/mensagens`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: textToSend,
          isInternalNote,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId))
        setComposerText(textToSend)
        toast.error(data.error || 'Erro ao enviar mensagem.')
        return
      }
      if (data.whatsappStatus?.simulated && !isInternalNote) {
        toast.info('Mensagem registrada na central (WhatsApp em modo pré-configuração).')
      } else if (data.whatsappStatus && !data.whatsappStatus.ok && !isInternalNote) {
        toast.warning(`Salva localmente, mas Meta retornou: ${data.whatsappStatus.error}`)
      }
      await loadConversationDetail(selectedId)
      await loadConversations()
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
      setComposerText(textToSend)
      toast.error('Erro de conexão ao enviar mensagem.')
    } finally {
      setSendingMsg(false)
    }
  }

  const handleToggleAiStatus = async (nextStatus: 'active' | 'paused_human') => {
    if (!selectedId) return
    const res = await apiFetch(`/api/atendimento-ia/conversas/${selectedId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ai_status: nextStatus }),
    })
    if (res.ok) {
      toast.success(
        nextStatus === 'active'
          ? 'IA reativada para esta conversa!'
          : 'Atendimento assumido manualmente (IA pausada).'
      )
      await loadConversationDetail(selectedId)
      await loadConversations()
    }
  }

  const handleProcessAiNow = async () => {
    if (!selectedId || runningAiNow) return
    setRunningAiNow(true)
    try {
      const res = await apiFetch(`/api/atendimento-ia/conversas/${selectedId}/processar-ia`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forceRun: true }),
      })
      const data = await res.json()
      if (data.ok) {
        toast.success('Resposta da IA gerada!')
        await loadConversationDetail(selectedId)
        await loadConversations()
      } else {
        toast.info(data.reason || 'Nenhuma mensagem pendente para processar.')
      }
    } finally {
      setRunningAiNow(false)
    }
  }

  const handleCreateConversation = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newPhone.trim()) return
    const res = await apiFetch('/api/atendimento-ia/conversas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: newPhone, display_name: newName }),
    })
    const data = await res.json()
    if (!res.ok) {
      toast.error(data.error || 'Erro ao iniciar conversa.')
      return
    }
    setShowNewConvModal(false)
    setNewPhone('')
    setNewName('')
    await loadConversations()
    if (data.conversation?.id) setSelectedId(data.conversation.id)
  }

  const handleDeleteConversation = async () => {
    if (!selectedId) return
    if (!window.confirm('Deseja excluir permanentemente esta conversa e suas mensagens?')) return
    const deletingId = selectedId
    const res = await apiFetch(`/api/atendimento-ia/conversas/${deletingId}`, {
      method: 'DELETE',
    })
    if (res.ok) {
      toast.success('Conversa excluída! Clique em "+ Nova" para iniciar outra.')
      setSelectedId(null)
      setActiveConv(null)
      setMessages([])
      setLead(null)
      setVisits([])
      setLinkedFamily(null)
      await loadConversations()
    } else {
      const err = await res.json().catch(() => ({}))
      toast.error(err.error || 'Erro ao excluir conversa.')
    }
  }

  const handleTransfer = async () => {
    if (!selectedId || !transferDeptId) return
    const dept = departments.find((d) => d.id === transferDeptId)
    const res = await apiFetch(`/api/atendimento-ia/conversas/${selectedId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        department_id: transferDeptId,
        status: 'waiting_human',
        ai_status: 'paused_handoff',
        transfer_note: transferNote || `Encaminhado para ${dept?.name || 'departamento'}`,
      }),
    })
    if (res.ok) {
      toast.success(`Conversa transferida para ${dept?.name || 'departamento'}!`)
      setShowTransferModal(false)
      setTransferNote('')
      await loadConversationDetail(selectedId)
      await loadConversations()
    }
  }

  const openMediaKit = async () => {
    setShowMediaKitModal(true)
    const res = await apiFetch('/api/atendimento-ia/midia-kit')
    const data = await res.json()
    setMediaKitItems(data.items || [])
  }

  const sendMediaKitItem = async (item: AtendimentoMediaKitItem) => {
    if (!selectedId) return
    const res = await apiFetch(`/api/atendimento-ia/conversas/${selectedId}/mensagens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mediaKitId: item.id, content: item.title }),
    })
    if (res.ok) {
      toast.success(`Material "${item.title}" enviado!`)
      setShowMediaKitModal(false)
      await loadConversationDetail(selectedId)
    } else {
      const err = await res.json().catch(() => ({}))
      toast.error(err.error || 'Erro ao enviar material.')
    }
  }

  const openProposalModal = async () => {
    setShowProposalModal(true)
    if (!impactoData) {
      const res = await apiFetch('/api/atendimento-ia/impacto-consulta?ano=2027')
      if (res.ok) setImpactoData(await res.json())
    }
  }

  const injectProposalText = (serie: any) => {
    const camp = impactoData?.valores?.campanhasVigentes?.[0]
    const descLine = camp
      ? `\n🎁 *Condição ${camp.mes}:* ${camp.descontoAVistaPct}% à vista ou parcelamento em até ${camp.maxParcelasCartao}x!`
      : ''
    const text = `🏫 *COLÉGIO IMPACTO • PROPOSTA ${impactoData?.valores?.anoLetivoConsultado || '2027'}*\n\n📚 *${serie.nome}* (${serie.segmento})\n💰 Mensalidade base: *R$ ${Number(serie.mensalidadeBase).toFixed(2).replace('.', ',')}*\n📖 Material didático: R$ ${Number(serie.taxaMaterial || 0).toFixed(2).replace('.', ',')}${descLine}\n\nGostaria de agendar uma *Visita Guiada* para conhecer nossa estrutura? 💙✨`
    setComposerText(text)
    setShowProposalModal(false)
  }

  const handleScheduleVisit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeConv) return
    const res = await apiFetch('/api/atendimento-ia/visitas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lead_id: lead?.id || null,
        conversation_id: activeConv.id,
        contact_id: activeConv.contact_id,
        responsavel_nome: activeConv.contact?.display_name || 'Responsável',
        telefone: activeConv.phone_e164,
        aluno_nome: visitAluno,
        serie_interesse: visitSerie,
        scheduled_date: visitDate,
        scheduled_time: visitTime,
      }),
    })
    const data = await res.json()
    if (res.ok) {
      toast.success('Visita guiada agendada com sucesso!')
      setShowVisitModal(false)
      await loadConversationDetail(activeConv.id)
    } else {
      toast.error(data.error || 'Erro ao agendar visita.')
    }
  }

  const handleUpdateLeadStage = async (stage: string) => {
    if (!activeConv) return
    if (lead?.id) {
      const res = await apiFetch(`/api/atendimento-ia/crm/${lead.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage }),
      })
      if (res.ok) {
        toast.success('Estágio do CRM atualizado!')
        loadConversationDetail(activeConv.id)
      }
    } else {
      const res = await apiFetch('/api/atendimento-ia/crm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: activeConv.contact_id,
          conversation_id: activeConv.id,
          responsavel_nome: activeConv.contact?.display_name || activeConv.phone_e164,
          telefone: activeConv.phone_e164,
          stage,
        }),
      })
      if (res.ok) {
        toast.success('Contato adicionado ao CRM de Matrículas!')
        loadConversationDetail(activeConv.id)
      }
    }
  }

  const showListPane = !isTabletOrMobile || !selectedId
  const showChatPane = !isTabletOrMobile || Boolean(selectedId)

  return (
    <AtendimentoShell
      title="Central de Atendimento WhatsApp"
      subtitle="Conversas em tempo real, Coexistence com o celular, memória individual e transferência inteligente."
      migrationRequired={migrationRequired}
      onRetrySchema={loadConversations}
      actions={
        <>
          <button
            type="button"
            onClick={() => loadConversations()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 12px',
              borderRadius: 10,
              background: 'hsl(var(--bg-elevated))',
              border: '1px solid hsl(var(--border-subtle))',
              color: 'hsl(var(--text-primary))',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={14} />
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => setShowNewConvModal(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 14px',
              borderRadius: 10,
              background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
              border: 'none',
              color: '#fff',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(37, 99, 235, 0.28)',
            }}
          >
            <Plus size={15} />
            Nova Conversa
          </button>
        </>
      }
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isTabletOrMobile
            ? 'minmax(0, 1fr)'
            : isDesktopWide
              ? 'minmax(290px, 325px) minmax(0, 1fr) minmax(290px, 330px)'
              : 'minmax(270px, 300px) minmax(0, 1fr)',
          gap: 14,
          height: isTabletOrMobile ? 'calc(100dvh - 210px)' : 'calc(100dvh - 245px)',
          minHeight: 540,
          width: '100%',
          minWidth: 0,
        }}
      >
        {/* ─── COLUNA 1: LISTA DE CONVERSAS ───────────────────────────── */}
        {showListPane && (
          <section
            aria-label="Lista de conversas"
            style={{
              background: 'hsl(var(--bg-surface))',
              border: '1px solid hsl(var(--border-subtle))',
              borderRadius: 16,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div style={{ padding: 12, borderBottom: '1px solid hsl(var(--border-subtle))', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ position: 'relative' }}>
                <Search
                  size={14}
                  style={{
                    position: 'absolute',
                    left: 11,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'hsl(var(--text-muted))',
                  }}
                />
                <input
                  type="search"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Buscar família, telefone ou mensagem..."
                  style={{
                    width: '100%',
                    padding: '8px 10px 8px 32px',
                    borderRadius: 10,
                    fontSize: 12.5,
                    border: '1px solid hsl(var(--border-subtle))',
                    background: 'hsl(var(--bg-elevated))',
                    color: 'hsl(var(--text-primary))',
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <select
                  aria-label="Filtrar por status da IA"
                  value={filterAi}
                  onChange={(e) => setFilterAi(e.target.value)}
                  style={{
                    padding: '6px 8px',
                    borderRadius: 8,
                    fontSize: 11.5,
                    border: '1px solid hsl(var(--border-subtle))',
                    background: 'hsl(var(--bg-elevated))',
                    color: 'hsl(var(--text-primary))',
                  }}
                >
                  <option value="todos">IA: Todos</option>
                  <option value="active">IA Ativa</option>
                  <option value="paused_human">Assumidas (Sistema)</option>
                  <option value="paused_phone_echo">Pausadas (Celular)</option>
                  <option value="paused_handoff">Transferidas</option>
                </select>
                <select
                  aria-label="Filtrar por departamento"
                  value={filterDept}
                  onChange={(e) => setFilterDept(e.target.value)}
                  style={{
                    padding: '6px 8px',
                    borderRadius: 8,
                    fontSize: 11.5,
                    border: '1px solid hsl(var(--border-subtle))',
                    background: 'hsl(var(--bg-elevated))',
                    color: 'hsl(var(--text-primary))',
                  }}
                >
                  <option value="todos">Dept: Todos</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {loadingList ? (
                <div style={{ padding: 24, textAlign: 'center', fontSize: 13, color: 'hsl(var(--text-muted))' }}>
                  Carregando conversas...
                </div>
              ) : conversations.length === 0 ? (
                <div style={{ padding: 28, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                  <Bot size={28} color="#8b5cf6" />
                  <div style={{ fontWeight: 700, fontSize: 13.5, color: 'hsl(var(--text-primary))' }}>
                    Nenhuma conversa no WhatsApp ainda
                  </div>
                  <p style={{ margin: 0, fontSize: 12, color: 'hsl(var(--text-secondary))', lineHeight: 1.5 }}>
                    Assim que uma família enviar mensagem ou você iniciar uma conversa manual, ela aparecerá aqui em tempo real.
                  </p>
                </div>
              ) : (
                conversations.map((conv) => {
                  const isSelected = conv.id === selectedId
                  const aiBadge = getAiBadge(conv.ai_status)
                  const AiIcon = aiBadge.icon
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => setSelectedId(conv.id)}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '10px 12px',
                        borderRadius: 12,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        transition: 'all 0.16s ease',
                        background: isSelected
                          ? 'linear-gradient(135deg, rgba(59,130,246,0.14), rgba(139,92,246,0.12))'
                          : 'transparent',
                        border: isSelected
                          ? '1px solid rgba(99, 102, 241, 0.45)'
                          : '1px solid transparent',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: 13,
                            color: 'hsl(var(--text-primary))',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {conv.contact?.display_name || conv.phone_e164}
                        </span>
                        <span style={{ fontSize: 11, color: 'hsl(var(--text-muted))', flexShrink: 0 }}>
                          {fmtDateShort(conv.last_message_at)}
                        </span>
                      </div>

                      <div
                        style={{
                          fontSize: 12,
                          color: 'hsl(var(--text-secondary))',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {conv.last_message_preview || 'Sem mensagens ainda'}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 999,
                            background: aiBadge.bg,
                            color: aiBadge.color,
                          }}
                        >
                          <AiIcon size={11} />
                          {aiBadge.label}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {conv.contact?.is_existing_family && (
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: '2px 6px',
                                borderRadius: 6,
                                background: 'rgba(16, 185, 129, 0.12)',
                                color: '#10b981',
                              }}
                            >
                              Família
                            </span>
                          )}
                          {Number(conv.unread_count || 0) > 0 && (
                            <span
                              style={{
                                minWidth: 18,
                                height: 18,
                                padding: '0 5px',
                                borderRadius: 999,
                                background: '#2563eb',
                                color: '#fff',
                                fontSize: 10.5,
                                fontWeight: 800,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              {conv.unread_count}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </section>
        )}

        {/* ─── COLUNA 2: THREAD DE MENSAGENS & COMPOSITOR ─────────────── */}
        {showChatPane && (
          <section
            aria-label="Conversa ativa"
            style={{
              background: 'hsl(var(--bg-surface))',
              border: '1px solid hsl(var(--border-subtle))',
              borderRadius: 16,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {!activeConv ? (
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 32,
                  textAlign: 'center',
                  gap: 12,
                }}
              >
                <div
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: 18,
                    background: 'rgba(99, 102, 241, 0.12)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#818cf8',
                  }}
                >
                  <Bot size={30} />
                </div>
                <div style={{ fontWeight: 800, fontSize: 16, color: 'hsl(var(--text-primary))' }}>
                  Selecione uma conversa ou inicie um novo atendimento
                </div>
                <p style={{ margin: 0, maxWidth: 420, fontSize: 13, color: 'hsl(var(--text-secondary))', lineHeight: 1.55 }}>
                  Aqui você acompanha em tempo real tudo o que a IA e sua equipe conversam pelo WhatsApp — inclusive respostas enviadas diretamente do celular pelo modo Coexistence.
                </p>
              </div>
            ) : (
              <>
                {/* Header da conversa */}
                <div
                  style={{
                    padding: '12px 16px',
                    borderBottom: '1px solid hsl(var(--border-subtle))',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    background: 'hsl(var(--bg-elevated))',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    {isTabletOrMobile && (
                      <button
                        type="button"
                        aria-label="Voltar para lista de conversas"
                        onClick={() => setSelectedId(null)}
                        style={{
                          padding: 6,
                          borderRadius: 8,
                          border: '1px solid hsl(var(--border-subtle))',
                          background: 'hsl(var(--bg-surface))',
                          color: 'hsl(var(--text-primary))',
                          cursor: 'pointer',
                        }}
                      >
                        <ChevronLeft size={16} />
                      </button>
                    )}
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 12,
                        background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
                        color: '#fff',
                        fontWeight: 800,
                        fontSize: 14,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {(activeConv.contact?.display_name || 'F')[0]?.toUpperCase()}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 800, fontSize: 14, color: 'hsl(var(--text-primary))' }}>
                          {activeConv.contact?.display_name || activeConv.phone_e164}
                        </span>
                        <span style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))' }}>
                          +{activeConv.phone_e164}
                        </span>
                        {activeConv.department && (
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: 'rgba(59,130,246,0.12)',
                              color: '#60a5fa',
                            }}
                          >
                            {activeConv.department.name}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2, fontSize: 11 }}>
                        <span
                          style={{
                            color: window24hOpen ? '#10b981' : '#f59e0b',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <Clock size={11} />
                          {window24hOpen ? 'Janela 24h aberta (livre)' : 'Janela 24h fechada (usar Template)'}
                        </span>
                        {activeConv.ai_paused_reason && activeConv.ai_status !== 'active' && (
                          <span style={{ color: 'hsl(var(--text-muted))' }}>
                            · {activeConv.ai_paused_reason}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Ações rápidas */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {activeConv.ai_status === 'active' ? (
                      <button
                        type="button"
                        onClick={() => handleToggleAiStatus('paused_human')}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '6px 11px',
                          borderRadius: 9,
                          background: 'rgba(245, 158, 11, 0.14)',
                          border: '1px solid rgba(245, 158, 11, 0.35)',
                          color: '#f59e0b',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        <PauseCircle size={13} />
                        Assumir (Pausar IA)
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleToggleAiStatus('active')}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '6px 11px',
                          borderRadius: 9,
                          background: 'rgba(16, 185, 129, 0.14)',
                          border: '1px solid rgba(16, 185, 129, 0.35)',
                          color: '#10b981',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        <PlayCircle size={13} />
                        Reativar IA
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleProcessAiNow}
                      disabled={runningAiNow}
                      title="Responder mensagens pendentes com a IA agora"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '6px 10px',
                        borderRadius: 9,
                        background: 'rgba(139, 92, 246, 0.14)',
                        border: '1px solid rgba(139, 92, 246, 0.32)',
                        color: '#a78bfa',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {runningAiNow ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                      {runningAiNow ? 'Gerando...' : 'Gerar IA'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setTransferDeptId(activeConv.department_id || departments[0]?.id || '')
                        setShowTransferModal(true)
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '6px 10px',
                        borderRadius: 9,
                        background: 'hsl(var(--bg-surface))',
                        border: '1px solid hsl(var(--border-subtle))',
                        color: 'hsl(var(--text-primary))',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <ArrowRightLeft size={13} />
                      Transferir
                    </button>

                    <button
                      type="button"
                      onClick={handleDeleteConversation}
                      title="Excluir esta conversa"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '6px 10px',
                        borderRadius: 9,
                        background: 'rgba(239, 68, 68, 0.1)',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                        color: '#ef4444',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={13} />
                      Excluir
                    </button>

                    {!isDesktopWide && (
                      <button
                        type="button"
                        onClick={() => setShowContextDrawer(true)}
                        aria-label="Abrir detalhes do contato e CRM"
                        style={{
                          padding: 7,
                          borderRadius: 9,
                          background: 'hsl(var(--bg-surface))',
                          border: '1px solid hsl(var(--border-subtle))',
                          color: 'hsl(var(--text-primary))',
                          cursor: 'pointer',
                        }}
                      >
                        <Info size={15} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Timeline de Mensagens */}
                <div
                  style={{
                    flex: 1,
                    overflowY: 'auto',
                    padding: '16px 18px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  {loadingDetail && messages.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: 24, fontSize: 13, color: 'hsl(var(--text-muted))' }}>
                      Carregando histórico...
                    </div>
                  ) : messages.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: 28, fontSize: 13, color: 'hsl(var(--text-muted))' }}>
                      Nenhuma mensagem registrada nesta conversa ainda.
                    </div>
                  ) : (
                    messages.map((m) => {
                      const isNote = m.message_type === 'note' || m.direction === 'internal'
                      const isInbound = m.direction === 'inbound'
                      const isPhoneEcho = m.sender_type === 'human_phone'
                      const isAi = m.sender_type === 'ai'

                      if (isNote) {
                        return (
                          <div
                            key={m.id}
                            style={{
                              alignSelf: 'center',
                              maxWidth: '88%',
                              padding: '8px 14px',
                              borderRadius: 12,
                              background: 'rgba(245, 158, 11, 0.12)',
                              border: '1px dashed rgba(245, 158, 11, 0.4)',
                              color: 'hsl(var(--text-primary))',
                              fontSize: 12,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                            }}
                          >
                            <StickyNote size={14} color="#f59e0b" />
                            <div>
                              <strong style={{ fontSize: 11 }}>{m.sender_name || 'Nota interna'}: </strong>
                              <span>{m.content}</span>
                            </div>
                          </div>
                        )
                      }

                      return (
                        <div
                          key={m.id}
                          style={{
                            alignSelf: isInbound ? 'flex-start' : 'flex-end',
                            maxWidth: '78%',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: isInbound ? 'flex-start' : 'flex-end',
                            gap: 3,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              color: isAi
                                ? '#a78bfa'
                                : isPhoneEcho
                                  ? '#f59e0b'
                                  : isInbound
                                    ? 'hsl(var(--text-muted))'
                                    : '#60a5fa',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '0 4px',
                            }}
                          >
                            {isAi && <Bot size={11} />}
                            {isPhoneEcho && <Smartphone size={11} />}
                            <span>{m.sender_name || (isInbound ? 'Família' : 'Equipe')}</span>
                          </div>

                          <div
                            style={{
                              padding: '10px 14px',
                              borderRadius: isInbound ? '4px 16px 16px 16px' : '16px 4px 16px 16px',
                              background: isInbound
                                ? 'hsl(var(--bg-elevated))'
                                : isAi
                                  ? 'linear-gradient(135deg, rgba(99, 102, 241, 0.22), rgba(139, 92, 246, 0.18))'
                                  : isPhoneEcho
                                    ? 'rgba(245, 158, 11, 0.14)'
                                    : 'linear-gradient(135deg, rgba(37, 99, 235, 0.22), rgba(59, 130, 246, 0.16))',
                              border: isInbound
                                ? '1px solid hsl(var(--border-subtle))'
                                : isAi
                                  ? '1px solid rgba(139, 92, 246, 0.35)'
                                  : isPhoneEcho
                                    ? '1px solid rgba(245, 158, 11, 0.35)'
                                    : '1px solid rgba(59, 130, 246, 0.35)',
                              color: 'hsl(var(--text-primary))',
                              fontSize: 13.5,
                              lineHeight: 1.5,
                              whiteSpace: 'pre-wrap',
                              wordBreak: 'break-word',
                            }}
                          >
                            {m.media_url && m.message_type === 'image' && (
                              <img
                                src={m.media_url}
                                alt={m.media_filename || 'Imagem enviada'}
                                style={{ maxWidth: 260, borderRadius: 10, marginBottom: 6, display: 'block' }}
                              />
                            )}
                            {m.media_url && m.message_type === 'audio' && (
                              <audio controls src={m.media_url} style={{ maxWidth: 260, marginBottom: 6 }} />
                            )}
                            {m.media_url && m.message_type === 'video' && (
                              <video controls src={m.media_url} style={{ maxWidth: 260, borderRadius: 10, marginBottom: 6 }} />
                            )}
                            {m.media_url && m.message_type === 'document' && (
                              <a
                                href={m.media_url}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  padding: '6px 10px',
                                  borderRadius: 8,
                                  background: 'rgba(255,255,255,0.08)',
                                  color: 'inherit',
                                  textDecoration: 'none',
                                  fontSize: 12,
                                  fontWeight: 700,
                                  marginBottom: 6,
                                }}
                              >
                                <FileText size={14} />
                                {m.media_filename || 'Abrir documento'}
                              </a>
                            )}

                            <WhatsAppFormattedText text={m.content} />

                            {m.media_transcription && (
                              <div
                                style={{
                                  marginTop: 6,
                                  padding: '6px 9px',
                                  borderRadius: 8,
                                  background: 'rgba(139, 92, 246, 0.1)',
                                  fontSize: 11.5,
                                  color: 'hsl(var(--text-secondary))',
                                }}
                              >
                                <strong style={{ color: '#a78bfa' }}>Transcrição IA:</strong> {m.media_transcription}
                              </div>
                            )}
                            {m.media_vision_summary && (
                              <div
                                style={{
                                  marginTop: 6,
                                  padding: '6px 9px',
                                  borderRadius: 8,
                                  background: 'rgba(59, 130, 246, 0.1)',
                                  fontSize: 11.5,
                                  color: 'hsl(var(--text-secondary))',
                                }}
                              >
                                <strong style={{ color: '#60a5fa' }}>Leitura Visual IA:</strong> {m.media_vision_summary}
                              </div>
                            )}

                            {m.ai_metadata?.citedKbTitles && m.ai_metadata.citedKbTitles.length > 0 && (
                              <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                {m.ai_metadata.citedKbTitles.map((title, idx) => (
                                  <span
                                    key={idx}
                                    style={{
                                      fontSize: 10,
                                      padding: '1px 6px',
                                      borderRadius: 6,
                                      background: 'rgba(16, 185, 129, 0.14)',
                                      color: '#10b981',
                                      fontWeight: 700,
                                    }}
                                  >
                                    📚 {title}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 10.5,
                              color: 'hsl(var(--text-muted))',
                              padding: '0 4px',
                            }}
                          >
                            <span>{fmtTime(m.created_at)}</span>
                            {!isInbound && (
                              <>
                                {m.delivery_status === 'read' && <CheckCheck size={12} color="#38bdf8" />}
                                {m.delivery_status === 'delivered' && <CheckCheck size={12} />}
                                {m.delivery_status === 'sent' && <Check size={12} />}
                                {m.delivery_status === 'failed' && (
                                  <span title={m.delivery_error || 'Falha'} style={{ color: '#ef4444', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                                    <AlertCircle size={12} /> Falhou
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      )
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Compositor */}
                <form
                  onSubmit={handleSendMessage}
                  style={{
                    padding: 12,
                    borderTop: '1px solid hsl(var(--border-subtle))',
                    background: 'hsl(var(--bg-elevated))',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => setIsInternalNote(false)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 8,
                          fontSize: 11.5,
                          fontWeight: 700,
                          border: '1px solid hsl(var(--border-subtle))',
                          background: !isInternalNote ? '#2563eb' : 'transparent',
                          color: !isInternalNote ? '#fff' : 'hsl(var(--text-secondary))',
                          cursor: 'pointer',
                        }}
                      >
                        WhatsApp
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsInternalNote(true)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 8,
                          fontSize: 11.5,
                          fontWeight: 700,
                          border: '1px solid hsl(var(--border-subtle))',
                          background: isInternalNote ? '#d97706' : 'transparent',
                          color: isInternalNote ? '#fff' : 'hsl(var(--text-secondary))',
                          cursor: 'pointer',
                        }}
                      >
                        Nota Interna
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        onClick={openMediaKit}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '5px 10px',
                          borderRadius: 8,
                          background: 'hsl(var(--bg-surface))',
                          border: '1px solid hsl(var(--border-subtle))',
                          color: 'hsl(var(--text-primary))',
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Paperclip size={13} />
                        Kit Mídia
                      </button>
                      <button
                        type="button"
                        onClick={openProposalModal}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '5px 10px',
                          borderRadius: 8,
                          background: 'hsl(var(--bg-surface))',
                          border: '1px solid hsl(var(--border-subtle))',
                          color: 'hsl(var(--text-primary))',
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Calculator size={13} />
                        Proposta Valores
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowVisitModal(true)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '5px 10px',
                          borderRadius: 8,
                          background: 'hsl(var(--bg-surface))',
                          border: '1px solid hsl(var(--border-subtle))',
                          color: 'hsl(var(--text-primary))',
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <CalendarPlus size={13} />
                        Agendar Visita
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                    <textarea
                      rows={2}
                      value={composerText}
                      onChange={(e) => setComposerText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey && !(e.nativeEvent as KeyboardEvent).isComposing) {
                          e.preventDefault()
                          handleSendMessage()
                        }
                      }}
                      placeholder={
                        isInternalNote
                          ? 'Escreva uma anotação privada para a equipe (nunca vai para o WhatsApp)...'
                          : 'Digite sua resposta pelo sistema (pausa a IA automaticamente)...'
                      }
                      style={{
                        flex: 1,
                        padding: '10px 12px',
                        borderRadius: 12,
                        fontSize: 13,
                        resize: 'none',
                        border: isInternalNote
                          ? '1px solid rgba(245, 158, 11, 0.5)'
                          : '1px solid hsl(var(--border-subtle))',
                        background: 'hsl(var(--bg-surface))',
                        color: 'hsl(var(--text-primary))',
                      }}
                    />
                    <button
                      type="submit"
                      disabled={sendingMsg || !composerText.trim()}
                      style={{
                        height: 44,
                        padding: '0 16px',
                        borderRadius: 12,
                        border: 'none',
                        background: isInternalNote
                          ? 'linear-gradient(135deg, #f59e0b, #d97706)'
                          : 'linear-gradient(135deg, #2563eb, #7c3aed)',
                        color: '#fff',
                        fontWeight: 700,
                        fontSize: 13,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        cursor: 'pointer',
                        opacity: sendingMsg || !composerText.trim() ? 0.55 : 1,
                      }}
                    >
                      {sendingMsg ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                      {sendingMsg ? 'Enviando...' : 'Enviar'}
                    </button>
                  </div>
                </form>
              </>
            )}
          </section>
        )}

        {/* ─── COLUNA 3: FICHA 360°, CRM, VÍNCULO IMPACT0 EDU & MEMÓRIA ── */}
        {(isDesktopWide || showContextDrawer) && activeConv && (
          <aside
            aria-label="Contexto do contato e CRM"
            style={
              isDesktopWide
                ? {
                    background: 'hsl(var(--bg-surface))',
                    border: '1px solid hsl(var(--border-subtle))',
                    borderRadius: 16,
                    padding: 14,
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                  }
                : {
                    position: 'fixed',
                    inset: 0,
                    zIndex: 1000,
                    background: 'rgba(0,0,0,0.65)',
                    backdropFilter: 'blur(4px)',
                    display: 'flex',
                    justifyContent: 'flex-end',
                  }
            }
          >
            <div
              style={
                isDesktopWide
                  ? { display: 'flex', flexDirection: 'column', gap: 14 }
                  : {
                      width: 'min(92vw, 380px)',
                      height: '100%',
                      background: 'hsl(var(--bg-surface))',
                      padding: 16,
                      overflowY: 'auto',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 14,
                    }
              }
            >
              {!isDesktopWide && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 15 }}>Ficha 360° & CRM</strong>
                  <button
                    type="button"
                    onClick={() => setShowContextDrawer(false)}
                    style={{ background: 'transparent', border: 'none', color: 'hsl(var(--text-primary))', cursor: 'pointer' }}
                  >
                    <X size={18} />
                  </button>
                </div>
              )}

              {/* Vínculo Impacto Edu (LGPD) */}
              <div
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: 'hsl(var(--bg-elevated))',
                  border: '1px solid hsl(var(--border-subtle))',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: 'hsl(var(--text-primary))', marginBottom: 6 }}>
                  <GraduationCap size={14} color="#3b82f6" />
                  Vínculo Impacto Edu (LGPD)
                </div>
                {linkedFamily ? (
                  <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div>
                      <strong>Responsável:</strong> {linkedFamily.responsavelNome}
                    </div>
                    {linkedFamily.alunos.map((a) => (
                      <div key={a.id} style={{ padding: '4px 8px', borderRadius: 8, background: 'hsl(var(--bg-surface))' }}>
                        <strong>{a.nome}</strong> · {a.turma || 'Sem turma'} ({a.status})
                      </div>
                    ))}
                    <div style={{ fontSize: 10.5, color: '#10b981', display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
                      <Lock size={11} /> Notas/boletos protegidos contra exposição via IA.
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                    Novo contato / Família interessada em conhecer o colégio.
                  </div>
                )}
              </div>

              {/* CRM Funil */}
              <div
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: 'hsl(var(--bg-elevated))',
                  border: '1px solid hsl(var(--border-subtle))',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                  Funil Comercial & Matrícula
                </div>
                <select
                  value={lead?.stage || activeConv.lead_stage || 'novo_lead'}
                  onChange={(e) => handleUpdateLeadStage(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '7px 10px',
                    borderRadius: 9,
                    fontSize: 12.5,
                    fontWeight: 700,
                    border: '1px solid hsl(var(--border-subtle))',
                    background: 'hsl(var(--bg-surface))',
                    color: 'hsl(var(--text-primary))',
                  }}
                >
                  {LEAD_STAGES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
                {lead && (
                  <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))', display: 'grid', gap: 4 }}>
                    {lead.aluno_nome && (
                      <div>
                        <strong>Aluno(a):</strong> {lead.aluno_nome}
                      </div>
                    )}
                    {lead.serie_interesse && (
                      <div>
                        <strong>Série:</strong> {lead.serie_interesse}
                      </div>
                    )}
                    <div>
                      <strong>Score IA:</strong> {lead.score_ia}/100 ({lead.temperature})
                    </div>
                  </div>
                )}
              </div>

              {/* Visitas Agendadas */}
              <div
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: 'hsl(var(--bg-elevated))',
                  border: '1px solid hsl(var(--border-subtle))',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                    Visitas ao Colégio ({visits.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowVisitModal(true)}
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: '#60a5fa',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    + Agendar
                  </button>
                </div>
                {visits.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>Nenhuma visita agendada.</div>
                ) : (
                  visits.map((v) => (
                    <div
                      key={v.id}
                      style={{
                        padding: '6px 8px',
                        borderRadius: 8,
                        background: 'hsl(var(--bg-surface))',
                        fontSize: 11.5,
                        color: 'hsl(var(--text-secondary))',
                      }}
                    >
                      <strong>
                        {v.scheduled_date} às {v.scheduled_time}
                      </strong>{' '}
                      · {v.status}
                    </div>
                  ))
                )}
              </div>

              {/* Memória Individual da IA */}
              <div
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: 'hsl(var(--bg-elevated))',
                  border: '1px solid hsl(var(--border-subtle))',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#a78bfa' }}>
                  <Sparkles size={13} />
                  Memória Individual IA
                </div>
                <div style={{ fontSize: 11.5, color: 'hsl(var(--text-secondary))', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                  {activeConv.memoria_resumo || 'A IA construirá automaticamente o resumo desta família conforme a conversa evoluir.'}
                </div>
              </div>

              {/* LGPD Opt-out */}
              <div
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: 'hsl(var(--bg-elevated))',
                  border: '1px solid hsl(var(--border-subtle))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 11.5 }}>
                  <div style={{ fontWeight: 700, color: 'hsl(var(--text-primary))' }}>Bloqueio LGPD (Opt-out)</div>
                  <div style={{ color: 'hsl(var(--text-muted))' }}>Impede disparos automáticos</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(activeConv.contact?.lgpd_opt_out)}
                  onChange={async (e) => {
                    await apiFetch(`/api/atendimento-ia/conversas/${activeConv.id}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ lgpd_opt_out: e.target.checked }),
                    })
                    loadConversationDetail(activeConv.id)
                    toast.success('Preferência LGPD atualizada.')
                  }}
                />
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Modal: Nova Conversa */}
      {showNewConvModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1100,
            background: 'rgba(0,0,0,0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <form
            onSubmit={handleCreateConversation}
            style={{
              width: '100%',
              maxWidth: 420,
              background: 'hsl(var(--bg-surface))',
              borderRadius: 18,
              border: '1px solid hsl(var(--border-default))',
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 15 }}>Iniciar Nova Conversa WhatsApp</strong>
              <button type="button" onClick={() => setShowNewConvModal(false)} style={{ background: 'transparent', border: 'none', color: 'hsl(var(--text-primary))', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Telefone com DDD
              <input
                required
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="Ex: (67) 99999-8888"
                style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }}
              />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Nome da Família / Responsável
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex: Mariana Silva"
                style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }}
              />
            </label>
            <button
              type="submit"
              style={{
                padding: '10px 14px',
                borderRadius: 10,
                border: 'none',
                background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
                color: '#fff',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Criar / Abrir Conversa
            </button>
          </form>
        </div>
      )}

      {/* Modal: Transferir Departamento */}
      {showTransferModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ width: '100%', maxWidth: 440, background: 'hsl(var(--bg-surface))', borderRadius: 18, border: '1px solid hsl(var(--border-default))', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 15 }}>Transferir Atendimento</strong>
              <button type="button" onClick={() => setShowTransferModal(false)} style={{ background: 'transparent', border: 'none', color: 'hsl(var(--text-primary))', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <select
              value={transferDeptId}
              onChange={(e) => setTransferDeptId(e.target.value)}
              style={{ width: '100%', padding: '9px 11px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }}
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <textarea
              rows={3}
              value={transferNote}
              onChange={(e) => setTransferNote(e.target.value)}
              placeholder="Resumo interno para o próximo atendente..."
              style={{ width: '100%', padding: '9px 11px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }}
            />
            <button
              type="button"
              onClick={handleTransfer}
              style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #2563eb, #7c3aed)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
            >
              Confirmar Transferência e Pausar IA
            </button>
          </div>
        </div>
      )}

      {/* Modal: Kit de Mídia */}
      {showMediaKitModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ width: '100%', maxWidth: 540, maxHeight: '80vh', overflowY: 'auto', background: 'hsl(var(--bg-surface))', borderRadius: 18, border: '1px solid hsl(var(--border-default))', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 15 }}>Enviar Material Institucional</strong>
              <button type="button" onClick={() => setShowMediaKitModal(false)} style={{ background: 'transparent', border: 'none', color: 'hsl(var(--text-primary))', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            {mediaKitItems.length === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: 'hsl(var(--text-muted))' }}>
                Nenhum material cadastrado ainda. Cadastre fotos, vídeos ou PDFs em "Base & Mídia".
              </div>
            ) : (
              mediaKitItems.map((it) => (
                <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{it.title}</div>
                    <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))' }}>{it.media_type} · {it.category}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => sendMediaKitItem(it)}
                    style={{ padding: '6px 12px', borderRadius: 8, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
                  >
                    Enviar
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Modal: Proposta Rápida de Valores Impacto Edu */}
      {showProposalModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ width: '100%', maxWidth: 560, maxHeight: '80vh', overflowY: 'auto', background: 'hsl(var(--bg-surface))', borderRadius: 18, border: '1px solid hsl(var(--border-default))', padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 15 }}>Inserir Proposta Oficial de Valores</strong>
              <button type="button" onClick={() => setShowProposalModal(false)} style={{ background: 'transparent', border: 'none', color: 'hsl(var(--text-primary))', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            {(impactoData?.valores?.series || []).map((s: any, idx: number) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{s.nome}</div>
                  <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))' }}>
                    {s.segmento} · Mensalidade R$ {Number(s.mensalidadeBase).toFixed(2).replace('.', ',')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => injectProposalText(s)}
                  style={{ padding: '6px 12px', borderRadius: 8, border: 'none', background: '#10b981', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
                >
                  Inserir texto
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal: Agendar Visita */}
      {showVisitModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onSubmit={handleScheduleVisit} style={{ width: '100%', maxWidth: 440, background: 'hsl(var(--bg-surface))', borderRadius: 18, border: '1px solid hsl(var(--border-default))', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 15 }}>Agendar Visita Guiada</strong>
              <button type="button" onClick={() => setShowVisitModal(false)} style={{ background: 'transparent', border: 'none', color: 'hsl(var(--text-primary))', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Data da Visita
              <input type="date" required value={visitDate} onChange={(e) => setVisitDate(e.target.value)} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Horário
              <select value={visitTime} onChange={(e) => setVisitTime(e.target.value)} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }}>
                {['08:30', '10:00', '14:00', '15:30', '16:30'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Nome do Aluno(a)
              <input value={visitAluno} onChange={(e) => setVisitAluno(e.target.value)} placeholder="Ex: Lucas" style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Série de Interesse
              <input value={visitSerie} onChange={(e) => setVisitSerie(e.target.value)} placeholder="Ex: 1º Ano Fundamental" style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
            </label>
            <button type="submit" style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #2563eb, #7c3aed)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              Confirmar Agendamento
            </button>
          </form>
        </div>
      )}
    </AtendimentoShell>
  )
}

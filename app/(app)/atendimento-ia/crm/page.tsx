'use client'

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import Link from 'next/link'
import {
  Plus,
  Search,
  LayoutGrid,
  Table as TableIcon,
  Phone,
  Sparkles,
  CalendarPlus,
  FileCheck2,
  Trash2,
  Edit3,
  X,
  Flame,
  Thermometer,
  Snowflake,
  MessageSquare,
  ArrowRight,
  Users,
  Wallet,
  CheckCircle2,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  Filter,
  EyeOff,
  Eye,
  ArrowUpDown,
  ChevronUp,
  ChevronDown,
  GripVertical,
  Building2,
  GraduationCap,
  Clock,
  Save,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { toast } from 'sonner'
import { AtendimentoShell } from '@/components/atendimento-ia/AtendimentoShell'
import { AtendimentoLead, AtendimentoVisit, LEAD_STAGES, LeadStage, LeadTemperature, VisitStatus } from '@/lib/atendimento-ia/types'

const VISIT_STATUS_META: Record<VisitStatus, { label: string; color: string; bg: string }> = {
  agendada: { label: 'Agendada', color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.14)' },
  confirmada: { label: 'Confirmada', color: '#10b981', bg: 'rgba(16, 185, 129, 0.14)' },
  realizada: { label: 'Realizada', color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.14)' },
  nao_compareceu: { label: 'Não Compareceu', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.14)' },
  cancelada: { label: 'Cancelada', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.14)' },
}

function getPrimaryVisit(visits?: AtendimentoVisit[]) {
  if (!visits || visits.length === 0) return null
  const active = visits.find((v) => v.status === 'agendada' || v.status === 'confirmada')
  return active || visits[0]
}

function formatVisitShortDate(dateStr?: string | null) {
  if (!dateStr) return ''
  const parts = String(dateStr).slice(0, 10).split('-')
  return parts.length === 3 ? `${parts[2]}/${parts[1]}` : dateStr
}

type SortField = 'responsavel' | 'stage' | 'score' | 'valor' | 'updated'
type SortDir = 'asc' | 'desc'

const TEMP_META: Record<
  LeadTemperature,
  { label: string; color: string; bg: string; border: string; icon: React.ComponentType<{ size?: number }> }
> = {
  quente: {
    label: 'Quente',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.34)',
    icon: Flame,
  },
  morno: {
    label: 'Morno',
    color: '#3b82f6',
    bg: 'rgba(59, 130, 246, 0.14)',
    border: 'rgba(59, 130, 246, 0.32)',
    icon: Thermometer,
  },
  frio: {
    label: 'Frio',
    color: '#06b6d4',
    bg: 'rgba(6, 182, 212, 0.14)',
    border: 'rgba(6, 182, 212, 0.32)',
    icon: Snowflake,
  },
}

const SEGMENTO_OPTIONS = [
  'Educação Infantil',
  'Ensino Fundamental I',
  'Ensino Fundamental II',
  'Ensino Médio',
]

const TURNO_OPTIONS = ['Matutino', 'Vespertino', 'Integral', 'A definir']

function formatPhoneDisplay(raw?: string | null) {
  if (!raw) return 'Sem telefone'
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 13 && digits.startsWith('55')) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`
  }
  if (digits.length === 12 && digits.startsWith('55')) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`
  }
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
  }
  return raw.startsWith('+') ? raw : `+${raw}`
}

function formatBRL(val: number) {
  return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function formatRelativeDate(iso?: string | null) {
  if (!iso) return '-'
  try {
    const d = new Date(iso)
    const diffMs = Date.now() - d.getTime()
    const mins = Math.floor(diffMs / 60000)
    if (mins < 2) return 'Agora'
    if (mins < 60) return `${mins}m atrás`
    const hrs = Math.floor(mins / 60)
    if (hrs < 24) return `${hrs}h atrás`
    const days = Math.floor(hrs / 24)
    if (days < 7) return `${days}d atrás`
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  } catch {
    return '-'
  }
}

function getNextStage(current: LeadStage): LeadStage | null {
  const progression: LeadStage[] = [
    'novo_lead',
    'qualificado_ia',
    'proposta_enviada',
    'visita_agendada',
    'visita_realizada',
    'em_matricula',
    'matriculado',
  ]
  const idx = progression.indexOf(current)
  if (idx === -1 || idx >= progression.length - 1) return null
  return progression[idx + 1]
}

function setupDialogLightDismiss(dialog: HTMLDialogElement | null, onDismiss: () => void) {
  if (!dialog) return () => {}
  const handleClose = () => onDismiss()
  if ('closedBy' in HTMLDialogElement.prototype) {
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }
  let pressedOutside = false
  const isOutside = (e: PointerEvent) => {
    const r = dialog.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }
  const onDown = (e: PointerEvent) => {
    pressedOutside = isOutside(e)
  }
  const onUp = (e: PointerEvent) => {
    if (pressedOutside && isOutside(e)) dialog.close()
  }
  dialog.addEventListener('pointerdown', onDown)
  dialog.addEventListener('pointerup', onUp)
  dialog.addEventListener('close', handleClose)
  return () => {
    dialog.removeEventListener('pointerdown', onDown)
    dialog.removeEventListener('pointerup', onUp)
    dialog.removeEventListener('close', handleClose)
  }
}

const EMPTY_FORM = {
  responsavel_nome: '',
  telefone: '',
  email: '',
  aluno_nome: '',
  aluno_idade: '',
  serie_interesse: '',
  segmento_interesse: '',
  turno_interesse: 'Matutino',
  ano_letivo: '2027',
  unidade: 'Unidade Centro',
  stage: 'novo_lead' as LeadStage,
  temperature: 'morno' as LeadTemperature,
  score_ia: 65,
  valor_potencial_mensal: 1230,
  origem: 'Cadastro Manual CRM',
  lost_reason: '',
  matricula_protocolo: '',
  notas: '',
}

export default function AtendimentoCrmPage() {
  const [migrationRequired, setMigrationRequired] = useState(false)
  const [leads, setLeads] = useState<AtendimentoLead[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban')
  const [searchQ, setSearchQ] = useState('')
  const [filterTemp, setFilterTemp] = useState<'todos' | LeadTemperature>('todos')
  const [filterStage, setFilterStage] = useState<'todos' | LeadStage>('todos')
  const [hideEmptyStages, setHideEmptyStages] = useState(false)

  // Table sort
  const [sortField, setSortField] = useState<SortField>('updated')
  const [sortDir, setSortDir] = useState<SortDir>('desc')

  // Drag and drop state
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverStage, setDragOverStage] = useState<LeadStage | null>(null)

  // Create/Edit Modal
  const [modalOpen, setModalOpen] = useState(false)
  const [editingLead, setEditingLead] = useState<AtendimentoLead | null>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ ...EMPTY_FORM })
  const formDialogRef = useRef<HTMLDialogElement>(null)

  // Slide-over Detail Drawer
  const [detailLeadId, setDetailLeadId] = useState<string | null>(null)
  const [detailNotes, setDetailNotes] = useState('')
  const [detailLostReason, setDetailLostReason] = useState('')
  const [savingNotes, setSavingNotes] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [copiedPhone, setCopiedPhone] = useState(false)
  const drawerDialogRef = useRef<HTMLDialogElement>(null)

  // Agendamento de Visita direto do Drawer
  const [visitFormOpen, setVisitFormOpen] = useState(false)
  const [visitDate, setVisitDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10))
  const [visitTime, setVisitTime] = useState('10:00')
  const [visitNotes, setVisitNotes] = useState('')
  const [visitSlotsInfo, setVisitSlotsInfo] = useState<Array<{ time: string; booked: number; capacity: number; available: boolean }>>([])
  const [savingVisit, setSavingVisit] = useState(false)

  const detailLead = useMemo(
    () => leads.find((l) => l.id === detailLeadId) || null,
    [leads, detailLeadId]
  )

  useEffect(() => {
    if (detailLead) {
      setDetailNotes(detailLead.notas || '')
      setDetailLostReason(detailLead.lost_reason || '')
      setConfirmDeleteId(null)
      setVisitFormOpen(false)
    }
  }, [detailLead])

  useEffect(() => {
    if (!visitFormOpen || !visitDate) return
    let active = true
    apiFetch(`/api/atendimento-ia/visitas?availability=${visitDate}`)
      .then((r) => r.json())
      .then((d) => {
        if (active && Array.isArray(d?.slots)) setVisitSlotsInfo(d.slots)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [visitFormOpen, visitDate])

  // Sync native <dialog> for Create/Edit modal
  useEffect(() => {
    const dlg = formDialogRef.current
    if (!dlg) return
    if (modalOpen) {
      if (!dlg.open) dlg.showModal()
    } else if (dlg.open) {
      dlg.close()
    }
  }, [modalOpen])

  useEffect(() => {
    return setupDialogLightDismiss(formDialogRef.current, () => setModalOpen(false))
  }, [])

  // Sync native <dialog> for Detail Drawer
  useEffect(() => {
    const dlg = drawerDialogRef.current
    if (!dlg) return
    if (detailLeadId) {
      if (!dlg.open) dlg.showModal()
    } else if (dlg.open) {
      dlg.close()
    }
  }, [detailLeadId])

  useEffect(() => {
    return setupDialogLightDismiss(drawerDialogRef.current, () => setDetailLeadId(null))
  }, [])

  const loadLeads = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true)
    else setLoading(true)
    try {
      const res = await apiFetch('/api/atendimento-ia/crm')
      const data = await res.json()
      if (data.migrationRequired) {
        setMigrationRequired(true)
        setLeads([])
      } else {
        setMigrationRequired(false)
        setLeads(data.leads || [])
      }
    } catch {
      toast.error('Erro ao carregar leads do CRM.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadLeads(false)
  }, [loadLeads])

  // Leads filtered by search + temp (used for funnel bar counts)
  const searchAndTempFiltered = useMemo(() => {
    return leads.filter((l) => {
      if (filterTemp !== 'todos' && l.temperature !== filterTemp) return false
      if (!searchQ.trim()) return true
      const q = searchQ.toLowerCase()
      return `${l.responsavel_nome} ${l.aluno_nome} ${l.telefone} ${l.serie_interesse} ${l.segmento_interesse} ${l.email} ${l.origem}`
        .toLowerCase()
        .includes(q)
    })
  }, [leads, filterTemp, searchQ])

  const filteredLeads = useMemo(() => {
    if (filterStage === 'todos') return searchAndTempFiltered
    return searchAndTempFiltered.filter((l) => l.stage === filterStage)
  }, [searchAndTempFiltered, filterStage])

  const sortedLeads = useMemo(() => {
    const arr = [...filteredLeads]
    const stageOrder = new Map(LEAD_STAGES.map((s, idx) => [s.id, idx]))
    arr.sort((a, b) => {
      let cmp = 0
      if (sortField === 'responsavel') {
        cmp = (a.responsavel_nome || a.telefone || '').localeCompare(b.responsavel_nome || b.telefone || '')
      } else if (sortField === 'stage') {
        cmp = (stageOrder.get(a.stage) ?? 99) - (stageOrder.get(b.stage) ?? 99)
      } else if (sortField === 'score') {
        cmp = (a.score_ia || 0) - (b.score_ia || 0)
      } else if (sortField === 'valor') {
        cmp = Number(a.valor_potencial_mensal || 0) - Number(b.valor_potencial_mensal || 0)
      } else {
        cmp = new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime()
      }
      return sortDir === 'asc' ? cmp : -cmp
    })
    return arr
  }, [filteredLeads, sortField, sortDir])

  const stats = useMemo(() => {
    const active = leads.filter((l) => l.stage !== 'perdido')
    const lost = leads.filter((l) => l.stage === 'perdido').length
    const mrr = active.reduce((acc, l) => acc + Number(l.valor_potencial_mensal || 0), 0)
    const matriculados = leads.filter((l) => l.stage === 'matriculado').length
    const quentes = active.filter((l) => l.temperature === 'quente').length
    const mornos = active.filter((l) => l.temperature === 'morno').length
    const frios = active.filter((l) => l.temperature === 'frio').length
    const avgScore =
      leads.length > 0
        ? Math.round(leads.reduce((acc, l) => acc + Number(l.score_ia || 0), 0) / leads.length)
        : 0
    const conversionRate = leads.length > 0 ? Math.round((matriculados / leads.length) * 100) : 0
    const quentesPct = active.length > 0 ? Math.round((quentes / active.length) * 100) : 0
    return {
      total: leads.length,
      ativos: active.length,
      perdidos: lost,
      mrr,
      arr: mrr * 12,
      matriculados,
      quentes,
      mornos,
      frios,
      avgScore,
      conversionRate,
      quentesPct,
    }
  }, [leads])

  const stageSummaries = useMemo(() => {
    const maxCount = Math.max(
      1,
      ...LEAD_STAGES.map((s) => searchAndTempFiltered.filter((l) => l.stage === s.id).length)
    )
    return LEAD_STAGES.map((stage, idx) => {
      const items = searchAndTempFiltered.filter((l) => l.stage === stage.id)
      const valueSum = items.reduce((acc, l) => acc + Number(l.valor_potencial_mensal || 0), 0)
      return {
        ...stage,
        stepNumber: String(idx + 1).padStart(2, '0'),
        count: items.length,
        valueSum,
        fillPct: Math.round((items.length / maxCount) * 100),
        items,
      }
    })
  }, [searchAndTempFiltered])

  const visibleKanbanStages = useMemo(() => {
    let list = stageSummaries
    if (filterStage !== 'todos') {
      list = list.filter((s) => s.id === filterStage)
    } else if (hideEmptyStages && searchAndTempFiltered.length > 0) {
      list = list.filter((s) => s.count > 0)
    }
    return list
  }, [stageSummaries, filterStage, hideEmptyStages, searchAndTempFiltered.length])

  const hasActiveFilters = Boolean(searchQ.trim() || filterTemp !== 'todos' || filterStage !== 'todos')

  const clearAllFilters = () => {
    setSearchQ('')
    setFilterTemp('todos')
    setFilterStage('todos')
  }

  const openNewModal = (presetStage: LeadStage = 'novo_lead') => {
    setEditingLead(null)
    setForm({ ...EMPTY_FORM, stage: presetStage })
    setModalOpen(true)
  }

  const openEditModal = (lead: AtendimentoLead) => {
    setEditingLead(lead)
    setForm({
      responsavel_nome: lead.responsavel_nome || '',
      telefone: lead.telefone || '',
      email: lead.email || '',
      aluno_nome: lead.aluno_nome || '',
      aluno_idade: lead.aluno_idade || '',
      serie_interesse: lead.serie_interesse || '',
      segmento_interesse: lead.segmento_interesse || '',
      turno_interesse: lead.turno_interesse || 'Matutino',
      ano_letivo: lead.ano_letivo || '2027',
      unidade: lead.unidade || 'Unidade Centro',
      stage: lead.stage,
      temperature: lead.temperature,
      score_ia: lead.score_ia ?? 65,
      valor_potencial_mensal: Number(lead.valor_potencial_mensal || 0),
      origem: lead.origem || 'Cadastro Manual CRM',
      lost_reason: lead.lost_reason || '',
      matricula_protocolo: lead.matricula_protocolo || '',
      notas: lead.notas || '',
    })
    setModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    try {
      const url = editingLead ? `/api/atendimento-ia/crm/${editingLead.id}` : '/api/atendimento-ia/crm'
      const method = editingLead ? 'PATCH' : 'POST'
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || 'Erro ao salvar interessado.')
        return
      }
      toast.success(editingLead ? 'Interessado atualizado!' : 'Interessado adicionado ao CRM!')
      setModalOpen(false)
      await loadLeads(true)
    } finally {
      setSaving(false)
    }
  }

  const handlePatchLead = async (
    leadId: string,
    updates: Partial<AtendimentoLead>,
    successMsg?: string
  ) => {
    const previous = leads
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, ...updates, updated_at: new Date().toISOString() } : l))
    )
    try {
      const res = await apiFetch(`/api/atendimento-ia/crm/${leadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        setLeads(previous)
        toast.error(err.error || 'Não foi possível atualizar o lead.')
        return false
      }
      if (successMsg) toast.success(successMsg)
      return true
    } catch {
      setLeads(previous)
      toast.error('Falha de rede ao atualizar lead.')
      return false
    }
  }

  const handleMoveStage = async (leadId: string, stage: LeadStage) => {
    const label = LEAD_STAGES.find((s) => s.id === stage)?.label || stage
    await handlePatchLead(leadId, { stage }, `Movido para ${label}`)
  }

  const handleDelete = async (leadId: string) => {
    const res = await apiFetch(`/api/atendimento-ia/crm/${leadId}`, { method: 'DELETE' })
    if (res.ok) {
      toast.success('Lead removido do CRM.')
      if (detailLeadId === leadId) setDetailLeadId(null)
      setConfirmDeleteId(null)
      loadLeads(true)
    } else {
      toast.error('Erro ao excluir lead.')
    }
  }

  const handleSaveDrawerNotes = async () => {
    if (!detailLead || savingNotes) return
    setSavingNotes(true)
    const ok = await handlePatchLead(
      detailLead.id,
      {
        notas: detailNotes,
        ...(detailLead.stage === 'perdido' ? { lost_reason: detailLostReason } : {}),
      },
      'Anotações salvas!'
    )
    setSavingNotes(false)
    if (ok) {
      setDetailLeadId(detailLead.id)
    }
  }

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir(field === 'responsavel' ? 'asc' : 'desc')
    }
  }

  const handleCopyPhone = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone)
      setCopiedPhone(true)
      toast.success('Telefone copiado!')
      setTimeout(() => setCopiedPhone(false), 2000)
    } catch {
      toast.error('Não foi possível copiar.')
    }
  }

  const handleScheduleLeadVisit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!detailLead || savingVisit) return
    setSavingVisit(true)
    try {
      const res = await apiFetch('/api/atendimento-ia/visitas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lead_id: detailLead.id,
          conversation_id: detailLead.conversation_id || null,
          contact_id: detailLead.contact_id || null,
          responsavel_nome: detailLead.responsavel_nome || formatPhoneDisplay(detailLead.telefone),
          telefone: detailLead.telefone,
          email: detailLead.email || '',
          aluno_nome: detailLead.aluno_nome || '',
          serie_interesse: detailLead.serie_interesse || '',
          unidade: detailLead.unidade || 'Unidade Centro',
          scheduled_date: visitDate,
          scheduled_time: visitTime,
          notes: visitNotes,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || 'Erro ao agendar visita.')
        return
      }
      toast.success('Visita guiada agendada e vinculada ao lead!')
      setVisitFormOpen(false)
      setVisitNotes('')
      await loadLeads(true)
    } finally {
      setSavingVisit(false)
    }
  }

  const handleUpdateVisitStatus = async (visitId: string, status: VisitStatus) => {
    const res = await apiFetch(`/api/atendimento-ia/visitas/${visitId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    if (res.ok) {
      toast.success(`Visita marcada como ${VISIT_STATUS_META[status]?.label || status}!`)
      await loadLeads(true)
    } else {
      toast.error('Não foi possível atualizar o status da visita.')
    }
  }

  return (
    <AtendimentoShell
      title="CRM & Funil de Matrículas"
      subtitle="Gestão visual do pipeline de famílias interessadas, qualificação por IA e conversão em matrículas."
      migrationRequired={migrationRequired}
      onRetrySchema={() => loadLeads(true)}
      actions={
        <div className="crm-header-actions">
          <div className="crm-segmented" role="group" aria-label="Modo de visualização">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              aria-pressed={viewMode === 'kanban'}
              className={`crm-segmented-btn ${viewMode === 'kanban' ? 'is-active' : ''}`}
            >
              <LayoutGrid size={14} />
              <span>Kanban</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`crm-segmented-btn ${viewMode === 'table' ? 'is-active' : ''}`}
            >
              <TableIcon size={14} />
              <span>Lista</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => loadLeads(true)}
            disabled={refreshing}
            className="crm-btn-secondary"
            title="Atualizar dados do CRM"
          >
            <RefreshCw size={14} className={refreshing ? 'crm-spin' : ''} />
            <span className="crm-hide-sm">Atualizar</span>
          </button>

          <button
            type="button"
            onClick={() => openNewModal('novo_lead')}
            className="crm-btn-primary"
          >
            <Plus size={15} />
            <span>Novo Interessado</span>
          </button>
        </div>
      }
    >
      <div className="crm-root">
        {/* KPI Bento Grid */}
        <section aria-label="Indicadores do funil" className="crm-kpi-grid">
          <article className="crm-kpi-card">
            <div className="crm-kpi-accent" style={{ background: 'linear-gradient(90deg, #3b82f6, #60a5fa)' }} />
            <div className="crm-kpi-top">
              <span className="crm-kpi-label">Total de Interessados</span>
              <span className="crm-kpi-icon" style={{ background: 'rgba(59, 130, 246, 0.14)', color: '#3b82f6' }}>
                <Users size={16} />
              </span>
            </div>
            <div className="crm-kpi-value" style={{ color: '#3b82f6' }}>{stats.total}</div>
            <div className="crm-kpi-meta">
              <span>{stats.ativos} ativos · {stats.perdidos} perdidos</span>
              <span className="crm-kpi-pill">Score médio {stats.avgScore} pts</span>
            </div>
          </article>

          <article
            className={`crm-kpi-card is-interactive ${filterTemp === 'quente' ? 'is-selected' : ''}`}
            onClick={() => setFilterTemp((prev) => (prev === 'quente' ? 'todos' : 'quente'))}
            title="Clique para filtrar leads quentes"
          >
            <div className="crm-kpi-accent" style={{ background: 'linear-gradient(90deg, #f59e0b, #fbbf24)' }} />
            <div className="crm-kpi-top">
              <span className="crm-kpi-label">Leads Quentes</span>
              <span className="crm-kpi-icon" style={{ background: 'rgba(245, 158, 11, 0.14)', color: '#f59e0b' }}>
                <Flame size={16} />
              </span>
            </div>
            <div className="crm-kpi-value" style={{ color: '#f59e0b' }}>{stats.quentes}</div>
            <div className="crm-kpi-meta">
              <span>{stats.quentesPct}% do funil ativo</span>
              <span className="crm-kpi-pill">
                {filterTemp === 'quente' ? 'Filtro ativo ✕' : 'Filtrar quentes'}
              </span>
            </div>
          </article>

          <article className="crm-kpi-card">
            <div className="crm-kpi-accent" style={{ background: 'linear-gradient(90deg, #10b981, #34d399)' }} />
            <div className="crm-kpi-top">
              <span className="crm-kpi-label">Matrículas Concluídas</span>
              <span className="crm-kpi-icon" style={{ background: 'rgba(16, 185, 129, 0.14)', color: '#10b981' }}>
                <CheckCircle2 size={16} />
              </span>
            </div>
            <div className="crm-kpi-value" style={{ color: '#10b981' }}>{stats.matriculados}</div>
            <div className="crm-kpi-meta">
              <span>Taxa de conversão</span>
              <span className="crm-kpi-pill" style={{ color: '#10b981', background: 'rgba(16,185,129,0.12)' }}>
                {stats.conversionRate}%
              </span>
            </div>
          </article>

          <article className="crm-kpi-card">
            <div className="crm-kpi-accent" style={{ background: 'linear-gradient(90deg, #7c3aed, #a78bfa)' }} />
            <div className="crm-kpi-top">
              <span className="crm-kpi-label">Potencial Mensal (Pipeline)</span>
              <span className="crm-kpi-icon" style={{ background: 'rgba(139, 92, 246, 0.14)', color: '#8b5cf6' }}>
                <Wallet size={16} />
              </span>
            </div>
            <div className="crm-kpi-value" style={{ color: '#8b5cf6' }}>{formatBRL(stats.mrr)}</div>
            <div className="crm-kpi-meta">
              <span>Projeção anual (12x)</span>
              <span className="crm-kpi-pill">{formatBRL(stats.arr)}</span>
            </div>
          </article>
        </section>

        {/* Barra Unificada de Filtros & Atalhos (Single Row Desktop, Zero Overflow) */}
        <section className="crm-toolbar-card">
          <search className="crm-toolbar">
            <div className="crm-search-box">
              <Search size={15} className="crm-search-icon" />
              <input
                type="search"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Buscar responsável, aluno, WhatsApp, série ou origem..."
                aria-label="Buscar interessados no CRM"
                className="crm-search-input"
              />
              {searchQ && (
                <button
                  type="button"
                  onClick={() => setSearchQ('')}
                  aria-label="Limpar busca"
                  className="crm-search-clear"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="crm-temp-pills" role="group" aria-label="Filtrar por temperatura">
              {[
                { id: 'todos' as const, label: 'Todas', count: stats.total, icon: Filter, color: 'hsl(var(--text-primary))' },
                { id: 'quente' as const, label: 'Quente', count: stats.quentes, icon: Flame, color: '#f59e0b' },
                { id: 'morno' as const, label: 'Morno', count: stats.mornos, icon: Thermometer, color: '#3b82f6' },
                { id: 'frio' as const, label: 'Frio', count: stats.frios, icon: Snowflake, color: '#06b6d4' },
              ].map((t) => {
                const Icon = t.icon
                const active = filterTemp === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFilterTemp(t.id)}
                    aria-pressed={active}
                    className={`crm-temp-pill ${active ? 'is-active' : ''}`}
                  >
                    <Icon size={13} style={{ color: active ? '#fff' : t.color }} />
                    <span>{t.label}</span>
                    <span className="crm-temp-count">{t.count}</span>
                  </button>
                )
              })}
            </div>

            <div className="crm-toolbar-right">
              {viewMode === 'kanban' && (
                <button
                  type="button"
                  onClick={() => setHideEmptyStages((v) => !v)}
                  aria-pressed={hideEmptyStages}
                  className={`crm-btn-toggle ${hideEmptyStages ? 'is-active' : ''}`}
                  title="Ocultar colunas sem leads para focar apenas nas etapas ativas"
                >
                  {hideEmptyStages ? <Eye size={14} /> : <EyeOff size={14} />}
                  <span>{hideEmptyStages ? 'Mostrar todas' : 'Ocultar vazias'}</span>
                </button>
              )}

              {hasActiveFilters && (
                <button type="button" onClick={clearAllFilters} className="crm-btn-clear">
                  <X size={13} />
                  <span>Limpar ({filteredLeads.length})</span>
                </button>
              )}

              <Link href="/atendimento-ia/visitas" className="crm-btn-shortcut is-blue">
                <CalendarPlus size={14} />
                <span>Visitas</span>
              </Link>

              <Link href="/matriculas/digital" className="crm-btn-shortcut is-emerald">
                <FileCheck2 size={14} />
                <span>Matrícula Digital</span>
              </Link>
            </div>
          </search>
        </section>

        {/* Visão Geral do Funil (8 etapas visíveis simultaneamente sem scroll horizontal) */}
        <section aria-label="Etapas do funil" className="crm-funnel-bar">
          {stageSummaries.map((st) => {
            const isSelected = filterStage === st.id
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setFilterStage((prev) => (prev === st.id ? 'todos' : st.id))}
                aria-pressed={isSelected}
                title={`${st.label}: ${st.count} interessado(s) · ${formatBRL(st.valueSum)}/mês. Clique para filtrar.`}
                className={`crm-funnel-step ${isSelected ? 'is-selected' : ''}`}
                style={{ '--stage-color': st.color, '--stage-bg': st.bg } as React.CSSProperties}
              >
                <div className="crm-funnel-step-top">
                  <span className="crm-funnel-step-num" style={{ color: st.color, background: st.bg }}>
                    {st.stepNumber}
                  </span>
                  <span className="crm-funnel-step-count" style={{ color: st.color }}>
                    {st.count}
                  </span>
                </div>
                <div className="crm-funnel-step-label">{st.label}</div>
                <div className="crm-funnel-step-value">
                  {st.valueSum > 0 ? formatBRL(st.valueSum) : 'R$ 0,00'}
                </div>
                <div className="crm-funnel-track">
                  <div
                    className="crm-funnel-fill"
                    style={{
                      width: `${st.count > 0 ? Math.max(12, st.fillPct) : 0}%`,
                      background: st.color,
                    }}
                  />
                </div>
              </button>
            )
          })}
        </section>

        {/* Conteúdo Principal: Kanban Grid (zero scroll horizontal) ou Lista Responsiva */}
        {loading ? (
          <div className="crm-loading-grid">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="crm-skeleton-col">
                <div className="crm-skeleton-line w-1/2" />
                <div className="crm-skeleton-card" />
                <div className="crm-skeleton-card" />
              </div>
            ))}
          </div>
        ) : leads.length === 0 ? (
          <section className="crm-empty-hero">
            <div className="crm-empty-icon">
              <Sparkles size={28} />
            </div>
            <h2>Seu Funil de Matrículas está pronto</h2>
            <p>
              As famílias atendidas pela IA no WhatsApp entram automaticamente aqui com score de intenção e série de interesse, ou você pode cadastrar manualmente um novo interessado.
            </p>
            <div className="crm-empty-actions">
              <button type="button" onClick={() => openNewModal('novo_lead')} className="crm-btn-primary">
                <Plus size={15} />
                <span>Cadastrar Primeiro Interessado</span>
              </button>
              <Link href="/atendimento-ia/simulador" className="crm-btn-secondary">
                <Sparkles size={14} />
                <span>Testar no Simulador IA</span>
              </Link>
              <Link href="/atendimento-ia" className="crm-btn-secondary">
                <MessageSquare size={14} />
                <span>Abrir Conversas WhatsApp</span>
              </Link>
            </div>
          </section>
        ) : viewMode === 'kanban' ? (
          visibleKanbanStages.length === 0 ? (
            <div className="crm-empty-filtered">
              <p>Nenhum interessado encontrado com os filtros atuais.</p>
              <button type="button" onClick={clearAllFilters} className="crm-btn-secondary">
                Limpar filtros
              </button>
            </div>
          ) : (
            <section
              aria-label="Quadro Kanban de matrículas"
              className={`crm-kanban-grid ${
                visibleKanbanStages.length < 4 || hideEmptyStages || filterStage !== 'todos'
                  ? 'is-compact-fit'
                  : ''
              }`}
            >
              {visibleKanbanStages.map((stage) => {
                const isDragOver = dragOverStage === stage.id
                return (
                  <div
                    key={stage.id}
                    className={`crm-kanban-col ${isDragOver ? 'is-drag-over' : ''}`}
                    style={{ '--stage-color': stage.color, '--stage-bg': stage.bg } as React.CSSProperties}
                    onDragOver={(e) => {
                      e.preventDefault()
                      if (dragOverStage !== stage.id) setDragOverStage(stage.id)
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        setDragOverStage(null)
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      setDragOverStage(null)
                      const leadId = e.dataTransfer.getData('text/plain') || draggingId
                      setDraggingId(null)
                      if (leadId) {
                        const existing = leads.find((l) => l.id === leadId)
                        if (existing && existing.stage !== stage.id) {
                          handleMoveStage(leadId, stage.id)
                        }
                      }
                    }}
                  >
                    <div className="crm-col-top-bar" style={{ background: stage.color }} />
                    <header className="crm-col-header">
                      <div className="crm-col-title-wrap">
                        <span className="crm-col-step" style={{ background: stage.bg, color: stage.color }}>
                          {stage.stepNumber}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <h2 className="crm-col-title" title={stage.label}>
                            {stage.label}
                          </h2>
                          <div className="crm-col-subtotal">
                            {stage.valueSum > 0 ? `${formatBRL(stage.valueSum)}/mês` : 'Sem valor estimado'}
                          </div>
                        </div>
                      </div>
                      <div className="crm-col-header-right">
                        <span className="crm-col-count" style={{ background: stage.bg, color: stage.color }}>
                          {stage.count}
                        </span>
                        <button
                          type="button"
                          onClick={() => openNewModal(stage.id)}
                          className="crm-col-add-btn"
                          title={`Adicionar interessado em ${stage.label}`}
                          aria-label={`Adicionar interessado em ${stage.label}`}
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    </header>

                    <div className="crm-col-body">
                      {stage.items.length === 0 ? (
                        <button
                          type="button"
                          onClick={() => openNewModal(stage.id)}
                          className="crm-col-empty"
                        >
                          <span>Nenhum lead nesta etapa</span>
                          <span className="crm-col-empty-hint">+ Adicionar ou arraste aqui</span>
                        </button>
                      ) : (
                        stage.items.map((lead) => {
                          const temp = TEMP_META[lead.temperature] || TEMP_META.morno
                          const TempIcon = temp.icon
                          const nextStage = getNextStage(lead.stage)
                          const isDragging = draggingId === lead.id
                          const cleanDigits = (lead.telefone || '').replace(/\D/g, '')

                          return (
                            <article
                              key={lead.id}
                              draggable
                              onDragStart={(e) => {
                                setDraggingId(lead.id)
                                e.dataTransfer.setData('text/plain', lead.id)
                                e.dataTransfer.effectAllowed = 'move'
                              }}
                              onDragEnd={() => {
                                setDraggingId(null)
                                setDragOverStage(null)
                              }}
                              className={`crm-lead-card ${isDragging ? 'is-dragging' : ''}`}
                            >
                              <div className="crm-card-top">
                                <button
                                  type="button"
                                  onClick={() => setDetailLeadId(lead.id)}
                                  className="crm-card-name-btn"
                                  title="Abrir detalhes do interessado"
                                >
                                  <GripVertical size={13} className="crm-drag-grip" />
                                  <span className="crm-card-name">
                                    {lead.responsavel_nome || formatPhoneDisplay(lead.telefone)}
                                  </span>
                                </button>

                                <div className="crm-card-badges">
                                  <span
                                    className="crm-temp-badge"
                                    style={{
                                      color: temp.color,
                                      background: temp.bg,
                                      borderColor: temp.border,
                                    }}
                                    title={`Temperatura: ${temp.label}`}
                                  >
                                    <TempIcon size={11} />
                                    <span>{temp.label}</span>
                                  </span>
                                  <span className="crm-score-badge" title="Score de qualificação IA">
                                    {lead.score_ia} pts
                                  </span>
                                </div>
                              </div>

                              {(lead.aluno_nome || lead.serie_interesse || lead.segmento_interesse) && (
                                <div
                                  className="crm-card-student"
                                  onClick={() => setDetailLeadId(lead.id)}
                                  style={{ cursor: 'pointer' }}
                                >
                                  <GraduationCap size={13} style={{ flexShrink: 0, opacity: 0.7 }} />
                                  <span className="crm-truncate">
                                    {lead.aluno_nome ? <strong>{lead.aluno_nome}</strong> : 'Aluno a confirmar'}
                                    {(lead.serie_interesse || lead.segmento_interesse) &&
                                      ` · ${lead.serie_interesse || lead.segmento_interesse}`}
                                  </span>
                                </div>
                              )}

                              <div className="crm-card-meta">
                                <span className="crm-card-phone">
                                  <Phone size={11} />
                                  <span>{formatPhoneDisplay(lead.telefone)}</span>
                                </span>
                                {Number(lead.valor_potencial_mensal || 0) > 0 && (
                                  <span className="crm-card-price">
                                    {formatBRL(Number(lead.valor_potencial_mensal))}/mês
                                  </span>
                                )}
                              </div>

                              {(() => {
                                const pv = getPrimaryVisit(lead.visits)
                                if (!pv) return null
                                const vst = VISIT_STATUS_META[pv.status]
                                return (
                                  <button
                                    type="button"
                                    onClick={() => setDetailLeadId(lead.id)}
                                    className="crm-card-visit-pill"
                                    style={{ color: vst.color, background: vst.bg }}
                                    title="Clique para gerenciar esta visita"
                                  >
                                    <CalendarPlus size={12} />
                                    <span className="crm-truncate">
                                      Visita {formatVisitShortDate(pv.scheduled_date)} · {pv.scheduled_time} ({vst.label})
                                    </span>
                                    {pv.created_by_ai && <span className="crm-visit-ai-tag">IA</span>}
                                  </button>
                                )
                              })()}

                              {lead.notas && (
                                <p className="crm-card-notes" onClick={() => setDetailLeadId(lead.id)}>
                                  {lead.notas}
                                </p>
                              )}

                              <footer className="crm-card-footer">
                                <select
                                  aria-label={`Mover estágio de ${lead.responsavel_nome || lead.telefone}`}
                                  value={lead.stage}
                                  onChange={(e) => handleMoveStage(lead.id, e.target.value as LeadStage)}
                                  className="crm-select-auto crm-card-select"
                                >
                                  {LEAD_STAGES.map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.label}
                                    </option>
                                  ))}
                                </select>

                                <div className="crm-card-actions">
                                  {nextStage && (
                                    <button
                                      type="button"
                                      onClick={() => handleMoveStage(lead.id, nextStage)}
                                      className="crm-icon-btn is-advance"
                                      title={`Avançar para ${LEAD_STAGES.find((s) => s.id === nextStage)?.label}`}
                                      aria-label="Avançar para próxima etapa"
                                    >
                                      <ArrowRight size={13} />
                                    </button>
                                  )}

                                  {lead.conversation_id ? (
                                    <Link
                                      href={`/atendimento-ia?conversationId=${lead.conversation_id}`}
                                      className="crm-icon-btn"
                                      title="Abrir conversa no Atendimento IA"
                                      aria-label="Abrir conversa no Atendimento IA"
                                    >
                                      <MessageSquare size={13} />
                                    </Link>
                                  ) : cleanDigits ? (
                                    <a
                                      href={`https://wa.me/${cleanDigits}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="crm-icon-btn"
                                      title="Chamar no WhatsApp"
                                      aria-label="Chamar no WhatsApp"
                                    >
                                      <MessageSquare size={13} />
                                    </a>
                                  ) : null}

                                  <button
                                    type="button"
                                    onClick={() => openEditModal(lead)}
                                    className="crm-icon-btn"
                                    title="Editar interessado"
                                    aria-label="Editar interessado"
                                  >
                                    <Edit3 size={13} />
                                  </button>
                                </div>
                              </footer>
                            </article>
                          )
                        })
                      )}
                    </div>
                  </div>
                )
              })}
            </section>
          )
        ) : (
          /* Modo Lista Responsiva — Zero Horizontal Scroll */
          <div
            tabIndex={0}
            role="region"
            aria-label="Tabela de interessados do CRM"
            className="crm-table-wrapper"
          >
            {sortedLeads.length === 0 ? (
              <div className="crm-empty-filtered">
                <p>Nenhum interessado encontrado com os filtros atuais.</p>
                {hasActiveFilters && (
                  <button type="button" onClick={clearAllFilters} className="crm-btn-secondary">
                    Limpar filtros
                  </button>
                )}
              </div>
            ) : (
              <table className="crm-table">
                <thead>
                  <tr>
                    <th style={{ width: '24%' }}>
                      <button type="button" onClick={() => toggleSort('responsavel')} className="crm-sort-btn">
                        <span>Responsável & Contato</span>
                        {sortField === 'responsavel' ? (
                          sortDir === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />
                        ) : (
                          <ArrowUpDown size={12} style={{ opacity: 0.45 }} />
                        )}
                      </button>
                    </th>
                    <th style={{ width: '21%' }}>Estudante & Interesse</th>
                    <th style={{ width: '17%' }}>
                      <button type="button" onClick={() => toggleSort('stage')} className="crm-sort-btn">
                        <span>Etapa do Funil</span>
                        {sortField === 'stage' ? (
                          sortDir === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />
                        ) : (
                          <ArrowUpDown size={12} style={{ opacity: 0.45 }} />
                        )}
                      </button>
                    </th>
                    <th style={{ width: '14%' }}>
                      <button type="button" onClick={() => toggleSort('score')} className="crm-sort-btn">
                        <span>Temp. / Score</span>
                        {sortField === 'score' ? (
                          sortDir === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />
                        ) : (
                          <ArrowUpDown size={12} style={{ opacity: 0.45 }} />
                        )}
                      </button>
                    </th>
                    <th style={{ width: '12%' }}>
                      <button type="button" onClick={() => toggleSort('valor')} className="crm-sort-btn">
                        <span>Potencial</span>
                        {sortField === 'valor' ? (
                          sortDir === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />
                        ) : (
                          <ArrowUpDown size={12} style={{ opacity: 0.45 }} />
                        )}
                      </button>
                    </th>
                    <th style={{ width: '12%', textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedLeads.map((lead) => {
                    const temp = TEMP_META[lead.temperature] || TEMP_META.morno
                    const TempIcon = temp.icon
                    const st = LEAD_STAGES.find((s) => s.id === lead.stage)
                    const cleanDigits = (lead.telefone || '').replace(/\D/g, '')

                    return (
                      <tr key={lead.id}>
                        <th scope="row" className="crm-td-primary">
                          <button
                            type="button"
                            onClick={() => setDetailLeadId(lead.id)}
                            className="crm-table-name-btn"
                          >
                            {lead.responsavel_nome || 'Sem nome'}
                          </button>
                          <div className="crm-table-sub">
                            <span>{formatPhoneDisplay(lead.telefone)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatRelativeDate(lead.updated_at)}</span>
                          </div>
                        </th>
                        <td data-label="Estudante">
                          <div className="crm-table-main-text">
                            {lead.aluno_nome || 'Aluno a confirmar'}
                          </div>
                          <div className="crm-table-sub">
                            {lead.serie_interesse || lead.segmento_interesse || 'Série não informada'}
                            {lead.turno_interesse ? ` · ${lead.turno_interesse}` : ''}
                          </div>
                          {(() => {
                            const pv = getPrimaryVisit(lead.visits)
                            if (!pv) return null
                            const vst = VISIT_STATUS_META[pv.status]
                            return (
                              <div
                                className="crm-table-visit-chip"
                                style={{ color: vst.color, background: vst.bg }}
                              >
                                <CalendarPlus size={11} />
                                <span>
                                  {formatVisitShortDate(pv.scheduled_date)} {pv.scheduled_time} · {vst.label}
                                </span>
                              </div>
                            )
                          })()}
                        </td>
                        <td data-label="Etapa">
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%' }}>
                            <span
                              aria-hidden="true"
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                background: st?.color || '#60a5fa',
                                flexShrink: 0,
                              }}
                            />
                            <select
                              aria-label={`Etapa de ${lead.responsavel_nome || lead.telefone}`}
                              value={lead.stage}
                              onChange={(e) => handleMoveStage(lead.id, e.target.value as LeadStage)}
                              className="crm-select-auto crm-table-stage-select"
                            >
                              {LEAD_STAGES.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                        <td data-label="Temp. / Score">
                          <div className="crm-table-temp-row">
                            <span
                              className="crm-temp-badge"
                              style={{ color: temp.color, background: temp.bg, borderColor: temp.border }}
                            >
                              <TempIcon size={11} />
                              <span>{temp.label}</span>
                            </span>
                            <span className="crm-score-badge">{lead.score_ia} pts</span>
                          </div>
                        </td>
                        <td data-label="Potencial">
                          <div className="crm-table-main-text">
                            {formatBRL(Number(lead.valor_potencial_mensal || 0))}
                          </div>
                          <div className="crm-table-sub">/mês</div>
                        </td>
                        <td data-label="Ações" className="crm-td-actions">
                          <div className="crm-table-actions">
                            {lead.conversation_id ? (
                              <Link
                                href={`/atendimento-ia?conversationId=${lead.conversation_id}`}
                                className="crm-icon-btn"
                                title="Abrir conversa"
                                aria-label="Abrir conversa"
                              >
                                <MessageSquare size={14} />
                              </Link>
                            ) : cleanDigits ? (
                              <a
                                href={`https://wa.me/${cleanDigits}`}
                                target="_blank"
                                rel="noreferrer"
                                className="crm-icon-btn"
                                title="Abrir WhatsApp"
                                aria-label="Abrir WhatsApp"
                              >
                                <MessageSquare size={14} />
                              </a>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => openEditModal(lead)}
                              className="crm-icon-btn"
                              title="Editar"
                              aria-label="Editar"
                            >
                              <Edit3 size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDetailLeadId(lead.id)}
                              className="crm-icon-btn is-danger"
                              title="Mais opções / Excluir"
                              aria-label="Detalhes e exclusão"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Slide-Over Detail Drawer (<dialog>) */}
      <dialog
        ref={drawerDialogRef}
        aria-labelledby="crm-drawer-title"
        className="crm-drawer-dialog"
        {...({ closedby: 'any' } as any)}
      >
        {detailLead && (
          <div className="crm-drawer-content">
            <header className="crm-drawer-header">
              <div style={{ minWidth: 0 }}>
                <div className="crm-drawer-eyebrow">
                  <span>{detailLead.origem || 'CRM Matrículas'}</span>
                  <span>·</span>
                  <span>Atualizado {formatRelativeDate(detailLead.updated_at)}</span>
                </div>
                <h1 id="crm-drawer-title" className="crm-drawer-title">
                  {detailLead.responsavel_nome || formatPhoneDisplay(detailLead.telefone)}
                </h1>
              </div>
              <button
                type="button"
                onClick={() => setDetailLeadId(null)}
                aria-label="Fechar detalhes"
                className="crm-dialog-close"
              >
                <X size={18} />
              </button>
            </header>

            <div className="crm-drawer-body">
              {/* Temperatura rápida */}
              <div className="crm-drawer-section">
                <span className="crm-drawer-section-label">Temperatura do Lead</span>
                <div className="crm-drawer-temp-row">
                  {(['quente', 'morno', 'frio'] as LeadTemperature[]).map((tKey) => {
                    const meta = TEMP_META[tKey]
                    const Icon = meta.icon
                    const active = detailLead.temperature === tKey
                    return (
                      <button
                        key={tKey}
                        type="button"
                        onClick={() =>
                          handlePatchLead(detailLead.id, { temperature: tKey }, `Temperatura: ${meta.label}`)
                        }
                        className={`crm-drawer-chip ${active ? 'is-active' : ''}`}
                        style={{
                          '--chip-color': meta.color,
                          '--chip-bg': meta.bg,
                        } as React.CSSProperties}
                      >
                        <Icon size={13} />
                        <span>{meta.label}</span>
                      </button>
                    )
                  })}
                  <div className="crm-drawer-score">
                    <span>Score IA:</span>
                    <strong>{detailLead.score_ia}/100</strong>
                  </div>
                </div>
              </div>

              {/* Mover Etapa do Funil */}
              <div className="crm-drawer-section">
                <span className="crm-drawer-section-label">Etapa do Funil</span>
                <div className="crm-drawer-stages-grid">
                  {LEAD_STAGES.map((st, idx) => {
                    const active = detailLead.stage === st.id
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => handleMoveStage(detailLead.id, st.id)}
                        className={`crm-drawer-stage-btn ${active ? 'is-active' : ''}`}
                        style={{
                          '--stage-color': st.color,
                          '--stage-bg': st.bg,
                        } as React.CSSProperties}
                      >
                        <span className="crm-drawer-stage-num">{String(idx + 1).padStart(2, '0')}</span>
                        <span className="crm-truncate">{st.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Dados de Contato e Estudante */}
              <div className="crm-drawer-info-grid">
                <div className="crm-info-box">
                  <span className="crm-info-label">WhatsApp</span>
                  <div className="crm-info-value-row">
                    <strong>{formatPhoneDisplay(detailLead.telefone)}</strong>
                    {detailLead.telefone && (
                      <button
                        type="button"
                        onClick={() => handleCopyPhone(detailLead.telefone)}
                        className="crm-mini-btn"
                        title="Copiar número"
                      >
                        {copiedPhone ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                    )}
                  </div>
                </div>

                <div className="crm-info-box">
                  <span className="crm-info-label">Potencial Mensal</span>
                  <strong style={{ color: '#8b5cf6' }}>
                    {formatBRL(Number(detailLead.valor_potencial_mensal || 0))}/mês
                  </strong>
                  <span className="crm-info-sub">
                    {formatBRL(Number(detailLead.valor_potencial_mensal || 0) * 12)}/ano
                  </span>
                </div>

                <div className="crm-info-box">
                  <span className="crm-info-label">Estudante</span>
                  <strong>{detailLead.aluno_nome || 'A confirmar'}</strong>
                  <span className="crm-info-sub">
                    {detailLead.aluno_idade ? `${detailLead.aluno_idade} anos · ` : ''}
                    {detailLead.serie_interesse || detailLead.segmento_interesse || 'Série não definida'}
                  </span>
                </div>

                <div className="crm-info-box">
                  <span className="crm-info-label">Turno & Unidade</span>
                  <strong>
                    {detailLead.turno_interesse || 'A definir'} · {detailLead.ano_letivo || '2027'}
                  </strong>
                  <span className="crm-info-sub">
                    <Building2 size={11} style={{ display: 'inline', marginRight: 4 }} />
                    {detailLead.unidade || 'Unidade Centro'}
                  </span>
                </div>
              </div>

              {detailLead.email && (
                <div className="crm-info-box">
                  <span className="crm-info-label">E-mail</span>
                  <strong>{detailLead.email}</strong>
                </div>
              )}

              {/* Resumo da Conversa Vinculada */}
              {detailLead.conversation && (
                <div className="crm-drawer-section">
                  <div className="crm-drawer-section-head">
                    <span className="crm-drawer-section-label">Conversa Vinculada ({detailLead.conversation.channel === 'simulator' ? 'Simulador' : 'WhatsApp'})</span>
                    <Link
                      href={`/atendimento-ia?conversationId=${detailLead.conversation.id}`}
                      className="crm-mini-link"
                    >
                      <MessageSquare size={12} />
                      <span>Abrir chat</span>
                    </Link>
                  </div>
                  <div className="crm-info-box" style={{ gap: 6 }}>
                    {detailLead.conversation.last_message_preview && (
                      <div style={{ fontSize: 12.5, color: 'hsl(var(--text-primary))' }}>
                        <strong>Última msg:</strong> {detailLead.conversation.last_message_preview}
                      </div>
                    )}
                    {detailLead.conversation.memoria_resumo && (
                      <div style={{ fontSize: 11.5, color: 'hsl(var(--text-secondary))', whiteSpace: 'pre-line', maxHeight: 96, overflowY: 'auto' }}>
                        {detailLead.conversation.memoria_resumo}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Visitas Agendadas Vinculadas */}
              <div className="crm-drawer-section">
                <div className="crm-drawer-section-head">
                  <span className="crm-drawer-section-label">
                    Visitas Agendadas ({detailLead.visits?.length || 0})
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisitFormOpen((v) => !v)}
                    className="crm-mini-link-btn"
                  >
                    <CalendarPlus size={12} />
                    <span>{visitFormOpen ? 'Fechar' : 'Agendar aqui'}</span>
                  </button>
                </div>

                {visitFormOpen && (
                  <form onSubmit={handleScheduleLeadVisit} className="crm-drawer-visit-form">
                    <div className="crm-form-grid-2">
                      <div className="crm-field">
                        <label htmlFor="drawer-visit-date">Data *</label>
                        <input
                          id="drawer-visit-date"
                          type="date"
                          required
                          value={visitDate}
                          onChange={(e) => setVisitDate(e.target.value)}
                        />
                      </div>
                      <div className="crm-field">
                        <label htmlFor="drawer-visit-time">Horário *</label>
                        <select
                          id="drawer-visit-time"
                          value={visitTime}
                          onChange={(e) => setVisitTime(e.target.value)}
                        >
                          {(visitSlotsInfo.length > 0
                            ? visitSlotsInfo
                            : ['08:30', '10:00', '14:00', '15:30', '16:30'].map((t) => ({
                                time: t,
                                booked: 0,
                                capacity: 2,
                                available: true,
                              }))
                          ).map((s) => (
                            <option key={s.time} value={s.time} disabled={!s.available}>
                              {s.time} ({s.booked}/{s.capacity} ocup.)
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="crm-field">
                      <label htmlFor="drawer-visit-notes">Observações da visita</label>
                      <input
                        id="drawer-visit-notes"
                        value={visitNotes}
                        onChange={(e) => setVisitNotes(e.target.value)}
                        placeholder="Ex: Pais querem conhecer laboratório e ensino infantil..."
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => setVisitFormOpen(false)}
                        className="crm-btn-secondary"
                      >
                        Cancelar
                      </button>
                      <button type="submit" disabled={savingVisit} className="crm-btn-primary">
                        {savingVisit ? 'Agendando...' : 'Confirmar Visita'}
                      </button>
                    </div>
                  </form>
                )}

                {(detailLead.visits || []).length === 0 ? (
                  <div className="crm-info-box" style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                    Nenhuma visita agendada para este interessado ainda.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {(detailLead.visits || []).map((v) => {
                      const vst = VISIT_STATUS_META[v.status]
                      return (
                        <div key={v.id} className="crm-drawer-visit-item">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <strong style={{ fontSize: 12.5 }}>
                              {v.scheduled_date.split('-').reverse().join('/')} às {v.scheduled_time}
                            </strong>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              {v.created_by_ai && <span className="crm-visit-ai-tag">IA</span>}
                              <span
                                className="crm-temp-badge"
                                style={{ color: vst.color, background: vst.bg }}
                              >
                                {vst.label}
                              </span>
                            </div>
                          </div>
                          {v.notes && (
                            <div style={{ fontSize: 11.5, color: 'hsl(var(--text-secondary))' }}>{v.notes}</div>
                          )}
                          {(v.status === 'agendada' || v.status === 'confirmada') && (
                            <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                              {v.status === 'agendada' && (
                                <button
                                  type="button"
                                  onClick={() => handleUpdateVisitStatus(v.id, 'confirmada')}
                                  className="crm-visit-action is-confirm"
                                >
                                  Confirmar
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleUpdateVisitStatus(v.id, 'realizada')}
                                className="crm-visit-action is-done"
                              >
                                Marcar Realizada
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUpdateVisitStatus(v.id, 'cancelada')}
                                className="crm-visit-action is-cancel"
                              >
                                Cancelar
                              </button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Anotações e Motivo de Perda */}
              <div className="crm-drawer-section">
                <label htmlFor="drawer-notes" className="crm-drawer-section-label">
                  Anotações Comerciais
                </label>
                <textarea
                  id="drawer-notes"
                  rows={3}
                  value={detailNotes}
                  onChange={(e) => setDetailNotes(e.target.value)}
                  placeholder="Registre observações sobre a família, propostas enviadas ou próximos passos..."
                />
                {detailLead.stage === 'perdido' && (
                  <div style={{ marginTop: 8 }}>
                    <label htmlFor="drawer-lost-reason" className="crm-drawer-section-label">
                      Motivo da Perda
                    </label>
                    <input
                      id="drawer-lost-reason"
                      type="text"
                      value={detailLostReason}
                      onChange={(e) => setDetailLostReason(e.target.value)}
                      placeholder="Ex: Valor da mensalidade, distância, optou por outra escola..."
                    />
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                  <button
                    type="button"
                    onClick={handleSaveDrawerNotes}
                    disabled={savingNotes}
                    className="crm-btn-secondary"
                  >
                    <Save size={13} />
                    <span>{savingNotes ? 'Salvando...' : 'Salvar Anotações'}</span>
                  </button>
                </div>
              </div>

              {/* Atalhos Rápidos */}
              <div className="crm-drawer-shortcuts">
                {detailLead.conversation_id ? (
                  <Link
                    href={`/atendimento-ia?conversationId=${detailLead.conversation_id}`}
                    className="crm-btn-shortcut is-blue"
                  >
                    <MessageSquare size={14} />
                    <span>Ver Conversa IA</span>
                  </Link>
                ) : detailLead.telefone ? (
                  <a
                    href={`https://wa.me/${detailLead.telefone.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="crm-btn-shortcut is-emerald"
                  >
                    <ExternalLink size={14} />
                    <span>Abrir WhatsApp</span>
                  </a>
                ) : null}

                <button
                  type="button"
                  onClick={() => setVisitFormOpen(true)}
                  className="crm-btn-shortcut is-blue"
                >
                  <CalendarPlus size={14} />
                  <span>Agendar Visita</span>
                </button>

                <Link href="/matriculas/digital" className="crm-btn-shortcut is-emerald">
                  <FileCheck2 size={14} />
                  <span>Matrícula Digital</span>
                </Link>
              </div>
            </div>

            <footer className="crm-drawer-footer">
              {confirmDeleteId === detailLead.id ? (
                <div className="crm-confirm-delete">
                  <span>Excluir este lead?</span>
                  <button
                    type="button"
                    onClick={() => handleDelete(detailLead.id)}
                    className="crm-btn-danger"
                  >
                    Confirmar Exclusão
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="crm-btn-secondary"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(detailLead.id)}
                  className="crm-btn-danger-ghost"
                >
                  <Trash2 size={14} />
                  <span>Excluir Lead</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const target = detailLead
                  setDetailLeadId(null)
                  openEditModal(target)
                }}
                className="crm-btn-primary"
              >
                <Edit3 size={14} />
                <span>Editar Cadastro Completo</span>
              </button>
            </footer>
          </div>
        )}
      </dialog>

      {/* Modal Criar / Editar Interessado (<dialog>) */}
      <dialog
        ref={formDialogRef}
        aria-labelledby="crm-form-title"
        className="crm-modal-dialog"
        {...({ closedby: 'any' } as any)}
      >
        <form onSubmit={handleSave} className="crm-modal-form">
          <header className="crm-modal-header">
            <div>
              <h1 id="crm-form-title" className="crm-modal-title">
                {editingLead ? 'Editar Interessado' : 'Novo Interessado no CRM'}
              </h1>
              <p className="crm-modal-subtitle">
                Preencha os dados da família e acompanhe o avanço até a matrícula concluída.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              aria-label="Fechar janela"
              className="crm-dialog-close"
            >
              <X size={18} />
            </button>
          </header>

          <div className="crm-modal-body">
            <fieldset className="crm-fieldset">
              <legend>Dados do Responsável</legend>
              <div className="crm-form-grid-2">
                <div className="crm-field">
                  <label htmlFor="crm-responsavel">Nome do Responsável *</label>
                  <input
                    id="crm-responsavel"
                    autoFocus
                    required
                    value={form.responsavel_nome}
                    onChange={(e) => setForm({ ...form, responsavel_nome: e.target.value })}
                    placeholder="Ex: Ana Paula Silva"
                  />
                </div>
                <div className="crm-field">
                  <label htmlFor="crm-telefone">WhatsApp (com DDD) *</label>
                  <input
                    id="crm-telefone"
                    required
                    type="tel"
                    inputMode="tel"
                    value={form.telefone}
                    onChange={(e) => setForm({ ...form, telefone: e.target.value })}
                    placeholder="Ex: 5511999998888"
                  />
                </div>
                <div className="crm-field">
                  <label htmlFor="crm-email">E-mail</label>
                  <input
                    id="crm-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="familia@email.com"
                  />
                </div>
                <div className="crm-field">
                  <label htmlFor="crm-origem">Origem do Lead</label>
                  <input
                    id="crm-origem"
                    value={form.origem}
                    onChange={(e) => setForm({ ...form, origem: e.target.value })}
                    placeholder="WhatsApp IA, Indicação, Instagram..."
                  />
                </div>
              </div>
            </fieldset>

            <fieldset className="crm-fieldset">
              <legend>Interesse do Estudante</legend>
              <div className="crm-form-grid-2">
                <div className="crm-field">
                  <label htmlFor="crm-aluno">Nome do Aluno(a)</label>
                  <input
                    id="crm-aluno"
                    value={form.aluno_nome}
                    onChange={(e) => setForm({ ...form, aluno_nome: e.target.value })}
                    placeholder="Ex: Lucas Silva"
                  />
                </div>
                <div className="crm-field">
                  <label htmlFor="crm-idade">Idade</label>
                  <input
                    id="crm-idade"
                    value={form.aluno_idade}
                    onChange={(e) => setForm({ ...form, aluno_idade: e.target.value })}
                    placeholder="Ex: 8 anos"
                  />
                </div>
                <div className="crm-field">
                  <label htmlFor="crm-segmento">Segmento</label>
                  <select
                    id="crm-segmento"
                    value={form.segmento_interesse}
                    onChange={(e) => setForm({ ...form, segmento_interesse: e.target.value })}
                  >
                    <option value="">Selecionar segmento...</option>
                    {SEGMENTO_OPTIONS.map((seg) => (
                      <option key={seg} value={seg}>
                        {seg}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="crm-field">
                  <label htmlFor="crm-serie">Série / Turma de Interesse</label>
                  <input
                    id="crm-serie"
                    value={form.serie_interesse}
                    onChange={(e) => setForm({ ...form, serie_interesse: e.target.value })}
                    placeholder="Ex: 3º Ano Fund. I"
                  />
                </div>
                <div className="crm-field">
                  <label htmlFor="crm-turno">Turno</label>
                  <select
                    id="crm-turno"
                    value={form.turno_interesse}
                    onChange={(e) => setForm({ ...form, turno_interesse: e.target.value })}
                  >
                    {TURNO_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="crm-field">
                  <label htmlFor="crm-ano">Ano Letivo</label>
                  <input
                    id="crm-ano"
                    value={form.ano_letivo}
                    onChange={(e) => setForm({ ...form, ano_letivo: e.target.value })}
                  />
                </div>
              </div>
            </fieldset>

            <fieldset className="crm-fieldset">
              <legend>Pipeline & Qualificação</legend>
              <div className="crm-form-grid-3">
                <div className="crm-field">
                  <label htmlFor="crm-stage">Estágio</label>
                  <select
                    id="crm-stage"
                    value={form.stage}
                    onChange={(e) => setForm({ ...form, stage: e.target.value as LeadStage })}
                  >
                    {LEAD_STAGES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="crm-field">
                  <label htmlFor="crm-temp">Temperatura</label>
                  <select
                    id="crm-temp"
                    value={form.temperature}
                    onChange={(e) => setForm({ ...form, temperature: e.target.value as LeadTemperature })}
                  >
                    <option value="quente">🔥 Quente</option>
                    <option value="morno">🌡️ Morno</option>
                    <option value="frio">❄️ Frio</option>
                  </select>
                </div>
                <div className="crm-field">
                  <label htmlFor="crm-valor">Mensalidade Est. (R$)</label>
                  <input
                    id="crm-valor"
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.valor_potencial_mensal}
                    onChange={(e) => setForm({ ...form, valor_potencial_mensal: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="crm-form-grid-2" style={{ marginTop: 10 }}>
                <div className="crm-field">
                  <label htmlFor="crm-score">Score IA ({form.score_ia} pts)</label>
                  <input
                    id="crm-score"
                    type="range"
                    min="0"
                    max="100"
                    value={form.score_ia}
                    onChange={(e) => setForm({ ...form, score_ia: Number(e.target.value) })}
                  />
                </div>
                <div className="crm-field">
                  <label htmlFor="crm-unidade">Unidade</label>
                  <input
                    id="crm-unidade"
                    value={form.unidade}
                    onChange={(e) => setForm({ ...form, unidade: e.target.value })}
                  />
                </div>
              </div>

              {form.stage === 'perdido' && (
                <div className="crm-field" style={{ marginTop: 10 }}>
                  <label htmlFor="crm-lost-reason">Motivo da Perda</label>
                  <input
                    id="crm-lost-reason"
                    value={form.lost_reason}
                    onChange={(e) => setForm({ ...form, lost_reason: e.target.value })}
                    placeholder="Ex: Orçamento, distância, desistência..."
                  />
                </div>
              )}

              {form.stage === 'matriculado' && (
                <div className="crm-field" style={{ marginTop: 10 }}>
                  <label htmlFor="crm-protocolo">Protocolo da Matrícula</label>
                  <input
                    id="crm-protocolo"
                    value={form.matricula_protocolo}
                    onChange={(e) => setForm({ ...form, matricula_protocolo: e.target.value })}
                    placeholder="Ex: MAT-2027-00142"
                  />
                </div>
              )}
            </fieldset>

            <div className="crm-field">
              <label htmlFor="crm-notas">Anotações Comerciais</label>
              <textarea
                id="crm-notas"
                rows={3}
                value={form.notas}
                onChange={(e) => setForm({ ...form, notas: e.target.value })}
                placeholder="Detalhes da conversa, interesse em bolsa, horários preferidos para visita..."
              />
            </div>
          </div>

          <footer className="crm-modal-footer">
            <button type="button" onClick={() => setModalOpen(false)} className="crm-btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="crm-btn-primary">
              {saving ? 'Salvando...' : editingLead ? 'Salvar Alterações' : 'Adicionar ao CRM'}
            </button>
          </footer>
        </form>
      </dialog>

      <style jsx global>{`
        .crm-root {
          display: flex;
          flex-direction: column;
          gap: 14px;
          width: 100%;
          max-width: 100%;
          min-width: 0;
        }

        .crm-header-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .crm-segmented {
          display: inline-flex;
          padding: 3px;
          border-radius: 11px;
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-subtle));
          gap: 2px;
        }

        .crm-segmented-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 12px;
          border-radius: 8px;
          border: none;
          background: transparent;
          color: hsl(var(--text-secondary));
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.16s ease;
        }

        .crm-segmented-btn.is-active {
          background: linear-gradient(135deg, #2563eb, #4f46e5);
          color: #fff;
          box-shadow: 0 2px 8px rgba(37, 99, 235, 0.28);
        }

        .crm-btn-primary {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 8px 15px;
          border-radius: 10px;
          border: none;
          background: linear-gradient(135deg, #2563eb 0%, #7c3aed 100%);
          color: #fff;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
          box-shadow: 0 4px 14px rgba(59, 130, 246, 0.28);
          transition: transform 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
          white-space: nowrap;
        }

        .crm-btn-primary:hover:not(:disabled) {
          transform: translateY(-1px);
          box-shadow: 0 6px 18px rgba(79, 70, 229, 0.36);
        }

        .crm-btn-primary:disabled {
          opacity: 0.65;
          cursor: not-allowed;
        }

        .crm-btn-secondary {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 8px 13px;
          border-radius: 10px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-primary));
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
          text-decoration: none;
          transition: all 0.15s ease;
          white-space: nowrap;
        }

        .crm-btn-secondary:hover:not(:disabled) {
          border-color: hsl(var(--border-default));
          background: hsl(var(--bg-overlay));
        }

        .crm-spin {
          animation: crmSpin 0.8s linear infinite;
        }

        @keyframes crmSpin {
          to {
            transform: rotate(360deg);
          }
        }

        /* KPI Grid */
        .crm-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px;
        }

        @media (max-width: 1080px) {
          .crm-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 560px) {
          .crm-kpi-grid {
            grid-template-columns: 1fr;
          }
          .crm-hide-sm {
            display: none;
          }
        }

        .crm-kpi-card {
          position: relative;
          overflow: hidden;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 14px 16px;
          display: flex;
          flex-direction: column;
          gap: 8px;
          box-shadow: var(--shadow-sm);
          transition: border-color 0.16s ease, transform 0.16s ease, box-shadow 0.16s ease;
        }

        .crm-kpi-card.is-interactive {
          cursor: pointer;
        }

        .crm-kpi-card.is-interactive:hover,
        .crm-kpi-card.is-selected {
          border-color: rgba(245, 158, 11, 0.55);
          transform: translateY(-1px);
          box-shadow: 0 8px 22px rgba(245, 158, 11, 0.12);
        }

        .crm-kpi-accent {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3px;
          opacity: 0.9;
        }

        .crm-kpi-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }

        .crm-kpi-label {
          font-size: 12px;
          font-weight: 700;
          color: hsl(var(--text-muted));
        }

        .crm-kpi-icon {
          width: 30px;
          height: 30px;
          border-radius: 9px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .crm-kpi-value {
          font-size: clamp(1.35rem, 1.15rem + 0.8vw, 1.7rem);
          font-weight: 900;
          letter-spacing: -0.025em;
          line-height: 1.1;
        }

        .crm-kpi-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          font-size: 11.5px;
          color: hsl(var(--text-secondary));
          flex-wrap: wrap;
        }

        .crm-kpi-pill {
          font-size: 10.5px;
          font-weight: 700;
          padding: 2px 8px;
          border-radius: 999px;
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-secondary));
          white-space: nowrap;
        }

        /* Unified Filter Toolbar */
        .crm-toolbar-card {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 10px 12px;
          box-shadow: var(--shadow-sm);
        }

        .crm-toolbar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px;
          width: 100%;
        }

        .crm-search-box {
          position: relative;
          flex: 1 1 250px;
          min-width: 0;
          display: flex;
          align-items: center;
        }

        .crm-search-icon {
          position: absolute;
          left: 11px;
          color: hsl(var(--text-muted));
          pointer-events: none;
        }

        .crm-search-input {
          width: 100% !important;
          padding: 8px 30px 8px 33px !important;
          border-radius: 10px !important;
          font-size: 13px !important;
          min-height: 36px;
        }

        .crm-search-clear {
          position: absolute;
          right: 8px;
          width: 20px;
          height: 20px;
          border-radius: 999px;
          border: none;
          background: hsl(var(--bg-overlay));
          color: hsl(var(--text-secondary));
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
        }

        .crm-temp-pills {
          display: inline-flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 4px;
          padding: 3px;
          border-radius: 11px;
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-subtle));
        }

        .crm-temp-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 5px 10px;
          border-radius: 8px;
          border: none;
          background: transparent;
          color: hsl(var(--text-secondary));
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.15s ease;
          white-space: nowrap;
        }

        .crm-temp-pill:hover {
          color: hsl(var(--text-primary));
        }

        .crm-temp-pill.is-active {
          background: linear-gradient(135deg, #2563eb, #4f46e5);
          color: #fff;
        }

        .crm-temp-count {
          font-size: 10.5px;
          font-weight: 800;
          padding: 1px 6px;
          border-radius: 999px;
          background: rgba(148, 163, 184, 0.16);
        }

        .crm-temp-pill.is-active .crm-temp-count {
          background: rgba(255, 255, 255, 0.22);
          color: #fff;
        }

        .crm-toolbar-right {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
          margin-inline-start: auto;
        }

        .crm-btn-toggle {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 7px 11px;
          border-radius: 10px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-secondary));
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }

        .crm-btn-toggle.is-active {
          background: rgba(139, 92, 246, 0.14);
          border-color: rgba(139, 92, 246, 0.4);
          color: #8b5cf6;
        }

        .crm-btn-clear {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 7px 10px;
          border-radius: 10px;
          border: 1px solid rgba(239, 68, 68, 0.3);
          background: rgba(239, 68, 68, 0.08);
          color: #ef4444;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }

        .crm-btn-shortcut {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 7px 12px;
          border-radius: 10px;
          font-size: 12px;
          font-weight: 700;
          text-decoration: none;
          white-space: nowrap;
          transition: transform 0.15s ease;
        }

        .crm-btn-shortcut:hover {
          transform: translateY(-1px);
        }

        .crm-btn-shortcut.is-blue {
          background: rgba(59, 130, 246, 0.12);
          border: 1px solid rgba(59, 130, 246, 0.28);
          color: #2563eb;
        }

        .crm-btn-shortcut.is-emerald {
          background: rgba(16, 185, 129, 0.12);
          border: 1px solid rgba(16, 185, 129, 0.3);
          color: #059669;
        }

        /* 8-Stage Visual Funnel Bar — Fits 100% Width, Zero Horizontal Scroll */
        .crm-funnel-bar {
          display: grid;
          grid-template-columns: repeat(8, minmax(0, 1fr));
          gap: 8px;
          width: 100%;
        }

        @media (max-width: 1220px) {
          .crm-funnel-bar {
            grid-template-columns: repeat(4, minmax(0, 1fr));
          }
        }

        @media (max-width: 640px) {
          .crm-funnel-bar {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        .crm-funnel-step {
          position: relative;
          display: flex;
          flex-direction: column;
          gap: 4px;
          padding: 10px 11px 11px;
          border-radius: 13px;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          text-align: left;
          cursor: pointer;
          transition: all 0.16s ease;
          min-width: 0;
          overflow: hidden;
        }

        .crm-funnel-step:hover {
          border-color: var(--stage-color);
          transform: translateY(-1px);
        }

        .crm-funnel-step.is-selected {
          border-color: var(--stage-color);
          background: var(--stage-bg);
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.08);
        }

        .crm-funnel-step-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 4px;
        }

        .crm-funnel-step-num {
          font-size: 10px;
          font-weight: 800;
          padding: 1px 6px;
          border-radius: 6px;
        }

        .crm-funnel-step-count {
          font-size: 16px;
          font-weight: 900;
          line-height: 1;
        }

        .crm-funnel-step-label {
          font-size: 12px;
          font-weight: 800;
          color: hsl(var(--text-primary));
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .crm-funnel-step-value {
          font-size: 10.5px;
          font-weight: 600;
          color: hsl(var(--text-muted));
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .crm-funnel-track {
          position: absolute;
          left: 0;
          right: 0;
          bottom: 0;
          height: 3px;
          background: hsl(var(--bg-elevated));
        }

        .crm-funnel-fill {
          height: 100%;
          transition: width 0.25s ease;
        }

        /* Kanban 4x2 Responsive Grid — Zero Horizontal Scroll */
        .crm-kanban-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px;
          width: 100%;
          min-width: 0;
        }

        .crm-kanban-grid.is-compact-fit {
          grid-template-columns: repeat(auto-fit, minmax(min(270px, 100%), 1fr));
        }

        @media (max-width: 1180px) {
          .crm-kanban-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 680px) {
          .crm-kanban-grid {
            grid-template-columns: 1fr;
          }
        }

        .crm-kanban-col {
          position: relative;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          display: flex;
          flex-direction: column;
          min-width: 0;
          overflow: hidden;
          box-shadow: var(--shadow-sm);
          transition: border-color 0.16s ease, box-shadow 0.16s ease;
        }

        .crm-kanban-col.is-drag-over {
          border-color: var(--stage-color);
          box-shadow: 0 0 0 2px var(--stage-bg), var(--shadow-md);
        }

        .crm-col-top-bar {
          height: 3px;
          width: 100%;
          flex-shrink: 0;
        }

        .crm-col-header {
          padding: 11px 12px;
          border-bottom: 1px solid hsl(var(--border-subtle));
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }

        .crm-col-title-wrap {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
        }

        .crm-col-step {
          font-size: 10px;
          font-weight: 800;
          padding: 3px 6px;
          border-radius: 7px;
          flex-shrink: 0;
        }

        .crm-col-title {
          margin: 0;
          font-size: 13px;
          font-weight: 800;
          color: hsl(var(--text-primary));
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .crm-col-subtotal {
          font-size: 10.5px;
          font-weight: 600;
          color: hsl(var(--text-muted));
        }

        .crm-col-header-right {
          display: flex;
          align-items: center;
          gap: 5px;
          flex-shrink: 0;
        }

        .crm-col-count {
          font-size: 11px;
          font-weight: 800;
          padding: 2px 8px;
          border-radius: 999px;
        }

        .crm-col-add-btn {
          width: 24px;
          height: 24px;
          border-radius: 7px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-secondary));
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.14s ease;
        }

        .crm-col-add-btn:hover {
          color: hsl(var(--text-primary));
          border-color: hsl(var(--border-default));
        }

        .crm-col-body {
          padding: 10px;
          display: flex;
          flex-direction: column;
          gap: 8px;
          max-height: 410px;
          overflow-y: auto;
          overscroll-behavior: contain;
          scrollbar-gutter: stable;
          flex: 1;
        }

        .crm-col-empty {
          width: 100%;
          min-height: 92px;
          border: 1px dashed hsl(var(--border-default));
          border-radius: 12px;
          background: transparent;
          color: hsl(var(--text-muted));
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 3px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          padding: 12px;
          transition: all 0.15s ease;
        }

        .crm-col-empty:hover {
          border-color: var(--stage-color);
          color: hsl(var(--text-primary));
          background: var(--stage-bg);
        }

        .crm-col-empty-hint {
          font-size: 11px;
          opacity: 0.75;
        }

        /* Lead Card */
        .crm-lead-card {
          padding: 11px;
          border-radius: 12px;
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-subtle));
          display: flex;
          flex-direction: column;
          gap: 7px;
          min-width: 0;
          transition: border-color 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
        }

        .crm-lead-card:hover {
          border-color: hsl(var(--border-default));
          box-shadow: var(--shadow-sm);
          transform: translateY(-1px);
        }

        .crm-lead-card.is-dragging {
          opacity: 0.45;
          transform: scale(0.98);
        }

        .crm-card-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 6px;
        }

        .crm-card-name-btn {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          border: none;
          background: transparent;
          padding: 0;
          text-align: left;
          color: hsl(var(--text-primary));
          cursor: pointer;
          min-width: 0;
          flex: 1;
        }

        .crm-card-name-btn:hover .crm-card-name {
          color: #2563eb;
        }

        .crm-drag-grip {
          color: hsl(var(--text-muted));
          flex-shrink: 0;
          cursor: grab;
        }

        .crm-card-name {
          font-size: 13px;
          font-weight: 800;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .crm-card-badges {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          flex-shrink: 0;
        }

        .crm-temp-badge {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          font-size: 10px;
          font-weight: 800;
          padding: 2px 6px;
          border-radius: 6px;
          border: 1px solid transparent;
          white-space: nowrap;
        }

        .crm-score-badge {
          font-size: 10px;
          font-weight: 800;
          padding: 2px 6px;
          border-radius: 6px;
          background: rgba(139, 92, 246, 0.14);
          color: #8b5cf6;
          white-space: nowrap;
        }

        .crm-card-student {
          display: flex;
          align-items: center;
          gap: 5px;
          font-size: 12px;
          color: hsl(var(--text-secondary));
          min-width: 0;
        }

        .crm-truncate {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          min-width: 0;
        }

        .crm-card-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          font-size: 11px;
          color: hsl(var(--text-muted));
        }

        .crm-card-phone {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .crm-card-price {
          font-weight: 800;
          color: #8b5cf6;
          white-space: nowrap;
        }

        .crm-card-notes {
          margin: 0;
          font-size: 11.5px;
          color: hsl(var(--text-secondary));
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          line-clamp: 2;
          overflow: hidden;
          cursor: pointer;
          background: hsl(var(--bg-surface));
          padding: 5px 8px;
          border-radius: 8px;
          border: 1px solid hsl(var(--border-subtle));
        }

        .crm-card-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          padding-top: 6px;
          border-top: 1px solid hsl(var(--border-subtle));
        }

        .crm-select-auto {
          width: auto !important;
          min-width: 0;
        }

        .crm-card-select {
          flex: 1;
          padding: 4px 8px !important;
          border-radius: 8px !important;
          font-size: 11px !important;
          font-weight: 700;
        }

        .crm-card-actions {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          flex-shrink: 0;
        }

        .crm-icon-btn {
          width: 26px;
          height: 26px;
          border-radius: 8px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-surface));
          color: hsl(var(--text-secondary));
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          text-decoration: none;
          transition: all 0.14s ease;
        }

        .crm-icon-btn:hover {
          color: hsl(var(--text-primary));
          border-color: hsl(var(--border-default));
        }

        .crm-icon-btn.is-advance {
          color: #2563eb;
          border-color: rgba(37, 99, 235, 0.3);
          background: rgba(37, 99, 235, 0.08);
        }

        .crm-icon-btn.is-danger {
          color: #ef4444;
          border-color: rgba(239, 68, 68, 0.28);
          background: rgba(239, 68, 68, 0.08);
        }

        /* Responsive Table View — Container Query, Zero Horizontal Scroll */
        .crm-table-wrapper {
          container-type: inline-size;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          width: 100%;
          overflow: hidden;
          box-shadow: var(--shadow-sm);
        }

        .crm-table {
          width: 100%;
          table-layout: fixed;
          border-collapse: collapse;
          font-size: 13px;
        }

        .crm-table thead th {
          padding: 12px 14px;
          text-align: left;
          font-size: 11.5px;
          font-weight: 700;
          color: hsl(var(--text-muted));
          border-bottom: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
        }

        .crm-table tbody tr {
          border-bottom: 1px solid hsl(var(--border-subtle));
          transition: background 0.12s ease;
        }

        .crm-table tbody tr:last-child {
          border-bottom: none;
        }

        .crm-table tbody tr:hover {
          background: hsl(var(--bg-elevated));
        }

        .crm-table tbody th,
        .crm-table tbody td {
          padding: 11px 14px;
          vertical-align: middle;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .crm-sort-btn {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          background: transparent;
          border: none;
          padding: 0;
          color: inherit;
          font: inherit;
          cursor: pointer;
        }

        .crm-table-name-btn {
          background: transparent;
          border: none;
          padding: 0;
          color: hsl(var(--text-primary));
          font-weight: 800;
          font-size: 13px;
          cursor: pointer;
          text-align: left;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          max-width: 100%;
          display: block;
        }

        .crm-table-name-btn:hover {
          color: #2563eb;
        }

        .crm-table-main-text {
          font-weight: 700;
          color: hsl(var(--text-primary));
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .crm-table-sub {
          font-size: 11.5px;
          color: hsl(var(--text-muted));
          display: flex;
          gap: 5px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .crm-table-stage-select {
          max-width: 100%;
          padding: 5px 8px !important;
          border-radius: 999px !important;
          font-size: 11.5px !important;
          font-weight: 700;
        }

        .crm-table-temp-row {
          display: flex;
          align-items: center;
          gap: 5px;
          flex-wrap: wrap;
        }

        .crm-table-actions {
          display: inline-flex;
          align-items: center;
          justify-content: flex-end;
          gap: 5px;
        }

        @container (width < 780px) {
          .crm-table,
          .crm-table thead,
          .crm-table tbody,
          .crm-table tr,
          .crm-table th,
          .crm-table td {
            display: block;
            width: 100% !important;
          }

          .crm-table thead {
            display: none;
          }

          .crm-table tbody tr {
            margin: 10px;
            border: 1px solid hsl(var(--border-subtle));
            border-radius: 12px;
            padding: 8px 12px;
            background: hsl(var(--bg-elevated));
          }

          .crm-table tbody th.crm-td-primary {
            border-bottom: 1px solid hsl(var(--border-subtle));
            padding: 6px 0 10px;
            margin-bottom: 6px;
          }

          .crm-table tbody td {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            padding: 6px 0;
          }

          .crm-table tbody td::before {
            content: attr(data-label);
            font-size: 11px;
            font-weight: 700;
            color: hsl(var(--text-muted));
            flex-shrink: 0;
          }
        }

        /* Empty & Loading States */
        .crm-loading-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px;
        }

        @media (max-width: 1100px) {
          .crm-loading-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 600px) {
          .crm-loading-grid {
            grid-template-columns: 1fr;
          }
        }

        .crm-skeleton-col {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 14px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .crm-skeleton-line {
          height: 14px;
          border-radius: 6px;
          background: hsl(var(--bg-elevated));
        }

        .crm-skeleton-card {
          height: 92px;
          border-radius: 12px;
          background: hsl(var(--bg-elevated));
        }

        .crm-empty-hero {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 20px;
          padding: 42px 24px;
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
          box-shadow: var(--shadow-sm);
        }

        .crm-empty-icon {
          width: 60px;
          height: 60px;
          border-radius: 18px;
          background: linear-gradient(135deg, rgba(37, 99, 235, 0.16), rgba(124, 58, 237, 0.16));
          color: #6366f1;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .crm-empty-hero h2 {
          margin: 0;
          font-size: 18px;
          font-weight: 800;
          color: hsl(var(--text-primary));
        }

        .crm-empty-hero p {
          margin: 0;
          max-width: 560px;
          font-size: 13.5px;
          line-height: 1.55;
          color: hsl(var(--text-secondary));
        }

        .crm-empty-actions {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          gap: 10px;
          margin-top: 6px;
        }

        .crm-empty-filtered {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 36px 20px;
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
          color: hsl(var(--text-secondary));
        }

        /* Native <dialog> Modals & Drawer */
        dialog.crm-modal-dialog,
        dialog.crm-drawer-dialog {
          border: none;
          padding: 0;
          background: transparent;
          color: hsl(var(--text-primary));
          max-width: 100vw;
          max-height: 100dvh;
        }

        dialog.crm-modal-dialog:modal,
        dialog.crm-drawer-dialog:modal {
          overscroll-behavior: contain;
        }

        dialog.crm-modal-dialog::backdrop,
        dialog.crm-drawer-dialog::backdrop {
          background: rgba(15, 23, 42, 0.62);
          backdrop-filter: blur(4px);
          overflow: hidden;
          overscroll-behavior: contain;
        }

        dialog.crm-modal-dialog[open] {
          margin: auto;
          width: min(640px, calc(100vw - 24px));
          max-height: calc(100dvh - 24px);
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-default));
          border-radius: 20px;
          box-shadow: var(--shadow-xl);
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        dialog.crm-drawer-dialog[open] {
          margin: 0 0 0 auto;
          width: min(490px, 100vw);
          height: 100dvh;
          max-height: 100dvh;
          background: hsl(var(--bg-surface));
          border-left: 1px solid hsl(var(--border-default));
          box-shadow: var(--shadow-xl);
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        .crm-drawer-content {
          display: flex;
          flex-direction: column;
          height: 100%;
          min-height: 0;
        }

        .crm-drawer-header,
        .crm-modal-header {
          padding: 18px 20px;
          border-bottom: 1px solid hsl(var(--border-subtle));
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
        }

        .crm-drawer-eyebrow {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 11px;
          font-weight: 700;
          color: hsl(var(--text-muted));
          margin-bottom: 4px;
        }

        .crm-drawer-title,
        .crm-modal-title {
          margin: 0;
          font-size: 17px;
          font-weight: 800;
          color: hsl(var(--text-primary));
        }

        .crm-modal-subtitle {
          margin: 3px 0 0;
          font-size: 12.5px;
          color: hsl(var(--text-secondary));
        }

        .crm-dialog-close {
          width: 32px;
          height: 32px;
          border-radius: 9px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-primary));
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          flex-shrink: 0;
        }

        .crm-drawer-body,
        .crm-modal-body {
          padding: 18px 20px;
          overflow-y: auto;
          overscroll-behavior: contain;
          display: flex;
          flex-direction: column;
          gap: 14px;
          flex: 1;
        }

        .crm-drawer-section {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .crm-drawer-section-label {
          font-size: 11px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: hsl(var(--text-muted));
        }

        .crm-drawer-temp-row {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }

        .crm-drawer-chip {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 6px 11px;
          border-radius: 9px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-secondary));
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }

        .crm-drawer-chip.is-active {
          border-color: var(--chip-color);
          background: var(--chip-bg);
          color: var(--chip-color);
        }

        .crm-drawer-score {
          margin-inline-start: auto;
          font-size: 12px;
          color: hsl(var(--text-secondary));
          display: inline-flex;
          align-items: center;
          gap: 5px;
        }

        .crm-drawer-stages-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 6px;
        }

        .crm-drawer-stage-btn {
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 8px 10px;
          border-radius: 10px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-secondary));
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          text-align: left;
          min-width: 0;
        }

        .crm-drawer-stage-btn.is-active {
          border-color: var(--stage-color);
          background: var(--stage-bg);
          color: var(--stage-color);
        }

        .crm-drawer-stage-num {
          font-size: 10px;
          font-weight: 800;
          opacity: 0.75;
        }

        .crm-drawer-info-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
        }

        .crm-info-box {
          padding: 10px 12px;
          border-radius: 12px;
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-subtle));
          display: flex;
          flex-direction: column;
          gap: 2px;
          font-size: 13px;
        }

        .crm-info-label {
          font-size: 10.5px;
          font-weight: 700;
          color: hsl(var(--text-muted));
        }

        .crm-info-value-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
        }

        .crm-info-sub {
          font-size: 11.5px;
          color: hsl(var(--text-secondary));
        }

        .crm-mini-btn {
          width: 24px;
          height: 24px;
          border-radius: 6px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-surface));
          color: hsl(var(--text-secondary));
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
        }

        .crm-drawer-shortcuts {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        .crm-drawer-footer,
        .crm-modal-footer {
          padding: 14px 20px;
          border-top: 1px solid hsl(var(--border-subtle));
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
          background: hsl(var(--bg-surface));
        }

        .crm-confirm-delete {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 12px;
          font-weight: 700;
          color: #ef4444;
        }

        .crm-btn-danger {
          padding: 7px 12px;
          border-radius: 9px;
          border: none;
          background: #ef4444;
          color: #fff;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }

        .crm-btn-danger-ghost {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 7px 12px;
          border-radius: 9px;
          border: 1px solid rgba(239, 68, 68, 0.3);
          background: rgba(239, 68, 68, 0.08);
          color: #ef4444;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }

        .crm-modal-form {
          display: flex;
          flex-direction: column;
          max-height: calc(100dvh - 24px);
          min-height: 0;
        }

        .crm-fieldset {
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 14px;
          padding: 12px 14px 14px;
          margin: 0;
        }

        .crm-fieldset legend {
          padding: 0 6px;
          font-size: 11.5px;
          font-weight: 800;
          color: hsl(var(--text-muted));
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }

        .crm-form-grid-2 {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }

        .crm-form-grid-3 {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
        }

        @media (max-width: 560px) {
          .crm-form-grid-2,
          .crm-form-grid-3,
          .crm-drawer-info-grid {
            grid-template-columns: 1fr;
          }
        }

        .crm-field {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }

        .crm-field label {
          font-size: 12px;
          font-weight: 700;
          color: hsl(var(--text-secondary));
        }

        @media (prefers-reduced-motion: reduce) {
          .crm-root * {
            transition: none !important;
            animation: none !important;
          }
        }

        .crm-card-visit-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 8px;
          border-radius: 8px;
          border: none;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
          text-align: left;
          width: 100%;
          min-width: 0;
        }

        .crm-visit-ai-tag {
          margin-inline-start: auto;
          font-size: 9.5px;
          font-weight: 800;
          padding: 1px 5px;
          border-radius: 5px;
          background: rgba(139, 92, 246, 0.2);
          color: #8b5cf6;
          flex-shrink: 0;
        }

        .crm-table-visit-chip {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          margin-top: 4px;
          padding: 2px 7px;
          border-radius: 6px;
          font-size: 10.5px;
          font-weight: 700;
        }

        .crm-drawer-section-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }

        .crm-mini-link,
        .crm-mini-link-btn {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 11.5px;
          font-weight: 700;
          color: #2563eb;
          text-decoration: none;
          background: rgba(37, 99, 235, 0.1);
          border: 1px solid rgba(37, 99, 235, 0.24);
          padding: 3px 9px;
          border-radius: 8px;
          cursor: pointer;
        }

        .crm-drawer-visit-form {
          padding: 12px;
          border-radius: 12px;
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-default));
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .crm-drawer-visit-item {
          padding: 10px 12px;
          border-radius: 11px;
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-subtle));
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .crm-visit-action {
          padding: 4px 9px;
          border-radius: 7px;
          border: none;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
        }

        .crm-visit-action.is-confirm {
          background: rgba(16, 185, 129, 0.14);
          color: #10b981;
        }

        .crm-visit-action.is-done {
          background: rgba(139, 92, 246, 0.14);
          color: #8b5cf6;
        }

        .crm-visit-action.is-cancel {
          background: rgba(239, 68, 68, 0.12);
          color: #ef4444;
        }
      `}</style>
    </AtendimentoShell>
  )
}

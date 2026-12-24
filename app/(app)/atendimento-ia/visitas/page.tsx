'use client'

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import Link from 'next/link'
import {
  CalendarCheck2,
  CalendarDays,
  Plus,
  Clock,
  Sparkles,
  User,
  Phone,
  X,
  MessageSquare,
  Target,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Edit3,
  Trash2,
  Building2,
  GraduationCap,
  LayoutGrid,
  Table as TableIcon,
  Eye,
  EyeOff,
  BellRing,
  UserX,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { toast } from 'sonner'
import { AtendimentoShell } from '@/components/atendimento-ia/AtendimentoShell'
import { AtendimentoVisit, VisitStatus } from '@/lib/atendimento-ia/types'

const STATUS_META: Record<
  VisitStatus,
  { label: string; color: string; bg: string; border: string }
> = {
  agendada: {
    label: 'Agendada',
    color: '#3b82f6',
    bg: 'rgba(59, 130, 246, 0.14)',
    border: 'rgba(59, 130, 246, 0.3)',
  },
  confirmada: {
    label: 'Confirmada',
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.14)',
    border: 'rgba(16, 185, 129, 0.3)',
  },
  realizada: {
    label: 'Realizada',
    color: '#8b5cf6',
    bg: 'rgba(139, 92, 246, 0.14)',
    border: 'rgba(139, 92, 246, 0.3)',
  },
  nao_compareceu: {
    label: 'Não Compareceu',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.3)',
  },
  cancelada: {
    label: 'Cancelada',
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.12)',
    border: 'rgba(239, 68, 68, 0.28)',
  },
}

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

function getLocalDateIso(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatGroupDateHeader(dateStr: string) {
  const today = getLocalDateIso(0)
  const tomorrow = getLocalDateIso(1)
  const yesterday = getLocalDateIso(-1)

  let tag: { text: string; tone: 'today' | 'tomorrow' | 'past' | 'future' } = {
    text: 'Programada',
    tone: 'future',
  }
  if (dateStr === today) tag = { text: 'Hoje', tone: 'today' }
  else if (dateStr === tomorrow) tag = { text: 'Amanhã', tone: 'tomorrow' }
  else if (dateStr < today) tag = { text: dateStr === yesterday ? 'Ontem' : 'Anterior', tone: 'past' }

  try {
    const dt = new Date(`${dateStr}T12:00:00`)
    const formatted = dt.toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })
    const capitalized = formatted.charAt(0).toUpperCase() + formatted.slice(1)
    return { label: capitalized, tag }
  } catch {
    return { label: dateStr.split('-').reverse().join('/'), tag }
  }
}

function formatShortDate(dateStr: string) {
  const parts = String(dateStr).slice(0, 10).split('-')
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : dateStr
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

export default function AtendimentoVisitasPage() {
  const [migrationRequired, setMigrationRequired] = useState(false)
  const [visits, setVisits] = useState<AtendimentoVisit[]>([])
  const [configSlots, setConfigSlots] = useState<string[]>(['08:30', '10:00', '14:00', '15:30', '16:30'])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const [viewMode, setViewMode] = useState<'agenda' | 'table'>('agenda')
  const [filterStatus, setFilterStatus] = useState<'todos' | VisitStatus>('todos')
  const [hideCancelled, setHideCancelled] = useState(false)
  const [searchQ, setSearchQ] = useState('')

  // Create / Edit / Reschedule Modal
  const [modalOpen, setModalOpen] = useState(false)
  const [editingVisit, setEditingVisit] = useState<AtendimentoVisit | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [slotsInfo, setSlotsInfo] = useState<Array<{ time: string; booked: number; capacity: number; available: boolean }>>([])
  const modalDialogRef = useRef<HTMLDialogElement>(null)

  const [form, setForm] = useState({
    responsavel_nome: '',
    telefone: '',
    email: '',
    aluno_nome: '',
    serie_interesse: '',
    unidade: 'Unidade Centro',
    scheduled_date: getLocalDateIso(1),
    scheduled_time: '10:00',
    status: 'agendada' as VisitStatus,
    notes: '',
  })

  useEffect(() => {
    const dlg = modalDialogRef.current
    if (!dlg) return
    if (modalOpen) {
      if (!dlg.open) dlg.showModal()
    } else if (dlg.open) {
      dlg.close()
    }
  }, [modalOpen])

  useEffect(() => {
    return setupDialogLightDismiss(modalDialogRef.current, () => setModalOpen(false))
  }, [])

  const loadVisits = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    try {
      const res = await apiFetch('/api/atendimento-ia/visitas?status=todos')
      const data = await res.json()
      if (data.migrationRequired) {
        setMigrationRequired(true)
        setVisits([])
      } else {
        setMigrationRequired(false)
        setVisits(data.visits || [])
        if (Array.isArray(data.configSlots) && data.configSlots.length > 0) {
          setConfigSlots(data.configSlots)
        }
      }
    } catch {
      toast.error('Erro ao carregar agenda de visitas.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  const loadSlotsForDate = useCallback(async (dateStr: string) => {
    if (!dateStr) return
    try {
      const res = await apiFetch(`/api/atendimento-ia/visitas?availability=${dateStr}`)
      const data = await res.json()
      if (Array.isArray(data.slots)) setSlotsInfo(data.slots)
    } catch {}
  }, [])

  useEffect(() => {
    loadVisits(false)
  }, [loadVisits])

  useEffect(() => {
    if (modalOpen) loadSlotsForDate(form.scheduled_date)
  }, [modalOpen, form.scheduled_date, loadSlotsForDate])

  const stats = useMemo(() => {
    const today = getLocalDateIso(0)
    const countsByStatus: Record<VisitStatus, number> = {
      agendada: 0,
      confirmada: 0,
      realizada: 0,
      nao_compareceu: 0,
      cancelada: 0,
    }
    let todayCount = 0
    let upcomingActive = 0
    let byAi = 0

    for (const v of visits) {
      countsByStatus[v.status] = (countsByStatus[v.status] || 0) + 1
      if (v.created_by_ai) byAi++
      if (v.scheduled_date === today && v.status !== 'cancelada') todayCount++
      if ((v.status === 'agendada' || v.status === 'confirmada') && v.scheduled_date >= today) {
        upcomingActive++
      }
    }

    const attended = countsByStatus.realizada
    const noShow = countsByStatus.nao_compareceu
    const attendanceRate = attended + noShow > 0 ? Math.round((attended / (attended + noShow)) * 100) : 100
    const aiPct = visits.length > 0 ? Math.round((byAi / visits.length) * 100) : 0

    return {
      total: visits.length,
      countsByStatus,
      todayCount,
      upcomingActive,
      attended,
      attendanceRate,
      byAi,
      aiPct,
    }
  }, [visits])

  const filteredVisits = useMemo(() => {
    return visits.filter((v) => {
      if (filterStatus !== 'todos' && v.status !== filterStatus) return false
      if (filterStatus === 'todos' && hideCancelled && v.status === 'cancelada') return false
      if (!searchQ.trim()) return true
      const q = searchQ.toLowerCase()
      return `${v.responsavel_nome} ${v.aluno_nome} ${v.telefone} ${v.serie_interesse} ${v.unidade} ${v.notes}`
        .toLowerCase()
        .includes(q)
    })
  }, [visits, filterStatus, hideCancelled, searchQ])

  const groupedByDate = useMemo(() => {
    const today = getLocalDateIso(0)
    const map = new Map<string, AtendimentoVisit[]>()
    for (const v of filteredVisits) {
      const key = v.scheduled_date || 'sem-data'
      const list = map.get(key) || []
      list.push(v)
      map.set(key, list)
    }
    const entries = Array.from(map.entries())
    // Ordena: datas futuras/hoje primeiro em ordem crescente, depois datas passadas em ordem decrescente
    entries.sort(([a], [b]) => {
      const aFuture = a >= today
      const bFuture = b >= today
      if (aFuture && !bFuture) return -1
      if (!aFuture && bFuture) return 1
      if (aFuture && bFuture) return a.localeCompare(b)
      return b.localeCompare(a)
    })
    return entries
  }, [filteredVisits])

  const openCreateModal = () => {
    setEditingVisit(null)
    setConfirmDeleteId(null)
    setForm({
      responsavel_nome: '',
      telefone: '',
      email: '',
      aluno_nome: '',
      serie_interesse: '',
      unidade: 'Unidade Centro',
      scheduled_date: getLocalDateIso(1),
      scheduled_time: configSlots[1] || configSlots[0] || '10:00',
      status: 'agendada',
      notes: '',
    })
    setModalOpen(true)
  }

  const openEditModal = (visit: AtendimentoVisit) => {
    setEditingVisit(visit)
    setConfirmDeleteId(null)
    setForm({
      responsavel_nome: visit.responsavel_nome || '',
      telefone: visit.telefone || '',
      email: visit.email || '',
      aluno_nome: visit.aluno_nome || '',
      serie_interesse: visit.serie_interesse || '',
      unidade: visit.unidade || 'Unidade Centro',
      scheduled_date: visit.scheduled_date || getLocalDateIso(1),
      scheduled_time: visit.scheduled_time || '10:00',
      status: visit.status,
      notes: visit.notes || '',
    })
    setModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    try {
      const url = editingVisit
        ? `/api/atendimento-ia/visitas/${editingVisit.id}`
        : '/api/atendimento-ia/visitas'
      const method = editingVisit ? 'PATCH' : 'POST'
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || 'Erro ao salvar visita.')
        return
      }
      toast.success(editingVisit ? 'Visita atualizada!' : 'Visita guiada agendada e vinculada ao CRM!')
      setModalOpen(false)
      await loadVisits(true)
    } finally {
      setSaving(false)
    }
  }

  const updateStatus = async (id: string, status: VisitStatus) => {
    const previous = visits
    setVisits((prev) => prev.map((v) => (v.id === id ? { ...v, status } : v)))
    try {
      const res = await apiFetch(`/api/atendimento-ia/visitas/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      if (res.ok) {
        toast.success(`Visita marcada como ${STATUS_META[status].label}!`)
        await loadVisits(true)
      } else {
        setVisits(previous)
        toast.error('Erro ao atualizar status.')
      }
    } catch {
      setVisits(previous)
      toast.error('Erro de rede ao atualizar status.')
    }
  }

  const handleDelete = async (id: string) => {
    const res = await apiFetch(`/api/atendimento-ia/visitas/${id}`, { method: 'DELETE' })
    if (res.ok) {
      toast.success('Visita excluída.')
      setModalOpen(false)
      setConfirmDeleteId(null)
      await loadVisits(true)
    } else {
      toast.error('Erro ao excluir visita.')
    }
  }

  const hasFilters = Boolean(searchQ.trim() || filterStatus !== 'todos' || hideCancelled)

  return (
    <AtendimentoShell
      title="Agendamento de Visitas ao Colégio"
      subtitle="Agenda de visitas guiadas sincronizada com a IA do WhatsApp, lembretes automáticos e CRM."
      migrationRequired={migrationRequired}
      onRetrySchema={() => loadVisits(true)}
      actions={
        <div className="vis-header-actions">
          <div className="vis-segmented" role="group" aria-label="Modo de visualização">
            <button
              type="button"
              onClick={() => setViewMode('agenda')}
              aria-pressed={viewMode === 'agenda'}
              className={`vis-segmented-btn ${viewMode === 'agenda' ? 'is-active' : ''}`}
            >
              <LayoutGrid size={14} />
              <span>Agenda</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`vis-segmented-btn ${viewMode === 'table' ? 'is-active' : ''}`}
            >
              <TableIcon size={14} />
              <span>Lista</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => loadVisits(true)}
            disabled={refreshing}
            className="vis-btn-secondary"
            title="Atualizar agenda"
          >
            <RefreshCw size={14} className={refreshing ? 'vis-spin' : ''} />
            <span className="vis-hide-sm">Atualizar</span>
          </button>

          <button type="button" onClick={openCreateModal} className="vis-btn-primary">
            <Plus size={15} />
            <span>Agendar Visita</span>
          </button>
        </div>
      }
    >
      <div className="vis-root">
        {/* KPIs Bento */}
        <section aria-label="Indicadores de visitas" className="vis-kpi-grid">
          <article className="vis-kpi-card">
            <div className="vis-kpi-accent" style={{ background: 'linear-gradient(90deg, #3b82f6, #60a5fa)' }} />
            <div className="vis-kpi-top">
              <span className="vis-kpi-label">Visitas Hoje</span>
              <span className="vis-kpi-icon" style={{ background: 'rgba(59, 130, 246, 0.14)', color: '#3b82f6' }}>
                <CalendarDays size={16} />
              </span>
            </div>
            <div className="vis-kpi-value" style={{ color: '#3b82f6' }}>{stats.todayCount}</div>
            <div className="vis-kpi-meta">
              <span>{stats.upcomingActive} próximas ativas</span>
              <span className="vis-kpi-pill">Total: {stats.total}</span>
            </div>
          </article>

          <article className="vis-kpi-card">
            <div className="vis-kpi-accent" style={{ background: 'linear-gradient(90deg, #10b981, #34d399)' }} />
            <div className="vis-kpi-top">
              <span className="vis-kpi-label">Confirmadas</span>
              <span className="vis-kpi-icon" style={{ background: 'rgba(16, 185, 129, 0.14)', color: '#10b981' }}>
                <CheckCircle2 size={16} />
              </span>
            </div>
            <div className="vis-kpi-value" style={{ color: '#10b981' }}>
              {stats.countsByStatus.confirmada}
            </div>
            <div className="vis-kpi-meta">
              <span>{stats.countsByStatus.agendada} aguardando confirmação</span>
              <span className="vis-kpi-pill">Lembrete 24h ativo</span>
            </div>
          </article>

          <article className="vis-kpi-card">
            <div className="vis-kpi-accent" style={{ background: 'linear-gradient(90deg, #8b5cf6, #a78bfa)' }} />
            <div className="vis-kpi-top">
              <span className="vis-kpi-label">Visitas Realizadas</span>
              <span className="vis-kpi-icon" style={{ background: 'rgba(139, 92, 246, 0.14)', color: '#8b5cf6' }}>
                <CalendarCheck2 size={16} />
              </span>
            </div>
            <div className="vis-kpi-value" style={{ color: '#8b5cf6' }}>{stats.attended}</div>
            <div className="vis-kpi-meta">
              <span>Comparecimento</span>
              <span className="vis-kpi-pill" style={{ color: '#8b5cf6', background: 'rgba(139, 92, 246, 0.12)' }}>
                {stats.attendanceRate}%
              </span>
            </div>
          </article>

          <article className="vis-kpi-card">
            <div className="vis-kpi-accent" style={{ background: 'linear-gradient(90deg, #ec4899, #8b5cf6)' }} />
            <div className="vis-kpi-top">
              <span className="vis-kpi-label">Agendadas pela IA</span>
              <span className="vis-kpi-icon" style={{ background: 'rgba(236, 72, 153, 0.14)', color: '#ec4899' }}>
                <Sparkles size={16} />
              </span>
            </div>
            <div className="vis-kpi-value" style={{ color: '#ec4899' }}>{stats.byAi}</div>
            <div className="vis-kpi-meta">
              <span>Automação WhatsApp</span>
              <span className="vis-kpi-pill">{stats.aiPct}% do total</span>
            </div>
          </article>
        </section>

        {/* Barra Unificada de Filtros */}
        <section className="vis-toolbar-card">
          <search className="vis-toolbar">
            <div className="vis-search-box">
              <Search size={15} className="vis-search-icon" />
              <input
                type="search"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Buscar responsável, aluno, telefone ou série..."
                aria-label="Buscar visitas"
                className="vis-search-input"
              />
              {searchQ && (
                <button
                  type="button"
                  onClick={() => setSearchQ('')}
                  aria-label="Limpar busca"
                  className="vis-search-clear"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="vis-status-pills" role="group" aria-label="Filtrar por status">
              {[
                { id: 'todos' as const, label: 'Todas', count: stats.total },
                { id: 'agendada' as const, label: 'Agendada', count: stats.countsByStatus.agendada },
                { id: 'confirmada' as const, label: 'Confirmada', count: stats.countsByStatus.confirmada },
                { id: 'realizada' as const, label: 'Realizada', count: stats.countsByStatus.realizada },
                { id: 'nao_compareceu' as const, label: 'Faltou', count: stats.countsByStatus.nao_compareceu },
                { id: 'cancelada' as const, label: 'Cancelada', count: stats.countsByStatus.cancelada },
              ].map((pill) => {
                const active = filterStatus === pill.id
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setFilterStatus(pill.id)}
                    aria-pressed={active}
                    className={`vis-status-pill ${active ? 'is-active' : ''}`}
                  >
                    <span>{pill.label}</span>
                    <span className="vis-pill-count">{pill.count}</span>
                  </button>
                )
              })}
            </div>

            <div className="vis-toolbar-right">
              <button
                type="button"
                onClick={() => setHideCancelled((v) => !v)}
                aria-pressed={hideCancelled}
                className={`vis-btn-toggle ${hideCancelled ? 'is-active' : ''}`}
              >
                {hideCancelled ? <Eye size={14} /> : <EyeOff size={14} />}
                <span>{hideCancelled ? 'Mostrar canceladas' : 'Ocultar canceladas'}</span>
              </button>

              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQ('')
                    setFilterStatus('todos')
                    setHideCancelled(false)
                  }}
                  className="vis-btn-clear"
                >
                  <X size={13} />
                  <span>Limpar</span>
                </button>
              )}

              <Link href="/atendimento-ia/crm" className="vis-btn-shortcut">
                <Target size={14} />
                <span>Ver no CRM</span>
              </Link>
            </div>
          </search>
        </section>

        {/* Conteúdo */}
        {loading ? (
          <div className="vis-loading-grid">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="vis-skeleton-card" />
            ))}
          </div>
        ) : visits.length === 0 ? (
          <section className="vis-empty-hero">
            <div className="vis-empty-icon">
              <CalendarCheck2 size={28} />
            </div>
            <h2>Nenhuma visita agendada ainda</h2>
            <p>
              Quando a IA agendar uma visita guiada pelo WhatsApp ou você cadastrar manualmente, ela aparecerá aqui organizada por data e vinculada automaticamente ao CRM de Matrículas.
            </p>
            <div className="vis-empty-actions">
              <button type="button" onClick={openCreateModal} className="vis-btn-primary">
                <Plus size={15} />
                <span>Agendar Primeira Visita</span>
              </button>
              <Link href="/atendimento-ia/simulador" className="vis-btn-secondary">
                <Sparkles size={14} />
                <span>Simular Agendamento IA</span>
              </Link>
            </div>
          </section>
        ) : filteredVisits.length === 0 ? (
          <div className="vis-empty-filtered">
            <p>Nenhuma visita corresponde aos filtros selecionados.</p>
            <button
              type="button"
              onClick={() => {
                setSearchQ('')
                setFilterStatus('todos')
                setHideCancelled(false)
              }}
              className="vis-btn-secondary"
            >
              Limpar filtros
            </button>
          </div>
        ) : viewMode === 'agenda' ? (
          <div className="vis-groups">
            {groupedByDate.map(([dateStr, dayVisits]) => {
              const header = formatGroupDateHeader(dateStr)
              return (
                <section key={dateStr} className="vis-day-section">
                  <header className="vis-day-header">
                    <div className="vis-day-title-row">
                      <span className={`vis-day-badge is-${header.tag.tone}`}>{header.tag.text}</span>
                      <h2 className="vis-day-title">{header.label}</h2>
                    </div>
                    <span className="vis-day-count">
                      {dayVisits.length} {dayVisits.length === 1 ? 'visita' : 'visitas'}
                    </span>
                  </header>

                  <div className="vis-cards-grid">
                    {dayVisits.map((v) => {
                      const st = STATUS_META[v.status]
                      const isCanceled = v.status === 'cancelada'
                      return (
                        <article
                          key={v.id}
                          className={`vis-card ${isCanceled ? 'is-muted' : ''}`}
                        >
                          <div className="vis-card-accent" style={{ background: st.color }} />

                          <div className="vis-card-top">
                            <div className="vis-time-chip">
                              <Clock size={14} style={{ color: st.color }} />
                              <strong>{v.scheduled_time}</strong>
                              <span className="vis-duration">{v.duration_minutes || 45} min</span>
                            </div>

                            <div className="vis-card-badges">
                              {v.created_by_ai && (
                                <span className="vis-ai-badge" title="Agendada automaticamente pela IA">
                                  <Sparkles size={10} />
                                  <span>IA</span>
                                </span>
                              )}
                              <span
                                className="vis-status-badge"
                                style={{ color: st.color, background: st.bg, borderColor: st.border }}
                              >
                                {st.label}
                              </span>
                            </div>
                          </div>

                          <div className="vis-card-body">
                            <div className="vis-card-person">
                              <User size={14} style={{ flexShrink: 0, color: 'hsl(var(--text-muted))' }} />
                              <strong className="vis-truncate">{v.responsavel_nome}</strong>
                            </div>

                            <div className="vis-card-meta-grid">
                              <div className="vis-meta-item">
                                <Phone size={12} />
                                <span className="vis-truncate">{formatPhoneDisplay(v.telefone)}</span>
                              </div>
                              <div className="vis-meta-item">
                                <Building2 size={12} />
                                <span className="vis-truncate">{v.unidade || 'Unidade Centro'}</span>
                              </div>
                            </div>

                            <div className="vis-card-student">
                              <GraduationCap size={13} style={{ flexShrink: 0, color: '#6366f1' }} />
                              <span className="vis-truncate">
                                {v.aluno_nome ? <strong>{v.aluno_nome}</strong> : 'Estudante a confirmar'}
                                {v.serie_interesse ? ` · ${v.serie_interesse}` : ''}
                              </span>
                            </div>

                            {v.notes && <p className="vis-card-notes">{v.notes}</p>}

                            {(v.reminder_24h_sent || v.reminder_2h_sent) && (
                              <div className="vis-reminders-row">
                                {v.reminder_24h_sent && (
                                  <span className="vis-reminder-chip">
                                    <BellRing size={10} /> Lembrete 24h ✓
                                  </span>
                                )}
                                {v.reminder_2h_sent && (
                                  <span className="vis-reminder-chip">
                                    <BellRing size={10} /> Lembrete 2h ✓
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          <footer className="vis-card-footer">
                            <div className="vis-footer-status-actions">
                              {v.status === 'agendada' && (
                                <button
                                  type="button"
                                  onClick={() => updateStatus(v.id, 'confirmada')}
                                  className="vis-action-btn is-confirm"
                                >
                                  <CheckCircle2 size={13} />
                                  <span>Confirmar</span>
                                </button>
                              )}
                              {(v.status === 'agendada' || v.status === 'confirmada') && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => updateStatus(v.id, 'realizada')}
                                    className="vis-action-btn is-done"
                                  >
                                    <CalendarCheck2 size={13} />
                                    <span>Realizada</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateStatus(v.id, 'nao_compareceu')}
                                    className="vis-action-btn is-noshow"
                                    title="Marcar não comparecimento"
                                  >
                                    <UserX size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateStatus(v.id, 'cancelada')}
                                    className="vis-action-btn is-cancel"
                                    title="Cancelar visita"
                                  >
                                    <XCircle size={13} />
                                  </button>
                                </>
                              )}
                            </div>

                            <div className="vis-footer-links">
                              {v.conversation_id && (
                                <Link
                                  href={`/atendimento-ia?conversationId=${v.conversation_id}`}
                                  className="vis-icon-btn is-blue"
                                  title="Abrir conversa"
                                  aria-label="Abrir conversa"
                                >
                                  <MessageSquare size={13} />
                                </Link>
                              )}
                              <Link
                                href="/atendimento-ia/crm"
                                className="vis-icon-btn"
                                title="Ver no CRM"
                                aria-label="Ver no CRM"
                              >
                                <Target size={13} />
                              </Link>
                              <button
                                type="button"
                                onClick={() => openEditModal(v)}
                                className="vis-icon-btn"
                                title="Editar / Reagendar"
                                aria-label="Editar ou reagendar visita"
                              >
                                <Edit3 size={13} />
                              </button>
                            </div>
                          </footer>
                        </article>
                      )
                    })}
                  </div>
                </section>
              )
            })}
          </div>
        ) : (
          /* Modo Lista Responsiva */
          <div tabIndex={0} role="region" aria-label="Lista de visitas" className="vis-table-wrapper">
            <table className="vis-table">
              <thead>
                <tr>
                  <th style={{ width: '16%' }}>Data & Horário</th>
                  <th style={{ width: '24%' }}>Responsável & Contato</th>
                  <th style={{ width: '22%' }}>Estudante & Unidade</th>
                  <th style={{ width: '18%' }}>Status</th>
                  <th style={{ width: '20%', textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredVisits.map((v) => {
                  const st = STATUS_META[v.status]
                  return (
                    <tr key={v.id}>
                      <th scope="row" className="vis-td-primary">
                        <div className="vis-table-main">{formatShortDate(v.scheduled_date)}</div>
                        <div className="vis-table-sub">
                          <Clock size={11} />
                          <span>{v.scheduled_time}</span>
                          {v.created_by_ai && <span className="vis-ai-badge">IA</span>}
                        </div>
                      </th>
                      <td data-label="Responsável">
                        <div className="vis-table-main">{v.responsavel_nome}</div>
                        <div className="vis-table-sub">{formatPhoneDisplay(v.telefone)}</div>
                      </td>
                      <td data-label="Estudante">
                        <div className="vis-table-main">{v.aluno_nome || 'A confirmar'}</div>
                        <div className="vis-table-sub">
                          {v.serie_interesse || '-'} · {v.unidade || 'Unidade Centro'}
                        </div>
                      </td>
                      <td data-label="Status">
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span
                            aria-hidden="true"
                            style={{ width: 8, height: 8, borderRadius: '50%', background: st.color }}
                          />
                          <select
                            aria-label={`Status da visita de ${v.responsavel_nome}`}
                            value={v.status}
                            onChange={(e) => updateStatus(v.id, e.target.value as VisitStatus)}
                            className="vis-select-auto vis-table-select"
                          >
                            {Object.entries(STATUS_META).map(([key, meta]) => (
                              <option key={key} value={key}>
                                {meta.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td data-label="Ações" style={{ textAlign: 'right' }}>
                        <div className="vis-table-actions">
                          {v.conversation_id && (
                            <Link
                              href={`/atendimento-ia?conversationId=${v.conversation_id}`}
                              className="vis-icon-btn is-blue"
                              title="Abrir conversa"
                            >
                              <MessageSquare size={14} />
                            </Link>
                          )}
                          <Link href="/atendimento-ia/crm" className="vis-icon-btn" title="Ver no CRM">
                            <Target size={14} />
                          </Link>
                          <button
                            type="button"
                            onClick={() => openEditModal(v)}
                            className="vis-icon-btn"
                            title="Editar / Reagendar"
                          >
                            <Edit3 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Agendar / Reagendar Visita (<dialog>) */}
      <dialog
        ref={modalDialogRef}
        aria-labelledby="vis-modal-title"
        className="vis-modal-dialog"
        {...({ closedby: 'any' } as any)}
      >
        <form onSubmit={handleSave} className="vis-modal-form">
          <header className="vis-modal-header">
            <div>
              <h1 id="vis-modal-title" className="vis-modal-title">
                {editingVisit ? 'Editar / Reagendar Visita' : 'Agendar Nova Visita Guiada'}
              </h1>
              <p className="vis-modal-subtitle">
                Sincronizado automaticamente com o CRM de Matrículas e o histórico da família.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              aria-label="Fechar janela"
              className="vis-dialog-close"
            >
              <X size={18} />
            </button>
          </header>

          <div className="vis-modal-body">
            <fieldset className="vis-fieldset">
              <legend>Família & Estudante</legend>
              <div className="vis-form-grid-2">
                <div className="vis-field">
                  <label htmlFor="vis-resp">Responsável *</label>
                  <input
                    id="vis-resp"
                    autoFocus
                    required
                    value={form.responsavel_nome}
                    onChange={(e) => setForm({ ...form, responsavel_nome: e.target.value })}
                    placeholder="Nome do responsável"
                  />
                </div>
                <div className="vis-field">
                  <label htmlFor="vis-tel">WhatsApp (com DDD) *</label>
                  <input
                    id="vis-tel"
                    required
                    type="tel"
                    inputMode="tel"
                    value={form.telefone}
                    onChange={(e) => setForm({ ...form, telefone: e.target.value })}
                    placeholder="5567999998888"
                  />
                </div>
                <div className="vis-field">
                  <label htmlFor="vis-aluno">Nome do Aluno(a)</label>
                  <input
                    id="vis-aluno"
                    value={form.aluno_nome}
                    onChange={(e) => setForm({ ...form, aluno_nome: e.target.value })}
                    placeholder="Ex: Pedro Henrique"
                  />
                </div>
                <div className="vis-field">
                  <label htmlFor="vis-serie">Série de Interesse</label>
                  <input
                    id="vis-serie"
                    value={form.serie_interesse}
                    onChange={(e) => setForm({ ...form, serie_interesse: e.target.value })}
                    placeholder="Ex: 1º Ano Fund. I"
                  />
                </div>
              </div>
            </fieldset>

            <fieldset className="vis-fieldset">
              <legend>Data, Horário & Unidade</legend>
              <div className="vis-form-grid-2">
                <div className="vis-field">
                  <label htmlFor="vis-date">Data da Visita *</label>
                  <input
                    id="vis-date"
                    type="date"
                    required
                    value={form.scheduled_date}
                    onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })}
                  />
                </div>
                <div className="vis-field">
                  <label htmlFor="vis-unit">Unidade</label>
                  <input
                    id="vis-unit"
                    value={form.unidade}
                    onChange={(e) => setForm({ ...form, unidade: e.target.value })}
                  />
                </div>
              </div>

              <div className="vis-field" style={{ marginTop: 10 }}>
                <label>Horário Disponível *</label>
                <div className="vis-slots-grid">
                  {(slotsInfo.length > 0
                    ? slotsInfo
                    : configSlots.map((t) => ({ time: t, booked: 0, capacity: 2, available: true }))
                  ).map((slot) => {
                    const selected = form.scheduled_time === slot.time
                    const disabled = !slot.available && !(editingVisit && editingVisit.scheduled_time === slot.time && editingVisit.scheduled_date === form.scheduled_date)
                    return (
                      <button
                        key={slot.time}
                        type="button"
                        disabled={disabled}
                        onClick={() => setForm({ ...form, scheduled_time: slot.time })}
                        className={`vis-slot-btn ${selected ? 'is-selected' : ''}`}
                      >
                        <strong>{slot.time}</strong>
                        <span>{slot.booked}/{slot.capacity} vagas</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {editingVisit && (
                <div className="vis-field" style={{ marginTop: 10 }}>
                  <label htmlFor="vis-status">Status da Visita</label>
                  <select
                    id="vis-status"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as VisitStatus })}
                  >
                    {Object.entries(STATUS_META).map(([k, m]) => (
                      <option key={k} value={k}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </fieldset>

            <div className="vis-field">
              <label htmlFor="vis-notes">Observações</label>
              <textarea
                id="vis-notes"
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Ex: Família deseja conhecer salas de robótica e período integral..."
              />
            </div>
          </div>

          <footer className="vis-modal-footer">
            {editingVisit ? (
              confirmDeleteId === editingVisit.id ? (
                <div className="vis-confirm-delete">
                  <span>Excluir esta visita?</span>
                  <button
                    type="button"
                    onClick={() => handleDelete(editingVisit.id)}
                    className="vis-btn-danger"
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="vis-btn-secondary"
                  >
                    Não
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(editingVisit.id)}
                  className="vis-btn-danger-ghost"
                >
                  <Trash2 size={14} />
                  <span>Excluir</span>
                </button>
              )
            ) : (
              <div />
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => setModalOpen(false)} className="vis-btn-secondary">
                Cancelar
              </button>
              <button type="submit" disabled={saving} className="vis-btn-primary">
                {saving ? 'Salvando...' : editingVisit ? 'Salvar Alterações' : 'Confirmar Visita'}
              </button>
            </div>
          </footer>
        </form>
      </dialog>

      <style jsx global>{`
        .vis-root {
          display: flex;
          flex-direction: column;
          gap: 14px;
          width: 100%;
          max-width: 100%;
          min-width: 0;
        }

        .vis-header-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .vis-segmented {
          display: inline-flex;
          padding: 3px;
          border-radius: 11px;
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-subtle));
          gap: 2px;
        }

        .vis-segmented-btn {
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

        .vis-segmented-btn.is-active {
          background: linear-gradient(135deg, #2563eb, #4f46e5);
          color: #fff;
          box-shadow: 0 2px 8px rgba(37, 99, 235, 0.28);
        }

        .vis-btn-primary {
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
          white-space: nowrap;
        }

        .vis-btn-secondary {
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
          white-space: nowrap;
        }

        .vis-spin {
          animation: visSpin 0.8s linear infinite;
        }

        @keyframes visSpin {
          to {
            transform: rotate(360deg);
          }
        }

        /* KPI Grid */
        .vis-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px;
        }

        @media (max-width: 1080px) {
          .vis-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 560px) {
          .vis-kpi-grid {
            grid-template-columns: 1fr;
          }
          .vis-hide-sm {
            display: none;
          }
        }

        .vis-kpi-card {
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
        }

        .vis-kpi-accent {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3px;
        }

        .vis-kpi-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }

        .vis-kpi-label {
          font-size: 12px;
          font-weight: 700;
          color: hsl(var(--text-muted));
        }

        .vis-kpi-icon {
          width: 30px;
          height: 30px;
          border-radius: 9px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }

        .vis-kpi-value {
          font-size: clamp(1.35rem, 1.15rem + 0.8vw, 1.7rem);
          font-weight: 900;
          letter-spacing: -0.025em;
          line-height: 1.1;
        }

        .vis-kpi-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          font-size: 11.5px;
          color: hsl(var(--text-secondary));
          flex-wrap: wrap;
        }

        .vis-kpi-pill {
          font-size: 10.5px;
          font-weight: 700;
          padding: 2px 8px;
          border-radius: 999px;
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-secondary));
          white-space: nowrap;
        }

        /* Filter Toolbar */
        .vis-toolbar-card {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 10px 12px;
          box-shadow: var(--shadow-sm);
        }

        .vis-toolbar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px;
          width: 100%;
        }

        .vis-search-box {
          position: relative;
          flex: 1 1 240px;
          min-width: 0;
          display: flex;
          align-items: center;
        }

        .vis-search-icon {
          position: absolute;
          left: 11px;
          color: hsl(var(--text-muted));
          pointer-events: none;
        }

        .vis-search-input {
          width: 100% !important;
          padding: 8px 30px 8px 33px !important;
          border-radius: 10px !important;
          font-size: 13px !important;
          min-height: 36px;
        }

        .vis-search-clear {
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

        .vis-status-pills {
          display: inline-flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 4px;
          padding: 3px;
          border-radius: 11px;
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-subtle));
        }

        .vis-status-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 5px 9px;
          border-radius: 8px;
          border: none;
          background: transparent;
          color: hsl(var(--text-secondary));
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }

        .vis-status-pill.is-active {
          background: linear-gradient(135deg, #2563eb, #4f46e5);
          color: #fff;
        }

        .vis-pill-count {
          font-size: 10.5px;
          font-weight: 800;
          padding: 1px 6px;
          border-radius: 999px;
          background: rgba(148, 163, 184, 0.16);
        }

        .vis-status-pill.is-active .vis-pill-count {
          background: rgba(255, 255, 255, 0.22);
          color: #fff;
        }

        .vis-toolbar-right {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
          margin-inline-start: auto;
        }

        .vis-btn-toggle {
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

        .vis-btn-toggle.is-active {
          background: rgba(139, 92, 246, 0.14);
          border-color: rgba(139, 92, 246, 0.35);
          color: #8b5cf6;
        }

        .vis-btn-clear {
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
        }

        .vis-btn-shortcut {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 7px 12px;
          border-radius: 10px;
          background: rgba(59, 130, 246, 0.12);
          border: 1px solid rgba(59, 130, 246, 0.28);
          color: #2563eb;
          font-size: 12px;
          font-weight: 700;
          text-decoration: none;
          white-space: nowrap;
        }

        /* Day Groups & Bento Visit Cards */
        .vis-groups {
          display: flex;
          flex-direction: column;
          gap: 18px;
        }

        .vis-day-section {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .vis-day-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 0 4px;
        }

        .vis-day-title-row {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }

        .vis-day-badge {
          font-size: 11px;
          font-weight: 800;
          padding: 3px 9px;
          border-radius: 999px;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }

        .vis-day-badge.is-today {
          background: rgba(16, 185, 129, 0.16);
          color: #10b981;
        }

        .vis-day-badge.is-tomorrow {
          background: rgba(59, 130, 246, 0.16);
          color: #3b82f6;
        }

        .vis-day-badge.is-future {
          background: rgba(139, 92, 246, 0.14);
          color: #8b5cf6;
        }

        .vis-day-badge.is-past {
          background: rgba(148, 163, 184, 0.16);
          color: #64748b;
        }

        .vis-day-title {
          margin: 0;
          font-size: 14.5px;
          font-weight: 800;
          color: hsl(var(--text-primary));
        }

        .vis-day-count {
          font-size: 12px;
          font-weight: 700;
          color: hsl(var(--text-muted));
        }

        .vis-cards-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }

        @media (max-width: 1160px) {
          .vis-cards-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 680px) {
          .vis-cards-grid {
            grid-template-columns: 1fr;
          }
        }

        .vis-card {
          position: relative;
          overflow: hidden;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 15px 15px 12px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          box-shadow: var(--shadow-sm);
          transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
        }

        .vis-card:hover {
          transform: translateY(-1px);
          box-shadow: var(--shadow-md);
          border-color: hsl(var(--border-default));
        }

        .vis-card.is-muted {
          opacity: 0.76;
        }

        .vis-card-accent {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3px;
        }

        .vis-card-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }

        .vis-time-chip {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 14px;
          color: hsl(var(--text-primary));
        }

        .vis-duration {
          font-size: 11px;
          font-weight: 600;
          color: hsl(var(--text-muted));
        }

        .vis-card-badges {
          display: inline-flex;
          align-items: center;
          gap: 5px;
        }

        .vis-ai-badge {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          font-size: 10px;
          font-weight: 800;
          padding: 2px 6px;
          border-radius: 6px;
          background: rgba(139, 92, 246, 0.14);
          color: #8b5cf6;
        }

        .vis-status-badge {
          font-size: 11px;
          font-weight: 800;
          padding: 3px 9px;
          border-radius: 999px;
          border: 1px solid transparent;
          white-space: nowrap;
        }

        .vis-card-body {
          display: flex;
          flex-direction: column;
          gap: 6px;
          flex: 1;
          min-width: 0;
        }

        .vis-card-person {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 14px;
          color: hsl(var(--text-primary));
          min-width: 0;
        }

        .vis-truncate {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          min-width: 0;
        }

        .vis-card-meta-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 6px;
        }

        .vis-meta-item {
          display: flex;
          align-items: center;
          gap: 5px;
          font-size: 12px;
          color: hsl(var(--text-secondary));
          min-width: 0;
        }

        .vis-card-student {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 12.5px;
          color: hsl(var(--text-secondary));
          padding: 6px 9px;
          border-radius: 9px;
          background: hsl(var(--bg-elevated));
          min-width: 0;
        }

        .vis-card-notes {
          margin: 0;
          font-size: 11.5px;
          color: hsl(var(--text-muted));
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          line-clamp: 2;
          overflow: hidden;
        }

        .vis-reminders-row {
          display: flex;
          flex-wrap: wrap;
          gap: 5px;
        }

        .vis-reminder-chip {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 10.5px;
          font-weight: 700;
          padding: 2px 7px;
          border-radius: 6px;
          background: rgba(16, 185, 129, 0.12);
          color: #10b981;
        }

        .vis-card-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding-top: 10px;
          border-top: 1px solid hsl(var(--border-subtle));
          margin-top: auto;
        }

        .vis-footer-status-actions {
          display: flex;
          align-items: center;
          gap: 5px;
          flex-wrap: wrap;
        }

        .vis-action-btn {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 5px 9px;
          border-radius: 8px;
          border: none;
          font-size: 11.5px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }

        .vis-action-btn.is-confirm {
          background: rgba(16, 185, 129, 0.14);
          color: #10b981;
        }

        .vis-action-btn.is-done {
          background: rgba(139, 92, 246, 0.14);
          color: #8b5cf6;
        }

        .vis-action-btn.is-noshow {
          background: rgba(245, 158, 11, 0.14);
          color: #f59e0b;
        }

        .vis-action-btn.is-cancel {
          background: rgba(239, 68, 68, 0.12);
          color: #ef4444;
        }

        .vis-footer-links {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          flex-shrink: 0;
        }

        .vis-icon-btn {
          width: 28px;
          height: 28px;
          border-radius: 8px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-secondary));
          display: inline-flex;
          align-items: center;
          justify-content: center;
          text-decoration: none;
          cursor: pointer;
        }

        .vis-icon-btn.is-blue {
          color: #2563eb;
          border-color: rgba(37, 99, 235, 0.28);
          background: rgba(37, 99, 235, 0.08);
        }

        /* Responsive Table */
        .vis-table-wrapper {
          container-type: inline-size;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          overflow: hidden;
          box-shadow: var(--shadow-sm);
        }

        .vis-table {
          width: 100%;
          table-layout: fixed;
          border-collapse: collapse;
          font-size: 13px;
        }

        .vis-table thead th {
          padding: 12px 14px;
          text-align: left;
          font-size: 11.5px;
          font-weight: 700;
          color: hsl(var(--text-muted));
          background: hsl(var(--bg-elevated));
          border-bottom: 1px solid hsl(var(--border-subtle));
        }

        .vis-table tbody tr {
          border-bottom: 1px solid hsl(var(--border-subtle));
        }

        .vis-table tbody tr:last-child {
          border-bottom: none;
        }

        .vis-table tbody th,
        .vis-table tbody td {
          padding: 11px 14px;
          vertical-align: middle;
        }

        .vis-table-main {
          font-weight: 700;
          color: hsl(var(--text-primary));
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .vis-table-sub {
          font-size: 11.5px;
          color: hsl(var(--text-muted));
          display: flex;
          align-items: center;
          gap: 5px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .vis-select-auto {
          width: auto !important;
        }

        .vis-table-select {
          padding: 5px 9px !important;
          border-radius: 999px !important;
          font-size: 11.5px !important;
          font-weight: 700;
        }

        .vis-table-actions {
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }

        @container (width < 760px) {
          .vis-table,
          .vis-table thead,
          .vis-table tbody,
          .vis-table tr,
          .vis-table th,
          .vis-table td {
            display: block;
            width: 100% !important;
          }
          .vis-table thead {
            display: none;
          }
          .vis-table tbody tr {
            margin: 10px;
            border: 1px solid hsl(var(--border-subtle));
            border-radius: 12px;
            padding: 8px 12px;
            background: hsl(var(--bg-elevated));
          }
          .vis-table tbody th.vis-td-primary {
            border-bottom: 1px solid hsl(var(--border-subtle));
            padding: 6px 0 10px;
            margin-bottom: 6px;
          }
          .vis-table tbody td {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 6px 0;
          }
          .vis-table tbody td::before {
            content: attr(data-label);
            font-size: 11px;
            font-weight: 700;
            color: hsl(var(--text-muted));
          }
        }

        /* Empty & Loading */
        .vis-loading-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }

        @media (max-width: 900px) {
          .vis-loading-grid {
            grid-template-columns: 1fr;
          }
        }

        .vis-skeleton-card {
          height: 180px;
          border-radius: 16px;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
        }

        .vis-empty-hero {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 20px;
          padding: 42px 24px;
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
        }

        .vis-empty-icon {
          width: 60px;
          height: 60px;
          border-radius: 18px;
          background: linear-gradient(135deg, rgba(37, 99, 235, 0.16), rgba(124, 58, 237, 0.16));
          color: #6366f1;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .vis-empty-hero h2 {
          margin: 0;
          font-size: 18px;
          font-weight: 800;
        }

        .vis-empty-hero p {
          margin: 0;
          max-width: 560px;
          font-size: 13.5px;
          color: hsl(var(--text-secondary));
          line-height: 1.55;
        }

        .vis-empty-actions {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          gap: 10px;
          margin-top: 6px;
        }

        .vis-empty-filtered {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 36px 20px;
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
          color: hsl(var(--text-secondary));
        }

        /* Native <dialog> Modal */
        dialog.vis-modal-dialog {
          border: none;
          padding: 0;
          background: transparent;
          color: hsl(var(--text-primary));
          max-width: 100vw;
          max-height: 100dvh;
        }

        dialog.vis-modal-dialog:modal {
          overscroll-behavior: contain;
        }

        dialog.vis-modal-dialog::backdrop {
          background: rgba(15, 23, 42, 0.62);
          backdrop-filter: blur(4px);
          overflow: hidden;
          overscroll-behavior: contain;
        }

        dialog.vis-modal-dialog[open] {
          margin: auto;
          width: min(580px, calc(100vw - 24px));
          max-height: calc(100dvh - 24px);
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-default));
          border-radius: 20px;
          box-shadow: var(--shadow-xl);
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        .vis-modal-form {
          display: flex;
          flex-direction: column;
          max-height: calc(100dvh - 24px);
          min-height: 0;
        }

        .vis-modal-header {
          padding: 18px 20px;
          border-bottom: 1px solid hsl(var(--border-subtle));
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
        }

        .vis-modal-title {
          margin: 0;
          font-size: 17px;
          font-weight: 800;
        }

        .vis-modal-subtitle {
          margin: 3px 0 0;
          font-size: 12.5px;
          color: hsl(var(--text-secondary));
        }

        .vis-dialog-close {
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
        }

        .vis-modal-body {
          padding: 18px 20px;
          overflow-y: auto;
          overscroll-behavior: contain;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .vis-fieldset {
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 14px;
          padding: 12px 14px 14px;
          margin: 0;
        }

        .vis-fieldset legend {
          padding: 0 6px;
          font-size: 11.5px;
          font-weight: 800;
          color: hsl(var(--text-muted));
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }

        .vis-form-grid-2 {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }

        @media (max-width: 540px) {
          .vis-form-grid-2 {
            grid-template-columns: 1fr;
          }
        }

        .vis-field {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }

        .vis-field label {
          font-size: 12px;
          font-weight: 700;
          color: hsl(var(--text-secondary));
        }

        .vis-slots-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
          gap: 8px;
        }

        .vis-slot-btn {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 2px;
          padding: 8px 6px;
          border-radius: 10px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-primary));
          font-size: 12px;
          cursor: pointer;
        }

        .vis-slot-btn span {
          font-size: 10px;
          color: hsl(var(--text-muted));
        }

        .vis-slot-btn.is-selected {
          border-color: #2563eb;
          background: rgba(37, 99, 235, 0.14);
          color: #2563eb;
        }

        .vis-slot-btn:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }

        .vis-modal-footer {
          padding: 14px 20px;
          border-top: 1px solid hsl(var(--border-subtle));
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }

        .vis-confirm-delete {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 700;
          color: #ef4444;
        }

        .vis-btn-danger {
          padding: 7px 11px;
          border-radius: 9px;
          border: none;
          background: #ef4444;
          color: #fff;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }

        .vis-btn-danger-ghost {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 7px 11px;
          border-radius: 9px;
          border: 1px solid rgba(239, 68, 68, 0.3);
          background: rgba(239, 68, 68, 0.08);
          color: #ef4444;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }
      `}</style>
    </AtendimentoShell>
  )
}

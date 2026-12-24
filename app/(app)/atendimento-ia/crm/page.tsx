'use client'

import React, { useState, useEffect, useCallback, useMemo } from 'react'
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
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { toast } from 'sonner'
import { AtendimentoShell } from '@/components/atendimento-ia/AtendimentoShell'
import { AtendimentoLead, LEAD_STAGES, LeadStage, LeadTemperature } from '@/lib/atendimento-ia/types'

export default function AtendimentoCrmPage() {
  const [migrationRequired, setMigrationRequired] = useState(false)
  const [leads, setLeads] = useState<AtendimentoLead[]>([])
  const [loading, setLoading] = useState(true)
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban')
  const [searchQ, setSearchQ] = useState('')
  const [filterTemp, setFilterTemp] = useState<string>('todos')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingLead, setEditingLead] = useState<AtendimentoLead | null>(null)
  const [form, setForm] = useState({
    responsavel_nome: '',
    telefone: '',
    email: '',
    aluno_nome: '',
    aluno_idade: '',
    serie_interesse: '',
    segmento_interesse: '',
    turno_interesse: 'Matutino',
    ano_letivo: '2027',
    stage: 'novo_lead' as LeadStage,
    temperature: 'morno' as LeadTemperature,
    score_ia: 65,
    valor_potencial_mensal: 1230,
    notas: '',
  })

  const loadLeads = useCallback(async () => {
    setLoading(true)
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
    }
  }, [])

  useEffect(() => {
    loadLeads()
  }, [loadLeads])

  const filteredLeads = useMemo(() => {
    return leads.filter((l) => {
      if (filterTemp !== 'todos' && l.temperature !== filterTemp) return false
      if (!searchQ.trim()) return true
      const q = searchQ.toLowerCase()
      return `${l.responsavel_nome} ${l.aluno_nome} ${l.telefone} ${l.serie_interesse} ${l.email}`
        .toLowerCase()
        .includes(q)
    })
  }, [leads, filterTemp, searchQ])

  const stats = useMemo(() => {
    const active = leads.filter((l) => l.stage !== 'perdido')
    const mrr = active.reduce((acc, l) => acc + Number(l.valor_potencial_mensal || 0), 0)
    const matriculados = leads.filter((l) => l.stage === 'matriculado').length
    const quentes = leads.filter((l) => l.temperature === 'quente' && l.stage !== 'perdido').length
    return { total: leads.length, mrr, matriculados, quentes }
  }, [leads])

  const openNewModal = () => {
    setEditingLead(null)
    setForm({
      responsavel_nome: '',
      telefone: '',
      email: '',
      aluno_nome: '',
      aluno_idade: '',
      serie_interesse: '',
      segmento_interesse: '',
      turno_interesse: 'Matutino',
      ano_letivo: '2027',
      stage: 'novo_lead',
      temperature: 'morno',
      score_ia: 65,
      valor_potencial_mensal: 1230,
      notas: '',
    })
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
      stage: lead.stage,
      temperature: lead.temperature,
      score_ia: lead.score_ia,
      valor_potencial_mensal: Number(lead.valor_potencial_mensal || 0),
      notas: lead.notas || '',
    })
    setModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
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
    loadLeads()
  }

  const handleMoveStage = async (leadId: string, stage: LeadStage) => {
    const res = await apiFetch(`/api/atendimento-ia/crm/${leadId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage }),
    })
    if (res.ok) {
      setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, stage } : l)))
      toast.success('Estágio atualizado!')
    }
  }

  const handleDelete = async (leadId: string) => {
    const res = await apiFetch(`/api/atendimento-ia/crm/${leadId}`, { method: 'DELETE' })
    if (res.ok) {
      toast.success('Lead removido.')
      loadLeads()
    }
  }

  return (
    <AtendimentoShell
      title="CRM & Funil de Matrículas"
      subtitle="Acompanhamento completo de famílias interessadas, qualificação por IA e conversão em matrículas."
      migrationRequired={migrationRequired}
      onRetrySchema={loadLeads}
      actions={
        <>
          <div style={{ display: 'inline-flex', borderRadius: 10, overflow: 'hidden', border: '1px solid hsl(var(--border-subtle))' }}>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '7px 12px',
                border: 'none',
                background: viewMode === 'kanban' ? '#2563eb' : 'hsl(var(--bg-elevated))',
                color: viewMode === 'kanban' ? '#fff' : 'hsl(var(--text-secondary))',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <LayoutGrid size={14} /> Kanban
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '7px 12px',
                border: 'none',
                background: viewMode === 'table' ? '#2563eb' : 'hsl(var(--bg-elevated))',
                color: viewMode === 'table' ? '#fff' : 'hsl(var(--text-secondary))',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <TableIcon size={14} /> Lista
            </button>
          </div>
          <button
            type="button"
            onClick={openNewModal}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 14px',
              borderRadius: 10,
              border: 'none',
              background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
              color: '#fff',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <Plus size={15} /> Novo Interessado
          </button>
        </>
      }
    >
      {/* KPIs do Funil */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: 12,
          marginBottom: 14,
        }}
      >
        {[
          { label: 'Total de Interessados', value: stats.total, color: '#3b82f6' },
          { label: 'Leads Quentes', value: stats.quentes, color: '#f59e0b' },
          { label: 'Matrículas Concluídas', value: stats.matriculados, color: '#10b981' },
          {
            label: 'Potencial Mensal (Pipeline)',
            value: `R$ ${stats.mrr.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
            color: '#8b5cf6',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            style={{
              background: 'hsl(var(--bg-surface))',
              border: '1px solid hsl(var(--border-subtle))',
              borderRadius: 14,
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>{kpi.label}</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: kpi.color, marginTop: 4 }}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Filtros */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 14,
          alignItems: 'center',
        }}
      >
        <div style={{ position: 'relative', flex: '1 1 260px' }}>
          <Search size={14} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'hsl(var(--text-muted))' }} />
          <input
            type="search"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Buscar responsável, aluno, telefone ou série..."
            style={{
              width: '100%',
              padding: '9px 12px 9px 32px',
              borderRadius: 10,
              fontSize: 13,
              border: '1px solid hsl(var(--border-subtle))',
              background: 'hsl(var(--bg-surface))',
              color: 'hsl(var(--text-primary))',
            }}
          />
        </div>
        <select
          value={filterTemp}
          onChange={(e) => setFilterTemp(e.target.value)}
          style={{
            padding: '9px 12px',
            borderRadius: 10,
            fontSize: 13,
            border: '1px solid hsl(var(--border-subtle))',
            background: 'hsl(var(--bg-surface))',
            color: 'hsl(var(--text-primary))',
          }}
        >
          <option value="todos">Temperatura: Todas</option>
          <option value="quente">🔥 Quente</option>
          <option value="morno">🌡️ Morno</option>
          <option value="frio">❄️ Frio</option>
        </select>
        <Link
          href="/matriculas/digital"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '9px 13px',
            borderRadius: 10,
            background: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            color: '#10b981',
            fontWeight: 700,
            fontSize: 12.5,
            textDecoration: 'none',
          }}
        >
          <FileCheck2 size={14} /> Abrir Matrícula Digital
        </Link>
      </div>

      {/* Kanban ou Tabela */}
      {loading ? (
        <div style={{ padding: 40, textAlign: 'center', color: 'hsl(var(--text-muted))' }}>Carregando CRM...</div>
      ) : viewMode === 'kanban' ? (
        <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 12 }}>
          {LEAD_STAGES.map((stage) => {
            const colLeads = filteredLeads.filter((l) => l.stage === stage.id)
            return (
              <div
                key={stage.id}
                style={{
                  flex: '0 0 285px',
                  background: 'hsl(var(--bg-surface))',
                  border: '1px solid hsl(var(--border-subtle))',
                  borderRadius: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  maxHeight: '68vh',
                }}
              >
                <div
                  style={{
                    padding: '12px 14px',
                    borderBottom: '1px solid hsl(var(--border-subtle))',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span style={{ fontSize: 12.5, fontWeight: 800, color: stage.color }}>{stage.label}</span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: 999,
                      background: stage.bg,
                      color: stage.color,
                    }}
                  >
                    {colLeads.length}
                  </span>
                </div>

                <div style={{ padding: 10, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {colLeads.map((lead) => (
                    <div
                      key={lead.id}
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
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                        <strong style={{ fontSize: 13, color: 'hsl(var(--text-primary))' }}>
                          {lead.responsavel_nome || lead.telefone}
                        </strong>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 800,
                            padding: '2px 6px',
                            borderRadius: 6,
                            background: 'rgba(139, 92, 246, 0.14)',
                            color: '#a78bfa',
                          }}
                        >
                          {lead.score_ia} pts
                        </span>
                      </div>

                      {(lead.aluno_nome || lead.serie_interesse) && (
                        <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))' }}>
                          {lead.aluno_nome ? `${lead.aluno_nome} · ` : ''}
                          {lead.serie_interesse || lead.segmento_interesse}
                        </div>
                      )}

                      <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Phone size={11} /> +{lead.telefone}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 4 }}>
                        <select
                          aria-label="Mover estágio"
                          value={lead.stage}
                          onChange={(e) => handleMoveStage(lead.id, e.target.value as LeadStage)}
                          style={{
                            flex: 1,
                            padding: '4px 6px',
                            borderRadius: 7,
                            fontSize: 11,
                            border: '1px solid hsl(var(--border-subtle))',
                            background: 'hsl(var(--bg-surface))',
                            color: 'hsl(var(--text-primary))',
                          }}
                        >
                          {LEAD_STAGES.map((s) => (
                            <option key={s.id} value={s.id}>{s.label}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => openEditModal(lead)}
                          aria-label="Editar lead"
                          style={{ padding: 5, borderRadius: 7, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-surface))', color: 'hsl(var(--text-primary))', cursor: 'pointer' }}
                        >
                          <Edit3 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {colLeads.length === 0 && (
                    <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))', textAlign: 'center', padding: 14 }}>
                      Nenhum lead nesta etapa
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div
          style={{
            background: 'hsl(var(--bg-surface))',
            border: '1px solid hsl(var(--border-subtle))',
            borderRadius: 16,
            overflowX: 'auto',
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid hsl(var(--border-subtle))', textAlign: 'left', color: 'hsl(var(--text-muted))', fontSize: 11.5 }}>
                <th style={{ padding: '12px 14px' }}>Responsável</th>
                <th style={{ padding: '12px 14px' }}>Aluno / Interesse</th>
                <th style={{ padding: '12px 14px' }}>Estágio</th>
                <th style={{ padding: '12px 14px' }}>Temp. / Score</th>
                <th style={{ padding: '12px 14px' }}>Valor Est.</th>
                <th style={{ padding: '12px 14px' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredLeads.map((lead) => {
                const st = LEAD_STAGES.find((s) => s.id === lead.stage)
                return (
                  <tr key={lead.id} style={{ borderBottom: '1px solid hsl(var(--border-subtle))' }}>
                    <td style={{ padding: '11px 14px' }}>
                      <div style={{ fontWeight: 700 }}>{lead.responsavel_nome || '-'}</div>
                      <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))' }}>+{lead.telefone}</div>
                    </td>
                    <td style={{ padding: '11px 14px' }}>
                      <div>{lead.aluno_nome || 'A confirmar'}</div>
                      <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))' }}>{lead.serie_interesse || '-'}</div>
                    </td>
                    <td style={{ padding: '11px 14px' }}>
                      <span style={{ fontSize: 11.5, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: st?.bg, color: st?.color }}>
                        {st?.label || lead.stage}
                      </span>
                    </td>
                    <td style={{ padding: '11px 14px' }}>
                      {lead.temperature} · <strong>{lead.score_ia}</strong>
                    </td>
                    <td style={{ padding: '11px 14px' }}>
                      R$ {Number(lead.valor_potencial_mensal || 0).toFixed(2).replace('.', ',')}
                    </td>
                    <td style={{ padding: '11px 14px', display: 'flex', gap: 6 }}>
                      <button type="button" onClick={() => openEditModal(lead)} style={{ padding: 6, borderRadius: 8, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))', cursor: 'pointer' }}>
                        <Edit3 size={13} />
                      </button>
                      <button type="button" onClick={() => handleDelete(lead.id)} style={{ padding: 6, borderRadius: 8, border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.1)', color: '#ef4444', cursor: 'pointer' }}>
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Criar / Editar Lead */}
      {modalOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onSubmit={handleSave} style={{ width: '100%', maxWidth: 540, maxHeight: '90vh', overflowY: 'auto', background: 'hsl(var(--bg-surface))', borderRadius: 18, border: '1px solid hsl(var(--border-default))', padding: 22, display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 16 }}>{editingLead ? 'Editar Interessado' : 'Novo Interessado no CRM'}</strong>
              <button type="button" onClick={() => setModalOpen(false)} style={{ background: 'transparent', border: 'none', color: 'hsl(var(--text-primary))', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Nome do Responsável *
                <input required value={form.responsavel_nome} onChange={(e) => setForm({ ...form, responsavel_nome: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                WhatsApp (com DDD) *
                <input required value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Nome do Aluno(a)
                <input value={form.aluno_nome} onChange={(e) => setForm({ ...form, aluno_nome: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Série / Turma de Interesse
                <input value={form.serie_interesse} onChange={(e) => setForm({ ...form, serie_interesse: e.target.value })} placeholder="Ex: 1º Ano Fund. I" style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Estágio
                <select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value as LeadStage })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }}>
                  {LEAD_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Temperatura
                <select value={form.temperature} onChange={(e) => setForm({ ...form, temperature: e.target.value as LeadTemperature })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }}>
                  <option value="quente">Quente</option>
                  <option value="morno">Morno</option>
                  <option value="frio">Frio</option>
                </select>
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Mensalidade Est. (R$)
                <input type="number" step="0.01" value={form.valor_potencial_mensal} onChange={(e) => setForm({ ...form, valor_potencial_mensal: Number(e.target.value) })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
            </div>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Anotações Comerciais
              <textarea rows={3} value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
            </label>
            <button type="submit" style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #2563eb, #7c3aed)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              Salvar no CRM
            </button>
          </form>
        </div>
      )}
    </AtendimentoShell>
  )
}

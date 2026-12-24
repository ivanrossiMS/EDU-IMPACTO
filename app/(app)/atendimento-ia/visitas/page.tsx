'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { CalendarCheck2, Plus, Clock, CheckCircle2, XCircle, Sparkles, User, Phone, X } from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { toast } from 'sonner'
import { AtendimentoShell } from '@/components/atendimento-ia/AtendimentoShell'
import { AtendimentoVisit, VisitStatus } from '@/lib/atendimento-ia/types'

const STATUS_BADGE: Record<VisitStatus, { label: string; color: string; bg: string }> = {
  agendada: { label: 'Agendada', color: '#3b82f6', bg: 'rgba(59,130,246,0.14)' },
  confirmada: { label: 'Confirmada', color: '#10b981', bg: 'rgba(16,185,129,0.14)' },
  realizada: { label: 'Realizada', color: '#8b5cf6', bg: 'rgba(139,92,246,0.14)' },
  nao_compareceu: { label: 'Não Compareceu', color: '#f59e0b', bg: 'rgba(245,158,11,0.14)' },
  cancelada: { label: 'Cancelada', color: '#ef4444', bg: 'rgba(239,68,68,0.14)' },
}

export default function AtendimentoVisitasPage() {
  const [migrationRequired, setMigrationRequired] = useState(false)
  const [visits, setVisits] = useState<AtendimentoVisit[]>([])
  const [loading, setLoading] = useState(true)
  const [filterStatus, setFilterStatus] = useState('todos')
  const [modalOpen, setModalOpen] = useState(false)

  const [slotsInfo, setSlotsInfo] = useState<Array<{ time: string; booked: number; capacity: number; available: boolean }>>([])
  const [form, setForm] = useState({
    responsavel_nome: '',
    telefone: '',
    email: '',
    aluno_nome: '',
    serie_interesse: '',
    unidade: 'Unidade Centro',
    scheduled_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    scheduled_time: '10:00',
    notes: '',
  })

  const loadVisits = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiFetch(`/api/atendimento-ia/visitas?status=${filterStatus}`)
      const data = await res.json()
      if (data.migrationRequired) {
        setMigrationRequired(true)
        setVisits([])
      } else {
        setMigrationRequired(false)
        setVisits(data.visits || [])
      }
    } finally {
      setLoading(false)
    }
  }, [filterStatus])

  const loadSlotsForDate = useCallback(async (dateStr: string) => {
    if (!dateStr) return
    const res = await apiFetch(`/api/atendimento-ia/visitas?availability=${dateStr}`)
    const data = await res.json()
    if (Array.isArray(data.slots)) setSlotsInfo(data.slots)
  }, [])

  useEffect(() => {
    loadVisits()
  }, [loadVisits])

  useEffect(() => {
    if (modalOpen) loadSlotsForDate(form.scheduled_date)
  }, [modalOpen, form.scheduled_date, loadSlotsForDate])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await apiFetch('/api/atendimento-ia/visitas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    const data = await res.json()
    if (!res.ok) {
      toast.error(data.error || 'Erro ao agendar visita.')
      return
    }
    toast.success('Visita guiada agendada!')
    setModalOpen(false)
    loadVisits()
  }

  const updateStatus = async (id: string, status: VisitStatus) => {
    const res = await apiFetch(`/api/atendimento-ia/visitas/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    if (res.ok) {
      toast.success('Status da visita atualizado!')
      loadVisits()
    }
  }

  return (
    <AtendimentoShell
      title="Agendamento de Visitas ao Colégio"
      subtitle="Controle de horários disponíveis, agendamentos feitos pela IA no WhatsApp e lembretes automáticos."
      migrationRequired={migrationRequired}
      onRetrySchema={loadVisits}
      actions={
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 14px',
            borderRadius: 10,
            border: 'none',
            background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
            color: '#fff',
            fontWeight: 700,
            fontSize: 12.5,
            cursor: 'pointer',
          }}
        >
          <Plus size={15} /> Agendar Visita
        </button>
      }
    >
      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        {['todos', 'agendada', 'confirmada', 'realizada', 'nao_compareceu', 'cancelada'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setFilterStatus(st)}
            style={{
              padding: '7px 12px',
              borderRadius: 9,
              border: '1px solid hsl(var(--border-subtle))',
              background: filterStatus === st ? '#2563eb' : 'hsl(var(--bg-surface))',
              color: filterStatus === st ? '#fff' : 'hsl(var(--text-secondary))',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {st === 'todos' ? 'Todas' : STATUS_BADGE[st as VisitStatus]?.label || st}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ padding: 40, textAlign: 'center', color: 'hsl(var(--text-muted))' }}>Carregando agenda de visitas...</div>
      ) : visits.length === 0 ? (
        <div style={{ background: 'hsl(var(--bg-surface))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 16, padding: 40, textAlign: 'center' }}>
          <CalendarCheck2 size={32} color="#3b82f6" style={{ margin: '0 auto 10px' }} />
          <div style={{ fontWeight: 800, fontSize: 15 }}>Nenhuma visita encontrada</div>
          <p style={{ fontSize: 13, color: 'hsl(var(--text-secondary))' }}>
            Quando a IA ou sua equipe agendarem visitas guiadas, elas aparecerão aqui com controle de confirmação.
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 12 }}>
          {visits.map((v) => {
            const st = STATUS_BADGE[v.status]
            return (
              <div
                key={v.id}
                style={{
                  background: 'hsl(var(--bg-surface))',
                  border: '1px solid hsl(var(--border-subtle))',
                  borderRadius: 16,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: 14, color: 'hsl(var(--text-primary))' }}>
                    <Clock size={15} color="#3b82f6" />
                    {v.scheduled_date.split('-').reverse().join('/')} · {v.scheduled_time}
                  </div>
                  <span style={{ fontSize: 11, fontWeight: 800, padding: '3px 8px', borderRadius: 999, background: st.bg, color: st.color }}>
                    {st.label}
                  </span>
                </div>

                <div style={{ fontSize: 13, display: 'grid', gap: 3 }}>
                  <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <User size={13} /> {v.responsavel_nome}
                  </div>
                  {v.telefone && (
                    <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Phone size={12} /> +{v.telefone}
                    </div>
                  )}
                  {(v.aluno_nome || v.serie_interesse) && (
                    <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))' }}>
                      Estudante: <strong>{v.aluno_nome || 'A confirmar'}</strong> · {v.serie_interesse || '-'}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {v.created_by_ai && (
                    <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 6, background: 'rgba(139,92,246,0.14)', color: '#a78bfa', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Sparkles size={10} /> Agendada pela IA
                    </span>
                  )}
                  {v.reminder_24h_sent && (
                    <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 6, background: 'rgba(16,185,129,0.12)', color: '#10b981' }}>
                      Lembrete 24h ✓
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', borderTop: '1px solid hsl(var(--border-subtle))', paddingTop: 10 }}>
                  {v.status === 'agendada' && (
                    <button type="button" onClick={() => updateStatus(v.id, 'confirmada')} style={{ flex: 1, padding: '6px 8px', borderRadius: 8, border: 'none', background: 'rgba(16,185,129,0.14)', color: '#10b981', fontWeight: 700, fontSize: 11.5, cursor: 'pointer' }}>
                      Confirmar
                    </button>
                  )}
                  {(v.status === 'agendada' || v.status === 'confirmada') && (
                    <>
                      <button type="button" onClick={() => updateStatus(v.id, 'realizada')} style={{ flex: 1, padding: '6px 8px', borderRadius: 8, border: 'none', background: 'rgba(139,92,246,0.14)', color: '#a78bfa', fontWeight: 700, fontSize: 11.5, cursor: 'pointer' }}>
                        Realizada
                      </button>
                      <button type="button" onClick={() => updateStatus(v.id, 'cancelada')} style={{ padding: '6px 8px', borderRadius: 8, border: 'none', background: 'rgba(239,68,68,0.12)', color: '#ef4444', fontWeight: 700, fontSize: 11.5, cursor: 'pointer' }}>
                        Cancelar
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {modalOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onSubmit={handleCreate} style={{ width: '100%', maxWidth: 480, background: 'hsl(var(--bg-surface))', borderRadius: 18, border: '1px solid hsl(var(--border-default))', padding: 22, display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 16 }}>Agendar Nova Visita Guiada</strong>
              <button type="button" onClick={() => setModalOpen(false)} style={{ background: 'transparent', border: 'none', color: 'hsl(var(--text-primary))', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Responsável *
                <input required value={form.responsavel_nome} onChange={(e) => setForm({ ...form, responsavel_nome: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                WhatsApp *
                <input required value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Data *
                <input type="date" required value={form.scheduled_date} onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Horário *
                <select value={form.scheduled_time} onChange={(e) => setForm({ ...form, scheduled_time: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }}>
                  {(slotsInfo.length > 0 ? slotsInfo : ['08:30', '10:00', '14:00', '15:30', '16:30'].map((t) => ({ time: t, booked: 0, capacity: 2, available: true }))).map((s) => (
                    <option key={s.time} value={s.time} disabled={!s.available}>
                      {s.time} ({s.booked}/{s.capacity} ocup.)
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Nome do Aluno(a)
                <input value={form.aluno_nome} onChange={(e) => setForm({ ...form, aluno_nome: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Série de Interesse
                <input value={form.serie_interesse} onChange={(e) => setForm({ ...form, serie_interesse: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
            </div>
            <button type="submit" style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #2563eb, #7c3aed)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              Confirmar Visita
            </button>
          </form>
        </div>
      )}
    </AtendimentoShell>
  )
}

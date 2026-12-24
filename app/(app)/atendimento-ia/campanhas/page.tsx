'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { Send, Plus, Zap, Play, Pause, Trash2, X, ShieldAlert } from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { toast } from 'sonner'
import { AtendimentoShell } from '@/components/atendimento-ia/AtendimentoShell'
import { LEAD_STAGES } from '@/lib/atendimento-ia/types'

export default function AtendimentoCampanhasPage() {
  const [migrationRequired, setMigrationRequired] = useState(false)
  const [tab, setTab] = useState<'campaigns' | 'followups'>('campaigns')
  const [campaigns, setCampaigns] = useState<any[]>([])
  const [rules, setRules] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const [campModalOpen, setCampModalOpen] = useState(false)
  const [campForm, setCampForm] = useState({
    name: '',
    description: '',
    template_name: '',
    template_language: 'pt_BR',
    template_body_preview: '',
    stages: ['novo_lead', 'qualificado_ia', 'proposta_enviada'],
    temperatures: ['quente', 'morno'],
  })

  const [ruleModalOpen, setRuleModalOpen] = useState(false)
  const [ruleForm, setRuleForm] = useState({
    id: '',
    name: '',
    trigger_event: 'proposta_sem_resposta',
    delay_hours: 24,
    channel_mode: 'auto_window_or_template',
    template_name: '',
    message_template: '',
    max_attempts: 2,
    active: true,
  })

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const [cRes, fRes] = await Promise.all([
        apiFetch('/api/atendimento-ia/campanhas'),
        apiFetch('/api/atendimento-ia/campanhas?type=followups'),
      ])
      const cData = await cRes.json()
      const fData = await fRes.json()
      if (cData.migrationRequired || fData.migrationRequired) {
        setMigrationRequired(true)
      } else {
        setMigrationRequired(false)
        setCampaigns(cData.campaigns || [])
        setRules(fData.rules || [])
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await apiFetch('/api/atendimento-ia/campanhas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: campForm.name,
        description: campForm.description,
        template_name: campForm.template_name,
        template_language: campForm.template_language,
        template_body_preview: campForm.template_body_preview,
        target_filter: {
          stages: campForm.stages,
          temperatures: campForm.temperatures,
        },
      }),
    })
    const data = await res.json()
    if (!res.ok) {
      toast.error(data.error || 'Erro ao criar campanha.')
      return
    }
    toast.success(`Campanha criada com ${data.campaign?.total_recipients || 0} destinatários elegíveis!`)
    setCampModalOpen(false)
    loadAll()
  }

  const handleDispatchCampaign = async (id: string) => {
    const res = await apiFetch(`/api/atendimento-ia/campanhas/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'dispatch' }),
    })
    const data = await res.json()
    if (!res.ok) {
      toast.error(data.error || 'Não foi possível disparar a campanha.')
      return
    }
    toast.success(`Disparo concluído: ${data.sent} enviada(s), ${data.failed} falha(s).`)
    loadAll()
  }

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await apiFetch('/api/atendimento-ia/campanhas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save_followup_rule', ...ruleForm }),
    })
    if (res.ok) {
      toast.success('Regra de follow-up salva!')
      setRuleModalOpen(false)
      loadAll()
    }
  }

  const handleRunFollowups = async (dryRun: boolean) => {
    const res = await apiFetch('/api/atendimento-ia/campanhas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'run_followups', dryRun }),
    })
    const data = await res.json()
    toast.info(
      `${dryRun ? '[Simulação]' : '[Executado]'} Lembretes: ${data.remindersSent || 0} · Follow-ups: ${data.followupsSent || 0}`
    )
    loadAll()
  }

  return (
    <AtendimentoShell
      title="Campanhas de Matrículas & Follow-up Comercial"
      subtitle="Disparo seguro usando Templates oficiais aprovados pela Meta e cadências automáticas de retorno."
      migrationRequired={migrationRequired}
      onRetrySchema={loadAll}
      actions={
        tab === 'campaigns' ? (
          <button
            type="button"
            onClick={() => setCampModalOpen(true)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #2563eb, #7c3aed)', color: '#fff', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
          >
            <Plus size={15} /> Nova Campanha
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => handleRunFollowups(true)}
              style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
            >
              Simular Elegíveis
            </button>
            <button
              type="button"
              onClick={() => {
                setRuleForm({ id: '', name: '', trigger_event: 'proposta_sem_resposta', delay_hours: 24, channel_mode: 'auto_window_or_template', template_name: '', message_template: '', max_attempts: 2, active: true })
                setRuleModalOpen(true)
              }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #2563eb, #7c3aed)', color: '#fff', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
            >
              <Plus size={15} /> Nova Regra
            </button>
          </>
        )
      }
    >
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        <button type="button" onClick={() => setTab('campaigns')} style={{ padding: '8px 14px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: tab === 'campaigns' ? '#2563eb' : 'hsl(var(--bg-surface))', color: tab === 'campaigns' ? '#fff' : 'hsl(var(--text-primary))', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
          📣 Campanhas de Matrículas ({campaigns.length})
        </button>
        <button type="button" onClick={() => setTab('followups')} style={{ padding: '8px 14px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: tab === 'followups' ? '#2563eb' : 'hsl(var(--bg-surface))', color: tab === 'followups' ? '#fff' : 'hsl(var(--text-primary))', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
          ⚡ Automações de Follow-up ({rules.length})
        </button>
      </div>

      <div style={{ background: 'rgba(59, 130, 246, 0.08)', border: '1px solid rgba(59, 130, 246, 0.25)', borderRadius: 12, padding: '10px 14px', marginBottom: 14, fontSize: 12, color: 'hsl(var(--text-secondary))', display: 'flex', alignItems: 'center', gap: 8 }}>
        <ShieldAlert size={16} color="#3b82f6" style={{ flexShrink: 0 }} />
        <span>
          <strong>Conformidade Meta & LGPD:</strong> Mensagens proativas fora da janela de 24h usam exclusivamente <em>Templates aprovados</em> na Meta e respeitam automaticamente o opt-out LGPD dos contatos.
        </span>
      </div>

      {loading ? (
        <div style={{ padding: 36, textAlign: 'center', color: 'hsl(var(--text-muted))' }}>Carregando...</div>
      ) : tab === 'campaigns' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
          {campaigns.length === 0 ? (
            <div style={{ gridColumn: '1 / -1', background: 'hsl(var(--bg-surface))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 16, padding: 36, textAlign: 'center' }}>
              <Send size={28} color="#3b82f6" style={{ margin: '0 auto 10px' }} />
              <div style={{ fontWeight: 800 }}>Nenhuma campanha criada ainda</div>
            </div>
          ) : (
            campaigns.map((c) => (
              <div key={c.id} style={{ background: 'hsl(var(--bg-surface))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 14 }}>{c.name}</strong>
                  <span style={{ fontSize: 10.5, fontWeight: 800, padding: '2px 8px', borderRadius: 999, background: 'rgba(59,130,246,0.14)', color: '#60a5fa' }}>
                    {c.status}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>Template: <code>{c.template_name}</code></div>
                <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))' }}>
                  Público: <strong>{c.total_recipients}</strong> · Enviados: <strong>{c.sent_count}</strong> · Lidos: <strong>{c.read_count}</strong>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  <button
                    type="button"
                    onClick={() => handleDispatchCampaign(c.id)}
                    style={{ flex: 1, padding: '7px 10px', borderRadius: 8, border: 'none', background: '#10b981', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
                  >
                    <Play size={12} /> Disparar Lote
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', gap: 12 }}>
          {rules.map((r) => (
            <div key={r.id} style={{ background: 'hsl(var(--bg-surface))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13.5 }}>{r.name}</strong>
                <span style={{ fontSize: 10.5, fontWeight: 800, padding: '2px 8px', borderRadius: 999, background: r.active ? 'rgba(16,185,129,0.14)' : 'rgba(148,163,184,0.14)', color: r.active ? '#10b981' : '#94a3b8' }}>
                  {r.active ? 'Ativa' : 'Inativa'}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))' }}>
                Gatilho: {r.trigger_event} · Atraso: {r.delay_hours}h · Execuções: {r.execution_count}
              </div>
              <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))', background: 'hsl(var(--bg-elevated))', padding: 8, borderRadius: 8 }}>
                {r.message_template}
              </div>
              <button
                type="button"
                onClick={() => { setRuleForm(r); setRuleModalOpen(true) }}
                style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
              >
                Configurar Regra
              </button>
            </div>
          ))}
        </div>
      )}

      {campModalOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onSubmit={handleCreateCampaign} style={{ width: '100%', maxWidth: 500, background: 'hsl(var(--bg-surface))', borderRadius: 18, border: '1px solid hsl(var(--border-default))', padding: 22, display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 16 }}>Nova Campanha de Matrículas</strong>
              <button type="button" onClick={() => setCampModalOpen(false)} style={{ background: 'transparent', border: 'none', color: 'hsl(var(--text-primary))', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Nome da Campanha *
              <input required value={campForm.name} onChange={(e) => setCampForm({ ...campForm, name: e.target.value })} placeholder="Ex: Campanha Matrícula Antecipada Outubro" style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Nome exato do Template Meta *
              <input required value={campForm.template_name} onChange={(e) => setCampForm({ ...campForm, template_name: e.target.value })} placeholder="Ex: matricula_2027_condicao_especial" style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Prévia da Mensagem do Template
              <textarea rows={3} value={campForm.template_body_preview} onChange={(e) => setCampForm({ ...campForm, template_body_preview: e.target.value })} placeholder="Olá {{1}}, garantimos condições especiais para a série {{2}}..." style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
            </label>
            <button type="submit" style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #2563eb, #7c3aed)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              Criar Campanha e Selecionar Leads
            </button>
          </form>
        </div>
      )}

      {ruleModalOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onSubmit={handleSaveRule} style={{ width: '100%', maxWidth: 500, background: 'hsl(var(--bg-surface))', borderRadius: 18, border: '1px solid hsl(var(--border-default))', padding: 22, display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 16 }}>Regra de Follow-up Automático</strong>
              <button type="button" onClick={() => setRuleModalOpen(false)} style={{ background: 'transparent', border: 'none', color: 'hsl(var(--text-primary))', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Nome *
              <input required value={ruleForm.name} onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Atraso (horas)
                <input type="number" value={ruleForm.delay_hours} onChange={(e) => setRuleForm({ ...ruleForm, delay_hours: Number(e.target.value) })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Template (se fora de 24h)
                <input value={ruleForm.template_name} onChange={(e) => setRuleForm({ ...ruleForm, template_name: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
            </div>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Mensagem
              <textarea rows={4} value={ruleForm.message_template} onChange={(e) => setRuleForm({ ...ruleForm, message_template: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600 }}>
              <input type="checkbox" checked={ruleForm.active} onChange={(e) => setRuleForm({ ...ruleForm, active: e.target.checked })} />
              Regra ativa em produção
            </label>
            <button type="submit" style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #2563eb, #7c3aed)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              Salvar Regra
            </button>
          </form>
        </div>
      )}
    </AtendimentoShell>
  )
}

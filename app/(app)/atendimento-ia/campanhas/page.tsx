'use client'

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  Send,
  Plus,
  Zap,
  Play,
  Pause,
  X,
  ShieldAlert,
  RefreshCw,
  CheckCircle2,
  Users,
  Eye,
  Clock,
  Sparkles,
  Settings2,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { toast } from 'sonner'
import { AtendimentoShell } from '@/components/atendimento-ia/AtendimentoShell'
import { LEAD_STAGES } from '@/lib/atendimento-ia/types'

const TRIGGER_LABELS: Record<string, string> = {
  proposta_sem_resposta: 'Proposta sem resposta',
  lead_inativo: 'Lead inativo no funil',
  visita_pos_atendimento: 'Pós-visita realizada',
  visita_lembrete_24h: 'Lembrete de visita (24h)',
  visita_lembrete_2h: 'Lembrete de visita (2h)',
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

export default function AtendimentoCampanhasPage() {
  const [migrationRequired, setMigrationRequired] = useState(false)
  const [tab, setTab] = useState<'campaigns' | 'followups'>('campaigns')
  const [campaigns, setCampaigns] = useState<any[]>([])
  const [rules, setRules] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [confirmDispatchId, setConfirmDispatchId] = useState<string | null>(null)
  const [dispatchingId, setDispatchingId] = useState<string | null>(null)
  const [simulatingFollowups, setSimulatingFollowups] = useState(false)

  const [campModalOpen, setCampModalOpen] = useState(false)
  const [savingCamp, setSavingCamp] = useState(false)
  const campDialogRef = useRef<HTMLDialogElement>(null)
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
  const [savingRule, setSavingRule] = useState(false)
  const ruleDialogRef = useRef<HTMLDialogElement>(null)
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

  useEffect(() => {
    const dlg = campDialogRef.current
    if (!dlg) return
    if (campModalOpen) {
      if (!dlg.open) dlg.showModal()
    } else if (dlg.open) {
      dlg.close()
    }
  }, [campModalOpen])

  useEffect(() => {
    return setupDialogLightDismiss(campDialogRef.current, () => setCampModalOpen(false))
  }, [])

  useEffect(() => {
    const dlg = ruleDialogRef.current
    if (!dlg) return
    if (ruleModalOpen) {
      if (!dlg.open) dlg.showModal()
    } else if (dlg.open) {
      dlg.close()
    }
  }, [ruleModalOpen])

  useEffect(() => {
    return setupDialogLightDismiss(ruleDialogRef.current, () => setRuleModalOpen(false))
  }, [])

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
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
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadAll(false)
  }, [loadAll])

  const stats = useMemo(() => {
    const totalSent = campaigns.reduce((acc, c) => acc + Number(c.sent_count || 0), 0)
    const totalRead = campaigns.reduce((acc, c) => acc + Number(c.read_count || 0), 0)
    const readRate = totalSent > 0 ? Math.round((totalRead / totalSent) * 100) : 0
    const activeRules = rules.filter((r) => r.active).length
    const totalExecs = rules.reduce((acc, r) => acc + Number(r.execution_count || 0), 0)
    return {
      campaignsCount: campaigns.length,
      totalSent,
      totalRead,
      readRate,
      activeRules,
      rulesCount: rules.length,
      totalExecs,
    }
  }, [campaigns, rules])

  const toggleCampaignStage = (stageId: string) => {
    setCampForm((prev) => ({
      ...prev,
      stages: prev.stages.includes(stageId)
        ? prev.stages.filter((s) => s !== stageId)
        : [...prev.stages, stageId],
    }))
  }

  const toggleCampaignTemp = (tempId: string) => {
    setCampForm((prev) => ({
      ...prev,
      temperatures: prev.temperatures.includes(tempId)
        ? prev.temperatures.filter((t) => t !== tempId)
        : [...prev.temperatures, tempId],
    }))
  }

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault()
    if (savingCamp) return
    setSavingCamp(true)
    try {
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
      loadAll(true)
    } finally {
      setSavingCamp(false)
    }
  }

  const handleDispatchCampaign = async (id: string) => {
    if (dispatchingId) return
    setDispatchingId(id)
    try {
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
      setConfirmDispatchId(null)
      loadAll(true)
    } finally {
      setDispatchingId(null)
    }
  }

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (savingRule) return
    setSavingRule(true)
    try {
      const res = await apiFetch('/api/atendimento-ia/campanhas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save_followup_rule', ...ruleForm }),
      })
      if (res.ok) {
        toast.success('Regra de follow-up salva!')
        setRuleModalOpen(false)
        loadAll(true)
      } else {
        toast.error('Erro ao salvar regra.')
      }
    } finally {
      setSavingRule(false)
    }
  }

  const handleToggleRuleActive = async (rule: any) => {
    const res = await apiFetch('/api/atendimento-ia/campanhas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save_followup_rule', ...rule, active: !rule.active }),
    })
    if (res.ok) {
      toast.success(!rule.active ? 'Regra ativada!' : 'Regra pausada.')
      loadAll(true)
    }
  }

  const handleRunFollowups = async (dryRun: boolean) => {
    setSimulatingFollowups(true)
    try {
      const res = await apiFetch('/api/atendimento-ia/campanhas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'run_followups', dryRun }),
      })
      const data = await res.json()
      toast.info(
        `${dryRun ? '[Simulação]' : '[Executado]'} Lembretes: ${data.remindersSent || 0} · Follow-ups: ${data.followupsSent || 0}`
      )
      loadAll(true)
    } finally {
      setSimulatingFollowups(false)
    }
  }

  return (
    <AtendimentoShell
      title="Campanhas de Matrículas & Follow-up Comercial"
      subtitle="Disparo seguro usando Templates oficiais aprovados pela Meta e cadências automáticas de retorno."
      migrationRequired={migrationRequired}
      onRetrySchema={() => loadAll(true)}
      actions={
        <div className="camp-header-actions">
          <button
            type="button"
            onClick={() => loadAll(true)}
            disabled={refreshing}
            className="camp-btn-secondary"
          >
            <RefreshCw size={14} className={refreshing ? 'camp-spin' : ''} />
            <span className="camp-hide-sm">Atualizar</span>
          </button>

          {tab === 'campaigns' ? (
            <button type="button" onClick={() => setCampModalOpen(true)} className="camp-btn-primary">
              <Plus size={15} />
              <span>Nova Campanha</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleRunFollowups(true)}
                disabled={simulatingFollowups}
                className="camp-btn-secondary"
              >
                <Sparkles size={14} />
                <span>{simulatingFollowups ? 'Simulando...' : 'Simular Elegíveis'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRuleForm({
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
                  setRuleModalOpen(true)
                }}
                className="camp-btn-primary"
              >
                <Plus size={15} />
                <span>Nova Regra</span>
              </button>
            </>
          )}
        </div>
      }
    >
      <div className="camp-root">
        {/* KPIs Bento */}
        <section aria-label="Indicadores de campanhas" className="camp-kpi-grid">
          <article className="camp-kpi-card">
            <div className="camp-kpi-accent" style={{ background: '#3b82f6' }} />
            <div className="camp-kpi-top">
              <span className="camp-kpi-label">Campanhas Criadas</span>
              <span className="camp-kpi-icon" style={{ background: 'rgba(59,130,246,0.14)', color: '#3b82f6' }}>
                <Send size={16} />
              </span>
            </div>
            <div className="camp-kpi-value" style={{ color: '#3b82f6' }}>{stats.campaignsCount}</div>
            <div className="camp-kpi-meta">
              <span>Templates Meta oficiais</span>
              <span className="camp-kpi-pill">WhatsApp Cloud</span>
            </div>
          </article>

          <article className="camp-kpi-card">
            <div className="camp-kpi-accent" style={{ background: '#10b981' }} />
            <div className="camp-kpi-top">
              <span className="camp-kpi-label">Mensagens Enviadas</span>
              <span className="camp-kpi-icon" style={{ background: 'rgba(16,185,129,0.14)', color: '#10b981' }}>
                <Users size={16} />
              </span>
            </div>
            <div className="camp-kpi-value" style={{ color: '#10b981' }}>{stats.totalSent}</div>
            <div className="camp-kpi-meta">
              <span>{stats.totalRead} lidas pelas famílias</span>
              <span className="camp-kpi-pill">Disparo em lote</span>
            </div>
          </article>

          <article className="camp-kpi-card">
            <div className="camp-kpi-accent" style={{ background: '#8b5cf6' }} />
            <div className="camp-kpi-top">
              <span className="camp-kpi-label">Taxa de Leitura</span>
              <span className="camp-kpi-icon" style={{ background: 'rgba(139,92,246,0.14)', color: '#8b5cf6' }}>
                <Eye size={16} />
              </span>
            </div>
            <div className="camp-kpi-value" style={{ color: '#8b5cf6' }}>{stats.readRate}%</div>
            <div className="camp-kpi-meta">
              <span>Engajamento de abertura</span>
              <span className="camp-kpi-pill">Opt-out respeitado</span>
            </div>
          </article>

          <article className="camp-kpi-card">
            <div className="camp-kpi-accent" style={{ background: '#f59e0b' }} />
            <div className="camp-kpi-top">
              <span className="camp-kpi-label">Regras de Follow-up</span>
              <span className="camp-kpi-icon" style={{ background: 'rgba(245,158,11,0.14)', color: '#f59e0b' }}>
                <Zap size={16} />
              </span>
            </div>
            <div className="camp-kpi-value" style={{ color: '#f59e0b' }}>
              {stats.activeRules}/{stats.rulesCount}
            </div>
            <div className="camp-kpi-meta">
              <span>Regras ativas agora</span>
              <span className="camp-kpi-pill">{stats.totalExecs} execuções</span>
            </div>
          </article>
        </section>

        {/* Tabs + Compliance Banner */}
        <div className="camp-toolbar-row">
          <div className="camp-segmented" role="tablist" aria-label="Seções de campanhas">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'campaigns'}
              onClick={() => setTab('campaigns')}
              className={`camp-segmented-btn ${tab === 'campaigns' ? 'is-active' : ''}`}
            >
              <Send size={13} />
              <span>Campanhas de Matrículas ({campaigns.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'followups'}
              onClick={() => setTab('followups')}
              className={`camp-segmented-btn ${tab === 'followups' ? 'is-active' : ''}`}
            >
              <Zap size={13} />
              <span>Automações de Follow-up ({rules.length})</span>
            </button>
          </div>

          <div className="camp-compliance-pill">
            <ShieldAlert size={15} color="#3b82f6" style={{ flexShrink: 0 }} />
            <span>
              <strong>Conformidade Meta & LGPD:</strong> envios fora de 24h usam apenas <em>Templates aprovados</em> e respeitam opt-out.
            </span>
          </div>
        </div>

        {/* Conteúdo */}
        {loading ? (
          <div className="camp-grid">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="camp-skeleton" />
            ))}
          </div>
        ) : tab === 'campaigns' ? (
          campaigns.length === 0 ? (
            <section className="camp-empty-hero">
              <div className="camp-empty-icon">
                <Send size={28} />
              </div>
              <h2>Nenhuma campanha criada ainda</h2>
              <p>
                Segmente interessados por etapa do funil e temperatura para enviar comunicados oficiais de matrícula via Templates aprovados na Meta.
              </p>
              <button type="button" onClick={() => setCampModalOpen(true)} className="camp-btn-primary">
                <Plus size={15} />
                <span>Criar Primeira Campanha</span>
              </button>
            </section>
          ) : (
            <div className="camp-grid">
              {campaigns.map((c) => {
                const total = Number(c.total_recipients || 0)
                const sent = Number(c.sent_count || 0)
                const pct = total > 0 ? Math.min(100, Math.round((sent / total) * 100)) : 0
                const isDone = c.status === 'completed' || c.status === 'enviada'
                return (
                  <article key={c.id} className="camp-card">
                    <div className="camp-card-accent" style={{ background: isDone ? '#10b981' : '#3b82f6' }} />
                    <div className="camp-card-top">
                      <strong className="camp-card-title">{c.name}</strong>
                      <span className={`camp-status-pill ${isDone ? 'is-done' : ''}`}>{c.status}</span>
                    </div>

                    {c.description && <p className="camp-card-desc">{c.description}</p>}

                    <div className="camp-template-row">
                      <span>Template Meta:</span>
                      <code>{c.template_name}</code>
                    </div>

                    <div className="camp-metrics-grid">
                      <div className="camp-metric-box">
                        <span>Público</span>
                        <strong>{total}</strong>
                      </div>
                      <div className="camp-metric-box">
                        <span>Enviados</span>
                        <strong style={{ color: '#10b981' }}>{sent}</strong>
                      </div>
                      <div className="camp-metric-box">
                        <span>Lidos</span>
                        <strong style={{ color: '#8b5cf6' }}>{c.read_count || 0}</strong>
                      </div>
                    </div>

                    <div className="camp-progress-track">
                      <div className="camp-progress-fill" style={{ width: `${pct}%` }} />
                    </div>

                    <footer className="camp-card-footer">
                      {confirmDispatchId === c.id ? (
                        <div className="camp-confirm-row">
                          <span>Disparar para {total} lead(s)?</span>
                          <button
                            type="button"
                            disabled={dispatchingId === c.id}
                            onClick={() => handleDispatchCampaign(c.id)}
                            className="camp-btn-dispatch"
                          >
                            {dispatchingId === c.id ? 'Enviando...' : 'Confirmar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDispatchId(null)}
                            className="camp-btn-secondary"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDispatchId(c.id)}
                          className="camp-btn-dispatch-full"
                        >
                          <Play size={13} />
                          <span>Disparar Lote</span>
                        </button>
                      )}
                    </footer>
                  </article>
                )
              })}
            </div>
          )
        ) : (
          <div className="camp-grid">
            {rules.map((r) => (
              <article key={r.id} className="camp-card">
                <div className="camp-card-accent" style={{ background: r.active ? '#10b981' : '#94a3b8' }} />
                <div className="camp-card-top">
                  <strong className="camp-card-title">{r.name}</strong>
                  <button
                    type="button"
                    onClick={() => handleToggleRuleActive(r)}
                    className={`camp-rule-toggle ${r.active ? 'is-active' : ''}`}
                    title="Alternar ativação da regra"
                  >
                    {r.active ? <CheckCircle2 size={12} /> : <Pause size={12} />}
                    <span>{r.active ? 'Ativa' : 'Pausada'}</span>
                  </button>
                </div>

                <div className="camp-rule-meta">
                  <span className="camp-kpi-pill">
                    {TRIGGER_LABELS[r.trigger_event] || r.trigger_event}
                  </span>
                  <span className="camp-kpi-pill">
                    <Clock size={11} style={{ display: 'inline', marginRight: 3 }} />
                    {r.delay_hours}h
                  </span>
                  <span className="camp-kpi-pill">{r.execution_count || 0} exec.</span>
                </div>

                <div className="camp-rule-preview">{r.message_template}</div>

                <footer className="camp-card-footer">
                  <button
                    type="button"
                    onClick={() => {
                      setRuleForm(r)
                      setRuleModalOpen(true)
                    }}
                    className="camp-btn-secondary"
                    style={{ width: '100%' }}
                  >
                    <Settings2 size={13} />
                    <span>Configurar Regra</span>
                  </button>
                </footer>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Modal Nova Campanha */}
      <dialog
        ref={campDialogRef}
        aria-labelledby="camp-modal-title"
        className="camp-modal-dialog"
        {...({ closedby: 'any' } as any)}
      >
        <form onSubmit={handleCreateCampaign} className="camp-modal-form">
          <header className="camp-modal-header">
            <div>
              <h1 id="camp-modal-title" className="camp-modal-title">Nova Campanha de Matrículas</h1>
              <p className="camp-modal-subtitle">Segmente leads do CRM e vincule a um template aprovado na Meta.</p>
            </div>
            <button type="button" onClick={() => setCampModalOpen(false)} className="camp-dialog-close" aria-label="Fechar">
              <X size={18} />
            </button>
          </header>

          <div className="camp-modal-body">
            <div className="camp-field">
              <label htmlFor="camp-name">Nome da Campanha *</label>
              <input
                id="camp-name"
                autoFocus
                required
                value={campForm.name}
                onChange={(e) => setCampForm({ ...campForm, name: e.target.value })}
                placeholder="Ex: Campanha Matrícula Antecipada Outubro"
              />
            </div>

            <div className="camp-form-grid-2">
              <div className="camp-field">
                <label htmlFor="camp-tpl">Nome do Template Meta *</label>
                <input
                  id="camp-tpl"
                  required
                  value={campForm.template_name}
                  onChange={(e) => setCampForm({ ...campForm, template_name: e.target.value })}
                  placeholder="matricula_2027_condicao_especial"
                />
              </div>
              <div className="camp-field">
                <label htmlFor="camp-lang">Idioma</label>
                <input
                  id="camp-lang"
                  value={campForm.template_language}
                  onChange={(e) => setCampForm({ ...campForm, template_language: e.target.value })}
                />
              </div>
            </div>

            <div className="camp-field">
              <label>Etapas de Destino no CRM</label>
              <div className="camp-chips-wrap">
                {LEAD_STAGES.filter((s) => s.id !== 'matriculado' && s.id !== 'perdido').map((s) => {
                  const selected = campForm.stages.includes(s.id)
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleCampaignStage(s.id)}
                      className={`camp-chip-select ${selected ? 'is-selected' : ''}`}
                    >
                      {s.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="camp-field">
              <label>Temperatura dos Leads</label>
              <div className="camp-chips-wrap">
                {[
                  { id: 'quente', label: '🔥 Quente' },
                  { id: 'morno', label: '🌡️ Morno' },
                  { id: 'frio', label: '❄️ Frio' },
                ].map((t) => {
                  const selected = campForm.temperatures.includes(t.id)
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleCampaignTemp(t.id)}
                      className={`camp-chip-select ${selected ? 'is-selected' : ''}`}
                    >
                      {t.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="camp-field">
              <label htmlFor="camp-preview">Prévia da Mensagem do Template</label>
              <textarea
                id="camp-preview"
                rows={3}
                value={campForm.template_body_preview}
                onChange={(e) => setCampForm({ ...campForm, template_body_preview: e.target.value })}
                placeholder="Olá {{1}}, garantimos condições especiais para a série {{2}}..."
              />
            </div>
          </div>

          <footer className="camp-modal-footer">
            <button type="button" onClick={() => setCampModalOpen(false)} className="camp-btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={savingCamp} className="camp-btn-primary">
              {savingCamp ? 'Criando...' : 'Criar Campanha e Selecionar Leads'}
            </button>
          </footer>
        </form>
      </dialog>

      {/* Modal Regra Follow-up */}
      <dialog
        ref={ruleDialogRef}
        aria-labelledby="rule-modal-title"
        className="camp-modal-dialog"
        {...({ closedby: 'any' } as any)}
      >
        <form onSubmit={handleSaveRule} className="camp-modal-form">
          <header className="camp-modal-header">
            <div>
              <h1 id="rule-modal-title" className="camp-modal-title">Regra de Follow-up Automático</h1>
              <p className="camp-modal-subtitle">Configure cadências automáticas de lembrete e retomada comercial.</p>
            </div>
            <button type="button" onClick={() => setRuleModalOpen(false)} className="camp-dialog-close" aria-label="Fechar">
              <X size={18} />
            </button>
          </header>

          <div className="camp-modal-body">
            <div className="camp-field">
              <label htmlFor="rule-name">Nome da Regra *</label>
              <input
                id="rule-name"
                autoFocus
                required
                value={ruleForm.name}
                onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })}
              />
            </div>

            <div className="camp-form-grid-2">
              <div className="camp-field">
                <label htmlFor="rule-trigger">Gatilho</label>
                <select
                  id="rule-trigger"
                  value={ruleForm.trigger_event}
                  onChange={(e) => setRuleForm({ ...ruleForm, trigger_event: e.target.value })}
                >
                  {Object.entries(TRIGGER_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="camp-field">
                <label htmlFor="rule-delay">Atraso (horas)</label>
                <input
                  id="rule-delay"
                  type="number"
                  min={1}
                  value={ruleForm.delay_hours}
                  onChange={(e) => setRuleForm({ ...ruleForm, delay_hours: Number(e.target.value) })}
                />
              </div>
              <div className="camp-field">
                <label htmlFor="rule-mode">Canal / Janela</label>
                <select
                  id="rule-mode"
                  value={ruleForm.channel_mode}
                  onChange={(e) => setRuleForm({ ...ruleForm, channel_mode: e.target.value })}
                >
                  <option value="auto_window_or_template">Automático (24h livre ou Template)</option>
                  <option value="inside_24h_only">Somente janela 24h aberta</option>
                  <option value="template_only">Somente Template Meta</option>
                </select>
              </div>
              <div className="camp-field">
                <label htmlFor="rule-attempts">Máx. Tentativas</label>
                <input
                  id="rule-attempts"
                  type="number"
                  min={1}
                  max={5}
                  value={ruleForm.max_attempts}
                  onChange={(e) => setRuleForm({ ...ruleForm, max_attempts: Number(e.target.value) })}
                />
              </div>
            </div>

            <div className="camp-field">
              <label htmlFor="rule-tpl">Template Meta (se fora da janela de 24h)</label>
              <input
                id="rule-tpl"
                value={ruleForm.template_name}
                onChange={(e) => setRuleForm({ ...ruleForm, template_name: e.target.value })}
                placeholder="Ex: lembrete_visita_colegio"
              />
            </div>

            <div className="camp-field">
              <label htmlFor="rule-msg">Mensagem</label>
              <textarea
                id="rule-msg"
                rows={4}
                value={ruleForm.message_template}
                onChange={(e) => setRuleForm({ ...ruleForm, message_template: e.target.value })}
                placeholder="Use {{responsavel}}, {{aluno}}, {{horario}}, {{data}}..."
              />
            </div>

            <label className="camp-checkbox-row">
              <input
                type="checkbox"
                checked={ruleForm.active}
                onChange={(e) => setRuleForm({ ...ruleForm, active: e.target.checked })}
              />
              <span>Regra ativa em produção</span>
            </label>
          </div>

          <footer className="camp-modal-footer">
            <button type="button" onClick={() => setRuleModalOpen(false)} className="camp-btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={savingRule} className="camp-btn-primary">
              {savingRule ? 'Salvando...' : 'Salvar Regra'}
            </button>
          </footer>
        </form>
      </dialog>

      <style jsx global>{`
        .camp-root {
          display: flex;
          flex-direction: column;
          gap: 14px;
          width: 100%;
          min-width: 0;
        }
        .camp-header-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .camp-btn-primary {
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
        .camp-btn-secondary {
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
          white-space: nowrap;
        }
        .camp-spin {
          animation: campSpin 0.8s linear infinite;
        }
        @keyframes campSpin {
          to {
            transform: rotate(360deg);
          }
        }
        .camp-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 1080px) {
          .camp-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 560px) {
          .camp-kpi-grid {
            grid-template-columns: 1fr;
          }
          .camp-hide-sm {
            display: none;
          }
        }
        .camp-kpi-card {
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
        .camp-kpi-accent {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3px;
        }
        .camp-kpi-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .camp-kpi-label {
          font-size: 12px;
          font-weight: 700;
          color: hsl(var(--text-muted));
        }
        .camp-kpi-icon {
          width: 30px;
          height: 30px;
          border-radius: 9px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .camp-kpi-value {
          font-size: clamp(1.35rem, 1.15rem + 0.8vw, 1.7rem);
          font-weight: 900;
          letter-spacing: -0.025em;
        }
        .camp-kpi-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          font-size: 11.5px;
          color: hsl(var(--text-secondary));
        }
        .camp-kpi-pill {
          font-size: 10.5px;
          font-weight: 700;
          padding: 2px 8px;
          border-radius: 999px;
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-secondary));
          white-space: nowrap;
        }
        .camp-toolbar-row {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .camp-segmented {
          display: inline-flex;
          padding: 3px;
          border-radius: 11px;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          gap: 3px;
        }
        .camp-segmented-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 7px 13px;
          border-radius: 8px;
          border: none;
          background: transparent;
          color: hsl(var(--text-secondary));
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .camp-segmented-btn.is-active {
          background: linear-gradient(135deg, #2563eb, #4f46e5);
          color: #fff;
        }
        .camp-compliance-pill {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 13px;
          border-radius: 11px;
          background: rgba(59, 130, 246, 0.08);
          border: 1px solid rgba(59, 130, 246, 0.25);
          font-size: 12px;
          color: hsl(var(--text-secondary));
          flex: 1 1 320px;
        }
        .camp-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 1140px) {
          .camp-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 680px) {
          .camp-grid {
            grid-template-columns: 1fr;
          }
        }
        .camp-skeleton {
          height: 200px;
          border-radius: 16px;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
        }
        .camp-card {
          position: relative;
          overflow: hidden;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          box-shadow: var(--shadow-sm);
        }
        .camp-card-accent {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3px;
        }
        .camp-card-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .camp-card-title {
          font-size: 14.5px;
          font-weight: 800;
          color: hsl(var(--text-primary));
        }
        .camp-card-desc {
          margin: 0;
          font-size: 12px;
          color: hsl(var(--text-secondary));
        }
        .camp-status-pill {
          font-size: 10.5px;
          font-weight: 800;
          padding: 3px 8px;
          border-radius: 999px;
          background: rgba(59, 130, 246, 0.14);
          color: #3b82f6;
          text-transform: uppercase;
        }
        .camp-status-pill.is-done {
          background: rgba(16, 185, 129, 0.14);
          color: #10b981;
        }
        .camp-template-row {
          font-size: 12px;
          color: hsl(var(--text-muted));
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }
        .camp-template-row code {
          font-size: 11.5px;
          padding: 2px 7px;
          border-radius: 6px;
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-primary));
        }
        .camp-metrics-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 8px;
        }
        .camp-metric-box {
          padding: 8px 10px;
          border-radius: 10px;
          background: hsl(var(--bg-elevated));
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .camp-metric-box span {
          font-size: 10.5px;
          color: hsl(var(--text-muted));
          font-weight: 700;
        }
        .camp-metric-box strong {
          font-size: 15px;
          font-weight: 900;
        }
        .camp-progress-track {
          height: 6px;
          border-radius: 999px;
          background: hsl(var(--bg-elevated));
          overflow: hidden;
        }
        .camp-progress-fill {
          height: 100%;
          border-radius: 999px;
          background: linear-gradient(90deg, #2563eb, #10b981);
        }
        .camp-card-footer {
          margin-top: auto;
          padding-top: 8px;
          border-top: 1px solid hsl(var(--border-subtle));
        }
        .camp-btn-dispatch-full {
          width: 100%;
          padding: 8px 12px;
          border-radius: 10px;
          border: none;
          background: linear-gradient(135deg, #10b981, #059669);
          color: #fff;
          font-weight: 700;
          font-size: 12.5px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
        }
        .camp-confirm-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          font-size: 11.5px;
          font-weight: 700;
          flex-wrap: wrap;
        }
        .camp-btn-dispatch {
          padding: 6px 11px;
          border-radius: 8px;
          border: none;
          background: #10b981;
          color: #fff;
          font-size: 11.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .camp-rule-toggle {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 3px 9px;
          border-radius: 999px;
          border: none;
          font-size: 11px;
          font-weight: 800;
          cursor: pointer;
          background: rgba(148, 163, 184, 0.16);
          color: #64748b;
        }
        .camp-rule-toggle.is-active {
          background: rgba(16, 185, 129, 0.14);
          color: #10b981;
        }
        .camp-rule-meta {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .camp-rule-preview {
          font-size: 12px;
          color: hsl(var(--text-secondary));
          background: hsl(var(--bg-elevated));
          padding: 10px 12px;
          border-radius: 10px;
          line-height: 1.45;
        }
        .camp-empty-hero {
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
        .camp-empty-icon {
          width: 60px;
          height: 60px;
          border-radius: 18px;
          background: rgba(59, 130, 246, 0.14);
          color: #3b82f6;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .camp-empty-hero h2 {
          margin: 0;
          font-size: 18px;
          font-weight: 800;
        }
        .camp-empty-hero p {
          margin: 0;
          max-width: 520px;
          font-size: 13.5px;
          color: hsl(var(--text-secondary));
        }
        dialog.camp-modal-dialog {
          border: none;
          padding: 0;
          background: transparent;
          color: hsl(var(--text-primary));
          max-width: 100vw;
          max-height: 100dvh;
        }
        dialog.camp-modal-dialog:modal {
          overscroll-behavior: contain;
        }
        dialog.camp-modal-dialog::backdrop {
          background: rgba(15, 23, 42, 0.62);
          backdrop-filter: blur(4px);
          overflow: hidden;
          overscroll-behavior: contain;
        }
        dialog.camp-modal-dialog[open] {
          margin: auto;
          width: min(560px, calc(100vw - 24px));
          max-height: calc(100dvh - 24px);
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-default));
          border-radius: 20px;
          box-shadow: var(--shadow-xl);
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }
        .camp-modal-form {
          display: flex;
          flex-direction: column;
          max-height: calc(100dvh - 24px);
          min-height: 0;
        }
        .camp-modal-header {
          padding: 18px 20px;
          border-bottom: 1px solid hsl(var(--border-subtle));
          display: flex;
          justify-content: space-between;
          gap: 12px;
        }
        .camp-modal-title {
          margin: 0;
          font-size: 17px;
          font-weight: 800;
        }
        .camp-modal-subtitle {
          margin: 3px 0 0;
          font-size: 12.5px;
          color: hsl(var(--text-secondary));
        }
        .camp-dialog-close {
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
        .camp-modal-body {
          padding: 18px 20px;
          overflow-y: auto;
          overscroll-behavior: contain;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .camp-form-grid-2 {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 540px) {
          .camp-form-grid-2 {
            grid-template-columns: 1fr;
          }
        }
        .camp-field {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .camp-field label {
          font-size: 12px;
          font-weight: 700;
          color: hsl(var(--text-secondary));
        }
        .camp-chips-wrap {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .camp-chip-select {
          padding: 5px 10px;
          border-radius: 999px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-secondary));
          font-size: 11.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .camp-chip-select.is-selected {
          border-color: #2563eb;
          background: rgba(37, 99, 235, 0.14);
          color: #2563eb;
        }
        .camp-checkbox-row {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 12.5px;
          font-weight: 700;
        }
        .camp-modal-footer {
          padding: 14px 20px;
          border-top: 1px solid hsl(var(--border-subtle));
          display: flex;
          justify-content: flex-end;
          gap: 8px;
        }
      `}</style>
    </AtendimentoShell>
  )
}

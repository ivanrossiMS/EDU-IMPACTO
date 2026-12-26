'use client'

import React, { useState, useEffect, useCallback } from 'react'
import {
  Bot,
  ShieldCheck,
  Smartphone,
  Save,
  Copy,
  Download,
  UserX,
  Sparkles,
  BookOpen,
  Cpu,
  SlidersHorizontal,
  Database,
  RefreshCw,
} from 'lucide-react'
import Link from 'next/link'
import { apiFetch } from '@/lib/api/apiClient'
import { toast } from 'sonner'
import { AtendimentoShell } from '@/components/atendimento-ia/AtendimentoShell'
import {
  ATENDIMENTO_TONE_PRESETS,
  AtendimentoAIConfig,
  AtendimentoDepartment,
  AtendimentoIntegrationsMasked,
  DEFAULT_ATENDIMENTO_AI_CONFIG,
} from '@/lib/atendimento-ia/types'

const CONFIG_TABS = [
  {
    id: 'persona' as const,
    label: 'Personalidade & Voz',
    desc: 'Tom de fala, emojis e agrupamento',
    icon: SlidersHorizontal,
  },
  {
    id: 'training' as const,
    label: 'Diretrizes & Treinamento',
    desc: 'Regras fixas e exemplos reais',
    icon: Sparkles,
  },
  {
    id: 'guardrails' as const,
    label: 'Autonomia & Departamentos',
    desc: 'Permissões anti-alucinação e setores',
    icon: ShieldCheck,
  },
  {
    id: 'whatsapp' as const,
    label: 'WhatsApp & Coexistence',
    desc: 'Cloud API, Webhook e celular',
    icon: Smartphone,
  },
  {
    id: 'openai' as const,
    label: 'IA (Gemini / OpenAI) & Teto',
    desc: 'Provedores, modelos e orçamento',
    icon: Cpu,
  },
  {
    id: 'lgpd' as const,
    label: 'LGPD, Auditoria & Banco',
    desc: 'Exportação, anonimização e logs',
    icon: Database,
  },
]

export default function AtendimentoConfiguracoesPage() {
  const [tab, setTab] = useState<'persona' | 'training' | 'guardrails' | 'whatsapp' | 'openai' | 'lgpd'>('persona')
  const [config, setConfig] = useState<AtendimentoAIConfig>(DEFAULT_ATENDIMENTO_AI_CONFIG)
  const [integrations, setIntegrations] = useState<AtendimentoIntegrationsMasked | null>(null)
  const [departments, setDepartments] = useState<AtendimentoDepartment[]>([])
  const [auditLogs, setAuditLogs] = useState<any[]>([])
  const [schemaHealth, setSchemaHealth] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  // Inputs de segredos
  const [secretGemini, setSecretGemini] = useState('')
  const [secretOpenAi, setSecretOpenAi] = useState('')
  const [secretWaToken, setSecretWaToken] = useState('')
  const [secretWaAppSecret, setSecretWaAppSecret] = useState('')
  const [phoneNumberId, setPhoneNumberId] = useState('')
  const [wabaId, setWabaId] = useState('')
  const [businessPhoneDisplay, setBusinessPhoneDisplay] = useState('')
  const [verifyToken, setVerifyToken] = useState('')

  // Diagnósticos
  const [geminiDiag, setGeminiDiag] = useState<any>(null)
  const [openaiDiag, setOpenaiDiag] = useState<any>(null)
  const [waDiag, setWaDiag] = useState<any>(null)
  const [lgpdPhone, setLgpdPhone] = useState('')

  const appendBehaviorRule = (rule: string) => {
    const cur = String(config.behaviorGuidelines || '').trim()
    if (cur.toLowerCase().includes(rule.toLowerCase())) {
      toast.info('Essa orientação já está adicionada.')
      return
    }
    setConfig({
      ...config,
      behaviorGuidelines: cur ? `${cur}\n- ${rule}` : `- ${rule}`,
    })
    toast.success('Orientação adicionada! Clique em "Salvar Tudo" para aplicar.')
  }

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    try {
      const [cfgRes, diagRes] = await Promise.all([
        apiFetch('/api/atendimento-ia/configuracoes'),
        apiFetch('/api/atendimento-ia/diagnostico'),
      ])
      const cfgData = await cfgRes.json()
      const diagData = await diagRes.json()

      if (cfgData.config) setConfig(cfgData.config)
      if (cfgData.integrations) {
        setIntegrations(cfgData.integrations)
        setPhoneNumberId(cfgData.integrations.whatsappPhoneNumberId || '')
        setWabaId(cfgData.integrations.whatsappWabaId || '')
        setBusinessPhoneDisplay(cfgData.integrations.whatsappBusinessPhoneDisplay || '')
        setVerifyToken(cfgData.integrations.whatsappVerifyToken || '')
      }
      setDepartments(cfgData.departments || [])
      setAuditLogs(cfgData.auditLogs || [])
      setSchemaHealth(diagData.schemaHealth || null)
    } catch {
      toast.error('Erro ao carregar configurações.')
    } finally {
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadAll(false)
  }, [loadAll])

  const handleSaveConfig = async (includeSecrets = false) => {
    if (saving) return
    setSaving(true)
    try {
      const payload: any = { config }
      if (includeSecrets) {
        payload.secrets = {
          ...(secretGemini.trim() ? { geminiApiKey: secretGemini.trim() } : {}),
          ...(secretOpenAi.trim() ? { openaiApiKey: secretOpenAi.trim() } : {}),
          ...(secretWaToken.trim() ? { whatsappAccessToken: secretWaToken.trim() } : {}),
          ...(secretWaAppSecret.trim() ? { whatsappAppSecret: secretWaAppSecret.trim() } : {}),
          whatsappPhoneNumberId: phoneNumberId,
          whatsappWabaId: wabaId,
          whatsappBusinessPhoneDisplay: businessPhoneDisplay,
          whatsappVerifyToken: verifyToken,
        }
      }
      const res = await apiFetch('/api/atendimento-ia/configuracoes', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || 'Erro ao salvar.')
        return
      }
      toast.success('Configurações salvas com sucesso!')
      setSecretGemini('')
      setSecretOpenAi('')
      setSecretWaToken('')
      setSecretWaAppSecret('')
      loadAll(true)
    } finally {
      setSaving(false)
    }
  }

  const runTest = async (action: string) => {
    const res = await apiFetch('/api/atendimento-ia/diagnostico', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    })
    const data = await res.json()
    if (action === 'test_gemini') setGeminiDiag(data)
    if (action === 'test_openai') setOpenaiDiag(data)
    if (action === 'test_whatsapp') setWaDiag(data)
    if (data.ok) toast.success('Diagnóstico aprovado!')
    else toast.warning(data.error || 'Verifique os detalhes do diagnóstico.')
  }

  const handleLgpdAction = async (action: 'lgpd_export' | 'lgpd_anonymize') => {
    if (!lgpdPhone.trim()) return toast.error('Informe o telefone do titular.')
    const res = await apiFetch('/api/atendimento-ia/diagnostico', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, phone: lgpdPhone }),
    })
    const data = await res.json()
    if (!res.ok) return toast.error(data.error || 'Erro na operação LGPD.')
    if (action === 'lgpd_export') {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `lgpd_export_${lgpdPhone.replace(/\D/g, '')}.json`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('Relatório LGPD exportado!')
    } else {
      toast.success('Dados do titular anonimizados conforme LGPD!')
      loadAll(true)
    }
  }

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/atendimento-ia/webhook`
      : '/api/atendimento-ia/webhook'

  return (
    <AtendimentoShell
      title="Configurações, WhatsApp Coexistence, IA & LGPD"
      subtitle="Personalize comportamento da IA, escolha Gemini ou OpenAI, gerencie credenciais criptografadas e auditoria LGPD."
      migrationRequired={schemaHealth ? !schemaHealth.ready : false}
      onRetrySchema={() => loadAll(true)}
      actions={
        <div className="cfg-header-actions">
          <button
            type="button"
            onClick={() => loadAll(true)}
            disabled={refreshing}
            className="cfg-btn-secondary"
          >
            <RefreshCw size={14} className={refreshing ? 'cfg-spin' : ''} />
            <span className="cfg-hide-sm">Recarregar</span>
          </button>
          <button
            type="button"
            onClick={() => handleSaveConfig(true)}
            disabled={saving}
            className="cfg-btn-primary"
          >
            <Save size={14} />
            <span>{saving ? 'Salvando...' : 'Salvar Todas Configurações'}</span>
          </button>
        </div>
      }
    >
      <div className="cfg-shell">
        {/* Sidebar de Navegação de Configurações */}
        <aside className="cfg-sidebar" aria-label="Categorias de configuração">
          <div className="cfg-status-card">
            <div className="cfg-status-row">
              <span className={`cfg-dot ${config.aiEnabled ? 'is-on' : ''}`} />
              <strong>{config.aiEnabled ? 'IA 24h Ativa' : 'IA Desativada'}</strong>
            </div>
            <div className="cfg-status-sub">
              Motor:{' '}
              <strong>
                {integrations?.activeAiProvider === 'gemini'
                  ? 'Google Gemini'
                  : integrations?.activeAiProvider === 'openai'
                    ? 'OpenAI'
                    : 'Não configurado'}
              </strong>
            </div>
            <div className="cfg-status-sub">
              WhatsApp: <strong>{config.whatsappEnabled ? 'Produção Ativa' : 'Modo Teste'}</strong>
            </div>
          </div>

          <nav className="cfg-nav">
            {CONFIG_TABS.map((t) => {
              const Icon = t.icon
              const active = tab === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`cfg-nav-btn ${active ? 'is-active' : ''}`}
                >
                  <span className="cfg-nav-icon">
                    <Icon size={16} />
                  </span>
                  <div className="cfg-nav-text">
                    <strong>{t.label}</strong>
                    <span>{t.desc}</span>
                  </div>
                </button>
              )
            })}
          </nav>
        </aside>

        {/* Painel Principal */}
        <section className="cfg-panel">
          {tab === 'persona' &&
            (() => {
              const selectedTone =
                ATENDIMENTO_TONE_PRESETS.find((t) => t.id === config.tonePreset) || ATENDIMENTO_TONE_PRESETS[0]
              return (
                <div className="cfg-section-stack">
                  <header className="cfg-section-header">
                    <h2>Personalidade, Tom de Voz & Agrupamento</h2>
                    <p>Defina como a assistente acolhe as famílias e envia mensagens em ritmo natural no WhatsApp.</p>
                  </header>

                  <label className="cfg-toggle-card is-highlight">
                    <input
                      type="checkbox"
                      checked={config.aiEnabled}
                      onChange={(e) => setConfig({ ...config, aiEnabled: e.target.checked })}
                    />
                    <div>
                      <strong>Atendimento Automático 24h pela IA Habilitado</strong>
                      <span>Quando ativo, a IA responde automaticamente às mensagens recebidas fora de pausas humanas.</span>
                    </div>
                  </label>

                  <div className="cfg-grid-3">
                    <div className="cfg-field">
                      <label htmlFor="cfg-name">Nome da Assistente IA</label>
                      <input
                        id="cfg-name"
                        value={config.assistantName}
                        onChange={(e) => setConfig({ ...config, assistantName: e.target.value })}
                      />
                    </div>
                    <div className="cfg-field">
                      <label htmlFor="cfg-tone">Tom de Voz</label>
                      <select
                        id="cfg-tone"
                        value={config.tonePreset}
                        onChange={(e) => setConfig({ ...config, tonePreset: e.target.value as any })}
                      >
                        {ATENDIMENTO_TONE_PRESETS.map((tone) => (
                          <option key={tone.id} value={tone.id}>
                            {tone.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="cfg-field">
                      <label htmlFor="cfg-debounce">Agrupamento (Debounce em seg)</label>
                      <input
                        id="cfg-debounce"
                        type="number"
                        min={2}
                        max={45}
                        value={config.debounceSeconds}
                        onChange={(e) => setConfig({ ...config, debounceSeconds: Number(e.target.value) })}
                      />
                    </div>
                  </div>

                  <div className="cfg-tone-banner">
                    <div>
                      <strong style={{ color: '#2563eb' }}>{selectedTone.label}</strong>
                      <span style={{ color: 'hsl(var(--text-muted))' }}> · {selectedTone.audience}</span>
                      <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))', marginTop: 3 }}>
                        {selectedTone.description}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setConfig({
                          ...config,
                          customPersonaPrompt: selectedTone.suggestedPrompt.replace(
                            /\bLia\b/g,
                            config.assistantName || 'Lia'
                          ),
                          temperature: selectedTone.recommendedTemperature,
                        })
                        toast.success('Texto-base e naturalidade deste tom aplicados!')
                      }}
                      className="cfg-btn-secondary"
                    >
                      Aplicar Texto-Base deste Tom
                    </button>
                  </div>

                  <div className="cfg-grid-3">
                    <div className="cfg-field">
                      <label htmlFor="cfg-emoji">Nível de Emojis</label>
                      <select
                        id="cfg-emoji"
                        value={config.emojiLevel || 'moderado'}
                        onChange={(e) => setConfig({ ...config, emojiLevel: e.target.value as any })}
                      >
                        <option value="nenhum">Nenhum (0 emojis)</option>
                        <option value="moderado">Moderado (1 a 3 sutis)</option>
                        <option value="expressivo">Expressivo & Caloroso</option>
                      </select>
                    </div>
                    <div className="cfg-field">
                      <label htmlFor="cfg-bubbles">Máximo de Balões por Turno</label>
                      <input
                        id="cfg-bubbles"
                        type="number"
                        min={1}
                        max={4}
                        value={config.maxResponseParagraphs ?? 3}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            maxResponseParagraphs: Math.min(4, Math.max(1, Number(e.target.value))),
                          })
                        }
                      />
                    </div>
                    <div className="cfg-field">
                      <label htmlFor="cfg-temp">
                        Naturalidade da Fala ({Number(config.temperature ?? 0.62).toFixed(2)})
                      </label>
                      <input
                        id="cfg-temp"
                        type="range"
                        min={0.2}
                        max={0.85}
                        step={0.05}
                        value={config.temperature ?? 0.62}
                        onChange={(e) => setConfig({ ...config, temperature: Number(e.target.value) })}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'hsl(var(--text-muted))' }}>
                        <span>Mais técnico</span>
                        <span>Mais humano</span>
                      </div>
                    </div>
                  </div>

                  <div className="cfg-grid-3">
                    <label className="cfg-toggle-card">
                      <input
                        type="checkbox"
                        checked={config.qualifySeriesBeforePrices !== false}
                        onChange={(e) => setConfig({ ...config, qualifySeriesBeforePrices: e.target.checked })}
                      />
                      <div>
                        <strong>Perguntar série antes dos valores</strong>
                        <span>Pergunta série/idade antes de enviar a tabela completa.</span>
                      </div>
                    </label>
                    <label className="cfg-toggle-card">
                      <input
                        type="checkbox"
                        checked={config.humanizeStyle !== false}
                        onChange={(e) => setConfig({ ...config, humanizeStyle: e.target.checked })}
                      />
                      <div>
                        <strong>Modo Anti-Robô & WhatsApp Natural</strong>
                        <span>Acolhe antes dos números e espelha o ritmo da família.</span>
                      </div>
                    </label>
                    <label className="cfg-toggle-card">
                      <input
                        type="checkbox"
                        checked={config.humanSplitBubbles !== false}
                        onChange={(e) => setConfig({ ...config, humanSplitBubbles: e.target.checked })}
                      />
                      <div>
                        <strong>Enviar em Balões Curtos Sequenciais</strong>
                        <span>Divide respostas em 2 ou 3 mensagens curtas consecutivas.</span>
                      </div>
                    </label>
                  </div>

                  <div className="cfg-field">
                    <label htmlFor="cfg-persona">Instrução de Personalidade da Escola</label>
                    <textarea
                      id="cfg-persona"
                      rows={4}
                      value={config.customPersonaPrompt}
                      onChange={(e) => setConfig({ ...config, customPersonaPrompt: e.target.value })}
                    />
                  </div>

                  <div className="cfg-callout">
                    <span>
                      Quer definir <strong>regras obrigatórias ("o que nunca dizer/fazer")</strong> e{' '}
                      <strong>exemplos reais de conversa</strong>?
                    </span>
                    <button type="button" onClick={() => setTab('training')} className="cfg-btn-purple">
                      Abrir Diretrizes & Treinamento →
                    </button>
                  </div>

                  <label className="cfg-toggle-card">
                    <input
                      type="checkbox"
                      checked={config.transparencyEnabled}
                      onChange={(e) => setConfig({ ...config, transparencyEnabled: e.target.checked })}
                    />
                    <div>
                      <strong>Exibir aviso de transparência sobre uso de IA na primeira resposta</strong>
                    </div>
                  </label>
                  <textarea
                    rows={2}
                    value={config.transparencyNotice}
                    onChange={(e) => setConfig({ ...config, transparencyNotice: e.target.value })}
                  />
                </div>
              )
            })()}

          {tab === 'training' && (
            <div className="cfg-section-stack">
              <header className="cfg-section-header">
                <h2>Diretrizes Obrigatórias & Treinamento (Few-Shot)</h2>
                <p>Regras aplicadas em 100% das conversas, travas de privacidade em código e exemplos reais.</p>
              </header>

              <div className="cfg-grid-4">
                {[
                  { title: '1. Diretrizes Obrigatórias', desc: 'Regras fixas de comportamento lidas em 100% das conversas.', accent: '#7c3aed' },
                  { title: '2. Bloqueios de Sistema', desc: 'Travas em código antes de enviar dados para a IA.', accent: '#2563eb' },
                  { title: '3. Exemplos Reais (Few-Shot)', desc: 'Conversas reais que ensinam ritmo e abertura.', accent: '#10b981' },
                  { title: '4. Base & Mídia (Fatos)', desc: 'Uniformes, cantina, horários, fotos e PDFs.', accent: '#f59e0b' },
                ].map((card) => (
                  <div
                    key={card.title}
                    className="cfg-mini-card"
                    style={{ borderLeft: `3px solid ${card.accent}` }}
                  >
                    <strong>{card.title}</strong>
                    <span>{card.desc}</span>
                  </div>
                ))}
              </div>

              <div className="cfg-box">
                <div className="cfg-box-title">
                  <ShieldCheck size={16} color="#2563eb" />
                  <span>Privacidade Operacional de Vagas & Unidade (Garantia em Código)</span>
                </div>
                <label className="cfg-check-inline">
                  <input
                    type="checkbox"
                    checked={Boolean(config.hideVacancyNumbers)}
                    onChange={(e) => setConfig({ ...config, hideVacancyNumbers: e.target.checked })}
                  />
                  <span>Nunca mostrar número exato de vagas disponíveis nas turmas (informa apenas disponibilidade ou lista de espera)</span>
                </label>
                <label className="cfg-check-inline">
                  <input
                    type="checkbox"
                    checked={Boolean(config.hideSchoolUnitName)}
                    onChange={(e) => setConfig({ ...config, hideSchoolUnitName: e.target.checked })}
                  />
                  <span>Ocultar nome da unidade física ao consultar e responder sobre vagas</span>
                </label>
              </div>

              <div className="cfg-field">
                <label>Orientações e Regras Obrigatórias da Direção (Sempre Ativas)</label>
                <div className="cfg-chips-row">
                  {[
                    {
                      label: '+ Não citar nº de vagas nem unidade',
                      rule: 'Ao responder sobre vagas, nunca informe a quantidade numérica de vagas restantes nem o nome da unidade; diga apenas se há disponibilidade e convide para visita.',
                    },
                    {
                      label: '+ Sempre convidar para visita',
                      rule: 'Ao final de dúvidas sobre valores ou metodologia, convide com carinho a família para agendar uma visita presencial guiada.',
                    },
                    {
                      label: '+ Sem promessa de reserva sem matrícula',
                      rule: 'Nunca garanta reserva de vaga pelo WhatsApp; explique que a vaga só é assegurada após a conclusão da matrícula na Secretaria.',
                    },
                    {
                      label: '+ Bolsas especiais → Comercial',
                      rule: 'Qualquer solicitação de bolsa social, irmão extra ou negociação personalizada deve ser acolhida com educação e transferida ao Comercial.',
                    },
                    {
                      label: '+ Priorizar acolhimento Infantil',
                      rule: 'Para crianças do Villa Baby / Educação Infantil, destaque sempre o cuidado afetivo, adaptação respeitosa e segurança.',
                    },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => appendBehaviorRule(preset.rule)}
                      className="cfg-preset-chip"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={6}
                  value={config.behaviorGuidelines || ''}
                  onChange={(e) => setConfig({ ...config, behaviorGuidelines: e.target.value })}
                  placeholder="Escreva aqui suas regras diretas para a IA cumprir em todas as conversas..."
                />
              </div>

              <div className="cfg-field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <label>Treinamento por Exemplos Reais (Few-Shot Learning)</label>
                  <button
                    type="button"
                    onClick={() => {
                      const sample = `Família: "Oi, queria saber o valor do 1º ano"\nEscola: "Oi! Tudo bem? 💙 Que fase linda essa transição para o 1º ano!\n\nVocê prefere o turno da manhã, intermediário ou integral? Já te passo os valores certinhos e o que está incluso 😊"`
                      setConfig({
                        ...config,
                        writingExamples: config.writingExamples?.trim()
                          ? `${config.writingExamples.trim()}\n\n${sample}`
                          : sample,
                      })
                      toast.success('Modelo Few-Shot inserido!')
                    }}
                    className="cfg-btn-secondary"
                  >
                    + Inserir Modelo de Exemplo Real
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={config.writingExamples || ''}
                  onChange={(e) => setConfig({ ...config, writingExamples: e.target.value })}
                  placeholder="Cole aqui 2 ou 3 conversas reais (Família / Escola) que você considera perfeitas..."
                />
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <Link href="/atendimento-ia/simulador" className="cfg-btn-secondary">
                  <Bot size={14} />
                  <span>Testar Diretrizes no Simulador IA</span>
                </Link>
                <Link href="/atendimento-ia/conhecimento" className="cfg-btn-secondary">
                  <BookOpen size={14} />
                  <span>Ir para Base de Conhecimento</span>
                </Link>
              </div>
            </div>
          )}

          {tab === 'guardrails' && (
            <div className="cfg-section-stack">
              <header className="cfg-section-header">
                <h2>Permissões de Consulta, LGPD & Departamentos</h2>
                <p>Controle exatamente o que a IA pode consultar, emitir ou alterar automaticamente.</p>
              </header>

              <div className="cfg-grid-2">
                {[
                  { key: 'strictZeroHallucination', label: 'Modo Alucinação Zero (proíbe inventar preços, regras ou datas fora do sistema/base)' },
                  { key: 'blockUnauthorizedDiscounts', label: 'Bloquear descontos não autorizados (apenas campanhas/convênios oficiais)' },
                  { key: 'allowConsultTuition', label: 'Consultar tabela oficial de mensalidades e campanhas' },
                  { key: 'allowConsultVacancies', label: 'Consultar disponibilidade de vagas por turma (sem expor nomes)' },
                  { key: 'allowScheduleVisits', label: 'Agendar visitas guiadas automaticamente no calendário' },
                  { key: 'allowSendMediaKit', label: 'Enviar fotos, vídeos e PDFs do Kit de Mídia Institucional' },
                  { key: 'allowIssueIrpf', label: 'Emitir e enviar Declaração de IRPF em PDF identificando por telefone ou CPF' },
                  { key: 'irpfRequirePhoneMatch', label: 'LGPD IRPF: exigir correspondência com telefone do Responsável Financeiro' },
                  { key: 'allowSendPaymentLinks', label: 'Enviar 2ª via / link oficial de pagamento (Isaac)' },
                  { key: 'paymentRequirePhoneMatch', label: 'LGPD Boletos: exigir correspondência com telefone do Responsável Financeiro' },
                  { key: 'allowFamilyContactUpdate', label: 'Permitir que pais atualizem e-mail/celular de acesso no app' },
                  { key: 'allowAddStudentGuardian', label: 'Permitir que responsáveis identificados cadastrem novos responsáveis (tipo Outro) vinculados ao aluno' },
                  { key: 'allowConsultAttendance', label: 'Consultar frequência, presença no colégio e entrada/saída (somente responsável identificado)' },
                  { key: 'allowConsultSairSozinho', label: 'Consultar se o aluno pode sair sozinho (somente responsável identificado)' },
                  { key: 'contactRequirePhoneMatch', label: 'LGPD Cadastro: exigir exclusivamente telefone cadastrado' },
                  { key: 'autoPauseOnPhoneEcho', label: 'Coexistence: pausar IA automaticamente ao responder pelo celular' },
                  { key: 'autoPauseOnHumanSystem', label: 'Pausar IA automaticamente ao responder pelo sistema' },
                ].map((item) => (
                  <label key={item.key} className="cfg-toggle-card">
                    <input
                      type="checkbox"
                      checked={Boolean((config as any)[item.key])}
                      onChange={(e) => setConfig({ ...config, [item.key]: e.target.checked })}
                    />
                    <span style={{ fontSize: 12.5, fontWeight: 600 }}>{item.label}</span>
                  </label>
                ))}
              </div>

              <div className="cfg-section-stack" style={{ marginTop: 6 }}>
                <strong style={{ fontSize: 14 }}>Departamentos Cadastrados ({departments.length})</strong>
                <div className="cfg-grid-3">
                  {departments.map((d) => (
                    <div key={d.id} className="cfg-mini-card" style={{ borderLeft: `3px solid ${d.color}` }}>
                      <strong style={{ color: d.color }}>{d.name}</strong>
                      <span>{d.description}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'whatsapp' && (
            <div className="cfg-section-stack">
              <header className="cfg-section-header">
                <h2>WhatsApp Cloud API & Modo Coexistence</h2>
                <p>Configure seu Webhook na Meta e conecte o número oficial sem perder o uso no celular.</p>
              </header>

              <div className="cfg-webhook-box">
                <strong>URL do Webhook Oficial (Meta Cloud API & Coexistence)</strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                  <code>{webhookUrl}</code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(webhookUrl)
                      toast.success('URL copiada!')
                    }}
                    className="cfg-btn-emerald"
                  >
                    <Copy size={12} />
                    <span>Copiar URL</span>
                  </button>
                </div>
                <div style={{ marginTop: 6, fontSize: 12, color: 'hsl(var(--text-secondary))' }}>
                  Campos recomendados: <code>messages</code>, <code>smb_message_echoes</code>, <code>history</code> e{' '}
                  <code>smb_app_state_sync</code>.
                </div>
              </div>

              <label className="cfg-toggle-card is-highlight">
                <input
                  type="checkbox"
                  checked={config.whatsappEnabled}
                  onChange={(e) => setConfig({ ...config, whatsappEnabled: e.target.checked })}
                />
                <div>
                  <strong>Ativar envio real em produção pela WhatsApp Cloud API</strong>
                  <span>Deixe desmarcado durante testes internos no Simulador.</span>
                </div>
              </label>

              <div className="cfg-grid-2">
                <div className="cfg-field">
                  <label htmlFor="wa-phone-id">Phone Number ID</label>
                  <input
                    id="wa-phone-id"
                    value={phoneNumberId}
                    onChange={(e) => setPhoneNumberId(e.target.value)}
                    placeholder="Ex: 123456789012345"
                  />
                </div>
                <div className="cfg-field">
                  <label htmlFor="wa-waba-id">WABA ID (WhatsApp Business Account)</label>
                  <input
                    id="wa-waba-id"
                    value={wabaId}
                    onChange={(e) => setWabaId(e.target.value)}
                    placeholder="Ex: 987654321098765"
                  />
                </div>
                <div className="cfg-field">
                  <label htmlFor="wa-verify">Verify Token do Webhook</label>
                  <input
                    id="wa-verify"
                    value={verifyToken}
                    onChange={(e) => setVerifyToken(e.target.value)}
                  />
                </div>
                <div className="cfg-field">
                  <label htmlFor="wa-token">
                    Access Token Permanente (
                    {integrations?.whatsappTokenConfigured ? `Atual: ${integrations.whatsappTokenMasked}` : 'Não configurado'})
                  </label>
                  <input
                    id="wa-token"
                    type="password"
                    name="aia_wa_token"
                    autoComplete="new-password"
                    value={secretWaToken}
                    onChange={(e) => setSecretWaToken(e.target.value)}
                    placeholder="Cole novo token para atualizar (criptografado)"
                  />
                </div>
                <div className="cfg-field">
                  <label htmlFor="wa-secret">
                    App Secret Meta ({integrations?.whatsappAppSecretConfigured ? 'Configurado ✓' : 'Opcional recomendado'})
                  </label>
                  <input
                    id="wa-secret"
                    type="password"
                    name="aia_wa_secret"
                    autoComplete="new-password"
                    value={secretWaAppSecret}
                    onChange={(e) => setSecretWaAppSecret(e.target.value)}
                    placeholder="Para validar X-Hub-Signature-256"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => runTest('test_whatsapp')} className="cfg-btn-secondary">
                  Testar Conexão & Coexistence
                </button>
                <button type="button" onClick={() => runTest('sync_coexistence_history')} className="cfg-btn-secondary">
                  Sincronizar Histórico (Coexistence)
                </button>
                <button type="button" onClick={() => runTest('sync_coexistence_contacts')} className="cfg-btn-secondary">
                  Sincronizar Contatos (Coexistence)
                </button>
              </div>

              {waDiag && <pre className="cfg-pre">{JSON.stringify(waDiag, null, 2)}</pre>}
            </div>
          )}

          {tab === 'openai' && (
            <div className="cfg-section-stack">
              <header className="cfg-section-header">
                <h2>Provedores de IA (Google Gemini & OpenAI) & Orçamento</h2>
                <p>Escolha o provedor preferencial, os modelos de chat/visão/embeddings e o teto de consumo mensal.</p>
              </header>

              <div className="cfg-tone-banner">
                <div>
                  <strong>Provedor de IA em Operação: </strong>
                  {integrations?.activeAiProvider === 'gemini'
                    ? `Google Gemini (${config.geminiModel || 'gemini-helium'})`
                    : integrations?.activeAiProvider === 'openai'
                      ? `OpenAI (${config.openaiModel || 'gpt-4.1-mini'})`
                      : 'Nenhum provedor configurado (Simulador roda em Prévia Local)'}
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <label htmlFor="cfg-provider" style={{ fontSize: 12, fontWeight: 700 }}>
                    Provedor Preferencial:
                  </label>
                  <select
                    id="cfg-provider"
                    value={config.aiProvider || 'auto'}
                    onChange={(e) => setConfig({ ...config, aiProvider: e.target.value as any })}
                    className="cfg-select-auto"
                  >
                    <option value="auto">Automático</option>
                    <option value="gemini">Google Gemini (Prioritário)</option>
                    <option value="openai">OpenAI GPT (Prioritário)</option>
                  </select>
                </div>
              </div>

              {/* Bloco Google Gemini */}
              <div className="cfg-box">
                <div className="cfg-box-head">
                  <strong>Google Gemini API (Recomendado)</strong>
                  <span className={`cfg-status-chip ${integrations?.geminiKeyConfigured ? 'is-ok' : ''}`}>
                    {integrations?.geminiKeyConfigured
                      ? `Ativa: ${integrations.geminiKeyMasked} (${integrations.geminiKeySource === 'env' ? '.env' : 'DB'})`
                      : 'Não configurada'}
                  </span>
                </div>

                <div className="cfg-field">
                  <label htmlFor="cfg-gemini-key">Chave API Gemini</label>
                  <input
                    id="cfg-gemini-key"
                    type="password"
                    name="aia_gemini_api_key"
                    autoComplete="new-password"
                    data-lpignore="true"
                    value={secretGemini}
                    onChange={(e) => setSecretGemini(e.target.value)}
                    placeholder="AIza... (opcional se GEMINI_API_KEY já estiver no .env)"
                  />
                </div>

                <div className="cfg-grid-3">
                  <div className="cfg-field">
                    <label htmlFor="cfg-gemini-model">Modelo Principal Gemini</label>
                    <input
                      id="cfg-gemini-model"
                      list="gemini-chat-models"
                      value={config.geminiModel || 'gemini-helium'}
                      onChange={(e) => setConfig({ ...config, geminiModel: e.target.value })}
                    />
                    <datalist id="gemini-chat-models">
                      <option value="gemini-helium">gemini-helium (Padrão rápido)</option>
                      <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Econômico)</option>
                      <option value="gemini-4-hydrogen">gemini-4-hydrogen (Equilibrado)</option>
                      <option value="gemini-4-neon">gemini-4-neon (Alta capacidade)</option>
                      <option value="gemini-3.8-flash">gemini-3.8-flash</option>
                    </datalist>
                  </div>
                  <div className="cfg-field">
                    <label htmlFor="cfg-gemini-vision">Modelo de Visão Gemini</label>
                    <input
                      id="cfg-gemini-vision"
                      value={config.geminiVisionModel || 'gemini-helium'}
                      onChange={(e) => setConfig({ ...config, geminiVisionModel: e.target.value })}
                    />
                  </div>
                  <div className="cfg-field">
                    <label htmlFor="cfg-gemini-emb">Embeddings Gemini</label>
                    <input
                      id="cfg-gemini-emb"
                      value={config.geminiEmbeddingModel || 'gemini-embedding-001'}
                      onChange={(e) => setConfig({ ...config, geminiEmbeddingModel: e.target.value })}
                    />
                  </div>
                </div>

                <div>
                  <button type="button" onClick={() => runTest('test_gemini')} className="cfg-btn-secondary">
                    Testar Chave & Modelos Gemini
                  </button>
                  {geminiDiag && <pre className="cfg-pre">{JSON.stringify(geminiDiag, null, 2)}</pre>}
                </div>
              </div>

              {/* Bloco OpenAI */}
              <div className="cfg-box">
                <div className="cfg-box-head">
                  <strong>OpenAI API (Opcional / Alternativa)</strong>
                  <span className={`cfg-status-chip ${integrations?.openaiKeyConfigured ? 'is-ok' : ''}`}>
                    {integrations?.openaiKeyConfigured
                      ? `Configurada: ${integrations.openaiKeyMasked} (${integrations.openaiKeySource})`
                      : 'Não configurada'}
                  </span>
                </div>

                <div className="cfg-field">
                  <label htmlFor="cfg-openai-key">Chave API OpenAI</label>
                  <input
                    id="cfg-openai-key"
                    type="password"
                    name="aia_openai_api_key"
                    autoComplete="new-password"
                    data-lpignore="true"
                    value={secretOpenAi}
                    onChange={(e) => setSecretOpenAi(e.target.value)}
                    placeholder="sk-proj-..."
                  />
                </div>

                <div className="cfg-grid-2">
                  <div className="cfg-field">
                    <label htmlFor="cfg-openai-model">Modelo Conversacional OpenAI</label>
                    <input
                      id="cfg-openai-model"
                      value={config.openaiModel}
                      onChange={(e) => setConfig({ ...config, openaiModel: e.target.value })}
                    />
                  </div>
                  <div className="cfg-field">
                    <label htmlFor="cfg-openai-whisper">Modelo de Transcrição OpenAI</label>
                    <input
                      id="cfg-openai-whisper"
                      value={config.openaiTranscribeModel}
                      onChange={(e) => setConfig({ ...config, openaiTranscribeModel: e.target.value })}
                    />
                  </div>
                </div>

                <div>
                  <button type="button" onClick={() => runTest('test_openai')} className="cfg-btn-secondary">
                    Testar Chave & Modelos OpenAI
                  </button>
                  {openaiDiag && <pre className="cfg-pre">{JSON.stringify(openaiDiag, null, 2)}</pre>}
                </div>
              </div>

              <div className="cfg-grid-2">
                <div className="cfg-field">
                  <label htmlFor="cfg-budget">Teto Mensal (USD)</label>
                  <input
                    id="cfg-budget"
                    type="number"
                    step="1"
                    value={config.monthlyBudgetUsd}
                    onChange={(e) => setConfig({ ...config, monthlyBudgetUsd: Number(e.target.value) })}
                  />
                </div>
                <div className="cfg-field">
                  <label htmlFor="cfg-rate">Cotação Dólar (BRL)</label>
                  <input
                    id="cfg-rate"
                    type="number"
                    step="0.05"
                    value={config.usdToBrlRate}
                    onChange={(e) => setConfig({ ...config, usdToBrlRate: Number(e.target.value) })}
                  />
                </div>
              </div>
            </div>
          )}

          {tab === 'lgpd' && (
            <div className="cfg-section-stack">
              <header className="cfg-section-header">
                <h2>LGPD, Saúde do Banco & Trilha de Auditoria</h2>
                <p>Exporte ou anonimize dados de titulares e acompanhe o histórico de auditoria.</p>
              </header>

              <div className="cfg-grid-2">
                <div className="cfg-box">
                  <strong>Direitos do Titular (LGPD)</strong>
                  <input
                    value={lgpdPhone}
                    onChange={(e) => setLgpdPhone(e.target.value)}
                    placeholder="Telefone com DDD do titular..."
                  />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" onClick={() => handleLgpdAction('lgpd_export')} className="cfg-btn-primary" style={{ flex: 1 }}>
                      <Download size={13} />
                      <span>Exportar JSON</span>
                    </button>
                    <button type="button" onClick={() => handleLgpdAction('lgpd_anonymize')} className="cfg-btn-danger" style={{ flex: 1 }}>
                      <UserX size={13} />
                      <span>Anonimizar</span>
                    </button>
                  </div>
                </div>

                <div className="cfg-box">
                  <strong>Saúde do Banco de Dados</strong>
                  <div style={{ fontSize: 13, fontWeight: 700, color: schemaHealth?.ready ? '#10b981' : '#f59e0b' }}>
                    {schemaHealth?.ready
                      ? '✓ Todas as 14 tabelas do Atendimento IA estão criadas e operacionais.'
                      : `⚠ Faltam ${schemaHealth?.missingTables?.length || 14} tabela(s) — aplique a migração SQL.`}
                  </div>
                </div>
              </div>

              <div className="cfg-section-stack">
                <strong style={{ fontSize: 14 }}>Trilha de Auditoria Recente ({auditLogs.length})</strong>
                <div className="cfg-audit-list">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="cfg-audit-row">
                      <div>
                        <strong>[{log.actor_type}] {log.actor_name}</strong> · {log.summary}
                      </div>
                      <span style={{ color: 'hsl(var(--text-muted))', flexShrink: 0 }}>
                        {new Date(log.created_at).toLocaleString('pt-BR')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      <style jsx global>{`
        .cfg-header-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .cfg-btn-primary {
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
        .cfg-btn-secondary {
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
          text-decoration: none;
          cursor: pointer;
          white-space: nowrap;
        }
        .cfg-btn-purple {
          padding: 7px 13px;
          border-radius: 9px;
          border: none;
          background: #7c3aed;
          color: #fff;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .cfg-btn-emerald {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 5px 10px;
          border-radius: 8px;
          border: none;
          background: #10b981;
          color: #fff;
          font-size: 11.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .cfg-btn-danger {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          padding: 8px 12px;
          border-radius: 9px;
          border: none;
          background: #ef4444;
          color: #fff;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }
        .cfg-spin {
          animation: cfgSpin 0.8s linear infinite;
        }
        @keyframes cfgSpin {
          to {
            transform: rotate(360deg);
          }
        }
        .cfg-shell {
          display: grid;
          grid-template-columns: 265px minmax(0, 1fr);
          gap: 14px;
          align-items: start;
          width: 100%;
          min-width: 0;
        }
        @media (max-width: 1020px) {
          .cfg-shell {
            grid-template-columns: 1fr;
          }
          .cfg-hide-sm {
            display: none;
          }
        }
        .cfg-sidebar {
          display: flex;
          flex-direction: column;
          gap: 10px;
          position: sticky;
          top: 16px;
        }
        @media (max-width: 1020px) {
          .cfg-sidebar {
            position: static;
          }
        }
        .cfg-status-card {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 14px;
          display: flex;
          flex-direction: column;
          gap: 5px;
          box-shadow: var(--shadow-sm);
        }
        .cfg-status-row {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 13.5px;
        }
        .cfg-dot {
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: #94a3b8;
        }
        .cfg-dot.is-on {
          background: #10b981;
          box-shadow: 0 0 8px rgba(16, 185, 129, 0.6);
        }
        .cfg-status-sub {
          font-size: 12px;
          color: hsl(var(--text-secondary));
        }
        .cfg-nav {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        @media (max-width: 1020px) {
          .cfg-nav {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
          }
        }
        .cfg-nav-btn {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 12px;
          border-radius: 13px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-surface));
          color: hsl(var(--text-primary));
          text-align: left;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .cfg-nav-btn:hover {
          border-color: hsl(var(--border-default));
        }
        .cfg-nav-btn.is-active {
          border-color: rgba(59, 130, 246, 0.55);
          background: linear-gradient(135deg, rgba(37, 99, 235, 0.12), rgba(124, 58, 237, 0.1));
        }
        .cfg-nav-icon {
          width: 32px;
          height: 32px;
          border-radius: 9px;
          background: hsl(var(--bg-elevated));
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: #3b82f6;
          flex-shrink: 0;
        }
        .cfg-nav-btn.is-active .cfg-nav-icon {
          background: linear-gradient(135deg, #2563eb, #7c3aed);
          color: #fff;
        }
        .cfg-nav-text {
          display: flex;
          flex-direction: column;
          min-width: 0;
        }
        .cfg-nav-text strong {
          font-size: 12.5px;
          font-weight: 800;
        }
        .cfg-nav-text span {
          font-size: 11px;
          color: hsl(var(--text-muted));
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .cfg-panel {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 18px;
          padding: 20px;
          box-shadow: var(--shadow-sm);
          min-width: 0;
        }
        .cfg-section-stack {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .cfg-section-header h2 {
          margin: 0;
          font-size: 17px;
          font-weight: 800;
        }
        .cfg-section-header p {
          margin: 3px 0 0;
          font-size: 13px;
          color: hsl(var(--text-secondary));
        }
        .cfg-grid-2 {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
        .cfg-grid-3 {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }
        .cfg-grid-4 {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 1120px) {
          .cfg-grid-4 {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .cfg-grid-3 {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 640px) {
          .cfg-grid-2,
          .cfg-grid-3,
          .cfg-grid-4 {
            grid-template-columns: 1fr;
          }
        }
        .cfg-field {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .cfg-field label {
          font-size: 12px;
          font-weight: 700;
          color: hsl(var(--text-secondary));
        }
        .cfg-toggle-card {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          padding: 11px 13px;
          border-radius: 12px;
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-subtle));
          font-size: 12.5px;
          cursor: pointer;
        }
        .cfg-toggle-card.is-highlight {
          background: rgba(37, 99, 235, 0.08);
          border-color: rgba(37, 99, 235, 0.25);
        }
        .cfg-toggle-card input {
          margin-top: 2px;
        }
        .cfg-toggle-card div {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .cfg-toggle-card div span {
          font-size: 11.5px;
          color: hsl(var(--text-muted));
        }
        .cfg-tone-banner,
        .cfg-callout {
          padding: 12px 14px;
          border-radius: 12px;
          background: rgba(59, 130, 246, 0.08);
          border: 1px solid rgba(59, 130, 246, 0.25);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
          font-size: 12.5px;
        }
        .cfg-mini-card {
          padding: 12px;
          border-radius: 12px;
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-subtle));
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .cfg-mini-card strong {
          font-size: 12.5px;
          font-weight: 800;
        }
        .cfg-mini-card span {
          font-size: 11.5px;
          color: hsl(var(--text-secondary));
          line-height: 1.4;
        }
        .cfg-box {
          padding: 14px;
          border-radius: 14px;
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-subtle));
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .cfg-box-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
          font-size: 14px;
        }
        .cfg-box-title {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          font-size: 13.5px;
          font-weight: 800;
        }
        .cfg-check-inline {
          display: flex;
          align-items: center;
          gap: 9px;
          font-size: 12.5px;
          font-weight: 600;
        }
        .cfg-chips-row {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-bottom: 4px;
        }
        .cfg-preset-chip {
          padding: 5px 10px;
          border-radius: 999px;
          border: 1px solid rgba(124, 58, 237, 0.35);
          background: rgba(124, 58, 237, 0.08);
          color: hsl(var(--text-primary));
          font-size: 11.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .cfg-webhook-box {
          padding: 14px;
          border-radius: 12px;
          background: rgba(16, 185, 129, 0.08);
          border: 1px solid rgba(16, 185, 129, 0.28);
          font-size: 12.5px;
        }
        .cfg-webhook-box code {
          padding: 4px 8px;
          border-radius: 6px;
          background: hsl(var(--bg-surface));
          word-break: break-all;
        }
        .cfg-status-chip {
          font-size: 11px;
          font-weight: 700;
          padding: 3px 9px;
          border-radius: 999px;
          background: rgba(148, 163, 184, 0.16);
          color: hsl(var(--text-muted));
        }
        .cfg-status-chip.is-ok {
          background: rgba(16, 185, 129, 0.14);
          color: #10b981;
        }
        .cfg-select-auto {
          width: auto !important;
        }
        .cfg-pre {
          margin: 8px 0 0;
          padding: 12px;
          border-radius: 10px;
          background: hsl(var(--bg-surface));
          font-size: 11.5px;
          overflow-x: auto;
          max-width: 100%;
        }
        .cfg-audit-list {
          max-height: 320px;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .cfg-audit-row {
          padding: 9px 12px;
          border-radius: 10px;
          background: hsl(var(--bg-elevated));
          font-size: 12px;
          display: flex;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }
      `}</style>
    </AtendimentoShell>
  )
}

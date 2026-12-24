'use client'

import React, { useState, useEffect, useCallback } from 'react'
import {
  Bot,
  ShieldCheck,
  Smartphone,
  Key,
  Users,
  Save,
  CheckCircle2,
  AlertCircle,
  Copy,
  RefreshCw,
  Download,
  UserX,
  Activity,
  History,
  Sparkles,
  BookOpen,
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

export default function AtendimentoConfiguracoesPage() {
  const [tab, setTab] = useState<'persona' | 'training' | 'guardrails' | 'whatsapp' | 'openai' | 'lgpd'>('persona')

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
    toast.success('Orientação adicionada! Clique em "Salvar Todas Configurações" para aplicar.')
  }
  const [config, setConfig] = useState<AtendimentoAIConfig>(DEFAULT_ATENDIMENTO_AI_CONFIG)
  const [integrations, setIntegrations] = useState<AtendimentoIntegrationsMasked | null>(null)
  const [departments, setDepartments] = useState<AtendimentoDepartment[]>([])
  const [auditLogs, setAuditLogs] = useState<any[]>([])
  const [schemaHealth, setSchemaHealth] = useState<any>(null)
  const [saving, setSaving] = useState(false)

  // Inputs de segredos (preenchidos apenas quando o administrador quiser atualizar)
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

  const loadAll = useCallback(async () => {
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
    }
  }, [])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const handleSaveConfig = async (includeSecrets = false) => {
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
      loadAll()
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
      loadAll()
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
      onRetrySchema={loadAll}
      actions={
        <button
          type="button"
          onClick={() => handleSaveConfig(true)}
          disabled={saving}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 16px',
            borderRadius: 10,
            border: 'none',
            background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
            color: '#fff',
            fontWeight: 700,
            fontSize: 12.5,
            cursor: 'pointer',
          }}
        >
          <Save size={14} /> {saving ? 'Salvando...' : 'Salvar Todas Configurações'}
        </button>
      }
    >
      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        {[
          { id: 'persona', label: 'Personalidade & Agrupamento' },
          { id: 'training', label: 'Diretrizes & Treinamento' },
          { id: 'guardrails', label: 'Autonomia & Departamentos' },
          { id: 'whatsapp', label: 'WhatsApp Cloud & Coexistence' },
          { id: 'openai', label: 'IA (Gemini / OpenAI) & Orçamento' },
          { id: 'lgpd', label: 'LGPD, Auditoria & Banco' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            style={{
              padding: '8px 14px',
              borderRadius: 10,
              border: '1px solid hsl(var(--border-subtle))',
              background: tab === t.id ? '#2563eb' : 'hsl(var(--bg-surface))',
              color: tab === t.id ? '#fff' : 'hsl(var(--text-primary))',
              fontWeight: 700,
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ background: 'hsl(var(--bg-surface))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 16, padding: 20 }}>
        {tab === 'persona' && (() => {
          const selectedTone =
            ATENDIMENTO_TONE_PRESETS.find((t) => t.id === config.tonePreset) || ATENDIMENTO_TONE_PRESETS[0]
          return (
            <div style={{ display: 'grid', gap: 16, maxWidth: 880 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 14 }}>
                <input type="checkbox" checked={config.aiEnabled} onChange={(e) => setConfig({ ...config, aiEnabled: e.target.checked })} />
                Atendimento Automático 24h pela IA Habilitado
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Nome da Assistente IA
                  <input value={config.assistantName} onChange={(e) => setConfig({ ...config, assistantName: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Tom de Voz
                  <select value={config.tonePreset} onChange={(e) => setConfig({ ...config, tonePreset: e.target.value as any })} style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }}>
                    {ATENDIMENTO_TONE_PRESETS.map((tone) => (
                      <option key={tone.id} value={tone.id}>
                        {tone.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Agrupamento de Mensagens (Debounce em seg)
                  <input type="number" min={2} max={45} value={config.debounceSeconds} onChange={(e) => setConfig({ ...config, debounceSeconds: Number(e.target.value) })} style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
                </label>
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: 'rgba(59,130,246,0.08)',
                  border: '1px solid rgba(59,130,246,0.25)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ fontSize: 12.5, lineHeight: 1.45 }}>
                  <strong style={{ color: '#60a5fa' }}>{selectedTone.label}</strong>
                  <span style={{ color: 'hsl(var(--text-muted))' }}> · Indicado para: {selectedTone.audience}</span>
                  <div style={{ color: 'hsl(var(--text-secondary))', marginTop: 3 }}>{selectedTone.description}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setConfig({
                      ...config,
                      customPersonaPrompt: selectedTone.suggestedPrompt.replace(/\bLia\b/g, config.assistantName || 'Lia'),
                      temperature: selectedTone.recommendedTemperature,
                    })
                    toast.success('Texto-base e naturalidade deste tom aplicados!')
                  }}
                  style={{
                    padding: '7px 12px',
                    borderRadius: 9,
                    border: '1px solid rgba(59,130,246,0.35)',
                    background: 'hsl(var(--bg-surface))',
                    color: '#60a5fa',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  Aplicar Texto-Base deste Tom
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Nível de Emojis
                  <select value={config.emojiLevel || 'moderado'} onChange={(e) => setConfig({ ...config, emojiLevel: e.target.value as any })} style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }}>
                    <option value="nenhum">Nenhum (0 emojis)</option>
                    <option value="moderado">Moderado (1 a 3 sutis)</option>
                    <option value="expressivo">Expressivo & Caloroso</option>
                  </select>
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Máximo de Balões/Parágrafos por Turno
                  <input type="number" min={1} max={4} value={config.maxResponseParagraphs ?? 3} onChange={(e) => setConfig({ ...config, maxResponseParagraphs: Math.min(4, Math.max(1, Number(e.target.value))) })} style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Naturalidade da Fala ({Number(config.temperature ?? 0.62).toFixed(2)})
                  <input type="range" min={0.2} max={0.85} step={0.05} value={config.temperature ?? 0.62} onChange={(e) => setConfig({ ...config, temperature: Number(e.target.value) })} style={{ width: '100%', marginTop: 12 }} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'hsl(var(--text-muted))', fontWeight: 600 }}>
                    <span>Mais técnico</span>
                    <span>Mais humano & variado</span>
                  </div>
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9, padding: '10px 12px', borderRadius: 10, background: 'hsl(var(--bg-elevated))', fontSize: 12.5, fontWeight: 600 }}>
                  <input type="checkbox" checked={config.qualifySeriesBeforePrices !== false} onChange={(e) => setConfig({ ...config, qualifySeriesBeforePrices: e.target.checked })} style={{ marginTop: 2 }} />
                  <span>
                    <strong>Perguntar série antes dos valores:</strong> se a família não disser a série/idade, a IA pergunta primeiro antes de enviar a tabela completa.
                  </span>
                </label>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9, padding: '10px 12px', borderRadius: 10, background: 'hsl(var(--bg-elevated))', fontSize: 12.5, fontWeight: 600 }}>
                  <input type="checkbox" checked={config.humanizeStyle !== false} onChange={(e) => setConfig({ ...config, humanizeStyle: e.target.checked })} style={{ marginTop: 2 }} />
                  <span>
                    <strong>Modo Anti-Robô & WhatsApp Natural:</strong> acolhe a emoção antes dos números, espelha o ritmo da família e organiza preços em blocos limpos.
                  </span>
                </label>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9, padding: '10px 12px', borderRadius: 10, background: 'hsl(var(--bg-elevated))', fontSize: 12.5, fontWeight: 600 }}>
                  <input type="checkbox" checked={config.humanSplitBubbles !== false} onChange={(e) => setConfig({ ...config, humanSplitBubbles: e.target.checked })} style={{ marginTop: 2 }} />
                  <span>
                    <strong>Enviar em Balões Curtos Sequenciais:</strong> divide respostas em 2 ou 3 mensagens curtas consecutivas, como uma pessoa digitando.
                  </span>
                </label>
              </div>

              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Instrução de Personalidade da Escola (quem é a assistente e o jeito de acolher)
                <textarea rows={4} value={config.customPersonaPrompt} onChange={(e) => setConfig({ ...config, customPersonaPrompt: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>

              <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(124,58,237,0.08)', border: '1px solid rgba(124,58,237,0.25)', fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span>
                  Quer definir <strong>regras obrigatórias ("o que nunca dizer/fazer")</strong> e <strong>exemplos reais de conversa</strong>?
                </span>
                <button
                  type="button"
                  onClick={() => setTab('training')}
                  style={{ padding: '6px 12px', borderRadius: 8, border: 'none', background: '#7c3aed', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
                >
                  Abrir Diretrizes & Treinamento →
                </button>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700 }}>
                <input type="checkbox" checked={config.transparencyEnabled} onChange={(e) => setConfig({ ...config, transparencyEnabled: e.target.checked })} />
                Exibir aviso de transparência sobre uso de IA na primeira resposta
              </label>
              <textarea rows={2} value={config.transparencyNotice} onChange={(e) => setConfig({ ...config, transparencyNotice: e.target.value })} style={{ width: '100%', padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
            </div>
          )
        })()}

        {tab === 'training' && (
          <div style={{ display: 'grid', gap: 18, maxWidth: 920 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
              {[
                {
                  title: '1. Diretrizes Obrigatórias',
                  desc: 'Regras fixas de comportamento lidas em 100% das conversas (ex.: o que nunca falar, como agir em objeções).',
                  accent: '#7c3aed',
                },
                {
                  title: '2. Bloqueios de Sistema',
                  desc: 'Travas aplicadas em código antes de enviar dados para a IA (ex.: ocultar nº de vagas e unidade).',
                  accent: '#2563eb',
                },
                {
                  title: '3. Exemplos Reais (Few-Shot)',
                  desc: 'Conversas reais do seu WhatsApp que ensinam o ritmo, abertura, emojis e fechamento exatos da escola.',
                  accent: '#10b981',
                },
                {
                  title: '4. Base & Mídia (Fatos)',
                  desc: 'Informações consultáveis: uniformes, cantina, horários, documentos, fotos e PDFs.',
                  accent: '#f59e0b',
                },
              ].map((card) => (
                <div
                  key={card.title}
                  style={{
                    padding: '11px 13px',
                    borderRadius: 12,
                    background: 'hsl(var(--bg-elevated))',
                    border: `1px solid ${card.accent}40`,
                    borderLeft: `4px solid ${card.accent}`,
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: 12.5, color: 'hsl(var(--text-primary))' }}>{card.title}</div>
                  <div style={{ fontSize: 11.5, color: 'hsl(var(--text-secondary))', marginTop: 4, lineHeight: 1.4 }}>{card.desc}</div>
                </div>
              ))}
            </div>

            <div style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
              <div style={{ fontWeight: 800, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 7 }}>
                <ShieldCheck size={16} color="#2563eb" /> Privacidade Operacional de Vagas & Unidade (Garantia em Código)
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={Boolean(config.hideVacancyNumbers)}
                  onChange={(e) => setConfig({ ...config, hideVacancyNumbers: e.target.checked })}
                />
                Nunca mostrar número exato de vagas disponíveis nas turmas (informa apenas se há disponibilidade ou lista de espera)
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={Boolean(config.hideSchoolUnitName)}
                  onChange={(e) => setConfig({ ...config, hideSchoolUnitName: e.target.checked })}
                />
                Ocultar nome da unidade física ao consultar e responder sobre vagas
              </label>
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <label style={{ fontWeight: 800, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={15} color="#7c3aed" /> Orientações e Regras Obrigatórias da Direção (Sempre Ativas)
                </label>
                <span style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))' }}>
                  Clique nos atalhos abaixo para inserir regras prontas:
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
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
                    label: '+ Priorizar acolhimento na Educação Infantil',
                    rule: 'Para crianças do Villa Baby / Educação Infantil, destaque sempre o cuidado afetivo, adaptação respeitosa e segurança.',
                  },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => appendBehaviorRule(preset.rule)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 999,
                      border: '1px solid rgba(124,58,237,0.35)',
                      background: 'rgba(124,58,237,0.08)',
                      color: 'hsl(var(--text-primary))',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <textarea
                rows={7}
                value={config.behaviorGuidelines || ''}
                onChange={(e) => setConfig({ ...config, behaviorGuidelines: e.target.value })}
                placeholder={`Escreva aqui suas regras diretas para a IA cumprir em todas as conversas.\nExemplo:\n- Nunca informar a quantidade exata de vagas nem o nome da unidade.\n- Sempre perguntar primeiro a série/idade da criança antes de passar valores.\n- Quando mencionarem transferência de outra escola, acolher e oferecer visita guiada.`}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid hsl(var(--border-subtle))',
                  background: 'hsl(var(--bg-elevated))',
                  color: 'hsl(var(--text-primary))',
                  fontSize: 13,
                  lineHeight: 1.5,
                }}
              />
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <label style={{ fontWeight: 800, fontSize: 13.5 }}>
                  Treinamento por Exemplos Reais (Few-Shot Learning — como a equipe responde de verdade)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const sample = `Família: "Oi, queria saber o valor do 1º ano"\nEscola: "Oi! Tudo bem? 💙 Que fase linda essa transição para o 1º ano!\n\nVocê prefere o turno da manhã, intermediário ou integral? Já te passo os valores certinhos e o que está incluso 😊"\n\nFamília: "Tem vaga?"\nEscola: "Temos disponibilidade sim! Como o atendimento é personalizado, posso já reservar um horário bem gostoso para vocês virem conhecer o colégio de perto?"`
                    setConfig({
                      ...config,
                      writingExamples: config.writingExamples?.trim()
                        ? `${config.writingExamples.trim()}\n\n${sample}`
                        : sample,
                    })
                    toast.success('Modelo Few-Shot inserido! Adapte para o jeito do seu atendimento.')
                  }}
                  style={{
                    padding: '5px 11px',
                    borderRadius: 8,
                    border: '1px solid rgba(16,185,129,0.4)',
                    background: 'rgba(16,185,129,0.1)',
                    color: '#10b981',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  + Inserir Modelo de Exemplo Real
                </button>
              </div>
              <textarea
                rows={6}
                value={config.writingExamples || ''}
                onChange={(e) => setConfig({ ...config, writingExamples: e.target.value })}
                placeholder={`Cole aqui 2 ou 3 conversas reais (Família / Escola) que você considera perfeitas.\nA IA aprende automaticamente o jeito de cumprimentar, ritmo de parágrafos e forma de encerrar.`}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid hsl(var(--border-subtle))',
                  background: 'hsl(var(--bg-elevated))',
                  color: 'hsl(var(--text-primary))',
                  fontSize: 13,
                  lineHeight: 1.5,
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 4 }}>
              <Link
                href="/atendimento-ia/simulador"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 14px',
                  borderRadius: 10,
                  border: '1px solid hsl(var(--border-subtle))',
                  background: 'hsl(var(--bg-elevated))',
                  color: 'hsl(var(--text-primary))',
                  fontWeight: 700,
                  fontSize: 12.5,
                  textDecoration: 'none',
                }}
              >
                <Bot size={14} /> Testar Diretrizes no Simulador IA
              </Link>
              <Link
                href="/atendimento-ia/conhecimento"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 14px',
                  borderRadius: 10,
                  border: '1px solid hsl(var(--border-subtle))',
                  background: 'hsl(var(--bg-elevated))',
                  color: 'hsl(var(--text-primary))',
                  fontWeight: 700,
                  fontSize: 12.5,
                  textDecoration: 'none',
                }}
              >
                <BookOpen size={14} /> Ir para Base de Conhecimento (Fatos & Arquivos)
              </Link>
            </div>
          </div>
        )}

        {tab === 'guardrails' && (
          <div style={{ display: 'grid', gap: 14, maxWidth: 820 }}>
            <div style={{ fontWeight: 800, fontSize: 14 }}>Permissões de Consulta & Proteção Anti-Alucinação</div>
            {[
              { key: 'strictZeroHallucination', label: 'Modo Alucinação Zero (proíbe inventar preços, regras ou datas fora do sistema/base)' },
              { key: 'blockUnauthorizedDiscounts', label: 'Bloquear descontos não autorizados (permite apenas campanhas/convênios oficiais)' },
              { key: 'allowConsultTuition', label: 'Consultar tabela oficial de mensalidades e campanhas (Matrículas > Valores)' },
              { key: 'allowConsultVacancies', label: 'Consultar disponibilidade de vagas por turma (sem expor nomes de alunos)' },
              { key: 'allowScheduleVisits', label: 'Agendar visitas guiadas automaticamente no calendário' },
              { key: 'allowSendMediaKit', label: 'Enviar fotos, vídeos e PDFs do Kit de Mídia Institucional' },
              { key: 'allowIssueIrpf', label: 'Emitir e enviar Declaração de IRPF em PDF (um arquivo por aluno) identificando pelo telefone ou CPF' },
              { key: 'irpfRequirePhoneMatch', label: 'LGPD IRPF: exigir no WhatsApp correspondência com telefone do Responsável Financeiro cadastrado' },
              { key: 'allowSendPaymentLinks', label: 'Enviar 2ª via / link oficial de pagamento (Isaac) identificando pelo telefone ou CPF' },
              { key: 'paymentRequirePhoneMatch', label: 'LGPD Boletos: exigir no WhatsApp correspondência com telefone do Responsável Financeiro cadastrado' },
              { key: 'allowFamilyContactUpdate', label: 'Permitir que pais atualizem e-mail/celular de acesso no app (direto pelo telefone cadastrado ou nome + nascimento do aluno xx/xx/xxxx)' },
              { key: 'contactRequirePhoneMatch', label: 'LGPD Cadastro: exigir exclusivamente telefone cadastrado (se desmarcado, outro número valida via nome do responsável + nascimento do aluno xx/xx/xxxx)' },
              { key: 'autoPauseOnPhoneEcho', label: 'Coexistence: pausar IA automaticamente quando funcionário responder pelo celular' },
              { key: 'autoPauseOnHumanSystem', label: 'Pausar IA automaticamente quando colaborador responder pelo sistema' },
            ].map((item) => (
              <label key={item.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, background: 'hsl(var(--bg-elevated))', fontSize: 13, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={Boolean((config as any)[item.key])}
                  onChange={(e) => setConfig({ ...config, [item.key]: e.target.checked })}
                />
                {item.label}
              </label>
            ))}

            <div style={{ fontWeight: 800, fontSize: 14, marginTop: 8 }}>Departamentos Cadastrados</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
              {departments.map((d) => (
                <div key={d.id} style={{ padding: 12, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
                  <div style={{ fontWeight: 800, color: d.color }}>{d.name}</div>
                  <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))', marginTop: 4 }}>{d.description}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'whatsapp' && (
          <div style={{ display: 'grid', gap: 16, maxWidth: 860 }}>
            <div style={{ padding: 14, borderRadius: 12, background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.3)', fontSize: 12.5 }}>
              <strong>URL do Webhook Oficial (Meta Cloud API & Coexistence):</strong>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                <code style={{ padding: '4px 8px', borderRadius: 6, background: 'hsl(var(--bg-surface))' }}>{webhookUrl}</code>
                <button
                  type="button"
                  onClick={() => { navigator.clipboard.writeText(webhookUrl); toast.success('URL copiada!') }}
                  style={{ padding: '4px 10px', borderRadius: 7, border: 'none', background: '#10b981', color: '#fff', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  <Copy size={12} /> Copiar URL
                </button>
              </div>
              <div style={{ marginTop: 6, color: 'hsl(var(--text-secondary))' }}>
                Campos recomendados no Webhook Meta: <code>messages</code>, <code>smb_message_echoes</code>, <code>history</code> e <code>smb_app_state_sync</code>.
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 14 }}>
              <input type="checkbox" checked={config.whatsappEnabled} onChange={(e) => setConfig({ ...config, whatsappEnabled: e.target.checked })} />
              Ativar envio real em produção pela WhatsApp Cloud API (deixe desmarcado durante testes)
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Phone Number ID
                <input value={phoneNumberId} onChange={(e) => setPhoneNumberId(e.target.value)} placeholder="Ex: 123456789012345" style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                WABA ID (WhatsApp Business Account)
                <input value={wabaId} onChange={(e) => setWabaId(e.target.value)} placeholder="Ex: 987654321098765" style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Verify Token do Webhook
                <input value={verifyToken} onChange={(e) => setVerifyToken(e.target.value)} style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Access Token Permanente ({integrations?.whatsappTokenConfigured ? `Atual: ${integrations.whatsappTokenMasked}` : 'Não configurado'})
                <input type="password" name="aia_wa_token" autoComplete="new-password" value={secretWaToken} onChange={(e) => setSecretWaToken(e.target.value)} placeholder="Cole novo token para atualizar (criptografado)" style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                App Secret Meta ({integrations?.whatsappAppSecretConfigured ? 'Configurado ✓' : 'Opcional recomendado'})
                <input type="password" name="aia_wa_secret" autoComplete="new-password" value={secretWaAppSecret} onChange={(e) => setSecretWaAppSecret(e.target.value)} placeholder="Para validar X-Hub-Signature-256" style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => runTest('test_whatsapp')} style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
                Testar Conexão & Coexistence
              </button>
              <button type="button" onClick={() => runTest('sync_coexistence_history')} style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid rgba(59,130,246,0.35)', background: 'rgba(59,130,246,0.1)', color: '#60a5fa', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
                Sincronizar Histórico (Coexistence)
              </button>
              <button type="button" onClick={() => runTest('sync_coexistence_contacts')} style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid rgba(139,92,246,0.35)', background: 'rgba(139,92,246,0.1)', color: '#a78bfa', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
                Sincronizar Contatos (Coexistence)
              </button>
            </div>

            {waDiag && (
              <pre style={{ padding: 12, borderRadius: 10, background: 'hsl(var(--bg-elevated))', fontSize: 12, overflowX: 'auto' }}>
                {JSON.stringify(waDiag, null, 2)}
              </pre>
            )}
          </div>
        )}

        {tab === 'openai' && (
          <div style={{ display: 'grid', gap: 18, maxWidth: 860 }}>
            <div
              style={{
                padding: 14,
                borderRadius: 12,
                background:
                  integrations?.activeAiProvider && integrations.activeAiProvider !== 'none'
                    ? 'rgba(16,185,129,0.1)'
                    : 'rgba(245,158,11,0.1)',
                border:
                  integrations?.activeAiProvider && integrations.activeAiProvider !== 'none'
                    ? '1px solid rgba(16,185,129,0.3)'
                    : '1px solid rgba(245,158,11,0.3)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 10,
                fontSize: 13,
              }}
            >
              <div>
                <strong>Provedor de IA em Operação: </strong>
                {integrations?.activeAiProvider === 'gemini'
                  ? `Google Gemini (${config.geminiModel || 'gemini-helium'})`
                  : integrations?.activeAiProvider === 'openai'
                    ? `OpenAI (${config.openaiModel || 'gpt-4.1-mini'})`
                    : 'Nenhum provedor configurado (Simulador roda em Prévia Local)'}
              </div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                Provedor Preferencial:
                <select
                  value={config.aiProvider || 'auto'}
                  onChange={(e) => setConfig({ ...config, aiProvider: e.target.value as any })}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: '1px solid hsl(var(--border-subtle))',
                    background: 'hsl(var(--bg-surface))',
                    color: 'hsl(var(--text-primary))',
                    fontWeight: 700,
                  }}
                >
                  <option value="auto">Automático (usa Gemini ou OpenAI ativo)</option>
                  <option value="gemini">Google Gemini (Prioritário)</option>
                  <option value="openai">OpenAI GPT (Prioritário)</option>
                </select>
              </label>
            </div>

            {/* Bloco Google Gemini */}
            <div style={{ padding: 16, borderRadius: 14, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))', display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 14.5 }}>Google Gemini API (Recomendado — já integrado no sistema)</strong>
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: '3px 9px',
                    borderRadius: 999,
                    background: integrations?.geminiKeyConfigured ? 'rgba(16,185,129,0.16)' : 'rgba(148,163,184,0.18)',
                    color: integrations?.geminiKeyConfigured ? '#10b981' : 'hsl(var(--text-muted))',
                  }}
                >
                  {integrations?.geminiKeyConfigured
                    ? `Ativa: ${integrations.geminiKeyMasked} (${integrations.geminiKeySource === 'env' ? '.env do servidor' : 'cofre DB'})`
                    : 'Não configurada'}
                </span>
              </div>

              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Chave API Gemini (deixe em branco para manter a chave do .env ou já salva)
                <input
                  type="password"
                  name="aia_gemini_api_key"
                  autoComplete="new-password"
                  data-lpignore="true"
                  value={secretGemini}
                  onChange={(e) => setSecretGemini(e.target.value)}
                  placeholder="AIza... (opcional se GEMINI_API_KEY já estiver no .env)"
                  style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-surface))', color: 'hsl(var(--text-primary))' }}
                />
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Modelo Principal Gemini (Chat, Áudio & Ferramentas)
                  <input
                    list="gemini-chat-models"
                    value={config.geminiModel || 'gemini-helium'}
                    onChange={(e) => setConfig({ ...config, geminiModel: e.target.value })}
                    style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-surface))', color: 'hsl(var(--text-primary))' }}
                  />
                  <datalist id="gemini-chat-models">
                    <option value="gemini-helium">gemini-helium (Padrão rápido e humanizado)</option>
                    <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Ultra econômico)</option>
                    <option value="gemini-4-hydrogen">gemini-4-hydrogen (Equilibrado)</option>
                    <option value="gemini-4-neon">gemini-4-neon (Alta capacidade)</option>
                    <option value="gemini-3.8-flash">gemini-3.8-flash</option>
                  </datalist>
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Modelo de Visão Gemini (Fotos & Comprovantes)
                  <input
                    value={config.geminiVisionModel || 'gemini-helium'}
                    onChange={(e) => setConfig({ ...config, geminiVisionModel: e.target.value })}
                    style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-surface))', color: 'hsl(var(--text-primary))' }}
                  />
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Modelo de Embeddings Gemini (Busca Semântica)
                  <input
                    value={config.geminiEmbeddingModel || 'gemini-embedding-001'}
                    onChange={(e) => setConfig({ ...config, geminiEmbeddingModel: e.target.value })}
                    style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-surface))', color: 'hsl(var(--text-primary))' }}
                  />
                </label>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => runTest('test_gemini')}
                  style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid rgba(59,130,246,0.35)', background: 'rgba(59,130,246,0.12)', color: '#60a5fa', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
                >
                  Testar Chave & Modelos Gemini
                </button>
                {geminiDiag && (
                  <pre style={{ marginTop: 10, padding: 12, borderRadius: 10, background: 'hsl(var(--bg-surface))', fontSize: 12, overflowX: 'auto' }}>
                    {JSON.stringify(geminiDiag, null, 2)}
                  </pre>
                )}
              </div>
            </div>

            {/* Bloco OpenAI */}
            <div style={{ padding: 16, borderRadius: 14, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))', display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 14.5 }}>OpenAI API (Opcional / Alternativa)</strong>
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: '3px 9px',
                    borderRadius: 999,
                    background: integrations?.openaiKeyConfigured ? 'rgba(16,185,129,0.16)' : 'rgba(148,163,184,0.18)',
                    color: integrations?.openaiKeyConfigured ? '#10b981' : 'hsl(var(--text-muted))',
                  }}
                >
                  {integrations?.openaiKeyConfigured
                    ? `Configurada: ${integrations.openaiKeyMasked} (${integrations.openaiKeySource})`
                    : 'Não configurada'}
                </span>
              </div>

              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Chave API OpenAI
                <input
                  type="password"
                  name="aia_openai_api_key"
                  autoComplete="new-password"
                  data-lpignore="true"
                  value={secretOpenAi}
                  onChange={(e) => setSecretOpenAi(e.target.value)}
                  placeholder="sk-proj-..."
                  style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-surface))', color: 'hsl(var(--text-primary))' }}
                />
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Modelo Conversacional OpenAI
                  <input value={config.openaiModel} onChange={(e) => setConfig({ ...config, openaiModel: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-surface))', color: 'hsl(var(--text-primary))' }} />
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Modelo de Transcrição OpenAI
                  <input value={config.openaiTranscribeModel} onChange={(e) => setConfig({ ...config, openaiTranscribeModel: e.target.value })} style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-surface))', color: 'hsl(var(--text-primary))' }} />
                </label>
              </div>

              <div>
                <button type="button" onClick={() => runTest('test_openai')} style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-surface))', color: 'hsl(var(--text-primary))', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
                  Testar Chave & Modelos OpenAI
                </button>
                {openaiDiag && (
                  <pre style={{ marginTop: 10, padding: 12, borderRadius: 10, background: 'hsl(var(--bg-surface))', fontSize: 12, overflowX: 'auto' }}>
                    {JSON.stringify(openaiDiag, null, 2)}
                  </pre>
                )}
              </div>
            </div>

            {/* Orçamento */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Teto Mensal (USD)
                <input type="number" step="1" value={config.monthlyBudgetUsd} onChange={(e) => setConfig({ ...config, monthlyBudgetUsd: Number(e.target.value) })} style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Cotação Dólar (BRL)
                <input type="number" step="0.05" value={config.usdToBrlRate} onChange={(e) => setConfig({ ...config, usdToBrlRate: Number(e.target.value) })} style={{ width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }} />
              </label>
            </div>
          </div>
        )}

        {tab === 'lgpd' && (
          <div style={{ display: 'grid', gap: 18 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
              <div style={{ padding: 14, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))', display: 'grid', gap: 10 }}>
                <strong style={{ fontSize: 13.5 }}>Direitos do Titular (LGPD)</strong>
                <input
                  value={lgpdPhone}
                  onChange={(e) => setLgpdPhone(e.target.value)}
                  placeholder="Telefone com DDD do titular..."
                  style={{ padding: '8px 10px', borderRadius: 9, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-surface))', color: 'hsl(var(--text-primary))' }}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => handleLgpdAction('lgpd_export')} style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                    <Download size={13} /> Exportar JSON
                  </button>
                  <button type="button" onClick={() => handleLgpdAction('lgpd_anonymize')} style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: 'none', background: '#ef4444', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                    <UserX size={13} /> Anonimizar
                  </button>
                </div>
              </div>

              <div style={{ padding: 14, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
                <strong style={{ fontSize: 13.5 }}>Saúde do Banco de Dados</strong>
                <div style={{ marginTop: 8, fontSize: 12.5, color: schemaHealth?.ready ? '#10b981' : '#f59e0b', fontWeight: 700 }}>
                  {schemaHealth?.ready
                    ? '✓ Todas as 14 tabelas do Atendimento IA estão criadas e operacionais.'
                    : `⚠ Faltam ${schemaHealth?.missingTables?.length || 14} tabela(s) — aplique a migração SQL.`}
                </div>
              </div>
            </div>

            <div>
              <strong style={{ fontSize: 14 }}>Trilha de Auditoria Recente ({auditLogs.length})</strong>
              <div style={{ marginTop: 8, maxHeight: 300, overflowY: 'auto', display: 'grid', gap: 6 }}>
                {auditLogs.map((log) => (
                  <div key={log.id} style={{ padding: '8px 12px', borderRadius: 9, background: 'hsl(var(--bg-elevated))', fontSize: 12, display: 'flex', justifyContent: 'space-between', gap: 10 }}>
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
      </div>
    </AtendimentoShell>
  )
}

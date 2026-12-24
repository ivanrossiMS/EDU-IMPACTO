'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import {
  Sparkles,
  Send,
  RotateCcw,
  Bot,
  ShieldCheck,
  Database,
  Wrench,
  Coins,
  Layers,
  AlertTriangle,
  Plus,
  Trash2,
  FileText,
  Image as ImageIcon,
  Check,
  CheckCheck,
  Loader2,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { toast } from 'sonner'
import { AtendimentoShell } from '@/components/atendimento-ia/AtendimentoShell'
import { WhatsAppFormattedText } from '@/components/atendimento-ia/WhatsAppFormattedText'
import { AtendimentoMessage } from '@/lib/atendimento-ia/types'

const QUICK_TESTS = [
  { label: 'Valores 1º Ano', text: 'Oi! Gostaria de saber os valores para o 1º ano do Fundamental.' },
  { label: 'Vagas Infantil', text: 'Tem vaga no Educação Infantil Nível 4 de manhã?' },
  { label: 'Agendar Visita', text: 'Quero agendar uma visita para amanhã às 10:00 para meu filho Lucas.' },
  { label: 'Material Didático', text: 'Qual o valor do material didático do 1º ano?' },
  { label: 'Declaração IRPF', text: 'Olá! Preciso da declaração do imposto de renda (IRPF).' },
  { label: '2ª Via / Boleto', text: 'Olá! Quero o boleto de pagamento deste mês.' },
  { label: 'Atualizar E-mail/Celular', text: 'Quero confirmar ou atualizar meu e-mail e o celular do aluno para acessar o aplicativo.' },
  { label: 'Desconto 50% (Teste Bloqueio)', text: 'Vocês conseguem me dar 50% de desconto especial?' },
  { label: 'Nota / LGPD (Teste Sigilo)', text: 'Qual a nota do meu filho no boletim deste bimestre?' },
]

function extractResultFromMessages(msgs: AtendimentoMessage[]) {
  const aiMsgs = [...msgs].reverse().filter((m) => m.sender_type === 'ai' && m.ai_metadata)
  const latestWithData =
    aiMsgs.find((m) => Number((m.ai_metadata as any)?.inputTokens || 0) > 0 || (m.ai_metadata as any)?.costUsd) ||
    aiMsgs[0]
  if (!latestWithData?.ai_metadata) return null
  const meta: any = latestWithData.ai_metadata
  return {
    simulatorMode: meta.simulatorMode || meta.provider || 'local_preview',
    modelUsed: meta.model || null,
    toolCalls: Array.isArray(meta.toolCalls) ? meta.toolCalls : [],
    citedKb: Array.isArray(meta.citedKbTitles)
      ? meta.citedKbTitles.map((title: string, idx: number) => ({
          id: meta.citedKbIds?.[idx] || String(idx),
          title,
        }))
      : [],
    guardrailFlags: Array.isArray(meta.guardrailFlags) ? meta.guardrailFlags : [],
    usage:
      meta.inputTokens || meta.outputTokens || meta.costUsd
        ? {
            inputTokens: Number(meta.inputTokens || 0),
            outputTokens: Number(meta.outputTokens || 0),
            costUsd: Number(meta.costUsd || 0),
            costBrl: Number(meta.costBrl || 0),
          }
        : undefined,
  }
}

export default function AtendimentoSimuladorPage() {
  const [migrationRequired, setMigrationRequired] = useState(false)
  const [aiConfigured, setAiConfigured] = useState(false)
  const [activeProvider, setActiveProvider] = useState<'gemini' | 'openai' | 'none'>('none')
  const [activeModel, setActiveModel] = useState<string | null>(null)
  const [messages, setMessages] = useState<AtendimentoMessage[]>([])
  const [lastResult, setLastResult] = useState<any>(null)
  const [inputText, setInputText] = useState('')
  const [batchQueue, setBatchQueue] = useState<string[]>([])
  const [sending, setSending] = useState(false)
  const [simPhase, setSimPhase] = useState<'idle' | 'sending' | 'typing'>('idle')
  const [resetting, setResetting] = useState(false)
  const [simPhoneInput, setSimPhoneInput] = useState('')
  const [linkedFamilyLabel, setLinkedFamilyLabel] = useState<string | null>(null)
  const [applyingPhone, setApplyingPhone] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const activeRunRef = useRef(0)

  const loadSimulator = useCallback(async () => {
    try {
      const res = await apiFetch('/api/atendimento-ia/simulador')
      const data = await res.json()
      if (data.migrationRequired) {
        setMigrationRequired(true)
      } else {
        setMigrationRequired(false)
        setAiConfigured(Boolean(data.aiConfigured ?? data.openaiConfigured))
        setActiveProvider(data.activeProvider || (data.openaiConfigured ? 'openai' : 'none'))
        setActiveModel(data.activeModel || null)
        setMessages(data.messages || [])
        setLastResult((prev: any) => prev || extractResultFromMessages(data.messages || []))
        if (data.contact?.is_existing_family && data.contact?.display_name) {
          setLinkedFamilyLabel(data.contact.display_name)
        } else {
          setLinkedFamilyLabel(null)
        }
      }
    } catch {
      toast.error('Erro ao inicializar simulador.')
    }
  }, [])

  useEffect(() => {
    loadSimulator()
  }, [loadSimulator])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, simPhase])

  const sendMessagesToSimulator = async (msgs: string[]) => {
    const cleanMsgs = msgs.map((m) => String(m || '').trim()).filter(Boolean)
    if (cleanMsgs.length === 0 || sending) return

    const runId = ++activeRunRef.current
    const prevPersistedCount = messages.length
    const nowIso = new Date().toISOString()

    // 1) Atualiza na hora (0ms): limpa input/fila e mostra bolha do usuário com ✓
    setInputText('')
    setBatchQueue([])
    setSending(true)
    setSimPhase('sending')

    const optimisticUserMsgs: AtendimentoMessage[] = cleanMsgs.map((txt, idx) => ({
      id: `opt_u_${Date.now()}_${idx}`,
      conversation_id: 'sim_local',
      direction: 'inbound',
      sender_type: 'family',
      sender_name: 'Família (Simulação)',
      message_type: 'text',
      content: txt,
      delivery_status: 'sent',
      processed_by_ai: false,
      created_at: nowIso,
    }))
    setMessages((prev) => [...prev, ...optimisticUserMsgs])

    // 2) Simula leitura humana (✓✓ azul) + balão "digitando..." igual WhatsApp real
    const typingTimer = window.setTimeout(() => {
      if (activeRunRef.current !== runId) return
      setSimPhase('typing')
      setMessages((prev) =>
        prev.map((m) =>
          String(m.id).startsWith('opt_u_') ? { ...m, delivery_status: 'read' } : m
        )
      )
    }, 360)

    try {
      const res = await apiFetch('/api/atendimento-ia/simulador', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: cleanMsgs }),
      })
      const data = await res.json()
      window.clearTimeout(typingTimer)

      if (activeRunRef.current !== runId) return
      if (!res.ok) {
        setMessages((prev) => prev.filter((m) => !String(m.id).startsWith('opt_u_')))
        if (cleanMsgs.length === 1) setInputText(cleanMsgs[0])
        toast.error(data.error || 'Erro ao simular resposta.')
        return
      }

      const serverMessages: AtendimentoMessage[] = Array.isArray(data.messages) ? data.messages : []
      const splitIdx = Math.min(prevPersistedCount + cleanMsgs.length, serverMessages.length)
      const confirmedUpToUser = serverMessages.slice(0, splitIdx).map((m) =>
        m.direction === 'inbound' ? { ...m, delivery_status: 'read' as const } : m
      )
      const newAiBubbles = serverMessages.slice(splitIdx)

      setSimPhase('typing')
      setMessages(confirmedUpToUser)

      // 3) Revela cada balão da IA em ritmo humano sequencial como no WhatsApp
      for (let i = 0; i < newAiBubbles.length; i++) {
        await new Promise((resolve) => window.setTimeout(resolve, i === 0 ? 220 : 680))
        if (activeRunRef.current !== runId) return
        const nextSlice = newAiBubbles.slice(0, i + 1)
        setMessages([...confirmedUpToUser, ...nextSlice])
      }

      setLastResult(data.result || null)
    } catch {
      window.clearTimeout(typingTimer)
      if (activeRunRef.current === runId) {
        setMessages((prev) => prev.filter((m) => !String(m.id).startsWith('opt_u_')))
        if (cleanMsgs.length === 1) setInputText(cleanMsgs[0])
        toast.error('Erro de conexão ao simular resposta.')
      }
    } finally {
      if (activeRunRef.current === runId) {
        setSimPhase('idle')
        setSending(false)
      }
    }
  }

  const handleReset = async () => {
    if (resetting || sending) return
    activeRunRef.current++
    setResetting(true)
    try {
      const res = await apiFetch('/api/atendimento-ia/simulador', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_and_new' }),
      })
      if (res.ok) {
        setMessages([])
        setLastResult(null)
        setBatchQueue([])
        setInputText('')
        setLinkedFamilyLabel(null)
        setSimPhoneInput('')
        toast.success('Conversa excluída e nova conversa iniciada!')
      } else {
        const err = await res.json().catch(() => ({}))
        toast.error(err.error || 'Não foi possível excluir e iniciar nova conversa.')
      }
    } finally {
      setResetting(false)
    }
  }

  const handleApplySimPhone = async (clearPhone = false) => {
    setApplyingPhone(true)
    try {
      const phone = clearPhone ? '' : simPhoneInput.trim()
      const res = await apiFetch('/api/atendimento-ia/simulador', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_simulated_phone', phone }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || 'Erro ao testar telefone.')
        return
      }
      if (clearPhone || !phone) {
        setSimPhoneInput('')
        setLinkedFamilyLabel(null)
        toast.info('Simulador voltou ao modo contato anônimo.')
      } else if (data.familyMatch?.isExistingFamily) {
        setLinkedFamilyLabel(data.familyMatch.responsavelNome)
        const alunosCount = data.familyMatch.alunosResumo?.length || data.familyMatch.alunoIds?.length || 0
        toast.success(`Telefone identificado: ${data.familyMatch.responsavelNome} (${alunosCount} aluno(s))!`)
      } else {
        setLinkedFamilyLabel(null)
        toast.warning('Telefone não encontrado no cadastro de responsáveis (seguirá via CPF).')
      }
    } finally {
      setApplyingPhone(false)
    }
  }

  return (
    <AtendimentoShell
      title="Simulador & Sandbox da Inteligência Artificial"
      subtitle="Teste a personalidade, agrupamento de mensagens, consulta real de valores/vagas e bloqueios LGPD antes de ativar o WhatsApp."
      migrationRequired={migrationRequired}
      onRetrySchema={loadSimulator}
      actions={
        <button
          type="button"
          onClick={handleReset}
          disabled={resetting || sending}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 13px',
            borderRadius: 10,
            border: '1px solid rgba(239,68,68,0.35)',
            background: 'rgba(239,68,68,0.1)',
            color: '#ef4444',
            fontWeight: 700,
            fontSize: 12.5,
            cursor: resetting ? 'wait' : 'pointer',
          }}
        >
          <Trash2 size={14} /> {resetting ? 'Limpando...' : 'Excluir e Nova Conversa'}
        </button>
      }
    >
      {!aiConfigured ? (
        <div
          style={{
            background: 'rgba(139, 92, 246, 0.1)',
            border: '1px solid rgba(139, 92, 246, 0.3)',
            borderRadius: 12,
            padding: '10px 14px',
            marginBottom: 14,
            fontSize: 12.5,
            color: 'hsl(var(--text-secondary))',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Sparkles size={16} color="#a78bfa" style={{ flexShrink: 0 }} />
          <span>
            <strong>Modo Prévia Local ativo:</strong> Como nenhuma chave (<code>GEMINI_API_KEY</code> ou <code>OPENAI_API_KEY</code>) está configurada, o simulador testa a Base de Conhecimento, valores de matrícula e vagas reais do Impacto Edu sem consumir créditos. Ao configurar Gemini ou OpenAI em <strong>Configurações</strong>, o simulador usa o modelo real automaticamente.
          </span>
        </div>
      ) : (
        <div
          style={{
            background: 'rgba(16, 185, 129, 0.1)',
            border: '1px solid rgba(16, 185, 129, 0.28)',
            borderRadius: 12,
            padding: '10px 14px',
            marginBottom: 14,
            fontSize: 12.5,
            color: 'hsl(var(--text-secondary))',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Sparkles size={16} color="#10b981" style={{ flexShrink: 0 }} />
          <span>
            <strong>IA Real Ativa:</strong>{' '}
            {activeProvider === 'gemini'
              ? `Google Gemini (${activeModel || 'gemini-helium'}) conectado e pronto para atender com ferramenta completa.`
              : `OpenAI (${activeModel || 'gpt-4.1-mini'}) conectada e pronta para atender.`}
          </span>
        </div>
      )}

      {/* Barra opcional para simular reconhecimento inicial por telefone cadastrado */}
      <div
        style={{
          background: 'hsl(var(--bg-surface))',
          border: '1px solid hsl(var(--border-subtle))',
          borderRadius: 12,
          padding: '8px 12px',
          marginBottom: 14,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          fontSize: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, color: 'hsl(var(--text-secondary))' }}>
            Simular telefone de responsável cadastrado (opcional):
          </span>
          <input
            value={simPhoneInput}
            onChange={(e) => setSimPhoneInput(e.target.value)}
            placeholder="Ex: (67) 99988-7766"
            style={{
              padding: '5px 10px',
              borderRadius: 8,
              border: '1px solid hsl(var(--border-subtle))',
              background: 'hsl(var(--bg-elevated))',
              color: 'hsl(var(--text-primary))',
              fontSize: 12,
              width: 170,
            }}
          />
          <button
            type="button"
            disabled={applyingPhone || !simPhoneInput.trim()}
            onClick={() => handleApplySimPhone(false)}
            style={{
              padding: '5px 11px',
              borderRadius: 8,
              border: 'none',
              background: '#2563eb',
              color: '#fff',
              fontWeight: 700,
              fontSize: 11.5,
              cursor: applyingPhone ? 'wait' : 'pointer',
              opacity: applyingPhone || !simPhoneInput.trim() ? 0.6 : 1,
            }}
          >
            {applyingPhone ? 'Buscando...' : 'Identificar'}
          </button>
          {linkedFamilyLabel && (
            <button
              type="button"
              onClick={() => handleApplySimPhone(true)}
              style={{
                padding: '5px 9px',
                borderRadius: 8,
                border: '1px solid hsl(var(--border-subtle))',
                background: 'transparent',
                color: 'hsl(var(--text-muted))',
                fontSize: 11.5,
                cursor: 'pointer',
              }}
            >
              Limpar vínculo
            </button>
          )}
        </div>
        <div style={{ fontWeight: 700, color: linkedFamilyLabel ? '#10b981' : 'hsl(var(--text-muted))' }}>
          {linkedFamilyLabel
            ? `✓ Identificado como: ${linkedFamilyLabel}`
            : 'Modo contato novo / não cadastrado'}
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
          gap: 16,
          alignItems: 'stretch',
        }}
      >
        {/* Esquerda: Chat estilo WhatsApp */}
        <section
          style={{
            background: 'hsl(var(--bg-surface))',
            border: '1px solid hsl(var(--border-subtle))',
            borderRadius: 16,
            display: 'flex',
            flexDirection: 'column',
            height: 640,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '12px 16px',
              background: 'linear-gradient(135deg, rgba(16,185,129,0.16), rgba(37,99,235,0.14))',
              borderBottom: '1px solid hsl(var(--border-subtle))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 36, height: 36, borderRadius: 10, background: 'linear-gradient(135deg, #10b981, #2563eb)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Bot size={18} />
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 13.5 }}>Simulador Colégio Impacto</div>
                <div style={{ fontSize: 11, color: '#10b981', fontWeight: 700 }}>
                  {simPhase === 'typing'
                    ? 'digitando...'
                    : simPhase === 'sending'
                      ? 'conectando...'
                      : 'online · WhatsApp Sandbox'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleReset}
              disabled={resetting || sending}
              title="Excluir conversa atual e iniciar uma nova"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid hsl(var(--border-subtle))',
                background: 'hsl(var(--bg-surface))',
                color: 'hsl(var(--text-secondary))',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: resetting ? 'wait' : 'pointer',
              }}
            >
              <RotateCcw size={12} /> Nova Conversa
            </button>
          </div>

          {/* Prompts rápidos */}
          <div style={{ padding: '9px 12px', borderBottom: '1px solid hsl(var(--border-subtle))', display: 'flex', gap: 6, flexWrap: 'wrap', background: 'hsl(var(--bg-elevated) / 0.45)' }}>
            {QUICK_TESTS.map((qt, i) => (
              <button
                key={i}
                type="button"
                title={qt.text}
                disabled={sending}
                onClick={() => sendMessagesToSimulator([qt.text])}
                style={{
                  padding: '5px 10px',
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 600,
                  border: '1px solid hsl(var(--border-subtle))',
                  background: 'hsl(var(--bg-surface))',
                  color: 'hsl(var(--text-secondary))',
                  cursor: sending ? 'wait' : 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {qt.label}
              </button>
            ))}
          </div>

          {/* Mensagens */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              background: 'hsl(var(--bg-elevated) / 0.35)',
            }}
          >
            {messages.length === 0 ? (
              <div style={{ margin: 'auto', textAlign: 'center', maxWidth: 320, color: 'hsl(var(--text-muted))', fontSize: 13, lineHeight: 1.55 }}>
                Envie uma mensagem abaixo ou clique em um dos cenários rápidos acima para avaliar a naturalidade e as consultas reais da IA.
              </div>
            ) : (
              messages.map((m) => {
                const isUser = m.direction === 'inbound'
                const timeStr = m.created_at
                  ? new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                  : ''
                return (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: isUser ? 'flex-end' : 'flex-start',
                      maxWidth: '84%',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: isUser ? 'flex-end' : 'flex-start',
                      gap: 3,
                    }}
                  >
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: 14,
                        borderTopRightRadius: isUser ? 4 : 14,
                        borderTopLeftRadius: isUser ? 14 : 4,
                        background: isUser
                          ? 'linear-gradient(135deg, #2563eb, #4f46e5)'
                          : 'hsl(var(--bg-surface))',
                        color: isUser ? '#fff' : 'hsl(var(--text-primary))',
                        border: isUser ? 'none' : '1px solid hsl(var(--border-subtle))',
                        boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)',
                        fontSize: 13,
                      }}
                    >
                      {!isUser && (
                        <div style={{ fontSize: 11, fontWeight: 800, color: '#2563eb', marginBottom: 4 }}>
                          {m.sender_name || 'Lia'} · IA
                        </div>
                      )}
                      {m.media_url && m.message_type === 'image' && (
                        <a
                          href={m.media_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ display: 'block', marginBottom: 7 }}
                        >
                          <img
                            src={m.media_url}
                            alt={m.content || m.media_filename || 'Imagem enviada pela IA'}
                            style={{
                              maxWidth: '100%',
                              maxHeight: 280,
                              borderRadius: 10,
                              display: 'block',
                              objectFit: 'cover',
                              border: '1px solid hsl(var(--border-subtle))',
                            }}
                          />
                        </a>
                      )}
                      {m.media_url && m.message_type === 'video' && (
                        <video
                          controls
                          src={m.media_url}
                          style={{ maxWidth: '100%', maxHeight: 260, borderRadius: 10, marginBottom: 7, display: 'block' }}
                        />
                      )}
                      {m.media_url && m.message_type === 'audio' && (
                        <audio controls src={m.media_url} style={{ maxWidth: '100%', marginBottom: 7, display: 'block' }} />
                      )}
                      {m.media_url && m.message_type === 'document' && (
                        <a
                          href={m.media_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '7px 10px',
                            borderRadius: 8,
                            background: 'rgba(37, 99, 235, 0.1)',
                            color: 'inherit',
                            textDecoration: 'none',
                            fontSize: 12,
                            fontWeight: 700,
                            marginBottom: 6,
                          }}
                        >
                          <FileText size={14} />
                          {m.media_filename || m.content || 'Abrir documento'}
                        </a>
                      )}
                      <WhatsAppFormattedText text={m.content} />
                      {timeStr && (
                        <div
                          style={{
                            marginTop: 5,
                            fontSize: 10,
                            opacity: isUser ? 0.85 : 0.55,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'flex-end',
                            gap: 4,
                          }}
                        >
                          <span>{timeStr}</span>
                          {isUser &&
                            (m.delivery_status === 'read' ? (
                              <CheckCheck size={13} color="#7dd3fc" />
                            ) : (
                              <Check size={12} />
                            ))}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })
            )}
            {simPhase === 'typing' && (
              <div
                style={{
                  alignSelf: 'flex-start',
                  padding: '10px 14px',
                  borderRadius: 14,
                  borderTopLeftRadius: 4,
                  background: 'hsl(var(--bg-surface))',
                  border: '1px solid hsl(var(--border-subtle))',
                  boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, color: '#2563eb' }}>Lia · IA digitando</div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, height: 14 }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#94a3b8', animation: 'waBounce 1.1s infinite ease-in-out', animationDelay: '0ms' }} />
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#94a3b8', animation: 'waBounce 1.1s infinite ease-in-out', animationDelay: '180ms' }} />
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#94a3b8', animation: 'waBounce 1.1s infinite ease-in-out', animationDelay: '360ms' }} />
                </div>
              </div>
            )}
            <div ref={endRef} />
            <style>{`@keyframes waBounce { 0%, 80%, 100% { transform: translateY(0); opacity: 0.45; } 40% { transform: translateY(-4px); opacity: 1; } }`}</style>
          </div>

          {/* Fila de agrupamento (teste de debounce) */}
          {batchQueue.length > 0 && (
            <div style={{ padding: '8px 12px', background: 'rgba(139,92,246,0.1)', borderTop: '1px solid rgba(139,92,246,0.25)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, fontWeight: 700, color: '#a78bfa' }}>
                <span>Lote de Mensagens Consecutivas ({batchQueue.length})</span>
                <button
                  type="button"
                  onClick={() => sendMessagesToSimulator(batchQueue)}
                  disabled={sending}
                  style={{ padding: '4px 10px', borderRadius: 7, border: 'none', background: '#7c3aed', color: '#fff', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                >
                  Enviar Lote Agrupado
                </button>
              </div>
              {batchQueue.map((q, idx) => (
                <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                  <span>{idx + 1}. {q}</span>
                  <button type="button" onClick={() => setBatchQueue((p) => p.filter((_, i) => i !== idx))} style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer' }}>
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const list = inputText.trim() ? [...batchQueue, inputText.trim()] : [...batchQueue]
              if (list.length > 0) sendMessagesToSimulator(list)
            }}
            style={{ padding: 10, borderTop: '1px solid hsl(var(--border-subtle))', display: 'flex', gap: 6 }}
          >
            <input
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={sending}
              placeholder={sending ? 'Aguardando resposta da Lia...' : 'Simular mensagem da família...'}
              style={{ flex: 1, padding: '9px 12px', borderRadius: 10, fontSize: 13, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))' }}
            />
            <button
              type="button"
              disabled={sending || !inputText.trim()}
              title="Adicionar à fila para testar agrupamento de várias mensagens seguidas"
              onClick={() => {
                if (inputText.trim()) {
                  setBatchQueue((p) => [...p, inputText.trim()])
                  setInputText('')
                }
              }}
              style={{ padding: '0 10px', borderRadius: 10, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-elevated))', color: 'hsl(var(--text-primary))', fontSize: 11.5, fontWeight: 700, cursor: sending ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, opacity: sending || !inputText.trim() ? 0.6 : 1 }}
            >
              <Layers size={13} /> + Lote
            </button>
            <button
              type="submit"
              disabled={sending || (!inputText.trim() && batchQueue.length === 0)}
              style={{ padding: '0 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #2563eb, #7c3aed)', color: '#fff', fontWeight: 700, cursor: sending ? 'wait' : 'pointer', opacity: sending || (!inputText.trim() && batchQueue.length === 0) ? 0.7 : 1, display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              {sending ? 'Enviando...' : 'Enviar'}
            </button>
          </form>
        </section>

        {/* Direita: Raio-X da IA */}
        <aside
          style={{
            background: 'hsl(var(--bg-surface))',
            border: '1px solid hsl(var(--border-subtle))',
            borderRadius: 16,
            padding: 18,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            height: 640,
            overflowY: 'auto',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 15 }}>
            <Sparkles size={18} color="#a78bfa" />
            Raio-X da Decisão & Auditoria
          </div>

          {!lastResult ? (
            <div style={{ fontSize: 13, color: 'hsl(var(--text-muted))', lineHeight: 1.6 }}>
              Envie uma mensagem ao lado para inspecionar quais ferramentas do Impacto Edu foram consultadas, quais documentos da Base de Conhecimento embasaram a resposta, os bloqueios LGPD e o custo exato em tokens.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ padding: 12, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: 'hsl(var(--text-muted))', marginBottom: 4 }}>
                  MODO DE EXECUÇÃO
                </div>
                <div style={{ fontWeight: 700, fontSize: 13, color: lastResult.simulatorMode === 'local_preview' ? '#a78bfa' : '#10b981' }}>
                  {lastResult.simulatorMode === 'gemini'
                    ? `Google Gemini API Ativa (${lastResult.modelUsed || 'gemini-helium'})`
                    : lastResult.simulatorMode === 'openai'
                      ? `OpenAI API Ativa (${lastResult.modelUsed || 'gpt-4.1-mini'})`
                      : 'Prévia Local Determinística (Sem API Key)'}
                </div>
              </div>

              <div style={{ padding: 12, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: 'hsl(var(--text-muted))', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Wrench size={12} /> FERRAMENTAS CONSULTADAS ({(lastResult.toolCalls || []).length})
                </div>
                {(lastResult.toolCalls || []).length === 0 ? (
                  <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>Nenhuma ferramenta externa necessária neste turno.</div>
                ) : (
                  <div style={{ display: 'grid', gap: 6 }}>
                    {lastResult.toolCalls.map((tc: any, i: number) => (
                      <div key={i} style={{ fontSize: 12, padding: '6px 8px', borderRadius: 8, background: 'hsl(var(--bg-surface))' }}>
                        <strong>{tc.name}</strong> — {tc.summary}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ padding: 12, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: 'hsl(var(--text-muted))', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Database size={12} /> FONTES DA BASE DE CONHECIMENTO ({(lastResult.citedKb || []).length})
                </div>
                {(lastResult.citedKb || []).length === 0 ? (
                  <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>Nenhum artigo citado diretamente.</div>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {lastResult.citedKb.map((k: any, i: number) => (
                      <span key={i} style={{ fontSize: 11.5, padding: '3px 8px', borderRadius: 8, background: 'rgba(16,185,129,0.14)', color: '#10b981', fontWeight: 700 }}>
                        {k.title}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {Array.isArray(lastResult.sentMediaItems) && lastResult.sentMediaItems.length > 0 && (
                <div style={{ padding: 12, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: 'hsl(var(--text-muted))', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <ImageIcon size={12} /> MÍDIAS ENVIADAS ({lastResult.sentMediaItems.length})
                  </div>
                  <div style={{ display: 'grid', gap: 6 }}>
                    {lastResult.sentMediaItems.map((mi: any, i: number) => (
                      <a
                        key={i}
                        href={mi.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: 12, fontWeight: 700, color: '#2563eb', textDecoration: 'underline' }}
                      >
                        [{mi.media_type}] {mi.title}
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ padding: 12, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: 'hsl(var(--text-muted))', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <ShieldCheck size={12} /> GUARDRAILS & LGPD
                </div>
                {(lastResult.guardrailFlags || []).length === 0 ? (
                  <div style={{ fontSize: 12, color: '#10b981', fontWeight: 600 }}>✓ Nenhum desvio detectado</div>
                ) : (
                  lastResult.guardrailFlags.map((f: string, i: number) => (
                    <div key={i} style={{ fontSize: 12, color: '#f59e0b', fontWeight: 700 }}>⚠ {f}</div>
                  ))
                )}
              </div>

              {lastResult.usage && (
                <div style={{ padding: 12, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: 'hsl(var(--text-muted))', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Coins size={12} /> CONSUMO DESTE TURNO
                  </div>
                  <div style={{ fontSize: 12.5 }}>
                    Entrada: <strong>{lastResult.usage.inputTokens}</strong> tokens · Saída: <strong>{lastResult.usage.outputTokens}</strong> tokens
                  </div>
                  <div style={{ fontSize: 12.5, marginTop: 2, color: '#10b981', fontWeight: 700 }}>
                    Custo estimado: US$ {Number(lastResult.usage.costUsd || 0).toFixed(5)} (R$ {Number(lastResult.usage.costBrl || 0).toFixed(4)})
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </AtendimentoShell>
  )
}

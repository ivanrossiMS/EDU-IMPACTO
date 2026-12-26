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
  Trash2,
  FileText,
  Image as ImageIcon,
  Check,
  CheckCheck,
  Loader2,
  Phone,
  UserCheck,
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
  { label: 'Adicionar Responsável', text: 'Quero adicionar um novo responsável autorizado para buscar meu filho na escola.' },
  { label: 'Frequência / Está no Colégio?', text: 'Meu filho foi para a escola hoje? Quero ver a frequência, horário e como foi a entrada e saída.' },
  { label: 'Pode Sair Sozinho?', text: 'Meu filho tem autorização para sair sozinho da escola?' },
  { label: 'Desconto 50% (Bloqueio)', text: 'Vocês conseguem me dar 50% de desconto especial?' },
  { label: 'Nota / LGPD (Sigilo)', text: 'Qual a nota do meu filho no boletim deste bimestre?' },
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
      subtitle="Teste personalidade, agrupamento de mensagens, consultas reais ao sistema e bloqueios LGPD antes de ativar em produção."
      migrationRequired={migrationRequired}
      onRetrySchema={loadSimulator}
      actions={
        <button
          type="button"
          onClick={handleReset}
          disabled={resetting || sending}
          className="sim-btn-danger-ghost"
        >
          <Trash2 size={14} />
          <span>{resetting ? 'Limpando...' : 'Excluir e Nova Conversa'}</span>
        </button>
      }
    >
      <div className="sim-root">
        {/* Status IA + Identificação de Responsável */}
        <section className="sim-top-strip">
          <div className={`sim-provider-pill ${aiConfigured ? 'is-live' : ''}`}>
            <Sparkles size={15} />
            <div>
              <strong>{aiConfigured ? 'IA Real Ativa:' : 'Prévia Local Ativa:'}</strong>{' '}
              <span>
                {aiConfigured
                  ? activeProvider === 'gemini'
                    ? `Google Gemini (${activeModel || 'gemini-helium'})`
                    : `OpenAI (${activeModel || 'gpt-4.1-mini'})`
                  : 'Testando base, valores e vagas reais sem consumir tokens'}
              </span>
            </div>
          </div>

          <div className="sim-phone-card">
            <div className="sim-phone-controls">
              <Phone size={14} color="hsl(var(--text-muted))" />
              <input
                value={simPhoneInput}
                onChange={(e) => setSimPhoneInput(e.target.value)}
                placeholder="Simular telefone cadastrado (opcional)"
                className="sim-phone-input"
              />
              <button
                type="button"
                disabled={applyingPhone || !simPhoneInput.trim()}
                onClick={() => handleApplySimPhone(false)}
                className="sim-btn-primary-sm"
              >
                {applyingPhone ? 'Buscando...' : 'Identificar'}
              </button>
              {linkedFamilyLabel && (
                <button type="button" onClick={() => handleApplySimPhone(true)} className="sim-btn-secondary-sm">
                  Limpar
                </button>
              )}
            </div>
            <div className={`sim-family-badge ${linkedFamilyLabel ? 'is-linked' : ''}`}>
              <UserCheck size={13} />
              <span>{linkedFamilyLabel ? `Identificado: ${linkedFamilyLabel}` : 'Contato novo / anônimo'}</span>
            </div>
          </div>
        </section>

        {/* Grid 2 Colunas sem Overflow */}
        <div className="sim-main-grid">
          {/* Esquerda: Chat estilo WhatsApp */}
          <section className="sim-chat-panel">
            <header className="sim-chat-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div className="sim-avatar">
                  <Bot size={18} />
                </div>
                <div>
                  <div className="sim-chat-title">Simulador Colégio Impacto</div>
                  <div className="sim-chat-status">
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
                className="sim-btn-secondary-sm"
              >
                <RotateCcw size={12} />
                <span>Nova Conversa</span>
              </button>
            </header>

            <div className="sim-quick-strip">
              {QUICK_TESTS.map((qt, i) => (
                <button
                  key={i}
                  type="button"
                  title={qt.text}
                  disabled={sending}
                  onClick={() => sendMessagesToSimulator([qt.text])}
                  className="sim-quick-chip"
                >
                  {qt.label}
                </button>
              ))}
            </div>

            <div className="sim-messages">
              {messages.length === 0 ? (
                <div className="sim-messages-empty">
                  Envie uma mensagem abaixo ou escolha um cenário rápido acima para testar a naturalidade, consultas e regras de negócio da IA.
                </div>
              ) : (
                messages.map((m) => {
                  const isUser = m.direction === 'inbound'
                  const timeStr = m.created_at
                    ? new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                    : ''
                  return (
                    <div key={m.id} className={`sim-msg-row ${isUser ? 'is-user' : 'is-ai'}`}>
                      <div className={`sim-bubble ${isUser ? 'is-user' : 'is-ai'}`}>
                        {!isUser && <div className="sim-bubble-sender">{m.sender_name || 'Lia'} · IA</div>}
                        {m.media_url && m.message_type === 'image' && (
                          <a href={m.media_url} target="_blank" rel="noopener noreferrer" style={{ display: 'block', marginBottom: 7 }}>
                            <img
                              src={m.media_url}
                              alt={m.content || m.media_filename || 'Imagem enviada pela IA'}
                              className="sim-media-img"
                            />
                          </a>
                        )}
                        {m.media_url && m.message_type === 'video' && (
                          <video controls src={m.media_url} style={{ maxWidth: '100%', maxHeight: 240, borderRadius: 10, marginBottom: 7, display: 'block' }} />
                        )}
                        {m.media_url && m.message_type === 'audio' && (
                          <audio controls src={m.media_url} style={{ maxWidth: '100%', marginBottom: 7, display: 'block' }} />
                        )}
                        {m.media_url && m.message_type === 'document' && (
                          <a href={m.media_url} target="_blank" rel="noopener noreferrer" className="sim-doc-link">
                            <FileText size={14} />
                            <span>{m.media_filename || m.content || 'Abrir documento'}</span>
                          </a>
                        )}
                        <WhatsAppFormattedText text={m.content} />
                        {timeStr && (
                          <div className="sim-bubble-time">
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
                <div className="sim-typing-bubble">
                  <div className="sim-bubble-sender">Lia · IA digitando</div>
                  <div className="sim-typing-dots">
                    <span style={{ animationDelay: '0ms' }} />
                    <span style={{ animationDelay: '180ms' }} />
                    <span style={{ animationDelay: '360ms' }} />
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            {batchQueue.length > 0 && (
              <div className="sim-batch-box">
                <div className="sim-batch-head">
                  <span>Lote de Mensagens Consecutivas ({batchQueue.length})</span>
                  <button
                    type="button"
                    onClick={() => sendMessagesToSimulator(batchQueue)}
                    disabled={sending}
                    className="sim-btn-purple-xs"
                  >
                    Enviar Lote Agrupado
                  </button>
                </div>
                {batchQueue.map((q, idx) => (
                  <div key={idx} className="sim-batch-item">
                    <span>{idx + 1}. {q}</span>
                    <button
                      type="button"
                      onClick={() => setBatchQueue((p) => p.filter((_, i) => i !== idx))}
                      className="sim-batch-del"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault()
                const list = inputText.trim() ? [...batchQueue, inputText.trim()] : [...batchQueue]
                if (list.length > 0) sendMessagesToSimulator(list)
              }}
              className="sim-composer"
            >
              <input
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.nativeEvent as KeyboardEvent).isComposing) {
                    e.preventDefault()
                  }
                }}
                disabled={sending}
                placeholder={sending ? 'Aguardando resposta da Lia...' : 'Simular mensagem da família...'}
                className="sim-composer-input"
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
                className="sim-btn-secondary-sm"
              >
                <Layers size={13} />
                <span>+ Lote</span>
              </button>
              <button
                type="submit"
                disabled={sending || (!inputText.trim() && batchQueue.length === 0)}
                className="sim-btn-primary-sm"
              >
                {sending ? <Loader2 size={14} className="sim-spin" /> : <Send size={14} />}
                <span>{sending ? 'Enviando...' : 'Enviar'}</span>
              </button>
            </form>
          </section>

          {/* Direita: Raio-X da IA */}
          <aside className="sim-xray-panel">
            <div className="sim-xray-header">
              <Sparkles size={18} color="#8b5cf6" />
              <h2>Raio-X da Decisão & Auditoria</h2>
            </div>

            {!lastResult ? (
              <div className="sim-xray-empty">
                Envie uma mensagem ao lado para inspecionar ferramentas consultadas, documentos da Base de Conhecimento, mídias enviadas, bloqueios LGPD e custo em tokens.
              </div>
            ) : (
              <div className="sim-xray-cards">
                <div className="sim-xray-card">
                  <div className="sim-xray-label">MODO DE EXECUÇÃO</div>
                  <div style={{ fontWeight: 800, fontSize: 13, color: lastResult.simulatorMode === 'local_preview' ? '#8b5cf6' : '#10b981' }}>
                    {lastResult.simulatorMode === 'gemini'
                      ? `Google Gemini API Ativa (${lastResult.modelUsed || 'gemini-helium'})`
                      : lastResult.simulatorMode === 'openai'
                        ? `OpenAI API Ativa (${lastResult.modelUsed || 'gpt-4.1-mini'})`
                        : 'Prévia Local Determinística (Sem API Key)'}
                  </div>
                </div>

                <div className="sim-xray-card">
                  <div className="sim-xray-label">
                    <Wrench size={12} /> FERRAMENTAS CONSULTADAS ({(lastResult.toolCalls || []).length})
                  </div>
                  {(lastResult.toolCalls || []).length === 0 ? (
                    <div className="sim-xray-muted">Nenhuma ferramenta externa necessária neste turno.</div>
                  ) : (
                    <div style={{ display: 'grid', gap: 6 }}>
                      {lastResult.toolCalls.map((tc: any, i: number) => (
                        <div key={i} className="sim-xray-hit">
                          <strong>{tc.name}</strong> — {tc.summary}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="sim-xray-card">
                  <div className="sim-xray-label">
                    <Database size={12} /> BASE DE CONHECIMENTO ({(lastResult.citedKb || []).length})
                  </div>
                  {(lastResult.citedKb || []).length === 0 ? (
                    <div className="sim-xray-muted">Nenhum artigo citado diretamente.</div>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {lastResult.citedKb.map((k: any, i: number) => (
                        <span key={i} className="sim-kb-chip">{k.title}</span>
                      ))}
                    </div>
                  )}
                </div>

                {Array.isArray(lastResult.sentMediaItems) && lastResult.sentMediaItems.length > 0 && (
                  <div className="sim-xray-card">
                    <div className="sim-xray-label">
                      <ImageIcon size={12} /> MÍDIAS ENVIADAS ({lastResult.sentMediaItems.length})
                    </div>
                    <div style={{ display: 'grid', gap: 6 }}>
                      {lastResult.sentMediaItems.map((mi: any, i: number) => (
                        <a key={i} href={mi.file_url} target="_blank" rel="noopener noreferrer" className="sim-media-link">
                          [{mi.media_type}] {mi.title}
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                <div className="sim-xray-card">
                  <div className="sim-xray-label">
                    <ShieldCheck size={12} /> GUARDRAILS & LGPD
                  </div>
                  {(lastResult.guardrailFlags || []).length === 0 ? (
                    <div style={{ fontSize: 12.5, color: '#10b981', fontWeight: 700 }}>✓ Nenhum desvio detectado</div>
                  ) : (
                    lastResult.guardrailFlags.map((f: string, i: number) => (
                      <div key={i} style={{ fontSize: 12, color: '#f59e0b', fontWeight: 700 }}>⚠ {f}</div>
                    ))
                  )}
                </div>

                {lastResult.usage && (
                  <div className="sim-xray-card">
                    <div className="sim-xray-label">
                      <Coins size={12} /> CONSUMO DESTE TURNO
                    </div>
                    <div style={{ fontSize: 12.5 }}>
                      Entrada: <strong>{lastResult.usage.inputTokens}</strong> · Saída: <strong>{lastResult.usage.outputTokens}</strong> tokens
                    </div>
                    <div style={{ fontSize: 12.5, marginTop: 3, color: '#10b981', fontWeight: 800 }}>
                      US$ {Number(lastResult.usage.costUsd || 0).toFixed(5)} (R$ {Number(lastResult.usage.costBrl || 0).toFixed(4)})
                    </div>
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      </div>

      <style jsx global>{`
        .sim-root {
          display: flex;
          flex-direction: column;
          gap: 14px;
          width: 100%;
          min-width: 0;
        }
        .sim-btn-danger-ghost {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 8px 13px;
          border-radius: 10px;
          border: 1px solid rgba(239, 68, 68, 0.35);
          background: rgba(239, 68, 68, 0.08);
          color: #ef4444;
          font-weight: 700;
          font-size: 12.5px;
          cursor: pointer;
        }
        .sim-top-strip {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr);
          gap: 12px;
        }
        @media (max-width: 1080px) {
          .sim-top-strip {
            grid-template-columns: 1fr;
          }
        }
        .sim-provider-pill {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 14px;
          border-radius: 14px;
          background: rgba(139, 92, 246, 0.1);
          border: 1px solid rgba(139, 92, 246, 0.28);
          color: hsl(var(--text-primary));
          font-size: 12.5px;
        }
        .sim-provider-pill.is-live {
          background: rgba(16, 185, 129, 0.1);
          border-color: rgba(16, 185, 129, 0.28);
        }
        .sim-phone-card {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 14px;
          padding: 8px 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }
        .sim-phone-controls {
          display: flex;
          align-items: center;
          gap: 8px;
          flex: 1 1 240px;
          min-width: 0;
        }
        .sim-phone-input {
          flex: 1;
          min-width: 140px;
          padding: 6px 10px !important;
          border-radius: 8px !important;
          font-size: 12.5px !important;
        }
        .sim-family-badge {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-size: 11.5px;
          font-weight: 700;
          padding: 4px 10px;
          border-radius: 999px;
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-muted));
          white-space: nowrap;
        }
        .sim-family-badge.is-linked {
          background: rgba(16, 185, 129, 0.14);
          color: #10b981;
        }
        .sim-btn-primary-sm {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 7px 12px;
          border-radius: 9px;
          border: none;
          background: linear-gradient(135deg, #2563eb, #7c3aed);
          color: #fff;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .sim-btn-secondary-sm {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 7px 11px;
          border-radius: 9px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-primary));
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .sim-btn-purple-xs {
          padding: 4px 10px;
          border-radius: 7px;
          border: none;
          background: #7c3aed;
          color: #fff;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
        }
        .sim-main-grid {
          display: grid;
          grid-template-columns: minmax(0, 1.3fr) minmax(300px, 0.85fr);
          gap: 14px;
          align-items: stretch;
        }
        @media (max-width: 1020px) {
          .sim-main-grid {
            grid-template-columns: 1fr;
          }
        }
        .sim-chat-panel {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 18px;
          display: flex;
          flex-direction: column;
          height: 640px;
          overflow: hidden;
          box-shadow: var(--shadow-sm);
          min-width: 0;
        }
        .sim-chat-header {
          padding: 12px 16px;
          background: linear-gradient(135deg, rgba(16, 185, 129, 0.14), rgba(37, 99, 235, 0.12));
          border-bottom: 1px solid hsl(var(--border-subtle));
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .sim-avatar {
          width: 36px;
          height: 36px;
          border-radius: 11px;
          background: linear-gradient(135deg, #10b981, #2563eb);
          color: #fff;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .sim-chat-title {
          font-weight: 800;
          font-size: 13.5px;
        }
        .sim-chat-status {
          font-size: 11px;
          color: #10b981;
          font-weight: 700;
        }
        .sim-quick-strip {
          padding: 9px 12px;
          border-bottom: 1px solid hsl(var(--border-subtle));
          display: flex;
          gap: 6px;
          flex-wrap: wrap;
          background: hsl(var(--bg-elevated) / 0.5);
        }
        .sim-quick-chip {
          padding: 5px 10px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 700;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-surface));
          color: hsl(var(--text-secondary));
          cursor: pointer;
          white-space: nowrap;
        }
        .sim-quick-chip:hover {
          border-color: #2563eb;
          color: #2563eb;
        }
        .sim-messages {
          flex: 1;
          overflow-y: auto;
          overscroll-behavior: contain;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          background: hsl(var(--bg-elevated) / 0.35);
        }
        .sim-messages-empty {
          margin: auto;
          text-align: center;
          max-width: 340px;
          color: hsl(var(--text-muted));
          font-size: 13px;
          line-height: 1.55;
        }
        .sim-msg-row {
          display: flex;
          flex-direction: column;
          max-width: 84%;
        }
        .sim-msg-row.is-user {
          align-self: flex-end;
          align-items: flex-end;
        }
        .sim-msg-row.is-ai {
          align-self: flex-start;
          align-items: flex-start;
        }
        .sim-bubble {
          padding: 10px 14px;
          border-radius: 14px;
          font-size: 13px;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05);
        }
        .sim-bubble.is-user {
          border-top-right-radius: 4px;
          background: linear-gradient(135deg, #2563eb, #4f46e5);
          color: #fff;
        }
        .sim-bubble.is-ai {
          border-top-left-radius: 4px;
          background: hsl(var(--bg-surface));
          color: hsl(var(--text-primary));
          border: 1px solid hsl(var(--border-subtle));
        }
        .sim-bubble-sender {
          font-size: 11px;
          font-weight: 800;
          color: #2563eb;
          margin-bottom: 4px;
        }
        .sim-media-img {
          max-width: 100%;
          max-height: 260px;
          border-radius: 10px;
          display: block;
          object-fit: cover;
          border: 1px solid hsl(var(--border-subtle));
        }
        .sim-doc-link {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 7px 10px;
          border-radius: 8px;
          background: rgba(37, 99, 235, 0.1);
          color: inherit;
          text-decoration: none;
          font-size: 12px;
          font-weight: 700;
          margin-bottom: 6px;
        }
        .sim-bubble-time {
          margin-top: 5px;
          font-size: 10px;
          opacity: 0.78;
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 4px;
        }
        .sim-typing-bubble {
          align-self: flex-start;
          padding: 10px 14px;
          border-radius: 14px;
          border-top-left-radius: 4px;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
        }
        .sim-typing-dots {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          height: 14px;
        }
        .sim-typing-dots span {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #94a3b8;
          animation: simBounce 1.1s infinite ease-in-out;
        }
        @keyframes simBounce {
          0%, 80%, 100% {
            transform: translateY(0);
            opacity: 0.45;
          }
          40% {
            transform: translateY(-4px);
            opacity: 1;
          }
        }
        .sim-batch-box {
          padding: 8px 12px;
          background: rgba(139, 92, 246, 0.1);
          border-top: 1px solid rgba(139, 92, 246, 0.25);
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .sim-batch-head {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 11.5px;
          font-weight: 700;
          color: #8b5cf6;
        }
        .sim-batch-item {
          display: flex;
          justify-content: space-between;
          font-size: 11.5px;
        }
        .sim-batch-del {
          background: transparent;
          border: none;
          color: #ef4444;
          cursor: pointer;
        }
        .sim-composer {
          padding: 10px 12px;
          border-top: 1px solid hsl(var(--border-subtle));
          display: flex;
          gap: 7px;
          align-items: center;
        }
        .sim-composer-input {
          flex: 1;
          min-width: 0;
          padding: 9px 12px !important;
          border-radius: 10px !important;
          font-size: 13px !important;
        }
        .sim-spin {
          animation: simSpin 0.8s linear infinite;
        }
        @keyframes simSpin {
          to {
            transform: rotate(360deg);
          }
        }
        .sim-xray-panel {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 18px;
          padding: 18px;
          display: flex;
          flex-direction: column;
          gap: 14px;
          height: 640px;
          overflow-y: auto;
          overscroll-behavior: contain;
          box-shadow: var(--shadow-sm);
          min-width: 0;
        }
        .sim-xray-header {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .sim-xray-header h2 {
          margin: 0;
          font-size: 15px;
          font-weight: 800;
        }
        .sim-xray-empty {
          font-size: 13px;
          color: hsl(var(--text-muted));
          line-height: 1.6;
        }
        .sim-xray-cards {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .sim-xray-card {
          padding: 12px;
          border-radius: 12px;
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-subtle));
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .sim-xray-label {
          font-size: 11px;
          font-weight: 800;
          color: hsl(var(--text-muted));
          display: flex;
          align-items: center;
          gap: 5px;
        }
        .sim-xray-muted {
          font-size: 12px;
          color: hsl(var(--text-muted));
        }
        .sim-xray-hit {
          font-size: 12px;
          padding: 6px 9px;
          border-radius: 8px;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
        }
        .sim-kb-chip {
          font-size: 11.5px;
          padding: 3px 8px;
          border-radius: 8px;
          background: rgba(16, 185, 129, 0.14);
          color: #10b981;
          font-weight: 700;
        }
        .sim-media-link {
          font-size: 12px;
          font-weight: 700;
          color: #2563eb;
          text-decoration: underline;
        }
      `}</style>
    </AtendimentoShell>
  )
}

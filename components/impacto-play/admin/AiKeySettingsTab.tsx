'use client'

import React, { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import type { ImpactoPlayConfig, PlayAdminAuditEntry } from '@/lib/impacto-play/playConfig'
import type { PlayAiKeySource, PlayAiKeyStatus } from '@/lib/impacto-play/playAiSecrets'
import { AiBehaviorSettingsSection } from './AiBehaviorSettingsSection'

interface AiKeySettingsTabProps {
  config?: ImpactoPlayConfig
  onChange?: (updater: (prev: ImpactoPlayConfig) => ImpactoPlayConfig) => void
  onSaveConfig?: () => Promise<void> | void
  savingConfig?: boolean
  isDirty?: boolean
  onAuditUpdate: (logs: PlayAdminAuditEntry[]) => void
}

interface TestResult {
  ok: boolean
  model?: string
  reply?: string
  latencyMs?: number
  source?: string
  maskedKey?: string
  error?: string
}

const SOURCE_LABELS: Record<PlayAiKeySource, { title: string; badgeClass: string; desc: string }> = {
  panel: {
    title: 'Chave Dedicada do Painel Web',
    badgeClass: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200',
    desc: 'O Impacto Play está usando a chave exclusiva cadastrada neste painel (criptografada no servidor).',
  },
  env_dedicated: {
    title: 'Variável Exclusiva (IMPACTO_PLAY_GEMINI_API_KEY)',
    badgeClass: 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200',
    desc: 'Usando a variável dedicada de ambiente sem afetar o restante do sistema.',
  },
  env_global: {
    title: 'Fallback Global do Servidor (GEMINI_API_KEY)',
    badgeClass: 'bg-amber-500/20 border-amber-400/45 text-amber-200',
    desc: 'Nenhuma chave separada foi cadastrada ainda; usando a mesma chave Gemini padrão do ERP.',
  },
  none: {
    title: 'Nenhuma Chave Configurada',
    badgeClass: 'bg-rose-500/20 border-rose-400/45 text-rose-200',
    desc: 'Cadastre uma chave Gemini abaixo para habilitar geração de questões, auditoria e pegadinhas.',
  },
}

export const AiKeySettingsTab: React.FC<AiKeySettingsTabProps> = ({
  config,
  onChange,
  onSaveConfig,
  savingConfig = false,
  isDirty = false,
  onAuditUpdate,
}) => {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [removing, setRemoving] = useState(false)

  const [status, setStatus] = useState<PlayAiKeyStatus | null>(null)
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [testResult, setTestResult] = useState<TestResult | null>(null)

  const loadStatus = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiFetch('/api/impacto-play/config/ai', { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Falha ao carregar configuração de IA.')
      setStatus(json.status || null)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao carregar status da IA.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadStatus()
  }, [loadStatus])

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = apiKeyInput.trim()
    if (!trimmed) {
      toast.error('Cole a nova chave Gemini antes de salvar.')
      return
    }
    setSaving(true)
    setTestResult(null)
    try {
      const res = await apiFetch('/api/impacto-play/config/ai', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save', geminiApiKey: trimmed }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao salvar chave Gemini.')
      setStatus(json.status || null)
      setApiKeyInput('')
      setShowKey(false)
      if (Array.isArray(json.auditLogs)) onAuditUpdate(json.auditLogs)
      toast.success('Chave Gemini exclusiva do Impacto Play salva com sucesso!')
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível salvar a chave.')
    } finally {
      setSaving(false)
    }
  }

  const handleTestConnection = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const draft = apiKeyInput.trim()
      const res = await apiFetch('/api/impacto-play/config/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft ? { geminiApiKey: draft } : {}),
      })
      const json = await res.json()
      setTestResult(json)
      if (res.ok && json.ok) {
        toast.success(`Conexão Gemini OK (${json.model} • ${json.latencyMs}ms)`)
      } else {
        toast.error(json.error || 'Falha no teste da chave Gemini.')
      }
    } catch (err: any) {
      const msg = err?.message || 'Erro de rede ao testar chave.'
      setTestResult({ ok: false, error: msg })
      toast.error(msg)
    } finally {
      setTesting(false)
    }
  }

  const handleRemovePanelKey = async () => {
    setRemoving(true)
    setTestResult(null)
    try {
      const res = await apiFetch('/api/impacto-play/config/ai', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao remover chave dedicada.')
      setStatus(json.status || null)
      if (Array.isArray(json.auditLogs)) onAuditUpdate(json.auditLogs)
      toast.success('Chave dedicada removida. O módulo voltou a usar o fallback padrão.')
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível remover a chave.')
    } finally {
      setRemoving(false)
    }
  }

  if (loading) {
    return (
      <div className="play-card rounded-3xl p-10 flex flex-col items-center justify-center gap-3">
        <Loader2 className="animate-spin text-cyan-400" size={28} />
        <span className="text-xs font-bold text-slate-300">Verificando configuração de IA do Impacto Play...</span>
      </div>
    )
  }

  const sourceInfo = SOURCE_LABELS[status?.source || 'none']

  return (
    <div className="space-y-6">
      {config && onChange && onSaveConfig && (
        <AiBehaviorSettingsSection
          config={config}
          onChange={onChange}
          onSave={onSaveConfig}
          saving={savingConfig}
          isDirty={isDirty}
        />
      )}

      {/* Current Status Card */}
      <section className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
              <Sparkles size={18} className="text-cyan-300" />
              Google Gemini Exclusiva do Impacto Play
            </h2>
            <p className="text-xs text-slate-300">
              Configure uma API Key separada somente para geração de questões, auditoria do banco, embeddings e detector de pegadinhas — sem alterar Atendimento IA, Simulados ou demais módulos.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={13} />
            <span>Atualizar</span>
          </button>
        </div>

        <div className="play-subcard rounded-2xl p-4 border border-white/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-black ${sourceInfo.badgeClass}`}>
              {status?.configured ? <ShieldCheck size={14} /> : <AlertTriangle size={14} />}
              <span>{sourceInfo.title}</span>
            </span>

            {status?.maskedKey && (
              <code className="px-3 py-1 rounded-lg bg-slate-950/70 border border-white/10 text-xs font-mono text-cyan-200">
                {status.maskedKey}
              </code>
            )}
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">{sourceInfo.desc}</p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            <div className="rounded-xl bg-slate-950/50 border border-white/8 p-3 space-y-0.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">1ª Prioridade • Painel Web</div>
              <div className="text-xs font-black text-white">
                {status?.hasPanelKey ? `Configurada (${status.panelKeyMasked})` : 'Não cadastrada'}
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/50 border border-white/8 p-3 space-y-0.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">2ª Prioridade • Env Dedicada</div>
              <div className="text-xs font-black text-white">
                {status?.hasDedicatedEnv ? 'IMPACTO_PLAY_GEMINI_API_KEY ativa' : 'Não definida'}
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/50 border border-white/8 p-3 space-y-0.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">3ª Prioridade • Fallback ERP</div>
              <div className="text-xs font-black text-white">
                {status?.hasGlobalEnv ? 'GEMINI_API_KEY ativa' : 'Não definida'}
              </div>
            </div>
          </div>

          {status?.updatedAt && status?.hasPanelKey && (
            <div className="text-[11px] text-slate-400 pt-1">
              Última alteração no painel:{' '}
              <strong className="text-slate-200">{new Date(status.updatedAt).toLocaleString('pt-BR')}</strong>
              {status.updatedByName ? ` por ${status.updatedByName}` : ''}
            </div>
          )}
        </div>
      </section>

      {/* Form Card */}
      <section className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-black text-white play-display flex items-center gap-2">
            <KeyRound size={17} className="text-amber-300" />
            Definir ou Substituir Chave Gemini do Impacto Play
          </h3>
          <p className="text-xs text-slate-300 mt-0.5">
            A chave é criptografada (AES-256-GCM) no servidor e aplicada imediatamente para Web e Apps (sem precisar publicar nova versão nas lojas).
          </p>
        </div>

        <form onSubmit={handleSaveKey} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="impacto-play-gemini-key" className="text-xs font-extrabold text-slate-200 block">
              Nova API Key do Google Gemini (exclusiva do Impacto Play)
            </label>
            <div className="relative flex items-center">
              <input
                id="impacto-play-gemini-key"
                name="impacto_play_gemini_api_key"
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                value={apiKeyInput}
                onChange={e => setApiKeyInput(e.target.value)}
                placeholder={
                  status?.hasPanelKey
                    ? `Chave atual: ${status.panelKeyMasked} — cole aqui para substituir`
                    : 'Cole a chave do Google AI Studio (ex: AIza... ou AQ....)'
                }
                className="w-full h-12 rounded-2xl bg-slate-950/75 border border-white/15 focus:border-cyan-400/70 focus:outline-none px-4 pr-12 text-sm text-white font-mono placeholder:font-sans placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => setShowKey(v => !v)}
                aria-label={showKey ? 'Ocultar chave' : 'Mostrar chave'}
                className="absolute right-3 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={saving || !apiKeyInput.trim()}
              className="px-5 py-3 rounded-2xl bg-gradient-to-r from-cyan-500 via-violet-600 to-pink-600 hover:brightness-110 text-white text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
              <span>Salvar Chave do Impacto Play</span>
            </button>

            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing}
              className="px-4 py-3 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/15 text-slate-100 text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {testing ? <Loader2 size={15} className="animate-spin" /> : <Zap size={15} className="text-amber-300" />}
              <span>{apiKeyInput.trim() ? 'Testar Chave Digitada' : 'Testar Chave Ativa'}</span>
            </button>

            {status?.hasPanelKey && (
              <button
                type="button"
                onClick={handleRemovePanelKey}
                disabled={removing}
                className="px-4 py-3 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 sm:ml-auto"
              >
                {removing ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                <span>Remover Chave Dedicada</span>
              </button>
            )}
          </div>
        </form>

        {testResult && (
          <div
            className={`rounded-2xl p-4 border text-xs space-y-1 ${
              testResult.ok
                ? 'bg-emerald-500/10 border-emerald-400/40 text-emerald-100'
                : 'bg-rose-500/10 border-rose-400/40 text-rose-100'
            }`}
          >
            <div className="font-black flex items-center gap-1.5">
              {testResult.ok ? <CheckCircle2 size={15} className="text-emerald-300" /> : <AlertTriangle size={15} className="text-rose-300" />}
              <span>
                {testResult.ok
                  ? `Conexão Gemini confirmada via modelo ${testResult.model} (${testResult.latencyMs}ms)`
                  : 'Falha ao conectar com a chave Gemini'}
              </span>
            </div>
            {testResult.ok ? (
              <p className="text-emerald-200/85">
                Chave testada: <code>{testResult.maskedKey}</code> • Resposta: <code>{testResult.reply}</code>
              </p>
            ) : (
              <p className="text-rose-200/90 break-words">{testResult.error}</p>
            )}
          </div>
        )}
      </section>
    </div>
  )
}

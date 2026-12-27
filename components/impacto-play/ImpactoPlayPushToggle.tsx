'use client'

import React, { useEffect, useState } from 'react'
import { Bell, BellOff, Gamepad2, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'

interface ImpactoPlayPushToggleProps {
  variant?: 'agenda-light' | 'play-dark'
  disabled?: boolean
}

export const ImpactoPlayPushToggle: React.FC<ImpactoPlayPushToggleProps> = ({
  variant = 'agenda-light',
  disabled = false,
}) => {
  const [enabled, setEnabled] = useState<boolean>(true)
  const [loading, setLoading] = useState<boolean>(true)
  const [saving, setSaving] = useState<boolean>(false)

  useEffect(() => {
    let cancelled = false
    apiFetch('/api/impacto-play/push-preferences', { cache: 'no-store' })
      .then(async res => {
        if (!res.ok) return
        const json = await res.json()
        if (!cancelled && typeof json.enabled === 'boolean') {
          setEnabled(json.enabled)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleToggle = async () => {
    if (disabled || loading || saving) return
    const next = !enabled
    setSaving(true)
    setEnabled(next)
    try {
      const res = await apiFetch('/api/impacto-play/push-preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      })
      if (!res.ok) throw new Error('Falha ao salvar preferência.')
      toast.success(
        next
          ? 'Notificações push do Impacto Play ativadas!'
          : 'Notificações push do Impacto Play silenciadas neste usuário.'
      )
    } catch (err: any) {
      setEnabled(!next)
      toast.error(err?.message || 'Não foi possível atualizar a preferência.')
    } finally {
      setSaving(false)
    }
  }

  if (variant === 'play-dark') {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        disabled={disabled || loading || saving}
        onClick={handleToggle}
        className="w-full min-h-[44px] rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white/[0.045] hover:bg-white/[0.08] border border-white/12 transition-colors cursor-pointer disabled:opacity-60"
      >
        <span className="flex items-center gap-2.5 min-w-0 text-left">
          <span
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
              enabled
                ? 'bg-violet-500/20 border-violet-400/40 text-violet-200'
                : 'bg-slate-800/80 border-white/10 text-slate-400'
            }`}
          >
            {saving ? (
              <Loader2 size={15} className="animate-spin" />
            ) : enabled ? (
              <Bell size={15} />
            ) : (
              <BellOff size={15} />
            )}
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-black text-white truncate">
              Push do Impacto Play
            </span>
            <span className="block text-[10px] font-semibold text-slate-400 truncate">
              {loading
                ? 'Carregando...'
                : enabled
                  ? 'Alertas de duelos e recompensas ativos'
                  : 'Alertas gamer silenciados'}
            </span>
          </span>
        </span>
        <span
          aria-hidden="true"
          className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
            enabled ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'
          }`}
        >
          <span className="w-5 h-5 rounded-full bg-white shadow" />
        </span>
      </button>
    )
  }

  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: 24,
        border: '1px solid rgba(226, 232, 240, 0.95)',
        padding: 20,
        boxShadow: '0 12px 32px -12px rgba(15, 23, 42, 0.05)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
        flexWrap: 'wrap',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: 14,
            background: enabled
              ? 'linear-gradient(135deg, #ede9fe 0%, #ddd6fe 100%)'
              : '#f1f5f9',
            border: enabled ? '1px solid #c4b5fd' : '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: enabled ? '#6d28d9' : '#64748b',
            flexShrink: 0,
          }}
        >
          <Gamepad2 size={20} strokeWidth={2.2} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a', lineHeight: 1.25 }}>
            Notificações Push do Impacto Play
          </div>
          <div style={{ fontSize: 12, fontWeight: 500, color: '#64748b', marginTop: 3 }}>
            Receba alertas sobre duelos, recompensas e ofensiva sem alterar avisos escolares.
          </div>
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        disabled={disabled || loading || saving}
        onClick={handleToggle}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 14px',
          borderRadius: 999,
          border: enabled ? '1px solid #a7f3d0' : '1px solid #cbd5e1',
          background: enabled ? '#ecfdf5' : '#f8fafc',
          color: enabled ? '#047857' : '#475569',
          fontSize: 12,
          fontWeight: 800,
          cursor: disabled || loading || saving ? 'not-allowed' : 'pointer',
          opacity: loading ? 0.6 : 1,
        }}
      >
        {saving ? (
          <Loader2 size={14} className="animate-spin" />
        ) : enabled ? (
          <Bell size={14} />
        ) : (
          <BellOff size={14} />
        )}
        <span>{loading ? 'Carregando...' : enabled ? 'Ativadas' : 'Silenciadas'}</span>
      </button>
    </div>
  )
}

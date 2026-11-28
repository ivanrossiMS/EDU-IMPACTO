'use client'

import React, { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileCheck2,
  Fingerprint,
  Globe,
  Info,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
  XCircle,
} from 'lucide-react'
import QRCode from 'qrcode'
import { toast } from 'sonner'
import type { ValidationRecordItem, ValidationVerdict } from '@/lib/validation/types'

interface ValidationDossierModalProps {
  item: ValidationRecordItem | null
  onClose: () => void
}

export const VERDICT_STYLE: Record<
  ValidationVerdict,
  { label: string; color: string; bg: string; border: string }
> = {
  autentico: {
    label: 'Autêntico e Íntegro',
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.12)',
    border: 'rgba(16, 185, 129, 0.35)',
  },
  pendente: {
    label: 'Aguardando Conclusão',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.12)',
    border: 'rgba(245, 158, 11, 0.35)',
  },
  cancelado: {
    label: 'Cancelado / Revogado',
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.12)',
    border: 'rgba(239, 68, 68, 0.35)',
  },
  estornado: {
    label: 'Estornado',
    color: '#f97316',
    bg: 'rgba(249, 115, 22, 0.12)',
    border: 'rgba(249, 115, 22, 0.35)',
  },
  substituido: {
    label: 'Substituído',
    color: '#3b82f6',
    bg: 'rgba(59, 130, 246, 0.12)',
    border: 'rgba(59, 130, 246, 0.35)',
  },
  inconsistente: {
    label: 'Inconsistência Detectada',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.15)',
    border: 'rgba(245, 158, 11, 0.45)',
  },
  adulterado: {
    label: 'Falha Criptográfica',
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.18)',
    border: 'rgba(239, 68, 68, 0.5)',
  },
  nao_encontrado: {
    label: 'Não Encontrado',
    color: '#64748b',
    bg: 'rgba(100, 116, 139, 0.12)',
    border: 'rgba(100, 116, 139, 0.35)',
  },
}

export function VerdictIcon({ verdict, size = 18 }: { verdict: ValidationVerdict; size?: number }) {
  switch (verdict) {
    case 'autentico':
      return <CheckCircle2 size={size} />
    case 'pendente':
    case 'substituido':
      return <Clock size={size} />
    case 'inconsistente':
      return <AlertTriangle size={size} />
    case 'cancelado':
    case 'estornado':
    case 'adulterado':
      return <ShieldAlert size={size} />
    default:
      return <XCircle size={size} />
  }
}

export function ValidationDossierModal({ item, onClose }: ValidationDossierModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  useEffect(() => {
    if (!item?.qrUrl) {
      setQrDataUrl(null)
      return
    }
    const target = item.qrUrl.startsWith('http')
      ? item.qrUrl
      : `${typeof window !== 'undefined' ? window.location.origin : ''}${item.qrUrl}`
    QRCode.toDataURL(target, {
      width: 180,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(null))
  }, [item])

  if (!item) return null

  const st = VERDICT_STYLE[item.verdict] || VERDICT_STYLE.nao_encontrado

  const copyText = (key: string, value: string) => {
    navigator.clipboard?.writeText(value)
    setCopiedKey(key)
    toast.success('Copiado para a área de transferência!')
    setTimeout(() => setCopiedKey(null), 1800)
  }

  const fmtDate = (iso?: string | null) => {
    if (!iso) return '—'
    const d = new Date(iso)
    if (isNaN(d.getTime())) return iso
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const fmtVal = (v: number | null) => {
    if (v === null || v === undefined) return null
    if (item.modulo === 'provas') return `${v.toFixed(2)} pts`
    return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  }

  const eventos: any[] = Array.isArray(item.metadados?.eventos) ? item.metadados.eventos : []
  const docsAnexos: any[] = Array.isArray(item.metadados?.docsAnexos) ? item.metadados.docsAnexos : []

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Dossiê de Validação"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 5800,
        background: 'rgba(2, 6, 23, 0.78)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 840,
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 20,
          background: 'hsl(var(--bg-surface))',
          border: '1px solid hsl(var(--border-subtle))',
          boxShadow: '0 28px 80px rgba(0, 0, 0, 0.55)',
          overflow: 'hidden',
        }}
      >
        <div style={{ height: 4, background: st.color }} />

        {/* Header */}
        <div
          style={{
            padding: '16px 22px',
            borderBottom: '1px solid hsl(var(--border-subtle))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 12,
                background: st.bg,
                border: `1px solid ${st.border}`,
                color: st.color,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <VerdictIcon verdict={item.verdict} size={22} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    padding: '2px 8px',
                    borderRadius: 99,
                    background: 'hsl(var(--bg-elevated))',
                    color: 'hsl(var(--text-secondary))',
                  }}
                >
                  {item.moduloLabel}
                </span>
                <code
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#38bdf8',
                    background: 'rgba(56, 189, 248, 0.1)',
                    padding: '2px 8px',
                    borderRadius: 6,
                  }}
                >
                  {item.protocolo}
                </code>
              </div>
              <h2 style={{ margin: '4px 0 0', fontSize: 16, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                {item.titulo}
              </h2>
            </div>
          </div>

          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 22, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Verdict & Integrity Banner */}
          <div
            style={{
              padding: '14px 16px',
              borderRadius: 14,
              background: st.bg,
              border: `1px solid ${st.border}`,
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ flex: 1, minWidth: 240 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: st.color, fontWeight: 800, fontSize: 14 }}>
                <VerdictIcon verdict={item.verdict} size={18} />
                {item.verdictLabel}
              </div>
              <div style={{ fontSize: 12.5, color: 'hsl(var(--text-secondary))', marginTop: 4, lineHeight: 1.5 }}>
                {item.verdictDetalhes}
              </div>
              <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))', marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={13} color={item.integridadeCalculada.integro === false ? '#ef4444' : '#10b981'} />
                <span>{item.integridadeCalculada.detalhe}</span>
              </div>
            </div>

            {qrDataUrl && (
              <div
                style={{
                  background: '#ffffff',
                  padding: 8,
                  borderRadius: 12,
                  border: '1px solid #cbd5e1',
                  textAlign: 'center',
                }}
              >
                <img src={qrDataUrl} alt="QR Code de Validação" width={96} height={96} style={{ display: 'block' }} />
                <div style={{ fontSize: 9.5, color: '#475569', fontWeight: 700, marginTop: 4 }}>QR Oficial</div>
              </div>
            )}
          </div>

          {/* Core Entity Details */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: 12,
            }}
          >
            <div style={{ padding: 12, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: 'hsl(var(--text-muted))', textTransform: 'uppercase' }}>
                Titular / Aluno / Colaborador
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'hsl(var(--text-primary))', marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                <User size={13} color="#60a5fa" /> {item.pessoaNome}
              </div>
              {item.pessoaSecundaria && (
                <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))', marginTop: 2 }}>{item.pessoaSecundaria}</div>
              )}
            </div>

            <div style={{ padding: 12, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: 'hsl(var(--text-muted))', textTransform: 'uppercase' }}>
                Documento & Status Original
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'hsl(var(--text-primary))', marginTop: 4 }}>
                {item.documentoMascarado}
              </div>
              <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))', marginTop: 2 }}>
                Status na origem: <strong>{item.statusOriginal}</strong>
              </div>
            </div>

            <div style={{ padding: 12, borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: 'hsl(var(--text-muted))', textTransform: 'uppercase' }}>
                Data / Valor / Origem IP
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'hsl(var(--text-primary))', marginTop: 4 }}>
                {fmtDate(item.dataEmissao)}
              </div>
              <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))', marginTop: 2, display: 'flex', gap: 10 }}>
                {fmtVal(item.valor) && <span style={{ color: '#10b981', fontWeight: 700 }}>{fmtVal(item.valor)}</span>}
                {item.ipAddress && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Globe size={11} /> {item.ipAddress}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Cryptographic Hashes & Tokens */}
          <div
            style={{
              padding: 16,
              borderRadius: 14,
              background: 'hsl(var(--bg-elevated))',
              border: '1px solid hsl(var(--border-subtle))',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 800, color: 'hsl(var(--text-primary))', marginBottom: 10 }}>
              <Fingerprint size={15} color="#38bdf8" />
              Chaves Criptográficas, Hashes SHA-256 e Tokens de Conferência
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {item.hashPrincipal && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'hsl(var(--bg-surface))',
                    border: '1px solid hsl(var(--border-subtle))',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>
                      Hash / Código Principal
                    </div>
                    <code style={{ fontSize: 11.5, color: '#34d399', wordBreak: 'break-all' }}>{item.hashPrincipal}</code>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => copyText('main', item.hashPrincipal!)}
                  >
                    {copiedKey === 'main' ? <Check size={13} color="#10b981" /> : <Copy size={13} />}
                  </button>
                </div>
              )}

              {item.hashesExtras.map((h, idx) => (
                <div
                  key={`${h.label}-${idx}`}
                  style={{
                    padding: '9px 12px',
                    borderRadius: 10,
                    background: 'hsl(var(--bg-surface))',
                    border: '1px solid hsl(var(--border-subtle))',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>{h.label}</div>
                    <code
                      style={{
                        fontSize: 11.5,
                        color: h.status === 'fail' ? '#f87171' : h.status === 'ok' ? '#34d399' : 'hsl(var(--text-secondary))',
                        wordBreak: 'break-all',
                      }}
                    >
                      {h.value}
                    </code>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm"
                    onClick={() => copyText(`extra-${idx}`, h.value)}
                  >
                    {copiedKey === `extra-${idx}` ? <Check size={13} color="#10b981" /> : <Copy size={13} />}
                  </button>
                </div>
              ))}

              {item.publicPortalUrl && (
                <div
                  style={{
                    padding: '9px 12px',
                    borderRadius: 10,
                    background: 'rgba(56, 189, 248, 0.08)',
                    border: '1px solid rgba(56, 189, 248, 0.25)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: '#38bdf8' }}>URL Pública do QR Code</div>
                    <code style={{ fontSize: 11.5, color: 'hsl(var(--text-primary))', wordBreak: 'break-all' }}>
                      {item.publicPortalUrl}
                    </code>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        copyText(
                          'url',
                          item.publicPortalUrl!.startsWith('http')
                            ? item.publicPortalUrl!
                            : `${window.location.origin}${item.publicPortalUrl}`
                        )
                      }
                    >
                      {copiedKey === 'url' ? <Check size={13} color="#10b981" /> : <Copy size={13} />} Copiar
                    </button>
                    <a
                      href={item.publicPortalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-primary btn-sm"
                    >
                      <ExternalLink size={13} /> Abrir Portal
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Anexos com SHA-256 (Matrículas Digitais) */}
          {docsAnexos.length > 0 && (
            <div
              style={{
                padding: 14,
                borderRadius: 14,
                background: 'hsl(var(--bg-elevated))',
                border: '1px solid hsl(var(--border-subtle))',
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                <FileCheck2 size={14} color="#10b981" /> Documentos Anexados Custodiados ({docsAnexos.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {docsAnexos.map((doc, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'hsl(var(--bg-surface))',
                      fontSize: 12,
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>{doc.nome || doc.tipo || `Anexo ${idx + 1}`}</span>
                    <code style={{ fontSize: 11, color: '#34d399' }}>SHA-256: {doc.hashSha256 || 'N/A'}</code>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Trilha de Auditoria (Contratos Digitais) */}
          {eventos.length > 0 && (
            <div
              style={{
                padding: 14,
                borderRadius: 14,
                background: 'hsl(var(--bg-elevated))',
                border: '1px solid hsl(var(--border-subtle))',
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Info size={14} color="#a78bfa" /> Cadeia de Custódia ({eventos.length} evento(s))
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {eventos.map((ev, idx) => (
                  <div
                    key={ev.id || idx}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 10,
                      background: 'hsl(var(--bg-surface))',
                      borderLeft: '3px solid #38bdf8',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ color: '#38bdf8' }}>{ev.evento}</strong>
                      <span style={{ color: 'hsl(var(--text-muted))', fontSize: 11 }}>
                        {fmtDate(ev.timestamp)} {ev.ip ? `• IP ${ev.ip}` : ''}
                      </span>
                    </div>
                    <div style={{ color: 'hsl(var(--text-secondary))', marginTop: 3 }}>{ev.descricao}</div>
                    {ev.hash && (
                      <code style={{ fontSize: 10.5, color: 'hsl(var(--text-muted))', display: 'block', marginTop: 4, wordBreak: 'break-all' }}>
                        Hash: {ev.hash}
                      </code>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

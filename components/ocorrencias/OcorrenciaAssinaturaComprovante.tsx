'use client'

import React, { useState } from 'react'
import { ShieldCheck, ShieldAlert, ChevronDown, Copy, Check, Printer } from 'lucide-react'

interface OcorrenciaAssinaturaComprovanteProps {
  ocorrencia: any
  compact?: boolean
}

export function OcorrenciaAssinaturaComprovante({
  ocorrencia,
  compact = false,
}: OcorrenciaAssinaturaComprovanteProps) {
  const sig = ocorrencia?.assinatura_digital || ocorrencia?.dados?.assinatura_digital
  const [expanded, setExpanded] = useState(false)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  if (!sig || typeof sig !== 'object') return null

  const isIntegrityValid = ocorrencia?.assinatura_integridade_ok !== false

  const handleCopy = (label: string, value?: string) => {
    if (!value || typeof navigator === 'undefined' || !navigator.clipboard) return
    navigator.clipboard.writeText(value).then(() => {
      setCopiedKey(label)
      setTimeout(() => setCopiedKey(null), 1800)
    }).catch(() => {})
  }

  const handlePrintReceipt = () => {
    if (typeof window === 'undefined') return
    const win = window.open('', '_blank')
    if (!win) return
    const esc = (s: any) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')

    win.document.write(`
      <html>
        <head>
          <title>Comprovante de Ciência Digital — ${esc(sig.protocolo)}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 32px; color: #0f172a; line-height: 1.55; max-width: 720px; margin: 0 auto; }
            .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: bold; background: #ecfdf5; color: #059669; border: 1px solid #a7f3d0; }
            h1 { font-size: 19px; margin: 8px 0 4px; }
            .sub { color: #475569; font-size: 12.5px; margin-bottom: 18px; }
            .box { border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px 16px; background: #f8fafc; margin-bottom: 14px; font-size: 12.5px; }
            .hash { font-family: monospace; font-size: 11px; word-break: break-all; background: #fff; border: 1px solid #e2e8f0; padding: 6px 8px; border-radius: 6px; margin-top: 4px; }
          </style>
        </head>
        <body>
          <span class="badge">${isIntegrityValid ? 'ASSINATURA DIGITAL VÁLIDA E ÍNTEGRA' : 'ALERTA DE INTEGRIDADE'}</span>
          <h1>Comprovante de Ciência Digital — Ocorrência Escolar</h1>
          <div class="sub">Protocolo: <strong>${esc(sig.protocolo)}</strong> • ${esc(sig.baseLegal)}</div>
          <div class="box">
            <strong>Signatário:</strong> ${esc(sig.signatarioNome)}<br/>
            <strong>CPF:</strong> ${esc(sig.signatarioCpfMascarado)}<br/>
            <strong>Data / Hora:</strong> ${esc(sig.dataHoraFormatada || sig.assinadoEm)}<br/>
            <strong>Arquivo Anexo Cientificado:</strong> ${esc(sig.anexoNome || '—')}<br/>
            <strong>Origem (IP / Dispositivo):</strong> ${esc(sig.ip)} • ${esc(sig.dispositivo)} (${esc(sig.sistemaOperacional)})
          </div>
          <div class="box">
            <div><strong>Hash SHA-256 da Assinatura:</strong><div class="hash">${esc(sig.assinaturaHashSha256)}</div></div>
            <div style="margin-top:8px"><strong>Hash SHA-256 do Documento/Relato:</strong><div class="hash">${esc(sig.documentoHashSha256)}</div></div>
            <div style="margin-top:8px"><strong>Hash SHA-256 do Arquivo Anexo (${sig.anexoHashTipo === 'arquivo_sha256' ? 'Binário do Arquivo' : 'Metadados'}):</strong><div class="hash">${esc(sig.anexoHashSha256)}</div></div>
            <div style="margin-top:8px"><strong>Selo HMAC-SHA256 do Servidor:</strong><div class="hash">${esc(sig.seloHmacSha256)}</div></div>
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `)
    win.document.close()
  }

  return (
    <div
      onClick={e => e.stopPropagation()}
      style={{
        marginTop: compact ? 8 : 10,
        borderRadius: 14,
        border: `1px solid ${isIntegrityValid ? '#a7f3d0' : '#fecaca'}`,
        background: isIntegrityValid ? '#f0fdf4' : '#fef2f2',
        padding: compact ? '10px 12px' : '12px 14px',
        fontSize: 12,
        color: '#1e293b',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {isIntegrityValid ? (
            <ShieldCheck size={15} color="#059669" style={{ flexShrink: 0 }} />
          ) : (
            <ShieldAlert size={15} color="#dc2626" style={{ flexShrink: 0 }} />
          )}
          <span style={{ fontWeight: 800, color: isIntegrityValid ? '#065f46' : '#991b1b', fontSize: 12 }}>
            {isIntegrityValid ? 'Assinatura Digital Comprovada' : 'Assinatura com Divergência de Integridade'}
          </span>
        </div>

        <span
          style={{
            fontSize: 10.5,
            fontWeight: 800,
            fontFamily: 'monospace',
            padding: '2px 8px',
            borderRadius: 999,
            background: '#ffffff',
            border: `1px solid ${isIntegrityValid ? '#a7f3d0' : '#fecaca'}`,
            color: isIntegrityValid ? '#047857' : '#b91c1c',
          }}
        >
          {sig.protocolo}
        </span>
      </div>

      <div style={{ marginTop: 6, color: '#334155', lineHeight: 1.5, fontSize: 11.5 }}>
        <div>
          <strong>{sig.signatarioNome}</strong> • CPF <strong>{sig.signatarioCpfMascarado}</strong>
        </div>
        <div style={{ color: '#475569' }}>
          Assinado em {sig.dataHoraFormatada || sig.assinadoEm}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setExpanded(prev => !prev)}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            color: isIntegrityValid ? '#047857' : '#b91c1c',
            fontSize: 11.5,
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
          }}
        >
          <span>{expanded ? 'Ocultar hashes e auditoria' : 'Ver hashes e validade'}</span>
          <ChevronDown
            size={13}
            style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}
          />
        </button>

        <button
          type="button"
          onClick={handlePrintReceipt}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '4px 9px',
            borderRadius: 8,
            border: `1px solid ${isIntegrityValid ? '#a7f3d0' : '#fecaca'}`,
            background: '#ffffff',
            color: '#334155',
            fontSize: 11,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <Printer size={12} />
          <span>Comprovante</span>
        </button>
      </div>

      {expanded && (
        <div
          style={{
            marginTop: 10,
            paddingTop: 10,
            borderTop: `1px dashed ${isIntegrityValid ? '#a7f3d0' : '#fecaca'}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 7,
            fontSize: 11,
          }}
        >
          {[
            { key: 'sig', label: 'Hash SHA-256 da Assinatura', value: sig.assinaturaHashSha256 },
            { key: 'doc', label: 'Hash SHA-256 do Documento', value: sig.documentoHashSha256 },
            {
              key: 'anexo',
              label: `Hash SHA-256 do Anexo (${sig.anexoHashTipo === 'arquivo_sha256' ? 'Arquivo Binário' : 'Metadados'})`,
              value: sig.anexoHashSha256,
            },
            { key: 'hmac', label: 'Selo HMAC-SHA256', value: sig.seloHmacSha256 },
          ].map(item => (
            <div key={item.key} style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '6px 8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 2 }}>
                <span style={{ fontWeight: 700, color: '#475569' }}>{item.label}</span>
                {item.value && (
                  <button
                    type="button"
                    onClick={() => handleCopy(item.key, item.value)}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      color: copiedKey === item.key ? '#059669' : '#64748b',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      fontSize: 10.5,
                      fontWeight: 700,
                    }}
                  >
                    {copiedKey === item.key ? <Check size={11} /> : <Copy size={11} />}
                    <span>{copiedKey === item.key ? 'Copiado' : 'Copiar'}</span>
                  </button>
                )}
              </div>
              <div style={{ fontFamily: 'monospace', fontSize: 10, color: '#0f172a', wordBreak: 'break-all' }}>
                {item.value || '—'}
              </div>
            </div>
          ))}

          <div style={{ color: '#475569', lineHeight: 1.45 }}>
            <div>
              <strong>Origem:</strong> IP {sig.ip || '—'} • {sig.dispositivo || 'Dispositivo'} ({sig.sistemaOperacional || 'SO'} / {sig.navegador || 'Navegador'})
            </div>
            <div>
              <strong>Validade Jurídica:</strong> {sig.baseLegal || 'MP nº 2.200-2/2001 e Lei nº 14.063/2020'}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

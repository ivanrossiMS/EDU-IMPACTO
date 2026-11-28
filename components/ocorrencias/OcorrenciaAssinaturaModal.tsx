'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { ShieldCheck, FileText, Paperclip, Lock, X, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react'
import Portal from '@/components/Portal'
import { formatarCPF, validarCPF } from '@/lib/contracts/sealUtils'
import { getOcorrenciaAnexo } from '@/lib/utils/ocorrenciaAnexo'

interface OcorrenciaAssinaturaModalProps {
  isOpen: boolean
  ocorrencia: any | null
  responsavelNome?: string
  isSubmitting?: boolean
  errorMessage?: string | null
  onClose: () => void
  onConfirm: (cpfFormatted: string) => void
}

export function OcorrenciaAssinaturaModal({
  isOpen,
  ocorrencia,
  responsavelNome = 'Responsável',
  isSubmitting = false,
  errorMessage = null,
  onClose,
  onConfirm,
}: OcorrenciaAssinaturaModalProps) {
  const [cpf, setCpf] = useState('')
  const [accepted, setAccepted] = useState(false)

  useEffect(() => {
    if (isOpen) {
      setCpf('')
      setAccepted(false)
    }
  }, [isOpen, ocorrencia?.id])

  const anexo = useMemo(() => (ocorrencia ? getOcorrenciaAnexo(ocorrencia) : null), [ocorrencia])
  const cpfDigits = cpf.replace(/\D/g, '')
  const isCpfComplete = cpfDigits.length === 11
  const isCpfValid = useMemo(() => (isCpfComplete ? validarCPF(cpfDigits) : false), [isCpfComplete, cpfDigits])

  if (!isOpen || !ocorrencia) return null

  const canSubmit = isCpfValid && accepted && !isSubmitting

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    onConfirm(formatarCPF(cpfDigits))
  }

  return (
    <Portal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="oc-sign-modal-title"
        onClick={() => !isSubmitting && onClose()}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          zIndex: 100020,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 'max(54px, calc(env(safe-area-inset-top, 0px) + 16px)) 16px max(24px, calc(env(safe-area-inset-bottom, 0px) + 16px)) 16px',
        }}
      >
        <div
          onClick={e => e.stopPropagation()}
          style={{
            width: '100%',
            maxWidth: 440,
            background: '#ffffff',
            borderRadius: 24,
            overflow: 'hidden',
            boxShadow: '0 24px 60px rgba(15, 23, 42, 0.28)',
            border: '1px solid rgba(226, 232, 240, 0.9)',
            fontFamily: 'Outfit, Inter, sans-serif',
          }}
        >
          {/* Header */}
          <div
            style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #312e81 55%, #6d28d9 100%)',
              padding: '18px 20px',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  background: 'rgba(255,255,255,0.14)',
                  border: '1px solid rgba(255,255,255,0.22)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <ShieldCheck size={20} color="#a7f3d0" />
              </div>
              <div>
                <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#c4b5fd' }}>
                  Assinatura Digital Comprovada
                </div>
                <h2 id="oc-sign-modal-title" style={{ margin: '2px 0 0 0', fontSize: 17, fontWeight: 800, color: '#ffffff' }}>
                  Confirmar Ciência com CPF
                </h2>
              </div>
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              aria-label="Fechar modal de assinatura"
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.2)',
                background: 'rgba(255,255,255,0.1)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                flexShrink: 0,
              }}
            >
              <X size={17} />
            </button>
          </div>

          <form onSubmit={handleSubmit} style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Resumo do documento anexo */}
            {anexo && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: '#f5f3ff',
                  border: '1px solid #ddd6fe',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 9,
                    background: '#ede9fe',
                    color: '#6d28d9',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {anexo.kind === 'pdf' ? <FileText size={16} /> : <Paperclip size={16} />}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: '#5b21b6', textTransform: 'uppercase' }}>
                    Arquivo Vinculado à Ciência
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: '#0f172a',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {anexo.name} {anexo.sizeLabel ? `(${anexo.sizeLabel})` : ''}
                  </div>
                </div>
              </div>
            )}

            {/* Assinante */}
            <div style={{ fontSize: 12.5, color: '#475569' }}>
              Responsável assinante: <strong style={{ color: '#0f172a' }}>{responsavelNome}</strong>
            </div>

            {/* Campo CPF */}
            <div>
              <label
                htmlFor="oc-sign-cpf"
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  fontWeight: 800,
                  color: '#334155',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  marginBottom: 6,
                }}
              >
                CPF do Responsável <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                id="oc-sign-cpf"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                maxLength={14}
                value={cpf}
                onChange={e => setCpf(formatarCPF(e.target.value))}
                placeholder="000.000.000-00"
                disabled={isSubmitting}
                style={{
                  width: '100%',
                  height: 46,
                  padding: '0 14px',
                  borderRadius: 12,
                  border: `1.5px solid ${
                    isCpfComplete ? (isCpfValid ? '#10b981' : '#ef4444') : '#cbd5e1'
                  }`,
                  background: '#f8fafc',
                  fontSize: 16,
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  color: '#0f172a',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              <div style={{ marginTop: 6, fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 5 }}>
                {isCpfComplete ? (
                  isCpfValid ? (
                    <span style={{ color: '#059669', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <CheckCircle2 size={13} /> CPF válido
                    </span>
                  ) : (
                    <span style={{ color: '#dc2626', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <AlertCircle size={13} /> CPF inválido. Confira os 11 dígitos.
                    </span>
                  )
                ) : (
                  <span style={{ color: '#64748b' }}>Obrigatório para gerar o selo criptográfico SHA-256.</span>
                )}
              </div>
            </div>

            {/* Declaração */}
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 12,
                background: accepted ? '#ecfdf5' : '#f8fafc',
                border: `1px solid ${accepted ? '#a7f3d0' : '#e2e8f0'}`,
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={accepted}
                disabled={isSubmitting}
                onChange={e => setAccepted(e.target.checked)}
                style={{ marginTop: 2, width: 16, height: 16, accentColor: '#059669', cursor: 'pointer', flexShrink: 0 }}
              />
              <span style={{ fontSize: 12, color: '#334155', lineHeight: 1.45, fontWeight: 600 }}>
                Declaro que li o relato pedagógico e o arquivo anexo, confirmando minha ciência com assinatura digital (MP nº 2.200-2/2001).
              </span>
            </label>

            {errorMessage && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  fontSize: 12,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Rodapé informativo */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#64748b' }}>
              <Lock size={12} style={{ flexShrink: 0 }} />
              <span>Gera protocolo único, hash SHA-256 do arquivo e selo HMAC-SHA256 com data, hora e IP.</span>
            </div>

            {/* Ações */}
            <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                style={{
                  flex: 1,
                  height: 42,
                  borderRadius: 12,
                  border: '1px solid #e2e8f0',
                  background: '#ffffff',
                  color: '#475569',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: isSubmitting ? 'not-allowed' : 'pointer',
                }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                style={{
                  flex: 2,
                  height: 42,
                  borderRadius: 12,
                  border: 'none',
                  background: canSubmit
                    ? 'linear-gradient(135deg, #059669 0%, #10b981 100%)'
                    : '#cbd5e1',
                  color: '#ffffff',
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: canSubmit ? 'pointer' : 'not-allowed',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 7,
                  boxShadow: canSubmit ? '0 8px 18px rgba(16, 185, 129, 0.28)' : 'none',
                }}
              >
                {isSubmitting ? <Loader2 size={15} className="spin-animation" /> : <ShieldCheck size={16} />}
                <span>{isSubmitting ? 'Assinando...' : 'Assinar Digitalmente'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </Portal>
  )
}

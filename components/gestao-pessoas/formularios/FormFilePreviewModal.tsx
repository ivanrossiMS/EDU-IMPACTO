'use client'

import React, { useEffect } from 'react'
import {
  X,
  Download,
  ExternalLink,
  FileText,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  FileSpreadsheet,
  FileArchive,
  File as FileIcon,
} from 'lucide-react'
import { FormFileAttachment } from '@/lib/gestao-pessoas/formulariosTypes'
import {
  buildFormAttachmentDownloadUrl,
  canPreviewInline,
  formatBytes,
  getFileExtension,
} from '@/lib/gestao-pessoas/formFileUtils'

export interface PreviewAttachmentContext {
  attachment: FormFileAttachment
  formId: string
  responseId?: string
  respondentName?: string
  respondentEmail?: string
  submittedAt?: string
  fieldTitle?: string
  localObjectUrl?: string
}

interface FormFilePreviewModalProps {
  item: PreviewAttachmentContext | null
  onClose: () => void
  onPrev?: () => void
  onNext?: () => void
  hasPrev?: boolean
  hasNext?: boolean
  positionLabel?: string
}

export function getFileBadgeMeta(fileName: string, mimeType?: string) {
  const ext = getFileExtension(fileName)
  const mime = String(mimeType || '').toLowerCase()
  if (ext === '.pdf' || mime === 'application/pdf') {
    return { label: 'PDF', color: '#dc2626', bg: '#fef2f2', border: '#fecaca', Icon: FileText }
  }
  if (ext === '.doc' || ext === '.docx' || mime.includes('word')) {
    return { label: 'WORD', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe', Icon: FileText }
  }
  if (ext === '.xls' || ext === '.xlsx' || ext === '.csv' || mime.includes('spreadsheet') || mime.includes('excel')) {
    return { label: ext.replace('.', '').toUpperCase() || 'XLS', color: '#059669', bg: '#ecfdf5', border: '#a7f3d0', Icon: FileSpreadsheet }
  }
  if (mime.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif'].includes(ext)) {
    return { label: 'IMG', color: '#7c3aed', bg: '#f5f3ff', border: '#ddd6fe', Icon: ImageIcon }
  }
  if (ext === '.zip' || mime.includes('zip')) {
    return { label: 'ZIP', color: '#d97706', bg: '#fffbeb', border: '#fde68a', Icon: FileArchive }
  }
  return { label: ext.replace('.', '').toUpperCase() || 'ARQ', color: '#475569', bg: '#f1f5f9', border: '#cbd5e1', Icon: FileIcon }
}

export function FormFilePreviewModal({
  item,
  onClose,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
  positionLabel,
}: FormFilePreviewModalProps) {
  useEffect(() => {
    if (!item) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft' && hasPrev && onPrev) onPrev()
      if (e.key === 'ArrowRight' && hasNext && onNext) onNext()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [item, onClose, onPrev, onNext, hasPrev, hasNext])

  if (!item) return null

  const { attachment, formId, responseId, respondentName, respondentEmail, submittedAt, fieldTitle, localObjectUrl } = item
  const badge = getFileBadgeMeta(attachment.name, attachment.type)
  const isImage = badge.label === 'IMG'
  const isPdf = badge.label === 'PDF'
  const supportsInline = canPreviewInline(attachment)

  const inlineUrl =
    localObjectUrl ||
    buildFormAttachmentDownloadUrl(formId, attachment, {
      disposition: 'inline',
      responseId,
    })

  const downloadUrl =
    localObjectUrl ||
    buildFormAttachmentDownloadUrl(formId, attachment, {
      disposition: 'attachment',
      responseId,
    })

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Visualizar arquivo ${attachment.name}`}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 980,
          height: supportsInline ? '88vh' : 'auto',
          maxHeight: '92vh',
          background: '#ffffff',
          borderRadius: 22,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 60px rgba(15, 23, 42, 0.35)',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 20px',
            borderBottom: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: badge.bg,
                border: `1px solid ${badge.border}`,
                color: badge.color,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                fontWeight: 900,
                fontSize: 11,
              }}
            >
              <badge.Icon size={20} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 800,
                  color: '#0f172a',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={attachment.name}
              >
                {attachment.name}
              </div>
              <div style={{ fontSize: 12, color: '#64748b', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span>{formatBytes(attachment.size)}</span>
                {respondentName && <span>• <strong>{respondentName}</strong></span>}
                {respondentEmail && <span>({respondentEmail})</span>}
                {fieldTitle && <span>• {fieldTitle}</span>}
                {submittedAt && <span>• {new Date(submittedAt).toLocaleDateString('pt-BR')}</span>}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {(onPrev || onNext) && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginRight: 4 }}>
                <button
                  type="button"
                  disabled={!hasPrev}
                  onClick={onPrev}
                  aria-label="Anexo anterior"
                  style={{
                    padding: '7px 10px',
                    borderRadius: 9,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: hasPrev ? '#0f172a' : '#cbd5e1',
                    cursor: hasPrev ? 'pointer' : 'not-allowed',
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  <ChevronLeft size={16} />
                </button>
                {positionLabel && (
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#475569', padding: '0 4px' }}>
                    {positionLabel}
                  </span>
                )}
                <button
                  type="button"
                  disabled={!hasNext}
                  onClick={onNext}
                  aria-label="Próximo anexo"
                  style={{
                    padding: '7px 10px',
                    borderRadius: 9,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: hasNext ? '#0f172a' : '#cbd5e1',
                    cursor: hasNext ? 'pointer' : 'not-allowed',
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}

            {supportsInline && !localObjectUrl && (
              <a
                href={inlineUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 13px',
                  borderRadius: 10,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#334155',
                  fontSize: 12.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                <ExternalLink size={14} /> Abrir em Nova Aba
              </a>
            )}

            <a
              href={downloadUrl}
              download={attachment.name}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 14px',
                borderRadius: 10,
                border: 'none',
                background: '#4f46e5',
                color: '#ffffff',
                fontSize: 12.5,
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              <Download size={14} /> Baixar Arquivo
            </a>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar visualizador"
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div
          style={{
            flex: 1,
            background: '#0f172a08',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'auto',
            minHeight: supportsInline ? 360 : 240,
          }}
        >
          {isPdf ? (
            <iframe
              src={inlineUrl}
              title={`Pré-visualização de ${attachment.name}`}
              style={{ width: '100%', height: '100%', border: 'none', background: '#525659' }}
            />
          ) : isImage ? (
            <img
              src={inlineUrl}
              alt={attachment.name}
              style={{
                maxWidth: '94%',
                maxHeight: '94%',
                objectFit: 'contain',
                borderRadius: 12,
                boxShadow: '0 10px 30px rgba(15, 23, 42, 0.12)',
              }}
            />
          ) : (
            <div style={{ padding: 40, textAlign: 'center', maxWidth: 460 }}>
              <div
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: 20,
                  background: badge.bg,
                  border: `1.5px solid ${badge.border}`,
                  color: badge.color,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 16,
                }}
              >
                <badge.Icon size={34} />
              </div>
              <h3 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800, color: '#0f172a' }}>
                {attachment.name}
              </h3>
              <p style={{ margin: '0 0 20px', fontSize: 13.5, color: '#64748b', lineHeight: 1.5 }}>
                Este formato ({badge.label}) não possui visualização embutida direta no navegador. Clique abaixo para baixar e abrir o documento com segurança.
              </p>
              <a
                href={downloadUrl}
                download={attachment.name}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '12px 24px',
                  borderRadius: 12,
                  background: '#4f46e5',
                  color: '#ffffff',
                  fontSize: 14,
                  fontWeight: 800,
                  textDecoration: 'none',
                }}
              >
                <Download size={17} /> Baixar {badge.label} ({formatBytes(attachment.size)})
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

'use client'

import React, { useState } from 'react'
import {
  Paperclip,
  FileText,
  Download,
  Maximize2,
  Image as ImageIcon,
  Film,
  Music,
  Eye,
} from 'lucide-react'
import {
  getOcorrenciaAnexo,
  openOcorrenciaAnexoExternally,
} from '@/lib/utils/ocorrenciaAnexo'
import { OcorrenciaAnexoModal } from '@/components/ocorrencias/OcorrenciaAnexoModal'

interface OcorrenciaAnexoCardProps {
  ocorrencia: any
  variant?: 'aurora' | 'clean'
  compact?: boolean
  label?: string
  canSign?: boolean
  isSigned?: boolean
  isSigning?: boolean
  onRequestSign?: () => void
}

export function OcorrenciaAnexoCard({
  ocorrencia,
  variant = 'aurora',
  compact = false,
  label = 'Anexo',
  canSign = false,
  isSigned = false,
  isSigning = false,
  onRequestSign,
}: OcorrenciaAnexoCardProps) {
  const anexo = getOcorrenciaAnexo(ocorrencia)
  const [modalOpen, setModalOpen] = useState(false)
  const [imageLoadFailed, setImageLoadFailed] = useState(false)

  if (!anexo) return null

  const isAurora = variant === 'aurora'

  const handleOpenModal = (e: React.MouseEvent) => {
    e.stopPropagation()
    setModalOpen(true)
  }

  const handleQuickDownload = (e: React.MouseEvent) => {
    e.stopPropagation()
    openOcorrenciaAnexoExternally(anexo.url, anexo.name, true)
  }

  const containerStyle: React.CSSProperties = isAurora
    ? {
        borderRadius: 16,
        border: '1px solid #ede9fe',
        background: '#faf8ff',
        overflow: 'hidden',
        marginBottom: compact ? 10 : 14,
      }
    : {
        borderRadius: 14,
        border: '1px solid #bae6fd',
        background: '#f0f9ff',
        overflow: 'hidden',
        marginTop: compact ? 8 : 10,
      }

  const accentColor = isAurora ? '#5b21b6' : '#0369a1'
  const iconBg =
    anexo.kind === 'pdf'
      ? '#fef2f2'
      : isAurora
        ? '#f3e8ff'
        : '#e0f2fe'
  const iconColor =
    anexo.kind === 'pdf'
      ? '#dc2626'
      : accentColor
  const buttonPrimaryBg = isAurora
    ? 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)'
    : '#0284c7'

  const typeLabel =
    anexo.kind === 'pdf'
      ? 'PDF'
      : anexo.kind === 'image'
        ? 'Imagem'
        : anexo.kind === 'video'
          ? 'Vídeo'
          : anexo.kind === 'audio'
            ? 'Áudio'
            : anexo.extension || 'Arquivo'

  const metaLine = [typeLabel, anexo.sizeLabel].filter(Boolean).join(' • ')

  return (
    <>
      <div style={containerStyle} onClick={(e) => e.stopPropagation()}>
        {anexo.kind === 'image' && !imageLoadFailed ? (
          <div>
            <div
              onClick={handleOpenModal}
              style={{
                background: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                position: 'relative',
              }}
            >
              <img
                src={anexo.url}
                alt={anexo.name}
                loading="lazy"
                onError={() => setImageLoadFailed(true)}
                style={{
                  width: '100%',
                  maxHeight: compact ? 200 : 280,
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            </div>

            <div
              onClick={handleOpenModal}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: compact ? '8px 12px' : '10px 14px',
                borderTop: `1px solid ${isAurora ? '#ede9fe' : '#bae6fd'}`,
                background: '#ffffff',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                <ImageIcon size={14} color={accentColor} style={{ flexShrink: 0 }} />
                <div style={{ minWidth: 0 }}>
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
                    {anexo.name}
                  </div>
                  <div style={{ fontSize: 11, color: '#64748b' }}>
                    {metaLine} • Toque para ampliar
                  </div>
                </div>
              </div>

              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '6px 11px',
                  borderRadius: 10,
                  background: buttonPrimaryBg,
                  color: '#ffffff',
                  fontSize: 11.5,
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                <Maximize2 size={12} />
                Abrir
              </span>
            </div>
          </div>
        ) : anexo.kind === 'video' ? (
          <div>
            <div style={{ background: '#0f172a' }}>
              <video
                src={anexo.url}
                controls
                playsInline
                preload="metadata"
                style={{
                  width: '100%',
                  maxHeight: compact ? 200 : 280,
                  display: 'block',
                  objectFit: 'contain',
                }}
                onClick={(e) => e.stopPropagation()}
              />
            </div>
            <div
              onClick={handleOpenModal}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: compact ? '8px 12px' : '10px 14px',
                background: '#ffffff',
                borderTop: `1px solid ${isAurora ? '#ede9fe' : '#bae6fd'}`,
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                <Film size={14} color={accentColor} style={{ flexShrink: 0 }} />
                <div style={{ minWidth: 0 }}>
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
                    {anexo.name}
                  </div>
                  {metaLine && <div style={{ fontSize: 11, color: '#64748b' }}>{metaLine}</div>}
                </div>
              </div>

              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '6px 11px',
                  borderRadius: 10,
                  background: buttonPrimaryBg,
                  color: '#ffffff',
                  fontSize: 11.5,
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                <Maximize2 size={12} />
                Abrir
              </span>
            </div>
          </div>
        ) : anexo.kind === 'audio' ? (
          <div style={{ padding: compact ? '10px 12px' : '12px 14px', background: '#ffffff' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
                <Music size={14} color={accentColor} style={{ flexShrink: 0 }} />
                <span
                  style={{
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: '#0f172a',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {anexo.name}
                </span>
              </div>
              <button
                type="button"
                onClick={handleOpenModal}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '5px 10px',
                  borderRadius: 8,
                  border: 'none',
                  background: buttonPrimaryBg,
                  color: '#fff',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <Eye size={12} />
                Abrir
              </button>
            </div>
            <audio controls src={anexo.url} style={{ width: '100%', height: 38 }} />
          </div>
        ) : (
          /* PDF or generic document: sleek 1-row lightweight card */
          <div
            onClick={handleOpenModal}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setModalOpen(true)
              }
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: compact ? '10px 12px' : '12px 14px',
              background: '#ffffff',
              cursor: 'pointer',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 11,
                  background: iconBg,
                  color: iconColor,
                  border: `1px solid ${anexo.kind === 'pdf' ? '#fecaca' : isAurora ? '#e9d5ff' : '#bae6fd'}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  fontWeight: 800,
                  fontSize: 10,
                }}
              >
                {anexo.kind === 'pdf' ? (
                  <FileText size={18} />
                ) : (
                  <Paperclip size={16} />
                )}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: '#0f172a',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={anexo.name}
                >
                  {anexo.name}
                </div>
                <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                  {label} • {metaLine}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              {!isAurora && (
                <button
                  type="button"
                  onClick={handleQuickDownload}
                  title="Baixar arquivo"
                  aria-label="Baixar arquivo"
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    color: '#334155',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <Download size={14} />
                </button>
              )}

              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '7px 12px',
                  borderRadius: 10,
                  background: buttonPrimaryBg,
                  color: '#ffffff',
                  fontSize: 12,
                  fontWeight: 700,
                  boxShadow: isAurora ? '0 3px 8px rgba(79, 70, 229, 0.22)' : 'none',
                }}
              >
                <Eye size={13} />
                <span>Abrir</span>
              </span>
            </div>
          </div>
        )}
      </div>

      {modalOpen && (
        <OcorrenciaAnexoModal
          anexo={anexo}
          onClose={() => setModalOpen(false)}
          canSign={canSign}
          isSigned={isSigned}
          isSigning={isSigning}
          onRequestSign={onRequestSign}
        />
      )}
    </>
  )
}

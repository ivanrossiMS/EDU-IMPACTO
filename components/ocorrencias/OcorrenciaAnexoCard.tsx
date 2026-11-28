'use client'

import React, { useState } from 'react'
import {
  Paperclip,
  FileText,
  Download,
  ExternalLink,
  Maximize2,
  X,
  Image as ImageIcon,
  Film,
  Music,
  Eye,
} from 'lucide-react'
import Portal from '@/components/Portal'
import { ImagePinchZoomModal } from '@/components/agenda/ImagePinchZoomModal'
import {
  getOcorrenciaAnexo,
  openOcorrenciaAnexoExternally,
} from '@/lib/utils/ocorrenciaAnexo'

interface OcorrenciaAnexoCardProps {
  ocorrencia: any
  variant?: 'aurora' | 'clean'
  compact?: boolean
  label?: string
}

export function OcorrenciaAnexoCard({
  ocorrencia,
  variant = 'aurora',
  compact = false,
  label = 'Anexo / Evidência',
}: OcorrenciaAnexoCardProps) {
  const anexo = getOcorrenciaAnexo(ocorrencia)
  const [zoomImageSrc, setZoomImageSrc] = useState<string | null>(null)
  const [maximizedVideoSrc, setMaximizedVideoSrc] = useState<string | null>(null)
  const [maximizedPdfSrc, setMaximizedPdfSrc] = useState<string | null>(null)
  const [imageLoadFailed, setImageLoadFailed] = useState(false)

  if (!anexo) return null

  const isAurora = variant === 'aurora'
  const isCapacitor = typeof window !== 'undefined' && Boolean((window as any).Capacitor)

  const handleOpenOrPreview = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (anexo.kind === 'image' && !imageLoadFailed) {
      setZoomImageSrc(anexo.url)
      return
    }
    if (anexo.kind === 'video') {
      setMaximizedVideoSrc(anexo.url)
      return
    }
    if (anexo.kind === 'pdf' && !isCapacitor) {
      setMaximizedPdfSrc(anexo.url)
      return
    }
    openOcorrenciaAnexoExternally(anexo.url, anexo.name, false)
  }

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation()
    openOcorrenciaAnexoExternally(anexo.url, anexo.name, true)
  }

  const containerStyle: React.CSSProperties = isAurora
    ? {
        borderRadius: 16,
        border: '1px solid #e9d5ff',
        background: 'linear-gradient(135deg, #faf5ff 0%, #ffffff 100%)',
        overflow: 'hidden',
        marginBottom: compact ? 10 : 16,
      }
    : {
        borderRadius: 14,
        border: '1px solid #bae6fd',
        background: '#f0f9ff',
        overflow: 'hidden',
        marginTop: compact ? 8 : 10,
      }

  const headerAccent = isAurora ? '#6d28d9' : '#0369a1'
  const headerBadgeBg = isAurora ? '#f3e8ff' : '#e0f2fe'
  const buttonPrimaryBg = isAurora
    ? 'linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%)'
    : '#0284c7'

  return (
    <>
      <div style={containerStyle} onClick={e => e.stopPropagation()}>
        {/* Header strip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: compact ? '8px 12px' : '10px 14px',
            borderBottom: `1px solid ${isAurora ? '#f3e8ff' : '#bae6fd'}`,
            background: isAurora ? 'rgba(243, 232, 255, 0.38)' : 'rgba(224, 242, 254, 0.45)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
            <span
              style={{
                width: 24,
                height: 24,
                borderRadius: 7,
                background: headerBadgeBg,
                color: headerAccent,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {anexo.kind === 'image' ? (
                <ImageIcon size={13} />
              ) : anexo.kind === 'video' ? (
                <Film size={13} />
              ) : anexo.kind === 'audio' ? (
                <Music size={13} />
              ) : anexo.kind === 'pdf' ? (
                <FileText size={13} />
              ) : (
                <Paperclip size={13} />
              )}
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: headerAccent,
                whiteSpace: 'nowrap',
              }}
            >
              {label}
            </span>
          </div>

          {anexo.sizeLabel && (
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 700,
                color: '#64748b',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                padding: '2px 7px',
                borderRadius: 999,
                flexShrink: 0,
              }}
            >
              {anexo.sizeLabel}
            </span>
          )}
        </div>

        {/* Body by media type */}
        {anexo.kind === 'image' && !imageLoadFailed ? (
          <div>
            <div
              onClick={handleOpenOrPreview}
              onTouchStart={e => {
                if (e.touches.length === 2) {
                  e.preventDefault()
                  setZoomImageSrc(anexo.url)
                }
              }}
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
                  maxHeight: compact ? 220 : 320,
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: compact ? '8px 12px' : '10px 14px',
                borderTop: `1px solid ${isAurora ? '#f3e8ff' : '#bae6fd'}`,
                background: '#ffffff',
                flexWrap: 'wrap',
              }}
            >
              <button
                type="button"
                onClick={handleOpenOrPreview}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  color: headerAccent,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  minWidth: 0,
                  flex: 1,
                  textAlign: 'left',
                }}
              >
                <Maximize2 size={13} style={{ flexShrink: 0 }} />
                <span
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Toque para ampliar • {anexo.name}
                </span>
              </button>

              <button
                type="button"
                onClick={handleDownload}
                title="Baixar imagem"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '5px 10px',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  color: '#334155',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <Download size={12} />
                <span>Baixar</span>
              </button>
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
                  maxHeight: compact ? 220 : 320,
                  display: 'block',
                  objectFit: 'contain',
                }}
                onClick={e => e.stopPropagation()}
              />
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: compact ? '8px 12px' : '10px 14px',
                background: '#ffffff',
                borderTop: `1px solid ${isAurora ? '#f3e8ff' : '#bae6fd'}`,
              }}
            >
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#334155',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  minWidth: 0,
                  flex: 1,
                }}
              >
                {anexo.name}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={handleOpenOrPreview}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '5px 10px',
                    borderRadius: 8,
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    color: headerAccent,
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Maximize2 size={12} />
                  <span>Ampliar</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '5px 10px',
                    borderRadius: 8,
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    color: '#334155',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Download size={12} />
                </button>
              </div>
            </div>
          </div>
        ) : anexo.kind === 'audio' ? (
          <div style={{ padding: compact ? '10px 12px' : '12px 14px', background: '#ffffff' }}>
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 700,
                color: '#0f172a',
                marginBottom: 8,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {anexo.name}
            </div>
            <audio controls src={anexo.url} style={{ width: '100%', height: 38 }} />
          </div>
        ) : (
          /* PDF or generic document */
          <div
            onClick={handleOpenOrPreview}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: compact ? '10px 12px' : '12px 14px',
              background: '#ffffff',
              cursor: 'pointer',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '1 1 180px' }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: anexo.kind === 'pdf' ? '#fef2f2' : headerBadgeBg,
                  color: anexo.kind === 'pdf' ? '#dc2626' : headerAccent,
                  border: `1px solid ${anexo.kind === 'pdf' ? '#fecaca' : isAurora ? '#e9d5ff' : '#bae6fd'}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  fontWeight: 800,
                  fontSize: 10,
                }}
              >
                {anexo.kind === 'pdf' ? <FileText size={18} /> : <span>{anexo.extension.slice(0, 4)}</span>}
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
                <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 1 }}>
                  {anexo.kind === 'pdf'
                    ? 'Documento PDF anexado pela escola'
                    : `Arquivo ${anexo.extension} anexado pela escola`}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <button
                type="button"
                onClick={handleOpenOrPreview}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '7px 12px',
                  borderRadius: 10,
                  border: 'none',
                  background: buttonPrimaryBg,
                  color: '#ffffff',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: isAurora ? '0 4px 10px rgba(124, 58, 237, 0.22)' : 'none',
                }}
              >
                {anexo.kind === 'pdf' && !isCapacitor ? <Eye size={13} /> : <ExternalLink size={13} />}
                <span>{anexo.kind === 'pdf' && !isCapacitor ? 'Visualizar' : 'Abrir'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownload}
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
            </div>
          </div>
        )}
      </div>

      {/* Modal de Imagem Maximizada com Pinch Zoom */}
      {zoomImageSrc && (
        <ImagePinchZoomModal
          src={zoomImageSrc}
          alt={anexo.name}
          onClose={() => setZoomImageSrc(null)}
        />
      )}

      {/* Modal de Vídeo */}
      {maximizedVideoSrc && (
        <Portal>
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.92)',
              zIndex: 100000,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 16,
            }}
            onClick={() => setMaximizedVideoSrc(null)}
          >
            <button
              type="button"
              onClick={e => {
                e.stopPropagation()
                setMaximizedVideoSrc(null)
              }}
              aria-label="Fechar vídeo"
              style={{
                position: 'absolute',
                top: 'max(24px, calc(env(safe-area-inset-top, 0px) + 16px))',
                right: 'max(24px, calc(env(safe-area-inset-right, 0px) + 16px))',
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: 'rgba(15,23,42,0.85)',
                border: '1.5px solid rgba(255,255,255,0.5)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                zIndex: 100001,
              }}
            >
              <X size={22} />
            </button>
            <video
              src={maximizedVideoSrc}
              controls
              autoPlay
              playsInline
              onClick={e => e.stopPropagation()}
              style={{
                maxWidth: '95vw',
                maxHeight: '88vh',
                borderRadius: 16,
                background: '#000',
                boxShadow: '0 24px 64px rgba(0,0,0,0.75)',
              }}
            />
          </div>
        </Portal>
      )}

      {/* Modal de PDF */}
      {maximizedPdfSrc && (
        <Portal>
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.9)',
              zIndex: 100000,
              display: 'flex',
              flexDirection: 'column',
              padding: 'max(14px, calc(env(safe-area-inset-top, 0px) + 12px)) 12px max(14px, calc(env(safe-area-inset-bottom, 0px) + 12px)) 12px',
            }}
            onClick={() => setMaximizedPdfSrc(null)}
          >
            <div
              onClick={e => e.stopPropagation()}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                maxWidth: 1040,
                width: '100%',
                margin: '0 auto 10px auto',
                padding: '10px 14px',
                borderRadius: 14,
                background: 'rgba(15, 23, 42, 0.88)',
                border: '1px solid rgba(255,255,255,0.16)',
                color: '#ffffff',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                <FileText size={16} color="#f87171" style={{ flexShrink: 0 }} />
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {anexo.name}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => openOcorrenciaAnexoExternally(maximizedPdfSrc, anexo.name, false)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '6px 12px',
                    borderRadius: 9,
                    border: '1px solid rgba(255,255,255,0.22)',
                    background: 'rgba(255,255,255,0.12)',
                    color: '#ffffff',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <ExternalLink size={13} />
                  <span>Abrir / Baixar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMaximizedPdfSrc(null)}
                  aria-label="Fechar PDF"
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    border: '1px solid rgba(255,255,255,0.25)',
                    background: 'rgba(255,255,255,0.12)',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div
              onClick={e => e.stopPropagation()}
              style={{
                flex: 1,
                maxWidth: 1040,
                width: '100%',
                margin: '0 auto',
                borderRadius: 16,
                overflow: 'hidden',
                background: '#ffffff',
                boxShadow: '0 24px 64px rgba(0, 0, 0, 0.6)',
              }}
            >
              <iframe
                src={maximizedPdfSrc}
                style={{ width: '100%', height: '100%', border: 'none' }}
                title={`Visualizador de PDF - ${anexo.name}`}
              />
            </div>
          </div>
        </Portal>
      )}
    </>
  )
}

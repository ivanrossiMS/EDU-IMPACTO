'use client'

import React, { useState, useRef, useEffect, useCallback } from 'react'
import {
  X,
  Download,
  Share2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  ExternalLink,
  FileText,
  Film,
  Music,
  ShieldCheck,
  CheckCircle2,
  Loader2,
  PenLine,
} from 'lucide-react'
import { toast } from 'sonner'
import Portal from '@/components/Portal'
import { PdfCanvasViewer } from '@/app/assinar/[token]/PdfCanvasViewer'
import {
  OcorrenciaAnexoInfo,
  openOcorrenciaAnexoExternally,
} from '@/lib/utils/ocorrenciaAnexo'

interface OcorrenciaAnexoModalProps {
  anexo: OcorrenciaAnexoInfo
  title?: string
  subtitle?: string
  onClose: () => void
  canSign?: boolean
  isSigned?: boolean
  isSigning?: boolean
  onRequestSign?: () => void
}

function appendDownloadQuery(url: string, filename: string): string {
  const safeName = encodeURIComponent(filename || 'anexo-ocorrencia')
  return url.includes('?') ? `${url}&download=${safeName}` : `${url}?download=${safeName}`
}

export function OcorrenciaAnexoModal({
  anexo,
  title = 'Documento da Ocorrência',
  subtitle,
  onClose,
  canSign = false,
  isSigned = false,
  isSigning = false,
  onRequestSign,
}: OcorrenciaAnexoModalProps) {
  // PDF viewer state
  const [pdfPage, setPdfPage] = useState(1)
  const [pdfTotalPages, setPdfTotalPages] = useState(1)
  const [pdfZoom, setPdfZoom] = useState(100)

  // Image pinch/pan/zoom state
  const [imgScale, setImgScale] = useState(1)
  const [imgTranslate, setImgTranslate] = useState({ x: 0, y: 0 })
  const [imgLoaded, setImgLoaded] = useState(false)
  const [imgError, setImgError] = useState(false)
  const [isDraggingImg, setIsDraggingImg] = useState(false)
  const imgContainerRef = useRef<HTMLDivElement>(null)
  const pinchStartDist = useRef(0)
  const pinchStartScale = useRef(1)
  const dragStartPos = useRef({ x: 0, y: 0 })
  const lastImgTap = useRef(0)

  // Action states
  const [downloading, setDownloading] = useState(false)
  const [sharing, setSharing] = useState(false)

  // Close on Escape (only if signature modal isn't open above it; checked via z-index / caller)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  // Lock body scroll while modal is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [])

  // --- Image Zoom Helpers ---
  const clampTranslate = useCallback(
    (x: number, y: number, targetScale: number) => {
      if (targetScale <= 1) return { x: 0, y: 0 }
      const el = imgContainerRef.current
      if (!el) return { x, y }
      const rect = el.getBoundingClientRect()
      const maxX = ((targetScale - 1) * rect.width) / 2
      const maxY = ((targetScale - 1) * rect.height) / 2
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      }
    },
    []
  )

  const handleImgTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      pinchStartDist.current = Math.hypot(dx, dy)
      pinchStartScale.current = imgScale
    } else if (e.touches.length === 1) {
      const now = Date.now()
      if (now - lastImgTap.current < 280) {
        if (imgScale > 1.1) {
          setImgScale(1)
          setImgTranslate({ x: 0, y: 0 })
        } else {
          setImgScale(2.25)
        }
        lastImgTap.current = 0
        return
      }
      lastImgTap.current = now
      if (imgScale > 1) {
        setIsDraggingImg(true)
        dragStartPos.current = {
          x: e.touches[0].clientX - imgTranslate.x,
          y: e.touches[0].clientY - imgTranslate.y,
        }
      }
    }
  }

  const handleImgTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDist.current > 0) {
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      const dist = Math.hypot(dx, dy)
      const next = Math.max(1, Math.min(5, pinchStartScale.current * (dist / pinchStartDist.current)))
      setImgScale(next)
      if (next <= 1) setImgTranslate({ x: 0, y: 0 })
      else setImgTranslate((prev) => clampTranslate(prev.x, prev.y, next))
    } else if (e.touches.length === 1 && isDraggingImg && imgScale > 1) {
      const nx = e.touches[0].clientX - dragStartPos.current.x
      const ny = e.touches[0].clientY - dragStartPos.current.y
      setImgTranslate(clampTranslate(nx, ny, imgScale))
    }
  }

  const handleImgTouchEnd = () => {
    pinchStartDist.current = 0
    setIsDraggingImg(false)
  }

  const handleImgWheel = (e: React.WheelEvent) => {
    if (Math.abs(e.deltaY) < 2) return
    const delta = e.deltaY < 0 ? 0.2 : -0.2
    const next = Math.max(1, Math.min(5, +(imgScale + delta).toFixed(2)))
    setImgScale(next)
    setImgTranslate((prev) => clampTranslate(prev.x, prev.y, next))
  }

  const zoomStep = (direction: 1 | -1) => {
    if (anexo.kind === 'pdf') {
      setPdfZoom((prev) => Math.max(60, Math.min(260, prev + direction * 20)))
    } else if (anexo.kind === 'image') {
      const next = Math.max(1, Math.min(5, +(imgScale + direction * 0.4).toFixed(2)))
      setImgScale(next)
      setImgTranslate((prev) => clampTranslate(prev.x, prev.y, next))
    }
  }

  const resetZoom = () => {
    if (anexo.kind === 'pdf') setPdfZoom(100)
    if (anexo.kind === 'image') {
      setImgScale(1)
      setImgTranslate({ x: 0, y: 0 })
    }
  }

  // --- Platform helpers for Download & Share ---
  const detectPlatform = () => {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
    const isAndroid = /android/i.test(ua)
    const isCapacitorNative =
      typeof window !== 'undefined' &&
      Boolean((window as any).Capacitor?.isNativePlatform?.() || (window as any).Capacitor)
    const isAndroidWebView = isAndroid && (/; wv\)/i.test(ua) || isCapacitorNative)
    return { isAndroid, isCapacitorNative, isAndroidWebView }
  }

  const handleDownload = async () => {
    if (downloading) return
    setDownloading(true)
    const { isAndroidWebView } = detectPlatform()

    try {
      if (isAndroidWebView) {
        openOcorrenciaAnexoExternally(anexo.url, anexo.name, true)
        toast.success('Iniciando download do arquivo...')
        return
      }

      const res = await fetch(anexo.url, { mode: 'cors' })
      if (!res.ok) throw new Error('Falha ao baixar')
      const blob = await res.blob()
      const blobUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = blobUrl
      link.download = anexo.name || 'anexo-ocorrencia'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2500)
      toast.success('Arquivo baixado com sucesso!')
    } catch {
      openOcorrenciaAnexoExternally(anexo.url, anexo.name, true)
      toast.info('Abrindo arquivo para download...')
    } finally {
      setDownloading(false)
    }
  }

  const handleShare = async () => {
    if (sharing) return
    setSharing(true)
    const { isAndroidWebView } = detectPlatform()
    const shareTitle = anexo.name || title
    const shareText = `Anexo da ocorrência escolar: ${anexo.name}`

    try {
      // 1) Web Share API (works great on iOS Safari, iOS Capacitor WKWebView, Android Chrome, Desktop macOS/Windows)
      if (!isAndroidWebView && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          if (!anexo.size || anexo.size <= 15 * 1024 * 1024) {
            const res = await fetch(anexo.url, { mode: 'cors' })
            if (res.ok) {
              const blob = await res.blob()
              const mime = anexo.mime || blob.type || 'application/octet-stream'
              const file = new File([blob], anexo.name || 'anexo-ocorrencia', { type: mime })
              if (navigator.canShare?.({ files: [file] })) {
                await navigator.share({
                  files: [file],
                  title: shareTitle,
                  text: shareText,
                })
                return
              }
            }
          }
        } catch (err: any) {
          if (err?.name === 'AbortError') return
          // fallback below to URL share
        }

        try {
          await navigator.share({
            title: shareTitle,
            text: shareText,
            url: anexo.url,
          })
          return
        } catch (err: any) {
          if (err?.name === 'AbortError') return
        }
      }

      // 2) Android WebView / Fallback: try clipboard + optional WhatsApp share
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(anexo.url)
          toast.success('Link do arquivo copiado! Você pode colar no WhatsApp ou onde preferir.')
          return
        } catch {
          // ignore
        }
      }

      // 3) Final fallback: open WhatsApp share link
      const waText = encodeURIComponent(`${shareText}\n${anexo.url}`)
      window.open(`https://api.whatsapp.com/send?text=${waText}`, '_blank', 'noopener,noreferrer')
    } finally {
      setSharing(false)
    }
  }

  const currentZoomLabel =
    anexo.kind === 'pdf'
      ? `${pdfZoom}%`
      : anexo.kind === 'image'
        ? `${Math.round(imgScale * 100)}%`
        : null

  const canZoom = anexo.kind === 'pdf' || (anexo.kind === 'image' && !imgError)

  return (
    <Portal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Visualizar anexo: ${anexo.name}`}
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 100005,
          background: 'rgba(10, 15, 28, 0.96)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          display: 'flex',
          flexDirection: 'column',
          fontFamily: 'Outfit, Inter, sans-serif',
        }}
      >
        {/* Top Header */}
        <header
          onClick={(e) => e.stopPropagation()}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            paddingTop: 'max(58px, calc(env(safe-area-inset-top, 0px) + 18px))',
            paddingBottom: 12,
            paddingLeft: 'max(14px, env(safe-area-inset-left, 14px))',
            paddingRight: 'max(14px, env(safe-area-inset-right, 14px))',
            background: 'rgba(15, 23, 42, 0.9)',
            borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
            color: '#f8fafc',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: 'rgba(99, 102, 241, 0.22)',
                border: '1px solid rgba(129, 140, 248, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#c7d2fe',
                flexShrink: 0,
              }}
            >
              <FileText size={17} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 13.5,
                  fontWeight: 700,
                  color: '#ffffff',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {anexo.name}
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: 'rgba(203, 213, 225, 0.8)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  flexWrap: 'wrap',
                }}
              >
                {anexo.sizeLabel && <span>{anexo.sizeLabel}</span>}
                {anexo.kind === 'pdf' && pdfTotalPages > 1 && (
                  <span>
                    • Pág {pdfPage} de {pdfTotalPages}
                  </span>
                )}
                {subtitle && <span>• {subtitle}</span>}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              aria-label="Baixar arquivo"
              title="Baixar arquivo"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                height: 36,
                padding: '0 10px',
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.16)',
                background: 'rgba(255,255,255,0.08)',
                color: '#ffffff',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {downloading ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
              <span className="hidden sm:inline">Baixar</span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              disabled={sharing}
              aria-label="Compartilhar arquivo"
              title="Compartilhar arquivo"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                height: 36,
                padding: '0 10px',
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.16)',
                background: 'rgba(255,255,255,0.08)',
                color: '#ffffff',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {sharing ? <Loader2 size={15} className="animate-spin" /> : <Share2 size={15} />}
              <span className="hidden sm:inline">Compartilhar</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar visualizador"
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.16)',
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
        </header>

        {/* Main Content Viewport */}
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'relative',
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {anexo.kind === 'pdf' && (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: '#1e293b' }}>
              <PdfCanvasViewer
                pdfUrl={anexo.url}
                pageNumber={pdfPage}
                renderAllPages={true}
                zoomPercent={pdfZoom}
                enableGestures={true}
                onZoomChange={setPdfZoom}
                onPageChange={setPdfPage}
                onTotalPagesLoaded={setPdfTotalPages}
              />
            </div>
          )}

          {anexo.kind === 'image' && !imgError && (
            <div
              ref={imgContainerRef}
              onTouchStart={handleImgTouchStart}
              onTouchMove={handleImgTouchMove}
              onTouchEnd={handleImgTouchEnd}
              onWheel={handleImgWheel}
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                padding: 12,
                touchAction: 'none',
                userSelect: 'none',
              }}
            >
              {!imgLoaded && (
                <div style={{ position: 'absolute', color: 'rgba(255,255,255,0.7)', fontSize: 13 }}>
                  Carregando imagem...
                </div>
              )}
              <img
                src={anexo.url}
                alt={anexo.name}
                onLoad={() => setImgLoaded(true)}
                onError={() => setImgError(true)}
                draggable={false}
                style={{
                  maxWidth: '100%',
                  maxHeight: '100%',
                  objectFit: 'contain',
                  borderRadius: 12,
                  transform: `translate3d(${imgTranslate.x}px, ${imgTranslate.y}px, 0) scale(${imgScale})`,
                  transition: isDraggingImg ? 'none' : 'transform 160ms ease-out',
                  opacity: imgLoaded ? 1 : 0,
                }}
              />
            </div>
          )}

          {anexo.kind === 'video' && (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 16,
              }}
            >
              <video
                src={anexo.url}
                controls
                playsInline
                preload="metadata"
                style={{
                  maxWidth: '100%',
                  maxHeight: '100%',
                  borderRadius: 16,
                  background: '#000',
                  boxShadow: '0 20px 50px rgba(0,0,0,0.45)',
                }}
              />
            </div>
          )}

          {anexo.kind === 'audio' && (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 20,
              }}
            >
              <div
                style={{
                  width: '100%',
                  maxWidth: 420,
                  background: '#ffffff',
                  borderRadius: 24,
                  padding: 24,
                  textAlign: 'center',
                  boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
                }}
              >
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 18,
                    background: '#eef2ff',
                    color: '#4f46e5',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 14,
                  }}
                >
                  <Music size={26} />
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                  {anexo.name}
                </div>
                {anexo.sizeLabel && (
                  <div style={{ fontSize: 12, color: '#64748b', marginBottom: 16 }}>{anexo.sizeLabel}</div>
                )}
                <audio controls src={anexo.url} style={{ width: '100%' }} />
              </div>
            </div>
          )}

          {(anexo.kind === 'document' || (anexo.kind === 'image' && imgError)) && (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 20,
              }}
            >
              <div
                style={{
                  width: '100%',
                  maxWidth: 400,
                  background: '#ffffff',
                  borderRadius: 24,
                  padding: 24,
                  textAlign: 'center',
                  boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
                }}
              >
                <div
                  style={{
                    width: 58,
                    height: 58,
                    borderRadius: 18,
                    background: '#f1f5f9',
                    color: '#475569',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 14,
                  }}
                >
                  {anexo.kind === 'image' ? <Film size={26} /> : <FileText size={26} />}
                </div>
                <div
                  style={{
                    fontSize: 15,
                    fontWeight: 700,
                    color: '#0f172a',
                    marginBottom: 6,
                    wordBreak: 'break-word',
                  }}
                >
                  {anexo.name}
                </div>
                <p style={{ fontSize: 13, color: '#64748b', lineHeight: 1.5, marginBottom: 18 }}>
                  Este formato não possui prévia direta em tela. Você pode baixar ou abrir no aplicativo padrão do seu aparelho.
                </p>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleDownload}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '10px 16px',
                      borderRadius: 12,
                      border: 'none',
                      background: '#4f46e5',
                      color: '#fff',
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Download size={15} />
                    Baixar arquivo
                  </button>
                  <button
                    type="button"
                    onClick={() => window.open(appendDownloadQuery(anexo.url, anexo.name), '_blank', 'noopener,noreferrer')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '10px 16px',
                      borderRadius: 12,
                      border: '1px solid #cbd5e1',
                      background: '#f8fafc',
                      color: '#1e293b',
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <ExternalLink size={15} />
                    Abrir externo
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Floating Zoom Bar for PDF & Image */}
          {canZoom && currentZoomLabel && (
            <div
              style={{
                position: 'absolute',
                bottom: 14,
                left: '50%',
                transform: 'translateX(-50%)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '5px 8px',
                borderRadius: 999,
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(255, 255, 255, 0.16)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
                zIndex: 10,
              }}
            >
              <button
                type="button"
                onClick={() => zoomStep(-1)}
                aria-label="Diminuir zoom"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: '50%',
                  border: 'none',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <ZoomOut size={15} />
              </button>

              <button
                type="button"
                onClick={resetZoom}
                title="Redefinir zoom"
                style={{
                  minWidth: 50,
                  height: 28,
                  padding: '0 8px',
                  borderRadius: 999,
                  border: 'none',
                  background: 'transparent',
                  color: '#f8fafc',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                }}
              >
                {currentZoomLabel}
              </button>

              <button
                type="button"
                onClick={() => zoomStep(1)}
                aria-label="Aumentar zoom"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: '50%',
                  border: 'none',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <ZoomIn size={15} />
              </button>

              {((anexo.kind === 'pdf' && pdfZoom !== 100) ||
                (anexo.kind === 'image' && imgScale > 1.05)) && (
                <button
                  type="button"
                  onClick={resetZoom}
                  aria-label="Ajustar à tela"
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    border: 'none',
                    background: 'rgba(99,102,241,0.32)',
                    color: '#e0e7ff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <RotateCcw size={13} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Sticky Mobile Action Footer (Sign Acknowledgement directly inside modal!) */}
        {((canSign && !isSigned && onRequestSign) || isSigned) && (
          <footer
            onClick={(e) => e.stopPropagation()}
            style={{
              paddingTop: 12,
              paddingBottom: 'max(20px, calc(env(safe-area-inset-bottom, 0px) + 14px))',
              paddingLeft: 'max(16px, env(safe-area-inset-left, 16px))',
              paddingRight: 'max(16px, env(safe-area-inset-right, 16px))',
              background: 'rgba(15, 23, 42, 0.96)',
              borderTop: '1px solid rgba(255, 255, 255, 0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              flexShrink: 0,
            }}
          >
            {canSign && !isSigned && onRequestSign ? (
              <button
                type="button"
                onClick={onRequestSign}
                disabled={isSigning}
                style={{
                  width: '100%',
                  maxWidth: 460,
                  padding: '13px 18px',
                  borderRadius: 16,
                  border: 'none',
                  background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 52%, #ec4899 100%)',
                  color: '#ffffff',
                  fontSize: 14.5,
                  fontWeight: 700,
                  cursor: isSigning ? 'wait' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  boxShadow: '0 10px 26px rgba(99, 102, 241, 0.38)',
                }}
              >
                {isSigning ? (
                  <>
                    <Loader2 size={17} className="animate-spin" />
                    Registrando assinatura...
                  </>
                ) : (
                  <>
                    <PenLine size={17} />
                    Assinar Ciência Digital (CPF)
                  </>
                )}
              </button>
            ) : isSigned ? (
              <div
                style={{
                  width: '100%',
                  maxWidth: 460,
                  padding: '11px 16px',
                  borderRadius: 14,
                  background: 'rgba(16, 185, 129, 0.14)',
                  border: '1px solid rgba(52, 211, 153, 0.35)',
                  color: '#6ee7b7',
                  fontSize: 13.5,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <ShieldCheck size={17} />
                <span>Ciência Digital Assinada e Comprovada</span>
                <CheckCircle2 size={15} />
              </div>
            ) : null}
          </footer>
        )}
      </div>
    </Portal>
  )
}

'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus, Loader2, QrCode, RefreshCw, X } from 'lucide-react'
import jsQR from 'jsqr'

interface QrCodeScannerModalProps {
  open: boolean
  onClose: () => void
  onDetected: (value: string) => void
}

export function QrCodeScannerModal({ open, onClose, onDetected }: QrCodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [mode, setMode] = useState<'camera' | 'upload'>('camera')
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [processingFile, setProcessingFile] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop()
        } catch {}
      })
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setCameraActive(false)
  }, [])

  const scanFrame = useCallback(() => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas || !streamRef.current) return

    if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (ctx) {
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
        })
        if (code?.data) {
          stopCamera()
          onDetected(code.data.trim())
          onClose()
          return
        }
      }
    }

    rafRef.current = requestAnimationFrame(scanFrame)
  }, [onClose, onDetected, stopCamera])

  const startCamera = useCallback(async () => {
    stopCamera()
    setCameraError(null)
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Este navegador não disponibilizou acesso à câmera. Utilize a aba "Imagem / Print".')
      return
    }
    try {
      let stream: MediaStream
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        })
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      }
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      setCameraActive(true)
      rafRef.current = requestAnimationFrame(scanFrame)
    } catch (err: any) {
      setCameraError(
        err?.name === 'NotAllowedError'
          ? 'Permissão de câmera negada. Libere o acesso no navegador ou envie uma imagem do QR Code.'
          : 'Não foi possível iniciar a câmera neste dispositivo. Utilize o envio de imagem abaixo.'
      )
    }
  }, [scanFrame, stopCamera])

  useEffect(() => {
    if (!open) {
      stopCamera()
      setUploadError(null)
      return
    }
    if (mode === 'camera') {
      startCamera()
    } else {
      stopCamera()
    }
    return () => {
      stopCamera()
    }
  }, [open, mode, startCamera, stopCamera])

  const handleImageFile = async (file: File) => {
    setUploadError(null)
    setProcessingFile(true)
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Falha ao ler imagem'))
        reader.readAsDataURL(file)
      })

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.onload = () => resolve(el)
        el.onerror = () => reject(new Error('Imagem inválida'))
        el.src = dataUrl
      })

      const canvas = document.createElement('canvas')
      const maxDim = 1600
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height))
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Contexto 2D indisponível')
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const code = jsQR(imgData.data, imgData.width, imgData.height, {
        inversionAttempts: 'attemptBoth',
      })

      if (!code?.data) {
        setUploadError('Nenhum QR Code legível foi encontrado nesta imagem. Tente um recorte mais próximo.')
        return
      }

      onDetected(code.data.trim())
      onClose()
    } catch (err: any) {
      setUploadError(err?.message || 'Erro ao decodificar imagem do QR Code.')
    } finally {
      setProcessingFile(false)
    }
  }

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Leitor de QR Code"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 6000,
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
          maxWidth: 520,
          borderRadius: 20,
          background: 'hsl(var(--bg-surface))',
          border: '1px solid hsl(var(--border-subtle))',
          boxShadow: '0 24px 64px rgba(0,0,0,0.5)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid hsl(var(--border-subtle))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'rgba(59, 130, 246, 0.15)',
                color: '#60a5fa',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <QrCode size={18} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                Leitor de QR Code
              </div>
              <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))' }}>
                Leia recibos, contratos e comprovantes via câmera ou imagem
              </div>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: '12px 20px 0', display: 'flex', gap: 8 }}>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'camera' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setMode('camera')}
            style={{ flex: 1 }}
          >
            <Camera size={14} /> Câmera ao Vivo
          </button>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'upload' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setMode('upload')}
            style={{ flex: 1 }}
          >
            <ImagePlus size={14} /> Imagem / Print
          </button>
        </div>

        <div style={{ padding: 20 }}>
          {mode === 'camera' ? (
            <div>
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  aspectRatio: '4 / 3',
                  borderRadius: 14,
                  overflow: 'hidden',
                  background: '#020617',
                  border: '1px solid hsl(var(--border-subtle))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
                <canvas ref={canvasRef} style={{ display: 'none' }} />
                {cameraActive && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: '16%',
                      border: '2px solid rgba(52, 211, 153, 0.85)',
                      borderRadius: 14,
                      boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.42)',
                      pointerEvents: 'none',
                    }}
                  />
                )}
                {cameraError && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      padding: 20,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textAlign: 'center',
                      gap: 12,
                      background: 'rgba(2, 6, 23, 0.88)',
                      color: '#e2e8f0',
                      fontSize: 13,
                    }}
                  >
                    <Camera size={30} color="#f59e0b" />
                    <div>{cameraError}</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={startCamera}>
                        <RefreshCw size={13} /> Tentar Novamente
                      </button>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => setMode('upload')}>
                        <ImagePlus size={13} /> Enviar Imagem
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))', marginTop: 10, textAlign: 'center' }}>
                Aponte o QR Code do recibo ou contrato para o quadro central. A validação dispara automaticamente.
              </div>
            </div>
          ) : (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) handleImageFile(f)
                  e.target.value = ''
                }}
              />
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const f = e.dataTransfer.files?.[0]
                  if (f) handleImageFile(f)
                }}
                style={{
                  border: '2px dashed hsl(var(--border-default))',
                  borderRadius: 14,
                  padding: '38px 20px',
                  textAlign: 'center',
                  cursor: 'pointer',
                  background: 'hsl(var(--bg-elevated))',
                }}
              >
                {processingFile ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                    <Loader2 size={28} className="animate-spin" color="#60a5fa" />
                    <div style={{ fontSize: 13, fontWeight: 600 }}>Decodificando QR Code...</div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                    <ImagePlus size={34} color="#60a5fa" />
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'hsl(var(--text-primary))' }}>
                      Clique ou arraste uma imagem / print com QR Code
                    </div>
                    <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                      Suporta PNG, JPG, WEBP — processamento local instantâneo
                    </div>
                  </div>
                )}
              </div>
              {uploadError && (
                <div
                  style={{
                    marginTop: 12,
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: 'rgba(239, 68, 68, 0.12)',
                    border: '1px solid rgba(239, 68, 68, 0.35)',
                    color: '#f87171',
                    fontSize: 12.5,
                  }}
                >
                  {uploadError}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

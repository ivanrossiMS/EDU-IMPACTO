'use client'

import React, { useEffect, useRef, useState } from 'react'
import { X, Eraser, Upload, Check, PenTool, Sparkles } from 'lucide-react'
import {
  carregarFontesCaligraficas,
  formatSignatureDisplayName,
  gerarAssinaturaCaligraficaCanvas,
  sanitizeSignerName,
} from '@/lib/contracts/sealUtils'

interface AssinaturaCanvasPadProps {
  isOpen: boolean
  signerName: string
  initialStyle?: string | null
  initialBase64?: string | null
  onClose: () => void
  onSave: (result: {
    estiloCaligrafico: 'classica' | 'formal' | 'custom'
    assinaturaBase64: string | null
  }) => void
}

export function AssinaturaCanvasPad({
  isOpen,
  signerName,
  initialStyle,
  initialBase64,
  onClose,
  onSave,
}: AssinaturaCanvasPadProps) {
  const [mode, setMode] = useState<'classica' | 'formal' | 'custom'>('classica')
  const [customDataUrl, setCustomDataUrl] = useState<string | null>(null)
  const [hasDrawn, setHasDrawn] = useState(false)
  const [previewClassica, setPreviewClassica] = useState<string>('')
  const [previewFormal, setPreviewFormal] = useState<string>('')

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawingRef = useRef(false)
  const lastPointRef = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    if (!isOpen) return
    carregarFontesCaligraficas()
    const normalizedStyle: 'classica' | 'formal' | 'custom' =
      initialStyle === 'custom' || initialStyle === 'manual'
        ? 'custom'
        : initialStyle === 'formal' || initialStyle === 'rubrica'
        ? 'formal'
        : 'classica'
    setMode(normalizedStyle)
    setCustomDataUrl(initialBase64 || null)
    setHasDrawn(Boolean(initialBase64))

    const generatePreviews = () => {
      setPreviewClassica(gerarAssinaturaCaligraficaCanvas(signerName || 'Representante Legal', 'classica'))
      setPreviewFormal(gerarAssinaturaCaligraficaCanvas(signerName || 'Representante Legal', 'formal'))
    }
    generatePreviews()
    const timer = setTimeout(generatePreviews, 450)
    return () => clearTimeout(timer)
  }, [isOpen, signerName, initialStyle, initialBase64])

  useEffect(() => {
    if (!isOpen || mode !== 'custom') return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (customDataUrl) {
      const img = new Image()
      img.onload = () => {
        const ratio = Math.min(canvas.width / img.width, canvas.height / img.height)
        const w = img.width * ratio
        const h = img.height * ratio
        ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
      }
      img.src = customDataUrl
    }
  }, [isOpen, mode, customDataUrl])

  if (!isOpen) return null

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.setPointerCapture(e.pointerId)
    drawingRef.current = true
    const pt = getCanvasPoint(e)
    lastPointRef.current = pt

    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#0f2757'
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, 1.8, 0, Math.PI * 2)
      ctx.fill()
      setHasDrawn(true)
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const pt = getCanvasPoint(e)
    const prev = lastPointRef.current || pt
    ctx.strokeStyle = '#0f2757'
    ctx.lineWidth = 3.4
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(prev.x, prev.y)
    ctx.lineTo(pt.x, pt.y)
    ctx.stroke()

    lastPointRef.current = pt
    setHasDrawn(true)
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return
    drawingRef.current = false
    lastPointRef.current = null
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId)
    } catch {}
    if (canvasRef.current) {
      setCustomDataUrl(canvasRef.current.toDataURL('image/png'))
    }
  }

  const handleClearCanvas = () => {
    const canvas = canvasRef.current
    if (canvas) {
      const ctx = canvas.getContext('2d')
      ctx?.clearRect(0, 0, canvas.width, canvas.height)
    }
    setCustomDataUrl(null)
    setHasDrawn(false)
  }

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        // Redimensiona mantendo transparência e remove fundo branco quase puro para integrar ao timbrado
        const out = document.createElement('canvas')
        const maxW = 600
        const maxH = 180
        const scale = Math.min(maxW / img.width, maxH / img.height, 1)
        out.width = Math.max(1, Math.round(img.width * scale))
        out.height = Math.max(1, Math.round(img.height * scale))
        const ctx = out.getContext('2d')
        if (!ctx) return
        ctx.drawImage(img, 0, 0, out.width, out.height)
        try {
          const imgData = ctx.getImageData(0, 0, out.width, out.height)
          const d = imgData.data
          for (let i = 0; i < d.length; i += 4) {
            if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) {
              d[i + 3] = 0
            }
          }
          ctx.putImageData(imgData, 0, 0)
        } catch {}
        const b64 = out.toDataURL('image/png')
        setCustomDataUrl(b64)
        setHasDrawn(true)
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  }

  const handleConfirm = () => {
    if (mode === 'custom') {
      const finalB64 = canvasRef.current && hasDrawn ? canvasRef.current.toDataURL('image/png') : customDataUrl
      if (!finalB64) return
      onSave({ estiloCaligrafico: 'custom', assinaturaBase64: finalB64 })
      return
    }
    const generated = gerarAssinaturaCaligraficaCanvas(signerName || 'Representante Legal', mode)
    onSave({ estiloCaligrafico: mode, assinaturaBase64: generated || null })
  }

  const nomeFormatado = formatSignatureDisplayName(sanitizeSignerName(signerName || 'Representante Legal'), 28)

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
        zIndex: 10050,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: '#fff',
          width: '100%',
          maxWidth: '540px',
          maxHeight: '92dvh',
          borderRadius: '20px 20px 0 0',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0,0,0,0.4)',
        }}
        className="md:rounded-[20px] md:my-auto"
      >
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', gap: '12px' }}>
          <div style={{ minWidth: 0 }}>
            <h3 style={{ margin: 0, fontSize: '16.5px', fontWeight: 800, color: '#0f172a' }}>Personalizar Assinatura</h3>
            <p style={{ margin: '2px 0 0 0', fontSize: '12.5px', color: '#64748b', overflowWrap: 'break-word' }}>{signerName}</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Fechar"
            style={{ minWidth: 40, minHeight: 40, borderRadius: '10px', border: 'none', background: '#e2e8f0', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={18} color="#334155" />
          </button>
        </div>

        <div style={{ padding: '16px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Seletor de Modo */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '6px', background: '#f1f5f9', padding: '5px', borderRadius: '12px' }}>
            <button
              type="button"
              onClick={() => setMode('classica')}
              style={{
                minHeight: 40,
                padding: '6px 8px',
                borderRadius: '8px',
                border: 'none',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                background: mode === 'classica' ? '#fff' : 'transparent',
                color: mode === 'classica' ? '#2563eb' : '#64748b',
                boxShadow: mode === 'classica' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              Cursiva Clássica
            </button>
            <button
              type="button"
              onClick={() => setMode('formal')}
              style={{
                minHeight: 40,
                padding: '6px 8px',
                borderRadius: '8px',
                border: 'none',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                background: mode === 'formal' ? '#fff' : 'transparent',
                color: mode === 'formal' ? '#2563eb' : '#64748b',
                boxShadow: mode === 'formal' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              Rubrica Formal
            </button>
            <button
              type="button"
              onClick={() => setMode('custom')}
              style={{
                minHeight: 40,
                padding: '6px 8px',
                borderRadius: '8px',
                border: 'none',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                background: mode === 'custom' ? '#fff' : 'transparent',
                color: mode === 'custom' ? '#2563eb' : '#64748b',
                boxShadow: mode === 'custom' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              Desenhar / PNG
            </button>
          </div>

          {mode === 'classica' && (
            <div style={{ padding: '18px', borderRadius: '14px', border: '1.5px solid #bfdbfe', background: '#f8fafc', textAlign: 'center' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#2563eb', textTransform: 'uppercase', marginBottom: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
                <Sparkles size={13} /> Prévia Caligráfica Automática
              </div>
              {previewClassica ? (
                <img src={previewClassica} alt={nomeFormatado} style={{ maxHeight: '86px', margin: '0 auto', objectFit: 'contain' }} />
              ) : (
                <div style={{ fontFamily: "'Dancing Script', cursive", fontSize: '28px', color: '#0f2757' }}>{nomeFormatado}</div>
              )}
            </div>
          )}

          {mode === 'formal' && (
            <div style={{ padding: '18px', borderRadius: '14px', border: '1.5px solid #bfdbfe', background: '#f8fafc', textAlign: 'center' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#2563eb', textTransform: 'uppercase', marginBottom: '10px' }}>
                Prévia Rubrica Formal
              </div>
              {previewFormal ? (
                <img src={previewFormal} alt={nomeFormatado} style={{ maxHeight: '86px', margin: '0 auto', objectFit: 'contain' }} />
              ) : (
                <div style={{ fontFamily: "'Georgia', serif", fontStyle: 'italic', fontSize: '24px', color: '#0f2757' }}>{nomeFormatado}</div>
              )}
            </div>
          )}

          {mode === 'custom' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ fontSize: '12.5px', color: '#475569', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <PenTool size={14} color="#2563eb" /> Assine no quadro abaixo com o dedo ou mouse, ou envie uma imagem PNG:
              </div>
              <div style={{ border: '2px dashed #94a3b8', borderRadius: '12px', background: '#ffffff', overflow: 'hidden', position: 'relative' }}>
                <canvas
                  ref={canvasRef}
                  width={600}
                  height={200}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{ width: '100%', height: '165px', display: 'block', touchAction: 'none', cursor: 'crosshair' }}
                />
                {!hasDrawn && (
                  <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#cbd5e1', fontSize: '13px', fontWeight: 600 }}>
                    Desenhe sua assinatura aqui
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleClearCanvas}
                  style={{ minHeight: 42, padding: '8px 14px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontSize: '13px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Eraser size={15} /> Limpar
                </button>
                <label style={{ flex: 1, minHeight: 42, padding: '8px 14px', borderRadius: '10px', border: '1px solid #bfdbfe', background: '#eff6ff', color: '#1d4ed8', fontSize: '13px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                  <Upload size={15} /> Importar Imagem (PNG/JPG)
                  <input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: 'none' }} onChange={handleUploadImage} />
                </label>
              </div>
            </div>
          )}
        </div>

        <div style={{ padding: '14px 16px calc(14px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid #e2e8f0', display: 'flex', gap: '10px', background: '#f8fafc' }}>
          <button
            type="button"
            onClick={onClose}
            style={{ flex: 1, minHeight: 44, borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 600, fontSize: '14px', cursor: 'pointer' }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={mode === 'custom' && !hasDrawn && !customDataUrl}
            style={{
              flex: 1.5,
              minHeight: 44,
              borderRadius: '10px',
              border: 'none',
              background: mode === 'custom' && !hasDrawn && !customDataUrl ? '#cbd5e1' : '#2563eb',
              color: '#fff',
              fontWeight: 700,
              fontSize: '14px',
              cursor: mode === 'custom' && !hasDrawn && !customDataUrl ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
            }}
          >
            <Check size={16} /> Salvar Assinatura
          </button>
        </div>
      </div>
    </div>
  )
}

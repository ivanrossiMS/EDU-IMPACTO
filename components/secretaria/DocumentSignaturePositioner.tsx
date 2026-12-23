'use client'

import React, { useEffect, useRef, useState } from 'react'
import {
  X, RotateCcw, Check, ArrowUp, ArrowDown, ArrowLeft, ArrowRight,
  Move, ShieldCheck, ZoomIn, ZoomOut, Save
} from 'lucide-react'
import {
  formatSignatureDisplayName,
  sanitizeSignerName,
} from '@/lib/contracts/sealUtils'

export interface SignatureBlockPosition {
  signatarioId: string
  nome: string
  cargo: string
  cpf?: string
  estiloCaligrafico: 'classica' | 'formal' | 'custom'
  assinaturaBase64?: string | null
  xPercent: number // 0..100 da largura A4
  yPercent: number // 0..100 da altura A4
  widthPercent: number // largura do bloco em % da página A4
}

export interface SealBlockPosition {
  enabled: boolean
  xPercent: number
  yPercent: number
  widthPercent: number
}

export interface DocumentMarginsMm {
  top: number
  bottom: number
  left: number
  right: number
}

const A4_W_PX = 793.7008
const A4_H_PX = 1122.5197

/**
 * Calcula posições automáticas harmoniosas dentro da área útil das margens do timbrado.
 */
export function computeAutoSignaturePositions(
  signers: Array<{
    id: string
    nome: string
    cargo: string
    cpf?: string
    estiloCaligrafico?: string | null
    assinaturaBase64?: string | null
  }>,
  margins: DocumentMarginsMm,
  includeSeal: boolean
): { signatures: SignatureBlockPosition[]; seal: SealBlockPosition } {
  const leftPct = Math.max(4, Math.min(30, (margins.left / 210) * 100))
  const rightPct = Math.max(4, Math.min(30, (margins.right / 210) * 100))
  const bottomPct = Math.max(4, Math.min(35, (margins.bottom / 297) * 100))
  const usableWidthPct = Math.max(40, 100 - leftPct - rightPct)

  const sealHeightReserve = includeSeal ? 11.5 : 0
  const sigBlockHeightPct = 10.5
  const count = signers.length

  const seal: SealBlockPosition = {
    enabled: includeSeal,
    xPercent: Number(leftPct.toFixed(1)),
    yPercent: Number(Math.max(15, 100 - bottomPct - 11.2).toFixed(1)),
    widthPercent: Number(Math.min(86, usableWidthPct).toFixed(1)),
  }

  if (count === 0) {
    return { signatures: [], seal }
  }

  const signatures: SignatureBlockPosition[] = []

  if (count === 1) {
    const w = Math.min(42, usableWidthPct * 0.6)
    const s = signers[0]
    signatures.push({
      signatarioId: s.id,
      nome: s.nome,
      cargo: s.cargo,
      cpf: s.cpf,
      estiloCaligrafico:
        s.estiloCaligrafico === 'custom' || s.estiloCaligrafico === 'manual'
          ? 'custom'
          : s.estiloCaligrafico === 'formal' || s.estiloCaligrafico === 'rubrica'
          ? 'formal'
          : 'classica',
      assinaturaBase64: s.assinaturaBase64 || null,
      xPercent: Number((leftPct + (usableWidthPct - w) / 2).toFixed(1)),
      yPercent: Number(Math.max(15, 100 - bottomPct - sealHeightReserve - sigBlockHeightPct - 1.5).toFixed(1)),
      widthPercent: Number(w.toFixed(1)),
    })
  } else if (count === 2) {
    const gap = 4
    const w = Math.min(38, (usableWidthPct - gap) / 2)
    const totalW = w * 2 + gap
    const startX = leftPct + (usableWidthPct - totalW) / 2
    const y = Math.max(15, 100 - bottomPct - sealHeightReserve - sigBlockHeightPct - 1.5)
    signers.forEach((s, idx) => {
      signatures.push({
        signatarioId: s.id,
        nome: s.nome,
        cargo: s.cargo,
        cpf: s.cpf,
        estiloCaligrafico:
          s.estiloCaligrafico === 'custom' || s.estiloCaligrafico === 'manual'
            ? 'custom'
            : s.estiloCaligrafico === 'formal' || s.estiloCaligrafico === 'rubrica'
            ? 'formal'
            : 'classica',
        assinaturaBase64: s.assinaturaBase64 || null,
        xPercent: Number((startX + idx * (w + gap)).toFixed(1)),
        yPercent: Number(y.toFixed(1)),
        widthPercent: Number(w.toFixed(1)),
      })
    })
  } else {
    const cols = 2
    const rows = Math.ceil(count / cols)
    const gapX = 4
    const w = Math.min(38, (usableWidthPct - gapX) / 2)
    const totalW = w * 2 + gapX
    const startX = leftPct + (usableWidthPct - totalW) / 2
    const rowHeight = 11
    const baseBottom = 100 - bottomPct - sealHeightReserve - 1

    signers.forEach((s, idx) => {
      const row = Math.floor(idx / cols)
      const col = idx % cols
      const y = Math.max(12, baseBottom - (rows - row) * rowHeight)
      signatures.push({
        signatarioId: s.id,
        nome: s.nome,
        cargo: s.cargo,
        cpf: s.cpf,
        estiloCaligrafico:
          s.estiloCaligrafico === 'custom' || s.estiloCaligrafico === 'manual'
            ? 'custom'
            : s.estiloCaligrafico === 'formal' || s.estiloCaligrafico === 'rubrica'
            ? 'formal'
            : 'classica',
        assinaturaBase64: s.assinaturaBase64 || null,
        xPercent: Number((startX + col * (w + gapX)).toFixed(1)),
        yPercent: Number(y.toFixed(1)),
        widthPercent: Number(w.toFixed(1)),
      })
    })
  }

  return { signatures, seal }
}

interface DocumentSignaturePositionerProps {
  isOpen: boolean
  timbradoUrl: string
  margins: DocumentMarginsMm
  htmlContent: string
  signatures: SignatureBlockPosition[]
  seal: SealBlockPosition
  onChangeSignatures: (next: SignatureBlockPosition[]) => void
  onChangeSeal: (next: SealBlockPosition) => void
  onAutoAlign: () => void
  onSaveForTemplate?: () => void
  onClose: () => void
}

export function DocumentSignaturePositioner({
  isOpen,
  timbradoUrl,
  margins,
  htmlContent,
  signatures,
  seal,
  onChangeSignatures,
  onChangeSeal,
  onAutoAlign,
  onSaveForTemplate,
  onClose,
}: DocumentSignaturePositionerProps) {
  const stageRef = useRef<HTMLDivElement | null>(null)
  const pageBoxRef = useRef<HTMLDivElement | null>(null)
  const [scale, setScale] = useState(0.45)
  const [selectedKey, setSelectedKey] = useState<string>(
    signatures[0] ? `sig:${signatures[0].signatarioId}` : 'seal'
  )

  const dragRef = useRef<{
    key: string
    startClientX: number
    startClientY: number
    origX: number
    origY: number
  } | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const el = stageRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const update = () => {
      const avail = Math.max(200, el.clientWidth - 20)
      setScale(Math.min(0.82, Math.max(0.28, avail / A4_W_PX)))
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    if (selectedKey.startsWith('sig:')) {
      const sid = selectedKey.slice(4)
      if (!signatures.some(s => s.signatarioId === sid)) {
        setSelectedKey(signatures[0] ? `sig:${signatures[0].signatarioId}` : 'seal')
      }
    }
  }, [isOpen, signatures, selectedKey])

  if (!isOpen) return null

  const clampPos = (x: number, y: number, wPct: number) => ({
    x: Number(Math.max(2, Math.min(100 - wPct - 2, x)).toFixed(1)),
    y: Number(Math.max(2, Math.min(90, y)).toFixed(1)),
  })

  const startDrag = (key: string, origX: number, origY: number, e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setSelectedKey(key)
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = {
      key,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX,
      origY,
    }
  }

  const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    const box = pageBoxRef.current
    if (!drag || !box) return
    const rect = box.getBoundingClientRect()
    const dxPct = ((e.clientX - drag.startClientX) / rect.width) * 100
    const dyPct = ((e.clientY - drag.startClientY) / rect.height) * 100

    if (drag.key === 'seal') {
      const clamped = clampPos(drag.origX + dxPct, drag.origY + dyPct, seal.widthPercent)
      onChangeSeal({ ...seal, xPercent: clamped.x, yPercent: clamped.y })
      return
    }

    const sid = drag.key.slice(4)
    onChangeSignatures(
      signatures.map(s => {
        if (s.signatarioId !== sid) return s
        const clamped = clampPos(drag.origX + dxPct, drag.origY + dyPct, s.widthPercent)
        return { ...s, xPercent: clamped.x, yPercent: clamped.y }
      })
    )
  }

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    dragRef.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {}
  }

  const nudgeSelected = (dx: number, dy: number, dw = 0) => {
    if (selectedKey === 'seal') {
      const nextW = Math.max(28, Math.min(90, seal.widthPercent + dw))
      const clamped = clampPos(seal.xPercent + dx, seal.yPercent + dy, nextW)
      onChangeSeal({ ...seal, widthPercent: nextW, xPercent: clamped.x, yPercent: clamped.y })
      return
    }
    const sid = selectedKey.slice(4)
    onChangeSignatures(
      signatures.map(s => {
        if (s.signatarioId !== sid) return s
        const nextW = Math.max(18, Math.min(80, s.widthPercent + dw))
        const clamped = clampPos(s.xPercent + dx, s.yPercent + dy, nextW)
        return { ...s, widthPercent: nextW, xPercent: clamped.x, yPercent: clamped.y }
      })
    )
  }

  const selectedSig = selectedKey.startsWith('sig:')
    ? signatures.find(s => s.signatarioId === selectedKey.slice(4))
    : null

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.78)',
        backdropFilter: 'blur(5px)',
        WebkitBackdropFilter: 'blur(5px)',
        zIndex: 10040,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top Bar */}
      <div style={{ padding: '12px 16px', background: '#0f172a', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '15px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Move size={17} color="#60a5fa" /> Posicionar Assinaturas & Selo na Folha A4
          </div>
          <div style={{ fontSize: '12px', color: '#94a3b8' }}>
            Arraste com o dedo ou mouse para posicionar. Toque em um bloco para ajuste fino.
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={onAutoAlign}
            style={{ minHeight: 38, padding: '6px 12px', background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '8px', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <RotateCcw size={14} /> Alinhar Rodapé
          </button>
          {onSaveForTemplate && (
            <button
              type="button"
              onClick={onSaveForTemplate}
              style={{ minHeight: 38, padding: '6px 12px', background: '#1d4ed8', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <Save size={14} /> Salvar no Modelo
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            style={{ minHeight: 38, padding: '6px 14px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Check size={15} /> Concluir
          </button>
        </div>
      </div>

      {/* Palco A4 Arrastável */}
      <div
        ref={stageRef}
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '14px 10px',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'flex-start',
          background: '#334155',
        }}
      >
        <div
          ref={pageBoxRef}
          style={{
            width: `${A4_W_PX * scale}px`,
            height: `${A4_H_PX * scale}px`,
            position: 'relative',
            background: '#fff',
            boxShadow: '0 20px 50px rgba(0,0,0,0.4)',
            flexShrink: 0,
            overflow: 'hidden',
            userSelect: 'none',
          }}
        >
          {/* Folha A4 real escalonada */}
          <div
            style={{
              width: `${A4_W_PX}px`,
              height: `${A4_H_PX}px`,
              position: 'absolute',
              top: 0,
              left: 0,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
              pointerEvents: 'none',
            }}
          >
            {timbradoUrl && (
              <img
                src={timbradoUrl}
                alt="Timbrado"
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'fill', zIndex: 1 }}
              />
            )}

            {/* Guia sutil da área útil das margens */}
            <div
              style={{
                position: 'absolute',
                top: `${(margins.top * 96) / 25.4}px`,
                bottom: `${(margins.bottom * 96) / 25.4}px`,
                left: `${(margins.left * 96) / 25.4}px`,
                right: `${(margins.right * 96) / 25.4}px`,
                border: '1px dashed rgba(37, 99, 235, 0.35)',
                zIndex: 2,
              }}
            />

            <div
              className="documento-texto-overlay"
              style={{
                position: 'absolute',
                top: `${(margins.top * 96) / 25.4}px`,
                bottom: `${(margins.bottom * 96) / 25.4}px`,
                left: `${(margins.left * 96) / 25.4}px`,
                right: `${(margins.right * 96) / 25.4}px`,
                zIndex: 2,
                color: '#000',
                fontSize: '14px',
                lineHeight: 1.6,
                textAlign: 'justify',
                fontFamily: "'Times New Roman', Times, 'Liberation Serif', serif",
              }}
              dangerouslySetInnerHTML={{ __html: htmlContent }}
            />
          </div>

          {/* Overlays interativos em % exata da página */}
          {signatures.map(sig => {
            const key = `sig:${sig.signatarioId}`
            const isSel = selectedKey === key
            const isFormal = sig.estiloCaligrafico === 'formal'
            const displayName = formatSignatureDisplayName(sanitizeSignerName(sig.nome), 28)

            return (
              <div
                key={sig.signatarioId}
                onPointerDown={e => startDrag(key, sig.xPercent, sig.yPercent, e)}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                style={{
                  position: 'absolute',
                  left: `${sig.xPercent}%`,
                  top: `${sig.yPercent}%`,
                  width: `${sig.widthPercent}%`,
                  zIndex: isSel ? 20 : 12,
                  touchAction: 'none',
                  cursor: 'grab',
                  padding: `${4 * scale}px ${6 * scale}px`,
                  borderRadius: '6px',
                  border: isSel ? '2px solid #2563eb' : '1.5px dashed rgba(37, 99, 235, 0.7)',
                  background: isSel ? 'rgba(239, 246, 255, 0.88)' : 'rgba(255, 255, 255, 0.75)',
                  boxShadow: isSel ? '0 4px 14px rgba(37,99,235,0.28)' : 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  boxSizing: 'border-box',
                }}
              >
                {sig.assinaturaBase64 ? (
                  <img
                    src={sig.assinaturaBase64}
                    alt={sig.nome}
                    draggable={false}
                    onDragStart={e => e.preventDefault()}
                    style={{
                      height: `${Math.max(16, 40 * scale)}px`,
                      maxWidth: '100%',
                      objectFit: 'contain',
                      pointerEvents: 'none',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      fontFamily: isFormal
                        ? "'Georgia', 'Times New Roman', serif"
                        : "'Dancing Script', 'Caveat', cursive",
                      fontStyle: isFormal ? 'italic' : 'normal',
                      fontWeight: 700,
                      color: '#0f2757',
                      fontSize: `${Math.max(9, 21 * scale)}px`,
                      lineHeight: 1.1,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: '100%',
                    }}
                  >
                    {displayName}
                  </div>
                )}
                <div style={{ width: '92%', borderTop: '1px solid #1e293b', marginTop: `${2 * scale}px`, paddingTop: `${2 * scale}px` }}>
                  <div style={{ fontSize: `${Math.max(6, 9.5 * scale)}px`, fontWeight: 700, color: '#0f172a', lineHeight: 1.15 }}>
                    {sig.nome}
                  </div>
                  <div style={{ fontSize: `${Math.max(5.5, 8 * scale)}px`, color: '#475569', lineHeight: 1.15 }}>
                    {sig.cargo}
                  </div>
                </div>
              </div>
            )
          })}

          {seal.enabled && (
            <div
              onPointerDown={e => startDrag('seal', seal.xPercent, seal.yPercent, e)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              style={{
                position: 'absolute',
                left: `${seal.xPercent}%`,
                top: `${seal.yPercent}%`,
                width: `${seal.widthPercent}%`,
                zIndex: selectedKey === 'seal' ? 20 : 11,
                touchAction: 'none',
                cursor: 'grab',
                padding: `${5 * scale}px ${7 * scale}px`,
                borderRadius: '6px',
                border: selectedKey === 'seal' ? '2px solid #059669' : '1.5px dashed rgba(5, 150, 105, 0.75)',
                background: selectedKey === 'seal' ? 'rgba(236, 253, 245, 0.92)' : 'rgba(248, 250, 252, 0.85)',
                boxShadow: selectedKey === 'seal' ? '0 4px 14px rgba(5,150,105,0.25)' : 'none',
                display: 'flex',
                alignItems: 'center',
                gap: `${8 * scale}px`,
                boxSizing: 'border-box',
              }}
            >
              <div
                style={{
                  width: `${Math.max(18, 46 * scale)}px`,
                  height: `${Math.max(18, 46 * scale)}px`,
                  borderRadius: '4px',
                  border: '1px solid #0f172a',
                  background: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: `${Math.max(5.5, 8 * scale)}px`,
                  fontWeight: 800,
                  color: '#0f172a',
                  flexShrink: 0,
                }}
              >
                QR
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: `${Math.max(6, 9 * scale)}px`, fontWeight: 800, color: '#065f46', lineHeight: 1.2, display: 'flex', alignItems: 'center', gap: '3px' }}>
                  <ShieldCheck size={Math.max(8, 11 * scale)} /> Selo Digital de Autenticidade • Validade Jurídica
                </div>
                <div style={{ fontSize: `${Math.max(5, 7.5 * scale)}px`, color: '#334155', lineHeight: 1.25 }}>
                  Protocolo IMP-DOC • SHA-256 + PKCS#7 • Lei 14.063/2020 & MP 2.200-2/2001
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Barra inferior de Ajuste Fino (Touch-Friendly) */}
      <div
        style={{
          padding: '10px 14px calc(10px + env(safe-area-inset-bottom, 0px))',
          background: '#0f172a',
          color: '#fff',
          borderTop: '1px solid #1e293b',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
        }}
      >
        <div style={{ fontSize: '12.5px', color: '#cbd5e1', fontWeight: 600 }}>
          Selecionado:{' '}
          <strong style={{ color: '#fff' }}>
            {selectedKey === 'seal' ? 'Selo Jurídico + QR Code' : selectedSig?.nome || 'Nenhum'}
          </strong>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => nudgeSelected(-1.5, 0)}
            aria-label="Mover para esquerda"
            style={{ minWidth: 40, minHeight: 40, borderRadius: '8px', border: '1px solid #334155', background: '#1e293b', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <ArrowLeft size={16} />
          </button>
          <button
            type="button"
            onClick={() => nudgeSelected(0, -1.5)}
            aria-label="Mover para cima"
            style={{ minWidth: 40, minHeight: 40, borderRadius: '8px', border: '1px solid #334155', background: '#1e293b', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <ArrowUp size={16} />
          </button>
          <button
            type="button"
            onClick={() => nudgeSelected(0, 1.5)}
            aria-label="Mover para baixo"
            style={{ minWidth: 40, minHeight: 40, borderRadius: '8px', border: '1px solid #334155', background: '#1e293b', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <ArrowDown size={16} />
          </button>
          <button
            type="button"
            onClick={() => nudgeSelected(1.5, 0)}
            aria-label="Mover para direita"
            style={{ minWidth: 40, minHeight: 40, borderRadius: '8px', border: '1px solid #334155', background: '#1e293b', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <ArrowRight size={16} />
          </button>
          <div style={{ width: 1, height: 24, background: '#334155', margin: '0 4px' }} />
          <button
            type="button"
            onClick={() => nudgeSelected(0, 0, -4)}
            aria-label="Diminuir largura"
            style={{ minWidth: 40, minHeight: 40, borderRadius: '8px', border: '1px solid #334155', background: '#1e293b', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <ZoomOut size={16} />
          </button>
          <button
            type="button"
            onClick={() => nudgeSelected(0, 0, 4)}
            aria-label="Aumentar largura"
            style={{ minWidth: 40, minHeight: 40, borderRadius: '8px', border: '1px solid #334155', background: '#1e293b', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <ZoomIn size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}

'use client'

import React, { useRef, useState } from 'react'
import { Crosshair, Move, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import type { AvatarItemType } from '@/lib/impacto-play/avatarStudioMeta'
import { cn } from '@/lib/utils'

export interface ImageTransformState {
  zoom: number
  offsetX: number
  offsetY: number
}

export const DEFAULT_IMAGE_TRANSFORM: ImageTransformState = {
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
}

export const MIN_ZOOM = 0.4
export const MAX_ZOOM = 2.5
const MAX_OFFSET_PCT = 75

export function isImageTransformModified(t: ImageTransformState): boolean {
  return (
    Math.abs(t.zoom - 1) > 0.005 ||
    Math.abs(t.offsetX) > 0.1 ||
    Math.abs(t.offsetY) > 0.1
  )
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val))
}

function loadImageForCanvas(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => resolve(img)
    img.onerror = () => {
      reject(
        new Error(
          'Não foi possível processar esta imagem para ajuste. Se for uma URL externa com bloqueio de CORS, baixe a imagem e use "Enviar Arquivo".'
        )
      )
    }
    img.src = src
  })
}

export async function renderAdjustedImageToFile(params: {
  src: string
  type: AvatarItemType
  transform: ImageTransformState
  fileNameBase?: string
}): Promise<File> {
  const { src, type, transform, fileNameBase = 'item' } = params
  const img = await loadImageForCanvas(src)

  const isBg = type === 'background'
  const cw = isBg ? 800 : 512
  const ch = isBg ? 600 : 512

  const canvas = document.createElement('canvas')
  canvas.width = cw
  canvas.height = ch
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Navegador não suporta processamento de imagem em canvas.')
  }

  ctx.clearRect(0, 0, cw, ch)

  const nw = img.naturalWidth || cw
  const nh = img.naturalHeight || ch
  const baseScale = isBg ? Math.max(cw / nw, ch / nh) : Math.min(cw / nw, ch / nh)
  const dw = nw * baseScale
  const dh = nh * baseScale

  ctx.save()
  ctx.translate(cw / 2 + (transform.offsetX / 100) * cw, ch / 2 + (transform.offsetY / 100) * ch)
  ctx.scale(transform.zoom, transform.zoom)
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh)
  ctx.restore()

  const blob = await new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob(b => {
        if (b) resolve(b)
        else reject(new Error('Falha ao gerar imagem ajustada.'))
      }, 'image/png')
    } catch {
      reject(
        new Error(
          'Bloqueio de segurança (CORS) ao exportar URL externa. Baixe a imagem e envie via "Enviar Arquivo".'
        )
      )
    }
  })

  const safeSlug = fileNameBase
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)

  return new File([blob], `${safeSlug || 'item'}-ajustado.png`, { type: 'image/png' })
}

interface ShopImageAdjusterProps {
  src: string
  type: AvatarItemType
  transform: ImageTransformState
  onChange: (next: ImageTransformState) => void
  disabled?: boolean
}

export const ShopImageAdjuster: React.FC<ShopImageAdjusterProps> = ({
  src,
  type,
  transform,
  onChange,
  disabled = false,
}) => {
  const stageRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    pointerId: number
    startClientX: number
    startClientY: number
    startOffsetX: number
    startOffsetY: number
    width: number
    height: number
  } | null>(null)
  const [dragging, setDragging] = useState(false)

  if (!src) return null

  const modified = isImageTransformModified(transform)
  const zoomPct = Math.round(transform.zoom * 100)
  const isBg = type === 'background'

  const updateZoom = (nextZoom: number) => {
    onChange({
      ...transform,
      zoom: Number(clamp(nextZoom, MIN_ZOOM, MAX_ZOOM).toFixed(2)),
    })
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return
    const el = stageRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    el.setPointerCapture(e.pointerId)
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startOffsetX: transform.offsetX,
      startOffsetY: transform.offsetY,
      width: rect.width,
      height: rect.height,
    }
    setDragging(true)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return

    const dxPct = ((e.clientX - drag.startClientX) / drag.width) * 100
    const dyPct = ((e.clientY - drag.startClientY) / drag.height) * 100

    onChange({
      ...transform,
      offsetX: Number(clamp(drag.startOffsetX + dxPct, -MAX_OFFSET_PCT, MAX_OFFSET_PCT).toFixed(1)),
      offsetY: Number(clamp(drag.startOffsetY + dyPct, -MAX_OFFSET_PCT, MAX_OFFSET_PCT).toFixed(1)),
    })
  }

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    dragRef.current = null
    setDragging(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return
    const step = e.shiftKey ? 5 : 2
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      onChange({ ...transform, offsetX: clamp(transform.offsetX - step, -MAX_OFFSET_PCT, MAX_OFFSET_PCT) })
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      onChange({ ...transform, offsetX: clamp(transform.offsetX + step, -MAX_OFFSET_PCT, MAX_OFFSET_PCT) })
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      onChange({ ...transform, offsetY: clamp(transform.offsetY - step, -MAX_OFFSET_PCT, MAX_OFFSET_PCT) })
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      onChange({ ...transform, offsetY: clamp(transform.offsetY + step, -MAX_OFFSET_PCT, MAX_OFFSET_PCT) })
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault()
      updateZoom(transform.zoom + 0.1)
    } else if (e.key === '-') {
      e.preventDefault()
      updateZoom(transform.zoom - 0.1)
    }
  }

  return (
    <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Move size={13} className="text-cyan-300" />
          <span className="text-[11px] font-black text-white">Ajustar Zoom e Posição</span>
          {modified && (
            <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[10px] font-bold">
              Ajustado
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {(Math.abs(transform.offsetX) > 0.1 || Math.abs(transform.offsetY) > 0.1) && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange({ ...transform, offsetX: 0, offsetY: 0 })}
              className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              title="Centralizar imagem mantendo o zoom"
            >
              <Crosshair size={11} /> Centralizar
            </button>
          )}
          {modified && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange(DEFAULT_IMAGE_TRANSFORM)}
              className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              title="Voltar ao zoom e posição originais"
            >
              <RotateCcw size={11} /> Resetar
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-3.5">
        {/* Interactive Drag Stage */}
        <div
          ref={stageRef}
          tabIndex={disabled ? -1 : 0}
          role="application"
          aria-label="Área de ajuste de posição da imagem. Arraste ou use as setas do teclado para mover."
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUpOrCancel}
          onPointerCancel={handlePointerUpOrCancel}
          onKeyDown={handleKeyDown}
          className={cn(
            'relative shrink-0 rounded-xl border overflow-hidden select-none touch-none focus:outline-none focus:ring-2 focus:ring-cyan-400/60',
            isBg ? 'aspect-[4/3] w-40' : 'aspect-square w-32',
            dragging ? 'cursor-grabbing border-cyan-400' : 'cursor-grab border-white/20 hover:border-white/35',
            disabled && 'opacity-50 pointer-events-none'
          )}
          style={{
            backgroundImage:
              'linear-gradient(45deg, rgba(255,255,255,0.05) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.05) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.05) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.05) 75%)',
            backgroundSize: '16px 16px',
            backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
            backgroundColor: '#090d1a',
          }}
        >
          <img
            src={src}
            alt="Ajuste de enquadramento"
            draggable={false}
            className={cn(
              'w-full h-full pointer-events-none',
              isBg ? 'object-cover' : 'object-contain'
            )}
            style={{
              transform: `translate(${transform.offsetX}%, ${transform.offsetY}%) scale(${transform.zoom})`,
              transformOrigin: 'center center',
            }}
          />

          {/* Subtle Center Guide */}
          <div
            aria-hidden="true"
            className={cn(
              'absolute inset-0 pointer-events-none transition-opacity',
              dragging ? 'opacity-65' : 'opacity-20'
            )}
          >
            <div className="absolute left-1/2 top-0 bottom-0 w-px bg-cyan-300/60" />
            <div className="absolute top-1/2 left-0 right-0 h-px bg-cyan-300/60" />
          </div>
        </div>

        {/* Zoom & Position Info Controls */}
        <div className="flex-1 w-full space-y-2.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-slate-200">Zoom</span>
              <span className="font-black text-cyan-200 tabular-nums">{zoomPct}%</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={disabled || transform.zoom <= MIN_ZOOM}
                onClick={() => updateZoom(transform.zoom - 0.1)}
                aria-label="Diminuir zoom"
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 cursor-pointer disabled:opacity-35"
              >
                <ZoomOut size={14} />
              </button>

              <input
                type="range"
                aria-label="Controle de zoom da imagem"
                min={Math.round(MIN_ZOOM * 100)}
                max={Math.round(MAX_ZOOM * 100)}
                step={2}
                disabled={disabled}
                value={zoomPct}
                onChange={e => updateZoom(Number(e.target.value) / 100)}
                className="flex-1 accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
              />

              <button
                type="button"
                disabled={disabled || transform.zoom >= MAX_ZOOM}
                onClick={() => updateZoom(transform.zoom + 0.1)}
                aria-label="Aumentar zoom"
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 cursor-pointer disabled:opacity-35"
              >
                <ZoomIn size={14} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
            <span>Arraste a imagem ao lado para posicionar melhor.</span>
            <span className="font-mono text-slate-300 tabular-nums">
              X: {Math.round(transform.offsetX)}% · Y: {Math.round(transform.offsetY)}%
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

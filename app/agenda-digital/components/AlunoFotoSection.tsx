'use client'

import React, { useState, useRef, useEffect, useId, useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Camera,
  ImagePlus,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Check,
  X,
  Loader2,
  AlertTriangle,
  Lock,
  Move,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { useApp } from '@/lib/context'
import { isStandaloneStudentSession } from '@/lib/auth/moduleRouting'
import { getInitials, isValidStudentPhoto } from '@/lib/utils'
import {
  CropFrameState,
  clampCropOffsets,
  computePinchCropState,
  drawCroppedStudentFrame,
  exportCroppedStudentPhotoJpeg,
  prepareWorkingStudentImage,
  syncLocalStudentPhotoCaches,
} from '@/lib/utils/studentPhotoClient'

interface AlunoFotoSectionProps {
  aluno: any
  slug?: string
  isStudentView?: boolean
  isMirroring?: boolean
  mode?: 'both' | 'inline-only' | 'modal-only'
  onPhotoUpdated?: (nextFoto: string | null) => void
}

const FOTO_SECTION_STYLES = `
  .ad-foto-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 16px 18px;
    border-radius: 20px;
    background: linear-gradient(135deg, #f8fafc 0%, #eef2ff 100%);
    border: 1.5px solid #e0e7ff;
    box-shadow: 0 4px 14px -6px rgba(79, 70, 229, 0.12);
  }

  .ad-foto-strip-left {
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
    flex: 1;
  }

  .ad-foto-thumb-btn {
    position: relative;
    width: 72px;
    height: 72px;
    border-radius: 18px;
    padding: 0;
    border: 2px solid rgba(199, 210, 254, 0.95);
    background: linear-gradient(135deg, #e0e7ff 0%, #ede9fe 100%);
    color: #4338ca;
    font-family: 'Outfit', Inter, sans-serif;
    font-size: 22px;
    font-weight: 900;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    flex-shrink: 0;
    box-shadow: 0 6px 16px rgba(79, 70, 229, 0.16);
    transition: transform 0.16s ease, box-shadow 0.16s ease;
  }

  .ad-foto-thumb-btn.editable {
    cursor: pointer;
  }

  .ad-foto-thumb-btn.editable:hover {
    transform: translateY(-1px);
    box-shadow: 0 10px 22px rgba(79, 70, 229, 0.24);
  }

  .ad-foto-thumb-badge {
    position: absolute;
    bottom: -3px;
    right: -3px;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: linear-gradient(135deg, #4f46e5 0%, #6366f1 100%);
    color: #ffffff;
    border: 2px solid #ffffff;
    box-shadow: 0 2px 8px rgba(79, 70, 229, 0.35);
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }

  .ad-foto-actions-group {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .ad-foto-primary-btn {
    min-height: 44px;
    padding: 0 16px;
    border-radius: 14px;
    border: none;
    background: linear-gradient(135deg, #4f46e5 0%, #6366f1 60%, #7c3aed 100%);
    color: #ffffff;
    font-family: 'Outfit', Inter, sans-serif;
    font-size: 13.5px;
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    cursor: pointer;
    white-space: nowrap;
    box-shadow: 0 6px 16px -4px rgba(79, 70, 229, 0.38);
    transition: transform 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
    -webkit-tap-highlight-color: transparent;
  }

  .ad-foto-primary-btn:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: 0 10px 20px -4px rgba(79, 70, 229, 0.45);
  }

  .ad-foto-primary-btn:active:not(:disabled) {
    transform: scale(0.98);
  }

  .ad-foto-primary-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  /* Dialog nativo com contenção de scroll conforme Modern Web Guidance */
  dialog.ad-foto-dialog {
    margin: auto;
    padding: 0;
    border: none;
    border-radius: 26px;
    width: min(480px, calc(100dvw - 24px));
    max-height: min(92dvh, 720px);
    background: #ffffff;
    color: #0f172a;
    box-shadow: 0 24px 64px -12px rgba(15, 23, 42, 0.35);
    overflow: hidden;
    font-family: 'Outfit', Inter, sans-serif;
  }

  dialog.ad-foto-dialog[open] {
    display: flex;
    flex-direction: column;
    animation: adModalSlideUp 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  dialog.ad-foto-dialog:modal {
    overscroll-behavior: contain;
  }

  dialog.ad-foto-dialog::backdrop {
    overflow: hidden;
    overscroll-behavior: contain;
    background: rgba(15, 23, 42, 0.56);
    backdrop-filter: blur(4px);
  }

  .ad-foto-dialog-body {
    padding: 20px;
    overflow-y: auto;
    overscroll-behavior: contain;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .ad-foto-source-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .ad-foto-source-btn {
    min-height: 50px;
    padding: 10px 14px;
    border-radius: 16px;
    border: 1.5px solid #e2e8f0;
    background: #f8fafc;
    color: #0f172a;
    font-family: 'Outfit', Inter, sans-serif;
    font-size: 13.5px;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    cursor: pointer;
    transition: border-color 0.15s ease, background-color 0.15s ease, transform 0.15s ease;
    -webkit-tap-highlight-color: transparent;
  }

  .ad-foto-source-btn:hover:not(:disabled) {
    background: #eef2ff;
    border-color: #c7d2fe;
    color: #4338ca;
  }

  .ad-foto-source-btn.primary {
    background: linear-gradient(135deg, #4f46e5 0%, #6366f1 100%);
    border-color: transparent;
    color: #ffffff;
    box-shadow: 0 6px 18px -4px rgba(79, 70, 229, 0.35);
  }

  .ad-foto-source-btn.primary:hover:not(:disabled) {
    background: linear-gradient(135deg, #4338ca 0%, #4f46e5 100%);
    color: #ffffff;
  }

  .ad-foto-crop-stage {
    position: relative;
    width: min(272px, 72vw);
    height: min(272px, 72vw);
    margin: 0 auto;
    border-radius: 24px;
    overflow: hidden;
    background: #f1f5f9;
    border: 2px solid #cbd5e1;
    box-shadow: 0 12px 28px -8px rgba(15, 23, 42, 0.18);
    touch-action: none;
    user-select: none;
    cursor: grab;
  }

  .ad-foto-crop-stage:active {
    cursor: grabbing;
  }

  .ad-foto-zoom-slider {
    flex: 1;
    accent-color: #4f46e5;
    height: 6px;
    cursor: pointer;
  }

  @keyframes adFotoAttentionPulse {
    0%, 100% {
      transform: scale(1);
      box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.55), 0 4px 12px rgba(234, 88, 12, 0.3);
    }
    50% {
      transform: scale(1.03);
      box-shadow: 0 0 0 7px rgba(245, 158, 11, 0), 0 6px 16px rgba(234, 88, 12, 0.42);
    }
  }

  @keyframes adFotoDotPulse {
    0%, 100% {
      opacity: 1;
      transform: scale(1);
    }
    50% {
      opacity: 0.45;
      transform: scale(1.35);
    }
  }

  .ad-foto-attention-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 10px;
    border-radius: 999px;
    background: linear-gradient(135deg, #f59e0b 0%, #ea580c 100%);
    color: #ffffff;
    font-size: 10.5px;
    font-weight: 900;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    line-height: 1;
    flex-shrink: 0;
    animation: adFotoAttentionPulse 1.7s ease-in-out infinite;
  }

  .ad-foto-attention-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #ffffff;
    animation: adFotoDotPulse 1.2s ease-in-out infinite;
  }

  .ad-foto-attention-callout {
    width: 100%;
    padding: 12px 14px;
    border-radius: 16px;
    background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%);
    border: 1.5px solid #f59e0b;
    box-shadow: 0 8px 20px -8px rgba(245, 158, 11, 0.35);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 7px;
    text-align: center;
  }

  .ad-foto-inline-callout {
    margin-top: 6px;
    padding: 8px 11px;
    border-radius: 12px;
    background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%);
    border: 1px solid #fbbf24;
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  @media (prefers-reduced-motion: reduce) {
    .ad-foto-attention-badge,
    .ad-foto-attention-dot {
      animation: none !important;
    }
  }

  @media (max-width: 680px) {
    .ad-foto-strip {
      flex-direction: column;
      align-items: stretch;
      padding: 14px;
      gap: 12px;
      border-radius: 18px;
    }

    .ad-foto-thumb-btn {
      width: 62px;
      height: 62px;
      border-radius: 16px;
      font-size: 20px;
    }

    .ad-foto-actions-group {
      width: 100%;
    }

    .ad-foto-primary-btn {
      flex: 1;
    }

    dialog.ad-foto-dialog {
      width: 100dvw;
      max-width: 100dvw;
      margin: auto 0 0 0;
      border-bottom-left-radius: 0;
      border-bottom-right-radius: 0;
      border-top-left-radius: 26px;
      border-top-right-radius: 26px;
      max-height: 92dvh;
    }

    .ad-foto-dialog-body {
      padding: 18px 16px max(20px, env(safe-area-inset-bottom)) 16px;
    }

    .ad-foto-source-grid {
      grid-template-columns: 1fr;
    }
  }
`

const INITIAL_CROP_STATE: CropFrameState = {
  offsetXRatio: 0,
  offsetYRatio: 0,
  zoom: 1,
  rotationDeg: 0,
}

export function AlunoFotoSection({
  aluno,
  slug,
  isStudentView = false,
  isMirroring = false,
  mode = 'both',
  onPhotoUpdated,
}: AlunoFotoSectionProps) {
  const queryClient = useQueryClient()
  const { currentUser, setCurrentUser } = useApp()

  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const galleryInputRef = useRef<HTMLInputElement | null>(null)
  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const cropStageRef = useRef<HTMLDivElement | null>(null)

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map())
  const dragStateRef = useRef<{
    active: boolean
    pointerId: number
    startX: number
    startY: number
    originOffsetX: number
    originOffsetY: number
  } | null>(null)
  const pinchStateRef = useRef<{
    active: boolean
    startDist: number
    startMidRatioX: number
    startMidRatioY: number
    startZoom: number
    startOffsetX: number
    startOffsetY: number
  } | null>(null)

  const dialogTitleId = useId()

  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isProcessingFile, setIsProcessingFile] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)

  // Imagem carregada para recorte/ajuste
  const [workingImage, setWorkingImage] = useState<{
    canvas: HTMLCanvasElement
    width: number
    height: number
  } | null>(null)
  const [cropState, setCropState] = useState<CropFrameState>(INITIAL_CROP_STATE)
  const cropStateRef = useRef<CropFrameState>(INITIAL_CROP_STATE)
  cropStateRef.current = cropState

  const alunoId = aluno?.id ? String(aluno.id) : ''
  const rawFotoCandidates = [
    aluno?.foto,
    aluno?.foto_url,
    aluno?.dados?.foto,
    aluno?.dados?.fotoUrl,
    aluno?.dados?.avatarUrl,
  ]
  const currentFoto = rawFotoCandidates.find((c) => isValidStudentPhoto(c)) || null
  const hasPhoto = Boolean(currentFoto)

  const resetGestureState = useCallback(() => {
    activePointersRef.current.clear()
    pinchStateRef.current = null
    dragStateRef.current = null
  }, [])

  const openModal = useCallback(() => {
    if (isMirroring) return
    resetGestureState()
    setWorkingImage(null)
    setCropState(INITIAL_CROP_STATE)
    setErrorMsg(null)
    const dialog = dialogRef.current
    if (dialog && !dialog.open) {
      dialog.showModal()
    }
    setIsDialogOpen(true)
  }, [isMirroring, resetGestureState])

  const closeModal = useCallback(() => {
    if (isSaving || isProcessingFile) return
    resetGestureState()
    const dialog = dialogRef.current
    if (dialog && dialog.open) {
      dialog.close('')
    }
    setIsDialogOpen(false)
    setWorkingImage(null)
    setErrorMsg(null)
  }, [isSaving, isProcessingFile, resetGestureState])

  const showInline = mode !== 'modal-only'
  const showModal = mode !== 'inline-only'

  const triggerOpenModal = useCallback(() => {
    if (isMirroring) return
    if (!showModal && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('ad:open-aluno-foto-modal'))
      return
    }
    openModal()
  }, [isMirroring, showModal, openModal])

  // Permite abrir a modal ao clicar no avatar do StudentHeaderCard em qualquer página da Agenda
  useEffect(() => {
    if (!showModal) return
    const handleExternalOpen = () => {
      openModal()
    }
    window.addEventListener('ad:open-aluno-foto-modal', handleExternalOpen)
    return () => window.removeEventListener('ad:open-aluno-foto-modal', handleExternalOpen)
  }, [openModal, showModal])

  // Eventos nativos do <dialog> + fallback light-dismiss para Safari
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    const handleClose = () => {
      dialog.returnValue = ''
      resetGestureState()
      setIsDialogOpen(false)
      setWorkingImage(null)
      setErrorMsg(null)
    }

    const handleCancel = (e: Event) => {
      if (isSaving || isProcessingFile) {
        e.preventDefault()
      }
    }

    dialog.addEventListener('close', handleClose)
    dialog.addEventListener('cancel', handleCancel)

    let removeFallback: (() => void) | undefined
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect()
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
      }
      const onPointerDown = (e: PointerEvent) => {
        if (!dialog.open) return
        pressedOutside = isOutside(e)
      }
      const onPointerUp = (e: PointerEvent) => {
        if (!dialog.open || isSaving || isProcessingFile) return
        if (pressedOutside && isOutside(e)) {
          dialog.close('')
        }
        pressedOutside = false
      }
      dialog.addEventListener('pointerdown', onPointerDown)
      dialog.addEventListener('pointerup', onPointerUp)
      removeFallback = () => {
        dialog.removeEventListener('pointerdown', onPointerDown)
        dialog.removeEventListener('pointerup', onPointerUp)
      }
    }

    return () => {
      dialog.removeEventListener('close', handleClose)
      dialog.removeEventListener('cancel', handleCancel)
      removeFallback?.()
    }
  }, [isSaving, isProcessingFile, resetGestureState])

  // Redesenha o canvas de preview sempre que zoom/pan/rotação/imagem mudarem
  useEffect(() => {
    if (!isDialogOpen || !workingImage || !previewCanvasRef.current) return
    const canvas = previewCanvasRef.current
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1
    const renderSize = Math.round(280 * dpr)
    if (canvas.width !== renderSize || canvas.height !== renderSize) {
      canvas.width = renderSize
      canvas.height = renderSize
    }
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return
    drawCroppedStudentFrame(ctx, renderSize, workingImage.canvas, workingImage.width, workingImage.height, cropState)
  }, [isDialogOpen, workingImage, cropState])

  const handleSelectedFile = async (file: File | null | undefined) => {
    if (!file) return
    setErrorMsg(null)
    setIsProcessingFile(true)
    try {
      const prepared = await prepareWorkingStudentImage(file)
      setWorkingImage(prepared)
      setCropState(INITIAL_CROP_STATE)
    } catch (err: any) {
      const msg = err?.message || 'Não foi possível carregar esta imagem.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setIsProcessingFile(false)
      if (galleryInputRef.current) galleryInputRef.current.value = ''
      if (cameraInputRef.current) cameraInputRef.current.value = ''
    }
  }

  const applyNewZoom = (nextZoomRaw: number) => {
    if (!workingImage) return
    const nextZoom = Math.max(1, Math.min(3, Number(nextZoomRaw.toFixed(2))))
    setCropState((prev) => {
      const clamped = clampCropOffsets(workingImage.width, workingImage.height, {
        ...prev,
        zoom: nextZoom,
      })
      return { ...prev, zoom: nextZoom, ...clamped }
    })
  }

  const handleRotate90 = () => {
    if (!workingImage) return
    setCropState((prev) => {
      const nextRot = (prev.rotationDeg + 90) % 360
      const clamped = clampCropOffsets(workingImage.width, workingImage.height, {
        ...prev,
        offsetXRatio: 0,
        offsetYRatio: 0,
        rotationDeg: nextRot,
      })
      return { ...prev, rotationDeg: nextRot, ...clamped }
    })
  }

  const beginPinchFromActivePointers = (stageEl: HTMLElement) => {
    const pts = Array.from(activePointersRef.current.values())
    if (pts.length < 2) return
    const [p1, p2] = pts
    const rect = stageEl.getBoundingClientRect()
    const stageSize = rect.width || 272
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y)
    const midX = (p1.x + p2.x) / 2
    const midY = (p1.y + p2.y) / 2
    const curr = cropStateRef.current

    dragStateRef.current = null
    pinchStateRef.current = {
      active: true,
      startDist: Math.max(12, dist),
      startMidRatioX: (midX - rect.left) / stageSize - 0.5,
      startMidRatioY: (midY - rect.top) / stageSize - 0.5,
      startZoom: curr.zoom,
      startOffsetX: curr.offsetXRatio,
      startOffsetY: curr.offsetYRatio,
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!workingImage || isSaving) return
    if (e.button !== 0 && e.pointerType === 'mouse') return
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {}

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

    if (activePointersRef.current.size >= 2) {
      beginPinchFromActivePointers(e.currentTarget)
      return
    }

    const curr = cropStateRef.current
    pinchStateRef.current = null
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originOffsetX: curr.offsetXRatio,
      originOffsetY: curr.offsetYRatio,
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!workingImage || isSaving) return
    if (!activePointersRef.current.has(e.pointerId)) return

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

    // Gesto de pinça com 2 dedos (zoom + pan simultâneos ancorados no ponto médio)
    if (activePointersRef.current.size >= 2) {
      if (!pinchStateRef.current?.active) {
        beginPinchFromActivePointers(e.currentTarget)
      }
      const pinch = pinchStateRef.current
      if (!pinch) return
      const pts = Array.from(activePointersRef.current.values())
      const [p1, p2] = pts
      const rect = e.currentTarget.getBoundingClientRect()
      const stageSize = rect.width || 272
      const currentDist = Math.hypot(p2.x - p1.x, p2.y - p1.y)
      const currentMidRatioX = ((p1.x + p2.x) / 2 - rect.left) / stageSize - 0.5
      const currentMidRatioY = ((p1.y + p2.y) / 2 - rect.top) / stageSize - 0.5

      setCropState((prev) =>
        computePinchCropState({
          srcW: workingImage.width,
          srcH: workingImage.height,
          rotationDeg: prev.rotationDeg,
          startZoom: pinch.startZoom,
          startOffsetXRatio: pinch.startOffsetX,
          startOffsetYRatio: pinch.startOffsetY,
          startDist: pinch.startDist,
          currentDist,
          startMidRatioX: pinch.startMidRatioX,
          startMidRatioY: pinch.startMidRatioY,
          currentMidRatioX,
          currentMidRatioY,
          minZoom: 1,
          maxZoom: 3,
        })
      )
      return
    }

    // Arraste com 1 dedo / mouse
    const drag = dragStateRef.current
    if (!drag || !drag.active || drag.pointerId !== e.pointerId) return
    const rect = e.currentTarget.getBoundingClientRect()
    const stageSize = rect.width || 272
    const dxRatio = (e.clientX - drag.startX) / stageSize
    const dyRatio = (e.clientY - drag.startY) / stageSize

    setCropState((prev) => {
      const candidate: CropFrameState = {
        ...prev,
        offsetXRatio: drag.originOffsetX + dxRatio,
        offsetYRatio: drag.originOffsetY + dyRatio,
      }
      const clamped = clampCropOffsets(workingImage.width, workingImage.height, candidate)
      return { ...prev, ...clamped }
    })
  }

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId)
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {}

    // Se saiu de pinça (2 dedos) para 1 dedo remanescente, re-ancora o arraste sem salto visual
    if (activePointersRef.current.size === 1) {
      pinchStateRef.current = null
      const entry = Array.from(activePointersRef.current.entries())[0]
      if (entry) {
        const [remId, remPt] = entry
        const curr = cropStateRef.current
        dragStateRef.current = {
          active: true,
          pointerId: remId,
          startX: remPt.x,
          startY: remPt.y,
          originOffsetX: curr.offsetXRatio,
          originOffsetY: curr.offsetYRatio,
        }
      }
      return
    }

    if (activePointersRef.current.size === 0) {
      pinchStateRef.current = null
      dragStateRef.current = null
    }
  }

  // Zoom via scroll do mouse ou gesto de pinça no trackpad sem rolar o fundo
  useEffect(() => {
    const stageEl = cropStageRef.current
    if (!isDialogOpen || !workingImage || !stageEl) return

    const handleWheel = (e: WheelEvent) => {
      if (isSaving) return
      e.preventDefault()
      const rect = stageEl.getBoundingClientRect()
      const stageSize = rect.width || 272
      const cursorRatioX = (e.clientX - rect.left) / stageSize - 0.5
      const cursorRatioY = (e.clientY - rect.top) / stageSize - 0.5
      const delta = e.deltaY < 0 ? 0.12 : -0.12

      setCropState((prev) =>
        computePinchCropState({
          srcW: workingImage.width,
          srcH: workingImage.height,
          rotationDeg: prev.rotationDeg,
          startZoom: prev.zoom,
          startOffsetXRatio: prev.offsetXRatio,
          startOffsetYRatio: prev.offsetYRatio,
          startDist: 100,
          currentDist: 100 * ((prev.zoom + delta) / Math.max(1, prev.zoom)),
          startMidRatioX: cursorRatioX,
          startMidRatioY: cursorRatioY,
          currentMidRatioX: cursorRatioX,
          currentMidRatioY: cursorRatioY,
          minZoom: 1,
          maxZoom: 3,
        })
      )
    }

    stageEl.addEventListener('wheel', handleWheel, { passive: false })
    return () => stageEl.removeEventListener('wheel', handleWheel)
  }, [isDialogOpen, workingImage, isSaving])

  const commitPhotoUpdate = async (nextFoto: string) => {
    if (!alunoId || !nextFoto) return
    setIsSaving(true)
    setErrorMsg(null)
    try {
      const res = await apiFetch('/api/agenda/aluno-foto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alunoId, foto: nextFoto }),
      })

      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || 'Não foi possível atualizar a foto do aluno.')
      }

      const savedFoto: string | null = json.foto ?? nextFoto

      // Atualiza caches locais e notifica StudentHeaderCard imediatamente
      syncLocalStudentPhotoCaches(alunoId, aluno?.matricula || aluno?.dados?.codigo, savedFoto)

      // Atualiza React Query cache local da página de perfil e invalida listagens
      const cacheSlug = slug || alunoId
      queryClient.setQueryData(['aluno', cacheSlug], (old: any) => {
        if (!old?.data) return old
        return {
          ...old,
          data: {
            ...old.data,
            foto: savedFoto,
            foto_url: null,
            dados: {
              ...(old.data.dados || {}),
              foto: savedFoto,
              foto_url: null,
              fotoUrl: null,
              avatarUrl: null,
            },
          },
        }
      })

      // Somente atualiza a foto da sessão logada se a sessão pertencer estritamente ao próprio aluno
      // (nunca sobrescrever foto de colaborador, administrador ou responsável).
      const isStrictStudentSession = Boolean(
        isStudentView &&
        !isMirroring &&
        savedFoto &&
        isStandaloneStudentSession(currentUser as any) &&
        (!(currentUser as any)?.aluno_id || String((currentUser as any).aluno_id) === String(alunoId))
      )
      if (isStrictStudentSession && currentUser && savedFoto) {
        try {
          setCurrentUser({ ...currentUser, foto: savedFoto })
          localStorage.setItem(`edu-user-photo-${currentUser.id}`, savedFoto)
        } catch {}
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['aluno', cacheSlug] }),
        ...(alunoId && alunoId !== cacheSlug
          ? [queryClient.invalidateQueries({ queryKey: ['aluno', alunoId] })]
          : []),
        queryClient.invalidateQueries({ queryKey: ['alunos'] }),
      ])

      toast.success('Foto do aluno atualizada com sucesso!')

      onPhotoUpdated?.(savedFoto)

      const dialog = dialogRef.current
      if (dialog && dialog.open) {
        dialog.close('')
      }
      setIsDialogOpen(false)
      setWorkingImage(null)
    } catch (err: any) {
      const msg = err?.message || 'Erro ao salvar a foto do aluno.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setIsSaving(false)
    }
  }

  const handleSaveCroppedPhoto = async () => {
    if (!workingImage || isSaving) return
    try {
      const dataUrl = exportCroppedStudentPhotoJpeg(
        workingImage.canvas,
        workingImage.width,
        workingImage.height,
        cropState,
        500
      )
      await commitPhotoUpdate(dataUrl)
    } catch (err: any) {
      const msg = err?.message || 'Erro ao gerar a imagem final.'
      setErrorMsg(msg)
      toast.error(msg)
    }
  }

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: FOTO_SECTION_STYLES }} />

      {showInline && (
        <div id="ad-foto-aluno-section" className="ad-foto-strip">
          <div className="ad-foto-strip-left">
            <button
              type="button"
              onClick={triggerOpenModal}
              disabled={isMirroring}
              className={`ad-foto-thumb-btn ${!isMirroring ? 'editable' : ''}`}
            aria-label={hasPhoto ? 'Alterar foto do aluno' : 'Adicionar foto do aluno'}
            title={
              isMirroring
                ? 'Edição desativada no modo de espelhamento'
                : hasPhoto
                ? 'Clique para visualizar ou alterar a foto'
                : 'Clique para adicionar a foto do aluno'
            }
          >
            {hasPhoto && currentFoto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={currentFoto}
                alt={aluno?.nome || 'Foto do aluno'}
                decoding="async"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : (
              getInitials(aluno?.nome || '')
            )}
            {!isMirroring && (
              <span className="ad-foto-thumb-badge" aria-hidden="true">
                <Camera size={12} strokeWidth={2.5} />
              </span>
            )}
          </button>

          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: '#4338ca',
                }}
              >
                Foto do Aluno
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '3px 9px',
                  borderRadius: 999,
                  fontSize: 10.5,
                  fontWeight: 800,
                  background: hasPhoto ? '#ecfdf5' : '#fffbeb',
                  border: `1px solid ${hasPhoto ? '#a7f3d0' : '#fde68a'}`,
                  color: hasPhoto ? '#047857' : '#b45309',
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: hasPhoto ? '#10b981' : '#f59e0b',
                  }}
                />
                {hasPhoto ? 'Foto cadastrada' : 'Sem foto'}
              </span>
            </div>
            <div className="ad-foto-inline-callout">
              <span className="ad-foto-attention-badge">
                <span className="ad-foto-attention-dot" aria-hidden="true" />
                <AlertTriangle size={11} strokeWidth={2.7} aria-hidden="true" />
                <span>Atenção</span>
              </span>
              <span
                style={{
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: '#78350f',
                  lineHeight: 1.35,
                  flex: '1 1 180px',
                }}
              >
                Foto deve ser focada no rosto inteiro para que as catracas reconheçam
              </span>
            </div>
          </div>
        </div>

        <div className="ad-foto-actions-group">
          {isMirroring ? (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 12px',
                borderRadius: 12,
                background: '#f1f5f9',
                color: '#64748b',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              <Lock size={13} /> Somente leitura
            </span>
          ) : (
            <button
              type="button"
              onClick={triggerOpenModal}
              disabled={isSaving}
              className="ad-foto-primary-btn"
            >
              <Camera size={16} strokeWidth={2.4} />
              <span>{hasPhoto ? 'Alterar Foto' : 'Adicionar Foto'}</span>
            </button>
          )}
        </div>
      </div>
      )}

      {showModal && (
        <>
          {/* Inputs ocultos para galeria e câmera móvel */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*,.heic,.heif"
        style={{ display: 'none' }}
        onChange={(e) => handleSelectedFile(e.target.files?.[0])}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="user"
        style={{ display: 'none' }}
        onChange={(e) => handleSelectedFile(e.target.files?.[0])}
      />

      {/* Dialog Nativo para Preview, Recorte e Envio */}
      <dialog
        ref={dialogRef}
        className="ad-foto-dialog"
        aria-labelledby={dialogTitleId}
        {...({ closedby: 'any' } as any)}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 55%, #7c3aed 100%)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                background: 'rgba(255,255,255,0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Camera size={19} strokeWidth={2.3} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h1
                id={dialogTitleId}
                style={{
                  margin: 0,
                  fontSize: 16.5,
                  fontWeight: 800,
                  lineHeight: 1.2,
                  color: '#ffffff',
                }}
              >
                {workingImage
                  ? 'Ajustar Enquadramento'
                  : hasPhoto
                  ? 'Foto do Perfil do Aluno'
                  : 'Adicionar Foto do Aluno'}
              </h1>
              <p
                style={{
                  margin: '2px 0 0 0',
                  fontSize: 12,
                  color: 'rgba(255,255,255,0.88)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {aluno?.nome || 'Aluno'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeModal}
            disabled={isSaving || isProcessingFile}
            aria-label="Fechar janela de foto"
            style={{
              width: 36,
              height: 36,
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(255,255,255,0.2)',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: isSaving || isProcessingFile ? 'not-allowed' : 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="ad-foto-dialog-body">
          {errorMsg && (
            <div
              style={{
                padding: '11px 14px',
                borderRadius: 14,
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                fontSize: 13,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 9,
              }}
            >
              <AlertTriangle size={17} style={{ flexShrink: 0 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {isProcessingFile ? (
            <div
              style={{
                padding: '44px 16px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
                color: '#4338ca',
              }}
            >
              <Loader2 size={34} className="animate-spin" />
              <div style={{ fontSize: 14, fontWeight: 700 }}>Preparando imagem...</div>
              <div style={{ fontSize: 12, color: '#64748b' }}>
                Otimizando resolução e formato automaticamente
              </div>
            </div>
          ) : workingImage ? (
            <>
              {/* Stage interativo de recorte */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
                <div
                  ref={cropStageRef}
                  className="ad-foto-crop-stage"
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUpOrCancel}
                  onPointerCancel={handlePointerUpOrCancel}
                >
                  <canvas
                    ref={previewCanvasRef}
                    style={{ width: '100%', height: '100%', display: 'block', pointerEvents: 'none' }}
                  />
                  {/* Guia visual sutil circular para visualização do avatar na tabela e cards */}
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: 8,
                      borderRadius: '50%',
                      border: '1.5px dashed rgba(255,255,255,0.85)',
                      boxShadow: '0 0 0 999px rgba(15, 23, 42, 0.16)',
                      pointerEvents: 'none',
                    }}
                  />
                </div>

                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexWrap: 'wrap',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    color: '#475569',
                    textAlign: 'center',
                  }}
                >
                  <Move size={13} color="#4f46e5" />
                  <span>Arraste para centralizar • Pinça com 2 dedos para zoom</span>
                </div>
              </div>

              {/* Controles de Zoom e Rotação */}
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 16,
                  padding: '12px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => applyNewZoom(cropState.zoom - 0.15)}
                    disabled={cropState.zoom <= 1 || isSaving}
                    aria-label="Diminuir zoom"
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 10,
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#334155',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: cropState.zoom <= 1 ? 'not-allowed' : 'pointer',
                      opacity: cropState.zoom <= 1 ? 0.5 : 1,
                    }}
                  >
                    <ZoomOut size={16} />
                  </button>

                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.02}
                    value={cropState.zoom}
                    onChange={(e) => applyNewZoom(parseFloat(e.target.value))}
                    aria-label="Ajustar zoom da foto"
                    className="ad-foto-zoom-slider"
                  />

                  <button
                    type="button"
                    onClick={() => applyNewZoom(cropState.zoom + 0.15)}
                    disabled={cropState.zoom >= 3 || isSaving}
                    aria-label="Aumentar zoom"
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 10,
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#334155',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: cropState.zoom >= 3 ? 'not-allowed' : 'pointer',
                      opacity: cropState.zoom >= 3 ? 0.5 : 1,
                    }}
                  >
                    <ZoomIn size={16} />
                  </button>

                  <span
                    style={{
                      minWidth: 42,
                      textAlign: 'right',
                      fontSize: 12,
                      fontWeight: 800,
                      color: '#4338ca',
                    }}
                  >
                    {cropState.zoom.toFixed(1)}x
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={handleRotate90}
                    disabled={isSaving}
                    style={{
                      flex: 1,
                      minHeight: 40,
                      borderRadius: 12,
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#334155',
                      fontSize: 12.5,
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      cursor: 'pointer',
                    }}
                  >
                    <RotateCw size={15} /> Girar 90°
                  </button>

                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    disabled={isSaving}
                    style={{
                      flex: 1,
                      minHeight: 40,
                      borderRadius: 12,
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#334155',
                      fontSize: 12.5,
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      cursor: 'pointer',
                    }}
                  >
                    <ImagePlus size={15} /> Escolher Outra
                  </button>
                </div>
              </div>

              {/* Ações finais de salvamento */}
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => {
                    setWorkingImage(null)
                    setCropState(INITIAL_CROP_STATE)
                  }}
                  disabled={isSaving}
                  style={{
                    flex: 1,
                    minHeight: 46,
                    borderRadius: 14,
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    color: '#475569',
                    fontSize: 14,
                    fontWeight: 700,
                    cursor: isSaving ? 'not-allowed' : 'pointer',
                  }}
                >
                  Voltar
                </button>
                <button
                  type="button"
                  onClick={handleSaveCroppedPhoto}
                  disabled={isSaving}
                  className="ad-foto-primary-btn"
                  style={{ flex: 2, minHeight: 46, fontSize: 14.5 }}
                >
                  {isSaving ? (
                    <>
                      <Loader2 size={17} className="animate-spin" />
                      <span>Salvando...</span>
                    </>
                  ) : (
                    <>
                      <Check size={17} strokeWidth={2.6} />
                      <span>Salvar Foto</span>
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Área de preview atual / Drag and Drop */}
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setIsDragOver(true)
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setIsDragOver(false)
                  handleSelectedFile(e.dataTransfer.files?.[0])
                }}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 12,
                  padding: '18px 14px',
                  borderRadius: 20,
                  border: isDragOver ? '2px dashed #4f46e5' : '1.5px dashed #cbd5e1',
                  background: isDragOver ? '#eef2ff' : '#f8fafc',
                  transition: 'background-color 0.15s ease, border-color 0.15s ease',
                }}
              >
                <div
                  style={{
                    width: 144,
                    height: 144,
                    borderRadius: 28,
                    overflow: 'hidden',
                    background: 'linear-gradient(135deg, #e0e7ff 0%, #ede9fe 100%)',
                    border: '3px solid #ffffff',
                    boxShadow: '0 10px 26px rgba(79, 70, 229, 0.18)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#4338ca',
                    fontSize: 42,
                    fontWeight: 900,
                  }}
                >
                  {hasPhoto && currentFoto ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={currentFoto}
                      alt={aluno?.nome || 'Foto atual'}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  ) : (
                    getInitials(aluno?.nome || '')
                  )}
                </div>

                <div className="ad-foto-attention-callout">
                  <span className="ad-foto-attention-badge">
                    <span className="ad-foto-attention-dot" aria-hidden="true" />
                    <AlertTriangle size={12} strokeWidth={2.7} aria-hidden="true" />
                    <span>Atenção</span>
                  </span>
                  <p
                    style={{
                      margin: 0,
                      fontSize: 13.5,
                      fontWeight: 800,
                      color: '#78350f',
                      lineHeight: 1.4,
                    }}
                  >
                    Foto deve ser focada no rosto inteiro para que as catracas reconheçam
                  </p>
                </div>
              </div>

              {/* Botões de seleção (Galeria / Câmera) */}
              <div className="ad-foto-source-grid">
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  disabled={isSaving}
                  className="ad-foto-source-btn primary"
                >
                  <ImagePlus size={18} strokeWidth={2.3} />
                  <span>Escolher da Galeria</span>
                </button>

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={isSaving}
                  className="ad-foto-source-btn"
                >
                  <Camera size={18} strokeWidth={2.3} color="#4f46e5" />
                  <span>Tirar Foto</span>
                </button>
              </div>
            </>
          )}
        </div>
      </dialog>
        </>
      )}
    </>
  )
}

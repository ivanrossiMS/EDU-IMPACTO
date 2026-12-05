export interface CropFrameState {
  offsetXRatio: number
  offsetYRatio: number
  zoom: number
  rotationDeg: number
}

export function getRotatedDims(srcW: number, srcH: number, rotationDeg: number) {
  const norm = ((rotationDeg % 360) + 360) % 360
  if ((norm > 45 && norm < 135) || (norm > 225 && norm < 315)) {
    return { rotW: srcH, rotH: srcW }
  }
  return { rotW: srcW, rotH: srcH }
}

export function clampCropOffsets(
  srcW: number,
  srcH: number,
  state: CropFrameState
): { offsetXRatio: number; offsetYRatio: number } {
  const { rotW, rotH } = getRotatedDims(srcW, srcH, state.rotationDeg)
  if (rotW <= 0 || rotH <= 0) return { offsetXRatio: 0, offsetYRatio: 0 }

  const baseUnitScale = Math.max(1 / rotW, 1 / rotH)
  const scale = baseUnitScale * Math.max(1, state.zoom)
  const maxX = Math.max(0, (rotW * scale - 1) / 2)
  const maxY = Math.max(0, (rotH * scale - 1) / 2)

  return {
    offsetXRatio: Math.max(-maxX, Math.min(maxX, state.offsetXRatio)) || 0,
    offsetYRatio: Math.max(-maxY, Math.min(maxY, state.offsetYRatio)) || 0,
  }
}

export function computePinchCropState(params: {
  srcW: number
  srcH: number
  rotationDeg: number
  startZoom: number
  startOffsetXRatio: number
  startOffsetYRatio: number
  startDist: number
  currentDist: number
  startMidRatioX: number
  startMidRatioY: number
  currentMidRatioX: number
  currentMidRatioY: number
  minZoom?: number
  maxZoom?: number
}): CropFrameState {
  const minZoom = params.minZoom ?? 1
  const maxZoom = params.maxZoom ?? 3
  const safeStartDist = Math.max(12, params.startDist)
  const safeCurrentDist = Math.max(12, params.currentDist)
  const baseZoom = Math.max(minZoom, params.startZoom)
  const rawZoom = baseZoom * (safeCurrentDist / safeStartDist)
  const nextZoom = Math.max(minZoom, Math.min(maxZoom, Number(rawZoom.toFixed(3))))

  const scaleRatio = nextZoom / baseZoom
  const rawOffsetX = params.currentMidRatioX - scaleRatio * (params.startMidRatioX - params.startOffsetXRatio)
  const rawOffsetY = params.currentMidRatioY - scaleRatio * (params.startMidRatioY - params.startOffsetYRatio)

  const clamped = clampCropOffsets(params.srcW, params.srcH, {
    offsetXRatio: rawOffsetX,
    offsetYRatio: rawOffsetY,
    zoom: nextZoom,
    rotationDeg: params.rotationDeg,
  })

  return {
    ...clamped,
    zoom: nextZoom,
    rotationDeg: params.rotationDeg,
  }
}

export function drawCroppedStudentFrame(
  ctx: CanvasRenderingContext2D,
  size: number,
  source: HTMLCanvasElement | HTMLImageElement,
  srcW: number,
  srcH: number,
  state: CropFrameState
) {
  ctx.save()
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, size, size)

  if (srcW <= 0 || srcH <= 0) {
    ctx.restore()
    return
  }

  const { rotW, rotH } = getRotatedDims(srcW, srcH, state.rotationDeg)
  const clamped = clampCropOffsets(srcW, srcH, state)
  const scale = Math.max(size / rotW, size / rotH) * Math.max(1, state.zoom)

  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.translate(size / 2 + clamped.offsetXRatio * size, size / 2 + clamped.offsetYRatio * size)
  ctx.rotate((state.rotationDeg * Math.PI) / 180)
  ctx.scale(scale, scale)
  ctx.drawImage(source, -srcW / 2, -srcH / 2, srcW, srcH)
  ctx.restore()
}

export function exportCroppedStudentPhotoJpeg(
  source: HTMLCanvasElement | HTMLImageElement,
  srcW: number,
  srcH: number,
  state: CropFrameState,
  outputSize = 500
): string {
  const canvas = document.createElement('canvas')
  canvas.width = outputSize
  canvas.height = outputSize
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) {
    throw new Error('Não foi possível inicializar o editor de imagem.')
  }

  drawCroppedStudentFrame(ctx, outputSize, source, srcW, srcH, state)

  let dataUrl = canvas.toDataURL('image/jpeg', 0.85)
  if (dataUrl.length > 450_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.76)
  }
  return dataUrl
}

'use client'

import type { FaceLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision'
import { CropFrameState, clampCropOffsets, getRotatedDims } from './studentPhotoCrop'

export type FaceValidationReasonCode =
  | 'OK'
  | 'LOADING_MODEL'
  | 'MODEL_ERROR'
  | 'NO_FACE'
  | 'MULTIPLE_FACES'
  | 'HEAD_TILTED'
  | 'LOOKING_AWAY'
  | 'TOO_FAR'
  | 'TOO_CLOSE'
  | 'OUT_OF_FRAME'
  | 'TOO_DARK'
  | 'TOO_BRIGHT'
  | 'BLURRY'

export interface FaceValidationResult {
  valid: boolean
  reasonCode: FaceValidationReasonCode
  message: string
  hint: string
  faceCount: number
  rollDeg?: number
  faceHeightRatio?: number
}

const MEDIAPIPE_WASM_PATH = '/mediapipe/wasm'
const MEDIAPIPE_MODEL_PATH = '/mediapipe/face_landmarker.task'

function isBenignMediaPipeLog(args: unknown[]): boolean {
  const first = typeof args[0] === 'string' ? args[0] : ''
  return (
    first.startsWith('INFO:') ||
    first.includes('Created TensorFlow Lite XNNPACK delegate') ||
    first.includes('GL version:')
  )
}

function runSyncSuppressingMediaPipeInfo<T>(fn: () => T): T {
  const origError = console.error
  console.error = (...args: unknown[]) => {
    if (isBenignMediaPipeLog(args)) return
    origError.apply(console, args)
  }
  try {
    return fn()
  } finally {
    console.error = origError
  }
}

async function runAsyncSuppressingMediaPipeInfo<T>(fn: () => Promise<T>): Promise<T> {
  const origError = console.error
  console.error = (...args: unknown[]) => {
    if (isBenignMediaPipeLog(args)) return
    origError.apply(console, args)
  }
  try {
    return await fn()
  } finally {
    console.error = origError
  }
}

let imageLandmarkerPromise: Promise<FaceLandmarker> | null = null
let videoLandmarkerPromise: Promise<FaceLandmarker> | null = null

async function createFaceLandmarker(runningMode: 'IMAGE' | 'VIDEO'): Promise<FaceLandmarker> {
  return runAsyncSuppressingMediaPipeInfo(async () => {
    const vision = await import('@mediapipe/tasks-vision')
    const filesetResolver = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_PATH)

    try {
      return await vision.FaceLandmarker.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath: MEDIAPIPE_MODEL_PATH,
          delegate: 'GPU',
        },
        runningMode,
        numFaces: 3,
        minFaceDetectionConfidence: 0.55,
        minFacePresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      })
    } catch {
      // Fallback para CPU caso o WebView/dispositivo não suporte WebGL GPU delegate
      return await vision.FaceLandmarker.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath: MEDIAPIPE_MODEL_PATH,
          delegate: 'CPU',
        },
        runningMode,
        numFaces: 3,
        minFaceDetectionConfidence: 0.55,
        minFacePresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      })
    }
  })
}

export function getImageFaceLandmarker(): Promise<FaceLandmarker> {
  if (!imageLandmarkerPromise) {
    imageLandmarkerPromise = createFaceLandmarker('IMAGE').catch((err) => {
      imageLandmarkerPromise = null
      throw err
    })
  }
  return imageLandmarkerPromise
}

export function getVideoFaceLandmarker(): Promise<FaceLandmarker> {
  if (!videoLandmarkerPromise) {
    videoLandmarkerPromise = createFaceLandmarker('VIDEO').catch((err) => {
      videoLandmarkerPromise = null
      throw err
    })
  }
  return videoLandmarkerPromise
}

export function preloadFaceLandmarker(mode: 'IMAGE' | 'VIDEO' = 'IMAGE') {
  if (typeof window === 'undefined') return
  if (mode === 'VIDEO') {
    getVideoFaceLandmarker().catch(() => {})
  } else {
    getImageFaceLandmarker().catch(() => {})
  }
}

interface ExtractedFaceMetrics {
  minX: number
  maxX: number
  minY: number
  maxY: number
  centerX: number
  centerY: number
  eyeMidX: number
  eyeMidY: number
  rollDeg: number
  yawRatio: number
  noseToEyeRatio: number
}

function extractFaceMetrics(
  landmarks: NormalizedLandmark[],
  sourceWidth: number,
  sourceHeight: number
): ExtractedFaceMetrics {
  let minX = 1
  let maxX = 0
  let minY = 1
  let maxY = 0

  for (const lm of landmarks) {
    if (lm.x < minX) minX = lm.x
    if (lm.x > maxX) maxX = lm.x
    if (lm.y < minY) minY = lm.y
    if (lm.y > maxY) maxY = lm.y
  }

  // Pontos anatômicos padrão da malha de 468/478 pontos do MediaPipe
  const leftEyeOuter = landmarks[33] || landmarks[0]
  const leftEyeInner = landmarks[133] || landmarks[0]
  const rightEyeInner = landmarks[362] || landmarks[0]
  const rightEyeOuter = landmarks[263] || landmarks[0]
  const noseTip = landmarks[1] || landmarks[4] || landmarks[0]
  const forehead = landmarks[10] || landmarks[0]
  const chin = landmarks[152] || landmarks[0]
  const leftCheek = landmarks[234] || landmarks[0]
  const rightCheek = landmarks[454] || landmarks[0]

  const leftEyeX = (leftEyeOuter.x + leftEyeInner.x) / 2
  const leftEyeY = (leftEyeOuter.y + leftEyeInner.y) / 2
  const rightEyeX = (rightEyeOuter.x + rightEyeInner.x) / 2
  const rightEyeY = (rightEyeOuter.y + rightEyeInner.y) / 2

  const dxPx = (rightEyeX - leftEyeX) * sourceWidth
  const dyPx = (rightEyeY - leftEyeY) * sourceHeight
  const rollDeg = (Math.atan2(dyPx, dxPx) * 180) / Math.PI

  // Yaw aproximado comparando distância do nariz até cada lateral do rosto
  const leftSpan = Math.hypot((noseTip.x - leftCheek.x) * sourceWidth, (noseTip.y - leftCheek.y) * sourceHeight)
  const rightSpan = Math.hypot((rightCheek.x - noseTip.x) * sourceWidth, (rightCheek.y - noseTip.y) * sourceHeight)
  const yawRatio = Math.abs(leftSpan - rightSpan) / Math.max(1, leftSpan + rightSpan)

  const eyeMidX = (leftEyeX + rightEyeX) / 2
  const eyeMidY = (leftEyeY + rightEyeY) / 2
  const faceHeightNorm = Math.max(0.01, maxY - minY)
  const noseToEyeRatio = (noseTip.y - eyeMidY) / faceHeightNorm

  return {
    minX,
    maxX,
    minY,
    maxY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
    eyeMidX,
    eyeMidY,
    rollDeg,
    yawRatio,
    noseToEyeRatio,
  }
}

let analysisCanvas: HTMLCanvasElement | null = null

function analyzeLightingAndSharpness(
  source: HTMLCanvasElement | HTMLVideoElement,
  srcW: number,
  srcH: number,
  roiNorm: { minX: number; maxX: number; minY: number; maxY: number },
  checkBlur: boolean
): { meanLuma: number; sharpness: number } {
  if (typeof document === 'undefined' || srcW <= 0 || srcH <= 0) {
    return { meanLuma: 128, sharpness: 100 }
  }

  if (!analysisCanvas) {
    analysisCanvas = document.createElement('canvas')
  }
  const sampleSize = 140
  analysisCanvas.width = sampleSize
  analysisCanvas.height = sampleSize
  const ctx = analysisCanvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return { meanLuma: 128, sharpness: 100 }

  ctx.drawImage(source, 0, 0, sampleSize, sampleSize)
  const imgData = ctx.getImageData(0, 0, sampleSize, sampleSize).data

  const x0 = Math.max(1, Math.floor(roiNorm.minX * sampleSize))
  const x1 = Math.min(sampleSize - 2, Math.ceil(roiNorm.maxX * sampleSize))
  const y0 = Math.max(1, Math.floor(roiNorm.minY * sampleSize))
  const y1 = Math.min(sampleSize - 2, Math.ceil(roiNorm.maxY * sampleSize))

  if (x1 <= x0 || y1 <= y0) return { meanLuma: 128, sharpness: 100 }

  let lumaSum = 0
  let count = 0
  const lumaGrid = checkBlur ? new Float32Array(sampleSize * sampleSize) : null

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const idx = (y * sampleSize + x) * 4
      const luma = 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2]
      lumaSum += luma
      count++
      if (lumaGrid) {
        lumaGrid[y * sampleSize + x] = luma
      }
    }
  }

  const meanLuma = count > 0 ? lumaSum / count : 128
  let sharpness = 100

  if (checkBlur && lumaGrid && count > 16) {
    let lapSum = 0
    let lapSqSum = 0
    let lapCount = 0

    for (let y = y0 + 1; y < y1; y++) {
      for (let x = x0 + 1; x < x1; x++) {
        const c = lumaGrid[y * sampleSize + x]
        const lap =
          lumaGrid[(y - 1) * sampleSize + x] +
          lumaGrid[(y + 1) * sampleSize + x] +
          lumaGrid[y * sampleSize + (x - 1)] +
          lumaGrid[y * sampleSize + (x + 1)] -
          4 * c
        lapSum += lap
        lapSqSum += lap * lap
        lapCount++
      }
    }

    if (lapCount > 0) {
      const meanLap = lapSum / lapCount
      sharpness = lapSqSum / lapCount - meanLap * meanLap
    }
  }

  return { meanLuma, sharpness }
}

function evaluateFaceLandmarks(params: {
  allFaces: NormalizedLandmark[][]
  source: HTMLCanvasElement | HTMLVideoElement
  sourceWidth: number
  sourceHeight: number
  mode: 'LIVE_VIDEO' | 'STATIC_CROP'
}): FaceValidationResult {
  const { allFaces, source, sourceWidth, sourceHeight, mode } = params

  if (!allFaces || allFaces.length === 0) {
    return {
      valid: false,
      reasonCode: 'NO_FACE',
      message: 'Nenhum rosto detectado',
      hint: 'Posicione o rosto de frente dentro do círculo pontilhado.',
      faceCount: 0,
    }
  }

  if (allFaces.length > 1) {
    return {
      valid: false,
      reasonCode: 'MULTIPLE_FACES',
      message: 'Mais de um rosto na foto',
      hint: 'Apenas o aluno deve aparecer no enquadramento.',
      faceCount: allFaces.length,
    }
  }

  const metrics = extractFaceMetrics(allFaces[0], sourceWidth, sourceHeight)

  // Converte coordenadas normalizadas da imagem inteira para o quadrado visível 1:1 (object-fit: cover)
  const visibleSquarePx = Math.min(sourceWidth, sourceHeight)
  const offsetX = (sourceWidth - visibleSquarePx) / 2
  const offsetY = (sourceHeight - visibleSquarePx) / 2

  const gxMin = (metrics.minX * sourceWidth - offsetX) / visibleSquarePx
  const gxMax = (metrics.maxX * sourceWidth - offsetX) / visibleSquarePx
  const gyMin = (metrics.minY * sourceHeight - offsetY) / visibleSquarePx
  const gyMax = (metrics.maxY * sourceHeight - offsetY) / visibleSquarePx
  const faceHeightRatio = gyMax - gyMin

  // 1. Cabeça inclinada / foto deitada
  const maxRoll = mode === 'LIVE_VIDEO' ? 10 : 12
  if (Math.abs(metrics.rollDeg) > maxRoll) {
    return {
      valid: false,
      reasonCode: 'HEAD_TILTED',
      message: 'Rosto inclinado ou deitado',
      hint: 'Mantenha a cabeça reta, alinhada na vertical.',
      faceCount: 1,
      rollDeg: metrics.rollDeg,
      faceHeightRatio,
    }
  }

  // 2. Olhando para o lado / cima / baixo
  if (metrics.yawRatio > 0.34 || metrics.noseToEyeRatio < 0.06 || metrics.noseToEyeRatio > 0.45) {
    return {
      valid: false,
      reasonCode: 'LOOKING_AWAY',
      message: 'Olhe diretamente para a câmera',
      hint: 'Evite virar o rosto de lado ou inclinar para cima/baixo.',
      faceCount: 1,
      rollDeg: metrics.rollDeg,
      faceHeightRatio,
    }
  }

  // 3. Tamanho do rosto na moldura
  const minFaceH = mode === 'LIVE_VIDEO' ? 0.36 : 0.34
  const maxFaceH = mode === 'LIVE_VIDEO' ? 0.72 : 0.78
  if (faceHeightRatio < minFaceH) {
    return {
      valid: false,
      reasonCode: 'TOO_FAR',
      message: 'Aproxime o rosto',
      hint: 'Chegue mais perto até o rosto preencher a oval.',
      faceCount: 1,
      rollDeg: metrics.rollDeg,
      faceHeightRatio,
    }
  }

  if (faceHeightRatio > maxFaceH) {
    return {
      valid: false,
      reasonCode: 'TOO_CLOSE',
      message: 'Afaste um pouco o rosto',
      hint: 'Afaste o aparelho para não cortar a testa ou o queixo.',
      faceCount: 1,
      rollDeg: metrics.rollDeg,
      faceHeightRatio,
    }
  }

  // 4. Encaixe exato dentro da oval (LIVE_VIDEO: 66%x84% centralizada) ou do círculo final (STATIC_CROP)
  const minBoundX = mode === 'LIVE_VIDEO' ? 0.16 : 0.11
  const maxBoundX = mode === 'LIVE_VIDEO' ? 0.84 : 0.89
  const minBoundY = mode === 'LIVE_VIDEO' ? 0.09 : 0.08
  const maxBoundY = mode === 'LIVE_VIDEO' ? 0.91 : 0.92

  if (gxMin < minBoundX || gxMax > maxBoundX || gyMin < minBoundY || gyMax > maxBoundY) {
    return {
      valid: false,
      reasonCode: 'OUT_OF_FRAME',
      message: 'Centralize o rosto na moldura',
      hint:
        mode === 'LIVE_VIDEO'
          ? 'Encaixe o rosto inteiro dentro da oval.'
          : 'Centralize o rosto inteiro dentro do círculo.',
      faceCount: 1,
      rollDeg: metrics.rollDeg,
      faceHeightRatio,
    }
  }

  // 5. Iluminação e nitidez
  const { meanLuma, sharpness } = analyzeLightingAndSharpness(
    source,
    sourceWidth,
    sourceHeight,
    {
      minX: metrics.minX,
      maxX: metrics.maxX,
      minY: metrics.minY,
      maxY: metrics.maxY,
    },
    mode === 'STATIC_CROP'
  )

  if (meanLuma < 44) {
    return {
      valid: false,
      reasonCode: 'TOO_DARK',
      message: 'Ambiente muito escuro',
      hint: 'Procure um local mais iluminado para o rosto ficar nítido.',
      faceCount: 1,
      rollDeg: metrics.rollDeg,
      faceHeightRatio,
    }
  }

  if (meanLuma > 238) {
    return {
      valid: false,
      reasonCode: 'TOO_BRIGHT',
      message: 'Luz estourada no rosto',
      hint: 'Evite luz forte ou sol direto sobre o rosto.',
      faceCount: 1,
      rollDeg: metrics.rollDeg,
      faceHeightRatio,
    }
  }

  if (mode === 'STATIC_CROP' && sharpness < 14) {
    return {
      valid: false,
      reasonCode: 'BLURRY',
      message: 'Foto tremida ou desfocada',
      hint: 'Segure o aparelho firme e tire uma nova foto.',
      faceCount: 1,
      rollDeg: metrics.rollDeg,
      faceHeightRatio,
    }
  }

  return {
    valid: true,
    reasonCode: 'OK',
    message: 'Rosto encaixado corretamente',
    hint: mode === 'LIVE_VIDEO' ? 'Perfeito! Mantenha assim para capturar.' : 'Pronto para enviar para a catraca.',
    faceCount: 1,
    rollDeg: metrics.rollDeg,
    faceHeightRatio,
  }
}

export async function validateLiveVideoFrame(
  video: HTMLVideoElement,
  timestampMs: number
): Promise<FaceValidationResult> {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    return {
      valid: false,
      reasonCode: 'LOADING_MODEL',
      message: 'Iniciando câmera...',
      hint: 'Aguarde a imagem estabilizar.',
      faceCount: 0,
    }
  }

  const landmarker = await getVideoFaceLandmarker()
  const result = runSyncSuppressingMediaPipeInfo(() => landmarker.detectForVideo(video, timestampMs))

  return evaluateFaceLandmarks({
    allFaces: result.faceLandmarks || [],
    source: video,
    sourceWidth: video.videoWidth,
    sourceHeight: video.videoHeight,
    mode: 'LIVE_VIDEO',
  })
}

export async function validateCroppedCanvasFace(canvas: HTMLCanvasElement): Promise<FaceValidationResult> {
  if (!canvas || !canvas.width || !canvas.height) {
    return {
      valid: false,
      reasonCode: 'NO_FACE',
      message: 'Imagem inválida',
      hint: 'Tire uma nova foto para continuar.',
      faceCount: 0,
    }
  }

  const landmarker = await getImageFaceLandmarker()
  const result = runSyncSuppressingMediaPipeInfo(() => landmarker.detect(canvas))

  return evaluateFaceLandmarks({
    allFaces: result.faceLandmarks || [],
    source: canvas,
    sourceWidth: canvas.width,
    sourceHeight: canvas.height,
    mode: 'STATIC_CROP',
  })
}

/**
 * Calcula automaticamente rotação (inclusive fotos 90°/180°/270° deitadas e micro-inclinações),
 * zoom e deslocamento para centralizar o rosto no padrão biométrico da catraca.
 */
export async function computeAutoCropForWorkingImage(
  canvas: HTMLCanvasElement,
  srcW: number,
  srcH: number
): Promise<{
  detected: boolean
  faceCount: number
  cropState: CropFrameState | null
}> {
  const landmarker = await getImageFaceLandmarker()
  const result = runSyncSuppressingMediaPipeInfo(() => landmarker.detect(canvas))
  const faces = result.faceLandmarks || []

  if (faces.length !== 1) {
    return {
      detected: faces.length > 0,
      faceCount: faces.length,
      cropState: null,
    }
  }

  const metrics = extractFaceMetrics(faces[0], srcW, srcH)

  // Corrige inclusive fotos tiradas de lado (90°/180°/270°) + micro-inclinação
  let targetRotationDeg = -metrics.rollDeg
  // Normaliza para [-180, 180]
  while (targetRotationDeg > 180) targetRotationDeg -= 360
  while (targetRotationDeg < -180) targetRotationDeg += 360
  targetRotationDeg = Math.round(targetRotationDeg * 10) / 10

  // Se a inclinação for muito pequena (< 1.5°), mantém 0 para evitar reamostragem desnecessária
  if (Math.abs(targetRotationDeg) < 1.5) {
    targetRotationDeg = 0
  }

  // Converte para [0, 360) compatível com CropFrameState
  const normalizedRotDeg = ((targetRotationDeg % 360) + 360) % 360

  // Estima dimensões rotacionadas usando getRotatedDims (para cálculo de escala compatível com studentPhotoCrop)
  const { rotW, rotH } = getRotatedDims(srcW, srcH, normalizedRotDeg)

  // Altura real do rosto em pixels considerando a rotação
  const faceW = (metrics.maxX - metrics.minX) * srcW
  const faceH = (metrics.maxY - metrics.minY) * srcH
  const rad = (targetRotationDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const rotatedFaceH = Math.abs(faceW * sin) + Math.abs(faceH * cos)

  // Alvo biométrico: rosto ocupando ~52% da altura do quadro 500x500
  const targetFaceHeightRatio = 0.52
  const baseUnitScale = Math.max(1 / rotW, 1 / rotH)
  const desiredUnitScale = targetFaceHeightRatio / Math.max(10, rotatedFaceH)
  let zoom = desiredUnitScale / baseUnitScale

  // Garante zoom mínimo para não expor cantos brancos se houver micro-rotação oblíqua
  const isCardinal = normalizedRotDeg % 90 === 0
  const minSafeZoom = isCardinal ? 1 : 1.12
  zoom = Math.max(minSafeZoom, Math.min(2.8, Number(zoom.toFixed(2))))

  const finalScale = baseUnitScale * zoom

  // Posiciona o ponto médio entre olhos e centro do rosto levemente acima do centro (y = 0.45 do quadro)
  const anchorX = (metrics.centerX - 0.5) * srcW
  const anchorY = (metrics.eyeMidY * 0.45 + metrics.centerY * 0.55 - 0.5) * srcH

  const rotatedAnchorX = anchorX * cos - anchorY * sin
  const rotatedAnchorY = anchorX * sin + anchorY * cos

  const rawOffsetX = -rotatedAnchorX * finalScale
  // 0.46 coloca os olhos/rosto superior levemente acima do meio, deixando espaço para ombros e cabeça
  const rawOffsetY = (0.46 - 0.5) - rotatedAnchorY * finalScale

  const clamped = clampCropOffsets(srcW, srcH, {
    offsetXRatio: rawOffsetX,
    offsetYRatio: rawOffsetY,
    zoom,
    rotationDeg: normalizedRotDeg,
  })

  return {
    detected: true,
    faceCount: 1,
    cropState: {
      ...clamped,
      zoom,
      rotationDeg: normalizedRotDeg,
    },
  }
}

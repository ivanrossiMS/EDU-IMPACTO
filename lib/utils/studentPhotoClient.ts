'use client'

import { clearMeusAlunosCache } from '@/lib/api/meusAlunosClient'
import { setCachedStudentPhoto } from '@/lib/studentPhotoCache'
import {
  CropFrameState,
  clampCropOffsets,
  computePinchCropState,
  drawCroppedStudentFrame,
  exportCroppedStudentPhotoJpeg,
} from './studentPhotoCrop'

export type { CropFrameState }
export { clampCropOffsets, computePinchCropState, drawCroppedStudentFrame, exportCroppedStudentPhotoJpeg }

const MAX_WORKING_DIMENSION = 1400
const MAX_RAW_FILE_BYTES = 25 * 1024 * 1024 // 25MB

async function drawBlobToCanvas(blob: Blob): Promise<{
  canvas: HTMLCanvasElement
  width: number
  height: number
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
      try {
        const rawW = bitmap.width
        const rawH = bitmap.height
        if (rawW > 0 && rawH > 0) {
          let targetW = rawW
          let targetH = rawH
          if (Math.max(rawW, rawH) > MAX_WORKING_DIMENSION) {
            const ratio = MAX_WORKING_DIMENSION / Math.max(rawW, rawH)
            targetW = Math.max(1, Math.round(rawW * ratio))
            targetH = Math.max(1, Math.round(rawH * ratio))
          }
          const canvas = document.createElement('canvas')
          canvas.width = targetW
          canvas.height = targetH
          const ctx = canvas.getContext('2d')
          if (!ctx) throw new Error('Falha ao processar a imagem.')
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, targetW, targetH)
          ctx.drawImage(bitmap, 0, 0, targetW, targetH)
          return { canvas, width: targetW, height: targetH }
        }
      } finally {
        bitmap.close()
      }
    } catch {
      // Fallback para HTMLImageElement caso createImageBitmap falhe
    }
  }

  const objectUrl = URL.createObjectURL(blob)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = async () => {
        try {
          if (typeof el.decode === 'function') {
            await el.decode().catch(() => {})
          }
        } catch {}
        resolve(el)
      }
      el.onerror = () => reject(new Error('Não foi possível abrir a imagem selecionada.'))
      el.src = objectUrl
    })

    const rawW = img.naturalWidth || img.width
    const rawH = img.naturalHeight || img.height
    if (!rawW || !rawH) {
      throw new Error('Imagem inválida ou sem dimensões detectáveis.')
    }

    let targetW = rawW
    let targetH = rawH
    if (Math.max(rawW, rawH) > MAX_WORKING_DIMENSION) {
      const ratio = MAX_WORKING_DIMENSION / Math.max(rawW, rawH)
      targetW = Math.max(1, Math.round(rawW * ratio))
      targetH = Math.max(1, Math.round(rawH * ratio))
    }

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Falha ao processar a imagem.')
    }
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, targetW, targetH)
    ctx.drawImage(img, 0, 0, targetW, targetH)
    return { canvas, width: targetW, height: targetH }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export async function prepareWorkingStudentImage(file: File): Promise<{
  canvas: HTMLCanvasElement
  width: number
  height: number
}> {
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('A imagem é muito grande (máximo 25 MB).')
  }

  const isHeic =
    file.type.toLowerCase().includes('heic') ||
    file.type.toLowerCase().includes('heif') ||
    /\.(heic|heif)$/i.test(file.name)

  const isImage =
    file.type.startsWith('image/') ||
    isHeic ||
    /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name)

  if (!isImage) {
    throw new Error('Selecione um arquivo de imagem válido (JPG, PNG, WebP ou HEIC).')
  }

  let workingBlob: Blob = file

  if (isHeic && typeof window !== 'undefined') {
    const heic2anyModule = await import('heic2any')
    const heic2any = (heic2anyModule as any).default || heic2anyModule
    const converted = await heic2any({
      blob: file,
      toType: 'image/jpeg',
      quality: 0.9,
    })
    workingBlob = Array.isArray(converted) ? converted[0] : converted
  }

  return drawBlobToCanvas(workingBlob)
}

/**
 * Comprime rapidamente um File diretamente para JPEG 500x500 (útil no modal de /academico/alunos)
 */
export async function compressStudentPhotoDirectJpeg(file: File): Promise<string> {
  const { canvas, width, height } = await prepareWorkingStudentImage(file)
  return exportCroppedStudentPhotoJpeg(
    canvas,
    width,
    height,
    { offsetXRatio: 0, offsetYRatio: 0, zoom: 1, rotationDeg: 0 },
    500
  )
}

export function syncLocalStudentPhotoCaches(
  alunoId: string,
  matricula: string | undefined | null,
  nextFoto: string | null,
  options?: { silent?: boolean; fotoBiometriaStatus?: any }
) {
  if (!alunoId) return
  const cleanId = String(alunoId).trim()
  const cleanMat = matricula ? String(matricula).trim() : ''
  const hasBioUpdate = Boolean(options && 'fotoBiometriaStatus' in options)
  const nextBioStatus = hasBioUpdate ? (options?.fotoBiometriaStatus ?? null) : undefined

  setCachedStudentPhoto(cleanId, nextFoto)
  if (cleanMat && cleanMat !== cleanId) {
    setCachedStudentPhoto(cleanMat, nextFoto)
  }
  clearMeusAlunosCache()

  if (typeof window === 'undefined') return

  const matchesStudent = (item: any) => {
    if (!item) return false
    const iId = item.id != null ? String(item.id).trim() : ''
    const iMat = item.matricula != null ? String(item.matricula).trim() : ''
    const iCod = item.dados?.codigo != null ? String(item.dados.codigo).trim() : ''
    return (
      iId === cleanId ||
      iMat === cleanId ||
      (cleanMat !== '' && (iId === cleanMat || iMat === cleanMat || iCod === cleanMat))
    )
  }

  const patchItem = (item: any) => {
    if (!matchesStudent(item)) return item
    return {
      ...item,
      foto: nextFoto,
      foto_url: null,
      ...(hasBioUpdate ? { fotoBiometriaStatus: nextBioStatus } : {}),
      dados: {
        ...(item.dados || {}),
        foto: nextFoto,
        foto_url: null,
        fotoUrl: null,
        avatarUrl: null,
        ...(hasBioUpdate ? { fotoBiometriaStatus: nextBioStatus } : {}),
      },
    }
  }

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || !k.startsWith('edu-meus-alunos-')) continue
      const raw = localStorage.getItem(k)
      if (!raw) continue
      try {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          localStorage.setItem(k, JSON.stringify(parsed.map(patchItem)))
        } else if (Array.isArray(parsed?.data)) {
          localStorage.setItem(k, JSON.stringify({ ...parsed, data: parsed.data.map(patchItem) }))
        } else if (Array.isArray(parsed?.alunos)) {
          localStorage.setItem(k, JSON.stringify({ ...parsed, alunos: parsed.alunos.map(patchItem) }))
        }
      } catch {}
    }
  } catch {}

  if (!options?.silent) {
    window.dispatchEvent(
      new CustomEvent('ad:aluno-foto-updated', {
        detail: {
          alunoId: cleanId,
          matricula: cleanMat || undefined,
          foto: nextFoto,
          ...(hasBioUpdate ? { fotoBiometriaStatus: nextBioStatus } : {}),
        },
      })
    )
  }
}

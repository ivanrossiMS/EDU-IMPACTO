/**
 * app/agenda-digital/components/boletimImageGenerator.ts
 *
 * Gerador nativo em HTML5 Canvas 2D (Ultra-HD 3x Retina) do Boletim Escolar
 * para salvar como imagem no celular e compartilhar via Web Share API (WhatsApp, Fotos, etc.).
 *
 * Totalmente imune a falhas de foreignObject no iOS Safari / WebViews e funções de cor do Tailwind v4.
 */

import { getInitials } from '@/lib/utils'
import { resolveUserPhotoUrl } from '@/components/UserAvatar'
import { apiFetch } from '@/lib/api/apiClient'
import {
  isNotaPendente,
  formatNotaExibicao,
  resolveMediaExibicao,
  resolveBonusExibicao,
  resolveResultadoBoletim,
  parseNotaValor,
  type DiagnosticoPedagogico,
  type DisciplinaAnualLancada,
} from '@/lib/notasEngine'

export interface BoletimImageDisciplinaBimestre {
  nome: string
  avm?: any
  avb?: any
  simulado?: any
  pntBonu?: any
  bonus?: any
  rec?: any
  mediaF?: any
  mediaG?: any
  mediaFNum: number
}

export type BoletimImageDisciplinaAnual = DisciplinaAnualLancada

export interface GenerateBoletimImageParams {
  aluno: {
    id?: string | number
    nome?: string
    foto?: string | null
    matricula?: string | number
    codigo?: string | number
  }
  responsavelNome?: string
  turmaNome: string
  turno?: string
  anoLetivo: string
  isMediaAnual: boolean
  periodoTitulo: string
  totalBimestresLancados?: number
  mediaGlobal?: number
  diagnostico?: DiagnosticoPedagogico | null
  acimaCount?: number
  abaixoCount?: number
  resultado?: string | null
  disciplinasBimestre?: BoletimImageDisciplinaBimestre[]
  disciplinasAnuais?: BoletimImageDisciplinaAnual[]
}

export interface BoletimRemoteUrls {
  id: string
  fileName: string
  serverDownloadUrl: string
  externalDownloadUrl?: string
  externalViewUrl?: string
}

export interface GeneratedBoletimImage {
  blob: Blob
  dataUrl: string
  fileName: string
  title: string
  shareText: string
  remoteUrlsPromise: Promise<BoletimRemoteUrls | null>
}

function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',')
  const mimeMatch = parts[0]?.match(/:(.*?);/)
  const mime = mimeMatch?.[1] || 'image/png'
  const bstr = atob(parts[1] || '')
  let n = bstr.length
  const u8arr = new Uint8Array(n)
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n)
  }
  return new Blob([u8arr], { type: mime })
}

async function uploadBoletimImageForDownload(
  blob: Blob,
  fileName: string
): Promise<BoletimRemoteUrls | null> {
  try {
    const formData = new FormData()
    formData.append('file', blob, fileName)
    formData.append('fileName', fileName)

    const res = await fetch('/api/boletins/imagem-download', {
      method: 'POST',
      body: formData,
    })
    if (!res.ok) return null
    const json = await res.json()
    if (!json?.serverDownloadUrl) return null
    return {
      id: json.id,
      fileName: json.fileName || fileName,
      serverDownloadUrl: json.serverDownloadUrl,
      externalDownloadUrl: json.externalDownloadUrl,
      externalViewUrl: json.externalViewUrl,
    }
  } catch (err) {
    console.warn('[boletimImageGenerator] Falha ao preparar URL de download:', err)
    return null
  }
}

function loadImageFromSrc(
  src: string,
  timeoutMs: number,
  useCrossOrigin = false
): Promise<HTMLImageElement | null> {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image()
    if (useCrossOrigin) {
      image.crossOrigin = 'anonymous'
    }
    const timer = setTimeout(() => resolve(null), timeoutMs)
    image.onload = () => {
      clearTimeout(timer)
      resolve(image)
    }
    image.onerror = () => {
      clearTimeout(timer)
      resolve(null)
    }
    image.src = src
  })
}

async function loadImageViaFetch(
  url: string,
  timeoutMs: number,
  useApiFetch = false
): Promise<HTMLImageElement | null> {
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const response = useApiFetch
      ? await apiFetch(url, { signal: controller.signal, skipRetry: true })
      : await fetch(url, { signal: controller.signal, mode: 'cors', credentials: 'omit' })
    clearTimeout(timer)

    if (!response.ok) return null
    const blob = await response.blob()
    if (!blob || blob.size === 0) return null
    const objectUrl = URL.createObjectURL(blob)
    const img = await loadImageFromSrc(objectUrl, timeoutMs, false)
    URL.revokeObjectURL(objectUrl)
    return img
  } catch {
    return null
  }
}

/**
 * Carrega uma imagem de forma segura com timeout e proteção contra tainting de CORS.
 */
async function loadSafeImage(
  url?: string | null,
  timeoutMs = 2500,
  alunoFallback?: { id?: string | number; nome?: string }
): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined') return null

  const cleanUrl = url && url !== 'undefined' ? url.trim() : ''

  if (cleanUrl) {
    if (cleanUrl.startsWith('data:') || cleanUrl.startsWith('blob:')) {
      const img = await loadImageFromSrc(cleanUrl, timeoutMs, false)
      if (img) return img
    } else {
      const isSameOriginOrRelative =
        cleanUrl.startsWith('/') ||
        cleanUrl.startsWith('./') ||
        cleanUrl.startsWith('../') ||
        cleanUrl.startsWith(window.location.origin)

      const fetched = await loadImageViaFetch(cleanUrl, timeoutMs, isSameOriginOrRelative)
      if (fetched) return fetched

      const direct = await loadImageFromSrc(cleanUrl, timeoutMs, true)
      if (direct) return direct
    }
  }

  // Fallback same-origin via /api/user-photo?raw=1 (resolve foto no servidor e evita bloqueio de CORS no canvas)
  if (alunoFallback && (alunoFallback.id != null || alunoFallback.nome)) {
    const qs = new URLSearchParams({ raw: '1' })
    if (alunoFallback.id != null && String(alunoFallback.id).trim() !== '') {
      qs.set('id', String(alunoFallback.id).trim())
    }
    if (alunoFallback.nome && alunoFallback.nome.trim() !== '') {
      qs.set('name', alunoFallback.nome.trim())
    }
    const proxied = await loadImageViaFetch(`/api/user-photo?${qs.toString()}`, Math.max(timeoutMs, 3500), true)
    if (proxied) return proxied
  }

  return null
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function fillAndStrokeRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fillStyle?: string | CanvasGradient,
  strokeStyle?: string,
  lineWidth = 1
) {
  drawRoundedRect(ctx, x, y, w, h, r)
  if (fillStyle) {
    ctx.fillStyle = fillStyle
    ctx.fill()
  }
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle
    ctx.lineWidth = lineWidth
    ctx.stroke()
  }
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (!text) return ''
  if (ctx.measureText(text).width <= maxWidth) return text
  let truncated = text
  while (truncated.length > 1 && ctx.measureText(truncated + '…').width > maxWidth) {
    truncated = truncated.slice(0, -1)
  }
  return truncated + '…'
}

interface EvalToken {
  label: string
  value: string
  valueColor: string
  badgeBg?: string
  badgeColor?: string
}

function buildBimestreTokens(d: BoletimImageDisciplinaBimestre): EvalToken[] {
  const tokens: EvalToken[] = [
    { label: 'Av. Mensal:', value: formatNotaExibicao(d.avm), valueColor: '#334155' },
    { label: 'Av. Bimestral:', value: formatNotaExibicao(d.avb), valueColor: '#334155' },
  ]
  if (!isNotaPendente(d.simulado)) {
    tokens.push({ label: 'Sim:', value: String(d.simulado).trim(), valueColor: '#334155' })
  }
  const bonusVal = resolveBonusExibicao(d.pntBonu, d.bonus)
  if (bonusVal) {
    tokens.push({ label: 'Bônus:', value: bonusVal, valueColor: '#334155' })
  }
  if (!isNotaPendente(d.rec)) {
    tokens.push({ label: 'Recuperação:', value: String(d.rec).trim(), valueColor: '#b45309', badgeBg: '#fef3c7', badgeColor: '#b45309' })
  }
  return tokens
}

function buildAnualTokens(d: BoletimImageDisciplinaAnual): EvalToken[] {
  const mediaAnualVal = !isNotaPendente(d.mediaAnual)
    ? d.mediaAnual
    : !d.isPending && !d.isDispensado && isNotaPendente(d.exameFinal)
      ? d.mediaFinalDisplay
      : '---'
  const fields: Array<{ label: string; val: string; isRec?: boolean }> = [
    { label: '1ºB:', val: d.bim1 },
    { label: '2ºB:', val: d.bim2 },
    { label: 'MS1:', val: d.ms1 },
    { label: 'RS1:', val: d.rs1, isRec: true },
    { label: 'MSF1:', val: d.mf1 },
    { label: '3ºB:', val: d.bim3 },
    { label: '4ºB:', val: d.bim4 },
    { label: 'MS2:', val: d.ms2 },
    { label: 'RF2:', val: d.rf2, isRec: true },
    { label: 'MSF2:', val: d.mf2 },
    { label: 'M.Anual:', val: mediaAnualVal },
    { label: 'Ex.Final:', val: d.exameFinal, isRec: true },
  ]
  const tokens: EvalToken[] = []
  for (const f of fields) {
    if (isNotaPendente(f.val)) continue
    const clean = String(f.val).trim()
    const lower = clean.toLowerCase()
    const isDisp = lower === 'disp.' || lower === 'disp'
    const num = isDisp ? null : parseNotaValor(clean)
    if (f.isRec) {
      tokens.push({
        label: f.label,
        value: clean,
        valueColor: '#b45309',
        badgeBg: '#fef3c7',
        badgeColor: '#b45309',
      })
    } else {
      tokens.push({
        label: f.label,
        value: clean,
        valueColor: isDisp ? '#64748b' : num !== null && num < 7.0 ? '#dc2626' : '#1e293b',
      })
    }
  }
  return tokens
}

export async function generateBoletimImage(
  params: GenerateBoletimImageParams
): Promise<GeneratedBoletimImage> {
  // Aguarda carregamento de fontes do navegador
  if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
    try {
      await Promise.race([
        (document as any).fonts.ready,
        new Promise((r) => setTimeout(r, 800)),
      ])
    } catch {
      // prossegue com fonte de sistema
    }
  }

  const resolvedAlunoFoto =
    (params.aluno?.foto && params.aluno.foto !== 'undefined' ? params.aluno.foto : null) ||
    (await resolveUserPhotoUrl(
      params.aluno?.id != null ? String(params.aluno.id) : undefined,
      params.aluno?.nome
    ))

  const [logoImg, avatarImg] = await Promise.all([
    loadSafeImage('/logo-impacto.png', 1800),
    loadSafeImage(resolvedAlunoFoto, 3000, {
      id: params.aluno?.id,
      nome: params.aluno?.nome,
    }),
  ])

  const W = 720
  const SCALE = 3
  const PAD_X = 26
  const CONTENT_W = W - PAD_X * 2

  const isAnual = params.isMediaAnual
  const itemsCount = isAnual
    ? (params.disciplinasAnuais?.length || 0)
    : (params.disciplinasBimestre?.length || 0)

  const cols = itemsCount === 1 ? 1 : 2
  const colGap = 12
  const rowGap = 10
  const cardW = cols === 1 ? CONTENT_W : (CONTENT_W - colGap) / 2
  const numRows = Math.max(1, Math.ceil(itemsCount / cols))

  // Altura de cada card de disciplina (maior no modo anual para acomodar os campos do envio anual)
  const discCardH = isAnual ? 124 : 84
  const discGridH = numRows * discCardH + Math.max(0, numRows - 1) * rowGap

  const hasExameFinalAnual =
    isAnual && (params.disciplinasAnuais || []).some((d) => Boolean(d.hasExameFinal))

  const resultadoInfo = resolveResultadoBoletim(
    params.resultado,
    isAnual ? { hasExameFinal: hasExameFinalAnual } : undefined
  )

  // Cálculo dinâmico da altura total do documento
  const headerH = 64
  const studentCardH = 98
  const globalCardH = resultadoInfo ? 166 : 118
  const discSectionHeaderH = 44
  const discContainerPadY = 20 * 2
  const discContainerH = discSectionHeaderH + discGridH + discContainerPadY
  const footerH = 48

  const totalH =
    18 + // top accent + padding
    headerH +
    14 +
    studentCardH +
    16 +
    globalCardH +
    16 +
    discContainerH +
    footerH +
    14

  const canvas = document.createElement('canvas')
  canvas.width = W * SCALE
  canvas.height = Math.ceil(totalH * SCALE)

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Não foi possível inicializar o contexto gráfico 2D.')
  }

  ctx.scale(SCALE, SCALE)
  const fontMain = `'Outfit', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`

  // 1. Fundo Geral
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, W, totalH)

  // Malha suave decorativa no topo
  const topMesh = ctx.createLinearGradient(0, 0, W, 240)
  topMesh.addColorStop(0, 'rgba(239, 246, 255, 0.75)')
  topMesh.addColorStop(0.5, 'rgba(245, 243, 255, 0.5)')
  topMesh.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = topMesh
  ctx.fillRect(0, 0, W, 240)

  // Barra superior gradiente institucional
  const topBarGrad = ctx.createLinearGradient(0, 0, W, 0)
  topBarGrad.addColorStop(0, '#2563eb')
  topBarGrad.addColorStop(0.5, '#6366f1')
  topBarGrad.addColorStop(1, '#a855f7')
  ctx.fillStyle = topBarGrad
  ctx.fillRect(0, 0, W, 6)

  let curY = 20

  // 2. Cabeçalho Institucional
  const logoBoxSize = 46
  fillAndStrokeRoundRect(ctx, PAD_X, curY, logoBoxSize, logoBoxSize, 12, '#eff6ff', '#bfdbfe', 1.2)

  if (logoImg && logoImg.naturalWidth > 0) {
    ctx.save()
    drawRoundedRect(ctx, PAD_X + 4, curY + 4, logoBoxSize - 8, logoBoxSize - 8, 8)
    ctx.clip()
    const ratio = Math.min(
      (logoBoxSize - 8) / logoImg.naturalWidth,
      (logoBoxSize - 8) / logoImg.naturalHeight
    )
    const drawW = logoImg.naturalWidth * ratio
    const drawH = logoImg.naturalHeight * ratio
    const drawX = PAD_X + (logoBoxSize - drawW) / 2
    const drawY = curY + (logoBoxSize - drawH) / 2
    ctx.drawImage(logoImg, drawX, drawY, drawW, drawH)
    ctx.restore()
  } else {
    ctx.fillStyle = '#2563eb'
    ctx.font = `900 18px ${fontMain}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('IE', PAD_X + logoBoxSize / 2, curY + logoBoxSize / 2)
  }

  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#0f172a'
  ctx.font = `900 17px ${fontMain}`
  ctx.fillText('COLÉGIO IMPACTO', PAD_X + logoBoxSize + 12, curY + 5)

  ctx.fillStyle = '#64748b'
  ctx.font = `700 10.5px ${fontMain}`
  ctx.fillText('BOLETIM ESCOLAR OFICIAL • AGENDA DIGITAL', PAD_X + logoBoxSize + 12, curY + 27)

  // Badge do período à direita no cabeçalho
  const periodoBadgeLabel = `${params.periodoTitulo.toUpperCase()} • ${params.anoLetivo}`
  ctx.font = `800 11px ${fontMain}`
  const pBadgeW = Math.min(240, ctx.measureText(periodoBadgeLabel).width + 24)
  const pBadgeH = 30
  const pBadgeX = W - PAD_X - pBadgeW
  const pBadgeY = curY + (logoBoxSize - pBadgeH) / 2
  fillAndStrokeRoundRect(ctx, pBadgeX, pBadgeY, pBadgeW, pBadgeH, 10, '#eff6ff', '#bfdbfe', 1.2)
  ctx.fillStyle = '#1d4ed8'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(
    truncateText(ctx, periodoBadgeLabel, pBadgeW - 16),
    pBadgeX + pBadgeW / 2,
    pBadgeY + pBadgeH / 2
  )

  curY += headerH

  // 3. Card de Identificação do Aluno
  const sCardGrad = ctx.createLinearGradient(PAD_X, curY, PAD_X, curY + studentCardH)
  sCardGrad.addColorStop(0, '#ffffff')
  sCardGrad.addColorStop(1, '#f8fafc')
  fillAndStrokeRoundRect(ctx, PAD_X, curY, CONTENT_W, studentCardH, 18, sCardGrad, '#e2e8f0', 1.5)

  // Avatar do aluno
  const avSize = 68
  const avX = PAD_X + 15
  const avY = curY + (studentCardH - avSize) / 2

  const avGrad = ctx.createLinearGradient(avX, avY, avX + avSize, avY + avSize)
  avGrad.addColorStop(0, '#e0e7ff')
  avGrad.addColorStop(1, '#f3e8ff')
  fillAndStrokeRoundRect(ctx, avX, avY, avSize, avSize, 16, avGrad, '#c7d2fe', 1.5)

  if (avatarImg && avatarImg.naturalWidth > 0) {
    ctx.save()
    drawRoundedRect(ctx, avX, avY, avSize, avSize, 16)
    ctx.clip()
    const scaleCover = Math.max(avSize / avatarImg.naturalWidth, avSize / avatarImg.naturalHeight)
    const sw = avatarImg.naturalWidth * scaleCover
    const sh = avatarImg.naturalHeight * scaleCover
    ctx.drawImage(avatarImg, avX + (avSize - sw) / 2, avY + (avSize - sh) / 2, sw, sh)
    ctx.restore()
  } else {
    const initials = getInitials(params.aluno?.nome || 'Aluno')
    ctx.fillStyle = '#4f46e5'
    ctx.font = `900 22px ${fontMain}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(initials, avX + avSize / 2, avY + avSize / 2)
  }

  // Ponto verde de status no avatar
  ctx.beginPath()
  ctx.arc(avX + avSize - 6, avY + avSize - 6, 5.5, 0, Math.PI * 2)
  ctx.fillStyle = '#10b981'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = '#ffffff'
  ctx.stroke()

  // Informações do aluno ao lado do avatar
  const infoX = avX + avSize + 14
  const maxInfoW = CONTENT_W - (avSize + 44)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#0f172a'
  ctx.font = `900 17px ${fontMain}`
  const studentDisplayName = truncateText(ctx, params.aluno?.nome || 'Estudante', maxInfoW - 26)
  ctx.fillText(studentDisplayName, infoX, curY + 14)

  // Selo verificado ao lado do nome
  const nameMeasuredW = ctx.measureText(studentDisplayName).width
  const vBadgeX = infoX + nameMeasuredW + 12
  const vBadgeY = curY + 23
  ctx.beginPath()
  ctx.arc(vBadgeX, vBadgeY, 7.5, 0, Math.PI * 2)
  ctx.fillStyle = '#4f46e5'
  ctx.fill()
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 1.8
  ctx.beginPath()
  ctx.moveTo(vBadgeX - 3.2, vBadgeY + 0.2)
  ctx.lineTo(vBadgeX - 0.8, vBadgeY + 2.6)
  ctx.lineTo(vBadgeX + 3.5, vBadgeY - 2.2)
  ctx.stroke()

  // Chips de Turma, Turno, Ano e Matrícula
  let chipX = infoX
  const chipY = curY + 40
  const chipH = 24

  const chips: Array<{ text: string; bg: string; border: string; color: string }> = []
  if (params.turmaNome) {
    chips.push({ text: `Turma: ${params.turmaNome}`, bg: '#ffffff', border: '#dcdffe', color: '#1e1b4b' })
  }
  if (params.turno) {
    chips.push({ text: params.turno, bg: '#ffffff', border: '#ebd5ff', color: '#4a044e' })
  }
  if (params.anoLetivo) {
    chips.push({ text: `Ano ${params.anoLetivo}`, bg: '#eff6ff', border: '#bfdbfe', color: '#2563eb' })
  }
  const matVal = params.aluno?.matricula || params.aluno?.codigo || params.aluno?.id
  if (matVal) {
    chips.push({ text: `Mat. ${matVal}`, bg: '#f1f5f9', border: '#cbd5e1', color: '#475569' })
  }

  ctx.font = `800 10.5px ${fontMain}`
  for (const chip of chips) {
    const cw = ctx.measureText(chip.text).width + 16
    if (chipX + cw > W - PAD_X - 12) break
    fillAndStrokeRoundRect(ctx, chipX, chipY, cw, chipH, 7, chip.bg, chip.border, 1.1)
    ctx.fillStyle = chip.color
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(chip.text, chipX + cw / 2, chipY + chipH / 2)
    chipX += cw + 6
  }

  // Linha do Responsável
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.font = `700 10.5px ${fontMain}`
  ctx.fillStyle = '#64748b'
  const respText = params.responsavelNome
    ? `RESPONSÁVEL: ${params.responsavelNome.toUpperCase()}`
    : 'DOCUMENTO OFICIAL DE ACOMPANHAMENTO PEDAGÓGICO'
  ctx.fillText(truncateText(ctx, respText, maxInfoW), infoX, curY + 70)

  curY += studentCardH + 16

  // 4. Card Resumo por Disciplina (Acima vs Abaixo da Média — sem Média Global)
  const abaixoCount =
    params.abaixoCount ??
    (isAnual
      ? (params.disciplinasAnuais || []).filter((d) => !d.isPending && !d.isDispensado && !d.isPassed).length
      : (params.disciplinasBimestre || []).filter((d) => d.mediaFNum < 7.0).length)
  const acimaCount =
    params.acimaCount ??
    (isAnual
      ? (params.disciplinasAnuais || []).filter((d) => !d.isPending && !d.isDispensado && d.isPassed).length
      : (params.disciplinasBimestre || []).filter((d) => d.mediaFNum >= 7.0).length)
  const avaliadasCount = acimaCount + abaixoCount
  const hasAbaixo = abaixoCount > 0
  const pctAcima = avaliadasCount > 0 ? Math.round((acimaCount / avaliadasCount) * 100) : 0

  const globalBgGrad = ctx.createLinearGradient(PAD_X, curY, PAD_X + CONTENT_W, curY + globalCardH)
  if (!hasAbaixo) {
    globalBgGrad.addColorStop(0, '#ffffff')
    globalBgGrad.addColorStop(1, '#ecfdf5')
  } else if (abaixoCount >= 3) {
    globalBgGrad.addColorStop(0, '#ffffff')
    globalBgGrad.addColorStop(1, '#fef2f2')
  } else {
    globalBgGrad.addColorStop(0, '#ffffff')
    globalBgGrad.addColorStop(1, '#fffbeb')
  }

  const globalBorderColor = !hasAbaixo ? '#a7f3d0' : abaixoCount >= 3 ? '#fed7aa' : '#fde68a'
  fillAndStrokeRoundRect(ctx, PAD_X, curY, CONTENT_W, globalCardH, 18, globalBgGrad, globalBorderColor, 1.5)

  const gLeftX = PAD_X + 18
  const gRightX = W - PAD_X - 18

  // Cabeçalho do Resumo
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#0f172a'
  ctx.font = `800 12.5px ${fontMain}`
  ctx.fillText(
    isAnual ? 'RESUMO ANUAL POR DISCIPLINA' : 'RESUMO DO PERÍODO POR DISCIPLINA',
    gLeftX,
    curY + 12
  )

  const pillStatusText = hasAbaixo
    ? `${abaixoCount} ${abaixoCount === 1 ? 'disciplina abaixo' : 'disciplinas abaixo'}`
    : avaliadasCount > 0
      ? '100% na média'
      : 'Aguardando notas'
  ctx.font = `800 10.5px ${fontMain}`
  const pillStatusW = ctx.measureText(pillStatusText).width + 20
  fillAndStrokeRoundRect(
    ctx,
    gRightX - pillStatusW,
    curY + 10,
    pillStatusW,
    20,
    10,
    '#ffffff',
    hasAbaixo ? '#fcd34d' : '#6ee7b7',
    1
  )
  ctx.fillStyle = hasAbaixo ? '#b45309' : '#047857'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(pillStatusText, gRightX - pillStatusW / 2, curY + 20)

  // Faixa de Resultado Oficial (quando presente no arquivo importado)
  if (resultadoInfo) {
    const resX = gLeftX
    const resY = curY + 36
    const resW = CONTENT_W - 36
    const resH = 38
    const resBg =
      resultadoInfo.status === 'reprovado'
        ? '#fef2f2'
        : resultadoInfo.status === 'aprovado_pp'
          ? '#fff7ed'
          : resultadoInfo.status === 'aprovado_exame'
            ? '#f0f9ff'
            : resultadoInfo.status === 'aprovado_conselho'
            ? '#eef2ff'
            : resultadoInfo.status === 'recuperacao' || resultadoInfo.status === 'exame'
              ? '#fffbeb'
              : resultadoInfo.status === 'aprovado'
                ? '#ecfdf5'
                : '#f8fafc'

    fillAndStrokeRoundRect(ctx, resX, resY, resW, resH, 10, resBg, resultadoInfo.borderColor, 1.2)
    fillAndStrokeRoundRect(ctx, resX, resY, 4, resH, 2, resultadoInfo.dotColor)

    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillStyle = '#64748b'
    ctx.font = `800 8.5px ${fontMain}`
    ctx.fillText('RESULTADO OFICIAL', resX + 12, resY + 6)

    ctx.fillStyle = resultadoInfo.accentColor
    ctx.font = `900 13.5px ${fontMain}`
    ctx.fillText(truncateText(ctx, resultadoInfo.label, resW - 150), resX + 12, resY + 18)

    if (resultadoInfo.hint) {
      ctx.font = `800 9.5px ${fontMain}`
      const hintW = ctx.measureText(resultadoInfo.hint).width + 16
      const hintX = resX + resW - hintW - 10
      const hintY = resY + (resH - 20) / 2
      fillAndStrokeRoundRect(ctx, hintX, hintY, hintW, 20, 10, '#ffffff', resultadoInfo.borderColor, 1)
      ctx.fillStyle = resultadoInfo.pillText
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(resultadoInfo.hint, hintX + hintW / 2, hintY + 10)
    }
  }

  // 2 Caixas KPI lado a lado: Acima da Média vs Abaixo da Média
  const kpiGap = 12
  const kpiW = (CONTENT_W - 36 - kpiGap) / 2
  const kpiY = curY + (resultadoInfo ? 84 : 36)
  const kpiH = 44

  // KPI 1: Acima da Média
  fillAndStrokeRoundRect(ctx, gLeftX, kpiY, kpiW, kpiH, 12, '#ecfdf5', '#a7f3d0', 1.2)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#047857'
  ctx.font = `800 10px ${fontMain}`
  ctx.fillText('ACIMA DA MÉDIA', gLeftX + 12, kpiY + 9)
  ctx.fillStyle = '#059669'
  ctx.font = `600 9.5px ${fontMain}`
  ctx.fillText(hasExameFinalAnual ? `Na média (${pctAcima}%)` : `Nota ≥ 7,0 (${pctAcima}%)`, gLeftX + 12, kpiY + 24)
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#047857'
  ctx.font = `900 26px ${fontMain}`
  ctx.fillText(String(acimaCount), gLeftX + kpiW - 12, kpiY + kpiH / 2 + 1)

  // KPI 2: Abaixo da Média
  const kpi2X = gLeftX + kpiW + kpiGap
  fillAndStrokeRoundRect(
    ctx,
    kpi2X,
    kpiY,
    kpiW,
    kpiH,
    12,
    hasAbaixo ? '#fef2f2' : '#ffffff',
    hasAbaixo ? '#fecaca' : '#e2e8f0',
    1.2
  )
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = hasAbaixo ? '#dc2626' : '#64748b'
  ctx.font = `800 10px ${fontMain}`
  ctx.fillText('ABAIXO DA MÉDIA', kpi2X + 12, kpiY + 9)
  ctx.fillStyle = hasAbaixo ? '#ef4444' : '#94a3b8'
  ctx.font = `600 9.5px ${fontMain}`
  ctx.fillText(hasExameFinalAnual ? 'Abaixo da média' : 'Nota < 7,0', kpi2X + 12, kpiY + 24)
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = hasAbaixo ? '#dc2626' : '#94a3b8'
  ctx.font = `900 26px ${fontMain}`
  ctx.fillText(String(abaixoCount), kpi2X + kpiW - 12, kpiY + kpiH / 2 + 1)

  // Linha divisória inferior do Card Resumo
  const metaDividerY = curY + globalCardH - 30
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.06)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(gLeftX, metaDividerY)
  ctx.lineTo(gRightX, metaDividerY)
  ctx.stroke()

  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#64748b'
  ctx.font = `600 11px ${fontMain}`
  const metaLeft = isAnual
    ? `Boletim Oficial de Média Anual (${avaliadasCount} avaliadas)`
    : `Referente ao ${params.periodoTitulo} de ${params.anoLetivo}`
  ctx.fillText(metaLeft, gLeftX, metaDividerY + 15)

  ctx.textAlign = 'right'
  ctx.fillStyle = '#475569'
  ctx.font = `700 11px ${fontMain}`
  ctx.fillText(
    truncateText(ctx, `Turma: ${params.turmaNome}${params.turno ? ` - ${params.turno.toUpperCase()}` : ''}`, 280),
    gRightX,
    metaDividerY + 15
  )

  curY += globalCardH + 16

  // 5. Seção Rendimento por Disciplina
  fillAndStrokeRoundRect(ctx, PAD_X, curY, CONTENT_W, discContainerH, 20, '#ffffff', '#e2e8f0', 1.5)

  const dHeaderY = curY + 18
  fillAndStrokeRoundRect(ctx, PAD_X + 18, dHeaderY, 28, 28, 8, '#eff6ff')
  ctx.fillStyle = '#2563eb'
  ctx.font = `900 13px ${fontMain}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('📊', PAD_X + 18 + 14, dHeaderY + 14)

  ctx.textAlign = 'left'
  ctx.fillStyle = '#0f172a'
  ctx.font = `800 15.5px ${fontMain}`
  ctx.fillText(`Rendimento por Disciplina (${itemsCount})`, PAD_X + 56, dHeaderY + 14)

  ctx.textAlign = 'right'
  ctx.fillStyle = '#64748b'
  ctx.font = `700 11px ${fontMain}`
  ctx.fillText(
    isAnual
      ? `Média Anual (${itemsCount} ${itemsCount === 1 ? 'disciplina' : 'disciplinas'})`
      : 'Média mínima: 7.0',
    W - PAD_X - 18,
    dHeaderY + 14
  )

  const gridStartY = curY + 20 + discSectionHeaderH
  const innerPadX = 18
  const innerGridW = CONTENT_W - innerPadX * 2
  const realCardW = cols === 1 ? innerGridW : (innerGridW - colGap) / 2

  for (let i = 0; i < itemsCount; i++) {
    const colIdx = i % cols
    const rowIdx = Math.floor(i / cols)
    const cx = PAD_X + innerPadX + colIdx * (realCardW + colGap)
    const cy = gridStartY + rowIdx * (discCardH + rowGap)

    let nome = ''
    let isPassed = true
    let gradeDisplay = 'Pendente'
    let mediaNum = 0
    let tokens: EvalToken[] = []
    let subGradeLabel = 'Média Final'

    if (isAnual) {
      const item = params.disciplinasAnuais![i]
      nome = item.nome
      isPassed = item.isDispensado ? true : item.isPassed
      gradeDisplay = item.mediaFinalDisplay
      mediaNum = item.mediaFNum ?? 0
      tokens = buildAnualTokens(item)
      subGradeLabel = 'Média Final'
    } else {
      const item = params.disciplinasBimestre![i]
      nome = item.nome
      mediaNum = item.mediaFNum
      isPassed = mediaNum >= 7.0
      gradeDisplay = resolveMediaExibicao(item.mediaG, item.mediaF)
      tokens = buildBimestreTokens(item)
      subGradeLabel = 'Média'
    }

    const cardBg = isPassed ? '#f8fafc' : '#fff8f8'
    const cardBorder = isPassed ? '#e2e8f0' : '#fecaca'
    fillAndStrokeRoundRect(ctx, cx, cy, realCardW, discCardH, 13, cardBg, cardBorder, 1.2)

    const leftMaxW = realCardW - 84
    const statusLabel = isPassed ? 'Na Média' : 'Abaixo'
    ctx.font = `800 9px ${fontMain}`
    const statusPillW = ctx.measureText(statusLabel).width + 10

    // Nome da disciplina
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillStyle = '#0f172a'
    ctx.font = `800 12.5px ${fontMain}`
    const maxNameW = leftMaxW - statusPillW - 8
    const truncName = truncateText(ctx, nome, maxNameW)
    ctx.fillText(truncName, cx + 12, cy + 11)

    // Pill Na Média / Abaixo
    const pillX = cx + 12 + ctx.measureText(truncName).width + 6
    const pillY = cy + 10
    fillAndStrokeRoundRect(
      ctx,
      pillX,
      pillY,
      statusPillW,
      16,
      4,
      isPassed ? '#dcfce7' : '#fee2e2'
    )
    ctx.fillStyle = isPassed ? '#15803d' : '#dc2626'
    ctx.font = `800 9px ${fontMain}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(statusLabel, pillX + statusPillW / 2, pillY + 8)

    // Tokens de avaliações (AVM, AVB, Simulado, Bônus, Rec ou Bimestres)
    let tx = cx + 12
    let ty = cy + 33
    const maxTokenX = cx + 12 + leftMaxW
    let lineCount = 1

    for (let tIdx = 0; tIdx < tokens.length; tIdx++) {
      const tk = tokens[tIdx]
      ctx.font = `600 9.5px ${fontMain}`
      const lblW = ctx.measureText(tk.label + ' ').width
      ctx.font = `800 9.5px ${fontMain}`
      const valW = ctx.measureText(tk.value).width
      const tokenTotalW = lblW + valW + (tk.badgeBg ? 8 : 0)

      if (tx + tokenTotalW > maxTokenX && tx > cx + 12) {
        if (lineCount >= (isAnual ? 4 : 2)) break
        lineCount++
        tx = cx + 12
        ty += 15
      }

      if (tk.badgeBg) {
        fillAndStrokeRoundRect(ctx, tx, ty - 1, tokenTotalW, 13, 4, tk.badgeBg)
        ctx.fillStyle = tk.badgeColor || '#b45309'
        ctx.font = `800 9px ${fontMain}`
        ctx.textAlign = 'left'
        ctx.textBaseline = 'top'
        ctx.fillText(`${tk.label} ${tk.value}`, tx + 4, ty + 1)
        tx += tokenTotalW + 6
      } else {
        ctx.textAlign = 'left'
        ctx.textBaseline = 'top'
        ctx.fillStyle = '#64748b'
        ctx.font = `600 9.5px ${fontMain}`
        ctx.fillText(tk.label, tx, ty)

        ctx.fillStyle = tk.valueColor
        ctx.font = `800 9.5px ${fontMain}`
        ctx.fillText(tk.value, tx + lblW, ty)
        tx += lblW + valW + 8
      }
    }

    // Barra de progresso
    const barY = cy + discCardH - 13
    const barW = leftMaxW - 6
    const barH = 4.5
    fillAndStrokeRoundRect(ctx, cx + 12, barY, barW, barH, 2.2, '#e2e8f0')
    const fillPct = Math.max(0, Math.min(1, (mediaNum || 0) / 10))
    if (fillPct > 0) {
      fillAndStrokeRoundRect(
        ctx,
        cx + 12,
        barY,
        Math.max(6, barW * fillPct),
        barH,
        2.2,
        isPassed ? '#10b981' : '#ef4444'
      )
    }

    // Nota Final à direita do card
    const rightX = cx + realCardW - 12
    ctx.textAlign = 'right'
    ctx.textBaseline = 'top'
    ctx.fillStyle = isPassed ? '#059669' : '#dc2626'
    ctx.font = `900 ${gradeDisplay === 'Pendente' ? 13 : 21}px ${fontMain}`
    ctx.fillText(gradeDisplay, rightX, cy + (discCardH / 2) - (gradeDisplay === 'Pendente' ? 12 : 17))

    ctx.fillStyle = '#64748b'
    ctx.font = `700 9px ${fontMain}`
    ctx.fillText(subGradeLabel, rightX, cy + (discCardH / 2) + 8)
  }

  curY += discContainerH

  // 6. Rodapé Oficial
  const footerY = curY + 20
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#94a3b8'
  ctx.font = `700 10px ${fontMain}`
  ctx.fillText('IMPACTO EDU • Sistema de Gestão Escolar • Agenda Digital', PAD_X + 4, footerY)

  const now = new Date()
  const emissaoStr = `Emitido em ${now.toLocaleDateString('pt-BR')} às ${now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
  ctx.textAlign = 'right'
  ctx.fillText(emissaoStr, W - PAD_X - 4, footerY)

  // Exporta o Canvas para PNG (DataURL + conversão síncrona para Blob sem dupla codificação PNG)
  const dataUrl = canvas.toDataURL('image/png', 1.0)
  const blob = dataUrlToBlob(dataUrl)

  const rawStudent = (params.aluno?.nome || 'Aluno')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')

  const rawPeriodo = (params.periodoTitulo || 'Boletim')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')

  const fileName = `Boletim_${rawStudent}_${rawPeriodo}_${params.anoLetivo}.png`
  const title = `Boletim Escolar - ${params.aluno?.nome || 'Aluno'} (${params.periodoTitulo} ${params.anoLetivo})`
  const shareText = `📊 Boletim Escolar (${params.periodoTitulo} - ${params.anoLetivo}) de ${params.aluno?.nome || 'Aluno'}${resultadoInfo ? ` • Resultado: ${resultadoInfo.label}` : ''} • ${acimaCount} acima da média${abaixoCount > 0 ? ` • ${abaixoCount} abaixo da média` : ''}`

  // Pré-carrega em background no servidor/Storage para que no Android (WebView e Chrome)
  // o download e compartilhamento funcionem instantaneamente ao toque do usuário
  const remoteUrlsPromise = uploadBoletimImageForDownload(blob, fileName)

  return {
    blob,
    dataUrl,
    fileName,
    title,
    shareText,
    remoteUrlsPromise,
  }
}

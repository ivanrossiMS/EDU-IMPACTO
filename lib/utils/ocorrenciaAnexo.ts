import { resolveMimeType } from '@/lib/upload/mimeUtils'

export type OcorrenciaAnexoKind = 'image' | 'video' | 'pdf' | 'audio' | 'document'

export interface OcorrenciaAnexoInfo {
  url: string
  name: string
  mime: string
  size: number | null
  sizeLabel: string
  extension: string
  kind: OcorrenciaAnexoKind
}

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'heic', 'heif', 'avif'])
const VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'webm', 'm4v', '3gp', 'mkv', 'avi', 'ogv'])
const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac'])

export function parseOcorrenciaDados(raw: any): Record<string, any> {
  if (!raw) return {}
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
    } catch {
      return {}
    }
  }
  return {}
}

export function formatOcorrenciaFileSize(bytes?: number | string | null): string {
  if (bytes === null || bytes === undefined || bytes === '') return ''
  const num = typeof bytes === 'number' ? bytes : Number(bytes)
  if (!Number.isFinite(num) || num <= 0) return ''
  if (num >= 1024 * 1024) {
    return `${(num / (1024 * 1024)).toFixed(1)} MB`
  }
  if (num >= 1024) {
    return `${Math.max(1, Math.round(num / 1024))} KB`
  }
  return `${Math.round(num)} B`
}

function extractExtensionFromPath(value?: string): string {
  if (!value || typeof value !== 'string') return ''
  const withoutHash = value.split('#')[0] || ''
  const withoutQuery = withoutHash.split('?')[0] || ''
  const lastSegment = withoutQuery.split('/').pop() || withoutQuery
  if (!lastSegment.includes('.')) return ''
  const ext = lastSegment.split('.').pop() || ''
  return ext.trim().toLowerCase()
}

function extractFileNameFromUrl(url?: string): string {
  if (!url || typeof url !== 'string') return ''
  try {
    const withoutQuery = url.split('?')[0].split('#')[0]
    const rawSeg = withoutQuery.split('/').pop() || ''
    const decoded = decodeURIComponent(rawSeg)
    // Remove prefixo timestamp gerado no upload (ex: 1732800000000_arquivo.pdf -> arquivo.pdf)
    return decoded.replace(/^\d{10,}_/, '').trim() || decoded
  } catch {
    return ''
  }
}

function extractRawAnexoFields(oc: any): {
  url: string
  name: string
  mime: string
  size: number | null
} {
  if (!oc || typeof oc !== 'object') {
    return { url: '', name: '', mime: '', size: null }
  }
  const dados = parseOcorrenciaDados(oc.dados)

  let url = String(
    oc.anexoUrl ||
      dados.anexoUrl ||
      oc.anexo_url ||
      dados.anexo_url ||
      oc.arquivoUrl ||
      dados.arquivoUrl ||
      oc.arquivo_url ||
      dados.arquivo_url ||
      ''
  ).trim()

  let name = String(
    oc.anexoNome ||
      dados.anexoNome ||
      oc.anexo_nome ||
      dados.anexo_nome ||
      oc.arquivoNome ||
      dados.arquivoNome ||
      ''
  ).trim()

  let mime = String(
    oc.anexoTipo ||
      dados.anexoTipo ||
      oc.anexo_tipo ||
      dados.anexo_tipo ||
      oc.mime ||
      dados.mime ||
      ''
  ).trim()

  const rawSize =
    oc.anexoTamanho ??
    dados.anexoTamanho ??
    oc.anexo_tamanho ??
    dados.anexo_tamanho ??
    null
  let size: number | null = rawSize !== null && rawSize !== undefined && rawSize !== '' && Number.isFinite(Number(rawSize)) && Number(rawSize) > 0
    ? Number(rawSize)
    : null

  // Fallback para eventual array `anexos`
  const anexosList = Array.isArray(oc.anexos) ? oc.anexos : Array.isArray(dados.anexos) ? dados.anexos : []
  if (!url && anexosList.length > 0) {
    const first = anexosList[0]
    if (typeof first === 'string') {
      const parts = first.split('|')
      if (parts.length > 1) {
        name = name || (parts[0] || '').trim()
        url = (parts[1] || '').trim()
        mime = mime || (parts[2] || '').trim()
        if (!size && parts[3] && Number.isFinite(Number(parts[3]))) {
          size = Number(parts[3])
        }
      } else if (first.startsWith('http') || first.startsWith('/') || first.startsWith('data:')) {
        url = first.trim()
      }
    } else if (first && typeof first === 'object') {
      url = String(first.url || first.anexoUrl || '').trim()
      name = name || String(first.nome || first.name || first.anexoNome || '').trim()
      mime = mime || String(first.mime || first.type || first.anexoTipo || '').trim()
      const fSize = first.size ?? first.tamanho ?? first.anexoTamanho
      if (!size && fSize !== undefined && fSize !== null && Number.isFinite(Number(fSize))) {
        size = Number(fSize)
      }
    }
  }

  if (url && !name) {
    name = extractFileNameFromUrl(url) || 'Anexo da Ocorrência'
  }

  if (url) {
    mime = resolveMimeType(name || url.split('?')[0], mime)
  }

  return { url, name, mime, size }
}

export function getOcorrenciaAnexo(oc: any): OcorrenciaAnexoInfo | null {
  const { url, name, mime, size } = extractRawAnexoFields(oc)
  if (!url) return null

  const ext = extractExtensionFromPath(name) || extractExtensionFromPath(url)
  const lowerMime = mime.toLowerCase()

  let kind: OcorrenciaAnexoKind = 'document'
  if (url.startsWith('data:image/') || lowerMime.startsWith('image/') || IMAGE_EXTENSIONS.has(ext)) {
    kind = 'image'
  } else if (url.startsWith('data:video/') || lowerMime.startsWith('video/') || VIDEO_EXTENSIONS.has(ext)) {
    kind = 'video'
  } else if (url.startsWith('data:application/pdf') || lowerMime === 'application/pdf' || ext === 'pdf') {
    kind = 'pdf'
  } else if (url.startsWith('data:audio/') || lowerMime.startsWith('audio/') || AUDIO_EXTENSIONS.has(ext)) {
    kind = 'audio'
  }

  return {
    url,
    name: name || 'Arquivo Anexo',
    mime: mime || 'application/octet-stream',
    size,
    sizeLabel: formatOcorrenciaFileSize(size),
    extension: ext ? ext.toUpperCase() : kind === 'pdf' ? 'PDF' : 'ARQ',
    kind,
  }
}

export function normalizeOcorrenciaRecord(
  row: Record<string, any>,
  turmasDict?: Record<string, string>
): Record<string, any> {
  if (!row || typeof row !== 'object') return row
  const dados = parseOcorrenciaDados(row.dados)
  const merged: Record<string, any> = {
    ...row,
    ...dados,
    dados,
  }

  const turmaId = dados.turma_id || dados.turma || row.turma_id
  const resolvedAlunoId = String(row.aluno_id || dados.alunoId || dados.aluno_id || row.alunoId || '')
    .replace(/^a_?/, '')
    .trim()
  const resolvedAno = String(
    dados.ano ||
      dados.ano_letivo ||
      dados.anoLetivo ||
      row.ano ||
      (row.data ? String(row.data).slice(0, 4) : '') ||
      ''
  ).trim()

  const anexo = extractRawAnexoFields(merged)
  const resolvedCiencia = Boolean(row.ciencia_responsavel ?? dados.ciencia_responsavel)
  const resolvedDataCiencia = row.data_ciencia ?? dados.data_ciencia ?? undefined
  const resolvedRespCiencia = row.responsavel_ciencia ?? dados.responsavel_ciencia ?? undefined
  const resolvedAssinaturaDigital = row.assinatura_digital ?? dados.assinatura_digital ?? undefined

  return {
    ...merged,
    id: row.id ?? merged.id,
    descricao: row.descricao ?? merged.descricao ?? '',
    data: row.data ?? merged.data ?? '',
    status: row.status ?? merged.status ?? 'aberta',
    created_at: row.created_at ?? merged.created_at,
    ano: resolvedAno || undefined,
    alunoId: resolvedAlunoId,
    aluno_id: resolvedAlunoId,
    ciencia_responsavel: resolvedCiencia,
    ...(resolvedDataCiencia ? { data_ciencia: resolvedDataCiencia } : {}),
    ...(resolvedRespCiencia ? { responsavel_ciencia: resolvedRespCiencia } : {}),
    ...(resolvedAssinaturaDigital ? { assinatura_digital: resolvedAssinaturaDigital } : {}),
    anexoUrl: anexo.url || '',
    anexoNome: anexo.name || '',
    anexoTipo: anexo.mime || '',
    anexoTamanho: anexo.size || 0,
    turmaNome:
      turmaId && turmasDict && turmasDict[turmaId]
        ? turmasDict[turmaId]
        : dados.turmaNome || dados.turma || row.turma || turmaId,
  }
}

export function openOcorrenciaAnexoExternally(url: string, name?: string, forceDownload = false): void {
  if (!url || typeof window === 'undefined') return
  const isCapacitor = Boolean((window as any).Capacitor)

  if (isCapacitor) {
    // Em WebViews nativos Capacitor (iOS/Android), links target="_blank" e iframes de PDF falham; _system abre no navegador/visualizador nativo.
    const opened = window.open(url, '_system')
    if (!opened) {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
    return
  }

  const a = document.createElement('a')
  a.href = url
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  if (forceDownload && name) {
    a.download = name
  }
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

import { resolveMimeType } from '@/lib/upload/mimeUtils'
import {
  FormField,
  FormFileAttachment,
  FormFilePreset,
} from './formulariosTypes'

export interface FilePresetDefinition {
  id: FormFilePreset
  label: string
  shortLabel: string
  extensions: string[]
  mimeTypes: string[]
  acceptAttr: string
  description: string
}

export const DANGEROUS_FILE_EXTENSIONS = new Set([
  '.html', '.htm', '.xhtml', '.svg', '.xml', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx',
  '.php', '.phtml', '.sh', '.bash', '.exe', '.dll', '.bat', '.cmd', '.msi', '.vbs', '.ps1',
  '.jar', '.apk', '.dmg', '.iso', '.scr', '.com', '.pif', '.reg',
])

export const INLINE_PREVIEW_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
])

export const FORM_FILE_PRESETS: Record<FormFilePreset, FilePresetDefinition> = {
  curriculo: {
    id: 'curriculo',
    label: 'Currículo (PDF, DOC, DOCX)',
    shortLabel: 'PDF, DOC, DOCX',
    extensions: ['.pdf', '.doc', '.docx'],
    mimeTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    acceptAttr: '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    description: 'Ideal para currículos e cartas de apresentação.',
  },
  documentos: {
    id: 'documentos',
    label: 'Documentos & Comprovantes (PDF, Word, Imagens)',
    shortLabel: 'PDF, DOC, DOCX, JPG, PNG, WEBP',
    extensions: ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif'],
    mimeTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/heic',
      'image/heif',
    ],
    acceptAttr: '.pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,.heic,.heif',
    description: 'Aceita PDFs, arquivos Word e fotos de documentos/certificados.',
  },
  imagens: {
    id: 'imagens',
    label: 'Somente Imagens (JPG, PNG, WEBP, GIF, HEIC)',
    shortLabel: 'JPG, PNG, WEBP, GIF, HEIC',
    extensions: ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif'],
    mimeTypes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'image/heic',
      'image/heif',
    ],
    acceptAttr: '.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,image/*',
    description: 'Fotos, prints ou imagens de identificação.',
  },
  planilhas: {
    id: 'planilhas',
    label: 'Planilhas & Relatórios (XLSX, XLS, CSV, PDF)',
    shortLabel: 'XLSX, XLS, CSV, PDF',
    extensions: ['.xlsx', '.xls', '.csv', '.pdf'],
    mimeTypes: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
      'text/plain',
      'application/pdf',
    ],
    acceptAttr: '.xlsx,.xls,.csv,.pdf',
    description: 'Arquivos de dados, escalas ou relatórios em PDF.',
  },
  todos_seguros: {
    id: 'todos_seguros',
    label: 'Todos os Arquivos Seguros (PDF, Office, Imagens, TXT, ZIP)',
    shortLabel: 'PDF, Word, Excel, PPT, Imagens, TXT, ZIP',
    extensions: [
      '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
      '.txt', '.csv', '.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif', '.zip',
    ],
    mimeTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain',
      'text/csv',
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'image/heic',
      'image/heif',
      'application/zip',
      'application/x-zip-compressed',
    ],
    acceptAttr: '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.zip',
    description: 'Ampla compatibilidade mantendo bloqueio de scripts e executáveis.',
  },
}

export function getFieldFileConstraints(field?: Partial<FormField>): {
  preset: FilePresetDefinition
  extensions: string[]
  mimeTypes: string[]
  acceptAttr: string
  maxFiles: number
  maxSizeMB: number
} {
  const cfg = field?.fileConfig || {}
  const presetKey: FormFilePreset =
    cfg.preset && cfg.preset in FORM_FILE_PRESETS ? cfg.preset : 'curriculo'
  const preset = FORM_FILE_PRESETS[presetKey]
  const customExts = Array.isArray(cfg.allowedExtensions) && cfg.allowedExtensions.length > 0
    ? cfg.allowedExtensions
        .map(e => (e.startsWith('.') ? e.toLowerCase() : `.${e.toLowerCase()}`))
        .filter(e => !DANGEROUS_FILE_EXTENSIONS.has(e))
    : null

  const extensions = customExts && customExts.length > 0 ? customExts : preset.extensions
  const maxFiles = Math.min(5, Math.max(1, Number(cfg.maxFiles || 1)))
  const maxSizeMB = Math.min(50, Math.max(1, Number(cfg.maxSizeMB || 10)))

  return {
    preset,
    extensions,
    mimeTypes: preset.mimeTypes,
    acceptAttr: customExts ? extensions.join(',') : preset.acceptAttr,
    maxFiles,
    maxSizeMB,
  }
}

export function getFileExtension(fileName: string): string {
  const clean = String(fileName || '').trim()
  const idx = clean.lastIndexOf('.')
  if (idx <= 0) return ''
  return clean.slice(idx).toLowerCase()
}

export function validateFileAgainstFieldConfig(
  fileMeta: { name: string; size: number; type?: string },
  field?: Partial<FormField>
): { valid: boolean; error?: string; resolvedMime: string; extension: string } {
  const name = String(fileMeta.name || '').trim()
  const size = Number(fileMeta.size || 0)
  const ext = getFileExtension(name)
  const resolvedMime = resolveMimeType(name, fileMeta.type)

  if (!name) {
    return { valid: false, error: 'Nome de arquivo inválido.', resolvedMime, extension: ext }
  }

  if (ext && DANGEROUS_FILE_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `O tipo de arquivo "${ext}" não é permitido por segurança.`,
      resolvedMime,
      extension: ext,
    }
  }

  if (
    resolvedMime === 'image/svg+xml' ||
    resolvedMime === 'text/html' ||
    resolvedMime === 'application/xhtml+xml'
  ) {
    return {
      valid: false,
      error: 'Arquivos HTML/SVG não são permitidos por segurança.',
      resolvedMime,
      extension: ext,
    }
  }

  const { extensions, mimeTypes, maxSizeMB } = getFieldFileConstraints(field)
  const maxBytes = maxSizeMB * 1024 * 1024

  if (size <= 0) {
    return {
      valid: false,
      error: `O arquivo "${name}" está vazio (0 bytes).`,
      resolvedMime,
      extension: ext,
    }
  }

  if (size > maxBytes) {
    return {
      valid: false,
      error: `O arquivo "${name}" (${formatBytes(size)}) excede o limite de ${maxSizeMB} MB.`,
      resolvedMime,
      extension: ext,
    }
  }

  const extAllowed = ext ? extensions.includes(ext) : false
  const mimeAllowed =
    resolvedMime !== 'application/octet-stream' &&
    (mimeTypes.includes(resolvedMime) ||
      (extensions.some(e => ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif'].includes(e)) &&
        resolvedMime.startsWith('image/')))

  if (!extAllowed && !mimeAllowed) {
    return {
      valid: false,
      error: `Formato não aceito para "${name}". Envie apenas: ${extensions.map(e => e.replace('.', '').toUpperCase()).join(', ')}.`,
      resolvedMime,
      extension: ext,
    }
  }

  return { valid: true, resolvedMime, extension: ext }
}

export function normalizeFileAttachments(raw: unknown): FormFileAttachment[] {
  if (!raw) return []
  const list = Array.isArray(raw) ? raw : [raw]
  const out: FormFileAttachment[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const obj = item as Record<string, any>
    const path = String(obj.path || '').trim()
    const name = String(obj.name || '').trim()
    if (!path || !name) continue
    out.push({
      id: String(obj.id || `att-${out.length + 1}`),
      name,
      size: Number(obj.size || 0),
      type: String(obj.type || resolveMimeType(name)),
      bucket: String(obj.bucket || 'documentos'),
      path,
      uploadedAt: String(obj.uploadedAt || new Date().toISOString()),
      ...(obj.previewToken ? { previewToken: String(obj.previewToken) } : {}),
    })
  }
  return out
}

export function extractAttachmentsFromAnswers(
  answers: Record<string, any> | null | undefined,
  formFields?: FormField[]
): Array<{ fieldId: string; fieldTitle?: string; attachment: FormFileAttachment }> {
  if (!answers || typeof answers !== 'object') return []
  const fieldTitleMap = new Map<string, string>()
  const uploadFieldIds = new Set<string>()

  if (Array.isArray(formFields)) {
    for (const f of formFields) {
      fieldTitleMap.set(f.id, f.title)
      if (f.type === 'upload_arquivo') uploadFieldIds.add(f.id)
    }
  }

  const results: Array<{ fieldId: string; fieldTitle?: string; attachment: FormFileAttachment }> = []
  for (const [key, val] of Object.entries(answers)) {
    if (formFields && uploadFieldIds.size > 0 && !uploadFieldIds.has(key)) {
      // Ainda verifica se há objeto com path de formularios-respostas para compatibilidade
      if (!Array.isArray(val)) continue
    }
    const items = normalizeFileAttachments(val)
    for (const att of items) {
      if (!att.path.startsWith('formularios-respostas/')) continue
      results.push({
        fieldId: key,
        fieldTitle: fieldTitleMap.get(key),
        attachment: att,
      })
    }
  }
  return results
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2).replace(/\.00$/, '')} MB`
}

export function canPreviewInline(att: Pick<FormFileAttachment, 'name' | 'type'>): boolean {
  const mime = resolveMimeType(att.name, att.type)
  return INLINE_PREVIEW_MIME_TYPES.has(mime)
}

export function buildFormAttachmentDownloadUrl(
  formId: string,
  att: Pick<FormFileAttachment, 'path' | 'name' | 'previewToken'>,
  opts?: {
    disposition?: 'inline' | 'attachment'
    responseId?: string
    previewToken?: string
  }
): string {
  const params = new URLSearchParams()
  params.set('path', att.path)
  params.set('name', att.name)
  if (opts?.disposition) params.set('disposition', opts.disposition)
  if (opts?.responseId) params.set('responseId', opts.responseId)
  const tok = opts?.previewToken || att.previewToken
  if (tok) params.set('pt', tok)
  return `/api/gestao-pessoas/formularios/${encodeURIComponent(formId)}/arquivos?${params.toString()}`
}

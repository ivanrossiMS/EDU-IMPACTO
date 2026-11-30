'use client'

import React, { useId, useRef, useState } from 'react'
import {
  UploadCloud,
  Trash2,
  Eye,
  Download,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Paperclip,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import {
  FormField,
  FormFileAttachment,
} from '@/lib/gestao-pessoas/formulariosTypes'
import {
  buildFormAttachmentDownloadUrl,
  canPreviewInline,
  formatBytes,
  getFieldFileConstraints,
  normalizeFileAttachments,
  validateFileAgainstFieldConfig,
} from '@/lib/gestao-pessoas/formFileUtils'
import {
  FormFilePreviewModal,
  PreviewAttachmentContext,
  getFileBadgeMeta,
} from './FormFilePreviewModal'

interface UploadProgressItem {
  tempId: string
  fileName: string
  fileSize: number
  progress: number // 0..100
}

interface FormFileUploadFieldProps {
  formId: string
  field: FormField
  value: unknown
  primaryColor: string
  accentColor: string
  isPreview?: boolean
  hasError?: boolean
  ariaDescribedBy?: string
  responseId?: string
  onChange: (attachments: FormFileAttachment[]) => void
  onUploadBusyChange?: (fieldId: string, busy: boolean) => void
}

function uploadViaXhrPut(
  signedUrl: string,
  file: File,
  onProgress: (pct: number) => void
): Promise<{ ok: boolean; status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', signedUrl, true)

    xhr.upload.onprogress = evt => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100))
        onProgress(pct)
      }
    }

    xhr.onload = () => {
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        text: xhr.responseText || '',
      })
    }

    xhr.onerror = () => {
      reject(new Error('Falha de rede durante o envio do arquivo.'))
    }

    xhr.ontimeout = () => {
      reject(new Error('Tempo limite excedido ao enviar o arquivo.'))
    }

    const formBody = new FormData()
    formBody.append('cacheControl', '2592000')
    formBody.append('', file)
    xhr.send(formBody)
  })
}

export function FormFileUploadField({
  formId,
  field,
  value,
  primaryColor,
  accentColor,
  isPreview = false,
  hasError = false,
  ariaDescribedBy,
  responseId,
  onChange,
  onUploadBusyChange,
}: FormFileUploadFieldProps) {
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [uploadingItems, setUploadingItems] = useState<UploadProgressItem[]>([])
  const [localError, setLocalError] = useState('')
  const [liveStatus, setLiveStatus] = useState('')
  const [localPreviewUrls, setLocalPreviewUrls] = useState<Record<string, string>>({})
  const [previewCtx, setPreviewCtx] = useState<PreviewAttachmentContext | null>(null)

  const attachments = normalizeFileAttachments(value)
  const { extensions, acceptAttr, maxFiles, maxSizeMB, preset } =
    getFieldFileConstraints(field)
  const isSingleMode = maxFiles === 1

  const updateBusy = (count: number) => {
    onUploadBusyChange?.(field.id, count > 0)
  }

  const uploadSingleFile = async (
    file: File,
    currentList: FormFileAttachment[]
  ): Promise<FormFileAttachment | null> => {
    const check = validateFileAgainstFieldConfig(
      { name: file.name, size: file.size, type: file.type },
      field
    )
    if (!check.valid) {
      setLocalError(check.error || 'Arquivo inválido.')
      return null
    }

    if (isPreview) {
      const objUrl = URL.createObjectURL(file)
      const attId = `preview-att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      setLocalPreviewUrls(prev => ({ ...prev, [attId]: objUrl }))
      return {
        id: attId,
        name: file.name,
        size: file.size,
        type: check.resolvedMime,
        bucket: 'documentos',
        path: `formularios-respostas/preview/${attId}_${file.name}`,
        uploadedAt: new Date().toISOString(),
      }
    }

    const tempId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    setUploadingItems(prev => {
      const next = [...prev, { tempId, fileName: file.name, fileSize: file.size, progress: 5 }]
      updateBusy(next.length)
      return next
    })

    const setPct = (pct: number) => {
      setUploadingItems(prev =>
        prev.map(item => (item.tempId === tempId ? { ...item, progress: pct } : item))
      )
    }

    try {
      // 1. Solicita URL assinada ao servidor (sem exigir login para formulários públicos)
      const signRes = await fetch(
        `/api/gestao-pessoas/formularios/${encodeURIComponent(formId)}/arquivos`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sign',
            fieldId: field.id,
            fileName: file.name,
            fileSize: file.size,
            mimeType: check.resolvedMime,
          }),
        }
      )

      let uploadedPath = ''
      let previewToken = ''
      let resolvedMime = check.resolvedMime

      if (signRes.ok) {
        const signData = await signRes.json()
        resolvedMime = signData.mimeType || resolvedMime
        previewToken = signData.previewToken || ''

        // 2A. Direct PUT com barra de progresso em tempo real
        let uploadedOk = false
        if (signData.signedUrl) {
          try {
            const putRes = await uploadViaXhrPut(signData.signedUrl, file, setPct)
            if (putRes.ok) {
              uploadedOk = true
              uploadedPath = signData.path
            }
          } catch {}
        }

        // 2B. Fallback SDK uploadToSignedUrl
        if (!uploadedOk && signData.token && signData.path) {
          setPct(60)
          const { data: sdkData, error: sdkErr } = await supabase.storage
            .from(signData.bucket || 'documentos')
            .uploadToSignedUrl(signData.path, signData.token, file, {
              cacheControl: '2592000',
              contentType: resolvedMime,
              upsert: false,
            })
          if (!sdkErr && sdkData) {
            uploadedOk = true
            uploadedPath = signData.path
          }
        }
      } else {
        const errJson = await signRes.json().catch(() => ({}))
        if (signRes.status >= 400 && signRes.status < 500 && signRes.status !== 413) {
          throw new Error(errJson.error || 'Não foi possível autorizar o envio do arquivo.')
        }
      }

      // 3. Fallback multipart via servidor apenas se <= 4.5MB
      if (!uploadedPath && file.size <= 4.5 * 1024 * 1024) {
        setPct(50)
        const fd = new FormData()
        fd.append('file', file)
        fd.append('fieldId', field.id)
        const fbRes = await fetch(
          `/api/gestao-pessoas/formularios/${encodeURIComponent(formId)}/arquivos`,
          { method: 'POST', body: fd }
        )
        const fbData = await fbRes.json().catch(() => ({}))
        if (!fbRes.ok || !fbData?.attachment) {
          throw new Error(fbData?.error || 'Falha ao enviar arquivo ao servidor.')
        }
        setPct(100)
        const objUrl = URL.createObjectURL(file)
        setLocalPreviewUrls(prev => ({ ...prev, [fbData.attachment.id]: objUrl }))
        return fbData.attachment as FormFileAttachment
      }

      if (!uploadedPath) {
        throw new Error('Não foi possível concluir o envio do arquivo. Verifique sua conexão e tente novamente.')
      }

      setPct(100)
      const attId = `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const objUrl = URL.createObjectURL(file)
      setLocalPreviewUrls(prev => ({ ...prev, [attId]: objUrl }))

      // Se estava substituindo no modo de 1 arquivo, limpa o arquivo temporário anterior se houver previewToken
      if (isSingleMode && currentList.length > 0 && currentList[0]?.previewToken) {
        fetch(
          `/api/gestao-pessoas/formularios/${encodeURIComponent(formId)}/arquivos`,
          {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              path: currentList[0].path,
              pt: currentList[0].previewToken,
            }),
          }
        ).catch(() => {})
      }

      return {
        id: attId,
        name: file.name,
        size: file.size,
        type: resolvedMime,
        bucket: 'documentos',
        path: uploadedPath,
        uploadedAt: new Date().toISOString(),
        ...(previewToken ? { previewToken } : {}),
      }
    } catch (err: any) {
      setLocalError(err?.message || `Erro ao enviar "${file.name}".`)
      return null
    } finally {
      setUploadingItems(prev => {
        const remaining = prev.filter(item => item.tempId !== tempId)
        updateBusy(remaining.length)
        return remaining
      })
    }
  }

  const handleFilesSelected = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return
    setLocalError('')

    const incoming = Array.from(fileList)
    let workingList = [...attachments]

    if (!isSingleMode && workingList.length + incoming.length > maxFiles) {
      setLocalError(
        `Este campo aceita no máximo ${maxFiles} arquivo(s). Você já anexou ${workingList.length}.`
      )
      return
    }

    const filesToProcess = isSingleMode ? [incoming[0]] : incoming

    for (const file of filesToProcess) {
      const uploaded = await uploadSingleFile(file, workingList)
      if (uploaded) {
        workingList = isSingleMode ? [uploaded] : [...workingList, uploaded]
        onChange(workingList)
        setLiveStatus(`Arquivo ${uploaded.name} enviado com sucesso.`)
      }
    }

    if (inputRef.current) {
      inputRef.current.value = ''
    }
  }

  const handleRemoveAttachment = (att: FormFileAttachment) => {
    const next = attachments.filter(item => item.id !== att.id)
    onChange(next)
    setLocalError('')
    setLiveStatus(`Arquivo ${att.name} removido.`)

    if (localPreviewUrls[att.id]) {
      try {
        URL.revokeObjectURL(localPreviewUrls[att.id])
      } catch {}
    }

    if (!isPreview && att.previewToken) {
      fetch(
        `/api/gestao-pessoas/formularios/${encodeURIComponent(formId)}/arquivos`,
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: att.path, pt: att.previewToken }),
        }
      ).catch(() => {})
    }
  }

  const formatExtList = extensions
    .map(e => e.replace('.', '').toUpperCase())
    .join(', ')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <style>{`
        .gp-file-visually-hidden {
          position: absolute;
          clip-path: inset(50%);
          overflow: hidden;
          width: 1px;
          height: 1px;
          margin: -1px;
          padding: 0;
          border: 0;
          white-space: nowrap;
        }
        .gp-dropzone-label:focus-within {
          outline: 3px solid ${primaryColor};
          outline-offset: 2px;
        }
        progress.gp-upload-progress {
          appearance: none;
          border: 0 solid;
          overflow: clip;
          width: 100%;
          height: 8px;
          border-radius: 999px;
          background: #e2e8f0;
        }
        progress.gp-upload-progress::-webkit-progress-bar {
          background: transparent;
        }
        progress.gp-upload-progress::-webkit-progress-value {
          background: ${primaryColor};
          border-radius: 999px;
          transition: inline-size 0.25s ease;
        }
        progress.gp-upload-progress::-moz-progress-bar {
          background: ${primaryColor};
          border-radius: 999px;
          transition: inline-size 0.25s ease;
        }
      `}</style>

      {/* Dropzone */}
      {(isSingleMode || attachments.length < maxFiles) && (
        <label
          htmlFor={inputId}
          className="gp-dropzone-label"
          onDragOver={e => {
            e.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={e => {
            e.preventDefault()
            setIsDragging(false)
            handleFilesSelected(e.dataTransfer.files)
          }}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            gap: 8,
            padding: '24px 18px',
            minHeight: 128,
            borderRadius: 16,
            border: isDragging
              ? `2px dashed ${primaryColor}`
              : hasError
              ? '2px dashed #ef4444'
              : '2px dashed #cbd5e1',
            background: isDragging ? accentColor : '#f8fafc',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <input
            ref={inputRef}
            id={inputId}
            name={field.id}
            type="file"
            accept={acceptAttr}
            multiple={!isSingleMode}
            className="gp-file-visually-hidden"
            aria-invalid={hasError ? 'true' : 'false'}
            aria-describedby={ariaDescribedBy}
            onChange={e => handleFilesSelected(e.target.files)}
          />

          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 14,
              background: accentColor,
              color: primaryColor,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <UploadCloud size={24} />
          </div>

          <div style={{ fontSize: 14.5, fontWeight: 700, color: '#0f172a' }}>
            {isSingleMode && attachments.length > 0
              ? 'Clique ou arraste outro arquivo para substituir'
              : 'Clique para selecionar ou arraste o arquivo aqui'}
          </div>

          <div style={{ fontSize: 12.5, color: '#64748b', lineHeight: 1.45 }}>
            Formatos: <strong>{formatExtList}</strong> • Máximo{' '}
            <strong>{maxSizeMB} MB</strong> por arquivo
            {maxFiles > 1
              ? ` • Até ${maxFiles} arquivos (${attachments.length}/${maxFiles})`
              : ''}
          </div>

          {(field.fileConfig?.helpHint || preset.description) && (
            <div style={{ fontSize: 11.5, color: '#64748b' }}>
              {field.fileConfig?.helpHint || preset.description}
            </div>
          )}
        </label>
      )}

      {/* Active Uploads with semantic <progress> */}
      {uploadingItems.map(up => (
        <div
          key={up.tempId}
          style={{
            padding: '12px 14px',
            borderRadius: 12,
            border: `1px solid ${primaryColor}40`,
            background: '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <Loader2 size={16} color={primaryColor} className="animate-spin" style={{ flexShrink: 0 }} />
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: '#0f172a',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                Enviando {up.fileName}...
              </span>
            </div>
            <span style={{ fontSize: 12, fontWeight: 800, color: primaryColor, flexShrink: 0 }}>
              {up.progress}%
            </span>
          </div>
          <progress
            className="gp-upload-progress"
            value={up.progress}
            max={100}
            aria-label={`Progresso de envio de ${up.fileName}`}
          />
        </div>
      ))}

      {/* Uploaded File Cards */}
      {attachments.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {attachments.map(att => {
            const badge = getFileBadgeMeta(att.name, att.type)
            const localUrl = localPreviewUrls[att.id]
            const canView = canPreviewInline(att) && (Boolean(localUrl) || !isPreview)
            const downloadHref =
              localUrl ||
              buildFormAttachmentDownloadUrl(formId, att, {
                disposition: 'attachment',
                responseId,
              })

            return (
              <div
                key={att.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '12px 14px',
                  borderRadius: 14,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: '1 1 220px' }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 11,
                      background: badge.bg,
                      border: `1px solid ${badge.border}`,
                      color: badge.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <badge.Icon size={20} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13.5,
                        fontWeight: 700,
                        color: '#0f172a',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={att.name}
                    >
                      {att.name}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#64748b', marginTop: 2 }}>
                      <span>{formatBytes(att.size)}</span>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          color: '#059669',
                          fontWeight: 700,
                        }}
                      >
                        <CheckCircle2 size={12} /> Anexado
                      </span>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {canView && (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewCtx({
                          attachment: att,
                          formId,
                          responseId,
                          fieldTitle: field.title,
                          localObjectUrl: localUrl,
                        })
                      }
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        minHeight: 38,
                        padding: '6px 11px',
                        borderRadius: 9,
                        border: '1px solid #cbd5e1',
                        background: '#f8fafc',
                        color: '#334155',
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <Eye size={14} /> Visualizar
                    </button>
                  )}

                  {(!isPreview || Boolean(localUrl)) && (
                    <a
                      href={downloadHref}
                      download={att.name}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        minHeight: 38,
                        padding: '6px 11px',
                        borderRadius: 9,
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        color: '#334155',
                        fontSize: 12.5,
                        fontWeight: 700,
                        textDecoration: 'none',
                        boxSizing: 'border-box',
                      }}
                    >
                      <Download size={14} /> Baixar
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(att)}
                    aria-label={`Remover ${att.name}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      minHeight: 38,
                      padding: '6px 11px',
                      borderRadius: 9,
                      border: '1px solid #fecaca',
                      background: '#fef2f2',
                      color: '#dc2626',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Trash2 size={14} /> Remover
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {localError && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '9px 12px',
            borderRadius: 10,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#dc2626',
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          <AlertCircle size={15} style={{ flexShrink: 0 }} />
          <span>{localError}</span>
        </div>
      )}

      <div
        role="status"
        aria-live="polite"
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          overflow: 'hidden',
          clipPath: 'inset(50%)',
        }}
      >
        {liveStatus}
      </div>

      <FormFilePreviewModal item={previewCtx} onClose={() => setPreviewCtx(null)} />
    </div>
  )
}

export function AttachmentCountPill({ count }: { count: number }) {
  if (!count) return null
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '2px 8px',
        borderRadius: 99,
        background: '#eef2ff',
        color: '#4338ca',
        fontSize: 11.5,
        fontWeight: 800,
      }}
    >
      <Paperclip size={11} /> {count}
    </span>
  )
}

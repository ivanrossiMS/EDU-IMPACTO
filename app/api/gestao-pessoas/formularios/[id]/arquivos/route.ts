import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { resolveUserRole } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  isHrOrAdminUser,
  loadAllGPForms,
  loadFormResponses,
} from '@/lib/server/gpFormulariosStore'
import {
  readEditCookieToken,
  signFormFileToken,
  verifyFormEditToken,
  verifyFormFileToken,
} from '@/lib/server/gpFormSecurity'
import { doesResponseMatchIdentity } from '@/lib/gestao-pessoas/formIdentity'
import {
  INLINE_PREVIEW_MIME_TYPES,
  extractAttachmentsFromAnswers,
  getFileExtension,
  validateFileAgainstFieldConfig,
} from '@/lib/gestao-pessoas/formFileUtils'
import { resolveMimeType } from '@/lib/upload/mimeUtils'
import { FormField, GPForm } from '@/lib/gestao-pessoas/formulariosTypes'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

const STORAGE_BUCKET = 'documentos'

function sanitizeSegment(raw: string, fallback = 'item'): string {
  const clean = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)
  return clean || fallback
}

function buildSafeStoragePath(formId: string, fieldId: string, originalName: string): string {
  const safeFormId = sanitizeSegment(formId, 'form')
  const safeFieldId = sanitizeSegment(fieldId, 'field')
  const ext = getFileExtension(originalName)
  const safeExt = ext.replace(/[^a-z0-9.]/gi, '').slice(0, 12)
  const base = ext ? originalName.slice(0, originalName.length - ext.length) : originalName
  const safeBase =
    base
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 50) || 'arquivo'
  const rand = crypto.randomBytes(6).toString('hex')
  return `formularios-respostas/${safeFormId}/${safeFieldId}/${Date.now()}_${rand}_${safeBase}${safeExt}`
}

function isValidFormStoragePath(formId: string, storagePath: string): boolean {
  if (!storagePath || storagePath.includes('..') || storagePath.includes('\\')) return false
  const expectedPrefix = `formularios-respostas/${sanitizeSegment(formId, 'form')}/`
  return storagePath.startsWith(expectedPrefix)
}

function findUploadField(form: GPForm, fieldId: string): FormField | null {
  for (const sec of form.sections || []) {
    for (const f of sec.fields || []) {
      if (f.id === fieldId && f.type === 'upload_arquivo') {
        return f
      }
    }
  }
  return null
}

function buildContentDisposition(disposition: 'inline' | 'attachment', rawFilename: string): string {
  const cleanName = String(rawFilename || 'arquivo').replace(/[\r\n]/g, ' ').trim() || 'arquivo'
  const fallback =
    cleanName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E]/g, '_')
      .replace(/["\\;]/g, '_')
      .trim() || 'arquivo'
  const encoded = encodeURIComponent(cleanName)
  return `${disposition}; filename="${fallback}"; filename*=UTF-8''${encoded}`
}

async function authorizeUploadAccess(
  req: Request,
  form: GPForm
): Promise<{ ok: true; isAdmin: boolean } | { ok: false; response: NextResponse }> {
  const roleCtx = await resolveUserRole(req)
  const isAuthenticated = Boolean(!roleCtx.errorResponse && roleCtx.user)
  const isAdmin = Boolean(
    isAuthenticated &&
      roleCtx.isStaff &&
      isHrOrAdminUser(roleCtx.perfil, roleCtx.cargo)
  )

  if (isAdmin) {
    return { ok: true, isAdmin: true }
  }

  const isPublicForm = Boolean(form.settings?.publicLink || form.settings?.requireLogin === false)
  const isAccepting =
    form.status === 'ativo' || (form.status === 'rascunho' && isPublicForm)

  if (!isAccepting) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Este formulário não está aceitando envios no momento.' },
        { status: 403 }
      ),
    }
  }

  if (form.settings?.deadline) {
    const deadlineDate = new Date(form.settings.deadline + 'T23:59:59')
    if (!isNaN(deadlineDate.getTime()) && new Date() > deadlineDate) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'O prazo para responder a este formulário já foi encerrado.' },
          { status: 400 }
        ),
      }
    }
  }

  if (!isPublicForm) {
    if (!isAuthenticated) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Autenticação necessária para enviar arquivos neste formulário.' },
          { status: 401 }
        ),
      }
    }
    if (!roleCtx.isStaff && !form.settings?.allowAccessWithoutModule) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Você não possui permissão para enviar arquivos neste formulário.' },
          { status: 403 }
        ),
      }
    }
  }

  return { ok: true, isAdmin: false }
}

/**
 * POST /api/gestao-pessoas/formularios/[id]/arquivos
 * - JSON { action: 'sign', fieldId, fileName, fileSize, mimeType } -> retorna URL assinada para upload direto
 * - multipart/form-data (file, fieldId) -> fallback servidor para arquivos até 4.5MB
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: formId } = await params
    const forms = await loadAllGPForms()
    const form = forms.find(f => f.id === formId)
    if (!form) {
      return NextResponse.json({ error: 'Formulário não encontrado.' }, { status: 404 })
    }

    const authCheck = await authorizeUploadAccess(req, form)
    if (!authCheck.ok) return authCheck.response

    const contentType = req.headers.get('content-type') || ''
    const supabase = getAdminClient()

    if (contentType.includes('multipart/form-data')) {
      let formData: FormData
      try {
        formData = await req.formData()
      } catch {
        return NextResponse.json(
          { error: 'Arquivo excede o limite da requisição. Use o envio direto.' },
          { status: 413 }
        )
      }

      const file = formData.get('file') as File | null
      const fieldId = String(formData.get('fieldId') || '').trim()

      if (!file || !fieldId) {
        return NextResponse.json(
          { error: 'Arquivo e identificador do campo são obrigatórios.' },
          { status: 400 }
        )
      }

      const field = findUploadField(form, fieldId)
      if (!field) {
        return NextResponse.json(
          { error: 'Campo de envio de arquivo não encontrado neste formulário.' },
          { status: 400 }
        )
      }

      const validation = validateFileAgainstFieldConfig(
        { name: file.name, size: file.size, type: file.type },
        field
      )
      if (!validation.valid) {
        return NextResponse.json({ error: validation.error }, { status: 400 })
      }

      const storagePath = buildSafeStoragePath(formId, fieldId, file.name)
      const arrayBuffer = await file.arrayBuffer()
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(storagePath, arrayBuffer, {
          contentType: validation.resolvedMime,
          upsert: false,
          cacheControl: '2592000',
        })

      if (error) {
        console.error('[POST formularios/arquivos] Storage upload error:', error)
        return NextResponse.json({ error: error.message }, { status: 500 })
      }

      const previewToken = signFormFileToken(formId, storagePath)
      return NextResponse.json(
        {
          ok: true,
          attachment: {
            id: `att-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
            name: file.name,
            size: file.size,
            type: validation.resolvedMime,
            bucket: STORAGE_BUCKET,
            path: storagePath,
            uploadedAt: new Date().toISOString(),
            previewToken,
          },
        },
        { status: 201 }
      )
    }

    const body = await req.json().catch(() => ({}))
    const fieldId = String(body.fieldId || '').trim()
    const fileName = String(body.fileName || '').trim()
    const fileSize = Number(body.fileSize || 0)
    const mimeType = String(body.mimeType || '')

    if (!fieldId || !fileName) {
      return NextResponse.json(
        { error: 'Informe fieldId e fileName para preparar o envio.' },
        { status: 400 }
      )
    }

    const field = findUploadField(form, fieldId)
    if (!field) {
      return NextResponse.json(
        { error: 'Campo de envio de arquivo não encontrado neste formulário.' },
        { status: 400 }
      )
    }

    const validation = validateFileAgainstFieldConfig(
      { name: fileName, size: fileSize, type: mimeType },
      field
    )
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }

    const storagePath = buildSafeStoragePath(formId, fieldId, fileName)
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUploadUrl(storagePath)

    if (error || !data) {
      console.error('[POST formularios/arquivos] createSignedUploadUrl error:', error)
      return NextResponse.json(
        { error: error?.message || 'Não foi possível autorizar o envio do arquivo.' },
        { status: 500 }
      )
    }

    const previewToken = signFormFileToken(formId, data.path)

    return NextResponse.json({
      ok: true,
      bucket: STORAGE_BUCKET,
      path: data.path,
      token: data.token,
      signedUrl: data.signedUrl,
      mimeType: validation.resolvedMime,
      previewToken,
    })
  } catch (error: any) {
    console.error('[POST /api/gestao-pessoas/formularios/[id]/arquivos]', error)
    return NextResponse.json(
      { error: error?.message || 'Erro interno ao processar upload.' },
      { status: 500 }
    )
  }
}

/**
 * GET /api/gestao-pessoas/formularios/[id]/arquivos?path=...&name=...&disposition=inline|attachment
 * Entrega o arquivo armazenado com verificação estrita de permissão (Admin/RH ou dono da resposta/token).
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: formId } = await params
    const { searchParams } = new URL(req.url)
    const storagePath = String(searchParams.get('path') || '').trim()
    const rawName = String(searchParams.get('name') || storagePath.split('/').pop() || 'arquivo')
    const requestedDisposition =
      searchParams.get('disposition') === 'inline' ? 'inline' : 'attachment'
    const responseId = String(searchParams.get('responseId') || '').trim()
    const previewToken = String(searchParams.get('pt') || '').trim()

    if (!isValidFormStoragePath(formId, storagePath)) {
      return NextResponse.json({ error: 'Caminho de arquivo inválido.' }, { status: 400 })
    }

    const forms = await loadAllGPForms()
    const form = forms.find(f => f.id === formId)
    if (!form) {
      return NextResponse.json({ error: 'Formulário não encontrado.' }, { status: 404 })
    }

    const roleCtx = await resolveUserRole(req)
    const isAuthenticated = Boolean(!roleCtx.errorResponse && roleCtx.user)
    const isAdmin = Boolean(
      isAuthenticated &&
        roleCtx.isStaff &&
        isHrOrAdminUser(roleCtx.perfil, roleCtx.cargo)
    )

    let authorized = isAdmin

    if (!authorized && previewToken && verifyFormFileToken(previewToken, formId, storagePath)) {
      authorized = true
    }

    if (!authorized && responseId) {
      const allResponses = await loadFormResponses(formId)
      const targetResp = allResponses.find(r => r.id === responseId)
      if (targetResp) {
        const attachmentsInResp = extractAttachmentsFromAnswers(targetResp.answers)
        const fileInResp = attachmentsInResp.some(item => item.attachment.path === storagePath)
        if (fileInResp) {
          const userId = String(roleCtx.dbUser?.id || roleCtx.user?.id || '').trim()
          const userEmail = String(roleCtx.dbUser?.email || roleCtx.user?.email || '')
            .trim()
            .toLowerCase()
          const isSessionOwner =
            isAuthenticated &&
            doesResponseMatchIdentity(form, targetResp, { userId, userEmail })
          const cookieAuth = readEditCookieToken(req, formId)
          const hasCookieOwner = Boolean(
            cookieAuth &&
              cookieAuth.responseId === targetResp.id &&
              verifyFormEditToken(cookieAuth.editToken, targetResp.editTokenHash)
          )
          if (isSessionOwner || hasCookieOwner) {
            authorized = true
          }
        }
      }
    }

    if (!authorized) {
      return NextResponse.json(
        { error: 'Você não tem permissão para acessar este arquivo.' },
        { status: isAuthenticated ? 403 : 401 }
      )
    }

    const supabase = getAdminClient()
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .download(storagePath)

    if (error || !data) {
      return NextResponse.json(
        { error: 'Arquivo não encontrado ou indisponível no armazenamento.' },
        { status: 404 }
      )
    }

    const arrayBuffer = await data.arrayBuffer()
    const resolvedMime = resolveMimeType(rawName, data.type)
    const canInline =
      requestedDisposition === 'inline' && INLINE_PREVIEW_MIME_TYPES.has(resolvedMime)
    const finalDisposition: 'inline' | 'attachment' = canInline ? 'inline' : 'attachment'

    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': resolvedMime || 'application/octet-stream',
        'Content-Length': String(arrayBuffer.byteLength),
        'Content-Disposition': buildContentDisposition(finalDisposition, rawName),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store, max-age=0',
        'Content-Security-Policy': canInline
          ? "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'"
          : "default-src 'none'; sandbox",
      },
    })
  } catch (error: any) {
    console.error('[GET /api/gestao-pessoas/formularios/[id]/arquivos]', error)
    return NextResponse.json(
      { error: error?.message || 'Erro ao baixar arquivo.' },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/gestao-pessoas/formularios/[id]/arquivos
 * Remove arquivo temporário descartado pelo usuário (via previewToken) ou por Admin/RH.
 */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: formId } = await params
    const { searchParams } = new URL(req.url)
    let storagePath = String(searchParams.get('path') || '').trim()
    let previewToken = String(searchParams.get('pt') || '').trim()

    if (!storagePath) {
      const body = await req.json().catch(() => ({}))
      storagePath = String(body.path || '').trim()
      previewToken = String(body.pt || body.previewToken || previewToken || '').trim()
    }

    if (!isValidFormStoragePath(formId, storagePath)) {
      return NextResponse.json({ error: 'Caminho de arquivo inválido.' }, { status: 400 })
    }

    const roleCtx = await resolveUserRole(req)
    const isAdmin = Boolean(
      !roleCtx.errorResponse &&
        roleCtx.user &&
        roleCtx.isStaff &&
        isHrOrAdminUser(roleCtx.perfil, roleCtx.cargo)
    )

    const hasValidPreviewToken = Boolean(
      previewToken && verifyFormFileToken(previewToken, formId, storagePath)
    )

    if (!isAdmin && !hasValidPreviewToken) {
      return NextResponse.json({ error: 'Sem permissão para remover este arquivo.' }, { status: 403 })
    }

    if (!isAdmin) {
      const allResponses = await loadFormResponses(formId)
      const isReferenced = allResponses.some(r =>
        extractAttachmentsFromAnswers(r.answers).some(item => item.attachment.path === storagePath)
      )
      if (isReferenced) {
        // Arquivo já vinculado a uma resposta salva só é removido ao salvar a edição ou excluir a resposta
        return NextResponse.json({ ok: true, deferred: true })
      }
    }

    const supabase = getAdminClient()
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath])

    return NextResponse.json({ ok: true })
  } catch (error: any) {
    console.error('[DELETE /api/gestao-pessoas/formularios/[id]/arquivos]', error)
    return NextResponse.json(
      { error: error?.message || 'Erro ao remover arquivo.' },
      { status: 500 }
    )
  }
}

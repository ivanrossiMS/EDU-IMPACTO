import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { deleteStorageFilesByUrls } from '@/lib/upload/storageServer'
import { resolveMimeType } from '@/lib/upload/mimeUtils'
import { recordAtendimentoAudit } from '@/lib/server/atendimento-ia/configStore'

export const dynamic = 'force-dynamic'

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { id } = await context.params
  const supabase = getAdminClient()
  const body = await request.json()

  const { data: existing } = await supabase
    .from('atendimento_ia_media_kit')
    .select('file_url')
    .eq('id', id)
    .maybeSingle()

  const updates: Record<string, any> = {}
  if (body.title !== undefined) updates.title = String(body.title).trim()
  if (body.description !== undefined) updates.description = String(body.description).trim()
  if (body.category !== undefined) updates.category = String(body.category).trim()
  if (body.trigger_keywords !== undefined) {
    updates.trigger_keywords = Array.isArray(body.trigger_keywords)
      ? body.trigger_keywords
      : String(body.trigger_keywords || '')
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean)
  }
  if (body.ai_can_send !== undefined) updates.ai_can_send = Boolean(body.ai_can_send)
  if (body.active !== undefined) updates.active = Boolean(body.active)

  // Substituição opcional do arquivo
  if (body.fileUrl && body.fileUrl !== existing?.file_url) {
    const fileName = String(body.fileName || '')
    const mime = resolveMimeType(fileName, String(body.mimeType || ''))
    let mediaType: 'image' | 'video' | 'document' | 'audio' = 'document'
    if (mime.startsWith('image/')) mediaType = 'image'
    else if (mime.startsWith('video/')) mediaType = 'video'
    else if (mime.startsWith('audio/')) mediaType = 'audio'

    updates.file_url = String(body.fileUrl).trim()
    if (fileName) updates.file_name = fileName
    updates.mime_type = mime
    updates.media_type = mediaType
    if (body.fileSize !== undefined) updates.file_size = Number(body.fileSize || 0)
  }

  const { data, error } = await supabase
    .from('atendimento_ia_media_kit')
    .update(updates)
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })

  if (updates.file_url && existing?.file_url && existing.file_url !== updates.file_url) {
    await deleteStorageFilesByUrls([existing.file_url]).catch(() => {})
  }

  await recordAtendimentoAudit({
    actorType: 'staff',
    actorId: dbUser?.id,
    actorName: dbUser?.nome || 'Colaborador',
    action: 'media_kit_updated',
    entityType: 'media_kit',
    entityId: id,
    summary: `Material institucional atualizado: "${data.title}"`,
  })

  return NextResponse.json({ item: data })
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { id } = await context.params
  const supabase = getAdminClient()

  const { data: existing } = await supabase
    .from('atendimento_ia_media_kit')
    .select('file_url')
    .eq('id', id)
    .maybeSingle()

  const { error } = await supabase.from('atendimento_ia_media_kit').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })

  if (existing?.file_url) {
    await deleteStorageFilesByUrls([existing.file_url]).catch(() => {})
  }

  return NextResponse.json({ ok: true })
}

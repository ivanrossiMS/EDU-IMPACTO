import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { isSchemaMissingError, recordAtendimentoAudit } from '@/lib/server/atendimento-ia/configStore'
import { resolveMimeType } from '@/lib/upload/mimeUtils'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const supabase = getAdminClient()
  const { data, error } = await supabase
    .from('atendimento_ia_media_kit')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200)

  if (error) {
    if (isSchemaMissingError(error)) {
      return NextResponse.json({ migrationRequired: true, items: [] })
    }
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  return NextResponse.json({ migrationRequired: false, items: data || [] })
}

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const supabase = getAdminClient()
  const contentType = request.headers.get('content-type') || ''

  try {
    let title = ''
    let description = ''
    let category = 'Institucional'
    let aiCanSend = true
    let triggerKeywords: string[] = []
    let mediaType: 'image' | 'video' | 'document' | 'audio' = 'document'
    let publicUrl = ''
    let fileName = ''
    let mime = ''
    let fileSize = 0

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData()
      const file = form.get('file') as File | null
      title = String(form.get('title') || '').trim()
      description = String(form.get('description') || '').trim()
      category = String(form.get('category') || 'Institucional').trim()
      aiCanSend = form.get('ai_can_send') !== 'false'
      triggerKeywords = String(form.get('trigger_keywords') || '')
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)

      if (!file) {
        return NextResponse.json({ error: 'Selecione uma foto, vídeo, áudio ou PDF.' }, { status: 400 })
      }

      mime = resolveMimeType(file.name, file.type)
      if (mime === 'image/svg+xml' || mime === 'text/html') {
        return NextResponse.json({ error: 'Tipo de arquivo não permitido.' }, { status: 415 })
      }

      if (mime.startsWith('image/')) mediaType = 'image'
      else if (mime.startsWith('video/')) mediaType = 'video'
      else if (mime.startsWith('audio/')) mediaType = 'audio'

      const buffer = Buffer.from(await file.arrayBuffer())
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80)
      const storagePath = `atendimento-ia/kit/${Date.now()}_${safeName}`

      const { error: upErr } = await supabase.storage
        .from('comunicados-midia')
        .upload(storagePath, buffer, {
          contentType: mime,
          upsert: false,
          cacheControl: '31536000',
        })

      if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 })

      const { data: pub } = supabase.storage.from('comunicados-midia').getPublicUrl(storagePath)
      publicUrl = pub.publicUrl
      fileName = file.name
      fileSize = file.size
    } else {
      const body = await request.json()
      publicUrl = String(body.fileUrl || '').trim()
      fileName = String(body.fileName || '').trim()
      fileSize = Number(body.fileSize || 0)
      mime = resolveMimeType(fileName, String(body.mimeType || ''))
      title = String(body.title || fileName).trim()
      description = String(body.description || '').trim()
      category = String(body.category || 'Institucional').trim()
      aiCanSend = body.ai_can_send !== false
      triggerKeywords = Array.isArray(body.trigger_keywords)
        ? body.trigger_keywords
        : String(body.trigger_keywords || '')
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean)

      if (!publicUrl) {
        return NextResponse.json({ error: 'URL do arquivo é obrigatória.' }, { status: 400 })
      }
      if (mime.startsWith('image/')) mediaType = 'image'
      else if (mime.startsWith('video/')) mediaType = 'video'
      else if (mime.startsWith('audio/')) mediaType = 'audio'
    }

    const { data: item, error } = await supabase
      .from('atendimento_ia_media_kit')
      .insert({
        title: title || fileName,
        description,
        category,
        media_type: mediaType,
        file_url: publicUrl,
        file_name: fileName,
        mime_type: mime,
        file_size: fileSize,
        trigger_keywords: triggerKeywords,
        ai_can_send: aiCanSend,
        created_by: dbUser?.nome || 'Colaborador',
      })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    await recordAtendimentoAudit({
      actorType: 'staff',
      actorId: dbUser?.id,
      actorName: dbUser?.nome || 'Colaborador',
      action: 'media_kit_added',
      entityType: 'media_kit',
      entityId: item.id,
      summary: `Material institucional cadastrado: "${item.title}" (${mediaType})`,
    })

    return NextResponse.json({ item }, { status: 201 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao enviar material' }, { status: 500 })
  }
}

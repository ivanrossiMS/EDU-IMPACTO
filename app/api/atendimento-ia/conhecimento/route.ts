import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { isSchemaMissingError, recordAtendimentoAudit } from '@/lib/server/atendimento-ia/configStore'
import {
  extractTextFromUploadedFile,
  indexKnowledgeItemChunks,
  searchKnowledgeBase,
} from '@/lib/server/atendimento-ia/knowledgeService'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { searchParams } = new URL(request.url)
  const q = (searchParams.get('q') || '').trim()
  const testSearch = searchParams.get('search') === 'true'

  const supabase = getAdminClient()

  try {
    if (testSearch && q) {
      const results = await searchKnowledgeBase(q, 8)
      return NextResponse.json({ results })
    }

    const { data, error } = await supabase
      .from('atendimento_ia_kb_items')
      .select('*')
      .order('priority', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(300)

    if (error) {
      if (isSchemaMissingError(error)) {
        return NextResponse.json({ migrationRequired: true, items: [] })
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    const filtered = (data || []).filter((it: any) => {
      if (!q) return true
      const hay = `${it.title || ''} ${it.category || ''} ${it.content || ''} ${(it.tags || []).join(' ')}`.toLowerCase()
      return hay.includes(q.toLowerCase())
    })

    return NextResponse.json({ migrationRequired: false, items: filtered })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao carregar base de conhecimento' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const supabase = getAdminClient()
  const contentType = request.headers.get('content-type') || ''

  try {
    let title = ''
    let category = 'Geral'
    let sourceType: 'text' | 'faq' | 'table' | 'pdf' | 'docx' | 'xlsx' | 'csv' = 'text'
    let content = ''
    let structuredData: any = null
    let tags: string[] = []
    let priority = 0
    let active = true
    let fileUrl: string | null = null
    let fileName: string | null = null
    let fileSize: number | null = null

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData()
      const file = form.get('file') as File | null
      title = String(form.get('title') || '').trim()
      category = String(form.get('category') || 'Documentos').trim()
      priority = Number(form.get('priority') || 0)
      tags = String(form.get('tags') || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)

      if (!file) {
        return NextResponse.json({ error: 'Selecione um arquivo PDF, DOCX, XLSX, CSV ou TXT.' }, { status: 400 })
      }

      const buffer = Buffer.from(await file.arrayBuffer())
      fileName = file.name
      fileSize = file.size
      if (!title) title = file.name.replace(/\.[^.]+$/, '')

      const extracted = await extractTextFromUploadedFile({
        buffer,
        filename: file.name,
        mimeType: file.type,
      })

      content = extracted.text
      structuredData = extracted.structuredData || null
      sourceType = extracted.sourceType

      if (!content) {
        return NextResponse.json(
          { error: 'Não foi possível extrair texto legível deste arquivo. Verifique se o PDF não é apenas imagem escaneada.' },
          { status: 422 }
        )
      }

      // Salva cópia no Supabase Storage
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80)
      const path = `atendimento-ia/kb/${Date.now()}_${safeName}`
      const { error: upErr } = await supabase.storage
        .from('documentos')
        .upload(path, buffer, { contentType: file.type || 'application/octet-stream', upsert: false })
      if (!upErr) {
        const { data: pub } = supabase.storage.from('documentos').getPublicUrl(path)
        fileUrl = pub?.publicUrl || null
      }
    } else {
      const body = await request.json()
      title = String(body.title || '').trim()
      category = String(body.category || 'Geral').trim()
      sourceType = body.source_type || 'text'
      content = String(body.content || '').trim()
      structuredData = body.structured_data || null
      tags = Array.isArray(body.tags)
        ? body.tags
        : String(body.tags || '')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
      priority = Number(body.priority || 0)
      active = body.active !== false

      // Quando o arquivo foi enviado diretamente ao Supabase Storage via URL assinada
      if (body.storagePath) {
        const storagePath = String(body.storagePath).trim()
        const allowedBuckets = new Set(['simulados-arquivos', 'documentos', 'comunicados-midia'])
        const storageBucket = allowedBuckets.has(String(body.storageBucket || ''))
          ? String(body.storageBucket)
          : 'simulados-arquivos'
        fileUrl = body.fileUrl ? String(body.fileUrl) : null
        fileName = body.fileName ? String(body.fileName) : storagePath.split('/').pop() || 'arquivo'
        fileSize = body.fileSize ? Number(body.fileSize) : null
        const mimeType = body.mimeType ? String(body.mimeType) : undefined
        if (!title) title = fileName.replace(/\.[^.]+$/, '')

        const { data: blob, error: dlErr } = await supabase.storage
          .from(storageBucket)
          .download(storagePath)
        if (dlErr || !blob) {
          return NextResponse.json(
            { error: `Falha ao ler arquivo enviado ao Storage: ${dlErr?.message || 'arquivo indisponível'}` },
            { status: 400 }
          )
        }
        const buffer = Buffer.from(await blob.arrayBuffer())
        const extracted = await extractTextFromUploadedFile({
          buffer,
          filename: fileName,
          mimeType,
        })
        content = extracted.text
        structuredData = extracted.structuredData || null
        sourceType = extracted.sourceType

        if (!content) {
          return NextResponse.json(
            { error: 'Não foi possível extrair texto legível deste arquivo. Verifique se o PDF não é apenas imagem escaneada.' },
            { status: 422 }
          )
        }
      }
    }

    if (!title || !content) {
      return NextResponse.json({ error: 'Informe título e conteúdo da base de conhecimento.' }, { status: 400 })
    }

    const { data: created, error } = await supabase
      .from('atendimento_ia_kb_items')
      .insert({
        title,
        category,
        source_type: sourceType,
        content,
        structured_data: structuredData,
        file_url: fileUrl,
        file_name: fileName,
        file_size: fileSize,
        tags,
        priority,
        active,
        updated_by: dbUser?.nome || 'Colaborador',
      })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    const indexed = await indexKnowledgeItemChunks(created.id, `${title}\n${content}`, {
      sourceType: (sourceType === 'faq' || sourceType === 'table' ? sourceType : 'text'),
      title,
      category,
    })

    await recordAtendimentoAudit({
      actorType: 'staff',
      actorId: dbUser?.id,
      actorName: dbUser?.nome || 'Colaborador',
      action: 'kb_item_created',
      entityType: 'kb_item',
      entityId: created.id,
      summary: `Conhecimento adicionado: "${title}" (${indexed.chunkCount} chunks, ${indexed.embeddingStatus})`,
    })

    return NextResponse.json(
      {
        item: {
          ...created,
          chunk_count: indexed.chunkCount,
          embedding_status: indexed.embeddingStatus,
        },
      },
      { status: 201 }
    )
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao salvar item na base' }, { status: 500 })
  }
}

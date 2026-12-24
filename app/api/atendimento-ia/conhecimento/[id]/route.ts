import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { recordAtendimentoAudit } from '@/lib/server/atendimento-ia/configStore'
import { indexKnowledgeItemChunks } from '@/lib/server/atendimento-ia/knowledgeService'

export const dynamic = 'force-dynamic'

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { id } = await context.params
  const supabase = getAdminClient()

  try {
    const body = await request.json()
    const updates: Record<string, any> = {
      updated_by: dbUser?.nome || 'Colaborador',
    }
    if (body.title !== undefined) updates.title = String(body.title).trim()
    if (body.category !== undefined) updates.category = String(body.category).trim()
    if (body.content !== undefined) updates.content = String(body.content).trim()
    if (body.structured_data !== undefined) updates.structured_data = body.structured_data
    if (body.tags !== undefined) updates.tags = body.tags
    if (body.active !== undefined) updates.active = Boolean(body.active)
    if (body.priority !== undefined) updates.priority = Number(body.priority || 0)

    const { data: updated, error } = await supabase
      .from('atendimento_ia_kb_items')
      .update(updates)
      .eq('id', id)
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    let indexed = { chunkCount: updated.chunk_count, embeddingStatus: updated.embedding_status }
    if (body.content !== undefined || body.title !== undefined || body.source_type !== undefined || body.reindex) {
      indexed = await indexKnowledgeItemChunks(id, `${updated.title}\n${updated.content}`, {
        sourceType:
          updated.source_type === 'faq' || updated.source_type === 'table'
            ? updated.source_type
            : 'text',
        title: updated.title,
        category: updated.category,
      })
    }

    await recordAtendimentoAudit({
      actorType: 'staff',
      actorId: dbUser?.id,
      actorName: dbUser?.nome || 'Colaborador',
      action: 'kb_item_updated',
      entityType: 'kb_item',
      entityId: id,
      summary: `Conhecimento atualizado: "${updated.title}"`,
    })

    return NextResponse.json({
      item: {
        ...updated,
        chunk_count: indexed.chunkCount,
        embedding_status: indexed.embeddingStatus,
      },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao atualizar conhecimento' }, { status: 500 })
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { id } = await context.params
  const supabase = getAdminClient()

  const { error } = await supabase.from('atendimento_ia_kb_items').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })

  await recordAtendimentoAudit({
    actorType: 'staff',
    actorId: dbUser?.id,
    actorName: dbUser?.nome || 'Colaborador',
    action: 'kb_item_deleted',
    entityType: 'kb_item',
    entityId: id,
    summary: `Item removido da Base de Conhecimento`,
  })

  return NextResponse.json({ ok: true })
}

import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { recordAtendimentoAudit } from '@/lib/server/atendimento-ia/configStore'

export const dynamic = 'force-dynamic'

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { id } = await context.params
  const supabase = getAdminClient()

  try {
    const [{ data: conversation, error }, { data: messages }, { data: lead }, { data: visits }] =
      await Promise.all([
        supabase
          .from('atendimento_ia_conversations')
          .select(
            '*, contact:atendimento_ia_contacts(*), department:atendimento_ia_departments(id, slug, name, color)'
          )
          .eq('id', id)
          .maybeSingle(),
        supabase
          .from('atendimento_ia_messages')
          .select('*')
          .eq('conversation_id', id)
          .order('created_at', { ascending: true })
          .limit(300),
        supabase
          .from('atendimento_ia_leads')
          .select('*')
          .eq('conversation_id', id)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('atendimento_ia_visits')
          .select('*')
          .eq('conversation_id', id)
          .order('scheduled_date', { ascending: false }),
      ])

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    if (!conversation) return NextResponse.json({ error: 'Conversa não encontrada' }, { status: 404 })

    // Zera contagem de não lidas ao abrir a conversa
    if (Number(conversation.unread_count || 0) > 0) {
      await supabase
        .from('atendimento_ia_conversations')
        .update({ unread_count: 0 })
        .eq('id', id)
    }

    // Se houver vínculo com responsável existente no Impacto Edu, retorna apenas resumo seguro (nome e turma dos alunos, sem notas/boletos)
    let linkedFamilySummary: {
      responsavelNome: string
      alunos: Array<{ id: string; nome: string; turma: string; status: string }>
    } | null = null

    if (conversation.contact?.responsavel_id) {
      const { data: resp } = await supabase
        .from('responsaveis')
        .select('nome')
        .eq('id', conversation.contact.responsavel_id)
        .maybeSingle()

      const alunoIds: string[] = Array.isArray(conversation.contact.aluno_ids)
        ? conversation.contact.aluno_ids
        : []
      let alunosList: any[] = []
      if (alunoIds.length > 0) {
        const { data: alRows } = await supabase
          .from('alunos')
          .select('id, nome, turma, status')
          .in('id', alunoIds)
        alunosList = alRows || []
      }
      if (resp) {
        linkedFamilySummary = {
          responsavelNome: resp.nome || '',
          alunos: alunosList.map((a) => ({
            id: a.id,
            nome: a.nome || '',
            turma: a.turma || '',
            status: a.status || 'ativo',
          })),
        }
      }
    }

    return NextResponse.json({
      conversation: { ...conversation, unread_count: 0 },
      messages: messages || [],
      lead: lead || null,
      visits: visits || [],
      linkedFamilySummary,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao carregar conversa' }, { status: 500 })
  }
}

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
    const updates: Record<string, any> = {}

    if (body.ai_status) {
      updates.ai_status = body.ai_status
      if (body.ai_status === 'active') {
        updates.ai_paused_until = null
        updates.ai_paused_reason = null
      } else {
        updates.ai_paused_reason =
          body.ai_paused_reason || `Pausada manualmente por ${dbUser?.nome || 'colaborador'}`
        updates.pending_ai_until = null
      }
    }
    if (body.status) updates.status = body.status
    if (body.department_id !== undefined) updates.department_id = body.department_id || null
    if (body.assigned_user_id !== undefined) updates.assigned_user_id = body.assigned_user_id || null
    if (body.assigned_user_name !== undefined) updates.assigned_user_name = body.assigned_user_name || ''
    if (body.lead_stage !== undefined) updates.lead_stage = body.lead_stage

    const { data: updated, error } = await supabase
      .from('atendimento_ia_conversations')
      .update(updates)
      .eq('id', id)
      .select('*, contact:atendimento_ia_contacts(*), department:atendimento_ia_departments(*)')
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    // Atualizações opcionais no contato (nome, tags, notas, opt-out LGPD)
    if (updated?.contact_id && (body.contact_display_name !== undefined || body.contact_tags !== undefined || body.contact_notes !== undefined || body.lgpd_opt_out !== undefined)) {
      const cUpdates: Record<string, any> = {}
      if (body.contact_display_name !== undefined) cUpdates.display_name = body.contact_display_name
      if (body.contact_tags !== undefined) cUpdates.tags = body.contact_tags
      if (body.contact_notes !== undefined) cUpdates.notes = body.contact_notes
      if (body.lgpd_opt_out !== undefined) {
        cUpdates.lgpd_opt_out = Boolean(body.lgpd_opt_out)
        cUpdates.lgpd_opt_out_at = body.lgpd_opt_out ? new Date().toISOString() : null
      }
      await supabase.from('atendimento_ia_contacts').update(cUpdates).eq('id', updated.contact_id)
    }

    // Registra mensagem de sistema na timeline em caso de transferência ou takeover
    if (body.transfer_note || body.ai_status === 'paused_human' || body.ai_status === 'active') {
      const sysMsg = body.transfer_note
        ? `Transferido por ${dbUser?.nome || 'Colaborador'}: ${body.transfer_note}`
        : body.ai_status === 'paused_human'
          ? `${dbUser?.nome || 'Colaborador'} assumiu o atendimento manualmente (IA pausada).`
          : `${dbUser?.nome || 'Colaborador'} reativou o atendimento automático da IA.`

      await supabase.from('atendimento_ia_messages').insert({
        conversation_id: id,
        direction: 'internal',
        sender_type: 'system',
        sender_user_id: dbUser?.id || null,
        sender_name: dbUser?.nome || 'Sistema',
        message_type: 'note',
        content: sysMsg,
        delivery_status: 'received',
        processed_by_ai: true,
      })
    }

    await recordAtendimentoAudit({
      actorType: 'staff',
      actorId: dbUser?.id,
      actorName: dbUser?.nome || 'Colaborador',
      action: body.department_id ? 'conversation_transferred' : 'conversation_updated',
      entityType: 'conversation',
      entityId: id,
      conversationId: id,
      phoneE164: updated?.phone_e164,
      summary: `Conversa atualizada (${Object.keys(updates).join(', ')})`,
      payload: updates,
    })

    return NextResponse.json({ conversation: updated })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao atualizar conversa' }, { status: 500 })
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

  try {
    const { data: existing } = await supabase
      .from('atendimento_ia_conversations')
      .select('id, phone_e164, channel')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return NextResponse.json({ error: 'Conversa não encontrada' }, { status: 404 })
    }

    const { error } = await supabase.from('atendimento_ia_conversations').delete().eq('id', id)
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    await recordAtendimentoAudit({
      actorType: 'staff',
      actorId: dbUser?.id,
      actorName: dbUser?.nome || 'Colaborador',
      action: 'conversation_deleted',
      entityType: 'conversation',
      entityId: id,
      phoneE164: existing.phone_e164,
      summary: `Conversa excluída (${existing.channel}) por ${dbUser?.nome || 'Colaborador'}`,
    })

    return NextResponse.json({ ok: true, deletedId: id })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao excluir conversa' }, { status: 500 })
  }
}

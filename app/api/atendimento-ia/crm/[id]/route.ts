import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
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

  try {
    const body = await request.json()
    const allowedFields = [
      'responsavel_nome',
      'telefone',
      'email',
      'aluno_nome',
      'aluno_idade',
      'serie_interesse',
      'segmento_interesse',
      'turno_interesse',
      'ano_letivo',
      'unidade',
      'stage',
      'temperature',
      'score_ia',
      'valor_potencial_mensal',
      'origem',
      'assigned_user_id',
      'assigned_user_name',
      'next_followup_at',
      'lost_reason',
      'notas',
      'matricula_protocolo',
    ]

    const updates: Record<string, any> = {}
    for (const k of allowedFields) {
      if (body[k] !== undefined) updates[k] = body[k]
    }

    const { data: lead, error } = await supabase
      .from('atendimento_ia_leads')
      .update(updates)
      .eq('id', id)
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    if (updates.stage && lead?.conversation_id) {
      await supabase
        .from('atendimento_ia_conversations')
        .update({ lead_stage: updates.stage })
        .eq('id', lead.conversation_id)
    }

    await recordAtendimentoAudit({
      actorType: 'staff',
      actorId: dbUser?.id,
      actorName: dbUser?.nome || 'Colaborador',
      action: 'lead_updated',
      entityType: 'lead',
      entityId: id,
      conversationId: lead?.conversation_id,
      phoneE164: lead?.telefone,
      summary: `Lead atualizado (${updates.stage ? `estágio: ${updates.stage}` : 'dados editados'})`,
    })

    return NextResponse.json({ lead })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao atualizar lead' }, { status: 500 })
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

  const { error } = await supabase.from('atendimento_ia_leads').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })

  await recordAtendimentoAudit({
    actorType: 'staff',
    actorId: dbUser?.id,
    actorName: dbUser?.nome || 'Colaborador',
    action: 'lead_deleted',
    entityType: 'lead',
    entityId: id,
    summary: `Lead removido do CRM`,
  })

  return NextResponse.json({ ok: true })
}

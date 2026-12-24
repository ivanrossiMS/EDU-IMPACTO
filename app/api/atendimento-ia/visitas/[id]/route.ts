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
    const allowed = [
      'responsavel_nome',
      'telefone',
      'email',
      'aluno_nome',
      'serie_interesse',
      'unidade',
      'scheduled_date',
      'scheduled_time',
      'host_user_id',
      'host_name',
      'status',
      'notes',
    ]
    const updates: Record<string, any> = {}
    for (const k of allowed) {
      if (body[k] !== undefined) updates[k] = body[k]
    }

    const { data: visit, error } = await supabase
      .from('atendimento_ia_visits')
      .update(updates)
      .eq('id', id)
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    if (updates.status === 'realizada') {
      if (visit?.lead_id) {
        await supabase
          .from('atendimento_ia_leads')
          .update({ stage: 'visita_realizada' })
          .eq('id', visit.lead_id)
      } else if (visit?.conversation_id) {
        await supabase
          .from('atendimento_ia_leads')
          .update({ stage: 'visita_realizada' })
          .eq('conversation_id', visit.conversation_id)
      }
      if (visit?.conversation_id) {
        await supabase
          .from('atendimento_ia_conversations')
          .update({ lead_stage: 'visita_realizada' })
          .eq('id', visit.conversation_id)
      }
    } else if (updates.status === 'confirmada' || updates.status === 'agendada') {
      if (visit?.lead_id) {
        await supabase
          .from('atendimento_ia_leads')
          .update({ stage: 'visita_agendada', temperature: 'quente' })
          .eq('id', visit.lead_id)
          .in('stage', ['novo_lead', 'qualificado_ia', 'proposta_enviada'])
      }
      if (visit?.conversation_id) {
        await supabase
          .from('atendimento_ia_conversations')
          .update({ lead_stage: 'visita_agendada' })
          .eq('id', visit.conversation_id)
          .in('lead_stage', ['novo_lead', 'qualificado_ia', 'proposta_enviada'])
      }
    }

    await recordAtendimentoAudit({
      actorType: 'staff',
      actorId: dbUser?.id,
      actorName: dbUser?.nome || 'Colaborador',
      action: 'visit_updated',
      entityType: 'visit',
      entityId: id,
      summary: `Visita atualizada (${updates.status || 'reagendamento'})`,
    })

    return NextResponse.json({ visit })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao atualizar visita' }, { status: 500 })
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { id } = await context.params
  const supabase = getAdminClient()
  const { error } = await supabase.from('atendimento_ia_visits').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}

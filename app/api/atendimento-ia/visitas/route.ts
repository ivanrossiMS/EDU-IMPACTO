import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  getAtendimentoAIConfig,
  isSchemaMissingError,
  recordAtendimentoAudit,
} from '@/lib/server/atendimento-ia/configStore'
import { normalizePhoneE164 } from '@/lib/server/atendimento-ia/whatsappCloud'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { searchParams } = new URL(request.url)
  const availabilityDate = searchParams.get('availability')
  const status = searchParams.get('status')

  const supabase = getAdminClient()
  const cfg = await getAtendimentoAIConfig()

  try {
    if (availabilityDate) {
      const { data: dayVisits, error } = await supabase
        .from('atendimento_ia_visits')
        .select('scheduled_time')
        .eq('scheduled_date', availabilityDate)
        .in('status', ['agendada', 'confirmada'])

      if (error && isSchemaMissingError(error)) {
        return NextResponse.json({ migrationRequired: true, slots: [] })
      }

      const counts: Record<string, number> = {}
      for (const v of dayVisits || []) {
        counts[v.scheduled_time] = (counts[v.scheduled_time] || 0) + 1
      }
      const slots = (cfg.visitSlots || []).map((slot) => ({
        time: slot,
        booked: counts[slot] || 0,
        capacity: cfg.maxVisitsPerSlot || 2,
        available: (counts[slot] || 0) < (cfg.maxVisitsPerSlot || 2),
      }))
      return NextResponse.json({ date: availabilityDate, slots })
    }

    let query = supabase
      .from('atendimento_ia_visits')
      .select('*')
      .order('scheduled_date', { ascending: true })
      .order('scheduled_time', { ascending: true })
      .limit(200)

    if (status && status !== 'todos') {
      query = query.eq('status', status)
    }

    const { data, error } = await query
    if (error) {
      if (isSchemaMissingError(error)) {
        return NextResponse.json({ migrationRequired: true, visits: [], configSlots: cfg.visitSlots })
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({
      migrationRequired: false,
      visits: data || [],
      configSlots: cfg.visitSlots,
      maxVisitsPerSlot: cfg.maxVisitsPerSlot,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao carregar visitas' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const supabase = getAdminClient()
  try {
    const body = await request.json()
    if (!body.responsavel_nome || !body.scheduled_date || !body.scheduled_time) {
      return NextResponse.json(
        { error: 'Informe nome do responsável, data e horário da visita.' },
        { status: 400 }
      )
    }

    const phone = normalizePhoneE164(body.telefone || '')
    const { data: visit, error } = await supabase
      .from('atendimento_ia_visits')
      .insert({
        lead_id: body.lead_id || null,
        conversation_id: body.conversation_id || null,
        contact_id: body.contact_id || null,
        responsavel_nome: String(body.responsavel_nome).trim(),
        telefone: phone,
        email: String(body.email || '').trim(),
        aluno_nome: String(body.aluno_nome || '').trim(),
        serie_interesse: String(body.serie_interesse || '').trim(),
        unidade: String(body.unidade || 'Unidade Centro').trim(),
        scheduled_date: body.scheduled_date,
        scheduled_time: body.scheduled_time,
        duration_minutes: Number(body.duration_minutes || 45),
        host_user_id: body.host_user_id || dbUser?.id || null,
        host_name: body.host_name || dbUser?.nome || '',
        status: body.status || 'agendada',
        notes: String(body.notes || '').trim(),
        created_by_ai: false,
      })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    if (visit.lead_id) {
      await supabase
        .from('atendimento_ia_leads')
        .update({ stage: 'visita_agendada', temperature: 'quente' })
        .eq('id', visit.lead_id)
    }
    if (visit.conversation_id) {
      await supabase
        .from('atendimento_ia_conversations')
        .update({ lead_stage: 'visita_agendada' })
        .eq('id', visit.conversation_id)
    }

    await recordAtendimentoAudit({
      actorType: 'staff',
      actorId: dbUser?.id,
      actorName: dbUser?.nome || 'Colaborador',
      action: 'visit_scheduled',
      entityType: 'visit',
      entityId: visit.id,
      conversationId: visit.conversation_id,
      phoneE164: phone,
      summary: `Visita agendada para ${visit.responsavel_nome} em ${visit.scheduled_date} às ${visit.scheduled_time}`,
    })

    return NextResponse.json({ visit }, { status: 201 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao agendar visita' }, { status: 500 })
  }
}

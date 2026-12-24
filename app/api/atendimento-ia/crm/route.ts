import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { isSchemaMissingError, recordAtendimentoAudit } from '@/lib/server/atendimento-ia/configStore'
import { normalizePhoneE164 } from '@/lib/server/atendimento-ia/whatsappCloud'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { searchParams } = new URL(request.url)
  const stage = searchParams.get('stage') || ''
  const q = (searchParams.get('q') || '').trim().toLowerCase()

  const supabase = getAdminClient()
  try {
    let query = supabase
      .from('atendimento_ia_leads')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(300)

    if (stage && stage !== 'todos') {
      query = query.eq('stage', stage)
    }

    const { data, error } = await query
    if (error) {
      if (isSchemaMissingError(error)) {
        return NextResponse.json({ migrationRequired: true, leads: [] })
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    const filtered = (data || []).filter((l: any) => {
      if (!q) return true
      const hay = `${l.responsavel_nome || ''} ${l.aluno_nome || ''} ${l.telefone || ''} ${l.serie_interesse || ''} ${l.email || ''} ${l.origem || ''}`.toLowerCase()
      return hay.includes(q)
    })

    // Enriquece leads com visitas agendadas e resumo da conversa vinculada
    const leadIds = filtered.map((l: any) => l.id).filter(Boolean)
    const convIds = Array.from(new Set(filtered.map((l: any) => l.conversation_id).filter(Boolean)))
    const phones = Array.from(new Set(filtered.map((l: any) => l.telefone).filter(Boolean)))

    let allVisits: any[] = []
    let allConvs: any[] = []

    if (filtered.length > 0) {
      const orVisitParts: string[] = []
      if (leadIds.length > 0) orVisitParts.push(`lead_id.in.(${leadIds.join(',')})`)
      if (convIds.length > 0) orVisitParts.push(`conversation_id.in.(${convIds.join(',')})`)
      if (phones.length > 0) {
        const safePhones = phones.map((p) => `"${String(p).replace(/"/g, '')}"`).join(',')
        orVisitParts.push(`telefone.in.(${safePhones})`)
      }

      const [visitsRes, convsRes] = await Promise.all([
        orVisitParts.length > 0
          ? supabase
              .from('atendimento_ia_visits')
              .select('*')
              .or(orVisitParts.join(','))
              .order('scheduled_date', { ascending: false })
              .order('scheduled_time', { ascending: false })
          : Promise.resolve({ data: [] as any[] }),
        convIds.length > 0
          ? supabase
              .from('atendimento_ia_conversations')
              .select('id, channel, status, ai_status, last_message_at, last_message_preview, memoria_resumo, phone_e164')
              .in('id', convIds)
          : Promise.resolve({ data: [] as any[] }),
      ])
      allVisits = visitsRes.data || []
      allConvs = convsRes.data || []
    }

    const convById = new Map<string, any>(allConvs.map((c) => [c.id, c]))
    const enriched = filtered.map((lead: any) => {
      const leadVisits = allVisits.filter(
        (v) =>
          (v.lead_id && v.lead_id === lead.id) ||
          (lead.conversation_id && v.conversation_id && v.conversation_id === lead.conversation_id) ||
          (lead.telefone && v.telefone && v.telefone === lead.telefone)
      )
      return {
        ...lead,
        visits: leadVisits,
        conversation: lead.conversation_id ? convById.get(lead.conversation_id) || null : null,
      }
    })

    return NextResponse.json({ migrationRequired: false, leads: enriched })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao carregar CRM' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const supabase = getAdminClient()
  try {
    const body = await request.json()
    const phone = normalizePhoneE164(body.telefone || '')

    let resolvedContactId: string | null = body.contact_id || null
    let resolvedConversationId: string | null = body.conversation_id || null

    // Auto-vincula contato e conversa existentes pelo telefone se não informados
    if (phone && (!resolvedContactId || !resolvedConversationId)) {
      if (!resolvedContactId) {
        const { data: contactRow } = await supabase
          .from('atendimento_ia_contacts')
          .select('id')
          .eq('phone_e164', phone)
          .maybeSingle()
        if (contactRow?.id) resolvedContactId = contactRow.id
      }
      if (!resolvedConversationId) {
        const { data: convRow } = await supabase
          .from('atendimento_ia_conversations')
          .select('id')
          .eq('phone_e164', phone)
          .neq('status', 'archived')
          .order('last_message_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (convRow?.id) resolvedConversationId = convRow.id
      }
    }

    const payload = {
      contact_id: resolvedContactId,
      conversation_id: resolvedConversationId,
      responsavel_nome: String(body.responsavel_nome || '').trim(),
      telefone: phone,
      email: String(body.email || '').trim(),
      aluno_nome: String(body.aluno_nome || '').trim(),
      aluno_idade: String(body.aluno_idade || '').trim(),
      serie_interesse: String(body.serie_interesse || '').trim(),
      segmento_interesse: String(body.segmento_interesse || '').trim(),
      turno_interesse: String(body.turno_interesse || '').trim(),
      ano_letivo: String(body.ano_letivo || '2027').trim(),
      unidade: String(body.unidade || 'Unidade Centro').trim(),
      stage: body.stage || 'novo_lead',
      temperature: body.temperature || 'morno',
      score_ia: Math.min(100, Math.max(0, Number(body.score_ia ?? 60))),
      valor_potencial_mensal: Number(body.valor_potencial_mensal || 0),
      origem: String(body.origem || 'Cadastro Manual CRM').trim(),
      assigned_user_id: body.assigned_user_id || dbUser?.id || null,
      assigned_user_name: body.assigned_user_name || dbUser?.nome || '',
      next_followup_at: body.next_followup_at || null,
      notas: String(body.notas || '').trim(),
    }

    if (!payload.responsavel_nome && !payload.telefone) {
      return NextResponse.json({ error: 'Informe nome do responsável ou telefone.' }, { status: 400 })
    }

    const { data, error } = await supabase
      .from('atendimento_ia_leads')
      .insert(payload)
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    // Sincroniza estágio na conversa vinculada e amarra visitas órfãs desse telefone/conversa
    if (resolvedConversationId) {
      await supabase
        .from('atendimento_ia_conversations')
        .update({ lead_stage: data.stage })
        .eq('id', resolvedConversationId)
      await supabase
        .from('atendimento_ia_visits')
        .update({ lead_id: data.id })
        .eq('conversation_id', resolvedConversationId)
        .is('lead_id', null)
    } else if (phone) {
      await supabase
        .from('atendimento_ia_visits')
        .update({ lead_id: data.id })
        .eq('telefone', phone)
        .is('lead_id', null)
    }

    await recordAtendimentoAudit({
      actorType: 'staff',
      actorId: dbUser?.id,
      actorName: dbUser?.nome || 'Colaborador',
      action: 'lead_created',
      entityType: 'lead',
      entityId: data.id,
      conversationId: data.conversation_id,
      phoneE164: data.telefone,
      summary: `Lead criado no CRM: ${data.responsavel_nome || data.telefone}`,
    })

    return NextResponse.json({ lead: data }, { status: 201 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao salvar lead' }, { status: 500 })
  }
}

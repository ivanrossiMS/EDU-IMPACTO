import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { isSchemaMissingError, recordAtendimentoAudit } from '@/lib/server/atendimento-ia/configStore'
import { runAtendimentoFollowupsAndReminders } from '@/lib/server/atendimento-ia/followupEngine'
import { normalizePhoneE164 } from '@/lib/server/atendimento-ia/whatsappCloud'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')
  const supabase = getAdminClient()

  try {
    if (type === 'followups') {
      const { data, error } = await supabase
        .from('atendimento_ia_followup_rules')
        .select('*')
        .order('created_at', { ascending: true })
      if (error) {
        if (isSchemaMissingError(error)) return NextResponse.json({ migrationRequired: true, rules: [] })
        return NextResponse.json({ error: error.message }, { status: 400 })
      }
      return NextResponse.json({ migrationRequired: false, rules: data || [] })
    }

    const { data, error } = await supabase
      .from('atendimento_ia_campaigns')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) {
      if (isSchemaMissingError(error)) return NextResponse.json({ migrationRequired: true, campaigns: [] })
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ migrationRequired: false, campaigns: data || [] })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao carregar campanhas' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const supabase = getAdminClient()
  try {
    const body = await request.json()

    if (body.action === 'run_followups') {
      const res = await runAtendimentoFollowupsAndReminders({ dryRun: Boolean(body.dryRun) })
      return NextResponse.json(res)
    }

    if (body.action === 'save_followup_rule') {
      const payload = {
        name: String(body.name || '').trim(),
        trigger_event: body.trigger_event || 'proposta_sem_resposta',
        delay_hours: Number(body.delay_hours || 24),
        channel_mode: body.channel_mode || 'auto_window_or_template',
        template_name: String(body.template_name || '').trim(),
        message_template: String(body.message_template || '').trim(),
        max_attempts: Number(body.max_attempts || 2),
        active: Boolean(body.active),
      }
      if (!payload.name) return NextResponse.json({ error: 'Informe o nome da regra.' }, { status: 400 })

      if (body.id) {
        const { data, error } = await supabase
          .from('atendimento_ia_followup_rules')
          .update(payload)
          .eq('id', body.id)
          .select()
          .single()
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
        return NextResponse.json({ rule: data })
      } else {
        const { data, error } = await supabase
          .from('atendimento_ia_followup_rules')
          .insert(payload)
          .select()
          .single()
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
        return NextResponse.json({ rule: data }, { status: 201 })
      }
    }

    // Criação de Campanha de Matrículas
    const name = String(body.name || '').trim()
    const templateName = String(body.template_name || '').trim()
    if (!name || !templateName) {
      return NextResponse.json(
        { error: 'Informe o nome da campanha e o nome do Template aprovado na Meta.' },
        { status: 400 }
      )
    }

    const filter = body.target_filter || {}
    // Seleciona leads elegíveis conforme filtro e bloqueia contatos com opt-out LGPD
    let leadsQuery = supabase.from('atendimento_ia_leads').select('*, contact:atendimento_ia_contacts(lgpd_opt_out)')
    if (Array.isArray(filter.stages) && filter.stages.length > 0) {
      leadsQuery = leadsQuery.in('stage', filter.stages)
    }
    if (Array.isArray(filter.temperatures) && filter.temperatures.length > 0) {
      leadsQuery = leadsQuery.in('temperature', filter.temperatures)
    }
    if (filter.segmento) {
      leadsQuery = leadsQuery.ilike('segmento_interesse', `%${filter.segmento}%`)
    }

    const { data: matchedLeads } = await leadsQuery.limit(500)
    const uniqueRecipients = new Map<string, any>()
    for (const l of matchedLeads || []) {
      const phone = normalizePhoneE164(l.telefone || '')
      if (!phone || (l as any).contact?.lgpd_opt_out) continue
      if (!uniqueRecipients.has(phone)) {
        uniqueRecipients.set(phone, {
          contact_id: l.contact_id || null,
          lead_id: l.id,
          phone_e164: phone,
          recipient_name: l.responsavel_nome || 'Família',
          variables: [l.responsavel_nome || 'Família', l.serie_interesse || '2027'],
          status: 'pending',
        })
      }
    }

    const { data: campaign, error: campErr } = await supabase
      .from('atendimento_ia_campaigns')
      .insert({
        name,
        description: String(body.description || '').trim(),
        template_name: templateName,
        template_language: String(body.template_language || 'pt_BR'),
        template_body_preview: String(body.template_body_preview || '').trim(),
        template_variables: Array.isArray(body.template_variables) ? body.template_variables : [],
        target_filter: filter,
        media_url: body.media_url || null,
        status: 'rascunho',
        scheduled_at: body.scheduled_at || null,
        total_recipients: uniqueRecipients.size,
        created_by: dbUser?.nome || 'Colaborador',
      })
      .select()
      .single()

    if (campErr) return NextResponse.json({ error: campErr.message }, { status: 400 })

    if (uniqueRecipients.size > 0) {
      const rows = Array.from(uniqueRecipients.values()).map((r) => ({
        ...r,
        campaign_id: campaign.id,
      }))
      await supabase.from('atendimento_ia_campaign_recipients').insert(rows)
    }

    await recordAtendimentoAudit({
      actorType: 'staff',
      actorId: dbUser?.id,
      actorName: dbUser?.nome || 'Colaborador',
      action: 'campaign_created',
      entityType: 'campaign',
      entityId: campaign.id,
      summary: `Campanha "${name}" criada com ${uniqueRecipients.size} destinatário(s)`,
    })

    return NextResponse.json({ campaign }, { status: 201 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao criar campanha' }, { status: 500 })
  }
}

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
      const hay = `${l.responsavel_nome || ''} ${l.aluno_nome || ''} ${l.telefone || ''} ${l.serie_interesse || ''} ${l.email || ''}`.toLowerCase()
      return hay.includes(q)
    })

    return NextResponse.json({ migrationRequired: false, leads: filtered })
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

    const payload = {
      contact_id: body.contact_id || null,
      conversation_id: body.conversation_id || null,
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

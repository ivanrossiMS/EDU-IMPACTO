import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  checkAtendimentoSchemaHealth,
  getAtendimentoAIConfig,
  isSchemaMissingError,
  recordAtendimentoAudit,
} from '@/lib/server/atendimento-ia/configStore'
import { lookupFamilyByPhone } from '@/lib/server/atendimento-ia/impactoDataBridge'
import { normalizePhoneE164 } from '@/lib/server/atendimento-ia/whatsappCloud'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { searchParams } = new URL(request.url)
  const status = searchParams.get('status') || ''
  const aiStatus = searchParams.get('ai_status') || ''
  const departmentId = searchParams.get('department_id') || ''
  const q = (searchParams.get('q') || '').trim().toLowerCase()
  const channel = searchParams.get('channel') || 'whatsapp'

  const supabase = getAdminClient()

  try {
    let query = supabase
      .from('atendimento_ia_conversations')
      .select(
        '*, contact:atendimento_ia_contacts(*), department:atendimento_ia_departments(id, slug, name, color)'
      )
      .eq('channel', channel)
      .order('last_message_at', { ascending: false })
      .limit(120)

    if (status && status !== 'todos') {
      query = query.eq('status', status)
    } else {
      query = query.neq('status', 'archived')
    }
    if (aiStatus && aiStatus !== 'todos') {
      query = query.eq('ai_status', aiStatus)
    }
    if (departmentId && departmentId !== 'todos') {
      query = query.eq('department_id', departmentId)
    }

    const [{ data: conversations, error }, { data: departments }] = await Promise.all([
      query,
      supabase.from('atendimento_ia_departments').select('*').eq('active', true).order('ordem'),
    ])

    if (error) {
      if (isSchemaMissingError(error)) {
        const health = await checkAtendimentoSchemaHealth()
        return NextResponse.json({
          migrationRequired: true,
          missingTables: health.missingTables,
          conversations: [],
          departments: [],
        })
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    const filtered = (conversations || []).filter((c: any) => {
      if (!q) return true
      const hay = `${c.phone_e164 || ''} ${c.contact?.display_name || ''} ${c.contact?.push_name || ''} ${c.last_message_preview || ''}`.toLowerCase()
      return hay.includes(q)
    })

    return NextResponse.json({
      migrationRequired: false,
      conversations: filtered,
      departments: departments || [],
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao listar conversas' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json()
    const phone = normalizePhoneE164(body.phone || '')
    const displayName = String(body.display_name || '').trim()
    const departmentId = body.department_id || null

    if (!phone || phone.length < 10) {
      return NextResponse.json({ error: 'Informe um número de WhatsApp válido com DDD.' }, { status: 400 })
    }

    const supabase = getAdminClient()
    const cfg = await getAtendimentoAIConfig()

    let { data: contact } = await supabase
      .from('atendimento_ia_contacts')
      .select('*')
      .eq('phone_e164', phone)
      .maybeSingle()

    if (!contact) {
      const familyLink = await lookupFamilyByPhone(phone)
      const { data: created, error: cErr } = await supabase
        .from('atendimento_ia_contacts')
        .insert({
          phone_e164: phone,
          whatsapp_wa_id: phone,
          display_name: displayName || familyLink.responsavelNome || phone,
          responsavel_id: familyLink.responsavelId,
          aluno_ids: familyLink.alunoIds,
          is_existing_family: familyLink.isExistingFamily,
        })
        .select()
        .single()
      if (cErr) {
        if (isSchemaMissingError(cErr)) {
          return NextResponse.json({ migrationRequired: true, error: 'Migração SQL do Atendimento IA ainda não aplicada.' }, { status: 412 })
        }
        return NextResponse.json({ error: cErr.message }, { status: 400 })
      }
      contact = created
    }

    const { data: existingConv } = await supabase
      .from('atendimento_ia_conversations')
      .select('*, contact:atendimento_ia_contacts(*)')
      .eq('contact_id', contact.id)
      .eq('channel', 'whatsapp')
      .neq('status', 'archived')
      .limit(1)
      .maybeSingle()

    if (existingConv) {
      return NextResponse.json({ conversation: existingConv, reused: true })
    }

    const { data: conv, error: convErr } = await supabase
      .from('atendimento_ia_conversations')
      .insert({
        contact_id: contact.id,
        phone_e164: phone,
        channel: 'whatsapp',
        status: 'open',
        ai_status: cfg.aiEnabled ? 'active' : 'disabled',
        department_id: departmentId,
        assigned_user_id: dbUser?.id || null,
        assigned_user_name: dbUser?.nome || '',
      })
      .select('*, contact:atendimento_ia_contacts(*)')
      .single()

    if (convErr) return NextResponse.json({ error: convErr.message }, { status: 400 })

    await recordAtendimentoAudit({
      actorType: 'staff',
      actorId: dbUser?.id,
      actorName: dbUser?.nome || 'Colaborador',
      action: 'conversation_created',
      entityType: 'conversation',
      entityId: conv.id,
      conversationId: conv.id,
      phoneE164: phone,
      summary: `Conversa iniciada manualmente com ${contact.display_name}`,
    })

    return NextResponse.json({ conversation: conv }, { status: 201 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao criar conversa' }, { status: 500 })
  }
}

import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { processConversationAiTurn } from '@/lib/server/atendimento-ia/aiEngine'
import { lookupFamilyByPhone } from '@/lib/server/atendimento-ia/impactoDataBridge'
import {
  getAtendimentoAIConfig,
  getAtendimentoSecrets,
  isSchemaMissingError,
  resolveActiveAiProvider,
} from '@/lib/server/atendimento-ia/configStore'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function getOrCreateSimulatorSession(userId: string, userName: string, reset = false) {
  const supabase = getAdminClient()
  const simPhone = `SIM_${String(userId || 'STAFF').slice(0, 18)}`

  let { data: contact } = await supabase
    .from('atendimento_ia_contacts')
    .select('*')
    .eq('phone_e164', simPhone)
    .maybeSingle()

  if (!contact) {
    const { data: created, error } = await supabase
      .from('atendimento_ia_contacts')
      .insert({
        phone_e164: simPhone,
        display_name: `Família Teste (${userName})`,
        is_existing_family: false,
      })
      .select()
      .single()
    if (error) throw error
    contact = created
  }

  if (reset) {
    await Promise.all([
      supabase
        .from('atendimento_ia_visits')
        .delete()
        .eq('contact_id', contact.id),
      supabase
        .from('atendimento_ia_leads')
        .delete()
        .eq('contact_id', contact.id),
      supabase
        .from('atendimento_ia_conversations')
        .delete()
        .eq('contact_id', contact.id)
        .eq('channel', 'simulator'),
      supabase
        .from('atendimento_ia_contacts')
        .update({
          display_name: `Família Teste (${userName})`,
          notes: '',
          is_existing_family: false,
          responsavel_id: null,
          aluno_ids: [],
        })
        .eq('id', contact.id),
    ])
    contact.display_name = `Família Teste (${userName})`
    contact.is_existing_family = false
    contact.responsavel_id = null
    contact.aluno_ids = []
  }

  let { data: conv } = await supabase
    .from('atendimento_ia_conversations')
    .select('*')
    .eq('contact_id', contact.id)
    .eq('channel', 'simulator')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!conv) {
    const { data: createdConv, error } = await supabase
      .from('atendimento_ia_conversations')
      .insert({
        contact_id: contact.id,
        phone_e164: simPhone,
        channel: 'simulator',
        status: 'open',
        ai_status: 'active',
      })
      .select()
      .single()
    if (error) throw error
    conv = createdConv
  }

  const { data: messages } = await supabase
    .from('atendimento_ia_messages')
    .select('*')
    .eq('conversation_id', conv.id)
    .order('created_at', { ascending: true })

  return { contact, conversation: conv, messages: messages || [] }
}

export async function GET(request: Request) {
  const { dbUser, user, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
    const activeProvider = resolveActiveAiProvider(cfg, secrets)
    const session = await getOrCreateSimulatorSession(dbUser?.id || user?.id || 'staff', dbUser?.nome || 'Staff')

    // Pré-aquecimento não-bloqueante do cache Isaac para emissões rápidas de IRPF no Simulador
    if (cfg.allowIssueIrpf !== false && process.env.ISAAC_API_KEY) {
      const brNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Campo_Grande' }))
      const defaultYr = brNow.getMonth() < 5 ? String(brNow.getFullYear() - 1) : String(brNow.getFullYear())
      void import('@/lib/isaacCache')
        .then(({ getOrFetchYearCache }) => getOrFetchYearCache(defaultYr))
        .catch(() => {})
    }

    return NextResponse.json({
      migrationRequired: false,
      aiConfigured: activeProvider !== 'none',
      activeProvider,
      activeModel:
        activeProvider === 'gemini'
          ? cfg.geminiModel || 'gemini-helium'
          : activeProvider === 'openai'
            ? cfg.openaiModel || 'gpt-4.1-mini'
            : null,
      openaiConfigured: activeProvider !== 'none',
      ...session,
    })
  } catch (err: any) {
    if (isSchemaMissingError(err)) {
      return NextResponse.json({
        migrationRequired: true,
        aiConfigured: false,
        activeProvider: 'none',
        activeModel: null,
        openaiConfigured: false,
        messages: [],
      })
    }
    return NextResponse.json({ error: err?.message || 'Erro no simulador' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { dbUser, user, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const supabase = getAdminClient()
  try {
    const body = await request.json()
    const userId = dbUser?.id || user?.id || 'staff'
    const userName = dbUser?.nome || 'Staff'

    if (body.action === 'reset' || body.action === 'delete_and_new') {
      const session = await getOrCreateSimulatorSession(userId, userName, true)
      return NextResponse.json({ ok: true, ...session })
    }

    if (body.action === 'set_simulated_phone') {
      const session = await getOrCreateSimulatorSession(userId, userName, false)
      const rawPhone = String(body.phone || '').trim()
      if (!rawPhone) {
        await supabase
          .from('atendimento_ia_contacts')
          .update({
            display_name: `Família Teste (${userName})`,
            is_existing_family: false,
            responsavel_id: null,
            aluno_ids: [],
          })
          .eq('id', session.contact.id)
        return NextResponse.json({ ok: true, familyMatch: null })
      }

      const familyMatch = await lookupFamilyByPhone(rawPhone)
      await supabase
        .from('atendimento_ia_contacts')
        .update({
          is_existing_family: familyMatch.isExistingFamily,
          responsavel_id: familyMatch.responsavelId,
          aluno_ids: familyMatch.alunoIds,
          display_name: familyMatch.responsavelNome || `Família Teste (${userName})`,
        })
        .eq('id', session.contact.id)

      return NextResponse.json({ ok: true, familyMatch })
    }

    const incomingMessages: string[] = Array.isArray(body.messages)
      ? body.messages.map((m: any) => String(m || '').trim()).filter(Boolean)
      : body.message
        ? [String(body.message).trim()]
        : []

    if (incomingMessages.length === 0) {
      return NextResponse.json({ error: 'Envie pelo menos uma mensagem para testar.' }, { status: 400 })
    }

    const session = await getOrCreateSimulatorSession(userId, userName, false)

    // Insere todas as mensagens consecutivas como pendentes (simulando agrupamento inteligente!)
    for (const msgText of incomingMessages) {
      await supabase.from('atendimento_ia_messages').insert({
        conversation_id: session.conversation.id,
        direction: 'inbound',
        sender_type: 'family',
        sender_name: 'Família (Simulação)',
        message_type: 'text',
        content: msgText,
        delivery_status: 'received',
        processed_by_ai: false,
      })
    }

    const result = await processConversationAiTurn(session.conversation.id, {
      isSimulator: true,
      forceRun: true,
    })

    const { data: updatedMessages } = await supabase
      .from('atendimento_ia_messages')
      .select('*')
      .eq('conversation_id', session.conversation.id)
      .order('created_at', { ascending: true })

    return NextResponse.json({
      ok: result.ok,
      result,
      messages: updatedMessages || [],
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao executar simulador' }, { status: 500 })
  }
}

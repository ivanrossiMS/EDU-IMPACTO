import { NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import { isAdminStaff, requireStaff, resolveUserRole } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  checkAtendimentoSchemaHealth,
  getMaskedIntegrations,
  recordAtendimentoAudit,
} from '@/lib/server/atendimento-ia/configStore'
import { testOpenAIConnection } from '@/lib/server/atendimento-ia/openaiClient'
import { testGeminiConnection } from '@/lib/server/atendimento-ia/geminiClient'
import {
  checkWhatsAppPhoneDiagnostics,
  normalizePhoneE164,
  requestWhatsAppCoexistenceSync,
} from '@/lib/server/atendimento-ia/whatsappCloud'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { searchParams } = new URL(request.url)
  const includeSql = searchParams.get('includeSql') === 'true'
  const runLiveChecks = searchParams.get('live') === 'true'

  const [schemaHealth, integrations] = await Promise.all([
    checkAtendimentoSchemaHealth(),
    getMaskedIntegrations(),
  ])

  let geminiDiag = null
  let openaiDiag = null
  let whatsappDiag = null
  if (runLiveChecks) {
    ;[geminiDiag, openaiDiag, whatsappDiag] = await Promise.all([
      testGeminiConnection(),
      testOpenAIConnection(),
      checkWhatsAppPhoneDiagnostics(),
    ])
  }

  let migrationSql = ''
  if (includeSql || !schemaHealth.ready) {
    try {
      const sqlPath = path.join(
        process.cwd(),
        'supabase/migrations/20261223000000_create_atendimento_ia_module.sql'
      )
      migrationSql = fs.readFileSync(sqlPath, 'utf8')
    } catch {}
  }

  return NextResponse.json({
    schemaHealth,
    integrations,
    geminiDiag,
    openaiDiag,
    whatsappDiag,
    migrationSql,
  })
}

export async function POST(request: Request) {
  const roleCtx = await resolveUserRole(request)
  if (roleCtx.errorResponse) return roleCtx.errorResponse
  if (!roleCtx.isStaff || !roleCtx.dbUser) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 })
  }

  const supabase = getAdminClient()

  try {
    const body = await request.json()
    const action = body.action

    if (action === 'test_gemini') {
      const res = await testGeminiConnection()
      return NextResponse.json(res)
    }

    if (action === 'test_openai') {
      const res = await testOpenAIConnection()
      return NextResponse.json(res)
    }

    if (action === 'test_whatsapp') {
      const res = await checkWhatsAppPhoneDiagnostics()
      return NextResponse.json(res)
    }

    if (action === 'sync_coexistence_history' || action === 'sync_coexistence_contacts') {
      if (!isAdminStaff(roleCtx)) {
        return NextResponse.json({ error: 'Apenas Direção/Admin pode executar sincronização Coexistence.' }, { status: 403 })
      }
      const syncType = action === 'sync_coexistence_history' ? 'history' : 'smb_app_state_sync'
      const res = await requestWhatsAppCoexistenceSync(syncType)
      await recordAtendimentoAudit({
        actorType: 'staff',
        actorId: roleCtx.dbUser.id,
        actorName: roleCtx.dbUser.nome || 'Admin',
        action: `coexistence_${syncType}`,
        entityType: 'whatsapp',
        summary: `Sincronização Coexistence (${syncType}) solicitada: ${res.ok ? 'Sucesso' : res.error}`,
      })
      return NextResponse.json(res)
    }

    // Ferramentas LGPD: Exportar ou Anonimizar dados de um contato/telefone
    if (action === 'lgpd_export' || action === 'lgpd_anonymize') {
      if (!isAdminStaff(roleCtx)) {
        return NextResponse.json({ error: 'Operação LGPD restrita à Direção/Administração.' }, { status: 403 })
      }
      const phone = normalizePhoneE164(body.phone || '')
      if (!phone) {
        return NextResponse.json({ error: 'Informe o telefone E.164 do titular.' }, { status: 400 })
      }

      const { data: contact } = await supabase
        .from('atendimento_ia_contacts')
        .select('*')
        .eq('phone_e164', phone)
        .maybeSingle()

      if (!contact) {
        return NextResponse.json({ error: 'Contato não encontrado no Atendimento IA.' }, { status: 404 })
      }

      if (action === 'lgpd_export') {
        const [{ data: convs }, { data: leads }, { data: visits }] = await Promise.all([
          supabase.from('atendimento_ia_conversations').select('*').eq('contact_id', contact.id),
          supabase.from('atendimento_ia_leads').select('*').eq('contact_id', contact.id),
          supabase.from('atendimento_ia_visits').select('*').eq('contact_id', contact.id),
        ])
        const convIds = (convs || []).map((c: any) => c.id)
        const { data: msgs } =
          convIds.length > 0
            ? await supabase.from('atendimento_ia_messages').select('*').in('conversation_id', convIds)
            : { data: [] }

        await recordAtendimentoAudit({
          actorType: 'staff',
          actorId: roleCtx.dbUser.id,
          actorName: roleCtx.dbUser.nome || 'Admin',
          action: 'lgpd_data_exported',
          entityType: 'contact',
          entityId: contact.id,
          phoneE164: phone,
          summary: `Exportação LGPD gerada para ${phone}`,
          lgpdSensitive: true,
        })

        return NextResponse.json({
          exportedAt: new Date().toISOString(),
          contact,
          conversations: convs || [],
          messages: msgs || [],
          leads: leads || [],
          visits: visits || [],
        })
      }

      if (action === 'lgpd_anonymize') {
        const anonTag = `ANON-${Date.now()}`
        await supabase
          .from('atendimento_ia_contacts')
          .update({
            phone_e164: anonTag,
            whatsapp_wa_id: null,
            display_name: 'Titular Anonimizado (LGPD)',
            push_name: '',
            email: '',
            notes: '',
            lgpd_opt_out: true,
            lgpd_opt_out_at: new Date().toISOString(),
          })
          .eq('id', contact.id)

        await supabase
          .from('atendimento_ia_conversations')
          .update({
            phone_e164: anonTag,
            memoria_resumo: '[Anonimizado via LGPD]',
            memoria_dados: {},
            status: 'archived',
            ai_status: 'disabled',
          })
          .eq('contact_id', contact.id)

        await supabase
          .from('atendimento_ia_leads')
          .update({
            responsavel_nome: 'Titular Anonimizado (LGPD)',
            telefone: anonTag,
            email: '',
            aluno_nome: '',
            notas: '',
          })
          .eq('contact_id', contact.id)

        await recordAtendimentoAudit({
          actorType: 'staff',
          actorId: roleCtx.dbUser.id,
          actorName: roleCtx.dbUser.nome || 'Admin',
          action: 'lgpd_data_anonymized',
          entityType: 'contact',
          entityId: contact.id,
          summary: `Dados pessoais anonimizados conforme solicitação LGPD`,
          lgpdSensitive: true,
        })

        return NextResponse.json({ ok: true, message: 'Dados pessoais anonimizados com sucesso.' })
      }
    }

    return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro no diagnóstico' }, { status: 500 })
  }
}

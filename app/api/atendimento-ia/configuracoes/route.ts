import { NextResponse } from 'next/server'
import { isAdminStaff, requireStaff, resolveUserRole } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  getAtendimentoAIConfig,
  getMaskedIntegrations,
  recordAtendimentoAudit,
  saveAtendimentoAIConfig,
  saveAtendimentoSecrets,
} from '@/lib/server/atendimento-ia/configStore'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const supabase = getAdminClient()

  try {
    const [config, integrations, deptRes, auditRes] = await Promise.all([
      getAtendimentoAIConfig(),
      getMaskedIntegrations(),
      supabase.from('atendimento_ia_departments').select('*').order('ordem'),
      supabase
        .from('atendimento_ia_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(80),
    ])

    return NextResponse.json({
      config,
      integrations,
      departments: deptRes.data || [],
      auditLogs: auditRes.data || [],
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao carregar configurações' }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  const roleCtx = await resolveUserRole(request)
  if (roleCtx.errorResponse) return roleCtx.errorResponse
  if (!roleCtx.isStaff || !roleCtx.dbUser) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 })
  }

  const supabase = getAdminClient()
  try {
    const body = await request.json()

    // Atualização de segredos de API exige perfil administrativo
    if (body.secrets) {
      if (!isAdminStaff(roleCtx)) {
        return NextResponse.json(
          { error: 'Apenas Direção/Administração pode alterar credenciais de integração.' },
          { status: 403 }
        )
      }
      await saveAtendimentoSecrets(body.secrets)
      await recordAtendimentoAudit({
        actorType: 'staff',
        actorId: roleCtx.dbUser.id,
        actorName: roleCtx.dbUser.nome || 'Admin',
        action: 'integrations_secrets_updated',
        entityType: 'config',
        summary: 'Credenciais IA (Gemini / OpenAI) e WhatsApp Cloud API atualizadas',
        lgpdSensitive: true,
      })
    }

    let nextConfig = await getAtendimentoAIConfig()
    if (body.config) {
      nextConfig = await saveAtendimentoAIConfig(body.config)
      await recordAtendimentoAudit({
        actorType: 'staff',
        actorId: roleCtx.dbUser.id,
        actorName: roleCtx.dbUser.nome || 'Staff',
        action: 'ai_config_updated',
        entityType: 'config',
        summary: 'Configurações de comportamento, autonomia e guardrails da IA atualizadas',
      })
    }

    if (body.department) {
      const d = body.department
      if (d.id) {
        await supabase
          .from('atendimento_ia_departments')
          .update({
            name: d.name,
            description: d.description,
            color: d.color,
            routing_keywords: d.routing_keywords || [],
            staff_user_ids: d.staff_user_ids || [],
            auto_assign: Boolean(d.auto_assign),
            active: d.active !== false,
          })
          .eq('id', d.id)
      } else if (d.slug && d.name) {
        await supabase.from('atendimento_ia_departments').upsert(
          {
            slug: d.slug,
            name: d.name,
            description: d.description || '',
            color: d.color || '#3b82f6',
            routing_keywords: d.routing_keywords || [],
            staff_user_ids: d.staff_user_ids || [],
            auto_assign: Boolean(d.auto_assign),
            active: d.active !== false,
          },
          { onConflict: 'slug' }
        )
      }
    }

    const [integrations, deptRes] = await Promise.all([
      getMaskedIntegrations(),
      supabase.from('atendimento_ia_departments').select('*').order('ordem'),
    ])

    return NextResponse.json({
      config: nextConfig,
      integrations,
      departments: deptRes.data || [],
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao salvar configurações' }, { status: 500 })
  }
}

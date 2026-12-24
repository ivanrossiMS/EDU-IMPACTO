import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { getAtendimentoAIConfig, isSchemaMissingError } from '@/lib/server/atendimento-ia/configStore'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { searchParams } = new URL(request.url)
  const days = Math.min(90, Math.max(7, Number(searchParams.get('days') || 30)))

  const supabase = getAdminClient()
  const cfg = await getAtendimentoAIConfig()
  const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()

  try {
    const [
      { data: convs, error: convErr },
      { data: messages },
      { data: leads },
      { data: visits },
      { data: usage },
      { data: campaigns },
    ] = await Promise.all([
      supabase
        .from('atendimento_ia_conversations')
        .select('id, status, ai_status, channel, lead_stage, created_at')
        .eq('channel', 'whatsapp'),
      supabase
        .from('atendimento_ia_messages')
        .select('id, direction, sender_type, message_type, created_at')
        .gte('created_at', sinceIso)
        .limit(5000),
      supabase.from('atendimento_ia_leads').select('id, stage, temperature, valor_potencial_mensal, created_at'),
      supabase.from('atendimento_ia_visits').select('id, status, created_by_ai, scheduled_date'),
      supabase
        .from('atendimento_ia_api_usage')
        .select('*')
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: true })
        .limit(5000),
      supabase.from('atendimento_ia_campaigns').select('id, sent_count, delivered_count, read_count, reply_count'),
    ])

    if (convErr && isSchemaMissingError(convErr)) {
      return NextResponse.json({
        migrationRequired: true,
        summary: null,
        funnel: [],
        dailySeries: [],
        costByService: [],
      })
    }

    const totalConversations = (convs || []).length
    const activeAiConversations = (convs || []).filter((c: any) => c.ai_status === 'active').length
    const humanPausedConversations = (convs || []).filter((c: any) =>
      ['paused_human', 'paused_phone_echo', 'paused_handoff'].includes(c.ai_status)
    ).length
    const phoneEchoInterruptions = (convs || []).filter(
      (c: any) => c.ai_status === 'paused_phone_echo'
    ).length

    const inboundCount = (messages || []).filter((m: any) => m.direction === 'inbound').length
    const aiReplyCount = (messages || []).filter((m: any) => m.sender_type === 'ai').length
    const humanReplyCount = (messages || []).filter(
      (m: any) => m.sender_type === 'human_system' || m.sender_type === 'human_phone'
    ).length
    const audioCount = (messages || []).filter((m: any) => m.message_type === 'audio').length

    const totalLeads = (leads || []).length
    const matriculadosCount = (leads || []).filter((l: any) => l.stage === 'matriculado').length
    const conversionRatePct = totalLeads > 0 ? Number(((matriculadosCount / totalLeads) * 100).toFixed(1)) : 0
    const pipelineValue = (leads || [])
      .filter((l: any) => l.stage !== 'perdido')
      .reduce((acc: number, l: any) => acc + Number(l.valor_potencial_mensal || 0), 0)

    const visitsTotal = (visits || []).length
    const visitsCompleted = (visits || []).filter((v: any) => v.status === 'realizada').length
    const visitsByAi = (visits || []).filter((v: any) => v.created_by_ai).length

    // Custos e Tokens
    let totalCostUsd = 0
    let totalCostBrl = 0
    let totalInputTokens = 0
    let totalOutputTokens = 0
    let totalAudioSeconds = 0
    let whatsappMsgCount = 0

    const serviceMap = new Map<
      string,
      { service: string; provider: string; model: string; calls: number; tokens: number; costUsd: number; costBrl: number }
    >()
    const dailyMap = new Map<
      string,
      { date: string; inbound: number; aiReplies: number; humanReplies: number; costUsd: number }
    >()

    for (const m of messages || []) {
      const day = String(m.created_at || '').slice(0, 10)
      if (!day) continue
      const cur = dailyMap.get(day) || { date: day, inbound: 0, aiReplies: 0, humanReplies: 0, costUsd: 0 }
      if (m.direction === 'inbound') cur.inbound++
      if (m.sender_type === 'ai') cur.aiReplies++
      if (m.sender_type === 'human_system' || m.sender_type === 'human_phone') cur.humanReplies++
      dailyMap.set(day, cur)
    }

    for (const u of usage || []) {
      const cUsd = Number(u.cost_usd || 0)
      const cBrl = Number(u.cost_brl || 0)
      totalCostUsd += cUsd
      totalCostBrl += cBrl
      totalInputTokens += Number(u.input_tokens || 0)
      totalOutputTokens += Number(u.output_tokens || 0)
      totalAudioSeconds += Number(u.audio_seconds || 0)
      const effectiveProvider =
        u.metadata?.actualProvider ||
        (String(u.model || '').toLowerCase().startsWith('gemini') ? 'gemini' : u.provider)
      if (effectiveProvider === 'whatsapp') whatsappMsgCount += Number(u.message_count || 0)

      const key = `${effectiveProvider}:${u.service}:${u.model}`
      const curS = serviceMap.get(key) || {
        service: u.service,
        provider: effectiveProvider,
        model: u.model || '-',
        calls: 0,
        tokens: 0,
        costUsd: 0,
        costBrl: 0,
      }
      curS.calls++
      curS.tokens += Number(u.input_tokens || 0) + Number(u.output_tokens || 0)
      curS.costUsd += cUsd
      curS.costBrl += cBrl
      serviceMap.set(key, curS)

      const day = String(u.created_at || '').slice(0, 10)
      if (day) {
        const curD = dailyMap.get(day) || { date: day, inbound: 0, aiReplies: 0, humanReplies: 0, costUsd: 0 }
        curD.costUsd += cUsd
        dailyMap.set(day, curD)
      }
    }

    const stageCounts: Record<string, number> = {}
    for (const l of leads || []) {
      stageCounts[l.stage] = (stageCounts[l.stage] || 0) + 1
    }

    const budgetPctUsed =
      cfg.monthlyBudgetUsd > 0 ? Number(((totalCostUsd / cfg.monthlyBudgetUsd) * 100).toFixed(1)) : 0

    return NextResponse.json({
      migrationRequired: false,
      summary: {
        totalConversations,
        activeAiConversations,
        humanPausedConversations,
        phoneEchoInterruptions,
        inboundCount,
        aiReplyCount,
        humanReplyCount,
        audioCount,
        aiSharePct:
          aiReplyCount + humanReplyCount > 0
            ? Number(((aiReplyCount / (aiReplyCount + humanReplyCount)) * 100).toFixed(1))
            : 0,
        totalLeads,
        matriculadosCount,
        conversionRatePct,
        pipelineValue,
        visitsTotal,
        visitsCompleted,
        visitsByAi,
        totalCostUsd: Number(totalCostUsd.toFixed(4)),
        totalCostBrl: Number(totalCostBrl.toFixed(2)),
        monthlyBudgetUsd: cfg.monthlyBudgetUsd,
        monthlyBudgetBrl: Number((cfg.monthlyBudgetUsd * cfg.usdToBrlRate).toFixed(2)),
        budgetPctUsed,
        totalInputTokens,
        totalOutputTokens,
        totalAudioSeconds: Math.round(totalAudioSeconds),
        whatsappMsgCount,
        campaignsCount: (campaigns || []).length,
      },
      funnel: Object.entries(stageCounts).map(([stage, count]) => ({ stage, count })),
      dailySeries: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      costByService: Array.from(serviceMap.values()).sort((a, b) => b.costUsd - a.costUsd),
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao gerar indicadores' }, { status: 500 })
  }
}

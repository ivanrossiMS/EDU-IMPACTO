import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { processConversationAiTurn } from './aiEngine'
import { getAtendimentoAIConfig, recordAtendimentoAudit } from './configStore'
import { sendWhatsAppTemplateMessage, sendWhatsAppTextMessage } from './whatsappCloud'

export async function processDueDebouncedConversations(): Promise<{
  checked: number
  processed: number
  errors: number
}> {
  const supabase = getAdminClient()
  const nowIso = new Date().toISOString()

  const { data: dueConvs } = await supabase
    .from('atendimento_ia_conversations')
    .select('id')
    .eq('ai_status', 'active')
    .eq('channel', 'whatsapp')
    .not('pending_ai_until', 'is', null)
    .lte('pending_ai_until', nowIso)
    .limit(20)

  let processed = 0
  let errors = 0
  for (const c of dueConvs || []) {
    try {
      const res = await processConversationAiTurn(c.id)
      if (res.ok) processed++
    } catch {
      errors++
    }
  }

  return { checked: (dueConvs || []).length, processed, errors }
}

export async function runAtendimentoFollowupsAndReminders(params?: {
  dryRun?: boolean
}): Promise<{
  dryRun: boolean
  remindersSent: number
  followupsSent: number
  debouncedProcessed: number
}> {
  const supabase = getAdminClient()
  const cfg = await getAtendimentoAIConfig()
  const dryRun = Boolean(params?.dryRun)

  const debounced = dryRun ? { processed: 0 } : await processDueDebouncedConversations()

  const { data: rules } = await supabase
    .from('atendimento_ia_followup_rules')
    .select('*')
    .eq('active', true)

  let remindersSent = 0
  let followupsSent = 0
  const now = new Date()

  for (const rule of rules || []) {
    // 1. Lembretes de visita (24h ou 2h)
    if (rule.trigger_event === 'visita_lembrete_24h' || rule.trigger_event === 'visita_lembrete_2h') {
      const is24h = rule.trigger_event === 'visita_lembrete_24h'
      const { data: visits } = await supabase
        .from('atendimento_ia_visits')
        .select('*')
        .in('status', ['agendada', 'confirmada'])
        .eq(is24h ? 'reminder_24h_sent' : 'reminder_2h_sent', false)
        .limit(30)

      for (const v of visits || []) {
        const visitDt = new Date(`${v.scheduled_date}T${v.scheduled_time || '09:00'}:00-03:00`)
        const diffHours = (visitDt.getTime() - now.getTime()) / (1000 * 60 * 60)
        const inWindow = is24h ? diffHours > 18 && diffHours <= 26 : diffHours > 0.5 && diffHours <= 3
        if (!inWindow) continue

        const text = String(rule.message_template || '')
          .replace(/\{\{responsavel\}\}/g, v.responsavel_nome || 'Família')
          .replace(/\{\{aluno\}\}/g, v.aluno_nome || 'seu filho(a)')
          .replace(/\{\{horario\}\}/g, v.scheduled_time || '')
          .replace(/\{\{data\}\}/g, v.scheduled_date || '')

        if (!dryRun && v.telefone) {
          let sentOk = false
          if (v.conversation_id) {
            const { data: conv } = await supabase
              .from('atendimento_ia_conversations')
              .select('window_24h_expires_at')
              .eq('id', v.conversation_id)
              .maybeSingle()
            const windowOpen =
              conv?.window_24h_expires_at && new Date(conv.window_24h_expires_at).getTime() > Date.now()

            if (windowOpen && rule.channel_mode !== 'template_only') {
              const res = await sendWhatsAppTextMessage({
                to: v.telefone,
                body: text,
                conversationId: v.conversation_id,
              })
              sentOk = res.ok
            } else if (rule.template_name) {
              const res = await sendWhatsAppTemplateMessage({
                to: v.telefone,
                templateName: rule.template_name,
                bodyVariables: [v.responsavel_nome || 'Família', v.scheduled_time || ''],
                conversationId: v.conversation_id,
                categoryHint: 'utility',
              })
              sentOk = res.ok
            }
          }

          if (sentOk || !cfg.whatsappEnabled) {
            await supabase
              .from('atendimento_ia_visits')
              .update(is24h ? { reminder_24h_sent: true } : { reminder_2h_sent: true })
              .eq('id', v.id)

            if (v.conversation_id) {
              await supabase.from('atendimento_ia_messages').insert({
                conversation_id: v.conversation_id,
                direction: 'outbound',
                sender_type: 'ai',
                sender_name: `${cfg.assistantName} (Lembrete)`,
                message_type: 'text',
                content: text,
                delivery_status: sentOk ? 'sent' : 'pending',
                processed_by_ai: true,
              })
            }

            await supabase
              .from('atendimento_ia_followup_rules')
              .update({ execution_count: Number(rule.execution_count || 0) + 1 })
              .eq('id', rule.id)
            remindersSent++
          }
        } else {
          remindersSent++
        }
      }
    }

    // 2. Follow-ups de leads sem resposta ou pós-visita
    if (
      rule.trigger_event === 'proposta_sem_resposta' ||
      rule.trigger_event === 'lead_inativo' ||
      rule.trigger_event === 'visita_pos_atendimento'
    ) {
      const targetStage =
        rule.trigger_event === 'proposta_sem_resposta'
          ? 'proposta_enviada'
          : rule.trigger_event === 'visita_pos_atendimento'
            ? 'visita_realizada'
            : 'qualificado_ia'

      const cutoffIso = new Date(now.getTime() - Number(rule.delay_hours || 24) * 3600 * 1000).toISOString()

      const { data: leads } = await supabase
        .from('atendimento_ia_leads')
        .select('*')
        .eq('stage', targetStage)
        .lt('followup_count', Number(rule.max_attempts || 2))
        .lte('updated_at', cutoffIso)
        .limit(20)

      for (const lead of leads || []) {
        if (!lead.telefone || !lead.conversation_id) continue

        const { data: conv } = await supabase
          .from('atendimento_ia_conversations')
          .select('id, window_24h_expires_at, contact:atendimento_ia_contacts(lgpd_opt_out)')
          .eq('id', lead.conversation_id)
          .maybeSingle()

        if (!conv || (conv as any).contact?.lgpd_opt_out) continue
        const windowOpen =
          conv.window_24h_expires_at && new Date(conv.window_24h_expires_at).getTime() > Date.now()

        if (!windowOpen && rule.channel_mode === 'inside_24h_only') continue
        if (!windowOpen && !rule.template_name) continue

        const text = String(rule.message_template || '')
          .replace(/\{\{responsavel\}\}/g, lead.responsavel_nome || 'Família')
          .replace(/\{\{aluno\}\}/g, lead.aluno_nome || 'seu filho(a)')

        if (!dryRun) {
          let sentOk = false
          if (windowOpen && rule.channel_mode !== 'template_only') {
            const res = await sendWhatsAppTextMessage({
              to: lead.telefone,
              body: text,
              conversationId: lead.conversation_id,
            })
            sentOk = res.ok
          } else if (rule.template_name) {
            const res = await sendWhatsAppTemplateMessage({
              to: lead.telefone,
              templateName: rule.template_name,
              bodyVariables: [lead.responsavel_nome || 'Família', lead.aluno_nome || 'seu filho(a)'],
              conversationId: lead.conversation_id,
              categoryHint: 'marketing',
            })
            sentOk = res.ok
          }

          if (sentOk || !cfg.whatsappEnabled) {
            await supabase
              .from('atendimento_ia_leads')
              .update({
                followup_count: Number(lead.followup_count || 0) + 1,
                next_followup_at: new Date(now.getTime() + 48 * 3600 * 1000).toISOString(),
              })
              .eq('id', lead.id)

            await supabase.from('atendimento_ia_messages').insert({
              conversation_id: lead.conversation_id,
              direction: 'outbound',
              sender_type: 'ai',
              sender_name: `${cfg.assistantName} (Follow-up)`,
              message_type: 'text',
              content: text,
              delivery_status: sentOk ? 'sent' : 'pending',
              processed_by_ai: true,
            })

            await recordAtendimentoAudit({
              actorType: 'system',
              actorName: 'Follow-up Automático',
              action: 'followup_sent',
              entityType: 'lead',
              entityId: lead.id,
              conversationId: lead.conversation_id,
              phoneE164: lead.telefone,
              summary: `Follow-up automático "${rule.name}" executado`,
            })
            followupsSent++
          }
        } else {
          followupsSent++
        }
      }
    }
  }

  return {
    dryRun,
    remindersSent,
    followupsSent,
    debouncedProcessed: debounced.processed,
  }
}

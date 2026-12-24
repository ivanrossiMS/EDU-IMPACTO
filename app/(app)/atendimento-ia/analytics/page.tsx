'use client'

import React, { useState, useEffect, useCallback } from 'react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
} from 'recharts'
import { MessageSquare, Bot, Target, CalendarCheck2, Coins, Smartphone } from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { AtendimentoShell } from '@/components/atendimento-ia/AtendimentoShell'
import { LEAD_STAGES } from '@/lib/atendimento-ia/types'

export default function AtendimentoAnalyticsPage() {
  const [migrationRequired, setMigrationRequired] = useState(false)
  const [days, setDays] = useState(30)
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const loadAnalytics = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiFetch(`/api/atendimento-ia/analytics?days=${days}`)
      const json = await res.json()
      if (json.migrationRequired) {
        setMigrationRequired(true)
      } else {
        setMigrationRequired(false)
        setData(json)
      }
    } finally {
      setLoading(false)
    }
  }, [days])

  useEffect(() => {
    loadAnalytics()
  }, [loadAnalytics])

  const s = data?.summary || {}
  const funnelData = (data?.funnel || []).map((f: any) => ({
    name: LEAD_STAGES.find((st) => st.id === f.stage)?.label || f.stage,
    count: f.count,
  }))

  return (
    <AtendimentoShell
      title="Dashboard Gerencial & Controle de Custos API"
      subtitle="Indicadores de conversão em matrículas, desempenho da IA, interrupções Coexistence e gastos OpenAI / WhatsApp."
      migrationRequired={migrationRequired}
      onRetrySchema={loadAnalytics}
      actions={
        <select
          aria-label="Período de análise"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          style={{
            padding: '8px 12px',
            borderRadius: 10,
            border: '1px solid hsl(var(--border-subtle))',
            background: 'hsl(var(--bg-elevated))',
            color: 'hsl(var(--text-primary))',
            fontWeight: 700,
            fontSize: 12.5,
          }}
        >
          <option value={7}>Últimos 7 dias</option>
          <option value={30}>Últimos 30 dias</option>
          <option value={90}>Últimos 90 dias</option>
        </select>
      }
    >
      {loading ? (
        <div style={{ padding: 40, textAlign: 'center', color: 'hsl(var(--text-muted))' }}>Calculando indicadores...</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
            {[
              { icon: MessageSquare, label: 'Conversas WhatsApp', value: s.totalConversations ?? 0, sub: `${s.inboundCount ?? 0} msgs recebidas`, color: '#3b82f6' },
              { icon: Bot, label: 'Resolução pela IA', value: `${s.aiSharePct ?? 0}%`, sub: `${s.aiReplyCount ?? 0} respostas IA vs ${s.humanReplyCount ?? 0} humanas`, color: '#8b5cf6' },
              { icon: Smartphone, label: 'Pausas via Celular', value: s.phoneEchoInterruptions ?? 0, sub: 'Coexistence ativo sem conflito', color: '#f59e0b' },
              { icon: Target, label: 'Conversão Matrículas', value: `${s.conversionRatePct ?? 0}%`, sub: `${s.matriculadosCount ?? 0} de ${s.totalLeads ?? 0} leads`, color: '#10b981' },
              { icon: CalendarCheck2, label: 'Visitas Agendadas', value: s.visitsTotal ?? 0, sub: `${s.visitsCompleted ?? 0} realizadas (${s.visitsByAi ?? 0} pela IA)`, color: '#06b6d4' },
              { icon: Coins, label: 'Custo Total APIs', value: `R$ ${Number(s.totalCostBrl || 0).toFixed(2)}`, sub: `US$ ${Number(s.totalCostUsd || 0).toFixed(4)} (${s.budgetPctUsed ?? 0}% do teto)`, color: '#ec4899' },
            ].map((k) => {
              const Icon = k.icon
              return (
                <div key={k.label} style={{ background: 'hsl(var(--bg-surface))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 16, padding: 16, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>{k.label}</span>
                    <Icon size={16} color={k.color} />
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: 'hsl(var(--text-primary))' }}>{k.value}</div>
                  <div style={{ fontSize: 11.5, color: 'hsl(var(--text-secondary))' }}>{k.sub}</div>
                </div>
              )
            })}
          </div>

          {/* Barra de Orçamento Mensal OpenAI */}
          <div style={{ background: 'hsl(var(--bg-surface))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 16, padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
              <strong style={{ fontSize: 13.5 }}>Consumo vs Teto Mensal Configurado</strong>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'hsl(var(--text-secondary))' }}>
                US$ {Number(s.totalCostUsd || 0).toFixed(4)} de US$ {Number(s.monthlyBudgetUsd || 50).toFixed(2)} (R$ {Number(s.monthlyBudgetBrl || 290).toFixed(2)})
              </span>
            </div>
            <div style={{ height: 10, borderRadius: 999, background: 'hsl(var(--bg-elevated))', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, Number(s.budgetPctUsed || 0))}%`,
                  background: Number(s.budgetPctUsed || 0) >= 80 ? '#ef4444' : 'linear-gradient(90deg, #3b82f6, #8b5cf6)',
                  borderRadius: 999,
                }}
              />
            </div>
          </div>

          {/* Gráficos */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
            <div style={{ background: 'hsl(var(--bg-surface))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 16, padding: 16, height: 320 }}>
              <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 12 }}>Volume Diário de Mensagens</div>
              <ResponsiveContainer width="100%" height="85%">
                <AreaChart data={data?.dailySeries || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="inbound" name="Famílias" stroke="#3b82f6" fill="rgba(59,130,246,0.2)" />
                  <Area type="monotone" dataKey="aiReplies" name="IA" stroke="#8b5cf6" fill="rgba(139,92,246,0.2)" />
                  <Area type="monotone" dataKey="humanReplies" name="Equipe" stroke="#10b981" fill="rgba(16,185,129,0.2)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div style={{ background: 'hsl(var(--bg-surface))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 16, padding: 16, height: 320 }}>
              <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 12 }}>Funil CRM de Matrículas</div>
              <ResponsiveContainer width="100%" height="85%">
                <BarChart data={funnelData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Leads" fill="#8b5cf6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Tabela Detalhada de Custos por Serviço/Modelo */}
          <div style={{ background: 'hsl(var(--bg-surface))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 16, overflowX: 'auto' }}>
            <div style={{ padding: '14px 16px', fontWeight: 800, fontSize: 14, borderBottom: '1px solid hsl(var(--border-subtle))' }}>
              Detalhamento de Consumo por API e Modelo
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'hsl(var(--text-muted))', fontSize: 11.5, borderBottom: '1px solid hsl(var(--border-subtle))' }}>
                  <th style={{ padding: '10px 14px' }}>Provedor</th>
                  <th style={{ padding: '10px 14px' }}>Serviço</th>
                  <th style={{ padding: '10px 14px' }}>Modelo</th>
                  <th style={{ padding: '10px 14px' }}>Chamadas</th>
                  <th style={{ padding: '10px 14px' }}>Tokens</th>
                  <th style={{ padding: '10px 14px' }}>Custo USD</th>
                  <th style={{ padding: '10px 14px' }}>Custo BRL</th>
                </tr>
              </thead>
              <tbody>
                {(data?.costByService || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: 20, textAlign: 'center', color: 'hsl(var(--text-muted))' }}>
                      Nenhum consumo de API registrado neste período.
                    </td>
                  </tr>
                ) : (
                  (data?.costByService || []).map((row: any, idx: number) => (
                    <tr key={idx} style={{ borderBottom: '1px solid hsl(var(--border-subtle))' }}>
                      <td style={{ padding: '10px 14px', fontWeight: 700, textTransform: 'uppercase' }}>{row.provider}</td>
                      <td style={{ padding: '10px 14px' }}>{row.service}</td>
                      <td style={{ padding: '10px 14px' }}><code>{row.model}</code></td>
                      <td style={{ padding: '10px 14px' }}>{row.calls}</td>
                      <td style={{ padding: '10px 14px' }}>{Number(row.tokens || 0).toLocaleString('pt-BR')}</td>
                      <td style={{ padding: '10px 14px' }}>US$ {Number(row.costUsd || 0).toFixed(5)}</td>
                      <td style={{ padding: '10px 14px', fontWeight: 700 }}>R$ {Number(row.costBrl || 0).toFixed(4)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </AtendimentoShell>
  )
}

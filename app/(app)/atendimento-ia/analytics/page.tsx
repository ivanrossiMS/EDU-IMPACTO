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
  Cell,
} from 'recharts'
import {
  MessageSquare,
  Bot,
  Target,
  CalendarCheck2,
  Coins,
  Smartphone,
  RefreshCw,
  TrendingUp,
  Activity,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { AtendimentoShell } from '@/components/atendimento-ia/AtendimentoShell'
import { LEAD_STAGES } from '@/lib/atendimento-ia/types'

export default function AtendimentoAnalyticsPage() {
  const [migrationRequired, setMigrationRequired] = useState(false)
  const [days, setDays] = useState(30)
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const loadAnalytics = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true)
      else setLoading(true)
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
        setRefreshing(false)
      }
    },
    [days]
  )

  useEffect(() => {
    loadAnalytics(false)
  }, [loadAnalytics])

  const s = data?.summary || {}
  const funnelData = (data?.funnel || []).map((f: any) => {
    const meta = LEAD_STAGES.find((st) => st.id === f.stage)
    return {
      name: meta?.label || f.stage,
      count: f.count,
      color: meta?.color || '#8b5cf6',
    }
  })

  const budgetPct = Math.min(100, Number(s.budgetPctUsed || 0))
  const budgetUsd = Number(s.monthlyBudgetUsd || 50)
  const usedUsd = Number(s.totalCostUsd || 0)
  const remainingUsd = Math.max(0, budgetUsd - usedUsd)

  return (
    <AtendimentoShell
      title="Dashboard Gerencial & Controle de Custos API"
      subtitle="Indicadores de conversão em matrículas, desempenho da IA, Coexistence e gastos com Gemini / OpenAI / WhatsApp."
      migrationRequired={migrationRequired}
      onRetrySchema={() => loadAnalytics(true)}
      actions={
        <div className="ana-header-actions">
          <div className="ana-segmented" role="group" aria-label="Período de análise">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                aria-pressed={days === d}
                className={`ana-segmented-btn ${days === d ? 'is-active' : ''}`}
              >
                {d} dias
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => loadAnalytics(true)}
            disabled={refreshing}
            className="ana-btn-secondary"
            title="Atualizar indicadores"
          >
            <RefreshCw size={14} className={refreshing ? 'ana-spin' : ''} />
            <span className="ana-hide-sm">Atualizar</span>
          </button>
        </div>
      }
    >
      <div className="ana-root">
        {loading ? (
          <div className="ana-loading-grid">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="ana-skeleton" />
            ))}
          </div>
        ) : (
          <>
            {/* 6 KPIs Bento Grid */}
            <section aria-label="Indicadores principais" className="ana-kpi-grid">
              {[
                {
                  icon: MessageSquare,
                  label: 'Conversas WhatsApp',
                  value: s.totalConversations ?? 0,
                  sub: `${s.inboundCount ?? 0} mensagens recebidas`,
                  pill: `Últimos ${days}d`,
                  color: '#3b82f6',
                  bg: 'rgba(59, 130, 246, 0.14)',
                },
                {
                  icon: Bot,
                  label: 'Resolução pela IA',
                  value: `${s.aiSharePct ?? 0}%`,
                  sub: `${s.aiReplyCount ?? 0} respostas IA vs ${s.humanReplyCount ?? 0} equipe`,
                  pill: 'Automação',
                  color: '#8b5cf6',
                  bg: 'rgba(139, 92, 246, 0.14)',
                },
                {
                  icon: Smartphone,
                  label: 'Pausas via Celular',
                  value: s.phoneEchoInterruptions ?? 0,
                  sub: 'Coexistence ativo sem conflito',
                  pill: 'WhatsApp App',
                  color: '#f59e0b',
                  bg: 'rgba(245, 158, 11, 0.14)',
                },
                {
                  icon: Target,
                  label: 'Conversão Matrículas',
                  value: `${s.conversionRatePct ?? 0}%`,
                  sub: `${s.matriculadosCount ?? 0} de ${s.totalLeads ?? 0} leads`,
                  pill: 'Funil CRM',
                  color: '#10b981',
                  bg: 'rgba(16, 185, 129, 0.14)',
                },
                {
                  icon: CalendarCheck2,
                  label: 'Visitas Agendadas',
                  value: s.visitsTotal ?? 0,
                  sub: `${s.visitsCompleted ?? 0} realizadas (${s.visitsByAi ?? 0} pela IA)`,
                  pill: 'Agenda Guiada',
                  color: '#06b6d4',
                  bg: 'rgba(6, 182, 212, 0.14)',
                },
                {
                  icon: Coins,
                  label: 'Custo Total APIs',
                  value: `R$ ${Number(s.totalCostBrl || 0).toFixed(2)}`,
                  sub: `US$ ${usedUsd.toFixed(4)} (${s.budgetPctUsed ?? 0}% do teto)`,
                  pill: 'Consumo IA',
                  color: '#ec4899',
                  bg: 'rgba(236, 72, 153, 0.14)',
                },
              ].map((k) => {
                const Icon = k.icon
                return (
                  <article key={k.label} className="ana-kpi-card">
                    <div className="ana-kpi-accent" style={{ background: k.color }} />
                    <div className="ana-kpi-top">
                      <span className="ana-kpi-label">{k.label}</span>
                      <span className="ana-kpi-icon" style={{ background: k.bg, color: k.color }}>
                        <Icon size={16} />
                      </span>
                    </div>
                    <div className="ana-kpi-value">{k.value}</div>
                    <div className="ana-kpi-meta">
                      <span>{k.sub}</span>
                      <span className="ana-kpi-pill">{k.pill}</span>
                    </div>
                  </article>
                )
              })}
            </section>

            {/* Barra de Orçamento Mensal */}
            <section className="ana-budget-card">
              <div className="ana-budget-head">
                <div className="ana-budget-title-wrap">
                  <span className="ana-kpi-icon" style={{ background: 'rgba(139, 92, 246, 0.14)', color: '#8b5cf6' }}>
                    <TrendingUp size={16} />
                  </span>
                  <div>
                    <strong>Consumo vs Teto Mensal Configurado</strong>
                    <div className="ana-budget-sub">
                      Saldo disponível no período: <strong>US$ {remainingUsd.toFixed(4)}</strong>
                    </div>
                  </div>
                </div>
                <div className="ana-budget-figures">
                  <span className="ana-budget-used">US$ {usedUsd.toFixed(4)}</span>
                  <span className="ana-budget-cap">
                    de US$ {budgetUsd.toFixed(2)} (R$ {Number(s.monthlyBudgetBrl || 290).toFixed(2)})
                  </span>
                </div>
              </div>
              <div className="ana-budget-track">
                <div
                  className="ana-budget-fill"
                  style={{
                    width: `${budgetPct}%`,
                    background:
                      budgetPct >= 80
                        ? 'linear-gradient(90deg, #f59e0b, #ef4444)'
                        : 'linear-gradient(90deg, #2563eb, #8b5cf6)',
                  }}
                />
                <div className="ana-budget-marker" style={{ left: '80%' }} title="Alerta em 80%" />
              </div>
            </section>

            {/* Gráficos */}
            <section className="ana-charts-grid">
              <div className="ana-chart-card">
                <div className="ana-chart-head">
                  <div className="ana-chart-title">
                    <Activity size={16} color="#3b82f6" />
                    <span>Volume Diário de Mensagens</span>
                  </div>
                  <span className="ana-kpi-pill">Famílias × IA × Equipe</span>
                </div>
                <div className="ana-chart-body">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data?.dailySeries || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="inbound"
                        name="Famílias"
                        stroke="#3b82f6"
                        strokeWidth={2}
                        fill="rgba(59,130,246,0.18)"
                      />
                      <Area
                        type="monotone"
                        dataKey="aiReplies"
                        name="IA"
                        stroke="#8b5cf6"
                        strokeWidth={2}
                        fill="rgba(139,92,246,0.18)"
                      />
                      <Area
                        type="monotone"
                        dataKey="humanReplies"
                        name="Equipe"
                        stroke="#10b981"
                        strokeWidth={2}
                        fill="rgba(16,185,129,0.18)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="ana-chart-card">
                <div className="ana-chart-head">
                  <div className="ana-chart-title">
                    <Target size={16} color="#8b5cf6" />
                    <span>Funil CRM de Matrículas</span>
                  </div>
                  <span className="ana-kpi-pill">Distribuição por etapa</span>
                </div>
                <div className="ana-chart-body">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={funnelData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="count" name="Leads" radius={[6, 6, 0, 0]}>
                        {funnelData.map((entry: any, idx: number) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            {/* Tabela Detalhada de Custos (Zero Overflow Horizontal) */}
            <section tabIndex={0} role="region" aria-label="Detalhamento de consumo por API" className="ana-table-wrapper">
              <div className="ana-table-header">
                <strong>Detalhamento de Consumo por API e Modelo</strong>
                <span className="ana-kpi-pill">{(data?.costByService || []).length} registro(s)</span>
              </div>
              <table className="ana-table">
                <thead>
                  <tr>
                    <th style={{ width: '13%' }}>Provedor</th>
                    <th style={{ width: '16%' }}>Serviço</th>
                    <th style={{ width: '24%' }}>Modelo</th>
                    <th style={{ width: '11%' }}>Chamadas</th>
                    <th style={{ width: '13%' }}>Tokens</th>
                    <th style={{ width: '12%' }}>Custo USD</th>
                    <th style={{ width: '11%' }}>Custo BRL</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.costByService || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="ana-table-empty">
                        Nenhum consumo de API registrado neste período.
                      </td>
                    </tr>
                  ) : (
                    (data?.costByService || []).map((row: any, idx: number) => (
                      <tr key={idx}>
                        <th scope="row" className="ana-td-primary">
                          <span className="ana-provider-badge">{row.provider}</span>
                        </th>
                        <td data-label="Serviço">{row.service}</td>
                        <td data-label="Modelo">
                          <code className="ana-model-code">{row.model}</code>
                        </td>
                        <td data-label="Chamadas">{row.calls}</td>
                        <td data-label="Tokens">{Number(row.tokens || 0).toLocaleString('pt-BR')}</td>
                        <td data-label="Custo USD">US$ {Number(row.costUsd || 0).toFixed(5)}</td>
                        <td data-label="Custo BRL" style={{ fontWeight: 800, color: '#10b981' }}>
                          R$ {Number(row.costBrl || 0).toFixed(4)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          </>
        )}
      </div>

      <style jsx global>{`
        .ana-root {
          display: flex;
          flex-direction: column;
          gap: 14px;
          width: 100%;
          min-width: 0;
        }
        .ana-header-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .ana-segmented {
          display: inline-flex;
          padding: 3px;
          border-radius: 11px;
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-subtle));
          gap: 2px;
        }
        .ana-segmented-btn {
          padding: 6px 12px;
          border-radius: 8px;
          border: none;
          background: transparent;
          color: hsl(var(--text-secondary));
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }
        .ana-segmented-btn.is-active {
          background: linear-gradient(135deg, #2563eb, #4f46e5);
          color: #fff;
        }
        .ana-btn-secondary {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 8px 13px;
          border-radius: 10px;
          border: 1px solid hsl(var(--border-subtle));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-primary));
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .ana-spin {
          animation: anaSpin 0.8s linear infinite;
        }
        @keyframes anaSpin {
          to {
            transform: rotate(360deg);
          }
        }
        .ana-kpi-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 1040px) {
          .ana-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 560px) {
          .ana-kpi-grid {
            grid-template-columns: 1fr;
          }
          .ana-hide-sm {
            display: none;
          }
        }
        .ana-kpi-card {
          position: relative;
          overflow: hidden;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 15px 16px;
          display: flex;
          flex-direction: column;
          gap: 8px;
          box-shadow: var(--shadow-sm);
        }
        .ana-kpi-accent {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3px;
        }
        .ana-kpi-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .ana-kpi-label {
          font-size: 12px;
          font-weight: 700;
          color: hsl(var(--text-muted));
        }
        .ana-kpi-icon {
          width: 30px;
          height: 30px;
          border-radius: 9px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .ana-kpi-value {
          font-size: clamp(1.35rem, 1.15rem + 0.8vw, 1.7rem);
          font-weight: 900;
          letter-spacing: -0.025em;
          color: hsl(var(--text-primary));
        }
        .ana-kpi-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          font-size: 11.5px;
          color: hsl(var(--text-secondary));
          flex-wrap: wrap;
        }
        .ana-kpi-pill {
          font-size: 10.5px;
          font-weight: 700;
          padding: 2px 8px;
          border-radius: 999px;
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-secondary));
          white-space: nowrap;
        }
        .ana-budget-card {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          box-shadow: var(--shadow-sm);
        }
        .ana-budget-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }
        .ana-budget-title-wrap {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .ana-budget-sub {
          font-size: 12px;
          color: hsl(var(--text-secondary));
          margin-top: 2px;
        }
        .ana-budget-figures {
          display: flex;
          align-items: baseline;
          gap: 6px;
          flex-wrap: wrap;
        }
        .ana-budget-used {
          font-size: 16px;
          font-weight: 900;
          color: hsl(var(--text-primary));
        }
        .ana-budget-cap {
          font-size: 12px;
          color: hsl(var(--text-muted));
          font-weight: 600;
        }
        .ana-budget-track {
          position: relative;
          height: 10px;
          border-radius: 999px;
          background: hsl(var(--bg-elevated));
          overflow: hidden;
        }
        .ana-budget-fill {
          height: 100%;
          border-radius: 999px;
          transition: width 0.3s ease;
        }
        .ana-budget-marker {
          position: absolute;
          top: 0;
          bottom: 0;
          width: 2px;
          background: rgba(245, 158, 11, 0.7);
        }
        .ana-charts-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 14px;
        }
        @media (max-width: 920px) {
          .ana-charts-grid {
            grid-template-columns: 1fr;
          }
        }
        .ana-chart-card {
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          height: 330px;
          box-shadow: var(--shadow-sm);
          min-width: 0;
        }
        .ana-chart-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .ana-chart-title {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          font-weight: 800;
          font-size: 14px;
        }
        .ana-chart-body {
          flex: 1;
          min-height: 0;
          width: 100%;
        }
        .ana-table-wrapper {
          container-type: inline-size;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 16px;
          overflow: hidden;
          box-shadow: var(--shadow-sm);
        }
        .ana-table-header {
          padding: 14px 16px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          border-bottom: 1px solid hsl(var(--border-subtle));
          font-size: 14px;
        }
        .ana-table {
          width: 100%;
          table-layout: fixed;
          border-collapse: collapse;
          font-size: 13px;
        }
        .ana-table thead th {
          padding: 11px 14px;
          text-align: left;
          font-size: 11.5px;
          font-weight: 700;
          color: hsl(var(--text-muted));
          background: hsl(var(--bg-elevated));
          border-bottom: 1px solid hsl(var(--border-subtle));
        }
        .ana-table tbody tr {
          border-bottom: 1px solid hsl(var(--border-subtle));
        }
        .ana-table tbody tr:last-child {
          border-bottom: none;
        }
        .ana-table tbody th,
        .ana-table tbody td {
          padding: 10px 14px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .ana-table-empty {
          padding: 28px 14px !important;
          text-align: center;
          color: hsl(var(--text-muted));
        }
        .ana-provider-badge {
          font-size: 11px;
          font-weight: 800;
          text-transform: uppercase;
          padding: 2px 8px;
          border-radius: 6px;
          background: rgba(59, 130, 246, 0.14);
          color: #3b82f6;
        }
        .ana-model-code {
          font-size: 11.5px;
          padding: 2px 7px;
          border-radius: 6px;
          background: hsl(var(--bg-elevated));
        }
        @container (width < 720px) {
          .ana-table,
          .ana-table thead,
          .ana-table tbody,
          .ana-table tr,
          .ana-table th,
          .ana-table td {
            display: block;
            width: 100% !important;
          }
          .ana-table thead {
            display: none;
          }
          .ana-table tbody tr {
            margin: 10px;
            border: 1px solid hsl(var(--border-subtle));
            border-radius: 12px;
            padding: 8px 12px;
            background: hsl(var(--bg-elevated));
          }
          .ana-table tbody td {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 6px 0;
          }
          .ana-table tbody td::before {
            content: attr(data-label);
            font-size: 11px;
            font-weight: 700;
            color: hsl(var(--text-muted));
          }
        }
        .ana-loading-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 900px) {
          .ana-loading-grid {
            grid-template-columns: 1fr;
          }
        }
        .ana-skeleton {
          height: 125px;
          border-radius: 16px;
          background: hsl(var(--bg-surface));
          border: 1px solid hsl(var(--border-subtle));
        }
      `}</style>
    </AtendimentoShell>
  )
}

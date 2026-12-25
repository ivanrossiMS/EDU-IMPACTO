'use client'

import React, { useState, useEffect, useCallback } from 'react'
import {
  Clock, Search, Filter, RefreshCw, Smartphone, Eye,
  CheckCircle2, AlertTriangle, ArrowRight, User, Users,
  GraduationCap, Briefcase, ChevronLeft, ChevronRight,
  ExternalLink, X, Send, Radio, Sparkles, Check, Info,
  Laptop, Calendar, Camera, FileText, DollarSign, Car, Bell, MessageSquare
} from 'lucide-react'
import { UserAvatar } from '@/components/UserAvatar'
import { PushUserSearchModal, SelectedHistoryUser } from './PushUserSearchModal'
import { PushHistoryDetailModal } from './PushHistoryDetailModal'
import { toast } from 'sonner'

const CATEGORY_MAP: Record<string, { label: string; color: string; bg: string; icon: any }> = {
  frequencia: { label: 'Frequência Escolar', color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)', icon: CheckCircle2 },
  saida: { label: 'Portaria & Saída', color: '#0ea5e9', bg: 'rgba(14, 165, 233, 0.12)', icon: Car },
  comunicados: { label: 'Comunicados', color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.12)', icon: Bell },
  momentos: { label: 'Momentos & Mídia', color: '#ec4899', bg: 'rgba(236, 72, 153, 0.12)', icon: Camera },
  calendario: { label: 'Calendário & Eventos', color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.12)', icon: Calendar },
  notas: { label: 'Boletim & Notas', color: '#6366f1', bg: 'rgba(99, 102, 241, 0.12)', icon: FileText },
  ocorrencias: { label: 'Ocorrências', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.12)', icon: AlertTriangle },
  cobrancas: { label: 'Cobranças & Fin.', color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.12)', icon: DollarSign },
  chat: { label: 'Chat & Mensagens', color: '#059669', bg: 'rgba(5, 150, 105, 0.12)', icon: MessageSquare },
  test: { label: 'Teste / Diagnóstico', color: '#64748b', bg: 'rgba(100, 116, 139, 0.12)', icon: Radio },
}

function formatScheduledDate(sendAfterStr?: string | null): string {
  if (!sendAfterStr) return 'Véspera às 20:00'
  try {
    const d = new Date(sendAfterStr)
    if (!isNaN(d.getTime())) {
      const dayMonth = d.toLocaleDateString('pt-BR', { timeZone: 'America/Campo_Grande', day: '2-digit', month: '2-digit' })
      const hourMinute = d.toLocaleTimeString('pt-BR', { timeZone: 'America/Campo_Grande', hour: '2-digit', minute: '2-digit' })
      return `${dayMonth} às ${hourMinute}`
    }
  } catch {}
  return sendAfterStr
}

interface PushHistoryTabProps {
  onSwitchToTesterWithPayload?: (payload: { title: string; message: string; category?: string; targetRoute?: string }) => void
}

export function PushHistoryTab({ onSwitchToTesterWithPayload }: PushHistoryTabProps) {
  // Filtros principais
  const [selectedUser, setSelectedUser] = useState<SelectedHistoryUser | null>(null)
  const [isUserSearchOpen, setIsUserSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [selectedStatus, setSelectedStatus] = useState<string>('all')
  const [selectedDateRange, setSelectedDateRange] = useState<string>('7d')

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery)
    }, 350)
    return () => clearTimeout(timer)
  }, [searchQuery])

  // Paginação e dados
  const [page, setPage] = useState(1)
  const [limit] = useState(25)
  const [logs, setLogs] = useState<any[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [isLoading, setIsLoading] = useState(false)

  // Dispositivos do usuário selecionado
  const [userDevices, setUserDevices] = useState<any[]>([])

  // Modal de Detalhes
  const [detailLog, setDetailLog] = useState<any | null>(null)

  // Carregar histórico da API
  const loadHistory = useCallback(async () => {
    setIsLoading(true)
    try {
      const params = new URLSearchParams()
      params.append('history', 'true')
      params.append('page', String(page))
      params.append('limit', String(limit))

      if (selectedDateRange && selectedDateRange !== 'all') {
        params.append('date_range', selectedDateRange)
      }
      if (selectedCategory && selectedCategory !== 'all') {
        params.append('category', selectedCategory)
      }
      if (selectedStatus && selectedStatus !== 'all') {
        params.append('status', selectedStatus)
      }
      if (debouncedSearchQuery.trim()) {
        params.append('search', debouncedSearchQuery.trim())
      }
      if (selectedUser) {
        params.append('user_id', selectedUser.id)
        params.append('user_type', selectedUser.tipo)
      }

      const res = await fetch(`/api/agenda/push/test?${params.toString()}`)
      if (res.ok) {
        const data = await res.json()
        setLogs(data.logs || [])
        setTotalCount(data.total || 0)
        setTotalPages(data.totalPages || 1)
        if (data.userDevices) {
          setUserDevices(data.userDevices || [])
        } else if (!selectedUser) {
          setUserDevices([])
        }
      }
    } catch (err) {
      console.error('Erro ao carregar histórico:', err)
      toast.error('Erro ao conectar com o servidor para buscar histórico.')
    } finally {
      setIsLoading(false)
    }
  }, [page, limit, selectedDateRange, selectedCategory, selectedStatus, debouncedSearchQuery, selectedUser])

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  // Resetar página ao mudar filtros
  const handleFilterChange = (setter: (v: any) => void, val: any) => {
    setter(val)
    setPage(1)
  }

  // Estatísticas calculadas da página atual
  const successfulCount = logs.filter(l => l.status === 'sent').length
  const pausedCount = logs.filter(l => l.status === 'paused').length
  const readCount = logs.filter(l => l.isRead).length
  const activeCount = logs.filter(l => l.status !== 'paused').length
  const successRate = activeCount > 0 ? Math.round((successfulCount / activeCount) * 100) : 100

  return (
    <div className="push-history-container" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* ── ESTILOS DE AUDITORIA E COMPACTAÇÃO ── */}
      <style dangerouslySetInnerHTML={{__html: `
        .ph-compact-select {
          width: auto !important;
          min-width: 150px;
          max-width: 220px;
          flex: 0 0 auto;
          appearance: none !important;
          -webkit-appearance: none !important;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") !important;
          background-repeat: no-repeat !important;
          background-position: right 10px center !important;
          padding: 0 30px 0 11px !important;
          height: 36px;
          border-radius: 10px;
          border: 1px solid hsl(var(--border-subtle));
          background-color: hsl(var(--bg-main));
          color: hsl(var(--text-main));
          font-size: 12px;
          font-weight: 600;
          outline: none;
          cursor: pointer;
          transition: border-color 0.15s ease;
        }
        .ph-compact-select:hover,
        .ph-compact-select:focus {
          border-color: #6366f1;
        }
        .push-history-selects {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: nowrap;
        }
        @media (max-width: 768px) {
          .push-history-container {
            padding-bottom: 120px !important;
          }
          .push-history-kpis {
            grid-template-columns: repeat(2, 1fr) !important;
            gap: 8px !important;
          }
          .push-history-kpi-card {
            padding: 12px 14px !important;
            border-radius: 14px !important;
          }
          .push-history-kpi-card .kpi-val {
            font-size: 22px !important;
            margin-top: 4px !important;
          }
          .push-history-kpi-card .kpi-desc {
            display: none !important;
          }
          .push-history-user-scope {
            padding: 12px 14px !important;
            border-radius: 14px !important;
          }
          .push-history-user-scope-actions {
            width: 100% !important;
            margin-top: 6px !important;
          }
          .push-history-user-scope-actions button {
            width: 100% !important;
            justify-content: center !important;
            padding: 9px 14px !important;
            font-size: 12px !important;
          }
          .push-history-filters {
            padding: 12px !important;
            gap: 10px !important;
          }
          .push-history-filter-controls {
            flex-direction: column !important;
            width: 100% !important;
            gap: 8px !important;
            min-width: 0 !important;
          }
          .push-history-search {
            max-width: 100% !important;
            width: 100% !important;
          }
          .push-history-selects {
            display: grid !important;
            grid-template-columns: 1fr 1fr !important;
            gap: 8px !important;
            width: 100% !important;
          }
          .push-history-selects select,
          .ph-compact-select {
            width: 100% !important;
            max-width: 100% !important;
            min-width: 0 !important;
            font-size: 11px !important;
          }
          .push-history-dates-row {
            width: 100% !important;
            display: flex !important;
            justify-content: space-between !important;
            align-items: center !important;
            gap: 6px !important;
          }
          .push-history-date-tabs {
            flex: 1 !important;
            display: flex !important;
          }
          .push-history-date-tabs button {
            flex: 1 !important;
            text-align: center !important;
            padding: 6px 2px !important;
            font-size: 10.5px !important;
          }
          .push-history-table-header {
            display: none !important;
          }
          .push-history-date-desktop {
            display: none !important;
          }
          .push-history-badge-desktop {
            display: none !important;
          }
          .push-history-substatus {
            display: none !important;
          }
          .push-history-row {
            display: flex !important;
            flex-direction: column !important;
            padding: 14px !important;
            gap: 10px !important;
            border-radius: 14px !important;
            margin: 8px !important;
            border: 1px solid hsl(var(--border-subtle)) !important;
            background: hsl(var(--bg-main) / 0.5) !important;
          }
          .push-history-col-cat {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            width: 100% !important;
          }
          .push-history-row-content {
            padding-right: 0 !important;
          }
          .push-history-row-msg {
            white-space: normal !important;
            display: -webkit-box !important;
            -webkit-line-clamp: 2 !important;
            -webkit-box-orient: vertical !important;
            overflow: hidden !important;
            max-width: 100% !important;
          }
          .push-history-col-sender {
            display: flex !important;
            align-items: center !important;
            width: 100% !important;
            padding: 8px 10px !important;
            background: hsl(var(--bg-surface)) !important;
            border-radius: 8px !important;
            border: 1px solid hsl(var(--border-subtle) / 0.6) !important;
          }
          .push-history-mobile-sender-label {
            display: inline-block !important;
          }
          .push-history-col-dest {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            width: 100% !important;
            padding: 6px 10px !important;
            background: hsl(var(--bg-surface)) !important;
            border-radius: 8px !important;
            border: 1px solid hsl(var(--border-subtle) / 0.6) !important;
          }
          .push-history-col-status {
            display: flex !important;
            align-items: center !important;
          }
          .push-history-mobile-meta {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            flex-wrap: wrap !important;
            gap: 6px !important;
            font-size: 11px !important;
          }
          .push-history-col-action {
            width: 100% !important;
          }
          .push-history-row-btn {
            width: 100% !important;
            text-align: center !important;
            padding: 9px 12px !important;
            font-size: 12px !important;
          }
          .push-history-pagination {
            flex-direction: column !important;
            gap: 12px !important;
            align-items: center !important;
            text-align: center !important;
          }
          .push-history-pagination > div:last-child {
            width: 100% !important;
            justify-content: center !important;
          }
        }
        @media (min-width: 769px) {
          .push-history-mobile-meta {
            display: none !important;
          }
          .push-history-mobile-sender-label {
            display: none !important;
          }
        }
      `}} />

      {/* ── SEÇÃO SUPERIOR: CARDS KPI COMPACTOS ── */}
      <div className="push-history-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <div className="push-history-kpi-card" style={{
          background: 'hsl(var(--bg-surface))',
          border: '1px solid hsl(var(--border-subtle))',
          borderRadius: 14,
          padding: '13px 16px',
          boxShadow: '0 2px 10px rgba(0, 0, 0, 0.02)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: 0.4 }}>
              Disparos Registrados
            </span>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(99, 102, 241, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Send size={14} color="#6366f1" />
            </div>
          </div>
          <div className="kpi-val" style={{ fontSize: 25, fontWeight: 900, fontFamily: 'Outfit, sans-serif', marginTop: 4, lineHeight: 1.1 }}>
            {totalCount.toLocaleString('pt-BR')}
          </div>
          <div className="kpi-desc" style={{ fontSize: 11, color: 'hsl(var(--text-muted))', marginTop: 4 }}>
            {selectedUser ? `Histórico específico de ${selectedUser.nome.split(' ')[0]}` : 'Notificações enviadas pela escola'}
          </div>
        </div>

        <div className="push-history-kpi-card" style={{
          background: 'hsl(var(--bg-surface))',
          border: '1px solid hsl(var(--border-subtle))',
          borderRadius: 14,
          padding: '13px 16px',
          boxShadow: '0 2px 10px rgba(0, 0, 0, 0.02)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: 0.4 }}>
              Taxa de Sucesso no Gateway
            </span>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(16, 185, 129, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <CheckCircle2 size={14} color="#10b981" />
            </div>
          </div>
          <div className="kpi-val" style={{ fontSize: 25, fontWeight: 900, fontFamily: 'Outfit, sans-serif', color: '#10b981', marginTop: 4, lineHeight: 1.1 }}>
            {successRate}%
          </div>
          <div className="kpi-desc" style={{ fontSize: 11, color: 'hsl(var(--text-muted))', marginTop: 4 }}>
            {successfulCount} entregues de {logs.length} na página atual
          </div>
        </div>

        <div className="push-history-kpi-card" style={{
          background: 'hsl(var(--bg-surface))',
          border: '1px solid hsl(var(--border-subtle))',
          borderRadius: 14,
          padding: '13px 16px',
          boxShadow: '0 2px 10px rgba(0, 0, 0, 0.02)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: 0.4 }}>
              Aparelhos Conectados
            </span>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(14, 165, 233, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Smartphone size={14} color="#0ea5e9" />
            </div>
          </div>
          <div className="kpi-val" style={{ fontSize: 25, fontWeight: 900, fontFamily: 'Outfit, sans-serif', color: '#0ea5e9', marginTop: 4, lineHeight: 1.1 }}>
            {selectedUser ? userDevices.length : '100%'}
          </div>
          <div className="kpi-desc" style={{ fontSize: 11, color: 'hsl(var(--text-muted))', marginTop: 4 }}>
            {selectedUser
              ? `${userDevices.filter(d => d.isSubscribed).length} com push ativo nos ajustes`
              : 'Monitoramento contínuo OneSignal'}
          </div>
        </div>

        <div className="push-history-kpi-card" style={{
          background: 'hsl(var(--bg-surface))',
          border: '1px solid hsl(var(--border-subtle))',
          borderRadius: 14,
          padding: '13px 16px',
          boxShadow: '0 2px 10px rgba(0, 0, 0, 0.02)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: 0.4 }}>
              Aberturas Confirmadas
            </span>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(236, 72, 153, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Eye size={14} color="#ec4899" />
            </div>
          </div>
          <div className="kpi-val" style={{ fontSize: 25, fontWeight: 900, fontFamily: 'Outfit, sans-serif', color: '#ec4899', marginTop: 4, lineHeight: 1.1 }}>
            {readCount}
          </div>
          <div className="kpi-desc" style={{ fontSize: 11, color: 'hsl(var(--text-muted))', marginTop: 4 }}>
            Leituras registradas no Notification Center
          </div>
        </div>
      </div>

      {/* ── PAINEL UNIFICADO DE ESCOPO DE AUDITORIA E FILTROS ── */}
      <div className="push-history-filters" style={{
        background: 'hsl(var(--bg-surface))',
        border: '1px solid hsl(var(--border-subtle))',
        borderRadius: 16,
        padding: '12px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}>
        {/* Linha 1: Escopo de Usuário (Modo Global compacto ou Card de Usuário Selecionado) */}
        <div className="push-history-user-scope" style={{
          background: 'hsl(var(--bg-main))',
          border: selectedUser ? '1px solid rgba(99, 102, 241, 0.35)' : '1px solid hsl(var(--border-subtle) / 0.7)',
          borderRadius: 12,
          padding: selectedUser ? '12px 14px' : '8px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}>
          {!selectedUser ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                <span style={{
                  width: 24,
                  height: 24,
                  borderRadius: 7,
                  background: 'rgba(99, 102, 241, 0.12)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}>
                  <Users size={13} color="#6366f1" />
                </span>
                <span>
                  <strong style={{ color: 'hsl(var(--text-main))', fontWeight: 800 }}>Escopo: Modo Global</strong>
                  {' '}— Exibindo todos os disparos da escola (frequência, comunicados, portaria, etc.)
                </span>
              </div>

              <div className="push-history-user-scope-actions" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 11, color: 'hsl(var(--text-muted))', fontWeight: 600 }}>
                  Pág. {page} de {totalPages}
                </span>
                <button
                  onClick={() => setIsUserSearchOpen(true)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    height: 32,
                    padding: '0 12px',
                    borderRadius: 9,
                    background: '#6366f1',
                    color: 'white',
                    fontSize: 12,
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                  }}
                >
                  <User size={13} />
                  Auditar Usuário Específico
                </button>
              </div>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <UserAvatar name={selectedUser.nome} fotoUrl={selectedUser.foto || undefined} size={40} />
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 14, fontWeight: 800 }}>{selectedUser.nome}</span>
                      <span style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: '2px 7px',
                        borderRadius: 6,
                        background: 'rgba(99, 102, 241, 0.15)',
                        color: '#6366f1',
                        textTransform: 'uppercase',
                      }}>
                        {selectedUser.tipo}
                      </span>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: 6,
                        background: userDevices.length > 0 ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                        color: userDevices.length > 0 ? '#059669' : '#dc2626',
                        fontWeight: 700,
                        fontSize: 11,
                      }}>
                        {userDevices.length} aparelho(s) OneSignal
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', marginTop: 2 }}>
                      {selectedUser.subtitulo || `ID: ${selectedUser.id}`}
                    </div>
                  </div>
                </div>

                <div className="push-history-user-scope-actions" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    onClick={() => setIsUserSearchOpen(true)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      height: 32,
                      padding: '0 12px',
                      borderRadius: 8,
                      background: '#6366f1',
                      color: 'white',
                      fontSize: 12,
                      fontWeight: 700,
                      border: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    <Search size={13} />
                    Trocar Usuário
                  </button>
                  <button
                    onClick={() => {
                      setSelectedUser(null)
                      setUserDevices([])
                      setPage(1)
                    }}
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: 11.5, height: 32, padding: '0 10px', borderRadius: 8 }}
                    title="Limpar seleção e voltar à visão geral da escola"
                  >
                    <X size={13} />
                    Ver Todos
                  </button>
                </div>
              </div>

              {/* Lista dos Aparelhos do Usuário (se houver) */}
              {userDevices.length > 0 ? (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 6,
                  paddingTop: 8,
                  borderTop: '1px solid hsl(var(--border-subtle))'
                }}>
                  {userDevices.map((dev: any, i: number) => {
                    const isDevActive = dev.isSubscribed
                    return (
                      <div
                        key={dev.id || i}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 8,
                          background: 'hsl(var(--bg-surface))',
                          border: '1px solid hsl(var(--border-subtle))',
                          fontSize: 11,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          {dev.tipo === 'iOS' ? <Smartphone size={13} color="#6366f1" /> : dev.tipo === 'Android' ? <Smartphone size={13} color="#10b981" /> : <Laptop size={13} color="#0ea5e9" />}
                          <div>
                            <div style={{ fontWeight: 700, lineHeight: 1.2 }}>{dev.modelo || dev.tipo}</div>
                            <div style={{ fontSize: 10, color: 'hsl(var(--text-muted))' }}>{dev.sistema || dev.tipo}</div>
                          </div>
                        </div>
                        <span style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          background: isDevActive ? '#10b981' : '#ef4444',
                        }} title={isDevActive ? 'Push Conectado' : 'Push Inativo ou Bloqueado'} />
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', fontStyle: 'italic' }}>
                  Nenhum aparelho com token ativo associado a este usuário no momento.
                </div>
              )}
            </>
          )}
        </div>

        {/* Linha 2: Busca + Selects Compactos Lado a Lado + Período */}
        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}>
          <div className="push-history-filter-controls" style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 460px', flexWrap: 'wrap' }}>
            <div className="push-history-search" style={{ position: 'relative', flex: '1 1 220px', minWidth: 180 }}>
              <Search size={14} color="hsl(var(--text-muted))" style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
              <input
                type="text"
                value={searchQuery}
                onChange={e => handleFilterChange(setSearchQuery, e.target.value)}
                placeholder="Buscar no título ou texto..."
                style={{
                  width: '100%',
                  height: 36,
                  padding: searchQuery ? '0 30px 0 32px' : '0 12px 0 32px',
                  borderRadius: 10,
                  border: '1px solid hsl(var(--border-subtle))',
                  background: 'hsl(var(--bg-main))',
                  color: 'hsl(var(--text-main))',
                  fontSize: 12,
                  outline: 'none',
                }}
              />
              {searchQuery && (
                <button
                  onClick={() => handleFilterChange(setSearchQuery, '')}
                  title="Limpar busca"
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'transparent',
                    border: 'none',
                    color: 'hsl(var(--text-muted))',
                    cursor: 'pointer',
                    padding: 2,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="push-history-selects">
              {/* Filtro de Categoria */}
              <select
                value={selectedCategory}
                onChange={e => handleFilterChange(setSelectedCategory, e.target.value)}
                className="ph-compact-select"
              >
                <option value="all">Todas as Categorias</option>
                <option value="chat">💬 Chat & Mensagens</option>
                <option value="saida">🚗 Portaria & Saída</option>
                <option value="frequencia">✅ Frequência Escolar</option>
                <option value="comunicados">📢 Comunicados Oficiais</option>
                <option value="momentos">📸 Momentos & Mídia</option>
                <option value="calendario">📅 Eventos & Calendário</option>
                <option value="notas">🏆 Boletim & Notas</option>
                <option value="ocorrencias">⚠️ Ocorrências</option>
                <option value="cobrancas">💰 Cobranças & Financeiro</option>
                <option value="test">🔔 Diagnóstico / Testes</option>
              </select>

              {/* Filtro de Status */}
              <select
                value={selectedStatus}
                onChange={e => handleFilterChange(setSelectedStatus, e.target.value)}
                className="ph-compact-select"
              >
                <option value="all">Todos os Status</option>
                <option value="sent">🟢 Enviados com Sucesso</option>
                <option value="failed">🔴 Falhas / Rejeitados</option>
                <option value="paused">⏸️ Pausados / Silenciados</option>
              </select>
            </div>

            {(selectedCategory !== 'all' || selectedStatus !== 'all' || searchQuery) && (
              <button
                onClick={() => {
                  setSearchQuery('')
                  setSelectedCategory('all')
                  setSelectedStatus('all')
                  setPage(1)
                }}
                className="btn btn-ghost btn-sm"
                style={{ height: 36, padding: '0 10px', borderRadius: 10, fontSize: 11.5, color: 'hsl(var(--text-muted))' }}
                title="Resetar filtros"
              >
                <X size={13} /> Limpar
              </button>
            )}
          </div>

          {/* Filtros de Período e Botão de Atualização */}
          <div className="push-history-dates-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div className="push-history-date-tabs" style={{ display: 'flex', alignItems: 'center', height: 36, background: 'hsl(var(--bg-main))', borderRadius: 10, padding: 3, border: '1px solid hsl(var(--border-subtle))' }}>
              {[
                { id: 'today', label: 'Hoje' },
                { id: '7d', label: '7 Dias' },
                { id: '30d', label: '30 Dias' },
                { id: 'all', label: 'Todos' },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => handleFilterChange(setSelectedDateRange, tab.id)}
                  style={{
                    height: 28,
                    padding: '0 10px',
                    borderRadius: 7,
                    border: 'none',
                    background: selectedDateRange === tab.id ? '#6366f1' : 'transparent',
                    color: selectedDateRange === tab.id ? 'white' : 'hsl(var(--text-muted))',
                    fontSize: 11.5,
                    fontWeight: selectedDateRange === tab.id ? 700 : 600,
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              onClick={() => loadHistory()}
              disabled={isLoading}
              className="btn btn-ghost btn-sm"
              style={{ borderRadius: 10, width: 36, height: 36, padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: '1px solid hsl(var(--border-subtle))' }}
              title="Atualizar lista"
            >
              <RefreshCw size={14} style={isLoading ? { animation: 'spin 1s linear infinite' } : {}} />
            </button>
          </div>
        </div>
      </div>

      {/* ── FEED / TABELA DE HISTÓRICO DE DISPAROS ── */}
      <div style={{
        background: 'hsl(var(--bg-surface))',
        border: '1px solid hsl(var(--border-subtle))',
        borderRadius: 18,
        overflow: 'hidden',
        boxShadow: '0 4px 24px rgba(0, 0, 0, 0.03)',
      }}>
        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '60px 0', color: 'hsl(var(--text-muted))', fontSize: 13, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <RefreshCw size={24} color="#6366f1" style={{ animation: 'spin 1s linear infinite' }} />
            Carregando histórico de disparos...
          </div>
        ) : logs.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: 'hsl(var(--text-muted))', fontSize: 13 }}>
            <Clock size={36} color="hsl(var(--border-subtle))" style={{ margin: '0 auto 12px' }} />
            <div style={{ fontWeight: 700, fontSize: 15, color: 'hsl(var(--text-main))' }}>
              Nenhum disparo encontrado
            </div>
            <div style={{ fontSize: 12, marginTop: 4 }}>
              Tente ajustar os filtros de data, categoria ou limpar a busca.
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {/* Header da Lista */}
            <div className="push-history-table-header" style={{
              display: 'grid',
              gridTemplateColumns: '170px 1fr 170px 150px 140px 110px',
              padding: '12px 20px',
              background: 'hsl(var(--bg-main))',
              borderBottom: '1px solid hsl(var(--border-subtle))',
              fontSize: 11,
              fontWeight: 800,
              color: 'hsl(var(--text-muted))',
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
            }}>
              <div>Categoria & Tipo</div>
              <div>Conteúdo da Notificação</div>
              <div>Quem Enviou</div>
              <div>Destinatários</div>
              <div>Status & Entrega</div>
              <div style={{ textAlign: 'right' }}>Ação</div>
            </div>

            {/* Linhas da Lista */}
            {logs.map((log: any, index: number) => {
              const catDef = CATEGORY_MAP[log.type] || CATEGORY_MAP.test
              const Icon = catDef.icon
              const isSuccess = log.status === 'sent'
              const isSkipped = log.status === 'skipped'
              const isScheduledReminder =
                Boolean(log.sendAfter) || (log.type === 'calendario' && Boolean(log.isReminder))
              const formattedDate = new Date(log.created_at).toLocaleString('pt-BR', {
                timeZone: 'America/Campo_Grande',
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              })

              let eventRefDate: string | null = null
              try {
                const dateMatch = String(log.item_id || '').match(/(\d{4}-\d{2}-\d{2})/)
                if (dateMatch) {
                  const [y, m, d] = dateMatch[1].split('-')
                  const regDatePart = formattedDate.split(',')[0].trim() // "02/10"
                  const refShort = `${d}/${m}`
                  if (refShort !== regDatePart) {
                    eventRefDate = `${d}/${m}/${y}`
                  }
                }
              } catch {}

              return (
                <div
                  key={log.id || index}
                  className="push-history-row"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '170px 1fr 170px 150px 140px 110px',
                    padding: '14px 20px',
                    borderBottom: '1px solid hsl(var(--border-subtle))',
                    alignItems: 'center',
                    fontSize: 12,
                    background: index % 2 === 0 ? 'transparent' : 'hsl(var(--bg-main) / 0.4)',
                    transition: 'background 0.15s',
                  }}
                >
                  {/* Coluna 1: Categoria & Data */}
                  <div className="push-history-col-cat">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 10,
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: 6,
                        background: catDef.bg,
                        color: catDef.color,
                      }}>
                        <Icon size={11} />
                        {catDef.label}
                      </span>
                    </div>
                    <div className="push-history-date-desktop" style={{ fontSize: 11, color: 'hsl(var(--text-muted))', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Clock size={11} />
                      <span title="Horário em que o evento e a notificação foram registrados no sistema (Horário de MS)">
                        Registrado: {formattedDate}
                      </span>
                    </div>
                    {eventRefDate && (
                      <div
                        className="push-history-badge-desktop"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: 6,
                          background: 'rgba(245, 158, 11, 0.12)',
                          color: '#d97706',
                          marginTop: 3,
                        }}
                        title={`Data da frequência escolar referenciada no evento: ${eventRefDate}`}
                      >
                        <span>📅 Evento de: {eventRefDate}</span>
                      </div>
                    )}
                    {isScheduledReminder && (
                      <div
                        className="push-history-badge-desktop"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: 6,
                          background: 'rgba(99, 102, 241, 0.12)',
                          color: '#4f46e5',
                          marginTop: 4,
                        }}
                        title="Disparo do lembrete programado no OneSignal (Horário do MS)"
                      >
                        <span>⏰ Agendado: {formatScheduledDate(log.sendAfter)}</span>
                      </div>
                    )}
                  </div>

                  {/* Coluna 2: Título e Mensagem */}
                  <div className="push-history-row-content" style={{ paddingRight: 16 }}>
                    <div style={{ fontWeight: 800, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                      {log.title}
                    </div>
                    <div className="push-history-row-msg" style={{
                      fontSize: 12,
                      color: 'hsl(var(--text-muted))',
                      marginTop: 2,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      maxWidth: 480,
                    }}>
                      {log.message}
                    </div>
                  </div>

                  {/* Coluna 3: Quem Enviou */}
                  <div className="push-history-col-sender" style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, paddingRight: 8 }}>
                    <span className="push-history-mobile-sender-label" style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>
                      Enviado por:
                    </span>
                    {log.sender?.foto ? (
                      <img
                        src={log.sender.foto}
                        alt={log.sender.nome}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: '50%',
                          objectFit: 'cover',
                          flexShrink: 0,
                          border: '1.5px solid hsl(var(--border-subtle))',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                        }}
                        onError={(e) => {
                          (e.currentTarget as HTMLElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: '50%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 11,
                          fontWeight: 800,
                          flexShrink: 0,
                          background:
                            log.sender?.tipo === 'sistema'
                              ? 'rgba(100, 116, 139, 0.12)'
                              : log.sender?.tipo === 'portaria'
                              ? 'rgba(14, 165, 233, 0.12)'
                              : log.sender?.tipo === 'responsavel'
                              ? 'rgba(16, 185, 129, 0.12)'
                              : 'rgba(99, 102, 241, 0.12)',
                          color:
                            log.sender?.tipo === 'sistema'
                              ? '#64748b'
                              : log.sender?.tipo === 'portaria'
                              ? '#0284c7'
                              : log.sender?.tipo === 'responsavel'
                              ? '#059669'
                              : '#4f46e5',
                          border: '1px solid hsl(var(--border-subtle))',
                        }}
                      >
                        {log.sender?.tipo === 'sistema' ? (
                          <Sparkles size={14} />
                        ) : log.sender?.tipo === 'portaria' ? (
                          <Car size={14} />
                        ) : (
                          <span>{log.sender?.initials || <User size={14} />}</span>
                        )}
                      </div>
                    )}

                    <div style={{ minWidth: 0, overflow: 'hidden' }}>
                      <div
                        title={log.sender?.nome || 'Sistema'}
                        style={{
                          fontWeight: 700,
                          fontSize: 12.5,
                          color: 'hsl(var(--text-main))',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {log.sender?.friendlyName || log.sender?.nome || 'Sistema'}
                      </div>
                      <div
                        title={log.sender?.subtitulo || ''}
                        style={{
                          fontSize: 10,
                          color: 'hsl(var(--text-muted))',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          marginTop: 1,
                        }}
                      >
                        {log.sender?.subtitulo || 'Disparo Automático'}
                      </div>
                    </div>
                  </div>

                  {/* Coluna 4: Destinatários */}
                  <div className="push-history-col-dest">
                    <div style={{ fontWeight: 800, fontSize: 13, color: 'hsl(var(--text-main))', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Users size={13} color="#6366f1" />
                      <span>{log.recipient_summary || `${log.resolved_target_count ?? log.target_count ?? 1} destinatário(s)`}</span>
                    </div>
                    <div style={{ fontSize: 10, color: 'hsl(var(--text-muted))', marginTop: 2 }}>
                      {log.resolved_target_count ?? log.target_count ?? 1} destinatário(s) • {log.item_id?.split('_')[0] || 'Evento'}
                    </div>
                  </div>

                  {/* Coluna 4: Status & Confirmação de Leitura */}
                  <div className="push-history-col-status">
                    {log.status === 'paused' ? (
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            background: '#f59e0b',
                            boxShadow: '0 0 6px #f59e0b',
                          }} />
                          <span style={{ fontWeight: 700, color: '#d97706' }}>
                            Pausado
                          </span>
                        </div>
                        <div className="push-history-substatus" style={{ fontSize: 10, color: '#b45309', marginTop: 3, fontWeight: 500 }}>
                          Silenciado (Não reenviado)
                        </div>
                      </div>
                    ) : isScheduledReminder && isSuccess ? (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            background: '#6366f1',
                            boxShadow: '0 0 6px #6366f1',
                          }} />
                          <span style={{ fontWeight: 700, color: '#4f46e5' }}>
                            Agendado
                          </span>
                        </div>
                        <div className="push-history-substatus" style={{ fontSize: 10, color: 'hsl(var(--text-muted))', marginTop: 3 }}>
                          Fila OneSignal (Véspera)
                        </div>
                      </>
                    ) : isSkipped ? (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            background: '#f59e0b',
                          }} />
                          <span style={{ fontWeight: 700, color: '#d97706' }}>
                            Sem Aparelho
                          </span>
                        </div>
                        {log.isRead ? (
                          <div className="push-history-substatus" style={{ fontSize: 10, color: '#059669', marginTop: 3, display: 'flex', alignItems: 'center', gap: 4, fontWeight: 700 }}>
                            <Eye size={11} /> Lido no app
                          </div>
                        ) : (
                          <div className="push-history-substatus" style={{ fontSize: 10, color: 'hsl(var(--text-muted))', marginTop: 3 }}>
                            Sem push inscrito
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            background: isSuccess ? '#10b981' : '#ef4444',
                          }} />
                          <span style={{ fontWeight: 700, color: isSuccess ? '#059669' : '#dc2626' }}>
                            {isSuccess ? 'Entregue' : 'Falha'}
                          </span>
                        </div>

                        {log.isRead ? (
                          <div className="push-history-substatus" style={{ fontSize: 10, color: '#059669', marginTop: 3, display: 'flex', alignItems: 'center', gap: 4, fontWeight: 700 }}>
                            <Eye size={11} /> Lido no app
                          </div>
                        ) : (
                          <div className="push-history-substatus" style={{ fontSize: 10, color: 'hsl(var(--text-muted))', marginTop: 3 }}>
                            Aguardando leitura
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Meta badges visíveis apenas no card mobile */}
                  <div className="push-history-mobile-meta">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                      <Clock size={11} />
                      <span>{formattedDate}</span>
                    </div>
                    {eventRefDate && (
                      <span style={{ fontSize: 10, fontWeight: 700, color: '#d97706', background: 'rgba(245, 158, 11, 0.12)', padding: '1px 6px', borderRadius: 4 }}>
                        Ref: {eventRefDate}
                      </span>
                    )}
                    {isScheduledReminder && (
                      <span style={{ fontSize: 10, fontWeight: 700, color: '#4f46e5', background: 'rgba(99, 102, 241, 0.12)', padding: '1px 6px', borderRadius: 4 }}>
                        ⏰ {formatScheduledDate(log.sendAfter)}
                      </span>
                    )}
                  </div>

                  {/* Coluna 5: Ação */}
                  <div className="push-history-col-action" style={{ textAlign: 'right' }}>
                    <button
                      className="push-history-row-btn"
                      onClick={() => setDetailLog(log)}
                      style={{
                        background: 'rgba(99, 102, 241, 0.1)',
                        border: '1px solid rgba(99, 102, 241, 0.2)',
                        color: '#6366f1',
                        padding: '6px 12px',
                        borderRadius: 8,
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                      }}
                    >
                      Ver Detalhes
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Paginação */}
        {totalPages > 1 && (
          <div className="push-history-pagination" style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 20px',
            borderTop: '1px solid hsl(var(--border-subtle))',
            background: 'hsl(var(--bg-main))',
            fontSize: 12,
          }}>
            <div style={{ color: 'hsl(var(--text-muted))' }}>
              Mostrando {((page - 1) * limit) + 1} a {Math.min(page * limit, totalCount)} de {totalCount.toLocaleString('pt-BR')} registros
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="btn btn-ghost btn-sm"
                style={{ borderRadius: 8, padding: '4px 10px', fontSize: 11 }}
              >
                <ChevronLeft size={14} /> Anterior
              </button>

              <span style={{ fontWeight: 700, padding: '0 8px' }}>
                {page} / {totalPages}
              </span>

              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="btn btn-ghost btn-sm"
                style={{ borderRadius: 8, padding: '4px 10px', fontSize: 11 }}
              >
                Próxima <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── MODAIS ── */}
      <PushUserSearchModal
        isOpen={isUserSearchOpen}
        onClose={() => setIsUserSearchOpen(false)}
        onSelectUser={user => {
          setSelectedUser(user)
          setPage(1)
        }}
        currentUserSelected={selectedUser}
      />

      <PushHistoryDetailModal
        log={detailLog}
        onClose={() => setDetailLog(null)}
        onResend={log => {
          setDetailLog(null)
          if (onSwitchToTesterWithPayload) {
            onSwitchToTesterWithPayload({
              title: log.title || '',
              message: log.message || '',
              category: log.type || 'test',
              targetRoute: log.target_url?.replace(/^https?:\/\/[^/]+\/agenda-digital/, '') || '',
            })
            toast.info('Dados carregados no simulador para reenvio!')
          }
        }}
      />
    </div>
  )
}

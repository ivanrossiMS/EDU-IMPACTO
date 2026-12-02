'use client'

import { useState, useMemo, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useApiQuery } from '@/hooks/useApi'
import { apiFetch } from '@/lib/api/apiClient'
import { useIsMobile } from '@/lib/hooks/useIsMobile'
import { PortariaMovimentacoesPanel } from '@/components/portaria/PortariaMovimentacoesPanel'
import {
  FileText, Search, AlertTriangle, CheckCircle, XCircle,
  Activity, Code, Camera, Cpu, Calendar, ArrowRightLeft,
  Wifi, WifiOff, RefreshCw, Settings, Server, Clock, Trash2
} from 'lucide-react'

const ACCENT = '#06b6d4'

type ActiveTab = 'movimentacoes' | 'acessos' | 'fila'

const getTodayBRT = () => {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande' }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

export default function PortariaLogsPage() {
  const isMobile = useIsMobile()
  const [activeTab, setActiveTab] = useState<ActiveTab>('movimentacoes')

  // Sincronizar ?tab= da URL sem precisar de Suspense boundary
  useEffect(() => {
    if (typeof window === 'undefined') return
    const tab = new URLSearchParams(window.location.search).get('tab')
    if (tab === 'acessos' || tab === 'movimentacoes' || tab === 'fila') {
      setActiveTab(tab)
    }
  }, [])

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab)
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.set('tab', tab)
      window.history.replaceState({}, '', url.toString())
    }
  }

  // ── Estados da aba Passagens na Catraca (portaria_eventos) ──
  const [busca, setBusca] = useState('')
  const [filtroStatus, setFiltroStatus] = useState('Todos')
  const [filtroTipo, setFiltroTipo] = useState('Todos')
  const [filtroData, setFiltroData] = useState(getTodayBRT())
  const [expandedPayload, setExpandedPayload] = useState<string | null>(null)
  const [loadedPhotos, setLoadedPhotos] = useState<Record<string, string>>({})
  const [loadingPhotoId, setLoadingPhotoId] = useState<string | null>(null)

  const formatDateTimeUTC = (dateStr: string) => {
    if (!dateStr) return '—'
    const d = new Date(dateStr)
    const day = String(d.getUTCDate()).padStart(2, '0')
    const month = String(d.getUTCMonth() + 1).padStart(2, '0')
    const year = d.getUTCFullYear()
    const h = String(d.getUTCHours()).padStart(2, '0')
    const m = String(d.getUTCMinutes()).padStart(2, '0')
    const s = String(d.getUTCSeconds()).padStart(2, '0')
    return `${day}/${month}/${year} ${h}:${m}:${s}`
  }

  const handleExpand = async (id: string) => {
    if (expandedPayload === id) {
      setExpandedPayload(null)
      return
    }
    setExpandedPayload(id)
    if (!loadedPhotos[id]) {
      setLoadingPhotoId(id)
      try {
        const res = await fetch(`/api/portaria/eventos?id=${id}`)
        const json = await res.json()
        const fetchedPhoto = json.data?.[0]?.foto_captura || ''
        setLoadedPhotos(prev => ({ ...prev, [id]: fetchedPhoto }))
      } catch (err) {
        console.error('Erro ao buscar foto de captura:', err)
      } finally {
        setLoadingPhotoId(null)
      }
    }
  }

  const { data: eventosRes, isLoading } = useApiQuery<{ data: any[] }>(
    ['portaria-logs', filtroData, filtroStatus, filtroTipo],
    '/api/portaria/eventos',
    {
      data_inicio: `${filtroData}T00:00:00`,
      data_fim: `${filtroData}T23:59:59`,
      limit: '1000',
      ...(filtroStatus !== 'Todos' ? { status: filtroStatus } : {}),
      ...(filtroTipo !== 'Todos' ? { tipo: filtroTipo } : {}),
    },
    { staleTime: 15000, enabled: activeTab === 'acessos' }
  )
  const eventos = eventosRes?.data || []

  const filtered = useMemo(() => {
    let list = eventos
    if (filtroTipo !== 'Todos') {
      list = list.filter(e => (e.tipo || 'entrada').toLowerCase() === filtroTipo.toLowerCase())
    }
    if (!busca) return list
    const q = busca.toLowerCase()
    return list.filter(e =>
      (e.aluno_nome || '').toLowerCase().includes(q) ||
      (e.user_id_equipamento || '').includes(q) ||
      (e.dispositivo_nome || '').toLowerCase().includes(q) ||
      (e.status || '').includes(q) ||
      (e.tipo || '').includes(q)
    )
  }, [eventos, busca, filtroTipo])

  const statusCounts = useMemo(() => ({
    total: eventos.length,
    entradas: eventos.filter(e => (e.tipo || 'entrada') === 'entrada' && e.status === 'sucesso').length,
    saidas: eventos.filter(e => e.tipo === 'saida' && e.status === 'sucesso').length,
    falha: eventos.filter(e => e.status === 'falha' || e.status === 'negado').length,
    inconsistencia: eventos.filter(e => e.status === 'inconsistencia').length,
  }), [eventos])

  const statusBadge = (st: string) => {
    if (st === 'sucesso') return { bg: 'rgba(16,185,129,0.06)', border: 'rgba(16,185,129,0.2)', color: '#10b981', label: '✅ Sucesso' }
    if (st === 'negado') return { bg: 'rgba(244,63,94,0.08)', border: 'rgba(244,63,94,0.25)', color: '#e11d48', label: '🚫 Negado / Bloqueado' }
    if (st === 'falha') return { bg: 'rgba(244,63,94,0.06)', border: 'rgba(244,63,94,0.2)', color: '#f43f5e', label: '❌ Falha' }
    return { bg: 'rgba(245,158,11,0.06)', border: 'rgba(245,158,11,0.2)', color: '#f59e0b', label: '⚠️ Inconsistência' }
  }

  // ── Estados da aba Fila & Saúde dos Leitores ──
  const [queueHealthLoading, setQueueHealthLoading] = useState(false)
  const [queueDevices, setQueueDevices] = useState<any[]>([])
  const [queueItems, setQueueItems] = useState<any[]>([])
  const [queueSummary, setQueueSummary] = useState<any>(null)
  const [processingQueue, setProcessingQueue] = useState(false)
  const [queueActionMsg, setQueueActionMsg] = useState<string | null>(null)

  const fetchQueueHealth = useCallback(async () => {
    setQueueHealthLoading(true)
    try {
      const res = await apiFetch('/api/portaria/movimentacoes?include_queue=1&limit=1&periodo=hoje', {
        cache: 'no-store',
      })
      const json = await res.json().catch(() => ({}))
      if (res.ok) {
        setQueueDevices(json.dispositivos || [])
        setQueueItems(json.queueItems || [])
        setQueueSummary(json.summary || null)
      }
    } finally {
      setQueueHealthLoading(false)
    }
  }, [])

  useEffect(() => {
    if (activeTab === 'fila') {
      fetchQueueHealth()
    }
  }, [activeTab, fetchQueueHealth])

  const handleProcessQueue = async () => {
    setProcessingQueue(true)
    setQueueActionMsg(null)
    try {
      const res = await apiFetch('/api/portaria/processar-fila', { method: 'POST' })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Erro ao processar fila')
      }
      if (res.body) {
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''
          for (const line of lines) {
            if (!line.trim()) continue
            try {
              const evt = JSON.parse(line)
              if (evt.status === 'completed') {
                setQueueActionMsg(evt.message || 'Processamento finalizado.')
              }
            } catch {}
          }
        }
      }
      await fetchQueueHealth()
    } catch (err: any) {
      setQueueActionMsg(err?.message || 'Erro ao processar fila.')
    } finally {
      setProcessingQueue(false)
    }
  }

  const [deletingQueueKey, setDeletingQueueKey] = useState<string | null>(null)

  const handleDeleteQueueItem = async (q: any) => {
    const key = `${q.aluno_id}|${q.dispositivo_id}`
    setDeletingQueueKey(key)
    setQueueActionMsg(null)
    try {
      const params = new URLSearchParams({ aluno_id: String(q.aluno_id) })
      if (q.dispositivo_id) params.set('dispositivo_id', String(q.dispositivo_id))
      const res = await apiFetch(`/api/portaria/sync-queue?${params.toString()}`, { method: 'DELETE' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Erro ao excluir envio da fila')
      setQueueActionMsg(`Envio de ${q.aluno_nome} removido da fila (${json.removedCount ?? 1} item).`)
      await fetchQueueHealth()
    } catch (err: any) {
      setQueueActionMsg(err?.message || 'Erro ao excluir envio da fila.')
    } finally {
      setDeletingQueueKey(null)
    }
  }

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 44, height: 44, borderRadius: 13,
            background: `linear-gradient(135deg, ${ACCENT}, #0891b2)`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: `0 4px 15px ${ACCENT}30`,
            flexShrink: 0
          }}>
            <ArrowRightLeft size={20} color="#fff" />
          </div>
          <div>
            <h1 style={{ fontFamily: 'Outfit,sans-serif', fontWeight: 900, fontSize: isMobile ? 20 : 24, margin: 0, letterSpacing: '-0.02em', color: '#0f172a' }}>
              Central de Logs & Movimentações (ERP ⇄ Catraca)
            </h1>
            <p style={{ fontSize: isMobile ? 11.5 : 12.5, color: '#64748b', margin: 0 }}>
              Auditoria bidirecional de sincronizações, fotos, comandos, passagens e fila dos leitores ControliD iDFace
            </p>
          </div>
        </div>

        <Link
          href="/portaria/configuracoes"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            padding: '9px 16px',
            borderRadius: 11,
            background: 'hsl(var(--bg-elevated))',
            border: '1px solid hsl(var(--border-subtle))',
            color: 'hsl(var(--text-primary))',
            fontSize: 12.5,
            fontWeight: 700,
            textDecoration: 'none',
          }}
        >
          <Settings size={14} color={ACCENT} />
          Configurações da Portaria
        </Link>
      </div>

      {/* Accessible Tablist */}
      <div
        role="tablist"
        aria-label="Seções de logs da portaria"
        className="portaria-logs-tablist"
      >
        <button
          type="button"
          role="tab"
          id="tab-movimentacoes"
          aria-selected={activeTab === 'movimentacoes'}
          onClick={() => handleSelectTab('movimentacoes')}
          className="portaria-logs-tab"
        >
          <ArrowRightLeft size={15} />
          <span>Movimentações ERP ⇄ Catraca</span>
        </button>

        <button
          type="button"
          role="tab"
          id="tab-acessos"
          aria-selected={activeTab === 'acessos'}
          onClick={() => handleSelectTab('acessos')}
          className="portaria-logs-tab"
        >
          <FileText size={15} />
          <span>Passagens na Catraca (Acessos)</span>
        </button>

        <button
          type="button"
          role="tab"
          id="tab-fila"
          aria-selected={activeTab === 'fila'}
          onClick={() => handleSelectTab('fila')}
          className="portaria-logs-tab"
        >
          <Server size={15} />
          <span>Fila & Saúde dos Leitores</span>
        </button>
      </div>

      {/* TAB 1: Movimentações ERP ⇄ Catraca */}
      <div
        role="tabpanel"
        aria-labelledby="tab-movimentacoes"
        hidden={activeTab !== 'movimentacoes'}
      >
        {activeTab === 'movimentacoes' && <PortariaMovimentacoesPanel />}
      </div>

      {/* TAB 2: Passagens na Catraca (portaria_eventos) */}
      <div
        role="tabpanel"
        aria-labelledby="tab-acessos"
        hidden={activeTab !== 'acessos'}
      >
        {activeTab === 'acessos' && (
          <div>
            {/* Status summary */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: isMobile ? 8 : 12,
              marginBottom: 20
            }}>
              {[
                { label: 'Total Hoje', value: statusCounts.total, color: 'hsl(var(--text-primary))', icon: <FileText size={14} /> },
                { label: 'Entradas', value: statusCounts.entradas, color: '#10b981', icon: <CheckCircle size={14} /> },
                { label: 'Saídas (Catraca)', value: statusCounts.saidas, color: '#a855f7', icon: <Activity size={14} /> },
                { label: 'Falhas / Bloqueados', value: statusCounts.falha, color: '#f43f5e', icon: <XCircle size={14} /> },
                { label: 'Inconsistências', value: statusCounts.inconsistencia, color: '#f59e0b', icon: <AlertTriangle size={14} /> },
              ].map((s, idx) => (
                <div key={s.label} style={{
                  padding: isMobile ? '10px 14px' : '10px 18px',
                  borderRadius: 12,
                  background: 'hsl(var(--bg-elevated))',
                  border: '1px solid hsl(var(--border-subtle))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  boxShadow: '0 2px 8px rgba(0,0,0,0.01)',
                  gridColumn: isMobile && idx === 0 ? 'span 2' : undefined
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <div style={{ color: s.color, display: 'flex', alignItems: 'center', flexShrink: 0 }}>{s.icon}</div>
                    <span style={{ fontSize: isMobile ? 10 : 11, fontWeight: 700, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: 0.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {s.label}
                    </span>
                  </div>
                  <span style={{ fontSize: 16, fontWeight: 900, fontFamily: 'Outfit,sans-serif', color: s.color, flexShrink: 0 }}>
                    {s.value}
                  </span>
                </div>
              ))}
            </div>

            {/* Toolbar */}
            <div style={{
              display: 'flex',
              flexDirection: isMobile ? 'column' : 'row',
              gap: 10,
              marginBottom: 16,
              padding: isMobile ? '12px 14px' : '10px 16px',
              borderRadius: 14,
              background: 'hsl(var(--bg-elevated))',
              border: '1px solid hsl(var(--border-subtle))',
            }}>
              <div style={{ position: 'relative', flex: 1, minWidth: isMobile ? 'auto' : 240, width: '100%' }}>
                <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'hsl(var(--text-muted))' }} />
                <input
                  className="form-input"
                  placeholder="Buscar por aluno, código, dispositivo..."
                  value={busca}
                  onChange={e => setBusca(e.target.value)}
                  style={{ width: '100%', paddingLeft: 36, height: 40, borderRadius: 10, fontSize: 13 }}
                />
              </div>
              <div style={{ display: isMobile ? 'grid' : 'flex', gridTemplateColumns: isMobile ? '1fr 1fr' : undefined, gap: 8, width: isMobile ? '100%' : 'auto' }}>
                <input
                  type="date"
                  className="form-input"
                  value={filtroData}
                  onChange={e => setFiltroData(e.target.value)}
                  style={{ height: 40, borderRadius: 10, fontSize: 12, fontWeight: 700, paddingLeft: 8, paddingRight: 8, gridColumn: isMobile ? 'span 2' : undefined }}
                />
                <select
                  className="form-input"
                  value={filtroStatus}
                  onChange={e => setFiltroStatus(e.target.value)}
                  style={{ height: 40, borderRadius: 10, fontSize: 12, fontWeight: 700, minWidth: isMobile ? 'auto' : 150, width: '100%' }}
                >
                  <option value="Todos">Status: Todos</option>
                  <option value="sucesso">Sucesso</option>
                  <option value="negado">Negado / Bloqueado</option>
                  <option value="falha">Falha</option>
                  <option value="inconsistencia">Inconsistência</option>
                </select>
                <select
                  className="form-input"
                  value={filtroTipo}
                  onChange={e => setFiltroTipo(e.target.value)}
                  style={{ height: 40, borderRadius: 10, fontSize: 12, fontWeight: 700, minWidth: isMobile ? 'auto' : 150, width: '100%' }}
                >
                  <option value="Todos">Sentidos: Todos</option>
                  <option value="entrada">🟢 Entradas</option>
                  <option value="saida">🚪 Saídas</option>
                </select>
              </div>
            </div>

            {/* Log entries */}
            <div style={{
              background: 'hsl(var(--bg-elevated))',
              border: '1px solid hsl(var(--border-subtle))',
              borderRadius: 18, overflow: 'hidden',
              boxShadow: '0 4px 20px rgba(0,0,0,0.01)'
            }}>
              {!isMobile && (
                <div style={{
                  display: 'grid', gridTemplateColumns: '150px 75px 1.2fr 1fr 1fr 100px 125px 40px',
                  gap: 12, padding: '14px 20px',
                  borderBottom: '1px solid hsl(var(--border-subtle))',
                  background: 'hsl(var(--bg-base))'
                }}>
                  {['HORÁRIO PING', 'ID LEITOR', 'ALUNO IDENTIFICADO', 'TURMA', 'DISPOSITIVO', 'SENTIDO', 'STATUS EVENTO', 'AÇÃO'].map(h => (
                    <div key={h} style={{ fontSize: 10, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: 1 }}>{h}</div>
                  ))}
                </div>
              )}

              {isLoading ? (
                <div style={{ textAlign: 'center', padding: 64, color: 'hsl(var(--text-muted))' }}>
                  <Activity size={24} style={{ margin: '0 auto 8px', animation: 'spin 1s linear infinite' }} />
                  <div style={{ fontSize: 13, fontWeight: 600 }}>Varrendo arquivos de log...</div>
                </div>
              ) : filtered.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 64, color: 'hsl(var(--text-muted))' }}>
                  <FileText size={32} style={{ margin: '0 auto 8px', opacity: 0.3 }} />
                  <div style={{ fontSize: 13 }}>Nenhum log de conexão registrado para a data escolhida.</div>
                </div>
              ) : (
                <div style={{ maxHeight: isMobile ? 650 : 520, overflow: 'auto' }}>
                  {filtered.map((e, i) => {
                    const badge = statusBadge(e.status)
                    const isExpanded = expandedPayload === e.id
                    const nomeTurma = e.aluno_turma ? (e.aluno_turma.includes(' - ') ? e.aluno_turma.split(' - ')[1] : e.aluno_turma) : '—'
                    const isSaida = e.tipo === 'saida' || (e.dispositivo_nome && /sa[ií]da/i.test(e.dispositivo_nome))
                    return (
                      <div key={e.id || i} style={{ borderBottom: '1px solid hsl(var(--border-subtle))' }}>
                        {isMobile ? (
                          <div
                            style={{
                              padding: '13px 15px',
                              cursor: 'pointer',
                              background: e.status !== 'sucesso' ? badge.bg : 'transparent',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 9,
                              transition: 'background 0.15s',
                            }}
                            onClick={() => handleExpand(e.id)}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                              <div style={{ fontSize: 11, fontFamily: 'monospace', color: 'hsl(var(--text-secondary))', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                                <Calendar size={12} color={ACCENT} />
                                {formatDateTimeUTC(e.data_hora)}
                              </div>
                              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                <span style={{
                                  display: 'inline-flex', alignItems: 'center', gap: 3,
                                  fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 6,
                                  background: isSaida ? 'rgba(168,85,247,0.1)' : 'rgba(16,185,129,0.08)',
                                  border: `1px solid ${isSaida ? 'rgba(168,85,247,0.25)' : 'rgba(16,185,129,0.2)'}`,
                                  color: isSaida ? '#a855f7' : '#10b981',
                                }}>
                                  {isSaida ? '🚪 Saída' : '🟢 Entrada'}
                                </span>
                                <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 6, background: badge.bg, border: `1px solid ${badge.border}`, color: badge.color }}>
                                  {badge.label}
                                </span>
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                              <div style={{ fontSize: 13.5, fontWeight: 800, color: 'hsl(var(--text-primary))', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {e.aluno_nome || 'Não identificado'}
                              </div>
                              <span style={{ fontSize: 10.5, fontWeight: 700, color: 'hsl(var(--text-secondary))', background: 'hsl(var(--bg-base))', padding: '2px 8px', borderRadius: 6, flexShrink: 0, border: '1px solid hsl(var(--border-subtle))' }}>
                                {nomeTurma}
                              </span>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: 'hsl(var(--text-muted))', borderTop: '1px solid hsl(var(--border-subtle))', paddingTop: 8 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontWeight: 800, color: ACCENT, fontFamily: 'monospace' }}>ID {e.user_id_equipamento || '—'}</span>
                                <span>·</span>
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 140, whiteSpace: 'nowrap' }}>{e.dispositivo_nome || 'Catraca'}</span>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: isExpanded ? ACCENT : 'hsl(var(--text-muted))', fontWeight: 800, fontSize: 11 }}>
                                <span>{isExpanded ? 'Ocultar' : 'Detalhes & Foto'}</span>
                                <Code size={13} style={{ transform: isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div
                            style={{
                              display: 'grid', gridTemplateColumns: '150px 75px 1.2fr 1fr 1fr 100px 125px 40px',
                              gap: 12, padding: '11px 20px', alignItems: 'center',
                              transition: 'background 0.15s', cursor: 'pointer',
                              background: e.status !== 'sucesso' ? badge.bg : 'transparent',
                            }}
                            onClick={() => handleExpand(e.id)}
                            onMouseEnter={ev => {
                              if (e.status === 'sucesso') ev.currentTarget.style.background = 'hsl(var(--bg-base))'
                            }}
                            onMouseLeave={ev => {
                              if (e.status === 'sucesso') ev.currentTarget.style.background = 'transparent'
                            }}
                          >
                            <div style={{ fontSize: 11.5, fontFamily: 'monospace', color: 'hsl(var(--text-secondary))', fontWeight: 600 }}>
                              {formatDateTimeUTC(e.data_hora)}
                            </div>
                            <div style={{ fontSize: 12, fontWeight: 800, color: ACCENT, fontFamily: 'monospace' }}>
                              {e.user_id_equipamento || '—'}
                            </div>
                            <div style={{ fontSize: 13, fontWeight: 800, color: 'hsl(var(--text-primary))', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {e.aluno_nome || 'Não identificado'}
                            </div>
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'hsl(var(--text-secondary))', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {nomeTurma}
                            </div>
                            <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {e.dispositivo_nome || '—'}
                            </div>
                            <div>
                              <span style={{
                                display: 'inline-flex', alignItems: 'center', gap: 4,
                                fontSize: 10, fontWeight: 800, padding: '3px 8px', borderRadius: 6,
                                background: isSaida ? 'rgba(168,85,247,0.1)' : 'rgba(16,185,129,0.08)',
                                border: `1px solid ${isSaida ? 'rgba(168,85,247,0.25)' : 'rgba(16,185,129,0.2)'}`,
                                color: isSaida ? '#a855f7' : '#10b981',
                              }}>
                                {isSaida ? '🚪 Saída' : '🟢 Entrada'}
                              </span>
                            </div>
                            <div>
                              <span style={{ display: 'block', fontSize: 10.5, fontWeight: 800, padding: '3px 8px', borderRadius: 6, background: badge.bg, border: `1px solid ${badge.border}`, color: badge.color, textAlign: 'center' }}>
                                {badge.label}
                              </span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'center' }}>
                              <Code size={14} style={{ color: isExpanded ? ACCENT : 'hsl(var(--text-muted))', transform: isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                            </div>
                          </div>
                        )}

                        {isExpanded && (
                          <div style={{
                            padding: '20px 24px', background: 'hsl(var(--bg-base))',
                            borderTop: '1px solid hsl(var(--border-subtle))',
                            borderBottom: '1px solid hsl(var(--border-subtle))',
                            animation: 'slideIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                            display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20
                          }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                              <div style={{ fontSize: 10, fontWeight: 900, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: 1, display: 'flex', alignItems: 'center', gap: 6 }}>
                                <Camera size={13} color={ACCENT} /> Comparação Facial (Oficial ERP vs Catraca)
                              </div>
                              <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                                <div style={{ textAlign: 'center' }}>
                                  <div style={{
                                    width: 90, height: 115, borderRadius: 12,
                                    background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    overflow: 'hidden', position: 'relative', boxShadow: '0 4px 10px rgba(0,0,0,0.05)'
                                  }}>
                                    {e.aluno_foto ? (
                                      <img src={e.aluno_foto} alt="Official ERP" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                    ) : (
                                      <div style={{ fontSize: 9, color: 'hsl(var(--text-muted))', fontWeight: 700 }}>Sem Foto</div>
                                    )}
                                    <span style={{ position: 'absolute', bottom: 4, left: 4, right: 4, background: 'rgba(0,0,0,0.6)', color: '#fff', fontSize: 7.5, padding: '1px 0', borderRadius: 3, fontWeight: 800, textAlign: 'center' }}>
                                      ERP OFICIAL
                                    </span>
                                  </div>
                                </div>

                                <div style={{ textAlign: 'center' }}>
                                  <div style={{
                                    width: 90, height: 115, borderRadius: 12,
                                    background: 'hsl(var(--bg-elevated))', border: `2px solid ${ACCENT}`,
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    overflow: 'hidden', position: 'relative', boxShadow: `0 4px 12px ${ACCENT}15`
                                  }}>
                                    {loadingPhotoId === e.id ? (
                                      <div style={{ textAlign: 'center', color: 'hsl(var(--text-muted))' }}>
                                        <Activity size={14} style={{ animation: 'spin 1s linear infinite', marginBottom: 2 }} />
                                        <span style={{ fontSize: 8, fontWeight: 700 }}>Buscando...</span>
                                      </div>
                                    ) : loadedPhotos[e.id] ? (
                                      <img src={loadedPhotos[e.id]} alt="iDFace Capture" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                    ) : (
                                      <div style={{ textAlign: 'center', color: 'hsl(var(--text-muted))' }}>
                                        <Camera size={16} style={{ opacity: 0.4, margin: '0 auto 2px' }} />
                                        <span style={{ fontSize: 8, fontWeight: 700 }}>Sem Foto</span>
                                      </div>
                                    )}
                                    <span style={{ position: 'absolute', bottom: 4, left: 4, right: 4, background: ACCENT, color: '#fff', fontSize: 7.5, padding: '1px 0', borderRadius: 3, fontWeight: 800, textAlign: 'center' }}>
                                      CATRACA LIVE
                                    </span>
                                  </div>
                                </div>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 150 }}>
                                  <div>
                                    <div style={{ fontSize: 13, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                                      {e.aluno_nome || 'Acesso Recusado'}
                                    </div>
                                    <div style={{ fontSize: 10, color: 'hsl(var(--text-muted))', marginTop: 2 }}>
                                      Turma: {e.aluno_turma || 'Sem turma'} · Turno: {e.aluno_turno || 'Todos'}
                                    </div>
                                    <div style={{ fontSize: 9.5, color: 'hsl(var(--text-muted))', marginTop: 1 }}>
                                      ID iDFace: {e.user_id_equipamento}
                                    </div>
                                  </div>

                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                    <span style={{ fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 5, background: 'hsl(var(--bg-elevated))', color: ACCENT }}>
                                      🎯 Confiança: {e.confianca || 98}%
                                    </span>
                                    <span style={{ fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 5, background: 'hsl(var(--bg-elevated))', color: '#10b981' }}>
                                      🔓 Relé: OK
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                              <div style={{ fontSize: 10, fontWeight: 900, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: 1, display: 'flex', alignItems: 'center', gap: 6 }}>
                                <Cpu size={13} color="#f59e0b" /> Payload Recebido (JSON HTTP Post)
                              </div>
                              <pre style={{
                                background: '#090d16', border: '1px solid #111b2d',
                                borderRadius: 14, padding: 14, overflow: 'auto',
                                maxHeight: 140, fontFamily: 'monospace', fontSize: 10.5,
                                color: '#00ffcc', margin: 0, lineHeight: 1.4
                              }}>
                                {JSON.stringify(e.payload_raw, null, 2)}
                              </pre>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* TAB 3: Fila & Saúde dos Leitores */}
      <div
        role="tabpanel"
        aria-labelledby="tab-fila"
        hidden={activeTab !== 'fila'}
      >
        {activeTab === 'fila' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ fontSize: 12.5, color: 'hsl(var(--text-muted))', fontWeight: 600 }}>
                Estado atual da fila <code style={{ fontSize: 11 }}>portaria_sync</code> e comunicação dos leitores físicos.
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={fetchQueueHealth}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    padding: '8px 14px', borderRadius: 10, fontSize: 12, fontWeight: 700,
                    background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))',
                    cursor: 'pointer'
                  }}
                >
                  <RefreshCw size={13} className={queueHealthLoading ? 'animate-spin' : ''} />
                  Atualizar Saúde
                </button>
                <button
                  type="button"
                  onClick={handleProcessQueue}
                  disabled={processingQueue || ((queueSummary?.filaPendentes || 0) + (queueSummary?.filaErros || 0) === 0)}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    padding: '8px 16px', borderRadius: 10, fontSize: 12, fontWeight: 800,
                    background: `linear-gradient(135deg, ${ACCENT}, #0891b2)`,
                    border: 'none', color: '#fff', cursor: 'pointer',
                    opacity: processingQueue || ((queueSummary?.filaPendentes || 0) + (queueSummary?.filaErros || 0) === 0) ? 0.55 : 1
                  }}
                >
                  <Activity size={13} />
                  {processingQueue ? 'Transmitindo...' : 'Processar Fila Agora'}
                </button>
              </div>
            </div>

            {queueActionMsg && (
              <div style={{
                padding: '10px 14px', borderRadius: 10,
                background: 'rgba(6, 182, 212, 0.1)', border: '1px solid rgba(6, 182, 212, 0.3)',
                color: '#0891b2', fontSize: 12.5, fontWeight: 700
              }}>
                {queueActionMsg}
              </div>
            )}

            {/* Dispositivos */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
              {queueDevices.map(dev => {
                const online = dev.status === 'online'
                return (
                  <div
                    key={dev.id}
                    style={{
                      padding: 16,
                      borderRadius: 16,
                      background: 'hsl(var(--bg-elevated))',
                      border: `1px solid ${online ? 'rgba(16,185,129,0.3)' : 'rgba(244,63,94,0.28)'}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ fontSize: 13.5, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>{dev.nome}</div>
                      <span
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 4,
                          fontSize: 10.5, fontWeight: 800, padding: '3px 8px', borderRadius: 6,
                          background: online ? 'rgba(16,185,129,0.1)' : 'rgba(244,63,94,0.1)',
                          color: online ? '#059669' : '#e11d48',
                        }}
                      >
                        {online ? <Wifi size={11} /> : <WifiOff size={11} />}
                        {online ? 'Online' : 'Offline'}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, fontFamily: 'monospace', color: 'hsl(var(--text-muted))' }}>
                      IP: {dev.ip || '—'}:{dev.porta || 80} · ID: {dev.id}
                    </div>
                    <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Clock size={11} />
                      Última comunicação:{' '}
                      {dev.ultima_comunicacao
                        ? new Intl.DateTimeFormat('pt-BR', {
                            timeZone: 'America/Campo_Grande',
                            dateStyle: 'short',
                            timeStyle: 'medium',
                          }).format(new Date(dev.ultima_comunicacao))
                        : 'Nunca'}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Resumo da Fila */}
            {queueSummary && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                <div style={{ padding: '12px 16px', borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase' }}>Pendentes na Fila</div>
                  <div style={{ fontSize: 20, fontWeight: 900, color: '#d97706', fontFamily: 'Outfit, sans-serif' }}>{queueSummary.filaPendentes}</div>
                </div>
                <div style={{ padding: '12px 16px', borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase' }}>Com Erro de Envio</div>
                  <div style={{ fontSize: 20, fontWeight: 900, color: '#e11d48', fontFamily: 'Outfit, sans-serif' }}>{queueSummary.filaErros}</div>
                </div>
                <div style={{ padding: '12px 16px', borderRadius: 12, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))' }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase' }}>Sincronizados</div>
                  <div style={{ fontSize: 20, fontWeight: 900, color: '#059669', fontFamily: 'Outfit, sans-serif' }}>{queueSummary.filaSincronizados}</div>
                </div>
              </div>
            )}

            {/* Itens Pendentes / Erro */}
            <div style={{
              background: 'hsl(var(--bg-elevated))',
              border: '1px solid hsl(var(--border-subtle))',
              borderRadius: 16,
              overflow: 'hidden'
            }}>
              <div style={{ padding: '12px 18px', borderBottom: '1px solid hsl(var(--border-subtle))', fontSize: 12, fontWeight: 800 }}>
                Pendências e Erros Aguardando Sincronização ({queueItems.length})
              </div>
              {queueItems.length === 0 ? (
                <div style={{ padding: 36, textAlign: 'center', fontSize: 13, color: '#059669', fontWeight: 700 }}>
                  ✅ Fila 100% sincronizada! Nenhuma pendência ou erro ativo.
                </div>
              ) : (
                <div style={{ maxHeight: 420, overflowY: 'auto' }}>
                  {queueItems.map((q, idx) => (
                    <div
                      key={`${q.aluno_id}-${q.dispositivo_id}-${idx}`}
                      style={{
                        padding: '11px 18px',
                        borderBottom: '1px solid hsl(var(--border-subtle))',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 10,
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                          {q.aluno_nome} <span style={{ color: ACCENT, fontFamily: 'monospace', fontSize: 11.5 }}>#{q.aluno_matricula}</span>
                        </div>
                        <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                          Catraca: <strong>{q.dispositivo_nome}</strong> · {q.erro_detalhe || 'Aguardando envio'}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 800,
                            padding: '3px 9px',
                            borderRadius: 6,
                            background: q.status === 'erro' ? 'rgba(244,63,94,0.1)' : 'rgba(245,158,11,0.1)',
                            color: q.status === 'erro' ? '#e11d48' : '#d97706',
                            border: `1px solid ${q.status === 'erro' ? 'rgba(244,63,94,0.28)' : 'rgba(245,158,11,0.28)'}`,
                          }}
                        >
                          {q.status === 'erro' ? 'Erro' : 'Pendente'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteQueueItem(q)}
                          disabled={deletingQueueKey === `${q.aluno_id}|${q.dispositivo_id}`}
                          aria-label={`Excluir envio de ${q.aluno_nome}`}
                          title="Excluir envio da fila"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '4px 9px',
                            borderRadius: 7,
                            background: 'rgba(244,63,94,0.09)',
                            border: '1px solid rgba(244,63,94,0.26)',
                            color: '#e11d48',
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: deletingQueueKey === `${q.aluno_id}|${q.dispositivo_id}` ? 'wait' : 'pointer',
                            opacity: deletingQueueKey === `${q.aluno_id}|${q.dispositivo_id}` ? 0.55 : 1,
                          }}
                        >
                          <Trash2 size={12} />
                          Excluir
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <style>{`
        @keyframes spin { 100% { transform: rotate(360deg); } }
        @keyframes slideIn { from { height: 0; opacity: 0; } to { height: auto; opacity: 1; } }
        .portaria-logs-tablist {
          display: flex;
          overflow-x: auto;
          gap: 4px;
          border-bottom: 1px solid hsl(var(--border-subtle));
          margin-bottom: 20px;
          padding-bottom: 0;
        }
        .portaria-logs-tab {
          position: relative;
          flex: none;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 12px 16px;
          background: transparent;
          border: none;
          cursor: pointer;
          font-size: 13px;
          font-weight: 700;
          color: hsl(var(--text-muted));
          white-space: nowrap;
        }
        .portaria-logs-tab[aria-selected="true"] {
          color: ${ACCENT};
        }
        .portaria-logs-tab[aria-selected="true"]::after {
          content: "";
          position: absolute;
          inset: auto 0 0;
          border-block-end: 3px solid ${ACCENT};
        }
      `}</style>
    </div>
  )
}

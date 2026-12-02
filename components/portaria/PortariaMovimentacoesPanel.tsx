'use client'

import React, { useState, useEffect, useCallback, useRef, useId } from 'react'
import Link from 'next/link'
import { apiFetch } from '@/lib/api/apiClient'
import {
  ArrowRight, ArrowLeft, ArrowRightLeft, Cpu, RefreshCw, Search,
  CheckCircle2, AlertTriangle, XCircle, Eye, Download, Trash2,
  Camera, UserPlus, UserMinus, ShieldAlert, Terminal, Settings,
  Activity, Clock, ChevronLeft, ChevronRight, Copy, Check, X,
  ExternalLink, Wifi, Play, Pause
} from 'lucide-react'

const ACCENT = '#06b6d4'

export interface PortariaDispositivoAlvoItem {
  id?: string | null
  nome: string
  ip?: string | null
  status?: string | null
  detalhe?: string | null
  estadoAtualFila?: 'sincronizado' | 'pendente' | 'erro' | string | null
  ultimaSyncAtual?: string | null
  erroAtualFila?: string | null
  fotoEnviadaAtual?: boolean | null
}

export interface PortariaMovimentacaoItem {
  id: string
  dataHora: string
  atorNome: string
  atorPerfil: string
  acao: string
  titulo: string
  descricao: string
  status: 'sucesso' | 'aviso' | 'erro'
  origem: string
  direcao: 'erp_para_catraca' | 'catraca_para_erp' | 'bidirecional' | 'interno'
  categoria: string
  dispositivoId: string | null
  dispositivoNome: string | null
  dispositivoIp: string | null
  dispositivos?: PortariaDispositivoAlvoItem[]
  estadoAtualResumo?: 'sincronizado' | 'aguardando_fila' | 'erro_fila' | null
  alunoId: string | null
  alunoNome: string | null
  numericId: string | number | null
  registroId: string | null
  nomeRelacionado: string | null
  antes: any
  depois: any
  detalhes: any
}

interface SummaryData {
  total: number
  erpParaCatraca: number
  catracaParaErp: number
  bidirecional: number
  sucesso: number
  aviso: number
  erro: number
  filaPendentes: number
  filaErros: number
  filaSincronizados: number
  dispositivosOnline: number
  dispositivosTotal: number
}

interface DispositivoLite {
  id: string
  nome: string
  ip: string
  status: string
}

interface PortariaMovimentacoesPanelProps {
  compact?: boolean
  refreshTrigger?: number
  onQueueChanged?: () => void
}

function formatDateTimeCampoGrande(iso: string): string {
  if (!iso) return '—'
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return iso
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Campo_Grande',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d)
  } catch {
    return iso
  }
}

function formatRelativeTime(iso: string): string {
  if (!iso) return ''
  const ms = Date.now() - new Date(iso).getTime()
  if (isNaN(ms) || ms < 0) return 'agora'
  const sec = Math.floor(ms / 1000)
  if (sec < 60) return `há ${sec}s`
  const min = Math.floor(sec / 60)
  if (min < 60) return `há ${min}min`
  const h = Math.floor(min / 60)
  if (h < 24) return `há ${h}h`
  const days = Math.floor(h / 24)
  return `há ${days}d`
}

function getDirecaoMeta(direcao: string) {
  switch (direcao) {
    case 'erp_para_catraca':
      return {
        label: 'ERP ➔ Catraca',
        short: 'ERP ➔ Catraca',
        color: '#0891b2',
        bg: 'rgba(6, 182, 212, 0.1)',
        border: 'rgba(6, 182, 212, 0.28)',
        icon: <ArrowRight size={12} />,
      }
    case 'catraca_para_erp':
      return {
        label: 'Catraca ➔ ERP',
        short: 'Catraca ➔ ERP',
        color: '#7c3aed',
        bg: 'rgba(139, 92, 246, 0.1)',
        border: 'rgba(139, 92, 246, 0.28)',
        icon: <ArrowLeft size={12} />,
      }
    case 'bidirecional':
      return {
        label: 'Bidirecional',
        short: 'ERP ⇄ Catraca',
        color: '#059669',
        bg: 'rgba(16, 185, 129, 0.1)',
        border: 'rgba(16, 185, 129, 0.28)',
        icon: <ArrowRightLeft size={12} />,
      }
    default:
      return {
        label: 'Sistema Interno',
        short: 'Interno',
        color: '#64748b',
        bg: 'rgba(100, 116, 139, 0.1)',
        border: 'rgba(100, 116, 139, 0.25)',
        icon: <Settings size={12} />,
      }
  }
}

function getCategoriaMeta(categoria: string) {
  switch (categoria) {
    case 'cadastro_aluno':
      return { label: 'Cadastro Aluno', icon: <UserPlus size={12} />, color: '#0284c7' }
    case 'exclusao_aluno':
      return { label: 'Exclusão Aluno', icon: <UserMinus size={12} />, color: '#e11d48' }
    case 'foto_facial':
      return { label: 'Foto Facial', icon: <Camera size={12} />, color: '#0891b2' }
    case 'bloqueio_saida':
      return { label: 'Bloqueio Saída', icon: <ShieldAlert size={12} />, color: '#d97706' }
    case 'acesso_passagem':
      return { label: 'Acessos / Passagem', icon: <Activity size={12} />, color: '#7c3aed' }
    case 'comando_hardware':
      return { label: 'Comando Hardware', icon: <Terminal size={12} />, color: '#4f46e5' }
    case 'reconciliacao':
      return { label: 'Reconciliação', icon: <RefreshCw size={12} />, color: '#059669' }
    case 'configuracao':
      return { label: 'Configuração', icon: <Settings size={12} />, color: '#475569' }
    default:
      return { label: 'Fila de Sync', icon: <Cpu size={12} />, color: '#0891b2' }
  }
}

function getStatusMeta(status: string) {
  if (status === 'erro') {
    return {
      label: 'Erro',
      color: '#e11d48',
      bg: 'rgba(244, 63, 94, 0.09)',
      border: 'rgba(244, 63, 94, 0.28)',
      icon: <XCircle size={12} />,
    }
  }
  if (status === 'aviso') {
    return {
      label: 'Aviso / Fila',
      color: '#d97706',
      bg: 'rgba(245, 158, 11, 0.1)',
      border: 'rgba(245, 158, 11, 0.28)',
      icon: <AlertTriangle size={12} />,
    }
  }
  return {
    label: 'Sucesso',
    color: '#059669',
    bg: 'rgba(16, 185, 129, 0.1)',
    border: 'rgba(16, 185, 129, 0.28)',
    icon: <CheckCircle2 size={12} />,
  }
}

function getOrigemLabel(origem: string) {
  switch (origem) {
    case 'web_erp':
      return 'Painel Web ERP'
    case 'daemon_python':
      return 'Daemon Local (.py)'
    case 'webhook_catraca':
      return 'Webhook Catraca'
    case 'push_protocol':
      return 'Push Protocol'
    case 'cron_nuvem':
      return 'Cron Monitoramento'
    case 'api_sync':
      return 'Motor ERP'
    default:
      return origem || 'Sistema'
  }
}

export function PortariaMovimentacoesPanel({
  compact = false,
  refreshTrigger = 0,
  onQueueChanged,
}: PortariaMovimentacoesPanelProps) {
  const [logs, setLogs] = useState<PortariaMovimentacaoItem[]>([])
  const [summary, setSummary] = useState<SummaryData | null>(null)
  const [dispositivos, setDispositivos] = useState<DispositivoLite[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Filters
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [direcao, setDirecao] = useState('todos')
  const [categoria, setCategoria] = useState('todos')
  const [statusFilter, setStatusFilter] = useState('todos')
  const [origemFilter, setOrigemFilter] = useState('todos')
  const [dispositivoId, setDispositivoId] = useState('todos')
  const [periodo, setPeriodo] = useState(compact ? '30' : '7')
  const [dataInicio, setDataInicio] = useState('')
  const [dataFim, setDataFim] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(!compact)

  // Inspector Dialog
  const [selectedLog, setSelectedLog] = useState<PortariaMovimentacaoItem | null>(null)
  const [copiedJson, setCopiedJson] = useState(false)
  const detailDialogRef = useRef<HTMLDialogElement | null>(null)
  const detailTitleId = useId()
  const tableCaptionId = useId()

  // Cleanup Dialog
  const [cleanupDays, setCleanupDays] = useState(90)
  const [cleaningUp, setCleaningUp] = useState(false)
  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null)
  const cleanupDialogRef = useRef<HTMLDialogElement | null>(null)
  const cleanupTitleId = useId()

  // Single Envio Delete Dialog
  const [deleteTarget, setDeleteTarget] = useState<PortariaMovimentacaoItem | null>(null)
  const [cancelarFilaOnDelete, setCancelarFilaOnDelete] = useState(true)
  const [deletingSingle, setDeletingSingle] = useState(false)
  const deleteDialogRef = useRef<HTMLDialogElement | null>(null)
  const deleteTitleId = useId()

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1)
      setDebouncedSearch(search)
    }, 350)
    return () => clearTimeout(t)
  }, [search])

  const fetchMovimentacoes = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    setErrorMsg(null)
    try {
      const params = new URLSearchParams()
      params.set('page', String(page))
      params.set('limit', compact ? '10' : '40')
      params.set('periodo', periodo)
      if (compact) params.set('include_summary', '0')
      if (direcao !== 'todos') params.set('direcao', direcao)
      if (categoria !== 'todos') params.set('categoria', categoria)
      if (statusFilter !== 'todos') params.set('status', statusFilter)
      if (origemFilter !== 'todos') params.set('origem', origemFilter)
      if (dispositivoId !== 'todos') params.set('dispositivo_id', dispositivoId)
      if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim())
      if (periodo === 'custom') {
        if (dataInicio) params.set('data_inicio', dataInicio)
        if (dataFim) params.set('data_fim', dataFim)
      }

      const res = await apiFetch(`/api/portaria/movimentacoes?${params.toString()}`, {
        cache: 'no-store',
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || `Erro HTTP ${res.status}`)
      }
      setLogs(json.logs || [])
      setSummary(json.summary || null)
      if (Array.isArray(json.dispositivos)) setDispositivos(json.dispositivos)
      setTotalPages(json.pagination?.totalPages || 1)
      setTotalCount(json.pagination?.total || 0)
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao carregar movimentações.')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [page, compact, periodo, direcao, categoria, statusFilter, origemFilter, dispositivoId, debouncedSearch, dataInicio, dataFim])

  useEffect(() => {
    fetchMovimentacoes()
  }, [fetchMovimentacoes, refreshTrigger])

  // Auto-refresh when active and tab visible
  useEffect(() => {
    if (!autoRefresh) return
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        fetchMovimentacoes(true)
      }
    }, 15000)
    return () => clearInterval(id)
  }, [autoRefresh, fetchMovimentacoes])

  // Sync native <dialog> for log details
  useEffect(() => {
    const dlg = detailDialogRef.current
    if (!dlg) return
    if (selectedLog) {
      if (!dlg.open) dlg.showModal()
    } else if (dlg.open) {
      dlg.close()
    }
  }, [selectedLog])

  // Light-dismiss fallback for browsers without <dialog closedby="any">
  const attachBackdropDismiss = (
    dlg: HTMLDialogElement | null,
    onDismiss: () => void
  ) => {
    if (!dlg) return
    let pressedOutside = false
    const isOutside = (e: PointerEvent) => {
      const r = dlg.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e)
    }
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) onDismiss()
    }
    dlg.addEventListener('pointerdown', onDown)
    dlg.addEventListener('pointerup', onUp)
    return () => {
      dlg.removeEventListener('pointerdown', onDown)
      dlg.removeEventListener('pointerup', onUp)
    }
  }

  useEffect(() => {
    return attachBackdropDismiss(detailDialogRef.current, () => setSelectedLog(null))
  }, [])

  useEffect(() => {
    return attachBackdropDismiss(cleanupDialogRef.current, () => {
      if (cleanupDialogRef.current?.open) cleanupDialogRef.current.close()
    })
  }, [])

  useEffect(() => {
    const dlg = deleteDialogRef.current
    if (!dlg) return
    if (deleteTarget) {
      if (!dlg.open) dlg.showModal()
    } else if (dlg.open) {
      dlg.close()
    }
  }, [deleteTarget])

  useEffect(() => {
    return attachBackdropDismiss(deleteDialogRef.current, () => setDeleteTarget(null))
  }, [])

  const resolveItemDispositivos = (item: PortariaMovimentacaoItem): PortariaDispositivoAlvoItem[] => {
    const rawList: PortariaDispositivoAlvoItem[] = Array.isArray(item.dispositivos) && item.dispositivos.length > 0
      ? item.dispositivos
      : Array.isArray(item.detalhes?.dispositivos) && item.detalhes.dispositivos.length > 0
        ? item.detalhes.dispositivos
        : []

    if (rawList.length > 0) {
      const seen = new Set<string>()
      const out: PortariaDispositivoAlvoItem[] = []
      for (const d of rawList) {
        if (!d) continue
        const nome = String(d.nome || d.id || d.ip || 'Catraca').trim()
        const ip = d.ip ? String(d.ip).trim() : null
        const id = d.id ? String(d.id).trim() : null
        const key = `${id || ''}|${ip || ''}|${nome.toLowerCase()}`
        if (seen.has(key)) continue
        seen.add(key)
        out.push({
          id,
          nome,
          ip,
          status: d.status ? String(d.status) : null,
          detalhe: d.detalhe ? String(d.detalhe) : null,
          estadoAtualFila: d.estadoAtualFila ?? null,
          ultimaSyncAtual: d.ultimaSyncAtual ?? null,
          erroAtualFila: d.erroAtualFila ?? null,
          fotoEnviadaAtual: typeof d.fotoEnviadaAtual === 'boolean' ? d.fotoEnviadaAtual : null,
        })
      }
      if (out.length > 0) return out
    }

    if (item.dispositivoNome || item.dispositivoIp || item.dispositivoId) {
      return [
        {
          id: item.dispositivoId,
          nome: item.dispositivoNome || item.dispositivoId || item.dispositivoIp || 'Catraca',
          ip: item.dispositivoIp || null,
          status: null,
          detalhe: null,
        },
      ]
    }
    return []
  }

  const getDeviceDirectionPrefix = (direcao: PortariaMovimentacaoItem['direcao']) => {
    if (direcao === 'erp_para_catraca') return 'Para:'
    if (direcao === 'catraca_para_erp') return 'De:'
    return 'Catracas:'
  }

  const getDeviceChipStyle = (status?: string | null) => {
    const s = String(status || '').toLowerCase()
    if (s === 'erro' || s === 'offline' || s === 'falha') {
      return {
        dot: '#e11d48',
        bg: 'rgba(244, 63, 94, 0.08)',
        border: 'rgba(244, 63, 94, 0.25)',
        label: 'Erro',
      }
    }
    if (s === 'aviso' || s === 'fila' || s === 'pendente') {
      return {
        dot: '#d97706',
        bg: 'rgba(245, 158, 11, 0.09)',
        border: 'rgba(245, 158, 11, 0.28)',
        label: 'Fila/Aviso',
      }
    }
    if (s === 'ok' || s === 'online' || s === 'sucesso' || s === 'sincronizado') {
      return {
        dot: '#10b981',
        bg: 'rgba(16, 185, 129, 0.08)',
        border: 'rgba(16, 185, 129, 0.26)',
        label: 'OK',
      }
    }
    return {
      dot: ACCENT,
      bg: 'rgba(6, 182, 212, 0.07)',
      border: 'rgba(6, 182, 212, 0.22)',
      label: status || null,
    }
  }

  const handleExportCsv = () => {
    if (logs.length === 0) return
    const headers = [
      'ID',
      'Data/Hora (MS)',
      'Direcao',
      'Categoria',
      'Acao',
      'Titulo',
      'Descricao',
      'Status',
      'Origem',
      'Ator',
      'Catraca(s) (Nome e IP)',
      'Aluno/Alvo',
      'ID Numerico',
    ]
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const rows = logs.map(l => {
      const targets = resolveItemDispositivos(l)
      const devicesText = targets.length > 0
        ? targets.map(d => (d.ip ? `${d.nome} (${d.ip})` : d.nome)).join(' | ')
        : l.dispositivoNome || l.dispositivoId || ''
      return [
        esc(l.id),
        esc(formatDateTimeCampoGrande(l.dataHora)),
        esc(getDirecaoMeta(l.direcao).label),
        esc(getCategoriaMeta(l.categoria).label),
        esc(l.acao),
        esc(l.titulo),
        esc(l.descricao),
        esc(l.status),
        esc(getOrigemLabel(l.origem)),
        esc(`${l.atorNome} (${l.atorPerfil})`),
        esc(devicesText),
        esc(l.alunoNome || ''),
        esc(l.numericId ?? ''),
      ].join(';')
    })
    const csv = '\uFEFF' + [headers.join(';'), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `movimentacoes_portaria_catraca_${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handleCopyJson = async (item: PortariaMovimentacaoItem) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(item, null, 2))
      setCopiedJson(true)
      setTimeout(() => setCopiedJson(false), 2000)
    } catch {}
  }

  const openDeleteDialog = (item: PortariaMovimentacaoItem) => {
    if (selectedLog?.id === item.id) setSelectedLog(null)
    setCancelarFilaOnDelete(true)
    setDeleteTarget(item)
  }

  const handleConfirmDeleteSingle = async () => {
    if (!deleteTarget) return
    setDeletingSingle(true)
    setCleanupNotice(null)
    try {
      const targetDispositivoIds = resolveItemDispositivos(deleteTarget)
        .map(d => d.id)
        .filter((id): id is string => Boolean(id))

      const res = await apiFetch('/api/portaria/movimentacoes', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: deleteTarget.id,
          cancelarFila: cancelarFilaOnDelete,
          alunoId: deleteTarget.alunoId || null,
          dispositivoIds: targetDispositivoIds.length > 0 ? targetDispositivoIds : null,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Erro ao excluir envio')

      const cancelledCount = Number(json.filaCanceladaCount || 0)
      setCleanupNotice(
        cancelledCount > 0
          ? `Envio excluído e ${cancelledCount} pendência(s) na fila cancelada(s).`
          : 'Envio removido do histórico de movimentações.'
      )
      setDeleteTarget(null)
      await fetchMovimentacoes()
      onQueueChanged?.()
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao excluir envio')
      setDeleteTarget(null)
    } finally {
      setDeletingSingle(false)
    }
  }

  const handleConfirmCleanup = async () => {
    setCleaningUp(true)
    setCleanupNotice(null)
    try {
      const res = await apiFetch('/api/portaria/movimentacoes', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ olderThanDays: cleanupDays }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Erro ao limpar logs')
      setCleanupNotice(`Limpeza concluída: ${json.removidos || 0} registro(s) removido(s).`)
      cleanupDialogRef.current?.close()
      fetchMovimentacoes()
    } catch (err: any) {
      setCleanupNotice(err?.message || 'Falha na limpeza')
    } finally {
      setCleaningUp(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 14 : 18 }}>
      {/* Compact Header (when embedded in /portaria/configuracoes) */}
      {compact && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ArrowRightLeft size={16} color={ACCENT} />
              <h2
                style={{
                  margin: 0,
                  fontSize: 15,
                  fontWeight: 900,
                  fontFamily: 'Outfit, sans-serif',
                  color: 'hsl(var(--text-primary))',
                }}
              >
                Log de Movimentações em Tempo Real (ERP ⇄ Catracas)
              </h2>
            </div>
            <p style={{ margin: '2px 0 0', fontSize: 11.5, color: 'hsl(var(--text-muted))' }}>
              Troca de dados e atualizações cadastrais de alunos (nomes, matrículas, fotos faciais, bloqueio de saída e exclusões) entre ERP e catracas.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <select
              aria-label="Filtrar direção"
              className="form-input"
              value={direcao}
              onChange={e => {
                setPage(1)
                setDirecao(e.target.value)
              }}
              style={{ height: 34, borderRadius: 9, fontSize: 11.5, fontWeight: 700, padding: '0 10px' }}
            >
              <option value="todos">Todas as direções</option>
              <option value="erp_para_catraca">ERP ➔ Catraca</option>
              <option value="catraca_para_erp">Catraca ➔ ERP</option>
              <option value="bidirecional">Bidirecional</option>
            </select>

            <button
              type="button"
              onClick={() => fetchMovimentacoes()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                height: 34,
                padding: '0 12px',
                borderRadius: 9,
                fontSize: 11.5,
                fontWeight: 700,
                background: 'hsl(var(--bg-base))',
                border: '1px solid hsl(var(--border-subtle))',
                color: 'hsl(var(--text-primary))',
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Atualizar
            </button>

            <Link
              href="/portaria/logs?tab=movimentacoes"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                height: 34,
                padding: '0 14px',
                borderRadius: 9,
                fontSize: 11.5,
                fontWeight: 800,
                background: `linear-gradient(135deg, ${ACCENT}, #0891b2)`,
                color: '#fff',
                textDecoration: 'none',
                boxShadow: `0 3px 10px ${ACCENT}30`,
              }}
            >
              Ver Central Completa
              <ExternalLink size={12} />
            </Link>
          </div>
        </div>
      )}

      {/* Full Mode KPI Strip */}
      {!compact && summary && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 10,
          }}
        >
          {[
            {
              label: 'Total Movimentações',
              value: summary.total,
              color: 'hsl(var(--text-primary))',
              icon: <ArrowRightLeft size={15} />,
              onClick: () => { setDirecao('todos'); setStatusFilter('todos'); setPage(1) },
            },
            {
              label: 'ERP ➔ Catraca',
              value: summary.erpParaCatraca,
              color: '#0891b2',
              icon: <ArrowRight size={15} />,
              onClick: () => { setDirecao('erp_para_catraca'); setPage(1) },
            },
            {
              label: 'Catraca ➔ ERP',
              value: summary.catracaParaErp,
              color: '#7c3aed',
              icon: <ArrowLeft size={15} />,
              onClick: () => { setDirecao('catraca_para_erp'); setPage(1) },
            },
            {
              label: 'Sucessos',
              value: summary.sucesso,
              color: '#059669',
              icon: <CheckCircle2 size={15} />,
              onClick: () => { setStatusFilter('sucesso'); setPage(1) },
            },
            {
              label: 'Avisos / Enfileirados',
              value: summary.aviso,
              color: '#d97706',
              icon: <AlertTriangle size={15} />,
              onClick: () => { setStatusFilter('aviso'); setPage(1) },
            },
            {
              label: 'Erros',
              value: summary.erro,
              color: '#e11d48',
              icon: <XCircle size={15} />,
              onClick: () => { setStatusFilter('erro'); setPage(1) },
            },
          ].map(card => (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              style={{
                textAlign: 'left',
                padding: '12px 16px',
                borderRadius: 14,
                background: 'hsl(var(--bg-elevated))',
                border: '1px solid hsl(var(--border-subtle))',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span style={{ color: card.color, display: 'flex', flexShrink: 0 }}>{card.icon}</span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 800,
                    color: 'hsl(var(--text-muted))',
                    textTransform: 'uppercase',
                    letterSpacing: 0.4,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {card.label}
                </span>
              </div>
              <span
                style={{
                  fontSize: 18,
                  fontWeight: 900,
                  fontFamily: 'Outfit, sans-serif',
                  color: card.color,
                  flexShrink: 0,
                }}
              >
                {card.value}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Full Mode Filters & Toolbar */}
      {!compact && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            padding: '14px 16px',
            borderRadius: 16,
            background: 'hsl(var(--bg-elevated))',
            border: '1px solid hsl(var(--border-subtle))',
          }}
        >
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 240px' }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'hsl(var(--text-muted))',
                }}
              />
              <input
                type="search"
                aria-label="Buscar nas movimentações"
                className="form-input"
                placeholder="Buscar aluno, dispositivo, ação, operador..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                style={{ width: '100%', paddingLeft: 36, height: 38, borderRadius: 10, fontSize: 12.5 }}
              />
            </div>

            <button
              type="button"
              onClick={() => setAutoRefresh(v => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                height: 38,
                padding: '0 12px',
                borderRadius: 10,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                background: autoRefresh ? 'rgba(16, 185, 129, 0.1)' : 'hsl(var(--bg-base))',
                border: `1px solid ${autoRefresh ? 'rgba(16, 185, 129, 0.35)' : 'hsl(var(--border-subtle))'}`,
                color: autoRefresh ? '#059669' : 'hsl(var(--text-muted))',
              }}
            >
              {autoRefresh ? <Play size={13} /> : <Pause size={13} />}
              {autoRefresh ? 'Ao vivo (15s)' : 'Pausado'}
            </button>

            <button
              type="button"
              onClick={() => fetchMovimentacoes()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                height: 38,
                padding: '0 12px',
                borderRadius: 10,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                background: 'hsl(var(--bg-base))',
                border: '1px solid hsl(var(--border-subtle))',
                color: 'hsl(var(--text-primary))',
              }}
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Atualizar
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={logs.length === 0}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                height: 38,
                padding: '0 12px',
                borderRadius: 10,
                fontSize: 12,
                fontWeight: 700,
                cursor: logs.length === 0 ? 'not-allowed' : 'pointer',
                opacity: logs.length === 0 ? 0.5 : 1,
                background: 'hsl(var(--bg-base))',
                border: '1px solid hsl(var(--border-subtle))',
                color: ACCENT,
              }}
            >
              <Download size={13} />
              CSV
            </button>

            <button
              type="button"
              onClick={() => cleanupDialogRef.current?.showModal()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                height: 38,
                padding: '0 12px',
                borderRadius: 10,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                background: 'rgba(244, 63, 94, 0.08)',
                border: '1px solid rgba(244, 63, 94, 0.25)',
                color: '#e11d48',
              }}
            >
              <Trash2 size={13} />
              Limpar Antigos
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))',
              gap: 8,
            }}
          >
            <select
              aria-label="Período"
              className="form-input"
              value={periodo}
              onChange={e => {
                setPage(1)
                setPeriodo(e.target.value)
              }}
              style={{ height: 36, borderRadius: 9, fontSize: 12, fontWeight: 700 }}
            >
              <option value="hoje">Período: Hoje</option>
              <option value="7">Últimos 7 dias</option>
              <option value="30">Últimos 30 dias</option>
              <option value="90">Últimos 90 dias</option>
              <option value="todos">Todo o histórico</option>
              <option value="custom">Intervalo personalizado</option>
            </select>

            <select
              aria-label="Direção"
              className="form-input"
              value={direcao}
              onChange={e => {
                setPage(1)
                setDirecao(e.target.value)
              }}
              style={{ height: 36, borderRadius: 9, fontSize: 12, fontWeight: 700 }}
            >
              <option value="todos">Direção: Todas</option>
              <option value="erp_para_catraca">ERP ➔ Catraca</option>
              <option value="catraca_para_erp">Catraca ➔ ERP</option>
              <option value="bidirecional">Bidirecional (ERP ⇄ Catraca)</option>
              <option value="interno">Sistema Interno</option>
            </select>

            <select
              aria-label="Categoria"
              className="form-input"
              value={categoria}
              onChange={e => {
                setPage(1)
                setCategoria(e.target.value)
              }}
              style={{ height: 36, borderRadius: 9, fontSize: 12, fontWeight: 700 }}
            >
              <option value="todos">Categoria: Todas</option>
              <option value="cadastro_aluno">Cadastro / Dados de Aluno</option>
              <option value="foto_facial">Foto Facial / Biometria</option>
              <option value="exclusao_aluno">Exclusão de Aluno</option>
              <option value="bloqueio_saida">Regra de Saída do Aluno</option>
              <option value="fila_sincronizacao">Fila de Sincronização</option>
              <option value="reconciliacao">Reconciliação de Cadastros</option>
            </select>

            <select
              aria-label="Status"
              className="form-input"
              value={statusFilter}
              onChange={e => {
                setPage(1)
                setStatusFilter(e.target.value)
              }}
              style={{ height: 36, borderRadius: 9, fontSize: 12, fontWeight: 700 }}
            >
              <option value="todos">Status: Todos</option>
              <option value="sucesso">Sucesso</option>
              <option value="aviso">Aviso / Em Fila</option>
              <option value="erro">Erro</option>
            </select>

            <select
              aria-label="Origem"
              className="form-input"
              value={origemFilter}
              onChange={e => {
                setPage(1)
                setOrigemFilter(e.target.value)
              }}
              style={{ height: 36, borderRadius: 9, fontSize: 12, fontWeight: 700 }}
            >
              <option value="todos">Origem: Todas</option>
              <option value="web_erp">Painel Web ERP</option>
              <option value="daemon_python">Daemon Local (.py)</option>
              <option value="webhook_catraca">Webhook Catraca</option>
              <option value="push_protocol">Push Protocol</option>
              <option value="api_sync">Motor Automático ERP</option>
              <option value="cron_nuvem">Cron Monitoramento</option>
            </select>

            <select
              aria-label="Dispositivo"
              className="form-input"
              value={dispositivoId}
              onChange={e => {
                setPage(1)
                setDispositivoId(e.target.value)
              }}
              style={{ height: 36, borderRadius: 9, fontSize: 12, fontWeight: 700 }}
            >
              <option value="todos">Dispositivo: Todos</option>
              {dispositivos.map(d => (
                <option key={d.id} value={d.id}>
                  {d.nome} ({d.ip || d.id})
                </option>
              ))}
            </select>
          </div>

          {periodo === 'custom' && (
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>
                De:
                <input
                  type="date"
                  className="form-input"
                  value={dataInicio}
                  onChange={e => {
                    setPage(1)
                    setDataInicio(e.target.value)
                  }}
                  style={{ marginLeft: 6, height: 34, borderRadius: 8, fontSize: 12 }}
                />
              </label>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>
                Até:
                <input
                  type="date"
                  className="form-input"
                  value={dataFim}
                  onChange={e => {
                    setPage(1)
                    setDataFim(e.target.value)
                  }}
                  style={{ marginLeft: 6, height: 34, borderRadius: 8, fontSize: 12 }}
                />
              </label>
            </div>
          )}
        </div>
      )}

      {cleanupNotice && (
        <div
          role="status"
          style={{
            padding: '10px 14px',
            borderRadius: 10,
            background: 'rgba(6, 182, 212, 0.1)',
            border: '1px solid rgba(6, 182, 212, 0.3)',
            color: '#0891b2',
            fontSize: 12.5,
            fontWeight: 700,
          }}
        >
          {cleanupNotice}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          style={{
            padding: '12px 16px',
            borderRadius: 12,
            background: 'rgba(244, 63, 94, 0.08)',
            border: '1px solid rgba(244, 63, 94, 0.25)',
            color: '#e11d48',
            fontSize: 12.5,
            fontWeight: 700,
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* Responsive Semantic Table Container */}
      <div
        style={{
          background: 'hsl(var(--bg-elevated))',
          border: '1px solid hsl(var(--border-subtle))',
          borderRadius: compact ? 16 : 18,
          overflow: 'hidden',
        }}
      >
        {loading && logs.length === 0 ? (
          <div style={{ textAlign: 'center', padding: compact ? 32 : 56, color: 'hsl(var(--text-muted))' }}>
            <Activity size={22} className="animate-spin" style={{ margin: '0 auto 8px' }} />
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>Carregando movimentações ERP ⇄ Catraca...</div>
          </div>
        ) : logs.length === 0 ? (
          <div style={{ textAlign: 'center', padding: compact ? 32 : 56, color: 'hsl(var(--text-muted))' }}>
            <ArrowRightLeft size={28} style={{ margin: '0 auto 8px', opacity: 0.35 }} />
            <div style={{ fontSize: 13, fontWeight: 700 }}>Nenhuma movimentação encontrada para os filtros selecionados.</div>
            <div style={{ fontSize: 11.5, marginTop: 4 }}>
              As sincronizações de alunos, fotos, regras de saída, comandos e ações do daemon aparecerão aqui automaticamente.
            </div>
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={tableCaptionId}
            className="portaria-mov-table-wrap"
          >
            <table className="portaria-mov-table">
              <caption id={tableCaptionId} className="sr-only">
                Histórico de movimentações entre o sistema ERP e as catracas iDFace
              </caption>
              <thead>
                <tr>
                  <th scope="col">Data / Hora</th>
                  <th scope="col">Direção</th>
                  <th scope="col">Movimentação</th>
                  <th scope="col">Alvo / Dispositivo</th>
                  <th scope="col">Origem / Responsável</th>
                  <th scope="col">Status</th>
                  <th scope="col" style={{ textAlign: 'right' }}>Detalhes</th>
                </tr>
              </thead>
              <tbody>
                {logs.map(item => {
                  const dir = getDirecaoMeta(item.direcao)
                  const cat = getCategoriaMeta(item.categoria)
                  const st = getStatusMeta(item.status)
                  return (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedLog(item)}
                      className={item.status === 'erro' ? 'row-erro' : undefined}
                    >
                      <th scope="row" className="cell-time">
                        <div style={{ fontFamily: 'monospace', fontSize: 11.5, fontWeight: 700, color: 'hsl(var(--text-primary))' }}>
                          {formatDateTimeCampoGrande(item.dataHora)}
                        </div>
                        <div style={{ fontSize: 10, color: 'hsl(var(--text-muted))', marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                          <Clock size={10} />
                          {formatRelativeTime(item.dataHora)}
                        </div>
                      </th>
                      <td data-label="Direção">
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            fontSize: 10.5,
                            fontWeight: 800,
                            padding: '4px 9px',
                            borderRadius: 7,
                            background: dir.bg,
                            border: `1px solid ${dir.border}`,
                            color: dir.color,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {dir.icon}
                          {dir.short}
                        </span>
                      </td>
                      <td data-label="Movimentação" style={{ maxWidth: 360 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3, flexWrap: 'wrap' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 10,
                              fontWeight: 800,
                              color: cat.color,
                              background: `${cat.color}12`,
                              padding: '2px 7px',
                              borderRadius: 5,
                            }}
                          >
                            {cat.icon}
                            {cat.label}
                          </span>
                          <span style={{ fontSize: 12.5, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                            {item.titulo}
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: 11.5,
                            color: 'hsl(var(--text-muted))',
                            lineHeight: 1.4,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                          }}
                        >
                          {item.descricao}
                        </div>
                      </td>
                      <td data-label="Alvo / Dispositivo">
                        {(() => {
                          const targets = resolveItemDispositivos(item)
                          const dirPrefix = getDeviceDirectionPrefix(item.direcao)
                          const visibleTargets = targets.slice(0, 3)
                          const hiddenCount = targets.length - visibleTargets.length
                          return (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                              {item.alunoNome && (
                                <span style={{ fontSize: 12, fontWeight: 700, color: 'hsl(var(--text-primary))' }}>
                                  {item.alunoNome}
                                  {item.numericId ? (
                                    <span style={{ color: ACCENT, fontFamily: 'monospace', marginLeft: 5 }}>
                                      #{item.numericId}
                                    </span>
                                  ) : null}
                                </span>
                              )}
                              {targets.length > 0 ? (
                                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
                                  <span style={{ fontSize: 10, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase' }}>
                                    {dirPrefix}
                                  </span>
                                  {visibleTargets.map((dev, idx) => {
                                    const chip = getDeviceChipStyle(dev.status)
                                    return (
                                      <span
                                        key={`${dev.id || dev.nome}-${dev.ip || idx}`}
                                        title={dev.detalhe ? `${dev.nome}${dev.ip ? ` (${dev.ip})` : ''} — ${dev.detalhe}` : `${dev.nome}${dev.ip ? ` (${dev.ip})` : ''}`}
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: 4,
                                          padding: '2px 7px',
                                          borderRadius: 6,
                                          background: chip.bg,
                                          border: `1px solid ${chip.border}`,
                                          fontSize: 10.5,
                                          fontWeight: 700,
                                          color: 'hsl(var(--text-primary))',
                                          lineHeight: 1.35,
                                        }}
                                      >
                                        <span
                                          aria-hidden="true"
                                          style={{
                                            width: 6,
                                            height: 6,
                                            borderRadius: '50%',
                                            background: chip.dot,
                                            flexShrink: 0,
                                          }}
                                        />
                                        <span>{dev.nome}</span>
                                        {dev.ip ? (
                                          <span style={{ fontFamily: 'monospace', fontSize: 10, color: 'hsl(var(--text-muted))' }}>
                                            · {dev.ip}
                                          </span>
                                        ) : dev.id && dev.id !== dev.nome ? (
                                          <span style={{ fontFamily: 'monospace', fontSize: 10, color: 'hsl(var(--text-muted))' }}>
                                            · {dev.id}
                                          </span>
                                        ) : null}
                                      </span>
                                    )
                                  })}
                                  {hiddenCount > 0 && (
                                    <span
                                      style={{
                                        fontSize: 10,
                                        fontWeight: 800,
                                        color: ACCENT,
                                        padding: '2px 6px',
                                        borderRadius: 6,
                                        background: 'rgba(6, 182, 212, 0.08)',
                                        border: '1px solid rgba(6, 182, 212, 0.25)',
                                      }}
                                    >
                                      +{hiddenCount} catraca{hiddenCount > 1 ? 's' : ''}
                                    </span>
                                  )}
                                </div>
                              ) : !item.alunoNome ? (
                                <span style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>Todas / Geral</span>
                              ) : (
                                <span style={{ fontSize: 10.5, color: 'hsl(var(--text-muted))' }}>
                                  Catraca não especificada
                                </span>
                              )}
                            </div>
                          )
                        })()}
                      </td>
                      <td data-label="Origem / Responsável">
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'hsl(var(--text-primary))' }}>
                          {item.atorNome}
                        </div>
                        <div style={{ fontSize: 10.5, color: 'hsl(var(--text-muted))' }}>
                          {getOrigemLabel(item.origem)}
                        </div>
                      </td>
                      <td data-label="Status">
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 10.5,
                              fontWeight: 800,
                              padding: '4px 9px',
                              borderRadius: 7,
                              background: st.bg,
                              border: `1px solid ${st.border}`,
                              color: st.color,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {st.icon}
                            {st.label}
                          </span>
                          {item.estadoAtualResumo === 'sincronizado' && item.status !== 'sucesso' && (
                            <span style={{ fontSize: 10, fontWeight: 800, color: '#059669', whiteSpace: 'nowrap' }}>
                              ✓ Fila concluída depois
                            </span>
                          )}
                          {item.estadoAtualResumo === 'aguardando_fila' && (
                            <span style={{ fontSize: 10, fontWeight: 800, color: '#d97706', whiteSpace: 'nowrap' }}>
                              ⏳ Ainda pendente na fila
                            </span>
                          )}
                          {item.estadoAtualResumo === 'erro_fila' && (
                            <span style={{ fontSize: 10, fontWeight: 800, color: '#e11d48', whiteSpace: 'nowrap' }}>
                              ⚠ Erro atual na fila
                            </span>
                          )}
                        </div>
                      </td>
                      <td data-label="Detalhes" style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <button
                            type="button"
                            aria-label={`Inspecionar ${item.titulo}`}
                            onClick={e => {
                              e.stopPropagation()
                              setSelectedLog(item)
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              padding: '6px 10px',
                              borderRadius: 8,
                              background: 'hsl(var(--bg-base))',
                              border: '1px solid hsl(var(--border-subtle))',
                              color: ACCENT,
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            <Eye size={13} />
                            Ver
                          </button>
                          <button
                            type="button"
                            aria-label={`Excluir envio ${item.alunoNome || item.titulo}`}
                            title="Excluir envio"
                            onClick={e => {
                              e.stopPropagation()
                              openDeleteDialog(item)
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: '6px 8px',
                              borderRadius: 8,
                              background: 'rgba(244, 63, 94, 0.08)',
                              border: '1px solid rgba(244, 63, 94, 0.24)',
                              color: '#e11d48',
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!compact && totalPages > 1 && (
          <div
            style={{
              padding: '12px 18px',
              borderTop: '1px solid hsl(var(--border-subtle))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              fontSize: 12,
              color: 'hsl(var(--text-muted))',
            }}
          >
            <span>
              Página <strong>{page}</strong> de <strong>{totalPages}</strong> · {totalCount} movimentação(ões)
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: '1px solid hsl(var(--border-subtle))',
                  background: 'hsl(var(--bg-base))',
                  cursor: page <= 1 ? 'not-allowed' : 'pointer',
                  opacity: page <= 1 ? 0.45 : 1,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                <ChevronLeft size={14} /> Anterior
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: '1px solid hsl(var(--border-subtle))',
                  background: 'hsl(var(--bg-base))',
                  cursor: page >= totalPages ? 'not-allowed' : 'pointer',
                  opacity: page >= totalPages ? 0.45 : 1,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                Próxima <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Native <dialog> Inspector */}
      <dialog
        ref={detailDialogRef}
        aria-labelledby={detailTitleId}
        onClose={() => setSelectedLog(null)}
        className="portaria-native-dialog"
      >
        {selectedLog && (
          <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '84vh' }}>
            <div
              style={{
                padding: '18px 22px',
                borderBottom: '1px solid hsl(var(--border-subtle))',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 800,
                      padding: '3px 8px',
                      borderRadius: 6,
                      background: getDirecaoMeta(selectedLog.direcao).bg,
                      color: getDirecaoMeta(selectedLog.direcao).color,
                      border: `1px solid ${getDirecaoMeta(selectedLog.direcao).border}`,
                    }}
                  >
                    {getDirecaoMeta(selectedLog.direcao).label}
                  </span>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 800,
                      padding: '3px 8px',
                      borderRadius: 6,
                      background: getStatusMeta(selectedLog.status).bg,
                      color: getStatusMeta(selectedLog.status).color,
                      border: `1px solid ${getStatusMeta(selectedLog.status).border}`,
                    }}
                  >
                    {getStatusMeta(selectedLog.status).label}
                  </span>
                  <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'hsl(var(--text-muted))' }}>
                    {selectedLog.id}
                  </span>
                </div>
                <h1
                  id={detailTitleId}
                  style={{
                    margin: 0,
                    fontSize: 17,
                    fontWeight: 900,
                    fontFamily: 'Outfit, sans-serif',
                    color: 'hsl(var(--text-primary))',
                  }}
                >
                  {selectedLog.titulo}
                </h1>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => openDeleteDialog(selectedLog)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'rgba(244, 63, 94, 0.09)',
                    border: '1px solid rgba(244, 63, 94, 0.28)',
                    color: '#e11d48',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Trash2 size={13} />
                  Excluir envio
                </button>
                <button
                  type="button"
                  aria-label="Fechar detalhes"
                  onClick={() => setSelectedLog(null)}
                  style={{
                    background: 'hsl(var(--bg-base))',
                    border: '1px solid hsl(var(--border-subtle))',
                    borderRadius: 8,
                    padding: 6,
                    cursor: 'pointer',
                    color: 'hsl(var(--text-muted))',
                  }}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div style={{ padding: '18px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'hsl(var(--text-primary))' }}>
                {selectedLog.descricao}
              </p>

              {selectedLog.estadoAtualResumo === 'sincronizado' && selectedLog.status !== 'sucesso' && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: 'rgba(16, 185, 129, 0.09)',
                    border: '1px solid rgba(16, 185, 129, 0.28)',
                    fontSize: 12,
                    lineHeight: 1.45,
                    color: '#047857',
                  }}
                >
                  <strong>Status atual na fila: Já sincronizado posteriormente.</strong> Este evento registra o instante em que o servidor web não alcançou diretamente os IPs locais da catraca e deixou na fila; depois disso, a fila atual (<code style={{ fontFamily: 'monospace' }}>portaria_sync</code>) já foi concluída para este aluno.
                </div>
              )}

              {selectedLog.estadoAtualResumo === 'aguardando_fila' && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: 'rgba(245, 158, 11, 0.09)',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    fontSize: 12,
                    lineHeight: 1.45,
                    color: '#b45309',
                  }}
                >
                  <strong>Status atual na fila: Ainda aguardando envio.</strong> O servidor web deu timeout ao tentar conexão direta com os IPs privados da rede local da escola. A entrega só ocorre quando o daemon <code style={{ fontFamily: 'monospace' }}>Sincronizar_Catraca.py</code> estiver rodando em um computador conectado à mesma rede das catracas.
                </div>
              )}

              {selectedLog.estadoAtualResumo === 'erro_fila' && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: 'rgba(244, 63, 94, 0.09)',
                    border: '1px solid rgba(244, 63, 94, 0.3)',
                    fontSize: 12,
                    lineHeight: 1.45,
                    color: '#be123c',
                  }}
                >
                  <strong>Status atual na fila: Erro em uma ou mais catracas.</strong> Verifique os cartões abaixo ou a aba <em>Fila &amp; Saúde dos Leitores</em> para reprocessar.
                </div>
              )}

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: 10,
                  padding: 14,
                  borderRadius: 12,
                  background: 'hsl(var(--bg-base))',
                  border: '1px solid hsl(var(--border-subtle))',
                }}
              >
                {(() => {
                  const targets = resolveItemDispositivos(selectedLog)
                  const devicesSummary = targets.length > 0
                    ? targets.map(d => (d.ip ? `${d.nome} (${d.ip})` : d.nome)).join(', ')
                    : selectedLog.dispositivoNome || selectedLog.dispositivoId || '—'
                  return [
                    ['Data / Hora (MS)', formatDateTimeCampoGrande(selectedLog.dataHora)],
                    ['Ação Técnica', selectedLog.acao],
                    ['Categoria', getCategoriaMeta(selectedLog.categoria).label],
                    ['Origem', getOrigemLabel(selectedLog.origem)],
                    ['Operador / Ator', `${selectedLog.atorNome} (${selectedLog.atorPerfil})`],
                    ['Catraca(s) (Nome e IP)', devicesSummary],
                    ['Aluno / Alvo', selectedLog.alunoNome || '—'],
                    ['ID na Catraca', selectedLog.numericId ?? '—'],
                  ].map(([label, val]) => (
                    <div key={String(label)}>
                      <div style={{ fontSize: 10, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase' }}>
                        {label}
                      </div>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'hsl(var(--text-primary))', marginTop: 2, wordBreak: 'break-word' }}>
                        {String(val)}
                      </div>
                    </div>
                  ))
                })()}
              </div>

              {(() => {
                const targets = resolveItemDispositivos(selectedLog)
                if (targets.length === 0) return null
                const actionDirectionLabel =
                  selectedLog.direcao === 'erp_para_catraca'
                    ? 'Enviado para'
                    : selectedLog.direcao === 'catraca_para_erp'
                      ? 'Recebido de'
                      : 'Catraca envolvida'
                return (
                  <div>
                    <div style={{ fontSize: 10.5, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', marginBottom: 8 }}>
                      Catracas Envolvidas — Nome e IP ({targets.length})
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                      {targets.map((dev, idx) => {
                        const chip = getDeviceChipStyle(dev.status)
                        return (
                          <div
                            key={`${dev.id || dev.nome}-${dev.ip || idx}`}
                            style={{
                              padding: '10px 12px',
                              borderRadius: 10,
                              background: chip.bg,
                              border: `1px solid ${chip.border}`,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 4,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                              <span style={{ fontSize: 10, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase' }}>
                                {actionDirectionLabel}
                              </span>
                              {chip.label && (
                                <span style={{ fontSize: 10, fontWeight: 800, color: chip.dot }}>
                                  ● {chip.label}
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <Wifi size={12} color={chip.dot} />
                              <span style={{ fontSize: 12.5, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                                {dev.nome}
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 11, fontFamily: 'monospace', color: 'hsl(var(--text-secondary))' }}>
                              <span>IP: {dev.ip || 'Não informado'}</span>
                              {dev.id && <span>· ID: {dev.id}</span>}
                            </div>
                            {dev.detalhe && (
                              <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', lineHeight: 1.35 }}>
                                {dev.detalhe}
                              </div>
                            )}
                            {dev.estadoAtualFila && (
                              <div
                                style={{
                                  marginTop: 2,
                                  paddingTop: 5,
                                  borderTop: '1px dashed hsl(var(--border-subtle))',
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  color:
                                    dev.estadoAtualFila === 'sincronizado'
                                      ? '#059669'
                                      : dev.estadoAtualFila === 'erro'
                                        ? '#e11d48'
                                        : '#d97706',
                                }}
                              >
                                Fila atual:{' '}
                                {dev.estadoAtualFila === 'sincronizado'
                                  ? `Sincronizado${dev.ultimaSyncAtual ? ` em ${formatDateTimeCampoGrande(dev.ultimaSyncAtual)}` : ''}`
                                  : dev.estadoAtualFila === 'erro'
                                    ? `Erro (${dev.erroAtualFila || 'falha no envio'})`
                                    : 'Ainda pendente aguardando daemon local'}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })()}

              {(selectedLog.antes || selectedLog.depois) && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                  {selectedLog.antes && (
                    <div>
                      <div style={{ fontSize: 10.5, fontWeight: 800, color: '#e11d48', textTransform: 'uppercase', marginBottom: 6 }}>
                        Estado Anterior
                      </div>
                      <pre className="portaria-json-pre">{JSON.stringify(selectedLog.antes, null, 2)}</pre>
                    </div>
                  )}
                  {selectedLog.depois && (
                    <div>
                      <div style={{ fontSize: 10.5, fontWeight: 800, color: '#059669', textTransform: 'uppercase', marginBottom: 6 }}>
                        Novo Estado
                      </div>
                      <pre className="portaria-json-pre">{JSON.stringify(selectedLog.depois, null, 2)}</pre>
                    </div>
                  )}
                </div>
              )}

              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 10.5, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase' }}>
                    Payload Técnico Completo
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyJson(selectedLog)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '4px 10px',
                      borderRadius: 6,
                      border: '1px solid hsl(var(--border-subtle))',
                      background: 'hsl(var(--bg-base))',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {copiedJson ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                    {copiedJson ? 'Copiado!' : 'Copiar JSON'}
                  </button>
                </div>
                <pre className="portaria-json-pre">
                  {JSON.stringify(selectedLog.detalhes || selectedLog, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        )}
      </dialog>

      {/* Native <dialog> Single Envio Delete Confirmation */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby={deleteTitleId}
        onClose={() => setDeleteTarget(null)}
        className="portaria-native-dialog"
        style={{ maxWidth: 460 }}
      >
        {deleteTarget && (
          <div style={{ padding: 24 }}>
            <h1
              id={deleteTitleId}
              style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 900, fontFamily: 'Outfit, sans-serif', color: 'hsl(var(--text-primary))' }}
            >
              Excluir envio selecionado?
            </h1>
            <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'hsl(var(--text-muted))', lineHeight: 1.5 }}>
              <strong style={{ color: 'hsl(var(--text-primary))' }}>{deleteTarget.titulo}</strong>
              {deleteTarget.alunoNome ? ` · Aluno: ${deleteTarget.alunoNome}` : ''}
              {deleteTarget.numericId ? ` (#${deleteTarget.numericId})` : ''}
            </p>
            {(deleteTarget.estadoAtualResumo === 'aguardando_fila' || deleteTarget.estadoAtualResumo === 'erro_fila' || deleteTarget.status === 'aviso') && deleteTarget.alunoId && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'rgba(245, 158, 11, 0.08)',
                  border: '1px solid rgba(245, 158, 11, 0.28)',
                  fontSize: 12,
                  lineHeight: 1.45,
                  color: 'hsl(var(--text-primary))',
                  marginBottom: 16,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={cancelarFilaOnDelete}
                  onChange={e => setCancelarFilaOnDelete(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <span>
                  <strong>Cancelar também o envio pendente na fila das catracas</strong> (remove de{' '}
                  <code style={{ fontFamily: 'monospace' }}>portaria_sync</code> para que não seja enviado quando o daemon rodar).
                </span>
              </label>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                autoFocus
                onClick={() => setDeleteTarget(null)}
                style={{
                  padding: '9px 16px',
                  borderRadius: 10,
                  border: '1px solid hsl(var(--border-subtle))',
                  background: 'hsl(var(--bg-base))',
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: 'pointer',
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingSingle}
                onClick={handleConfirmDeleteSingle}
                style={{
                  padding: '9px 16px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#e11d48',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  opacity: deletingSingle ? 0.6 : 1,
                }}
              >
                {deletingSingle ? 'Excluindo...' : 'Excluir Envio'}
              </button>
            </div>
          </div>
        )}
      </dialog>

      {/* Native <dialog> Cleanup */}
      <dialog
        ref={cleanupDialogRef}
        aria-labelledby={cleanupTitleId}
        className="portaria-native-dialog"
        style={{ maxWidth: 440 }}
      >
        <div style={{ padding: 24 }}>
          <h1
            id={cleanupTitleId}
            style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 900, fontFamily: 'Outfit, sans-serif' }}
          >
            Limpar Histórico Antigo da Portaria
          </h1>
          <p style={{ margin: '0 0 16px', fontSize: 12.5, color: 'hsl(var(--text-muted))', lineHeight: 1.5 }}>
            Remove apenas os registros de movimentação ERP ⇄ Catraca anteriores ao período selecionado. Passagens físicas de alunos não são afetadas.
          </p>
          <label style={{ display: 'block', fontSize: 11.5, fontWeight: 800, marginBottom: 16 }}>
            Excluir registros com mais de:
            <select
              className="form-input"
              value={cleanupDays}
              onChange={e => setCleanupDays(Number(e.target.value))}
              style={{ width: '100%', marginTop: 6, height: 38, borderRadius: 10, fontWeight: 700 }}
            >
              <option value={30}>30 dias</option>
              <option value={60}>60 dias</option>
              <option value={90}>90 dias (recomendado)</option>
              <option value={180}>180 dias</option>
            </select>
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button
              type="button"
              autoFocus
              onClick={() => cleanupDialogRef.current?.close()}
              style={{
                padding: '9px 16px',
                borderRadius: 10,
                border: '1px solid hsl(var(--border-subtle))',
                background: 'hsl(var(--bg-base))',
                fontWeight: 700,
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={cleaningUp}
              onClick={handleConfirmCleanup}
              style={{
                padding: '9px 16px',
                borderRadius: 10,
                border: 'none',
                background: '#e11d48',
                color: '#fff',
                fontWeight: 800,
                fontSize: 12.5,
                cursor: 'pointer',
                opacity: cleaningUp ? 0.6 : 1,
              }}
            >
              {cleaningUp ? 'Limpando...' : 'Confirmar Exclusão'}
            </button>
          </div>
        </div>
      </dialog>

      <style>{`
        .portaria-mov-table-wrap {
          overflow: auto;
          max-inline-size: 100%;
          max-block-size: min(640px, 72vh);
          container-type: inline-size;
        }
        .portaria-mov-table {
          width: 100%;
          border-collapse: separate;
          border-spacing: 0;
          text-align: left;
        }
        .portaria-mov-table thead {
          position: sticky;
          inset-block-start: 0;
          z-index: 2;
        }
        .portaria-mov-table thead th {
          background: hsl(var(--bg-base));
          padding: 12px 16px;
          font-size: 10px;
          font-weight: 800;
          color: hsl(var(--text-muted));
          text-transform: uppercase;
          letter-spacing: 0.08em;
          border-bottom: 1px solid hsl(var(--border-subtle));
          white-space: nowrap;
        }
        .portaria-mov-table tbody tr {
          cursor: pointer;
          transition: background 0.14s ease;
        }
        .portaria-mov-table tbody tr:hover {
          background: hsl(var(--bg-base));
        }
        .portaria-mov-table tbody tr.row-erro {
          background: rgba(244, 63, 94, 0.04);
        }
        .portaria-mov-table tbody th,
        .portaria-mov-table tbody td {
          padding: 12px 16px;
          border-bottom: 1px solid hsl(var(--border-subtle));
          vertical-align: middle;
          font-weight: normal;
        }
        .portaria-mov-table tbody th.cell-time {
          white-space: nowrap;
        }
        @container (width < 760px) {
          .portaria-mov-table,
          .portaria-mov-table thead,
          .portaria-mov-table tbody,
          .portaria-mov-table tr,
          .portaria-mov-table th,
          .portaria-mov-table td {
            display: block;
          }
          .portaria-mov-table thead {
            display: none;
          }
          .portaria-mov-table tbody tr {
            margin: 10px;
            border: 1px solid hsl(var(--border-subtle));
            border-radius: 12px;
            overflow: hidden;
          }
          .portaria-mov-table tbody th.cell-time {
            background: hsl(var(--bg-base));
            border-bottom: 1px solid hsl(var(--border-subtle));
          }
          .portaria-mov-table tbody td {
            padding: 8px 14px;
            text-align: left !important;
          }
          .portaria-mov-table tbody td::before {
            content: attr(data-label) ": ";
            display: block;
            font-size: 9.5px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            color: hsl(var(--text-muted));
            margin-bottom: 3px;
          }
        }
        dialog.portaria-native-dialog {
          border: 1px solid hsl(var(--border-subtle));
          border-radius: 20px;
          padding: 0;
          width: min(760px, calc(100vw - 24px));
          background: hsl(var(--bg-elevated));
          color: hsl(var(--text-primary));
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
          margin: auto;
        }
        dialog.portaria-native-dialog:modal {
          overscroll-behavior: contain;
        }
        dialog.portaria-native-dialog::backdrop {
          background: rgba(2, 6, 23, 0.65);
          backdrop-filter: blur(6px);
          overflow: hidden;
          overscroll-behavior: contain;
        }
        .portaria-json-pre {
          background: #090d16;
          border: 1px solid #1e293b;
          border-radius: 12px;
          padding: 12px;
          margin: 0;
          max-height: 220px;
          overflow: auto;
          font-family: monospace;
          font-size: 11px;
          line-height: 1.45;
          color: #5eead4;
        }
      `}</style>
    </div>
  )
}

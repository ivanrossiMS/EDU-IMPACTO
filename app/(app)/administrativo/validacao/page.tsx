'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Barcode,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  DatabaseZap,
  ExternalLink,
  Eye,
  FileCheck2,
  FileSearch,
  Fingerprint,
  History,
  Loader2,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { PageSkeleton } from '@/components/skeletons/PageSkeleton'
import { QrCodeScannerModal } from '@/components/administrativo/QrCodeScannerModal'
import {
  ValidationDossierModal,
  VERDICT_STYLE,
  VerdictIcon,
} from '@/components/administrativo/ValidationDossierModal'
import type {
  BoletoValidationResult,
  ValidationLogItem,
  ValidationModuleKey,
  ValidationOverviewStats,
  ValidationRecordItem,
} from '@/lib/validation/types'

type ConsoleTab = 'codigo' | 'arquivo' | 'auditoria'

const MODULE_TABS: Array<{ key: ValidationModuleKey; label: string }> = [
  { key: 'todos', label: 'Todos os Módulos' },
  { key: 'contratos', label: 'Matrícula Digital & Contratos' },
  { key: 'recibos', label: 'Recibos Financeiros' },
  { key: 'cobrancas', label: 'Cobranças Agenda' },
  { key: 'credimpacto', label: 'CredImpacto' },
  { key: 'autorizacoes', label: 'Autorizações & Saída' },
  { key: 'irpf_docs', label: 'IRPF & Docs Escolares' },
  { key: 'provas', label: 'Provas Online' },
  { key: 'gestao_pessoas', label: 'Gestão de Pessoas' },
]

function fmtDate(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function fmtMoney(v: number | null, modulo: string) {
  if (v === null || v === undefined) return '—'
  if (modulo === 'provas') return `${v.toFixed(2)} pts`
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export default function ValidacaoAdministrativaPage() {
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [stats, setStats] = useState<ValidationOverviewStats | null>(null)
  const [items, setItems] = useState<ValidationRecordItem[]>([])
  const [recentLogs, setRecentLogs] = useState<ValidationLogItem[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)

  // Filtros do explorador por módulo
  const [activeModule, setActiveModule] = useState<ValidationModuleKey>('todos')
  const [statusFilter, setStatusFilter] = useState<string>('todos')
  const [searchFilter, setSearchFilter] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  // Console de validação instantânea
  const [consoleTab, setConsoleTab] = useState<ConsoleTab>('codigo')
  const [verifyInput, setVerifyInput] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verifyResult, setVerifyResult] = useState<{
    queryNormalized: string
    detectedKind: string
    matches: ValidationRecordItem[]
    boletoAnalysis: BoletoValidationResult | null
    warningMessage: string | null
  } | null>(null)

  // Scanner QR Code
  const [scannerOpen, setScannerOpen] = useState(false)

  // Verificador de arquivo SHA-256
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [fileChecking, setFileChecking] = useState(false)
  const [fileResult, setFileResult] = useState<{
    fileName: string
    hashChecked: string
    autentico: boolean
    matches: ValidationRecordItem[]
  } | null>(null)

  // Ações em lote (Auditoria / Backfill)
  const [runningBatchAudit, setRunningBatchAudit] = useState(false)
  const [batchAuditResult, setBatchAuditResult] = useState<{
    checkedAt: string
    inconsistentes: ValidationRecordItem[]
    canceladosEstornadosCount: number
  } | null>(null)
  const [runningBackfill, setRunningBackfill] = useState(false)

  // Modal de dossiê completo
  const [selectedDossier, setSelectedDossier] = useState<ValidationRecordItem | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchFilter)
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [searchFilter])

  const loadList = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      else setRefreshing(true)
      try {
        const params = new URLSearchParams({
          mode: 'list',
          modulo: activeModule,
          status: statusFilter,
          page: String(page),
          limit: '25',
        })
        if (debouncedSearch) params.set('search', debouncedSearch)
        if (dateFrom) params.set('date_from', dateFrom)
        if (dateTo) params.set('date_to', dateTo)

        const res = await apiFetch(`/api/administrativo/validacao?${params.toString()}`, {
          cache: 'no-store',
        })
        const json = await res.json()
        if (!res.ok) throw new Error(json?.error || 'Erro ao carregar dados de validação')

        setItems(json.items || [])
        setTotal(json.total || 0)
        setTotalPages(json.totalPages || 1)
        if (json.stats) setStats(json.stats)
        if (json.recentLogs) setRecentLogs(json.recentLogs)
      } catch (err: any) {
        toast.error(err?.message || 'Erro ao consultar registros de validação')
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [activeModule, statusFilter, page, debouncedSearch, dateFrom, dateTo]
  )

  useEffect(() => {
    loadList(items.length > 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeModule, statusFilter, page, debouncedSearch, dateFrom, dateTo])

  const handleVerifyQuery = useCallback(
    async (customValue?: string) => {
      const q = (customValue ?? verifyInput).trim()
      if (!q) {
        toast.warning('Informe um código, hash SHA-256, URL de QR Code ou linha digitável.')
        return
      }
      if (customValue !== undefined) setVerifyInput(customValue)
      setConsoleTab('codigo')
      setVerifying(true)
      try {
        const res = await apiFetch(
          `/api/administrativo/validacao?mode=verify&q=${encodeURIComponent(q)}`,
          { cache: 'no-store' }
        )
        const json = await res.json()
        if (!res.ok) throw new Error(json?.error || 'Falha na verificação')
        setVerifyResult(json)
        if (json.matches?.length > 0 || json.boletoAnalysis?.valido) {
          toast.success('Conferência concluída!')
        } else if (json.boletoAnalysis && !json.boletoAnalysis.valido) {
          toast.warning('Boleto com divergência nos dígitos verificadores.')
        } else {
          toast.info('Nenhum registro correspondente localizado na base.')
        }
        loadList(true)
      } catch (err: any) {
        toast.error(err?.message || 'Erro ao validar entrada')
      } finally {
        setVerifying(false)
      }
    },
    [verifyInput, loadList]
  )

  const handleFileUpload = async (file: File) => {
    setFileChecking(true)
    setFileResult(null)
    try {
      const buffer = await file.arrayBuffer()
      const digest = await crypto.subtle.digest('SHA-256', buffer)
      const hashHex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()

      const res = await apiFetch('/api/administrativo/validacao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_file_hash',
          hash: hashHex,
          fileName: file.name,
          fileSize: file.size,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || 'Erro ao verificar arquivo')

      setFileResult({
        fileName: file.name,
        hashChecked: json.hashChecked || hashHex,
        autentico: Boolean(json.autentico),
        matches: json.matches || [],
      })

      if (json.autentico) {
        toast.success(`Arquivo autêntico! ${json.matches.length} correspondência(s) na custódia SHA-256.`)
      } else {
        toast.warning('Hash SHA-256 não localizado nos documentos custodiados.')
      }
      loadList(true)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao calcular SHA-256 do arquivo')
    } finally {
      setFileChecking(false)
    }
  }

  const handleBatchAudit = async () => {
    setRunningBatchAudit(true)
    try {
      const res = await apiFetch('/api/administrativo/validacao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'audit_batch' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || 'Falha na auditoria em lote')
      setBatchAuditResult({
        checkedAt: json.checkedAt,
        inconsistentes: json.inconsistentes || [],
        canceladosEstornadosCount: json.canceladosEstornadosCount || 0,
      })
      if (json.stats) setStats(json.stats)
      if ((json.inconsistentes || []).length === 0) {
        toast.success('Auditoria completa: 100% dos hashes e vínculos verificados estão íntegros!')
      } else {
        toast.warning(`Auditoria detectou ${json.inconsistentes.length} registro(s) com inconsistência.`)
      }
    } catch (err: any) {
      toast.error(err?.message || 'Erro na auditoria em lote')
    } finally {
      setRunningBatchAudit(false)
    }
  }

  const handleBackfillRecibos = async () => {
    setRunningBackfill(true)
    try {
      const res = await apiFetch('/api/administrativo/validacao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'backfill_recibos' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || 'Falha ao gerar recibos pendentes')
      toast.success(json.message || 'Recibos atualizados com sucesso!')
      loadList(true)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao executar backfill de recibos')
    } finally {
      setRunningBackfill(false)
    }
  }

  const copyQuick = (id: string, text: string) => {
    navigator.clipboard?.writeText(text)
    setCopiedId(id)
    toast.success('Copiado!')
    setTimeout(() => setCopiedId(null), 1500)
  }

  if (loading && !stats) return <PageSkeleton />

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* HEADER */}
      <div className="page-header" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: '#38bdf8',
                background: 'rgba(56, 189, 248, 0.1)',
                border: '1px solid rgba(56, 189, 248, 0.25)',
                padding: '2px 8px',
                borderRadius: 99,
              }}
            >
              Administrativo • Auditoria & Autenticidade
            </span>
          </div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldCheck size={24} color="#10b981" />
            Central de Validação de Hashes, QR Codes & Recibos
          </h1>
          <p className="page-subtitle">
            Conferência criptográfica em tempo real com dados reais de todos os módulos do sistema.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(stats?.titulosPagosSemRecibo || 0) > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleBackfillRecibos}
              disabled={runningBackfill}
              style={{ borderColor: 'rgba(245, 158, 11, 0.45)', color: '#fbbf24' }}
            >
              {runningBackfill ? <Loader2 size={14} className="animate-spin" /> : <DatabaseZap size={14} />}
              Emitir Recibos Pendentes ({stats?.titulosPagosSemRecibo})
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleBatchAudit}
            disabled={runningBatchAudit}
          >
            {runningBatchAudit ? <Loader2 size={14} className="animate-spin" /> : <FileSearch size={14} />}
            Auditoria em Lote
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => loadList(true)}
            disabled={refreshing}
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            Atualizar Base
          </button>
        </div>
      </div>

      {/* KPIs REAIS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
        <div className="kpi-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))', fontWeight: 700 }}>TOTAL AUDITÁVEL</span>
            <Fingerprint size={16} color="#38bdf8" />
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#38bdf8' }}>{stats?.totalRegistros ?? 0}</div>
          <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>registros reais indexados</div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))', fontWeight: 700 }}>AUTÊNTICOS / ÍNTEGROS</span>
            <CheckCircle2 size={16} color="#10b981" />
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#10b981' }}>{stats?.totalValidos ?? 0}</div>
          <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>hashes & assinaturas válidos</div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))', fontWeight: 700 }}>PENDENTES</span>
            <Clock size={16} color="#f59e0b" />
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#f59e0b' }}>{stats?.totalPendentes ?? 0}</div>
          <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>aguardando assinatura/pgto</div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))', fontWeight: 700 }}>CANCEL. / ESTORNOS / ALERTAS</span>
            <ShieldAlert size={16} color="#ef4444" />
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#ef4444' }}>{stats?.totalAlertas ?? 0}</div>
          <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>revogados ou inconsistentes</div>
        </div>

        <div className="kpi-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))', fontWeight: 700 }}>CONSULTAS QR / PÚBLICAS</span>
            <QrCode size={16} color="#a78bfa" />
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#a78bfa' }}>{stats?.totalValidacoesPublicas ?? 0}</div>
          <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>logs de recibos validados</div>
        </div>
      </div>

      {/* RESULTADO DA AUDITORIA EM LOTE (SE EXECUTADA) */}
      {batchAuditResult && (
        <div
          className="card"
          style={{
            padding: '14px 18px',
            border: `1px solid ${batchAuditResult.inconsistentes.length === 0 ? 'rgba(16, 185, 129, 0.4)' : 'rgba(245, 158, 11, 0.45)'}`,
            background: batchAuditResult.inconsistentes.length === 0 ? 'rgba(16, 185, 129, 0.06)' : 'rgba(245, 158, 11, 0.06)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {batchAuditResult.inconsistentes.length === 0 ? (
                <CheckCircle2 size={18} color="#10b981" />
              ) : (
                <AlertTriangle size={18} color="#f59e0b" />
              )}
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 800 }}>
                  {batchAuditResult.inconsistentes.length === 0
                    ? 'Varredura Criptográfica Aprovada — Nenhuma adulteração ou divergência encontrada'
                    : `Varredura detectou ${batchAuditResult.inconsistentes.length} registro(s) inconsistente(s) ou adulterado(s)`}
                </div>
                <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))' }}>
                  Executado em {fmtDate(batchAuditResult.checkedAt)} • {batchAuditResult.canceladosEstornadosCount} registro(s) cancelados/estornados/substituídos
                </div>
              </div>
            </div>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setBatchAuditResult(null)}>
              <X size={15} />
            </button>
          </div>
          {batchAuditResult.inconsistentes.length > 0 && (
            <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {batchAuditResult.inconsistentes.map((inc) => (
                <button
                  key={inc.id}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSelectedDossier(inc)}
                  style={{ borderColor: 'rgba(239, 68, 68, 0.45)', color: '#fca5a5' }}
                >
                  <AlertTriangle size={12} /> {inc.moduloLabel}: {inc.protocolo}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CONSOLE DE VALIDAÇÃO INSTANTÂNEA */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          style={{
            padding: '12px 18px',
            borderBottom: '1px solid hsl(var(--border-subtle))',
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            background: 'hsl(var(--bg-elevated))',
          }}
        >
          <button
            type="button"
            className={`btn btn-sm ${consoleTab === 'codigo' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setConsoleTab('codigo')}
          >
            <ScanLine size={14} /> Validar Código, Hash, QR ou Boleto
          </button>
          <button
            type="button"
            className={`btn btn-sm ${consoleTab === 'arquivo' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setConsoleTab('arquivo')}
          >
            <Fingerprint size={14} /> Verificar Arquivo PDF/Documento (SHA-256)
          </button>
          <button
            type="button"
            className={`btn btn-sm ${consoleTab === 'auditoria' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setConsoleTab('auditoria')}
          >
            <History size={14} /> Logs de Validações ({recentLogs.length})
          </button>
        </div>

        <div style={{ padding: 18 }}>
          {consoleTab === 'codigo' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  handleVerifyQuery()
                }}
                style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}
              >
                <div style={{ position: 'relative', flex: 1, minWidth: 260 }}>
                  <Search
                    size={16}
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'hsl(var(--text-muted))',
                    }}
                  />
                  <input
                    type="text"
                    className="form-input"
                    style={{ paddingLeft: 38, height: 42, fontSize: 13.5 }}
                    placeholder="Cole código de protocolo (IMP-..., REC-..., #FORM-...), hash SHA-256, URL do QR Code ou linha digitável..."
                    value={verifyInput}
                    onChange={(e) => setVerifyInput(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 42 }}
                  onClick={() => setScannerOpen(true)}
                >
                  <QrCode size={16} /> Ler QR Code
                </button>
                <button type="submit" className="btn btn-primary" style={{ height: 42 }} disabled={verifying}>
                  {verifying ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                  Conferir Agora
                </button>
              </form>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 11.5, color: 'hsl(var(--text-muted))' }}>
                <span>Aceita automaticamente:</span>
                {[
                  'IMP-2027-XXXXXX',
                  'REC-2026-00001',
                  'IMP-SAIDA-...',
                  'IMP-AUT-...',
                  'IMP-IRPF-...',
                  'IMP-DOC-...',
                  'IMP-PRV-...',
                  '#FORM-...',
                  'SHA-256 (64 hex)',
                  'URL /recibo/cobranca/...?sig=...',
                  'Boleto 44/47 dígitos',
                ].map((ex) => (
                  <code
                    key={ex}
                    style={{
                      padding: '2px 7px',
                      borderRadius: 6,
                      background: 'hsl(var(--bg-elevated))',
                      border: '1px solid hsl(var(--border-subtle))',
                      fontSize: 10.5,
                    }}
                  >
                    {ex}
                  </code>
                ))}
              </div>

              {/* RESULTADO DA VERIFICAÇÃO INSTANTÂNEA */}
              {verifyResult && (
                <div
                  style={{
                    marginTop: 6,
                    padding: 16,
                    borderRadius: 14,
                    background: 'hsl(var(--bg-elevated))',
                    border: '1px solid hsl(var(--border-default))',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div style={{ fontSize: 13, fontWeight: 800 }}>
                      Resultado para <code style={{ color: '#38bdf8' }}>{verifyResult.queryNormalized}</code>{' '}
                      <span style={{ fontSize: 11, color: 'hsl(var(--text-muted))', fontWeight: 500 }}>
                        ({verifyResult.detectedKind})
                      </span>
                    </div>
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setVerifyResult(null)}>
                      <X size={14} />
                    </button>
                  </div>

                  {verifyResult.warningMessage && (
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: 10,
                        background: 'rgba(245, 158, 11, 0.12)',
                        border: '1px solid rgba(245, 158, 11, 0.35)',
                        color: '#fbbf24',
                        fontSize: 12.5,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                      <span>{verifyResult.warningMessage}</span>
                    </div>
                  )}

                  {/* Análise Matemática de Boleto */}
                  {verifyResult.boletoAnalysis && (
                    <div
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: 'hsl(var(--bg-surface))',
                        border: `1px solid ${verifyResult.boletoAnalysis.valido ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.45)'}`,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 14, color: verifyResult.boletoAnalysis.valido ? '#10b981' : '#ef4444' }}>
                          <Barcode size={18} />
                          {verifyResult.boletoAnalysis.valido
                            ? 'Boleto Bancário Matematicamente Válido (Módulo 10 & 11)'
                            : 'Boleto com Falha nos Dígitos Verificadores'}
                        </div>
                        <span style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8' }}>
                          {verifyResult.boletoAnalysis.bancoCodigo} — {verifyResult.boletoAnalysis.bancoNome}
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, fontSize: 12 }}>
                        <div>
                          <div style={{ color: 'hsl(var(--text-muted))', fontSize: 10.5 }}>Valor Nominal</div>
                          <div style={{ fontWeight: 800, fontSize: 14, color: '#10b981' }}>
                            {verifyResult.boletoAnalysis.valorNominal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                          </div>
                        </div>
                        <div>
                          <div style={{ color: 'hsl(var(--text-muted))', fontSize: 10.5 }}>Vencimento (Fator {verifyResult.boletoAnalysis.fatorVencimento})</div>
                          <div style={{ fontWeight: 700 }}>
                            {verifyResult.boletoAnalysis.dataVencimento
                              ? verifyResult.boletoAnalysis.dataVencimento.split('-').reverse().join('/')
                              : 'Contra apresentação'}
                          </div>
                        </div>
                        <div>
                          <div style={{ color: 'hsl(var(--text-muted))', fontSize: 10.5 }}>DAC Geral (Mód. 11)</div>
                          <div style={{ fontWeight: 700, color: verifyResult.boletoAnalysis.dvGeralValido ? '#10b981' : '#ef4444' }}>
                            Informado: {verifyResult.boletoAnalysis.dvGeralInformado} / Calc: {verifyResult.boletoAnalysis.dvGeralCalculado}
                          </div>
                        </div>
                        {verifyResult.boletoAnalysis.itauDetalhes && (
                          <div>
                            <div style={{ color: 'hsl(var(--text-muted))', fontSize: 10.5 }}>Itaú (Carteira / Nosso Nº)</div>
                            <div style={{ fontWeight: 700 }}>
                              {verifyResult.boletoAnalysis.itauDetalhes.carteira} / {verifyResult.boletoAnalysis.itauDetalhes.nossoNumero}-{verifyResult.boletoAnalysis.itauDetalhes.dvNossoNumero}
                            </div>
                          </div>
                        )}
                      </div>

                      {verifyResult.boletoAnalysis.erros.length > 0 && (
                        <div style={{ marginTop: 10, fontSize: 12, color: '#f87171' }}>
                          {verifyResult.boletoAnalysis.erros.map((er, i) => (
                            <div key={i}>• {er}</div>
                          ))}
                        </div>
                      )}

                      {verifyResult.boletoAnalysis.tituloVinculado && (
                        <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 8, background: 'rgba(16, 185, 129, 0.1)', fontSize: 12 }}>
                          <strong>Título localizado no ERP:</strong> {verifyResult.boletoAnalysis.tituloVinculado.aluno} •{' '}
                          {verifyResult.boletoAnalysis.tituloVinculado.descricao} • Status:{' '}
                          <strong>{verifyResult.boletoAnalysis.tituloVinculado.status}</strong>
                        </div>
                      )}
                    </div>
                  )}

                  {verifyResult.matches.length === 0 && !verifyResult.boletoAnalysis && (
                    <div style={{ fontSize: 13, color: 'hsl(var(--text-muted))', padding: '8px 0' }}>
                      Nenhum contrato, recibo, cobrança, declaração, autorização ou protocolo encontrado para esta consulta.
                    </div>
                  )}

                  {verifyResult.matches.map((m) => {
                    const st = VERDICT_STYLE[m.verdict] || VERDICT_STYLE.nao_encontrado
                    return (
                      <div
                        key={m.id}
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          background: 'hsl(var(--bg-surface))',
                          border: `1px solid ${st.border}`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div
                            style={{
                              width: 38,
                              height: 38,
                              borderRadius: 10,
                              background: st.bg,
                              color: st.color,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <VerdictIcon verdict={m.verdict} size={18} />
                          </div>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>
                                {m.moduloLabel}
                              </span>
                              <code style={{ fontSize: 12, fontWeight: 800, color: '#38bdf8' }}>{m.protocolo}</code>
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 800,
                                  padding: '2px 8px',
                                  borderRadius: 99,
                                  background: st.bg,
                                  color: st.color,
                                }}
                              >
                                {m.verdictLabel}
                              </span>
                            </div>
                            <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2 }}>
                              {m.titulo} — {m.pessoaNome}
                            </div>
                            <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))' }}>
                              {m.verdictDetalhes}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: 8 }}>
                          {m.publicPortalUrl && (
                            <a href={m.publicPortalUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                              <ExternalLink size={13} /> Portal Público
                            </a>
                          )}
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => setSelectedDossier(m)}>
                            <Eye size={13} /> Dossiê Completo
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {consoleTab === 'arquivo' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,image/*,.doc,.docx,.xml,.txt"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) handleFileUpload(f)
                  e.target.value = ''
                }}
              />
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const f = e.dataTransfer.files?.[0]
                  if (f) handleFileUpload(f)
                }}
                style={{
                  border: '2px dashed hsl(var(--border-default))',
                  borderRadius: 14,
                  padding: '28px 20px',
                  textAlign: 'center',
                  cursor: 'pointer',
                  background: 'hsl(var(--bg-elevated))',
                }}
              >
                {fileChecking ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                    <Loader2 size={28} className="animate-spin" color="#38bdf8" />
                    <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                      Calculando SHA-256 local e conferindo na base oficial...
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                    <Upload size={32} color="#38bdf8" />
                    <div style={{ fontSize: 14, fontWeight: 700 }}>
                      Clique ou arraste um PDF ou documento aqui para verificação SHA-256
                    </div>
                    <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                      O hash SHA-256 é calculado no seu navegador (Web Crypto API) e comparado com contratos, anexos, CredImpacto e assinaturas.
                    </div>
                  </div>
                )}
              </div>

              {fileResult && (
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: fileResult.autentico ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                    border: `1px solid ${fileResult.autentico ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)'}`,
                  }}
                >
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: fileResult.autentico ? '#10b981' : '#f87171' }}>
                    {fileResult.autentico
                      ? `Arquivo "${fileResult.fileName}" AUTÊNTICO e INALTERADO`
                      : `Arquivo "${fileResult.fileName}" NÃO corresponde a nenhum registro selado`}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'hsl(var(--text-secondary))', marginTop: 4, wordBreak: 'break-all' }}>
                    SHA-256 Calculado: <code>{fileResult.hashChecked}</code>
                  </div>
                  {fileResult.matches.length > 0 && (
                    <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {fileResult.matches.map((m) => (
                        <button key={m.id} type="button" className="btn btn-primary btn-sm" onClick={() => setSelectedDossier(m)}>
                          <Eye size={13} /> Abrir {m.moduloLabel}: {m.protocolo}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {consoleTab === 'auditoria' && (
            <div style={{ overflowX: 'auto' }}>
              {recentLogs.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'hsl(var(--text-muted))', fontSize: 13 }}>
                  Nenhuma consulta de validação registrada até o momento.
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid hsl(var(--border-subtle))', textAlign: 'left', color: 'hsl(var(--text-muted))' }}>
                      <th style={{ padding: '8px 10px' }}>Data/Hora</th>
                      <th style={{ padding: '8px 10px' }}>Origem</th>
                      <th style={{ padding: '8px 10px' }}>Código / Token</th>
                      <th style={{ padding: '8px 10px' }}>Resultado</th>
                      <th style={{ padding: '8px 10px' }}>Operador / IP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentLogs.map((l) => (
                      <tr key={l.id} style={{ borderBottom: '1px solid hsl(var(--border-subtle))' }}>
                        <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>{fmtDate(l.dataHora)}</td>
                        <td style={{ padding: '8px 10px' }}>
                          <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 99, background: 'hsl(var(--bg-elevated))' }}>
                            {l.origem === 'recibos' ? 'QR Recibo' : 'Central Admin'}
                          </span>
                        </td>
                        <td style={{ padding: '8px 10px' }}>
                          <code style={{ fontSize: 11.5, color: '#38bdf8' }}>{l.codigo}</code>
                        </td>
                        <td style={{ padding: '8px 10px' }}>
                          <strong>{l.status}</strong> — <span style={{ color: 'hsl(var(--text-muted))' }}>{l.mensagem}</span>
                        </td>
                        <td style={{ padding: '8px 10px', color: 'hsl(var(--text-muted))' }}>
                          {l.usuario} {l.ip ? `(${l.ip})` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </div>

      {/* EXPLORADOR POR MÓDULOS */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {/* Abas dos Módulos */}
        <div
          style={{
            padding: '12px 16px',
            borderBottom: '1px solid hsl(var(--border-subtle))',
            display: 'flex',
            gap: 6,
            flexWrap: 'wrap',
            background: 'hsl(var(--bg-elevated))',
          }}
        >
          {MODULE_TABS.map((tab) => {
            const count =
              tab.key === 'todos'
                ? stats?.totalRegistros ?? 0
                : stats?.porModulo.find((m) => m.modulo === tab.key)?.total ?? 0
            const active = activeModule === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setActiveModule(tab.key)
                  setPage(1)
                }}
              >
                <span>{tab.label}</span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 800,
                    padding: '1px 6px',
                    borderRadius: 99,
                    background: active ? 'rgba(255,255,255,0.22)' : 'hsl(var(--bg-surface))',
                  }}
                >
                  {count}
                </span>
              </button>
            )
          })}
        </div>

        {/* Barra de Filtros */}
        <div
          style={{
            padding: '12px 16px',
            borderBottom: '1px solid hsl(var(--border-subtle))',
            display: 'flex',
            gap: 10,
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'hsl(var(--text-muted))',
              }}
            />
            <input
              type="text"
              className="form-input"
              style={{ paddingLeft: 32, height: 36, fontSize: 12.5 }}
              placeholder="Filtrar por protocolo, aluno, responsável, colaborador ou hash..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
            />
          </div>

          <select
            className="form-input"
            style={{ width: 190, height: 36, fontSize: 12.5 }}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              setPage(1)
            }}
          >
            <option value="todos">Todos os status</option>
            <option value="autentico">Autênticos / Íntegros</option>
            <option value="pendente">Pendentes</option>
            <option value="alertas">Todos os Alertas</option>
            <option value="cancelado">Cancelados / Revogados</option>
            <option value="estornado">Estornados</option>
            <option value="inconsistente">Inconsistentes</option>
            <option value="adulterado">Falha Criptográfica</option>
          </select>

          <input
            type="date"
            className="form-input"
            style={{ width: 145, height: 36, fontSize: 12.5 }}
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value)
              setPage(1)
            }}
            title="Data inicial"
          />
          <input
            type="date"
            className="form-input"
            style={{ width: 145, height: 36, fontSize: 12.5 }}
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value)
              setPage(1)
            }}
            title="Data final"
          />
        </div>

        {/* Tabela de Registros */}
        <div style={{ overflowX: 'auto' }}>
          {items.length === 0 ? (
            <div style={{ padding: '48px 20px', textAlign: 'center', color: 'hsl(var(--text-muted))' }}>
              <FileCheck2 size={40} style={{ margin: '0 auto 10px', opacity: 0.3 }} />
              <div style={{ fontSize: 14, fontWeight: 700, color: 'hsl(var(--text-primary))' }}>
                Nenhum registro encontrado para os filtros aplicados
              </div>
              <div style={{ fontSize: 12, marginTop: 4 }}>
                Ajuste a busca ou alterne entre os módulos acima para inspecionar os dados reais.
              </div>
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr
                  style={{
                    borderBottom: '1px solid hsl(var(--border-subtle))',
                    background: 'hsl(var(--bg-elevated))',
                    textAlign: 'left',
                    fontSize: 11,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: 'hsl(var(--text-muted))',
                  }}
                >
                  <th style={{ padding: '10px 14px' }}>Módulo</th>
                  <th style={{ padding: '10px 14px' }}>Protocolo / Código</th>
                  <th style={{ padding: '10px 14px' }}>Documento & Titular</th>
                  <th style={{ padding: '10px 14px' }}>Data</th>
                  <th style={{ padding: '10px 14px' }}>Valor / Nota</th>
                  <th style={{ padding: '10px 14px' }}>Hash / Token</th>
                  <th style={{ padding: '10px 14px' }}>Veredicto</th>
                  <th style={{ padding: '10px 14px', textAlign: 'right' }}>Conferência</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const st = VERDICT_STYLE[item.verdict] || VERDICT_STYLE.nao_encontrado
                  return (
                    <tr
                      key={item.id}
                      style={{
                        borderBottom: '1px solid hsl(var(--border-subtle))',
                        cursor: 'pointer',
                      }}
                      onClick={() => setSelectedDossier(item)}
                    >
                      <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: 8,
                            background: 'hsl(var(--bg-elevated))',
                            border: '1px solid hsl(var(--border-subtle))',
                          }}
                        >
                          {item.moduloLabel}
                        </span>
                      </td>
                      <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <code style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8' }}>
                            {item.protocolo}
                          </code>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            onClick={(e) => {
                              e.stopPropagation()
                              copyQuick(`p-${item.id}`, item.protocolo)
                            }}
                            title="Copiar protocolo"
                          >
                            {copiedId === `p-${item.id}` ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                          </button>
                        </div>
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        <div style={{ fontWeight: 700, color: 'hsl(var(--text-primary))' }}>{item.pessoaNome}</div>
                        <div style={{ fontSize: 11.5, color: 'hsl(var(--text-muted))' }}>
                          {item.titulo}
                          {item.pessoaSecundaria ? ` • ${item.pessoaSecundaria}` : ''}
                        </div>
                      </td>
                      <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', color: 'hsl(var(--text-secondary))' }}>
                        {fmtDate(item.dataEmissao)}
                      </td>
                      <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', fontWeight: 700, color: '#10b981' }}>
                        {fmtMoney(item.valor, item.modulo)}
                      </td>
                      <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                        {item.hashPrincipal ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                            <code style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                              {item.hashPrincipal.slice(0, 14)}…
                            </code>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon btn-sm"
                              onClick={(e) => {
                                e.stopPropagation()
                                copyQuick(`h-${item.id}`, item.hashPrincipal!)
                              }}
                              title="Copiar hash completo"
                            >
                              {copiedId === `h-${item.id}` ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            fontSize: 11,
                            fontWeight: 800,
                            padding: '3px 9px',
                            borderRadius: 99,
                            background: st.bg,
                            color: st.color,
                            border: `1px solid ${st.border}`,
                          }}
                        >
                          <VerdictIcon verdict={item.verdict} size={12} />
                          {item.verdictLabel}
                        </span>
                      </td>
                      <td style={{ padding: '10px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          {item.publicPortalUrl && (
                            <a
                              href={item.publicPortalUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-ghost btn-icon btn-sm"
                              onClick={(e) => e.stopPropagation()}
                              title="Abrir página pública de validação"
                            >
                              <ExternalLink size={14} />
                            </a>
                          )}
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={(e) => {
                              e.stopPropagation()
                              setSelectedDossier(item)
                            }}
                          >
                            <Eye size={13} /> Dossiê
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Paginação */}
        <div
          style={{
            padding: '12px 16px',
            borderTop: '1px solid hsl(var(--border-subtle))',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            fontSize: 12,
            color: 'hsl(var(--text-muted))',
          }}
        >
          <div>
            Exibindo <strong>{items.length}</strong> de <strong>{total}</strong> registro(s) • Página{' '}
            <strong>{page}</strong> de <strong>{totalPages}</strong>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={14} /> Anterior
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Próxima <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* MODAIS */}
      <QrCodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(val) => handleVerifyQuery(val)}
      />

      <ValidationDossierModal
        item={selectedDossier}
        onClose={() => setSelectedDossier(null)}
      />
    </div>
  )
}

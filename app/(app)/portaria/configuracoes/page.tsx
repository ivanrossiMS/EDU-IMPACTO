'use client'

import { useState, useEffect, useRef } from 'react'
import { useApiQuery } from '@/hooks/useApi'
import {
  Settings, Save, RefreshCw, CheckCircle, XCircle, Clock, Shield, Users,
  Camera, Activity, Lock, Key, ShieldAlert, Check, Trash2,
  Eye, Search, X, User, LogIn, CheckCircle2, ArrowRightLeft, Sparkles, UserPlus
} from 'lucide-react'
import { SyncAcessosModal } from '@/components/portaria/SyncAcessosModal'
import { PortariaMovimentacoesPanel } from '@/components/portaria/PortariaMovimentacoesPanel'

const ACCENT = '#06b6d4'

interface PortariaConfig {
  sync_automatica_novos_alunos: boolean
  remover_inativos_automaticamente: boolean
  reenviar_foto_ao_atualizar: boolean
  permitir_multiplas_entradas?: boolean
  bloquear_saida_nao_autorizados?: boolean
  intervalo_sync_minutos: number
  fallback_matricula_como_codigo: boolean
  token_seguranca_webhook: string
}

const DEFAULT_CONFIG: PortariaConfig = {
  sync_automatica_novos_alunos: true,
  remover_inativos_automaticamente: true,
  reenviar_foto_ao_atualizar: true,
  permitir_multiplas_entradas: false,
  bloquear_saida_nao_autorizados: true,
  intervalo_sync_minutos: 30,
  fallback_matricula_como_codigo: true,
  token_seguranca_webhook: '',
}

export default function PortariaConfigPage() {
  const [config, setConfig] = useState<PortariaConfig>(DEFAULT_CONFIG)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null)
  const [syncingPhotos, setSyncingPhotos] = useState(false)
  const [syncingQueueAll, setSyncingQueueAll] = useState(false)
  const [showAcessosModal, setShowAcessosModal] = useState(false)
  const [movRefreshKey, setMovRefreshKey] = useState(0)

  const [showSyncModal, setShowSyncModal] = useState(false)
  const syncPollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    return () => {
      if (syncPollIntervalRef.current) {
        clearInterval(syncPollIntervalRef.current)
        syncPollIntervalRef.current = null
      }
    }
  }, [])
  const [affectedCount, setAffectedCount] = useState(0)
  const [syncStep, setSyncStep] = useState<'preview' | 'syncing' | 'completed' | 'error'>('preview')
  const [syncProcessed, setSyncProcessed] = useState(0)
  const [syncTotal, setSyncTotal] = useState(0)
  const [syncMode, setSyncMode] = useState<'only_missing' | 'all'>('only_missing')
  const [syncPreviewAll, setSyncPreviewAll] = useState(0)
  const [syncPreviewMissing, setSyncPreviewMissing] = useState(0)
  const [syncPreviewAllList, setSyncPreviewAllList] = useState<any[]>([])
  const [syncPreviewMissingList, setSyncPreviewMissingList] = useState<any[]>([])

  // Estados para Sincronização de Alunos Novos
  const [showNovosModal, setShowNovosModal] = useState(false)
  const [loadingNovosPreview, setLoadingNovosPreview] = useState(false)
  const [syncingNovos, setSyncingNovos] = useState(false)
  const [novosData, setNovosData] = useState<{
    novosAlunos: any[]
    totalNovos: number
    totalOperacoes: number
    totalAtivosErp: number
    dispositivosVerificados: any[]
  } | null>(null)

  const handleOpenSyncNovosModal = async () => {
    setLoadingNovosPreview(true)
    try {
      const res = await fetch('/api/portaria/sync-novos')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao analisar catracas')
      setNovosData(data)
      setShowNovosModal(true)
    } catch (err: any) {
      setToast({ msg: err.message || 'Erro ao analisar catracas', type: 'error' })
      setTimeout(() => setToast(null), 4500)
    } finally {
      setLoadingNovosPreview(false)
    }
  }

  const handleExecuteSyncNovos = async () => {
    setSyncingNovos(true)
    try {
      const res = await fetch('/api/portaria/sync-novos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao sincronizar alunos novos')
      setToast({ msg: `🎉 ${data.message || 'Alunos novos cadastrados com sucesso nas catracas!'}`, type: 'success' })
      setShowNovosModal(false)
      refetchQueue()
      refetchQueueDetails()
      setMovRefreshKey(k => k + 1)
    } catch (err: any) {
      setToast({ msg: err.message, type: 'error' })
    } finally {
      setSyncingNovos(false)
      setTimeout(() => setToast(null), 4500)
    }
  }

  // Fetch config from the configuracoes table
  const { data: configRes, isLoading } = useApiQuery<any>(
    ['portaria-config'],
    '/api/configuracoes',
    { chave: 'portaria_config' },
    { staleTime: 60000 }
  )

  // Fetch pending queue count
  const { data: queueData, refetch: refetchQueue } = useApiQuery<any>(
    ['portaria-sync-queue-count'],
    '/api/portaria/sync-queue',
    { limit: 1 },
    { staleTime: 10000 }
  )

  const pendingQueueCount = queueData?.total ?? 0

  const [processingQueue, setProcessingQueue] = useState(false)
  const [queueProgress, setQueueProgress] = useState({ processed: 0, total: 0 })

  const handleProcessQueueDirectly = async () => {
    setProcessingQueue(true)
    setQueueProgress({ processed: 0, total: 0 })
    try {
      const res = await fetch('/api/portaria/processar-fila', { method: 'POST' })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'Erro ao processar fila diretamente')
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
              const data = JSON.parse(line)
              if (data.status === 'started' || data.status === 'progress') {
                setQueueProgress({ processed: data.processed || 0, total: data.total || 0 })
              } else if (data.status === 'completed') {
                setToast({ msg: `✅ ${data.message || 'Transmissão direta para as catracas concluída com sucesso!'}`, type: 'success' })
              }
            } catch {}
          }
        }
      }

      refetchQueue()
      refetchQueueDetails()
    } catch (err: any) {
      setToast({ msg: err.message, type: 'error' })
    } finally {
      setProcessingQueue(false)
      setMovRefreshKey(k => k + 1)
      setTimeout(() => setToast(null), 4500)
    }
  }

  const handleEnqueueAllStudents = async () => {
    setSyncingQueueAll(true)
    try {
      const res = await fetch('/api/portaria/sync-queue', {
        method: 'PUT'
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao agendar sincronização global')
      setToast({ msg: '⚡ Alunos enfileirados! Transmitindo diretamente para as catracas...', type: 'success' })
      refetchQueue()
      await handleProcessQueueDirectly()
    } catch (err: any) {
      setToast({ msg: err.message, type: 'error' })
    } finally {
      setSyncingQueueAll(false)
      setTimeout(() => setToast(null), 4500)
    }
  }

  const [purgingInactives, setPurgingInactives] = useState(false)

  const handlePurgeInactiveStudents = async () => {
    setPurgingInactives(true)
    try {
      const res = await fetch('/api/portaria/sync-queue', {
        method: 'DELETE'
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao agendar exclusão de inativos')
      setToast({ msg: '🗑️ Inativos identificados! Transmitindo exclusão direta nas catracas...', type: 'success' })
      refetchQueue()
      await handleProcessQueueDirectly()
    } catch (err: any) {
      setToast({ msg: err.message, type: 'error' })
    } finally {
      setPurgingInactives(false)
      setTimeout(() => setToast(null), 4500)
    }
  }

  const [showQueueModal, setShowQueueModal] = useState(false)
  const [queueSearch, setQueueSearch] = useState('')
  const [clearingQueue, setClearingQueue] = useState(false)
  const [deletingQueueKey, setDeletingQueueKey] = useState<string | null>(null)

  // Fetch pending queue full details when modal is open
  const { data: queueDetails, isLoading: loadingQueueDetails, refetch: refetchQueueDetails } = useApiQuery<any>(
    ['portaria-sync-queue-details', showQueueModal ? 'open' : 'closed'],
    '/api/portaria/sync-queue',
    { limit: 500 },
    { enabled: showQueueModal, staleTime: 5000 }
  )

  const handleClearQueue = async () => {
    if (!confirm('Deseja realmente limpar toda a fila de pendências de envio?')) return
    setClearingQueue(true)
    try {
      const res = await fetch('/api/portaria/sync-queue?clear_all=true', { method: 'DELETE' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao limpar fila')
      setToast({ msg: '🗑️ Fila de pendências limpa com sucesso!', type: 'success' })
      refetchQueue()
      refetchQueueDetails()
      setMovRefreshKey(k => k + 1)
    } catch (err: any) {
      setToast({ msg: err.message, type: 'error' })
    } finally {
      setClearingQueue(false)
      setTimeout(() => setToast(null), 4000)
    }
  }

  const handleDeleteQueueItem = async (item: any) => {
    const key = `${item.aluno_id}|${item.dispositivo_id}`
    if (!confirm(`Excluir o envio pendente de "${item.nome || item.aluno_id}" na catraca ${item.dispositivo_id}?`)) return
    setDeletingQueueKey(key)
    try {
      const params = new URLSearchParams({ aluno_id: String(item.aluno_id) })
      if (item.dispositivo_id) params.set('dispositivo_id', String(item.dispositivo_id))
      const res = await fetch(`/api/portaria/sync-queue?${params.toString()}`, { method: 'DELETE' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Erro ao excluir item da fila')
      setToast({ msg: '🗑️ Envio excluído da fila de pendências!', type: 'success' })
      refetchQueue()
      refetchQueueDetails()
      setMovRefreshKey(k => k + 1)
    } catch (err: any) {
      setToast({ msg: err.message, type: 'error' })
    } finally {
      setDeletingQueueKey(null)
      setTimeout(() => setToast(null), 4000)
    }
  }

  const filteredQueueItems = (queueDetails?.pendentes || []).filter((item: any) => {
    if (!queueSearch.trim()) return true
    const term = queueSearch.toLowerCase()
    return (
      (item.nome && item.nome.toLowerCase().includes(term)) ||
      (item.aluno_id && String(item.aluno_id).toLowerCase().includes(term)) ||
      (item.numeric_id && String(item.numeric_id).includes(term)) ||
      (item.dispositivo_id && String(item.dispositivo_id).toLowerCase().includes(term))
    )
  })

  useEffect(() => {
    if (configRes) {
      try {
        const val = configRes.valor || configRes.data?.valor || configRes
        if (val && typeof val === 'object') {
          setConfig({ ...DEFAULT_CONFIG, ...val })
        }
      } catch { /* use default */ }
    }
  }, [configRes])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showSyncModal && syncStep === 'syncing') {
          e.preventDefault()
          e.stopPropagation()
        } else if (showSyncModal) {
          setShowSyncModal(false)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showSyncModal, syncStep])

  const handleSave = async () => {
    setSaving(true)
    try {
      const res = await fetch('/api/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chave: 'portaria_config', valor: config }),
      })
      if (!res.ok) throw new Error('Erro ao salvar configurações')
      setToast({ msg: 'Configurações salvas com sucesso!', type: 'success' })
      setMovRefreshKey(k => k + 1)
    } catch (err: any) {
      setToast({ msg: err.message, type: 'error' })
    }
    setSaving(false)
    setTimeout(() => setToast(null), 4000)
  }

  const handleToggleMultiplasEntradas = async (enable: boolean) => {
    const updatedConfig = { ...config, permitir_multiplas_entradas: enable }
    setConfig(updatedConfig)
    setSaving(true)
    try {
      const res = await fetch('/api/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chave: 'portaria_config', valor: updatedConfig }),
      })
      if (!res.ok) throw new Error('Erro ao salvar configuração no servidor')
      setToast({
        msg: enable
          ? '⚡ Modo Ativado: O sistema agora registrará TODAS as entradas dos alunos nas catracas!'
          : '🔒 Modo Restaurado: O sistema registrará apenas a 1ª entrada do dia (outras serão ignoradas).',
        type: 'success'
      })
      setMovRefreshKey(k => k + 1)
    } catch (err: any) {
      setToast({ msg: err.message || 'Erro ao atualizar configuração', type: 'error' })
      setConfig(config)
    } finally {
      setSaving(false)
      setTimeout(() => setToast(null), 4500)
    }
  }

  const handleToggleBloquearSaida = async (enable: boolean) => {
    const updatedConfig = { ...config, bloquear_saida_nao_autorizados: enable }
    setConfig(updatedConfig)
    setSaving(true)
    try {
      const res = await fetch('/api/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chave: 'portaria_config', valor: updatedConfig }),
      })
      if (!res.ok) throw new Error('Erro ao salvar configuração no servidor')
      setToast({
        msg: enable
          ? '🛡️ Bloqueio de saída ativado: o sincronizador aplicará o bloqueio na saída .150/.154 e .155 automaticamente.'
          : '🔓 Bloqueio de saída pausado: o sincronizador liberará a saída na .150/.154 e .155 na próxima auditoria (até 5 min).',
        type: 'success'
      })
      setMovRefreshKey(k => k + 1)
    } catch (err: any) {
      setToast({ msg: err.message || 'Erro ao atualizar configuração', type: 'error' })
      setConfig(config)
    } finally {
      setSaving(false)
      setTimeout(() => setToast(null), 4500)
    }
  }

  const handleRequestSyncPhotos = async () => {
    setSyncingPhotos(true)
    try {
      const res = await fetch('/api/portaria/sync-fotos?preview=true', {
        method: 'POST'
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao calcular preview')
      
      const missing = data.countMissing ?? data.count ?? 0
      const totalAll = data.countAll ?? missing
      
      setSyncPreviewAll(totalAll)
      setSyncPreviewMissing(missing)
      setSyncPreviewAllList(data.studentsAll || [])
      setSyncPreviewMissingList(data.studentsMissing || [])
      setAffectedCount(missing)
      setSyncMode('only_missing')
      setSyncStep('preview')
      setShowSyncModal(true)
    } catch (err: any) {
      setToast({ msg: err.message, type: 'error' })
      setTimeout(() => setToast(null), 4000)
    } finally {
      setSyncingPhotos(false)
    }
  }


  const handleExecuteSyncPhotos = async () => {
    setSyncStep('syncing')
    setSyncProcessed(0)
    const currentTotal = syncMode === 'all' ? syncPreviewAll : syncPreviewMissing
    setSyncTotal(currentTotal)
    
    try {
      const res = await fetch(`/api/portaria/sync-fotos?preview=false&mode=${syncMode}`, {
        method: 'POST'
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao iniciar sincronização')
      
      // Monitoramento em tempo real do progresso via polling (800ms)
      if (syncPollIntervalRef.current) clearInterval(syncPollIntervalRef.current)
      const interval = setInterval(async () => {
        try {
          const progRes = await fetch('/api/portaria/sync-fotos')
          if (!progRes.ok) return
          const progData = await progRes.json()
          
          setSyncProcessed(progData.processed || 0)
          setSyncTotal(progData.total || currentTotal)
          
          if (progData.status === 'error') {
            clearInterval(interval)
            syncPollIntervalRef.current = null
            setToast({ msg: progData.error || 'Erro desconhecido na sincronização.', type: 'error' })
            setSyncStep('error')
            setMovRefreshKey(k => k + 1)
            return
          }

          const isDone = progData.status === 'completed' || 
                         (progData.total > 0 && progData.processed >= progData.total)
          
          if (isDone) {
            clearInterval(interval)
            syncPollIntervalRef.current = null
            setSyncStep('completed')
            setMovRefreshKey(k => k + 1)
          }
        } catch { /* ignorar erro de rede pontual no pooling */ }
      }, 800)
      syncPollIntervalRef.current = interval
    } catch (err: any) {
      setToast({ msg: err.message, type: 'error' })
      setSyncStep('error')
      setTimeout(() => setToast(null), 4000)
    }
  }

  const Toggle = ({ value, onChange, label, desc, icon }: { value: boolean; onChange: (v: boolean) => void; label: string; desc: string; icon: React.ReactNode }) => (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 16, padding: '18px 20px',
      background: 'hsl(var(--bg-base))', borderRadius: 14,
      border: `1px solid ${value ? 'rgba(6,182,212,0.25)' : 'hsl(var(--border-subtle))'}`,
      transition: 'all 0.2s',
      boxShadow: value ? '0 4px 15px rgba(6,182,212,0.02)' : 'none'
    }}>
      <div style={{
        width: 42, height: 42, borderRadius: 12,
        background: value ? `${ACCENT}12` : 'hsl(var(--bg-elevated))',
        border: `1px solid ${value ? `${ACCENT}30` : 'hsl(var(--border-subtle))'}`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: value ? ACCENT : 'hsl(var(--text-muted))', flexShrink: 0,
        transition: 'all 0.2s',
      }}>
        {icon}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, color: 'hsl(var(--text-primary))', marginBottom: 3 }}>{label}</div>
        <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', lineHeight: 1.5 }}>{desc}</div>
      </div>
      <button
        onClick={() => onChange(!value)}
        style={{
          width: 48, height: 26, borderRadius: 13, border: 'none', cursor: 'pointer',
          background: value ? ACCENT : 'hsl(var(--border-subtle))',
          position: 'relative', transition: 'background 0.25s',
          flexShrink: 0,
        }}
      >
        <div style={{
          width: 20, height: 20, borderRadius: '50%', background: '#fff',
          position: 'absolute', top: 3,
          left: value ? 25 : 3,
          transition: 'left 0.25s cubic-bezier(0.4,0,0.2,1)',
          boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
        }} />
      </button>
    </div>
  )

  return (
    <div>
      {/* Toast */}
      {toast && (
        <div style={{
          position: 'fixed', top: 20, right: 20, zIndex: 10000,
          padding: '12px 20px', borderRadius: 12,
          background: toast.type === 'success' ? '#10b981' : '#f43f5e',
          color: '#fff', fontSize: 13, fontWeight: 700,
          boxShadow: '0 8px 30px rgba(0,0,0,0.3)',
          display: 'flex', alignItems: 'center', gap: 8,
          animation: 'slideIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
        }}>
          {toast.type === 'success' ? <CheckCircle size={15} /> : <XCircle size={15} />}
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div style={{ marginBottom: 28, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4 }}>
            <div style={{
              width: 42, height: 42, borderRadius: 12,
              background: `linear-gradient(135deg, ${ACCENT}, #0891b2)`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: `0 4px 15px ${ACCENT}30`
            }}>
              <Settings size={20} color="#fff" />
            </div>
            <div>
              <h1 style={{ fontFamily: 'Outfit,sans-serif', fontWeight: 900, fontSize: 24, margin: 0, letterSpacing: '-0.02em', color: '#0f172a' }}>Configurações da Portaria</h1>
              <p style={{ fontSize: 12.5, color: '#64748b', margin: 0 }}>
                Ajuste os parâmetros de sincronização, regras de horários e chaves de segurança da portaria inteligente
              </p>
            </div>
          </div>
        </div>
        <button
          onClick={handleSave}
          disabled={saving}
          style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '10px 24px', borderRadius: 12, fontSize: 13, fontWeight: 700,
            background: `linear-gradient(135deg, ${ACCENT}, #0891b2)`,
            border: 'none', color: '#fff', cursor: 'pointer',
            boxShadow: `0 4px 15px ${ACCENT}20`,
            opacity: saving ? 0.6 : 1,
          }}
        >
          {saving ? <Activity size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Save size={14} />}
          Salvar Configurações
        </button>
      </div>

      {isLoading ? (
        <div style={{ textAlign: 'center', padding: 64, color: 'hsl(var(--text-muted))' }}>
          <Activity size={24} style={{ margin: '0 auto 8px', animation: 'spin 1s linear infinite' }} />
          <div style={{ fontSize: 13, fontWeight: 600 }}>Buscando configurações no servidor...</div>
        </div>
      ) : (
        <>
        <div style={{
          display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 16
        }}>
          {/* Lado Esquerdo: Toggles */}
          <div style={{
            background: 'hsl(var(--bg-elevated))',
            border: '1px solid hsl(var(--border-subtle))',
            borderRadius: 22, padding: 24,
            display: 'flex', flexDirection: 'column', gap: 20
          }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', marginBottom: 12, letterSpacing: 1 }}>🔄 Regras de Sincronização Automática</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Toggle
                  value={config.sync_automatica_novos_alunos}
                  onChange={v => setConfig({ ...config, sync_automatica_novos_alunos: v })}
                  label="Sincronização automática de matriculados"
                  desc="Ao matricular um aluno no ERP, cadastrá-lo de forma automática na fila do iDFace"
                  icon={<Users size={18} />}
                />
                <Toggle
                  value={config.remover_inativos_automaticamente}
                  onChange={v => setConfig({ ...config, remover_inativos_automaticamente: v })}
                  label="Expurgar alunos inativos automaticamente"
                  desc="Ao remover ou desativar um aluno no ERP, exclui sua face da memória flash do leitor"
                  icon={<Shield size={18} />}
                />
                <Toggle
                  value={config.reenviar_foto_ao_atualizar}
                  onChange={v => setConfig({ ...config, reenviar_foto_ao_atualizar: v })}
                  label="Atualizar fotos automaticamente no hardware"
                  desc="Ao substituir a imagem de cadastro de um aluno, transmite o novo arquivo ao iDFace"
                  icon={<Camera size={18} />}
                />
              </div>
            </div>

            <div>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', marginBottom: 12, letterSpacing: 1 }}>⚙️ Modo Operacional da Catraca</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {/* Bloco Destaque: Registro de Entradas (Apenas 1ª vs Múltiplas) */}
                <div style={{
                  background: config.permitir_multiplas_entradas ? 'rgba(6,182,212,0.04)' : 'hsl(var(--bg-base))',
                  border: config.permitir_multiplas_entradas ? `1.5px solid ${ACCENT}` : '1px solid hsl(var(--border-subtle))',
                  borderRadius: 18,
                  padding: '20px 22px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 16,
                  transition: 'all 0.25s ease',
                  boxShadow: config.permitir_multiplas_entradas ? '0 8px 24px rgba(6,182,212,0.08)' : 'none'
                }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{
                        width: 38, height: 38, borderRadius: 10,
                        background: config.permitir_multiplas_entradas ? `${ACCENT}15` : 'hsl(var(--bg-elevated))',
                        border: `1px solid ${config.permitir_multiplas_entradas ? `${ACCENT}35` : 'hsl(var(--border-subtle))'}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        color: config.permitir_multiplas_entradas ? ACCENT : 'hsl(var(--text-muted))'
                      }}>
                        <LogIn size={18} />
                      </div>
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 900, color: 'hsl(var(--text-primary))' }}>
                          Registro de Entradas na Catraca
                        </div>
                        <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                          Defina se o sistema registra apenas a 1ª entrada ou todas as entradas ao longo do dia
                        </div>
                      </div>
                    </div>

                    {/* Badge de Status Atual */}
                    <div style={{
                      padding: '4px 12px', borderRadius: 20, fontSize: 11, fontWeight: 800,
                      display: 'inline-flex', alignItems: 'center', gap: 6,
                      background: config.permitir_multiplas_entradas ? '#ecfdf5' : '#fefce8',
                      color: config.permitir_multiplas_entradas ? '#059669' : '#ca8a04',
                      border: `1px solid ${config.permitir_multiplas_entradas ? '#a7f3d0' : '#fde047'}`
                    }}>
                      {config.permitir_multiplas_entradas ? (
                        <>
                          <CheckCircle2 size={13} strokeWidth={2.5} />
                          ATIVADO: Todas as Entradas
                        </>
                      ) : (
                        <>
                          <Lock size={12} strokeWidth={2.5} />
                          PADRÃO: Apenas 1ª Entrada
                        </>
                      )}
                    </div>
                  </div>

                  {/* Botões Seletores dos 2 Modos */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    {/* Opção 1: Apenas 1ª Entrada (Desativado / Padrão) */}
                    <button
                      type="button"
                      onClick={() => handleToggleMultiplasEntradas(false)}
                      disabled={saving}
                      style={{
                        textAlign: 'left',
                        padding: '14px 16px',
                        borderRadius: 14,
                        background: !config.permitir_multiplas_entradas ? 'hsl(var(--bg-elevated))' : 'transparent',
                        border: !config.permitir_multiplas_entradas 
                          ? '2px solid #ca8a04' 
                          : '1px solid hsl(var(--border-subtle))',
                        cursor: 'pointer',
                        transition: 'all 0.2s',
                        position: 'relative',
                        boxShadow: !config.permitir_multiplas_entradas ? '0 4px 14px rgba(202,138,4,0.1)' : 'none'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 900, color: !config.permitir_multiplas_entradas ? '#ca8a04' : 'hsl(var(--text-primary))' }}>
                          🔒 Apenas 1ª Entrada
                        </span>
                        {!config.permitir_multiplas_entradas && (
                          <span style={{ fontSize: 10, fontWeight: 900, background: '#fefce8', color: '#a16207', border: '1px solid #fde047', padding: '2px 8px', borderRadius: 10 }}>
                            Ativo
                          </span>
                        )}
                      </div>
                      <p style={{ fontSize: 10.5, color: 'hsl(var(--text-muted))', margin: 0, lineHeight: 1.4 }}>
                        Registra somente a primeira passagem do dia. Outras entradas posteriores são ignoradas, preservando o horário inicial de chegada e sem push repetido aos pais.
                      </p>
                    </button>

                    {/* Opção 2: Todas as Entradas (Ativado / Múltiplas) */}
                    <button
                      type="button"
                      onClick={() => handleToggleMultiplasEntradas(true)}
                      disabled={saving}
                      style={{
                        textAlign: 'left',
                        padding: '14px 16px',
                        borderRadius: 14,
                        background: config.permitir_multiplas_entradas ? 'hsl(var(--bg-elevated))' : 'transparent',
                        border: config.permitir_multiplas_entradas 
                          ? `2px solid ${ACCENT}` 
                          : '1px solid hsl(var(--border-subtle))',
                        cursor: 'pointer',
                        transition: 'all 0.2s',
                        position: 'relative',
                        boxShadow: config.permitir_multiplas_entradas ? `0 4px 18px ${ACCENT}25` : 'none'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 900, color: config.permitir_multiplas_entradas ? ACCENT : 'hsl(var(--text-primary))' }}>
                          ⚡ Registrar Todas as Entradas
                        </span>
                        {config.permitir_multiplas_entradas && (
                          <span style={{ fontSize: 10, fontWeight: 900, background: `${ACCENT}15`, color: ACCENT, border: `1px solid ${ACCENT}35`, padding: '2px 8px', borderRadius: 10 }}>
                            Ativo
                          </span>
                        )}
                      </div>
                      <p style={{ fontSize: 10.5, color: 'hsl(var(--text-muted))', margin: 0, lineHeight: 1.4 }}>
                        Registra qualquer entrada ao longo do dia (ideal para contraturno, almoço ou saídas temporárias). Salva todas as passagens no diário e notifica os pais.
                      </p>
                    </button>
                  </div>

                  {/* Informação adicional / Proteção anti-duplicação */}
                  <div style={{
                    background: 'hsl(var(--bg-elevated))',
                    borderRadius: 10,
                    padding: '8px 12px',
                    fontSize: 10.5,
                    color: 'hsl(var(--text-muted))',
                    lineHeight: 1.4,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    border: '1px solid hsl(var(--border-subtle))'
                  }}>
                    <Sparkles size={14} color={ACCENT} style={{ flexShrink: 0 }} />
                    <span>
                      <strong>Proteção Inteligente:</strong> Ao ativar o registro de todas as entradas, o sistema aplica filtro anti-duplicação de 3 minutos para evitar registros repetidos caso o aluno fique em frente à catraca.
                    </span>
                  </div>
                </div>

                <Toggle
                  value={config.bloquear_saida_nao_autorizados !== false}
                  onChange={handleToggleBloquearSaida}
                  label="Bloquear saída de alunos não autorizados a sair sozinhos"
                  desc="Nas catracas 192.168.1.150 (Saída .154) e 192.168.1.155 (FUND1), bloqueia o giro de saída mantendo a entrada funcionando normalmente"
                  icon={<ShieldAlert size={18} />}
                />

                <Toggle
                  value={config.fallback_matricula_como_codigo}
                  onChange={v => setConfig({ ...config, fallback_matricula_como_codigo: v })}
                  label="Matrícula como ID numérico alternativo"
                  desc="Se o código único do aluno estiver ausente, utiliza a matrícula numérica para cadastro no leitor"
                  icon={<RefreshCw size={18} />}
                />
              </div>
            </div>

            <div style={{
              borderTop: '1px solid hsl(var(--border-subtle))',
              paddingTop: 20,
              marginTop: 4,
              display: 'flex',
              flexDirection: 'column',
              gap: 12
            }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: 1 }}>📤 Sincronização Bidirecional (ERP ➔ Catracas)</div>
              <p style={{ fontSize: 11, color: 'hsl(var(--text-muted))', margin: 0, lineHeight: 1.5 }}>
                Transmitir e atualizar todo o cadastro de alunos ativos, matrículas e fotos do ERP online para a memória interna de todas as catracas iDFace.
              </p>

              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '10px 14px', borderRadius: 12, background: 'hsl(var(--bg-base))',
                border: '1px solid hsl(var(--border-subtle))', fontSize: 12
              }}>
                <span style={{ fontWeight: 600, color: 'hsl(var(--text-muted))' }}>Pendências na Fila de Envio:</span>
                <span
                  onClick={() => setShowQueueModal(true)}
                  title="Clique para ver os detalhes de cada ação pendente"
                  style={{
                    fontWeight: 900, fontSize: 13,
                    color: pendingQueueCount > 0 ? '#f59e0b' : '#10b981',
                    background: pendingQueueCount > 0 ? 'rgba(245,158,11,0.12)' : 'rgba(16,185,129,0.12)',
                    border: `1px solid ${pendingQueueCount > 0 ? 'rgba(245,158,11,0.3)' : 'rgba(16,185,129,0.3)'}`,
                    padding: '4px 10px', borderRadius: 8,
                    cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6,
                    transition: 'transform 0.15s, background 0.15s'
                  }}
                  onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.04)' }}
                  onMouseLeave={e => { e.currentTarget.style.transform = 'none' }}
                >
                  <Eye size={13} />
                  {pendingQueueCount > 0 ? `${pendingQueueCount} aguardando envio (Clique para ver)` : '✅ 100% Sincronizado'}
                </span>
              </div>

              <button
                onClick={handleOpenSyncNovosModal}
                disabled={loadingNovosPreview || syncingNovos}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  padding: '13px 20px', borderRadius: 12, fontSize: 13.5, fontWeight: 800,
                  background: 'linear-gradient(135deg, #10b981, #059669)',
                  border: 'none',
                  color: '#fff', cursor: 'pointer',
                  transition: 'all 0.2s',
                  boxShadow: '0 4px 15px rgba(16,185,129,0.25)',
                  opacity: loadingNovosPreview || syncingNovos ? 0.6 : 1,
                }}
              >
                {loadingNovosPreview ? (
                  <Activity size={16} style={{ animation: 'spin 1s linear infinite' }} />
                ) : (
                  <UserPlus size={16} />
                )}
                ✨ Sincronizar Apenas Alunos Novos com as Catracas
              </button>

              <button
                onClick={handleEnqueueAllStudents}
                disabled={syncingQueueAll}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  padding: '12px 20px', borderRadius: 12, fontSize: 13, fontWeight: 700,
                  background: `linear-gradient(135deg, ${ACCENT}, #0891b2)`,
                  border: 'none',
                  color: '#fff', cursor: 'pointer',
                  transition: 'all 0.2s',
                  boxShadow: `0 4px 15px ${ACCENT}25`,
                  opacity: syncingQueueAll ? 0.6 : 1,
                }}
              >
                {syncingQueueAll ? (
                  <Activity size={15} style={{ animation: 'spin 1s linear infinite' }} />
                ) : (
                  <RefreshCw size={15} />
                )}
                ⚡ Sincronizar Todos os Alunos com Catracas Agora
              </button>

              <button
                onClick={handlePurgeInactiveStudents}
                disabled={purgingInactives}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  padding: '12px 20px', borderRadius: 12, fontSize: 13, fontWeight: 700,
                  background: 'rgba(244,63,94,0.08)',
                  border: '1px solid rgba(244,63,94,0.3)',
                  color: '#f43f5e', cursor: 'pointer',
                  transition: 'all 0.2s',
                  opacity: purgingInactives ? 0.6 : 1,
                }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(244,63,94,0.15)' }}
                onMouseLeave={e => { e.currentTarget.style.background = 'rgba(244,63,94,0.08)' }}
              >
                {purgingInactives ? (
                  <Activity size={15} style={{ animation: 'spin 1s linear infinite' }} />
                ) : (
                  <Trash2 size={15} />
                )}
                🗑️ Excluir Alunos Inativos e Removidos das Catracas
              </button>

              {pendingQueueCount > 0 && (
                <button
                  onClick={handleClearQueue}
                  disabled={clearingQueue}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                    padding: '10px 18px', borderRadius: 12, fontSize: 12.5, fontWeight: 700,
                    background: 'rgba(245,158,11,0.08)',
                    border: '1px solid rgba(245,158,11,0.3)',
                    color: '#f59e0b', cursor: 'pointer',
                    transition: 'all 0.2s',
                    opacity: clearingQueue ? 0.6 : 1,
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'rgba(245,158,11,0.15)' }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'rgba(245,158,11,0.08)' }}
                >
                  {clearingQueue ? (
                    <Activity size={14} style={{ animation: 'spin 1s linear infinite' }} />
                  ) : (
                    <Trash2 size={14} />
                  )}
                  🧹 Limpar Fila de Pendências (Zerar {pendingQueueCount} Ações Agendadas)
                </button>
              )}

              <div style={{ height: 1, background: 'hsl(var(--border-subtle))', margin: '8px 0' }} />

              <div style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: 1 }}>📥 Sincronização Unidirecional (Catraca ➔ ERP)</div>
              <p style={{ fontSize: 11, color: 'hsl(var(--text-muted))', margin: 0, lineHeight: 1.5 }}>
                Baixa as fotos faciais cadastradas diretamente na memória física da catraca iDFace e as salva no cadastro dos respectivos alunos no ERP.
              </p>
              <button
                onClick={handleRequestSyncPhotos}
                disabled={syncingPhotos}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  padding: '12px 20px', borderRadius: 12, fontSize: 13, fontWeight: 700,
                  background: 'hsl(var(--bg-elevated))',
                  border: `1px solid ${ACCENT}`,
                  color: ACCENT, cursor: 'pointer',
                  transition: 'all 0.2s',
                  boxShadow: '0 2px 10px rgba(6,182,212,0.05)',
                  opacity: syncingPhotos ? 0.6 : 1,
                }}
                onMouseEnter={e => { e.currentTarget.style.background = `${ACCENT}10` }}
                onMouseLeave={e => { e.currentTarget.style.background = 'hsl(var(--bg-elevated))' }}
              >
                {syncingPhotos ? (
                  <Activity size={15} style={{ animation: 'spin 1s linear infinite' }} />
                ) : (
                  <Camera size={15} />
                )}
                Sincronizar Fotos do iDFace agora
              </button>
              
              <div style={{ height: 1, background: 'hsl(var(--border-subtle))', margin: '8px 0' }} />
              
              <p style={{ fontSize: 11, color: 'hsl(var(--text-muted))', margin: 0, lineHeight: 1.5 }}>
                Busca o histórico de acessos de um período específico e reprocessa a frequência escolar dos alunos.
              </p>
              <button
                onClick={() => setShowAcessosModal(true)}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  padding: '12px 20px', borderRadius: 12, fontSize: 13, fontWeight: 700,
                  background: 'hsl(var(--bg-elevated))',
                  border: `1px solid ${ACCENT}`,
                  color: ACCENT, cursor: 'pointer',
                  transition: 'all 0.2s',
                  boxShadow: '0 2px 10px rgba(6,182,212,0.05)',
                }}
                onMouseEnter={e => { e.currentTarget.style.background = `${ACCENT}10` }}
                onMouseLeave={e => { e.currentTarget.style.background = 'hsl(var(--bg-elevated))' }}
              >
                <RefreshCw size={15} />
                Sincronizar Acessos Antigos
              </button>
            </div>
          </div>

          {/* Lado Direito: Inputs de Intervalos e Segurança */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

            {/* Bloco de Segurança Token */}
            <div style={{
              background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))',
              borderRadius: 22, padding: 24, display: 'flex', flexDirection: 'column', gap: 14
            }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: 1, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Lock size={14} color="#f59e0b" /> Segurança e Token de Validação
              </div>
              <p style={{ fontSize: 11, color: 'hsl(var(--text-muted))', margin: 0, lineHeight: 1.5 }}>
                Chave de segurança secreta para autenticar requisições de webhook enviadas por seus leitores ControliD iDFace locais.
              </p>
              
              <div style={{ position: 'relative' }}>
                <Key size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'hsl(var(--text-muted))' }} />
                <input
                  type="text"
                  className="form-input"
                  placeholder="Ex: idface_secure_secret_token_123"
                  value={config.token_seguranca_webhook || ''}
                  onChange={e => setConfig({ ...config, token_seguranca_webhook: e.target.value })}
                  style={{ width: '100%', paddingLeft: 36, height: 38, borderRadius: 10, fontSize: 12.5, fontWeight: 700 }}
                />
              </div>
            </div>

            {/* Intervalo de Pooling e Sync */}
            <div style={{
              background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))',
              borderRadius: 22, padding: 24, display: 'flex', flexDirection: 'column', gap: 14
            }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: 1, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Clock size={14} color="#10b981" /> Frequência de Sincronização Lote
              </div>
              
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <input
                  type="number"
                  className="form-input"
                  min={5}
                  max={1440}
                  value={config.intervalo_sync_minutos}
                  onChange={e => setConfig({ ...config, intervalo_sync_minutos: parseInt(e.target.value) || 30 })}
                  style={{ width: 80, height: 38, borderRadius: 10, fontSize: 14, fontWeight: 800, textAlign: 'center' }}
                />
                <span style={{ fontSize: 12.5, color: 'hsl(var(--text-muted))', fontWeight: 700 }}>Minutos por ciclo de varredura</span>
              </div>
            </div>

          </div>
        </div>

        {/* Painel ao vivo de Logs de Movimentações ERP <-> Catraca */}
        <div
          style={{
            marginTop: 20,
            background: 'hsl(var(--bg-elevated))',
            border: '1px solid hsl(var(--border-subtle))',
            borderRadius: 22,
            padding: 24,
          }}
        >
          <PortariaMovimentacoesPanel
            compact
            refreshTrigger={movRefreshKey}
            onQueueChanged={() => {
              refetchQueue()
              refetchQueueDetails()
            }}
          />
        </div>
        </>
      )}

      {/* Modal de Confirmação da Sincronização de Fotos */}
      {showSyncModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(8px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 99999, animation: 'fadeIn 0.25s ease-out'
        }}>
          <div style={{
            background: 'hsl(var(--bg-elevated))',
            border: '1px solid hsl(var(--border-subtle))',
            borderRadius: 24, width: '100%', maxWidth: 440,
            padding: 32, boxShadow: '0 20px 50px rgba(0,0,0,0.3)',
            animation: 'slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
            textAlign: 'center'
          }}>
            {syncStep === 'preview' && (
              <>
                <div style={{
                  width: 56, height: 56, borderRadius: 18,
                  background: `${ACCENT}15`, display: 'flex',
                  alignItems: 'center', justifyContent: 'center',
                  color: ACCENT, margin: '0 auto 20px'
                }}>
                  <Camera size={26} />
                </div>
                <h3 style={{ margin: '0 0 10px', fontSize: 18, fontWeight: 900, fontFamily: 'Outfit, sans-serif' }}>
                  Sincronizar Fotos da Catraca
                </h3>
                <p style={{ fontSize: 13, color: 'hsl(var(--text-muted))', lineHeight: 1.6, margin: '0 0 20px' }}>
                  Identificamos alunos cadastrados na catraca física correspondentes a alunos ativos no ERP.
                </p>

                {/* Seletor de Modo Premium */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 24, textAlign: 'left' }}>
                  <label style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    Modo de Importação
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    {/* Opção Apenas sem Foto */}
                    <div
                      onClick={() => {
                        setSyncMode('only_missing')
                        setAffectedCount(syncPreviewMissing)
                      }}
                      style={{
                        padding: '14px 16px', borderRadius: 12, cursor: 'pointer',
                        background: 'hsl(var(--bg-base))',
                        border: `1.5px solid ${syncMode === 'only_missing' ? ACCENT : 'hsl(var(--border-subtle))'}`,
                        boxShadow: syncMode === 'only_missing' ? `0 4px 15px ${ACCENT}12` : 'none',
                        transition: 'all 0.2s',
                        display: 'flex', flexDirection: 'column', gap: 4
                      }}
                    >
                      <div style={{ fontSize: 11, fontWeight: 900, color: syncMode === 'only_missing' ? ACCENT : 'hsl(var(--text-primary))', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span>Apenas sem foto</span>
                        <div style={{
                          width: 8, height: 8, borderRadius: '50%',
                          background: syncMode === 'only_missing' ? ACCENT : 'transparent',
                          border: `1.5px solid ${syncMode === 'only_missing' ? 'transparent' : 'hsl(var(--text-muted))'}`
                        }} />
                      </div>
                      <div style={{ fontSize: 9.5, color: 'hsl(var(--text-muted))', lineHeight: 1.3 }}>
                        Importa apenas para quem não tem imagem.
                      </div>
                      <div style={{ marginTop: 8, fontSize: 13, fontWeight: 900, color: syncMode === 'only_missing' ? ACCENT : 'hsl(var(--text-muted))', display: 'flex', alignItems: 'baseline', gap: 4 }}>
                        <span style={{ fontSize: 16 }}>{syncPreviewMissing}</span>
                        <span style={{ fontSize: 10, fontWeight: 700 }}>aluno(s)</span>
                      </div>
                    </div>

                    {/* Opção Substituir Todas */}
                    <div
                      onClick={() => {
                        setSyncMode('all')
                        setAffectedCount(syncPreviewAll)
                      }}
                      style={{
                        padding: '14px 16px', borderRadius: 12, cursor: 'pointer',
                        background: 'hsl(var(--bg-base))',
                        border: `1.5px solid ${syncMode === 'all' ? ACCENT : 'hsl(var(--border-subtle))'}`,
                        boxShadow: syncMode === 'all' ? `0 4px 15px ${ACCENT}12` : 'none',
                        transition: 'all 0.2s',
                        display: 'flex', flexDirection: 'column', gap: 4
                      }}
                    >
                      <div style={{ fontSize: 11, fontWeight: 900, color: syncMode === 'all' ? ACCENT : 'hsl(var(--text-primary))', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span>Substituir todas</span>
                        <div style={{
                          width: 8, height: 8, borderRadius: '50%',
                          background: syncMode === 'all' ? ACCENT : 'transparent',
                          border: `1.5px solid ${syncMode === 'all' ? 'transparent' : 'hsl(var(--text-muted))'}`
                        }} />
                      </div>
                      <div style={{ fontSize: 9.5, color: 'hsl(var(--text-muted))', lineHeight: 1.3 }}>
                        Substitui e atualiza todos os alunos no ERP.
                      </div>
                      <div style={{ marginTop: 8, fontSize: 13, fontWeight: 900, color: syncMode === 'all' ? ACCENT : 'hsl(var(--text-muted))', display: 'flex', alignItems: 'baseline', gap: 4 }}>
                        <span style={{ fontSize: 16 }}>{syncPreviewAll}</span>
                        <span style={{ fontSize: 10, fontWeight: 700 }}>aluno(s)</span>
                      </div>
                    </div>
                  </div>
                </div>
                
                {/* Lista de Alunos a serem sincronizados */}
                <div style={{
                  maxHeight: 180, overflowY: 'auto', marginBottom: 24,
                  background: 'hsl(var(--bg-base))', border: '1px solid hsl(var(--border-subtle))',
                  borderRadius: 12, padding: '8px 0', textAlign: 'left'
                }}>
                  <div style={{ padding: '0 16px 8px', fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))', borderBottom: '1px solid hsl(var(--border-subtle))', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    Alunos a serem sincronizados
                  </div>
                  {(syncMode === 'only_missing' ? syncPreviewMissingList : syncPreviewAllList).length === 0 ? (
                    <div style={{ padding: '16px', fontSize: 12, color: 'hsl(var(--text-muted))', textAlign: 'center' }}>
                      Nenhum aluno para sincronizar.
                    </div>
                  ) : (
                    (syncMode === 'only_missing' ? syncPreviewMissingList : syncPreviewAllList).map((student, idx) => (
                      <div key={idx} style={{ padding: '8px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid hsl(var(--border-subtle))' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'hsl(var(--bg-elevated))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, color: ACCENT }}>
                            {student.nome.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 700, color: 'hsl(var(--text-primary))' }}>{student.nome}</div>
                            <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>ID: {student.matricula}</div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                
                {affectedCount === 0 ? (
                  <button
                    onClick={() => setShowSyncModal(false)}
                    style={{
                      width: '100%', padding: '12px', borderRadius: 12,
                      background: 'hsl(var(--bg-base))', border: '1px solid hsl(var(--border-subtle))',
                      color: 'hsl(var(--text-primary))', fontWeight: 700, cursor: 'pointer',
                      fontSize: 13
                    }}
                  >
                    Fechar
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: 12 }}>
                    <button
                      onClick={() => setShowSyncModal(false)}
                      style={{
                        flex: 1, padding: '12px', borderRadius: 12,
                        background: 'hsl(var(--bg-base))', border: '1px solid hsl(var(--border-subtle))',
                        color: 'hsl(var(--text-primary))', fontWeight: 700, cursor: 'pointer',
                        fontSize: 13
                      }}
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={handleExecuteSyncPhotos}
                      style={{
                        flex: 1, padding: '12px', borderRadius: 12,
                        background: `linear-gradient(135deg, ${ACCENT}, #0891b2)`,
                        border: 'none', color: '#fff', fontWeight: 700, cursor: 'pointer',
                        fontSize: 13, boxShadow: `0 4px 15px ${ACCENT}25`
                      }}
                    >
                      Sincronizar Agora
                    </button>
                  </div>
                )}
              </>
            )}

            {syncStep === 'syncing' && (() => {
              const percent = syncTotal > 0 ? Math.round((syncProcessed / syncTotal) * 100) : 0
              return (
                <>
                  <div style={{
                    width: 64, height: 64, borderRadius: 20,
                    background: 'rgba(6,182,212,0.12)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                    color: ACCENT, margin: '0 auto 20px',
                    boxShadow: '0 0 20px rgba(6,182,212,0.15)'
                  }}>
                    <RefreshCw size={26} style={{ animation: 'spin 2s linear infinite' }} />
                  </div>
                  <h3 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 900, fontFamily: 'Outfit, sans-serif' }}>
                    Sincronizando Fotos iDFace
                  </h3>
                  
                  {/* Progresso Texto & Percentual */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: 8, padding: '0 4px' }}>
                    <span style={{ fontSize: 11, color: 'hsl(var(--text-muted))', fontWeight: 700 }}>
                      Processando Alunos
                    </span>
                    <span style={{ fontSize: 14, color: ACCENT, fontWeight: 900, fontFamily: 'monospace' }}>
                      {percent}%
                    </span>
                  </div>

                  {/* Barra de Progresso Trilha e Preenchimento */}
                  <div style={{
                    width: '100%', height: 10, background: 'hsl(var(--bg-base))', 
                    borderRadius: 5, overflow: 'hidden', marginBottom: 14,
                    border: '1px solid hsl(var(--border-subtle))', position: 'relative'
                  }}>
                    <div style={{
                      width: `${percent}%`, height: '100%', 
                      background: `linear-gradient(90deg, ${ACCENT}, #0891b2)`,
                      borderRadius: 5, transition: 'width 0.4s ease-out',
                      boxShadow: `0 0 10px ${ACCENT}80`
                    }} />
                  </div>

                  {/* Contador Textual */}
                  <p style={{ fontSize: 12.5, color: 'hsl(var(--text-muted))', margin: '0 0 20px', fontWeight: 600 }}>
                    Sincronizados <strong style={{ color: 'hsl(var(--text-primary))' }}>{syncProcessed}</strong> de <strong style={{ color: 'hsl(var(--text-primary))' }}>{syncTotal}</strong> alunos
                  </p>

                  <div style={{ fontSize: 11, color: '#f59e0b', fontWeight: 700, background: 'rgba(245,158,11,0.06)', padding: '8px 12px', borderRadius: 8, border: '1px solid rgba(245,158,11,0.15)' }}>
                    Por favor, não feche esta janela enquanto a sincronização ocorre.
                  </div>
                </>
              )
            })()}

            {syncStep === 'completed' && (
              <>
                <div style={{
                  width: 56, height: 56, borderRadius: 18,
                  background: 'rgba(16,185,129,0.15)', display: 'flex',
                  alignItems: 'center', justifyContent: 'center',
                  color: '#10b981', margin: '0 auto 20px'
                }}>
                  <Check size={28} />
                </div>
                <h3 style={{ margin: '0 0 10px', fontSize: 18, fontWeight: 900, fontFamily: 'Outfit, sans-serif' }}>
                  Sincronização Concluída!
                </h3>
                <p style={{ fontSize: 13, color: 'hsl(var(--text-muted))', lineHeight: 1.6, margin: '0 0 24px' }}>
                  A importação das fotos faciais das catracas foi finalizada com sucesso!
                  <br />
                  As fotos de <strong>{affectedCount} aluno(s)</strong> foram salvas e atualizadas de forma segura no ERP.
                </p>
                <button
                  onClick={() => setShowSyncModal(false)}
                  style={{
                    width: '100%', padding: '12px', borderRadius: 12,
                    background: `linear-gradient(135deg, ${ACCENT}, #0891b2)`,
                    border: 'none', color: '#fff', fontWeight: 700, cursor: 'pointer',
                    fontSize: 13, boxShadow: `0 4px 15px ${ACCENT}25`
                  }}
                >
                  Concluir
                </button>
              </>
            )}

            {syncStep === 'error' && (
              <>
                <div style={{
                  width: 56, height: 56, borderRadius: 18,
                  background: 'rgba(239,68,68,0.15)', display: 'flex',
                  alignItems: 'center', justifyContent: 'center',
                  color: '#ef4444', margin: '0 auto 20px'
                }}>
                  <XCircle size={28} />
                </div>
                <h3 style={{ margin: '0 0 10px', fontSize: 18, fontWeight: 900, fontFamily: 'Outfit, sans-serif' }}>
                  Falha na Sincronização
                </h3>
                <p style={{ fontSize: 13, color: 'hsl(var(--text-muted))', lineHeight: 1.6, margin: '0 0 24px' }}>
                  Ocorreu uma inconsistência ao importar os dados das catracas.
                  <br />
                  <span style={{ fontSize: 11, color: '#ef4444', fontWeight: 600 }}>
                    {toast?.msg || 'Conexão interrompida com o dispositivo.'}
                  </span>
                </p>
                <button
                  onClick={() => setShowSyncModal(false)}
                  style={{
                    width: '100%', padding: '12px', borderRadius: 12,
                    background: 'hsl(var(--bg-base))', border: '1px solid hsl(var(--border-subtle))',
                    color: 'hsl(var(--text-primary))', fontWeight: 700, cursor: 'pointer',
                    fontSize: 13
                  }}
                >
                  Fechar
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal de Detalhes da Fila de Envio */}
      {showQueueModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)',
          zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20
        }}>
          <div style={{
            background: 'hsl(var(--bg-card))', border: '1px solid hsl(var(--border-subtle))',
            borderRadius: 20, width: '100%', maxWidth: 820, maxHeight: '85vh',
            display: 'flex', flexDirection: 'column', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
            overflow: 'hidden'
          }}>
            {/* Header */}
            <div style={{
              padding: '20px 24px', borderBottom: '1px solid hsl(var(--border-subtle))',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              background: 'hsl(var(--bg-elevated))'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 40, height: 40, borderRadius: 12, background: 'rgba(245,158,11,0.12)',
                  border: '1px solid rgba(245,158,11,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: '#f59e0b'
                }}>
                  <Eye size={20} />
                </div>
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 800, margin: 0, color: 'hsl(var(--text-primary))' }}>
                    Fila de Pendências de Sincronização
                  </h3>
                  <p style={{ fontSize: 11, color: 'hsl(var(--text-muted))', margin: '2px 0 0 0' }}>
                    {pendingQueueCount} ações aguardando transmissão para as catracas iDFace
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowQueueModal(false)}
                style={{
                  background: 'none', border: 'none', color: 'hsl(var(--text-muted))',
                  cursor: 'pointer', padding: 6, borderRadius: 8
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Subheader com Filtros e Ações */}
            <div style={{
              padding: '12px 24px', borderBottom: '1px solid hsl(var(--border-subtle))',
              display: 'flex', alignItems: 'center', gap: 12, background: 'hsl(var(--bg-base))'
            }}>
              <div style={{
                flex: 1, display: 'flex', alignItems: 'center', gap: 8,
                background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))',
                borderRadius: 10, padding: '8px 12px'
              }}>
                <Search size={14} style={{ color: 'hsl(var(--text-muted))' }} />
                <input
                  type="text"
                  placeholder="Buscar por nome do aluno, matrícula ou leitor..."
                  value={queueSearch}
                  onChange={e => setQueueSearch(e.target.value)}
                  style={{
                    background: 'none', border: 'none', outline: 'none',
                    fontSize: 12, color: 'hsl(var(--text-primary))', width: '100%'
                  }}
                />
              </div>

              <button
                onClick={handleProcessQueueDirectly}
                disabled={processingQueue || !pendingQueueCount}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  padding: '8px 16px', borderRadius: 10, fontSize: 12, fontWeight: 800,
                  background: `linear-gradient(135deg, ${ACCENT}, #0891b2)`, border: 'none',
                  color: '#fff', cursor: 'pointer', boxShadow: `0 2px 10px ${ACCENT}30`,
                  opacity: processingQueue || !pendingQueueCount ? 0.5 : 1
                }}
              >
                {processingQueue ? <Activity size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <RefreshCw size={13} />}
                {processingQueue ? `Transmitindo (${queueProgress.processed}/${queueProgress.total})...` : '⚡ Enviar para as Catracas Agora'}
              </button>

              <button
                onClick={handleClearQueue}
                disabled={clearingQueue || !pendingQueueCount}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  padding: '8px 14px', borderRadius: 10, fontSize: 12, fontWeight: 700,
                  background: 'rgba(244,63,94,0.1)', border: '1px solid rgba(244,63,94,0.3)',
                  color: '#f43f5e', cursor: 'pointer', opacity: clearingQueue || !pendingQueueCount ? 0.5 : 1
                }}
              >
                {clearingQueue ? <Activity size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Trash2 size={13} />}
                Limpar Fila
              </button>
            </div>

            {/* Conteúdo da Fila */}
            <div style={{ flex: 1, overflow: 'auto', padding: '16px 24px' }}>
              {loadingQueueDetails ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40, gap: 10, color: 'hsl(var(--text-muted))', fontSize: 13 }}>
                  <Activity size={18} style={{ animation: 'spin 1s linear infinite' }} /> Carregando detalhes da fila...
                </div>
              ) : filteredQueueItems.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: 'hsl(var(--text-muted))', fontSize: 13 }}>
                  Nenhum item pendente encontrado na fila de transmissão.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {filteredQueueItems.map((item: any, idx: number) => (
                    <div key={idx} style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      padding: '12px 16px', borderRadius: 12, background: 'hsl(var(--bg-base))',
                      border: '1px solid hsl(var(--border-subtle))', gap: 12
                    }}>
                      {/* Aluno info */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 220, flex: 1 }}>
                        <div style={{
                          width: 38, height: 38, borderRadius: '50%', background: 'hsl(var(--bg-elevated))',
                          border: '1px solid hsl(var(--border-subtle))', overflow: 'hidden',
                          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                        }}>
                          {item.foto ? (
                            <img src={item.foto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <User size={16} style={{ color: 'hsl(var(--text-muted))' }} />
                          )}
                        </div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'hsl(var(--text-primary))' }}>
                            {item.nome || `Aluno ID ${item.aluno_id}`}
                          </div>
                          <div style={{ fontSize: 10.5, color: 'hsl(var(--text-muted))' }}>
                            Matrícula / ID: <strong style={{ color: ACCENT }}>{item.numeric_id || item.aluno_id}</strong>
                          </div>
                        </div>
                      </div>

                      {/* Catraca */}
                      <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', textAlign: 'center', minWidth: 160 }}>
                        <div style={{ fontWeight: 700, color: 'hsl(var(--text-primary))' }}>Leitor iDFace</div>
                        <div style={{ fontFamily: 'monospace', fontSize: 10 }}>{item.dispositivo_id}</div>
                      </div>

                      {/* Ação */}
                      <div style={{ minWidth: 170, textAlign: 'right' }}>
                        <span style={{
                          fontSize: 10.5, fontWeight: 800, padding: '3px 8px', borderRadius: 6,
                          background: item.acao === 'delete' ? 'rgba(244,63,94,0.1)' : 'rgba(16,185,129,0.1)',
                          color: item.acao === 'delete' ? '#f43f5e' : '#10b981',
                          border: `1px solid ${item.acao === 'delete' ? 'rgba(244,63,94,0.3)' : 'rgba(16,185,129,0.3)'}`
                        }}>
                          {item.acao === 'delete' ? '🔴 Excluir do Leitor' : '🟢 Adicionar / Atualizar'}
                        </span>
                        <div style={{ fontSize: 9.5, color: 'hsl(var(--text-muted))', marginTop: 3 }}>
                          {item.erro_detalhe || 'Agendado'}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteQueueItem(item)}
                        disabled={deletingQueueKey === `${item.aluno_id}|${item.dispositivo_id}`}
                        title="Excluir este envio da fila"
                        aria-label={`Excluir envio de ${item.nome || item.aluno_id}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '7px 9px',
                          borderRadius: 9,
                          background: 'rgba(244,63,94,0.1)',
                          border: '1px solid rgba(244,63,94,0.28)',
                          color: '#e11d48',
                          cursor: deletingQueueKey === `${item.aluno_id}|${item.dispositivo_id}` ? 'wait' : 'pointer',
                          opacity: deletingQueueKey === `${item.aluno_id}|${item.dispositivo_id}` ? 0.55 : 1,
                          flexShrink: 0,
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div style={{
              padding: '14px 24px', borderTop: '1px solid hsl(var(--border-subtle))',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              background: 'hsl(var(--bg-elevated))', fontSize: 11, color: 'hsl(var(--text-muted))'
            }}>
              <span>Exibindo até 500 pendências recentes</span>
              <button
                onClick={() => setShowQueueModal(false)}
                style={{
                  padding: '8px 18px', borderRadius: 10, background: ACCENT,
                  border: 'none', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer'
                }}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Sincronização de Alunos Novos */}
      {showNovosModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)',
          zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
          animation: 'fadeIn 0.2s ease-out'
        }}>
          <div style={{
            background: 'hsl(var(--bg-card))', border: '1px solid hsl(var(--border-subtle))',
            borderRadius: 24, width: '100%', maxWidth: 540, maxHeight: '85vh',
            display: 'flex', flexDirection: 'column', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
            overflow: 'hidden', animation: 'slideUp 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
          }}>
            {/* Header */}
            <div style={{
              padding: '20px 24px', borderBottom: '1px solid hsl(var(--border-subtle))',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              background: 'hsl(var(--bg-elevated))'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 42, height: 42, borderRadius: 12,
                  background: (novosData?.totalNovos ?? 0) > 0 ? 'rgba(16,185,129,0.15)' : 'rgba(6,182,212,0.15)',
                  border: `1px solid ${(novosData?.totalNovos ?? 0) > 0 ? 'rgba(16,185,129,0.3)' : 'rgba(6,182,212,0.3)'}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: (novosData?.totalNovos ?? 0) > 0 ? '#10b981' : ACCENT
                }}>
                  {(novosData?.totalNovos ?? 0) > 0 ? <UserPlus size={22} /> : <CheckCircle2 size={22} />}
                </div>
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 900, margin: 0, color: 'hsl(var(--text-primary))' }}>
                    {(novosData?.totalNovos ?? 0) > 0
                      ? `Alunos Novos Detectados (${novosData?.totalNovos})`
                      : 'Tudo em Dia nas Catracas!'}
                  </h3>
                  <p style={{ fontSize: 11, color: 'hsl(var(--text-muted))', margin: '2px 0 0 0' }}>
                    {(novosData?.totalNovos ?? 0) > 0
                      ? 'Alunos ativos no ERP que ainda não existem na memória física das catracas'
                      : `${novosData?.totalAtivosErp || 0} alunos ativos já estão cadastrados nos leitores iDFace`}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowNovosModal(false)}
                disabled={syncingNovos}
                style={{
                  background: 'none', border: 'none', color: 'hsl(var(--text-muted))',
                  cursor: 'pointer', padding: 6, borderRadius: 8
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Content */}
            <div style={{ padding: '20px 24px', flex: 1, overflowY: 'auto' }}>
              {(novosData?.totalNovos ?? 0) === 0 ? (
                <div style={{ textAlign: 'center', padding: '30px 10px' }}>
                  <div style={{
                    width: 54, height: 54, borderRadius: '50%',
                    background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.25)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    margin: '0 auto 16px', color: '#10b981'
                  }}>
                    <Check size={28} strokeWidth={2.5} />
                  </div>
                  <h4 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 800 }}>
                    Nenhum Aluno Novo Pendente!
                  </h4>
                  <p style={{ fontSize: 12.5, color: 'hsl(var(--text-muted))', lineHeight: 1.5, margin: 0 }}>
                    Todas as <strong>{novosData?.dispositivosVerificados?.length || 3} catracas físicas</strong> foram analisadas em tempo real e já possuem 100% dos alunos ativos cadastrados.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 }}>
                    Alunos a serem transmitidos para as catracas:
                  </div>

                  {novosData?.novosAlunos.map((aluno: any, idx: number) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        padding: '10px 14px', borderRadius: 12, background: 'hsl(var(--bg-base))',
                        border: '1px solid hsl(var(--border-subtle))', gap: 12
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{
                          width: 36, height: 36, borderRadius: '50%', background: 'hsl(var(--bg-elevated))',
                          border: '1px solid hsl(var(--border-subtle))', display: 'flex', alignItems: 'center',
                          justifyContent: 'center', color: 'hsl(var(--text-muted))'
                        }}>
                          <User size={16} />
                        </div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                            {aluno.nome}
                          </div>
                          <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                            Matrícula: <strong style={{ color: '#10b981' }}>{aluno.matricula || aluno.numeric_id}</strong>
                            {aluno.tem_foto && <span style={{ marginLeft: 6, fontSize: 10, color: '#0891b2' }}>• Foto Facial Pronta</span>}
                          </div>
                        </div>
                      </div>

                      <span style={{
                        fontSize: 10.5, fontWeight: 800, padding: '3px 8px', borderRadius: 6,
                        background: 'rgba(16,185,129,0.1)', color: '#10b981', border: '1px solid rgba(16,185,129,0.3)'
                      }}>
                        {aluno.missingDevices?.length === 1 ? '1 catraca' : `${aluno.missingDevices?.length || 3} catracas`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div style={{
              padding: '16px 24px', borderTop: '1px solid hsl(var(--border-subtle))',
              display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10,
              background: 'hsl(var(--bg-elevated))'
            }}>
              <button
                onClick={() => setShowNovosModal(false)}
                disabled={syncingNovos}
                style={{
                  padding: '10px 16px', borderRadius: 10,
                  background: 'transparent', border: '1px solid hsl(var(--border-subtle))',
                  color: 'hsl(var(--text-muted))', fontSize: 12.5, fontWeight: 700, cursor: 'pointer'
                }}
              >
                {(novosData?.totalNovos ?? 0) === 0 ? 'Fechar' : 'Cancelar'}
              </button>

              {(novosData?.totalNovos ?? 0) > 0 && (
                <button
                  onClick={handleExecuteSyncNovos}
                  disabled={syncingNovos}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    padding: '10px 20px', borderRadius: 10,
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    border: 'none', color: '#fff', fontSize: 13, fontWeight: 800, cursor: 'pointer',
                    boxShadow: '0 4px 15px rgba(16,185,129,0.3)',
                    opacity: syncingNovos ? 0.6 : 1
                  }}
                >
                  {syncingNovos ? (
                    <Activity size={15} style={{ animation: 'spin 1s linear infinite' }} />
                  ) : (
                    <Sparkles size={15} />
                  )}
                  {syncingNovos
                    ? 'Transmitindo para as catracas...'
                    : `Cadastrar ${novosData?.totalNovos} Aluno(s) nas Catracas`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <SyncAcessosModal
        isOpen={showAcessosModal}
        onClose={() => setShowAcessosModal(false)}
        onSuccess={() => setMovRefreshKey(k => k + 1)}
      />

      <style>{`
        @keyframes spin { 100% { transform: rotate(360deg); } }
        @keyframes slideIn { from { transform: translateY(-20px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes slideUp { from { transform: translateY(20px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
      `}</style>
    </div>
  )
}

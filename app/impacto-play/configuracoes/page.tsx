'use client'

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Gamepad2,
  KeyRound,
  Loader2,
  RotateCcw,
  Save,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Sliders,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { useApp } from '@/lib/context'
import { resolveClientPlayFamilyContext } from '@/lib/impacto-play/guardianModeClient'
import { apiFetch } from '@/lib/api/apiClient'
import {
  createDefaultImpactoPlayConfig,
  getBoostEventStatus,
  isPlayAdminRole,
  type ImpactoPlayConfig,
  type PlayAdminAuditEntry,
} from '@/lib/impacto-play/playConfig'
import { EconomySettingsTab } from '@/components/impacto-play/admin/EconomySettingsTab'
import { ShopManagementTab } from '@/components/impacto-play/admin/ShopManagementTab'
import { SnakeShopOverviewPanel } from '@/components/impacto-play/admin/SnakeShopOverviewPanel'
import { RulesAndModesTab } from '@/components/impacto-play/admin/RulesAndModesTab'
import { PlayersManagementTab, type AdminPlayerRow } from '@/components/impacto-play/admin/PlayersManagementTab'
import { SystemAndAuditTab } from '@/components/impacto-play/admin/SystemAndAuditTab'
import { AiKeySettingsTab } from '@/components/impacto-play/admin/AiKeySettingsTab'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { useImpactoPlayRefresh } from '@/lib/impacto-play/hudEvents'

type ConfigTabId = 'economy' | 'shop' | 'rules' | 'players' | 'ai' | 'system'

const TABS: Array<{ id: ConfigTabId; label: string; icon: React.ReactNode }> = [
  { id: 'economy', label: 'Economia & Eventos', icon: <Zap size={15} /> },
  { id: 'shop', label: 'Lojas & Cosméticos', icon: <ShoppingBag size={15} /> },
  { id: 'rules', label: 'Regras dos Jogos', icon: <Sliders size={15} /> },
  { id: 'players', label: 'Jogadores & Bônus', icon: <Users size={15} /> },
  { id: 'ai', label: 'IA & Linguagem', icon: <KeyRound size={15} /> },
  { id: 'system', label: 'Sistema & Auditoria', icon: <Activity size={15} /> },
]

function AdminPlayConfigInner() {
  const searchParams = useSearchParams()
  const { currentUser, currentUserPerfil, hydrated } = useApp()
  const isFamily = resolveClientPlayFamilyContext(currentUser, searchParams).isFamily
  const isAdmin =
    !isFamily &&
    isPlayAdminRole({
      perfil: [currentUser?.perfil, currentUserPerfil].filter(Boolean).join(' '),
      cargo: currentUser?.cargo,
      isStaff: !isFamily,
    })

  const initialTabParam = searchParams.get('tab') as ConfigTabId | null
  const [tab, setTab] = useState<ConfigTabId>(
    initialTabParam && ['economy', 'shop', 'rules', 'players', 'ai', 'system'].includes(initialTabParam)
      ? initialTabParam
      : 'economy'
  )
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savedBanner, setSavedBanner] = useState(false)
  const [shopSection, setShopSection] = useState<'capy' | 'snake'>('capy')

  const [config, setConfig] = useState<ImpactoPlayConfig>(() => createDefaultImpactoPlayConfig())
  const [savedSnapshot, setSavedSnapshot] = useState<string>('')
  const [auditLogs, setAuditLogs] = useState<PlayAdminAuditEntry[]>([])

  // Players & System stats state
  const [players, setPlayers] = useState<AdminPlayerRow[]>([])
  const [turmas, setTurmas] = useState<string[]>([])
  const [stats, setStats] = useState<any>(null)
  const [loadingPlayers, setLoadingPlayers] = useState(false)

  // Reset confirmation <dialog>
  const [confirmResetOpen, setConfirmResetOpen] = useState(false)
  const resetDialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dlg = resetDialogRef.current
    if (!dlg) return
    if (confirmResetOpen && !dlg.open) dlg.showModal()
    else if (!confirmResetOpen && dlg.open) dlg.close()
  }, [confirmResetOpen])

  const loadConfig = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiFetch('/api/impacto-play/config', { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Falha ao carregar configurações')
      if (json.isAdmin && json.config) {
        setConfig(json.config)
        setSavedSnapshot(JSON.stringify(json.config))
        setAuditLogs(json.auditLogs || [])
      }
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao carregar configurações.')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadPlayersAndStats = useCallback(async (q = '', turma = 'all') => {
    setLoadingPlayers(true)
    try {
      const params = new URLSearchParams()
      if (q.trim()) params.set('q', q.trim())
      if (turma && turma !== 'all') params.set('turma', turma)
      const res = await apiFetch(`/api/impacto-play/admin/players?${params.toString()}`, {
        cache: 'no-store',
      })
      if (res.ok) {
        const json = await res.json()
        setPlayers(json.players || [])
        setTurmas(json.turmas || [])
        setStats(json.stats || null)
        if (Array.isArray(json.auditLogs)) setAuditLogs(json.auditLogs)
      }
    } finally {
      setLoadingPlayers(false)
    }
  }, [])

  useEffect(() => {
    if (!hydrated || !isAdmin) {
      if (hydrated) setLoading(false)
      return
    }
    void Promise.all([loadConfig(), loadPlayersAndStats()])
  }, [hydrated, isAdmin, loadConfig, loadPlayersAndStats])

  useImpactoPlayRefresh(() => {
    if (!hydrated || !isAdmin) return
    void Promise.all([loadConfig(), loadPlayersAndStats()])
  })

  const isDirty = useMemo(() => {
    if (!savedSnapshot) return false
    return JSON.stringify(config) !== savedSnapshot
  }, [config, savedSnapshot])

  const eventStatus = useMemo(() => getBoostEventStatus(config), [config])

  const handleSave = async () => {
    setSaving(true)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao salvar configurações')
      setConfig(json.config)
      setSavedSnapshot(JSON.stringify(json.config))
      if (Array.isArray(json.auditLogs)) setAuditLogs(json.auditLogs)
      playSfx.victory()
      setSavedBanner(true)
      setTimeout(() => setSavedBanner(false), 3000)
      toast.success('Configurações salvas e aplicadas em tempo real!')
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível salvar.')
    } finally {
      setSaving(false)
    }
  }

  const handleDiscardChanges = () => {
    if (!savedSnapshot) return
    playSfx.click()
    setConfig(JSON.parse(savedSnapshot))
    toast.info('Alterações não salvas descartadas.')
  }

  const handleConfirmResetDefaults = async () => {
    setSaving(true)
    setConfirmResetOpen(false)
    try {
      const res = await apiFetch('/api/impacto-play/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_defaults' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao restaurar padrões')
      setConfig(json.config)
      setSavedSnapshot(JSON.stringify(json.config))
      if (Array.isArray(json.auditLogs)) setAuditLogs(json.auditLogs)
      toast.success('Configurações restauradas ao padrão original.')
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao restaurar padrões.')
    } finally {
      setSaving(false)
    }
  }

  if (!hydrated || loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3">
        <Loader2 className="animate-spin text-violet-400" size={38} />
        <span className="text-sm font-bold text-slate-300">Carregando Configurações do Impacto Play...</span>
      </div>
    )
  }

  if (!isAdmin) {
    return (
      <div className="play-card rounded-3xl p-8 max-w-lg mx-auto text-center space-y-4 my-10">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/20 border border-rose-400/35 text-rose-300 flex items-center justify-center mx-auto">
          <ShieldAlert size={28} />
        </div>
        <h1 className="text-2xl font-black text-white play-display">Acesso Restrito à Administração</h1>
        <p className="text-sm text-slate-300">
          Somente Direção, Coordenação e Administradores podem ajustar XP, Moedas e regras do Impacto Play.
        </p>
        <Link
          href="/impacto-play"
          className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-violet-600 to-pink-600 text-white text-sm font-black"
        >
          <ArrowLeft size={16} /> Voltar ao Impacto Play
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <header className="play-card rounded-2xl sm:rounded-[2rem] p-4 sm:p-8 relative overflow-hidden border border-white/15">
        <div aria-hidden="true" className="play-arena-grid-bg pointer-events-none absolute inset-0 opacity-30" />
        <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-cyan-500/15 blur-3xl" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/35 text-cyan-200 text-xs font-extrabold">
              <Settings size={13} /> Administração Multi-Jogos • Impacto Play
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white play-display">
              Configurações dos <span className="play-text-gradient">Jogos &amp; Economia</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Controle em tempo real XP, Moedas, eventos, lojas, poderes e regras de <strong className="text-violet-200">Impacto - Quiz</strong> e <strong className="text-emerald-200">IMPACTO - Snake</strong> em um só lugar.
            </p>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-black">
              <span className="px-2.5 py-1 rounded-full bg-violet-500/18 border border-violet-400/35 text-violet-200 inline-flex items-center gap-1.5">
                <Zap size={12} /> Quiz: {[config.rules.soloEnabled, config.rules.duelsEnabled, config.rules.liveRoomsJoinEnabled].filter(Boolean).length}/3 modos
              </span>
              <span
                className={`px-2.5 py-1 rounded-full border inline-flex items-center gap-1.5 ${
                  config.rules.snakeEnabled
                    ? 'bg-emerald-500/18 border-emerald-400/35 text-emerald-200'
                    : 'bg-rose-500/18 border-rose-400/35 text-rose-200'
                }`}
              >
                <Gamepad2 size={12} /> Snake: {config.rules.snakeEnabled ? `${config.rules.snakeAllowedModes.length}/7 modos` : 'Pausado'}
              </span>
              {eventStatus.active && (
                <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-200 inline-flex items-center gap-1.5">
                  <Sparkles size={12} /> Evento: {config.event.name}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              disabled={saving}
              className="px-4 py-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
            >
              <RotateCcw size={14} />
              <span>Restaurar Padrões</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="play-power-sheen px-6 py-3 rounded-2xl bg-gradient-to-r from-cyan-500 via-violet-600 to-pink-600 hover:brightness-110 text-white text-xs sm:text-sm font-black inline-flex items-center gap-2 shadow-xl shadow-violet-900/40 cursor-pointer disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : savedBanner ? (
                <>
                  <CheckCircle2 size={16} className="text-emerald-300" />
                  <span>Salvo!</span>
                </>
              ) : (
                <>
                  <Save size={16} />
                  <span>Salvar Alterações</span>
                </>
              )}
            </button>
          </div>
        </div>

        {config.updatedAt && (
          <div className="relative z-10 mt-4 pt-3 border-t border-white/10 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
            <span>
              Última atualização: <strong className="text-slate-200">{new Date(config.updatedAt).toLocaleString('pt-BR')}</strong>
              {config.updatedByName ? ` por ${config.updatedByName}` : ''}
            </span>
            {isDirty && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-200 font-black">
                ● Alterações não salvas
              </span>
            )}
          </div>
        )}
      </header>

      {/* Accessible Tablist */}
      <div className="play-card rounded-2xl p-2 border border-white/12">
        <div role="tablist" aria-label="Seções de configuração do Impacto Play" className="play-admin-tabs no-scrollbar">
          {TABS.map(t => {
            const selected = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={selected}
                onClick={() => {
                  playSfx.click()
                  setTab(t.id)
                }}
                className={`play-admin-tab px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer transition-colors ${
                  selected
                    ? 'bg-violet-500/25 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Tab Panels */}
      <div role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'economy' && (
          <EconomySettingsTab
            config={config}
            onChange={setConfig}
            onOpenShopTab={() => setTab('shop')}
          />
        )}
        {tab === 'shop' && (
          <div className="space-y-5">
            <div className="play-card rounded-2xl p-2 border border-white/12 inline-flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  playSfx.click()
                  setShopSection('capy')
                }}
                className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer transition-colors ${
                  shopSection === 'capy'
                    ? 'bg-pink-500/25 border border-pink-400/45 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                🐾 Loja de Capivaras (Conta Global)
              </button>
              <button
                type="button"
                onClick={() => {
                  playSfx.click()
                  setShopSection('snake')
                }}
                className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer transition-colors ${
                  shopSection === 'snake'
                    ? 'bg-emerald-500/25 border border-emerald-400/45 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                🐍 Garagem &amp; Loja Snake (68 Cosméticos)
              </button>
            </div>

            {shopSection === 'capy' ? (
              <ShopManagementTab
                shopPriceAdjustPct={config.shopPriceAdjustPct}
                shopEnabled={config.rules.avatarShopEnabled}
                onAuditUpdate={setAuditLogs}
                onOpenEconomyTab={() => setTab('economy')}
              />
            ) : (
              <SnakeShopOverviewPanel config={config} onChange={setConfig} />
            )}
          </div>
        )}
        {tab === 'rules' && <RulesAndModesTab config={config} onChange={setConfig} />}
        {tab === 'players' && (
          <PlayersManagementTab
            players={players}
            turmas={turmas}
            loading={loadingPlayers}
            firstLoginCoins={config.firstLoginCoins}
            onRefresh={loadPlayersAndStats}
            onAuditUpdate={setAuditLogs}
          />
        )}
        {tab === 'ai' && (
          <AiKeySettingsTab
            config={config}
            onChange={setConfig}
            onSaveConfig={handleSave}
            savingConfig={saving}
            isDirty={isDirty}
            onAuditUpdate={setAuditLogs}
          />
        )}
        {tab === 'system' && (
          <SystemAndAuditTab
            stats={stats}
            auditLogs={auditLogs}
            onRefreshAll={() => loadPlayersAndStats()}
            onAuditUpdate={setAuditLogs}
          />
        )}
      </div>

      {/* Sticky Unsaved Changes Bar */}
      {isDirty && (tab === 'economy' || tab === 'shop' || tab === 'rules' || tab === 'ai') && (
        <div className="sticky bottom-20 lg:bottom-4 z-40">
          <div className="play-card rounded-2xl px-4 sm:px-6 py-3.5 border border-amber-400/50 shadow-2xl flex flex-wrap items-center justify-between gap-3 bg-slate-950/95">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-amber-200">
              <Sparkles size={16} className="text-amber-300" />
              <span>Você tem ajustes pendentes que ainda não foram aplicados aos alunos.</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDiscardChanges}
                disabled={saving}
                className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 text-xs font-black cursor-pointer inline-flex items-center gap-1.5"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>Salvar Agora</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Native <dialog> Reset Confirmation */}
      <dialog
        ref={resetDialogRef}
        aria-labelledby="reset-confirm-title"
        onClose={() => setConfirmResetOpen(false)}
        className="play-dialog w-full"
      >
        <div className="play-card rounded-3xl p-6 space-y-4 border border-white/20 max-w-md mx-auto">
          <h1 id="reset-confirm-title" className="text-lg font-black text-white play-display">
            Restaurar configurações padrão?
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            Todos os multiplicadores em porcentagem voltarão para <strong className="text-white">0% (1,00×)</strong>, eventos temporários serão desativados e as regras voltarão ao padrão inicial. O saldo atual dos alunos não será alterado.
          </p>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmResetOpen(false)}
              className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmResetDefaults}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-black text-white cursor-pointer"
            >
              Sim, Restaurar Padrões
            </button>
          </div>
        </div>
      </dialog>
    </div>
  )
}

export default function AdminPlayConfigPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-24">
          <Loader2 className="animate-spin text-violet-400" size={38} />
        </div>
      }
    >
      <AdminPlayConfigInner />
    </Suspense>
  )
}

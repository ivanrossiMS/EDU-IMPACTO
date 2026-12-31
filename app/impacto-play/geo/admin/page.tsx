'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Database,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import {
  ALL_GEO_CONTINENTS,
  GEO_IMAGE_QUALITY_OPTIONS,
  GEO_MUSIC_TRACK_OPTIONS,
  type GeoDestination,
} from '@/lib/impacto-play/geoguess/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'

type AdminTab = 'destinations' | 'wikimedia' | 'ai' | 'tournaments' | 'analytics'

const ADMIN_TAB_ORDER: readonly AdminTab[] = ['destinations', 'wikimedia', 'ai', 'tournaments', 'analytics']

export default function GeoGuessAdminPage() {
  const [tab, setTab] = useState<AdminTab>('destinations')
  const tabRefs = useRef<Partial<Record<AdminTab, HTMLButtonElement | null>>>({})

  const selectAdminTab = (nextTab: AdminTab, opts?: { focus?: boolean }) => {
    playSfx.click()
    setTab(nextTab)
    const el = tabRefs.current[nextTab]
    if (el) {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      if (opts?.focus) el.focus()
    }
  }

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % ADMIN_TAB_ORDER.length
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + ADMIN_TAB_ORDER.length) % ADMIN_TAB_ORDER.length
    else if (e.key === 'Home') nextIndex = 0
    else if (e.key === 'End') nextIndex = ADMIN_TAB_ORDER.length - 1
    if (nextIndex === null) return
    e.preventDefault()
    selectAdminTab(ADMIN_TAB_ORDER[nextIndex], { focus: true })
  }
  const [destinations, setDestinations] = useState<GeoDestination[]>([])
  const [tournaments, setTournaments] = useState<any[]>([])
  const [apiUsage, setApiUsage] = useState<any>(null)
  const [infiniteEngine, setInfiniteEngine] = useState<any>(null)
  const [turmaAnalytics, setTurmaAnalytics] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [accessDenied, setAccessDenied] = useState(false)
  const [search, setSearch] = useState('')

  // Wikimedia search
  const [wikiQuery, setWikiQuery] = useState('')
  const [wikiResults, setWikiResults] = useState<any[]>([])
  const [wikiLoading, setWikiLoading] = useState(false)

  // AI curator
  const [aiPlace, setAiPlace] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [auditIssues, setAuditIssues] = useState<any[]>([])

  // Batch import
  const [batchJson, setBatchJson] = useState('')

  // Tournament form
  const [tTitle, setTTitle] = useState('')
  const [tDesc, setTDesc] = useState('')

  // New destination form
  const [form, setForm] = useState({
    name: '',
    city: '',
    country: 'Brasil',
    countryCode: 'BR',
    continent: 'América do Sul',
    lat: '-22.9519',
    lng: '-43.2105',
    imageUrl: '',
    curiosity: '',
    culturalFact: '',
    historicalFact: '',
    environmentalFact: '',
  })

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const [dRes, tRes] = await Promise.all([
        apiFetch('/api/impacto-play/geoguess/admin/destinations', { cache: 'no-store' }),
        apiFetch('/api/impacto-play/geoguess/admin/tournaments', { cache: 'no-store' }),
      ])
      if (dRes.status === 401 || dRes.status === 403 || tRes.status === 401 || tRes.status === 403) {
        setAccessDenied(true)
        return
      }
      if (dRes.ok) {
        const dj = await dRes.json()
        setDestinations(dj.destinations || [])
      }
      if (tRes.ok) {
        const tj = await tRes.json()
        setTournaments(tj.tournaments || [])
        setApiUsage(tj.apiUsage || null)
        setInfiniteEngine(tj.infiniteEngine || null)
        setTurmaAnalytics(tj.turmaAnalytics || [])
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const handleSaveDest = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await apiFetch('/api/impacto-play/geoguess/admin/destinations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, lat: Number(form.lat), lng: Number(form.lng) }),
    })
    const json = await res.json()
    if (!res.ok) {
      toast.error(json.error || 'Erro ao salvar destino.')
      return
    }
    toast.success(`Destino "${json.destination.name}" salvo!`)
    setForm(f => ({ ...f, name: '', city: '', imageUrl: '', curiosity: '', culturalFact: '', historicalFact: '', environmentalFact: '' }))
    void loadAll()
  }

  const handleApprove = async (id: string, action: 'approve' | 'reject') => {
    const res = await apiFetch('/api/impacto-play/geoguess/admin/destinations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, id }),
    })
    if (res.ok) {
      toast.success(action === 'approve' ? 'Destino aprovado e publicado!' : 'Destino rejeitado.')
      void loadAll()
    }
  }

  const handleDelete = async (id: string) => {
    const res = await apiFetch(`/api/impacto-play/geoguess/admin/destinations?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (res.ok) {
      toast.success('Destino removido.')
      void loadAll()
    }
  }

  const handleSearchWiki = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!wikiQuery.trim()) return
    setWikiLoading(true)
    try {
      const res = await apiFetch(`/api/impacto-play/geoguess/admin/destinations?action=search_wikimedia&q=${encodeURIComponent(wikiQuery)}`)
      const json = await res.json()
      setWikiResults(json.results || [])
    } finally {
      setWikiLoading(false)
    }
  }

  const handleAiCurate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!aiPlace.trim()) return
    setAiBusy(true)
    try {
      const res = await apiFetch('/api/impacto-play/geoguess/admin/ai-curate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'suggest', placeName: aiPlace }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Falha na curadoria.')
      toast.success(json.message || 'Rascunho criado na fila de aprovação!')
      setAiPlace('')
      void loadAll()
    } catch (err: any) {
      toast.error(err?.message || 'Erro na curadoria IA.')
    } finally {
      setAiBusy(false)
    }
  }

  const handleAudit = async () => {
    const res = await apiFetch('/api/impacto-play/geoguess/admin/ai-curate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'audit_bank' }),
    })
    const json = await res.json()
    setAuditIssues(json.issues || [])
    toast.success(`Auditoria concluída: ${(json.issues || []).length} alerta(s).`)
  }

  const handleBatchImport = async () => {
    try {
      const items = JSON.parse(batchJson)
      const res = await apiFetch('/api/impacto-play/geoguess/admin/destinations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'batch_import', items }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro no lote.')
      toast.success(`${json.importedCount} destino(s) importado(s)!`)
      setBatchJson('')
      void loadAll()
    } catch (err: any) {
      toast.error(err?.message || 'JSON inválido.')
    }
  }

  const handleCreateTournament = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await apiFetch('/api/impacto-play/geoguess/admin/tournaments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: tTitle, description: tDesc, status: 'active' }),
    })
    if (res.ok) {
      toast.success('Torneio criado!')
      setTTitle('')
      setTDesc('')
      void loadAll()
    }
  }

  const filtered = destinations.filter(d => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return d.name.toLowerCase().includes(q) || d.country.toLowerCase().includes(q) || d.city.toLowerCase().includes(q)
  })
  const pendingAi = destinations.filter(d => d.approvalStatus === 'pending_ai')

  if (accessDenied) {
    return (
      <div className="play-card rounded-3xl p-8 max-w-lg mx-auto text-center space-y-4 my-10 border border-white/12">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-400/35 text-amber-300 flex items-center justify-center mx-auto">
          <XCircle size={28} aria-hidden="true" />
        </div>
        <h1 className="text-xl font-black text-white play-display">Acesso restrito à equipe pedagógica</h1>
        <p className="text-sm text-slate-300">
          O painel administrativo do Impacto - Geo é exclusivo para professores e gestores autorizados.
        </p>
        <Link
          href="/impacto-play/geo"
          className="inline-flex items-center gap-2 rounded-2xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 px-5 py-2.5 text-xs font-black text-cyan-100 transition"
        >
          <ArrowLeft size={14} aria-hidden="true" /> Voltar ao Impacto Geo
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-5 pb-8">
      <header className="play-card rounded-3xl p-5 sm:p-6 border border-amber-400/30 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-black text-amber-300 uppercase tracking-wider">
            <Database size={14} /> Administração • Impacto - Geo
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white play-display">
            Curadoria de Destinos, Torneios & Custos
          </h1>
          <p className="text-xs text-slate-300">
            {destinations.length} destinos totais • {pendingAi.length} aguardando aprovação da IA
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/impacto-play/geo"
            className="min-h-[40px] px-4 py-2 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 transition"
          >
            <ArrowLeft size={14} aria-hidden="true" /> Voltar ao Jogo
          </Link>
          <Link
            href="/impacto-play/configuracoes?tab=rules#geo-career-config"
            className="min-h-[40px] px-4 py-2 rounded-2xl bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/45 text-xs font-black text-violet-100 inline-flex items-center justify-center gap-1.5 transition"
          >
            ⚙️ Ajustar Patentes &amp; Dificuldade
          </Link>
          <Link
            href="/impacto-play/configuracoes?tab=rules"
            className="min-h-[40px] px-4 py-2 rounded-2xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-xs font-black text-cyan-200 inline-flex items-center justify-center gap-1.5 transition"
          >
            Regras Globais
          </Link>
        </div>
      </header>

      <div className="rounded-2xl bg-slate-950/80 border border-white/12 p-1.5 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_12px_28px_-16px_rgba(0,0,0,0.8)]">
        <div
          role="tablist"
          aria-label="Seções administrativas do Impacto - Geo"
          style={{ scrollSnapType: 'inline proximity' }}
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar play-scroll-fade"
        >
          {([
            { id: 'destinations', label: `Destinos (${destinations.length})` },
            { id: 'wikimedia', label: 'Buscar Wikimedia' },
            { id: 'ai', label: `Curadoria IA (${pendingAi.length})` },
            { id: 'tournaments', label: 'Torneios & Eventos' },
            { id: 'analytics', label: 'Desempenho & Custos API' },
          ] as const).map((t, idx) => {
            const active = tab === t.id
            return (
              <button
                key={t.id}
                ref={el => {
                  tabRefs.current[t.id] = el
                }}
                id={`geo-admin-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                style={{ scrollSnapAlign: 'start' }}
                onClick={() => selectAdminTab(t.id)}
                onKeyDown={e => handleTabKeyDown(e, idx)}
                className={`play-arena-tab flex-none lg:flex-1 min-w-fit min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-black inline-flex items-center justify-center whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-[-2px] ${
                  active
                    ? 'bg-cyan-500/22 border-cyan-400/60 text-white shadow-[0_6px_18px_-10px_rgba(34,211,238,0.5)]'
                    : 'border-transparent bg-transparent text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                {t.label}
              </button>
            )
          })}
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex justify-center"><Loader2 className="animate-spin text-cyan-400" size={32} /></div>
      ) : (
        <div role="tabpanel" aria-labelledby={`geo-admin-tab-${tab}`}>
          {tab === 'destinations' && (
            <div className="space-y-5">
              <form onSubmit={handleSaveDest} className="play-card rounded-3xl p-5 border border-white/12 space-y-3">
                <h2 className="text-sm font-black text-white flex items-center gap-1.5"><Plus size={15} /> Cadastrar Novo Destino Real</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Nome do local" className="rounded-xl px-3 py-2" />
                  <input required value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} placeholder="Cidade" className="rounded-xl px-3 py-2" />
                  <input required value={form.country} onChange={e => setForm({ ...form, country: e.target.value })} placeholder="País" className="rounded-xl px-3 py-2" />
                  <input required maxLength={2} value={form.countryCode} onChange={e => setForm({ ...form, countryCode: e.target.value.toUpperCase() })} placeholder="ISO (ex: BR)" className="rounded-xl px-3 py-2" />
                  <select value={form.continent} onChange={e => setForm({ ...form, continent: e.target.value })} className="rounded-xl px-3 py-2">
                    {ALL_GEO_CONTINENTS.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <div className="flex gap-1.5">
                    <input required value={form.lat} onChange={e => setForm({ ...form, lat: e.target.value })} placeholder="Latitude" className="w-1/2 rounded-xl px-2.5 py-2" />
                    <input required value={form.lng} onChange={e => setForm({ ...form, lng: e.target.value })} placeholder="Longitude" className="w-1/2 rounded-xl px-2.5 py-2" />
                  </div>
                </div>
                <input required value={form.imageUrl} onChange={e => setForm({ ...form, imageUrl: e.target.value })} placeholder="URL HTTPS real (Wikimedia Commons)" className="w-full rounded-xl px-3 py-2 text-xs" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <input value={form.curiosity} onChange={e => setForm({ ...form, curiosity: e.target.value })} placeholder="Curiosidade geográfica" className="rounded-xl px-3 py-2" />
                  <input value={form.culturalFact} onChange={e => setForm({ ...form, culturalFact: e.target.value })} placeholder="Aspecto cultural" className="rounded-xl px-3 py-2" />
                </div>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-black inline-flex items-center justify-center gap-1.5 hover:brightness-110 transition cursor-pointer"
                >
                  <Plus size={14} aria-hidden="true" /> Salvar Destino
                </button>
              </form>

              <div className="play-card rounded-3xl p-5 border border-white/12 space-y-3">
                <h2 className="text-sm font-black text-white flex items-center gap-1.5"><Upload size={15} /> Importar Lote (JSON)</h2>
                <textarea rows={3} value={batchJson} onChange={e => setBatchJson(e.target.value)} placeholder='[{"name":"...","city":"...","country":"...","countryCode":"BR","lat":-22.9,"lng":-43.2,"imageUrl":"https://..."}]' className="w-full rounded-xl p-3 text-xs font-mono" />
                <button
                  type="button"
                  onClick={handleBatchImport}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 text-xs font-black inline-flex items-center justify-center gap-1.5 hover:brightness-110 transition cursor-pointer"
                >
                  <Upload size={14} aria-hidden="true" /> Importar Destinos
                </button>
              </div>

              <div className="play-card rounded-3xl p-5 border border-white/12 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-black text-white">
                    Catálogo Atual <span className="text-[11px] font-bold text-slate-400">• Mostrando {Math.min(filtered.length, 80)} de {filtered.length}</span>
                  </h2>
                  <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar..." className="rounded-xl px-3 py-1.5 text-xs w-48" />
                </div>
                <div className="max-h-96 overflow-y-auto space-y-2">
                  {filtered.slice(0, 80).map(d => (
                    <div key={d.id} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-950/75 border border-white/10 p-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-black text-white truncate">{d.name} ({d.city}, {d.country})</div>
                        <div className="text-[10px] text-slate-400">{d.continent} • {d.lat.toFixed(2)}, {d.lng.toFixed(2)} • {d.approvalStatus}</div>
                      </div>
                      <button type="button" onClick={() => handleDelete(d.id)} className="text-rose-400 hover:text-rose-300 cursor-pointer" aria-label="Remover">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'wikimedia' && (
            <div className="play-card rounded-3xl p-5 border border-white/12 space-y-4">
              <form onSubmit={handleSearchWiki} className="flex gap-2">
                <input value={wikiQuery} onChange={e => setWikiQuery(e.target.value)} placeholder="Buscar foto real na Wikimedia Commons (ex: Fernando de Noronha)" className="flex-1 rounded-xl px-3 py-2 text-sm" />
                <button type="submit" disabled={wikiLoading} className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-black text-xs inline-flex items-center gap-1 cursor-pointer">
                  <Search size={14} /> Buscar
                </button>
              </form>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {wikiResults.map((r, i) => (
                  <div key={i} className="rounded-2xl bg-slate-950 border border-white/12 overflow-hidden flex flex-col">
                    <img src={r.url} alt={r.title} className="w-full h-36 object-cover" />
                    <div className="p-3 space-y-1.5 text-[11px] flex-1 flex flex-col justify-between">
                      <div className="font-bold text-white line-clamp-2">{r.title}</div>
                      <div className="text-[10px] text-slate-400">{r.license} • {r.attribution}</div>
                      <button
                        type="button"
                        onClick={() => {
                          setForm(f => ({ ...f, imageUrl: r.url }))
                          setTab('destinations')
                          toast.success('URL copiada para o formulário de destino!')
                        }}
                        className="w-full py-1.5 rounded-lg bg-emerald-500/20 text-emerald-200 font-black cursor-pointer"
                      >
                        Usar Foto
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'ai' && (
            <div className="space-y-4">
              <form onSubmit={handleAiCurate} className="play-card rounded-3xl p-5 border border-violet-400/35 space-y-3">
                <h2 className="text-sm font-black text-white flex items-center gap-1.5"><Sparkles size={15} className="text-violet-300" /> Sugerir Destino Real com Curadoria IA</h2>
                <p className="text-xs text-slate-300">
                  A IA gera pistas, curiosidades e dificuldades em português sobre fotos REAIS verificadas na Wikimedia (nunca imagens artificiais). Todo rascunho entra na fila para revisão humana.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input value={aiPlace} onChange={e => setAiPlace(e.target.value)} placeholder="Nome do lugar em inglês ou português (ex: Mont Saint-Michel)" className="flex-1 min-w-0 rounded-xl px-3 py-2 text-sm" />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="submit"
                      disabled={aiBusy}
                      className="flex-1 sm:flex-none min-h-[40px] px-4 py-2 rounded-xl bg-violet-500 text-white font-black text-xs inline-flex items-center justify-center gap-1.5 hover:brightness-110 transition cursor-pointer disabled:opacity-60"
                    >
                      <Sparkles size={14} aria-hidden="true" /> {aiBusy ? 'Gerando...' : 'Gerar Rascunho'}
                    </button>
                    <button
                      type="button"
                      onClick={handleAudit}
                      className="flex-1 sm:flex-none min-h-[40px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-black text-slate-200 inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      Auditar Banco
                    </button>
                  </div>
                </div>
                {auditIssues.length > 0 && (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-3 text-xs space-y-1">
                    {auditIssues.map((is, i) => <div key={i}>• <strong>{is.name}:</strong> {is.issue}</div>)}
                  </div>
                )}
              </form>

              <div className="play-card rounded-3xl p-5 border border-white/12 space-y-3">
                <h3 className="text-sm font-black text-white">Fila de Aprovação ({pendingAi.length})</h3>
                {pendingAi.length === 0 ? (
                  <p className="text-xs text-slate-400">Nenhum destino pendente de revisão.</p>
                ) : (
                  pendingAi.map(d => (
                    <div key={d.id} className="rounded-2xl bg-slate-950/75 border border-white/12 p-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-black text-white">{d.name} ({d.country})</div>
                        <div className="text-[11px] text-slate-300 truncate">{d.curiosity}</div>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        <button type="button" onClick={() => handleApprove(d.id, 'approve')} className="px-3 py-1.5 rounded-xl bg-emerald-500/25 text-emerald-200 text-xs font-black inline-flex items-center gap-1 cursor-pointer">
                          <CheckCircle2 size={13} /> Aprovar
                        </button>
                        <button type="button" onClick={() => handleApprove(d.id, 'reject')} className="px-3 py-1.5 rounded-xl bg-rose-500/25 text-rose-200 text-xs font-black inline-flex items-center gap-1 cursor-pointer">
                          <XCircle size={13} /> Rejeitar
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'tournaments' && (
            <div className="space-y-4">
              <form onSubmit={handleCreateTournament} className="play-card rounded-3xl p-5 border border-amber-400/30 space-y-3">
                <h2 className="text-sm font-black text-white flex items-center gap-1.5"><Trophy size={15} className="text-amber-300" /> Criar Torneio / Interclasses</h2>
                <input required value={tTitle} onChange={e => setTTitle(e.target.value)} placeholder="Título do campeonato (ex: Copa Mundi 7º Ano)" className="w-full rounded-xl px-3 py-2 text-sm" />
                <input value={tDesc} onChange={e => setTDesc(e.target.value)} placeholder="Descrição e regras" className="w-full rounded-xl px-3 py-2 text-sm" />
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-1.5 hover:brightness-110 transition cursor-pointer"
                >
                  <Trophy size={14} aria-hidden="true" /> Publicar Torneio
                </button>
              </form>
              <div className="space-y-2">
                {tournaments.map(t => (
                  <div key={t.id} className="play-card rounded-2xl p-4 border border-white/12 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-black text-white">{t.title}</div>
                      <div className="text-slate-400">{t.description}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-200 font-black uppercase text-[10px]">{t.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'analytics' && (
            <div className="space-y-4">
              <div className="play-card rounded-3xl p-5 border border-emerald-400/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-black text-white">♾️ Motor Infinito 360° (Provedores)</h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-black">
                      {infiniteEngine?.enabled ? 'Ativo' : 'Pausado'} • {infiniteEngine?.provider || 'auto_free'}
                    </span>
                    <Link
                      href="/impacto-play/configuracoes?tab=rules"
                      className="px-2.5 py-1 rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 text-[10px] font-black transition"
                    >
                      Qualidade:{' '}
                      {GEO_IMAGE_QUALITY_OPTIONS.find(
                        o => o.id === (infiniteEngine?.imageQuality || 'balanced')
                      )?.label || 'Alta Progressiva (SD → HD)'}
                    </Link>
                    <Link
                      href="/impacto-play/configuracoes?tab=rules"
                      className="px-2.5 py-1 rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 text-[10px] font-black transition"
                    >
                      🎵 Trilha:{' '}
                      {GEO_MUSIC_TRACK_OPTIONS.find(
                        o => o.id === (infiniteEngine?.musicTrack || 'horizonte_classico')
                      )?.label || 'Horizonte Clássico'}
                    </Link>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="rounded-2xl bg-slate-950/80 border border-emerald-400/35 p-3">
                    <div className="font-black text-emerald-300">Panoramax 360°</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">✅ Ativo • R$ 0 (CC-BY-SA)</div>
                  </div>
                  <div className="rounded-2xl bg-slate-950/80 border border-emerald-400/35 p-3">
                    <div className="font-black text-emerald-300">Wikimedia GeoSearch</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">✅ Ativo • R$ 0</div>
                  </div>
                  <div className="rounded-2xl bg-slate-950/80 border border-white/10 p-3">
                    <div className="font-black text-white">Mapillary</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {infiniteEngine?.hasMapillaryToken ? '✅ Token configurado (R$ 0)' : '⚪ Opcional (MAPILLARY_ACCESS_TOKEN)'}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-slate-950/80 border border-white/10 p-3">
                    <div className="font-black text-white">Google Street View</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {infiniteEngine?.hasGoogleKey
                        ? `✅ ${infiniteEngine.googleMonthCalls}/${infiniteEngine.googleMonthlyCap} mês`
                        : '⚪ Opcional (GOOGLE_MAPS_API_KEY)'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="play-card rounded-3xl p-5 border border-cyan-400/30 space-y-3">
                <h2 className="text-sm font-black text-white flex items-center gap-1.5"><Activity size={15} className="text-cyan-300" /> Monitor de Consumo & Custos (Hoje)</h2>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
                  <div className="rounded-2xl bg-slate-950/80 border border-white/10 p-3">
                    <div className="text-xl font-black text-cyan-300 tabular-nums">{apiUsage?.today?.media_proxy_hits || 0}</div>
                    <div className="text-[10px] text-slate-400 font-bold">Imagens Proxy</div>
                  </div>
                  <div className="rounded-2xl bg-slate-950/80 border border-white/10 p-3">
                    <div className="text-xl font-black text-sky-300 tabular-nums">{apiUsage?.today?.panoramax_calls || 0}</div>
                    <div className="text-[10px] text-slate-400 font-bold">Panoramax 360°</div>
                  </div>
                  <div className="rounded-2xl bg-slate-950/80 border border-white/10 p-3">
                    <div className="text-xl font-black text-emerald-300 tabular-nums">{(apiUsage?.today?.wikimedia_calls || 0) + (apiUsage?.today?.wikimedia_geo_calls || 0)}</div>
                    <div className="text-[10px] text-slate-400 font-bold">Buscas Wikimedia</div>
                  </div>
                  <div className="rounded-2xl bg-slate-950/80 border border-white/10 p-3">
                    <div className="text-xl font-black text-violet-300 tabular-nums">{apiUsage?.today?.gemini_calls || 0}</div>
                    <div className="text-[10px] text-slate-400 font-bold">Chamadas IA</div>
                  </div>
                  <div className="rounded-2xl bg-slate-950/80 border border-white/10 p-3">
                    <div className="text-xl font-black text-amber-300 tabular-nums">R$ {Number(apiUsage?.today?.estimated_cost_brl || 0).toFixed(2)}</div>
                    <div className="text-[10px] text-slate-400 font-bold">Custo Est. (OpenFreeMap Grátis)</div>
                  </div>
                </div>
              </div>

              <div className="play-card rounded-3xl p-5 border border-white/12 space-y-3">
                <h2 className="text-sm font-black text-white">Desempenho Pedagógico por Turma</h2>
                {turmaAnalytics.length === 0 ? (
                  <p className="text-xs text-slate-400">Nenhuma partida registrada ainda.</p>
                ) : (
                  <div className="space-y-2">
                    {turmaAnalytics.map((ta, i) => (
                      <div key={i} className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 flex items-center justify-between text-xs">
                        <div className="font-black text-white">{ta.turma} ({ta.studentsCount} alunos)</div>
                        <div className="text-cyan-300 font-bold tabular-nums">{ta.matches} partidas • média {ta.avgScore} pts • erro médio {ta.avgErrorKm} km</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

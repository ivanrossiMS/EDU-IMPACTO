'use client'

import React, { Suspense, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Archive,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Edit3,
  Eye,
  EyeOff,
  HelpCircle,
  Library,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Tv,
  Wand2,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { useApp } from '@/lib/context'
import { resolveClientPlayFamilyContext } from '@/lib/impacto-play/guardianModeClient'
import { apiFetch } from '@/lib/api/apiClient'
import { useImpactoPlayRefresh } from '@/lib/impacto-play/hudEvents'
import { PlaySelect } from '@/components/impacto-play/PlayFormControls'
import {
  formatGradeRangeLabel,
  getDifficultyMeta,
  getOriginMeta,
  getThemeMeta,
  GRADE_YEAR_OPTIONS,
  type BankOriginFilter,
  type BankSortKey,
  type BankStatsSummary,
  type BankStatusFilter,
} from '@/lib/impacto-play/questionBankUtils'
import {
  QuestionOptionContent,
  QuestionStemWithImages,
} from '@/components/impacto-play/QuestionMediaContent'
import {
  QuestionEditorDialog,
  QuickAiGeneratorDialog,
  type BankQuestionItem,
} from '@/components/impacto-play/QuestionBankModalDialogs'
import { QuestionBankAuditDialog } from '@/components/impacto-play/QuestionBankAuditDialog'
import { PLAY_THEMES } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E']

function TeacherQuestionBankInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { currentUser } = useApp()
  const isStaff = resolveClientPlayFamilyContext(currentUser, searchParams).isStaff

  const [questions, setQuestions] = useState<BankQuestionItem[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState<BankStatsSummary>({
    totalActive: 0,
    totalInactive: 0,
    byOrigin: { ai: 0, simulados: 0, manual: 0 },
    totalReuses: 0,
    byTheme: {},
    disciplinas: [],
    cacheHits: 0,
    aiCalls: 0,
  })
  const [disciplinas, setDisciplinas] = useState<string[]>([])

  // Filters
  const [searchInput, setSearchInput] = useState('')
  const [origin, setOrigin] = useState<BankOriginFilter>('all')
  const [themeFilter, setThemeFilter] = useState('all')
  const [disciplinaFilter, setDisciplinaFilter] = useState('all')
  const [difficultyFilter, setDifficultyFilter] = useState('all')
  const [gradeFilter, setGradeFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState<BankStatusFilter>('active')
  const [sortKey, setSortKey] = useState<BankSortKey>('newest')

  // Selection & Dialogs
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<BankQuestionItem | null>(null)
  const [aiDialogOpen, setAiDialogOpen] = useState(false)
  const [auditDialogOpen, setAuditDialogOpen] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [showMobileFilters, setShowMobileFilters] = useState(false)
  const [expandedNoteIds, setExpandedNoteIds] = useState<Record<string, boolean>>({})

  const toggleExpandNotes = (id: string) => {
    setExpandedNoteIds(prev => ({ ...prev, [id]: !prev[id] }))
  }

  const loadBank = useCallback(
    async (targetPage = page) => {
      if (!isStaff) return
      setLoading(true)
      try {
        const params = new URLSearchParams()
        if (searchInput.trim()) params.set('q', searchInput.trim())
        if (origin !== 'all') params.set('origin', origin)
        if (themeFilter !== 'all') params.set('theme', themeFilter)
        if (disciplinaFilter !== 'all') params.set('disciplina', disciplinaFilter)
        if (difficultyFilter !== 'all') params.set('difficulty', difficultyFilter)
        if (gradeFilter !== 'all') params.set('grade', gradeFilter)
        if (statusFilter !== 'active') params.set('status', statusFilter)
        if (sortKey !== 'newest') params.set('sort', sortKey)
        params.set('page', String(targetPage))
        params.set('limit', '24')

        const res = await apiFetch(`/api/impacto-play/questions/bank?${params.toString()}`, {
          cache: 'no-store',
        })
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao consultar Banco de Questões')

        setQuestions(json.questions || [])
        setTotal(Number(json.total || 0))
        setPage(Number(json.page || 1))
        setTotalPages(Number(json.totalPages || 1))
        if (json.stats) setStats(json.stats)
        if (json.facets?.disciplinas) setDisciplinas(json.facets.disciplinas)
      } catch (err: any) {
        toast.error(err?.message || 'Não foi possível carregar o Banco de Questões.')
      } finally {
        setLoading(false)
      }
    },
    [
      isStaff,
      page,
      searchInput,
      origin,
      themeFilter,
      disciplinaFilter,
      difficultyFilter,
      gradeFilter,
      statusFilter,
      sortKey,
    ]
  )

  useEffect(() => {
    const t = setTimeout(() => {
      void loadBank(page)
    }, 180)
    return () => clearTimeout(t)
  }, [loadBank, page])

  useImpactoPlayRefresh(() => {
    void loadBank(page)
  })

  const resetFilters = () => {
    playSfx.click()
    setSearchInput('')
    setOrigin('all')
    setThemeFilter('all')
    setDisciplinaFilter('all')
    setDifficultyFilter('all')
    setGradeFilter('all')
    setStatusFilter('active')
    setSortKey('newest')
    setPage(1)
  }

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
  }

  const allVisibleSelected =
    questions.length > 0 && questions.every(q => selectedIds.includes(q.id))

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const vis = new Set(questions.map(q => q.id))
      setSelectedIds(prev => prev.filter(id => !vis.has(id)))
    } else {
      setSelectedIds(prev => Array.from(new Set([...prev, ...questions.map(q => q.id)])))
    }
  }

  const handleSendToArena = (idsToSend: string[]) => {
    if (idsToSend.length === 0) return
    playSfx.power()
    const capped = idsToSend.slice(0, 30)
    if (idsToSend.length > 30) {
      toast.info('O limite por Arena Kahoot é 30 questões — enviando as primeiras 30 selecionadas.')
    }
    router.push(`/impacto-play/professor?bankIds=${encodeURIComponent(capped.join(','))}`)
  }

  const handleToggleActive = async (item: BankQuestionItem) => {
    setBusyId(item.id)
    playSfx.click()
    try {
      const nextActive = !item.is_active
      const res = await apiFetch('/api/impacto-play/questions/bank', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, toggleOnly: true, isActive: nextActive }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao atualizar status')
      toast.success(nextActive ? 'Questão reativada no banco!' : 'Questão pausada (não aparecerá para alunos).')
      await loadBank(page)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao alterar status da questão.')
    } finally {
      setBusyId(null)
    }
  }

  const handleArchiveOrDelete = async (item: BankQuestionItem, permanent: boolean) => {
    setBusyId(item.id)
    playSfx.click()
    try {
      const qs = new URLSearchParams({ id: item.id })
      if (permanent) qs.set('permanent', '1')
      const res = await apiFetch(`/api/impacto-play/questions/bank?${qs.toString()}`, {
        method: 'DELETE',
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Não foi possível remover.')

      toast.success(
        permanent
          ? 'Questão excluída permanentemente.'
          : 'Questão arquivada com segurança (histórico dos alunos preservado).'
      )
      setConfirmDeleteId(null)
      setSelectedIds(prev => prev.filter(x => x !== item.id))
      await loadBank(page)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao remover questão.')
    } finally {
      setBusyId(null)
    }
  }

  const handleBulkStatus = async (isActive: boolean) => {
    if (selectedIds.length === 0) return
    setBulkBusy(true)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/questions/bank', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedIds, isActive }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro na atualização em lote')
      toast.success(
        isActive
          ? `${json.updatedCount} questão(ões) ativada(s)!`
          : `${json.updatedCount} questão(ões) pausada(s)!`
      )
      setSelectedIds([])
      await loadBank(page)
    } catch (err: any) {
      toast.error(err?.message || 'Erro na ação em lote.')
    } finally {
      setBulkBusy(false)
    }
  }

  if (!isStaff) {
    return (
      <div className="play-card rounded-3xl p-10 text-center space-y-4 max-w-lg mx-auto mt-10">
        <div className="text-4xl">🔒</div>
        <h1 className="text-2xl font-black text-white play-display">Área Exclusiva Docente</h1>
        <p className="text-sm text-slate-300">
          O Banco de Questões é acessível apenas para professores, coordenação e equipe pedagógica.
        </p>
        <Link
          href="/impacto-play"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 text-white text-xs font-black"
        >
          Voltar ao Impacto Play
        </Link>
      </div>
    )
  }

  const activeFacetCount = [
    themeFilter !== 'all',
    disciplinaFilter !== 'all',
    gradeFilter !== 'all',
    difficultyFilter !== 'all',
    statusFilter !== 'active',
  ].filter(Boolean).length

  const hasActiveFilters = Boolean(searchInput.trim()) || origin !== 'all' || activeFacetCount > 0

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Cabeçalho */}
      <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 sm:gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-white play-display flex items-center gap-2.5 sm:gap-3 play-card-title">
            <Library className="text-cyan-400 shrink-0" size={24} /> Banco de Questões Unificado
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-3xl leading-relaxed play-card-desc">
            Reúne todas as questões geradas pela IA, importadas de Simulados/Provas e criadas por professores. O sistema reutiliza este acervo para economizar tokens de IA sem repetir para o mesmo aluno.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full xl:w-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              playSfx.click()
              setEditingItem(null)
              setEditorOpen(true)
            }}
            className="px-3 py-2.5 sm:px-4 rounded-xl sm:rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus size={15} /> Nova Questão
          </button>

          <button
            type="button"
            onClick={() => {
              playSfx.click()
              setAiDialogOpen(true)
            }}
            className="px-3 py-2.5 sm:px-4 rounded-xl sm:rounded-2xl bg-gradient-to-r from-amber-500/90 to-pink-500/90 hover:brightness-110 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
          >
            <Sparkles size={15} /> Gerar Lote IA
          </button>

          <button
            type="button"
            onClick={() => {
              playSfx.click()
              setAuditDialogOpen(true)
            }}
            className="px-3 py-2.5 sm:px-4 rounded-xl sm:rounded-2xl bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/40 text-violet-200 text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Wand2 size={15} /> Auditar & Otimizar IA
          </button>

          <Link
            href="/impacto-play/professor?tab=importar"
            onClick={() => playSfx.click()}
            className="col-span-2 sm:col-span-1 px-3 py-2.5 sm:px-4 rounded-xl sm:rounded-2xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-black inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <BookOpen size={15} /> Importar Simulados
          </Link>
        </div>
      </header>

      {/* KPIs de Acervo & Economia de IA */}
      <section aria-label="Resumo do Banco de Questões" className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border-t-2 border-t-violet-400/60 space-y-1 sm:space-y-1.5">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-xs font-black uppercase tracking-wider text-slate-300">
            <span className="truncate">Acervo Ativo</span>
            <Library size={14} className="text-violet-300 shrink-0 sm:w-4 sm:h-4" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white play-display tabular-nums">
            {stats.totalActive}
          </div>
          <p className="text-[10px] sm:text-[11px] text-slate-400 sm:text-slate-300 leading-snug truncate">
            {stats.totalInactive > 0 ? `${stats.totalInactive} pausada(s)` : 'Disponíveis p/ partidas'}
          </p>
        </div>

        <div className="play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border-t-2 border-t-amber-400/60 space-y-1 sm:space-y-1.5">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-xs font-black uppercase tracking-wider text-slate-300">
            <span className="truncate">Geradas por IA</span>
            <Cpu size={14} className="text-amber-300 shrink-0 sm:w-4 sm:h-4" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-amber-300 play-display tabular-nums">
            {stats.byOrigin.ai}
          </div>
          <p className="text-[10px] sm:text-[11px] text-slate-400 sm:text-slate-300 leading-snug truncate">
            Reuso automático
          </p>
        </div>

        <div className="play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border-t-2 border-t-cyan-400/60 space-y-1 sm:space-y-1.5">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-xs font-black uppercase tracking-wider text-slate-300">
            <span className="truncate">Simulados &amp; Manuais</span>
            <BookOpen size={14} className="text-cyan-300 shrink-0 sm:w-4 sm:h-4" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-cyan-300 play-display tabular-nums">
            {stats.byOrigin.simulados + stats.byOrigin.manual}
          </div>
          <p className="text-[10px] sm:text-[11px] text-slate-400 sm:text-slate-300 leading-snug truncate">
            {stats.byOrigin.simulados} sim. • {stats.byOrigin.manual} manuais
          </p>
        </div>

        <div className="play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border-t-2 border-t-emerald-400/60 space-y-1 sm:space-y-1.5">
          <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-xs font-black uppercase tracking-wider text-slate-300">
            <span className="truncate">Economia Tokens</span>
            <Zap size={14} className="text-emerald-300 shrink-0 sm:w-4 sm:h-4" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-emerald-300 play-display tabular-nums">
            {stats.totalReuses}
          </div>
          <p className="text-[10px] sm:text-[11px] text-slate-400 sm:text-slate-300 leading-snug truncate">
            {stats.cacheHits} partida(s) 100% banco
          </p>
        </div>
      </section>

      {/* Filtros por Origem + Busca Multifacetada */}
      <div className="play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 space-y-3 sm:space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div role="tablist" aria-label="Filtrar por origem da questão" className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-2xl border border-white/12 overflow-x-auto no-scrollbar w-full sm:w-auto">
            {[
              { id: 'all' as const, label: `Todas (${stats.totalActive})` },
              { id: 'ai' as const, label: `🤖 IA (${stats.byOrigin.ai})` },
              { id: 'simulados' as const, label: `📚 Simulados (${stats.byOrigin.simulados})` },
              { id: 'manual' as const, label: `✍️ Manuais (${stats.byOrigin.manual})` },
            ].map(tabItem => {
              const active = origin === tabItem.id
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    playSfx.click()
                    setOrigin(tabItem.id)
                    setPage(1)
                  }}
                  className={`px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-black whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                    active ? 'bg-violet-600 text-white shadow' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {tabItem.label}
                </button>
              )
            })}
          </div>

          <button
            type="button"
            onClick={() => void loadBank(page)}
            className="hidden sm:inline-flex px-3.5 py-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-bold text-slate-200 items-center gap-1.5 cursor-pointer shrink-0"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Atualizar
          </button>
        </div>

        <search>
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5 sm:gap-3 bg-slate-900/60 p-2.5 sm:p-3.5 rounded-2xl border border-white/10">
            <div className="col-span-2 flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <label htmlFor="qb-search" className="text-[10px] font-black uppercase text-slate-400 block mb-1">
                  Buscar no Enunciado / Assunto / BNCC
                </label>
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    id="qb-search"
                    type="search"
                    value={searchInput}
                    onChange={e => {
                      setSearchInput(e.target.value)
                      setPage(1)
                    }}
                    placeholder="Palavra-chave, disciplina ou habilidade..."
                    className="w-full rounded-xl pl-9 pr-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <button
                type="button"
                aria-expanded={showMobileFilters}
                onClick={() => {
                  playSfx.click()
                  setShowMobileFilters(v => !v)
                }}
                className={`sm:hidden h-[34px] px-2.5 rounded-xl border text-xs font-black inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                  showMobileFilters || activeFacetCount > 0
                    ? 'bg-violet-600/25 border-violet-400/50 text-violet-100'
                    : 'bg-white/8 border-white/12 text-slate-200'
                }`}
              >
                <SlidersHorizontal size={13} />
                <span>Filtros</span>
                {activeFacetCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-violet-500 text-white text-[10px] font-black tabular-nums">
                    {activeFacetCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                aria-label="Atualizar questões"
                onClick={() => void loadBank(page)}
                className="sm:hidden h-[34px] w-[34px] rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-slate-200 inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>

            <div className={showMobileFilters ? 'block' : 'hidden sm:block'}>
              <label htmlFor="qb-theme" className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block mb-1">
                Tema
              </label>
              <PlaySelect
                id="qb-theme"
                size="sm"
                value={themeFilter}
                onValueChange={val => {
                  setThemeFilter(val)
                  setPage(1)
                }}
                options={[
                  { value: 'all', label: 'Todos os Temas' },
                  ...PLAY_THEMES.map(t => ({
                    value: t.id,
                    label: t.label,
                    emoji: t.emoji,
                    color: t.color,
                  })),
                ]}
              />
            </div>

            <div className={showMobileFilters ? 'block' : 'hidden sm:block'}>
              <label htmlFor="qb-disc" className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block mb-1">
                Disciplina
              </label>
              <PlaySelect
                id="qb-disc"
                size="sm"
                value={disciplinaFilter}
                onValueChange={val => {
                  setDisciplinaFilter(val)
                  setPage(1)
                }}
                options={[
                  { value: 'all', label: 'Todas' },
                  ...disciplinas.map(d => ({ value: d, label: d })),
                ]}
              />
            </div>

            <div className={showMobileFilters ? 'col-span-2 sm:col-span-1 block' : 'hidden sm:block'}>
              <label htmlFor="qb-grade" className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block mb-1">
                Série / Ano
              </label>
              <PlaySelect
                id="qb-grade"
                size="sm"
                value={gradeFilter}
                onValueChange={val => {
                  setGradeFilter(val)
                  setPage(1)
                }}
                options={[
                  { value: 'all', label: 'Todas as Séries' },
                  ...GRADE_YEAR_OPTIONS.map(g => ({ value: String(g.value), label: g.label })),
                ]}
              />
            </div>

            <div className={showMobileFilters ? 'col-span-2 sm:col-span-1 grid grid-cols-2 gap-2' : 'hidden sm:grid grid-cols-2 gap-2'}>
              <div>
                <label htmlFor="qb-diff" className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block mb-1">
                  Nível
                </label>
                <PlaySelect
                  id="qb-diff"
                  size="sm"
                  value={difficultyFilter}
                  onValueChange={val => {
                    setDifficultyFilter(val)
                    setPage(1)
                  }}
                  options={[
                    { value: 'all', label: 'Todos' },
                    { value: 'easy', label: 'Fácil', color: '#34d399' },
                    { value: 'medium', label: 'Médio', color: '#fbbf24' },
                    { value: 'hard', label: 'Difícil', color: '#fb7185' },
                  ]}
                />
              </div>

              <div>
                <label htmlFor="qb-status" className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block mb-1">
                  Status
                </label>
                <PlaySelect
                  id="qb-status"
                  size="sm"
                  value={statusFilter}
                  onValueChange={val => {
                    setStatusFilter(val as BankStatusFilter)
                    setPage(1)
                  }}
                  options={[
                    { value: 'active', label: 'Ativas', color: '#34d399' },
                    { value: 'inactive', label: 'Pausadas', color: '#94a3b8' },
                    { value: 'all', label: 'Todas' },
                  ]}
                />
              </div>
            </div>
          </div>
        </search>

        {/* Barra de Seleção & Ordenação */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={questions.length === 0}
              onClick={toggleSelectAllVisible}
              className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 font-bold text-slate-200 cursor-pointer disabled:opacity-40"
            >
              {allVisibleSelected ? 'Desmarcar página' : `Selecionar página (${questions.length})`}
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/12 text-cyan-200 font-bold cursor-pointer"
              >
                Limpar filtros
              </button>
            )}
            <span className="text-slate-400 font-semibold">
              {total} questão(ões) encontrada(s)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="qb-sort" className="text-slate-400 font-bold">
              Ordenar:
            </label>
            <PlaySelect
              id="qb-sort"
              size="xs"
              className="w-48"
              value={sortKey}
              onValueChange={val => {
                setSortKey(val as BankSortKey)
                setPage(1)
              }}
              options={[
                { value: 'newest', label: 'Mais recentes' },
                { value: 'most_used', label: 'Mais reutilizadas' },
                { value: 'least_used', label: 'Menos usadas (prioritárias)' },
                { value: 'quality', label: 'Maior qualidade' },
              ]}
            />
          </div>
        </div>

        {/* Barra de Ações em Lote quando há selecionadas */}
        {selectedIds.length > 0 && (
          <div className="rounded-2xl p-3.5 bg-gradient-to-r from-violet-600/25 via-purple-600/20 to-cyan-600/20 border border-violet-400/45 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs sm:text-sm font-black text-white">
              ✓ {selectedIds.length} questão(ões) selecionada(s)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleSendToArena(selectedIds)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-600 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-md cursor-pointer"
              >
                <Tv size={14} /> Criar Arena Kahoot com ({Math.min(30, selectedIds.length)})
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkStatus(false)}
                className="px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Pausar
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkStatus(true)}
                className="px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Ativar
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-3 py-2 rounded-xl bg-white/8 hover:bg-white/15 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Limpar
              </button>
            </div>
          </div>
        )}

        {/* Lista de Questões */}
        {loading && questions.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-300">
            <Loader2 className="animate-spin text-cyan-400" size={32} />
            <span className="text-xs font-semibold">Carregando acervo do Banco de Questões...</span>
          </div>
        ) : questions.length === 0 ? (
          <div className="py-14 text-center space-y-3">
            <div className="text-4xl">📚</div>
            <p className="text-sm font-bold text-slate-200">
              Nenhuma questão encontrada para esses filtros.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-cyan-200 cursor-pointer"
                >
                  Limpar filtros
                </button>
              )}
              <button
                type="button"
                onClick={() => setAiDialogOpen(true)}
                className="px-4 py-2 rounded-xl bg-amber-500/20 border border-amber-400/35 text-xs font-black text-amber-200 cursor-pointer"
              >
                ✨ Gerar questões com IA
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {questions.map(q => {
              const picked = selectedIds.includes(q.id)
              const originMeta = getOriginMeta(q.origin)
              const themeMeta = getThemeMeta(q.theme)
              const diffMeta = getDifficultyMeta(q.difficulty)
              const gradeLabel = formatGradeRangeLabel(q.grade_min, q.grade_max)
              const isBusy = busyId === q.id

              return (
                <article
                  key={q.id}
                  className={`rounded-2xl p-3.5 sm:p-5 border transition-all space-y-3 ${
                    !q.is_active
                      ? 'bg-slate-950/60 border-white/8 opacity-75'
                      : picked
                        ? 'bg-violet-500/12 border-violet-400/55 shadow-[0_0_24px_rgba(139,92,246,0.14)]'
                        : 'play-subcard border-white/10 hover:border-white/22'
                  }`}
                >
                  {/* Cabeçalho limpo: Checkbox + 3 tags principais + linha de metadados */}
                  <div className="flex items-start gap-2.5 sm:gap-3">
                    <input
                      type="checkbox"
                      aria-label={`Selecionar questão: ${q.question_text.slice(0, 60)}`}
                      checked={picked}
                      onChange={() => toggleSelect(q.id)}
                      className="mt-1 accent-violet-400 w-4 h-4 shrink-0 cursor-pointer"
                    />

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase">
                        <span className={`px-2 py-0.5 rounded-md border ${originMeta.badgeClass}`}>
                          {originMeta.label}
                        </span>
                        {q.disciplina_nome ? (
                          <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 border border-indigo-400/30 text-indigo-200">
                            {q.disciplina_nome}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-white/10 text-slate-100">
                            {themeMeta.emoji} {themeMeta.label}
                          </span>
                        )}
                        <span className={`px-2 py-0.5 rounded-md border ${diffMeta.cls}`}>
                          {diffMeta.label}
                        </span>
                        {!q.is_active && (
                          <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/35 text-rose-200">
                            Pausada
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 font-medium">
                        {q.disciplina_nome && (
                          <span className="text-slate-300">
                            {themeMeta.emoji} {themeMeta.label}
                          </span>
                        )}
                        <span>{q.disciplina_nome ? '• ' : ''}{gradeLabel}</span>
                        <span className="text-emerald-300 font-bold tabular-nums">
                          • Usada {q.usage_count || 0}x
                        </span>
                        {q.subtopic && <span className="text-fuchsia-200/90">• {q.subtopic}</span>}
                        {q.bncc && <span className="font-mono text-[10px] text-slate-300">• {q.bncc}</span>}
                      </div>
                    </div>
                  </div>

                  {/* Enunciado + Imagens */}
                  <QuestionStemWithImages
                    questionText={q.question_text}
                    questionImages={q.questionImages}
                    variant="preview"
                    textClassName="text-[13px] sm:text-sm font-bold text-white leading-snug"
                  />

                  {/* Alternativas */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                    {q.options.map((opt, idx) => (
                      <div
                        key={opt.id}
                        className={`px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl border flex items-center gap-2 ${
                          opt.isCorrect
                            ? 'bg-emerald-500/18 border-emerald-400/45 text-emerald-100 font-bold'
                            : 'bg-slate-900/75 border-white/10 text-slate-300'
                        }`}
                      >
                        <span className="font-black shrink-0">{OPTION_LETTERS[idx]})</span>
                        <QuestionOptionContent
                          opt={opt}
                          textClassName="flex-1 break-words"
                          imageClassName="max-h-16"
                        />
                        {opt.isCorrect && <CheckCircle2 size={13} className="text-emerald-300 shrink-0" />}
                      </div>
                    ))}
                  </div>

                  {/* Dica e Explicação (recolhível no mobile para diminuir poluição visual) */}
                  {(q.hint || q.explanation) && (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => toggleExpandNotes(q.id)}
                        className="sm:hidden inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-200/90 hover:text-amber-100 cursor-pointer py-0.5"
                      >
                        <HelpCircle size={12} />
                        <span>{expandedNoteIds[q.id] ? 'Ocultar dica e explicação' : 'Ver dica e explicação'}</span>
                        <ChevronDown
                          size={12}
                          className={`transition-transform ${expandedNoteIds[q.id] ? 'rotate-180' : ''}`}
                        />
                      </button>

                      <div
                        className={`${
                          expandedNoteIds[q.id] ? 'grid' : 'hidden sm:grid'
                        } grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-300`}
                      >
                        {q.hint && (
                          <div className="rounded-xl bg-amber-500/8 border border-amber-400/20 px-3 py-1.5 flex items-start gap-1.5">
                            <HelpCircle size={13} className="text-amber-300 shrink-0 mt-0.5" />
                            <span>
                              <strong className="text-amber-200">Dica:</strong> {q.hint}
                            </span>
                          </div>
                        )}
                        {q.explanation && (
                          <div className="rounded-xl bg-emerald-500/8 border border-emerald-400/20 px-3 py-1.5 flex items-start gap-1.5">
                            <Eye size={13} className="text-emerald-300 shrink-0 mt-0.5" />
                            <span>
                              <strong className="text-emerald-200">Explicação:</strong> {q.explanation}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Barra de Ações organizada no rodapé do card */}
                  <footer className="pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSendToArena([q.id])}
                      title="Usar esta questão em uma Arena Kahoot"
                      className="min-h-[34px] px-3 py-1.5 rounded-xl bg-violet-600/25 hover:bg-violet-600/40 border border-violet-400/35 text-violet-100 text-[11px] font-black inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play size={11} /> Arena
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          playSfx.click()
                          setEditingItem(q)
                          setEditorOpen(true)
                        }}
                        className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-slate-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 size={11} /> Editar
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleActive(q)}
                        className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {q.is_active ? <EyeOff size={11} /> : <RotateCcw size={11} />}
                        {q.is_active ? 'Pausar' : 'Reativar'}
                      </button>

                      {confirmDeleteId === q.id ? (
                        <div className="inline-flex items-center gap-1.5 bg-rose-950/60 border border-rose-400/40 rounded-xl px-2.5 py-1.5 min-h-[34px]">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleArchiveOrDelete(q, !q.is_active)}
                            className="text-[11px] font-black text-rose-200 hover:text-white cursor-pointer"
                          >
                            {!q.is_active ? 'Excluir def.?' : 'Arquivar?'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-[11px] font-bold text-slate-400 hover:text-white cursor-pointer"
                          >
                            Não
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={!q.is_active ? 'Excluir questão permanentemente' : 'Arquivar questão'}
                          onClick={() => setConfirmDeleteId(q.id)}
                          className="min-h-[34px] w-[34px] rounded-xl bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 inline-flex items-center justify-center cursor-pointer"
                        >
                          {q.is_active ? <Archive size={13} /> : <Trash2 size={13} />}
                        </button>
                      )}
                    </div>
                  </footer>
                </article>
              )
            })}
          </div>
        )}

        {/* Paginação */}
        {totalPages > 1 && (
          <nav aria-label="Paginação do Banco de Questões" className="flex items-center justify-between pt-3 border-t border-white/10 text-xs">
            <span className="text-slate-300 font-semibold">
              Página {page} de {totalPages} • {total} itens
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="px-3.5 py-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <ChevronLeft size={14} /> Anterior
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="px-3.5 py-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                Próxima <ChevronRight size={14} />
              </button>
            </div>
          </nav>
        )}
      </div>

      {/* Modais Nativos <dialog> */}
      <QuestionEditorDialog
        open={editorOpen}
        initialQuestion={editingItem}
        onClose={() => {
          setEditorOpen(false)
          setEditingItem(null)
        }}
        onSaved={() => void loadBank(page)}
      />

      <QuickAiGeneratorDialog
        open={aiDialogOpen}
        onClose={() => setAiDialogOpen(false)}
        onGenerated={() => void loadBank(1)}
      />

      <QuestionBankAuditDialog
        open={auditDialogOpen}
        onClose={() => setAuditDialogOpen(false)}
        onApplied={() => void loadBank(page)}
      />
    </div>
  )
}

export default function ImpactoPlayQuestionBankPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[60vh]">
          <Loader2 className="animate-spin text-cyan-400" size={36} />
        </div>
      }
    >
      <TeacherQuestionBankInner />
    </Suspense>
  )
}

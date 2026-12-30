'use client'

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Ban,
  BookOpen,
  CheckCircle2,
  Library,
  Loader2,
  PenLine,
  Play,
  Sparkles,
  Trash2,
  Tv,
  Wand2,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import {
  ManualQuestionBuilder,
  createBlankManualQuestion,
  type DraftManualQuestion,
} from '@/components/impacto-play/ManualQuestionBuilder'
import {
  SimuladosImportPanel,
  type ImportedDeckQuestion,
  type SimuladoPreviewItem,
} from '@/components/impacto-play/SimuladosImportPanel'
import { QuestionStemWithImages } from '@/components/impacto-play/QuestionMediaContent'
import { normalizeManualQuestionsBatch } from '@/lib/impacto-play/manualQuestions'
import { PowerConfigSelector } from '@/components/impacto-play/PowerConfigSelector'
import { CLASSROOM_POWER_IDS, getConfiguredPowerPoolForMode } from '@/lib/impacto-play/powerConfig'
import {
  PlaySegmentedControl,
  PlaySelect,
  type PlaySelectOption,
} from '@/components/impacto-play/PlayFormControls'
import { PLAY_THEMES, type PlayDifficulty, type PlayPowerType, type PlayTheme } from '@/lib/impacto-play/types'
import type { PlayPowerEffectsConfig } from '@/lib/impacto-play/powerEffects'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { notifyPlayHudRefresh, useImpactoPlayRefresh } from '@/lib/impacto-play/hudEvents'
import { resolveStudentGradeInfo } from '@/lib/impacto-play/gradeResolution'
import { groupTurmasByAnoLetivo } from '@/lib/impacto-play/turmasGrouping'

const THEME_SELECT_OPTIONS: PlaySelectOption<PlayTheme>[] = PLAY_THEMES.map(t => ({
  value: t.id,
  label: t.label,
  emoji: t.emoji,
  color: t.color,
  description: t.desc,
}))

const DIFFICULTY_PILLS: Array<{ value: PlayDifficulty; label: string; dotColor: string }> = [
  { value: 'easy', label: 'Fácil', dotColor: '#34d399' },
  { value: 'medium', label: 'Médio', dotColor: '#fbbf24' },
  { value: 'hard', label: 'Difícil', dotColor: '#fb7185' },
]

const ARENA_TIMER_PILLS = [15, 20, 30, 45, 60].map(s => ({ value: s, label: `${s}s` }))
const ARENA_COUNT_PILLS = [5, 8, 10, 12, 15].map(n => ({ value: n, label: String(n) }))
const AI_COUNT_PILLS = [3, 6, 9, 12].map(n => ({ value: n, label: String(n) }))

type StudioTab = 'criar' | 'importar' | 'ia'
type RoomQuestionSource = 'auto' | 'manual' | 'deck'

const MANUAL_DRAFT_STORAGE_KEY = 'impacto_play_manual_room_draft_v1'

function TeacherArenaStudioInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialTabParam = searchParams?.get('tab')
  const resolvedInitialTab: StudioTab =
    initialTabParam === 'importar' || initialTabParam === 'ia'
      ? initialTabParam
      : 'criar'

  const [tab, setTab] = useState<StudioTab>(resolvedInitialTab)

  useEffect(() => {
    if (initialTabParam === 'historico') {
      router.replace('/impacto-play/historico')
      return
    }
    if (
      initialTabParam === 'criar' ||
      initialTabParam === 'importar' ||
      initialTabParam === 'ia'
    ) {
      setTab(initialTabParam)
    }
  }, [initialTabParam, router])
  const [questionSource, setQuestionSource] = useState<RoomQuestionSource>('auto')

  const [turmas, setTurmas] = useState<any[]>([])
  const [disciplinas, setDisciplinas] = useState<any[]>([])
  const [documents, setDocuments] = useState<any[]>([])
  const [seriesList, setSeriesList] = useState<string[]>([])
  const [simuladosPreview, setSimuladosPreview] = useState<SimuladoPreviewItem[]>([])
  const [bankTotal, setBankTotal] = useState(0)
  const [loadingMeta, setLoadingMeta] = useState(true)
  const [hasMoreSim, setHasMoreSim] = useState(false)
  const [nextOffsetSim, setNextOffsetSim] = useState(0)

  // Create Classroom Room State
  const [title, setTitle] = useState('')
  const [selectedTurma, setSelectedTurma] = useState('')
  const [theme, setTheme] = useState<PlayTheme | ''>('')
  const [themeInvalid, setThemeInvalid] = useState(false)
  const [customTopic, setCustomTopic] = useState('')
  const [difficulty, setDifficulty] = useState<PlayDifficulty>('medium')
  const [questionCount, setQuestionCount] = useState(8)
  const [timePerQuestion, setTimePerQuestion] = useState(30)
  const [autoBalance, setAutoBalance] = useState(true)
  const userEditedAutoBalanceRef = useRef(false)
  const userEditedQuestionCountRef = useRef(false)
  const userEditedTimeRef = useRef(false)
  const [powersEnabled, setPowersEnabled] = useState(false)
  const [allowedPowers, setAllowedPowers] = useState<PlayPowerType[]>([])
  const [availableClassroomPowers, setAvailableClassroomPowers] = useState<PlayPowerType[]>([])
  const [maxPowersPerMatch, setMaxPowersPerMatch] = useState<number>(3)
  const [powerCosts, setPowerCosts] = useState<Partial<Record<PlayPowerType, number>>>({})
  const [powerEffects, setPowerEffects] = useState<Partial<PlayPowerEffectsConfig> | undefined>(undefined)
  const [creatingRoom, setCreatingRoom] = useState(false)

  // Manual Room Builder State (persistido localmente como rascunho)
  const [manualQuestions, setManualQuestions] = useState<DraftManualQuestion[]>(() => [
    createBlankManualQuestion('four', 'simulados', 'medium'),
  ])
  const [saveManualToBank, setSaveManualToBank] = useState(true)
  const [showManualValidation, setShowManualValidation] = useState(false)
  const [draftHydrated, setDraftHydrated] = useState(false)

  // Custom Selected Deck (from Simulados or IA)
  const [selectedDeck, setSelectedDeck] = useState<ImportedDeckQuestion[]>([])

  // Simulados Filters
  const [simFilters, setSimFilters] = useState({
    source: 'all',
    docId: '',
    disciplina: '',
    serie: '',
    search: '',
    hideImages: false,
  })

  // AI Generator State
  const [aiTopic, setAiTopic] = useState('')
  const [aiGrade, setAiGrade] = useState('7º Ano')
  const [aiCount, setAiCount] = useState(6)
  const [generatingAi, setGeneratingAi] = useState(false)
  const [generatedQuestions, setGeneratedQuestions] = useState<any[]>([])
  const [generatedSavedIds, setGeneratedSavedIds] = useState<string[]>([])
  const [myActiveRooms, setMyActiveRooms] = useState<any[]>([])
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null)
  const [cancellingRoomId, setCancellingRoomId] = useState<string | null>(null)

  // Hydrate manual draft from localStorage cleanly
  useEffect(() => {
    try {
      const raw = localStorage.getItem(MANUAL_DRAFT_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed) && parsed.length > 0) {
          setManualQuestions(parsed)
        }
      }
    } catch {}
    setDraftHydrated(true)
  }, [])

  useEffect(() => {
    if (!draftHydrated) return
    try {
      localStorage.setItem(MANUAL_DRAFT_STORAGE_KEY, JSON.stringify(manualQuestions))
    } catch {}
  }, [manualQuestions, draftHydrated])

  const loadMeta = useCallback(
    async (overrideFilters = simFilters, offset = 0, append = false) => {
      setLoadingMeta(true)
      try {
        const params = new URLSearchParams()
        if (overrideFilters.source && overrideFilters.source !== 'all') params.set('source', overrideFilters.source)
        if (overrideFilters.docId) params.set('docId', overrideFilters.docId)
        if (overrideFilters.disciplina) params.set('disciplina', overrideFilters.disciplina)
        if (overrideFilters.serie) params.set('serie', overrideFilters.serie)
        if (overrideFilters.search.trim()) params.set('search', overrideFilters.search.trim())
        if (overrideFilters.hideImages) params.set('hideImages', '1')
        if (offset > 0) params.set('offset', String(offset))

        const res = await apiFetch(`/api/impacto-play/questions/import-simulados?${params.toString()}`, {
          cache: 'no-store',
        })
        if (res.ok) {
          const json = await res.json()
          setTurmas(json.turmas || [])
          setDisciplinas(json.disciplinas || [])
          setDocuments(json.documents || [])
          setSeriesList(json.seriesList || [])
          setBankTotal(json.bankTotal || 0)
          setHasMoreSim(Boolean(json.hasMore))
          setNextOffsetSim(Number(json.nextOffset || 0))
          setSimuladosPreview(prev => (append ? [...prev, ...(json.simuladosPreview || [])] : json.simuladosPreview || []))
        }
      } finally {
        setLoadingMeta(false)
      }
    },
    [simFilters]
  )

  const bankIdsParam = searchParams?.get('bankIds') || ''
  useEffect(() => {
    if (!bankIdsParam) return
    let active = true
    apiFetch(`/api/impacto-play/questions/bank?ids=${encodeURIComponent(bankIdsParam)}`, {
      cache: 'no-store',
    })
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        if (!active || !Array.isArray(json?.questions) || json.questions.length === 0) return
        const deck: ImportedDeckQuestion[] = json.questions.map((q: any) => ({
          id: q.id,
          questionText: q.question_text,
          questionImages: q.questionImages || [],
          options: q.options || [],
          disciplina: q.disciplina_nome || undefined,
          difficulty: q.difficulty,
        }))
        setSelectedDeck(deck.slice(0, 30))
        setQuestionSource('deck')
        setTab('criar')
        toast.success(`${deck.length} questão(ões) carregada(s) do Banco de Questões!`)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [bankIdsParam])

  const loadMyActiveRooms = useCallback(async () => {
    try {
      const res = await apiFetch('/api/impacto-play/rooms?mine=1', { cache: 'no-store' })
      if (res.ok) {
        const json = await res.json()
        setMyActiveRooms((json.rooms || []).filter((r: any) => r.status !== 'finished'))
      }
    } catch {}
  }, [])

  const didMountFiltersRef = useRef(false)

  useImpactoPlayRefresh(() => {
    void loadMyActiveRooms()
  })

  useEffect(() => {
    void loadMeta(simFilters, 0, false)
    void loadMyActiveRooms()
    apiFetch('/api/impacto-play/config', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        const rules = json?.summary?.rules
        if (!rules) {
          setAvailableClassroomPowers(CLASSROOM_POWER_IDS)
          return
        }
        const qDef = Number(rules.defaultQuestionCount)
        if (!userEditedQuestionCountRef.current && [5, 8, 10, 12, 15].includes(qDef)) {
          setQuestionCount(qDef)
        }
        const tDef = Number(rules.defaultTimePerQuestion)
        if (!userEditedTimeRef.current && [15, 20, 30, 45, 60].includes(tDef)) {
          setTimePerQuestion(tDef)
        }
        if (rules.powerCosts && typeof rules.powerCosts === 'object') {
          setPowerCosts(rules.powerCosts)
        }
        if (rules.powerEffects && typeof rules.powerEffects === 'object') {
          setPowerEffects(rules.powerEffects)
        }
        const maxPowersCfg = Number(rules.maxPowersPerMatch)
        if (Number.isFinite(maxPowersCfg) && maxPowersCfg >= 1) {
          setMaxPowersPerMatch(Math.round(maxPowersCfg))
        }
        const configuredPool = getConfiguredPowerPoolForMode(
          Array.isArray(rules.allowedPowers) ? rules.allowedPowers : null,
          'classroom'
        )
        setAvailableClassroomPowers(configuredPool)
        setAllowedPowers(prev => {
          const filtered = prev.filter(p => configuredPool.includes(p))
          if (filtered.length === 0) setPowersEnabled(false)
          return filtered
        })
      })
      .catch(() => {
        setAvailableClassroomPowers(CLASSROOM_POWER_IDS)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleCancelActiveRoom = async (roomId: string) => {
    setCancellingRoomId(roomId)
    playSfx.click()
    try {
      const res = await apiFetch(`/api/impacto-play/rooms/${roomId}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Não foi possível cancelar a sala.')
      toast.success('Sala cancelada com sucesso.')
      notifyPlayHudRefresh()
      setConfirmCancelId(null)
      await loadMyActiveRooms()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao cancelar sala.')
    } finally {
      setCancellingRoomId(null)
    }
  }

  // Debounced refresh when simulados filters change
  useEffect(() => {
    if (!didMountFiltersRef.current) {
      didMountFiltersRef.current = true
      return
    }
    const t = setTimeout(() => {
      void loadMeta(simFilters, 0, false)
    }, 220)
    return () => clearTimeout(t)
  }, [simFilters, loadMeta])

  const handleLaunchClassroom = async () => {
    playSfx.click()

    if (questionSource === 'auto' && !theme) {
      setThemeInvalid(true)
      toast.error('Selecione o tema da Arena antes de abrir o telão.')
      document.getElementById('arena-tema')?.focus()
      return
    }
    if (questionSource === 'manual') {
      if (!theme) {
        setThemeInvalid(true)
        toast.error('Selecione a categoria/tema antes de abrir a Arena.')
        document.getElementById('manual-theme')?.focus()
        return
      }
      const check = normalizeManualQuestionsBatch(manualQuestions)
      if (!check.ok) {
        setShowManualValidation(true)
        toast.error(check.error)
        return
      }
    } else if (questionSource === 'deck' && selectedDeck.length === 0) {
      toast.error('Selecione ao menos 1 questão nos Simulados ou IA antes de abrir a sala.')
      return
    }

    setCreatingRoom(true)
    try {
      const turmaObj = turmas.find(t => String(t.id) === selectedTurma || String(t.nome) === selectedTurma)
      const turmaNome = turmaObj ? String(turmaObj.nome || '').trim() : selectedTurma
      const resolvedTheme = (theme || 'simulados') as PlayTheme
      const resolvedGrade = resolveStudentGradeInfo({
        serie: turmaObj?.serie,
        turma: turmaNome,
      })

      const payload: Record<string, any> = {
        mode: 'classroom',
        title:
          title.trim() ||
          (questionSource === 'manual'
            ? `Arena Manual${turmaNome ? ` • ${turmaNome}` : ''}`
            : `Arena ${turmaNome || 'da Turma'}`),
        turmaNome,
        serieNome: resolvedGrade.isExplicit ? resolvedGrade.label : turmaObj?.serie || turmaNome || '',
        theme: resolvedTheme,
        difficulty,
        timePerQuestion,
        autoBalance: questionSource === 'auto' ? autoBalance : false,
        powersEnabled,
        allowedPowers,
      }

      if (questionSource === 'manual') {
        payload.manualQuestions = manualQuestions.map(mq => ({
          questionText: mq.questionText,
          questionImages: mq.questionImages || [],
          options: mq.options,
          hint: mq.hint,
          explanation: mq.explanation,
          difficulty: mq.difficulty,
          theme: mq.theme || resolvedTheme,
          disciplinaNome: mq.disciplinaNome || 'Manual do Professor',
        }))
        payload.saveManualToBank = saveManualToBank
        payload.questionCount = manualQuestions.length
      } else if (questionSource === 'deck') {
        payload.questionIds = selectedDeck.map(q => q.id)
        payload.questionCount = selectedDeck.length
      } else {
        payload.customTopic = customTopic
        payload.questionCount = questionCount
      }

      const res = await apiFetch('/api/impacto-play/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao criar Arena da Turma')

      if (questionSource === 'manual') {
        try {
          localStorage.removeItem(MANUAL_DRAFT_STORAGE_KEY)
        } catch {}
      }

      playSfx.power()
      notifyPlayHudRefresh()
      router.push(`/impacto-play/arena/${json.room.id}`)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao iniciar arena.')
    } finally {
      setCreatingRoom(false)
    }
  }

  const turmaSelectOptions = useMemo<PlaySelectOption<string>[]>(() => {
    const base: PlaySelectOption<string>[] = [
      { value: '', label: 'Qualquer turma / Livre' },
    ]
    const groups = groupTurmasByAnoLetivo(turmas)
    for (const grp of groups) {
      for (const t of grp.turmas) {
        base.push({
          value: t.id,
          label: t.nome,
          badge: t.serie || undefined,
          triggerBadge: grp.anoLetivo || undefined,
          group: grp.label,
        })
      }
    }
    return base
  }, [turmas])

  const handleGenerateAi = async () => {
    if (!theme) {
      setThemeInvalid(true)
      toast.error('Selecione o tema no Banco antes de gerar questões com IA.')
      document.getElementById('ai-tab-theme')?.focus()
      return
    }
    if (!aiTopic.trim()) {
      toast.error('Informe o tema ou assunto para a IA.')
      return
    }
    setGeneratingAi(true)
    try {
      const res = await apiFetch('/api/impacto-play/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: aiTopic,
          theme,
          grade: aiGrade,
          difficulty,
          count: aiCount,
          saveToBank: true,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro na IA')
      setGeneratedQuestions(json.questions || [])
      setGeneratedSavedIds(json.savedIds || [])
      playSfx.victory()
      toast.success(`${(json.questions || []).length} questões geradas e salvas no banco!`)
      await loadMeta(simFilters, 0, false)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao gerar questões.')
    } finally {
      setGeneratingAi(false)
    }
  }

  const handleSendAiToArena = () => {
    if (generatedSavedIds.length === 0) return
    const deck: ImportedDeckQuestion[] = generatedQuestions
      .map((gq, idx) => ({
        id: generatedSavedIds[idx],
        questionText: gq.questionText,
        options: gq.options || [],
        difficulty,
      }))
      .filter(it => Boolean(it.id))

    if (deck.length === 0) return
    setSelectedDeck(deck)
    setQuestionSource('deck')
    if (!title.trim()) setTitle(`Arena IA • ${aiTopic.trim()}`)
    setTab('criar')
    toast.success(`${deck.length} questões de IA carregadas na sua Arena!`)
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 sm:gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-white play-display flex items-center gap-2.5 sm:gap-3">
            <Tv className="text-violet-400 shrink-0" size={24} /> Estúdio do Professor
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span>Crie arenas estilo Kahoot para projetar na lousa</span>
            <span className="hidden sm:inline">•</span>
            <Link
              href="/impacto-play/banco"
              onClick={() => playSfx.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-cyan-200 font-bold transition-colors"
            >
              <Library size={13} /> {bankTotal} questões no Banco →
            </Link>
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
          {/* Navegação por Abas */}
          <div role="tablist" aria-label="Modos do Estúdio do Professor" className="flex items-center overflow-x-auto no-scrollbar bg-slate-900/90 p-1 rounded-2xl border border-white/15 gap-0.5">
            {[
              { id: 'criar' as const, label: '📺 Criar Arena' },
              { id: 'importar' as const, label: '📚 Simulados' },
              { id: 'ia' as const, label: '🤖 Gerar com IA' },
            ].map(t => {
              const active = tab === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    playSfx.click()
                    setTab(t.id)
                  }}
                  className={`relative flex-none px-3 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-black cursor-pointer transition-all whitespace-nowrap ${
                    active ? 'bg-violet-600 text-white shadow-md' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {t.label}
                  {active && <span aria-hidden="true" className="absolute inset-x-3 bottom-0.5 border-b-2 border-cyan-300 rounded-full" />}
                </button>
              )
            })}
          </div>
        </div>
      </header>

      {/* Salas Ativas criadas pelo professor (permite Retomar Telão ou Cancelar Sala) */}
      {myActiveRooms.length > 0 && (
        <div className="play-card rounded-2xl p-4 border border-violet-400/35 bg-violet-500/[0.07] space-y-2.5">
          <div className="text-xs font-black uppercase tracking-wider text-violet-200 flex items-center gap-2">
            <Tv size={14} className="text-violet-300" /> Salas Abertas / Em Andamento ({myActiveRooms.length})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {myActiveRooms.map(r => (
              <div
                key={r.id}
                className="play-subcard rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 border border-white/12"
              >
                <div className="min-w-0">
                  <div className="text-xs font-black text-white truncate">
                    {r.title || `Arena ${r.theme}`}
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    {r.code ? `PIN ${r.code} • ` : ''}
                    {r.playerCount || 0} participante(s) •{' '}
                    {r.status === 'waiting' ? 'Aguardando alunos' : 'Ao vivo em andamento'}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => router.push(`/impacto-play/arena/${r.id}`)}
                    className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-black cursor-pointer"
                  >
                    Abrir Telão
                  </button>
                  {confirmCancelId === r.id ? (
                    <>
                      <button
                        type="button"
                        disabled={cancellingRoomId === r.id}
                        onClick={() => handleCancelActiveRoom(r.id)}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                      >
                        {cancellingRoomId === r.id ? '...' : 'Confirmar?'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(null)}
                        className="px-2 py-1.5 rounded-lg bg-white/10 text-slate-300 text-[11px] font-bold cursor-pointer"
                      >
                        Não
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmCancelId(r.id)}
                      className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Ban size={12} /> Cancelar Sala
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ABA 1: CRIAR ARENA (AUTOMÁTICA, QUESTÕES MANUAIS OU SELEÇÃO) */}
      {tab === 'criar' && (
        <div className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-5 sm:space-y-6 max-w-5xl">
          {/* Seletor de Origem das Questões */}
          <div className="space-y-2">
            <span className="text-xs font-black uppercase tracking-wider text-slate-200 block">
              1. Como deseja montar as questões desta sala?
            </span>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 sm:gap-3">
              <button
                type="button"
                aria-pressed={questionSource === 'auto'}
                onClick={() => setQuestionSource('auto')}
                className={`p-3.5 sm:p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  questionSource === 'auto'
                    ? 'bg-violet-600/25 border-violet-400 shadow-[0_0_24px_rgba(139,92,246,0.2)]'
                    : 'play-subcard border-white/12 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-white flex items-center gap-2">
                    <Wand2 size={16} className="text-violet-300" /> Banco &amp; IA Automático
                  </span>
                  {questionSource === 'auto' && <CheckCircle2 size={16} className="text-violet-300" />}
                </div>
                <p className="text-xs text-slate-300 mt-1">
                  Escolha um tema ou assunto livre e a sala gera as questões automaticamente.
                </p>
              </button>

              <button
                type="button"
                aria-pressed={questionSource === 'manual'}
                onClick={() => setQuestionSource('manual')}
                className={`p-3.5 sm:p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  questionSource === 'manual'
                    ? 'bg-emerald-600/20 border-emerald-400 shadow-[0_0_24px_rgba(16,185,129,0.2)]'
                    : 'play-subcard border-emerald-400/25 hover:border-emerald-400/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-white flex items-center gap-2">
                    <PenLine size={16} className="text-emerald-300" /> Questões Manuais
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 text-[10px] font-black">
                    {manualQuestions.length}
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-1">
                  Escreva suas próprias perguntas e alternativas na hora (ou puxe do seu banco manual).
                </p>
              </button>

              <button
                type="button"
                aria-pressed={questionSource === 'deck'}
                onClick={() => {
                  if (selectedDeck.length === 0) {
                    setTab('importar')
                    toast.info('Selecione as questões desejadas em Simulados ou IA.')
                  } else {
                    setQuestionSource('deck')
                  }
                }}
                className={`p-3.5 sm:p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  questionSource === 'deck'
                    ? 'bg-cyan-600/20 border-cyan-400 shadow-[0_0_24px_rgba(34,211,238,0.2)]'
                    : 'play-subcard border-white/12 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-white flex items-center gap-2">
                    <BookOpen size={16} className="text-cyan-300" /> De Simulados / IA
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200 text-[10px] font-black">
                    {selectedDeck.length} sel.
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-1">
                  {selectedDeck.length > 0
                    ? `${selectedDeck.length} questão(ões) prontas na fila desta Arena.`
                    : 'Escolha questões específicas na aba Simulados ou IA.'}
                </p>
              </button>
            </div>
          </div>

          {/* Configurações Gerais da Arena */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
            <div className="sm:col-span-2 lg:col-span-5">
              <label htmlFor="arena-title" className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block mb-1.5">
                Título da Arena
              </label>
              <input
                id="arena-title"
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder={
                  questionSource === 'manual'
                    ? 'Ex: Revisão da Turma - Quiz Relâmpago'
                    : 'Ex: Revisão de Ciências - Sistema Solar'
                }
                className="w-full h-11 rounded-xl px-3.5 text-sm text-white"
              />
            </div>

            <div className="lg:col-span-3">
              <label htmlFor="arena-turma" className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block mb-1.5">
                Turma (opcional)
              </label>
              <PlaySelect
                id="arena-turma"
                value={selectedTurma}
                onValueChange={val => {
                  setSelectedTurma(val)
                  if (!userEditedAutoBalanceRef.current) {
                    setAutoBalance(!val)
                  }
                }}
                options={turmaSelectOptions}
              />
            </div>

            <PlaySegmentedControl
              className="lg:col-span-4"
              label="Tempo / Questão"
              name="arena-tempo"
              value={timePerQuestion}
              onChange={val => {
                userEditedTimeRef.current = true
                setTimePerQuestion(val)
              }}
              options={ARENA_TIMER_PILLS}
            />
          </div>

          {/* Configurações Automáticas (quando Banco & IA Automático) */}
          {questionSource === 'auto' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="arena-tema" className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block mb-1.5">
                    Tema / Fonte <span className="text-rose-300">*</span>
                  </label>
                  <PlaySelect
                    id="arena-tema"
                    value={theme}
                    placeholder="Selecione um tema..."
                    invalid={themeInvalid && !theme}
                    onValueChange={val => {
                      setTheme(val as PlayTheme)
                      setThemeInvalid(false)
                    }}
                    options={THEME_SELECT_OPTIONS}
                  />
                  {themeInvalid && !theme && (
                    <p className="mt-1 text-[11px] font-bold text-rose-300">
                      ⚠️ Selecione um tema obrigatório.
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="arena-topic" className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block mb-1.5">
                    Assunto Específico com IA (opcional)
                  </label>
                  <input
                    id="arena-topic"
                    type="text"
                    value={customTopic}
                    onChange={e => setCustomTopic(e.target.value)}
                    placeholder="Ex: Frações, Revolução Industrial..."
                    className="w-full h-11 rounded-xl px-3.5 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <PlaySegmentedControl
                  label="Dificuldade"
                  name="arena-diff"
                  value={difficulty}
                  onChange={setDifficulty}
                  options={DIFFICULTY_PILLS}
                />

                <PlaySegmentedControl
                  label="Questões na Arena"
                  name="arena-qtd"
                  value={questionCount}
                  onChange={val => {
                    userEditedQuestionCountRef.current = true
                    setQuestionCount(val)
                  }}
                  options={ARENA_COUNT_PILLS}
                />
              </div>

              <div className="rounded-2xl bg-slate-900/65 border border-white/12 px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Sparkles
                    size={16}
                    className={autoBalance ? 'text-cyan-300 shrink-0' : 'text-slate-400 shrink-0'}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div id="prof-balance-label" className="text-xs sm:text-sm font-bold text-white leading-tight">
                      Equilibrar pela turma (IA)
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {autoBalance
                        ? 'Adapta à menor série e perfil dos alunos que entrarem na sala'
                        : selectedTurma
                          ? 'Mantém exclusivamente o nível da turma selecionada'
                          : 'Mantém nível padrão fixo (6º Ano) sem adaptar aos alunos'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoBalance}
                  aria-labelledby="prof-balance-label"
                  onClick={() => {
                    playSfx.click()
                    userEditedAutoBalanceRef.current = true
                    setAutoBalance(v => !v)
                  }}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                    autoBalance ? 'bg-cyan-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      autoBalance ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          )}

          {/* Construtor Inline de Questões Manuais */}
          {questionSource === 'manual' && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <label htmlFor="manual-theme" className="text-xs font-bold text-slate-300 shrink-0">
                    Categoria ao salvar:
                  </label>
                  <PlaySelect
                    id="manual-theme"
                    size="sm"
                    className="w-56"
                    value={theme}
                    placeholder="Selecione um tema..."
                    invalid={themeInvalid && !theme}
                    onValueChange={val => {
                      const nextT = val as PlayTheme
                      setTheme(nextT)
                      setThemeInvalid(false)
                      setManualQuestions(prev => prev.map(mq => ({ ...mq, theme: nextT })))
                    }}
                    options={THEME_SELECT_OPTIONS}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setManualQuestions([createBlankManualQuestion('four', theme || 'simulados', difficulty)])
                    setShowManualValidation(false)
                    try {
                      localStorage.removeItem(MANUAL_DRAFT_STORAGE_KEY)
                    } catch {}
                  }}
                  className="text-xs font-bold text-slate-400 hover:text-rose-300 cursor-pointer"
                >
                  Limpar rascunho
                </button>
              </div>

              <ManualQuestionBuilder
                questions={manualQuestions}
                onChange={setManualQuestions}
                saveToBank={saveManualToBank}
                onSaveToBankChange={setSaveManualToBank}
                defaultTheme={theme || 'simulados'}
                defaultDifficulty={difficulty}
                showValidationErrors={showManualValidation}
                onBankUpdated={() => void loadMeta(simFilters, 0, false)}
              />
            </div>
          )}

          {/* Baralho Selecionado (Simulados ou IA) */}
          {questionSource === 'deck' && (
            <div className="play-subcard rounded-2xl p-4 space-y-3 border border-cyan-400/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-white">
                    📚 Fila da Arena ({selectedDeck.length} questão{selectedDeck.length === 1 ? '' : 'ões'})
                  </h3>
                  <p className="text-xs text-slate-300">
                    Ordem exata em que aparecerão no telão e nos celulares dos alunos.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href="/impacto-play/banco"
                    onClick={() => playSfx.click()}
                    className="px-3 py-1.5 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/35 text-xs font-bold text-violet-200 inline-flex items-center gap-1"
                  >
                    <Library size={12} /> + Puxar do Banco
                  </Link>
                  <button
                    type="button"
                    onClick={() => setTab('importar')}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/35 text-xs font-bold text-cyan-200 cursor-pointer"
                  >
                    + Escolher de Simulados
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDeck([])}
                    className="px-3 py-1.5 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-bold text-slate-300 cursor-pointer"
                  >
                    Limpar fila
                  </button>
                </div>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {selectedDeck.map((dq, i) => (
                  <div key={dq.id} className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-900/80 border border-white/10">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <span className="text-[10px] font-black uppercase text-cyan-300">
                        Questão {i + 1} {dq.disciplina ? `• ${dq.disciplina}` : ''} • {dq.options.length} alt.
                      </span>
                      <QuestionStemWithImages
                        questionText={dq.questionText}
                        questionImages={dq.questionImages}
                        variant="compact"
                        textClassName="text-xs text-white font-semibold line-clamp-2"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedDeck(prev => prev.filter(x => x.id !== dq.id))}
                      aria-label={`Remover questão ${i + 1}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Controle de Poderes na Partida */}
          <PowerConfigSelector
            powersEnabled={powersEnabled}
            allowedPowers={allowedPowers}
            availablePowers={availableClassroomPowers}
            maxPowersPerMatch={maxPowersPerMatch}
            powerCosts={powerCosts}
            powerEffects={powerEffects}
            onChange={next => {
              setPowersEnabled(next.powersEnabled)
              setAllowedPowers(next.allowedPowers)
            }}
          />

          <button
            type="button"
            disabled={creatingRoom}
            onClick={handleLaunchClassroom}
            className={`w-full py-4 rounded-2xl font-black text-base flex items-center justify-center gap-2 shadow-xl cursor-pointer disabled:opacity-60 transition-all ${
              questionSource === 'manual'
                ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 text-slate-950'
                : 'bg-gradient-to-r from-violet-600 via-purple-600 to-pink-600 text-white'
            }`}
          >
            {creatingRoom ? (
              <>
                <Loader2 className="animate-spin" size={18} /> Preparando Arena e Gerando PIN...
              </>
            ) : questionSource === 'manual' ? (
              <>
                <PenLine size={18} /> ABRIR TELÃO COM {manualQuestions.length} QUESTÃO(ÕES) MANUAIS (QR CODE E PIN)
              </>
            ) : questionSource === 'deck' ? (
              <>
                <Play size={18} /> ABRIR TELÃO COM {selectedDeck.length} QUESTÃO(ÕES) SELECIONADAS (QR CODE E PIN)
              </>
            ) : (
              <>
                <Play size={18} /> ABRIR TELÃO COM QR CODE E PIN
              </>
            )}
          </button>
        </div>
      )}

      {/* ABA 2: IMPORTAR DE SIMULADOS & PROVAS */}
      {tab === 'importar' && (
        <SimuladosImportPanel
          disciplinas={disciplinas}
          documents={documents}
          seriesList={seriesList}
          simuladosPreview={simuladosPreview}
          loading={loadingMeta}
          hasMore={hasMoreSim}
          filters={simFilters}
          onChangeFilters={patch => setSimFilters(prev => ({ ...prev, ...patch }))}
          onLoadMore={() => void loadMeta(simFilters, nextOffsetSim, true)}
          onImportedToBank={() => void loadMeta(simFilters, 0, false)}
          onSendToArena={(deck, suggestedTitle) => {
            setSelectedDeck(prev => {
              const seen = new Set(prev.map(x => x.id))
              return [...prev, ...deck.filter(d => !seen.has(d.id))].slice(0, 30)
            })
            if (suggestedTitle && !title.trim()) setTitle(suggestedTitle)
            setQuestionSource('deck')
            setTab('criar')
          }}
        />
      )}

      {/* ABA 3: GERAR COM IA */}
      {tab === 'ia' && (
        <div className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4 sm:space-y-5 max-w-4xl">
          <div className="flex items-center gap-3">
            <Sparkles className="text-amber-400" />
            <div>
              <h2 className="text-lg font-black text-white">Gerador BNCC com Gemini IA</h2>
              <p className="text-xs text-slate-300">
                Gera questões inéditas com dicas e explicações e alimenta automaticamente o banco do Impacto Play.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
            <div className="sm:col-span-2 lg:col-span-5">
              <label htmlFor="ai-tab-topic" className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block mb-1.5">
                Assunto / Conteúdo
              </label>
              <input
                id="ai-tab-topic"
                type="text"
                value={aiTopic}
                onChange={e => setAiTopic(e.target.value)}
                placeholder="Ex: Fotossíntese"
                className="w-full h-11 rounded-xl px-3.5 text-sm text-white"
              />
            </div>

            <div className="lg:col-span-4">
              <label htmlFor="ai-tab-theme" className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block mb-1.5">
                Tema no Banco <span className="text-rose-300">*</span>
              </label>
              <PlaySelect
                id="ai-tab-theme"
                value={theme}
                placeholder="Selecione um tema..."
                invalid={themeInvalid && !theme}
                onValueChange={val => {
                  setTheme(val as PlayTheme)
                  setThemeInvalid(false)
                }}
                options={THEME_SELECT_OPTIONS}
              />
              {themeInvalid && !theme && (
                <p className="mt-1 text-[11px] font-bold text-rose-300">
                  ⚠️ Selecione um tema obrigatório.
                </p>
              )}
            </div>

            <div className="lg:col-span-3">
              <label htmlFor="ai-tab-grade" className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block mb-1.5">
                Série / Ano
              </label>
              <input
                id="ai-tab-grade"
                type="text"
                value={aiGrade}
                onChange={e => setAiGrade(e.target.value)}
                placeholder="Ex: 7º Ano"
                className="w-full h-11 rounded-xl px-3.5 text-sm text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <PlaySegmentedControl
              className="md:col-span-5"
              label="Dificuldade"
              name="ai-tab-diff"
              value={difficulty}
              onChange={setDifficulty}
              options={DIFFICULTY_PILLS}
            />

            <PlaySegmentedControl
              className="md:col-span-4"
              label="Questões"
              name="ai-tab-count"
              value={aiCount}
              onChange={setAiCount}
              options={AI_COUNT_PILLS}
            />

            <div className="md:col-span-3">
              <button
                type="button"
                disabled={generatingAi}
                onClick={handleGenerateAi}
                className="w-full h-11 px-5 rounded-xl bg-gradient-to-r from-amber-500 to-pink-500 text-white font-black text-sm cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5 shadow-lg"
              >
                {generatingAi ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                {generatingAi ? 'Gerando...' : 'Gerar e Salvar'}
              </button>
            </div>
          </div>

          {generatedSavedIds.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSendAiToArena}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 text-white font-black text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                <Play size={14} /> Usar estas {generatedSavedIds.length} em uma Arena
              </button>
            </div>
          )}

          {generatedQuestions.length > 0 && (
            <div className="space-y-3 pt-2">
              {generatedQuestions.map((gq, idx) => (
                <div key={idx} className="play-subcard rounded-2xl p-4 space-y-2">
                  <div className="text-sm font-bold text-white leading-snug">
                    {idx + 1}. {gq.questionText}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                    {(gq.options || []).map((o: any) => (
                      <div
                        key={o.id}
                        className={`px-3 py-1.5 rounded-lg border ${
                          o.isCorrect
                            ? 'bg-emerald-500/20 border-emerald-400/35 text-emerald-200 font-bold'
                            : 'bg-slate-900/80 border-white/10 text-slate-200'
                        }`}
                      >
                        {o.isCorrect && <CheckCircle2 size={12} className="inline mr-1" />}
                        {o.text}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function TeacherArenaStudioPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[60vh]">
          <Loader2 className="animate-spin text-violet-400" size={36} />
        </div>
      }
    >
      <TeacherArenaStudioInner />
    </Suspense>
  )
}

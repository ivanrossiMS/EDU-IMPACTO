'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  HelpCircle,
  Loader2,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { validateManualQuestionInput } from '@/lib/impacto-play/manualQuestions'
import { QuestionStemWithImages } from '@/components/impacto-play/QuestionMediaContent'
import { PlaySelect } from '@/components/impacto-play/PlayFormControls'
import { PLAY_THEMES, type PlayDifficulty, type PlayTheme } from '@/lib/impacto-play/types'

export interface DraftManualOption {
  id: string
  text: string
  imageUrl?: string
  isCorrect: boolean
}

export interface DraftManualQuestion {
  localId: string
  questionText: string
  questionImages?: string[]
  options: DraftManualOption[]
  hint: string
  explanation: string
  difficulty: PlayDifficulty
  theme: PlayTheme
  disciplinaNome: string
  expandedExtras?: boolean
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const
const OPTION_IDS = ['a', 'b', 'c', 'd', 'e'] as const
const OPTION_SHAPES = ['▲', '◆', '●', '■', '★'] as const
const OPTION_BADGE_CLS = [
  'bg-rose-500/25 border-rose-400/50 text-rose-100',
  'bg-blue-500/25 border-blue-400/50 text-blue-100',
  'bg-amber-500/25 border-amber-400/50 text-amber-100',
  'bg-emerald-500/25 border-emerald-400/50 text-emerald-100',
  'bg-violet-500/25 border-violet-400/50 text-violet-100',
]

export function createBlankManualQuestion(
  variant: 'four' | 'five' | 'tf' = 'four',
  theme: PlayTheme = 'simulados',
  difficulty: PlayDifficulty = 'medium'
): DraftManualQuestion {
  const localId = `mq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  if (variant === 'tf') {
    return {
      localId,
      questionText: '',
      options: [
        { id: 'a', text: 'Verdadeiro', isCorrect: true },
        { id: 'b', text: 'Falso', isCorrect: false },
      ],
      hint: '',
      explanation: '',
      difficulty,
      theme,
      disciplinaNome: 'Manual do Professor',
      expandedExtras: false,
    }
  }
  const count = variant === 'five' ? 5 : 4
  return {
    localId,
    questionText: '',
    options: Array.from({ length: count }, (_, i) => ({
      id: OPTION_IDS[i],
      text: '',
      isCorrect: i === 0,
    })),
    hint: '',
    explanation: '',
    difficulty,
    theme,
    disciplinaNome: 'Manual do Professor',
    expandedExtras: false,
  }
}

interface ManualQuestionBuilderProps {
  questions: DraftManualQuestion[]
  onChange: React.Dispatch<React.SetStateAction<DraftManualQuestion[]>>
  saveToBank: boolean
  onSaveToBankChange: (v: boolean) => void
  defaultTheme: PlayTheme
  defaultDifficulty: PlayDifficulty
  showValidationErrors: boolean
  onBankUpdated?: () => void
}

export function ManualQuestionBuilder({
  questions,
  onChange,
  saveToBank,
  onSaveToBankChange,
  defaultTheme,
  defaultDifficulty,
  showValidationErrors,
  onBankUpdated,
}: ManualQuestionBuilderProps) {
  const headingId = useId()
  const bankDialogRef = useRef<HTMLDialogElement | null>(null)
  const [touchedIds, setTouchedIds] = useState<Set<string>>(new Set())
  const [savingBank, setSavingBank] = useState(false)

  // Modal de questões manuais já salvas no banco
  const [bankOpen, setBankOpen] = useState(false)
  const [bankLoading, setBankLoading] = useState(false)
  const [bankItems, setBankItems] = useState<any[]>([])
  const [bankSearch, setBankSearch] = useState('')
  const [pickedBankIds, setPickedBankIds] = useState<string[]>([])

  const markTouched = (localId: string) => {
    setTouchedIds(prev => {
      if (prev.has(localId)) return prev
      const next = new Set(prev)
      next.add(localId)
      return next
    })
  }

  const updateQuestion = (localId: string, patch: Partial<DraftManualQuestion>) => {
    onChange(prev => prev.map(q => (q.localId === localId ? { ...q, ...patch } : q)))
  }

  const updateOptionText = (localId: string, optIdx: number, text: string) => {
    onChange(prev =>
      prev.map(q => {
        if (q.localId !== localId) return q
        const nextOpts = q.options.map((o, i) => (i === optIdx ? { ...o, text } : o))
        return { ...q, options: nextOpts }
      })
    )
  }

  const setCorrectOption = (localId: string, optIdx: number) => {
    onChange(prev =>
      prev.map(q => {
        if (q.localId !== localId) return q
        const nextOpts = q.options.map((o, i) => ({ ...o, isCorrect: i === optIdx }))
        return { ...q, options: nextOpts }
      })
    )
  }

  const addOptionToQuestion = (localId: string) => {
    onChange(prev =>
      prev.map(q => {
        if (q.localId !== localId || q.options.length >= 5) return q
        const nextIdx = q.options.length
        return {
          ...q,
          options: [...q.options, { id: OPTION_IDS[nextIdx], text: '', isCorrect: false }],
        }
      })
    )
  }

  const removeOptionFromQuestion = (localId: string, optIdx: number) => {
    onChange(prev =>
      prev.map(q => {
        if (q.localId !== localId || q.options.length <= 2) return q
        const filtered = q.options.filter((_, i) => i !== optIdx).map((o, i) => ({ ...o, id: OPTION_IDS[i] }))
        if (!filtered.some(o => o.isCorrect) && filtered.length > 0) {
          filtered[0] = { ...filtered[0], isCorrect: true }
        }
        return { ...q, options: filtered }
      })
    )
  }

  const applyTrueFalse = (localId: string) => {
    updateQuestion(localId, {
      options: [
        { id: 'a', text: 'Verdadeiro', isCorrect: true },
        { id: 'b', text: 'Falso', isCorrect: false },
      ],
    })
  }

  const addQuestion = (variant: 'four' | 'five' | 'tf' = 'four') => {
    if (questions.length >= 30) {
      toast.error('Limite máximo de 30 questões por arena.')
      return
    }
    onChange(prev => [...prev, createBlankManualQuestion(variant, defaultTheme, defaultDifficulty)])
  }

  const duplicateQuestion = (q: DraftManualQuestion, idx: number) => {
    if (questions.length >= 30) {
      toast.error('Limite máximo de 30 questões por arena.')
      return
    }
    const copy: DraftManualQuestion = {
      ...q,
      localId: `mq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      options: q.options.map(o => ({ ...o })),
    }
    onChange(prev => [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)])
  }

  const moveQuestion = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= questions.length) return
    onChange(prev => {
      const next = [...prev]
      ;[next[idx], next[target]] = [next[target], next[idx]]
      return next
    })
  }

  const removeQuestion = (localId: string) => {
    if (questions.length <= 1) {
      toast.info('Mantenha pelo menos 1 questão ou use "Limpar Rascunho".')
      return
    }
    onChange(prev => prev.filter(q => q.localId !== localId))
  }

  const handleSaveAllToBank = async () => {
    setSavingBank(true)
    try {
      const res = await apiFetch('/api/impacto-play/questions/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questions: questions.map(q => ({
            questionText: q.questionText,
            questionImages: q.questionImages || [],
            options: q.options,
            hint: q.hint,
            explanation: q.explanation,
            difficulty: q.difficulty,
            theme: q.theme,
            disciplinaNome: q.disciplinaNome,
          })),
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao salvar no banco')
      toast.success(`${json.savedCount} questão(ões) manual(is) salva(s) no banco!`)
      onBankUpdated?.()
    } catch (err: any) {
      toast.error(err?.message || 'Revise os campos antes de salvar no banco.')
    } finally {
      setSavingBank(false)
    }
  }

  const loadSavedManualBank = async (searchText = bankSearch) => {
    setBankLoading(true)
    try {
      const qs = searchText ? `?search=${encodeURIComponent(searchText)}` : ''
      const res = await apiFetch(`/api/impacto-play/questions/manual${qs}`, { cache: 'no-store' })
      if (res.ok) {
        const json = await res.json()
        setBankItems(json.questions || [])
      }
    } finally {
      setBankLoading(false)
    }
  }

  const openBankDialog = () => {
    setPickedBankIds([])
    setBankOpen(true)
    void loadSavedManualBank('')
  }

  useEffect(() => {
    const dlg = bankDialogRef.current
    if (!dlg) return
    if (bankOpen && !dlg.open) {
      dlg.showModal()
    } else if (!bankOpen && dlg.open) {
      dlg.close()
    }
  }, [bankOpen])

  const handleImportPickedFromBank = () => {
    const chosen = bankItems.filter(it => pickedBankIds.includes(it.id))
    if (chosen.length === 0) return
    const converted: DraftManualQuestion[] = chosen.map(it => ({
      localId: `mq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      questionText: String(it.question_text || ''),
      questionImages: Array.isArray(it.questionImages) ? it.questionImages : [],
      options: (Array.isArray(it.options) ? it.options : []).slice(0, 5).map((o: any, i: number) => ({
        id: OPTION_IDS[i],
        text: String(o.text || ''),
        ...(o.imageUrl ? { imageUrl: String(o.imageUrl) } : {}),
        isCorrect: Boolean(o.isCorrect),
      })),
      hint: String(it.hint || ''),
      explanation: String(it.explanation || ''),
      difficulty: (it.difficulty || 'medium') as PlayDifficulty,
      theme: (it.theme || defaultTheme) as PlayTheme,
      disciplinaNome: String(it.disciplina_nome || 'Manual do Professor'),
      expandedExtras: Boolean(it.hint || it.explanation),
    }))

    onChange(prev => {
      // Remove se só houver uma questão em branco vazia
      const nonEmpty = prev.filter(q => q.questionText.trim().length > 0 || q.options.some(o => o.text.trim().length > 0))
      const merged = [...nonEmpty, ...converted].slice(0, 30)
      return merged.length > 0 ? merged : prev
    })
    toast.success(`${converted.length} questão(ões) adicionada(s) à sala!`)
    setBankOpen(false)
  }

  const handleDeleteBankItem = async (id: string) => {
    const res = await apiFetch(`/api/impacto-play/questions/manual?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (res.ok) {
      setBankItems(prev => prev.filter(x => x.id !== id))
      setPickedBankIds(prev => prev.filter(x => x !== id))
      onBankUpdated?.()
      toast.success('Questão removida do banco manual.')
    }
  }

  const validCount = questions.filter((q, i) => validateManualQuestionInput(q, i + 1).ok).length

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      {/* Toolbar Superior do Construtor Manual */}
      <div className="play-subcard rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 border border-emerald-400/25 bg-emerald-500/[0.06]">
        <div>
          <h3 id={headingId} className="text-sm font-black text-white flex items-center gap-2">
            ✍️ Construtor de Questões Manuais
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/35 text-[11px] font-black text-emerald-200">
              {validCount}/{questions.length} pronta{questions.length === 1 ? '' : 's'}
            </span>
          </h3>
          <p className="text-xs text-slate-300 mt-0.5">
            Escreva de 1 a 30 perguntas com 2 a 5 alternativas. Tudo fica salvo automaticamente como rascunho.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openBankDialog}
            className="px-3.5 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-white/15 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Database size={14} className="text-cyan-300" /> Puxar Salvas ({bankItems.length > 0 ? bankItems.length : 'Banco'})
          </button>

          <button
            type="button"
            disabled={savingBank}
            onClick={handleSaveAllToBank}
            className="px-3.5 py-2 rounded-xl bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-400/35 text-xs font-black text-cyan-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
          >
            {savingBank ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Salvar no Banco
          </button>
        </div>
      </div>

      {/* Lista de Questões Manuais */}
      <div className="space-y-4">
        {questions.map((q, qIdx) => {
          const check = validateManualQuestionInput(q, qIdx + 1)
          const showErr = !check.ok && (showValidationErrors || touchedIds.has(q.localId))
          const qInputId = `mq-text-${q.localId}`

          return (
            <div
              key={q.localId}
              className={`rounded-2xl p-4 sm:p-5 border transition-colors space-y-4 ${
                showErr
                  ? 'bg-rose-950/20 border-rose-400/50'
                  : check.ok
                    ? 'play-subcard border-emerald-400/30'
                    : 'play-subcard border-white/15'
              }`}
            >
              {/* Cabeçalho do Card da Questão */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded-xl bg-violet-500/25 border border-violet-400/40 text-xs font-black text-violet-100">
                    Questão {qIdx + 1}
                  </span>
                  {check.ok && (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/35 text-[11px] font-black text-emerald-200 inline-flex items-center gap-1">
                      <Check size={11} /> Pronta
                    </span>
                  )}
                  <PlaySelect
                    ariaLabel={`Dificuldade da questão ${qIdx + 1}`}
                    size="xs"
                    className="w-28"
                    value={q.difficulty}
                    onValueChange={val => updateQuestion(q.localId, { difficulty: val as PlayDifficulty })}
                    options={[
                      { value: 'easy', label: 'Fácil', color: '#34d399' },
                      { value: 'medium', label: 'Médio', color: '#fbbf24' },
                      { value: 'hard', label: 'Difícil', color: '#fb7185' },
                    ]}
                  />
                  <button
                    type="button"
                    onClick={() => applyTrueFalse(q.localId)}
                    title="Converter rapidamente em Verdadeiro ou Falso"
                    className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 text-[11px] font-bold text-slate-200 cursor-pointer"
                  >
                    V / F rápido
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={qIdx === 0}
                    onClick={() => moveQuestion(qIdx, -1)}
                    aria-label={`Mover questão ${qIdx + 1} para cima`}
                    className="p-2 rounded-lg bg-white/5 hover:bg-white/12 text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    disabled={qIdx === questions.length - 1}
                    onClick={() => moveQuestion(qIdx, 1)}
                    aria-label={`Mover questão ${qIdx + 1} para baixo`}
                    className="p-2 rounded-lg bg-white/5 hover:bg-white/12 text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateQuestion(q, qIdx)}
                    aria-label={`Duplicar questão ${qIdx + 1}`}
                    className="p-2 rounded-lg bg-white/5 hover:bg-white/12 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeQuestion(q.localId)}
                    aria-label={`Remover questão ${qIdx + 1}`}
                    className="p-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 hover:text-rose-200 cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              {/* Enunciado */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor={qInputId} className="text-xs font-black uppercase tracking-wider text-slate-200">
                    Enunciado da Pergunta *
                  </label>
                  <span className="text-[11px] text-slate-400 tabular-nums">{q.questionText.length}/1400</span>
                </div>
                <textarea
                  id={qInputId}
                  rows={2}
                  value={q.questionText}
                  aria-invalid={showErr && q.questionText.trim().length < 5 ? 'true' : undefined}
                  onBlur={() => markTouched(q.localId)}
                  onChange={e => updateQuestion(q.localId, { questionText: e.target.value })}
                  placeholder="Ex: Qual estrutura celular realiza a fotossíntese nas plantas?"
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm text-white resize-y"
                />
                {Array.isArray(q.questionImages) && q.questionImages.length > 0 && (
                  <div className="mt-2">
                    <QuestionStemWithImages
                      questionText=""
                      questionImages={q.questionImages}
                      variant="compact"
                    />
                  </div>
                )}
              </div>

              {/* Alternativas (2 a 5 opções) */}
              <fieldset className="space-y-2">
                <legend className="text-xs font-black uppercase tracking-wider text-slate-200 mb-1.5 flex items-center justify-between w-full">
                  <span>Alternativas ({q.options.length} de até 5) — clique para marcar a correta ✓</span>
                </legend>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {q.options.map((opt, optIdx) => {
                    const optInputId = `mq-${q.localId}-opt-${optIdx}`
                    return (
                      <div
                        key={opt.id}
                        className={`flex items-center gap-2 rounded-xl p-2 border transition-all ${
                          opt.isCorrect
                            ? 'bg-emerald-500/15 border-emerald-400/60 shadow-[0_0_20px_rgba(16,185,129,0.12)]'
                            : 'bg-slate-900/75 border-white/15'
                        }`}
                      >
                        <button
                          type="button"
                          aria-pressed={opt.isCorrect}
                          onClick={() => setCorrectOption(q.localId, optIdx)}
                          title={opt.isCorrect ? 'Alternativa correta selecionada' : 'Marcar esta como correta'}
                          className={`shrink-0 px-2.5 py-2 rounded-lg border text-xs font-black inline-flex items-center gap-1 cursor-pointer transition-all ${
                            opt.isCorrect
                              ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow-sm'
                              : `${OPTION_BADGE_CLS[optIdx % 5]} opacity-85 hover:opacity-100`
                          }`}
                        >
                          <span>{OPTION_SHAPES[optIdx % 5]}</span>
                          <span>{OPTION_LETTERS[optIdx]}</span>
                          {opt.isCorrect && <Check size={12} />}
                        </button>

                        <label htmlFor={optInputId} className="sr-only">
                          Alternativa {OPTION_LETTERS[optIdx]} da questão {qIdx + 1}
                        </label>
                        <input
                          id={optInputId}
                          type="text"
                          value={opt.text}
                          onBlur={() => markTouched(q.localId)}
                          onChange={e => updateOptionText(q.localId, optIdx, e.target.value)}
                          placeholder={`Alternativa ${OPTION_LETTERS[optIdx]}${opt.isCorrect ? ' (Correta)' : ''}`}
                          className="play-input-bare flex-1 min-w-0 px-1.5 py-1.5 text-xs sm:text-sm text-white focus:outline-none"
                        />

                        {q.options.length > 2 && (
                          <button
                            type="button"
                            onClick={() => removeOptionFromQuestion(q.localId, optIdx)}
                            aria-label={`Remover alternativa ${OPTION_LETTERS[optIdx]}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer shrink-0"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>

                {q.options.length < 5 && (
                  <button
                    type="button"
                    onClick={() => addOptionToQuestion(q.localId)}
                    className="text-xs font-bold text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 pt-1 cursor-pointer"
                  >
                    <Plus size={13} /> Adicionar alternativa {OPTION_LETTERS[q.options.length]}
                  </button>
                )}
              </fieldset>

              {/* Extras colapsáveis: Dica + Explicação + Disciplina */}
              <div className="pt-1">
                <button
                  type="button"
                  aria-expanded={Boolean(q.expandedExtras)}
                  onClick={() => updateQuestion(q.localId, { expandedExtras: !q.expandedExtras })}
                  className="text-xs font-bold text-slate-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <HelpCircle size={13} className="text-amber-300" />
                  Dica (poder 💡) e Explicação no telão (opcional)
                  {q.expandedExtras ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>

                {q.expandedExtras && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3 pt-3 border-t border-white/10">
                    <div>
                      <label htmlFor={`mq-hint-${q.localId}`} className="text-[11px] font-bold text-amber-200 block mb-1">
                        💡 Dica para o poder Dica IA
                      </label>
                      <input
                        id={`mq-hint-${q.localId}`}
                        type="text"
                        value={q.hint}
                        onChange={e => updateQuestion(q.localId, { hint: e.target.value })}
                        placeholder="Ex: Essa organela possui clorofila."
                        className="w-full rounded-xl px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor={`mq-exp-${q.localId}`} className="text-[11px] font-bold text-emerald-200 block mb-1">
                        🎓 Explicação exibida após revelar resposta
                      </label>
                      <input
                        id={`mq-exp-${q.localId}`}
                        type="text"
                        value={q.explanation}
                        onChange={e => updateQuestion(q.localId, { explanation: e.target.value })}
                        placeholder="Ex: Os cloroplastos convertem energia solar em glicose."
                        className="w-full rounded-xl px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              {showErr && !check.ok && (
                <p role="alert" className="text-xs font-bold text-rose-300 bg-rose-500/15 border border-rose-400/30 rounded-xl px-3 py-2">
                  ⚠️ {check.error}
                </p>
              )}
            </div>
          )
        })}
      </div>

      {/* Rodapé do Construtor: Adicionar Questões & Preferência de Banco */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => addQuestion('four')}
            className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-md cursor-pointer transition-colors"
          >
            <Plus size={15} /> Adicionar Questão (A–D)
          </button>
          <button
            type="button"
            onClick={() => addQuestion('five')}
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} /> Estilo ENEM (A–E)
          </button>
          <button
            type="button"
            onClick={() => addQuestion('tf')}
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} /> Verdadeiro / Falso
          </button>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={saveToBank}
            onChange={e => onSaveToBankChange(e.target.checked)}
            className="accent-emerald-400 w-4 h-4"
          />
          Salvar questões no banco para reutilizar
        </label>
      </div>

      {/* Modal Nativo <dialog> para Reutilizar Questões Manuais Salvas */}
      <dialog
        ref={bankDialogRef}
        onCancel={() => setBankOpen(false)}
        onClick={e => {
          if (e.target === bankDialogRef.current) setBankOpen(false)
        }}
        className="play-dialog w-full max-w-3xl"
      >
        <div className="play-card rounded-3xl p-6 space-y-4 border border-white/20 shadow-2xl">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h4 className="text-lg font-black text-white flex items-center gap-2">
                <Database size={18} className="text-cyan-300" /> Banco de Questões Manuais
              </h4>
              <p className="text-xs text-slate-300">
                Selecione questões que você ou outros professores já criaram para adicionar à sala.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBankOpen(false)}
              aria-label="Fechar janela"
              className="p-2 rounded-xl bg-white/8 hover:bg-white/15 text-slate-200 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          <search>
            <form
              onSubmit={e => {
                e.preventDefault()
                void loadSavedManualBank(bankSearch)
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={bankSearch}
                  onChange={e => setBankSearch(e.target.value)}
                  placeholder="Buscar por enunciado ou disciplina..."
                  className="w-full rounded-xl pl-9 pr-3 py-2.5 text-xs sm:text-sm text-white"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black cursor-pointer"
              >
                Buscar
              </button>
            </form>
          </search>

          {bankLoading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="animate-spin text-cyan-400" />
            </div>
          ) : bankItems.length === 0 ? (
            <p className="text-sm text-slate-300 py-10 text-center">
              Nenhuma questão manual salva encontrada ainda. Crie acima e marque &quot;Salvar no banco&quot;!
            </p>
          ) : (
            <div className="max-h-[45vh] overflow-y-auto space-y-2 pr-1">
              {bankItems.map(item => {
                const picked = pickedBankIds.includes(item.id)
                const themeLabel = PLAY_THEMES.find(t => t.id === item.theme)?.label || item.theme
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl p-3.5 border flex items-start gap-3 transition-all ${
                      picked ? 'bg-cyan-500/15 border-cyan-400/50' : 'play-subcard border-white/10'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={picked}
                      onChange={() =>
                        setPickedBankIds(prev => (prev.includes(item.id) ? prev.filter(x => x !== item.id) : [...prev, item.id]))
                      }
                      className="mt-1 accent-cyan-400 w-4 h-4 cursor-pointer"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase text-cyan-300">
                        <span>{item.disciplina_nome || themeLabel}</span>
                        <span>•</span>
                        <span>{Array.isArray(item.options) ? item.options.length : 4} alt.</span>
                      </div>
                      <p className="text-xs sm:text-sm text-white font-semibold mt-0.5">{item.question_text}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteBankItem(item.id)}
                      aria-label="Excluir questão do banco"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )
              })}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => setBankOpen(false)}
              className="px-4 py-2 rounded-xl bg-white/8 text-xs font-bold text-slate-200 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={pickedBankIds.length === 0}
              onClick={handleImportPickedFromBank}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 text-white text-xs font-black disabled:opacity-40 cursor-pointer"
            >
              Adicionar Selecionadas ({pickedBankIds.length})
            </button>
          </div>
        </div>
      </dialog>
    </section>
  )
}

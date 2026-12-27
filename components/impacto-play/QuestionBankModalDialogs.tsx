'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import { Check, Loader2, Plus, Sparkles, X } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { GRADE_YEAR_OPTIONS } from '@/lib/impacto-play/questionBankUtils'
import { QuestionStemWithImages } from '@/components/impacto-play/QuestionMediaContent'
import { PLAY_THEMES, type PlayDifficulty, type PlayTheme } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'

export interface BankQuestionItem {
  id: string
  theme: PlayTheme | string
  subtopic: string | null
  disciplina_nome: string | null
  grade_min: number
  grade_max: number
  difficulty: PlayDifficulty | string
  question_text: string
  questionImages?: string[]
  options: Array<{ id: string; text: string; imageUrl?: string; isCorrect: boolean }>
  hint: string
  explanation: string
  tags?: unknown
  bncc?: string | null
  origin: string
  usage_count: number
  is_active: boolean
  created_at: string
}

const OPTION_IDS = ['a', 'b', 'c', 'd', 'e'] as const
const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const

function attachSafariOutsideDismiss(dlg: HTMLDialogElement | null, onClose: () => void) {
  if (!dlg || typeof HTMLDialogElement === 'undefined') return undefined
  if ('closedBy' in HTMLDialogElement.prototype) return undefined

  const isOutside = (e: PointerEvent) => {
    const r = dlg.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }
  let pressedOutside = false
  const onDown = (e: PointerEvent) => {
    pressedOutside = isOutside(e)
  }
  const onUp = (e: PointerEvent) => {
    if (pressedOutside && isOutside(e)) onClose()
    pressedOutside = false
  }
  dlg.addEventListener('pointerdown', onDown)
  dlg.addEventListener('pointerup', onUp)
  return () => {
    dlg.removeEventListener('pointerdown', onDown)
    dlg.removeEventListener('pointerup', onUp)
  }
}

interface QuestionEditorDialogProps {
  open: boolean
  initialQuestion: BankQuestionItem | null
  onClose: () => void
  onSaved: () => void
}

export function QuestionEditorDialog({
  open,
  initialQuestion,
  onClose,
  onSaved,
}: QuestionEditorDialogProps) {
  const dlgRef = useRef<HTMLDialogElement | null>(null)
  const titleId = useId()
  const isEditing = Boolean(initialQuestion)

  const [questionText, setQuestionText] = useState('')
  const [questionImages, setQuestionImages] = useState<string[]>([])
  const [options, setOptions] = useState<Array<{ id: string; text: string; imageUrl?: string; isCorrect: boolean }>>([
    { id: 'a', text: '', isCorrect: true },
    { id: 'b', text: '', isCorrect: false },
    { id: 'c', text: '', isCorrect: false },
    { id: 'd', text: '', isCorrect: false },
  ])
  const [theme, setTheme] = useState<PlayTheme | ''>('')
  const [disciplinaNome, setDisciplinaNome] = useState('Manual do Professor')
  const [subtopic, setSubtopic] = useState('')
  const [bncc, setBncc] = useState('')
  const [difficulty, setDifficulty] = useState<PlayDifficulty>('medium')
  const [gradeMin, setGradeMin] = useState(6)
  const [gradeMax, setGradeMax] = useState(9)
  const [hint, setHint] = useState('')
  const [explanation, setExplanation] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    if (initialQuestion) {
      setQuestionText(initialQuestion.question_text || '')
      setQuestionImages(initialQuestion.questionImages || [])
      const loadedOpts = (initialQuestion.options || []).slice(0, 5).map((o, i) => ({
        id: OPTION_IDS[i],
        text: String(o.text || ''),
        ...(o.imageUrl ? { imageUrl: o.imageUrl } : {}),
        isCorrect: Boolean(o.isCorrect),
      }))
      if (loadedOpts.length >= 2) {
        if (!loadedOpts.some(o => o.isCorrect)) loadedOpts[0].isCorrect = true
        setOptions(loadedOpts)
      }
      setTheme((initialQuestion.theme as PlayTheme) || 'simulados')
      setDisciplinaNome(initialQuestion.disciplina_nome || 'Geral')
      setSubtopic(initialQuestion.subtopic || '')
      setBncc(initialQuestion.bncc || '')
      setDifficulty((initialQuestion.difficulty as PlayDifficulty) || 'medium')
      setGradeMin(Math.min(12, Math.max(1, initialQuestion.grade_min || 1)))
      setGradeMax(Math.min(12, Math.max(initialQuestion.grade_min || 1, initialQuestion.grade_max || 12)))
      setHint(initialQuestion.hint || '')
      setExplanation(initialQuestion.explanation || '')
      setIsActive(initialQuestion.is_active !== false)
    } else {
      setQuestionText('')
      setQuestionImages([])
      setOptions([
        { id: 'a', text: '', isCorrect: true },
        { id: 'b', text: '', isCorrect: false },
        { id: 'c', text: '', isCorrect: false },
        { id: 'd', text: '', isCorrect: false },
      ])
      setTheme('')
      setDisciplinaNome('Manual do Professor')
      setSubtopic('')
      setBncc('')
      setDifficulty('medium')
      setGradeMin(6)
      setGradeMax(9)
      setHint('')
      setExplanation('')
      setIsActive(true)
    }
  }, [open, initialQuestion])

  useEffect(() => {
    const dlg = dlgRef.current
    if (!dlg) return
    if (open && !dlg.open) dlg.showModal()
    else if (!open && dlg.open) dlg.close()
  }, [open])

  useEffect(() => {
    return attachSafariOutsideDismiss(dlgRef.current, onClose)
  }, [onClose])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!theme) {
      toast.error('Selecione o tema/matéria antes de salvar a questão.')
      return
    }
    setSaving(true)
    try {
      const payload = {
        ...(initialQuestion ? { id: initialQuestion.id } : {}),
        questionText,
        questionImages,
        options,
        theme,
        disciplinaNome: disciplinaNome.trim() || 'Manual do Professor',
        subtopic: subtopic.trim() || null,
        bncc: bncc.trim() || null,
        difficulty,
        gradeMin,
        gradeMax: Math.max(gradeMin, gradeMax),
        hint,
        explanation,
        isActive,
      }

      const res = await apiFetch(
        isEditing ? '/api/impacto-play/questions/bank' : '/api/impacto-play/questions/manual',
        {
          method: isEditing ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(isEditing ? payload : { questions: [payload] }),
        }
      )
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao salvar questão.')

      playSfx.victory()
      toast.success(isEditing ? 'Questão atualizada no banco!' : 'Questão adicionada ao banco!')
      onSaved()
      onClose()
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível salvar a questão.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <dialog
      ref={dlgRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as any)}
      onClose={onClose}
      onCancel={onClose}
      className="play-dialog w-full max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="play-card rounded-3xl p-6 space-y-5 border border-white/20 shadow-2xl max-h-[88dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 id={titleId} className="text-xl font-black text-white play-display">
              {isEditing ? 'Editar Questão do Banco' : 'Nova Questão Manual no Banco'}
            </h1>
            <p className="text-xs text-slate-300 mt-0.5">
              Alterações aqui atualizam o acervo reutilizado por alunos e arenas ao vivo.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar editor"
            className="p-2 rounded-xl bg-white/8 hover:bg-white/15 text-slate-200 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Enunciado */}
        <div>
          <label htmlFor="bank-edit-stem" className="text-xs font-black uppercase tracking-wider text-slate-200 block mb-1.5">
            Enunciado *
          </label>
          <textarea
            id="bank-edit-stem"
            rows={3}
            autoFocus
            required
            value={questionText}
            onChange={e => setQuestionText(e.target.value)}
            placeholder="Digite o enunciado da questão..."
            className="w-full rounded-xl px-3.5 py-2.5 text-sm text-white resize-y"
          />
          {questionImages.length > 0 && (
            <div className="mt-2">
              <QuestionStemWithImages questionText="" questionImages={questionImages} variant="compact" />
            </div>
          )}
        </div>

        {/* Classificação Pedagógica */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="bank-edit-theme" className="text-[11px] font-black uppercase text-slate-300 block mb-1">
              Tema / Matéria *
            </label>
            <select
              id="bank-edit-theme"
              required
              value={theme}
              onChange={e => setTheme(e.target.value as PlayTheme)}
              className="w-full rounded-xl px-3 py-2 text-xs font-bold"
            >
              <option value="" disabled>
                Selecione um tema...
              </option>
              {PLAY_THEMES.map(t => (
                <option key={t.id} value={t.id}>
                  {t.emoji} {t.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="bank-edit-disc" className="text-[11px] font-black uppercase text-slate-300 block mb-1">
              Disciplina
            </label>
            <input
              id="bank-edit-disc"
              type="text"
              value={disciplinaNome}
              onChange={e => setDisciplinaNome(e.target.value)}
              placeholder="Ex: Biologia, Matemática..."
              className="w-full rounded-xl px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label htmlFor="bank-edit-diff" className="text-[11px] font-black uppercase text-slate-300 block mb-1">
              Dificuldade
            </label>
            <select
              id="bank-edit-diff"
              value={difficulty}
              onChange={e => setDifficulty(e.target.value as PlayDifficulty)}
              className="w-full rounded-xl px-3 py-2 text-xs font-bold"
            >
              <option value="easy">Fácil</option>
              <option value="medium">Médio</option>
              <option value="hard">Difícil</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label htmlFor="bank-edit-gmin" className="text-[11px] font-black uppercase text-slate-300 block mb-1">
              Série Mínima
            </label>
            <select
              id="bank-edit-gmin"
              value={gradeMin}
              onChange={e => {
                const v = Number(e.target.value)
                setGradeMin(v)
                if (gradeMax < v) setGradeMax(v)
              }}
              className="w-full rounded-xl px-3 py-2 text-xs font-bold"
            >
              {GRADE_YEAR_OPTIONS.map(g => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="bank-edit-gmax" className="text-[11px] font-black uppercase text-slate-300 block mb-1">
              Série Máxima
            </label>
            <select
              id="bank-edit-gmax"
              value={gradeMax}
              onChange={e => setGradeMax(Math.max(gradeMin, Number(e.target.value)))}
              className="w-full rounded-xl px-3 py-2 text-xs font-bold"
            >
              {GRADE_YEAR_OPTIONS.filter(g => g.value >= gradeMin).map(g => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="bank-edit-sub" className="text-[11px] font-black uppercase text-slate-300 block mb-1">
              Assunto / Subtópico
            </label>
            <input
              id="bank-edit-sub"
              type="text"
              value={subtopic}
              onChange={e => setSubtopic(e.target.value)}
              placeholder="Ex: Fotossíntese"
              className="w-full rounded-xl px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label htmlFor="bank-edit-bncc" className="text-[11px] font-black uppercase text-slate-300 block mb-1">
              Código BNCC (opc.)
            </label>
            <input
              id="bank-edit-bncc"
              type="text"
              value={bncc}
              onChange={e => setBncc(e.target.value)}
              placeholder="Ex: EF07CI02"
              className="w-full rounded-xl px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        {/* Alternativas */}
        <fieldset className="space-y-2">
          <legend className="text-xs font-black uppercase tracking-wider text-slate-200 mb-1.5">
            Alternativas (marque a correta)
          </legend>
          <div className="space-y-2">
            {options.map((opt, idx) => (
              <div
                key={opt.id}
                className={`flex items-center gap-2 rounded-xl p-2 border ${
                  opt.isCorrect ? 'bg-emerald-500/15 border-emerald-400/60' : 'bg-slate-900/75 border-white/12'
                }`}
              >
                <button
                  type="button"
                  aria-pressed={opt.isCorrect}
                  onClick={() => setOptions(prev => prev.map((o, i) => ({ ...o, isCorrect: i === idx })))}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                    opt.isCorrect
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-white/10 text-slate-200 hover:bg-white/15'
                  }`}
                >
                  {OPTION_LETTERS[idx]}
                  {opt.isCorrect && <Check size={12} />}
                </button>
                <input
                  type="text"
                  aria-label={`Texto da alternativa ${OPTION_LETTERS[idx]}`}
                  value={opt.text}
                  onChange={e =>
                    setOptions(prev => prev.map((o, i) => (i === idx ? { ...o, text: e.target.value } : o)))
                  }
                  placeholder={`Alternativa ${OPTION_LETTERS[idx]}`}
                  className="play-input-bare flex-1 min-w-0 px-2 py-1 text-xs sm:text-sm text-white focus:outline-none"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    aria-label={`Remover alternativa ${OPTION_LETTERS[idx]}`}
                    onClick={() =>
                      setOptions(prev => {
                        const filtered = prev.filter((_, i) => i !== idx).map((o, i) => ({ ...o, id: OPTION_IDS[i] }))
                        if (!filtered.some(o => o.isCorrect) && filtered.length > 0) filtered[0].isCorrect = true
                        return filtered
                      })
                    }
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {options.length < 5 && (
            <button
              type="button"
              onClick={() =>
                setOptions(prev => [...prev, { id: OPTION_IDS[prev.length], text: '', isCorrect: false }])
              }
              className="text-xs font-bold text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus size={13} /> Adicionar alternativa {OPTION_LETTERS[options.length]}
            </button>
          )}
        </fieldset>

        {/* Dica e Explicação */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="bank-edit-hint" className="text-[11px] font-black uppercase text-amber-200 block mb-1">
              💡 Dica (Poder Dica IA)
            </label>
            <input
              id="bank-edit-hint"
              type="text"
              value={hint}
              onChange={e => setHint(e.target.value)}
              placeholder="Pista pedagógica curta..."
              className="w-full rounded-xl px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label htmlFor="bank-edit-exp" className="text-[11px] font-black uppercase text-emerald-200 block mb-1">
              🎓 Explicação do Gabarito
            </label>
            <input
              id="bank-edit-exp"
              type="text"
              value={explanation}
              onChange={e => setExplanation(e.target.value)}
              placeholder="Explicação exibida ao aluno..."
              className="w-full rounded-xl px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        {isEditing && (
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={e => setIsActive(e.target.checked)}
              className="accent-emerald-400 w-4 h-4"
            />
            Questão ativa (disponível automaticamente para partidas dos alunos)
          </label>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-bold text-slate-200 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            {isEditing ? 'Salvar Alterações' : 'Criar no Banco'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

interface QuickAiGeneratorDialogProps {
  open: boolean
  onClose: () => void
  onGenerated: () => void
}

export function QuickAiGeneratorDialog({ open, onClose, onGenerated }: QuickAiGeneratorDialogProps) {
  const dlgRef = useRef<HTMLDialogElement | null>(null)
  const titleId = useId()

  const [topic, setTopic] = useState('')
  const [theme, setTheme] = useState<PlayTheme | ''>('')
  const [grade, setGrade] = useState('7º Ano')
  const [difficulty, setDifficulty] = useState<PlayDifficulty>('medium')
  const [count, setCount] = useState(6)
  const [generating, setGenerating] = useState(false)

  useEffect(() => {
    const dlg = dlgRef.current
    if (!dlg) return
    if (open && !dlg.open) {
      setTheme('')
      dlg.showModal()
    } else if (!open && dlg.open) {
      dlg.close()
    }
  }, [open])

  useEffect(() => {
    return attachSafariOutsideDismiss(dlgRef.current, onClose)
  }, [onClose])

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!theme) {
      toast.error('Selecione o tema no Impacto Play antes de gerar.')
      return
    }
    if (!topic.trim()) {
      toast.error('Informe um assunto ou habilidade BNCC para gerar.')
      return
    }
    setGenerating(true)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          theme,
          grade,
          difficulty,
          count,
          saveToBank: true,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao gerar questões com IA.')

      const savedLen = Array.isArray(json.savedIds) ? json.savedIds.length : 0
      playSfx.victory()
      toast.success(`${savedLen} questão(ões) inéditas geradas e adicionadas ao Banco!`)
      setTopic('')
      onGenerated()
      onClose()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao gerar questões.')
    } finally {
      setGenerating(false)
    }
  }

  return (
    <dialog
      ref={dlgRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as any)}
      onClose={onClose}
      onCancel={onClose}
      className="play-dialog w-full max-w-xl"
    >
      <form onSubmit={handleGenerate} className="play-card rounded-3xl p-6 space-y-5 border border-white/20 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/35 text-amber-300 flex items-center justify-center">
              <Sparkles size={19} />
            </div>
            <div>
              <h1 id={titleId} className="text-lg font-black text-white play-display">
                Gerar Questões com IA para o Banco
              </h1>
              <p className="text-xs text-slate-300">
                As questões ficam salvas para reutilização pelos alunos sem gastar tokens novamente.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar gerador IA"
            className="p-2 rounded-xl bg-white/8 hover:bg-white/15 text-slate-200 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div>
          <label htmlFor="ai-modal-topic" className="text-xs font-black uppercase text-slate-200 block mb-1.5">
            Assunto / Conteúdo *
          </label>
          <input
            id="ai-modal-topic"
            type="text"
            autoFocus
            required
            value={topic}
            onChange={e => setTopic(e.target.value)}
            placeholder="Ex: Fotossíntese, Equações de 1º Grau, Ciclo da Água..."
            className="w-full rounded-xl px-3.5 py-2.5 text-sm text-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="ai-modal-theme" className="text-[11px] font-black uppercase text-slate-300 block mb-1">
              Tema no Impacto Play
            </label>
            <select
              id="ai-modal-theme"
              required
              value={theme}
              onChange={e => setTheme(e.target.value as PlayTheme)}
              className="w-full rounded-xl px-3 py-2.5 text-xs font-bold"
            >
              <option value="" disabled>
                Selecione um tema...
              </option>
              {PLAY_THEMES.map(t => (
                <option key={t.id} value={t.id}>
                  {t.emoji} {t.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ai-modal-grade" className="text-[11px] font-black uppercase text-slate-300 block mb-1">
              Série / Ano
            </label>
            <select
              id="ai-modal-grade"
              value={grade}
              onChange={e => setGrade(e.target.value)}
              className="w-full rounded-xl px-3 py-2.5 text-xs font-bold"
            >
              {[
                '1º Ano',
                '2º Ano',
                '3º Ano',
                '4º Ano',
                '5º Ano',
                '6º Ano',
                '7º Ano',
                '8º Ano',
                '9º Ano',
                '1º Médio',
                '2º Médio',
                '3º Médio',
              ].map(g => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ai-modal-diff" className="text-[11px] font-black uppercase text-slate-300 block mb-1">
              Dificuldade
            </label>
            <select
              id="ai-modal-diff"
              value={difficulty}
              onChange={e => setDifficulty(e.target.value as PlayDifficulty)}
              className="w-full rounded-xl px-3 py-2.5 text-xs font-bold"
            >
              <option value="easy">Fácil</option>
              <option value="medium">Médio</option>
              <option value="hard">Difícil</option>
            </select>
          </div>

          <div>
            <label htmlFor="ai-modal-count" className="text-[11px] font-black uppercase text-slate-300 block mb-1">
              Quantidade
            </label>
            <select
              id="ai-modal-count"
              value={count}
              onChange={e => setCount(Number(e.target.value))}
              className="w-full rounded-xl px-3 py-2.5 text-xs font-bold"
            >
              {[3, 6, 9, 12].map(n => (
                <option key={n} value={n}>
                  {n} questões inéditas
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-bold text-slate-200 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={generating}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-pink-500 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {generating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            {generating ? 'Gerando...' : 'Gerar e Salvar no Banco'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

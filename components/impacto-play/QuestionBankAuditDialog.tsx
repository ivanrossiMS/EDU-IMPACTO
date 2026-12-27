'use client'

import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { formatGradeRangeLabel, getDifficultyMeta, getThemeMeta } from '@/lib/impacto-play/questionBankUtils'
import type { AuditProposalDiff, BankQuestionAuditItem } from '@/lib/impacto-play/bankAuditService'
import { playSfx } from '@/lib/impacto-play/soundEffects'

interface AuditSummary {
  totalScanned: number
  healthyCount: number
  withAnyIssueCount: number
  broadGradeCount: number
  verboseCount: number
  missingConceptCount: number
  empiricalMismatchCount: number
}

interface QuestionBankAuditDialogProps {
  open: boolean
  onClose: () => void
  onApplied: () => void
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E']

export function QuestionBankAuditDialog({
  open,
  onClose,
  onApplied,
}: QuestionBankAuditDialogProps) {
  const dlgRef = useRef<HTMLDialogElement | null>(null)
  const titleId = useId()

  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [applying, setApplying] = useState(false)

  const [issueFilter, setIssueFilter] = useState<string>('any_issue')
  const [summary, setSummary] = useState<AuditSummary | null>(null)
  const [items, setItems] = useState<BankQuestionAuditItem[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const [proposals, setProposals] = useState<AuditProposalDiff[]>([])
  const [approvedIds, setApprovedIds] = useState<string[]>([])

  useEffect(() => {
    const dlg = dlgRef.current
    if (!dlg) return
    if (open && !dlg.open) dlg.showModal()
    else if (!open && dlg.open) dlg.close()
  }, [open])

  const loadAudit = useCallback(async () => {
    setLoading(true)
    try {
      const qs = new URLSearchParams({ issue: issueFilter, limit: '30' })
      const res = await apiFetch(`/api/impacto-play/questions/audit?${qs.toString()}`, {
        cache: 'no-store',
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao auditar questões.')
      setSummary(json.summary || null)
      const list: BankQuestionAuditItem[] = json.items || []
      setItems(list)
      setSelectedIds(list.slice(0, 8).map(i => i.id))
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao carregar auditoria.')
    } finally {
      setLoading(false)
    }
  }, [issueFilter])

  useEffect(() => {
    if (!open) {
      setProposals([])
      setApprovedIds([])
      return
    }
    void loadAudit()
  }, [open, loadAudit])

  const handleSyncEmpirical = async () => {
    setSyncing(true)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/questions/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync_empirical' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao sincronizar métricas.')
      playSfx.victory()
      toast.success(`${json.updatedCount || 0} questão(ões) calibradas automaticamente (de ${json.scannedCount || 0}).`)
      await loadAudit()
      onApplied()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao sincronizar calibração.')
    } finally {
      setSyncing(false)
    }
  }

  const handlePreviewWithAi = async () => {
    const batch = selectedIds.slice(0, 12)
    if (batch.length === 0) {
      toast.error('Selecione ao menos 1 questão para otimizar com IA.')
      return
    }
    setPreviewing(true)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/questions/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'preview', ids: batch }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao gerar sugestões com IA.')
      const list: AuditProposalDiff[] = json.proposals || []
      setProposals(list)
      setApprovedIds(list.map(p => p.id))
      playSfx.power()
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível gerar otimizações.')
    } finally {
      setPreviewing(false)
    }
  }

  const handleApplyApproved = async () => {
    const chosen = proposals.filter(p => approvedIds.includes(p.id))
    if (chosen.length === 0) {
      toast.error('Marque ao menos 1 sugestão para aplicar.')
      return
    }
    setApplying(true)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/questions/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'apply',
          updates: chosen.map(p => ({
            id: p.id,
            ...p.after,
          })),
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao aplicar alterações.')
      playSfx.victory()
      toast.success(`${json.appliedCount || 0} questão(ões) atualizadas com série, dificuldade e leitura rápida!`)
      setProposals([])
      setApprovedIds([])
      await loadAudit()
      onApplied()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao aplicar otimizações.')
    } finally {
      setApplying(false)
    }
  }

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      if (prev.includes(id)) return prev.filter(x => x !== id)
      if (prev.length >= 12) {
        toast.info('Selecione até 12 questões por lote de otimização.')
        return prev
      }
      return [...prev, id]
    })
  }

  return (
    <dialog
      ref={dlgRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as any)}
      onClose={onClose}
      onCancel={onClose}
      className="play-dialog w-full max-w-5xl"
    >
      <div className="play-card rounded-3xl p-5 sm:p-6 space-y-5 border border-white/20 shadow-2xl max-h-[90dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-cyan-500/25 to-violet-500/25 border border-cyan-400/40 text-cyan-300 flex items-center justify-center shrink-0">
              <Wand2 size={20} />
            </div>
            <div>
              <h1 id={titleId} className="text-lg sm:text-xl font-black text-white play-display">
                Auditoria & Otimização IA do Banco
              </h1>
              <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                Verifica faixa de série/turma, calibra dificuldade real pelos acertos dos alunos e encurta enunciados e alternativas longas para leitura rápida (30s).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar auditoria"
            className="p-2 rounded-xl bg-white/8 hover:bg-white/15 text-slate-200 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Summary Cards */}
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
            <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">Auditadas</div>
              <div className="text-xl font-black text-white tabular-nums mt-0.5">{summary.totalScanned}</div>
            </div>
            <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/30 p-3">
              <div className="text-[10px] font-bold uppercase text-emerald-300">Padrão Ideal</div>
              <div className="text-xl font-black text-emerald-200 tabular-nums mt-0.5">{summary.healthyCount}</div>
            </div>
            <div className="rounded-2xl bg-amber-500/10 border border-amber-400/30 p-3">
              <div className="text-[10px] font-bold uppercase text-amber-300">Série Ampla</div>
              <div className="text-xl font-black text-amber-200 tabular-nums mt-0.5">{summary.broadGradeCount}</div>
            </div>
            <div className="rounded-2xl bg-rose-500/10 border border-rose-400/30 p-3">
              <div className="text-[10px] font-bold uppercase text-rose-300">Texto Longo</div>
              <div className="text-xl font-black text-rose-200 tabular-nums mt-0.5">{summary.verboseCount}</div>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-2xl bg-cyan-500/10 border border-cyan-400/30 p-3">
              <div className="text-[10px] font-bold uppercase text-cyan-300">Sem Conceito</div>
              <div className="text-xl font-black text-cyan-200 tabular-nums mt-0.5">{summary.missingConceptCount}</div>
            </div>
          </div>
        )}

        {/* Toolbar */}
        {proposals.length === 0 ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {[
                  { id: 'any_issue', label: 'Com Pendências' },
                  { id: 'missing_visual_media', label: 'Sem Imagem Anexa' },
                  { id: 'broad_grade', label: 'Série Ampla' },
                  { id: 'too_long_stem', label: 'Enunciado Longo' },
                  { id: 'too_long_options', label: 'Alternativa Longa' },
                  { id: 'empirical_difficulty_mismatch', label: 'Dificuldade Divergente' },
                  { id: 'missing_concept_tag', label: 'Sem Conceito' },
                ].map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setIssueFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                      issueFilter === tab.id
                        ? 'bg-cyan-500/25 border border-cyan-400/50 text-cyan-100'
                        : 'bg-white/6 border border-white/10 text-slate-300 hover:bg-white/12'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={syncing || loading}
                  onClick={() => void handleSyncEmpirical()}
                  className="px-3.5 py-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {syncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                  Calibrar Métricas (Sem IA)
                </button>
                <button
                  type="button"
                  disabled={previewing || selectedIds.length === 0}
                  onClick={() => void handlePreviewWithAi()}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 hover:brightness-110 text-xs font-black text-white inline-flex items-center gap-1.5 shadow-lg cursor-pointer disabled:opacity-50"
                >
                  {previewing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  Otimizar {selectedIds.length} com IA (Preview)
                </button>
              </div>
            </div>

            {loading ? (
              <div className="py-14 flex flex-col items-center justify-center gap-2 text-slate-300">
                <Loader2 className="animate-spin text-cyan-400" size={28} />
                <span className="text-xs font-semibold">Analisando turmas, dificuldade e legibilidade...</span>
              </div>
            ) : items.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <ShieldCheck className="mx-auto text-emerald-400" size={34} />
                <p className="text-sm font-bold text-white">Nenhuma pendência encontrada neste filtro!</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {items.map(item => {
                  const checked = selectedIds.includes(item.id)
                  const themeMeta = getThemeMeta(item.theme)
                  const diffMeta = getDifficultyMeta(item.difficulty)
                  return (
                    <label
                      key={item.id}
                      className={`block rounded-2xl p-3.5 border cursor-pointer transition-all ${
                        checked
                          ? 'bg-cyan-500/10 border-cyan-400/50'
                          : 'bg-slate-900/65 border-white/10 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(item.id)}
                          className="mt-1 accent-cyan-400 w-4 h-4 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase">
                            <span className="px-2 py-0.5 rounded-md bg-white/10 text-slate-100">
                              {themeMeta.emoji} {item.disciplina_nome || themeMeta.label}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 border border-indigo-400/30 text-indigo-200">
                              {formatGradeRangeLabel(item.grade_min, item.grade_max)}
                            </span>
                            <span className={`px-2 py-0.5 rounded-md border ${diffMeta.cls}`}>
                              {diffMeta.label}
                            </span>
                          </div>

                          <p className="text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2">
                            {item.question_text}
                          </p>

                          <div className="flex flex-wrap gap-1.5">
                            {item.issueLabels.map((lbl, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/30 text-[10px] font-bold text-amber-200"
                              >
                                <AlertTriangle size={10} /> {lbl}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </label>
                  )
                })}
              </div>
            )}
          </>
        ) : (
          /* Side-by-side Preview Antes vs Depois */
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-cyan-500/12 border border-cyan-400/35 px-4 py-3">
              <div className="text-xs font-bold text-cyan-100">
                Revise as {proposals.length} sugestões abaixo antes de salvar no banco ({approvedIds.length} marcadas).
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setProposals([])
                    setApprovedIds([])
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  disabled={applying || approvedIds.length === 0}
                  onClick={() => void handleApplyApproved()}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {applying ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  Aplicar {approvedIds.length} Aprovada(s)
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {proposals.map(prop => {
                const isApproved = approvedIds.includes(prop.id)
                const beforeDiff = getDifficultyMeta(prop.before.difficulty)
                const afterDiff = getDifficultyMeta(prop.after.difficulty)
                return (
                  <div
                    key={prop.id}
                    className={`rounded-2xl p-4 border space-y-3 ${
                      isApproved
                        ? 'bg-emerald-500/8 border-emerald-400/45'
                        : 'bg-slate-900/60 border-white/10 opacity-65'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs font-black text-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isApproved}
                          onChange={() =>
                            setApprovedIds(prev =>
                              prev.includes(prop.id)
                                ? prev.filter(x => x !== prop.id)
                                : [...prev, prop.id]
                            )
                          }
                          className="accent-emerald-400 w-4 h-4"
                        />
                        <span>Aprovar alteração</span>
                      </label>
                      <span className="text-[11px] font-semibold text-cyan-200">{prop.reason}</span>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                      {/* Antes */}
                      <div className="rounded-xl bg-slate-950/75 border border-white/10 p-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase text-slate-400">
                          <span>ANTES</span>
                          <span className="px-2 py-0.5 rounded bg-white/8 text-slate-200">
                            {formatGradeRangeLabel(prop.before.gradeMin, prop.before.gradeMax)}
                          </span>
                          <span className={`px-2 py-0.5 rounded border ${beforeDiff.cls}`}>
                            {beforeDiff.label}
                          </span>
                        </div>
                        <p className="text-slate-200 font-semibold leading-snug">{prop.before.questionText}</p>
                        <div className="space-y-1 text-[11px] text-slate-400">
                          {prop.before.options.map((o, i) => (
                            <div key={o.id} className={o.isCorrect ? 'text-emerald-300 font-bold' : ''}>
                              {OPTION_LETTERS[i]}) {o.text || '[Imagem]'}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Depois */}
                      <div className="rounded-xl bg-emerald-950/25 border border-emerald-400/35 p-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase text-emerald-300">
                          <CheckCircle2 size={12} />
                          <span>DEPOIS</span>
                          <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-100">
                            {formatGradeRangeLabel(prop.after.gradeMin, prop.after.gradeMax)}
                          </span>
                          <span className={`px-2 py-0.5 rounded border ${afterDiff.cls}`}>
                            {afterDiff.label}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 font-mono lowercase">
                            {prop.after.conceptTag}
                          </span>
                        </div>
                        <p className="text-white font-bold leading-snug">{prop.after.questionText}</p>
                        <div className="space-y-1 text-[11px] text-slate-200">
                          {prop.after.options.map((o, i) => (
                            <div key={o.id} className={o.isCorrect ? 'text-emerald-300 font-black' : ''}>
                              {OPTION_LETTERS[i]}) {o.text || '[Imagem]'}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </dialog>
  )
}

'use client'

import React, { useMemo, useState } from 'react'
import {
  BookOpen,
  Check,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Play,
  RotateCcw,
  Search,
  UploadCloud,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { PlaySelect } from '@/components/impacto-play/PlayFormControls'
import {
  QuestionOptionContent,
  QuestionStemWithImages,
} from '@/components/impacto-play/QuestionMediaContent'
import type { PlayTheme } from '@/lib/impacto-play/types'

export interface SimuladoPreviewItem {
  externalId: string
  source: string
  sourceLabel: string
  docId: string
  docTitle: string
  disciplina: string
  disciplinaId?: string
  seriesLabel: string
  gradeMin: number
  gradeMax: number
  difficulty: string
  suggestedTheme: PlayTheme
  questionText: string
  questionImages?: string[]
  options: Array<{ id: string; text: string; imageUrl?: string; isCorrect: boolean }>
  hasImage: boolean
  hasMissingMedia?: boolean
  missingMediaReason?: string
  hasUnresolvedContext?: boolean
  hint: string
  explanation: string
  alreadyImported?: boolean
}

export interface ImportedDeckQuestion {
  id: string
  questionText: string
  questionImages?: string[]
  options: Array<{ id: string; text: string; imageUrl?: string; isCorrect: boolean }>
  disciplina?: string
  difficulty?: string
}

interface SimuladosImportPanelProps {
  disciplinas: Array<{ id: string; nome: string; cor?: string }>
  documents: Array<{
    id: string
    source: string
    sourceLabel: string
    titulo: string
    series: string[]
    questoes_count: number
    disciplinas: string[]
  }>
  seriesList: string[]
  simuladosPreview: SimuladoPreviewItem[]
  loading: boolean
  hasMore: boolean
  filters: {
    source: string
    docId: string
    disciplina: string
    serie: string
    search: string
    hideImages: boolean
  }
  onChangeFilters: (next: Partial<SimuladosImportPanelProps['filters']>) => void
  onLoadMore: () => void
  onImportedToBank: () => void
  onSendToArena: (questions: ImportedDeckQuestion[], suggestedTitle?: string) => void
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E']

export function SimuladosImportPanel({
  disciplinas,
  documents,
  seriesList,
  simuladosPreview,
  loading,
  hasMore,
  filters,
  onChangeFilters,
  onLoadMore,
  onImportedToBank,
  onSendToArena,
}: SimuladosImportPanelProps) {
  const [selectedExternalIds, setSelectedExternalIds] = useState<string[]>([])
  const [targetTheme, setTargetTheme] = useState<'auto' | 'simulados'>('auto')
  const [importing, setImporting] = useState(false)
  const [sendingToArena, setSendingToArena] = useState(false)

  const filteredDocuments = useMemo(() => {
    return documents.filter(d => {
      if (filters.source !== 'all' && filters.source !== 'provas_questoes' && filters.source !== 'provas_online_questoes' && d.source !== filters.source) {
        return false
      }
      if (filters.serie && !d.series.includes(filters.serie)) return false
      return true
    })
  }, [documents, filters.source, filters.serie])

  const allVisibleSelected =
    simuladosPreview.length > 0 && simuladosPreview.every(q => selectedExternalIds.includes(q.externalId))

  const toggleAllVisible = () => {
    if (allVisibleSelected) {
      const vis = new Set(simuladosPreview.map(q => q.externalId))
      setSelectedExternalIds(prev => prev.filter(id => !vis.has(id)))
    } else {
      setSelectedExternalIds(prev => Array.from(new Set([...prev, ...simuladosPreview.map(q => q.externalId)])))
    }
  }

  const performImport = async (launchAfter: boolean) => {
    const selectedObjects = simuladosPreview.filter(q => selectedExternalIds.includes(q.externalId))
    if (launchAfter && selectedObjects.length === 0) {
      toast.info('Marque ao menos 1 questão para criar a Arena com ela.')
      return
    }

    if (launchAfter) setSendingToArena(true)
    else setImporting(true)

    try {
      const payload =
        selectedObjects.length > 0
          ? {
              questions: selectedObjects,
              targetTheme,
            }
          : {
              source: filters.source,
              docId: filters.docId || undefined,
              disciplina: filters.disciplina || undefined,
              serie: filters.serie || undefined,
              search: filters.search || undefined,
              hideImages: filters.hideImages,
              targetTheme,
              maxBatch: 60,
            }

      const res = await apiFetch('/api/impacto-play/questions/import-simulados', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro na importação')

      playSfx.victory()
      toast.success(`${json.imported} questão(ões) sincronizada(s) com o banco do Impacto Play!`)
      setSelectedExternalIds([])
      onImportedToBank()

      if (launchAfter && Array.isArray(json.importedQuestions) && json.importedQuestions.length > 0) {
        const deck: ImportedDeckQuestion[] = json.importedQuestions.map((r: any) => ({
          id: r.id,
          questionText: r.question_text,
          questionImages: r.questionImages || r.question_images || [],
          options: r.options,
          disciplina: r.disciplina_nome,
          difficulty: r.difficulty,
        }))
        const docTitle = documents.find(d => d.id === filters.docId)?.titulo
        const titleHint = docTitle || (filters.disciplina ? `Arena ${filters.disciplina}` : 'Arena dos Simulados')
        onSendToArena(deck.slice(0, 30), titleHint)
      }
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao importar questões.')
    } finally {
      setImporting(false)
      setSendingToArena(false)
    }
  }

  return (
    <div className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-7 space-y-4 sm:space-y-5">
      {/* Cabeçalho e Ações */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-cyan-500/20 border border-cyan-400/35 flex items-center justify-center shrink-0">
            <BookOpen className="text-cyan-300" size={22} />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-white">Importar de Simulados &amp; Provas</h2>
            <p className="text-xs text-slate-300">
              Puxa questões objetivas oficiais (3 a 5 alternativas) dos cadernos de Simulados, Provas Bimestrais e Provas Online.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PlaySelect
            ariaLabel="Tema destino no Impacto Play"
            size="sm"
            className="w-60"
            value={targetTheme}
            onValueChange={val => setTargetTheme(val as 'auto' | 'simulados')}
            options={[
              { value: 'auto', label: 'Tema automático pela disciplina' },
              { value: 'simulados', label: 'Sempre em "Banco Escolar"' },
            ]}
          />

          <button
            type="button"
            disabled={importing || sendingToArena || loading}
            onClick={() => performImport(false)}
            className="h-10 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {importing ? <Loader2 size={14} className="animate-spin" /> : <UploadCloud size={14} />}
            {importing
              ? 'Importando...'
              : selectedExternalIds.length > 0
                ? `Importar (${selectedExternalIds.length})`
                : 'Importar Lote Filtrado'}
          </button>

          {selectedExternalIds.length > 0 && (
            <button
              type="button"
              disabled={importing || sendingToArena}
              onClick={() => performImport(true)}
              className="h-10 px-4 rounded-xl bg-gradient-to-r from-violet-600 to-pink-600 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-lg cursor-pointer disabled:opacity-50"
            >
              {sendingToArena ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
              Criar Arena com ({selectedExternalIds.length})
            </button>
          )}
        </div>
      </div>

      {/* Filtros Organizados */}
      <search>
        <div className="bg-slate-900/55 p-3.5 sm:p-4 rounded-2xl border border-white/10 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="sim-source" className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block mb-1.5">
                Fonte Oficial
              </label>
              <PlaySelect
                id="sim-source"
                size="sm"
                value={filters.source}
                onValueChange={val => onChangeFilters({ source: val, docId: '' })}
                options={[
                  { value: 'all', label: 'Todas (Simulados + Provas)' },
                  {
                    value: 'simulados_upload',
                    label: 'Simulados',
                    badge: String(documents.filter(d => d.source === 'simulados_upload').length),
                  },
                  {
                    value: 'provas_upload',
                    label: 'Provas Bimestrais',
                    badge: String(documents.filter(d => d.source === 'provas_upload').length),
                  },
                  { value: 'provas_online_questoes', label: 'Provas Online' },
                ]}
              />
            </div>

            <div>
              <label htmlFor="sim-disc" className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block mb-1.5">
                Disciplina
              </label>
              <PlaySelect
                id="sim-disc"
                size="sm"
                value={filters.disciplina}
                onValueChange={val => onChangeFilters({ disciplina: val })}
                options={[
                  { value: '', label: 'Todas as Disciplinas' },
                  ...disciplinas.map(d => ({
                    value: d.nome,
                    label: d.nome,
                    color: d.cor || undefined,
                  })),
                ]}
              />
            </div>

            <div>
              <label htmlFor="sim-serie" className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block mb-1.5">
                Série / Ano
              </label>
              <PlaySelect
                id="sim-serie"
                size="sm"
                value={filters.serie}
                onValueChange={val => onChangeFilters({ serie: val, docId: '' })}
                options={[
                  { value: '', label: 'Todas as Séries' },
                  ...seriesList.map(s => ({ value: s, label: s })),
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-7">
              <label htmlFor="sim-doc" className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block mb-1.5">
                Caderno / Prova
              </label>
              <PlaySelect
                id="sim-doc"
                size="sm"
                value={filters.docId}
                onValueChange={val => onChangeFilters({ docId: val })}
                options={[
                  {
                    value: '',
                    label: 'Todos os Cadernos',
                    badge: String(filteredDocuments.length),
                  },
                  ...filteredDocuments.map(d => ({
                    value: d.id,
                    label: d.titulo,
                    badge: d.series.length > 0 ? d.series.join(', ') : undefined,
                  })),
                ]}
              />
            </div>

            <div className="sm:col-span-5">
              <label htmlFor="sim-search" className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block mb-1.5">
                Buscar no Enunciado
              </label>
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  id="sim-search"
                  type="search"
                  value={filters.search}
                  onChange={e => onChangeFilters({ search: e.target.value })}
                  placeholder="Palavra-chave no enunciado..."
                  className="w-full h-10 rounded-xl pl-9 pr-8 text-xs font-medium text-white"
                />
                {filters.search && (
                  <button
                    type="button"
                    aria-label="Limpar busca"
                    onClick={() => onChangeFilters({ search: '' })}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {(filters.source !== 'all' ||
            filters.disciplina !== '' ||
            filters.serie !== '' ||
            filters.docId !== '' ||
            filters.search !== '' ||
            filters.hideImages) && (
            <div className="flex justify-end pt-0.5">
              <button
                type="button"
                onClick={() =>
                  onChangeFilters({
                    source: 'all',
                    docId: '',
                    disciplina: '',
                    serie: '',
                    search: '',
                    hideImages: false,
                  })
                }
                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-cyan-300 hover:text-cyan-200 cursor-pointer"
              >
                <RotateCcw size={12} /> Limpar filtros
              </button>
            </div>
          )}
        </div>
      </search>

      {/* Barra Secundária: Selecionar Tudo & Filtro Imagem */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={simuladosPreview.length === 0}
            onClick={toggleAllVisible}
            className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 font-bold text-slate-200 cursor-pointer disabled:opacity-40"
          >
            {allVisibleSelected ? 'Desmarcar visíveis' : `Selecionar visíveis (${simuladosPreview.length})`}
          </button>
          {selectedExternalIds.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedExternalIds([])}
              className="text-slate-400 hover:text-white font-semibold cursor-pointer"
            >
              Limpar seleção
            </button>
          )}
        </div>

        <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={filters.hideImages}
            onChange={e => onChangeFilters({ hideImages: e.target.checked })}
            className="accent-cyan-400 w-4 h-4"
          />
          Ocultar questões que dependem de imagem anexa
        </label>
      </div>

      {/* Lista de Questões */}
      {loading && simuladosPreview.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 gap-2 text-slate-300">
          <Loader2 className="animate-spin text-cyan-400" size={28} />
          <span className="text-xs font-semibold">Consultando cadernos de simulados e provas...</span>
        </div>
      ) : simuladosPreview.length === 0 ? (
        <div className="text-center py-10 space-y-2">
          <p className="text-sm font-bold text-slate-300">
            Nenhuma questão objetiva encontrada para essa combinação de filtros.
          </p>
          <button
            type="button"
            onClick={() =>
              onChangeFilters({
                source: 'all',
                docId: '',
                disciplina: '',
                serie: '',
                search: '',
                hideImages: false,
              })
            }
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-cyan-200 cursor-pointer"
          >
            Redefinir filtros
          </button>
        </div>
      ) : (
        <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
          {simuladosPreview.map(q => {
            const picked = selectedExternalIds.includes(q.externalId)
            const totalImgCount =
              (q.questionImages?.length || 0) + q.options.filter(o => Boolean(o.imageUrl)).length
            const togglePick = () =>
              setSelectedExternalIds(prev =>
                prev.includes(q.externalId) ? prev.filter(x => x !== q.externalId) : [...prev, q.externalId]
              )
            return (
              <div
                key={q.externalId}
                onClick={e => {
                  if ((e.target as HTMLElement).closest('button, a, input, dialog')) return
                  togglePick()
                }}
                className={`block p-3.5 sm:p-4 rounded-2xl border cursor-pointer transition-all ${
                  picked
                    ? 'bg-cyan-500/15 border-cyan-400/55 shadow-[0_0_24px_rgba(34,211,238,0.12)]'
                    : 'play-subcard border-white/10 hover:border-white/25'
                }`}
              >
                <div className="flex items-start gap-2.5 sm:gap-3">
                  <input
                    type="checkbox"
                    aria-label={`Selecionar questão de ${q.disciplina}`}
                    checked={picked}
                    onChange={togglePick}
                    className="mt-1 accent-cyan-400 w-4 h-4 shrink-0 cursor-pointer"
                  />

                  <div className="min-w-0 flex-1 space-y-2 sm:space-y-2.5">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase">
                        <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/35 text-cyan-200">
                          {q.disciplina}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-white/10 text-slate-200">{q.sourceLabel}</span>
                        {q.alreadyImported && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 inline-flex items-center gap-1">
                            <Check size={10} /> Já no banco
                          </span>
                        )}
                        {q.hasMissingMedia && (
                          <span
                            title={q.missingMediaReason || 'Questão referencia imagem não anexada no caderno original'}
                            className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/40 text-rose-200 inline-flex items-center gap-1"
                          >
                            ⚠ Sem imagem anexa
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 font-medium">
                        {q.seriesLabel && <span className="text-violet-200 font-semibold">{q.seriesLabel}</span>}
                        <span>
                          {q.seriesLabel ? '• ' : ''}{q.options.length} alt. • {q.difficulty === 'easy' ? 'Fácil' : q.difficulty === 'hard' ? 'Difícil' : 'Médio'}
                        </span>
                        {q.hasImage && (
                          <span className="text-amber-200 inline-flex items-center gap-1">
                            • <ImageIcon size={10} />{' '}
                            {totalImgCount > 0
                              ? `${totalImgCount} img`
                              : 'Com imagem'}
                          </span>
                        )}
                      </div>
                    </div>

                    <QuestionStemWithImages
                      questionText={q.questionText}
                      questionImages={q.questionImages}
                      variant="preview"
                      textClassName="text-xs sm:text-sm font-bold text-white leading-snug"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                      {q.options.map((opt, idx) => (
                        <div
                          key={opt.id}
                          className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 ${
                            opt.isCorrect
                              ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-100 font-bold'
                              : 'bg-slate-900/75 border-white/10 text-slate-300'
                          }`}
                        >
                          <span className="font-black shrink-0">{OPTION_LETTERS[idx]})</span>
                          <QuestionOptionContent
                            opt={opt}
                            textClassName="truncate flex-1"
                            imageClassName="max-h-16"
                          />
                          {opt.isCorrect && <CheckCircle2 size={12} className="text-emerald-300 shrink-0" />}
                        </div>
                      ))}
                    </div>

                    <div className="text-[10px] text-slate-400 truncate">Caderno: {q.docTitle}</div>
                  </div>
                </div>
              </div>
            )
          })}

          {hasMore && (
            <div className="pt-2 text-center">
              <button
                type="button"
                disabled={loading}
                onClick={onLoadMore}
                className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-black text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loading && <Loader2 size={13} className="animate-spin" />}
                Carregar mais questões
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

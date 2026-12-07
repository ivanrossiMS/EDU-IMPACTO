'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Columns,
  Copy,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  Printer,
  Redo2,
  Save,
  Send,
  Sparkles,
  Table as TableIcon,
  Trash2,
  Undo2,
  Wand2,
  AlertTriangle,
  Share2,
  MoveUp,
  MoveDown,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  CategoriaFigura,
  ConfigVisualMaterial,
  ConteudoEstruturadoMaterial,
  GabaritoOrientacoes,
  MaterialAdaptadoRecord,
  QuestaoAdaptada,
  StatusMaterial,
} from '@/types/materiais-adaptados'
import { ConfigVisualPanel } from './ConfigVisualPanel'
import { generatePedagogicalSvg, svgToDataUrl } from '@/lib/materiais-adaptados/svgPedagogicalLibrary'
import { exportPagesToA4Pdf } from '@/lib/materiais-adaptados/pdfExporter'
import { RoleTier, canReviewOrApprove } from '@/lib/materiais-adaptados/permissions'

interface MaterialVisualEditorProps {
  material: MaterialAdaptadoRecord
  userTier: RoleTier
  onBack: () => void
  onSaved?: (updated: MaterialAdaptadoRecord) => void
}

const SVG_PRESET_CATEGORIES: Array<{ value: CategoriaFigura; label: string; params: Record<string, any> }> = [
  { value: 'frutas', label: 'Grupos de Maçãs (Multiplicação/Contagem)', params: { grupos: 3, itensPorGrupo: 4, item: 'maca' } },
  { value: 'formas_geometricas', label: 'Formas Geométricas', params: { formas: ['circulo', 'quadrado', 'triangulo', 'retangulo'] } },
  { value: 'fracoes', label: 'Frações Ilustradas (Pizza)', params: { numerador: 2, denominador: 4 } },
  { value: 'reta_numerica', label: 'Reta Numérica', params: { inicio: 0, fim: 10, passo: 1, destaque: 5 } },
  { value: 'material_dourado', label: 'Material Dourado', params: { centenas: 1, dezenas: 2, unidades: 4 } },
  { value: 'relogio', label: 'Relógio Analógico', params: { hora: 3, minuto: 30 } },
  { value: 'pontilhado', label: 'Letras/Números Pontilhados', params: { texto: 'A B C' } },
  { value: 'labirinto', label: 'Labirinto Coordenação Motora', params: {} },
  { value: 'sequencia_visual', label: 'Sequência Visual Lógica', params: {} },
  { value: 'tabuada', label: 'Tabuada Visual', params: { numero: 3 } },
  { value: 'grafico', label: 'Gráfico de Barras', params: { dados: [{ label: 'A', valor: 4 }, { label: 'B', valor: 7 }, { label: 'C', valor: 5 }] } },
]

const STATUS_LABELS: Record<StatusMaterial, { label: string; cls: string }> = {
  rascunho: { label: 'Rascunho', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
  aguardando_revisao: { label: 'Aguardando revisão', cls: 'bg-amber-50 text-amber-700 border-amber-300' },
  correcao_solicitada: { label: 'Correção solicitada', cls: 'bg-rose-50 text-rose-700 border-rose-300' },
  aprovado: { label: 'Aprovado', cls: 'bg-emerald-50 text-emerald-700 border-emerald-300' },
  arquivado: { label: 'Arquivado', cls: 'bg-slate-200 text-slate-600 border-slate-400' },
}

export function MaterialVisualEditor({ material, userTier, onBack, onSaved }: MaterialVisualEditorProps) {
  const [titulo, setTitulo] = useState(material.titulo)
  const [status, setStatus] = useState<StatusMaterial>(material.status)
  const [configVisual, setConfigVisual] = useState<ConfigVisualMaterial>(material.config_visual)
  const [conteudo, setConteudo] = useState<ConteudoEstruturadoMaterial>(material.conteudo_estruturado)
  const [gabarito, setGabarito] = useState<GabaritoOrientacoes | null>(material.gabarito || null)

  // Undo / Redo
  const [history, setHistory] = useState<Array<{ conteudo: ConteudoEstruturadoMaterial; configVisual: ConfigVisualMaterial }>>([])
  const [future, setFuture] = useState<Array<{ conteudo: ConteudoEstruturadoMaterial; configVisual: ConfigVisualMaterial }>>([])

  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(
    material.conteudo_estruturado?.questoes?.[0]?.id || null
  )
  const [rightTab, setRightTab] = useState<'elemento' | 'visual' | 'ia'>('elemento')
  const [mobilePane, setMobilePane] = useState<'estrutura' | 'documento' | 'propriedades'>('documento')
  const [viewMode, setViewMode] = useState<'aluno' | 'professor' | 'comparativo'>('aluno')
  const [showPageBreaks, setShowPageBreaks] = useState(true)

  const [saving, setSaving] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)
  const [aiBusyAction, setAiBusyAction] = useState<string | null>(null)
  const [exporting, setExporting] = useState<string | null>(null)
  const [zoom, setZoom] = useState(0.76)

  const pageRefs = useRef<Array<HTMLDivElement | null>>([])

  const selectedQuestion = useMemo(
    () => conteudo.questoes.find(q => q.id === selectedQuestionId) || null,
    [conteudo.questoes, selectedQuestionId]
  )

  const pushHistory = (nextConteudo: ConteudoEstruturadoMaterial, nextConfig: ConfigVisualMaterial) => {
    setHistory(prev => [...prev.slice(-24), { conteudo, configVisual }])
    setFuture([])
    setConteudo(nextConteudo)
    setConfigVisual(nextConfig)
  }

  const handleUndo = () => {
    if (!history.length) return
    const prev = history[history.length - 1]
    setFuture(f => [...f, { conteudo, configVisual }])
    setHistory(h => h.slice(0, -1))
    setConteudo(prev.conteudo)
    setConfigVisual(prev.configVisual)
  }

  const handleRedo = () => {
    if (!future.length) return
    const next = future[future.length - 1]
    setHistory(h => [...h, { conteudo, configVisual }])
    setFuture(f => f.slice(0, -1))
    setConteudo(next.conteudo)
    setConfigVisual(next.configVisual)
  }

  // Auto-save debounce (localStorage + Supabase)
  useEffect(() => {
    try {
      localStorage.setItem(
        `ma_draft_${material.id}`,
        JSON.stringify({ titulo, configVisual, conteudo, updatedAt: Date.now() })
      )
    } catch {}

    const timer = setTimeout(async () => {
      if (!material.id || material.id.startsWith('local-')) return
      try {
        setSaving(true)
        const res = await fetch(`/api/materiais-adaptados/${material.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            titulo,
            config_visual: configVisual,
            conteudo_estruturado: conteudo,
            gabarito,
          }),
        })
        if (res.ok) {
          setLastSavedAt(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))
        }
      } catch {
      } finally {
        setSaving(false)
      }
    }, 1800)

    return () => clearTimeout(timer)
  }, [titulo, configVisual, conteudo, gabarito, material.id])

  const handleManualSave = async (createVersion = true) => {
    try {
      setSaving(true)
      const res = await fetch(`/api/materiais-adaptados/${material.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          titulo,
          config_visual: configVisual,
          conteudo_estruturado: conteudo,
          gabarito,
          criarVersao: createVersion,
          resumoAlteracao: 'Salvamento manual no editor visual',
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao salvar')
      setLastSavedAt(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))
      toast.success('Alterações salvas com histórico de versão!')
      if (onSaved && json.data) onSaved({ ...material, ...json.data, gabarito })
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const updateQuestion = (qId: string, updater: (q: QuestaoAdaptada) => QuestaoAdaptada) => {
    const nextQ = conteudo.questoes.map(q => (q.id === qId ? updater(q) : q))
    pushHistory({ ...conteudo, questoes: nextQ }, configVisual)
  }

  const handleAddQuestion = () => {
    const newId = `q-${Date.now().toString(36)}`
    const contentPages = conteudo.paginas.filter(p => !p.ehCapa)
    const targetPageId = contentPages[contentPages.length - 1]?.id || 'pag-1'
    const newQ: QuestaoAdaptada = {
      id: newId,
      paginaId: targetPageId,
      ordem: conteudo.questoes.length,
      tipoQuestao: 'discursiva',
      enunciado: 'Nova atividade: escreva aqui o enunciado adaptado.',
      espacoResposta: { tipo: 'linhas', linhas: 3, alturaPx: 84 },
      figuras: [],
      dificuldade: 'moderada',
      respostaEsperada: 'Resposta esperada pelo professor.',
    }
    pushHistory({ ...conteudo, questoes: [...conteudo.questoes, newQ] }, configVisual)
    setSelectedQuestionId(newId)
    toast.success('Nova questão adicionada!')
  }

  const handleDeleteQuestion = (qId: string) => {
    if (conteudo.questoes.length <= 1) {
      toast.error('O material precisa ter pelo menos uma questão.')
      return
    }
    const nextQ = conteudo.questoes.filter(q => q.id !== qId).map((q, idx) => ({ ...q, ordem: idx }))
    pushHistory({ ...conteudo, questoes: nextQ }, configVisual)
    setSelectedQuestionId(nextQ[0]?.id || null)
  }

  const handleMoveQuestion = (qId: string, dir: -1 | 1) => {
    const idx = conteudo.questoes.findIndex(q => q.id === qId)
    if (idx < 0) return
    const target = idx + dir
    if (target < 0 || target >= conteudo.questoes.length) return
    const copy = [...conteudo.questoes]
    const [item] = copy.splice(idx, 1)
    copy.splice(target, 0, item)
    pushHistory(
      { ...conteudo, questoes: copy.map((q, i) => ({ ...q, ordem: i })) },
      configVisual
    )
  }

  const handleAddPage = () => {
    const nextNum = conteudo.paginas.length + 1
    const newPage = {
      id: `pag-${Date.now().toString(36)}`,
      numero: nextNum,
      titulo: `Página ${nextNum}`,
      ehCapa: false,
    }
    pushHistory({ ...conteudo, paginas: [...conteudo.paginas, newPage] }, configVisual)
    toast.success('Nova página inserida.')
  }

  const handleDuplicatePage = (pageId: string) => {
    const srcPage = conteudo.paginas.find(p => p.id === pageId)
    if (!srcPage) return
    const newPageId = `pag-dup-${Date.now().toString(36)}`
    const newPage = { ...srcPage, id: newPageId, numero: conteudo.paginas.length + 1, titulo: `${srcPage.titulo || 'Página'} (Cópia)` }
    const duplicatedQs = conteudo.questoes
      .filter(q => q.paginaId === pageId)
      .map((q, i) => ({ ...q, id: `q-dup-${Date.now().toString(36)}-${i}`, paginaId: newPageId }))
    pushHistory(
      {
        ...conteudo,
        paginas: [...conteudo.paginas, newPage],
        questoes: [...conteudo.questoes, ...duplicatedQs],
      },
      configVisual
    )
    toast.success('Página duplicada com suas questões.')
  }

  const handleInsertSvgFigure = (qId: string, preset: { value: CategoriaFigura; label: string; params: Record<string, any> }) => {
    const svg = generatePedagogicalSvg({
      categoria: preset.value,
      parametros: preset.params,
      pretoEBranco: configVisual.modoImpressao === 'preto_branco',
      altoContraste: configVisual.altoContraste,
    })
    updateQuestion(qId, q => ({
      ...q,
      figuras: [
        ...(q.figuras || []),
        {
          id: `fig-${Date.now().toString(36)}`,
          tipoFigura: 'svg_programatico',
          categoria: preset.value,
          svgContent: svg,
          dataUrl: svgToDataUrl(svg),
          larguraPx: 240,
          alturaPx: 150,
          posicao: 'apos_enunciado',
          altText: preset.label,
          parametros: preset.params,
        },
      ],
    }))
    toast.success(`Figura "${preset.label}" inserida!`)
  }

  const handleInsertTable = (qId: string) => {
    updateQuestion(qId, q => ({
      ...q,
      tabelaDados: {
        colunas: ['Coluna 1', 'Coluna 2'],
        linhas: [
          ['Item A', 'Valor 1'],
          ['Item B', 'Valor 2'],
        ],
      },
    }))
    toast.success('Tabela inserida na questão.')
  }

  const handleAiQuestionAction = async (acao: string) => {
    if (!selectedQuestion) return
    setAiBusyAction(acao)
    try {
      const res = await fetch('/api/materiais-adaptados/questao-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          materialId: material.id,
          questao: selectedQuestion,
          acao,
          disciplina: material.disciplina,
          serie: material.serie,
          nivelAdaptacao: material.nivel_adaptacao,
          configVisual,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro na ação de IA')
      updateQuestion(selectedQuestion.id, () => json.data)
      toast.success('Questão atualizada com IA!')
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setAiBusyAction(null)
    }
  }

  const handleExportPdf = async (versao: 'aluno' | 'professor') => {
    setViewMode(versao)
    setExporting(`pdf-${versao}`)
    setTimeout(async () => {
      try {
        const els = pageRefs.current.filter((el): el is HTMLDivElement => el !== null)
        await exportPagesToA4Pdf({
          pageElements: els,
          orientacao: configVisual.orientacao,
          filename: `${titulo}-${versao}`,
        })
        toast.success(`PDF (${versao === 'aluno' ? 'Versão do Aluno' : 'Versão do Professor'}) exportado!`)
      } catch (err: any) {
        toast.error(err.message || 'Erro ao exportar PDF')
      } finally {
        setExporting(null)
      }
    }, 250)
  }

  const handleExportDocx = async (versao: 'aluno' | 'professor') => {
    setExporting(`docx-${versao}`)
    try {
      const res = await fetch('/api/materiais-adaptados/export/docx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          materialId: material.id,
          titulo,
          subtitulo: material.subtitulo,
          disciplina: material.disciplina,
          serie: material.serie,
          turma: material.turma,
          alunoNome: material.aluno_nome_cache,
          conteudo,
          configVisual,
          gabarito,
          versaoDestino: versao,
        }),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.error || 'Erro ao gerar DOCX')
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${titulo.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${versao}.docx`
      a.click()
      URL.revokeObjectURL(url)
      toast.success(`DOCX editável (${versao}) baixado!`)
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setExporting(null)
    }
  }

  const handleStatusChange = async (novoStatus: StatusMaterial, extras?: { compartilharBiblioteca?: boolean; anonimizar?: boolean }) => {
    let comentario = ''
    if (novoStatus === 'correcao_solicitada') {
      comentario = window.prompt('Informe as orientações de correção para o professor:') || ''
      if (!comentario.trim()) return
    }
    try {
      const res = await fetch(`/api/materiais-adaptados/${material.id}/aprovacao`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novoStatus, comentario, ...extras }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setStatus(novoStatus)
      toast.success(`Status atualizado para: ${STATUS_LABELS[novoStatus].label}`)
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const handleShareAnonymized = async () => {
    try {
      const res = await fetch('/api/materiais-adaptados', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          titulo: `${titulo} (Modelo Anonimizado)`,
          subtitulo: material.subtitulo,
          ano_letivo: material.ano_letivo,
          segmento: material.segmento,
          serie: material.serie,
          disciplina: material.disciplina,
          bimestre: material.bimestre,
          conteudo: material.conteudo,
          tipo_material: material.tipo_material,
          nivel_adaptacao: material.nivel_adaptacao,
          config_visual: configVisual,
          conteudo_estruturado: conteudo,
          gabarito,
          eh_anonimizado: true,
          compartilhado_biblioteca: true,
        }),
      })
      if (!res.ok) throw new Error('Falha ao criar cópia anonimizada')
      toast.success('Cópia anonimizada enviada para o Banco de Materiais!')
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const formatText = (txt: string) => {
    if (configVisual.estiloLetra === 'maiuscula' || configVisual.estiloLetra === 'bastao') return txt.toUpperCase()
    if (configVisual.estiloLetra === 'minuscula') return txt.toLowerCase()
    return txt
  }

  // Group questions by page
  const pagesToRender = useMemo(() => {
    const pages = conteudo.paginas.length > 0
      ? conteudo.paginas
      : [{ id: 'pag-1', numero: 1, titulo: 'Página 1', ehCapa: false }]

    const contentPages = pages.filter(p => !p.ehCapa)
    const fallbackPageId = contentPages[0]?.id || pages[0].id

    return pages.map(page => ({
      ...page,
      questoes: page.ehCapa
        ? []
        : conteudo.questoes.filter(q => (q.paginaId || fallbackPageId) === page.id),
    }))
  }, [conteudo])

  const pageWidthMm = configVisual.orientacao === 'paisagem' ? 297 : 210
  const pageHeightMm = configVisual.orientacao === 'paisagem' ? 210 : 297
  pageRefs.current = []

  return (
    <div className="flex flex-col h-[calc(100dvh-20px)] bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
      {/* Print CSS */}
      <style jsx global>{`
        @media print {
          body * { visibility: hidden !important; }
          .a4-print-area, .a4-print-area * { visibility: visible !important; }
          .a4-print-area {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            transform: none !important;
          }
          .a4-page-sheet {
            box-shadow: none !important;
            margin: 0 !important;
            page-break-after: always !important;
            break-after: page !important;
          }
          .no-print { display: none !important; }
        }
      `}</style>

      {/* Top Toolbar */}
      <header className="no-print flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            title="Voltar"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="min-w-0">
            <input
              type="text"
              value={titulo}
              onChange={e => setTitulo(e.target.value)}
              className="font-semibold text-sm sm:text-base bg-transparent border-b border-transparent focus:border-blue-500 focus:outline-none text-slate-900 dark:text-white truncate max-w-[240px] sm:max-w-[360px]"
            />
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <span className={`px-2 py-0.5 rounded-full border font-medium ${STATUS_LABELS[status].cls}`}>
                {STATUS_LABELS[status].label}
              </span>
              <span>{material.disciplina} • {material.serie}</span>
              {saving ? (
                <span className="flex items-center gap-1 text-blue-600"><Loader2 size={11} className="animate-spin" /> Salvando...</span>
              ) : lastSavedAt ? (
                <span>Salvo às {lastSavedAt}</span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={handleUndo} disabled={!history.length} className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40" title="Desfazer">
            <Undo2 size={15} />
          </button>
          <button type="button" onClick={handleRedo} disabled={!future.length} className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40" title="Refazer">
            <Redo2 size={15} />
          </button>

          <div className="hidden sm:flex items-center rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('aluno')}
              className={`px-2.5 py-1 rounded-md font-medium ${viewMode === 'aluno' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
            >
              Versão Aluno
            </button>
            <button
              type="button"
              onClick={() => setViewMode('professor')}
              className={`px-2.5 py-1 rounded-md font-medium ${viewMode === 'professor' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
            >
              Professor + Gabarito
            </button>
            {material.conteudo_original && (
              <button
                type="button"
                onClick={() => setViewMode('comparativo')}
                className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 ${viewMode === 'comparativo' ? 'bg-slate-800 text-white' : 'text-slate-600 dark:text-slate-300'}`}
              >
                <Columns size={13} /> Comparativo
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleManualSave(true)}
            disabled={saving}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90"
          >
            <Save size={14} /> Salvar
          </button>

          {status === 'rascunho' || status === 'correcao_solicitada' ? (
            <button
              type="button"
              onClick={() => handleStatusChange('aguardando_revisao')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium hover:bg-amber-700"
            >
              <Send size={14} /> Enviar p/ Aprovação
            </button>
          ) : null}

          {canReviewOrApprove(userTier) && status !== 'aprovado' && (
            <>
              <button
                type="button"
                onClick={() => handleStatusChange('aprovado', { compartilharBiblioteca: true })}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
              >
                <CheckCircle2 size={14} /> Aprovar
              </button>
              <button
                type="button"
                onClick={() => handleStatusChange('correcao_solicitada')}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-300 text-rose-600 text-xs font-medium hover:bg-rose-50"
              >
                <AlertTriangle size={14} /> Solicitar Correção
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => handleExportPdf(viewMode === 'professor' ? 'professor' : 'aluno')}
            disabled={Boolean(exporting)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {exporting?.startsWith('pdf') ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            PDF
          </button>
          <button
            type="button"
            onClick={() => handleExportDocx(viewMode === 'professor' ? 'professor' : 'aluno')}
            disabled={Boolean(exporting)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {exporting?.startsWith('docx') ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />}
            DOCX
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Printer size={13} /> Imprimir
          </button>
          {material.id_aluno && (
            <button
              type="button"
              onClick={handleShareAnonymized}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 text-blue-700 text-xs font-medium hover:bg-blue-50"
              title="Compartilhar cópia anonimizada na biblioteca"
            >
              <Share2 size={13} /> Anonimizar
            </button>
          )}
        </div>
      </header>

      {/* Mobile Pane Switcher */}
      <div className="lg:hidden no-print flex border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium">
        {(['estrutura', 'documento', 'propriedades'] as const).map(p => (
          <button
            key={p}
            type="button"
            onClick={() => setMobilePane(p)}
            className={`flex-1 py-2 capitalize ${mobilePane === p ? 'border-b-2 border-blue-600 text-blue-600' : 'text-slate-500'}`}
          >
            {p === 'estrutura' ? 'Páginas' : p === 'documento' ? 'Documento A4' : 'Propriedades & IA'}
          </button>
        ))}
      </div>

      {/* 3-Column Editor Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {/* LEFT: Pages & Structure */}
        <aside className={`${mobilePane === 'estrutura' ? 'flex' : 'hidden'} lg:flex flex-col w-full lg:w-64 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-y-auto p-3 space-y-4 no-print`}>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Layers size={14} /> Estrutura
            </h3>
            <button
              type="button"
              onClick={handleAddPage}
              className="text-xs text-blue-600 hover:underline flex items-center gap-1"
            >
              <Plus size={13} /> Página
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={showPageBreaks}
              onChange={e => setShowPageBreaks(e.target.checked)}
              className="rounded"
            />
            Mostrar quebras de página
          </label>

          <div className="space-y-2">
            {pagesToRender.map((page, pIdx) => (
              <div key={page.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 bg-slate-50 dark:bg-slate-950/60">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {page.ehCapa ? 'Capa' : `Página ${pIdx + 1}`}
                  </span>
                  {!page.ehCapa && (
                    <button
                      type="button"
                      onClick={() => handleDuplicatePage(page.id)}
                      className="p-1 text-slate-400 hover:text-blue-600"
                      title="Duplicar página"
                    >
                      <Copy size={12} />
                    </button>
                  )}
                </div>
                {page.questoes.map((q, qIdx) => (
                  <div
                    key={q.id}
                    onClick={() => {
                      setSelectedQuestionId(q.id)
                      setMobilePane('documento')
                    }}
                    className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded text-xs cursor-pointer mb-1 ${
                      selectedQuestionId === q.id
                        ? 'bg-blue-600 text-white'
                        : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="truncate">Q{q.ordem + 1}. {q.enunciado}</span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={e => { e.stopPropagation(); handleMoveQuestion(q.id, -1) }}
                        className="p-0.5 opacity-75 hover:opacity-100"
                        title="Subir"
                      >
                        <MoveUp size={11} />
                      </button>
                      <button
                        type="button"
                        onClick={e => { e.stopPropagation(); handleMoveQuestion(q.id, 1) }}
                        className="p-0.5 opacity-75 hover:opacity-100"
                        title="Descer"
                      >
                        <MoveDown size={11} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={handleAddQuestion}
            className="w-full py-2 rounded-lg border border-dashed border-blue-400 text-blue-600 text-xs font-medium hover:bg-blue-50 dark:hover:bg-blue-950/30 flex items-center justify-center gap-1.5"
          >
            <Plus size={14} /> Inserir Nova Questão
          </button>
        </aside>

        {/* CENTER: Live A4 Document Canvas */}
        <main className={`${mobilePane === 'documento' ? 'flex' : 'hidden'} lg:flex flex-1 flex-col items-center overflow-y-auto bg-slate-200/80 dark:bg-slate-950 p-4 sm:p-6`}>
          <div className="no-print flex items-center gap-3 mb-4 bg-white dark:bg-slate-900 px-3 py-1.5 rounded-full shadow-sm border border-slate-200 dark:border-slate-800 text-xs">
            <span className="text-slate-500">Zoom A4:</span>
            <input
              type="range"
              min={0.45}
              max={1.15}
              step={0.05}
              value={zoom}
              onChange={e => setZoom(Number(e.target.value))}
              className="w-24 accent-blue-600"
            />
            <span className="font-semibold w-10 text-right">{Math.round(zoom * 100)}%</span>
          </div>

          {/* Comparative Original vs Adapted View */}
          {viewMode === 'comparativo' && material.conteudo_original && (
            <div className="w-full max-w-5xl grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                  Páginas Originais do Livro (Preservadas)
                </h4>
                {Array.isArray(material.conteudo_original.paginasFotos) && material.conteudo_original.paginasFotos.length > 0 ? (
                  <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                    {material.conteudo_original.paginasFotos.map((pg: any, idx: number) => (
                      <div key={idx} className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                        <div className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Página {pg.numero || idx + 1} — {pg.nome || 'Livro'}
                        </div>
                        <img src={pg.dataUrl} alt={`Página original ${idx + 1}`} className="w-full h-auto" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <pre className="whitespace-pre-wrap text-xs text-slate-700 dark:text-slate-300 font-sans max-h-[500px] overflow-y-auto">
                    {material.conteudo_original.texto || 'Sem texto extraído.'}
                  </pre>
                )}
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-blue-200 dark:border-blue-800 p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-blue-600 mb-3">
                  Versão Adaptada ({material.nivel_adaptacao.replace(/_/g, ' ')})
                </h4>
                <div className="space-y-3 text-sm max-h-[540px] overflow-y-auto pr-1">
                  {conteudo.questoes.map((q, i) => (
                    <div key={q.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <p className="font-semibold">
                        {q.tipoQuestao === 'explicacao' ? 'Explicação: ' : `${i + 1}. `}{q.enunciado}
                      </p>
                      {q.comandoCurto && <p className="text-xs text-slate-600 mt-1">{q.comandoCurto}</p>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Rendered A4 Pages */}
          <div
            className="a4-print-area flex flex-col items-center gap-6 origin-top"
            style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
          >
            {pagesToRender.map((page, pIdx) => (
              <div
                key={page.id}
                ref={el => { pageRefs.current.push(el) }}
                className={`a4-page-sheet relative shadow-xl transition-all ${
                  configVisual.altoContraste ? 'bg-white text-black border-2 border-black' : 'bg-white text-slate-900'
                }`}
                style={{
                  width: `${pageWidthMm}mm`,
                  minHeight: `${pageHeightMm}mm`,
                  paddingTop: `${configVisual.margemSuperiorMm}mm`,
                  paddingBottom: `${configVisual.margemInferiorMm}mm`,
                  paddingLeft: `${configVisual.margemEsquerdaMm}mm`,
                  paddingRight: `${configVisual.margemDireitaMm}mm`,
                  fontFamily: configVisual.familiaTipografica,
                  fontSize: `${configVisual.tamanhoFontePt}pt`,
                  letterSpacing: `${configVisual.espacamentoLetrasPx}px`,
                  lineHeight: configVisual.espacamentoLinhas,
                  filter: configVisual.modoImpressao === 'preto_branco' ? 'grayscale(100%)' : 'none',
                  outline: showPageBreaks ? '1px dashed #cbd5e1' : 'none',
                }}
              >
                {/* Institutional Header */}
                {configVisual.cabecalhoInstitucional && (
                  <div className="flex items-center justify-between border-b-2 border-slate-300 pb-3 mb-4">
                    <div className="flex items-center gap-3">
                      {configVisual.logotipoColegio && (
                        <div className="w-11 h-11 rounded-lg bg-blue-900 text-white flex items-center justify-center font-bold text-sm shrink-0">
                          CI
                        </div>
                      )}
                      <div>
                        <div className="text-xs font-bold tracking-wider text-blue-900 uppercase">
                          Colégio Impacto • Impacto EDU
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {material.disciplina} • {material.serie} {material.turma ? `(${material.turma})` : ''}
                        </div>
                      </div>
                    </div>
                    {viewMode === 'professor' && (
                      <span className="px-2.5 py-1 rounded bg-indigo-100 text-indigo-800 text-[11px] font-bold uppercase">
                        Versão do Professor
                      </span>
                    )}
                  </div>
                )}

                {page.ehCapa ? (
                  <div className="flex flex-col items-center justify-center text-center min-h-[210mm] space-y-6">
                    <h1 className="text-3xl font-bold text-slate-900">{formatText(titulo)}</h1>
                    {conteudo.subtitulo && (
                      <p className="text-lg text-slate-600">{formatText(conteudo.subtitulo)}</p>
                    )}
                    <div className="w-full max-w-md border-t border-b border-slate-300 py-5 text-left space-y-3 text-base">
                      <p><strong>Estudante:</strong> {material.aluno_nome_cache || '_____________________________________'}</p>
                      <p><strong>Disciplina:</strong> {material.disciplina}</p>
                      <p><strong>Data:</strong> ____ / ____ / ________</p>
                    </div>
                  </div>
                ) : (
                  <>
                    {pIdx === (pagesToRender[0]?.ehCapa ? 1 : 0) && (
                      <div className="mb-5">
                        <h1 className="text-center font-bold mb-2" style={{ fontSize: `${Math.min(48, configVisual.tamanhoFontePt + 4)}pt` }}>
                          {formatText(titulo)}
                        </h1>
                        <div className="flex justify-between text-sm border-b border-slate-200 pb-2 mb-3">
                          <span>Nome: {material.aluno_nome_cache || '__________________________________'}</span>
                          <span>Data: ____/____/______</span>
                        </div>
                        {conteudo.instrucoesGerais && (
                          <div
                            contentEditable
                            suppressContentEditableWarning
                            onBlur={e => pushHistory({ ...conteudo, instrucoesGerais: e.currentTarget.textContent || '' }, configVisual)}
                            className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 outline-blue-500"
                          >
                            {formatText(conteudo.instrucoesGerais)}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Questions & Didactic Explanation Blocks */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: `${configVisual.espacamentoQuestoesPx}px` }}>
                      {page.questoes.map(q => {
                        const isSelected = selectedQuestionId === q.id
                        const isExplicacao = q.tipoQuestao === 'explicacao'
                        const questionNumber = conteudo.questoes
                          .slice(0, q.ordem + 1)
                          .filter(item => item.tipoQuestao !== 'explicacao').length

                        return (
                          <div
                            key={q.id}
                            onClick={() => setSelectedQuestionId(q.id)}
                            className={`rounded-lg p-3 transition cursor-pointer break-inside-avoid ${
                              isExplicacao
                                ? 'bg-blue-50/70 border-2 border-blue-200'
                                : isSelected
                                  ? 'ring-2 ring-blue-500 bg-blue-50/20'
                                  : 'hover:bg-slate-50/60'
                            } ${isSelected && isExplicacao ? 'ring-2 ring-blue-600' : ''}`}
                          >
                            {isExplicacao && (
                              <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700 mb-1">
                                Explicação Didática
                              </div>
                            )}
                            <div
                              contentEditable
                              suppressContentEditableWarning
                              onBlur={e =>
                                updateQuestion(q.id, cur => ({
                                  ...cur,
                                  enunciado: e.currentTarget.textContent?.replace(/^\d+\.\s*/, '') || cur.enunciado,
                                }))
                              }
                              className={`font-semibold outline-blue-500 mb-2 ${isExplicacao ? 'text-blue-950' : ''}`}
                            >
                              {isExplicacao ? formatText(q.enunciado) : `${questionNumber}. ${formatText(q.enunciado)}`}
                            </div>

                            {Array.isArray(q.pontosChave) && q.pontosChave.length > 0 && (
                              <ul className="list-disc list-inside space-y-1 mb-2 text-slate-800">
                                {q.pontosChave.map((ponto, pi) => (
                                  <li key={pi}>{formatText(ponto)}</li>
                                ))}
                              </ul>
                            )}

                            {q.exemploResolvido && (
                              <div className="p-2.5 rounded-lg bg-white border border-blue-200 text-slate-800 mb-2">
                                <span className="font-bold text-blue-800">Exemplo resolvido: </span>
                                {formatText(q.exemploResolvido)}
                              </div>
                            )}

                            {q.comandoCurto && (
                              <p className="text-slate-700 mb-2">{formatText(q.comandoCurto)}</p>
                            )}

                            {Array.isArray(q.etapas) && q.etapas.length > 0 && (
                              <ol className="list-decimal list-inside space-y-1 mb-2 pl-2 text-slate-800">
                                {q.etapas.map((et, i) => (
                                  <li key={i}>{formatText(et)}</li>
                                ))}
                              </ol>
                            )}

                            {/* Figures */}
                            {Array.isArray(q.figuras) && q.figuras.length > 0 && (
                              <div className="flex flex-wrap items-center justify-center gap-4 my-3">
                                {q.figuras.map(fig => (
                                  <div key={fig.id} className="relative group border border-transparent hover:border-blue-300 rounded p-1">
                                    {fig.svgContent ? (
                                      <div
                                        style={{ width: `${fig.larguraPx}px`, maxWidth: '100%' }}
                                        className="[&>svg]:w-full [&>svg]:h-auto"
                                        dangerouslySetInnerHTML={{ __html: fig.svgContent }}
                                      />
                                    ) : fig.dataUrl ? (
                                      <img
                                        src={fig.dataUrl}
                                        alt={fig.altText}
                                        style={{ width: `${fig.larguraPx}px`, maxHeight: `${fig.alturaPx}px`, objectFit: 'contain' }}
                                      />
                                    ) : null}
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Table */}
                            {q.tabelaDados && (
                              <table className="w-full border-collapse border border-slate-400 my-3 text-sm">
                                <thead>
                                  <tr className="bg-slate-100">
                                    {q.tabelaDados.colunas.map((col, ci) => (
                                      <th key={ci} className="border border-slate-400 px-2 py-1 text-left">{col}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {q.tabelaDados.linhas.map((row, ri) => (
                                    <tr key={ri}>
                                      {row.map((cell, ci) => (
                                        <td key={ci} className="border border-slate-400 px-2 py-1">{cell}</td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}

                            {/* Multiple Choice */}
                            {Array.isArray(q.alternativas) && q.alternativas.length > 0 && (
                              <div className="space-y-1.5 pl-2 mt-2">
                                {q.alternativas.map(alt => (
                                  <div key={alt.id} className="flex items-start gap-2">
                                    <span className="inline-block w-5 h-5 rounded-full border-2 border-slate-500 shrink-0 mt-0.5 text-center text-xs leading-4">
                                      {viewMode === 'professor' && alt.correta ? '✓' : ''}
                                    </span>
                                    <span className={viewMode === 'professor' && alt.correta ? 'font-bold text-emerald-700' : ''}>
                                      {alt.letra}) {formatText(alt.texto)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Matching Columns */}
                            {Array.isArray(q.colunasLigar) && q.colunasLigar.length > 0 && (
                              <div className="grid grid-cols-2 gap-6 mt-3 pl-2">
                                <div className="space-y-2">
                                  {q.colunasLigar.map((p, idx) => (
                                    <div key={p.id} className="p-1.5 border border-slate-300 rounded">
                                      {idx + 1}. {formatText(p.esquerda)}
                                    </div>
                                  ))}
                                </div>
                                <div className="space-y-2">
                                  {q.colunasLigar.map(p => (
                                    <div key={p.id} className="p-1.5 border border-slate-300 rounded">
                                      ( &nbsp; ) {formatText(p.direita)}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Answer Space */}
                            {!isExplicacao && (!q.alternativas || q.alternativas.length === 0) && q.espacoResposta?.tipo !== 'sem_espaco' && (
                              <div className="mt-3 space-y-3">
                                {q.espacoResposta?.tipo === 'caixa' ? (
                                  <div
                                    className="w-full rounded-lg border-2 border-slate-400"
                                    style={{ height: `${q.espacoResposta.alturaPx || 96}px` }}
                                  />
                                ) : (
                                  Array.from({ length: Math.max(1, q.espacoResposta?.linhas || 3) }).map((_, li) => (
                                    <div
                                      key={li}
                                      className={`w-full border-b ${
                                        configVisual.linhasAuxiliaresEscrita
                                          ? 'border-b-2 border-slate-400 pt-5 relative after:content-[""] after:absolute after:inset-x-0 after:top-2.5 after:border-b after:border-dashed after:border-slate-300'
                                          : 'border-slate-400 pt-6'
                                      }`}
                                    />
                                  ))
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </>
                )}

                {/* Page Footer */}
                {configVisual.numeracaoPaginas && (
                  <div className="absolute bottom-3 left-6 right-6 flex justify-between text-[10px] text-slate-400 border-t border-slate-200 pt-1">
                    <span>{material.disciplina} • Material Adaptado</span>
                    <span>Página {pIdx + 1} de {pagesToRender.length}</span>
                  </div>
                )}
              </div>
            ))}

            {/* Teacher Version Gabarito Page */}
            {viewMode === 'professor' && gabarito && (
              <div
                ref={el => { pageRefs.current.push(el) }}
                className="a4-page-sheet bg-white text-slate-900 shadow-xl p-10"
                style={{ width: `${pageWidthMm}mm`, minHeight: `${pageHeightMm}mm` }}
              >
                <h2 className="text-xl font-bold text-indigo-900 border-b-2 border-indigo-200 pb-2 mb-4">
                  Gabarito e Orientações Pedagógicas (Uso Exclusivo do Professor)
                </h2>
                <div className="space-y-3 mb-6">
                  {gabarito.respostasCompletas.map(r => (
                    <div key={r.questaoId} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm">
                      <p className="font-bold text-slate-900">Questão {r.numeroQuestao}: {r.respostaCorreta}</p>
                      {r.explicacao && <p className="text-slate-600 mt-1">{r.explicacao}</p>}
                    </div>
                  ))}
                </div>
                <div className="space-y-3 text-sm">
                  <div><strong className="text-indigo-900">Orientações de Aplicação:</strong> {gabarito.orientacoesAplicacao}</div>
                  <div><strong className="text-indigo-900">Sugestões de Mediação:</strong> {gabarito.sugestoesMediacao}</div>
                  <div><strong className="text-indigo-900">Critérios de Avaliação:</strong> {gabarito.criteriosAvaliacao}</div>
                  <div><strong className="text-indigo-900">Recursos Complementares:</strong> {gabarito.recursosComplementares}</div>
                  <div><strong className="text-indigo-900">Acompanhamento da Evolução:</strong> {gabarito.acompanhamentoEvolucao}</div>
                </div>
              </div>
            )}
          </div>
        </main>

        {/* RIGHT: Properties & Smart AI Commands */}
        <aside className={`${mobilePane === 'propriedades' ? 'flex' : 'hidden'} lg:flex flex-col w-full lg:w-80 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden no-print`}>
          <div className="flex border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
            {[
              { id: 'elemento', label: 'Elemento' },
              { id: 'ia', label: 'Comandos IA' },
              { id: 'visual', label: 'Diagramação' },
            ].map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRightTab(t.id as any)}
                className={`flex-1 py-2.5 ${rightTab === t.id ? 'border-b-2 border-blue-600 text-blue-600' : 'text-slate-500'}`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {rightTab === 'visual' ? (
              <ConfigVisualPanel
                config={configVisual}
                onChange={next => pushHistory(conteudo, next)}
                compact
              />
            ) : !selectedQuestion ? (
              <div className="text-xs text-slate-500 text-center py-8">
                Selecione uma questão no documento para editar suas propriedades ou aplicar comandos de IA.
              </div>
            ) : rightTab === 'ia' ? (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-500">
                  Ações inteligentes aplicam-se somente à <strong>Questão {selectedQuestion.ordem + 1}</strong>:
                </p>
                {[
                  { id: 'simplificar', label: 'Simplificar enunciado' },
                  { id: 'reduzir_dificuldade', label: 'Reduzir dificuldade' },
                  { id: 'aumentar_dificuldade', label: 'Aumentar dificuldade' },
                  { id: 'apoio_visual', label: 'Adicionar apoio visual' },
                  { id: 'reescrever', label: 'Reescrever questão' },
                  { id: 'questao_semelhante', label: 'Criar questão semelhante' },
                  { id: 'transformar_mc', label: 'Transformar em múltipla escolha' },
                  { id: 'transformar_associacao', label: 'Transformar em associação' },
                  { id: 'gerar_imagem', label: 'Gerar nova imagem (IA)' },
                ].map(cmd => (
                  <button
                    key={cmd.id}
                    type="button"
                    disabled={Boolean(aiBusyAction)}
                    onClick={() => handleAiQuestionAction(cmd.id)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 text-xs font-medium text-left transition"
                  >
                    <span className="flex items-center gap-2">
                      <Wand2 size={13} className="text-blue-600" />
                      {cmd.label}
                    </span>
                    {aiBusyAction === cmd.id && <Loader2 size={13} className="animate-spin text-blue-600" />}
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 dark:text-slate-100">
                    Questão {selectedQuestion.ordem + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteQuestion(selectedQuestion.id)}
                    className="text-rose-600 hover:underline flex items-center gap-1"
                  >
                    <Trash2 size={13} /> Excluir
                  </button>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Espaço para resposta
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={selectedQuestion.espacoResposta?.tipo || 'linhas'}
                      onChange={e =>
                        updateQuestion(selectedQuestion.id, q => ({
                          ...q,
                          espacoResposta: { ...q.espacoResposta, tipo: e.target.value as any },
                        }))
                      }
                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
                    >
                      <option value="linhas">Linhas</option>
                      <option value="caixa">Caixa de resposta</option>
                      <option value="sem_espaco">Sem espaço</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={selectedQuestion.espacoResposta?.linhas || 3}
                      onChange={e =>
                        updateQuestion(selectedQuestion.id, q => ({
                          ...q,
                          espacoResposta: {
                            ...q.espacoResposta,
                            linhas: Number(e.target.value) || 3,
                            alturaPx: (Number(e.target.value) || 3) * 28,
                          },
                        }))
                      }
                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
                    />
                  </div>
                </div>

                {/* Figures management */}
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Figuras na questão ({selectedQuestion.figuras?.length || 0})
                  </label>
                  {selectedQuestion.figuras?.map(fig => (
                    <div key={fig.id} className="p-2 rounded border border-slate-200 dark:border-slate-700 mb-2 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="truncate font-medium">{fig.altText}</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateQuestion(selectedQuestion.id, q => ({
                              ...q,
                              figuras: q.figuras.filter(f => f.id !== fig.id),
                            }))
                          }
                          className="text-rose-500"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span>Largura: {fig.larguraPx}px</span>
                        <input
                          type="range"
                          min={100}
                          max={460}
                          value={fig.larguraPx}
                          onChange={e =>
                            updateQuestion(selectedQuestion.id, q => ({
                              ...q,
                              figuras: q.figuras.map(f =>
                                f.id === fig.id ? { ...f, larguraPx: Number(e.target.value) } : f
                              ),
                            }))
                          }
                          className="flex-1 accent-blue-600"
                        />
                      </div>
                    </div>
                  ))}

                  <select
                    defaultValue=""
                    onChange={e => {
                      const preset = SVG_PRESET_CATEGORIES.find(p => p.value === e.target.value)
                      if (preset) handleInsertSvgFigure(selectedQuestion.id, preset)
                      e.target.value = ''
                    }}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  >
                    <option value="" disabled>+ Inserir figura pedagógica SVG...</option>
                    {SVG_PRESET_CATEGORIES.map(p => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => handleInsertTable(selectedQuestion.id)}
                  className="w-full py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 font-medium"
                >
                  <TableIcon size={13} /> Inserir Tabela na Questão
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}

'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  HelpCircle,
  Info,
  Layers,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ScrollText,
  Search,
  Settings,
  Sliders,
  Sparkles,
  Tag,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import * as XLSX from 'xlsx'
import { toast } from 'sonner'
import { usePedagogicoData, useGlobalData } from '@/lib/dataContext'
import { useApp } from '@/lib/context'
import { useApiQuery } from '@/hooks/useApi'
import { CardSkeleton } from '@/components/skeletons/CardSkeleton'
import { TableSkeleton } from '@/components/skeletons/TableSkeleton'
import { UpdatingIndicator } from '@/components/skeletons/States'
import {
  type AlunoAtaRow,
  ATA_GLOBAL_CONFIG_KEY,
  type AtaAssinatura,
  type AtaCabecalhoConfig,
  type AtaDisciplinaItem,
  type AtaGlobalConfig,
  type AtaGradeKeyConfig,
  type AtaRegraAprovacao,
  type AtaRodapeConfig,
  type AtaStatusOption,
  type AtaTurmaOverride,
  ataTurmaConfigKey,
  buildAtaRowsForTurma,
  DEFAULT_ATA_GLOBAL_CONFIG,
  mergeAtaGlobalConfig,
  normStr,
  resolveCabecalhoParaTurma,
  resolveDisciplinasParaTurma,
  resolveTurmaMeta,
} from '@/lib/ataResultadosEngine'
import { AtaDocumentoPreview } from '@/components/academico/ata-resultados/AtaDocumentoPreview'
import {
  AtaCabecalhoRodapeModal,
  AtaDisciplinasModal,
  AtaRegrasModal,
  AtaStatusModal,
} from '@/components/academico/ata-resultados/AtaConfigModals'

const SEG_COLORS: Record<string, string> = {
  EI: '#ec4899',
  EF1: '#3b82f6',
  EF2: '#8b5cf6',
  EM: '#10b981',
  EJA: '#f59e0b',
}

const LOCAL_GLOBAL_KEY = 'impacto_ata_resultados_global_v1'

export default function AtaResultadosPage() {
  const {
    turmas = [],
    cfgCalendarioLetivo = [],
    cfgNiveisEnsino = [],
    cfgSeries = [],
    cfgDisciplinas = [],
  } = usePedagogicoData()
  const { logSystemAction } = useGlobalData()
  const { currentUser } = useApp()
  const usuarioAtual = currentUser?.nome || 'Usuário'

  // ── Navegação Ano -> Turma ──────────────────────────────────────────────────
  const [anoLetivoSel, setAnoLetivoSel] = useState<number | null>(null)
  const [turmaSelId, setTurmaSelId] = useState<string | null>(null)
  const [filtroBuscaTurma, setFiltroBuscaTurma] = useState('')
  const [filtroSegTurma, setFiltroSegTurma] = useState('todos')

  // ── Configuração Global da Ata ──────────────────────────────────────────────
  const [globalConfig, setGlobalConfig] = useState<AtaGlobalConfig>(DEFAULT_ATA_GLOBAL_CONFIG)
  const [loadingGlobalCfg, setLoadingGlobalCfg] = useState(true)

  // ── Override / Edições da Turma Atual ───────────────────────────────────────
  const [turmaOverride, setTurmaOverride] = useState<AtaTurmaOverride | null>(null)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [savingAta, setSavingAta] = useState(false)

  // ── Datas de Apuração e Encerramento para a Ata atual ───────────────────────
  const [dataAberturaIso, setDataAberturaIso] = useState<string>('')
  const [dataEncerramentoIso, setDataEncerramentoIso] = useState<string>('')

  // ── Modais de Configuração ──────────────────────────────────────────────────
  const [modalDisciplinasOpen, setModalDisciplinasOpen] = useState(false)
  const [modalCabecalhoOpen, setModalCabecalhoOpen] = useState(false)
  const [modalStatusOpen, setModalStatusOpen] = useState(false)
  const [modalRegrasOpen, setModalRegrasOpen] = useState(false)

  // ── Workspace da Turma ──────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<'conferencia' | 'documento'>('conferencia')
  const [buscaAluno, setBuscaAluno] = useState('')
  const [filtroResultado, setFiltroResultado] = useState<string>('todos')
  const [mostrarFonteNotas, setMostrarFonteNotas] = useState(false)
  const [editingCell, setEditingCell] = useState<{ alunoId: string; discId: string; val: string } | null>(null)
  const [novoAlunoNome, setNovoAlunoNome] = useState('')
  const [showAddAlunoBox, setShowAddAlunoBox] = useState(false)
  const printSheetRef = useRef<HTMLDivElement | null>(null)

  // Carrega Config Global do Supabase (com cache local)
  useEffect(() => {
    try {
      const cached = localStorage.getItem(LOCAL_GLOBAL_KEY)
      if (cached) {
        setGlobalConfig(mergeAtaGlobalConfig(JSON.parse(cached)))
      }
    } catch {}

    let cancelled = false
    fetch(`/api/configuracoes?chave=${encodeURIComponent(ATA_GLOBAL_CONFIG_KEY)}`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((res) => {
        if (cancelled) return
        if (res?.valor) {
          const merged = mergeAtaGlobalConfig(res.valor)
          setGlobalConfig(merged)
          try {
            localStorage.setItem(LOCAL_GLOBAL_KEY, JSON.stringify(merged))
          } catch {}
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingGlobalCfg(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  const saveGlobalConfig = useCallback(async (nextCfg: AtaGlobalConfig, msg = 'Configuração salva!') => {
    setGlobalConfig(nextCfg)
    try {
      localStorage.setItem(LOCAL_GLOBAL_KEY, JSON.stringify(nextCfg))
    } catch {}
    try {
      const res = await fetch('/api/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chave: ATA_GLOBAL_CONFIG_KEY, valor: nextCfg }),
      })
      if (!res.ok) throw new Error('Falha ao salvar configuração')
      toast.success(msg)
    } catch (e: any) {
      toast.error(e?.message || 'Erro ao salvar configuração no servidor')
    }
  }, [])

  // Anos disponíveis
  const anosDisponiveis = useMemo(() => {
    const anosCal = (cfgCalendarioLetivo || []).map((c: any) => Number(c.ano)).filter((n) => !isNaN(n) && n > 0)
    const anosTurmas = (turmas || []).map((t: any) => Number(t.ano)).filter((n) => !isNaN(n) && n > 0)
    const merged = Array.from(new Set([...anosCal, ...anosTurmas])).sort((a, b) => b - a)
    if (merged.length === 0) return [new Date().getFullYear()]
    return merged
  }, [cfgCalendarioLetivo, turmas])

  const anoVigente = useMemo(
    () => (cfgCalendarioLetivo || []).find((c: any) => c.isVigente)?.ano,
    [cfgCalendarioLetivo]
  )

  const turmasDoAno = useMemo(() => {
    if (!anoLetivoSel) return []
    return (turmas || [])
      .filter((t: any) => String(t.ano) === String(anoLetivoSel))
      .sort((a: any, b: any) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'))
  }, [turmas, anoLetivoSel])

  const turmasFiltradas = useMemo(() => {
    return turmasDoAno.filter((t: any) => {
      const q = normStr(filtroBuscaTurma)
      const matchBusca =
        !q ||
        normStr(t.nome).includes(q) ||
        normStr(t.serie).includes(q) ||
        normStr(t.turno).includes(q)
      const seg = String((t as any).dados?.segmento || (t as any).segmento || '').trim()
      const matchSeg =
        filtroSegTurma === 'todos' || normStr(seg) === normStr(filtroSegTurma)
      return matchBusca && matchSeg
    })
  }, [turmasDoAno, filtroBuscaTurma, filtroSegTurma])

  // Verifica quais turmas do ano já possuem Ata salva
  const savedKeysQueryParam = useMemo(() => {
    if (!anoLetivoSel || turmasDoAno.length === 0) return ''
    return turmasDoAno.map((t: any) => ataTurmaConfigKey(anoLetivoSel, t.id)).join(',')
  }, [anoLetivoSel, turmasDoAno])

  const { data: savedAtasMap, refetch: refetchSavedAtas } = useApiQuery<Record<string, any>>(
    ['atas-salvas-ano', String(anoLetivoSel || '')],
    `/api/configuracoes?chaves=${encodeURIComponent(savedKeysQueryParam)}`,
    undefined,
    { enabled: Boolean(savedKeysQueryParam), staleTime: 20000 }
  )

  const turmaObj = useMemo(
    () => (turmaSelId ? turmasDoAno.find((t: any) => String(t.id) === String(turmaSelId)) : null),
    [turmasDoAno, turmaSelId]
  )

  // Inicializa datas sugestivas ao selecionar ano/turma
  useEffect(() => {
    if (!anoLetivoSel) return
    setDataAberturaIso(`${anoLetivoSel}-12-19`)
    const today = new Date()
    const nextYear = Number(anoLetivoSel) < today.getFullYear() ? `${Number(anoLetivoSel) + 1}-01-20` : today.toISOString().slice(0, 10)
    setDataEncerramentoIso(nextYear)
  }, [anoLetivoSel, turmaSelId])

  // Carrega override salvo da turma ao abrir uma turma
  useEffect(() => {
    if (!turmaObj?.id || !anoLetivoSel) {
      setTurmaOverride(null)
      setHasUnsavedChanges(false)
      return
    }
    const key = ataTurmaConfigKey(anoLetivoSel, turmaObj.id)
    setBuscaAluno('')
    setFiltroResultado('todos')
    setEditingCell(null)
    setShowAddAlunoBox(false)

    let cancelled = false
    fetch(`/api/configuracoes?chave=${encodeURIComponent(key)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((res) => {
        if (cancelled) return
        if (res?.valor && typeof res.valor === 'object') {
          setTurmaOverride(res.valor)
        } else {
          setTurmaOverride({
            turmaId: String(turmaObj.id),
            ano: anoLetivoSel,
            notasManuais: {},
            resultadosManuais: {},
          })
        }
        setHasUnsavedChanges(false)
      })
      .catch(() => {
        if (!cancelled) {
          setTurmaOverride({
            turmaId: String(turmaObj.id),
            ano: anoLetivoSel,
            notasManuais: {},
            resultadosManuais: {},
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [turmaObj?.id, anoLetivoSel])

  // Carrega Alunos (incluindo inativos) + Boletins de Acadêmico > Notas da turma no ano
  const {
    data: ataApiData,
    isLoading: loadingAtaData,
    isFetching: fetchingAtaData,
    refetch: refetchAtaData,
  } = useApiQuery<{
    turma: any
    ano: string
    alunos: any[]
    disciplinasDetectadas: string[]
  }>(
    ['ata-resultados-turma', String(anoLetivoSel || ''), String(turmaObj?.id || '')],
    `/api/academico/ata-resultados?turma_id=${encodeURIComponent(turmaObj?.id || '')}&ano=${encodeURIComponent(String(anoLetivoSel || ''))}`,
    undefined,
    { enabled: Boolean(turmaObj?.id && anoLetivoSel), noCache: true }
  )

  const alunosTurma = ataApiData?.alunos || []
  const disciplinasDetectadas = ataApiData?.disciplinasDetectadas || []

  // Disciplinas efetivas da Ata da turma
  const { disciplinas: disciplinasAtivas, source: disciplinasSource } = useMemo(() => {
    if (!turmaObj) return { disciplinas: [] as AtaDisciplinaItem[], source: 'erp_padrao' as const }
    return resolveDisciplinasParaTurma({
      turma: turmaObj,
      gradesPorSerieSegmento: globalConfig.gradesPorSerieSegmento,
      disciplinasOverride: turmaOverride?.disciplinasOverride,
      disciplinasDetectadas,
      cfgDisciplinas,
      cfgNiveisEnsino,
    })
  }, [turmaObj, globalConfig.gradesPorSerieSegmento, turmaOverride?.disciplinasOverride, disciplinasDetectadas, cfgDisciplinas, cfgNiveisEnsino])

  // Metadados da turma (Série, Segmento, Turno, Letra)
  const turmaMeta = useMemo(
    () => (turmaObj ? resolveTurmaMeta(turmaObj, cfgNiveisEnsino, cfgSeries) : null),
    [turmaObj, cfgNiveisEnsino, cfgSeries]
  )

  // Linhas calculadas da Ata
  const ataRows: AlunoAtaRow[] = useMemo(() => {
    if (!turmaObj) return []
    return buildAtaRowsForTurma({
      alunos: alunosTurma,
      disciplinas: disciplinasAtivas,
      globalConfig,
      turmaOverride,
      turma: turmaObj,
      cfgNiveisEnsino,
      cfgSeries,
    })
  }, [turmaObj, alunosTurma, disciplinasAtivas, globalConfig, turmaOverride, cfgNiveisEnsino, cfgSeries])

  // Estatísticas para os KPIs
  const resumoCounts = useMemo(() => {
    const map = new Map<string, { label: string; count: number; corBg: string; corTexto: string; corBorda: string }>()
    for (const r of ataRows) {
      const key = r.resultadoFinal
      const prev = map.get(key)
      if (prev) {
        prev.count += 1
      } else {
        map.set(key, {
          label: key,
          count: 1,
          corBg: r.statusMeta.corBg,
          corTexto: r.statusMeta.corTexto,
          corBorda: r.statusMeta.corBorda,
        })
      }
    }
    return Array.from(map.values())
  }, [ataRows])

  // Linhas filtradas para Conferência
  const rowsFiltradas = useMemo(() => {
    const q = normStr(buscaAluno)
    return ataRows.filter((r) => {
      if (q && !normStr(r.nome).includes(q) && !normStr(r.matricula).includes(q)) {
        return false
      }
      if (filtroResultado !== 'todos' && r.resultadoFinal !== filtroResultado) {
        return false
      }
      return true
    })
  }, [ataRows, buscaAluno, filtroResultado])

  // Cabeçalho, Rodapé e Assinaturas efetivos (resolvidos por segmento/perfil + override da turma)
  const resolvedCabecalho = useMemo(
    () =>
      resolveCabecalhoParaTurma({
        turma: turmaObj,
        globalConfig,
        turmaOverride,
        cfgNiveisEnsino,
      }),
    [turmaObj, globalConfig, turmaOverride, cfgNiveisEnsino]
  )
  const effectiveCabecalho: AtaCabecalhoConfig = resolvedCabecalho.cabecalho
  const handleSelectCabecalhoTurma = useCallback(
    (perfilIdOrEmpty: string) => {
      if (!turmaObj?.id || !anoLetivoSel) return
      setTurmaOverride((prev) => {
        const next: AtaTurmaOverride = {
          ...(prev || {
            turmaId: String(turmaObj.id),
            ano: anoLetivoSel,
            notasManuais: {},
            resultadosManuais: {},
          }),
          cabecalhoIdOverride: perfilIdOrEmpty || null,
        }
        delete next.cabecalhoOverride
        return next
      })
      setHasUnsavedChanges(true)
    },
    [turmaObj?.id, anoLetivoSel]
  )
  const effectiveRodape: AtaRodapeConfig = useMemo(
    () => ({ ...globalConfig.rodape, ...(turmaOverride?.rodapeOverride || {}) }),
    [globalConfig.rodape, turmaOverride?.rodapeOverride]
  )
  const effectiveAssinaturas: AtaAssinatura[] = useMemo(
    () =>
      turmaOverride?.assinaturasOverride && turmaOverride.assinaturasOverride.length > 0
        ? turmaOverride.assinaturasOverride
        : globalConfig.assinaturas,
    [globalConfig.assinaturas, turmaOverride?.assinaturasOverride]
  )
  const effectiveOrientacao =
    turmaOverride?.orientacaoOverride ||
    (disciplinasAtivas.length >= 16 ? 'landscape' : globalConfig.orientacaoImpressao)
  const effectiveFontePx = turmaOverride?.fonteTabelaOverride || globalConfig.fonteTabelaPx

  // ── Salvar Ata da Turma ─────────────────────────────────────────────────────
  const persistTurmaOverride = async (overrideToSave: AtaTurmaOverride, msg = 'Ata da turma salva com sucesso!') => {
    if (!turmaObj?.id || !anoLetivoSel) return
    setSavingAta(true)
    try {
      const payload: AtaTurmaOverride = {
        ...overrideToSave,
        turmaId: String(turmaObj.id),
        ano: anoLetivoSel,
        updatedAt: new Date().toISOString(),
        updatedBy: usuarioAtual,
      }
      const res = await fetch('/api/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chave: ataTurmaConfigKey(anoLetivoSel, turmaObj.id),
          valor: payload,
        }),
      })
      if (!res.ok) throw new Error('Falha ao salvar Ata no servidor')
      setTurmaOverride(payload)
      setHasUnsavedChanges(false)
      refetchSavedAtas()
      logSystemAction(
        'Acadêmico (Ata de Resultados)',
        'Edição',
        `Salvou Ata de Resultados da turma ${turmaObj.nome} (${anoLetivoSel})`,
        { turmaId: turmaObj.id, ano: anoLetivoSel }
      )
      toast.success(msg)
    } catch (e: any) {
      toast.error(e?.message || 'Erro ao salvar Ata')
    } finally {
      setSavingAta(false)
    }
  }

  // ── Handlers de Edição na Conferência ───────────────────────────────────────
  const handleCommitNotaEdit = (alunoId: string, discId: string, newVal: string) => {
    setTurmaOverride((prev) => {
      const base = prev || {
        turmaId: String(turmaObj?.id || ''),
        ano: anoLetivoSel || new Date().getFullYear(),
        notasManuais: {},
        resultadosManuais: {},
      }
      const nextNotasAluno = { ...(base.notasManuais[alunoId] || {}), [discId]: newVal }
      return {
        ...base,
        notasManuais: { ...base.notasManuais, [alunoId]: nextNotasAluno },
      }
    })
    setHasUnsavedChanges(true)
    setEditingCell(null)
  }

  const handleResetNotaCell = (alunoId: string, discId: string) => {
    setTurmaOverride((prev) => {
      if (!prev) return prev
      const alunoNotas = { ...(prev.notasManuais[alunoId] || {}) }
      delete alunoNotas[discId]
      const nextMap = { ...prev.notasManuais }
      if (Object.keys(alunoNotas).length === 0) delete nextMap[alunoId]
      else nextMap[alunoId] = alunoNotas
      return { ...prev, notasManuais: nextMap }
    })
    setHasUnsavedChanges(true)
  }

  const handleChangeResultadoManual = (alunoId: string, val: string) => {
    setTurmaOverride((prev) => {
      const base = prev || {
        turmaId: String(turmaObj?.id || ''),
        ano: anoLetivoSel || new Date().getFullYear(),
        notasManuais: {},
        resultadosManuais: {},
      }
      const nextRes = { ...(base.resultadosManuais || {}) }
      if (val === '__AUTO__') delete nextRes[alunoId]
      else nextRes[alunoId] = val
      return { ...base, resultadosManuais: nextRes }
    })
    setHasUnsavedChanges(true)
  }

  const handleRecalcularTudo = () => {
    setTurmaOverride((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        notasManuais: {},
        resultadosManuais: {},
      }
    })
    setHasUnsavedChanges(true)
    toast.info('Notas e resultados recalculados automaticamente a partir de Acadêmico > Notas.')
  }

  const handleAddAlunoManual = () => {
    const nome = novoAlunoNome.trim()
    if (!nome) return
    setTurmaOverride((prev) => {
      const base = prev || {
        turmaId: String(turmaObj?.id || ''),
        ano: anoLetivoSel || new Date().getFullYear(),
        notasManuais: {},
        resultadosManuais: {},
      }
      return {
        ...base,
        alunosExtras: [
          ...(base.alunosExtras || []),
          { id: `manual-${Date.now()}`, nome, status: 'ativo' },
        ],
      }
    })
    setNovoAlunoNome('')
    setShowAddAlunoBox(false)
    setHasUnsavedChanges(true)
  }

  // ── Exportar XLSX ───────────────────────────────────────────────────────────
  const handleExportExcel = () => {
    if (!turmaObj || ataRows.length === 0) return
    const headers = [
      'Nº Chamada',
      'Nomes',
      ...disciplinasAtivas.map((d) => d.nome),
      'Resultado Final',
    ]
    const dataRows = ataRows.map((row) => [
      row.numeroChamada,
      row.nome,
      ...disciplinasAtivas.map((d) => row.notasPorDisciplina[d.id]?.valorDisplay || globalConfig.regraAprovacao.simboloVazio),
      row.resultadoFinal,
    ])
    const sheetData = [
      [effectiveCabecalho.nomeEscola],
      [`${effectiveCabecalho.titulo} — Ano Letivo de ${anoLetivoSel}`],
      [`Turma: ${turmaObj.nome} | Série: ${turmaMeta?.serie || ''} | Turno: ${turmaMeta?.turno || ''}`],
      [],
      headers,
      ...dataRows,
    ]
    const ws = XLSX.utils.aoa_to_sheet(sheetData)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Ata de Resultados')
    XLSX.writeFile(wb, `Ata_Resultados_${turmaObj.nome.replace(/[^a-zA-Z0-9_-]/g, '_')}_${anoLetivoSel}.xlsx`)
    toast.success('Planilha Excel exportada!')
  }

  const handlePrint = () => {
    const sheetEl = printSheetRef.current
    if (!sheetEl) {
      window.print()
      return
    }
    try {
      let iframe = document.getElementById('ata-resultados-print-frame') as HTMLIFrameElement | null
      if (!iframe) {
        iframe = document.createElement('iframe')
        iframe.id = 'ata-resultados-print-frame'
        iframe.style.position = 'fixed'
        iframe.style.right = '0'
        iframe.style.bottom = '0'
        iframe.style.width = '0'
        iframe.style.height = '0'
        iframe.style.border = 'none'
        iframe.style.zIndex = '-9999'
        document.body.appendChild(iframe)
      }
      const doc = iframe.contentDocument || iframe.contentWindow?.document
      if (!doc) {
        window.print()
        return
      }

      const safeTitle = `Ata de Resultados Finais - ${String(turmaObj?.nome || '').replace(/[<>]/g, '')} (${anoLetivoSel || ''})`
      const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    @page {
      size: A4 ${effectiveOrientacao};
      margin: 7mm 8mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      font-family: Arial, Helvetica, sans-serif;
      color: #000000;
    }
  </style>
</head>
<body>
  ${sheetEl.outerHTML}
</body>
</html>`

      doc.open()
      doc.write(html)
      doc.close()

      const triggerPrint = () => {
        if (iframe?.contentWindow) {
          iframe.contentWindow.focus()
          iframe.contentWindow.print()
        }
      }

      const imgs = Array.from(doc.images || [])
      if (imgs.length === 0) {
        setTimeout(triggerPrint, 120)
      } else {
        let settled = false
        const done = () => {
          if (settled) return
          settled = true
          setTimeout(triggerPrint, 120)
        }
        Promise.all(
          imgs.map((img) =>
            img.complete
              ? Promise.resolve()
              : new Promise<void>((res) => {
                  img.onload = () => res()
                  img.onerror = () => res()
                })
          )
        ).then(done)
        setTimeout(done, 800)
      }
    } catch {
      window.print()
    }
  }

  const totalEdicoesManuais = useMemo(() => {
    if (!turmaOverride) return 0
    const nCount = Object.values(turmaOverride.notasManuais || {}).reduce(
      (acc, obj) => acc + Object.keys(obj || {}).length,
      0
    )
    const rCount = Object.keys(turmaOverride.resultadosManuais || {}).length
    return nCount + rCount
  }, [turmaOverride])

  // ── Modais Compartilhados ───────────────────────────────────────────────────
  const renderModals = () => (
    <>
      <AtaDisciplinasModal
        open={modalDisciplinasOpen}
        onClose={() => setModalDisciplinasOpen(false)}
        globalConfig={globalConfig}
        cfgNiveisEnsino={cfgNiveisEnsino}
        cfgSeries={cfgSeries}
        cfgDisciplinas={cfgDisciplinas}
        turmaAtual={turmaObj}
        disciplinasDetectadas={disciplinasDetectadas}
        disciplinasAtuaisDaTurma={disciplinasAtivas}
        hasTurmaOverride={Boolean(turmaOverride?.disciplinasOverride?.length)}
        onSaveGlobalGrade={async (grade: AtaGradeKeyConfig) => {
          const next: AtaGlobalConfig = {
            ...globalConfig,
            gradesPorSerieSegmento: {
              ...globalConfig.gradesPorSerieSegmento,
              [grade.key]: grade,
            },
          }
          await saveGlobalConfig(next, `Disciplinas salvas para ${grade.segmento}${grade.serie !== '__default__' ? ` — ${grade.serie}` : ''}!`)
        }}
        onSaveTurmaOverride={async (disciplinas: AtaDisciplinaItem[]) => {
          const base: AtaTurmaOverride = turmaOverride || {
            turmaId: String(turmaObj?.id || ''),
            ano: anoLetivoSel || new Date().getFullYear(),
            notasManuais: {},
            resultadosManuais: {},
          }
          await persistTurmaOverride({ ...base, disciplinasOverride: disciplinas }, `Disciplinas personalizadas para ${turmaObj?.nome}!`)
        }}
        onClearTurmaOverride={async () => {
          if (!turmaOverride) return
          const copy = { ...turmaOverride }
          delete copy.disciplinasOverride
          await persistTurmaOverride(copy, 'Turma voltou ao padrão de disciplinas da Série/Segmento.')
        }}
      />

      <AtaCabecalhoRodapeModal
        open={modalCabecalhoOpen}
        onClose={() => setModalCabecalhoOpen(false)}
        cabecalhoInicial={effectiveCabecalho}
        cabecalhosPerfisInicial={globalConfig.cabecalhosPerfis || []}
        perfilAtivoId={resolvedCabecalho.perfilId}
        cabecalhoIdOverride={turmaOverride?.cabecalhoIdOverride || null}
        cfgNiveisEnsino={cfgNiveisEnsino}
        rodapeInicial={effectiveRodape}
        assinaturasInicial={effectiveAssinaturas}
        turmaNome={turmaObj?.nome}
        hasTurmaOverride={Boolean(
          turmaOverride?.cabecalhoIdOverride ||
            turmaOverride?.cabecalhoOverride ||
            turmaOverride?.rodapeOverride ||
            turmaOverride?.assinaturasOverride?.length
        )}
        hasTurmaCabCustom={Boolean(
          turmaOverride?.cabecalhoOverride && Object.keys(turmaOverride.cabecalhoOverride).length > 0
        )}
        onSave={async ({
          cabecalho,
          cabecalhosPerfis,
          rodape,
          assinaturas,
          escopo,
          selectedTurmaPerfilId,
          turmaCabPersonalizado,
        }) => {
          if (escopo === 'turma' && turmaObj) {
            const base: AtaTurmaOverride = {
              ...(turmaOverride || {
                turmaId: String(turmaObj.id),
                ano: anoLetivoSel || new Date().getFullYear(),
                notasManuais: {},
                resultadosManuais: {},
              }),
              cabecalhoIdOverride: selectedTurmaPerfilId || null,
              rodapeOverride: rodape,
              assinaturasOverride: assinaturas,
            }
            if (turmaCabPersonalizado) {
              base.cabecalhoOverride = cabecalho
            } else {
              delete base.cabecalhoOverride
            }
            await persistTurmaOverride(base, `Cabeçalho e assinaturas salvos para ${turmaObj.nome}!`)
          } else {
            await saveGlobalConfig(
              {
                ...globalConfig,
                cabecalho,
                cabecalhosPerfis,
                rodape,
                assinaturas,
              },
              'Modelos de cabeçalho, textos e assinaturas salvos!'
            )
          }
        }}
        onResetTurmaOverride={async () => {
          if (!turmaOverride) return
          const copy = { ...turmaOverride }
          delete copy.cabecalhoIdOverride
          delete copy.cabecalhoOverride
          delete copy.rodapeOverride
          delete copy.assinaturasOverride
          await persistTurmaOverride(copy, 'Textos e cabeçalho da turma restaurados para o padrão da escola.')
        }}
      />

      <AtaStatusModal
        open={modalStatusOpen}
        onClose={() => setModalStatusOpen(false)}
        statusOptions={globalConfig.statusOptions}
        onSave={async (nextList: AtaStatusOption[]) => {
          await saveGlobalConfig({ ...globalConfig, statusOptions: nextList }, 'Opções de Resultado Final salvas!')
        }}
      />

      <AtaRegrasModal
        open={modalRegrasOpen}
        onClose={() => setModalRegrasOpen(false)}
        regraInicial={globalConfig.regraAprovacao}
        orientacaoInicial={effectiveOrientacao}
        fonteInicial={effectiveFontePx}
        onSave={async ({ regra, orientacao, fonteTabelaPx }) => {
          await saveGlobalConfig(
            {
              ...globalConfig,
              regraAprovacao: regra,
              orientacaoImpressao: orientacao,
              fonteTabelaPx,
            },
            'Regras de aprovação e formatação atualizadas!'
          )
        }}
      />
    </>
  )

  // ══════════════════════════════════════════════════════════════════════════
  // VISTA 0: SELEÇÃO DO ANO LETIVO
  // ══════════════════════════════════════════════════════════════════════════
  if (anoLetivoSel === null) {
    return (
      <div style={{ animation: 'fadeIn 0.25s ease', paddingBottom: 40 }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '68vh', textAlign: 'center' }}>
          <div
            style={{
              width: 82,
              height: 82,
              borderRadius: 24,
              background: 'linear-gradient(135deg, #0f172a 0%, #1e40af 100%)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 22,
              boxShadow: '0 14px 34px rgba(30, 64, 175, 0.28)',
            }}
          >
            <ScrollText size={40} />
          </div>

          <h1 style={{ fontSize: 32, fontWeight: 900, margin: '0 0 8px 0', fontFamily: 'Outfit, sans-serif', color: '#0f172a' }}>
            Ata de Resultados Finais
          </h1>
          <p style={{ color: '#64748b', margin: '0 0 34px 0', fontSize: 15.5, maxWidth: 560, lineHeight: 1.5 }}>
            Selecione o ano letivo para gerar as Atas oficiais com ordem alfabética, médias finais integradas de <strong>Acadêmico &gt; Notas</strong> e impressão em modelo oficial.
          </p>

          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', justifyContent: 'center', marginBottom: 32 }}>
            {anosDisponiveis.length === 0 ? (
              <CardSkeleton count={3} />
            ) : (
              anosDisponiveis.map((ano) => {
                const turmasAnoCount = (turmas || []).filter((t: any) => String(t.ano) === String(ano)).length
                const isVigente = String(ano) === String(anoVigente)
                return (
                  <button
                    key={ano}
                    type="button"
                    onClick={() => setAnoLetivoSel(ano)}
                    style={{
                      position: 'relative',
                      background: '#ffffff',
                      border: isVigente ? '2px solid #2563eb' : '1px solid #e2e8f0',
                      borderRadius: 18,
                      padding: '24px 38px',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 6,
                      minWidth: 185,
                      boxShadow: '0 4px 10px -2px rgba(15, 23, 42, 0.06)',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = 'translateY(-4px)'
                      e.currentTarget.style.borderColor = '#2563eb'
                      e.currentTarget.style.boxShadow = '0 14px 24px -6px rgba(37, 99, 235, 0.18)'
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = ''
                      e.currentTarget.style.borderColor = isVigente ? '#2563eb' : '#e2e8f0'
                      e.currentTarget.style.boxShadow = '0 4px 10px -2px rgba(15, 23, 42, 0.06)'
                    }}
                  >
                    {isVigente && (
                      <span
                        style={{
                          position: 'absolute',
                          top: -10,
                          background: '#2563eb',
                          color: '#fff',
                          fontSize: 10,
                          fontWeight: 800,
                          padding: '2px 10px',
                          borderRadius: 999,
                          letterSpacing: '0.04em',
                          textTransform: 'uppercase',
                        }}
                      >
                        Vigente
                      </span>
                    )}
                    <div style={{ fontSize: 36, fontWeight: 900, color: '#1e40af', fontFamily: 'Outfit, sans-serif' }}>
                      {ano}
                    </div>
                    <div style={{ fontSize: 13, color: '#64748b', fontWeight: 600 }}>
                      {turmasAnoCount} {turmasAnoCount === 1 ? 'turma' : 'turmas'}
                    </div>
                  </button>
                )
              })
            )}
          </div>

          {/* Atalhos rápidos de configuração antes mesmo de escolher o ano */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => setModalDisciplinasOpen(true)}
              style={{ padding: '10px 16px', borderRadius: 11, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 7 }}
            >
              <BookOpen size={15} color="#2563eb" /> Configurar Disciplinas por Série/Segmento
            </button>
            <button
              type="button"
              onClick={() => setModalCabecalhoOpen(true)}
              style={{ padding: '10px 16px', borderRadius: 11, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 7 }}
            >
              <Settings size={15} color="#0f766e" /> Cabeçalho, Logo e Assinaturas
            </button>
            <button
              type="button"
              onClick={() => setModalStatusOpen(true)}
              style={{ padding: '10px 16px', borderRadius: 11, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 7 }}
            >
              <Tag size={15} color="#7c3aed" /> Status de Resultado Final
            </button>
          </div>
        </div>
        {renderModals()}
      </div>
    )
  }

  // ══════════════════════════════════════════════════════════════════════════
  // VISTA 1: LISTAGEM DE TURMAS DO ANO SELECIONADO
  // ══════════════════════════════════════════════════════════════════════════
  if (!turmaObj) {
    return (
      <div style={{ animation: 'fadeIn 0.25s ease', paddingBottom: 40 }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <button
              type="button"
              onClick={() => setAnoLetivoSel(null)}
              aria-label="Voltar para seleção de ano"
              style={{ width: 38, height: 38, borderRadius: 10, border: '1px solid #e2e8f0', background: '#fff', color: '#475569', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <h1 style={{ fontSize: 26, fontWeight: 900, color: '#0f172a', margin: 0, fontFamily: 'Outfit, sans-serif', display: 'flex', alignItems: 'center', gap: 10 }}>
                Ata de Resultados Finais — {anoLetivoSel}
                {loadingGlobalCfg && <UpdatingIndicator />}
              </h1>
              <p style={{ fontSize: 13.5, color: '#64748b', margin: '2px 0 0 0' }}>
                Selecione uma turma para conferir médias finais, ajustar status e gerar a Ata oficial de {anoLetivoSel}.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setModalDisciplinasOpen(true)}
              style={{ height: 40, padding: '0 14px', borderRadius: 10, border: '1px solid #bfdbfe', background: '#eff6ff', color: '#1d4ed8', fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <BookOpen size={15} /> Disciplinas (Série/Segmento)
            </button>
            <button
              type="button"
              onClick={() => setModalCabecalhoOpen(true)}
              style={{ height: 40, padding: '0 14px', borderRadius: 10, border: '1px solid #99f6e4', background: '#f0fdfa', color: '#0f766e', fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Settings size={15} /> Cabeçalho, Logo e Assinaturas
            </button>
            <button
              type="button"
              onClick={() => setModalStatusOpen(true)}
              style={{ height: 40, padding: '0 14px', borderRadius: 10, border: '1px solid #ddd6fe', background: '#f5f3ff', color: '#6d28d9', fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Tag size={15} /> Status de Resultado
            </button>
            <button
              type="button"
              onClick={() => setModalRegrasOpen(true)}
              style={{ height: 40, padding: '0 14px', borderRadius: 10, border: '1px solid #e2e8f0', background: '#fff', color: '#334155', fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Sliders size={15} /> Formatação e A4
            </button>
          </div>
        </div>

        {/* Guia Didático Rápido */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div style={{ padding: '14px 16px', borderRadius: 14, background: '#ffffff', border: '1px solid #e2e8f0', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: '#dbeafe', color: '#1d4ed8', fontWeight: 900, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>1</div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 13, color: '#0f172a' }}>Integração com Notas e Alunos</div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 2, lineHeight: 1.4 }}>
                Lista <strong>todos os alunos em ordem alfabética</strong> (incluindo inativos, transferidos e remanejados) e busca as médias finais de <strong>Acadêmico &gt; Notas</strong>.
              </div>
            </div>
          </div>

          <div style={{ padding: '14px 16px', borderRadius: 14, background: '#ffffff', border: '1px solid #e2e8f0', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: '#dcfce7', color: '#15803d', fontWeight: 900, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>2</div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 13, color: '#0f172a' }}>Resultado Final de Notas</div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 2, lineHeight: 1.4 }}>
                Preenche o <strong>Resultado Final</strong> exatamente conforme o arquivo importado em <strong>Acadêmico &gt; Notas</strong> (e identifica Transferidos/Remanejados).
              </div>
            </div>
          </div>

          <div style={{ padding: '14px 16px', borderRadius: 14, background: '#ffffff', border: '1px solid #e2e8f0', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: '#f3e8ff', color: '#7c3aed', fontWeight: 900, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>3</div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 13, color: '#0f172a' }}>Documento Oficial Editável</div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 2, lineHeight: 1.4 }}>
                Personalize cabeçalho, logo, textos abaixo da tabela e assinaturas, e imprima ou exporte em PDF / Excel.
              </div>
            </div>
          </div>
        </div>

        {/* Filtros */}
        <div style={{ display: 'flex', gap: 12, marginBottom: 18, flexWrap: 'wrap', alignItems: 'center', padding: 14, background: '#fff', borderRadius: 14, border: '1px solid #e2e8f0' }}>
          <div style={{ position: 'relative', flex: '1 1 260px' }}>
            <Search size={15} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
            <input
              className="form-input"
              placeholder="Buscar turma por nome, série ou turno..."
              value={filtroBuscaTurma}
              onChange={(e) => setFiltroBuscaTurma(e.target.value)}
              style={{ paddingLeft: 38, height: 42, borderRadius: 10, background: '#f8fafc' }}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calendar size={15} color="#64748b" />
            <select
              className="form-input"
              value={anoLetivoSel}
              onChange={(e) => setAnoLetivoSel(Number(e.target.value))}
              style={{ width: 115, height: 42, borderRadius: 10, background: '#f8fafc', fontWeight: 700 }}
            >
              {anosDisponiveis.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Filter size={15} color="#64748b" />
            <select
              className="form-input"
              value={filtroSegTurma}
              onChange={(e) => setFiltroSegTurma(e.target.value)}
              style={{ width: 200, height: 42, borderRadius: 10, background: '#f8fafc' }}
            >
              <option value="todos">Todos os Segmentos</option>
              {cfgNiveisEnsino.map((n: any) => (
                <option key={n.id} value={n.nome}>
                  {n.nome}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Tabela de Turmas */}
        <div style={{ background: '#fff', borderRadius: 16, border: '1px solid #e2e8f0', overflow: 'hidden', boxShadow: '0 4px 12px -2px rgba(15,23,42,0.04)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: '14px 20px', fontSize: 12.5, fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Turma</th>
                <th style={{ padding: '14px 16px', fontSize: 12.5, fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Série</th>
                <th style={{ padding: '14px 16px', fontSize: 12.5, fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Segmento</th>
                <th style={{ padding: '14px 16px', fontSize: 12.5, fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Turno</th>
                <th style={{ padding: '14px 16px', fontSize: 12.5, fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Disciplinas</th>
                <th style={{ padding: '14px 16px', fontSize: 12.5, fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Status da Ata</th>
                <th style={{ padding: '14px 20px', fontSize: 12.5, fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'right' }}>Ação</th>
              </tr>
            </thead>
            <tbody>
              {turmasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '40px 20px', textAlign: 'center', color: '#64748b', fontSize: 14 }}>
                    Nenhuma turma encontrada para o ano letivo de {anoLetivoSel}.
                  </td>
                </tr>
              ) : (
                turmasFiltradas.map((t: any) => {
                  const seg = String(t.dados?.segmento || t.segmento || '')
                  const segColor = SEG_COLORS[seg] || '#2563eb'
                  const resolvedDisc = resolveDisciplinasParaTurma({
                    turma: t,
                    gradesPorSerieSegmento: globalConfig.gradesPorSerieSegmento,
                    cfgDisciplinas,
                    cfgNiveisEnsino,
                  })
                  const savedAta = savedAtasMap?.[ataTurmaConfigKey(anoLetivoSel, t.id)]

                  return (
                    <tr
                      key={t.id}
                      style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s' }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <td style={{ padding: '14px 20px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ width: 9, height: 9, borderRadius: '50%', background: segColor, flexShrink: 0 }} />
                          <span style={{ fontWeight: 800, fontSize: 14.5, color: '#0f172a' }}>{t.nome}</span>
                        </div>
                      </td>
                      <td style={{ padding: '14px 16px', fontSize: 13.5, color: '#475569', fontWeight: 600 }}>{t.serie || '—'}</td>
                      <td style={{ padding: '14px 16px', fontSize: 13.5, color: '#64748b' }}>{seg || '—'}</td>
                      <td style={{ padding: '14px 16px', fontSize: 13.5, color: '#64748b' }}>{t.turno || '—'}</td>
                      <td style={{ padding: '14px 16px' }}>
                        <span
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            padding: '3px 10px',
                            borderRadius: 999,
                            background: resolvedDisc.source === 'serie_segmento' ? '#ecfdf5' : '#f1f5f9',
                            color: resolvedDisc.source === 'serie_segmento' ? '#047857' : '#475569',
                            border: `1px solid ${resolvedDisc.source === 'serie_segmento' ? '#a7f3d0' : '#e2e8f0'}`,
                          }}
                        >
                          {resolvedDisc.disciplinas.length} matérias
                        </span>
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        {savedAta ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 700, color: '#15803d', background: '#dcfce7', padding: '3px 10px', borderRadius: 999 }}>
                            <CheckCircle2 size={12} /> Salva
                          </span>
                        ) : (
                          <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>Pronta p/ gerar</span>
                        )}
                      </td>
                      <td style={{ padding: '14px 20px', textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('conferencia')
                            setTurmaSelId(String(t.id))
                          }}
                          style={{
                            padding: '8px 16px',
                            borderRadius: 9,
                            border: 'none',
                            background: '#2563eb',
                            color: '#ffffff',
                            fontWeight: 700,
                            fontSize: 13,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <ScrollText size={14} /> Abrir Ata
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        {renderModals()}
      </div>
    )
  }

  // ══════════════════════════════════════════════════════════════════════════
  // VISTA 2: WORKSPACE DA ATA DA TURMA SELECIONADA
  // ══════════════════════════════════════════════════════════════════════════
  const discSourceLabel: Record<typeof disciplinasSource, string> = {
    turma_override: 'Personalizada nesta turma',
    serie_segmento: 'Configurada p/ Série/Segmento',
    segmento_padrao: 'Padrão do Segmento',
    boletins_detectadas: 'Detectada dos Boletins',
    turma_cadastro: 'Grade da Turma',
    erp_padrao: 'Padrão do ERP',
  }

  return (
    <div style={{ animation: 'fadeIn 0.2s ease', paddingBottom: 40 }}>
      {/* CSS específico para permitir impressão fiel a partir de qualquer aba */}
      <style>{`
        .ata-print-only-container {
          display: none;
        }
        @media print {
          .ata-print-only-container {
            display: block !important;
          }
        }
      `}</style>

      {/* ── Barra Superior de Ações (oculta na impressão) ── */}
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            type="button"
            onClick={() => setTurmaSelId(null)}
            aria-label="Voltar para turmas"
            style={{ width: 38, height: 38, borderRadius: 10, border: '1px solid #e2e8f0', background: '#fff', color: '#475569', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: 24, fontWeight: 900, color: '#0f172a', margin: 0, fontFamily: 'Outfit, sans-serif' }}>
                Ata de Resultados — {turmaObj.nome}
              </h1>
              {fetchingAtaData && <UpdatingIndicator />}
              {hasUnsavedChanges && (
                <span style={{ fontSize: 11, fontWeight: 800, color: '#b45309', background: '#fef3c7', border: '1px solid #fde68a', padding: '2px 9px', borderRadius: 999 }}>
                  Alterações não salvas
                </span>
              )}
            </div>
            <p style={{ fontSize: 13, color: '#64748b', margin: '2px 0 0 0' }}>
              {turmaMeta?.serie} · {turmaMeta?.segmentoDisplay} · Turno {turmaMeta?.turno} · Ano Letivo {anoLetivoSel}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="form-input"
            aria-label="Trocar turma"
            value={turmaObj.id}
            onChange={(e) => setTurmaSelId(e.target.value)}
            style={{ height: 40, width: 175, borderRadius: 10, fontWeight: 700, fontSize: 13 }}
          >
            {turmasDoAno.map((t: any) => (
              <option key={t.id} value={t.id}>
                {t.nome}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => refetchAtaData()}
            title="Recarregar notas de Acadêmico > Notas"
            style={{ height: 40, padding: '0 13px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <RefreshCw size={14} className={fetchingAtaData ? 'animate-spin' : ''} /> Sincronizar Notas
          </button>

          <button
            type="button"
            onClick={() => {
              if (turmaOverride) persistTurmaOverride(turmaOverride)
            }}
            disabled={savingAta}
            style={{
              height: 40,
              padding: '0 16px',
              borderRadius: 10,
              border: 'none',
              background: hasUnsavedChanges ? '#16a34a' : '#0f766e',
              color: '#fff',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {savingAta ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            {savingAta ? 'Salvando...' : 'Salvar Ata'}
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            style={{ height: 40, padding: '0 14px', borderRadius: 10, border: '1px solid #bbf7d0', background: '#f0fdf4', color: '#15803d', fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <FileSpreadsheet size={15} /> Excel
          </button>

          <button
            type="button"
            onClick={handlePrint}
            style={{ height: 40, padding: '0 18px', borderRadius: 10, border: 'none', background: '#1e40af', color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, boxShadow: '0 4px 12px rgba(30, 64, 175, 0.25)' }}
          >
            <Printer size={15} /> Imprimir / PDF
          </button>
        </div>
      </div>

      {/* ── Barra Rápida de Personalização e Datas (oculta na impressão) ── */}
      <div
        className="no-print"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          padding: '12px 16px',
          background: '#ffffff',
          borderRadius: 14,
          border: '1px solid #e2e8f0',
          marginBottom: 16,
        }}
      >
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setModalDisciplinasOpen(true)}
            style={{ padding: '7px 12px', borderRadius: 9, border: '1px solid #bfdbfe', background: '#eff6ff', color: '#1d4ed8', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <BookOpen size={14} /> Disciplinas ({disciplinasAtivas.length})
            <span style={{ fontSize: 10.5, fontWeight: 600, opacity: 0.85 }}>· {discSourceLabel[disciplinasSource]}</span>
          </button>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setModalCabecalhoOpen(true)}
              style={{ padding: '7px 12px', borderRadius: 9, border: '1px solid #99f6e4', background: '#f0fdfa', color: '#0f766e', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Settings size={14} /> Cabeçalho: {resolvedCabecalho.perfilNome}
            </button>
            <select
              aria-label="Escolher cabeçalho desta turma"
              title="Escolher modelo de cabeçalho para esta turma"
              value={
                turmaOverride?.cabecalhoOverride && Object.keys(turmaOverride.cabecalhoOverride).length > 0
                  ? '__CUSTOM__'
                  : turmaOverride?.cabecalhoIdOverride || ''
              }
              onChange={(e) => {
                if (e.target.value === '__CUSTOM__') return
                handleSelectCabecalhoTurma(e.target.value)
              }}
              style={{
                height: 33,
                padding: '0 8px',
                borderRadius: 9,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#0f172a',
                fontSize: 12,
                fontWeight: 700,
                maxWidth: 220,
                cursor: 'pointer',
              }}
            >
              <option value="">
                Auto ({resolvedCabecalho.origem === 'segmento' ? `Segmento: ${resolvedCabecalho.perfilNome}` : resolvedCabecalho.perfilNome})
              </option>
              {(globalConfig.cabecalhosPerfis || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nomePerfil}{p.segmentos?.length ? ` (${p.segmentos.join(', ')})` : ''}
                </option>
              ))}
              {turmaOverride?.cabecalhoOverride && Object.keys(turmaOverride.cabecalhoOverride).length > 0 && (
                <option value="__CUSTOM__">Personalizado nesta turma</option>
              )}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setModalStatusOpen(true)}
            style={{ padding: '7px 12px', borderRadius: 9, border: '1px solid #ddd6fe', background: '#f5f3ff', color: '#6d28d9', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Tag size={14} /> Status ({globalConfig.statusOptions.length})
          </button>

          <button
            type="button"
            onClick={() => setModalRegrasOpen(true)}
            style={{ padding: '7px 12px', borderRadius: 9, border: '1px solid #e2e8f0', background: '#f8fafc', color: '#334155', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Sliders size={14} /> Formatação &amp; A4
          </button>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#475569' }}>
            Data Apuração:
            <input
              type="date"
              value={dataAberturaIso}
              onChange={(e) => setDataAberturaIso(e.target.value)}
              style={{ height: 32, padding: '0 8px', borderRadius: 7, border: '1px solid #cbd5e1', fontSize: 12 }}
            />
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#475569' }}>
            Data Assinatura:
            <input
              type="date"
              value={dataEncerramentoIso}
              onChange={(e) => setDataEncerramentoIso(e.target.value)}
              style={{ height: 32, padding: '0 8px', borderRadius: 7, border: '1px solid #cbd5e1', fontSize: 12 }}
            />
          </label>
        </div>
      </div>

      {/* ── KPIs de Resultado + Regra Didática (oculta na impressão) ── */}
      <div
        className="no-print"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          padding: '12px 16px',
          background: '#f8fafc',
          borderRadius: 14,
          border: '1px solid #e2e8f0',
          marginBottom: 16,
        }}
      >
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setFiltroResultado('todos')}
            style={{
              padding: '5px 12px',
              borderRadius: 999,
              border: `1px solid ${filtroResultado === 'todos' ? '#1e40af' : '#cbd5e1'}`,
              background: filtroResultado === 'todos' ? '#1e40af' : '#ffffff',
              color: filtroResultado === 'todos' ? '#ffffff' : '#334155',
              fontSize: 12,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            Todos ({ataRows.length})
          </button>

          {resumoCounts.map((item) => {
            const active = filtroResultado === item.label
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => setFiltroResultado(active ? 'todos' : item.label)}
                style={{
                  padding: '5px 12px',
                  borderRadius: 999,
                  border: `1px solid ${active ? item.corTexto : item.corBorda}`,
                  background: active ? item.corTexto : item.corBg,
                  color: active ? '#ffffff' : item.corTexto,
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {item.label}: {item.count}
              </button>
            )
          })}
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: '#475569', fontWeight: 600 }}>
          <Info size={14} color="#2563eb" />
          <span>
            Resultado Final obtido diretamente da importação de Acadêmico &gt; Notas (editável manualmente por aluno).
          </span>
        </div>
      </div>

      {/* ── Abas: Conferência & Edição vs Documento Oficial A4 (oculta na impressão) ── */}
      <div
        className="no-print"
        role="tablist"
        aria-label="Modos de visualização da Ata"
        style={{ display: 'flex', gap: 6, borderBottom: '1px solid #e2e8f0', marginBottom: 18 }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'conferencia'}
          onClick={() => setActiveTab('conferencia')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '12px 18px',
            border: 'none',
            background: 'transparent',
            borderBottom: `3px solid ${activeTab === 'conferencia' ? '#2563eb' : 'transparent'}`,
            color: activeTab === 'conferencia' ? '#1d4ed8' : '#64748b',
            fontSize: 14,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          <Users size={16} />
          Conferência e Edição Rápida
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'documento'}
          onClick={() => setActiveTab('documento')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '12px 18px',
            border: 'none',
            background: 'transparent',
            borderBottom: `3px solid ${activeTab === 'documento' ? '#0f766e' : 'transparent'}`,
            color: activeTab === 'documento' ? '#0f766e' : '#64748b',
            fontSize: 14,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          <Eye size={16} />
          Documento Oficial (Prévia A4 para Impressão)
        </button>
      </div>

      {/* ── CONTEÚDO ABA 1: CONFERÊNCIA E EDIÇÃO ── */}
      {activeTab === 'conferencia' && (
        <div className="no-print" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Barra de busca e ações da tabela */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 380 }}>
              <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
              <input
                className="form-input"
                placeholder="Filtrar aluno por nome ou matrícula..."
                value={buscaAluno}
                onChange={(e) => setBuscaAluno(e.target.value)}
                style={{ paddingLeft: 36, height: 38, borderRadius: 10, background: '#fff' }}
              />
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: '#475569', background: '#fff', border: '1px solid #e2e8f0', padding: '7px 12px', borderRadius: 9, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={mostrarFonteNotas}
                  onChange={(e) => setMostrarFonteNotas(e.target.checked)}
                />
                Mostrar origem da nota
              </label>

              <button
                type="button"
                onClick={() => setShowAddAlunoBox((v) => !v)}
                style={{ height: 36, padding: '0 12px', borderRadius: 9, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <UserPlus size={14} /> Adicionar Aluno Manual
              </button>

              {totalEdicoesManuais > 0 && (
                <button
                  type="button"
                  onClick={handleRecalcularTudo}
                  style={{ height: 36, padding: '0 12px', borderRadius: 9, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  <RotateCcw size={14} /> Limpar Edições ({totalEdicoesManuais})
                </button>
              )}
            </div>
          </div>

          {showAddAlunoBox && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 12, background: '#eff6ff', borderRadius: 12, border: '1px solid #bfdbfe', flexWrap: 'wrap' }}>
              <input
                className="form-input"
                placeholder="Nome completo do aluno para incluir na Ata (será ordenado alfabeticamente)"
                value={novoAlunoNome}
                onChange={(e) => setNovoAlunoNome(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleAddAlunoManual()
                  }
                }}
                style={{ flex: '1 1 280px', height: 36, background: '#fff' }}
              />
              <button
                type="button"
                onClick={handleAddAlunoManual}
                style={{ height: 36, padding: '0 16px', borderRadius: 8, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
              >
                Incluir na Lista
              </button>
              <button
                type="button"
                onClick={() => setShowAddAlunoBox(false)}
                style={{ height: 36, padding: '0 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 600, fontSize: 12.5, cursor: 'pointer' }}
              >
                Cancelar
              </button>
            </div>
          )}

          {loadingAtaData ? (
            <div style={{ background: '#fff', borderRadius: 16, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <tbody>
                  <TableSkeleton rows={8} cols={6} />
                </tbody>
              </table>
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabela de conferência da Ata de Resultados Finais"
              style={{
                overflow: 'auto',
                maxHeight: '68vh',
                background: '#ffffff',
                borderRadius: 16,
                border: '1px solid #e2e8f0',
                boxShadow: '0 4px 12px -2px rgba(15, 23, 42, 0.04)',
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: 12.5 }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 4 }}>
                  <tr style={{ background: '#0f172a', color: '#ffffff' }}>
                    <th style={{ padding: '12px 10px', textAlign: 'center', fontWeight: 800, position: 'sticky', left: 0, zIndex: 5, background: '#0f172a', width: 46, borderBottom: '1px solid #1e293b' }}>
                      Nº
                    </th>
                    <th style={{ padding: '12px 14px', textAlign: 'left', fontWeight: 800, position: 'sticky', left: 46, zIndex: 5, background: '#0f172a', minWidth: 230, borderBottom: '1px solid #1e293b' }}>
                      Aluno (Ordem Alfabética)
                    </th>
                    {disciplinasAtivas.map((d) => (
                      <th
                        key={d.id}
                        style={{
                          padding: '10px 8px',
                          textAlign: 'center',
                          fontWeight: 700,
                          fontSize: 11,
                          minWidth: 82,
                          borderBottom: '1px solid #1e293b',
                          lineHeight: 1.2,
                        }}
                        title={d.naoReprobatoria ? `${d.nome} (Não reprobatória)` : d.nome}
                      >
                        <div>{d.nome}</div>
                        {d.naoReprobatoria && (
                          <span style={{ display: 'inline-block', marginTop: 3, fontSize: 9, fontWeight: 800, background: '#fef3c7', color: '#92400e', padding: '1px 5px', borderRadius: 4 }}>
                            NÃO REPR.
                          </span>
                        )}
                      </th>
                    ))}
                    <th style={{ padding: '12px 14px', textAlign: 'center', fontWeight: 800, minWidth: 165, borderBottom: '1px solid #1e293b' }}>
                      Resultado Final
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rowsFiltradas.length === 0 ? (
                    <tr>
                      <td colSpan={disciplinasAtivas.length + 3} style={{ padding: '36px 20px', textAlign: 'center', color: '#64748b' }}>
                        Nenhum aluno encontrado nesta turma.
                      </td>
                    </tr>
                  ) : (
                    rowsFiltradas.map((row, idx) => {
                      const rowBg = idx % 2 === 1 ? '#f8fafc' : '#ffffff'
                      const isMov = row.vinculoStatus === 'transferido' || row.vinculoStatus === 'remanejado'
                      return (
                        <tr key={row.alunoId} style={{ background: rowBg }}>
                          <td
                            style={{
                              padding: '9px 10px',
                              textAlign: 'center',
                              fontWeight: 800,
                              color: '#475569',
                              fontVariantNumeric: 'tabular-nums',
                              position: 'sticky',
                              left: 0,
                              zIndex: 2,
                              background: rowBg,
                              borderBottom: '1px solid #e2e8f0',
                            }}
                          >
                            {row.numeroChamada}
                          </td>

                          <th
                            scope="row"
                            style={{
                              padding: '9px 14px',
                              textAlign: 'left',
                              fontWeight: 700,
                              color: isMov ? '#64748b' : '#0f172a',
                              position: 'sticky',
                              left: 46,
                              zIndex: 2,
                              background: rowBg,
                              borderBottom: '1px solid #e2e8f0',
                              borderRight: '1px solid #e2e8f0',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                              <span style={{ whiteSpace: 'nowrap' }}>{row.nome}</span>
                              {row.vinculoStatus === 'transferido' && (
                                <span style={{ fontSize: 10, fontWeight: 800, padding: '1px 6px', borderRadius: 999, background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', whiteSpace: 'nowrap' }}>
                                  Inativo/Transf.
                                </span>
                              )}
                              {row.vinculoStatus === 'remanejado' && (
                                <span style={{ fontSize: 10, fontWeight: 800, padding: '1px 6px', borderRadius: 999, background: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d', whiteSpace: 'nowrap' }} title={row.destinoTurma ? `Remanejado para ${row.destinoTurma}` : ''}>
                                  Remanejado
                                </span>
                              )}
                            </div>
                          </th>

                          {disciplinasAtivas.map((disc) => {
                            const cell = row.notasPorDisciplina[disc.id]
                            const isEditingThis =
                              editingCell?.alunoId === row.alunoId && editingCell?.discId === disc.id

                            const isRed = Boolean(cell?.isAbaixoCorte)
                            const cellBg = isRed ? '#fef2f2' : cell?.isManual ? '#eff6ff' : 'transparent'

                            return (
                              <td
                                key={disc.id}
                                onClick={() => {
                                  if (!isEditingThis) {
                                    setEditingCell({
                                      alunoId: row.alunoId,
                                      discId: disc.id,
                                      val: cell?.valorDisplay === globalConfig.regraAprovacao.simboloVazio ? '' : (cell?.valorDisplay || ''),
                                    })
                                  }
                                }}
                                title={
                                  cell?.isManual
                                    ? `Editado manualmente (Automático: ${cell.autoDisplay}) — Clique para editar`
                                    : cell?.fonte === 'media_anual'
                                      ? 'Fonte: Média Anual (Acadêmico > Notas) — Clique para editar'
                                      : cell?.fonte === 'bimestres'
                                        ? 'Fonte: Calculada dos Bimestres — Clique para editar'
                                        : 'Clique para digitar manualmente'
                                }
                                style={{
                                  padding: '6px 6px',
                                  textAlign: 'center',
                                  borderBottom: '1px solid #e2e8f0',
                                  background: cellBg,
                                  cursor: 'pointer',
                                  fontVariantNumeric: 'tabular-nums',
                                  position: 'relative',
                                }}
                              >
                                {isEditingThis ? (
                                  <input
                                    autoFocus
                                    value={editingCell.val}
                                    onChange={(e) => setEditingCell({ ...editingCell, val: e.target.value })}
                                    onBlur={() => handleCommitNotaEdit(row.alunoId, disc.id, editingCell.val)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault()
                                        handleCommitNotaEdit(row.alunoId, disc.id, editingCell.val)
                                      } else if (e.key === 'Escape') {
                                        setEditingCell(null)
                                      }
                                    }}
                                    style={{
                                      width: 58,
                                      height: 28,
                                      textAlign: 'center',
                                      fontSize: 12,
                                      fontWeight: 700,
                                      border: '2px solid #2563eb',
                                      borderRadius: 6,
                                      outline: 'none',
                                    }}
                                  />
                                ) : (
                                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                    <span
                                      style={{
                                        fontWeight: isRed || cell?.isManual ? 800 : 600,
                                        color: isRed ? '#dc2626' : cell?.isManual ? '#1d4ed8' : '#334155',
                                      }}
                                    >
                                      {cell?.valorDisplay || globalConfig.regraAprovacao.simboloVazio}
                                    </span>
                                    {cell?.isManual && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          handleResetNotaCell(row.alunoId, disc.id)
                                        }}
                                        title="Restaurar nota automática"
                                        style={{ border: 'none', background: 'transparent', color: '#2563eb', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                                      >
                                        <RotateCcw size={11} />
                                      </button>
                                    )}
                                  </div>
                                )}
                                {mostrarFonteNotas && !isEditingThis && cell?.fonte !== 'vazio' && cell?.fonte !== 'oculto' && (
                                  <div style={{ fontSize: 9.5, color: '#94a3b8', marginTop: 1 }}>
                                    {cell?.fonte === 'media_anual' ? 'M. Anual' : cell?.fonte === 'bimestres' ? 'Bimestres' : 'Manual'}
                                  </div>
                                )}
                              </td>
                            )
                          })}

                          <td style={{ padding: '7px 10px', textAlign: 'center', borderBottom: '1px solid #e2e8f0' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              <select
                                aria-label={`Resultado final de ${row.nome}`}
                                value={row.isResultadoManual ? row.resultadoFinal : '__AUTO__'}
                                onChange={(e) => handleChangeResultadoManual(row.alunoId, e.target.value)}
                                style={{
                                  height: 30,
                                  padding: '0 8px',
                                  borderRadius: 999,
                                  border: `1px solid ${row.statusMeta.corBorda}`,
                                  background: row.statusMeta.corBg,
                                  color: row.statusMeta.corTexto,
                                  fontSize: 11.5,
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                  outline: 'none',
                                }}
                              >
                                <option value="__AUTO__">
                                  Auto: {row.resultadoAutomatico}
                                </option>
                                {globalConfig.statusOptions.map((opt) => (
                                  <option key={opt.id} value={opt.label}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                              {row.isResultadoManual && (
                                <button
                                  type="button"
                                  onClick={() => handleChangeResultadoManual(row.alunoId, '__AUTO__')}
                                  title={`Voltar para automático (${row.resultadoAutomatico})`}
                                  style={{ border: 'none', background: 'transparent', color: '#64748b', cursor: 'pointer', padding: 2, display: 'inline-flex' }}
                                >
                                  <RotateCcw size={12} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ fontSize: 12, color: '#64748b', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <span>💡 Dica: clique em qualquer célula de nota para corrigir pontualmente ou mude o Resultado Final na última coluna.</span>
            <span>Exibindo {rowsFiltradas.length} de {ataRows.length} alunos</span>
          </div>
        </div>
      )}

      {/* ── CONTEÚDO ABA 2: DOCUMENTO OFICIAL A4 ── */}
      {activeTab === 'documento' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            className="no-print"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              padding: '10px 14px',
              background: '#ffffff',
              borderRadius: 12,
              border: '1px solid #e2e8f0',
            }}
          >
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: '#475569' }}>Cabeçalho:</span>
              <select
                className="form-input"
                aria-label="Cabeçalho da prévia oficial"
                value={
                  turmaOverride?.cabecalhoOverride && Object.keys(turmaOverride.cabecalhoOverride).length > 0
                    ? '__CUSTOM__'
                    : turmaOverride?.cabecalhoIdOverride || ''
                }
                onChange={(e) => {
                  if (e.target.value === '__CUSTOM__') return
                  handleSelectCabecalhoTurma(e.target.value)
                }}
                style={{ height: 34, width: 210, fontSize: 12.5 }}
              >
                <option value="">
                  Auto ({resolvedCabecalho.origem === 'segmento' ? `Segmento: ${resolvedCabecalho.perfilNome}` : resolvedCabecalho.perfilNome})
                </option>
                {(globalConfig.cabecalhosPerfis || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nomePerfil}
                  </option>
                ))}
                {turmaOverride?.cabecalhoOverride && Object.keys(turmaOverride.cabecalhoOverride).length > 0 && (
                  <option value="__CUSTOM__">Personalizado nesta turma</option>
                )}
              </select>

              <span style={{ fontSize: 12.5, fontWeight: 700, color: '#475569', marginLeft: 4 }}>Orientação:</span>
              <select
                className="form-input"
                value={effectiveOrientacao}
                onChange={(e) => {
                  const orient = e.target.value as 'portrait' | 'landscape'
                  setTurmaOverride((prev) => ({
                    ...(prev || {
                      turmaId: String(turmaObj.id),
                      ano: anoLetivoSel!,
                      notasManuais: {},
                      resultadosManuais: {},
                    }),
                    orientacaoOverride: orient,
                  }))
                  setHasUnsavedChanges(true)
                }}
                style={{ height: 34, width: 145, fontSize: 12.5 }}
              >
                <option value="portrait">A4 Retrato</option>
                <option value="landscape">A4 Paisagem</option>
              </select>
              {!turmaOverride?.orientacaoOverride && disciplinasAtivas.length >= 16 && (
                <span style={{ fontSize: 11, fontWeight: 700, color: '#0f766e', background: '#f0fdfa', border: '1px solid #99f6e4', padding: '3px 8px', borderRadius: 999 }}>
                  Paisagem automática ({disciplinasAtivas.length} disciplinas)
                </span>
              )}

              <span style={{ fontSize: 12.5, fontWeight: 700, color: '#475569', marginLeft: 6 }}>
                Fonte ({effectiveFontePx}px):
              </span>
              <input
                type="range"
                min={8}
                max={13}
                step={0.5}
                value={effectiveFontePx}
                onChange={(e) => {
                  const sz = Number(e.target.value)
                  setTurmaOverride((prev) => ({
                    ...(prev || {
                      turmaId: String(turmaObj.id),
                      ano: anoLetivoSel!,
                      notasManuais: {},
                      resultadosManuais: {},
                    }),
                    fonteTabelaOverride: sz,
                  }))
                  setHasUnsavedChanges(true)
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={() => setModalCabecalhoOpen(true)}
                style={{ height: 34, padding: '0 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}
              >
                Editar Cabeçalho / Textos / Assinaturas
              </button>
              <button
                type="button"
                onClick={handlePrint}
                style={{ height: 34, padding: '0 16px', borderRadius: 8, border: 'none', background: '#1e40af', color: '#fff', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Printer size={14} /> Imprimir / Salvar PDF
              </button>
            </div>
          </div>

          <div
            style={{
              background: '#e2e8f0',
              padding: '20px 12px',
              borderRadius: 14,
              overflowX: 'auto',
            }}
          >
            <AtaDocumentoPreview
              ref={printSheetRef}
              cabecalho={effectiveCabecalho}
              rodape={effectiveRodape}
              assinaturas={effectiveAssinaturas}
              disciplinas={disciplinasAtivas}
              rows={ataRows}
              ano={anoLetivoSel}
              serie={turmaMeta?.serie || ''}
              segmento={turmaMeta?.segmentoDisplay || ''}
              turno={turmaMeta?.turno || ''}
              turmaNome={turmaMeta?.turmaLetra || turmaObj.nome}
              dataAberturaIso={dataAberturaIso}
              dataEncerramentoIso={dataEncerramentoIso}
              orientacao={effectiveOrientacao}
              fonteTabelaPx={effectiveFontePx}
              simboloVazio={globalConfig.regraAprovacao.simboloVazio}
            />
          </div>
        </div>
      )}

      {/* Cópia oculta na tela (visível apenas no @media print) quando o usuário imprime direto da aba Conferência */}
      {activeTab !== 'documento' && (
        <div className="ata-print-only-container">
          <AtaDocumentoPreview
            ref={printSheetRef}
            cabecalho={effectiveCabecalho}
            rodape={effectiveRodape}
            assinaturas={effectiveAssinaturas}
            disciplinas={disciplinasAtivas}
            rows={ataRows}
            ano={anoLetivoSel}
            serie={turmaMeta?.serie || ''}
            segmento={turmaMeta?.segmentoDisplay || ''}
            turno={turmaMeta?.turno || ''}
            turmaNome={turmaMeta?.turmaLetra || turmaObj.nome}
            dataAberturaIso={dataAberturaIso}
            dataEncerramentoIso={dataEncerramentoIso}
            orientacao={effectiveOrientacao}
            fonteTabelaPx={effectiveFontePx}
            simboloVazio={globalConfig.regraAprovacao.simboloVazio}
          />
        </div>
      )}

      {renderModals()}
    </div>
  )
}

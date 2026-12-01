'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Filter,
  FlaskConical,
  Globe,
  GraduationCap,
  Layers,
  LayoutGrid,
  List,
  Lock,
  MapPin,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  Trash2,
  Unlock,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  AlocacaoCurricular,
  AulaAlocada,
  CenarioHorario,
  DiaSemanaId,
  DIAS_SEMANA_LABELS,
  FaixaHorario,
  HorarioProjeto,
} from '@/lib/horario/types'
import {
  avaliarGradeCompleta,
  avaliarSlotParaAula,
  avaliarSlotParaNovaAula,
  gerarRelatorioCargaHoraria,
  getTurnoFaixaMacro,
  parseTimeToMinutes,
} from '@/lib/horario/solver'

interface Props {
  projeto: HorarioProjeto
  cenario: CenarioHorario | null
  canUndo: boolean
  canRedo: boolean
  undoCount?: number
  redoCount?: number
  isPublishing: boolean
  onUndo: () => void
  onRedo: () => void
  onUpdateAulas: (nextAulas: AulaAlocada[]) => void
  onPublish: (syncRotina: boolean) => void
  onIrParaGerador: () => void
}

type SubView = 'geral' | 'turma' | 'professores' | 'ambientes' | 'relatorios'

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export function GradeInterativaTab({
  projeto,
  cenario,
  canUndo,
  canRedo,
  undoCount = 0,
  redoCount = 0,
  isPublishing,
  onUndo,
  onRedo,
  onUpdateAulas,
  onPublish,
  onIrParaGerador,
}: Props) {
  const [subView, setSubView] = useState<SubView>('geral')
  const [filtroSede, setFiltroSede] = useState('todas')
  const [filtroTurnoGeral, setFiltroTurnoGeral] = useState('todos')
  const [filtroSegGeral, setFiltroSegGeral] = useState('todos')
  const [filtroTurmaEspecifica, setFiltroTurmaEspecifica] = useState('todas')
  const [buscaTurmaGeral, setBuscaTurmaGeral] = useState('')
  const [destacarProfId, setDestacarProfId] = useState('')
  const [diaGeral, setDiaGeral] = useState<DiaSemanaId>(1)
  const [densidadeGrade, setDensidadeGrade] = useState<'normal' | 'compacta'>('normal')
  const [turmaSelId, setTurmaSelId] = useState<string>(projeto.turmas.find(t => t.ativa)?.id || '')
  const [profFiltro, setProfFiltro] = useState('')
  const [viewModeProf, setViewModeProf] = useState<'grade' | 'lista'>('grade')
  const [aulaEmMovimento, setAulaEmMovimento] = useState<AulaAlocada | null>(null)
  const [pendenteEmEncaixe, setPendenteEmEncaixe] = useState<AlocacaoCurricular | null>(null)
  const [syncRotinaOnPublish, setSyncRotinaOnPublish] = useState(true)

  // Modal inserção manual em slot vazio
  const [manualSlotTarget, setManualSlotTarget] = useState<{ dia: DiaSemanaId; faixa: FaixaHorario } | null>(null)
  const manualDialogRef = useRef<HTMLDialogElement>(null)

  const aulas = useMemo(() => cenario?.aulas || [], [cenario])
  const metricas = cenario?.metricas

  const profMap = useMemo(() => new Map(projeto.professores.map(p => [p.id, p])), [projeto.professores])
  const sedeMap = useMemo(() => new Map(projeto.sedes.map(s => [s.id, s])), [projeto.sedes])
  const modeloMap = useMemo(() => new Map(projeto.modelosHorario.map(m => [m.id, m])), [projeto.modelosHorario])
  const discMap = useMemo(() => new Map(projeto.disciplinas.map(d => [d.id, d])), [projeto.disciplinas])
  const ambMap = useMemo(() => new Map(projeto.ambientes.map(a => [a.id, a])), [projeto.ambientes])

  const turmasAtivasTodas = useMemo(() => projeto.turmas.filter(t => t.ativa), [projeto.turmas])

  const segmentosDisponiveis = useMemo(
    () => Array.from(new Set(turmasAtivasTodas.map(t => t.segmento).filter(Boolean) as string[])).sort(),
    [turmasAtivasTodas]
  )

  const turnosDisponiveis = useMemo(
    () => Array.from(new Set(turmasAtivasTodas.map(t => t.turno).filter(Boolean))).sort(),
    [turmasAtivasTodas]
  )

  // Turmas filtradas para dropdown de seleção de turmas
  const turmasFiltradasParaDropdown = useMemo(() => {
    return turmasAtivasTodas.filter(t => {
      if (filtroSede !== 'todas' && t.unidadeId !== filtroSede) return false
      if (filtroTurnoGeral !== 'todos' && t.turno !== filtroTurnoGeral) return false
      if (filtroSegGeral !== 'todos' && (t.segmento || '') !== filtroSegGeral) return false
      return true
    })
  }, [turmasAtivasTodas, filtroSede, filtroTurnoGeral, filtroSegGeral])

  // Turmas visíveis nas colunas da Grade Geral
  const turmasVisiveisGeral = useMemo(() => {
    const q = buscaTurmaGeral.trim().toLowerCase()
    return turmasFiltradasParaDropdown.filter(t => {
      if (filtroTurmaEspecifica !== 'todas' && t.id !== filtroTurmaEspecifica) return false
      if (q) {
        const matchNome = t.nome.toLowerCase().includes(q)
        const matchSeg = (t.segmento || '').toLowerCase().includes(q)
        const matchTurno = t.turno.toLowerCase().includes(q)
        if (!matchNome && !matchSeg && !matchTurno) return false
      }
      return true
    })
  }, [turmasFiltradasParaDropdown, filtroTurmaEspecifica, buscaTurmaGeral])

  // Mantém compatibilidade com subView = 'turma'
  const turmasAtivas = turmasFiltradasParaDropdown.length > 0 ? turmasFiltradasParaDropdown : turmasAtivasTodas

  // Dias ativos dinâmicos (suporta Sábado quando houver modelo/aula no Sábado)
  const diasAtivosSemana = useMemo<DiaSemanaId[]>(() => {
    const set = new Set<DiaSemanaId>([1, 2, 3, 4, 5])
    for (const m of projeto.modelosHorario) {
      for (const d of m.diasAtivos) set.add(d)
    }
    for (const a of aulas) set.add(a.dia)
    return Array.from(set).sort((a, b) => a - b) as DiaSemanaId[]
  }, [projeto.modelosHorario, aulas])

  // Contagem de aulas alocadas por dia (considerando turmas visíveis)
  const contagemAulasPorDia = useMemo(() => {
    const map = new Map<DiaSemanaId, number>()
    for (const d of diasAtivosSemana) map.set(d, 0)
    const targetTurmaIds = new Set(turmasVisiveisGeral.map(t => t.id))
    for (const a of aulas) {
      if (targetTurmaIds.has(a.turmaId)) {
        map.set(a.dia, (map.get(a.dia) || 0) + 1)
      }
    }
    return map
  }, [diasAtivosSemana, aulas, turmasVisiveisGeral])

  const irParaDiaAnterior = () => {
    const idx = diasAtivosSemana.indexOf(diaGeral)
    if (idx > 0) setDiaGeral(diasAtivosSemana[idx - 1])
    else setDiaGeral(diasAtivosSemana[diasAtivosSemana.length - 1])
  }

  const irParaProximoDia = () => {
    const idx = diasAtivosSemana.indexOf(diaGeral)
    if (idx < diasAtivosSemana.length - 1) setDiaGeral(diasAtivosSemana[idx + 1])
    else setDiaGeral(diasAtivosSemana[0])
  }

  const hasFiltrosAtivos =
    filtroSede !== 'todas' ||
    filtroTurnoGeral !== 'todos' ||
    filtroSegGeral !== 'todos' ||
    filtroTurmaEspecifica !== 'todas' ||
    buscaTurmaGeral.trim().length > 0 ||
    destacarProfId !== ''

  const limparFiltrosGerais = () => {
    setFiltroSede('todas')
    setFiltroTurnoGeral('todos')
    setFiltroSegGeral('todos')
    setFiltroTurmaEspecifica('todas')
    setBuscaTurmaGeral('')
    setDestacarProfId('')
  }

  // Faixas de horário dinâmicas baseadas nas turmas visíveis
  const faixasUnicasDia = useMemo(() => {
    const seen = new Map<string, { inicio: string; fim: string; inicioMin: number }>()
    const targetList = turmasVisiveisGeral.length > 0 ? turmasVisiveisGeral : turmasAtivasTodas
    for (const t of targetList) {
      const m = modeloMap.get(t.modeloHorarioId)
      for (const f of m?.faixas || []) {
        if (f.tipo !== 'aula') continue
        const key = `${f.inicio}-${f.fim}`
        if (!seen.has(key)) {
          seen.set(key, { inicio: f.inicio, fim: f.fim, inicioMin: parseTimeToMinutes(f.inicio) })
        }
      }
    }
    return Array.from(seen.entries())
      .sort((a, b) => a[1].inicioMin - b[1].inicioMin)
      .map(([key, val]) => ({ key, ...val }))
  }, [turmasVisiveisGeral, turmasAtivasTodas, modeloMap])

  const relatorio = useMemo(() => gerarRelatorioCargaHoraria(projeto, aulas), [projeto, aulas])

  useEffect(() => {
    if (!turmasAtivas.some(t => t.id === turmaSelId)) {
      setTurmaSelId(turmasAtivas[0]?.id || '')
    }
  }, [turmasAtivas, turmaSelId])

  useEffect(() => {
    const dlg = manualDialogRef.current
    if (!dlg) return
    if (manualSlotTarget && !dlg.open) dlg.showModal()
    else if (!manualSlotTarget && dlg.open) dlg.close()
  }, [manualSlotTarget])

  // Desfazer / Refazer seguros com limpeza de estado de arrasto
  const handleUndoClick = () => {
    setAulaEmMovimento(null)
    setPendenteEmEncaixe(null)
    onUndo()
  }

  const handleRedoClick = () => {
    setAulaEmMovimento(null)
    setPendenteEmEncaixe(null)
    onRedo()
  }

  // Atalhos de teclado universais: Ctrl+Z (Desfazer) e Ctrl+Y / Ctrl+Shift+Z (Refazer)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }

      const isMac = typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform)
      const modKey = isMac ? e.metaKey : e.ctrlKey

      if (modKey && !e.altKey) {
        if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
          e.preventDefault()
          if (canUndo) handleUndoClick()
        } else if ((e.key.toLowerCase() === 'y' && !e.shiftKey) || (e.key.toLowerCase() === 'z' && e.shiftKey)) {
          e.preventDefault()
          if (canRedo) handleRedoClick()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [canUndo, canRedo, onUndo, onRedo])

  const turmaAtual = turmasAtivas.find(t => t.id === turmaSelId) || turmasAtivas[0]
  const modeloTurmaAtual = turmaAtual ? modeloMap.get(turmaAtual.modeloHorarioId) : undefined

  // Aulas pendentes da turma atual (diferença entre matriz prevista e aulas já na grade)
  const pendentesTurmaAtual = useMemo(() => {
    if (!turmaAtual || !cenario) return []
    const alocsTurma = projeto.alocacoes.filter(a => a.turmaId === turmaAtual.id && a.aulasSemana > 0)
    const out: Array<{ alocacao: AlocacaoCurricular; faltante: number; discNome: string; cor: string }> = []
    for (const al of alocsTurma) {
      const placed = aulas.filter(a => a.alocacaoId === al.id).length
      const faltante = al.aulasSemana - placed
      if (faltante > 0) {
        const d = discMap.get(al.disciplinaId)
        out.push({
          alocacao: al,
          faltante,
          discNome: d?.nome || 'Disciplina',
          cor: al.cor || d?.cor || '#2563eb',
        })
      }
    }
    return out
  }, [turmaAtual, cenario, projeto.alocacoes, aulas, discMap])

  const toggleLock = (aulaId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    onUpdateAulas(aulas.map(a => (a.id === aulaId ? { ...a, fixa: !a.fixa } : a)))
  }

  const removeAula = (aulaId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    onUpdateAulas(aulas.filter(a => a.id !== aulaId))
    if (aulaEmMovimento?.id === aulaId) setAulaEmMovimento(null)
  }

  const inserirAulaNoSlot = (aloc: AlocacaoCurricular, dia: DiaSemanaId, faixa: FaixaHorario) => {
    if (!turmaAtual) return
    const disc = discMap.get(aloc.disciplinaId)
    const ambId = aloc.ambienteId || disc?.ambientePadraoId || turmaAtual.salaBaseId
    const ambNome = ambId ? ambMap.get(ambId)?.nome : undefined
    const nova: AulaAlocada = {
      id: `AU-MAN-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      alocacaoId: aloc.id,
      turmaId: turmaAtual.id,
      unidadeId: turmaAtual.unidadeId,
      dia,
      faixaId: faixa.id,
      ordem: faixa.ordem,
      inicio: faixa.inicio,
      fim: faixa.fim,
      inicioMin: parseTimeToMinutes(faixa.inicio),
      fimMin: parseTimeToMinutes(faixa.fim),
      disciplinaId: aloc.disciplinaId,
      disciplinaNome: disc?.nome || 'Disciplina',
      disciplinaSigla: disc?.sigla || 'DISC',
      professoresIds: [...aloc.professoresIds],
      ambienteId: ambId,
      ambienteNome: ambNome,
      cor: aloc.cor || disc?.cor || '#2563eb',
      fixa: false,
      syncGroupId: aloc.syncGroupId,
    }
    const evaluated = avaliarGradeCompleta(projeto, [...aulas, nova])
    onUpdateAulas(evaluated.aulasComConflitos)
    toast.success(`${nova.disciplinaNome} encaixada em ${DIAS_SEMANA_LABELS[dia].curto} ${faixa.inicio}!`)
  }

  const moveOrSwapAula = (moving: AulaAlocada, dia: DiaSemanaId, faixa: FaixaHorario, existingAula?: AulaAlocada) => {
    if (existingAula && existingAula.id === moving.id) {
      setAulaEmMovimento(null)
      return
    }
    if (existingAula?.fixa) {
      toast.error('A aula de destino está travada (🔒).')
      return
    }

    const aval = avaliarSlotParaAula(projeto, aulas, moving, dia, faixa)
    if (aval.status === 'conflito') {
      toast.warning(`Movido com alerta de conflito: ${aval.motivos[0] || ''}`)
    }

    const next = aulas.map(a => {
      if (a.id === moving.id) {
        return {
          ...a,
          dia,
          faixaId: faixa.id,
          ordem: faixa.ordem,
          inicio: faixa.inicio,
          fim: faixa.fim,
          inicioMin: parseTimeToMinutes(faixa.inicio),
          fimMin: parseTimeToMinutes(faixa.fim),
        }
      }
      if (existingAula && a.id === existingAula.id) {
        return {
          ...a,
          dia: moving.dia,
          faixaId: moving.faixaId,
          ordem: moving.ordem,
          inicio: moving.inicio,
          fim: moving.fim,
          inicioMin: moving.inicioMin,
          fimMin: moving.fimMin,
        }
      }
      return a
    })

    const evaluated = avaliarGradeCompleta(projeto, next)
    onUpdateAulas(evaluated.aulasComConflitos)
    setAulaEmMovimento(null)
    toast.success(existingAula ? 'Aulas trocadas com sucesso!' : 'Aula movida com sucesso!')
  }

  const handleSlotClick = (dia: DiaSemanaId, faixa: FaixaHorario, existingAula?: AulaAlocada) => {
    if (faixa.tipo !== 'aula' || !turmaAtual) return

    // Modo 1: Encaixando aula pendente
    if (pendenteEmEncaixe) {
      if (existingAula) {
        toast.info('Escolha um horário Livre para encaixar esta aula pendente.')
        return
      }
      const aval = avaliarSlotParaNovaAula(projeto, aulas, pendenteEmEncaixe, turmaAtual, dia, faixa)
      if (aval.status === 'conflito') {
        toast.warning(`Encaixado com conflito: ${aval.motivos[0] || ''}`)
      }
      inserirAulaNoSlot(pendenteEmEncaixe, dia, faixa)
      const placedAfter = aulas.filter(a => a.alocacaoId === pendenteEmEncaixe.id).length + 1
      if (placedAfter >= pendenteEmEncaixe.aulasSemana) {
        setPendenteEmEncaixe(null)
      }
      return
    }

    // Modo 2: Sem aula selecionada -> selecionar aula existente ou abrir modal rápido em espaço livre
    if (!aulaEmMovimento) {
      if (existingAula) {
        if (existingAula.fixa) {
          toast.info('Esta aula está travada (🔒). Destrave antes de mover.')
          return
        }
        setAulaEmMovimento(existingAula)
      } else {
        setManualSlotTarget({ dia, faixa })
      }
      return
    }

    // Modo 3: Movendo/trocando aula selecionada
    moveOrSwapAula(aulaEmMovimento, dia, faixa, existingAula)
  }

  const setLockAllTurma = (lock: boolean) => {
    if (!turmaAtual) return
    onUpdateAulas(aulas.map(a => (a.turmaId === turmaAtual.id ? { ...a, fixa: lock } : a)))
    toast.success(lock ? `Todas as aulas de ${turmaAtual.nome} foram travadas!` : `Aulas de ${turmaAtual.nome} destravadas!`)
  }

  const exportarExcel = async () => {
    const XLSX = await import('xlsx')
    const wb = XLSX.utils.book_new()

    const rowsTurmas = aulas.map(a => {
      const turma = projeto.turmas.find(t => t.id === a.turmaId)
      return {
        Sede: sedeMap.get(a.unidadeId)?.nome || '',
        Turma: turma?.nome || a.turmaId,
        Dia: DIAS_SEMANA_LABELS[a.dia]?.completo || a.dia,
        Horario: `${a.inicio} - ${a.fim}`,
        Disciplina: a.disciplinaNome,
        Professores: a.professoresIds.map(id => profMap.get(id)?.nome || id).join(' + '),
        Ambiente: a.ambienteNome || '',
        Conflitos: (a.conflitos || []).map(c => c.mensagem).join(' | '),
      }
    })
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rowsTurmas), 'Grade_Geral')

    const rowsProfs = relatorio.porProfessor.map(r => ({
      Professor: r.nome,
      Aulas_Previstas: r.aulasPrevistas,
      Aulas_Alocadas: r.aulasAlocadas,
      Dias_Trabalhados: r.diasTrabalhados,
      Janelas_Semana: r.janelasSemana,
      Trocas_Sede: r.trocasSede,
      Turmas: r.turmasDetalhes.map(d => `${d.turmaNome} (${d.disciplinaNome}: ${d.aulas})`).join(', '),
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rowsProfs), 'Carga_Professores')

    const rowsCargaTurmas = relatorio.porTurma.flatMap(t =>
      t.disciplinas.map(d => ({
        Sede: t.sedeNome,
        Turma: t.turmaNome,
        Turno: t.turno,
        Disciplina: d.disciplinaNome,
        Professor: d.professoresNomes,
        Aulas_Previstas: d.previstas,
        Aulas_Alocadas: d.alocadas,
      }))
    )
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rowsCargaTurmas), 'Carga_Turmas')

    XLSX.writeFile(wb, `Horario_Escolar_${projeto.anoLetivo}_${cenario?.nome || 'Grade'}.xlsx`)
    toast.success('Planilha Excel exportada com 3 abas!')
  }

  const copyPublicLink = (tipo: 'professores' | 'turmas') => {
    if (typeof window === 'undefined') return
    const url = `${window.location.origin}/horario-publico?tipo=${tipo}&ano=${encodeURIComponent(projeto.anoLetivo)}`
    navigator.clipboard.writeText(url)
    toast.success(`Link público dos ${tipo === 'professores' ? 'Professores' : 'Alunos/Turmas'} copiado!`)
  }

  if (!cenario) {
    return (
      <div className="card" style={{ padding: 48, textAlign: 'center' }}>
        <Calendar size={44} style={{ margin: '0 auto 14px', opacity: 0.35 }} />
        <h3 style={{ fontSize: 17, fontWeight: 800, margin: '0 0 8px' }}>Nenhum horário gerado ainda</h3>
        <p style={{ fontSize: 13, color: 'hsl(var(--text-muted))', margin: '0 0 20px' }}>
          Vá até a aba <strong>Diagnóstico & Gerador</strong> para executar o algoritmo automático ou carregar a demonstração.
        </p>
        <button type="button" className="btn btn-primary" onClick={onIrParaGerador}>
          Ir para Diagnóstico & Gerador
        </button>
      </div>
    )
  }

  const realNaoAlocadas = relatorio.porTurma.flatMap(t =>
    t.disciplinas
      .filter(d => d.previstas > d.alocadas)
      .map(d => ({
        turmaId: t.turmaId,
        turmaNome: t.turmaNome,
        disciplinaNome: d.disciplinaNome,
        faltante: d.previstas - d.alocadas,
      }))
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* KPIs de Qualidade */}
      {metricas && (
        <div className="no-print" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(148px, 1fr))', gap: 10 }}>
          <div className="kpi-card" style={{ padding: 14 }}>
            <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', fontWeight: 700 }}>SCORE GERAL</div>
            <div style={{ fontSize: 23, fontWeight: 900, color: metricas.scoreGeral >= 85 ? 'var(--h-accent-green)' : 'var(--h-accent-amber)' }}>
              {metricas.scoreGeral}%
            </div>
          </div>
          <div className="kpi-card" style={{ padding: 14 }}>
            <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', fontWeight: 700 }}>AULAS ENCAIXADAS</div>
            <div style={{ fontSize: 23, fontWeight: 900, color: 'var(--h-accent-blue)' }}>
              {metricas.totalAulasAlocadas}/{metricas.totalAulasPrevistas}
            </div>
          </div>
          <div className="kpi-card" style={{ padding: 14 }}>
            <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', fontWeight: 700 }}>CHOQUES</div>
            <div style={{ fontSize: 23, fontWeight: 900, color: metricas.choquesProfessor === 0 ? 'var(--h-accent-green)' : 'var(--h-accent-red)' }}>
              {metricas.choquesProfessor}
            </div>
          </div>
          <div className="kpi-card" style={{ padding: 14 }}>
            <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', fontWeight: 700 }}>JANELAS PROF.</div>
            <div style={{ fontSize: 23, fontWeight: 900, color: metricas.totalJanelasProfessores === 0 ? 'var(--h-accent-green)' : 'var(--h-accent-amber)' }}>
              {metricas.totalJanelasProfessores}
            </div>
          </div>
          <div className="kpi-card" style={{ padding: 14 }}>
            <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', fontWeight: 700 }}>RESTRIÇÕES VIOLADAS</div>
            <div
              style={{
                fontSize: 23,
                fontWeight: 900,
                color: metricas.violacoesDisponibilidade + metricas.violacoesAmbiente + metricas.violacoesDeslocamento === 0 ? 'var(--h-accent-green)' : 'var(--h-accent-red)',
              }}
            >
              {metricas.violacoesDisponibilidade + metricas.violacoesAmbiente + metricas.violacoesDeslocamento}
            </div>
          </div>
          <div className="kpi-card" style={{ padding: 14 }}>
            <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', fontWeight: 700 }}>TROCAS DE SEDE</div>
            <div style={{ fontSize: 23, fontWeight: 900, color: 'var(--h-accent-purple)' }}>
              {metricas.trocasSedeNoDia}
            </div>
          </div>
        </div>
      )}

      {/* Aulas pendentes globais */}
      {realNaoAlocadas.length > 0 && (
        <div
          className="no-print"
          style={{
            padding: 14,
            borderRadius: 12,
            background: 'var(--h-accent-red-soft)',
            border: '1px solid var(--h-accent-red-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--h-accent-red)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={16} />
            {realNaoAlocadas.reduce((a, n) => a + n.faltante, 0)} aula(s) ainda faltando na grade (clique para ir à turma e encaixar):
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {realNaoAlocadas.map((n, i) => (
              <button
                key={`${n.turmaId}-${i}`}
                type="button"
                onClick={() => {
                  setTurmaSelId(n.turmaId)
                  setSubView('turma')
                }}
                className="badge badge-danger"
                style={{ fontSize: 11, cursor: 'pointer', border: 'none' }}
              >
                {n.turmaNome} • {n.disciplinaNome} ({n.faltante}x) →
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Barra de Sub-visões, Undo/Redo & Exportação */}
      <div className="card no-print" style={{ padding: 12, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            { id: 'geral', label: 'Grade Geral (Turmas)', icon: <Layers size={14} /> },
            { id: 'turma', label: 'Editar por Turma', icon: <ArrowLeftRight size={14} /> },
            { id: 'professores', label: 'Horário Professores', icon: <UserCheck size={14} /> },
            { id: 'ambientes', label: 'Ambientes / Quadras', icon: <FlaskConical size={14} /> },
            { id: 'relatorios', label: 'Carga Horária', icon: <Users size={14} /> },
          ].map(v => (
            <button
              key={v.id}
              type="button"
              className={subView === v.id ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
              onClick={() => {
                setSubView(v.id as SubView)
                setAulaEmMovimento(null)
                setPendenteEmEncaixe(null)
              }}
            >
              {v.icon}
              {v.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {/* Botão Desfazer */}
          <button
            type="button"
            className="btn btn-sm"
            disabled={!canUndo}
            onClick={handleUndoClick}
            title={canUndo ? 'Desfazer última edição (Ctrl+Z ou Cmd+Z)' : 'Nenhuma ação para desfazer'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 13px',
              borderRadius: 9,
              fontWeight: 700,
              fontSize: 12,
              cursor: canUndo ? 'pointer' : 'not-allowed',
              transition: 'all 0.2s ease',
              background: canUndo ? 'hsl(var(--bg-surface-elevated, #ffffff))' : 'hsl(var(--bg-muted, #f1f5f9))',
              color: canUndo ? 'hsl(var(--text-primary, #0f172a))' : 'hsl(var(--text-muted, #94a3b8))',
              border: canUndo ? '1px solid hsl(var(--border-default, #cbd5e1))' : '1px solid hsl(var(--border-subtle, #e2e8f0))',
              boxShadow: canUndo ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
              opacity: canUndo ? 1 : 0.5,
            }}
          >
            <RotateCcw size={14} style={{ strokeWidth: 2.2 }} />
            <span>Desfazer</span>
            {undoCount > 0 && (
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  background: 'hsl(var(--bg-muted, #e2e8f0))',
                  color: 'hsl(var(--text-muted, #64748b))',
                  padding: '1px 6px',
                  borderRadius: 10,
                  marginLeft: 2,
                }}
              >
                {undoCount}
              </span>
            )}
          </button>

          {/* Botão Refazer Destacado com Cor Própria */}
          <button
            type="button"
            className="btn btn-sm"
            disabled={!canRedo}
            onClick={handleRedoClick}
            title={canRedo ? 'Refazer edição (Ctrl+Y ou Cmd+Shift+Z)' : 'Nenhuma ação para refazer'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 9,
              fontWeight: 800,
              fontSize: 12,
              cursor: canRedo ? 'pointer' : 'not-allowed',
              transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
              background: canRedo
                ? 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)'
                : 'hsl(var(--bg-muted, #f1f5f9))',
              color: canRedo ? '#ffffff' : 'hsl(var(--text-muted, #94a3b8))',
              border: canRedo ? '1.5px solid #4338ca' : '1px solid hsl(var(--border-subtle, #e2e8f0))',
              boxShadow: canRedo ? '0 3px 12px rgba(79, 70, 229, 0.4)' : 'none',
              opacity: canRedo ? 1 : 0.5,
              transform: canRedo ? 'scale(1.02)' : 'none',
            }}
          >
            <RotateCw size={14} style={{ strokeWidth: 2.5 }} />
            <span>Refazer</span>
            {redoCount > 0 && (
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 900,
                  background: 'rgba(255, 255, 255, 0.28)',
                  color: '#ffffff',
                  padding: '1px 6px',
                  borderRadius: 10,
                  marginLeft: 2,
                }}
              >
                {redoCount}
              </span>
            )}
          </button>

          <button type="button" className="btn btn-secondary btn-sm" onClick={exportarExcel}>
            <Download size={14} /> Excel
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
            <Printer size={14} /> Imprimir / PDF
          </button>
        </div>
      </div>

      {/* Barra de Publicação & Links Ao Vivo */}
      <div
        className="card no-print"
        style={{
          padding: '12px 16px',
          background: 'var(--h-accent-green-soft)',
          border: '1px solid var(--h-accent-green-border)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Globe size={16} style={{ color: 'var(--h-accent-green)' }} />
            <span style={{ fontSize: 13, fontWeight: 800 }}>Publicação & Links Ao Vivo:</span>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={syncRotinaOnPublish}
              onChange={e => setSyncRotinaOnPublish(e.target.checked)}
            />
            Sincronizar com Grade Oficial do ERP (`Horários`)
          </label>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => copyPublicLink('professores')}>
            <Copy size={13} /> Link Professores
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => copyPublicLink('turmas')}>
            <Copy size={13} /> Link Alunos/Turmas
          </button>
          <a
            href={`/horario-publico?tipo=turmas&ano=${encodeURIComponent(projeto.anoLetivo)}`}
            target="_blank"
            rel="noreferrer"
            className="btn btn-secondary btn-sm"
          >
            <ExternalLink size={13} /> Abrir Portal
          </a>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={isPublishing}
            onClick={() => onPublish(syncRotinaOnPublish)}
          >
            <Send size={13} /> {isPublishing ? 'Publicando...' : 'Publicar Horário'}
          </button>
        </div>
      </div>

      {/* ════════════ SUB-VISÃO 1: GRADE GERAL (TODAS AS TURMAS) ════════════ */}
      {subView === 'geral' && (
        <div className="card" style={{ padding: 16 }}>
          {/* Painel de Filtros Moderno, Leve e Intuitivo */}
          <div className="horario-filter-box no-print">
            {/* Linha 1: Seletor de Dias da Semana + Controles de Navegação e Densidade */}
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: 'hsl(var(--text-muted))',
                    marginRight: 2,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <Calendar size={14} style={{ color: 'var(--h-accent-blue)' }} /> Dia:
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-sm"
                  onClick={irParaDiaAnterior}
                  title="Dia anterior"
                  style={{ width: 28, height: 28, borderRadius: 8 }}
                >
                  <ChevronLeft size={16} />
                </button>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {diasAtivosSemana.map(d => {
                    const isSelected = diaGeral === d
                    const countAulas = contagemAulasPorDia.get(d) || 0
                    return (
                      <button
                        key={d}
                        type="button"
                        className="horario-day-pill-btn"
                        data-active={isSelected}
                        onClick={() => setDiaGeral(d)}
                      >
                        <span>{DIAS_SEMANA_LABELS[d].completo}</span>
                        <span className="horario-day-badge">{countAulas}</span>
                      </button>
                    )
                  })}
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-sm"
                  onClick={irParaProximoDia}
                  title="Próximo dia"
                  style={{ width: 28, height: 28, borderRadius: 8 }}
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              {/* Densidade e Resumo de Turmas */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'hsl(var(--text-muted))',
                    padding: '4px 8px',
                    borderRadius: 8,
                    background: 'hsl(var(--bg-surface))',
                    border: '1px solid hsl(var(--border-subtle))',
                  }}
                >
                  Mostrando {turmasVisiveisGeral.length} de {turmasAtivasTodas.length} turmas
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ fontSize: 11, padding: '4px 8px' }}
                  onClick={() => setDensidadeGrade(prev => (prev === 'normal' ? 'compacta' : 'normal'))}
                  title="Alternar entre modo normal e compacto para visualizar mais turmas"
                >
                  {densidadeGrade === 'compacta' ? '↔️ Modo Normal' : '🤏 Modo Compacto'}
                </button>
              </div>
            </div>

            {/* Linha 2: Filtros de Segmento, Turno, Turma, Sede, Docente e Limpar */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                gap: 8,
                alignItems: 'center',
                paddingTop: 10,
                borderTop: '1px solid hsl(var(--border-subtle))',
              }}
            >
              {/* Filtro: Busca rápida de turma por texto */}
              <div style={{ position: 'relative' }}>
                <Search size={13} style={{ position: 'absolute', left: 10, top: 10, color: 'hsl(var(--text-muted))' }} />
                <input
                  className="form-input"
                  style={{ paddingLeft: 30, paddingRight: buscaTurmaGeral ? 26 : 8, fontSize: 12, width: '100%' }}
                  placeholder="Buscar turma..."
                  value={buscaTurmaGeral}
                  onChange={e => setBuscaTurmaGeral(e.target.value)}
                />
                {buscaTurmaGeral && (
                  <button
                    type="button"
                    onClick={() => setBuscaTurmaGeral('')}
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: 8,
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'hsl(var(--text-muted))',
                      padding: 0,
                    }}
                    title="Limpar busca"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Filtro: Segmento de Ensino */}
              <div>
                <select
                  className="form-input"
                  style={{
                    fontSize: 12,
                    width: '100%',
                    fontWeight: filtroSegGeral !== 'todos' ? 800 : 500,
                    borderColor: filtroSegGeral !== 'todos' ? 'var(--h-accent-blue)' : undefined,
                  }}
                  value={filtroSegGeral}
                  onChange={e => {
                    setFiltroSegGeral(e.target.value)
                    setFiltroTurmaEspecifica('todas')
                  }}
                >
                  <option value="todos">Todos os Segmentos</option>
                  {segmentosDisponiveis.map(seg => {
                    const count = turmasAtivasTodas.filter(t => t.segmento === seg).length
                    return (
                      <option key={seg} value={seg}>
                        {seg} ({count})
                      </option>
                    )
                  })}
                </select>
              </div>

              {/* Filtro: Turno */}
              <div>
                <select
                  className="form-input"
                  style={{
                    fontSize: 12,
                    width: '100%',
                    fontWeight: filtroTurnoGeral !== 'todos' ? 800 : 500,
                    borderColor: filtroTurnoGeral !== 'todos' ? 'var(--h-accent-blue)' : undefined,
                  }}
                  value={filtroTurnoGeral}
                  onChange={e => {
                    setFiltroTurnoGeral(e.target.value)
                    setFiltroTurmaEspecifica('todas')
                  }}
                >
                  <option value="todos">Todos os Turnos</option>
                  {turnosDisponiveis.map(tr => {
                    const count = turmasAtivasTodas.filter(t => t.turno === tr).length
                    return (
                      <option key={tr} value={tr}>
                        {tr} ({count})
                      </option>
                    )
                  })}
                </select>
              </div>

              {/* Filtro: Turma Específica */}
              <div>
                <select
                  className="form-input"
                  style={{
                    fontSize: 12,
                    width: '100%',
                    fontWeight: filtroTurmaEspecifica !== 'todas' ? 800 : 500,
                    borderColor: filtroTurmaEspecifica !== 'todas' ? 'var(--h-accent-blue)' : undefined,
                  }}
                  value={filtroTurmaEspecifica}
                  onChange={e => setFiltroTurmaEspecifica(e.target.value)}
                >
                  <option value="todas">Todas as Turmas ({turmasFiltradasParaDropdown.length})</option>
                  {turmasFiltradasParaDropdown.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.nome}
                    </option>
                  ))}
                </select>
              </div>

              {/* Filtro: Sede (se > 1) */}
              {projeto.sedes.length > 1 && (
                <div>
                  <select
                    className="form-input"
                    style={{ fontSize: 12, width: '100%' }}
                    value={filtroSede}
                    onChange={e => setFiltroSede(e.target.value)}
                  >
                    <option value="todas">Todas as Sedes</option>
                    {projeto.sedes.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.nome}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Filtro: Destacar Professor */}
              <div>
                <select
                  className="form-input"
                  style={{
                    fontSize: 12,
                    width: '100%',
                    fontWeight: destacarProfId ? 800 : 500,
                    borderColor: destacarProfId ? 'var(--h-accent-blue)' : undefined,
                  }}
                  value={destacarProfId}
                  onChange={e => setDestacarProfId(e.target.value)}
                >
                  <option value="">Destacar professor...</option>
                  {projeto.professores.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </div>

              {/* Botão: Limpar Filtros */}
              {hasFiltrosAtivos && (
                <div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{
                      width: '100%',
                      fontSize: 11,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      color: 'var(--h-accent-red)',
                      borderColor: 'var(--h-accent-red-border)',
                    }}
                    onClick={limparFiltrosGerais}
                    title="Resetar todos os filtros para padrão"
                  >
                    <X size={12} /> Limpar Filtros
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Tabela Sticky da Grade Geral */}
          <div
            tabIndex={0}
            role="region"
            aria-label="Grade Geral por Turmas"
            className={`horario-sticky-table-wrap ${densidadeGrade === 'compacta' ? 'horario-table-compact' : ''}`}
          >
            <table>
              <thead>
                <tr>
                  <th
                    className="horario-sticky-corner"
                    style={{
                      width: densidadeGrade === 'compacta' ? 95 : 115,
                      padding: densidadeGrade === 'compacta' ? '8px 6px' : '10px 10px',
                      textAlign: 'left',
                    }}
                  >
                    Horário
                  </th>
                  {turmasVisiveisGeral.map(t => (
                    <th
                      key={t.id}
                      style={{
                        textAlign: 'center',
                        minWidth: densidadeGrade === 'compacta' ? 114 : 148,
                        padding: densidadeGrade === 'compacta' ? '6px 4px' : '8px 6px',
                        cursor: 'pointer',
                      }}
                      onClick={() => {
                        setTurmaSelId(t.id)
                        setSubView('turma')
                      }}
                      title="Clique para abrir e editar esta turma individualmente"
                    >
                      <div
                        style={{
                          fontWeight: 800,
                          fontSize: densidadeGrade === 'compacta' ? 11 : 12,
                          color: 'hsl(var(--text-primary))',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          maxWidth: densidadeGrade === 'compacta' ? 120 : 150,
                          margin: '0 auto',
                        }}
                      >
                        {t.nome}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 4,
                          marginTop: 3,
                          flexWrap: 'wrap',
                        }}
                      >
                        {t.segmento && (
                          <span
                            style={{
                              fontSize: 9,
                              fontWeight: 700,
                              padding: '1px 5px',
                              borderRadius: 4,
                              background: 'var(--h-accent-blue-soft)',
                              color: 'var(--h-accent-blue)',
                              border: '1px solid var(--h-accent-blue-border)',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {t.segmento}
                          </span>
                        )}
                        <span style={{ fontSize: 9, color: 'hsl(var(--text-muted))', fontWeight: 600 }}>
                          {t.turno}
                        </span>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {faixasUnicasDia.map(fx => (
                  <tr key={fx.key}>
                    <th
                      className="horario-sticky-col"
                      style={{
                        textAlign: 'left',
                        padding: densidadeGrade === 'compacta' ? '6px 8px' : '8px 10px',
                        fontSize: densidadeGrade === 'compacta' ? 10 : 11,
                        fontWeight: 700,
                      }}
                    >
                      {fx.inicio} – {fx.fim}
                    </th>
                    {turmasVisiveisGeral.map(t => {
                      const aula = aulas.find(
                        a => a.turmaId === t.id && a.dia === diaGeral && `${a.inicio}-${a.fim}` === fx.key
                      )
                      const hasConflict = (aula?.conflitos?.length || 0) > 0
                      const matchesHighlight = !destacarProfId || Boolean(aula?.professoresIds.includes(destacarProfId))
                      const profs = (aula?.professoresIds || [])
                        .map(id => profMap.get(id)?.apelido || profMap.get(id)?.nome?.split(' ')[0])
                        .join(' + ')

                      return (
                        <td
                          key={t.id}
                          style={{
                            padding: densidadeGrade === 'compacta' ? 3 : 5,
                            textAlign: 'center',
                            cursor: 'pointer',
                            opacity: destacarProfId && aula && !matchesHighlight ? 0.2 : 1,
                          }}
                          onClick={() => {
                            setTurmaSelId(t.id)
                            setSubView('turma')
                          }}
                          title={hasConflict ? aula?.conflitos?.map(c => c.mensagem).join('\n') : `Clique para editar ${t.nome}`}
                        >
                          {aula ? (
                            <div
                              className="horario-cell-card"
                              style={{
                                padding: densidadeGrade === 'compacta' ? '4px 4px' : '7px 6px',
                                borderRadius: 8,
                                background: hasConflict ? 'var(--h-accent-red-soft)' : `${aula.cor}18`,
                                border: hasConflict
                                  ? '2px solid var(--h-accent-red)'
                                  : destacarProfId && matchesHighlight
                                  ? '2px solid var(--h-accent-blue)'
                                  : `1px solid ${aula.cor}44`,
                                minHeight: densidadeGrade === 'compacta' ? 42 : 54,
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'center',
                                gap: densidadeGrade === 'compacta' ? 1 : 2,
                                transition: 'all 0.15s ease',
                              }}
                            >
                              <div
                                style={{
                                  fontSize: densidadeGrade === 'compacta' ? 11 : 12,
                                  fontWeight: 800,
                                  color: hasConflict ? 'var(--h-accent-red)' : aula.cor,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: 2,
                                }}
                              >
                                <span>{aula.disciplinaSigla}</span>
                                {aula.fixa && <span style={{ fontSize: 9 }}>🔒</span>}
                              </div>
                              <div
                                style={{
                                  fontSize: densidadeGrade === 'compacta' ? 9 : 10,
                                  fontWeight: 600,
                                  color: 'hsl(var(--text-secondary))',
                                  maxWidth: densidadeGrade === 'compacta' ? 98 : 130,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                  margin: '0 auto',
                                }}
                              >
                                {profs || 'Sem prof.'}
                              </div>
                              {aula.ambienteNome && (
                                <div
                                  style={{
                                    fontSize: 8.5,
                                    color: 'hsl(var(--text-muted))',
                                    maxWidth: densidadeGrade === 'compacta' ? 98 : 130,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    margin: '0 auto',
                                  }}
                                >
                                  {aula.ambienteNome}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div style={{ fontSize: 11, color: 'hsl(var(--text-disabled))' }}>—</div>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
                {turmasVisiveisGeral.length === 0 && (
                  <tr>
                    <td
                      colSpan={2}
                      style={{
                        padding: 36,
                        textAlign: 'center',
                        color: 'hsl(var(--text-muted))',
                        fontSize: 13,
                      }}
                    >
                      <div>Nenhuma turma encontrada para os filtros selecionados.</div>
                      <div style={{ marginTop: 8 }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={limparFiltrosGerais}>
                          Limpar Filtros
                        </button>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ════════════ SUB-VISÃO 2: EDIÇÃO POR TURMA + SEMÁFORO + ENCAIXE ════════════ */}
      {subView === 'turma' && turmaAtual && modeloTurmaAtual && (
        <div className="card" style={{ padding: 16 }}>
          <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <select
                className="form-input"
                style={{ width: 255, fontWeight: 700 }}
                value={turmaAtual.id}
                onChange={e => {
                  setTurmaSelId(e.target.value)
                  setAulaEmMovimento(null)
                  setPendenteEmEncaixe(null)
                }}
              >
                {turmasAtivas.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.nome} ({sedeMap.get(t.unidadeId)?.nome})
                  </option>
                ))}
              </select>
              <span className="badge badge-primary">{modeloTurmaAtual.nome}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLockAllTurma(true)} title="Travar todas as aulas desta turma">
                <Lock size={12} /> Travar Turma
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLockAllTurma(false)} title="Destravar todas as aulas desta turma">
                <Unlock size={12} /> Destravar
              </button>
            </div>

            {aulaEmMovimento ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 12px', borderRadius: 10, background: 'var(--h-accent-blue-soft)', border: '1px solid var(--h-accent-blue-border)' }}>
                <span style={{ fontSize: 12, fontWeight: 700 }}>
                  Movendo: <strong>{aulaEmMovimento.disciplinaNome}</strong> — Clique ou solte em um slot verde
                </span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAulaEmMovimento(null)}>
                  <X size={13} /> Cancelar
                </button>
              </div>
            ) : pendenteEmEncaixe ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 12px', borderRadius: 10, background: 'var(--h-accent-green-soft)', border: '1px solid var(--h-accent-green-border)' }}>
                <span style={{ fontSize: 12, fontWeight: 700 }}>
                  Encaixando aula pendente: <strong>{discMap.get(pendenteEmEncaixe.disciplinaId)?.nome}</strong>
                </span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPendenteEmEncaixe(null)}>
                  <X size={13} /> Cancelar
                </button>
              </div>
            ) : (
              <span style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                Arraste ou clique numa aula para mover/trocar, ou clique em <strong>+ Livre</strong> para inserir manualmente
              </span>
            )}
          </div>

          {/* Barra de aulas pendentes da turma selecionada */}
          {pendentesTurmaAtual.length > 0 && (
            <div
              className="no-print"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--h-accent-amber-soft)',
                border: '1px solid var(--h-accent-amber-border)',
                marginBottom: 12,
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                alignItems: 'center',
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--h-accent-amber)' }}>
                Aulas faltando em {turmaAtual.nome} (clique para encaixar):
              </span>
              {pendentesTurmaAtual.map(item => {
                const selected = pendenteEmEncaixe?.id === item.alocacao.id
                return (
                  <button
                    key={item.alocacao.id}
                    type="button"
                    onClick={() => {
                      setAulaEmMovimento(null)
                      setPendenteEmEncaixe(selected ? null : item.alocacao)
                    }}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 8,
                      fontSize: 11,
                      fontWeight: 800,
                      cursor: 'pointer',
                      background: selected ? item.cor : 'hsl(var(--bg-surface))',
                      color: selected ? '#fff' : item.cor,
                      border: `1.5px solid ${item.cor}`,
                    }}
                  >
                    + {item.discNome} ({item.faltante}x)
                  </button>
                )
              })}
            </div>
          )}

          <div tabIndex={0} role="region" aria-label={`Grade semanal da turma ${turmaAtual.nome}`} className="horario-sticky-table-wrap">
            <table>
              <thead>
                <tr>
                  <th className="horario-sticky-corner" style={{ width: 130, padding: 10, textAlign: 'left' }}>Horário</th>
                  {modeloTurmaAtual.diasAtivos.map(d => (
                    <th key={d} style={{ textAlign: 'center', padding: 10 }}>{DIAS_SEMANA_LABELS[d].completo}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {modeloTurmaAtual.faixas.map(faixa => {
                  if (faixa.tipo === 'intervalo') {
                    return (
                      <tr key={faixa.id} style={{ background: 'var(--h-accent-amber-soft)' }}>
                        <th className="horario-sticky-col" style={{ fontWeight: 700, fontSize: 11, color: 'var(--h-accent-amber)', padding: '8px 10px', textAlign: 'left' }}>
                          {faixa.inicio} – {faixa.fim}
                        </th>
                        <td colSpan={modeloTurmaAtual.diasAtivos.length} style={{ textAlign: 'center', fontWeight: 800, fontSize: 11, letterSpacing: '0.35em', color: 'var(--h-accent-amber)' }}>
                          {faixa.label?.toUpperCase() || 'INTERVALO'}
                        </td>
                      </tr>
                    )
                  }

                  return (
                    <tr key={faixa.id}>
                      <th className="horario-sticky-col" style={{ fontWeight: 700, fontSize: 12, padding: '8px 10px', textAlign: 'left' }}>
                        <div>{faixa.label || `${faixa.ordem}ª Aula`}</div>
                        <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>{faixa.inicio} – {faixa.fim}</div>
                      </th>
                      {modeloTurmaAtual.diasAtivos.map(dia => {
                        const cell = aulas.find(
                          a => a.turmaId === turmaAtual.id && a.dia === dia && a.faixaId === faixa.id
                        )
                        const isSelected = aulaEmMovimento?.id === cell?.id
                        const aval =
                          pendenteEmEncaixe && !cell
                            ? avaliarSlotParaNovaAula(projeto, aulas, pendenteEmEncaixe, turmaAtual, dia, faixa)
                            : aulaEmMovimento && !isSelected
                            ? avaliarSlotParaAula(projeto, aulas, aulaEmMovimento, dia, faixa)
                            : null

                        const hasConflict = (cell?.conflitos?.length || 0) > 0
                        let borderStyle = cell ? `1.5px solid ${cell.cor}44` : '1.5px dashed hsl(var(--border-subtle))'
                        let bgStyle = cell ? `${cell.cor}16` : 'transparent'

                        if (hasConflict) {
                          borderStyle = '2px solid var(--h-accent-red)'
                          bgStyle = 'var(--h-accent-red-soft)'
                        }
                        if (isSelected) {
                          borderStyle = '2px solid var(--h-accent-blue)'
                          bgStyle = 'var(--h-accent-blue-soft)'
                        } else if (aval) {
                          if (aval.status === 'valido') {
                            borderStyle = '2px dashed var(--h-accent-green)'
                            bgStyle = 'var(--h-accent-green-soft)'
                          } else if (aval.status === 'ocupado') {
                            borderStyle = '2px dashed var(--h-accent-blue)'
                            bgStyle = 'var(--h-accent-blue-soft)'
                          } else if (aval.status === 'aviso') {
                            borderStyle = '2px dashed var(--h-accent-amber)'
                            bgStyle = 'var(--h-accent-amber-soft)'
                          } else if (aval.status === 'conflito') {
                            borderStyle = '2px solid var(--h-accent-red)'
                            bgStyle = 'var(--h-accent-red-soft)'
                          }
                        }

                        const profNames = (cell?.professoresIds || [])
                          .map(id => profMap.get(id)?.apelido || profMap.get(id)?.nome || 'Professor')
                          .join(' + ')

                        return (
                          <td key={dia} style={{ padding: 5 }}>
                            <div
                              draggable={Boolean(cell && !cell.fixa)}
                              onDragStart={() => {
                                if (cell && !cell.fixa) {
                                  setPendenteEmEncaixe(null)
                                  setAulaEmMovimento(cell)
                                }
                              }}
                              onDragOver={e => {
                                if (aulaEmMovimento) e.preventDefault()
                              }}
                              onDrop={e => {
                                e.preventDefault()
                                if (aulaEmMovimento) {
                                  moveOrSwapAula(aulaEmMovimento, dia, faixa, cell)
                                }
                              }}
                              onClick={() => handleSlotClick(dia, faixa, cell)}
                              title={
                                aval
                                  ? aval.motivos.join(' • ')
                                  : hasConflict
                                  ? cell?.conflitos?.map(c => c.mensagem).join('\n')
                                  : undefined
                              }
                              style={{
                                minHeight: 78,
                                padding: '8px 10px',
                                borderRadius: 12,
                                background: bgStyle,
                                border: borderStyle,
                                cursor: 'pointer',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                                transition: 'transform 0.12s',
                              }}
                            >
                              {cell ? (
                                <>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 4 }}>
                                    <span style={{ fontSize: 12, fontWeight: 800, color: hasConflict ? 'var(--h-accent-red)' : cell.cor, lineHeight: 1.2 }}>
                                      {cell.disciplinaNome}
                                    </span>
                                    <div className="no-print" style={{ display: 'flex', gap: 2 }}>
                                      <button
                                        type="button"
                                        onClick={e => toggleLock(cell.id, e)}
                                        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, color: cell.fixa ? 'var(--h-accent-amber)' : 'hsl(var(--text-muted))' }}
                                        title={cell.fixa ? 'Destravar aula' : 'Travar aula (manter fixa ao regerar)'}
                                      >
                                        {cell.fixa ? <Lock size={12} /> : <Unlock size={12} />}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={e => removeAula(cell.id, e)}
                                        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, color: 'var(--h-accent-red)' }}
                                        title="Remover aula deste horário"
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    </div>
                                  </div>
                                  <div style={{ fontSize: 11, fontWeight: 600, color: 'hsl(var(--text-secondary))' }}>
                                    {profNames}
                                  </div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                                    {cell.ambienteNome && (
                                      <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 6, background: `${cell.cor}22`, fontWeight: 700 }}>
                                        {cell.ambienteNome}
                                      </span>
                                    )}
                                    {hasConflict && (
                                      <span style={{ fontSize: 10, color: 'var(--h-accent-red)', fontWeight: 800 }}>Conflito</span>
                                    )}
                                  </div>
                                </>
                              ) : (
                                <div
                                  style={{
                                    margin: 'auto',
                                    fontSize: 11,
                                    color:
                                      aval?.status === 'valido'
                                        ? 'var(--h-accent-green)'
                                        : aval?.status === 'conflito'
                                        ? 'var(--h-accent-red)'
                                        : 'hsl(var(--text-muted))',
                                    fontWeight: 700,
                                  }}
                                >
                                  {aval ? (aval.status === 'valido' ? '✓ Encaixar aqui' : aval.status === 'aviso' ? '⚠ Aviso' : '✕ Conflito') : '+ Livre'}
                                </div>
                              )}
                            </div>
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ════════════ SUB-VISÃO 3: HORÁRIO DOS PROFESSORES ════════════ */}
      {subView === 'professores' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card no-print" style={{ padding: 14, display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', flex: 1 }}>
              <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 320 }}>
                <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'hsl(var(--text-muted))' }} />
                <input
                  className="form-input"
                  style={{ paddingLeft: 32 }}
                  placeholder="Filtrar professor..."
                  value={profFiltro}
                  onChange={e => setProfFiltro(e.target.value)}
                />
              </div>

              {/* Seletor Grade Semanal vs Agenda por Dia */}
              <div style={{ display: 'inline-flex', background: 'hsl(var(--bg-muted))', padding: 3, borderRadius: 10, border: '1px solid hsl(var(--border-subtle))' }}>
                <button
                  type="button"
                  onClick={() => setViewModeProf('grade')}
                  title="Visualização em Grade Semanal com colunas amplas"
                  style={{
                    padding: '5px 10px',
                    borderRadius: 7,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    background: viewModeProf === 'grade' ? 'hsl(var(--bg-surface-elevated, #fff))' : 'transparent',
                    color: viewModeProf === 'grade' ? 'var(--h-accent-blue)' : 'hsl(var(--text-muted))',
                    boxShadow: viewModeProf === 'grade' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  <LayoutGrid size={13} /> Grade
                </button>
                <button
                  type="button"
                  onClick={() => setViewModeProf('lista')}
                  title="Visualização em Lista / Agenda por Dia"
                  style={{
                    padding: '5px 10px',
                    borderRadius: 7,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    background: viewModeProf === 'lista' ? 'hsl(var(--bg-surface-elevated, #fff))' : 'transparent',
                    color: viewModeProf === 'lista' ? 'var(--h-accent-blue)' : 'hsl(var(--text-muted))',
                    boxShadow: viewModeProf === 'lista' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  <List size={13} /> Agenda
                </button>
              </div>
            </div>

            <span style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
              Grade individual semanal por docente (com destaque de janelas e deslocamentos)
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: viewModeProf === 'lista' ? '1fr' : 'repeat(auto-fit, minmax(580px, 1fr))', gap: 16 }}>
            {relatorio.porProfessor
              .filter(r => !profFiltro.trim() || r.nome.toLowerCase().includes(profFiltro.toLowerCase()))
              .map(row => {
                const profAulas = aulas.filter(a => a.professoresIds.includes(row.professorId))
                return (
                  <div key={row.professorId} className="card timetable-column" style={{ padding: 18, borderRadius: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {/* Header do Professor */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: '50%',
                            background: `${row.cor || '#3b82f6'}18`,
                            color: row.cor || '#3b82f6',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 800,
                            fontSize: 13,
                            border: `2px solid ${row.cor || '#3b82f6'}35`,
                            flexShrink: 0,
                          }}
                        >
                          {getInitials(row.nome)}
                        </div>
                        <div>
                          <div style={{ fontSize: 16, fontWeight: 800 }}>{row.nome}</div>
                          <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', marginTop: 2, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <span>{row.aulasAlocadas} aulas</span>
                            <span>•</span>
                            <span>{row.diasTrabalhados} dias</span>
                            <span>•</span>
                            <strong style={{ color: row.janelasSemana === 0 ? 'var(--h-accent-green)' : 'var(--h-accent-amber)' }}>
                              {row.janelasSemana} janela(s)
                            </strong>
                            {row.trocasSede > 0 && <span>• {row.trocasSede} troca(s) de sede</span>}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Modo 1: Grade Semanal com Colunas Amplas e Scroll Horizontal Suave */}
                    {viewModeProf === 'grade' && (
                      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', paddingBottom: 4 }}>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: `repeat(${diasAtivosSemana.length}, minmax(136px, 1fr))`,
                            gap: 10,
                            minWidth: `${diasAtivosSemana.length * 140}px`,
                          }}
                        >
                          {diasAtivosSemana.map(d => {
                            const dayList = profAulas.filter(a => a.dia === d).sort((a, b) => a.inicioMin - b.inicioMin)
                            return (
                              <div
                                key={d}
                                style={{
                                  padding: '9px 8px',
                                  borderRadius: 12,
                                  background: 'hsl(var(--bg-elevated))',
                                  border: '1px solid hsl(var(--border-subtle))',
                                  minHeight: 120,
                                  display: 'flex',
                                  flexDirection: 'column',
                                }}
                              >
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    marginBottom: 8,
                                    paddingBottom: 4,
                                    borderBottom: '1px solid hsl(var(--border-subtle))',
                                  }}
                                >
                                  <span style={{ fontSize: 11, fontWeight: 800, color: 'hsl(var(--text-muted))' }}>
                                    {DIAS_SEMANA_LABELS[d].curto}
                                  </span>
                                  {dayList.length > 0 && (
                                    <span
                                      style={{
                                        fontSize: 9,
                                        fontWeight: 800,
                                        padding: '1px 5px',
                                        borderRadius: 8,
                                        background: 'hsl(var(--bg-muted))',
                                        color: 'hsl(var(--text-muted))',
                                      }}
                                    >
                                      {dayList.length}
                                    </span>
                                  )}
                                </div>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                                  {dayList.length === 0 ? (
                                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'hsl(var(--text-disabled))', fontSize: 11, fontStyle: 'italic', opacity: 0.5 }}>
                                      Livre
                                    </div>
                                  ) : (
                                    dayList.map((a, idx) => {
                                      const tNome = projeto.turmas.find(t => t.id === a.turmaId)?.nome || a.turmaId
                                      const sedeNome = a.unidadeId ? sedeMap.get(a.unidadeId)?.nome : ''
                                      const prev = idx > 0 ? dayList[idx - 1] : null
                                      const gapMin = prev ? a.inicioMin - prev.fimMin : 0
                                      const hasJanelaBefore = prev && gapMin > 25 && getTurnoFaixaMacro(prev.fimMin) === getTurnoFaixaMacro(a.inicioMin)
                                      const changedSede = prev && prev.unidadeId !== a.unidadeId
                                      return (
                                        <React.Fragment key={a.id}>
                                          {changedSede && (
                                            <div
                                              style={{
                                                fontSize: 9,
                                                textAlign: 'center',
                                                color: 'var(--h-accent-purple)',
                                                background: 'var(--h-accent-purple-soft)',
                                                border: '1px dashed var(--h-accent-purple)',
                                                padding: '2px 4px',
                                                borderRadius: 5,
                                                fontWeight: 700,
                                              }}
                                            >
                                              🚗 Desloc. ({gapMin}m)
                                            </div>
                                          )}
                                          {hasJanelaBefore && !changedSede && (
                                            <div
                                              style={{
                                                fontSize: 9,
                                                textAlign: 'center',
                                                color: 'var(--h-accent-amber)',
                                                background: 'var(--h-accent-amber-soft)',
                                                border: '1px dashed var(--h-accent-amber)',
                                                padding: '2px 4px',
                                                borderRadius: 5,
                                                fontWeight: 700,
                                              }}
                                            >
                                              ☕ Janela ({gapMin}m)
                                            </div>
                                          )}
                                          <div
                                            style={{
                                              padding: '7px 8px',
                                              borderRadius: 9,
                                              background: 'hsl(var(--bg-surface-elevated, #ffffff))',
                                              border: '1px solid hsl(var(--border-default, #e2e8f0))',
                                              borderLeft: `3.5px solid ${a.cor}`,
                                              boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                                              display: 'flex',
                                              flexDirection: 'column',
                                              gap: 3,
                                            }}
                                          >
                                            {/* Top: Sigla da disciplina + Horário */}
                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                                              <span
                                                style={{
                                                  fontSize: 10,
                                                  fontWeight: 800,
                                                  color: a.cor,
                                                  background: `${a.cor}18`,
                                                  padding: '2px 5px',
                                                  borderRadius: 4,
                                                  letterSpacing: '0.02em',
                                                }}
                                              >
                                                {a.disciplinaSigla || a.disciplinaNome.slice(0, 4).toUpperCase()}
                                              </span>
                                              <span style={{ fontSize: 10, fontWeight: 700, color: 'hsl(var(--text-muted))', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                                                <Clock size={9} />
                                                {a.inicio}{a.fim ? `–${a.fim}` : ''}
                                              </span>
                                            </div>

                                            {/* Nome da Disciplina */}
                                            <div
                                              style={{
                                                fontSize: 11,
                                                fontWeight: 700,
                                                color: 'hsl(var(--text-primary))',
                                                lineHeight: 1.25,
                                                marginTop: 1,
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap',
                                              }}
                                              title={a.disciplinaNome}
                                            >
                                              {a.disciplinaNome}
                                            </div>

                                            {/* Turma */}
                                            <div
                                              style={{
                                                fontSize: 11,
                                                fontWeight: 600,
                                                color: 'hsl(var(--text-secondary))',
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: 3,
                                                lineHeight: 1.2,
                                              }}
                                            >
                                              <GraduationCap size={10} style={{ flexShrink: 0 }} />
                                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={tNome}>
                                                {tNome}
                                              </span>
                                            </div>

                                            {/* Sede / Sala se houver */}
                                            {(a.ambienteNome || sedeNome) && (
                                              <div
                                                style={{
                                                  fontSize: 9,
                                                  color: 'hsl(var(--text-muted))',
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                  gap: 2,
                                                  marginTop: 1,
                                                  overflow: 'hidden',
                                                  textOverflow: 'ellipsis',
                                                  whiteSpace: 'nowrap',
                                                }}
                                                title={`${a.ambienteNome || ''} ${sedeNome ? `(${sedeNome})` : ''}`}
                                              >
                                                <MapPin size={9} style={{ flexShrink: 0 }} />
                                                <span>{a.ambienteNome || sedeNome}</span>
                                              </div>
                                            )}
                                          </div>
                                        </React.Fragment>
                                      )
                                    })
                                  )}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {/* Modo 2: Agenda / Lista por Dia */}
                    {viewModeProf === 'lista' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {diasAtivosSemana
                          .filter(d => profAulas.some(a => a.dia === d))
                          .map(d => {
                            const dayList = profAulas.filter(a => a.dia === d).sort((a, b) => a.inicioMin - b.inicioMin)
                            return (
                              <div
                                key={d}
                                style={{
                                  padding: 12,
                                  borderRadius: 12,
                                  background: 'hsl(var(--bg-elevated))',
                                  border: '1px solid hsl(var(--border-subtle))',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 8,
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--h-accent-blue)', display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <Calendar size={13} />
                                    {DIAS_SEMANA_LABELS[d].completo}
                                  </span>
                                  <span style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>
                                    {dayList.length} aula(s)
                                  </span>
                                </div>

                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                                  {dayList.map(a => {
                                    const tNome = projeto.turmas.find(t => t.id === a.turmaId)?.nome || a.turmaId
                                    const sedeNome = a.unidadeId ? sedeMap.get(a.unidadeId)?.nome : ''
                                    return (
                                      <div
                                        key={a.id}
                                        style={{
                                          padding: '10px 12px',
                                          borderRadius: 10,
                                          background: 'hsl(var(--bg-surface-elevated, #ffffff))',
                                          border: '1px solid hsl(var(--border-default, #e2e8f0))',
                                          borderLeft: `4px solid ${a.cor}`,
                                          boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                                          display: 'flex',
                                          flexDirection: 'column',
                                          gap: 4,
                                        }}
                                      >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                          <span
                                            style={{
                                              fontSize: 10,
                                              fontWeight: 800,
                                              color: a.cor,
                                              background: `${a.cor}18`,
                                              padding: '2px 6px',
                                              borderRadius: 4,
                                            }}
                                          >
                                            {a.disciplinaSigla}
                                          </span>
                                          <span style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                            <Clock size={11} />
                                            {a.inicio}{a.fim ? `–${a.fim}` : ''}
                                          </span>
                                        </div>
                                        <div style={{ fontSize: 12, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                                          {a.disciplinaNome}
                                        </div>
                                        <div style={{ fontSize: 11, fontWeight: 600, color: 'hsl(var(--text-secondary))', display: 'flex', alignItems: 'center', gap: 4 }}>
                                          <GraduationCap size={11} />
                                          <span>{tNome}</span>
                                        </div>
                                        {(a.ambienteNome || sedeNome) && (
                                          <div style={{ fontSize: 10, color: 'hsl(var(--text-muted))', display: 'flex', alignItems: 'center', gap: 4, marginTop: 2, paddingTop: 4, borderTop: '1px dashed hsl(var(--border-subtle))' }}>
                                            <MapPin size={10} />
                                            <span>{sedeNome}{a.ambienteNome ? ` • ${a.ambienteNome}` : ''}</span>
                                          </div>
                                        )}
                                      </div>
                                    )
                                  })}
                                </div>
                              </div>
                            )
                          })}
                      </div>
                    )}
                  </div>
                )
              })}
          </div>
        </div>
      )}

      {/* ════════════ SUB-VISÃO 4: AMBIENTES & QUADRAS ════════════ */}
      {subView === 'ambientes' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 14 }}>
          {projeto.ambientes.map(amb => {
            const ambAulas = aulas.filter(a => a.ambienteId === amb.id)
            return (
              <div key={amb.id} className="card timetable-column" style={{ padding: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 800 }}>{amb.nome}</div>
                    <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                      {sedeMap.get(amb.unidadeId)?.nome} • Cap.: {amb.capacidadeSimultanea} turma(s) • {ambAulas.length} uso(s)/sem
                    </div>
                  </div>
                </div>
                <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', paddingBottom: 4 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: `repeat(${diasAtivosSemana.length}, minmax(130px, 1fr))`, gap: 8, minWidth: `${diasAtivosSemana.length * 135}px` }}>
                    {diasAtivosSemana.map(d => {
                      const list = ambAulas.filter(a => a.dia === d).sort((a, b) => a.inicioMin - b.inicioMin)
                      return (
                        <div key={d} style={{ padding: '8px 7px', borderRadius: 10, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))', minHeight: 90 }}>
                          <div style={{ fontSize: 11, fontWeight: 800, textAlign: 'center', marginBottom: 6, color: 'hsl(var(--text-muted))' }}>
                            {DIAS_SEMANA_LABELS[d].curto}
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {list.length === 0 ? (
                              <div style={{ textAlign: 'center', fontSize: 11, color: 'hsl(var(--text-disabled))', marginTop: 12 }}>—</div>
                            ) : (
                              list.map(a => {
                                const tNome = projeto.turmas.find(t => t.id === a.turmaId)?.nome || a.turmaId
                                return (
                                  <div
                                    key={a.id}
                                    style={{
                                      padding: '6px 7px',
                                      borderRadius: 8,
                                      background: 'hsl(var(--bg-surface-elevated, #ffffff))',
                                      border: '1px solid hsl(var(--border-default, #e2e8f0))',
                                      borderLeft: `3px solid ${a.cor}`,
                                      fontSize: 10,
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 2,
                                    }}
                                  >
                                    <div style={{ fontWeight: 800, color: a.cor, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tNome}</div>
                                    <div style={{ fontSize: 10, color: 'hsl(var(--text-muted))', fontWeight: 600 }}>{a.inicio} • {a.disciplinaSigla}</div>
                                  </div>
                                )
                              })
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ════════════ SUB-VISÃO 5: RELATÓRIOS DE CARGA HORÁRIA ════════════ */}
      {subView === 'relatorios' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 16 }}>
          <div className="card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 15, fontWeight: 800, margin: '0 0 12px' }}>Carga Horária — Professores</h3>
            <div tabIndex={0} role="region" aria-label="Carga horária dos professores" className="horario-sticky-table-wrap" style={{ maxHeight: 520 }}>
              <table>
                <thead>
                  <tr>
                    <th style={{ padding: 8, textAlign: 'left' }}>Professor</th>
                    <th style={{ padding: 8, textAlign: 'center' }}>Aloc./Prev.</th>
                    <th style={{ padding: 8, textAlign: 'center' }}>Dias</th>
                    <th style={{ padding: 8, textAlign: 'center' }}>Janelas</th>
                    <th style={{ padding: 8, textAlign: 'left' }}>Turmas</th>
                  </tr>
                </thead>
                <tbody>
                  {relatorio.porProfessor.map(r => (
                    <tr key={r.professorId}>
                      <td style={{ padding: 8, fontWeight: 700, fontSize: 12 }}>{r.nome}</td>
                      <td style={{ padding: 8, textAlign: 'center' }}>
                        <span style={{ color: r.aulasAlocadas === r.aulasPrevistas ? 'var(--h-accent-green)' : 'var(--h-accent-amber)', fontWeight: 800 }}>
                          {r.aulasAlocadas}/{r.aulasPrevistas}
                        </span>
                      </td>
                      <td style={{ padding: 8, textAlign: 'center' }}>{r.diasTrabalhados}</td>
                      <td style={{ padding: 8, textAlign: 'center', color: r.janelasSemana === 0 ? 'var(--h-accent-green)' : 'var(--h-accent-amber)', fontWeight: 700 }}>
                        {r.janelasSemana}
                      </td>
                      <td style={{ padding: 8, whiteSpace: 'normal', fontSize: 11 }}>
                        {r.turmasDetalhes.map(d => `${d.turmaNome} (${d.disciplinaNome}: ${d.aulas})`).join(' • ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 15, fontWeight: 800, margin: '0 0 12px' }}>Carga Horária — Turmas & Disciplinas</h3>
            <div style={{ display: 'grid', gridAutoRows: 'max-content', gap: 12, maxHeight: 520, overflowY: 'auto', paddingRight: 4 }}>
              {relatorio.porTurma.map(t => (
                <div
                  key={t.turmaId}
                  style={{
                    padding: 12,
                    borderRadius: 12,
                    background: 'hsl(var(--bg-elevated))',
                    border: '1px solid hsl(var(--border-subtle))',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontWeight: 800, fontSize: 14 }}>{t.turmaNome}</span>
                    <span className="badge badge-primary" style={{ fontSize: 11 }}>
                      {t.aulasAlocadas}/{t.aulasPrevistas} alocadas (Cap: {t.capacidadeGrade})
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 6 }}>
                    {t.disciplinas.map((d, idx) => (
                      <div key={idx} style={{ fontSize: 11, padding: '6px 8px', borderRadius: 8, background: 'hsl(var(--bg-surface))', border: '1px solid hsl(var(--border-subtle))' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                          <span>{d.disciplinaNome}</span>
                          <span style={{ color: d.alocadas === d.previstas ? 'var(--h-accent-green)' : 'var(--h-accent-red)' }}>
                            {d.alocadas}/{d.previstas}
                          </span>
                        </div>
                        <div style={{ color: 'hsl(var(--text-muted))', marginTop: 2 }}>{d.professoresNomes}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Inserir Aula Manualmente em Slot Vazio */}
      <dialog
        ref={manualDialogRef}
        aria-labelledby="manual-slot-title"
        closedby="any"
        onClose={() => setManualSlotTarget(null)}
        style={{
          margin: 'auto',
          padding: 0,
          borderRadius: 18,
          border: '1px solid hsl(var(--border-default))',
          background: 'hsl(var(--bg-surface))',
          color: 'hsl(var(--text-primary))',
          width: 'min(94vw, 520px)',
          maxHeight: '85vh',
          boxShadow: '0 24px 80px rgba(0,0,0,0.45)',
        }}
      >
        {manualSlotTarget && turmaAtual && (
          <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h1 id="manual-slot-title" style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>
                  Inserir Aula • {turmaAtual.nome}
                </h1>
                <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '3px 0 0' }}>
                  {DIAS_SEMANA_LABELS[manualSlotTarget.dia].completo} • {manualSlotTarget.faixa.inicio}–{manualSlotTarget.faixa.fim}
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setManualSlotTarget(null)} aria-label="Fechar">
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
              {projeto.alocacoes.filter(a => a.turmaId === turmaAtual.id && a.aulasSemana > 0).length === 0 ? (
                <div style={{ padding: 20, textAlign: 'center', fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                  Nenhuma disciplina configurada para esta turma na aba Grade Curricular.
                </div>
              ) : (
                projeto.alocacoes
                  .filter(a => a.turmaId === turmaAtual.id && a.aulasSemana > 0)
                  .map(al => {
                    const disc = discMap.get(al.disciplinaId)
                    const placed = aulas.filter(a => a.alocacaoId === al.id).length
                    const aval = avaliarSlotParaNovaAula(projeto, aulas, al, turmaAtual, manualSlotTarget.dia, manualSlotTarget.faixa)
                    const profs = al.professoresIds.map(id => profMap.get(id)?.apelido || profMap.get(id)?.nome || '?').join(' + ')
                    return (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => {
                          inserirAulaNoSlot(al, manualSlotTarget.dia, manualSlotTarget.faixa)
                          setManualSlotTarget(null)
                        }}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          textAlign: 'left',
                          cursor: 'pointer',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          background: aval.status === 'valido' ? 'var(--h-accent-green-soft)' : 'hsl(var(--bg-elevated))',
                          border:
                            aval.status === 'conflito'
                              ? '1px solid var(--h-accent-red-border)'
                              : aval.status === 'valido'
                              ? '1px solid var(--h-accent-green-border)'
                              : '1px solid hsl(var(--border-subtle))',
                          color: 'inherit',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 800, color: disc?.cor || 'var(--h-accent-blue)' }}>
                            {disc?.nome || 'Disciplina'} ({placed}/{al.aulasSemana})
                          </div>
                          <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                            {profs || 'Sem professor'} {aval.status === 'conflito' ? `• ⚠ ${aval.motivos[0]}` : '• ✓ Disponível'}
                          </div>
                        </div>
                        <Plus size={16} />
                      </button>
                    )
                  })
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  )
}

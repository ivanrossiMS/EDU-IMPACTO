'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  Check,
  Copy,
  Download,
  ExternalLink,
  FlaskConical,
  Globe,
  Layers,
  Lock,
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
  isPublishing: boolean
  onUndo: () => void
  onRedo: () => void
  onUpdateAulas: (nextAulas: AulaAlocada[]) => void
  onPublish: (syncRotina: boolean) => void
  onIrParaGerador: () => void
}

type SubView = 'geral' | 'turma' | 'professores' | 'ambientes' | 'relatorios'

export function GradeInterativaTab({
  projeto,
  cenario,
  canUndo,
  canRedo,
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
  const [destacarProfId, setDestacarProfId] = useState('')
  const [diaGeral, setDiaGeral] = useState<DiaSemanaId>(1)
  const [turmaSelId, setTurmaSelId] = useState<string>(projeto.turmas.find(t => t.ativa)?.id || '')
  const [profFiltro, setProfFiltro] = useState('')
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

  const turmasAtivas = useMemo(
    () =>
      projeto.turmas.filter(
        t =>
          t.ativa &&
          (filtroSede === 'todas' || t.unidadeId === filtroSede) &&
          (filtroTurnoGeral === 'todos' || t.turno === filtroTurnoGeral)
      ),
    [projeto.turmas, filtroSede, filtroTurnoGeral]
  )

  const turnosDisponiveis = useMemo(
    () => Array.from(new Set(projeto.turmas.filter(t => t.ativa).map(t => t.turno).filter(Boolean))).sort(),
    [projeto.turmas]
  )

  // Dias ativos dinâmicos (suporta Sábado quando houver modelo/aula no Sábado)
  const diasAtivosSemana = useMemo<DiaSemanaId[]>(() => {
    const set = new Set<DiaSemanaId>([1, 2, 3, 4, 5])
    for (const m of projeto.modelosHorario) {
      for (const d of m.diasAtivos) set.add(d)
    }
    for (const a of aulas) set.add(a.dia)
    return Array.from(set).sort((a, b) => a - b) as DiaSemanaId[]
  }, [projeto.modelosHorario, aulas])

  // HOOKS DEVEM FICAR SEMPRE ACIMA DE QUALQUER EARLY RETURN!
  const faixasUnicasDia = useMemo(() => {
    const seen = new Map<string, { inicio: string; fim: string; inicioMin: number }>()
    for (const t of turmasAtivas) {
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
  }, [turmasAtivas, modeloMap])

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
          <button type="button" className="btn btn-secondary btn-sm" disabled={!canUndo} onClick={onUndo} title="Desfazer última edição">
            <RotateCcw size={14} /> Desfazer
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!canRedo} onClick={onRedo} title="Refazer edição">
            <RotateCw size={14} /> Refazer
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
          <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {diasAtivosSemana.map(d => (
                <button
                  key={d}
                  type="button"
                  className={diaGeral === d ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
                  onClick={() => setDiaGeral(d)}
                >
                  {DIAS_SEMANA_LABELS[d].completo}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {projeto.sedes.length > 1 && (
                <select className="form-input" style={{ width: 170, fontSize: 12 }} value={filtroSede} onChange={e => setFiltroSede(e.target.value)}>
                  <option value="todas">Todas as Sedes</option>
                  {projeto.sedes.map(s => (
                    <option key={s.id} value={s.id}>{s.nome}</option>
                  ))}
                </select>
              )}
              <select className="form-input" style={{ width: 150, fontSize: 12 }} value={filtroTurnoGeral} onChange={e => setFiltroTurnoGeral(e.target.value)}>
                <option value="todos">Todos os Turnos</option>
                {turnosDisponiveis.map(tr => (
                  <option key={tr} value={tr}>{tr}</option>
                ))}
              </select>
              <select className="form-input" style={{ width: 200, fontSize: 12 }} value={destacarProfId} onChange={e => setDestacarProfId(e.target.value)}>
                <option value="">Destacar professor...</option>
                {projeto.professores.map(p => (
                  <option key={p.id} value={p.id}>{p.nome}</option>
                ))}
              </select>
            </div>
          </div>

          <div tabIndex={0} role="region" aria-label="Grade Geral por Turmas" className="horario-sticky-table-wrap">
            <table>
              <thead>
                <tr>
                  <th className="horario-sticky-corner" style={{ width: 112, padding: 10, textAlign: 'left' }}>Horário</th>
                  {turmasAtivas.map(t => (
                    <th key={t.id} style={{ textAlign: 'center', minWidth: 142, padding: 8 }}>
                      <div style={{ fontWeight: 800, fontSize: 12 }}>{t.nome}</div>
                      <div style={{ fontSize: 10, color: 'hsl(var(--text-muted))', fontWeight: 600 }}>
                        {sedeMap.get(t.unidadeId)?.nome}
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
                        padding: '8px 10px',
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    >
                      {fx.inicio} – {fx.fim}
                    </th>
                    {turmasAtivas.map(t => {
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
                            padding: 5,
                            textAlign: 'center',
                            cursor: 'pointer',
                            opacity: destacarProfId && aula && !matchesHighlight ? 0.25 : 1,
                          }}
                          onClick={() => {
                            setTurmaSelId(t.id)
                            setSubView('turma')
                          }}
                          title={hasConflict ? aula?.conflitos?.map(c => c.mensagem).join('\n') : 'Clique para editar esta turma'}
                        >
                          {aula ? (
                            <div
                              style={{
                                padding: '7px 6px',
                                borderRadius: 10,
                                background: hasConflict ? 'var(--h-accent-red-soft)' : `${aula.cor}1a`,
                                border: hasConflict
                                  ? '2px solid var(--h-accent-red)'
                                  : destacarProfId && matchesHighlight
                                  ? '2px solid var(--h-accent-blue)'
                                  : `1px solid ${aula.cor}44`,
                                minHeight: 52,
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'center',
                                gap: 2,
                              }}
                            >
                              <div style={{ fontSize: 12, fontWeight: 800, color: hasConflict ? 'var(--h-accent-red)' : aula.cor }}>
                                {aula.disciplinaSigla} {aula.fixa ? '🔒' : ''}
                              </div>
                              <div style={{ fontSize: 10, fontWeight: 600, color: 'hsl(var(--text-secondary))' }}>
                                {profs}
                              </div>
                              {aula.ambienteNome && (
                                <div style={{ fontSize: 9, color: 'hsl(var(--text-muted))' }}>{aula.ambienteNome}</div>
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
            <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 320 }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'hsl(var(--text-muted))' }} />
              <input
                className="form-input"
                style={{ paddingLeft: 32 }}
                placeholder="Filtrar professor..."
                value={profFiltro}
                onChange={e => setProfFiltro(e.target.value)}
              />
            </div>
            <span style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
              Grade individual semanal por docente (com destaque de janelas e deslocamento entre sedes)
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: 14 }}>
            {relatorio.porProfessor
              .filter(r => !profFiltro.trim() || r.nome.toLowerCase().includes(profFiltro.toLowerCase()))
              .map(row => {
                const profAulas = aulas.filter(a => a.professoresIds.includes(row.professorId))
                return (
                  <div key={row.professorId} className="card timetable-column" style={{ padding: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ width: 12, height: 12, borderRadius: '50%', background: row.cor }} />
                        <div>
                          <div style={{ fontSize: 15, fontWeight: 800 }}>{row.nome}</div>
                          <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                            {row.aulasAlocadas} aulas • {row.diasTrabalhados} dias •{' '}
                            <strong style={{ color: row.janelasSemana === 0 ? 'var(--h-accent-green)' : 'var(--h-accent-amber)' }}>
                              {row.janelasSemana} janela(s)
                            </strong>
                            {row.trocasSede > 0 && ` • ${row.trocasSede} troca(s) de sede`}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${diasAtivosSemana.length}, 1fr)`, gap: 8 }}>
                      {diasAtivosSemana.map(d => {
                        const dayList = profAulas.filter(a => a.dia === d).sort((a, b) => a.inicioMin - b.inicioMin)
                        return (
                          <div
                            key={d}
                            style={{
                              padding: 8,
                              borderRadius: 10,
                              background: 'hsl(var(--bg-elevated))',
                              border: '1px solid hsl(var(--border-subtle))',
                              minHeight: 110,
                            }}
                          >
                            <div style={{ fontSize: 11, fontWeight: 800, textAlign: 'center', marginBottom: 6, color: 'hsl(var(--text-muted))' }}>
                              {DIAS_SEMANA_LABELS[d].curto}
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              {dayList.length === 0 ? (
                                <div style={{ textAlign: 'center', fontSize: 11, color: 'hsl(var(--text-disabled))', marginTop: 18 }}>
                                  —
                                </div>
                              ) : (
                                dayList.map((a, idx) => {
                                  const tNome = projeto.turmas.find(t => t.id === a.turmaId)?.nome || a.turmaId
                                  const prev = idx > 0 ? dayList[idx - 1] : null
                                  const gapMin = prev ? a.inicioMin - prev.fimMin : 0
                                  const hasJanelaBefore = prev && gapMin > 25 && getTurnoFaixaMacro(prev.fimMin) === getTurnoFaixaMacro(a.inicioMin)
                                  const changedSede = prev && prev.unidadeId !== a.unidadeId
                                  return (
                                    <React.Fragment key={a.id}>
                                      {changedSede && (
                                        <div style={{ fontSize: 9, textAlign: 'center', color: 'var(--h-accent-purple)', fontWeight: 700 }}>
                                          Desloc. ({gapMin}m)
                                        </div>
                                      )}
                                      {hasJanelaBefore && !changedSede && (
                                        <div style={{ fontSize: 9, textAlign: 'center', color: 'var(--h-accent-amber)', fontWeight: 700 }}>
                                          Janela ({gapMin}m)
                                        </div>
                                      )}
                                      <div
                                        style={{
                                          padding: '5px 6px',
                                          borderRadius: 7,
                                          background: `${a.cor}1a`,
                                          border: `1px solid ${a.cor}44`,
                                          fontSize: 10,
                                        }}
                                      >
                                        <div style={{ fontWeight: 800, color: a.cor }}>{tNome}</div>
                                        <div style={{ fontWeight: 600 }}>{a.disciplinaSigla} • {a.inicio}</div>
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
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(${diasAtivosSemana.length}, 1fr)`, gap: 8 }}>
                  {diasAtivosSemana.map(d => {
                    const list = ambAulas.filter(a => a.dia === d).sort((a, b) => a.inicioMin - b.inicioMin)
                    return (
                      <div key={d} style={{ padding: 8, borderRadius: 10, background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))', minHeight: 90 }}>
                        <div style={{ fontSize: 11, fontWeight: 800, textAlign: 'center', marginBottom: 6, color: 'hsl(var(--text-muted))' }}>
                          {DIAS_SEMANA_LABELS[d].curto}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {list.map(a => {
                            const tNome = projeto.turmas.find(t => t.id === a.turmaId)?.nome || a.turmaId
                            return (
                              <div key={a.id} style={{ padding: '4px 6px', borderRadius: 6, background: `${a.cor}1a`, border: `1px solid ${a.cor}44`, fontSize: 10 }}>
                                <div style={{ fontWeight: 800, color: a.cor }}>{tNome}</div>
                                <div>{a.inicio} • {a.disciplinaSigla}</div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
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

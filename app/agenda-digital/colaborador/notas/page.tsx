'use client'

import React, { useState, useMemo } from 'react'
import { motion } from 'framer-motion'
import { 
  GraduationCap, ChevronRight, TrendingUp, TrendingDown,
  Search, Users, AlertTriangle, CheckCircle2, Calendar,
  Sparkles, X, BookOpen, Calculator
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useApiQuery } from '@/hooks/useApi'
import { useAgendaRealtime } from '@/hooks/useAgendaRealtime'
import { isAlunoCursandoTurma } from '@/lib/studentTurmaUtils'
import {
  calcularDiagnosticoPedagogico,
  isBoletimMediaAnual,
  resolveDisciplinaMediaAnualImportada,
  resolveMediaBimestreAgenda,
  type DiagnosticoPedagogico,
  type DisciplinaAnualLancada,
} from '@/lib/notasEngine'
import { useCollaboratorTurmas } from '../hooks/useCollaboratorTurmas'
import { TurmaDropdown } from '../components/TurmaDropdown'
import {
  AlunoBoletimModal,
  getBimestreNumber,
  formatBimestreLabel,
} from '../../components/AlunoBoletimModal'

export default function ColaboradorNotasPage() {
  const {
    effectiveUser,
    isMirrorMode,
    isMasterAdmin,
    isEquipeEscolar,
    turmas,
    turmasDoAno,
    activeTurmas,
    turmaOptions,
    selectedTurmaId,
    setSelectedTurmaId,
    selectedTurmaIds,
    setSelectedTurmaIds,
    selectedTurmaName,
    selectedAno,
    setSelectedAno,
    anosLetivos,
    anoVigente
  } = useCollaboratorTurmas()

  const queryClient = useQueryClient()
  const [searchTerm, setSearchTerm] = useState('')
  const [filterPerformance, setFilterPerformance] = useState<'todos' | 'com_boletim' | 'recuperacao' | 'acima' | 'abaixo' | 'sem_boletim'>('todos')
  const [selectedBimestre, setSelectedBimestre] = useState<string>('ultimo')
  const [selectedStudentForModal, setSelectedStudentForModal] = useState<any | null>(null)

  // Realtime updates on boletins table
  useAgendaRealtime({
    table: 'boletins',
    toastConfig: { enabled: false },
    onInsert: () => {
      queryClient.invalidateQueries({ queryKey: ['boletins-colaborador'] })
      queryClient.invalidateQueries({ queryKey: ['boletins-student-modal'] })
    },
    onUpdate: () => {
      queryClient.invalidateQueries({ queryKey: ['boletins-colaborador'] })
      queryClient.invalidateQueries({ queryKey: ['boletins-student-modal'] })
    },
    onDelete: () => {
      queryClient.invalidateQueries({ queryKey: ['boletins-colaborador'] })
      queryClient.invalidateQueries({ queryKey: ['boletins-student-modal'] })
    }
  })

  // 1. Fetch Students
  const { data: rawAlunos, isLoading: isLoadingAlunos } = useApiQuery<any>(
    ['alunos-colaborador-notas'],
    '/api/alunos?lightweight=true&all=true&limit=2000'
  )
  const allAlunos: any[] = useMemo(() => {
    if (!rawAlunos) return []
    if (Array.isArray(rawAlunos)) return rawAlunos
    if (Array.isArray(rawAlunos.data)) return rawAlunos.data
    return []
  }, [rawAlunos])

  // 2. Fetch Boletins
  // When specific turma(s)/segment(s) are selected, query by turma_id / turma_ids. Otherwise query all.
  const boletinsQueryKey = useMemo(
    () => ['boletins-colaborador', selectedTurmaIds.join(','), selectedAno],
    [selectedTurmaIds, selectedAno]
  )
  const boletinsEndpoint = useMemo(() => {
    if (selectedTurmaIds.length > 0) {
      if (activeTurmas.length === 1) {
        return `/api/boletins?turma_id=${activeTurmas[0].id}&limit=5000`
      }
      if (activeTurmas.length > 1 && (!isEquipeEscolar || activeTurmas.length < turmasDoAno.length)) {
        const ids = activeTurmas.map(t => t.id).join(',')
        return `/api/boletins?turma_ids=${ids}&limit=5000`
      }
    }
    if (isEquipeEscolar) {
      return '/api/boletins?limit=5000'
    }
    if (activeTurmas.length > 0) {
      const ids = activeTurmas.map(t => t.id).join(',')
      return `/api/boletins?turma_ids=${ids}&limit=5000`
    }
    return '/api/boletins?limit=5000'
  }, [selectedTurmaIds, activeTurmas, turmasDoAno.length, isEquipeEscolar])

  const { data: rawBoletins, isLoading: isLoadingBoletins } = useApiQuery<any>(
    boletinsQueryKey,
    boletinsEndpoint,
    undefined,
    { enabled: activeTurmas.length > 0 || isMasterAdmin }
  )

  const allBoletins: any[] = useMemo(() => {
    if (!rawBoletins) return []
    const list = Array.isArray(rawBoletins) ? rawBoletins : (rawBoletins.data || [])
    return list.map((b: any) => {
      let parsedDados = b.dados
      if (typeof parsedDados === 'string') {
        try {
          parsedDados = JSON.parse(parsedDados)
        } catch {
          parsedDados = {}
        }
      } else if (!parsedDados) {
        parsedDados = {}
      }

      const ano = parsedDados.ano || (b.created_at ? new Date(b.created_at).getFullYear().toString() : '2026')
      const tId = b.turma_id || b.turma
      const tObj = turmas.find(t => String(t.id) === String(tId) || String(t.codigo) === String(tId) || String(t.nome) === String(tId))
      const nomeTurma = b.turmaNome || tObj?.nome || b.turma || 'Sem Turma'
      const rawBim = b.bimestre || parsedDados.bimestre || ''
      const isAnual = isBoletimMediaAnual({ ...b, parsedDados })
      const bimNum = isAnual ? 0 : getBimestreNumber(rawBim)
      const formattedBim = isAnual ? 'Média Anual' : formatBimestreLabel(rawBim)

      return {
        ...b,
        parsedDados,
        anoStr: String(ano),
        nomeTurma,
        alunoIdStr: String(b.aluno_id || b.alunoId || ''),
        bimNum,
        formattedBim,
        isAnual
      }
    })
  }, [rawBoletins, turmas])

  // Available Bimestres + Média Anual options
  const availableBimestres = useMemo(() => {
    const setNums = new Set<number>()
    allBoletins.forEach(b => {
      if (b.bimNum > 0 && !b.isAnual) setNums.add(b.bimNum)
    })
    const maxBim = Math.max(2, ...Array.from(setNums))
    const list: { id: string; label: string; shortLabel: string }[] = [
      { id: 'ultimo', label: 'Último', shortLabel: 'Último' }
    ]
    for (let i = 1; i <= Math.max(4, maxBim); i++) {
      list.push({
        id: String(i),
        label: `${i}ºBim`,
        shortLabel: `${i}ºBim`
      })
    }
    list.push({
      id: 'media_anual',
      label: 'Média Anual',
      shortLabel: 'Média Anual'
    })
    return list
  }, [allBoletins])

  // Filter students linked to collaborator's active/selected turmas (suporta múltiplas turmas/segmentos)
  const filteredTurmaStudents = useMemo(() => {
    if (!allAlunos.length || !activeTurmas.length) return []

    return allAlunos.filter(aluno => {
      if (aluno.status === 'inativo' || aluno.status === 'cancelado' || aluno.status === 'transferido') return false
      return activeTurmas.some(t => isAlunoCursandoTurma(aluno, t, t.ano || selectedAno, turmas))
    })
  }, [allAlunos, activeTurmas, selectedAno, turmas])

  // Map each student to their latest, selected bimester, or Média Anual boletim summary
  const studentsWithGrades = useMemo(() => {
    return filteredTurmaStudents.map(aluno => {
      const alunoIdStr = String(aluno.id)
      const alunoSemZero = alunoIdStr.replace(/^0+/, '')

      // Find all boletins for this student
      const studentBoletins = allBoletins.filter(b => 
        b.alunoIdStr === alunoIdStr || 
        b.alunoIdStr === alunoSemZero || 
        String(b.aluno_id) === alunoIdStr
      )

      // Filter by current selected year if specified
      const yearFilteredBoletins = (selectedAno && selectedAno !== 'todos')
        ? studentBoletins.filter(b => b.anoStr === String(selectedAno))
        : studentBoletins

      const yearBoletins = yearFilteredBoletins.filter(b => !isBoletimMediaAnual(b))
      const yearAnualBoletins = yearFilteredBoletins.filter(b => isBoletimMediaAnual(b))

      // Sort all yearBoletins by:
      // 1) bimNum descending (4 > 3 > 2 > 1)
      // 2) created_at descending (tie-break)
      const sortedByBimestreDesc = [...yearBoletins].sort((a, b) => {
        if (b.bimNum !== a.bimNum) {
          return b.bimNum - a.bimNum
        }
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      })

      const sortedAnualDesc = [...yearAnualBoletins].sort((a, b) =>
        new Date(b.updated_at || b.created_at || 0).getTime() -
        new Date(a.updated_at || a.created_at || 0).getTime()
      )

      // The student's latest launched boletim is ALWAYS the highest bimester launched
      const latestBoletim = sortedByBimestreDesc[0] || null

      // Determine active boletim to show based on selectedBimestre
      let activeBoletim: any = null
      if (selectedBimestre === 'ultimo') {
        activeBoletim = latestBoletim
      } else if (selectedBimestre === 'media_anual') {
        activeBoletim = sortedAnualDesc[0] || null
      } else {
        const targetBimNum = parseInt(selectedBimestre, 10)
        activeBoletim = sortedByBimestreDesc.find(b => b.bimNum === targetBimNum) || null
      }

      let mediaGeral: number | null = null
      let totalDisciplinas = 0
      let disciplinasList: any[] = []
      let disciplinasAbaixo: any[] = []
      let diagnostico: DiagnosticoPedagogico | null = null

      if (activeBoletim && activeBoletim.parsedDados?.disciplinas) {
        if (selectedBimestre === 'media_anual') {
          const resolvedAnuais: DisciplinaAnualLancada[] = activeBoletim.parsedDados.disciplinas
            .filter((d: any) => d?.nome)
            .map((d: any) => resolveDisciplinaMediaAnualImportada(d))
          const evaluated = resolvedAnuais.filter(
            (d) => !d.isPending && !d.isDispensado && d.mediaFNum !== null
          )
          disciplinasList = evaluated

          if (evaluated.length > 0) {
            totalDisciplinas = evaluated.length
            const sum = evaluated.reduce((acc, curr) => acc + (curr.mediaFNum ?? 0), 0)
            mediaGeral = parseFloat((sum / evaluated.length).toFixed(1))
            disciplinasAbaixo = evaluated.filter((d) => (d.mediaFNum ?? 0) < 7.0)
            diagnostico = calcularDiagnosticoPedagogico(mediaGeral, disciplinasAbaixo.length, totalDisciplinas)
          }
        } else {
          disciplinasList = activeBoletim.parsedDados.disciplinas.map((d: any) => {
            const { num } = resolveMediaBimestreAgenda(d)
            return { ...d, mediaFNum: num }
          })

          if (disciplinasList.length > 0) {
            totalDisciplinas = disciplinasList.length
            const sum = disciplinasList.reduce((acc: number, curr: any) => acc + curr.mediaFNum, 0)
            mediaGeral = parseFloat((sum / disciplinasList.length).toFixed(1))
            disciplinasAbaixo = disciplinasList.filter((d: any) => d.mediaFNum < 7.0)
            diagnostico = calcularDiagnosticoPedagogico(mediaGeral, disciplinasAbaixo.length, totalDisciplinas)
          }
        }
      }

      // Determine turma name for student
      const studentTurmaObj = activeTurmas.find(t => isAlunoCursandoTurma(aluno, t, t.ano || selectedAno, turmas)) ||
        turmas.find(t => String(t.id) === String(aluno.turma_id || aluno.turmaId || aluno.turma))
      const turmaDisplay = studentTurmaObj?.nome || aluno.turma_nome || aluno.turma || 'Turma não informada'

      return {
        ...aluno,
        turmaDisplay,
        hasBoletim: Boolean(activeBoletim && mediaGeral !== null),
        activeBoletim,
        latestBoletim,
        allBoletins: studentBoletins,
        mediaGeral,
        totalDisciplinas,
        countAcima: totalDisciplinas - disciplinasAbaixo.length,
        countAbaixo: disciplinasAbaixo.length,
        disciplinasAbaixo,
        diagnostico,
        isAcima: mediaGeral !== null ? mediaGeral >= 7.0 : false
      }
    })
  }, [filteredTurmaStudents, allBoletins, selectedAno, selectedBimestre, activeTurmas, turmas])

  // Search and Performance Filtering
  const displayedStudents = useMemo(() => {
    return studentsWithGrades.filter(st => {
      // 1. Search text filter
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase()
        const name = (st.nome || '').toLowerCase()
        const matricula = String(st.matricula || '').toLowerCase()
        const turma = (st.turmaDisplay || '').toLowerCase()
        if (!name.includes(query) && !matricula.includes(query) && !turma.includes(query)) {
          return false
        }
      }

      // 2. Performance filter
      if (filterPerformance === 'com_boletim') {
        return st.hasBoletim
      }
      if (filterPerformance === 'recuperacao') {
        return st.hasBoletim && st.countAbaixo > 0
      }
      if (filterPerformance === 'acima') {
        if (selectedBimestre === 'media_anual') {
          return st.hasBoletim && st.countAbaixo === 0
        }
        return st.hasBoletim && st.mediaGeral !== null && st.mediaGeral >= 7.0
      }
      if (filterPerformance === 'abaixo') {
        if (selectedBimestre === 'media_anual') {
          return st.hasBoletim && st.countAbaixo > 0
        }
        return st.hasBoletim && st.mediaGeral !== null && st.mediaGeral < 7.0
      }
      if (filterPerformance === 'sem_boletim') {
        return !st.hasBoletim
      }

      return true
    }).sort((a, b) => {
      const turmaA = a.turmaDisplay || ''
      const turmaB = b.turmaDisplay || ''
      const turmaComp = turmaA.localeCompare(turmaB, 'pt-BR', { numeric: true, sensitivity: 'base' })
      if (turmaComp !== 0) {
        return turmaComp
      }
      return (a.nome || '').localeCompare(b.nome || '', 'pt-BR', { sensitivity: 'base' })
    })
  }, [studentsWithGrades, searchTerm, filterPerformance, selectedBimestre])

  // Overall Class Statistics
  const stats = useMemo(() => {
    const total = studentsWithGrades.length
    const withBoletim = studentsWithGrades.filter(s => s.hasBoletim)
    const above = withBoletim.filter(s => s.mediaGeral !== null && s.mediaGeral >= 7.0)
    const below = withBoletim.filter(s => s.mediaGeral !== null && s.mediaGeral < 7.0)

    let globalAvg = 0
    if (withBoletim.length > 0) {
      const sum = withBoletim.reduce((acc, curr) => acc + (curr.mediaGeral || 0), 0)
      globalAvg = parseFloat((sum / withBoletim.length).toFixed(1))
    }

    const anualAboveDiscCount = withBoletim.reduce((acc, curr) => acc + curr.countAcima, 0)
    const anualBelowDiscCount = withBoletim.reduce((acc, curr) => acc + curr.countAbaixo, 0)
    const anualTotalDiscCount = anualAboveDiscCount + anualBelowDiscCount
    const anualAboveDiscPercent = anualTotalDiscCount > 0
      ? Math.round((anualAboveDiscCount / anualTotalDiscCount) * 100)
      : 0
    const anualAllPassedCount = withBoletim.filter(s => s.countAbaixo === 0).length
    const anualWithBelowCount = withBoletim.filter(s => s.countAbaixo > 0).length

    return {
      total,
      withBoletimCount: withBoletim.length,
      aboveCount: above.length,
      abovePercent: total > 0 ? Math.round((above.length / total) * 100) : 0,
      belowCount: below.length,
      belowPercent: total > 0 ? Math.round((below.length / total) * 100) : 0,
      globalAvg,
      anualAboveDiscCount,
      anualBelowDiscCount,
      anualTotalDiscCount,
      anualAboveDiscPercent,
      anualAllPassedCount,
      anualAllPassedPercent: total > 0 ? Math.round((anualAllPassedCount / total) * 100) : 0,
      anualWithBelowCount,
      anualWithBelowPercent: total > 0 ? Math.round((anualWithBelowCount / total) * 100) : 0,
    }
  }, [studentsWithGrades])

  return (
    <div className="notas-page-container" style={{ padding: '24px 20px 100px 20px', minHeight: '100vh', background: 'transparent', fontFamily: 'Outfit, Inter, sans-serif' }}>
      
      {/* 1. Header & Turma Selector */}
      <div className="notas-header-wrapper" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <div className="notas-header-icon" style={{ 
              width: 38, 
              height: 38, 
              borderRadius: 12, 
              background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              boxShadow: '0 4px 12px rgba(37,99,235,0.12)' 
            }}>
              <GraduationCap size={22} color="#2563eb" />
            </div>
            <h1 className="notas-header-title" style={{ fontSize: 24, fontWeight: 800, margin: 0, color: '#0f172a', letterSpacing: '-0.02em' }}>
              Boletins e Rendimento Escolar
            </h1>
          </div>
          <p className="notas-header-subtitle" style={{ margin: 0, fontSize: 14, color: '#64748b', fontWeight: 500 }}>
            {selectedTurmaName} • Ano Letivo {selectedAno} • {selectedBimestre === 'ultimo' ? 'Último Bimestre' : selectedBimestre === 'media_anual' ? 'Média Anual' : `${selectedBimestre}ºBim`}
          </p>
        </div>

        {/* Dropdown de Turmas e Ano Letivo */}
        <div style={{ minWidth: 260, maxWidth: 380, width: '100%' }}>
          <TurmaDropdown
            turmaOptions={turmaOptions}
            selectedTurmaId={selectedTurmaId}
            setSelectedTurmaId={setSelectedTurmaId}
            selectedTurmaIds={selectedTurmaIds}
            setSelectedTurmaIds={setSelectedTurmaIds}
            selectedTurmaName={selectedTurmaName}
            anosLetivos={anosLetivos}
            selectedAno={selectedAno}
            setSelectedAno={setSelectedAno}
            anoVigente={anoVigente}
            allLabel={isEquipeEscolar ? "Todas as Turmas" : "Todas as Minhas Turmas"}
          />
        </div>
      </div>

      {/* 2. KPI Cards */}
      <div className="notas-kpi-grid" style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', 
        gap: 16, 
        marginBottom: 28 
      }}>
        {/* Total Alunos */}
        <motion.div 
          className="notas-kpi-card"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          style={{
            background: '#ffffff',
            borderRadius: 20,
            padding: '18px 20px',
            border: '1px solid #f1f5f9',
            boxShadow: '0 4px 20px rgba(0,0,0,0.03)',
            display: 'flex',
            alignItems: 'center',
            gap: 16
          }}
        >
          <div className="notas-kpi-icon-box" style={{ 
            width: 48, 
            height: 48, 
            borderRadius: 14, 
            background: '#f8fafc', 
            border: '1px solid #e2e8f0', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <Users size={22} color="#475569" />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="notas-kpi-label" style={{ fontSize: 12, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              Alunos na Turma
            </div>
            <div className="notas-kpi-value" style={{ fontSize: 28, fontWeight: 900, color: '#0f172a', lineHeight: 1.1 }}>
              {isLoadingAlunos ? '...' : stats.total}
            </div>
            <div className="notas-kpi-sub" style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
              {stats.withBoletimCount} com boletim lançado
            </div>
          </div>
        </motion.div>

        {/* Média da Turma / Disciplinas na Média (Anual) */}
        <motion.div 
          className="notas-kpi-card"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.05 }}
          style={{
            background: (selectedBimestre === 'media_anual' ? stats.anualAboveDiscPercent >= 70 : stats.globalAvg >= 7.0)
              ? 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)' 
              : 'linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)',
            borderRadius: 20,
            padding: '18px 20px',
            border: (selectedBimestre === 'media_anual' ? stats.anualAboveDiscPercent >= 70 : stats.globalAvg >= 7.0) ? '1px solid #bbf7d0' : '1px solid #fed7aa',
            boxShadow: '0 4px 20px rgba(0,0,0,0.03)',
            display: 'flex',
            alignItems: 'center',
            gap: 16
          }}
        >
          <div className="notas-kpi-icon-box" style={{ 
            width: 48, 
            height: 48, 
            borderRadius: 14, 
            background: '#ffffff', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
            flexShrink: 0
          }}>
            {(selectedBimestre === 'media_anual' ? stats.anualAboveDiscPercent >= 70 : stats.globalAvg >= 7.0) ? (
              <TrendingUp size={24} color="#16a34a" />
            ) : (
              <TrendingDown size={24} color="#ea580c" />
            )}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="notas-kpi-label" style={{ 
              fontSize: 12, 
              fontWeight: 800, 
              color: (selectedBimestre === 'media_anual' ? stats.anualAboveDiscPercent >= 70 : stats.globalAvg >= 7.0) ? '#15803d' : '#c2410c', 
              textTransform: 'uppercase', 
              letterSpacing: 0.5 
            }}>
              {selectedBimestre === 'media_anual' ? 'Disciplinas na Média' : 'Média da Turma'}
            </div>
            {selectedBimestre === 'media_anual' ? (
              <>
                <div className="notas-kpi-value" style={{ 
                  fontSize: 28, 
                  fontWeight: 900, 
                  color: stats.anualAboveDiscPercent >= 70 ? '#166534' : '#9a3412', 
                  lineHeight: 1.1 
                }}>
                  {isLoadingBoletins ? '...' : stats.anualAboveDiscCount}
                  <span style={{ fontSize: 14, fontWeight: 700, opacity: 0.8, marginLeft: 5 }}>
                    ({stats.anualAboveDiscPercent}%)
                  </span>
                </div>
                <div className="notas-kpi-sub" style={{ fontSize: 12, color: stats.anualAboveDiscPercent >= 70 ? '#166534' : '#9a3412', marginTop: 2, fontWeight: 600 }}>
                  {stats.anualTotalDiscCount > 0 ? `de ${stats.anualTotalDiscCount} avaliadas` : 'Sem avaliações'}
                </div>
              </>
            ) : (
              <>
                <div className="notas-kpi-value" style={{ 
                  fontSize: 28, 
                  fontWeight: 900, 
                  color: stats.globalAvg >= 7.0 ? '#166534' : '#9a3412', 
                  lineHeight: 1.1 
                }}>
                  {isLoadingBoletins ? '...' : (stats.withBoletimCount > 0 ? stats.globalAvg.toFixed(1) : '-')}
                  <span style={{ fontSize: 14, fontWeight: 600, opacity: 0.7, marginLeft: 4 }}>/ 10</span>
                </div>
                <div className="notas-kpi-sub" style={{ fontSize: 12, color: stats.globalAvg >= 7.0 ? '#166534' : '#9a3412', marginTop: 2, fontWeight: 600 }}>
                  {stats.globalAvg >= 7.0 ? 'Satisfatório' : 'Abaixo da meta'}
                </div>
              </>
            )}
          </div>
        </motion.div>

        {/* Rendimento Esperado >= 7.0 */}
        <motion.div 
          className="notas-kpi-card"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.1 }}
          style={{
            background: '#ffffff',
            borderRadius: 20,
            padding: '18px 20px',
            border: '1px solid #f1f5f9',
            boxShadow: '0 4px 20px rgba(0,0,0,0.03)',
            display: 'flex',
            alignItems: 'center',
            gap: 16
          }}
        >
          <div className="notas-kpi-icon-box" style={{ 
            width: 48, 
            height: 48, 
            borderRadius: 14, 
            background: '#ecfdf5', 
            border: '1px solid #d1fae5', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <CheckCircle2 size={24} color="#10b981" />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="notas-kpi-label" style={{ fontSize: 12, fontWeight: 700, color: '#059669', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              {selectedBimestre === 'media_anual' ? 'Todas na Média' : 'Média ≥ 7.0'}
            </div>
            <div className="notas-kpi-value" style={{ fontSize: 28, fontWeight: 900, color: '#0f172a', lineHeight: 1.1 }}>
              {selectedBimestre === 'media_anual' ? stats.anualAllPassedCount : stats.aboveCount}
              <span style={{ fontSize: 14, color: '#059669', fontWeight: 700, marginLeft: 6 }}>
                ({selectedBimestre === 'media_anual' ? stats.anualAllPassedPercent : stats.abovePercent}%)
              </span>
            </div>
            <div className="notas-kpi-sub" style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
              {selectedBimestre === 'media_anual' ? 'Sem disciplinas abaixo' : 'Alunos adequados'}
            </div>
          </div>
        </motion.div>

        {/* Em Alerta / Recuperação < 7.0 */}
        <motion.div 
          className="notas-kpi-card"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.15 }}
          style={{
            background: '#ffffff',
            borderRadius: 20,
            padding: '18px 20px',
            border: '1px solid #f1f5f9',
            boxShadow: '0 4px 20px rgba(0,0,0,0.03)',
            display: 'flex',
            alignItems: 'center',
            gap: 16
          }}
        >
          <div className="notas-kpi-icon-box" style={{ 
            width: 48, 
            height: 48, 
            borderRadius: 14, 
            background: '#fef2f2', 
            border: '1px solid #fee2e2', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <AlertTriangle size={24} color="#ef4444" />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="notas-kpi-label" style={{ fontSize: 12, fontWeight: 700, color: '#dc2626', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              {selectedBimestre === 'media_anual' ? 'Abaixo da Média' : 'Média < 7.0'}
            </div>
            <div className="notas-kpi-value" style={{ fontSize: 28, fontWeight: 900, color: '#0f172a', lineHeight: 1.1 }}>
              {selectedBimestre === 'media_anual' ? stats.anualWithBelowCount : stats.belowCount}
              <span style={{ fontSize: 14, color: '#dc2626', fontWeight: 700, marginLeft: 6 }}>
                ({selectedBimestre === 'media_anual' ? stats.anualWithBelowPercent : stats.belowPercent}%)
              </span>
            </div>
            <div className="notas-kpi-sub" style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
              {selectedBimestre === 'media_anual' ? '1+ disciplina < 7,0' : 'Requer atenção'}
            </div>
          </div>
        </motion.div>
      </div>

      {/* 3. Filter Bar & Search */}
      <div className="notas-filter-card" style={{
        background: '#ffffff',
        borderRadius: 20,
        padding: '18px 20px',
        border: '1px solid #f1f5f9',
        boxShadow: '0 4px 20px rgba(0,0,0,0.02)',
        marginBottom: 24,
        display: 'flex',
        flexDirection: 'column',
        gap: 16
      }}>
        {/* Row 1: Bimestre Filter */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          paddingBottom: 14,
          borderBottom: '1px solid #f1f5f9'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: '#eff6ff',
              border: '1px solid #dbeafe',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
              flexShrink: 0
            }}>
              <Calendar size={18} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.01em' }}>
                  Filtrar por Período
                </span>
                {selectedBimestre !== 'ultimo' && (
                  <span style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#2563eb',
                    background: '#eff6ff',
                    padding: '1px 8px',
                    borderRadius: 6
                  }}>
                    Filtro ativo
                  </span>
                )}
              </div>
              <span style={{ fontSize: 11.5, color: '#64748b', fontWeight: 500 }}>
                {selectedBimestre === 'ultimo' 
                  ? 'Exibindo as notas do último bimestre lançado de cada aluno' 
                  : selectedBimestre === 'media_anual'
                    ? 'Exibindo as médias anuais lançadas de cada aluno'
                    : `Exibindo notas do ${selectedBimestre}ºBim`}
              </span>
            </div>
          </div>

          {/* Bimestres Segmented Buttons */}
          <div className="notas-bimestres-row" style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: '#f8fafc',
            padding: 4,
            borderRadius: 14,
            border: '1px solid #e2e8f0',
            overflowX: 'auto',
            maxWidth: '100%',
            scrollbarWidth: 'none',
            WebkitOverflowScrolling: 'touch'
          }}>
            {availableBimestres.map(b => {
              const isSelected = selectedBimestre === b.id
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedBimestre(b.id)}
                  style={{
                    padding: '7px 14px',
                    borderRadius: 10,
                    border: 'none',
                    fontSize: 12.5,
                    fontWeight: isSelected ? 800 : 600,
                    cursor: 'pointer',
                    background: isSelected 
                      ? 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)' 
                      : 'transparent',
                    color: isSelected ? '#ffffff' : '#64748b',
                    boxShadow: isSelected ? '0 3px 10px rgba(37,99,235,0.25)' : 'none',
                    transition: 'all 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
                    whiteSpace: 'nowrap',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  {b.id === 'ultimo' && <Sparkles size={13} color={isSelected ? '#ffffff' : '#2563eb'} />}
                  {b.id === 'media_anual' && <Calculator size={13} color={isSelected ? '#ffffff' : '#2563eb'} />}
                  <span>{b.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Row 2: Search Input & Performance Filter Pills */}
        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14
        }}>
          {/* Search Input */}
          <div className="notas-search-box" style={{ position: 'relative', flex: '1 1 280px', maxWidth: 450 }}>
            <Search size={18} color="#94a3b8" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }} />
            <input
              type="text"
              placeholder="Buscar aluno por nome, matrícula ou turma..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 14px 10px 42px',
                borderRadius: 14,
                border: '1px solid #e2e8f0',
                fontSize: 14,
                fontWeight: 500,
                color: '#0f172a',
                background: '#f8fafc',
                outline: 'none',
                boxSizing: 'border-box'
              }}
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                style={{
                  position: 'absolute',
                  right: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#94a3b8'
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div className="notas-pills-row" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(selectedBimestre === 'media_anual'
              ? [
                  { id: 'todos', label: 'Todos' },
                  { id: 'com_boletim', label: 'Com Boletim' },
                  { id: 'acima', label: 'Todas na Média' },
                  { id: 'abaixo', label: 'Com Abaixo (< 7.0)' },
                  { id: 'sem_boletim', label: 'Sem Lançamento' },
                ]
              : [
                  { id: 'todos', label: 'Todos' },
                  { id: 'com_boletim', label: 'Com Boletim' },
                  { id: 'recuperacao', label: 'Abaixo da Média (< 7.0)' },
                  { id: 'acima', label: 'Média ≥ 7.0' },
                  { id: 'abaixo', label: 'Média < 7.0' },
                  { id: 'sem_boletim', label: 'Sem Lançamento' },
                ]
            ).map(f => {
              const isSelected = filterPerformance === f.id ||
                (selectedBimestre === 'media_anual' && f.id === 'abaixo' && filterPerformance === 'recuperacao')
              return (
                <button
                  key={f.id}
                  className="notas-pill-btn"
                  onClick={() => setFilterPerformance(f.id as any)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 12,
                    border: isSelected ? '1px solid #2563eb' : '1px solid #e2e8f0',
                    background: isSelected ? '#2563eb' : '#ffffff',
                    color: isSelected ? '#ffffff' : '#475569',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    boxShadow: isSelected ? '0 2px 8px rgba(37,99,235,0.2)' : 'none'
                  }}
                >
                  {f.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* 4. Student Directory / Cards Grid */}
      {isLoadingAlunos || isLoadingBoletins ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 300, gap: 16 }}>
          <div style={{ 
            width: 44, 
            height: 44, 
            border: '4px solid rgba(37,99,235,0.1)', 
            borderTopColor: '#2563eb', 
            borderRadius: '50%', 
            animation: 'spin 1s linear infinite' 
          }} />
          <span style={{ color: '#64748b', fontSize: 15, fontWeight: 600 }}>
            Carregando alunos e notas das turmas vinculadas...
          </span>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      ) : displayedStudents.length === 0 ? (
        <div style={{
          background: '#ffffff',
          borderRadius: 24,
          padding: '60px 20px',
          textAlign: 'center',
          border: '1px solid #f1f5f9',
          boxShadow: '0 4px 20px rgba(0,0,0,0.02)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center'
        }}>
          <div style={{
            width: 64,
            height: 64,
            borderRadius: '50%',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 16
          }}>
            <BookOpen size={28} color="#94a3b8" />
          </div>
          <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', margin: '0 0 8px 0' }}>
            Nenhum aluno encontrado
          </h3>
          <p style={{ fontSize: 14, color: '#64748b', margin: 0, maxWidth: 440, lineHeight: 1.6 }}>
            {turmas.length === 0
              ? 'Você não possui turmas vinculadas ao seu usuário no momento. As notas serão exibidas assim que suas turmas forem associadas ao seu perfil.'
              : searchTerm 
                ? `Não foram encontrados alunos correspondentes ao termo "${searchTerm}".`
                : 'Nenhum aluno cadastrado ou vinculado para os filtros selecionados.'}
          </p>
        </div>
      ) : (
        <div className="notas-students-grid" style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
          gap: 16
        }}>
          {displayedStudents.map((st, idx) => {
            return (
              <motion.div
                key={st.id}
                className="notas-student-card"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: Math.min(idx * 0.03, 0.5) }}
                whileHover={{ y: -3, boxShadow: '0 12px 28px rgba(0,0,0,0.06)' }}
                onClick={() => setSelectedStudentForModal(st)}
                style={{
                  background: '#ffffff',
                  borderRadius: 22,
                  border: '1px solid #f1f5f9',
                  padding: '20px',
                  boxShadow: '0 4px 20px rgba(0,0,0,0.03)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 16,
                  transition: 'all 0.2s ease',
                  position: 'relative',
                  overflow: 'hidden'
                }}
              >
                {/* Top Info */}
                <div style={{ minWidth: 0 }}>
                  <h3 className="notas-student-name" style={{ 
                    fontSize: 16, 
                    fontWeight: 800, 
                    color: '#0f172a', 
                    margin: '0 0 6px 0',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}>
                    {st.nome}
                  </h3>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ 
                      fontSize: 12, 
                      fontWeight: 700, 
                      color: '#2563eb', 
                      background: '#eff6ff', 
                      padding: '2px 8px', 
                      borderRadius: 6 
                    }}>
                      {st.turmaDisplay}
                    </span>
                    {st.matricula && (
                      <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 500 }}>
                        Matr: {st.matricula}
                      </span>
                    )}
                  </div>
                </div>

                {/* Bottom Grade Section */}
                {selectedBimestre === 'media_anual' && st.hasBoletim && st.totalDisciplinas > 0 ? (
                  <div
                    className="notas-student-grade-box notas-student-anual-box"
                    style={{
                      background: '#f8fafc',
                      borderRadius: 16,
                      padding: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      border: '1px solid #eef2f7',
                    }}
                  >
                    {/* Header da Média Anual */}
                    <div
                      className="notas-anual-header"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        <span
                          className="notas-anual-eyebrow"
                          style={{
                            fontSize: 10.5,
                            fontWeight: 800,
                            color: '#475569',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Média Anual
                        </span>
                        <span
                          className="notas-anual-total"
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: '#94a3b8',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          • {st.totalDisciplinas} {st.totalDisciplinas === 1 ? 'disciplina' : 'disciplinas'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setSelectedStudentForModal(st)
                        }}
                        className="notas-grade-btn"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 12,
                          fontWeight: 800,
                          color: '#2563eb',
                          background: '#ffffff',
                          padding: '6px 10px',
                          borderRadius: 10,
                          border: '1px solid #dbeafe',
                          boxShadow: '0 2px 6px rgba(37,99,235,0.06)',
                          cursor: 'pointer',
                          flexShrink: 0,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <span>Ver Notas</span>
                        <ChevronRight size={14} />
                      </button>
                    </div>

                    {/* Quantidade de Disciplinas: Na Média vs Abaixo */}
                    <div
                      className="notas-anual-metrics-grid"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                        gap: 8,
                      }}
                    >
                      <div
                        className="notas-anual-metric"
                        style={{
                          background: 'linear-gradient(135deg, #ffffff 0%, #ecfdf5 100%)',
                          border: '1px solid #a7f3d0',
                          borderRadius: 12,
                          padding: '8px 10px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          minWidth: 0,
                        }}
                      >
                        <div
                          className="notas-anual-metric-icon"
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 9,
                            background: '#d1fae5',
                            color: '#059669',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <CheckCircle2 size={15} />
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            className="notas-anual-metric-value"
                            style={{
                              fontSize: 18,
                              fontWeight: 900,
                              fontVariantNumeric: 'tabular-nums',
                              color: '#047857',
                              lineHeight: 1.05,
                            }}
                          >
                            {st.countAcima}
                          </div>
                          <div
                            className="notas-anual-metric-label"
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: '#065f46',
                              lineHeight: 1.2,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            Na média
                          </div>
                        </div>
                      </div>

                      <div
                        className="notas-anual-metric"
                        style={{
                          background: st.countAbaixo > 0
                            ? 'linear-gradient(135deg, #ffffff 0%, #fef2f2 100%)'
                            : '#ffffff',
                          border: st.countAbaixo > 0 ? '1px solid #fecaca' : '1px solid #e2e8f0',
                          borderRadius: 12,
                          padding: '8px 10px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          minWidth: 0,
                        }}
                      >
                        <div
                          className="notas-anual-metric-icon"
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 9,
                            background: st.countAbaixo > 0 ? '#fee2e2' : '#f1f5f9',
                            color: st.countAbaixo > 0 ? '#dc2626' : '#94a3b8',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <AlertTriangle size={15} />
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            className="notas-anual-metric-value"
                            style={{
                              fontSize: 18,
                              fontWeight: 900,
                              fontVariantNumeric: 'tabular-nums',
                              color: st.countAbaixo > 0 ? '#dc2626' : '#64748b',
                              lineHeight: 1.05,
                            }}
                          >
                            {st.countAbaixo}
                          </div>
                          <div
                            className="notas-anual-metric-label"
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: st.countAbaixo > 0 ? '#991b1b' : '#64748b',
                              lineHeight: 1.2,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            Abaixo (&lt; 7,0)
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Barra proporcional Na Média vs Abaixo */}
                    <div
                      aria-hidden="true"
                      style={{
                        width: '100%',
                        height: 4,
                        borderRadius: 999,
                        background: st.countAbaixo > 0 ? '#fecaca' : '#d1fae5',
                        overflow: 'hidden',
                        display: 'flex',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.round((st.countAcima / st.totalDisciplinas) * 100)}%`,
                          height: '100%',
                          background: 'linear-gradient(90deg, #10b981 0%, #059669 100%)',
                          borderRadius: 999,
                          transition: 'width 0.35s ease',
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="notas-student-grade-box" style={{
                    background: '#f8fafc',
                    borderRadius: 16,
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    border: '1px solid #f1f5f9'
                  }}>
                    {st.hasBoletim && st.mediaGeral !== null ? (
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                          {st.activeBoletim?.formattedBim || st.activeBoletim?.parsedDados?.bimestre || 'Média'}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
                          <span style={{ 
                            fontSize: 22, 
                            fontWeight: 900, 
                            color: st.diagnostico?.valueColor || (st.isAcima ? '#15803d' : '#dc2626'),
                            lineHeight: 1
                          }}>
                            {st.mediaGeral.toFixed(1)}
                          </span>
                          <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>
                            / 10
                          </span>
                          <span style={{
                            fontSize: 11,
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: 6,
                            background: st.diagnostico?.badgeBg || (st.isAcima ? '#dcfce7' : '#fee2e2'),
                            color: st.diagnostico?.badgeColor || (st.isAcima ? '#166534' : '#991b1b'),
                            border: `1px solid ${st.diagnostico?.badgeBorder || 'transparent'}`,
                            marginLeft: 4,
                            whiteSpace: 'nowrap'
                          }}>
                            {st.diagnostico?.badgeText || (st.isAcima ? 'Adequado' : 'Atenção')}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                          {selectedBimestre === 'ultimo' ? 'Status Boletim' : selectedBimestre === 'media_anual' ? 'Média Anual' : `${selectedBimestre}º Bimestre`}
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#64748b', marginTop: 2 }}>
                          Aguardando notas
                        </div>
                      </div>
                    )}

                    {/* Button Action */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedStudentForModal(st)
                      }}
                      className="notas-grade-btn"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 12,
                        fontWeight: 800,
                        color: '#2563eb',
                        background: '#ffffff',
                        padding: '8px 12px',
                        borderRadius: 12,
                        border: '1px solid #e2e8f0',
                        boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
                        cursor: 'pointer'
                      }}
                    >
                      <span>Ver Notas</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                )}
              </motion.div>
            )
          })}
        </div>
      )}

      {/* 5. MODAL: DETALHES DO BOLETIM DO ALUNO */}
      <AlunoBoletimModal
        student={selectedStudentForModal}
        onClose={() => setSelectedStudentForModal(null)}
        turmas={turmas}
        initialAno={selectedAno}
        initialBimestre={
          selectedBimestre === 'ultimo'
            ? 'ultimo'
            : selectedBimestre === 'media_anual'
              ? 'media_anual'
              : parseInt(selectedBimestre, 10)
        }
        initialBoletins={allBoletins}
      />

      {/* Responsive Page Styles */}
      <style dangerouslySetInnerHTML={{__html:`
        .notas-bimestres-row::-webkit-scrollbar {
          display: none;
        }
        .notas-student-card {
          container-type: inline-size;
          container-name: student-card;
        }
        @container student-card (max-width: 310px) {
          .notas-anual-metric {
            padding: 7px 8px !important;
            gap: 6px !important;
            border-radius: 10px !important;
          }
          .notas-anual-metric-icon {
            width: 24px !important;
            height: 24px !important;
            border-radius: 7px !important;
          }
          .notas-anual-metric-value {
            font-size: 16px !important;
          }
          .notas-anual-metric-label {
            font-size: 10px !important;
          }
        }
        @media (max-width: 768px) {
          .hide-on-mobile { display: none !important; }

          .notas-page-container {
            padding: 12px 10px 80px 10px !important;
          }

          .notas-header-wrapper {
            margin-bottom: 12px !important;
            gap: 10px !important;
          }
          .notas-header-title {
            font-size: 18px !important;
          }
          .notas-header-subtitle {
            font-size: 12px !important;
          }
          .notas-header-icon {
            width: 32px !important;
            height: 32px !important;
            border-radius: 10px !important;
          }
          .notas-header-icon svg {
            width: 18px !important;
            height: 18px !important;
          }

          /* ─── 2x2 COMPACT KPI GRID ON MOBILE ─── */
          .notas-kpi-grid {
            grid-template-columns: repeat(2, 1fr) !important;
            gap: 8px !important;
            margin-bottom: 12px !important;
          }
          .notas-kpi-card {
            padding: 10px 10px !important;
            border-radius: 14px !important;
            gap: 8px !important;
            align-items: center !important;
          }
          .notas-kpi-icon-box {
            width: 32px !important;
            height: 32px !important;
            min-width: 32px !important;
            border-radius: 9px !important;
          }
          .notas-kpi-icon-box svg {
            width: 16px !important;
            height: 16px !important;
          }
          .notas-kpi-label {
            font-size: 9.5px !important;
            letter-spacing: 0.2px !important;
            line-height: 1.15 !important;
          }
          .notas-kpi-value {
            font-size: 18px !important;
            line-height: 1.1 !important;
            margin-top: 1px !important;
          }
          .notas-kpi-value span {
            font-size: 11px !important;
            margin-left: 2px !important;
          }
          .notas-kpi-sub {
            font-size: 9.5px !important;
            line-height: 1.15 !important;
            margin-top: 1px !important;
            white-space: nowrap !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
          }

          /* ─── FILTER & SEARCH ON MOBILE ─── */
          .notas-filter-card {
            padding: 10px 10px !important;
            border-radius: 14px !important;
            margin-bottom: 12px !important;
            gap: 8px !important;
          }
          .notas-search-box {
            flex: 1 1 100% !important;
            max-width: 100% !important;
          }
          .notas-search-box input {
            padding: 8px 12px 8px 36px !important;
            font-size: 13px !important;
            border-radius: 12px !important;
          }
          .notas-pills-row {
            overflow-x: auto !important;
            flex-wrap: nowrap !important;
            width: 100% !important;
            padding-bottom: 4px !important;
            gap: 6px !important;
            scrollbar-width: none !important;
            -webkit-overflow-scrolling: touch !important;
          }
          .notas-pills-row::-webkit-scrollbar {
            display: none !important;
          }
          .notas-pill-btn {
            white-space: nowrap !important;
            padding: 6px 12px !important;
            font-size: 11.5px !important;
            border-radius: 10px !important;
            flex-shrink: 0 !important;
          }

          /* ─── STUDENTS GRID ON MOBILE ─── */
          .notas-students-grid {
            grid-template-columns: 1fr !important;
            gap: 8px !important;
          }
          .notas-student-card {
            padding: 10px 12px !important;
            border-radius: 14px !important;
            gap: 8px !important;
          }
          .notas-student-name {
            font-size: 14.5px !important;
          }
          .notas-student-grade-box {
            padding: 8px 10px !important;
            border-radius: 12px !important;
          }
          .notas-student-anual-box {
            padding: 9px 10px !important;
            gap: 8px !important;
          }
          .notas-anual-eyebrow {
            font-size: 9.5px !important;
          }
          .notas-anual-total {
            font-size: 10px !important;
          }
          .notas-anual-metrics-grid {
            gap: 6px !important;
          }
          .notas-anual-metric {
            padding: 7px 8px !important;
            gap: 6px !important;
            border-radius: 10px !important;
          }
          .notas-anual-metric-icon {
            width: 24px !important;
            height: 24px !important;
            border-radius: 7px !important;
          }
          .notas-anual-metric-value {
            font-size: 16px !important;
          }
          .notas-anual-metric-label {
            font-size: 10px !important;
          }
          .notas-grade-btn {
            padding: 6px 10px !important;
            font-size: 11px !important;
            border-radius: 9px !important;
          }
        }
      `}} />
    </div>
  )
}

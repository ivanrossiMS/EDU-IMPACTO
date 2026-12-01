'use client'

import React, { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  Calendar,
  CalendarClock,
  Clock,
  Filter,
  GraduationCap,
  LayoutGrid,
  List,
  MapPin,
  Moon,
  Printer,
  RefreshCw,
  Search,
  Sun,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import { DiaSemanaId, DIAS_SEMANA_LABELS } from '@/lib/horario/types'

interface PublicHorarioPayload {
  projetoId: string
  nomeProjeto: string
  anoLetivo: string
  cenarioNome: string
  publicadoEm: string
  sedes: Array<{ id: string; nome: string; cor: string }>
  turmas: Array<{
    id: string
    nome: string
    serie: string
    segmento: string
    turno: string
    unidadeId: string
    unidadeNome: string
    diasAtivos: DiaSemanaId[]
    faixas: Array<{ id: string; ordem: number; inicio: string; fim: string; tipo: 'aula' | 'intervalo'; label?: string }>
  }>
  professores: Array<{ id: string; nome: string; apelido: string; cor: string }>
  aulas: Array<{
    id: string
    turmaId: string
    unidadeId: string
    unidadeNome: string
    dia: DiaSemanaId
    faixaId: string
    ordem: number
    inicio: string
    fim: string
    disciplinaNome: string
    disciplinaSigla: string
    professoresIds: string[]
    professoresNomes: string[]
    ambienteNome: string
    cor: string
  }>
}

function getInitials(nome: string): string {
  const parts = nome.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function formatTime(inicio: string, fim?: string): string {
  if (!fim || inicio === fim) return inicio
  return `${inicio}–${fim}`
}

function HorarioPublicoContent() {
  const searchParams = useSearchParams()
  const tipoParam = searchParams.get('tipo') === 'professores' ? 'professores' : 'turmas'
  const anoParam = searchParams.get('ano') || ''

  const [tipo, setTipo] = useState<'turmas' | 'professores'>(tipoParam)
  const [data, setData] = useState<PublicHorarioPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [busca, setBusca] = useState('')
  const [selId, setSelId] = useState('')
  const [sedeId, setSedeId] = useState('todas')
  const [diaSel, setDiaSel] = useState<'todos' | DiaSemanaId>('todos')
  const [turnoSel, setTurnoSel] = useState('todos')
  const [segmentoSel, setSegmentoSel] = useState('todos')
  const [viewMode, setViewMode] = useState<'grade' | 'lista'>('grade')
  const [ocultarSemAulas, setOcultarSemAulas] = useState(true)
  const [dark, setDark] = useState(false)

  useEffect(() => {
    setTipo(tipoParam)
  }, [tipoParam])

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      try {
        const url = `/api/administrativo/gerador-horario/publico${anoParam ? `?ano=${encodeURIComponent(anoParam)}` : ''}`
        const res = await fetch(url, { cache: 'no-store' })
        const json = res.ok ? await res.json() : { horario: null }
        setData(json?.horario || null)
      } catch {
        setData(null)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [anoParam])

  // Lookups e listas dinâmicas
  const turmaMap = useMemo(() => {
    const map = new Map<string, PublicHorarioPayload['turmas'][number]>()
    if (data?.turmas) {
      for (const t of data.turmas) map.set(t.id, t)
    }
    return map
  }, [data])

  const diasDisponiveis = useMemo<DiaSemanaId[]>(() => {
    if (!data) return [1, 2, 3, 4, 5]
    const set = new Set<DiaSemanaId>([1, 2, 3, 4, 5])
    for (const a of data.aulas) set.add(a.dia)
    return Array.from(set).sort((a, b) => a - b) as DiaSemanaId[]
  }, [data])

  const turnosDisponiveis = useMemo(() => {
    if (!data) return []
    const set = new Set<string>()
    for (const t of data.turmas) if (t.turno) set.add(t.turno)
    return Array.from(set)
  }, [data])

  const segmentosDisponiveis = useMemo(() => {
    if (!data) return []
    const set = new Set<string>()
    for (const t of data.turmas) if (t.segmento) set.add(t.segmento)
    return Array.from(set)
  }, [data])

  // Contagem de aulas por dia para os badges dos filtros
  const contagemAulasPorDia = useMemo(() => {
    const count: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 }
    if (!data) return count
    for (const a of data.aulas) {
      if (count[a.dia] !== undefined) count[a.dia]++
    }
    return count
  }, [data])

  // Filtragem de Turmas
  const turmasFiltradas = useMemo(() => {
    if (!data) return []
    const q = busca.trim().toLowerCase()
    return data.turmas.filter(t => {
      if (selId && t.id !== selId) return false
      if (sedeId !== 'todas' && t.unidadeId !== sedeId) return false
      if (turnoSel !== 'todos' && t.turno !== turnoSel) return false
      if (segmentoSel !== 'todos' && t.segmento !== segmentoSel) return false
      if (q) {
        const matchTurma = t.nome.toLowerCase().includes(q) || t.unidadeNome.toLowerCase().includes(q)
        if (!matchTurma) {
          // Busca também pelas disciplinas ou professores da turma
          const hasAulaMatch = data.aulas.some(
            a => a.turmaId === t.id && (a.disciplinaNome.toLowerCase().includes(q) || a.professoresNomes.some(p => p.toLowerCase().includes(q)))
          )
          if (!hasAulaMatch) return false
        }
      }
      return true
    })
  }, [data, busca, selId, sedeId, turnoSel, segmentoSel])

  // Filtragem de Professores
  const profsFiltrados = useMemo(() => {
    if (!data) return []
    const q = busca.trim().toLowerCase()
    return data.professores.filter(p => {
      if (selId && p.id !== selId) return false
      const profAulas = data.aulas.filter(a => a.professoresIds.includes(p.id))
      if (profAulas.length === 0) return false

      if (sedeId !== 'todas' && !profAulas.some(a => a.unidadeId === sedeId)) {
        return false
      }

      if (diaSel !== 'todos' && ocultarSemAulas) {
        const temAulaNoDia = profAulas.some(a => a.dia === diaSel)
        if (!temAulaNoDia) return false
      }

      if (q) {
        const matchNome = p.nome.toLowerCase().includes(q) || (p.apelido && p.apelido.toLowerCase().includes(q))
        if (!matchNome) {
          const matchDisciplina = profAulas.some(a => a.disciplinaNome.toLowerCase().includes(q) || a.disciplinaSigla.toLowerCase().includes(q))
          if (!matchDisciplina) return false
        }
      }
      return true
    })
  }, [data, busca, selId, sedeId, diaSel, ocultarSemAulas])

  const hasActiveFilters = Boolean(
    busca.trim() || selId || sedeId !== 'todas' || diaSel !== 'todos' || turnoSel !== 'todos' || segmentoSel !== 'todos'
  )

  const clearFilters = () => {
    setBusca('')
    setSelId('')
    setSedeId('todas')
    setDiaSel('todos')
    setTurnoSel('todos')
    setSegmentoSel('todos')
  }

  // Paleta de cores moderna e leve
  const bgMain = dark ? '#0b1120' : '#f8fafc'
  const bgCard = dark ? '#111827' : '#ffffff'
  const bgInner = dark ? '#1e293b' : '#f1f5f9'
  const textMain = dark ? '#f1f5f9' : '#0f172a'
  const textMuted = dark ? '#94a3b8' : '#64748b'
  const borderCol = dark ? 'rgba(255,255,255,0.08)' : '#e2e8f0'
  const borderSubtle = dark ? 'rgba(255,255,255,0.05)' : '#edf2f7'

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: bgMain, color: textMain, gap: 12 }}>
        <RefreshCw size={28} style={{ animation: 'spin 1s linear infinite', color: '#2563eb' }} />
        <span style={{ fontSize: 13, fontWeight: 600, color: textMuted }}>Carregando grade horária...</span>
      </div>
    )
  }

  if (!data) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: bgMain, color: textMain, padding: 24, textAlign: 'center' }}>
        <div style={{ maxWidth: 440, padding: 32, borderRadius: 20, background: bgCard, border: `1px solid ${borderCol}`, boxShadow: '0 4px 20px rgba(0,0,0,0.06)' }}>
          <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(37,99,235,0.1)', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <CalendarClock size={28} />
          </div>
          <h1 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 8px' }}>Nenhum horário publicado</h1>
          <p style={{ fontSize: 14, color: textMuted, lineHeight: 1.5, margin: 0 }}>
            A coordenação ainda não publicou a grade horária oficial para este período letivo.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100vh', background: bgMain, color: textMain, padding: '20px 16px', transition: 'background 0.2s ease' }}>
      <style>{`
        @media print {
          .no-print-pub { display: none !important; }
          body { background: white !important; color: black !important; }
          .pub-card { box-shadow: none !important; border: 1px solid #ccc !important; break-inside: avoid; }
        }
        @media (max-width: 768px) {
          .pub-header-card {
            padding: 16px 14px !important;
            gap: 14px !important;
          }
          .pub-header-title {
            font-size: 18px !important;
          }
          .pub-header-actions {
            width: 100% !important;
            display: grid !important;
            grid-template-columns: 1fr 1fr !important;
          }
          .pub-grid-profs {
            grid-template-columns: 1fr !important;
          }
        }
        .pub-filter-bar {
          display: flex !important;
          flex-direction: row !important;
          flex-wrap: wrap !important;
          align-items: center !important;
          gap: 10px !important;
        }
        .pub-filter-search {
          flex: 2 1 220px !important;
          min-width: 180px !important;
        }
        .pub-filter-select {
          flex: 1 1 140px !important;
          min-width: 130px !important;
        }
        @media (max-width: 580px) {
          .pub-filter-search {
            flex: 1 1 100% !important;
            width: 100% !important;
          }
          .pub-filter-select {
            flex: 1 1 calc(50% - 6px) !important;
            min-width: 120px !important;
          }
        }
        .pub-day-scroll::-webkit-scrollbar {
          height: 6px;
        }
        .pub-day-scroll::-webkit-scrollbar-track {
          background: transparent;
        }
        .pub-day-scroll::-webkit-scrollbar-thumb {
          background: rgba(148, 163, 184, 0.4);
          border-radius: 4px;
        }
        .pub-lesson-card:hover {
          transform: translateY(-1px);
          box-shadow: 0 4px 12px rgba(0,0,0,0.06);
        }
      `}</style>

      <div style={{ maxWidth: 1260, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Header Principal */}
        <div
          className="pub-header-card pub-card"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 16,
            padding: '20px 24px',
            borderRadius: 18,
            background: bgCard,
            border: `1px solid ${borderCol}`,
            boxShadow: dark ? 'none' : '0 2px 12px rgba(15,23,42,0.04)',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  color: '#059669',
                  background: 'rgba(16,185,129,0.12)',
                  padding: '3px 8px',
                  borderRadius: 6,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981' }} />
                Oficial • Ao Vivo
              </span>
              <span style={{ fontSize: 12, color: textMuted }}>
                {data.cenarioNome}
              </span>
            </div>
            <h1 className="pub-header-title" style={{ fontSize: 22, fontWeight: 900, margin: '6px 0 4px', letterSpacing: '-0.02em' }}>
              {data.nomeProjeto} ({data.anoLetivo})
            </h1>
            <div style={{ fontSize: 12, color: textMuted, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span>Publicado em {new Date(data.publicadoEm).toLocaleString('pt-BR')}</span>
              <span>•</span>
              <span>{data.turmas.length} turmas</span>
              <span>•</span>
              <span>{data.professores.length} docentes</span>
            </div>
          </div>

          <div className="pub-header-actions no-print-pub" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => {
                setTipo('turmas')
                setSelId('')
              }}
              style={{
                padding: '9px 15px',
                borderRadius: 10,
                border: `1px solid ${tipo === 'turmas' ? '#2563eb' : borderCol}`,
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: 13,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                background: tipo === 'turmas' ? '#2563eb' : bgInner,
                color: tipo === 'turmas' ? '#ffffff' : textMain,
                transition: 'all 0.15s ease',
              }}
            >
              <Users size={15} /> Turmas
            </button>
            <button
              type="button"
              onClick={() => {
                setTipo('professores')
                setSelId('')
              }}
              style={{
                padding: '9px 15px',
                borderRadius: 10,
                border: `1px solid ${tipo === 'professores' ? '#2563eb' : borderCol}`,
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: 13,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                background: tipo === 'professores' ? '#2563eb' : bgInner,
                color: tipo === 'professores' ? '#ffffff' : textMain,
                transition: 'all 0.15s ease',
              }}
            >
              <UserCheck size={15} /> Professores
            </button>
            <button
              type="button"
              onClick={() => setDark(d => !d)}
              title={dark ? 'Modo Claro' : 'Modo Escuro'}
              style={{
                padding: '9px 12px',
                borderRadius: 10,
                border: `1px solid ${borderCol}`,
                cursor: 'pointer',
                background: bgInner,
                color: textMain,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {dark ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              title="Imprimir grade"
              style={{
                padding: '9px 14px',
                borderRadius: 10,
                border: `1px solid ${borderCol}`,
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: 13,
                background: bgInner,
                color: textMain,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <Printer size={15} />
              <span className="no-mobile-label">Imprimir</span>
            </button>
          </div>
        </div>

        {/* Barra de Filtros Completa e Responsiva */}
        <div
          className="pub-card no-print-pub"
          style={{
            padding: 16,
            borderRadius: 16,
            background: bgCard,
            border: `1px solid ${borderCol}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            boxShadow: dark ? 'none' : '0 2px 8px rgba(15,23,42,0.03)',
          }}
        >
          {/* Linha 1: Seletor de Dia da Semana (Pill Buttons com scroll horizontal) */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, overflowX: 'auto', paddingBottom: 2, flex: 1 }} className="pub-day-scroll">
              <span style={{ fontSize: 11, fontWeight: 800, color: textMuted, textTransform: 'uppercase', marginRight: 4, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Calendar size={13} /> Dia:
              </span>
              <button
                type="button"
                onClick={() => setDiaSel('todos')}
                style={{
                  padding: '6px 12px',
                  borderRadius: 20,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: `1px solid ${diaSel === 'todos' ? '#2563eb' : borderCol}`,
                  background: diaSel === 'todos' ? '#2563eb' : bgInner,
                  color: diaSel === 'todos' ? '#ffffff' : textMain,
                  whiteSpace: 'nowrap',
                  transition: 'all 0.15s ease',
                }}
              >
                Todos os Dias
              </button>
              {diasDisponiveis.map(d => {
                const count = contagemAulasPorDia[d] || 0
                const isSelected = diaSel === d
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDiaSel(d)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 20,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: `1px solid ${isSelected ? '#2563eb' : borderCol}`,
                      background: isSelected ? '#2563eb' : bgInner,
                      color: isSelected ? '#ffffff' : textMain,
                      whiteSpace: 'nowrap',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <span>{DIAS_SEMANA_LABELS[d].completo}</span>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '1px 5px',
                        borderRadius: 10,
                        background: isSelected ? 'rgba(255,255,255,0.25)' : dark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
                        color: isSelected ? '#ffffff' : textMuted,
                      }}
                    >
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Alternador de Modo de Visualização (Grade vs Agenda) */}
            {tipo === 'professores' && (
              <div style={{ display: 'inline-flex', background: bgInner, padding: 3, borderRadius: 10, border: `1px solid ${borderCol}` }}>
                <button
                  type="button"
                  onClick={() => setViewMode('grade')}
                  title="Visualização em Grade Semanal"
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
                    background: viewMode === 'grade' ? bgCard : 'transparent',
                    color: viewMode === 'grade' ? (dark ? '#60a5fa' : '#2563eb') : textMuted,
                    boxShadow: viewMode === 'grade' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  <LayoutGrid size={13} /> Grade
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('lista')}
                  title="Visualização em Agenda / Lista por Dia"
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
                    background: viewMode === 'lista' ? bgCard : 'transparent',
                    color: viewMode === 'lista' ? (dark ? '#60a5fa' : '#2563eb') : textMuted,
                    boxShadow: viewMode === 'lista' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  <List size={13} /> Agenda
                </button>
              </div>
            )}
          </div>

          {/* Linha 2: Campos de Busca e Filtros Dropdown (Lado a Lado) */}
          <div className="pub-filter-bar" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            {/* Campo de Busca com Botão de Limpar */}
            <div className="pub-filter-search" style={{ position: 'relative', flex: '2 1 220px', minWidth: 180 }}>
              <Search size={14} style={{ position: 'absolute', left: 12, top: 12, color: textMuted }} />
              <input
                value={busca}
                onChange={e => setBusca(e.target.value)}
                placeholder={tipo === 'turmas' ? 'Buscar turma, disciplina ou professor...' : 'Buscar professor ou disciplina...'}
                style={{
                  width: '100%',
                  padding: '9px 34px 9px 34px',
                  borderRadius: 10,
                  background: bgInner,
                  border: `1px solid ${borderCol}`,
                  color: textMain,
                  fontSize: 13,
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {busca && (
                <button
                  type="button"
                  onClick={() => setBusca('')}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: 10,
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    color: textMuted,
                    padding: 0,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Filtro de Sede */}
            {data.sedes.length > 1 && (
              <select
                className="pub-filter-select"
                value={sedeId}
                onChange={e => setSedeId(e.target.value)}
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: bgInner,
                  border: `1px solid ${borderCol}`,
                  color: textMain,
                  fontSize: 13,
                  cursor: 'pointer',
                  outline: 'none',
                  flex: '1 1 140px',
                  minWidth: 130,
                }}
              >
                <option value="todas">Todas as Sedes</option>
                {data.sedes.map(s => (
                  <option key={s.id} value={s.id}>{s.nome}</option>
                ))}
              </select>
            )}

            {/* Filtro de Turno (Turmas) */}
            {tipo === 'turmas' && turnosDisponiveis.length > 0 && (
              <select
                className="pub-filter-select"
                value={turnoSel}
                onChange={e => setTurnoSel(e.target.value)}
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: bgInner,
                  border: `1px solid ${borderCol}`,
                  color: textMain,
                  fontSize: 13,
                  cursor: 'pointer',
                  outline: 'none',
                  flex: '1 1 140px',
                  minWidth: 130,
                }}
              >
                <option value="todos">Todos os Turnos</option>
                {turnosDisponiveis.map(t => (
                  <option key={t} value={t}>Turno {t}</option>
                ))}
              </select>
            )}

            {/* Filtro de Segmento (Turmas) */}
            {tipo === 'turmas' && segmentosDisponiveis.length > 0 && (
              <select
                className="pub-filter-select"
                value={segmentoSel}
                onChange={e => setSegmentoSel(e.target.value)}
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: bgInner,
                  border: `1px solid ${borderCol}`,
                  color: textMain,
                  fontSize: 13,
                  cursor: 'pointer',
                  outline: 'none',
                  flex: '1 1 150px',
                  minWidth: 140,
                }}
              >
                <option value="todos">Todos os Segmentos</option>
                {segmentosDisponiveis.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            )}

            {/* Seletor Específico de Turma ou Professor */}
            <select
              className="pub-filter-select"
              value={selId}
              onChange={e => setSelId(e.target.value)}
              style={{
                padding: '9px 12px',
                borderRadius: 10,
                background: bgInner,
                border: `1px solid ${borderCol}`,
                color: textMain,
                fontSize: 13,
                cursor: 'pointer',
                outline: 'none',
                flex: '1.2 1 170px',
                minWidth: 160,
              }}
            >
              <option value="">{tipo === 'turmas' ? 'Todas as Turmas' : 'Todos os Professores'}</option>
              {tipo === 'turmas'
                ? data.turmas.map(t => (
                    <option key={t.id} value={t.id}>{t.nome} ({t.unidadeNome})</option>
                  ))
                : data.professores.map(p => (
                    <option key={p.id} value={p.id}>{p.nome}</option>
                  ))}
            </select>

            {/* Opção para ocultar professores sem aula no dia selecionado */}
            {tipo === 'professores' && diaSel !== 'todos' && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: textMuted, cursor: 'pointer', userSelect: 'none' }}>
                <input
                  type="checkbox"
                  checked={ocultarSemAulas}
                  onChange={e => setOcultarSemAulas(e.target.checked)}
                  style={{ cursor: 'pointer' }}
                />
                Apenas com aula neste dia
              </label>
            )}

            {/* Botão de Limpar Filtros */}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                style={{
                  padding: '8px 12px',
                  borderRadius: 10,
                  border: `1px solid ${borderCol}`,
                  background: bgInner,
                  color: dark ? '#f87171' : '#dc2626',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <X size={13} /> Limpar Filtros
              </button>
            )}
          </div>

          {/* Feedback de contagem de resultados */}
          <div style={{ fontSize: 11, color: textMuted, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 4, borderTop: `1px dashed ${borderSubtle}` }}>
            <span>
              {tipo === 'turmas'
                ? `Exibindo ${turmasFiltradas.length} de ${data.turmas.length} turmas`
                : `Exibindo ${profsFiltrados.length} de ${data.professores.length} professores com grade ativa`}
            </span>
            {diaSel !== 'todos' && (
              <span style={{ fontWeight: 700, color: dark ? '#60a5fa' : '#2563eb' }}>
                Filtro ativo: {DIAS_SEMANA_LABELS[diaSel].completo}
              </span>
            )}
          </div>
        </div>

        {/* ========================================================= */}
        {/* CONTEÚDO: TURMAS                                          */}
        {/* ========================================================= */}
        {tipo === 'turmas' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {turmasFiltradas.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', background: bgCard, borderRadius: 16, border: `1px solid ${borderCol}`, color: textMuted }}>
                <Filter size={32} style={{ margin: '0 auto 12px', opacity: 0.5 }} />
                <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 6px', color: textMain }}>Nenhuma turma encontrada</h3>
                <p style={{ fontSize: 13, margin: 0 }}>Tente ajustar os filtros ou a busca textual.</p>
              </div>
            ) : (
              turmasFiltradas.map(turma => {
                const aulasTurma = data.aulas.filter(a => a.turmaId === turma.id)
                const diasExibidos = diaSel === 'todos' ? turma.diasAtivos : turma.diasAtivos.filter(d => d === diaSel)

                return (
                  <div
                    key={turma.id}
                    className="pub-card"
                    style={{
                      padding: 20,
                      borderRadius: 18,
                      background: bgCard,
                      border: `1px solid ${borderCol}`,
                      boxShadow: dark ? 'none' : '0 2px 10px rgba(15,23,42,0.03)',
                    }}
                  >
                    {/* Header da Turma */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 10,
                            background: dark ? 'rgba(37,99,235,0.2)' : 'rgba(37,99,235,0.1)',
                            color: dark ? '#60a5fa' : '#2563eb',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <GraduationCap size={20} />
                        </div>
                        <div>
                          <h2 style={{ fontSize: 18, fontWeight: 800, margin: 0, letterSpacing: '-0.01em' }}>{turma.nome}</h2>
                          <div style={{ fontSize: 12, color: textMuted, marginTop: 2, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <span>{turma.unidadeNome}</span>
                            <span>•</span>
                            <span>Turno {turma.turno}</span>
                            {turma.segmento && (
                              <>
                                <span>•</span>
                                <span>{turma.segmento}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: textMuted,
                          background: bgInner,
                          padding: '4px 10px',
                          borderRadius: 20,
                          border: `1px solid ${borderCol}`,
                        }}
                      >
                        {aulasTurma.length} aulas na semana
                      </span>
                    </div>

                    {/* Tabela do Horário da Turma com Scroll Horizontal e Coluna Fixa */}
                    <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }} className="pub-day-scroll">
                      <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, minWidth: 640 }}>
                        <thead>
                          <tr>
                            <th
                              style={{
                                padding: '10px 12px',
                                textAlign: 'left',
                                fontSize: 11,
                                fontWeight: 800,
                                color: textMuted,
                                textTransform: 'uppercase',
                                borderBottom: `2px solid ${borderCol}`,
                                background: bgCard,
                                position: 'sticky',
                                left: 0,
                                zIndex: 2,
                                minWidth: 100,
                              }}
                            >
                              Horário
                            </th>
                            {diasExibidos.map(d => (
                              <th
                                key={d}
                                style={{
                                  padding: '10px 12px',
                                  textAlign: 'center',
                                  fontSize: 12,
                                  fontWeight: 800,
                                  color: diaSel === d ? (dark ? '#60a5fa' : '#2563eb') : textMain,
                                  borderBottom: `2px solid ${diaSel === d ? (dark ? '#60a5fa' : '#2563eb') : borderCol}`,
                                  background: diaSel === d ? (dark ? 'rgba(37,99,235,0.08)' : 'rgba(37,99,235,0.04)') : bgCard,
                                  minWidth: 140,
                                }}
                              >
                                {DIAS_SEMANA_LABELS[d].completo}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {turma.faixas.map(fx => {
                            if (fx.tipo === 'intervalo') {
                              return (
                                <tr key={fx.id} style={{ background: dark ? 'rgba(245,158,11,0.08)' : '#fffbeb' }}>
                                  <td
                                    style={{
                                      padding: '8px 12px',
                                      fontSize: 11,
                                      color: dark ? '#fbbf24' : '#b45309',
                                      fontWeight: 800,
                                      position: 'sticky',
                                      left: 0,
                                      background: dark ? '#1a202c' : '#fffbeb',
                                      borderBottom: `1px solid ${dark ? 'rgba(245,158,11,0.2)' : '#fef3c7'}`,
                                    }}
                                  >
                                    {formatTime(fx.inicio, fx.fim)}
                                  </td>
                                  <td
                                    colSpan={diasExibidos.length}
                                    style={{
                                      textAlign: 'center',
                                      fontSize: 11,
                                      fontWeight: 800,
                                      letterSpacing: '0.25em',
                                      color: dark ? '#fbbf24' : '#b45309',
                                      padding: '8px 12px',
                                      borderBottom: `1px solid ${dark ? 'rgba(245,158,11,0.2)' : '#fef3c7'}`,
                                    }}
                                  >
                                    ☕ {fx.label?.toUpperCase() || 'INTERVALO'}
                                  </td>
                                </tr>
                              )
                            }
                            return (
                              <tr key={fx.id} style={{ borderBottom: `1px solid ${borderCol}` }}>
                                <td
                                  style={{
                                    padding: '10px 12px',
                                    fontSize: 12,
                                    fontWeight: 700,
                                    position: 'sticky',
                                    left: 0,
                                    background: bgCard,
                                    zIndex: 1,
                                    borderBottom: `1px solid ${borderCol}`,
                                  }}
                                >
                                  <div style={{ color: textMain, fontWeight: 800 }}>{fx.label || `${fx.ordem}ª Aula`}</div>
                                  <div style={{ fontSize: 11, color: textMuted, marginTop: 1 }}>{formatTime(fx.inicio, fx.fim)}</div>
                                </td>
                                {diasExibidos.map(d => {
                                  const a = aulasTurma.find(item => item.dia === d && item.faixaId === fx.id)
                                  return (
                                    <td
                                      key={d}
                                      style={{
                                        padding: 6,
                                        verticalAlign: 'top',
                                        borderBottom: `1px solid ${borderCol}`,
                                        background: diaSel === d ? (dark ? 'rgba(37,99,235,0.04)' : 'rgba(37,99,235,0.02)') : 'transparent',
                                      }}
                                    >
                                      {a ? (
                                        <div
                                          className="pub-lesson-card"
                                          style={{
                                            padding: '8px 10px',
                                            borderRadius: 10,
                                            background: dark ? 'rgba(255,255,255,0.03)' : '#ffffff',
                                            border: `1px solid ${borderCol}`,
                                            borderLeft: `4px solid ${a.cor}`,
                                            boxShadow: dark ? 'none' : '0 1px 3px rgba(0,0,0,0.03)',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: 3,
                                          }}
                                        >
                                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                                            <span
                                              style={{
                                                fontSize: 10,
                                                fontWeight: 800,
                                                color: a.cor,
                                                background: `${a.cor}18`,
                                                padding: '2px 6px',
                                                borderRadius: 5,
                                                letterSpacing: '0.02em',
                                              }}
                                            >
                                              {a.disciplinaSigla || a.disciplinaNome.slice(0, 4).toUpperCase()}
                                            </span>
                                            <span style={{ fontSize: 10, color: textMuted, fontWeight: 600 }}>
                                              {formatTime(a.inicio, a.fim)}
                                            </span>
                                          </div>
                                          <div
                                            style={{
                                              fontSize: 12,
                                              fontWeight: 800,
                                              color: textMain,
                                              lineHeight: 1.25,
                                              marginTop: 1,
                                            }}
                                            title={a.disciplinaNome}
                                          >
                                            {a.disciplinaNome}
                                          </div>
                                          <div style={{ fontSize: 11, color: textMuted, marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                                            <span>{a.professoresNomes.join(' + ')}</span>
                                          </div>
                                          {a.ambienteNome && (
                                            <div style={{ fontSize: 10, color: textMuted, marginTop: 1, display: 'flex', alignItems: 'center', gap: 3 }}>
                                              <MapPin size={10} />
                                              <span>{a.ambienteNome}</span>
                                            </div>
                                          )}
                                        </div>
                                      ) : (
                                        <div style={{ minHeight: 46, display: 'flex', alignItems: 'center', justifyContent: 'center', color: textMuted, fontSize: 12, opacity: 0.4 }}>
                                          —
                                        </div>
                                      )}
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
                )
              })
            )}
          </div>
        )}

        {/* ========================================================= */}
        {/* CONTEÚDO: PROFESSORES                                     */}
        {/* ========================================================= */}
        {tipo === 'professores' && (
          <div
            className="pub-grid-profs"
            style={{
              display: 'grid',
              gridTemplateColumns: viewMode === 'lista' ? '1fr' : 'repeat(auto-fit, minmax(580px, 1fr))',
              gap: 16,
            }}
          >
            {profsFiltrados.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', background: bgCard, borderRadius: 16, border: `1px solid ${borderCol}`, color: textMuted, gridColumn: '1 / -1' }}>
                <Filter size={32} style={{ margin: '0 auto 12px', opacity: 0.5 }} />
                <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 6px', color: textMain }}>Nenhum professor encontrado</h3>
                <p style={{ fontSize: 13, margin: 0 }}>Tente ajustar a busca ou os filtros de dia e sede.</p>
              </div>
            ) : (
              profsFiltrados.map(prof => {
                const profAulas = data.aulas.filter(a => a.professoresIds.includes(prof.id))
                if (profAulas.length === 0) return null

                // Dias ativos do professor
                const diasComAula = Array.from(new Set(profAulas.map(a => a.dia))).sort((a, b) => a - b)
                const initials = getInitials(prof.nome)
                const avatarCor = prof.cor || '#3b82f6'

                // Dias a exibir: se filtro ativo, apenas o dia; senão todos ou dias ativos
                const diasColunas = diaSel === 'todos' ? diasDisponiveis : diasDisponiveis.filter(d => d === diaSel)

                return (
                  <div
                    key={prof.id}
                    className="pub-card"
                    style={{
                      padding: 18,
                      borderRadius: 18,
                      background: bgCard,
                      border: `1px solid ${borderCol}`,
                      boxShadow: dark ? 'none' : '0 2px 10px rgba(15,23,42,0.03)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 14,
                    }}
                  >
                    {/* Header do Card do Professor */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <div
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: '50%',
                            background: `${avatarCor}18`,
                            color: avatarCor,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 800,
                            fontSize: 13,
                            border: `2px solid ${avatarCor}35`,
                            flexShrink: 0,
                          }}
                        >
                          {initials}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <h2
                            style={{
                              fontSize: 16,
                              fontWeight: 800,
                              margin: 0,
                              color: textMain,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                            title={prof.nome}
                          >
                            {prof.nome}
                          </h2>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                            {prof.apelido && (
                              <span style={{ fontSize: 11, color: textMuted }}>
                                ({prof.apelido})
                              </span>
                            )}
                            <div style={{ display: 'flex', gap: 4 }}>
                              {diasComAula.map(d => (
                                <span
                                  key={d}
                                  style={{
                                    fontSize: 9,
                                    fontWeight: 800,
                                    padding: '1px 5px',
                                    borderRadius: 4,
                                    background: diaSel === d ? (dark ? '#2563eb' : '#dbeafe') : bgInner,
                                    color: diaSel === d ? (dark ? '#ffffff' : '#1e40af') : textMuted,
                                    border: `1px solid ${borderCol}`,
                                  }}
                                >
                                  {DIAS_SEMANA_LABELS[d].curto}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>

                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: textMuted,
                          background: bgInner,
                          padding: '4px 10px',
                          borderRadius: 20,
                          border: `1px solid ${borderCol}`,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          flexShrink: 0,
                        }}
                      >
                        <Clock size={11} />
                        {profAulas.length} aula(s)/sem
                      </span>
                    </div>

                    {/* Modo 1: Grade Semanal com Colunas Largas e Scroll Horizontal Suave */}
                    {viewMode === 'grade' && (
                      <div
                        style={{
                          overflowX: 'auto',
                          WebkitOverflowScrolling: 'touch',
                          paddingBottom: 4,
                        }}
                        className="pub-day-scroll"
                      >
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: `repeat(${diasColunas.length}, minmax(136px, 1fr))`,
                            gap: 8,
                            minWidth: diasColunas.length > 2 ? `${diasColunas.length * 140}px` : 'auto',
                          }}
                        >
                          {diasColunas.map(d => {
                            const list = profAulas.filter(a => a.dia === d).sort((a, b) => a.inicio.localeCompare(b.inicio))
                            const isDiaFiltrado = diaSel === d

                            return (
                              <div
                                key={d}
                                style={{
                                  padding: '8px 7px',
                                  borderRadius: 12,
                                  background: isDiaFiltrado ? (dark ? 'rgba(37,99,235,0.08)' : 'rgba(37,99,235,0.04)') : bgInner,
                                  border: `1px solid ${isDiaFiltrado ? (dark ? '#2563eb' : '#93c5fd') : borderCol}`,
                                  minHeight: 110,
                                  display: 'flex',
                                  flexDirection: 'column',
                                }}
                              >
                                {/* Header do Dia na Grade */}
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    marginBottom: 6,
                                    paddingBottom: 4,
                                    borderBottom: `1px solid ${borderCol}`,
                                  }}
                                >
                                  <span style={{ fontSize: 11, fontWeight: 800, color: isDiaFiltrado ? (dark ? '#60a5fa' : '#2563eb') : textMuted }}>
                                    {DIAS_SEMANA_LABELS[d].curto}
                                  </span>
                                  {list.length > 0 && (
                                    <span
                                      style={{
                                        fontSize: 9,
                                        fontWeight: 800,
                                        padding: '1px 5px',
                                        borderRadius: 8,
                                        background: isDiaFiltrado ? (dark ? '#2563eb' : '#dbeafe') : (dark ? 'rgba(255,255,255,0.1)' : '#e2e8f0'),
                                        color: isDiaFiltrado ? (dark ? '#ffffff' : '#1e40af') : textMuted,
                                      }}
                                    >
                                      {list.length}
                                    </span>
                                  )}
                                </div>

                                {/* Lista de Aulas no Dia */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                                  {list.length === 0 ? (
                                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: textMuted, fontSize: 11, fontStyle: 'italic', opacity: 0.5 }}>
                                      Livre
                                    </div>
                                  ) : (
                                    list.map(a => {
                                      const tNome = turmaMap.get(a.turmaId)?.nome || a.turmaId
                                      return (
                                        <div
                                          key={a.id}
                                          className="pub-lesson-card"
                                          style={{
                                            padding: '7px 8px',
                                            borderRadius: 9,
                                            background: dark ? 'rgba(255,255,255,0.04)' : '#ffffff',
                                            border: `1px solid ${borderCol}`,
                                            borderLeft: `3.5px solid ${a.cor}`,
                                            boxShadow: dark ? 'none' : '0 1px 3px rgba(0,0,0,0.03)',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: 3,
                                          }}
                                        >
                                          {/* Topo do card: Sigla da disciplina + Horário */}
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
                                            <span style={{ fontSize: 10, fontWeight: 700, color: textMuted, display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                                              <Clock size={9} />
                                              {formatTime(a.inicio, a.fim)}
                                            </span>
                                          </div>

                                          {/* Nome da Disciplina */}
                                          <div
                                            style={{
                                              fontSize: 11,
                                              fontWeight: 700,
                                              color: textMain,
                                              lineHeight: 1.2,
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
                                              color: dark ? '#cbd5e1' : '#475569',
                                              lineHeight: 1.2,
                                              display: 'flex',
                                              alignItems: 'center',
                                              gap: 3,
                                            }}
                                          >
                                            <GraduationCap size={10} style={{ flexShrink: 0 }} />
                                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={tNome}>
                                              {tNome}
                                            </span>
                                          </div>

                                          {/* Sede ou Sala */}
                                          {(a.ambienteNome || a.unidadeNome) && (
                                            <div
                                              style={{
                                                fontSize: 9,
                                                color: textMuted,
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: 3,
                                                marginTop: 1,
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap',
                                              }}
                                              title={`${a.ambienteNome || ''} ${a.unidadeNome ? `(${a.unidadeNome})` : ''}`}
                                            >
                                              <MapPin size={9} style={{ flexShrink: 0 }} />
                                              <span>{a.ambienteNome ? `${a.ambienteNome}` : a.unidadeNome}</span>
                                            </div>
                                          )}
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
                    )}

                    {/* Modo 2: Agenda por Dia (Otimizado para Leitura Mobile e Sequencial) */}
                    {viewMode === 'lista' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {diasColunas
                          .filter(d => profAulas.some(a => a.dia === d))
                          .map(d => {
                            const list = profAulas.filter(a => a.dia === d).sort((a, b) => a.inicio.localeCompare(b.inicio))
                            return (
                              <div
                                key={d}
                                style={{
                                  padding: 12,
                                  borderRadius: 12,
                                  background: bgInner,
                                  border: `1px solid ${borderCol}`,
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 8,
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <span style={{ fontSize: 13, fontWeight: 800, color: dark ? '#60a5fa' : '#2563eb', display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <Calendar size={13} />
                                    {DIAS_SEMANA_LABELS[d].completo}
                                  </span>
                                  <span style={{ fontSize: 11, fontWeight: 700, color: textMuted }}>
                                    {list.length} aula(s)
                                  </span>
                                </div>

                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 8 }}>
                                  {list.map(a => {
                                    const tNome = turmaMap.get(a.turmaId)?.nome || a.turmaId
                                    return (
                                      <div
                                        key={a.id}
                                        className="pub-lesson-card"
                                        style={{
                                          padding: '10px 12px',
                                          borderRadius: 10,
                                          background: dark ? 'rgba(255,255,255,0.04)' : '#ffffff',
                                          border: `1px solid ${borderCol}`,
                                          borderLeft: `4px solid ${a.cor}`,
                                          boxShadow: dark ? 'none' : '0 1px 3px rgba(0,0,0,0.03)',
                                          display: 'flex',
                                          flexDirection: 'column',
                                          gap: 4,
                                        }}
                                      >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                          <span
                                            style={{
                                              fontSize: 11,
                                              fontWeight: 800,
                                              color: a.cor,
                                              background: `${a.cor}18`,
                                              padding: '2px 7px',
                                              borderRadius: 5,
                                            }}
                                          >
                                            {a.disciplinaSigla}
                                          </span>
                                          <span style={{ fontSize: 11, fontWeight: 700, color: textMuted, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                            <Clock size={11} />
                                            {formatTime(a.inicio, a.fim)}
                                          </span>
                                        </div>

                                        <div style={{ fontSize: 13, fontWeight: 800, color: textMain }}>
                                          {a.disciplinaNome}
                                        </div>

                                        <div style={{ fontSize: 12, fontWeight: 600, color: dark ? '#cbd5e1' : '#475569', display: 'flex', alignItems: 'center', gap: 4 }}>
                                          <GraduationCap size={12} />
                                          <span>{tNome}</span>
                                        </div>

                                        {(a.ambienteNome || a.unidadeNome) && (
                                          <div style={{ fontSize: 10, color: textMuted, display: 'flex', alignItems: 'center', gap: 4, marginTop: 2, paddingTop: 4, borderTop: `1px dashed ${borderCol}` }}>
                                            <MapPin size={10} />
                                            <span>{a.unidadeNome}{a.ambienteNome ? ` • ${a.ambienteNome}` : ''}</span>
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
              })
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default function HorarioPublicoPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', background: '#f8fafc' }} />}>
      <HorarioPublicoContent />
    </Suspense>
  )
}

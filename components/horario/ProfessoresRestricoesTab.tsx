'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  Plus,
  Search,
  Star,
  Trash2,
  UserCheck,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  DiaSemanaId,
  DIAS_SEMANA_LABELS,
  HorarioProjeto,
  ProfessorHorarioConfig,
  StatusDisponibilidade,
} from '@/lib/horario/types'
import { pickColor } from '@/lib/horario/presets'

interface Props {
  projeto: HorarioProjeto
  onChange: (next: HorarioProjeto) => void
}

const NEXT_STATUS: Record<StatusDisponibilidade, StatusDisponibilidade> = {
  disponivel: 'preferencial',
  preferencial: 'indisponivel',
  indisponivel: 'disponivel',
}

type ProfFiltroModo = 'todos' | 'alocados' | 'restricoes' | 'excesso'

export function ProfessoresRestricoesTab({ projeto, onChange }: Props) {
  const [busca, setBusca] = useState('')
  const [filtroModo, setFiltroModo] = useState<ProfFiltroModo>('todos')
  const [profSelId, setProfSelId] = useState<string>(projeto.professores[0]?.id || '')
  const [novoNome, setNovoNome] = useState('')
  const [pincel, setPincel] = useState<StatusDisponibilidade | 'ciclo'>('ciclo')
  const [modeloGradeId, setModeloGradeId] = useState<string>(projeto.modelosHorario[0]?.id || '')
  const [copyFromId, setCopyFromId] = useState('')
  const [paintingStatus, setPaintingStatus] = useState<StatusDisponibilidade | null>(null)

  useEffect(() => {
    if (!projeto.professores.some(p => p.id === profSelId)) {
      setProfSelId(projeto.professores[0]?.id || '')
    }
  }, [projeto.professores, profSelId])

  useEffect(() => {
    if (!projeto.modelosHorario.some(m => m.id === modeloGradeId)) {
      setModeloGradeId(projeto.modelosHorario[0]?.id || '')
    }
  }, [projeto.modelosHorario, modeloGradeId])

  useEffect(() => {
    if (!paintingStatus) return
    const stop = () => setPaintingStatus(null)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    return () => {
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
    }
  }, [paintingStatus])

  const cargasPorProf = useMemo(() => {
    const map = new Map<string, number>()
    const activeTurmaIds = new Set(projeto.turmas.filter(t => t.ativa).map(t => t.id))
    for (const al of projeto.alocacoes) {
      if (!activeTurmaIds.has(al.turmaId)) continue
      for (const pid of al.professoresIds) {
        map.set(pid, (map.get(pid) || 0) + (al.aulasSemana || 0))
      }
    }
    return map
  }, [projeto.alocacoes, projeto.turmas])

  const profsFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return projeto.professores.filter(p => {
      if (q && !p.nome.toLowerCase().includes(q) && !(p.apelido || '').toLowerCase().includes(q)) return false
      const carga = cargasPorProf.get(p.id) || 0
      const vals = Object.values(p.disponibilidade || {})
      const temRestricao = vals.some(v => v === 'indisponivel' || v === 'preferencial')
      if (filtroModo === 'alocados' && carga === 0) return false
      if (filtroModo === 'restricoes' && !temRestricao) return false
      if (filtroModo === 'excesso' && !(p.maxAulasSemana > 0 && carga > p.maxAulasSemana)) return false
      return true
    })
  }, [projeto.professores, busca, filtroModo, cargasPorProf])

  const profSel = projeto.professores.find(p => p.id === profSelId) || projeto.professores[0]
  const modeloAtivo = projeto.modelosHorario.find(m => m.id === modeloGradeId) || projeto.modelosHorario[0]

  const updateProf = (id: string, patch: Partial<ProfessorHorarioConfig>) => {
    onChange({
      ...projeto,
      professores: projeto.professores.map(p => (p.id === id ? { ...p, ...patch } : p)),
    })
  }

  const addProfessor = () => {
    if (!novoNome.trim()) return
    const id = `PR-${Date.now().toString(36).toUpperCase()}`
    const novo: ProfessorHorarioConfig = {
      id,
      nome: novoNome.trim(),
      apelido: novoNome.trim().split(' ').slice(0, 2).join(' '),
      cor: pickColor(novoNome),
      sedePrincipalId: projeto.sedes[0]?.id,
      sedesPermitidas: [],
      maxAulasPorDia: 6,
      maxAulasSemana: 30,
      maxJanelasDia: 1,
      maxDiasSemana: 5,
      tempoDeslocamentoMin: projeto.parametros.tempoDeslocamentoPadraoMin || 30,
      evitarTrocaSedeMesmoTurno: true,
      disponibilidade: {},
    }
    onChange({ ...projeto, professores: [...projeto.professores, novo] })
    setProfSelId(id)
    setNovoNome('')
  }

  const applySlotStatus = (prof: ProfessorHorarioConfig, dia: DiaSemanaId, inicio: string, fim: string, status: StatusDisponibilidade) => {
    const key = `${dia}_${inicio}-${fim}`
    const nextDisp = { ...prof.disponibilidade }
    delete nextDisp[`${dia}_${inicio}`]
    if (status === 'disponivel') {
      delete nextDisp[key]
    } else {
      nextDisp[key] = status
    }
    updateProf(prof.id, { disponibilidade: nextDisp })
  }

  const handleSlotPointerDown = (prof: ProfessorHorarioConfig, dia: DiaSemanaId, inicio: string, fim: string) => {
    const key = `${dia}_${inicio}-${fim}`
    const current = prof.disponibilidade[key] || prof.disponibilidade[`${dia}_${inicio}`] || 'disponivel'
    const nextVal = pincel === 'ciclo' ? NEXT_STATUS[current] : pincel
    setPaintingStatus(nextVal)
    applySlotStatus(prof, dia, inicio, fim, nextVal)
  }

  const handleSlotPointerEnter = (prof: ProfessorHorarioConfig, dia: DiaSemanaId, inicio: string, fim: string) => {
    if (!paintingStatus) return
    applySlotStatus(prof, dia, inicio, fim, paintingStatus)
  }

  const marcarDiaInteiro = (prof: ProfessorHorarioConfig, dia: DiaSemanaId, status: StatusDisponibilidade) => {
    if (!modeloAtivo) return
    const nextDisp = { ...prof.disponibilidade }
    for (const f of modeloAtivo.faixas) {
      if (f.tipo !== 'aula') continue
      const key = `${dia}_${f.inicio}-${f.fim}`
      delete nextDisp[`${dia}_${f.inicio}`]
      if (status === 'disponivel') delete nextDisp[key]
      else nextDisp[key] = status
    }
    updateProf(prof.id, { disponibilidade: nextDisp })
  }

  const marcarModeloInteiro = (prof: ProfessorHorarioConfig, status: StatusDisponibilidade) => {
    if (!modeloAtivo) return
    const nextDisp = { ...prof.disponibilidade }
    for (const dia of modeloAtivo.diasAtivos) {
      for (const f of modeloAtivo.faixas) {
        if (f.tipo !== 'aula') continue
        const key = `${dia}_${f.inicio}-${f.fim}`
        delete nextDisp[`${dia}_${f.inicio}`]
        if (status === 'disponivel') delete nextDisp[key]
        else nextDisp[key] = status
      }
    }
    updateProf(prof.id, { disponibilidade: nextDisp })
  }

  const copiarDisponibilidadeDe = (sourceId: string) => {
    if (!profSel || !sourceId) return
    const src = projeto.professores.find(p => p.id === sourceId)
    if (!src) return
    updateProf(profSel.id, {
      disponibilidade: { ...(src.disponibilidade || {}) },
    })
    setCopyFromId('')
    toast.success(`Disponibilidade copiada de ${src.nome}!`)
  }

  const toggleSedePermitida = (prof: ProfessorHorarioConfig, sedeId: string) => {
    const cur = prof.sedesPermitidas || []
    if (cur.length === 0) {
      const next = projeto.sedes.map(s => s.id).filter(id => id !== sedeId)
      updateProf(prof.id, { sedesPermitidas: next })
      return
    }
    const exists = cur.includes(sedeId)
    const next = exists ? cur.filter(id => id !== sedeId) : [...cur, sedeId]
    updateProf(prof.id, { sedesPermitidas: next.length === projeto.sedes.length ? [] : next })
  }

  return (
    <div className="horario-prof-layout">
      {/* Lista de Professores */}
      <div className="card" style={{ padding: 16, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <UserCheck size={16} style={{ color: 'var(--h-accent-blue)' }} />
            Docentes ({projeto.professores.length})
          </span>
          <span style={{ fontSize: 11, color: 'hsl(var(--text-muted))', fontWeight: 600 }}>
            {profsFiltrados.length} exibidos
          </span>
        </div>

        <div style={{ position: 'relative', marginBottom: 8 }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'hsl(var(--text-muted))' }} />
          <input
            className="form-input"
            style={{ paddingLeft: 32, fontSize: 12 }}
            placeholder="Buscar nome ou apelido..."
            value={busca}
            onChange={e => setBusca(e.target.value)}
          />
        </div>

        {/* Filtros rápidos */}
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 10 }}>
          {[
            { id: 'todos', label: 'Todos' },
            { id: 'alocados', label: 'Com aulas' },
            { id: 'restricoes', label: 'Com bloq./pref.' },
            { id: 'excesso', label: 'Excesso' },
          ].map(opt => {
            const on = filtroModo === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFiltroModo(opt.id as ProfFiltroModo)}
                style={{
                  padding: '4px 8px',
                  borderRadius: 7,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: on ? '1px solid var(--h-accent-blue-border)' : '1px solid hsl(var(--border-subtle))',
                  background: on ? 'var(--h-accent-blue-soft)' : 'transparent',
                  color: on ? 'var(--h-accent-blue)' : 'hsl(var(--text-muted))',
                }}
              >
                {opt.label}
              </button>
            )
          })}
        </div>

        <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
          <input
            className="form-input"
            style={{ fontSize: 12 }}
            placeholder="Novo docente..."
            value={novoNome}
            onChange={e => setNovoNome(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && addProfessor()}
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={addProfessor} aria-label="Adicionar docente">
            <Plus size={14} />
          </button>
        </div>

        <div style={{ display: 'grid', gridAutoRows: 'max-content', gap: 8, maxHeight: 520, overflowY: 'auto', paddingRight: 4 }}>
          {profsFiltrados.map(p => {
            const active = p.id === profSel?.id
            const carga = cargasPorProf.get(p.id) || 0
            const over = p.maxAulasSemana > 0 && carga > p.maxAulasSemana
            const restricoes = Object.values(p.disponibilidade || {}).filter(v => v === 'indisponivel').length
            const prefs = Object.values(p.disponibilidade || {}).filter(v => v === 'preferencial').length
            return (
              <button
                key={p.id}
                type="button"
                className="no-click-anim"
                data-no-ripple="true"
                onClick={() => setProfSelId(p.id)}
                style={{
                  width: '100%',
                  flexShrink: 0,
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  background: active ? 'var(--h-accent-blue-soft)' : 'hsl(var(--bg-elevated))',
                  border: active ? '1.5px solid var(--h-accent-blue-border)' : '1px solid hsl(var(--border-subtle))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  color: 'inherit',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: p.cor, flexShrink: 0 }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {p.nome}
                    </div>
                    <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ color: over ? 'var(--h-accent-red)' : undefined, fontWeight: over ? 800 : 600 }}>
                        {carga}/{p.maxAulasSemana}h
                      </span>
                      {restricoes > 0 && <span style={{ color: 'var(--h-accent-red)', fontWeight: 700 }}>• {restricoes} bloq.</span>}
                      {prefs > 0 && <span style={{ color: 'var(--h-accent-amber)', fontWeight: 700 }}>• {prefs} pref.</span>}
                    </div>
                  </div>
                </div>
              </button>
            )
          })}
          {profsFiltrados.length === 0 && (
            <div style={{ padding: 20, textAlign: 'center', fontSize: 12, color: 'hsl(var(--text-muted))' }}>
              Nenhum professor corresponde ao filtro.
            </div>
          )}
        </div>
      </div>

      {/* Painel do Professor Selecionado */}
      {profSel ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          {/* Regras & Limites do Professor */}
          <div className="card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 12,
                    background: `${profSel.cor}22`,
                    border: `1.5px solid ${profSel.cor}66`,
                    color: profSel.cor,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: 15,
                  }}
                >
                  {profSel.nome.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>{profSel.nome}</h3>
                  <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                    Carga atribuída na matriz: <strong>{cargasPorProf.get(profSel.id) || 0}</strong> de {profSel.maxAulasSemana} aula(s)/sem
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  const rem = projeto.professores.filter(p => p.id !== profSel.id)
                  onChange({
                    ...projeto,
                    professores: rem,
                    alocacoes: projeto.alocacoes.map(a => ({
                      ...a,
                      professoresIds: a.professoresIds.filter(id => id !== profSel.id),
                    })),
                  })
                  setProfSelId(rem[0]?.id || '')
                }}
              >
                <Trash2 size={13} /> Remover Docente
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 12 }}>
              <div>
                <label className="form-label">Nome Curto (Grade)</label>
                <input
                  className="form-input"
                  value={profSel.apelido || ''}
                  placeholder={profSel.nome.split(' ')[0]}
                  onChange={e => updateProf(profSel.id, { apelido: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label">Máx. Aulas / Dia</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  className="form-input"
                  value={profSel.maxAulasPorDia}
                  onChange={e => updateProf(profSel.id, { maxAulasPorDia: Math.max(1, parseInt(e.target.value || '1', 10)) })}
                />
              </div>
              <div>
                <label className="form-label">Máx. Aulas / Semana</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  className="form-input"
                  value={profSel.maxAulasSemana}
                  onChange={e => updateProf(profSel.id, { maxAulasSemana: Math.max(1, parseInt(e.target.value || '1', 10)) })}
                />
              </div>
              <div>
                <label className="form-label">Máx. Dias / Semana</label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  className="form-input"
                  value={profSel.maxDiasSemana}
                  onChange={e => updateProf(profSel.id, { maxDiasSemana: Math.max(1, Math.min(6, parseInt(e.target.value || '5', 10))) })}
                />
              </div>
              <div>
                <label className="form-label">Máx. Janelas / Dia</label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  className="form-input"
                  value={profSel.maxJanelasDia}
                  onChange={e => updateProf(profSel.id, { maxJanelasDia: Math.max(0, parseInt(e.target.value || '0', 10)) })}
                />
              </div>
              <div>
                <label className="form-label">Deslocamento (min)</label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  className="form-input"
                  value={profSel.tempoDeslocamentoMin}
                  onChange={e => updateProf(profSel.id, { tempoDeslocamentoMin: Math.max(0, parseInt(e.target.value || '0', 10)) })}
                />
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', paddingTop: 10, borderTop: '1px solid hsl(var(--border-subtle))' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={profSel.evitarTrocaSedeMesmoTurno}
                  onChange={e => updateProf(profSel.id, { evitarTrocaSedeMesmoTurno: e.target.checked })}
                />
                Evitar trocar de sede dentro do mesmo turno
              </label>

              {projeto.sedes.length > 1 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, color: 'var(--h-accent-blue)' }}>
                    <Building2 size={14} /> Sedes Permitidas:
                  </span>
                  {projeto.sedes.map(s => {
                    const allowed = profSel.sedesPermitidas.length === 0 || profSel.sedesPermitidas.includes(s.id)
                    return (
                      <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer' }}>
                        <input type="checkbox" checked={allowed} onChange={() => toggleSedePermitida(profSel, s.id)} />
                        {s.nome}
                      </label>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Grade de Disponibilidade Clicável / Arrastável */}
          <div className="card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <div>
                <h4 style={{ fontSize: 14, fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Clock size={15} style={{ color: 'var(--h-accent-green)' }} />
                  Disponibilidade & Preferências por Horário
                </h4>
                <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '3px 0 0' }}>
                  Clique ou <strong>clique e arraste</strong> para pintar horários rapidamente
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <select
                  className="form-input"
                  style={{ width: 215, fontSize: 12, padding: '6px 10px' }}
                  value={modeloAtivo?.id || ''}
                  onChange={e => setModeloGradeId(e.target.value)}
                >
                  {projeto.modelosHorario.map(m => (
                    <option key={m.id} value={m.id}>{m.nome}</option>
                  ))}
                </select>
                <select
                  className="form-input"
                  style={{ width: 175, fontSize: 12, padding: '6px 10px' }}
                  value={copyFromId}
                  onChange={e => copiarDisponibilidadeDe(e.target.value)}
                >
                  <option value="">Copiar de docente...</option>
                  {projeto.professores
                    .filter(p => p.id !== profSel.id)
                    .map(p => (
                      <option key={p.id} value={p.id}>{p.nome}</option>
                    ))}
                </select>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => marcarModeloInteiro(profSel, 'disponivel')}
                  title="Liberar todos os horários deste turno/modelo"
                >
                  Liberar Turno
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => marcarModeloInteiro(profSel, 'indisponivel')}
                  title="Bloquear todos os horários deste turno/modelo"
                >
                  Bloquear Turno
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => updateProf(profSel.id, { disponibilidade: {} })}
                  title="Remover todas as restrições em todos os turnos"
                >
                  Resetar Tudo
                </button>
              </div>
            </div>

            {/* Pincel de marcação rápida */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
              {[
                { id: 'ciclo', label: 'Alternar (Clique)', color: 'var(--h-accent-blue)', bg: 'var(--h-accent-blue-soft)', border: 'var(--h-accent-blue-border)' },
                { id: 'disponivel', label: 'Pintar Disponível', color: 'var(--h-accent-green)', bg: 'var(--h-accent-green-soft)', border: 'var(--h-accent-green-border)' },
                { id: 'preferencial', label: 'Pintar Preferencial', color: 'var(--h-accent-amber)', bg: 'var(--h-accent-amber-soft)', border: 'var(--h-accent-amber-border)' },
                { id: 'indisponivel', label: 'Pintar Indisponível', color: 'var(--h-accent-red)', bg: 'var(--h-accent-red-soft)', border: 'var(--h-accent-red-border)' },
              ].map(opt => {
                const selected = pincel === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPincel(opt.id as any)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 8,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: selected ? `2px solid ${opt.border}` : '1px solid hsl(var(--border-subtle))',
                      background: selected ? opt.bg : 'hsl(var(--bg-elevated))',
                      color: selected ? opt.color : 'hsl(var(--text-secondary))',
                    }}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>

            {modeloAtivo && (
              <div tabIndex={0} role="region" aria-label="Grade de disponibilidade do professor" className="horario-sticky-table-wrap horario-paint-grid">
                <table>
                  <thead>
                    <tr>
                      <th className="horario-sticky-corner" style={{ width: 130, padding: 10, textAlign: 'left' }}>Horário</th>
                      {modeloAtivo.diasAtivos.map(dia => (
                        <th key={dia} style={{ textAlign: 'center', padding: 8 }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'center' }}>
                            <span style={{ fontWeight: 800, fontSize: 12 }}>{DIAS_SEMANA_LABELS[dia].curto}</span>
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: '2px 6px', fontSize: 10, color: 'var(--h-accent-green)' }}
                                onClick={() => marcarDiaInteiro(profSel, dia, 'disponivel')}
                                title="Liberar dia inteiro"
                              >
                                Livre
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: '2px 6px', fontSize: 10, color: 'var(--h-accent-amber)' }}
                                onClick={() => marcarDiaInteiro(profSel, dia, 'preferencial')}
                                title="Preferir dia inteiro"
                              >
                                Pref.
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: '2px 6px', fontSize: 10, color: 'var(--h-accent-red)' }}
                                onClick={() => marcarDiaInteiro(profSel, dia, 'indisponivel')}
                                title="Bloquear dia inteiro"
                              >
                                Bloq.
                              </button>
                            </div>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {modeloAtivo.faixas
                      .filter(f => f.tipo === 'aula')
                      .map(faixa => (
                        <tr key={faixa.id}>
                          <th className="horario-sticky-col" style={{ fontWeight: 700, fontSize: 12, padding: 8, textAlign: 'left' }}>
                            <div>{faixa.label || `${faixa.ordem}ª Aula`}</div>
                            <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                              {faixa.inicio} – {faixa.fim}
                            </div>
                          </th>
                          {modeloAtivo.diasAtivos.map(dia => {
                            const status: StatusDisponibilidade =
                              profSel.disponibilidade[`${dia}_${faixa.inicio}-${faixa.fim}`] ||
                              profSel.disponibilidade[`${dia}_${faixa.inicio}`] ||
                              'disponivel'

                            const ui =
                              status === 'indisponivel'
                                ? { bg: 'var(--h-accent-red-soft)', border: 'var(--h-accent-red-border)', color: 'var(--h-accent-red)', label: 'Indisponível', icon: <Ban size={13} /> }
                                : status === 'preferencial'
                                ? { bg: 'var(--h-accent-amber-soft)', border: 'var(--h-accent-amber-border)', color: 'var(--h-accent-amber)', label: 'Preferencial', icon: <Star size={13} /> }
                                : { bg: 'var(--h-accent-green-soft)', border: 'var(--h-accent-green-border)', color: 'var(--h-accent-green)', label: 'Disponível', icon: <CheckCircle2 size={13} /> }

                            return (
                              <td key={dia} style={{ padding: 5, textAlign: 'center' }}>
                                <button
                                  type="button"
                                  className="no-click-anim"
                                  data-no-ripple="true"
                                  onPointerDown={() => handleSlotPointerDown(profSel, dia, faixa.inicio, faixa.fim)}
                                  onPointerEnter={() => handleSlotPointerEnter(profSel, dia, faixa.inicio, faixa.fim)}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault()
                                      handleSlotPointerDown(profSel, dia, faixa.inicio, faixa.fim)
                                      setPaintingStatus(null)
                                    }
                                  }}
                                  style={{
                                    width: '100%',
                                    padding: '9px 6px',
                                    borderRadius: 10,
                                    background: ui.bg,
                                    border: `1px solid ${ui.border}`,
                                    color: ui.color,
                                    fontSize: 11,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 5,
                                  }}
                                >
                                  {ui.icon}
                                  <span>{ui.label}</span>
                                </button>
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="card" style={{ padding: 40, textAlign: 'center', color: 'hsl(var(--text-muted))' }}>
          Adicione ao menos um professor para configurar disponibilidades.
        </div>
      )}
    </div>
  )
}

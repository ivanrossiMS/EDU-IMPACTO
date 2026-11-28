'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRightLeft,
  Ban,
  Building2,
  CalendarDays,
  Check,
  Clock,
  Copy,
  Edit2,
  FlaskConical,
  Layers,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  AmbienteRecurso,
  CampusSede,
  DiaSemanaId,
  DIAS_SEMANA_LABELS,
  FaixaHorario,
  HorarioProjeto,
  ModeloHorario,
  TipoAmbiente,
} from '@/lib/horario/types'
import { pickColor } from '@/lib/horario/presets'

interface Props {
  projeto: HorarioProjeto
  onChange: (next: HorarioProjeto) => void
}

const TIPOS_AMBIENTE: Array<{ value: TipoAmbiente; label: string }> = [
  { value: 'sala_comum', label: 'Sala Comum' },
  { value: 'quadra', label: 'Quadra de Esportes' },
  { value: 'laboratorio', label: 'Laboratório' },
  { value: 'informatica', label: 'Informática / Robótica' },
  { value: 'auditorio', label: 'Auditório' },
  { value: 'artes', label: 'Sala de Artes / Música' },
  { value: 'outro', label: 'Outro Ambiente' },
]

export function EstruturaSedesTab({ projeto, onChange }: Props) {
  const [novaSedeNome, setNovaSedeNome] = useState('')
  const [editingSedeId, setEditingSedeId] = useState<string | null>(null)
  const [editingSedeNome, setEditingSedeNome] = useState('')

  const [novoAmbNome, setNovoAmbNome] = useState('')
  const [novoAmbTipo, setNovoAmbTipo] = useState<TipoAmbiente>('quadra')
  const [novoAmbSede, setNovoAmbSede] = useState(projeto.sedes[0]?.id || '')
  const [novoAmbCap, setNovoAmbCap] = useState(1)
  const [ambLockModalId, setAmbLockModalId] = useState<string | null>(null)
  const ambLockDialogRef = useRef<HTMLDialogElement>(null)

  const [modeloSelId, setModeloSelId] = useState<string>(projeto.modelosHorario[0]?.id || '')
  const [novoModeloNome, setNovoModeloNome] = useState('')
  const [novoModeloTurno, setNovoModeloTurno] = useState('Matutino')
  const [duracaoCascade, setDuracaoCascade] = useState(50)

  const [novaTurmaNome, setNovaTurmaNome] = useState('')
  const [novaTurmaTurno, setNovaTurmaTurno] = useState('Matutino')
  const [novaTurmaSede, setNovaTurmaSede] = useState(projeto.sedes[0]?.id || '')
  const [novaTurmaModelo, setNovaTurmaModelo] = useState(projeto.modelosHorario[0]?.id || '')

  // Filtros e ações em lote para turmas
  const [turmaBusca, setTurmaBusca] = useState('')
  const [turmaFiltroSede, setTurmaFiltroSede] = useState('todas')
  const [turmaFiltroTurno, setTurmaFiltroTurno] = useState('todos')
  const [turmaFiltroSeg, setTurmaFiltroSeg] = useState('todos')
  const [turmaFiltroStatus, setTurmaFiltroStatus] = useState<'todas' | 'ativas' | 'inativas'>('todas')

  // Manter IDs selecionados válidos quando o projeto muda (ex: troca de ano ou demo)
  useEffect(() => {
    const firstSede = projeto.sedes[0]?.id || ''
    if (!projeto.sedes.some(s => s.id === novoAmbSede)) setNovoAmbSede(firstSede)
    if (!projeto.sedes.some(s => s.id === novaTurmaSede)) setNovaTurmaSede(firstSede)
  }, [projeto.sedes, novoAmbSede, novaTurmaSede])

  useEffect(() => {
    const firstMod = projeto.modelosHorario[0]?.id || ''
    if (!projeto.modelosHorario.some(m => m.id === modeloSelId)) setModeloSelId(firstMod)
    if (!projeto.modelosHorario.some(m => m.id === novaTurmaModelo)) setNovaTurmaModelo(firstMod)
  }, [projeto.modelosHorario, modeloSelId, novaTurmaModelo])

  useEffect(() => {
    const dlg = ambLockDialogRef.current
    if (!dlg) return
    if (ambLockModalId && !dlg.open) dlg.showModal()
    else if (!ambLockModalId && dlg.open) dlg.close()
  }, [ambLockModalId])

  const modeloAtivo = projeto.modelosHorario.find(m => m.id === modeloSelId) || projeto.modelosHorario[0]
  const ambEditLock = projeto.ambientes.find(a => a.id === ambLockModalId) || null

  const turnosDisponiveis = useMemo(() => {
    return Array.from(new Set(projeto.turmas.map(t => t.turno).filter(Boolean))).sort()
  }, [projeto.turmas])

  const segmentosDisponiveis = useMemo(() => {
    return Array.from(new Set(projeto.turmas.map(t => t.segmento).filter(Boolean) as string[])).sort()
  }, [projeto.turmas])

  const turmasFiltradas = useMemo(() => {
    const q = turmaBusca.trim().toLowerCase()
    return projeto.turmas.filter(t => {
      if (turmaFiltroSede !== 'todas' && t.unidadeId !== turmaFiltroSede) return false
      if (turmaFiltroTurno !== 'todos' && t.turno !== turmaFiltroTurno) return false
      if (turmaFiltroSeg !== 'todos' && (t.segmento || '') !== turmaFiltroSeg) return false
      if (turmaFiltroStatus === 'ativas' && !t.ativa) return false
      if (turmaFiltroStatus === 'inativas' && t.ativa) return false
      if (q && !t.nome.toLowerCase().includes(q) && !(t.segmento || '').toLowerCase().includes(q)) return false
      return true
    })
  }, [projeto.turmas, turmaBusca, turmaFiltroSede, turmaFiltroTurno, turmaFiltroSeg, turmaFiltroStatus])

  // ── Sedes ──
  const addSede = () => {
    if (!novaSedeNome.trim()) return
    const id = `SEDE-${Date.now().toString(36).toUpperCase()}`
    const nova: CampusSede = {
      id,
      nome: novaSedeNome.trim(),
      cor: pickColor(novaSedeNome),
    }
    onChange({ ...projeto, sedes: [...projeto.sedes, nova] })
    setNovaSedeNome('')
  }

  const saveSedeRename = (id: string) => {
    if (!editingSedeNome.trim()) {
      setEditingSedeId(null)
      return
    }
    onChange({
      ...projeto,
      sedes: projeto.sedes.map(s => (s.id === id ? { ...s, nome: editingSedeNome.trim() } : s)),
    })
    setEditingSedeId(null)
  }

  const removeSede = (id: string) => {
    if (projeto.sedes.length <= 1) return
    const remaining = projeto.sedes.filter(s => s.id !== id)
    const fallbackId = remaining[0].id
    onChange({
      ...projeto,
      sedes: remaining,
      turmas: projeto.turmas.map(t => (t.unidadeId === id ? { ...t, unidadeId: fallbackId } : t)),
      ambientes: projeto.ambientes.map(a => (a.unidadeId === id ? { ...a, unidadeId: fallbackId } : a)),
    })
  }

  const updateDeslocamento = (sedeA: string, sedeB: string, minutos: number) => {
    const key = `${sedeA}__${sedeB}`
    const revKey = `${sedeB}__${sedeA}`
    const next = { ...projeto.matrizDeslocamento }
    next[key] = Math.max(0, minutos)
    next[revKey] = Math.max(0, minutos)
    onChange({ ...projeto, matrizDeslocamento: next })
  }

  // ── Modelos de Horário ──
  const addModelo = () => {
    if (!novoModeloNome.trim()) return
    const id = `MOD-${Date.now().toString(36).toUpperCase()}`
    const inicioBase = novoModeloTurno === 'Vespertino' ? '13:00' : novoModeloTurno === 'Noturno' ? '19:00' : '07:00'
    const novo: ModeloHorario = {
      id,
      nome: novoModeloNome.trim(),
      turno: novoModeloTurno,
      diasAtivos: [1, 2, 3, 4, 5],
      faixas: [
        { id: `${id}-1`, ordem: 1, inicio: inicioBase, fim: addMinutesStr(inicioBase, 50), tipo: 'aula', label: '1ª Aula' },
        { id: `${id}-2`, ordem: 2, inicio: addMinutesStr(inicioBase, 50), fim: addMinutesStr(inicioBase, 100), tipo: 'aula', label: '2ª Aula' },
        { id: `${id}-3`, ordem: 3, inicio: addMinutesStr(inicioBase, 100), fim: addMinutesStr(inicioBase, 150), tipo: 'aula', label: '3ª Aula' },
        { id: `${id}-int`, ordem: 99, inicio: addMinutesStr(inicioBase, 150), fim: addMinutesStr(inicioBase, 170), tipo: 'intervalo', label: 'Intervalo' },
        { id: `${id}-4`, ordem: 4, inicio: addMinutesStr(inicioBase, 170), fim: addMinutesStr(inicioBase, 220), tipo: 'aula', label: '4ª Aula' },
        { id: `${id}-5`, ordem: 5, inicio: addMinutesStr(inicioBase, 220), fim: addMinutesStr(inicioBase, 270), tipo: 'aula', label: '5ª Aula' },
      ],
    }
    onChange({ ...projeto, modelosHorario: [...projeto.modelosHorario, novo] })
    setModeloSelId(id)
    setNovoModeloNome('')
  }

  const duplicateModelo = (modelo: ModeloHorario) => {
    const id = `MOD-${Date.now().toString(36).toUpperCase()}`
    const copia: ModeloHorario = {
      ...modelo,
      id,
      nome: `${modelo.nome} (Cópia)`,
      faixas: modelo.faixas.map((f, idx) => ({ ...f, id: `${id}-fx-${idx}` })),
    }
    onChange({ ...projeto, modelosHorario: [...projeto.modelosHorario, copia] })
    setModeloSelId(id)
    toast.success('Modelo duplicado! Ajuste os horários desejados.')
  }

  const removeModelo = (id: string) => {
    if (projeto.modelosHorario.length <= 1) {
      toast.error('É necessário manter pelo menos 1 modelo de horário.')
      return
    }
    const remaining = projeto.modelosHorario.filter(m => m.id !== id)
    const fallbackId = remaining[0].id
    onChange({
      ...projeto,
      modelosHorario: remaining,
      turmas: projeto.turmas.map(t => (t.modeloHorarioId === id ? { ...t, modeloHorarioId: fallbackId } : t)),
    })
    setModeloSelId(fallbackId)
    toast.success('Modelo excluído (turmas vinculadas foram movidas para o modelo padrão).')
  }

  const updateModelo = (id: string, patch: Partial<ModeloHorario>) => {
    onChange({
      ...projeto,
      modelosHorario: projeto.modelosHorario.map(m => (m.id === id ? { ...m, ...patch } : m)),
    })
  }

  const recalcularCascata = (modelo: ModeloHorario, duracaoAula: number) => {
    if (modelo.faixas.length === 0) return
    let cursor = modelo.faixas[0].inicio || '07:00'
    const recalc = modelo.faixas.map(f => {
      const oldDur = Math.max(10, diffMinutesStr(f.inicio, f.fim) || (f.tipo === 'intervalo' ? 20 : duracaoAula))
      const dur = f.tipo === 'intervalo' ? oldDur : duracaoAula
      const nextFim = addMinutesStr(cursor, dur)
      const updated = { ...f, inicio: cursor, fim: nextFim }
      cursor = nextFim
      return updated
    })
    updateModelo(modelo.id, { faixas: renumberFaixas(recalc) })
    toast.success(`Horários recalculados em sequência (${duracaoAula}min por aula)!`)
  }

  const toggleDiaModelo = (modelo: ModeloHorario, dia: DiaSemanaId) => {
    const exists = modelo.diasAtivos.includes(dia)
    const nextDias = exists
      ? modelo.diasAtivos.filter(d => d !== dia)
      : ([...modelo.diasAtivos, dia].sort((a, b) => a - b) as DiaSemanaId[])
    if (nextDias.length === 0) return
    updateModelo(modelo.id, { diasAtivos: nextDias })
  }

  const addFaixa = (modelo: ModeloHorario, tipo: 'aula' | 'intervalo') => {
    const last = modelo.faixas[modelo.faixas.length - 1]
    const inicio = last ? last.fim : '07:00'
    const duracao = tipo === 'intervalo' ? 20 : duracaoCascade || 50
    const fim = addMinutesStr(inicio, duracao)
    const aulaCount = modelo.faixas.filter(f => f.tipo === 'aula').length
    const nova: FaixaHorario = {
      id: `FX-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      ordem: tipo === 'aula' ? aulaCount + 1 : 99,
      inicio,
      fim,
      tipo,
      label: tipo === 'aula' ? `${aulaCount + 1}ª Aula` : 'Intervalo',
    }
    updateModelo(modelo.id, { faixas: renumberFaixas([...modelo.faixas, nova]) })
  }

  const updateFaixa = (modelo: ModeloHorario, faixaId: string, patch: Partial<FaixaHorario>) => {
    const updated = modelo.faixas.map(f => (f.id === faixaId ? { ...f, ...patch } : f))
    updateModelo(modelo.id, { faixas: patch.inicio ? renumberFaixas(updated) : updated })
  }

  const removeFaixa = (modelo: ModeloHorario, faixaId: string) => {
    const updated = modelo.faixas.filter(f => f.id !== faixaId)
    updateModelo(modelo.id, { faixas: renumberFaixas(updated) })
  }

  // ── Ambientes ──
  const addAmbiente = () => {
    if (!novoAmbNome.trim()) return
    const novo: AmbienteRecurso = {
      id: `AMB-${Date.now().toString(36).toUpperCase()}`,
      nome: novoAmbNome.trim(),
      tipo: novoAmbTipo,
      unidadeId: novoAmbSede || projeto.sedes[0]?.id || '',
      capacidadeSimultanea: Math.max(1, novoAmbCap),
    }
    onChange({ ...projeto, ambientes: [...projeto.ambientes, novo] })
    setNovoAmbNome('')
  }

  const toggleAmbBlock = (amb: AmbienteRecurso, dia: DiaSemanaId, inicio: string, fim: string) => {
    const key = `${dia}_${inicio}-${fim}`
    const nextInd = { ...(amb.indisponivel || {}) }
    if (nextInd[key]) delete nextInd[key]
    else nextInd[key] = true
    onChange({
      ...projeto,
      ambientes: projeto.ambientes.map(a => (a.id === amb.id ? { ...a, indisponivel: nextInd } : a)),
    })
  }

  // ── Turmas & Lote ──
  const addTurmaRapida = () => {
    if (!novaTurmaNome.trim()) return
    const id = `TUR-${Date.now().toString(36).toUpperCase()}`
    onChange({
      ...projeto,
      turmas: [
        ...projeto.turmas,
        {
          id,
          nome: novaTurmaNome.trim(),
          turno: novaTurmaTurno,
          unidadeId: novaTurmaSede || projeto.sedes[0]?.id || '',
          modeloHorarioId: novaTurmaModelo || projeto.modelosHorario[0]?.id || '',
          cor: pickColor(novaTurmaNome),
          ativa: true,
        },
      ],
    })
    setNovaTurmaNome('')
  }

  const bulkSetTurmasAtivas = (ativar: boolean) => {
    const ids = new Set(turmasFiltradas.map(t => t.id))
    if (ids.size === 0) return
    onChange({
      ...projeto,
      turmas: projeto.turmas.map(t => (ids.has(t.id) ? { ...t, ativa: ativar } : t)),
    })
    toast.success(`${ids.size} turma(s) ${ativar ? 'ativada(s)' : 'desativada(s)'}!`)
  }

  const bulkSetModeloTurmas = (modeloId: string) => {
    if (!modeloId) return
    const ids = new Set(turmasFiltradas.map(t => t.id))
    if (ids.size === 0) return
    onChange({
      ...projeto,
      turmas: projeto.turmas.map(t => (ids.has(t.id) ? { ...t, modeloHorarioId: modeloId } : t)),
    })
    const mNome = projeto.modelosHorario.find(m => m.id === modeloId)?.nome || ''
    toast.success(`Modelo "${mNome}" aplicado em ${ids.size} turma(s) filtrada(s)!`)
  }

  const bulkSetSedeTurmas = (sedeId: string) => {
    if (!sedeId) return
    const ids = new Set(turmasFiltradas.map(t => t.id))
    if (ids.size === 0) return
    onChange({
      ...projeto,
      turmas: projeto.turmas.map(t => (ids.has(t.id) ? { ...t, unidadeId: sedeId } : t)),
    })
    const sNome = projeto.sedes.find(s => s.id === sedeId)?.nome || ''
    toast.success(`${ids.size} turma(s) vinculada(s) à sede "${sNome}"!`)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* ROW 1: Sedes & Deslocamento + Ambientes */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16 }}>
        {/* Sedes e Matriz de Deslocamento */}
        <div className="card" style={{ padding: 20 }}>
          <div style={{ marginBottom: 14 }}>
            <h3 style={{ fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <Building2 size={17} style={{ color: 'var(--h-accent-blue)' }} />
              Sedes / Unidades & Deslocamento
            </h3>
            <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '4px 0 0' }}>
              Defina as unidades escolares e o tempo mínimo de deslocamento docente entre sedes
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <input
              className="form-input"
              placeholder="Nova sede (ex: Unidade Sul)"
              value={novaSedeNome}
              onChange={e => setNovaSedeNome(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addSede()}
            />
            <button type="button" className="btn btn-primary btn-sm" onClick={addSede}>
              <Plus size={14} /> Adicionar
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
            {projeto.sedes.map(sede => (
              <div
                key={sede.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'hsl(var(--bg-elevated))',
                  border: '1px solid hsl(var(--border-subtle))',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: sede.cor, flexShrink: 0 }} />
                  {editingSedeId === sede.id ? (
                    <div style={{ display: 'flex', gap: 6, flex: 1 }}>
                      <input
                        autoFocus
                        className="form-input"
                        style={{ padding: '4px 8px', fontSize: 13 }}
                        value={editingSedeNome}
                        onChange={e => setEditingSedeNome(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') saveSedeRename(sede.id)
                          if (e.key === 'Escape') setEditingSedeId(null)
                        }}
                      />
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => saveSedeRename(sede.id)}>
                        <Check size={13} />
                      </button>
                    </div>
                  ) : (
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {sede.nome}
                      </div>
                      {sede.endereco && (
                        <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', display: 'flex', alignItems: 'center', gap: 4 }}>
                          <MapPin size={10} /> {sede.endereco}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 2 }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm"
                    onClick={() => {
                      setEditingSedeId(sede.id)
                      setEditingSedeNome(sede.nome)
                    }}
                    title="Renomear sede"
                    aria-label={`Renomear ${sede.nome}`}
                  >
                    <Edit2 size={13} />
                  </button>
                  {projeto.sedes.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      style={{ color: 'var(--h-accent-red)' }}
                      onClick={() => removeSede(sede.id)}
                      aria-label={`Remover ${sede.nome}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {projeto.sedes.length > 1 && (
            <div
              style={{
                padding: 12,
                borderRadius: 10,
                background: 'var(--h-accent-blue-soft)',
                border: '1px solid var(--h-accent-blue-border)',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6, color: 'var(--h-accent-blue)' }}>
                <ArrowRightLeft size={14} /> Tempo de Deslocamento entre Sedes (min)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {projeto.sedes.map((sA, idxA) =>
                  projeto.sedes.slice(idxA + 1).map(sB => {
                    const val =
                      projeto.matrizDeslocamento[`${sA.id}__${sB.id}`] ??
                      projeto.parametros.tempoDeslocamentoPadraoMin ??
                      30
                    return (
                      <div key={`${sA.id}-${sB.id}`} style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
                        <span style={{ fontSize: 12, fontWeight: 600 }}>
                          {sA.nome} ↔ {sB.nome}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <input
                            type="number"
                            min={0}
                            max={180}
                            className="form-input"
                            style={{ width: 76, padding: '5px 8px', textAlign: 'center' }}
                            value={val}
                            onChange={e => updateDeslocamento(sA.id, sB.id, parseInt(e.target.value || '0', 10))}
                          />
                          <span style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>min</span>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Ambientes e Espaços Compartilhados */}
        <div className="card" style={{ padding: 20 }}>
          <div style={{ marginBottom: 14 }}>
            <h3 style={{ fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <FlaskConical size={17} style={{ color: 'var(--h-accent-purple)' }} />
              Ambientes Especiais (Quadras, Labs, Auditórios)
            </h3>
            <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '4px 0 0' }}>
              Defina capacidade simultânea e horários bloqueados de cada espaço
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.2fr 1.2fr 68px auto', gap: 8, marginBottom: 14, alignItems: 'end' }}>
            <div>
              <label className="form-label">Nome</label>
              <input
                className="form-input"
                placeholder="Ex: Quadra 1, Lab. Química"
                value={novoAmbNome}
                onChange={e => setNovoAmbNome(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addAmbiente()}
              />
            </div>
            <div>
              <label className="form-label">Tipo</label>
              <select className="form-input" value={novoAmbTipo} onChange={e => setNovoAmbTipo(e.target.value as TipoAmbiente)}>
                {TIPOS_AMBIENTE.map(t => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label">Sede</label>
              <select className="form-input" value={novoAmbSede} onChange={e => setNovoAmbSede(e.target.value)}>
                {projeto.sedes.map(s => (
                  <option key={s.id} value={s.id}>{s.nome}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label" title="Quantas turmas podem usar ao mesmo tempo">Cap.</label>
              <input
                type="number"
                min={1}
                max={10}
                className="form-input"
                value={novoAmbCap}
                onChange={e => setNovoAmbCap(parseInt(e.target.value || '1', 10))}
              />
            </div>
            <button type="button" className="btn btn-primary btn-sm" style={{ height: 40 }} onClick={addAmbiente} aria-label="Adicionar ambiente">
              <Plus size={14} />
            </button>
          </div>

          <div style={{ display: 'grid', gridAutoRows: 'max-content', gap: 8, maxHeight: 270, overflowY: 'auto', paddingRight: 4 }}>
            {projeto.ambientes.map(amb => {
              const sedeNome = projeto.sedes.find(s => s.id === amb.unidadeId)?.nome || 'Sede'
              const bloqueiosCount = Object.values(amb.indisponivel || {}).filter(Boolean).length
              return (
                <div
                  key={amb.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'hsl(var(--bg-elevated))',
                    border: '1px solid hsl(var(--border-subtle))',
                    gap: 8,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span>{amb.nome}</span>
                      {bloqueiosCount > 0 && (
                        <span className="badge badge-danger" style={{ fontSize: 10 }}>
                          {bloqueiosCount} bloq.
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span>{TIPOS_AMBIENTE.find(t => t.value === amb.tipo)?.label}</span>
                      <span>•</span>
                      <span>{sedeNome}</span>
                      <span>•</span>
                      <span style={{ color: 'var(--h-accent-purple)', fontWeight: 700 }}>
                        {amb.capacidadeSimultanea} turma(s)
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ padding: '4px 8px', fontSize: 11 }}
                      onClick={() => setAmbLockModalId(amb.id)}
                      title="Bloquear horários deste ambiente"
                    >
                      <Ban size={12} /> Horários
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      className="form-input"
                      style={{ width: 54, padding: '4px 6px', textAlign: 'center', fontSize: 12 }}
                      title="Capacidade simultânea"
                      value={amb.capacidadeSimultanea}
                      onChange={e =>
                        onChange({
                          ...projeto,
                          ambientes: projeto.ambientes.map(a =>
                            a.id === amb.id ? { ...a, capacidadeSimultanea: Math.max(1, parseInt(e.target.value || '1', 10)) } : a
                          ),
                        })
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      style={{ color: 'var(--h-accent-red)' }}
                      onClick={() =>
                        onChange({ ...projeto, ambientes: projeto.ambientes.filter(a => a.id !== amb.id) })
                      }
                      aria-label={`Remover ${amb.nome}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* ROW 2: Modelos de Horário */}
      <div className="card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <Clock size={17} style={{ color: 'var(--h-accent-green)' }} />
              Modelos de Horários (Entrada, Duração das Aulas & Recreio)
            </h3>
            <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '4px 0 0' }}>
              Configure os horários de sinal por segmento ou turno e aplique em lote às turmas abaixo
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              className="form-input"
              style={{ width: 210 }}
              placeholder="Novo modelo (ex: Fund I 07:30)"
              value={novoModeloNome}
              onChange={e => setNovoModeloNome(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addModelo()}
            />
            <select className="form-input" style={{ width: 125 }} value={novoModeloTurno} onChange={e => setNovoModeloTurno(e.target.value)}>
              <option value="Matutino">Matutino</option>
              <option value="Vespertino">Vespertino</option>
              <option value="Noturno">Noturno</option>
              <option value="Integral">Integral</option>
            </select>
            <button type="button" className="btn btn-primary btn-sm" onClick={addModelo}>
              <Plus size={14} /> Novo Modelo
            </button>
          </div>
        </div>

        {/* Selector pills */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          {projeto.modelosHorario.map(mod => {
            const active = mod.id === modeloAtivo?.id
            const aulasCount = mod.faixas.filter(f => f.tipo === 'aula').length
            const linkedTurmas = projeto.turmas.filter(t => t.ativa && t.modeloHorarioId === mod.id).length
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => setModeloSelId(mod.id)}
                className={active ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
              >
                <Clock size={13} />
                <span>{mod.nome}</span>
                <span style={{ opacity: 0.85, fontSize: 11 }}>
                  ({aulasCount}×{mod.diasAtivos.length}={aulasCount * mod.diasAtivos.length}h • {linkedTurmas}t)
                </span>
              </button>
            )
          })}
        </div>

        {modeloAtivo && (
          <div
            style={{
              padding: 16,
              borderRadius: 12,
              background: 'hsl(var(--bg-elevated))',
              border: '1px solid hsl(var(--border-subtle))',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  className="form-input"
                  style={{ width: 250, fontWeight: 700 }}
                  value={modeloAtivo.nome}
                  onChange={e => updateModelo(modeloAtivo.id, { nome: e.target.value })}
                />
                <select
                  className="form-input"
                  style={{ width: 120 }}
                  value={modeloAtivo.turno}
                  onChange={e => updateModelo(modeloAtivo.id, { turno: e.target.value })}
                >
                  <option value="Matutino">Matutino</option>
                  <option value="Vespertino">Vespertino</option>
                  <option value="Noturno">Noturno</option>
                  <option value="Integral">Integral</option>
                </select>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <CalendarDays size={14} style={{ color: 'hsl(var(--text-muted))' }} />
                  {([1, 2, 3, 4, 5, 6] as DiaSemanaId[]).map(dia => {
                    const on = modeloAtivo.diasAtivos.includes(dia)
                    return (
                      <button
                        key={dia}
                        type="button"
                        onClick={() => toggleDiaModelo(modeloAtivo, dia)}
                        style={{
                          padding: '5px 9px',
                          borderRadius: 8,
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                          border: on ? '1px solid var(--h-accent-green-border)' : '1px solid hsl(var(--border-subtle))',
                          background: on ? 'var(--h-accent-green-soft)' : 'transparent',
                          color: on ? 'var(--h-accent-green)' : 'hsl(var(--text-muted))',
                        }}
                      >
                        {DIAS_SEMANA_LABELS[dia].curto}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '2px 6px', borderRadius: 8, border: '1px solid hsl(var(--border-subtle))', background: 'hsl(var(--bg-surface))' }}>
                  <input
                    type="number"
                    min={20}
                    max={90}
                    value={duracaoCascade}
                    onChange={e => setDuracaoCascade(Math.max(20, parseInt(e.target.value || '50', 10)))}
                    style={{ width: 44, background: 'transparent', border: 'none', textAlign: 'center', fontSize: 12, fontWeight: 700, color: 'inherit' }}
                    title="Duração padrão da aula em minutos"
                  />
                  <span style={{ fontSize: 10, color: 'hsl(var(--text-muted))' }}>min</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ padding: '2px 6px', fontSize: 11, color: 'var(--h-accent-blue)' }}
                    onClick={() => recalcularCascata(modeloAtivo, duracaoCascade)}
                    title="Recalcular todos os horários em sequência a partir do início da 1ª faixa"
                  >
                    <Sparkles size={11} /> Cascata
                  </button>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => addFaixa(modeloAtivo, 'aula')}>
                  <Plus size={13} /> Aula
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => addFaixa(modeloAtivo, 'intervalo')}>
                  <Plus size={13} /> Intervalo
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => duplicateModelo(modeloAtivo)} title="Duplicar este modelo">
                  <Copy size={13} /> Duplicar
                </button>
                {projeto.modelosHorario.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm"
                    style={{ color: 'var(--h-accent-red)' }}
                    onClick={() => removeModelo(modeloAtivo.id)}
                    title="Excluir modelo"
                    aria-label="Excluir modelo"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(225px, 1fr))', gap: 10 }}>
              {modeloAtivo.faixas.map(faixa => (
                <div
                  key={faixa.id}
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: faixa.tipo === 'intervalo' ? 'var(--h-accent-amber-soft)' : 'hsl(var(--bg-surface))',
                    border:
                      faixa.tipo === 'intervalo'
                        ? '1px dashed var(--h-accent-amber-border)'
                        : '1px solid hsl(var(--border-subtle))',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <input
                      className="form-input"
                      style={{
                        padding: '2px 6px',
                        fontSize: 11,
                        fontWeight: 800,
                        border: 'none',
                        background: 'transparent',
                        color: faixa.tipo === 'intervalo' ? 'var(--h-accent-amber)' : 'var(--h-accent-blue)',
                      }}
                      value={faixa.label || (faixa.tipo === 'intervalo' ? 'Intervalo' : `${faixa.ordem}ª Aula`)}
                      onChange={e => updateFaixa(modeloAtivo, faixa.id, { label: e.target.value })}
                    />
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      style={{ padding: 4, color: 'var(--h-accent-red)' }}
                      onClick={() => removeFaixa(modeloAtivo, faixa.id)}
                      aria-label="Remover faixa"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="time"
                      className="form-input"
                      style={{ padding: '4px 6px', fontSize: 12 }}
                      value={faixa.inicio}
                      onChange={e => updateFaixa(modeloAtivo, faixa.id, { inicio: e.target.value })}
                    />
                    <span style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>às</span>
                    <input
                      type="time"
                      className="form-input"
                      style={{ padding: '4px 6px', fontSize: 12 }}
                      value={faixa.fim}
                      onChange={e => updateFaixa(modeloAtivo, faixa.id, { fim: e.target.value })}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ROW 3: Turmas Participantes + Filtros & Lote */}
      <div className="card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <Layers size={17} style={{ color: 'var(--h-accent-amber)' }} />
              Turmas Participantes ({projeto.turmas.filter(t => t.ativa).length} ativas de {projeto.turmas.length})
            </h3>
            <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '4px 0 0' }}>
              Filtre por segmento ou turno e aplique modelos de horário, sedes ou ativação em lote com 1 clique
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              className="form-input"
              style={{ width: 165 }}
              placeholder="Nova turma..."
              value={novaTurmaNome}
              onChange={e => setNovaTurmaNome(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addTurmaRapida()}
            />
            <select className="form-input" style={{ width: 135 }} value={novaTurmaSede} onChange={e => setNovaTurmaSede(e.target.value)}>
              {projeto.sedes.map(s => (
                <option key={s.id} value={s.id}>{s.nome}</option>
              ))}
            </select>
            <select className="form-input" style={{ width: 170 }} value={novaTurmaModelo} onChange={e => setNovaTurmaModelo(e.target.value)}>
              {projeto.modelosHorario.map(m => (
                <option key={m.id} value={m.id}>{m.nome}</option>
              ))}
            </select>
            <button type="button" className="btn btn-primary btn-sm" onClick={addTurmaRapida}>
              <Plus size={14} /> Turma
            </button>
          </div>
        </div>

        {/* Barra de Filtros + Ações em Lote */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 12,
            borderRadius: 12,
            background: 'hsl(var(--bg-elevated))',
            border: '1px solid hsl(var(--border-subtle))',
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <Search size={13} style={{ position: 'absolute', left: 10, top: 10, color: 'hsl(var(--text-muted))' }} />
              <input
                className="form-input"
                style={{ paddingLeft: 30, width: 175, fontSize: 12 }}
                placeholder="Filtrar turma..."
                value={turmaBusca}
                onChange={e => setTurmaBusca(e.target.value)}
              />
            </div>
            {projeto.sedes.length > 1 && (
              <select className="form-input" style={{ width: 145, fontSize: 12 }} value={turmaFiltroSede} onChange={e => setTurmaFiltroSede(e.target.value)}>
                <option value="todas">Todas Sedes</option>
                {projeto.sedes.map(s => (
                  <option key={s.id} value={s.id}>{s.nome}</option>
                ))}
              </select>
            )}
            <select className="form-input" style={{ width: 140, fontSize: 12 }} value={turmaFiltroTurno} onChange={e => setTurmaFiltroTurno(e.target.value)}>
              <option value="todos">Todos Turnos</option>
              {turnosDisponiveis.map(tr => (
                <option key={tr} value={tr}>{tr}</option>
              ))}
            </select>
            {segmentosDisponiveis.length > 0 && (
              <select className="form-input" style={{ width: 165, fontSize: 12 }} value={turmaFiltroSeg} onChange={e => setTurmaFiltroSeg(e.target.value)}>
                <option value="todos">Todos Segmentos</option>
                {segmentosDisponiveis.map(seg => (
                  <option key={seg} value={seg}>{seg}</option>
                ))}
              </select>
            )}
            <select className="form-input" style={{ width: 120, fontSize: 12 }} value={turmaFiltroStatus} onChange={e => setTurmaFiltroStatus(e.target.value as any)}>
              <option value="todas">Todas ({projeto.turmas.length})</option>
              <option value="ativas">Ativas</option>
              <option value="inativas">Inativas</option>
            </select>
          </div>

          {/* Ações em Lote nas Filtradas */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>
              Em lote ({turmasFiltradas.length}):
            </span>
            <button type="button" className="btn btn-secondary btn-sm" style={{ fontSize: 11 }} onClick={() => bulkSetTurmasAtivas(true)}>
              Ativar todas
            </button>
            <button type="button" className="btn btn-secondary btn-sm" style={{ fontSize: 11 }} onClick={() => bulkSetTurmasAtivas(false)}>
              Desativar todas
            </button>
            <select
              className="form-input"
              style={{ width: 170, fontSize: 11 }}
              value=""
              onChange={e => {
                if (e.target.value) bulkSetModeloTurmas(e.target.value)
              }}
            >
              <option value="">Aplicar modelo em lote...</option>
              {projeto.modelosHorario.map(m => (
                <option key={m.id} value={m.id}>{m.nome}</option>
              ))}
            </select>
            {projeto.sedes.length > 1 && (
              <select
                className="form-input"
                style={{ width: 145, fontSize: 11 }}
                value=""
                onChange={e => {
                  if (e.target.value) bulkSetSedeTurmas(e.target.value)
                }}
              >
                <option value="">Mover para sede...</option>
                {projeto.sedes.map(s => (
                  <option key={s.id} value={s.id}>{s.nome}</option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div tabIndex={0} role="region" aria-label="Configuração das turmas" className="horario-sticky-table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 58, textAlign: 'center', padding: '10px 8px' }}>Ativa</th>
                <th className="horario-sticky-corner" style={{ minWidth: 190, textAlign: 'left', padding: '10px 12px' }}>Turma</th>
                <th style={{ minWidth: 120, textAlign: 'left', padding: '10px 8px' }}>Turno</th>
                <th style={{ minWidth: 150, textAlign: 'left', padding: '10px 8px' }}>Sede / Unidade</th>
                <th style={{ minWidth: 210, textAlign: 'left', padding: '10px 8px' }}>Modelo de Horário</th>
                <th style={{ minWidth: 145, textAlign: 'left', padding: '10px 8px' }}>Sala Fixa</th>
                <th style={{ width: 54, textAlign: 'center', padding: '10px 8px' }}>Ação</th>
              </tr>
            </thead>
            <tbody>
              {turmasFiltradas.map(t => (
                <tr key={t.id} style={{ opacity: t.ativa ? 1 : 0.55 }}>
                  <td style={{ textAlign: 'center', padding: '8px' }}>
                    <input
                      type="checkbox"
                      checked={t.ativa}
                      aria-label={`Ativar turma ${t.nome}`}
                      onChange={e =>
                        onChange({
                          ...projeto,
                          turmas: projeto.turmas.map(tr => (tr.id === t.id ? { ...tr, ativa: e.target.checked } : tr)),
                        })
                      }
                    />
                  </td>
                  <th className="horario-sticky-col" style={{ textAlign: 'left', padding: '8px 12px', fontWeight: 700 }}>
                    <div style={{ fontSize: 13 }}>{t.nome}</div>
                    {t.segmento && (
                      <div style={{ fontSize: 10, color: 'hsl(var(--text-muted))', fontWeight: 600 }}>{t.segmento}</div>
                    )}
                  </th>
                  <td style={{ padding: '6px 8px' }}>
                    <input
                      className="form-input"
                      style={{ padding: '5px 8px', width: 125, fontSize: 12 }}
                      value={t.turno}
                      onChange={e =>
                        onChange({
                          ...projeto,
                          turmas: projeto.turmas.map(tr => (tr.id === t.id ? { ...tr, turno: e.target.value } : tr)),
                        })
                      }
                    />
                  </td>
                  <td style={{ padding: '6px 8px' }}>
                    <select
                      className="form-input"
                      style={{ padding: '5px 8px', fontSize: 12 }}
                      value={t.unidadeId}
                      onChange={e =>
                        onChange({
                          ...projeto,
                          turmas: projeto.turmas.map(tr => (tr.id === t.id ? { ...tr, unidadeId: e.target.value } : tr)),
                        })
                      }
                    >
                      {projeto.sedes.map(s => (
                        <option key={s.id} value={s.id}>{s.nome}</option>
                      ))}
                    </select>
                  </td>
                  <td style={{ padding: '6px 8px' }}>
                    <select
                      className="form-input"
                      style={{ padding: '5px 8px', fontSize: 12 }}
                      value={t.modeloHorarioId}
                      onChange={e =>
                        onChange({
                          ...projeto,
                          turmas: projeto.turmas.map(tr => (tr.id === t.id ? { ...tr, modeloHorarioId: e.target.value } : tr)),
                        })
                      }
                    >
                      {projeto.modelosHorario.map(m => (
                        <option key={m.id} value={m.id}>{m.nome}</option>
                      ))}
                    </select>
                  </td>
                  <td style={{ padding: '6px 8px' }}>
                    <select
                      className="form-input"
                      style={{ padding: '5px 8px', fontSize: 12 }}
                      value={t.salaBaseId || ''}
                      onChange={e =>
                        onChange({
                          ...projeto,
                          turmas: projeto.turmas.map(tr => (tr.id === t.id ? { ...tr, salaBaseId: e.target.value || undefined } : tr)),
                        })
                      }
                    >
                      <option value="">Sem sala fixa</option>
                      {projeto.ambientes.map(a => (
                        <option key={a.id} value={a.id}>{a.nome}</option>
                      ))}
                    </select>
                  </td>
                  <td style={{ textAlign: 'center', padding: '6px 8px' }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      style={{ color: 'var(--h-accent-red)' }}
                      onClick={() =>
                        onChange({
                          ...projeto,
                          turmas: projeto.turmas.filter(tr => tr.id !== t.id),
                          alocacoes: projeto.alocacoes.filter(al => al.turmaId !== t.id),
                        })
                      }
                      aria-label={`Remover turma ${t.nome}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
              {turmasFiltradas.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ padding: 28, textAlign: 'center', fontSize: 13, color: 'hsl(var(--text-muted))' }}>
                    Nenhuma turma encontrada para os filtros selecionados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de Bloqueio de Horários do Ambiente */}
      <dialog
        ref={ambLockDialogRef}
        aria-labelledby="amb-lock-title"
        closedby="any"
        onClose={() => setAmbLockModalId(null)}
        style={{
          margin: 'auto',
          padding: 0,
          borderRadius: 18,
          border: '1px solid hsl(var(--border-default))',
          background: 'hsl(var(--bg-surface))',
          color: 'hsl(var(--text-primary))',
          width: 'min(95vw, 680px)',
          maxHeight: '90vh',
          boxShadow: '0 24px 80px rgba(0,0,0,0.45)',
        }}
      >
        {ambEditLock && modeloAtivo && (
          <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h1 id="amb-lock-title" style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>
                  Horários Bloqueados • {ambEditLock.nome}
                </h1>
                <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '3px 0 0' }}>
                  Clique nos horários em que este espaço não pode ser utilizado
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setAmbLockModalId(null)} aria-label="Fechar">
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>Modelo de referência:</span>
              <select className="form-input" style={{ maxWidth: 280, fontSize: 12 }} value={modeloAtivo.id} onChange={e => setModeloSelId(e.target.value)}>
                {projeto.modelosHorario.map(m => (
                  <option key={m.id} value={m.id}>{m.nome}</option>
                ))}
              </select>
            </div>

            <div className="horario-sticky-table-wrap" style={{ maxHeight: 360 }}>
              <table>
                <thead>
                  <tr>
                    <th style={{ padding: 8, textAlign: 'left' }}>Horário</th>
                    {modeloAtivo.diasAtivos.map(d => (
                      <th key={d} style={{ padding: 8, textAlign: 'center' }}>{DIAS_SEMANA_LABELS[d].curto}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {modeloAtivo.faixas
                    .filter(f => f.tipo === 'aula')
                    .map(f => (
                      <tr key={f.id}>
                        <td style={{ padding: 8, fontSize: 12, fontWeight: 700 }}>
                          {f.inicio}–{f.fim}
                        </td>
                        {modeloAtivo.diasAtivos.map(d => {
                          const blocked = Boolean(ambEditLock.indisponivel?.[`${d}_${f.inicio}-${f.fim}`])
                          return (
                            <td key={d} style={{ padding: 5, textAlign: 'center' }}>
                              <button
                                type="button"
                                onClick={() => toggleAmbBlock(ambEditLock, d, f.inicio, f.fim)}
                                style={{
                                  width: '100%',
                                  padding: '8px 6px',
                                  borderRadius: 8,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  background: blocked ? 'var(--h-accent-red-soft)' : 'var(--h-accent-green-soft)',
                                  border: blocked ? '1px solid var(--h-accent-red-border)' : '1px solid var(--h-accent-green-border)',
                                  color: blocked ? 'var(--h-accent-red)' : 'var(--h-accent-green)',
                                }}
                              >
                                {blocked ? 'Bloqueado' : 'Livre'}
                              </button>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" autoFocus className="btn btn-primary btn-sm" onClick={() => setAmbLockModalId(null)}>
                <Check size={14} /> Concluir
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  )
}

function addMinutesStr(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(':').map(Number)
  const total = (h || 0) * 60 + (m || 0) + mins
  const nh = Math.floor(total / 60) % 24
  const nm = total % 60
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`
}

function diffMinutesStr(a: string, b: string): number {
  const [ha, ma] = (a || '').split(':').map(Number)
  const [hb, mb] = (b || '').split(':').map(Number)
  if ([ha, ma, hb, mb].some(Number.isNaN)) return 0
  return hb * 60 + mb - (ha * 60 + ma)
}

function renumberFaixas(faixas: FaixaHorario[]): FaixaHorario[] {
  const sorted = [...faixas].sort((a, b) => a.inicio.localeCompare(b.inicio))
  let aulaIdx = 1
  return sorted.map(f => {
    if (f.tipo !== 'aula') {
      return { ...f, ordem: 99, label: f.label || 'Intervalo' }
    }
    const num = aulaIdx++
    return {
      ...f,
      ordem: num,
      label: f.label && !/^\d+ª Aula$/.test(f.label) ? f.label : `${num}ª Aula`,
    }
  })
}

'use client'

import React, { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { CalendarClock, Moon, Printer, RefreshCw, Search, Sun, UserCheck, Users } from 'lucide-react'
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

  const turmasFiltradas = useMemo(() => {
    if (!data) return []
    const q = busca.trim().toLowerCase()
    return data.turmas.filter(
      t =>
        (!selId || t.id === selId) &&
        (sedeId === 'todas' || t.unidadeId === sedeId) &&
        (!q || t.nome.toLowerCase().includes(q) || t.unidadeNome.toLowerCase().includes(q))
    )
  }, [data, busca, selId, sedeId])

  const profsFiltrados = useMemo(() => {
    if (!data) return []
    const q = busca.trim().toLowerCase()
    return data.professores.filter(p => (!selId || p.id === selId) && (!q || p.nome.toLowerCase().includes(q)))
  }, [data, busca, selId])

  const diasProfSemana = useMemo<DiaSemanaId[]>(() => {
    if (!data) return [1, 2, 3, 4, 5]
    const set = new Set<DiaSemanaId>([1, 2, 3, 4, 5])
    for (const a of data.aulas) set.add(a.dia)
    return Array.from(set).sort((a, b) => a - b) as DiaSemanaId[]
  }, [data])

  const bgMain = dark ? '#0b1120' : '#f1f5f9'
  const bgCard = dark ? '#111827' : '#ffffff'
  const bgInner = dark ? '#0f172a' : '#f8fafc'
  const textMain = dark ? '#f1f5f9' : '#0f172a'
  const textMuted = dark ? '#94a3b8' : '#475569'
  const borderCol = dark ? 'rgba(255,255,255,0.1)' : '#e2e8f0'

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: bgMain, color: textMain }}>
        <RefreshCw size={24} style={{ animation: 'spin 1s linear infinite' }} />
      </div>
    )
  }

  if (!data) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: bgMain, color: textMain, padding: 24, textAlign: 'center' }}>
        <div style={{ maxWidth: 440, padding: 28, borderRadius: 18, background: bgCard, border: `1px solid ${borderCol}` }}>
          <CalendarClock size={44} style={{ margin: '0 auto 16px', color: '#2563eb' }} />
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 8px' }}>Nenhum horário publicado</h1>
          <p style={{ fontSize: 14, color: textMuted }}>
            A coordenação ainda não publicou a grade horária oficial para este período.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100vh', background: bgMain, color: textMain, padding: '24px 16px' }}>
      <style>{`@media print { .no-print-pub { display: none !important; } body { background: white !important; } }`}</style>
      <div style={{ maxWidth: 1220, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* Header */}
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 14, padding: 20, borderRadius: 16, background: bgCard, border: `1px solid ${borderCol}`, boxShadow: dark ? 'none' : '0 2px 12px rgba(15,23,42,0.06)' }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#059669', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Grade Horária Oficial • Atualizada em Tempo Real
            </div>
            <h1 style={{ fontSize: 22, fontWeight: 900, margin: '4px 0 4px' }}>
              {data.nomeProjeto} ({data.anoLetivo})
            </h1>
            <div style={{ fontSize: 12, color: textMuted }}>
              Versão: {data.cenarioNome} • Publicado em {new Date(data.publicadoEm).toLocaleString('pt-BR')}
            </div>
          </div>

          <div className="no-print-pub" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => {
                setTipo('turmas')
                setSelId('')
              }}
              style={{
                padding: '8px 14px',
                borderRadius: 10,
                border: `1px solid ${tipo === 'turmas' ? '#2563eb' : borderCol}`,
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                background: tipo === 'turmas' ? '#2563eb' : bgInner,
                color: tipo === 'turmas' ? 'white' : textMain,
              }}
            >
              <Users size={15} /> Horário das Turmas
            </button>
            <button
              type="button"
              onClick={() => {
                setTipo('professores')
                setSelId('')
              }}
              style={{
                padding: '8px 14px',
                borderRadius: 10,
                border: `1px solid ${tipo === 'professores' ? '#2563eb' : borderCol}`,
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                background: tipo === 'professores' ? '#2563eb' : bgInner,
                color: tipo === 'professores' ? 'white' : textMain,
              }}
            >
              <UserCheck size={15} /> Horário dos Professores
            </button>
            <button
              type="button"
              onClick={() => setDark(d => !d)}
              title={dark ? 'Modo Claro' : 'Modo Escuro'}
              style={{
                padding: '8px 10px',
                borderRadius: 10,
                border: `1px solid ${borderCol}`,
                cursor: 'pointer',
                background: bgInner,
                color: textMain,
                display: 'flex',
                alignItems: 'center',
              }}
            >
              {dark ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              style={{
                padding: '8px 14px',
                borderRadius: 10,
                border: `1px solid ${borderCol}`,
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: 13,
                background: bgInner,
                color: textMain,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Printer size={15} /> Imprimir
            </button>
          </div>
        </div>

        {/* Filtros */}
        <div className="no-print-pub" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 250px', maxWidth: 340 }}>
            <Search size={14} style={{ position: 'absolute', left: 12, top: 13, color: textMuted }} />
            <input
              value={busca}
              onChange={e => setBusca(e.target.value)}
              placeholder={tipo === 'turmas' ? 'Buscar turma ou sede...' : 'Buscar professor...'}
              style={{
                width: '100%',
                padding: '10px 12px 10px 34px',
                borderRadius: 10,
                background: bgCard,
                border: `1px solid ${borderCol}`,
                color: textMain,
                fontSize: 13,
              }}
            />
          </div>
          {tipo === 'turmas' && data.sedes.length > 1 && (
            <select
              value={sedeId}
              onChange={e => setSedeId(e.target.value)}
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: bgCard,
                border: `1px solid ${borderCol}`,
                color: textMain,
                fontSize: 13,
              }}
            >
              <option value="todas">Todas as Sedes</option>
              {data.sedes.map(s => (
                <option key={s.id} value={s.id}>{s.nome}</option>
              ))}
            </select>
          )}
          <select
            value={selId}
            onChange={e => setSelId(e.target.value)}
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              background: bgCard,
              border: `1px solid ${borderCol}`,
              color: textMain,
              fontSize: 13,
              minWidth: 220,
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
        </div>

        {/* Conteúdo: Turmas */}
        {tipo === 'turmas' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {turmasFiltradas.map(turma => {
              const aulasTurma = data.aulas.filter(a => a.turmaId === turma.id)
              return (
                <div key={turma.id} style={{ padding: 18, borderRadius: 16, background: bgCard, border: `1px solid ${borderCol}`, boxShadow: dark ? 'none' : '0 2px 10px rgba(15,23,42,0.04)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
                    <h2 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>{turma.nome}</h2>
                    <span style={{ fontSize: 12, color: textMuted, fontWeight: 600 }}>
                      {turma.unidadeNome} • Turno {turma.turno}
                    </span>
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 680 }}>
                      <thead>
                        <tr>
                          <th style={{ padding: '10px', textAlign: 'left', fontSize: 11, color: textMuted, borderBottom: `1px solid ${borderCol}` }}>Horário</th>
                          {turma.diasAtivos.map(d => (
                            <th key={d} style={{ padding: '10px', textAlign: 'center', fontSize: 12, color: textMain, borderBottom: `1px solid ${borderCol}` }}>
                              {DIAS_SEMANA_LABELS[d].completo}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {turma.faixas.map(fx => {
                          if (fx.tipo === 'intervalo') {
                            return (
                              <tr key={fx.id} style={{ background: dark ? 'rgba(245,158,11,0.1)' : '#fef3c7' }}>
                                <td style={{ padding: '8px 10px', fontSize: 11, color: dark ? '#fbbf24' : '#b45309', fontWeight: 700 }}>{fx.inicio}–{fx.fim}</td>
                                <td colSpan={turma.diasAtivos.length} style={{ textAlign: 'center', fontSize: 11, fontWeight: 800, letterSpacing: '0.35em', color: dark ? '#fbbf24' : '#b45309' }}>
                                  {fx.label?.toUpperCase() || 'INTERVALO'}
                                </td>
                              </tr>
                            )
                          }
                          return (
                            <tr key={fx.id} style={{ borderBottom: `1px solid ${borderCol}` }}>
                              <td style={{ padding: '10px', fontSize: 12, fontWeight: 700 }}>
                                <div>{fx.label || `${fx.ordem}ª`}</div>
                                <div style={{ fontSize: 11, color: textMuted }}>{fx.inicio}–{fx.fim}</div>
                              </td>
                              {turma.diasAtivos.map(d => {
                                const a = aulasTurma.find(item => item.dia === d && item.faixaId === fx.id)
                                return (
                                  <td key={d} style={{ padding: 6, textAlign: 'center' }}>
                                    {a ? (
                                      <div style={{ padding: '8px 6px', borderRadius: 10, background: `${a.cor}1a`, border: `1px solid ${a.cor}44` }}>
                                        <div style={{ fontSize: 12, fontWeight: 800, color: a.cor }}>{a.disciplinaNome}</div>
                                        <div style={{ fontSize: 11, color: textMain, marginTop: 2 }}>{a.professoresNomes.join(' + ')}</div>
                                        {a.ambienteNome && <div style={{ fontSize: 10, color: textMuted, marginTop: 2 }}>{a.ambienteNome}</div>}
                                      </div>
                                    ) : (
                                      <span style={{ color: textMuted, fontSize: 11 }}>—</span>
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
            })}
          </div>
        )}

        {/* Conteúdo: Professores */}
        {tipo === 'professores' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: 16 }}>
            {profsFiltrados.map(prof => {
              const profAulas = data.aulas.filter(a => a.professoresIds.includes(prof.id))
              if (profAulas.length === 0) return null
              return (
                <div key={prof.id} style={{ padding: 18, borderRadius: 16, background: bgCard, border: `1px solid ${borderCol}`, boxShadow: dark ? 'none' : '0 2px 10px rgba(15,23,42,0.04)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>{prof.nome}</h2>
                    <span style={{ fontSize: 12, color: textMuted, fontWeight: 700 }}>{profAulas.length} aula(s)/semana</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: `repeat(${diasProfSemana.length}, 1fr)`, gap: 8 }}>
                    {diasProfSemana.map(d => {
                      const list = profAulas.filter(a => a.dia === d).sort((a, b) => a.inicio.localeCompare(b.inicio))
                      return (
                        <div key={d} style={{ padding: 8, borderRadius: 10, background: bgInner, border: `1px solid ${borderCol}`, minHeight: 100 }}>
                          <div style={{ fontSize: 11, fontWeight: 800, textAlign: 'center', marginBottom: 6, color: textMuted }}>
                            {DIAS_SEMANA_LABELS[d].curto}
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {list.map(a => {
                              const tNome = data.turmas.find(t => t.id === a.turmaId)?.nome || a.turmaId
                              return (
                                <div key={a.id} style={{ padding: '5px 6px', borderRadius: 7, background: `${a.cor}1a`, border: `1px solid ${a.cor}44`, fontSize: 10 }}>
                                  <div style={{ fontWeight: 800, color: a.cor }}>{tNome}</div>
                                  <div>{a.disciplinaSigla} • {a.inicio}</div>
                                  {a.unidadeNome && <div style={{ color: textMuted, fontSize: 9 }}>{a.unidadeNome}</div>}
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
      </div>
    </div>
  )
}

export default function HorarioPublicoPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', background: '#f1f5f9' }} />}>
      <HorarioPublicoContent />
    </Suspense>
  )
}

'use client'

import React, { useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Cpu,
  Edit2,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react'
import { CenarioHorario, DiagnosticoGeral, HorarioProjeto, ParametrosOtimizador } from '@/lib/horario/types'
import { SolverProgress } from '@/lib/horario/solver'

interface Props {
  projeto: HorarioProjeto
  diagnostico: DiagnosticoGeral
  isGenerating: boolean
  progress: SolverProgress | null
  onChangeParams: (next: ParametrosOtimizador) => void
  onGenerate: () => void
  onStopGenerate: () => void
  onSelectCenario: (id: string) => void
  onRenameCenario: (id: string, nome: string) => void
  onDeleteCenario: (id: string) => void
  onNavigateTab: (tab: 'estrutura' | 'professores' | 'curriculo') => void
}

export function DiagnosticoGeradorTab({
  projeto,
  diagnostico,
  isGenerating,
  progress,
  onChangeParams,
  onGenerate,
  onStopGenerate,
  onSelectCenario,
  onRenameCenario,
  onDeleteCenario,
  onNavigateTab,
}: Props) {
  const p = projeto.parametros
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameText, setRenameText] = useState('')

  const toggleParam = (k: keyof ParametrosOtimizador) => {
    onChangeParams({ ...p, [k]: !p[k] })
  }

  const applyPreset = (preset: 'equilibrado' | 'zero_janelas' | 'flexivel') => {
    if (preset === 'equilibrado') {
      onChangeParams({
        ...p,
        eliminarJanelas: true,
        pesoJanelas: 90,
        eliminarAulasTriplas: true,
        priorizarGeminadas: true,
        respeitarPreferenciasProfessor: true,
        pesoPreferencias: 70,
        minimizarTrocaSede: true,
        modoFlexivelComMarcacao: false,
        esforcoOtimizacao: 'equilibrado',
      })
    } else if (preset === 'zero_janelas') {
      onChangeParams({
        ...p,
        eliminarJanelas: true,
        pesoJanelas: 100,
        concentrarDiasProfessor: true,
        minimizarTrocaSede: true,
        modoFlexivelComMarcacao: false,
        esforcoOtimizacao: 'profundo',
      })
    } else {
      onChangeParams({
        ...p,
        eliminarJanelas: true,
        pesoJanelas: 75,
        modoFlexivelComMarcacao: true,
        permitirGeminadaAposIntervalo: true,
        esforcoOtimizacao: 'equilibrado',
      })
    }
  }

  const mapEscopoToTab = (escopo: string): 'estrutura' | 'professores' | 'curriculo' => {
    if (escopo === 'professor') return 'professores'
    if (escopo === 'curriculo') return 'curriculo'
    return 'estrutura'
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* ROW 1: Diagnóstico Pré-Geração */}
      <div className="card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Activity size={17} style={{ color: 'var(--h-accent-green)' }} />
              Diagnóstico de Viabilidade Pré-Geração
            </h3>
            <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '4px 0 0' }}>
              Conferência matemática em tempo real antes de executar o gerador — clique para ir direto ao ajuste
            </p>
          </div>
          <div
            className={`badge ${
              diagnostico.status === 'viavel'
                ? 'badge-success'
                : diagnostico.status === 'atencao'
                ? 'badge-warning'
                : 'badge-danger'
            }`}
            style={{ fontSize: 12, padding: '6px 14px', fontWeight: 800 }}
          >
            {diagnostico.status === 'viavel' && 'Configuração Viável'}
            {diagnostico.status === 'atencao' && 'Atenção — Ajustes Recomendados'}
            {diagnostico.status === 'inviavel' && 'Inviável — Conflitos Detectados'}
            {' • '}
            {diagnostico.scoreViabilidade}%
          </div>
        </div>

        {/* Barras por Turno */}
        {diagnostico.porTurno.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))', gap: 12, marginBottom: 16 }}>
            {diagnostico.porTurno.map(t => {
              const pct = t.capacidade > 0 ? Math.min(100, Math.round((t.demanda / t.capacidade) * 100)) : 0
              const color = t.nivel === 'viavel' ? 'var(--h-accent-green)' : t.nivel === 'atencao' ? 'var(--h-accent-amber)' : 'var(--h-accent-red)'
              const border = t.nivel === 'viavel' ? 'var(--h-accent-green-border)' : t.nivel === 'atencao' ? 'var(--h-accent-amber-border)' : 'var(--h-accent-red-border)'
              return (
                <div
                  key={t.turno}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: 'hsl(var(--bg-elevated))',
                    border: `1px solid ${border}`,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontWeight: 800, fontSize: 13 }}>Turno {t.turno}</span>
                    <span style={{ fontSize: 11, fontWeight: 800, color }}>
                      {t.nivel === 'viavel' ? 'Viável' : t.nivel === 'atencao' ? 'Atenção' : 'Inviável'}
                    </span>
                  </div>
                  <div style={{ height: 7, borderRadius: 99, background: 'var(--h-track-bg)', overflow: 'hidden', marginBottom: 6 }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 99, transition: 'width 0.3s' }} />
                  </div>
                  <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>{t.mensagem}</div>
                </div>
              )
            })}
          </div>
        )}

        {/* Itens de Diagnóstico */}
        <div style={{ display: 'grid', gridAutoRows: 'max-content', gap: 8, maxHeight: 270, overflowY: 'auto', paddingRight: 4 }}>
          {diagnostico.itens.map(item => {
            const color = item.nivel === 'viavel' ? 'var(--h-accent-green)' : item.nivel === 'atencao' ? 'var(--h-accent-amber)' : 'var(--h-accent-red)'
            const bg = item.nivel === 'viavel' ? 'var(--h-accent-green-soft)' : item.nivel === 'atencao' ? 'var(--h-accent-amber-soft)' : 'var(--h-accent-red-soft)'
            const border = item.nivel === 'viavel' ? 'var(--h-accent-green-border)' : item.nivel === 'atencao' ? 'var(--h-accent-amber-border)' : 'var(--h-accent-red-border)'
            const Icon = item.nivel === 'viavel' ? CheckCircle2 : item.nivel === 'atencao' ? AlertTriangle : XCircle
            return (
              <div
                key={item.id}
                style={{
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: bg,
                  border: `1px solid ${border}`,
                  display: 'flex',
                  gap: 12,
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flex: 1 }}>
                  <Icon size={16} style={{ color, flexShrink: 0, marginTop: 2 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'hsl(var(--text-primary))' }}>{item.titulo}</div>
                    <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))', marginTop: 2 }}>{item.detalhe}</div>
                    {item.sugestao && (
                      <div style={{ fontSize: 11, color, fontWeight: 700, marginTop: 4 }}>Sugestão: {item.sugestao}</div>
                    )}
                  </div>
                </div>
                {item.nivel !== 'viavel' && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ fontSize: 11, flexShrink: 0 }}
                    onClick={() => onNavigateTab(mapEscopoToTab(item.escopo))}
                  >
                    Ajustar <ArrowRight size={12} />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* ROW 2: Parâmetros do Otimizador + Motor de Execução */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))', gap: 16 }}>
        <div className="card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            <h3 style={{ fontSize: 15, fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sliders size={17} style={{ color: 'var(--h-accent-purple)' }} />
              Parâmetros do Otimizador
            </h3>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary btn-sm" style={{ fontSize: 11 }} onClick={() => applyPreset('equilibrado')}>
                Padrão Escola
              </button>
              <button type="button" className="btn btn-secondary btn-sm" style={{ fontSize: 11 }} onClick={() => applyPreset('zero_janelas')}>
                Zero Janelas
              </button>
              <button type="button" className="btn btn-secondary btn-sm" style={{ fontSize: 11 }} onClick={() => applyPreset('flexivel')}>
                Modo Flexível
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              {
                key: 'eliminarJanelas' as const,
                title: 'Eliminação Máxima de Janelas',
                desc: 'Agrupa as aulas de cada professor no mesmo turno sem tempos vagos',
              },
              {
                key: 'eliminarAulasTriplas' as const,
                title: 'Eliminar Aulas Triplas (3+ seguidas)',
                desc: 'Limita automaticamente a no máximo 2 aulas da mesma disciplina por dia',
              },
              {
                key: 'priorizarGeminadas' as const,
                title: 'Priorizar Aulas Geminadas',
                desc: 'Mantém pares consecutivos para disciplinas configuradas com duplas',
              },
              {
                key: 'permitirGeminadaAposIntervalo' as const,
                title: 'Permitir Geminadas Cruzando o Recreio',
                desc: 'Ex: 3ª aula antes do intervalo + 4ª aula logo após',
              },
              {
                key: 'respeitarPreferenciasProfessor' as const,
                title: 'Otimizar Preferências dos Professores',
                desc: 'Prioriza os horários marcados com estrela pelos docentes',
              },
              {
                key: 'minimizarTrocaSede' as const,
                title: 'Minimizar Deslocamento Entre Sedes',
                desc: 'Concentra cada docente em uma única sede por turno',
              },
              {
                key: 'concentrarDiasProfessor' as const,
                title: 'Concentrar Dias do Professor',
                desc: 'Reduz a quantidade de dias na semana para docentes com poucas aulas',
              },
              {
                key: 'preferirPesadasPrimeirosHorarios' as const,
                title: 'Disciplinas Cognitivas nos Primeiros Horários',
                desc: 'Prioriza Matemática e Português nos primeiros tempos',
              },
              {
                key: 'modoFlexivelComMarcacao' as const,
                title: 'Modo Flexível com Marcação Colorida',
                desc: 'Se alguma restrição impedir 100% de encaixe, aloca marcando conflitos para ajuste manual',
              },
            ].map(item => (
              <label
                key={item.key}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: 'hsl(var(--bg-elevated))',
                  border: '1px solid hsl(var(--border-subtle))',
                  cursor: 'pointer',
                }}
              >
                <input type="checkbox" checked={Boolean(p[item.key])} onChange={() => toggleParam(item.key)} style={{ marginTop: 2 }} />
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700 }}>{item.title}</div>
                  <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>{item.desc}</div>
                </div>
              </label>
            ))}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 4 }}>
              <div>
                <label className="form-label">Esforço de Otimização</label>
                <select
                  className="form-input"
                  value={p.esforcoOtimizacao}
                  onChange={e => onChangeParams({ ...p, esforcoOtimizacao: e.target.value as any })}
                >
                  <option value="rapido">Rápido (~1–2s)</option>
                  <option value="equilibrado">Equilibrado (~3–5s)</option>
                  <option value="profundo">Profundo (~8–12s)</option>
                </select>
              </div>
              <div>
                <label className="form-label">Deslocamento Padrão (min)</label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  className="form-input"
                  value={p.tempoDeslocamentoPadraoMin}
                  onChange={e =>
                    onChangeParams({ ...p, tempoDeslocamentoPadraoMin: Math.max(0, parseInt(e.target.value || '0', 10)) })
                  }
                />
              </div>
            </div>
          </div>
        </div>

        {/* Motor de Execução & Cenários */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div
            className="card"
            style={{
              padding: 22,
              background: 'var(--h-accent-blue-soft)',
              border: '1px solid var(--h-accent-blue-border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 14,
                  background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
                  color: 'white',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Cpu size={22} />
              </div>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>Motor Combinatório + Otimizador</h3>
                <p style={{ fontSize: 12, color: 'hsl(var(--text-secondary))', margin: '3px 0 0' }}>
                  Backtracking MRV/LCV + Simulated Annealing preservando aulas travadas
                </p>
              </div>
            </div>

            {isGenerating && progress ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
                  <span>{progress.mensagem}</span>
                  <span>{progress.progressoPct}%</span>
                </div>
                <div style={{ height: 10, borderRadius: 99, background: 'var(--h-track-bg)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${progress.progressoPct}%`,
                      height: '100%',
                      background: 'linear-gradient(90deg, #2563eb, #059669)',
                      transition: 'width 0.2s',
                    }}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, fontSize: 11 }}>
                  <div className="badge badge-primary">Score: {progress.melhorScore}%</div>
                  <div className="badge badge-success">Aloc.: {progress.aulasAlocadas}/{progress.totalAulas}</div>
                  <div className="badge badge-warning">Janelas: {progress.janelas}</div>
                  <div className="badge badge-danger">Choques: {progress.choques}</div>
                </div>
                <button type="button" className="btn btn-danger" onClick={onStopGenerate}>
                  <Square size={14} /> Parar e Aplicar Melhor Solução
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-lg"
                style={{ width: '100%', justifyContent: 'center', fontWeight: 800 }}
                onClick={onGenerate}
              >
                <Zap size={18} /> Gerar Novo Horário Automático
              </button>
            )}
          </div>

          {/* Cenários Gerados */}
          <div className="card" style={{ padding: 20 }}>
            <h4 style={{ fontSize: 14, fontWeight: 800, margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={15} style={{ color: 'var(--h-accent-amber)' }} />
              Cenários & Versões Salvas ({projeto.cenarios.length})
            </h4>

            {projeto.cenarios.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                Nenhum cenário gerado ainda. Clique em <strong>Gerar Novo Horário Automático</strong> acima.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {projeto.cenarios.map((cen: CenarioHorario) => {
                  const active = cen.id === projeto.cenarioAtivoId
                  return (
                    <div
                      key={cen.id}
                      style={{
                        padding: 12,
                        borderRadius: 12,
                        background: active ? 'var(--h-accent-blue-soft)' : 'hsl(var(--bg-elevated))',
                        border: active ? '1.5px solid var(--h-accent-blue-border)' : '1px solid hsl(var(--border-subtle))',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          {renamingId === cen.id ? (
                            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                              <input
                                autoFocus
                                className="form-input"
                                style={{ padding: '3px 8px', fontSize: 12, width: 175 }}
                                value={renameText}
                                onChange={e => setRenameText(e.target.value)}
                                onKeyDown={e => {
                                  if (e.key === 'Enter' && renameText.trim()) {
                                    onRenameCenario(cen.id, renameText.trim())
                                    setRenamingId(null)
                                  }
                                  if (e.key === 'Escape') setRenamingId(null)
                                }}
                              />
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                style={{ padding: '3px 6px' }}
                                onClick={() => {
                                  if (renameText.trim()) onRenameCenario(cen.id, renameText.trim())
                                  setRenamingId(null)
                                }}
                              >
                                <Check size={12} />
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontSize: 13, fontWeight: 800 }}>{cen.nome}</span>
                          )}
                          {active && <span className="badge badge-primary" style={{ fontSize: 10 }}>Em Edição</span>}
                          {cen.publicado && <span className="badge badge-success" style={{ fontSize: 10 }}>Publicado</span>}
                        </div>
                        <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', marginTop: 4, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <span>Score: <strong>{cen.metricas.scoreGeral}%</strong></span>
                          <span>• {cen.metricas.totalAulasAlocadas}/{cen.metricas.totalAulasPrevistas} aulas</span>
                          <span>• {cen.metricas.choquesProfessor} choques</span>
                          <span>• {cen.metricas.totalJanelasProfessores} janelas</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {!active && (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSelectCenario(cen.id)}>
                            Abrir
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon btn-sm"
                          onClick={() => {
                            setRenamingId(cen.id)
                            setRenameText(cen.nome)
                          }}
                          title="Renomear cenário"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon btn-sm"
                          style={{ color: 'var(--h-accent-red)' }}
                          onClick={() => onDeleteCenario(cen.id)}
                          title="Excluir cenário"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

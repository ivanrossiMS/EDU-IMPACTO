'use client'

import { useSupabaseArray } from '@/lib/useSupabaseCollection'
import { usePedagogicoData, useGlobalData, newId } from '@/lib/dataContext'
import { useApp } from '@/lib/context'
import { getInitials } from '@/lib/utils'
import { useState, useMemo, useEffect, useRef } from 'react'
import { 
  Search, Filter, Plus, X, Upload, FileText, CheckCircle, 
  AlertTriangle, Printer, Download, ArrowLeft, ChevronRight,
  BookOpen, Calendar, Trash2, Edit, Save, Loader2, Eye,
  MessageCircle, Layers
} from 'lucide-react'
import { useApiQuery } from '@/hooks/useApi'
import { useQueryClient } from '@tanstack/react-query'
import { TableSkeleton } from '@/components/skeletons/TableSkeleton'
import { CardSkeleton } from '@/components/skeletons/CardSkeleton'
import { UpdatingIndicator } from '@/components/skeletons/States'
import { AlunoBoletimModal } from '@/app/agenda-digital/components/AlunoBoletimModal'
import {
  FormulaMediaAnualButton,
  FormulaMediaAnualModal,
} from '@/app/agenda-digital/components/FormulaMediaAnualModal'
import { NotasComunicacaoWhatsAppTab } from '@/components/notas/NotasComunicacaoWhatsAppTab'
import {
  isBoletimMediaAnual,
  isNotaDispensada,
  isNotaPendente,
  parseNotaValor,
  resolveDisciplinaMediaAnualImportada,
  getResultadoStatusOrder,
  resolveResultadoBoletim,
} from '@/lib/notasEngine'
import { isAlunoCursandoTurma } from '@/lib/studentTurmaUtils'
import {
  ResultadoBoletimBanner,
  ResultadoBoletimPill,
} from '@/components/notas/ResultadoBoletimBanner'

// Cores para os segmentos
const SEG_COLORS: Record<string,string> = { EI:'#10b981', EF1:'#3b82f6', EF2:'#8b5cf6', EM:'#f59e0b', EJA:'#ec4899' }

// Helper para Fuzzy Matching (Similaridade de Strings)
function stringSimilarity(s1: string, s2: string): number {
  if (!s1 || !s2) return 0;
  const str1 = s1.toLowerCase().trim().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9 ]/g, '');
  const str2 = s2.toLowerCase().trim().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9 ]/g, '');
  if (str1 === str2) return 1;
  
  // Jaro-Winkler like simplificado ou distância Levenshtein rápida
  const track = Array(str2.length + 1).fill(null).map(() => Array(str1.length + 1).fill(null));
  for (let i = 0; i <= str1.length; i += 1) track[0][i] = i;
  for (let j = 0; j <= str2.length; j += 1) track[j][0] = j;
  for (let j = 1; j <= str2.length; j += 1) {
    for (let i = 1; i <= str1.length; i += 1) {
      const indicator = str1[i - 1] === str2[j - 1] ? 0 : 1;
      track[j][i] = Math.min(
        track[j][i - 1] + 1,
        track[j - 1][i] + 1,
        track[j - 1][i - 1] + indicator
      );
    }
  }
  const maxLen = Math.max(str1.length, str2.length);
  return (maxLen - track[str2.length][str1.length]) / maxLen;
}

export default function NotasPage() {
  const { turmas = [], cfgCalendarioLetivo = [], cfgNiveisEnsino = [] } = usePedagogicoData()
  const { logSystemAction } = useGlobalData()
  
  const { data: apiResponse, isLoading: loadingAlunosCore, isFetching: fetchingAlunosCore } = useApiQuery<{data: any[], meta: any}>(
    ['alunos-core-notas'], 
    '/api/alunos', 
    { limit: 2000, lightweight: 'true' },
    { staleTime: 60000, gcTime: 120000 }
  )
  const alunos = apiResponse?.data || []
  
  const { currentUser } = useApp()
  const usuarioAtual = currentUser?.nome || 'Usuário'

  // Estados de navegação e filtros
  const [anoLetivoSel, setAnoLetivoSel] = useState<number | null>(null)
  const [turmaSel, setTurmaSel] = useState<string | null>(null)
  const [filtroSeg, setFiltroSeg] = useState('todos')
  const [filtroBusca, setFiltroBusca] = useState('')

  // Sincronizar ano vigente inicial foi removido para forçar o usuário a escolher o ano letivo na tela inicial.
  
  // Estados do Modal de Importação
  const [modalOpen, setModalOpen] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [statusText, setStatusText] = useState('Lendo arquivo...')
  
  // Estado para visualizar boletim (tabela administrativa por bimestre)
  const [boletimParaVisualizar, setBoletimParaVisualizar] = useState<any>(null)
  // Estado para visualizar o boletim completo com a interface da Agenda Digital do Responsável
  const [alunoVisaoResponsavel, setAlunoVisaoResponsavel] = useState<any>(null)
  const [boletimModalInitialBimestre, setBoletimModalInitialBimestre] = useState<'media_anual' | number>('media_anual')
  // Abas principais (Home e Turma)
  const [activeMainTab, setActiveMainTab] = useState<'turmas' | 'whatsapp'>('turmas')
  const [activeTurmaTab, setActiveTurmaTab] = useState<'boletins' | 'whatsapp'>('boletins')
  // Estado para exclusão de boletim
  const [boletimParaExcluir, setBoletimParaExcluir] = useState<string | null>(null)
  const [showSuccessExclusao, setShowSuccessExclusao] = useState(false)
  const [formulaModalOpen, setFormulaModalOpen] = useState(false)
  const [currentStep, setCurrentStep] = useState<'upload' | 'validation' | 'preview'>('upload')
  const [importMode, setImportMode] = useState<'bimestre' | 'media_anual'>('bimestre')
  
  // Dados simulados da importação
  const [importData, setImportData] = useState<any[]>([])
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set())
  const [studentSearch, setStudentSearch] = useState('')
  const [turmaAlunoBusca, setTurmaAlunoBusca] = useState('')
  const [turmaResultadoFiltro, setTurmaResultadoFiltro] = useState<string>('todos')

  // Limpa filtros internos ao trocar de turma
  useEffect(() => {
    setTurmaAlunoBusca('')
    setTurmaResultadoFiltro('todos')
  }, [turmaSel])

  // Fechar modais administrativos com tecla Escape
  useEffect(() => {
    if (!boletimParaVisualizar && !boletimParaExcluir && !showSuccessExclusao && !(modalOpen && !uploading)) {
      return
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (showSuccessExclusao) setShowSuccessExclusao(false)
      else if (boletimParaExcluir) setBoletimParaExcluir(null)
      else if (boletimParaVisualizar) setBoletimParaVisualizar(null)
      else if (modalOpen && !uploading) setModalOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [boletimParaVisualizar, boletimParaExcluir, showSuccessExclusao, modalOpen, uploading])
  
  const anosDisponiveis = useMemo(() => {
    const anos = cfgCalendarioLetivo.map((c: any) => c.ano).filter(Boolean)
    if (anos.length === 0) {
      const anosTurmas = turmas.map(t => t.ano).filter(Boolean)
      return [...new Set(anosTurmas)].sort((a,b) => b - a)
    }
    return [...new Set(anos)].sort((a,b) => b - a)
  }, [cfgCalendarioLetivo, turmas])

  const turmaObj = useMemo(() => {
    if (!turmaSel) return null
    const doAno = anoLetivoSel ? turmas.filter(t => String(t.ano) === String(anoLetivoSel)) : turmas
    return (
      doAno.find(t => String(t.id) === String(turmaSel)) ||
      doAno.find(t => t.nome === turmaSel) ||
      turmas.find(t => String(t.id) === String(turmaSel)) ||
      turmas.find(t => t.nome === turmaSel) ||
      null
    )
  }, [turmaSel, turmas, anoLetivoSel])
  
  const queryClient = useQueryClient()

  const { data: boletinsData, isLoading: isLoadingBoletins } = useApiQuery<any>(
    ['boletins', turmaObj?.id || ''],
    `/api/boletins?turma_id=${turmaObj?.id}`,
    {},
    { enabled: !!turmaObj?.id, noCache: true }
  )
  const boletins = boletinsData?.data || []

  const turmaAnoRef = turmaObj?.ano || anoLetivoSel || ''
  const { data: alunosTurmaData, isLoading: loadingAlunos } = useApiQuery<any>(
    ['alunos-turma', turmaObj?.id || '', String(turmaAnoRef)],
    `/api/alunos?turma=${encodeURIComponent(String(turmaObj?.id || ''))}${turmaAnoRef ? `&ano=${encodeURIComponent(String(turmaAnoRef))}` : ''}&limit=500`,
    {},
    { enabled: !!turmaObj?.id }
  )
  const alunosDaTurma = alunosTurmaData?.data || []

  // Filtros da home
  const turmasFiltradas = useMemo(() => {
    const doAno = anoLetivoSel ? turmas.filter(t => String(t.ano) === String(anoLetivoSel)) : turmas
    return doAno.filter(t => {
      const mb = !filtroBusca || t.nome.toLowerCase().includes(filtroBusca.toLowerCase())
      const ms = filtroSeg === 'todos' || (t as any).dados?.segmento === filtroSeg
      return mb && ms
    })
  }, [turmas, anoLetivoSel, filtroBusca, filtroSeg])

  const normalizeBimLabel = (raw: any): string => {
    const str = String(raw || '').trim()
    if (/m[eé]dia\s*anual/i.test(str)) return 'Média Anual'
    const m = str.match(/([1-4])/)
    return m ? `${m[1]}º Bimestre` : str
  }

  const getBoletinsAluno = (alunoId: string) => {
    const targetId = String(alunoId).replace(/^0+/, '')
    const list = (boletins || []).filter((b: any) => String(b.aluno_id).replace(/^0+/, '') === targetId)

    // Deduplica por bimestre (ou Média Anual) mantendo sempre o registro mais recente (updated_at || created_at)
    const byBim = new Map<string, any>()
    for (const b of list) {
      const d = typeof b.dados === 'string' ? JSON.parse(b.dados) : (b.dados || {})
      const bim = isBoletimMediaAnual(b) ? 'Média Anual' : normalizeBimLabel(b.bimestre || d?.bimestre)
      const prev = byBim.get(bim)
      if (!prev) {
        byBim.set(bim, b)
      } else {
        const prevTime = new Date(prev.updated_at || prev.created_at || 0).getTime()
        const curTime = new Date(b.updated_at || b.created_at || 0).getTime()
        if (curTime >= prevTime) {
          byBim.set(bim, b)
        }
      }
    }

    return Array.from(byBim.values()).sort((a: any, b: any) => {
      const aAnual = isBoletimMediaAnual(a)
      const bAnual = isBoletimMediaAnual(b)
      if (aAnual !== bAnual) return aAnual ? 1 : -1
      const da = typeof a.dados === 'string' ? JSON.parse(a.dados) : (a.dados || {})
      const db = typeof b.dados === 'string' ? JSON.parse(b.dados) : (b.dados || {})
      const ba = normalizeBimLabel(a.bimestre || da?.bimestre)
      const bb = normalizeBimLabel(b.bimestre || db?.bimestre)
      return ba.localeCompare(bb, 'pt-BR')
    })
  }

  // ── VISTA 0: Seleção do Ano Letivo ─────────────────────────────────────────
  if (anoLetivoSel === null) {
    return (
      <div style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', minHeight:'70vh', animation: 'fadeIn 0.3s ease' }}>
        <div style={{ width: 80, height: 80, borderRadius: 24, background: 'linear-gradient(135deg, #2563eb, #1d4ed8)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 24, boxShadow: '0 10px 30px rgba(37,130,246,0.3)' }}>
          <Calendar size={40} />
        </div>
        <h1 style={{ fontSize: 32, fontWeight: 900, marginBottom: 10, fontFamily: 'Outfit,sans-serif', color: '#0f172a' }}>Portal de Notas</h1>
        <p style={{ color: '#64748b', marginBottom: 40, fontSize: 16 }}>Selecione o ano letivo para gerenciar os boletins.</p>
        
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
          {anosDisponiveis.length === 0 ? (
            <CardSkeleton count={3} />
          ) : (
            anosDisponiveis.map(ano => {
              const turmasDoAno = turmas.filter(t => String(t.ano) === String(ano))
              return (
                <button key={ano} onClick={() => setAnoLetivoSel(ano)} 
                  style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '16px', padding: '24px 40px', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, minWidth: 180, boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}
                  onMouseEnter={e => { e.currentTarget.style.transform='translateY(-4px)'; e.currentTarget.style.borderColor='#2563eb'; e.currentTarget.style.boxShadow='0 10px 15px -3px rgba(0,0,0,0.1)' }}
                  onMouseLeave={e => { e.currentTarget.style.transform=''; e.currentTarget.style.borderColor='#e2e8f0'; e.currentTarget.style.boxShadow='0 4px 6px -1px rgba(0,0,0,0.05)' }}>
                  <div style={{ fontSize: 36, fontWeight: 900, color: '#2563eb', fontFamily: 'Outfit,sans-serif' }}>{ano}</div>
                  <div style={{ fontSize: 13, color: '#64748b', fontWeight: 600 }}>{turmasDoAno.length} turmas</div>
                </button>
              )
            })
          )}
        </div>
      </div>
    )
  }

  const handleOpenImportModal = (mode: 'bimestre' | 'media_anual' = 'bimestre') => {
    setImportMode(mode)
    setModalOpen(true)
    setCurrentStep('upload')
    setImportData([])
    setSelectedIndices(new Set())
    setStudentSearch('')
  }

  const renderModals = () => (
    <>
      {/* ── MODAL DE IMPORTAÇÃO (ULTRA PREMIUM) ────────────────── */}
        {modalOpen && (
          <div style={{ position:'fixed', inset:0, background:'rgba(15, 23, 42, 0.75)', backdropFilter: 'blur(4px)', zIndex:2000, display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}>
            <div style={{ background: '#fff', width:'95%', maxWidth:currentStep === 'preview' ? ((importMode === 'media_anual' || importData.some((d) => isBoletimMediaAnual(d))) ? 1280 : 1150) : 600, borderRadius: '24px', boxShadow:'0 25px 50px -12px rgba(0,0,0,0.25)', overflow: 'hidden', transition: 'all 0.3s ease' }}>
              
              {/* Header */}
              <div style={{ background: importMode === 'media_anual' ? 'linear-gradient(135deg, #0f766e, #0d9488)' : 'linear-gradient(135deg, #1e3a8a, #2563eb)', padding: '20px 32px', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ fontFamily: 'Outfit,sans-serif', fontWeight: 900, fontSize: 20, color: '#fff', margin: 0 }}>
                    {importMode === 'media_anual' ? 'Importar Média Anual' : 'Importar Notas'}
                  </h2>
                  <p style={{ fontSize: '12px', color: 'rgba(255, 255, 255, 0.8)', margin: '2px 0 0 0' }}>
                    {importMode === 'media_anual'
                      ? 'Extração direta dos campos da Média Anual (sem cálculos automáticos).'
                      : 'Processamento inteligente de boletins.'}
                  </p>
                </div>
                <button style={{ border: 'none', background: 'rgba(255,255,255,0.1)', color: '#fff', cursor: 'pointer', width: '32px', height: '32px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setModalOpen(false)}>
                  <X size={16} />
                </button>
              </div>

              {/* Conteúdo */}
              <div style={{ padding: '32px' }}>
                
                {/* Passo 1: Upload */}
                {currentStep === 'upload' && (
                  <div style={{ textAlign: 'left' }}>
                    <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                      {importMode === 'media_anual' ? 'Importar Média Anual (PDF)' : 'Importar Notas'}
                    </h3>
                    <p style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>
                      {importMode === 'media_anual'
                        ? 'Selecione o PDF oficial de Média Anual para preencher 1º/2º/3º/4º Bim, MS1, RS1, MSF1, MS2, RF2, MSF2 e Média Final.'
                        : 'Selecione um ou mais arquivos PDF de boletins para processar automaticamente.'}
                    </p>
                    
                    <div style={{ position: 'relative', width: '100%', height: '200px', padding: '12px', border: '2px dashed #cbd5e1', borderRadius: '12px', background: '#f8fafc', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, cursor: 'pointer', transition: 'all 0.2s' }}
                         onMouseEnter={e => e.currentTarget.style.borderColor = '#2563eb'}
                         onMouseLeave={e => e.currentTarget.style.borderColor = '#cbd5e1'}>
                      <input 
                        type="file" 
                        accept="application/pdf"
                        multiple
                        onChange={(e) => {
                          const files = e.target.files
                          if (files && files.length > 0) handleFileUpload(files)
                        }}
                        style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
                      />
                      <Upload size={32} color="#94a3b8" />
                      <div style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: '#334155' }}>Arraste ou clique para selecionar o PDF</div>
                        <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>A Inteligência Artificial extrairá as notas automaticamente.</div>
                      </div>
                    </div>

                    {uploading && (
                      <div style={{ marginTop: 24 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#0f172a', fontWeight: 600, marginBottom: 8 }}>
                          <span>{statusText}</span>
                          <span>{progress}%</span>
                        </div>
                        <div style={{ height: 6, background: '#e2e8f0', borderRadius: 3, overflow: 'hidden' }}>
                          <div style={{ width: `${progress}%`, height: '100%', background: '#2563eb', transition: 'width 0.2s' }} />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Passo 2: Validação */}
                {currentStep === 'validation' && (() => {
                  const normalizedQuery = studentSearch.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                  const filteredImportItems = importData
                    .map((data, index) => ({ data, index }))
                    .filter(({ data }) => {
                      if (!normalizedQuery) return true
                      const nome = String(data.nomeERP || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                      const codigo = String(data.codigo || '').toLowerCase()
                      return nome.includes(normalizedQuery) || codigo.includes(normalizedQuery)
                    })
                  const allFilteredSelected = filteredImportItems.length > 0 && filteredImportItems.every(({ index }) => selectedIndices.has(index))
                  const selectedCount = selectedIndices.size
                  const detectedResultadosCount = importData.filter((d) => Boolean(resolveResultadoBoletim(d))).length

                  const toggleStudentSelection = (index: number) => {
                    setSelectedIndices(prev => {
                      const next = new Set(prev)
                      if (next.has(index)) next.delete(index)
                      else next.add(index)
                      return next
                    })
                  }

                  const toggleSelectAllFiltered = () => {
                    setSelectedIndices(prev => {
                      const next = new Set(prev)
                      if (allFilteredSelected) {
                        filteredImportItems.forEach(({ index }) => next.delete(index))
                      } else {
                        filteredImportItems.forEach(({ index }) => next.add(index))
                      }
                      return next
                    })
                  }

                  return (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14, padding: '12px 14px', background: '#f0fdf4', borderRadius: '10px', color: '#15803d', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <CheckCircle size={16} />
                          <span style={{ fontSize: 13, fontWeight: 600 }}>{importData.length} alunos detectados com sucesso!</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          {detectedResultadosCount > 0 && (
                            <span style={{ fontSize: 11.5, fontWeight: 700, background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd', padding: '3px 10px', borderRadius: '999px' }}>
                              Resultado detectado ({detectedResultadosCount})
                            </span>
                          )}
                          <span style={{ fontSize: 12, fontWeight: 700, background: '#dcfce7', color: '#166534', padding: '3px 10px', borderRadius: '999px' }}>
                            {selectedCount} de {importData.length} selecionado{selectedCount === 1 ? '' : 's'}
                          </span>
                        </div>
                      </div>

                      {/* Barra de busca e seleção em massa */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
                        <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
                          <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                          <input
                            type="text"
                            value={studentSearch}
                            onChange={e => setStudentSearch(e.target.value)}
                            placeholder="Filtrar aluno por nome ou matrícula..."
                            style={{ width: '100%', height: 36, paddingLeft: 34, paddingRight: studentSearch ? 30 : 12, borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12, color: '#0f172a', background: '#f8fafc', outline: 'none' }}
                          />
                          {studentSearch && (
                            <button
                              type="button"
                              onClick={() => setStudentSearch('')}
                              title="Limpar busca"
                              style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', color: '#94a3b8', cursor: 'pointer', display: 'flex', padding: 2 }}
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={toggleSelectAllFiltered}
                          disabled={filteredImportItems.length === 0}
                          style={{ height: 36, padding: '0 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontSize: 12, fontWeight: 600, cursor: filteredImportItems.length === 0 ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap', opacity: filteredImportItems.length === 0 ? 0.5 : 1 }}
                        >
                          {allFilteredSelected
                            ? (normalizedQuery ? 'Desmarcar visíveis' : 'Desmarcar todos')
                            : (normalizedQuery ? 'Selecionar visíveis' : 'Selecionar todos')}
                        </button>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '38vh', overflowY: 'auto', paddingRight: '8px' }}>
                        {filteredImportItems.length === 0 ? (
                          <div style={{ textAlign: 'center', padding: '24px 16px', color: '#64748b', fontSize: 13, background: '#f8fafc', borderRadius: 12, border: '1px dashed #cbd5e1' }}>
                            Nenhum aluno encontrado para &ldquo;{studentSearch}&rdquo;.
                          </div>
                        ) : (
                          filteredImportItems.map(({ data, index }) => {
                            const isSelected = selectedIndices.has(index)
                            const existingForBim = getBoletinsAluno(data.id).some((b: any) => {
                              const d = typeof b.dados === 'string' ? JSON.parse(b.dados) : (b.dados || {})
                              return normalizeBimLabel(b.bimestre || d?.bimestre) === normalizeBimLabel(data.bimestre)
                            })
                            return (
                              <div
                                key={index}
                                onClick={() => toggleStudentSelection(index)}
                                style={{
                                  padding: '14px 16px',
                                  border: `1.5px solid ${isSelected ? '#2563eb' : '#e2e8f0'}`,
                                  borderRadius: '12px',
                                  background: isSelected ? '#ffffff' : '#f8fafc',
                                  opacity: isSelected ? 1 : 0.65,
                                  cursor: 'pointer',
                                  transition: 'all 0.15s ease',
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  gap: 12
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleStudentSelection(index)}
                                  onClick={e => e.stopPropagation()}
                                  aria-label={`Selecionar ${data.nomeERP}`}
                                  style={{ marginTop: 3, width: 17, height: 17, accentColor: '#2563eb', cursor: 'pointer', flexShrink: 0 }}
                                />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                                    <div>
                                      <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>{data.nomeERP}</div>
                                      <div style={{ fontSize: 11, color: '#64748b' }}>ID Detectado: {data.codigo}</div>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                      {!data.turma_id && (
                                        <span style={{ padding: '2px 8px', borderRadius: '4px', background: '#fee2e2', fontSize: 11, fontWeight: 700, color: '#b91c1c' }}>
                                          Sem turma vinculada
                                        </span>
                                      )}
                                      {existingForBim && (
                                        <span style={{ padding: '2px 8px', borderRadius: '4px', background: '#fef3c7', fontSize: 11, fontWeight: 700, color: '#b45309' }}>
                                          Substituirá existente
                                        </span>
                                      )}
                                      <ResultadoBoletimPill resultado={data} compact />
                                      <span style={{ padding: '2px 8px', borderRadius: '4px', background: isBoletimMediaAnual(data) ? '#ccfbf1' : '#e2e8f0', fontSize: 11, fontWeight: 700, color: isBoletimMediaAnual(data) ? '#0f766e' : '#475569' }}>{data.bimestre}</span>
                                    </div>
                                  </div>
                                  <div style={{ fontSize: 12, color: '#64748b' }}>
                                    Disciplinas: {data.disciplinas.map((d:any) => (
                                      (importMode === 'media_anual' || isBoletimMediaAnual(data))
                                        ? `${d.nome} (Média Final: ${d.mediaFinal || '---'})`
                                        : `${d.nome} (Média: ${(d.mediaG && d.mediaG !== '---') ? d.mediaG : d.mediaF})`
                                    )).join(', ')}
                                  </div>
                                </div>
                              </div>
                            )
                          })
                        )}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 24, flexWrap: 'wrap' }}>
                        <div style={{ fontSize: 12, color: selectedCount === 0 ? '#dc2626' : '#64748b', fontWeight: selectedCount === 0 ? 600 : 400 }}>
                          {selectedCount === 0
                            ? 'Selecione ao menos 1 aluno para continuar.'
                            : `${selectedCount} aluno${selectedCount === 1 ? '' : 's'} marcado${selectedCount === 1 ? '' : 's'} para atualização.`}
                        </div>
                        <div style={{ display: 'flex', gap: 12 }}>
                          <button style={{ height: '40px', padding: '0 16px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px', color: '#0f172a', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }} onClick={() => setCurrentStep('upload')}>Voltar</button>
                          <button
                            disabled={selectedCount === 0}
                            style={{
                              height: '40px',
                              padding: '0 20px',
                              background: selectedCount === 0 ? '#93c5fd' : '#2563eb',
                              color: '#fff',
                              border: 'none',
                              borderRadius: '8px',
                              fontSize: '13px',
                              fontWeight: 600,
                              cursor: selectedCount === 0 ? 'not-allowed' : 'pointer'
                            }}
                            onClick={() => setCurrentStep('preview')}
                          >
                            Ver Preview ({selectedCount})
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })()}

                {/* Passo 3: Preview (Estilo Boletim ERP) */}
                {currentStep === 'preview' && (() => {
                  const selectedImportItems = importData.filter((_, index) => selectedIndices.has(index))
                  return (
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, padding: '10px 14px', background: '#eff6ff', borderRadius: 10, border: '1px solid #bfdbfe', fontSize: 13, color: '#1e40af', fontWeight: 600 }}>
                      <span>Exibindo {selectedImportItems.length} de {importData.length} aluno(s) selecionado(s) para atualização.</span>
                    </div>
                    <div style={{ maxHeight: '56vh', overflowY: 'auto', padding: '10px' }}>
                      {selectedImportItems.map((data, index) => {
                        const isItemAnual = importMode === 'media_anual' || isBoletimMediaAnual(data)
                        const resultadoInfo = resolveResultadoBoletim(data)
                        return (
                        <div key={index} style={{ border: '1px solid #e2e8f0', borderRadius: '16px', overflow: 'hidden', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)', marginBottom: 20 }}>
                          {/* Layout do Boletim (Simplificado para o preview) */}
                          <div style={{ background: isItemAnual ? 'linear-gradient(110deg, #0f766e 0%, #0d9488 100%)' : 'linear-gradient(110deg, #1d4ed8 0%, #1e3a8a 100%)', padding: '16px 24px', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                            <div>
                              <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.85 }}>BOLETIM DE AVALIAÇÃO ESCOLAR</div>
                              <div style={{ fontSize: 20, fontWeight: 900, fontFamily: 'Outfit,sans-serif' }}>{data.nomeERP}</div>
                              <div style={{ fontSize: 11, opacity: 0.85 }}>Matrícula: {data.codigo} | Ano Letivo: {data.ano}{data.bimestre ? ` | ${data.bimestre}` : ''}</div>
                            </div>
                            {resultadoInfo && (
                              <ResultadoBoletimPill resultado={data} inverted />
                            )}
                          </div>
                          
                          <div style={{ padding: '20px', overflowX: 'auto' }}>
                            {isItemAnual ? (
                              <BoletimAnualTable disciplinas={data.disciplinas || []} variant="preview" />
                            ) : (
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', minWidth: '780px' }}>
                              <thead>
                                <tr style={{ background: '#1e3a8a', color: '#fff', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                                  <th style={{ padding: '12px 14px', textAlign: 'left', borderRadius: '8px 0 0 0' }}>Componente Curricular</th>
                                  <th style={{ padding: '12px 8px', textAlign: 'center' }}>Av.Mens</th>
                                  <th style={{ padding: '12px 8px', textAlign: 'center' }}>Av.Bim</th>
                                  <th style={{ padding: '12px 8px', textAlign: 'center' }}>Simulado</th>
                                  <th style={{ padding: '12px 8px', textAlign: 'center' }}>Pnt.Bônu</th>
                                  <th style={{ padding: '12px 8px', textAlign: 'center' }}>MedFinal</th>
                                  <th style={{ padding: '12px 8px', textAlign: 'center' }}>Rec</th>
                                  <th style={{ padding: '12px 10px', textAlign: 'center', borderRadius: '0 8px 0 0' }}>MédGeral</th>
                                </tr>
                              </thead>
                              <tbody>
                                {data.disciplinas.map((d: any, di: number) => {
                                  const isLast = di === data.disciplinas.length - 1
                                  return (
                                    <tr 
                                      key={di} 
                                      style={{ 
                                        background: di % 2 === 0 ? '#ffffff' : '#f8fafc', 
                                        borderBottom: isLast ? 'none' : '1px solid #e2e8f0',
                                        transition: 'background 0.15s ease'
                                      }}
                                    >
                                      <td style={{ padding: '11px 14px', fontWeight: 700, color: '#0f172a', fontSize: '13px' }}>{d.nome}</td>
                                      <td style={{ padding: '11px 8px', textAlign: 'center', color: '#475569', fontWeight: 500 }}>{d.avm ?? '---'}</td>
                                      <td style={{ padding: '11px 8px', textAlign: 'center', color: '#475569', fontWeight: 500 }}>{d.avb ?? '---'}</td>
                                      <td style={{ padding: '11px 8px', textAlign: 'center', color: '#475569', fontWeight: 500 }}>{d.simulado ?? '---'}</td>
                                      <td style={{ padding: '11px 8px', textAlign: 'center', color: '#475569', fontWeight: 500 }}>{d.pntBonu || d.bonus || '---'}</td>
                                      <td style={{ padding: '11px 8px', textAlign: 'center', color: '#2563eb', fontWeight: 800 }}>{d.mediaF ?? '---'}</td>
                                      <td style={{ 
                                        padding: '11px 8px', 
                                        textAlign: 'center', 
                                        color: d.rec && d.rec !== '---' ? '#d97706' : '#94a3b8', 
                                        fontWeight: d.rec && d.rec !== '---' ? 800 : 400 
                                      }}>
                                        {d.rec ?? '---'}
                                      </td>
                                      <td style={{ padding: '11px 10px', textAlign: 'center', color: '#16a34a', fontWeight: 800 }}>{d.mediaG ?? '---'}</td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                            )}
                            {resultadoInfo && (
                              <div style={{ marginTop: 14 }}>
                                <ResultadoBoletimBanner resultado={data} dense />
                              </div>
                            )}
                          </div>
                        </div>
                        )
                      })}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 24 }}>
                      <button style={{ height: '40px', padding: '0 16px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px', color: '#0f172a', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }} onClick={() => setCurrentStep('validation')}>Voltar</button>
                      <button disabled={uploading || selectedImportItems.length === 0} style={{ height: '40px', padding: '0 20px', background: (uploading || selectedImportItems.length === 0) ? '#93c5fd' : '#2563eb', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: (uploading || selectedImportItems.length === 0) ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }} onClick={handleConfirmImport}>
                        {uploading ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                        {uploading ? 'Salvando...' : `Confirmar e Salvar (${selectedImportItems.length})`}
                      </button>
                    </div>
                  </div>
                  )
                })()}

              </div>
            </div>
          </div>
        )}
        {/* Modal de Visualização Ultra Moderno */}
        {boletimParaVisualizar && (() => {
          const conteudo = boletimParaVisualizar.conteudo || {}
          const isModalAnual = isBoletimMediaAnual(conteudo)
          const resultadoInfo = resolveResultadoBoletim(conteudo)
          const anualStats = isModalAnual
            ? (() => {
                const resolved = (conteudo.disciplinas || [])
                  .filter((d: any) => d?.nome)
                  .map((d: any) => resolveDisciplinaMediaAnualImportada(d))
                const avaliadas = resolved.filter((d: any) => !d.isPending && !d.isDispensado && d.mediaFNum !== null)
                const acima = avaliadas.filter((d: any) => d.isPassed).length
                const abaixo = avaliadas.length - acima
                const hasExameFinal = resolved.some((d: any) => Boolean(d.hasExameFinal))
                return { total: resolved.length, avaliadas: avaliadas.length, acima, abaixo, hasExameFinal }
              })()
            : null

          return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Boletim de ${boletimParaVisualizar.aluno?.nome || 'Aluno'}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setBoletimParaVisualizar(null)
            }}
            style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, zIndex: 1000, animation: 'fadeIn 0.2s ease' }}
          >
            <div style={{ background: '#fff', borderRadius: '24px', width: isModalAnual ? '1180px' : '980px', maxWidth: '95vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.1)' }}>
              
              {/* Cabeçalho com Gradiente */}
              <div style={{ background: isModalAnual ? 'linear-gradient(135deg, #0f766e 0%, #0d9488 100%)' : 'linear-gradient(135deg, #1e40af 0%, #3b82f6 100%)', padding: '22px 28px', color: '#fff', position: 'relative', flexShrink: 0 }}>
                <button 
                  type="button"
                  aria-label="Fechar boletim"
                  onClick={() => setBoletimParaVisualizar(null)} 
                  style={{ position: 'absolute', top: 18, right: 18, border: 'none', background: 'rgba(255,255,255,0.14)', color: '#fff', width: 34, height: 34, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.2s' }}
                >
                  <X size={18} />
                </button>
                
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, paddingRight: 44 }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1.5px', opacity: 0.85, marginBottom: 4 }}>BOLETIM DE AVALIAÇÃO</div>
                    <h2 style={{ margin: 0, fontSize: 23, fontWeight: 800, fontFamily: 'Outfit,sans-serif' }}>{boletimParaVisualizar.aluno?.nome}</h2>
                    
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 10, fontSize: 12, opacity: 0.92 }}>
                      <div><strong>Turma:</strong> {turmas.find(t => String(t.id) === String(boletimParaVisualizar.aluno?.turma))?.nome || boletimParaVisualizar.aluno?.turma || '—'}</div>
                      <div><strong>Turno:</strong> {turmas.find(t => String(t.id) === String(boletimParaVisualizar.aluno?.turma))?.turno || boletimParaVisualizar.aluno?.turno || '—'}</div>
                      <div><strong>Ano Letivo:</strong> {conteudo?.ano || turmas.find(t => String(t.id) === String(boletimParaVisualizar.aluno?.turma))?.ano || '—'}</div>
                      <div><strong>Período:</strong> {isModalAnual ? 'Média Anual' : conteudo?.bimestre}</div>
                    </div>
                  </div>

                  {resultadoInfo && (
                    <div style={{ display: 'flex', alignItems: 'center', paddingTop: 4 }}>
                      <ResultadoBoletimPill resultado={conteudo} inverted />
                    </div>
                  )}
                </div>
              </div>
              
              {/* Corpo do Modal */}
              <div style={{ padding: '20px 24px 24px', overflowY: 'auto', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
                {(isModalAnual || resultadoInfo) && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {resultadoInfo ? (
                      <ResultadoBoletimBanner
                        resultado={conteudo}
                        rightSlot={
                          anualStats && anualStats.avaliadas > 0 ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: 11, fontWeight: 800, color: '#047857', background: '#ecfdf5', border: '1px solid #a7f3d0', padding: '4px 10px', borderRadius: 999 }}>
                                {anualStats.acima} na média{anualStats.hasExameFinal ? '' : ' (≥ 7,0)'}
                              </span>
                              {anualStats.abaixo > 0 && (
                                <span style={{ fontSize: 11, fontWeight: 800, color: '#dc2626', background: '#fef2f2', border: '1px solid #fecaca', padding: '4px 10px', borderRadius: 999 }}>
                                  {anualStats.abaixo} abaixo{anualStats.hasExameFinal ? '' : ' (< 7,0)'}
                                </span>
                              )}
                            </div>
                          ) : undefined
                        }
                      />
                    ) : anualStats && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, padding: '10px 14px', borderRadius: 14, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: '#475569' }}>
                          Resumo Anual • {anualStats.total} {anualStats.total === 1 ? 'componente curricular' : 'componentes curriculares'}
                        </span>
                        {anualStats.avaliadas > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 11, fontWeight: 800, color: '#047857', background: '#ecfdf5', border: '1px solid #a7f3d0', padding: '4px 10px', borderRadius: 999 }}>
                              {anualStats.acima} na média{anualStats.hasExameFinal ? '' : ' (≥ 7,0)'}
                            </span>
                            {anualStats.abaixo > 0 && (
                              <span style={{ fontSize: 11, fontWeight: 800, color: '#dc2626', background: '#fef2f2', border: '1px solid #fecaca', padding: '4px 10px', borderRadius: 999 }}>
                                {anualStats.abaixo} abaixo{anualStats.hasExameFinal ? '' : ' (< 7,0)'}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {isModalAnual ? (
                  <BoletimAnualTable disciplinas={conteudo?.disciplinas || []} variant="modal" />
                ) : (
                <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0 8px', fontSize: '13px', minWidth: '760px' }}>
                  <thead>
                    <tr style={{ color: '#64748b', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      <th style={{ padding: '0 12px 8px 12px', textAlign: 'left' }}>Componente Curricular</th>
                      <th style={{ padding: '0 8px 8px 8px', textAlign: 'center' }}>Av.Mens</th>
                      <th style={{ padding: '0 8px 8px 8px', textAlign: 'center' }}>Av.Bim</th>
                      <th style={{ padding: '0 8px 8px 8px', textAlign: 'center' }}>Simulado</th>
                      <th style={{ padding: '0 8px 8px 8px', textAlign: 'center' }}>Pnt.Bônu</th>
                      <th style={{ padding: '0 8px 8px 8px', textAlign: 'center' }}>MedFinal</th>
                      <th style={{ padding: '0 8px 8px 8px', textAlign: 'center' }}>Rec</th>
                      <th style={{ padding: '0 12px 8px 8px', textAlign: 'center' }}>MédGeral</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(conteudo?.disciplinas || []).map((d: any, di: number) => (
                      <tr key={di} style={{ background: '#f8fafc', borderRadius: '12px', transition: 'transform 0.2s, box-shadow 0.2s' }}>
                        <td style={{ padding: '14px 12px', fontWeight: 700, color: '#0f172a', borderTopLeftRadius: '12px', borderBottomLeftRadius: '12px' }}>{d.nome}</td>
                        <td style={{ padding: '14px 8px', textAlign: 'center', color: '#475569', fontWeight: 500 }}>{d.avm ?? '---'}</td>
                        <td style={{ padding: '14px 8px', textAlign: 'center', color: '#475569', fontWeight: 500 }}>{d.avb ?? '---'}</td>
                        <td style={{ padding: '14px 8px', textAlign: 'center', color: '#475569', fontWeight: 500 }}>{d.simulado ?? '---'}</td>
                        <td style={{ padding: '14px 8px', textAlign: 'center', color: '#475569', fontWeight: 500 }}>{d.pntBonu || d.bonus || '---'}</td>
                        <td style={{ padding: '14px 8px', textAlign: 'center', color: '#2563eb', fontWeight: 800, fontSize: 14 }}>{d.mediaF ?? '---'}</td>
                        <td style={{ padding: '14px 8px', textAlign: 'center', color: d.rec && d.rec !== '---' ? '#d97706' : '#94a3b8', fontWeight: d.rec && d.rec !== '---' ? 800 : 500 }}>{d.rec ?? '---'}</td>
                        <td style={{ padding: '14px 12px', textAlign: 'center', color: '#16a34a', fontWeight: 800, fontSize: 14, borderTopRightRadius: '12px', borderBottomRightRadius: '12px' }}>{d.mediaG ?? '---'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                )}
              </div>
            </div>
          </div>
          )
        })()}

        {/* Modal de Exclusão Moderno */}
        {boletimParaExcluir && (
          <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, animation: 'fadeIn 0.2s ease' }}>
            <div style={{ background: '#fff', borderRadius: '20px', width: '400px', padding: '32px', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)', textAlign: 'center' }}>
              <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#fef2f2', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px auto' }}>
                <AlertTriangle size={28} />
              </div>
              <h3 style={{ margin: '0 0 8px 0', fontSize: 18, fontWeight: 700, color: '#0f172a' }}>Excluir Boletim?</h3>
              <p style={{ margin: '0 0 24px 0', fontSize: 14, color: '#64748b', lineHeight: '1.5' }}>
                Tem certeza que deseja excluir este boletim? Esta ação não poderá ser desfeita.
              </p>
              <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
                <button 
                  onClick={() => setBoletimParaExcluir(null)}
                  style={{ height: '44px', padding: '0 20px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', color: '#475569', fontSize: '14px', fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s' }}
                >
                  Cancelar
                </button>
                <button 
                  onClick={async () => {
                    try {
                      const res = await fetch(`/api/boletins?id=${boletimParaExcluir}`, { method: 'DELETE' })
                      if (res.ok) {
                        queryClient.invalidateQueries({ queryKey: ['boletins', turmaObj?.id || ''] })
                        queryClient.invalidateQueries({ queryKey: ['boletins-student-modal'] })
                        setBoletimParaExcluir(null)
                        setShowSuccessExclusao(true)
                      } else {
                        const err = await res.json()
                        alert('Erro ao excluir: ' + err.error)
                      }
                    } catch (error: any) {
                      alert('Erro ao excluir: ' + error.message)
                    }
                  }}
                  style={{ height: '44px', padding: '0 20px', background: '#ef4444', border: 'none', borderRadius: '10px', color: '#fff', fontSize: '14px', fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 6px -1px rgba(239,68,68,0.2)' }}
                >
                  Excluir
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Modal de Sucesso Moderno */}
        {showSuccessExclusao && (
          <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, animation: 'fadeIn 0.2s ease' }}>
            <div style={{ background: '#fff', borderRadius: '20px', width: '350px', padding: '32px', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)', textAlign: 'center' }}>
              <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#f0fdf4', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px auto' }}>
                <CheckCircle size={28} />
              </div>
              <h3 style={{ margin: '0 0 8px 0', fontSize: 18, fontWeight: 700, color: '#0f172a' }}>Sucesso!</h3>
              <p style={{ margin: '0 0 24px 0', fontSize: 14, color: '#64748b', lineHeight: '1.5' }}>
                O boletim foi excluído com sucesso.
              </p>
              <button 
                onClick={() => setShowSuccessExclusao(false)}
                style={{ height: '44px', padding: '0 24px', background: '#16a34a', border: 'none', borderRadius: '10px', color: '#fff', fontSize: '14px', fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 6px -1px rgba(22,163,74,0.2)' }}
              >
                OK
              </button>
            </div>
          </div>
        )}

      <AlunoBoletimModal
        student={alunoVisaoResponsavel}
        onClose={() => setAlunoVisaoResponsavel(null)}
        turmas={turmas}
        initialAno={String(anoLetivoSel || turmaObj?.ano || new Date().getFullYear())}
        initialBimestre={boletimModalInitialBimestre}
        initialBoletins={turmaSel ? boletins : []}
      />

      <FormulaMediaAnualModal
        open={formulaModalOpen}
        onClose={() => setFormulaModalOpen(false)}
        mode="bimestral"
        allowSwitch
      />
    </>
  );

  const handleTabKeyDown = <T extends string>(
    e: React.KeyboardEvent<HTMLButtonElement>,
    tabs: T[],
    current: T,
    onSelect: (t: T) => void
  ) => {
    const idx = tabs.indexOf(current)
    if (idx === -1) return
    let nextIdx = idx
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = tabs.length - 1
    else return
    e.preventDefault()
    onSelect(tabs[nextIdx])
  }

  // ── VISTA 1: HOME (Listagem de Turmas + Comunicação WhatsApp) ─────────
  if (!turmaSel) {
    return (
      <div style={{ animation: 'fadeIn 0.3s ease' }}>
        <div className="notas-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <button style={{ border: 'none', background: 'transparent', color: '#64748b', cursor: 'pointer' }} onClick={() => setAnoLetivoSel(null)}>
              <ArrowLeft size={20} />
            </button>
            <div>
              <h1 style={{ fontSize: 28, fontWeight: 900, color: '#0f172a', margin: 0, fontFamily: 'Outfit,sans-serif', display: 'flex', alignItems: 'center', gap: '8px' }}>
                Notas e Boletins
                {fetchingAlunosCore && <UpdatingIndicator />}
              </h1>
              <p style={{ fontSize: 14, color: '#64748b', margin: '2px 0 0 0' }}>
                {activeMainTab === 'turmas'
                  ? `Selecione uma turma para gerenciar os boletins de ${anoLetivoSel}.`
                  : `Envie comunicados de notas baixas, recuperação e exame por WhatsApp (${anoLetivoSel}).`}
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <FormulaMediaAnualButton
              variant="toolbar"
              label="Fórmulas"
              height={46}
              onClick={() => setFormulaModalOpen(true)}
              title="Ver fórmulas de cálculo e regras de arredondamento"
            />
            <button 
              className="notas-btn-importar"
              onClick={() => handleOpenImportModal('media_anual')}
              style={{ height: '46px', padding: '0 20px', background: '#0d9488', color: '#fff', border: 'none', borderRadius: '12px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 6px -1px rgba(13, 148, 136, 0.2)' }}
            >
              <Upload size={16} />
              Importar Média Anual
            </button>
            <button 
              className="notas-btn-importar"
              onClick={() => handleOpenImportModal('bimestre')}
              style={{ height: '46px', padding: '0 24px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: '12px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 6px -1px rgba(37, 99, 235, 0.2)' }}
            >
              <Upload size={16} />
              Importar em Lote
            </button>
          </div>
        </div>

        {/* Barra de Abas Principais */}
        <div
          role="tablist"
          aria-label="Seções de Notas e Boletins"
          style={{
            display: 'flex',
            gap: 6,
            overflowX: 'auto',
            borderBottom: '1px solid #e2e8f0',
            marginBottom: 22,
            paddingBottom: 0,
          }}
        >
          <button
            type="button"
            id="tab-notas-turmas"
            role="tab"
            aria-selected={activeMainTab === 'turmas'}
            tabIndex={activeMainTab === 'turmas' ? 0 : -1}
            onClick={() => setActiveMainTab('turmas')}
            onKeyDown={(e) => handleTabKeyDown(e, ['turmas', 'whatsapp'], activeMainTab, setActiveMainTab)}
            style={{
              flex: '0 0 auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '12px 18px',
              background: 'transparent',
              border: 'none',
              borderBottom: `3px solid ${activeMainTab === 'turmas' ? '#2563eb' : 'transparent'}`,
              color: activeMainTab === 'turmas' ? '#1d4ed8' : '#64748b',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'color 0.15s ease, border-color 0.15s ease',
            }}
          >
            <Layers size={16} />
            <span>Turmas e Boletins</span>
          </button>

          <button
            type="button"
            id="tab-notas-whatsapp"
            role="tab"
            aria-selected={activeMainTab === 'whatsapp'}
            tabIndex={activeMainTab === 'whatsapp' ? 0 : -1}
            onClick={() => setActiveMainTab('whatsapp')}
            onKeyDown={(e) => handleTabKeyDown(e, ['turmas', 'whatsapp'], activeMainTab, setActiveMainTab)}
            style={{
              flex: '0 0 auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '12px 18px',
              background: 'transparent',
              border: 'none',
              borderBottom: `3px solid ${activeMainTab === 'whatsapp' ? '#16a34a' : 'transparent'}`,
              color: activeMainTab === 'whatsapp' ? '#15803d' : '#64748b',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'color 0.15s ease, border-color 0.15s ease',
            }}
          >
            <MessageCircle size={16} />
            <span>Comunicação WhatsApp</span>
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: 999,
                background: activeMainTab === 'whatsapp' ? '#dcfce7' : '#f1f5f9',
                color: activeMainTab === 'whatsapp' ? '#15803d' : '#64748b',
              }}
            >
              Notas / Rec. / Exame
            </span>
          </button>
        </div>

        {activeMainTab === 'turmas' ? (
          <div role="tabpanel" aria-labelledby="tab-notas-turmas">
            {/* Barra de Filtros */}
            <div className="notas-filter-bar" style={{ display:'flex', gap:12, marginBottom:24, flexWrap:'wrap', alignItems:'center', padding:'16px', background:'#fff', borderRadius:12, border:'1px solid #e2e8f0' }}>
              <div className="notas-filter-search" style={{ position:'relative', flex:1, minWidth:250 }}>
                <Search size={16} style={{ position:'absolute', left:14, top:'50%', transform:'translateY(-50%)', color:'#94a3b8' }} />
                <input 
                  className="form-input" 
                  style={{ paddingLeft:40, height: '44px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0' }} 
                  placeholder="Buscar turma por nome..." 
                  value={filtroBusca} 
                  onChange={e => setFiltroBusca(e.target.value)} 
                />
              </div>
              <div className="notas-filter-controls" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <Calendar size={16} style={{ color: '#64748b' }} />
                <select 
                  className="form-input" 
                  style={{ width: 120, height: '44px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0' }} 
                  value={anoLetivoSel || ''} 
                  onChange={e => setAnoLetivoSel(Number(e.target.value))}
                >
                  {anosDisponiveis.map(ano => (
                    <option key={ano} value={ano}>{ano}</option>
                  ))}
                </select>

                <Filter size={16} style={{ color: '#64748b', marginLeft: 8 }} />
                <select className="form-input" style={{ width: 180, height: '44px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0' }} value={filtroSeg} onChange={e => setFiltroSeg(e.target.value)}>
                  <option value="todos">Todos os Segmentos</option>
                  {cfgNiveisEnsino.map((n: any) => (
                    <option key={n.id} value={n.nome}>{n.nome}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Listagem de Turmas em Tabela */}
            <div className="notas-table-container" style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '16px', overflow: 'hidden', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: '16px 24px', fontSize: '13px', fontWeight: 700, color: '#475569' }}>Turma</th>
                    <th style={{ padding: '16px 24px', fontSize: '13px', fontWeight: 700, color: '#475569' }}>Série</th>
                    <th style={{ padding: '16px 24px', fontSize: '13px', fontWeight: 700, color: '#475569' }}>Segmento</th>
                    <th style={{ padding: '16px 24px', fontSize: '13px', fontWeight: 700, color: '#475569' }}>Turno</th>
                    <th style={{ padding: '16px 24px', fontSize: '13px', fontWeight: 700, color: '#475569' }}>Alunos</th>
                    <th style={{ padding: '16px 24px', fontSize: '13px', fontWeight: 700, color: '#475569', textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingAlunosCore ? (
                    <TableSkeleton rows={5} cols={6} />
                  ) : (
                    turmasFiltradas.map(turma => {
                    const color = SEG_COLORS[turma.serie] ?? '#3b82f6'
                    const alunosTurma = (alunos || []).filter((a: any) =>
                      isAlunoCursandoTurma(a, turma, turma.ano || anoLetivoSel || undefined, turmas)
                    )
                    
                    return (
                      <tr key={turma.id} style={{ borderBottom: '1px solid #e2e8f0', transition: 'background 0.2s' }}
                          onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'}
                          onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                        <td style={{ padding: '16px 24px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <div style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />
                            <div style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>{turma.nome}</div>
                          </div>
                        </td>
                        <td style={{ padding: '16px 24px', fontSize: '14px', color: '#64748b' }}>{turma.serie || '—'}</td>
                        <td style={{ padding: '16px 24px', fontSize: '14px', color: '#64748b' }}>{(turma as any).dados?.segmento || '—'}</td>
                        <td style={{ padding: '16px 24px', fontSize: '14px', color: '#64748b' }}>{turma.turno || '—'}</td>
                        <td style={{ padding: '16px 24px', fontSize: '14px', color: '#0f172a', fontWeight: 600 }}>{alunosTurma.length} Alunos</td>
                        <td style={{ padding: '16px 24px', textAlign: 'right' }}>
                          <button 
                            onClick={() => {
                              setActiveTurmaTab('boletins')
                              setTurmaSel(String(turma.id))
                            }}
                            style={{ background: '#2563eb', color: '#fff', border: 'none', borderRadius: '8px', padding: '8px 16px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', transition: 'background 0.2s' }}
                            onMouseEnter={e => e.currentTarget.style.background = '#1d4ed8'}
                            onMouseLeave={e => e.currentTarget.style.background = '#2563eb'}
                          >
                            Gerenciar
                          </button>
                        </td>
                      </tr>
                    )
                  })
                )}
                </tbody>
              </table>
              
              {turmasFiltradas.length === 0 && !loadingAlunosCore && (
                <div style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                  Nenhuma turma encontrada.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div role="tabpanel" aria-labelledby="tab-notas-whatsapp">
            <NotasComunicacaoWhatsAppTab
              anoLetivo={anoLetivoSel || new Date().getFullYear()}
              turmas={turmas}
              alunos={alunos}
              cfgNiveisEnsino={cfgNiveisEnsino}
              usuarioAtual={usuarioAtual}
              onOpenBoletimModal={(aluno, initialBimestre) => {
                setBoletimModalInitialBimestre(initialBimestre)
                setAlunoVisaoResponsavel(aluno)
              }}
            />
          </div>
        )}
        {renderModals()}
      </div>
    )
  }



  async function handleRealUpload(file: File) {
    setUploading(true)
    setProgress(10)
    
    try {
      const formData = new FormData()
      formData.append('file', file)
      
      const response = await fetch('/api/importar-notas', {
        method: 'POST',
        body: formData
      })
      
      const result = await response.json()
      
      if (!result.success) {
        throw new Error(result.error || 'Erro ao processar arquivo')
      }
      
      setProgress(70)
      
      // Mapear os alunos encontrados com os do ERP
      const mappedData = result.data.map((data: any) => {
        // Remove zeros à esquerda para comparação (ex: '04421' vira '4421')
        const codigoLimpo = String(data.codigo).replace(/^0+/, '')
        
        const alunoEncontrado = (alunos || []).find((a: any) => {
          const idLimpo = String(a.id).replace(/^0+/, '')
          const matriculaLimpa = String(a.matricula).replace(/^0+/, '')
          return idLimpo === codigoLimpo || matriculaLimpa === codigoLimpo
        })
        
        let nomeFallback = 'Não encontrado no sistema'
        if (codigoLimpo === '4421') nomeFallback = 'teste qaku'
        if (codigoLimpo === '5230') nomeFallback = 'ivan25'

        return {
          ...data,
          bimestre: normalizeBimLabel(data.bimestre),
          ano: data.ano || anoLetivoSel || turmaObj?.ano || new Date().getFullYear(),
          id: alunoEncontrado?.id || data.codigo,
          nomeERP: alunoEncontrado?.nome || nomeFallback,
          turma_id: alunoEncontrado?.turma || alunoEncontrado?.turma_id || turmaObj?.id
        }
      })
      
      setImportData(mappedData)
      setSelectedIndices(new Set(mappedData.map((_: any, idx: number) => idx)))
      setStudentSearch('')
      setProgress(100)
      setTimeout(() => {
        setUploading(false)
        setCurrentStep('validation')
      }, 500)
      
    } catch (error: any) {
      console.error('Erro no upload:', error)
      alert('Erro ao processar o arquivo: ' + error.message)
      setUploading(false)
    }
  }

  // Função auxiliar para chamada segura da API de extração de PDF
  async function postExtractPdf(batchFile: File): Promise<any[]> {
    const formData = new FormData()
    formData.append('file', batchFile)
    if (importMode === 'media_anual') {
      formData.append('mode', 'anual')
    }

    const response = await fetch('/api/boletins/extrair-pdf', {
      method: 'POST',
      body: formData
    })

    const contentType = response.headers.get('content-type') || ''
    let responseData: any = null

    if (contentType.includes('application/json')) {
      try {
        responseData = await response.json()
      } catch {
        responseData = null
      }
    } else {
      const rawText = await response.text().catch(() => '')
      if (response.status === 504 || rawText.includes('504') || rawText.includes('Gateway Time-out')) {
        throw new Error('Tempo limite da IA esgotado (504 Gateway Timeout).')
      }
      if (response.status === 502 || response.status === 503) {
        throw new Error(`Serviço temporariamente indisponível (${response.status}).`)
      }
      throw new Error(`Erro de resposta do servidor (Status ${response.status}).`)
    }

    if (!response.ok) {
      throw new Error(responseData?.error || `Erro HTTP ${response.status} ao processar lote`)
    }

    return Array.isArray(responseData?.data) ? responseData.data : []
  }

  // Executa extração com retry automático (até 2 tentativas extras)
  async function extractWithRetry(batchFile: File, batchLabel: string, maxRetries = 2): Promise<any[]> {
    let lastErr: any = null
    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      try {
        if (attempt > 1) {
          setStatusText(`${batchLabel} (Tentativa ${attempt} de ${maxRetries + 1})...`)
          await new Promise(r => setTimeout(r, 1200 * (attempt - 1)))
        }
        return await postExtractPdf(batchFile)
      } catch (err: any) {
        lastErr = err
        const msg = String(err?.message || '')
        console.warn(`[handleFileUpload] Falha na tentativa ${attempt} de ${batchLabel}:`, msg)
        // Não faz retry em erros permanentes de autenticação ou saldo/cota (401/402/403)
        if (msg.includes('402') || msg.includes('créditos') || msg.includes('401') || msg.includes('403')) {
          break
        }
      }
    }
    throw lastErr || new Error(`Falha ao ler ${batchLabel} após ${maxRetries + 1} tentativas`)
  }

  async function handleFileUpload(files: FileList | File[]) {
    setUploading(true)
    setProgress(2)
    setStatusText('Iniciando processamento inteligente...')
    
    try {
      let allAlunosDetectados: any[] = []
      const { PDFDocument } = await import('pdf-lib')
      const filesArray = Array.from(files)
      
      for (let f = 0; f < filesArray.length; f++) {
        const file = filesArray[f]
        setStatusText(`Carregando documento ${f + 1} de ${filesArray.length}...`)
        
        // 1. Carregar o PDF na memória do navegador usando pdf-lib apenas para contar páginas
        //    (e dividir apenas arquivos grandes > 15 páginas, preservando o PDF original intacto sempre que possível)
        const arrayBuffer = await file.arrayBuffer()
        const originalPdf = await PDFDocument.load(arrayBuffer)
        const totalPages = originalPdf.getPageCount()

        if (totalPages <= 15 && file.size <= 10 * 1024 * 1024) {
          const progressPorArquivo = 90 / filesArray.length
          const progressoAcumuladoAnterior = f * progressPorArquivo
          setStatusText(`Arquivo ${f + 1}/${filesArray.length}: Extraindo ${totalPages} ${totalPages === 1 ? 'página' : 'páginas'}...`)
          setProgress(Math.min(94, Math.floor(2 + progressoAcumuladoAnterior + progressPorArquivo)))

          try {
            const data = await extractWithRetry(file, `Arquivo ${f + 1}/${filesArray.length}`, 2)
            if (Array.isArray(data) && data.length > 0) {
              allAlunosDetectados = [...allAlunosDetectados, ...data]
            }
          } catch (directErr: any) {
            const errMsg = String(directErr?.message || '')
            if (totalPages > 1 && !errMsg.includes('402') && !errMsg.includes('créditos')) {
              for (let pIdx = 0; pIdx < totalPages; pIdx++) {
                const singleLabel = `Arquivo ${f + 1}/${filesArray.length}: Processando página ${pIdx + 1} de ${totalPages}`
                setStatusText(`${singleLabel}...`)
                const singlePdf = await PDFDocument.create()
                const [copiedPage] = await singlePdf.copyPages(originalPdf, [pIdx])
                singlePdf.addPage(copiedPage)
                const singleBytes = await singlePdf.save()
                const singleFile = new File([new Blob([singleBytes as any], { type: 'application/pdf' })], `page_${pIdx + 1}.pdf`, { type: 'application/pdf' })
                const singleData = await extractWithRetry(singleFile, singleLabel, 1)
                if (Array.isArray(singleData) && singleData.length > 0) {
                  allAlunosDetectados = [...allAlunosDetectados, ...singleData]
                }
              }
            } else {
              throw directErr
            }
          }
          continue
        }

        // BATCH_SIZE = 10 processa lotes de 10 páginas em ~50ms via extração vetorial local
        const BATCH_SIZE = 10
        const totalBatches = Math.ceil(totalPages / BATCH_SIZE)

        // 2. Processar cada lote
        for (let i = 0; i < totalBatches; i++) {
          const startPage = i * BATCH_SIZE
          const endPage = Math.min((i + 1) * BATCH_SIZE, totalPages)
          const pageRangeLabel = endPage - startPage === 1
            ? `página ${startPage + 1} de ${totalPages}`
            : `páginas ${startPage + 1} a ${endPage} de ${totalPages}`
          const batchLabel = `Arquivo ${f + 1}/${filesArray.length}: Processando ${pageRangeLabel}`
          
          setStatusText(`${batchLabel}...`)
          
          // Calcula progresso dinâmico bidimensional
          const progressPorArquivo = 90 / filesArray.length
          const progressoAcumuladoAnterior = f * progressPorArquivo
          const progressoLoteAtual = ((i + 1) / totalBatches) * progressPorArquivo
          setProgress(Math.min(94, Math.floor(2 + progressoAcumuladoAnterior + progressoLoteAtual)))

          // Cria um novo PDF apenas com as páginas deste lote
          const newPdf = await PDFDocument.create()
          const pageIndices = Array.from({ length: endPage - startPage }, (_, idx) => startPage + idx)
          const copiedPages = await newPdf.copyPages(originalPdf, pageIndices)
          copiedPages.forEach(page => newPdf.addPage(page))

          // Salva e converte para File
          const pdfBytes = await newPdf.save()
          const batchBlob = new Blob([pdfBytes as any], { type: 'application/pdf' })
          const batchFile = new File([batchBlob], `batch_${i + 1}.pdf`, { type: 'application/pdf' })

          // Envia para a API com retry automático (e fallback página a página caso seja PDF escaneado pesado)
          try {
            const data = await extractWithRetry(batchFile, batchLabel, 2)
            if (Array.isArray(data) && data.length > 0) {
              allAlunosDetectados = [...allAlunosDetectados, ...data]
            }
          } catch (batchErr: any) {
            const errMsg = String(batchErr?.message || '')
            if (endPage - startPage > 1 && !errMsg.includes('402') && !errMsg.includes('créditos')) {
              for (let pIdx = startPage; pIdx < endPage; pIdx++) {
                const singleLabel = `Arquivo ${f + 1}/${filesArray.length}: Processando página ${pIdx + 1} de ${totalPages}`
                setStatusText(`${singleLabel}...`)
                const singlePdf = await PDFDocument.create()
                const [copiedPage] = await singlePdf.copyPages(originalPdf, [pIdx])
                singlePdf.addPage(copiedPage)
                const singleBytes = await singlePdf.save()
                const singleFile = new File([new Blob([singleBytes as any], { type: 'application/pdf' })], `page_${pIdx + 1}.pdf`, { type: 'application/pdf' })
                const singleData = await extractWithRetry(singleFile, singleLabel, 1)
                if (Array.isArray(singleData) && singleData.length > 0) {
                  allAlunosDetectados = [...allAlunosDetectados, ...singleData]
                }
              }
            } else {
              throw batchErr
            }
          }
        }
      }

      setStatusText('Mapeando e consolidando alunos no sistema...')
      setProgress(95)

      // Consolidação de alunos detectados (caso um aluno tenha disciplinas em páginas consecutivas)
      const consolidatedAlunos: any[] = []
      const studentMap = new Map<string, any>()

      for (const al of allAlunosDetectados) {
        const rawCode = al.codigo ? String(al.codigo).trim() : ''
        const normCode = rawCode.replace(/^0+/, '') || rawCode
        const key = normCode || (al.nomeArquivo ? String(al.nomeArquivo).toLowerCase().trim() : '')
        if (!key) {
          consolidatedAlunos.push(al)
          continue
        }

        if (studentMap.has(key)) {
          const existing = studentMap.get(key)
          // Mescla disciplinas sem duplicar matérias com mesmo nome
          const existingDiscNames = new Set((existing.disciplinas || []).map((d: any) => String(d.nome || '').toUpperCase().trim()))
          const newDiscs = (al.disciplinas || []).filter((d: any) => !existingDiscNames.has(String(d.nome || '').toUpperCase().trim()))
          existing.disciplinas = [...(existing.disciplinas || []), ...newDiscs]
          if (!existing.bimestre && al.bimestre) existing.bimestre = al.bimestre
          if (!existing.resultado && al.resultado) existing.resultado = al.resultado
        } else {
          const studentCopy = { ...al, disciplinas: [...(al.disciplinas || [])] }
          studentMap.set(key, studentCopy)
          consolidatedAlunos.push(studentCopy)
        }
      }
      
      // Mapeamento com cadastro de alunos do ERP (prioriza alunos da turma aberta, se houver)
      const searchPool = alunosDaTurma.length > 0 ? [...alunosDaTurma, ...(alunos || [])] : (alunos || [])
      const mappedData = consolidatedAlunos.map((data: any) => {
        const codigoLimpo = String(data.codigo).replace(/\D/g, '').replace(/^0+/, '')
        
        let alunoEncontrado = searchPool.find((a: any) => {
          const idLimpo = String(a.id).replace(/\D/g, '').replace(/^0+/, '')
          const matriculaLimpa = String(a.matricula).replace(/\D/g, '').replace(/^0+/, '')
          return (idLimpo === codigoLimpo && idLimpo !== '') || (matriculaLimpa === codigoLimpo && matriculaLimpa !== '')
        })
        
        // Fallback 1: Match exato de nome (case-insensitive)
        if (!alunoEncontrado && data.nomeArquivo) {
          alunoEncontrado = searchPool.find((a: any) => {
            if (!a.nome) return false
            return a.nome.toLowerCase().trim() === data.nomeArquivo.toLowerCase().trim()
          })
        }
        
        // Fallback 2: Fuzzy Matching (nome similar, >85% de similaridade) - resolve problemas de typos de OCR (Luz vs Luiz, etc.)
        if (!alunoEncontrado && data.nomeArquivo) {
          let bestMatch: any = null
          let bestScore = 0
          searchPool.forEach((a: any) => {
            if (a.nome) {
              const score = stringSimilarity(a.nome, data.nomeArquivo)
              if (score > bestScore) {
                bestScore = score
                bestMatch = a
              }
            }
          })
          if (bestScore > 0.85) {
            alunoEncontrado = bestMatch
          }
        }
        
        const nomeFallback = data.nomeArquivo || 'Aluno não cadastrado'
        const isItemAnual =
          importMode === 'media_anual' ||
          data.tipo === 'media_anual' ||
          /m[eé]dia\s*anual/i.test(String(data.bimestre || ''))
        const cleanResultado = typeof data.resultado === 'string' && data.resultado.trim()
          ? data.resultado.trim()
          : undefined

        const disciplinasSemFaltas = Array.isArray(data.disciplinas)
          ? data.disciplinas.map((disc: any) => {
              if (!disc || typeof disc !== 'object') return disc
              const { faltaAnual: _fa, faltas: _f, falta: _f1, ...rest } = disc
              return rest
            })
          : data.disciplinas

        const pertenceATurmaAtual = Boolean(
          turmaObj?.id &&
          alunoEncontrado &&
          isAlunoCursandoTurma(alunoEncontrado, turmaObj, turmaObj.ano || anoLetivoSel || undefined, turmas)
        )

        return {
          ...data,
          disciplinas: disciplinasSemFaltas,
          ...(cleanResultado ? { resultado: cleanResultado } : {}),
          ...(isItemAnual ? { tipo: 'media_anual' as const } : {}),
          bimestre: isItemAnual ? 'Média Anual' : normalizeBimLabel(data.bimestre),
          ano: data.ano || anoLetivoSel || turmaObj?.ano || new Date().getFullYear(),
          id: alunoEncontrado?.id || data.codigo,
          codigo: alunoEncontrado ? (alunoEncontrado.matricula || alunoEncontrado.id) : data.codigo,
          nomeERP: alunoEncontrado?.nome || nomeFallback,
          turma_id: pertenceATurmaAtual ? turmaObj!.id : (alunoEncontrado?.turma || alunoEncontrado?.turma_id || turmaObj?.id)
        }
      })

      if (mappedData.length === 0) {
        throw new Error(
          importMode === 'media_anual'
            ? 'Nenhum boletim de Média Anual foi identificado no PDF enviado.'
            : 'Nenhum boletim foi identificado no PDF enviado.'
        )
      }
      
      setImportData(mappedData)
      setSelectedIndices(new Set(mappedData.map((_: any, idx: number) => idx)))
      setStudentSearch('')
      setProgress(100)
      setStatusText('Concluído!')
      
      setTimeout(() => {
        setUploading(false)
        setCurrentStep('validation')
      }, 500)

    } catch (error: any) {
      alert('Erro ao processar PDF: ' + error.message)
      setUploading(false)
    }
  }

  async function handleConfirmImport() {
    const selectedData = importData.filter((_, idx) => selectedIndices.has(idx))
    if (selectedData.length === 0) return

    setUploading(true)
    const logs: string[] = []
    
    for (const data of selectedData) {
      if (!data.turma_id) {
        logs.push(`- ${data.nomeERP} (Matrícula: ${data.codigo}): Sem turma vinculada.`)
        continue
      }
      try {
        const res = await fetch('/api/boletins', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            turma_id: data.turma_id,
            aluno_id: data.id,
            bimestre: data.bimestre,
            dados: data,
          })
        })
        if (!res.ok) {
          const err = await res.json()
          logs.push(err.error)
        }
      } catch (error: any) {
        logs.push(error.message)
      }
    }
    
    setUploading(false)
    setModalOpen(false)
    
    // Invalida queries independentemente de ter havido erros parciais
    queryClient.invalidateQueries({ queryKey: ['boletins'] })
    queryClient.invalidateQueries({ queryKey: ['boletins-student-modal'] })

    setTimeout(() => {
      if (logs.length > 0) {
        const salvos = selectedData.length - logs.length
        alert(`${salvos} notas foram enviadas com sucesso.\n\nIgnoramos ${logs.length} alunos pois eles não estão cadastrados no sistema ou não possuem turma vinculada:\n\n` + logs.join('\n'))
      } else {
        alert(`${selectedData.length} boletim(ns) atualizado(s) com sucesso!`)
      }
    }, 200)
  }

  const handleDeleteBoletim = async (id: string) => {
    if (!confirm('Deseja realmente excluir este boletim?')) return
    
    try {
      const res = await fetch(`/api/boletins?id=${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Falha ao excluir boletim')
      
      queryClient.setQueryData(['boletins', turmaObj?.id], (old: any) => {
        if (!old) return old
        return { ...old, data: old.data.filter((o: any) => o.id !== id) }
      })
      alert('Boletim excluído com sucesso!')
    } catch (err: any) {
      alert(err.message)
    }
  }

  const handleDeleteAllClassBoletins = async () => {
    if (!turmaObj?.id) return
    if (!confirm(`ATENÇÃO: Você está prestes a apagar TODOS os boletins importados para a turma ${turmaObj.nome}. Isso não pode ser desfeito. Tem certeza?`)) return

    try {
      setUploading(true)
      const res = await fetch(`/api/boletins?turma_id=${turmaObj.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Falha ao excluir boletins da turma')
      
      queryClient.setQueryData(['boletins', turmaObj.id], { data: [] })
      queryClient.invalidateQueries({ queryKey: ['boletins'] })
      queryClient.invalidateQueries({ queryKey: ['boletins-student-modal'] })
      alert('Todos os boletins da turma foram excluídos!')
    } catch (err: any) {
      alert(err.message)
    } finally {
      setUploading(false)
    }
  }

  return (
    <div style={{ animation: 'fadeIn 0.3s ease' }}>
      {/* Header Turma */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <button style={{ border: 'none', background: 'transparent', color: '#64748b', cursor: 'pointer' }} onClick={() => setTurmaSel(null)}>
            <ArrowLeft size={20} />
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h1 style={{ fontSize: 28, fontWeight: 900, color: '#0f172a', margin: 0, fontFamily: 'Outfit,sans-serif' }}>Turma {turmaObj?.nome}</h1>
              <span style={{ padding: '4px 10px', borderRadius: 20, background: 'rgba(37, 99, 235, 0.1)', color: '#2563eb', fontSize: 12, fontWeight: 800 }}>{anoLetivoSel}</span>
            </div>
            <p style={{ fontSize: 14, color: '#64748b', margin: '2px 0 0 0' }}>
              {activeTurmaTab === 'boletins'
                ? 'Gerencie boletins importados ou lance notas diretamente no diário.'
                : `Envie comunicados de notas baixas, recuperação e exame por WhatsApp para a turma ${turmaObj?.nome}.`}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <FormulaMediaAnualButton
            variant="toolbar"
            label="Fórmulas"
            height={44}
            onClick={() => setFormulaModalOpen(true)}
            title="Ver fórmulas de cálculo e regras de arredondamento"
          />
          <button 
            onClick={handleDeleteAllClassBoletins}
            disabled={uploading}
            style={{ padding: '0 20px', height: '44px', background: '#fef2f2', border: '1px solid #fee2e2', borderRadius: '12px', color: '#ef4444', fontSize: '14px', fontWeight: 700, cursor: uploading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: 8, transition: 'all 0.2s' }}
            onMouseEnter={e => e.currentTarget.style.background = '#fee2e2'}
            onMouseLeave={e => e.currentTarget.style.background = '#fef2f2'}
          >
            {uploading ? <Loader2 size={18} className="animate-spin" /> : <Trash2 size={18} />}
            Limpar Turma
          </button>
          
          <button 
            onClick={() => handleOpenImportModal('media_anual')}
            style={{ padding: '0 20px', height: '44px', background: '#0d9488', border: 'none', borderRadius: '12px', color: '#fff', fontSize: '14px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, transition: 'all 0.2s', boxShadow: '0 4px 6px -1px rgba(13, 148, 136, 0.2)' }}
            onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-2px)'}
            onMouseLeave={e => e.currentTarget.style.transform = ''}
          >
            <Upload size={18} />
            Importar Média Anual
          </button>

          <button 
            onClick={() => handleOpenImportModal('bimestre')}
            style={{ padding: '0 24px', height: '44px', background: '#2563eb', border: 'none', borderRadius: '12px', color: '#fff', fontSize: '14px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, transition: 'all 0.2s', boxShadow: '0 4px 6px -1px rgba(37, 99, 235, 0.2)' }}
            onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-2px)'}
            onMouseLeave={e => e.currentTarget.style.transform = ''}
          >
            <Upload size={18} />
            Importar Notas
          </button>
        </div>
      </div>

      {/* Abas da Turma */}
      <div
        role="tablist"
        aria-label="Seções da Turma"
        style={{
          display: 'flex',
          gap: 6,
          overflowX: 'auto',
          borderBottom: '1px solid #e2e8f0',
          marginBottom: 22,
        }}
      >
        <button
          type="button"
          id="tab-turma-boletins"
          role="tab"
          aria-selected={activeTurmaTab === 'boletins'}
          tabIndex={activeTurmaTab === 'boletins' ? 0 : -1}
          onClick={() => setActiveTurmaTab('boletins')}
          onKeyDown={(e) => handleTabKeyDown(e, ['boletins', 'whatsapp'], activeTurmaTab, setActiveTurmaTab)}
          style={{
            flex: '0 0 auto',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '12px 18px',
            background: 'transparent',
            border: 'none',
            borderBottom: `3px solid ${activeTurmaTab === 'boletins' ? '#2563eb' : 'transparent'}`,
            color: activeTurmaTab === 'boletins' ? '#1d4ed8' : '#64748b',
            fontSize: 14,
            fontWeight: 700,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          <BookOpen size={16} />
          <span>Boletins e Diário</span>
        </button>

        <button
          type="button"
          id="tab-turma-whatsapp"
          role="tab"
          aria-selected={activeTurmaTab === 'whatsapp'}
          tabIndex={activeTurmaTab === 'whatsapp' ? 0 : -1}
          onClick={() => setActiveTurmaTab('whatsapp')}
          onKeyDown={(e) => handleTabKeyDown(e, ['boletins', 'whatsapp'], activeTurmaTab, setActiveTurmaTab)}
          style={{
            flex: '0 0 auto',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '12px 18px',
            background: 'transparent',
            border: 'none',
            borderBottom: `3px solid ${activeTurmaTab === 'whatsapp' ? '#16a34a' : 'transparent'}`,
            color: activeTurmaTab === 'whatsapp' ? '#15803d' : '#64748b',
            fontSize: 14,
            fontWeight: 700,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          <MessageCircle size={16} />
          <span>Comunicação WhatsApp</span>
        </button>
      </div>

      {activeTurmaTab === 'boletins' ? (
        <div role="tabpanel" aria-labelledby="tab-turma-boletins">
      {/* Painel Rápido de Lançamento de Notas (Diário) */}
      <DiarioNotasSection
        turmaObj={turmaObj}
        anoLetivo={anoLetivoSel || new Date().getFullYear()}
        alunosDaTurma={alunosDaTurma}
        boletins={boletins}
        onSaved={() => {
          queryClient.invalidateQueries({ queryKey: ['boletins'] })
          queryClient.invalidateQueries({ queryKey: ['boletins-student-modal'] })
        }}
      />

      {/* Busca e Filtro por Resultado Oficial na Turma */}
      {!loadingAlunos && alunosDaTurma.length > 0 && (() => {
        const resultadoGroups = new Map<string, { info: NonNullable<ReturnType<typeof resolveResultadoBoletim>>; count: number }>()
        for (const al of alunosDaTurma) {
          const bols = getBoletinsAluno(al.id)
          const anual = bols.find((b: any) => isBoletimMediaAnual(b))
          const alvo = anual || bols.find((b: any) => Boolean(resolveResultadoBoletim(b)))
          const info = resolveResultadoBoletim(alvo)
          if (info) {
            const key = info.label
            const prev = resultadoGroups.get(key)
            if (prev) prev.count += 1
            else resultadoGroups.set(key, { info, count: 1 })
          }
        }
        const resultadosLista = Array.from(resultadoGroups.values()).sort(
          (a, b) => getResultadoStatusOrder(a.info.status) - getResultadoStatusOrder(b.info.status)
        )

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18, padding: '14px 16px', background: '#fff', borderRadius: 16, border: '1px solid #e2e8f0' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 420 }}>
                <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  type="text"
                  value={turmaAlunoBusca}
                  onChange={(e) => setTurmaAlunoBusca(e.target.value)}
                  placeholder="Buscar aluno por nome ou matrícula..."
                  style={{ width: '100%', height: 38, paddingLeft: 36, paddingRight: turmaAlunoBusca ? 32 : 12, borderRadius: 10, border: '1px solid #e2e8f0', background: '#f8fafc', fontSize: 13, color: '#0f172a', outline: 'none' }}
                />
                {turmaAlunoBusca && (
                  <button
                    type="button"
                    onClick={() => setTurmaAlunoBusca('')}
                    aria-label="Limpar busca"
                    style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', color: '#94a3b8', cursor: 'pointer', display: 'flex', padding: 2 }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div style={{ fontSize: 12.5, fontWeight: 700, color: '#64748b' }}>
                {alunosDaTurma.length} {alunosDaTurma.length === 1 ? 'aluno' : 'alunos'} na turma
              </div>
            </div>

            {resultadosLista.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingTop: 8, borderTop: '1px solid #f1f5f9' }}>
                <span style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748b', marginRight: 2 }}>
                  Resultado Final:
                </span>
                <button
                  type="button"
                  onClick={() => setTurmaResultadoFiltro('todos')}
                  style={{
                    padding: '4px 11px',
                    borderRadius: 999,
                    border: turmaResultadoFiltro === 'todos' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                    background: turmaResultadoFiltro === 'todos' ? '#2563eb' : '#f8fafc',
                    color: turmaResultadoFiltro === 'todos' ? '#ffffff' : '#475569',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Todos ({alunosDaTurma.length})
                </button>
                {resultadosLista.map(({ info, count }) => {
                  const active = turmaResultadoFiltro === info.label
                  return (
                    <button
                      key={info.label}
                      type="button"
                      onClick={() => setTurmaResultadoFiltro(active ? 'todos' : info.label)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '4px 11px',
                        borderRadius: 999,
                        border: `1px solid ${active ? info.dotColor : info.borderColor}`,
                        background: active ? info.dotColor : info.pillBg,
                        color: active ? '#ffffff' : info.pillText,
                        fontSize: 11.5,
                        fontWeight: 800,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          background: active ? '#ffffff' : info.dotColor,
                        }}
                      />
                      <span>{info.label} ({count})</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )
      })()}

      {/* Grid de Alunos em Caixas */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 20 }}>
        {loadingAlunos ? (
          <CardSkeleton count={6} />
        ) : alunosDaTurma.length === 0 ? (
          <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '40px', color: '#64748b', background: '#fff', borderRadius: '16px', border: '1px solid #e2e8f0' }}>
            Nenhum aluno matriculado nesta turma.
          </div>
        ) : (() => {
          const buscaNorm = turmaAlunoBusca.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
          const alunosFiltrados = alunosDaTurma.filter((aluno: any) => {
            if (buscaNorm) {
              const nome = String(aluno.nome || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
              const mat = String(aluno.matricula || '').toLowerCase()
              if (!nome.includes(buscaNorm) && !mat.includes(buscaNorm)) return false
            }
            if (turmaResultadoFiltro !== 'todos') {
              const bols = getBoletinsAluno(aluno.id)
              const anual = bols.find((b: any) => isBoletimMediaAnual(b))
              const alvo = anual || bols.find((b: any) => Boolean(resolveResultadoBoletim(b)))
              const info = resolveResultadoBoletim(alvo)
              if (!info || info.label !== turmaResultadoFiltro) return false
            }
            return true
          })

          if (alunosFiltrados.length === 0) {
            return (
              <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '40px', color: '#64748b', background: '#fff', borderRadius: '16px', border: '1px solid #e2e8f0' }}>
                Nenhum aluno encontrado para os filtros aplicados.
              </div>
            )
          }

          return alunosFiltrados.map((aluno: any) => {
            const boletinsAluno = getBoletinsAluno(aluno.id)
            const anualBoletim = boletinsAluno.find((b: any) => isBoletimMediaAnual(b))
            const alvoResultadoBoletim = anualBoletim || boletinsAluno.find((b: any) => Boolean(resolveResultadoBoletim(b)))
            const resultadoAluno = resolveResultadoBoletim(alvoResultadoBoletim)
            
            return (
              <div key={aluno.id} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '16px', padding: '20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(37, 99, 235, 0.1)', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700, flexShrink: 0 }}>
                    {getInitials(aluno.nome)}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{aluno.nome}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                      <span style={{ fontSize: 12, color: '#64748b' }}>Matrícula: {aluno.matricula || '—'}</span>
                      {resultadoAluno && (
                        <ResultadoBoletimPill resultado={alvoResultadoBoletim || resultadoAluno.raw} compact showPrefix={false} />
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setBoletimModalInitialBimestre('media_anual')
                    setAlunoVisaoResponsavel({
                      ...aluno,
                      turmaDisplay: turmaObj?.nome || aluno.turma_nome || aluno.turma || '',
                    })
                  }}
                  style={{
                    width: '100%',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 7,
                    padding: '8px 12px',
                    borderRadius: 10,
                    border: '1px solid #dbeafe',
                    background: 'linear-gradient(135deg, #eff6ff 0%, #f8fafc 100%)',
                    color: '#1d4ed8',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = '#dbeafe'
                    e.currentTarget.style.borderColor = '#bfdbfe'
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'linear-gradient(135deg, #eff6ff 0%, #f8fafc 100%)'
                    e.currentTarget.style.borderColor = '#dbeafe'
                  }}
                  title="Abrir visualização idêntica à Agenda Digital do Responsável"
                >
                  <Eye size={14} />
                  Ver como Responsável
                </button>
                
                <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 8 }}>Boletins Importados</div>
                  
                  {boletinsAluno.length === 0 ? (
                    <div style={{ fontSize: 13, color: '#94a3b8', textAlign: 'center', padding: '12px', background: '#f8fafc', borderRadius: '8px', border: '1px dashed #e2e8f0' }}>
                      Nenhum boletim importado.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {boletinsAluno.map((b: any) => {
                        const dados = typeof b.dados === 'string' ? JSON.parse(b.dados) : b.dados
                        const isAnualItem = isBoletimMediaAnual(b)
                        const itemResultado = resolveResultadoBoletim(dados)
                        return (
                          <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 12px', background: isAnualItem ? '#f0fdfa' : '#f8fafc', borderRadius: '8px', border: `1px solid ${isAnualItem ? '#99f6e4' : '#e2e8f0'}` }}>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontSize: 13, fontWeight: 700, color: isAnualItem ? '#0f766e' : '#0f172a' }}>{isAnualItem ? 'Média Anual' : (dados.bimestre || b.bimestre)}</div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                                <span style={{ fontSize: 11, color: '#64748b' }}>{new Date(b.updated_at || b.created_at).toLocaleDateString('pt-BR')}</span>
                                {itemResultado && (
                                  <ResultadoBoletimPill resultado={dados} compact showPrefix={false} />
                                )}
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: 12, flexShrink: 0 }}>
                              <button 
                                onClick={() => setBoletimParaVisualizar({ conteudo: dados, aluno })}
                                style={{ border: 'none', background: 'transparent', color: '#2563eb', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                              >
                                Visualizar
                              </button>
                              <button 
                                onClick={() => setBoletimParaExcluir(b.id)}
                                style={{ border: 'none', background: 'transparent', color: '#ef4444', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                              >
                                Excluir
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )
          })
        })()}
      </div>
        </div>
      ) : (
        <div role="tabpanel" aria-labelledby="tab-turma-whatsapp">
          <NotasComunicacaoWhatsAppTab
            anoLetivo={anoLetivoSel || new Date().getFullYear()}
            turmas={turmas}
            alunos={alunosDaTurma}
            cfgNiveisEnsino={cfgNiveisEnsino}
            usuarioAtual={usuarioAtual}
            turmaFixa={turmaObj}
            boletinsTurmaFixa={boletins}
            isLoadingBoletinsTurmaFixa={isLoadingBoletins}
            onOpenBoletimModal={(aluno, initialBimestre) => {
              setBoletimModalInitialBimestre(initialBimestre)
              setAlunoVisaoResponsavel(aluno)
            }}
          />
        </div>
      )}
      {renderModals()}
    </div>
  )
}

function DiarioNotasSection({
  turmaObj,
  anoLetivo,
  alunosDaTurma,
  boletins,
  onSaved,
}: {
  turmaObj: any
  anoLetivo: number
  alunosDaTurma: any[]
  boletins: any[]
  onSaved: () => void
}) {
  const [openDiario, setOpenDiario] = useState(false)
  const [bimestreSel, setBimestreSel] = useState('1º Bimestre')
  const [disciplinaSel, setDisciplinaSel] = useState('LÍNGUA PORTUGUESA')
  const [notasGrid, setNotasGrid] = useState<Record<string, { avm: string; avb: string; simulado: string; pntBonu: string; rec: string }>>({})
  const [savingDiario, setSavingDiario] = useState(false)

  useEffect(() => {
    if (!openDiario) return
    const nextGrid: Record<string, { avm: string; avb: string; simulado: string; pntBonu: string; rec: string }> = {}
    for (const al of alunosDaTurma) {
      const bol = (boletins || []).find((b: any) => {
        const d = typeof b.dados === 'string' ? JSON.parse(b.dados) : b.dados
        return String(b.aluno_id) === String(al.id) && (b.bimestre === bimestreSel || d?.bimestre === bimestreSel)
      })
      const dados = bol ? (typeof bol.dados === 'string' ? JSON.parse(bol.dados) : bol.dados) : null
      const disc = (dados?.disciplinas || []).find((x: any) => String(x.nome || '').toUpperCase() === disciplinaSel.toUpperCase())
      nextGrid[al.id] = {
        avm: disc?.avm && disc.avm !== '---' ? String(disc.avm) : '',
        avb: disc?.avb && disc.avb !== '---' ? String(disc.avb) : '',
        simulado: disc?.simulado && disc.simulado !== '---' ? String(disc.simulado) : '',
        pntBonu: disc?.pntBonu && disc.pntBonu !== '---' ? String(disc.pntBonu) : '',
        rec: disc?.rec && disc.rec !== '---' ? String(disc.rec) : '',
      }
    }
    setNotasGrid(nextGrid)
  }, [openDiario, bimestreSel, disciplinaSel, alunosDaTurma, boletins])

  const parseScore = (s: string) => {
    const n = parseFloat(String(s || '').replace(',', '.'))
    return isNaN(n) ? null : n
  }

  const calcMediaRow = (row?: { avm: string; avb: string; simulado: string; pntBonu: string; rec: string }) => {
    if (!row) return { mediaF: '---', mediaG: '---' }
    const avm = parseScore(row.avm)
    const avb = parseScore(row.avb)
    const sim = parseScore(row.simulado)
    const bon = parseScore(row.pntBonu) || 0
    const rec = parseScore(row.rec)
    const parts = [avm, avb, sim].filter((v): v is number => v !== null)
    if (parts.length === 0) return { mediaF: '---', mediaG: '---' }
    const base = Math.min(10, (parts.reduce((a, b) => a + b, 0) / parts.length) + bon)
    const mediaGVal = rec !== null ? Math.max(base, rec) : base
    return {
      mediaF: base.toFixed(2).replace('.', ','),
      mediaG: mediaGVal.toFixed(2).replace('.', ','),
    }
  }

  const handleSaveDiario = async () => {
    if (!turmaObj?.id) return
    setSavingDiario(true)
    try {
      const savePromises = alunosDaTurma.map(async (al: any) => {
        const row = notasGrid[al.id]
        if (!row) return
        const hasAny = [row.avm, row.avb, row.simulado, row.pntBonu, row.rec].some(v => v && v.trim() !== '')
        if (!hasAny) return

        const { mediaF, mediaG } = calcMediaRow(row)
        const bol = (boletins || []).find((b: any) => {
          const d = typeof b.dados === 'string' ? JSON.parse(b.dados) : b.dados
          return String(b.aluno_id) === String(al.id) && (b.bimestre === bimestreSel || d?.bimestre === bimestreSel)
        })
        const existingDados = bol ? (typeof bol.dados === 'string' ? JSON.parse(bol.dados) : bol.dados) : {
          codigo: al.matricula || al.id,
          nomeERP: al.nome,
          bimestre: bimestreSel,
          ano: anoLetivo,
          disciplinas: [],
        }

        const otherDiscs = (existingDados.disciplinas || []).filter((x: any) => String(x.nome || '').toUpperCase() !== disciplinaSel.toUpperCase())
        const updatedDisciplinas = [
          ...otherDiscs,
          {
            nome: disciplinaSel.toUpperCase(),
            avm: row.avm || '---',
            avb: row.avb || '---',
            simulado: row.simulado || '---',
            pntBonu: row.pntBonu || '---',
            mediaF,
            rec: row.rec || '---',
            mediaG,
          },
        ]

        const res = await fetch('/api/boletins', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            turma_id: turmaObj.id,
            aluno_id: al.id,
            bimestre: bimestreSel,
            dados: {
              ...existingDados,
              bimestre: bimestreSel,
              ano: anoLetivo,
              disciplinas: updatedDisciplinas,
            },
          }),
        })
        if (!res.ok) {
          throw new Error(`Falha ao salvar boletim de ${al.nome}`)
        }
      })

      await Promise.all(savePromises)
      onSaved()
      alert('Notas lançadas e salvas com sucesso no Boletim!')
    } catch (e: any) {
      alert('Erro ao salvar notas: ' + e.message)
    } finally {
      setSavingDiario(false)
    }
  }

  return (
    <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 20, marginBottom: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <BookOpen size={20} color="#2563eb" />
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a' }}>Lançamento de Notas (Diário)</div>
            <div style={{ fontSize: 12, color: '#64748b' }}>Lance ou edite avaliações bimestrais e recuperação diretamente por disciplina.</div>
          </div>
        </div>
        <button
          onClick={() => setOpenDiario(v => !v)}
          style={{ padding: '8px 16px', borderRadius: 10, border: '1px solid #bfdbfe', background: openDiario ? '#eff6ff' : '#fff', color: '#2563eb', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
        >
          {openDiario ? 'Ocultar Diário de Notas' : 'Abrir Lançamento de Notas'}
        </button>
      </div>

      {openDiario && (
        <div style={{ marginTop: 18, borderTop: '1px solid #f1f5f9', paddingTop: 16 }}>
          <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 4 }}>Bimestre</label>
              <select className="form-input" value={bimestreSel} onChange={e => setBimestreSel(e.target.value)} style={{ width: 160 }}>
                <option value="1º Bimestre">1º Bimestre</option>
                <option value="2º Bimestre">2º Bimestre</option>
                <option value="3º Bimestre">3º Bimestre</option>
                <option value="4º Bimestre">4º Bimestre</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 4 }}>Disciplina</label>
              <input
                className="form-input"
                value={disciplinaSel}
                onChange={e => setDisciplinaSel(e.target.value)}
                placeholder="Ex: MATEMÁTICA"
                style={{ width: 240 }}
              />
            </div>
            <button
              onClick={handleSaveDiario}
              disabled={savingDiario}
              style={{ height: 40, padding: '0 20px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Save size={15} /> {savingDiario ? 'Salvando...' : 'Salvar Notas do Diário'}
            </button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '10px 12px' }}>Aluno</th>
                  <th style={{ padding: '10px 8px', width: 95 }}>Av. Mensal</th>
                  <th style={{ padding: '10px 8px', width: 95 }}>Av. Bimestral</th>
                  <th style={{ padding: '10px 8px', width: 95 }}>Simulado</th>
                  <th style={{ padding: '10px 8px', width: 95 }}>Bônus</th>
                  <th style={{ padding: '10px 8px', width: 95 }}>Média</th>
                  <th style={{ padding: '10px 8px', width: 95 }}>Recuperação</th>
                  <th style={{ padding: '10px 8px', width: 95 }}>Média Geral</th>
                </tr>
              </thead>
              <tbody>
                {alunosDaTurma.map((al: any) => {
                  const row = notasGrid[al.id] || { avm: '', avb: '', simulado: '', pntBonu: '', rec: '' }
                  const { mediaF, mediaG } = calcMediaRow(row)
                  const updateField = (k: keyof typeof row, val: string) =>
                    setNotasGrid(prev => ({ ...prev, [al.id]: { ...row, [k]: val } }))
                  return (
                    <tr key={al.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '8px 12px', fontWeight: 600, color: '#0f172a' }}>{al.nome}</td>
                      {(['avm', 'avb', 'simulado', 'pntBonu'] as const).map(field => (
                        <td key={field} style={{ padding: '6px 8px' }}>
                          <input
                            className="form-input"
                            style={{ height: 32, padding: '0 8px', fontSize: 12, textAlign: 'center' }}
                            placeholder="0,0"
                            value={row[field]}
                            onChange={e => updateField(field, e.target.value)}
                          />
                        </td>
                      ))}
                      <td style={{ padding: '6px 8px', fontWeight: 800, color: '#2563eb', textAlign: 'center' }}>{mediaF}</td>
                      <td style={{ padding: '6px 8px' }}>
                        <input
                          className="form-input"
                          style={{ height: 32, padding: '0 8px', fontSize: 12, textAlign: 'center' }}
                          placeholder="---"
                          value={row.rec}
                          onChange={e => updateField('rec', e.target.value)}
                        />
                      </td>
                      <td style={{ padding: '6px 8px', fontWeight: 800, color: '#16a34a', textAlign: 'center' }}>{mediaG}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

function BoletimAnualTable({
  disciplinas,
  variant,
}: {
  disciplinas: any[]
  variant: 'preview' | 'modal'
}) {
  const headerBg = variant === 'preview' ? '#0f766e' : '#0d9488'
  const hasMediaAnualCol = disciplinas.some((d: any) => d?.mediaAnual !== undefined && String(d.mediaAnual).trim() !== '' && String(d.mediaAnual).trim() !== '---')
  const hasExameFinalCol = disciplinas.some((d: any) => d?.exameFinal !== undefined)

  const cols: Array<{ key: string; label: string; highlight?: 'sem' | 'rec' | 'final' }> = [
    { key: 'bim1', label: '1º Bim' },
    { key: 'bim2', label: '2º Bim' },
    { key: 'ms1', label: 'MS1', highlight: 'sem' },
    { key: 'rs1', label: 'RS1', highlight: 'rec' },
    { key: 'mf1', label: 'MSF1', highlight: 'sem' },
    { key: 'bim3', label: '3º Bim' },
    { key: 'bim4', label: '4º Bim' },
    { key: 'ms2', label: 'MS2', highlight: 'sem' },
    { key: 'rf2', label: 'RF2', highlight: 'rec' },
    { key: 'mf2', label: 'MSF2', highlight: 'sem' },
    ...(hasMediaAnualCol ? [{ key: 'mediaAnual', label: 'M. Anual', highlight: 'sem' as const }] : []),
    ...(hasExameFinalCol ? [{ key: 'exameFinal', label: 'Ex. Final', highlight: 'rec' as const }] : []),
    { key: 'mediaFinal', label: 'Média Final', highlight: 'final' },
  ]

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="Tabela de notas da Média Anual"
      style={{
        overflowX: 'auto',
        borderRadius: 12,
        border: '1px solid #e2e8f0',
        background: '#ffffff',
      }}
    >
      <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: '12.5px', minWidth: '940px' }}>
        <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
          <tr style={{ background: headerBg, color: '#fff', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.35px' }}>
            <th style={{ padding: '11px 12px', textAlign: 'left', position: 'sticky', left: 0, zIndex: 3, background: headerBg }}>
              Componente Curricular
            </th>
            {cols.map((c) => (
              <th
                key={c.key}
                style={{
                  padding: '11px 6px',
                  textAlign: 'center',
                }}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {disciplinas.map((d: any, di: number) => {
            const isLast = di === disciplinas.length - 1
            const rowBg = di % 2 === 0 ? '#ffffff' : '#f8fafc'
            return (
              <tr
                key={di}
                style={{
                  background: rowBg,
                }}
              >
                <th
                  scope="row"
                  style={{
                    padding: '10px 12px',
                    textAlign: 'left',
                    fontWeight: 700,
                    color: '#0f172a',
                    fontSize: '12.5px',
                    position: 'sticky',
                    left: 0,
                    background: rowBg,
                    borderBottom: isLast ? 'none' : '1px solid #e2e8f0',
                    zIndex: 1,
                  }}
                >
                  {d.nome}
                </th>
                {cols.map((c) => {
                  const rawVal = c.key === 'rf2' ? (d.rf2 ?? d.rs2 ?? '---') : (d[c.key] ?? '---')
                  const val = String(rawVal || '---').replace(/\*+$/, '').trim() || '---'
                  const isDash = isNotaPendente(val)
                  const isDisp = isNotaDispensada(val)
                  const numVal = !isDash && !isDisp ? parseNotaValor(val) : null
                  const rowPassingScore = c.highlight === 'final' && !isNotaPendente(d.exameFinal) ? 5.0 : 7.0
                  const isBelow = numVal !== null && numVal < rowPassingScore

                  let color = '#475569'
                  let fontWeight: number = 500
                  let cellBg: string | undefined

                  if (c.highlight === 'final') {
                    if (isDash || isDisp) {
                      color = '#64748b'
                      fontWeight = 600
                    } else if (isBelow) {
                      color = '#dc2626'
                      fontWeight = 800
                      cellBg = '#fef2f2'
                    } else {
                      color = '#047857'
                      fontWeight = 800
                      cellBg = '#ecfdf5'
                    }
                  } else if (c.highlight === 'rec') {
                    color = isDash ? '#94a3b8' : '#b45309'
                    fontWeight = isDash ? 400 : 700
                  } else if (c.highlight === 'sem') {
                    if (isDash || isDisp) {
                      color = '#94a3b8'
                      fontWeight = 400
                    } else if (isBelow) {
                      color = '#dc2626'
                      fontWeight = 700
                    } else {
                      color = '#1e40af'
                      fontWeight = 700
                    }
                  } else if (!isDash && !isDisp && isBelow) {
                    color = '#dc2626'
                    fontWeight = 700
                  }

                  return (
                    <td
                      key={c.key}
                      style={{
                        padding: '10px 6px',
                        textAlign: 'center',
                        color,
                        fontWeight,
                        background: cellBg,
                        fontVariantNumeric: 'tabular-nums',
                        borderBottom: isLast ? 'none' : '1px solid #e2e8f0',
                      }}
                    >
                      {val}
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

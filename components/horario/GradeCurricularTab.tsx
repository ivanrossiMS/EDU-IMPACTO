'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  Edit2,
  Filter,
  Layers,
  Link2,
  ListChecks,
  Palette,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  AlocacaoCurricular,
  DisciplinaHorarioConfig,
  HorarioProjeto,
  TipoDistribuicao,
} from '@/lib/horario/types'
import {
  DISCIPLINAS_PADRAO_BNCC,
  PALETTE,
  gerarSiglaDisciplina,
  pickColor,
  removeDisciplinaFromProjeto,
  updateDisciplinaInProjeto,
} from '@/lib/horario/presets'

interface Props {
  projeto: HorarioProjeto
  onChange: (next: HorarioProjeto) => void
}

const DISTRIBUICAO_OPTS: Array<{ value: TipoDistribuicao; label: string; desc: string }> = [
  { value: 'livre', label: 'Livre', desc: 'Sem restrição de agrupamento' },
  { value: 'geminadas', label: 'Priorizar Geminadas', desc: 'Tenta formar pares consecutivos (2+2)' },
  { value: 'obrigatorio_geminada', label: 'Exigir Geminadas', desc: 'Obriga aulas em duplas consecutivas' },
  { value: 'separadas', label: 'Separadas (1 aula/dia)', desc: 'Nunca repete no mesmo dia' },
  { value: 'max_2_dia', label: 'Máx. 2 aulas/dia', desc: 'Evita aulas triplas no mesmo dia' },
  { value: 'dias_alternados', label: 'Dias Alternados', desc: 'Evita dias seguidos quando possível' },
]

export function GradeCurricularTab({ projeto, onChange }: Props) {
  const [novaDiscNome, setNovaDiscNome] = useState('')
  const [novaDiscAmb, setNovaDiscAmb] = useState('')

  // Filtros de visualização leve da matriz
  const [buscaTurma, setBuscaTurma] = useState('')
  const [filtroSede, setFiltroSede] = useState('todas')
  const [filtroTurno, setFiltroTurno] = useState('todos')
  const [filtroSeg, setFiltroSeg] = useState('todos')
  const [somenteDisciplinasUsadas, setSomenteDisciplinasUsadas] = useState(false)

  // Modal de célula
  const [editingKey, setEditingKey] = useState<{ turmaId: string; disciplinaId: string } | null>(null)
  const [formAulas, setFormAulas] = useState(2)
  const [formProfs, setFormProfs] = useState<string[]>([])
  const [formDist, setFormDist] = useState<TipoDistribuicao>('max_2_dia')
  const [formAmb, setFormAmb] = useState('')
  const [formSync, setFormSync] = useState('')
  const [profSearchModal, setProfSearchModal] = useState('')
  const dialogRef = useRef<HTMLDialogElement>(null)

  // Modal Clonar Grade entre Turmas
  const [cloneModalOpen, setCloneModalOpen] = useState(false)
  const [cloneSourceId, setCloneSourceId] = useState('')
  const [cloneTargetIds, setCloneTargetIds] = useState<string[]>([])
  const [cloneKeepProfs, setCloneKeepProfs] = useState(true)
  const cloneDialogRef = useRef<HTMLDialogElement>(null)

  // Modal Preenchimento Rápido por Turma (Wizard)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [wizardTurmaId, setWizardTurmaId] = useState('')
  const [wizardDraft, setWizardDraft] = useState<Record<string, { aulas: number; profId: string; dist: TipoDistribuicao }>>({})
  const wizardDialogRef = useRef<HTMLDialogElement>(null)

  // Modal Gerenciar Disciplinas (Lista, Busca, Filtros e Ações Rápidas)
  const [discManagerOpen, setDiscManagerOpen] = useState(false)
  const [discManagerSearch, setDiscManagerSearch] = useState('')
  const [discManagerFilterPeso, setDiscManagerFilterPeso] = useState('todos')
  const [discManagerFilterUso, setDiscManagerFilterUso] = useState('todos')
  const [discManagerFilterAmb, setDiscManagerFilterAmb] = useState('todos')
  const discDialogRef = useRef<HTMLDialogElement>(null)

  // Modal Criar / Editar Disciplina Individual (Formulário completo, Preview e Paleta)
  const [singleDiscModalOpen, setSingleDiscModalOpen] = useState(false)
  const [singleDiscIsNew, setSingleDiscIsNew] = useState(false)
  const [singleDiscId, setSingleDiscId] = useState('')
  const [singleDiscNome, setSingleDiscNome] = useState('')
  const [singleDiscSigla, setSingleDiscSigla] = useState('')
  const [singleDiscCor, setSingleDiscCor] = useState(PALETTE[0])
  const [singleDiscPeso, setSingleDiscPeso] = useState<'alto' | 'medio' | 'baixo'>('medio')
  const [singleDiscEvitarFim, setSingleDiscEvitarFim] = useState(false)
  const [singleDiscAmb, setSingleDiscAmb] = useState('')
  const [singleDiscCustomSigla, setSingleDiscCustomSigla] = useState(false)
  const singleDiscDialogRef = useRef<HTMLDialogElement>(null)

  // Diálogo de confirmação de exclusão protegida
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [discToDelete, setDiscToDelete] = useState<DisciplinaHorarioConfig | null>(null)
  const deleteConfirmDialogRef = useRef<HTMLDialogElement>(null)

  const turmasAtivas = useMemo(() => projeto.turmas.filter(t => t.ativa), [projeto.turmas])

  const turnosDisponiveis = useMemo(
    () => Array.from(new Set(turmasAtivas.map(t => t.turno).filter(Boolean))).sort(),
    [turmasAtivas]
  )
  const segmentosDisponiveis = useMemo(
    () => Array.from(new Set(turmasAtivas.map(t => t.segmento).filter(Boolean) as string[])).sort(),
    [turmasAtivas]
  )

  const turmasVisiveis = useMemo(() => {
    const q = buscaTurma.trim().toLowerCase()
    return turmasAtivas.filter(t => {
      if (filtroSede !== 'todas' && t.unidadeId !== filtroSede) return false
      if (filtroTurno !== 'todos' && t.turno !== filtroTurno) return false
      if (filtroSeg !== 'todos' && (t.segmento || '') !== filtroSeg) return false
      if (q && !t.nome.toLowerCase().includes(q) && !(t.segmento || '').toLowerCase().includes(q)) return false
      return true
    })
  }, [turmasAtivas, buscaTurma, filtroSede, filtroTurno, filtroSeg])

  const disciplinasUnicas = useMemo(() => {
    const seen = new Set<string>()
    return projeto.disciplinas.filter(d => {
      if (!d?.id || seen.has(d.id)) return false
      seen.add(d.id)
      return true
    })
  }, [projeto.disciplinas])

  const disciplinasVisiveis = useMemo(() => {
    if (!somenteDisciplinasUsadas) return disciplinasUnicas
    const visibleTurmaIds = new Set(turmasVisiveis.map(t => t.id))
    const usedDiscIds = new Set(
      projeto.alocacoes
        .filter(a => a.aulasSemana > 0 && visibleTurmaIds.has(a.turmaId))
        .map(a => a.disciplinaId)
    )
    const filtered = disciplinasUnicas.filter(d => usedDiscIds.has(d.id))
    return filtered.length > 0 ? filtered : disciplinasUnicas
  }, [disciplinasUnicas, somenteDisciplinasUsadas, turmasVisiveis, projeto.alocacoes])

  const modeloMap = useMemo(() => new Map(projeto.modelosHorario.map(m => [m.id, m])), [projeto.modelosHorario])
  const profMap = useMemo(() => new Map(projeto.professores.map(p => [p.id, p])), [projeto.professores])

  const cargaPorProfessor = useMemo(() => {
    const map = new Map<string, number>()
    const activeIds = new Set(turmasAtivas.map(t => t.id))
    for (const a of projeto.alocacoes) {
      if (!activeIds.has(a.turmaId) || a.aulasSemana <= 0) continue
      for (const pid of a.professoresIds) {
        map.set(pid, (map.get(pid) || 0) + a.aulasSemana)
      }
    }
    return map
  }, [projeto.alocacoes, turmasAtivas])

  // Carga e vinculação de turmas por disciplina (uso pedagógico em tempo real)
  const cargaPorDisciplina = useMemo(() => {
    const map = new Map<
      string,
      { totalAulas: number; turmasCount: number; turmas: Array<{ id: string; nome: string; aulas: number }> }
    >()
    const turmaMap = new Map(projeto.turmas.map(t => [t.id, t.nome]))
    for (const d of disciplinasUnicas) {
      map.set(d.id, { totalAulas: 0, turmasCount: 0, turmas: [] })
    }
    for (const a of projeto.alocacoes) {
      if (a.aulasSemana <= 0) continue
      const entry = map.get(a.disciplinaId)
      if (entry) {
        entry.totalAulas += a.aulasSemana
        entry.turmasCount += 1
        entry.turmas.push({
          id: a.turmaId,
          nome: turmaMap.get(a.turmaId) || a.turmaId,
          aulas: a.aulasSemana,
        })
      }
    }
    return map
  }, [disciplinasUnicas, projeto.alocacoes, projeto.turmas])

  // Disciplinas filtradas para o modal de gerenciamento geral
  const disciplinasFiltradasMgr = useMemo(() => {
    const q = discManagerSearch.trim().toLowerCase()
    return disciplinasUnicas.filter(d => {
      if (q && !d.nome.toLowerCase().includes(q) && !d.sigla.toLowerCase().includes(q)) return false
      if (discManagerFilterPeso !== 'todos' && (d.pesoCognitivo || 'medio') !== discManagerFilterPeso) return false
      const uso = cargaPorDisciplina.get(d.id)?.totalAulas || 0
      if (discManagerFilterUso === 'usadas' && uso === 0) return false
      if (discManagerFilterUso === 'sem_uso' && uso > 0) return false
      if (discManagerFilterAmb === 'com_ambiente' && !d.ambientePadraoId) return false
      if (discManagerFilterAmb === 'sem_ambiente' && Boolean(d.ambientePadraoId)) return false
      return true
    })
  }, [disciplinasUnicas, discManagerSearch, discManagerFilterPeso, discManagerFilterUso, discManagerFilterAmb, cargaPorDisciplina])

  const getAloc = (turmaId: string, disciplinaId: string): AlocacaoCurricular | undefined =>
    projeto.alocacoes.find(a => a.turmaId === turmaId && a.disciplinaId === disciplinaId)

  const openEditor = (turmaId: string, disciplinaId: string) => {
    const existing = getAloc(turmaId, disciplinaId)
    const disc = projeto.disciplinas.find(d => d.id === disciplinaId)
    setFormAulas(existing?.aulasSemana ?? 2)
    setFormProfs(existing?.professoresIds || [])
    setFormDist(existing?.distribuicao || 'max_2_dia')
    setFormAmb(existing?.ambienteId || disc?.ambientePadraoId || '')
    setFormSync(existing?.syncGroupId || '')
    setProfSearchModal('')
    setEditingKey({ turmaId, disciplinaId })
  }

  useEffect(() => {
    const dlg = dialogRef.current
    if (!dlg) return
    if (editingKey && !dlg.open) dlg.showModal()
    else if (!editingKey && dlg.open) dlg.close()
  }, [editingKey])

  useEffect(() => {
    const dlg = cloneDialogRef.current
    if (!dlg) return
    if (cloneModalOpen && !dlg.open) dlg.showModal()
    else if (!cloneModalOpen && dlg.open) dlg.close()
  }, [cloneModalOpen])

  useEffect(() => {
    const dlg = wizardDialogRef.current
    if (!dlg) return
    if (wizardOpen && !dlg.open) dlg.showModal()
    else if (!wizardOpen && dlg.open) dlg.close()
  }, [wizardOpen])

  useEffect(() => {
    const dlg = discDialogRef.current
    if (!dlg) return
    if (discManagerOpen && !dlg.open) dlg.showModal()
    else if (!discManagerOpen && dlg.open) dlg.close()
  }, [discManagerOpen])

  useEffect(() => {
    const dlg = singleDiscDialogRef.current
    if (!dlg) return
    if (singleDiscModalOpen && !dlg.open) dlg.showModal()
    else if (!singleDiscModalOpen && dlg.open) dlg.close()
  }, [singleDiscModalOpen])

  useEffect(() => {
    const dlg = deleteConfirmDialogRef.current
    if (!dlg) return
    if (deleteConfirmOpen && !dlg.open) dlg.showModal()
    else if (!deleteConfirmOpen && dlg.open) dlg.close()
  }, [deleteConfirmOpen])

  const saveCell = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingKey) return
    const { turmaId, disciplinaId } = editingKey
    const existing = getAloc(turmaId, disciplinaId)
    const disc = projeto.disciplinas.find(d => d.id === disciplinaId)

    let nextAlocacoes = [...projeto.alocacoes]
    if (formAulas <= 0) {
      nextAlocacoes = nextAlocacoes.filter(a => !(a.turmaId === turmaId && a.disciplinaId === disciplinaId))
    } else if (existing) {
      nextAlocacoes = nextAlocacoes.map(a =>
        a.id === existing.id
          ? {
              ...a,
              aulasSemana: formAulas,
              professoresIds: formProfs,
              distribuicao: formDist,
              ambienteId: formAmb || undefined,
              syncGroupId: formSync.trim() || undefined,
            }
          : a
      )
    } else {
      nextAlocacoes.push({
        id: `AL-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        turmaId,
        disciplinaId,
        professoresIds: formProfs,
        aulasSemana: formAulas,
        distribuicao: formDist,
        ambienteId: formAmb || undefined,
        syncGroupId: formSync.trim() || undefined,
        cor: disc?.cor,
      })
    }

    onChange({ ...projeto, alocacoes: nextAlocacoes })
    setEditingKey(null)
  }

  const toggleProfInForm = (profId: string) => {
    setFormProfs(prev => (prev.includes(profId) ? prev.filter(id => id !== profId) : [...prev, profId]))
  }

  // ── Ações de Criação e Edição de Disciplinas ──

  const openNewDiscModal = (initialName = '', initialAmb = '') => {
    setSingleDiscIsNew(true)
    setSingleDiscId(`DISC-${Date.now().toString(36).toUpperCase()}`)
    const name = initialName.trim()
    setSingleDiscNome(name)
    setSingleDiscSigla(name ? gerarSiglaDisciplina(name) : '')
    setSingleDiscCor(name ? pickColor(name) : PALETTE[Math.floor(Math.random() * PALETTE.length)])

    const isPesada = name ? /matem|f[ií]sic|qu[ií]m|portugu|reda[cç]/i.test(name) : false
    const isQuadra = name ? /f[ií]sic|esport/i.test(name) : false
    const isLab = name ? /ci[eê]nc|biol|qu[ií]m/i.test(name) : false
    const isInfo = name ? /inform|tecnol|rob[oó]t/i.test(name) : false

    let ambSugerido = initialAmb
    if (!ambSugerido) {
      if (isQuadra) ambSugerido = projeto.ambientes.find(a => a.tipo === 'quadra')?.id || ''
      else if (isLab) ambSugerido = projeto.ambientes.find(a => a.tipo === 'laboratorio')?.id || ''
      else if (isInfo) ambSugerido = projeto.ambientes.find(a => a.tipo === 'informatica')?.id || ''
    }

    setSingleDiscPeso(isPesada ? 'alto' : 'medio')
    setSingleDiscEvitarFim(isPesada)
    setSingleDiscAmb(ambSugerido)
    setSingleDiscCustomSigla(false)
    setSingleDiscModalOpen(true)
  }

  const openEditDiscModal = (d: DisciplinaHorarioConfig) => {
    setSingleDiscIsNew(false)
    setSingleDiscId(d.id)
    setSingleDiscNome(d.nome)
    setSingleDiscSigla(d.sigla)
    setSingleDiscCor(d.cor || pickColor(d.nome))
    setSingleDiscPeso(d.pesoCognitivo || 'medio')
    setSingleDiscEvitarFim(Boolean(d.evitarUltimosHorarios))
    setSingleDiscAmb(d.ambientePadraoId || '')
    setSingleDiscCustomSigla(true)
    setSingleDiscModalOpen(true)
  }

  const saveSingleDisc = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanNome = singleDiscNome.trim()
    if (!cleanNome) {
      toast.error('Informe o nome da disciplina.')
      return
    }

    let cleanSigla = singleDiscSigla.trim().toUpperCase()
    if (!cleanSigla) {
      cleanSigla = gerarSiglaDisciplina(cleanNome)
    }

    const existsOther = projeto.disciplinas.find(
      d => d.id !== singleDiscId && d.nome.trim().toLowerCase() === cleanNome.toLowerCase()
    )
    if (existsOther) {
      toast.error(`Já existe outra disciplina cadastrada com o nome "${existsOther.nome}".`)
      return
    }

    const discConfig: DisciplinaHorarioConfig = {
      id: singleDiscId,
      nome: cleanNome,
      sigla: cleanSigla,
      cor: singleDiscCor,
      ambientePadraoId: singleDiscAmb || undefined,
      pesoCognitivo: singleDiscPeso,
      evitarUltimosHorarios: singleDiscEvitarFim,
    }

    if (singleDiscIsNew) {
      onChange({
        ...projeto,
        disciplinas: [...projeto.disciplinas, discConfig],
      })
      toast.success(`Disciplina "${cleanSigla} - ${cleanNome}" criada com sucesso!`)
    } else {
      const nextProj = updateDisciplinaInProjeto(projeto, discConfig)
      onChange(nextProj)
      toast.success(`Disciplina "${cleanSigla} - ${cleanNome}" atualizada com sucesso!`)
    }

    setSingleDiscModalOpen(false)
  }

  const addDisciplinaRapida = () => {
    const cleanNome = novaDiscNome.trim()
    if (!cleanNome) {
      toast.error('Digite o nome da disciplina para adicionar.')
      return
    }

    const exists = projeto.disciplinas.find(d => d.nome.trim().toLowerCase() === cleanNome.toLowerCase())
    if (exists) {
      toast.warning(`A disciplina "${exists.nome}" já está na lista. Abrindo edição...`)
      openEditDiscModal(exists)
      return
    }

    const isPesada = /matem|f[ií]sic|qu[ií]m|portugu|reda[cç]/i.test(cleanNome)
    const isQuadra = /f[ií]sic|esport/i.test(cleanNome)
    const isLab = /ci[eê]nc|biol|qu[ií]m/i.test(cleanNome)
    const isInfo = /inform|tecnol|rob[oó]t/i.test(cleanNome)

    let ambFinal = novaDiscAmb
    if (!ambFinal) {
      if (isQuadra) ambFinal = projeto.ambientes.find(a => a.tipo === 'quadra')?.id || ''
      else if (isLab) ambFinal = projeto.ambientes.find(a => a.tipo === 'laboratorio')?.id || ''
      else if (isInfo) ambFinal = projeto.ambientes.find(a => a.tipo === 'informatica')?.id || ''
    }

    const nova: DisciplinaHorarioConfig = {
      id: `DISC-${Date.now().toString(36).toUpperCase()}`,
      nome: cleanNome,
      sigla: gerarSiglaDisciplina(cleanNome),
      cor: pickColor(cleanNome),
      ambientePadraoId: ambFinal || undefined,
      pesoCognitivo: isPesada ? 'alto' : 'medio',
      evitarUltimosHorarios: isPesada,
    }

    onChange({ ...projeto, disciplinas: [...projeto.disciplinas, nova] })
    setNovaDiscNome('')
    setNovaDiscAmb('')
    toast.success(`Disciplina "${nova.sigla} - ${nova.nome}" criada! Clique na coluna para configurar.`)
  }

  const duplicarDisciplina = (d: DisciplinaHorarioConfig) => {
    const novaNome = `${d.nome} (Cópia)`
    const novaSigla = d.sigla.length <= 4 ? `${d.sigla}2` : `${d.sigla.slice(0, 5)}2`
    const nova: DisciplinaHorarioConfig = {
      ...d,
      id: `DISC-${Date.now().toString(36).toUpperCase()}`,
      nome: novaNome,
      sigla: novaSigla,
      cor: pickColor(novaNome),
    }
    onChange({
      ...projeto,
      disciplinas: [...projeto.disciplinas, nova],
    })
    toast.success(`Disciplina "${nova.sigla} - ${nova.nome}" duplicada com sucesso!`)
  }

  const requestDeleteDisc = (d: DisciplinaHorarioConfig) => {
    setDiscToDelete(d)
    setDeleteConfirmOpen(true)
  }

  const confirmDeleteDisc = () => {
    if (!discToDelete) return
    const info = cargaPorDisciplina.get(discToDelete.id)
    const aulasRemovidas = info?.totalAulas || 0
    const nextProj = removeDisciplinaFromProjeto(projeto, discToDelete.id)
    onChange(nextProj)
    setDeleteConfirmOpen(false)
    setDiscToDelete(null)
    if (singleDiscModalOpen && singleDiscId === discToDelete.id) {
      setSingleDiscModalOpen(false)
    }
    toast.success(
      aulasRemovidas > 0
        ? `Disciplina "${discToDelete.nome}" e suas ${aulasRemovidas} aulas alocadas foram excluídas.`
        : `Disciplina "${discToDelete.nome}" excluída com sucesso.`
    )
  }

  const restaurarPadroesBNCC = () => {
    const existingNames = new Set(projeto.disciplinas.map(d => d.nome.trim().toLowerCase()))
    const missing: DisciplinaHorarioConfig[] = []

    for (const padrao of DISCIPLINAS_PADRAO_BNCC) {
      if (existingNames.has(padrao.nome.trim().toLowerCase())) continue

      let ambId: string | undefined = undefined
      if (padrao.ambienteTipo) {
        ambId = projeto.ambientes.find(a => a.tipo === padrao.ambienteTipo)?.id
      }

      missing.push({
        id: `DISC-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5)}`,
        nome: padrao.nome,
        sigla: padrao.sigla,
        cor: padrao.cor,
        pesoCognitivo: padrao.pesoCognitivo,
        evitarUltimosHorarios: padrao.evitarUltimosHorarios,
        ambientePadraoId: ambId,
      })
    }

    if (missing.length === 0) {
      toast.info('Todas as 23 disciplinas do currículo padrão já estão cadastradas no projeto!')
      return
    }

    onChange({
      ...projeto,
      disciplinas: [...projeto.disciplinas, ...missing],
    })
    toast.success(`${missing.length} disciplina(s) padrão adicionada(s) com sucesso!`)
  }

  // ── Clonar Grade Curricular ──
  const openCloneModal = () => {
    const comAloc = turmasAtivas.find(t => projeto.alocacoes.some(a => a.turmaId === t.id && a.aulasSemana > 0))
    setCloneSourceId(comAloc?.id || turmasVisiveis[0]?.id || '')
    setCloneTargetIds([])
    setCloneKeepProfs(true)
    setCloneModalOpen(true)
  }

  const executeClone = (e: React.FormEvent) => {
    e.preventDefault()
    if (!cloneSourceId || cloneTargetIds.length === 0) return
    const sourceAlocs = projeto.alocacoes.filter(a => a.turmaId === cloneSourceId && a.aulasSemana > 0)
    if (sourceAlocs.length === 0) {
      toast.error('A turma de origem não possui aulas configuradas.')
      return
    }
    const targetSet = new Set(cloneTargetIds)
    const kept = projeto.alocacoes.filter(a => !targetSet.has(a.turmaId))
    const created: AlocacaoCurricular[] = []
    for (const tid of cloneTargetIds) {
      for (const sa of sourceAlocs) {
        created.push({
          ...sa,
          id: `AL-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          turmaId: tid,
          professoresIds: cloneKeepProfs ? [...sa.professoresIds] : [],
        })
      }
    }
    onChange({ ...projeto, alocacoes: [...kept, ...created] })
    setCloneModalOpen(false)
    toast.success(`Matriz copiada para ${cloneTargetIds.length} turma(s)!`)
  }

  // ── Preenchimento Rápido por Turma ──
  const openWizardForTurma = (turmaId: string) => {
    const tid = turmaId || turmasVisiveis[0]?.id || turmasAtivas[0]?.id || ''
    if (!tid) return
    setWizardTurmaId(tid)
    const draft: Record<string, { aulas: number; profId: string; dist: TipoDistribuicao }> = {}
    for (const d of disciplinasUnicas) {
      const ex = getAloc(tid, d.id)
      draft[d.id] = {
        aulas: ex?.aulasSemana || 0,
        profId: ex?.professoresIds[0] || '',
        dist: ex?.distribuicao || 'max_2_dia',
      }
    }
    setWizardDraft(draft)
    setWizardOpen(true)
  }

  const changeWizardTurma = (tid: string) => {
    setWizardTurmaId(tid)
    const draft: Record<string, { aulas: number; profId: string; dist: TipoDistribuicao }> = {}
    for (const d of disciplinasUnicas) {
      const ex = getAloc(tid, d.id)
      draft[d.id] = {
        aulas: ex?.aulasSemana || 0,
        profId: ex?.professoresIds[0] || '',
        dist: ex?.distribuicao || 'max_2_dia',
      }
    }
    setWizardDraft(draft)
  }

  const saveWizard = (e: React.FormEvent) => {
    e.preventDefault()
    if (!wizardTurmaId) return
    const next = projeto.alocacoes.filter(a => a.turmaId !== wizardTurmaId)
    for (const d of disciplinasUnicas) {
      const item = wizardDraft[d.id]
      if (!item || item.aulas <= 0) continue
      const prev = getAloc(wizardTurmaId, d.id)
      const profs =
        prev && prev.professoresIds.length >= 2 && item.profId === prev.professoresIds[0]
          ? prev.professoresIds
          : item.profId
          ? [item.profId]
          : []
      next.push({
        id: prev?.id || `AL-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        turmaId: wizardTurmaId,
        disciplinaId: d.id,
        professoresIds: profs,
        aulasSemana: item.aulas,
        distribuicao: item.dist,
        ambienteId: prev?.ambienteId || d.ambientePadraoId,
        syncGroupId: prev?.syncGroupId,
        cor: d.cor,
      })
    }
    onChange({ ...projeto, alocacoes: next })
    setWizardOpen(false)
    toast.success('Grade curricular da turma salva!')
  }

  const turmaEditing = editingKey ? projeto.turmas.find(t => t.id === editingKey.turmaId) : null
  const discEditing = editingKey ? projeto.disciplinas.find(d => d.id === editingKey.disciplinaId) : null

  const profsFiltradosModal = useMemo(() => {
    const q = profSearchModal.trim().toLowerCase()
    return projeto.professores.filter(p => !q || p.nome.toLowerCase().includes(q) || (p.apelido || '').toLowerCase().includes(q))
  }, [projeto.professores, profSearchModal])

  const wizardTotalAulas = useMemo(
    () => Object.values(wizardDraft).reduce((acc, v) => acc + (v.aulas || 0), 0),
    [wizardDraft]
  )
  const wizardCapTurma = useMemo(() => {
    const t = projeto.turmas.find(tr => tr.id === wizardTurmaId)
    const m = t ? modeloMap.get(t.modeloHorarioId) : null
    return m ? m.diasAtivos.length * m.faixas.filter(f => f.tipo === 'aula').length : 0
  }, [projeto.turmas, wizardTurmaId, modeloMap])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Header + Produtividade */}
      <div className="card" style={{ padding: 18 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <BookOpen size={17} style={{ color: 'var(--h-accent-blue)' }} />
              Matriz Curricular Visual (Turmas × Disciplinas)
            </h3>
            <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '4px 0 0' }}>
              Clique na célula para configurar aulas e professores (inclusive em <strong>dupla</strong>), ou use o preenchimento rápido e clonagem entre turmas
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => openWizardForTurma(turmasVisiveis[0]?.id || '')}
              disabled={turmasAtivas.length === 0}
            >
              <ListChecks size={14} /> Lançar Turma Rápido
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={openCloneModal}
              disabled={turmasAtivas.length < 2}
            >
              <Copy size={14} /> Clonar Grade
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDiscManagerOpen(true)}>
              <Settings2 size={14} /> Disciplinas ({disciplinasUnicas.length})
            </button>
          </div>
        </div>

        {/* Barra de Filtros + Nova Disciplina */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 10,
            borderRadius: 12,
            background: 'hsl(var(--bg-elevated))',
            border: '1px solid hsl(var(--border-subtle))',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <Search size={13} style={{ position: 'absolute', left: 10, top: 10, color: 'hsl(var(--text-muted))' }} />
              <input
                className="form-input"
                style={{ paddingLeft: 30, width: 165, fontSize: 12 }}
                placeholder="Filtrar turma..."
                value={buscaTurma}
                onChange={e => setBuscaTurma(e.target.value)}
              />
            </div>
            {projeto.sedes.length > 1 && (
              <select className="form-input" style={{ width: 140, fontSize: 12 }} value={filtroSede} onChange={e => setFiltroSede(e.target.value)}>
                <option value="todas">Todas Sedes</option>
                {projeto.sedes.map(s => (
                  <option key={s.id} value={s.id}>{s.nome}</option>
                ))}
              </select>
            )}
            <select className="form-input" style={{ width: 135, fontSize: 12 }} value={filtroTurno} onChange={e => setFiltroTurno(e.target.value)}>
              <option value="todos">Todos Turnos</option>
              {turnosDisponiveis.map(tr => (
                <option key={tr} value={tr}>{tr}</option>
              ))}
            </select>
            {segmentosDisponiveis.length > 0 && (
              <select className="form-input" style={{ width: 160, fontSize: 12 }} value={filtroSeg} onChange={e => setFiltroSeg(e.target.value)}>
                <option value="todos">Todos Segmentos</option>
                {segmentosDisponiveis.map(seg => (
                  <option key={seg} value={seg}>{seg}</option>
                ))}
              </select>
            )}
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={somenteDisciplinasUsadas}
                onChange={e => setSomenteDisciplinasUsadas(e.target.checked)}
              />
              Só disciplinas com aulas
            </label>
          </div>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              className="form-input"
              style={{ width: 175, fontSize: 12 }}
              placeholder="Nova disciplina (ex: Robótica)..."
              value={novaDiscNome}
              onChange={e => setNovaDiscNome(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addDisciplinaRapida()}
            />
            <select
              className="form-input"
              style={{ width: 145, fontSize: 12 }}
              value={novaDiscAmb}
              onChange={e => setNovaDiscAmb(e.target.value)}
            >
              <option value="">Ambiente padrão...</option>
              {projeto.ambientes.map(a => (
                <option key={a.id} value={a.id}>{a.nome}</option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={addDisciplinaRapida}
              title="Adicionar disciplina à matriz"
            >
              <Plus size={13} /> Disciplina
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => openNewDiscModal(novaDiscNome, novaDiscAmb)}
              title="Criar disciplina com formulário detalhado (cor, sigla, peso cognitivo, regras)"
            >
              <SlidersHorizontal size={13} /> Detalhada
            </button>
          </div>
        </div>
      </div>

      {/* Matriz Interativa Sticky */}
      <div tabIndex={0} role="region" aria-label="Matriz Curricular Turmas por Disciplinas" className="horario-sticky-table-wrap">
        <table>
          <thead>
            <tr>
              <th className="horario-sticky-corner" style={{ minWidth: 185, textAlign: 'left', padding: '10px 12px' }}>
                Turma / Carga ({turmasVisiveis.length})
              </th>
              {disciplinasVisiveis.map(d => {
                const info = cargaPorDisciplina.get(d.id)
                const totalAulasDisc = info?.totalAulas || 0
                const amb = d.ambientePadraoId ? projeto.ambientes.find(a => a.id === d.ambientePadraoId) : null
                const ambIcon =
                  amb?.tipo === 'quadra' ? '🏟️' : amb?.tipo === 'laboratorio' ? '🧪' : amb?.tipo === 'informatica' ? '💻' : amb ? '📍' : null

                return (
                  <th key={d.id} style={{ textAlign: 'center', minWidth: 110, padding: '4px 3px' }}>
                    <button
                      type="button"
                      className="horario-disc-header-btn"
                      onClick={() => openEditDiscModal(d)}
                      title={`Clique para gerenciar ou editar: ${d.nome}\nCarga: ${totalAulasDisc} aulas em ${info?.turmasCount || 0} turmas`}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span
                          style={{
                            padding: '2px 8px',
                            borderRadius: 6,
                            background: `${d.cor}22`,
                            border: `1px solid ${d.cor}44`,
                            color: d.cor,
                            fontWeight: 800,
                            fontSize: 11,
                            letterSpacing: '0.02em',
                          }}
                        >
                          {d.sigla}
                        </span>
                        {d.pesoCognitivo === 'alto' && (
                          <span title="Peso cognitivo alto (prioriza manhãs e 1ºs horários)" style={{ fontSize: 10 }}>
                            🧠
                          </span>
                        )}
                        {ambIcon && (
                          <span title={`Ambiente padrão: ${amb?.nome}`} style={{ fontSize: 10 }}>
                            {ambIcon}
                          </span>
                        )}
                        <Edit2 size={11} className="horario-disc-edit-icon" />
                      </div>
                      <span
                        title={d.nome}
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: 'hsl(var(--text-secondary))',
                          maxWidth: 102,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {d.nome}
                      </span>
                      <span
                        style={{
                          fontSize: 9,
                          fontWeight: 600,
                          color: totalAulasDisc > 0 ? 'hsl(var(--text-muted))' : 'hsl(var(--text-disabled))',
                        }}
                      >
                        {totalAulasDisc > 0 ? `${totalAulasDisc} aulas` : 'Sem aulas'}
                      </span>
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {turmasVisiveis.map(turma => {
              const mod = modeloMap.get(turma.modeloHorarioId)
              const cap = mod ? mod.diasAtivos.length * mod.faixas.filter(f => f.tipo === 'aula').length : 0
              const totalTurma = projeto.alocacoes
                .filter(a => a.turmaId === turma.id)
                .reduce((acc, a) => acc + (a.aulasSemana || 0), 0)
              const over = totalTurma > cap
              const full = totalTurma === cap && cap > 0

              return (
                <tr key={turma.id}>
                  <th
                    className="horario-sticky-col"
                    style={{
                      textAlign: 'left',
                      padding: '8px 12px',
                      textTransform: 'none',
                      letterSpacing: 'normal',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: 'hsl(var(--text-primary))' }}>{turma.nome}</div>
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            marginTop: 2,
                            color: over ? 'var(--h-accent-red)' : full ? 'var(--h-accent-green)' : 'var(--h-accent-amber)',
                          }}
                        >
                          {totalTurma}/{cap} aulas
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        onClick={() => openWizardForTurma(turma.id)}
                        title={`Lançar todas as disciplinas de ${turma.nome}`}
                      >
                        <ListChecks size={13} />
                      </button>
                    </div>
                  </th>

                  {disciplinasVisiveis.map(disc => {
                    const al = getAloc(turma.id, disc.id)
                    const hasData = al && al.aulasSemana > 0
                    const semProf = hasData && al.professoresIds.length === 0
                    const isDupla = hasData && al.professoresIds.length >= 2
                    const profNames = (al?.professoresIds || [])
                      .map(pid => profMap.get(pid)?.apelido || profMap.get(pid)?.nome?.split(' ')[0] || '?')
                      .join(' + ')

                    return (
                      <td key={disc.id} style={{ padding: 5, textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => openEditor(turma.id, disc.id)}
                          style={{
                            width: '100%',
                            minHeight: 52,
                            padding: '5px 6px',
                            borderRadius: 10,
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 2,
                            background: semProf ? 'var(--h-accent-red-soft)' : hasData ? `${disc.cor}16` : 'transparent',
                            border: semProf
                              ? '1.5px dashed var(--h-accent-red-border)'
                              : hasData
                              ? `1px solid ${disc.cor}44`
                              : '1px dashed hsl(var(--border-subtle))',
                            color: 'inherit',
                          }}
                        >
                          {hasData ? (
                            <>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                <span style={{ fontSize: 15, fontWeight: 800, color: semProf ? 'var(--h-accent-red)' : disc.cor }}>
                                  {al.aulasSemana}
                                </span>
                                {isDupla && (
                                  <span
                                    title="Aula em Dupla / Co-docência"
                                    style={{
                                      fontSize: 9,
                                      fontWeight: 800,
                                      padding: '1px 5px',
                                      borderRadius: 5,
                                      background: 'var(--h-accent-purple-soft)',
                                      color: 'var(--h-accent-purple)',
                                    }}
                                  >
                                    DUPLA
                                  </span>
                                )}
                                {al.syncGroupId && <Link2 size={11} style={{ color: '#0891b2' }} />}
                              </div>
                              <div
                                style={{
                                  fontSize: 10,
                                  fontWeight: 600,
                                  color: semProf ? 'var(--h-accent-red)' : 'hsl(var(--text-secondary))',
                                  maxWidth: 92,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {semProf ? 'Sem prof.' : profNames}
                              </div>
                            </>
                          ) : (
                            <span style={{ fontSize: 14, color: 'hsl(var(--text-disabled))' }}>+</span>
                          )}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
            {turmasVisiveis.length === 0 && (
              <tr>
                <td colSpan={disciplinasVisiveis.length + 1} style={{ padding: 28, textAlign: 'center', fontSize: 13, color: 'hsl(var(--text-muted))' }}>
                  Nenhuma turma ativa para o filtro selecionado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Modal: Editor da Célula */}
      <dialog
        ref={dialogRef}
        aria-labelledby="cell-editor-title"
        closedby="any"
        onClose={() => setEditingKey(null)}
        style={{
          margin: 'auto',
          padding: 0,
          borderRadius: 18,
          border: '1px solid hsl(var(--border-default))',
          background: 'hsl(var(--bg-surface))',
          color: 'hsl(var(--text-primary))',
          width: 'min(94vw, 580px)',
          maxHeight: '90vh',
          boxShadow: '0 24px 80px rgba(0,0,0,0.45)',
        }}
      >
        {editingKey && (
          <form onSubmit={saveCell} style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid hsl(var(--border-subtle))', paddingBottom: 12 }}>
              <div>
                <h1 id="cell-editor-title" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>
                  {turmaEditing?.nome} • {discEditing?.nome}
                </h1>
                <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '3px 0 0' }}>
                  Defina carga semanal, professores (1 ou em dupla), agrupamento e ambiente
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setEditingKey(null)} aria-label="Fechar">
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 12 }}>
              <div>
                <label className="form-label">Aulas / Sem</label>
                <input
                  autoFocus
                  type="number"
                  min={0}
                  max={20}
                  className="form-input"
                  value={formAulas}
                  onChange={e => setFormAulas(Math.max(0, parseInt(e.target.value || '0', 10)))}
                />
              </div>
              <div>
                <label className="form-label">Disposição na Semana</label>
                <select className="form-input" value={formDist} onChange={e => setFormDist(e.target.value as TipoDistribuicao)}>
                  {DISTRIBUICAO_OPTS.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} — {opt.desc}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                <label className="form-label" style={{ margin: 0 }}>
                  Professores ({formProfs.length} selecionado{formProfs.length === 1 ? '' : 's'})
                </label>
                {formProfs.length >= 2 && (
                  <span className="badge badge-purple" style={{ fontSize: 10 }}>
                    Aula em Dupla / Co-docência
                  </span>
                )}
              </div>
              <div style={{ position: 'relative', marginBottom: 8 }}>
                <Search size={13} style={{ position: 'absolute', left: 10, top: 10, color: 'hsl(var(--text-muted))' }} />
                <input
                  className="form-input"
                  style={{ paddingLeft: 30, fontSize: 12 }}
                  placeholder="Filtrar professor pelo nome..."
                  value={profSearchModal}
                  onChange={e => setProfSearchModal(e.target.value)}
                />
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))',
                  gap: 6,
                  maxHeight: 185,
                  overflowY: 'auto',
                  padding: 10,
                  borderRadius: 10,
                  background: 'hsl(var(--bg-elevated))',
                  border: '1px solid hsl(var(--border-subtle))',
                }}
              >
                {profsFiltradosModal.map(prof => {
                  const selected = formProfs.includes(prof.id)
                  const carga = cargaPorProfessor.get(prof.id) || 0
                  return (
                    <label
                      key={prof.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        padding: '6px 8px',
                        borderRadius: 8,
                        cursor: 'pointer',
                        fontSize: 12,
                        fontWeight: selected ? 700 : 500,
                        background: selected ? 'var(--h-accent-blue-soft)' : 'transparent',
                        border: selected ? '1px solid var(--h-accent-blue-border)' : '1px solid transparent',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        <input type="checkbox" checked={selected} onChange={() => toggleProfInForm(prof.id)} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{prof.nome}</span>
                      </span>
                      <span style={{ fontSize: 10, color: 'hsl(var(--text-muted))', flexShrink: 0 }}>
                        {carga}/{prof.maxAulasSemana}h
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label className="form-label">Ambiente / Sala Especial</label>
                <select className="form-input" value={formAmb} onChange={e => setFormAmb(e.target.value)}>
                  <option value="">Sala padrão da turma</option>
                  {projeto.ambientes.map(a => (
                    <option key={a.id} value={a.id}>{a.nome}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label" title="Turmas com o mesmo código de sincronismo terão esta aula exatamente no mesmo dia e horário">
                  Código de Sincronismo (Opcional)
                </label>
                <input
                  className="form-input"
                  placeholder="Ex: ELETIVA-1"
                  value={formSync}
                  onChange={e => setFormSync(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTop: '1px solid hsl(var(--border-subtle))' }}>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  onChange({
                    ...projeto,
                    alocacoes: projeto.alocacoes.filter(
                      a => !(a.turmaId === editingKey.turmaId && a.disciplinaId === editingKey.disciplinaId)
                    ),
                  })
                  setEditingKey(null)
                }}
              >
                <Trash2 size={13} /> Zerar Célula
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingKey(null)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Check size={14} /> Salvar
                </button>
              </div>
            </div>
          </form>
        )}
      </dialog>

      {/* Modal: Clonar Grade de Turma para Outras Turmas */}
      <dialog
        ref={cloneDialogRef}
        aria-labelledby="clone-title"
        closedby="any"
        onClose={() => setCloneModalOpen(false)}
        style={{
          margin: 'auto',
          padding: 0,
          borderRadius: 18,
          border: '1px solid hsl(var(--border-default))',
          background: 'hsl(var(--bg-surface))',
          color: 'hsl(var(--text-primary))',
          width: 'min(94vw, 560px)',
          maxHeight: '90vh',
          boxShadow: '0 24px 80px rgba(0,0,0,0.45)',
        }}
      >
        {cloneModalOpen && (
          <form onSubmit={executeClone} style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h1 id="clone-title" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>
                  Clonar Matriz Curricular entre Turmas
                </h1>
                <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '3px 0 0' }}>
                  Copie todas as disciplinas, cargas e regras de uma turma pronta para outras turmas semelhantes
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setCloneModalOpen(false)} aria-label="Fechar">
                <X size={16} />
              </button>
            </div>

            <div>
              <label className="form-label">Turma Modelo (Origem)</label>
              <select
                autoFocus
                className="form-input"
                value={cloneSourceId}
                onChange={e => setCloneSourceId(e.target.value)}
              >
                {turmasAtivas.map(t => {
                  const qtd = projeto.alocacoes.filter(a => a.turmaId === t.id).reduce((acc, a) => acc + a.aulasSemana, 0)
                  return (
                    <option key={t.id} value={t.id}>
                      {t.nome} ({qtd} aulas cadastradas)
                    </option>
                  )
                })}
              </select>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>
              <input type="checkbox" checked={cloneKeepProfs} onChange={e => setCloneKeepProfs(e.target.checked)} />
              Copiar também os professores atribuídos (desmarque se cada turma tiver docentes próprios)
            </label>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label className="form-label" style={{ margin: 0 }}>
                  Turmas de Destino ({cloneTargetIds.length} selecionadas)
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: 11 }}
                    onClick={() => setCloneTargetIds(turmasVisiveis.filter(t => t.id !== cloneSourceId).map(t => t.id))}
                  >
                    Selecionar Visíveis
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" style={{ fontSize: 11 }} onClick={() => setCloneTargetIds([])}>
                    Limpar
                  </button>
                </div>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))',
                  gap: 6,
                  maxHeight: 220,
                  overflowY: 'auto',
                  padding: 10,
                  borderRadius: 10,
                  background: 'hsl(var(--bg-elevated))',
                  border: '1px solid hsl(var(--border-subtle))',
                }}
              >
                {turmasAtivas
                  .filter(t => t.id !== cloneSourceId)
                  .map(t => {
                    const checked = cloneTargetIds.includes(t.id)
                    return (
                      <label
                        key={t.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '6px 8px',
                          borderRadius: 8,
                          cursor: 'pointer',
                          fontSize: 12,
                          fontWeight: checked ? 700 : 500,
                          background: checked ? 'var(--h-accent-blue-soft)' : 'transparent',
                          border: checked ? '1px solid var(--h-accent-blue-border)' : '1px solid transparent',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCloneTargetIds(prev => (checked ? prev.filter(id => id !== t.id) : [...prev, t.id]))
                          }
                        />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.nome}</span>
                      </label>
                    )
                  })}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 8 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCloneModalOpen(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={cloneTargetIds.length === 0}>
                <Copy size={13} /> Aplicar em {cloneTargetIds.length} Turma(s)
              </button>
            </div>
          </form>
        )}
      </dialog>

      {/* Modal: Lançamento Rápido de Disciplinas da Turma */}
      <dialog
        ref={wizardDialogRef}
        aria-labelledby="wizard-title"
        closedby="any"
        onClose={() => setWizardOpen(false)}
        style={{
          margin: 'auto',
          padding: 0,
          borderRadius: 18,
          border: '1px solid hsl(var(--border-default))',
          background: 'hsl(var(--bg-surface))',
          color: 'hsl(var(--text-primary))',
          width: 'min(95vw, 760px)',
          maxHeight: '90vh',
          boxShadow: '0 24px 80px rgba(0,0,0,0.45)',
        }}
      >
        {wizardOpen && (
          <form onSubmit={saveWizard} style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div>
                <h1 id="wizard-title" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>
                  Lançamento Rápido por Turma
                </h1>
                <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '3px 0 0' }}>
                  Defina todas as disciplinas e docentes de uma turma de uma só vez
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setWizardOpen(false)} aria-label="Fechar">
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center' }}>
              <select
                autoFocus
                className="form-input"
                style={{ maxWidth: 320, fontWeight: 700 }}
                value={wizardTurmaId}
                onChange={e => changeWizardTurma(e.target.value)}
              >
                {turmasAtivas.map(t => (
                  <option key={t.id} value={t.id}>{t.nome}</option>
                ))}
              </select>

              <span
                className={`badge ${
                  wizardTotalAulas > wizardCapTurma
                    ? 'badge-danger'
                    : wizardTotalAulas === wizardCapTurma && wizardCapTurma > 0
                    ? 'badge-success'
                    : 'badge-warning'
                }`}
                style={{ fontSize: 12, fontWeight: 800, padding: '6px 12px' }}
              >
                Total: {wizardTotalAulas}/{wizardCapTurma} aulas semanais
              </span>
            </div>

            <div className="horario-sticky-table-wrap" style={{ maxHeight: 390 }}>
              <table>
                <thead>
                  <tr>
                    <th style={{ padding: '8px 10px', textAlign: 'left' }}>Disciplina</th>
                    <th style={{ width: 92, padding: '8px 6px', textAlign: 'center' }}>Aulas/Sem</th>
                    <th style={{ padding: '8px 8px', textAlign: 'left' }}>Professor Principal</th>
                    <th style={{ width: 170, padding: '8px 8px', textAlign: 'left' }}>Agrupamento</th>
                  </tr>
                </thead>
                <tbody>
                  {disciplinasUnicas.map(d => {
                    const row = wizardDraft[d.id] || { aulas: 0, profId: '', dist: 'max_2_dia' as TipoDistribuicao }
                    return (
                      <tr key={d.id}>
                        <td style={{ padding: '6px 10px', fontWeight: 700, fontSize: 12 }}>
                          <span style={{ color: d.cor, marginRight: 6 }}>●</span>
                          {d.nome}
                        </td>
                        <td style={{ padding: '5px 6px', textAlign: 'center' }}>
                          <input
                            type="number"
                            min={0}
                            max={20}
                            className="form-input"
                            style={{ width: 68, padding: '4px 6px', textAlign: 'center', fontWeight: 800 }}
                            value={row.aulas}
                            onChange={e =>
                              setWizardDraft(prev => ({
                                ...prev,
                                [d.id]: { ...row, aulas: Math.max(0, parseInt(e.target.value || '0', 10)) },
                              }))
                            }
                          />
                        </td>
                        <td style={{ padding: '5px 8px' }}>
                          <select
                            className="form-input"
                            style={{ padding: '5px 8px', fontSize: 12 }}
                            value={row.profId}
                            disabled={row.aulas <= 0}
                            onChange={e =>
                              setWizardDraft(prev => ({ ...prev, [d.id]: { ...row, profId: e.target.value } }))
                            }
                          >
                            <option value="">Selecionar professor...</option>
                            {projeto.professores.map(p => (
                              <option key={p.id} value={p.id}>{p.nome}</option>
                            ))}
                          </select>
                        </td>
                        <td style={{ padding: '5px 8px' }}>
                          <select
                            className="form-input"
                            style={{ padding: '5px 8px', fontSize: 12 }}
                            value={row.dist}
                            disabled={row.aulas <= 0}
                            onChange={e =>
                              setWizardDraft(prev => ({
                                ...prev,
                                [d.id]: { ...row, dist: e.target.value as TipoDistribuicao },
                              }))
                            }
                          >
                            {DISTRIBUICAO_OPTS.map(o => (
                              <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setWizardOpen(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary btn-sm">
                <Check size={14} /> Aplicar Grade na Turma
              </button>
            </div>
          </form>
        )}
      </dialog>

      {/* Modal: Gerenciar Todas as Disciplinas (Lista, Busca, Filtros e Ações) */}
      <dialog
        ref={discDialogRef}
        aria-labelledby="disc-mgr-title"
        closedby="any"
        onClose={() => setDiscManagerOpen(false)}
        style={{
          margin: 'auto',
          padding: 0,
          borderRadius: 18,
          border: '1px solid hsl(var(--border-default))',
          background: 'hsl(var(--bg-surface))',
          color: 'hsl(var(--text-primary))',
          width: 'min(95vw, 920px)',
          maxHeight: '90vh',
          boxShadow: '0 24px 80px rgba(0,0,0,0.45)',
        }}
      >
        {discManagerOpen && (
          <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Header do Gerenciador */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <h1 id="disc-mgr-title" style={{ fontSize: 17, fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Settings2 size={18} style={{ color: 'var(--h-accent-blue)' }} />
                  Gerenciar Disciplinas ({disciplinasUnicas.length})
                </h1>
                <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '3px 0 0' }}>
                  Personalize siglas, cores na grade, ambiente padrão, peso cognitivo e regras de horário
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={restaurarPadroesBNCC}
                  title="Importar ou restaurar disciplinas padrão da BNCC que estejam faltando"
                >
                  <Sparkles size={13} style={{ color: 'var(--h-accent-purple)' }} /> Restaurar BNCC
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => openNewDiscModal()}
                >
                  <Plus size={14} /> Nova Disciplina
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  onClick={() => setDiscManagerOpen(false)}
                  aria-label="Fechar"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Barra de Busca e Filtros Rápidos */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                borderRadius: 12,
                background: 'hsl(var(--bg-elevated))',
                border: '1px solid hsl(var(--border-subtle))',
              }}
            >
              <div style={{ position: 'relative', flex: '1 1 200px', minWidth: 180 }}>
                <Search size={13} style={{ position: 'absolute', left: 10, top: 10, color: 'hsl(var(--text-muted))' }} />
                <input
                  className="form-input"
                  style={{ paddingLeft: 30, fontSize: 12, width: '100%' }}
                  placeholder="Buscar disciplina por nome ou sigla..."
                  value={discManagerSearch}
                  onChange={e => setDiscManagerSearch(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <select
                  className="form-input"
                  style={{ fontSize: 12, padding: '4px 8px', width: 130 }}
                  value={discManagerFilterPeso}
                  onChange={e => setDiscManagerFilterPeso(e.target.value)}
                >
                  <option value="todos">Todos os pesos</option>
                  <option value="alto">Peso Alto</option>
                  <option value="medio">Peso Médio</option>
                  <option value="baixo">Peso Baixo</option>
                </select>

                <select
                  className="form-input"
                  style={{ fontSize: 12, padding: '4px 8px', width: 140 }}
                  value={discManagerFilterUso}
                  onChange={e => setDiscManagerFilterUso(e.target.value)}
                >
                  <option value="todos">Todas as matérias</option>
                  <option value="usadas">Com aulas na grade</option>
                  <option value="sem_uso">Sem aulas (0h)</option>
                </select>

                <select
                  className="form-input"
                  style={{ fontSize: 12, padding: '4px 8px', width: 145 }}
                  value={discManagerFilterAmb}
                  onChange={e => setDiscManagerFilterAmb(e.target.value)}
                >
                  <option value="todos">Todos ambientes</option>
                  <option value="com_ambiente">Com ambiente padrão</option>
                  <option value="sem_ambiente">Sala comum da turma</option>
                </select>
              </div>
            </div>

            {/* Tabela de Disciplinas */}
            <div className="horario-sticky-table-wrap" style={{ maxHeight: 420 }}>
              <table>
                <thead>
                  <tr>
                    <th style={{ padding: '8px 10px', textAlign: 'left' }}>Disciplina</th>
                    <th style={{ width: 80, padding: '8px 6px', textAlign: 'center' }}>Sigla</th>
                    <th style={{ width: 50, padding: '8px 6px', textAlign: 'center' }}>Cor</th>
                    <th style={{ width: 115, padding: '8px 6px', textAlign: 'left' }}>Peso Cogn.</th>
                    <th style={{ width: 85, padding: '8px 6px', textAlign: 'center' }} title="Evitar posicionar nas últimas aulas do turno">
                      Evitar Fim
                    </th>
                    <th style={{ width: 145, padding: '8px 6px', textAlign: 'left' }}>Ambiente Padrão</th>
                    <th style={{ width: 110, padding: '8px 6px', textAlign: 'center' }}>Uso na Matriz</th>
                    <th style={{ width: 95, padding: '8px 6px', textAlign: 'center' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {disciplinasFiltradasMgr.map(d => {
                    const info = cargaPorDisciplina.get(d.id)
                    const totalAulas = info?.totalAulas || 0
                    const turmasCount = info?.turmasCount || 0

                    return (
                      <tr key={d.id}>
                        {/* Nome da Disciplina */}
                        <td style={{ padding: '6px 10px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span
                              style={{
                                width: 10,
                                height: 10,
                                borderRadius: '50%',
                                background: d.cor,
                                flexShrink: 0,
                              }}
                            />
                            <input
                              className="form-input"
                              style={{ padding: '4px 8px', fontSize: 12, fontWeight: 700, width: '100%' }}
                              value={d.nome}
                              onChange={e => {
                                const nextProj = updateDisciplinaInProjeto(projeto, { ...d, nome: e.target.value })
                                onChange(nextProj)
                              }}
                            />
                          </div>
                        </td>

                        {/* Sigla */}
                        <td style={{ padding: '6px 6px' }}>
                          <input
                            className="form-input"
                            maxLength={6}
                            style={{
                              padding: '4px 6px',
                              fontSize: 12,
                              textAlign: 'center',
                              fontWeight: 800,
                              textTransform: 'uppercase',
                              color: d.cor,
                            }}
                            value={d.sigla}
                            onChange={e => {
                              const nextProj = updateDisciplinaInProjeto(projeto, {
                                ...d,
                                sigla: e.target.value.toUpperCase().trim(),
                              })
                              onChange(nextProj)
                            }}
                          />
                        </td>

                        {/* Cor */}
                        <td style={{ padding: '6px 6px', textAlign: 'center' }}>
                          <input
                            type="color"
                            value={d.cor}
                            onChange={e => {
                              const nextProj = updateDisciplinaInProjeto(projeto, { ...d, cor: e.target.value })
                              onChange(nextProj)
                            }}
                            title="Alterar cor da disciplina na grade"
                            style={{
                              width: 30,
                              height: 28,
                              borderRadius: 6,
                              border: 'none',
                              background: 'transparent',
                              cursor: 'pointer',
                            }}
                          />
                        </td>

                        {/* Peso Cognitivo */}
                        <td style={{ padding: '6px 6px' }}>
                          <select
                            className="form-input"
                            style={{ padding: '4px 6px', fontSize: 12 }}
                            value={d.pesoCognitivo || 'medio'}
                            onChange={e => {
                              const val = e.target.value as 'alto' | 'medio' | 'baixo'
                              const nextProj = updateDisciplinaInProjeto(projeto, {
                                ...d,
                                pesoCognitivo: val,
                                evitarUltimosHorarios: val === 'alto' ? true : d.evitarUltimosHorarios,
                              })
                              onChange(nextProj)
                            }}
                          >
                            <option value="alto">🧠 Alto (Manhã)</option>
                            <option value="medio">⚖️ Médio</option>
                            <option value="baixo">🎨 Baixo</option>
                          </select>
                        </td>

                        {/* Evitar Últimos Horários */}
                        <td style={{ padding: '6px 6px', textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={Boolean(d.evitarUltimosHorarios)}
                            onChange={e => {
                              const nextProj = updateDisciplinaInProjeto(projeto, {
                                ...d,
                                evitarUltimosHorarios: e.target.checked,
                              })
                              onChange(nextProj)
                            }}
                            title="Marque para evitar alocar esta disciplina nos últimos horários (ex: 5ª e 6ª aulas)"
                            style={{ cursor: 'pointer' }}
                          />
                        </td>

                        {/* Ambiente Padrão */}
                        <td style={{ padding: '6px 6px' }}>
                          <select
                            className="form-input"
                            style={{ padding: '4px 6px', fontSize: 12 }}
                            value={d.ambientePadraoId || ''}
                            onChange={e => {
                              const nextProj = updateDisciplinaInProjeto(projeto, {
                                ...d,
                                ambientePadraoId: e.target.value || undefined,
                              })
                              onChange(nextProj)
                            }}
                          >
                            <option value="">Sala padrão da turma</option>
                            {projeto.ambientes.map(a => (
                              <option key={a.id} value={a.id}>
                                {a.nome}
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* Carga e Uso */}
                        <td style={{ padding: '6px 6px', textAlign: 'center' }}>
                          <span
                            className={`badge ${totalAulas > 0 ? 'badge-primary' : 'badge-subtle'}`}
                            style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px' }}
                            title={
                              totalAulas > 0
                                ? `${totalAulas} aulas semanais distribuídas em ${turmasCount} turma(s)`
                                : 'Nenhuma turma possui esta disciplina na grade'
                            }
                          >
                            {totalAulas > 0 ? `${totalAulas}h (${turmasCount}t)` : 'Sem uso'}
                          </span>
                        </td>

                        {/* Ações */}
                        <td style={{ padding: '6px 6px', textAlign: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon btn-sm"
                              onClick={() => openEditDiscModal(d)}
                              title="Editar formulário completo desta disciplina"
                            >
                              <Edit2 size={13} style={{ color: 'var(--h-accent-blue)' }} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon btn-sm"
                              onClick={() => duplicarDisciplina(d)}
                              title="Duplicar disciplina"
                            >
                              <Copy size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon btn-sm"
                              style={{ color: 'var(--h-accent-red)' }}
                              onClick={() => requestDeleteDisc(d)}
                              title="Excluir disciplina"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                  {disciplinasFiltradasMgr.length === 0 && (
                    <tr>
                      <td colSpan={8} style={{ padding: 32, textAlign: 'center', color: 'hsl(var(--text-muted))', fontSize: 13 }}>
                        Nenhuma disciplina corresponde aos critérios de pesquisa.
                        <div style={{ marginTop: 8 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setDiscManagerSearch('')
                              setDiscManagerFilterPeso('todos')
                              setDiscManagerFilterUso('todos')
                              setDiscManagerFilterAmb('todos')
                            }}
                          >
                            Limpar filtros
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Rodapé do Gerenciador */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6, borderTop: '1px solid hsl(var(--border-subtle))' }}>
              <span style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                Total: <strong>{disciplinasUnicas.length}</strong> disciplinas cadastradas
              </span>
              <button
                type="button"
                autoFocus
                className="btn btn-primary btn-sm"
                onClick={() => setDiscManagerOpen(false)}
              >
                <Check size={14} /> Concluir
              </button>
            </div>
          </div>
        )}
      </dialog>

      {/* Modal: Criar ou Editar Disciplina Individualmente (Formulário Completo + Live Preview) */}
      <dialog
        ref={singleDiscDialogRef}
        aria-labelledby="single-disc-title"
        closedby="any"
        onClose={() => setSingleDiscModalOpen(false)}
        style={{
          margin: 'auto',
          padding: 0,
          borderRadius: 18,
          border: '1px solid hsl(var(--border-default))',
          background: 'hsl(var(--bg-surface))',
          color: 'hsl(var(--text-primary))',
          width: 'min(95vw, 620px)',
          maxHeight: '90vh',
          boxShadow: '0 24px 80px rgba(0,0,0,0.45)',
        }}
      >
        {singleDiscModalOpen && (
          <form onSubmit={saveSingleDisc} style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Header do Form */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid hsl(var(--border-subtle))', paddingBottom: 12 }}>
              <div>
                <h1 id="single-disc-title" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>
                  {singleDiscIsNew ? 'Criar Nova Disciplina' : `Editar Disciplina: ${singleDiscNome}`}
                </h1>
                <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '3px 0 0' }}>
                  {singleDiscIsNew
                    ? 'Adicione uma nova matéria à matriz curricular e configure suas regras pedagógicas'
                    : 'Personalize sigla, cor, ambiente padrão e peso cognitivo no algoritmo de horário'}
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setSingleDiscModalOpen(false)} aria-label="Fechar">
                <X size={16} />
              </button>
            </div>

            {/* Live Preview Card */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                borderRadius: 12,
                background: `${singleDiscCor}12`,
                border: `1.5px solid ${singleDiscCor}38`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <span
                  style={{
                    padding: '4px 10px',
                    borderRadius: 8,
                    background: `${singleDiscCor}24`,
                    border: `1px solid ${singleDiscCor}55`,
                    color: singleDiscCor,
                    fontWeight: 800,
                    fontSize: 13,
                    letterSpacing: '0.04em',
                    flexShrink: 0,
                  }}
                >
                  {singleDiscSigla || 'SIGLA'}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 800,
                      color: 'hsl(var(--text-primary))',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {singleDiscNome || 'Nome da Disciplina'}
                  </div>
                  <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))', display: 'flex', gap: 8, marginTop: 2 }}>
                    <span>
                      {singleDiscPeso === 'alto' ? '🧠 Peso Alto' : singleDiscPeso === 'baixo' ? '🎨 Peso Baixo' : '⚖️ Peso Médio'}
                    </span>
                    {singleDiscEvitarFim && <span>• ⏰ Evita últimos horários</span>}
                    {singleDiscAmb && (
                      <span>• 📍 {projeto.ambientes.find(a => a.id === singleDiscAmb)?.nome || 'Ambiente'}</span>
                    )}
                  </div>
                </div>
              </div>
              <span style={{ fontSize: 10, fontWeight: 700, color: singleDiscCor, flexShrink: 0 }}>
                Preview na Grade
              </span>
            </div>

            {/* Nome da Disciplina + Sigla */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: 12 }}>
              <div>
                <label className="form-label">
                  Nome da Disciplina <span style={{ color: 'var(--h-accent-red)' }}>*</span>
                </label>
                <input
                  autoFocus
                  required
                  className="form-input"
                  placeholder="Ex: Robótica e Pensamento Computacional"
                  value={singleDiscNome}
                  onChange={e => {
                    const val = e.target.value
                    setSingleDiscNome(val)
                    if (singleDiscIsNew && !singleDiscCustomSigla) {
                      setSingleDiscSigla(gerarSiglaDisciplina(val))
                    }
                  }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label" style={{ margin: 0 }}>
                    Sigla (até 6)
                  </label>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ padding: '0 4px', fontSize: 10, height: 18 }}
                    onClick={() => {
                      setSingleDiscSigla(gerarSiglaDisciplina(singleDiscNome))
                      setSingleDiscCustomSigla(false)
                    }}
                    title="Regerar sigla sugerida com base no nome"
                  >
                    <Wand2 size={10} /> Auto
                  </button>
                </div>
                <input
                  maxLength={6}
                  className="form-input"
                  style={{ fontWeight: 800, textAlign: 'center', textTransform: 'uppercase', color: singleDiscCor }}
                  placeholder="ROB"
                  value={singleDiscSigla}
                  onChange={e => {
                    setSingleDiscSigla(e.target.value.toUpperCase().trim())
                    setSingleDiscCustomSigla(true)
                  }}
                />
              </div>
            </div>

            {/* Seletor de Cor da Disciplina */}
            <div>
              <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Palette size={13} /> Cor da Disciplina na Grade
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {PALETTE.map(cor => {
                  const isChecked = singleDiscCor.toLowerCase() === cor.toLowerCase()
                  return (
                    <button
                      key={cor}
                      type="button"
                      className="horario-color-swatch-btn"
                      aria-checked={isChecked}
                      style={{ background: cor }}
                      onClick={() => setSingleDiscCor(cor)}
                      title={`Selecionar cor ${cor}`}
                    >
                      {isChecked && <Check size={14} color="#ffffff" style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.6))' }} />}
                    </button>
                  )
                })}
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 6 }}>
                  <input
                    type="color"
                    value={singleDiscCor}
                    onChange={e => setSingleDiscCor(e.target.value)}
                    style={{ width: 30, height: 28, borderRadius: 6, border: 'none', background: 'transparent', cursor: 'pointer' }}
                    title="Escolher cor personalizada"
                  />
                  <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'hsl(var(--text-muted))' }}>
                    {singleDiscCor}
                  </span>
                </div>
              </div>
            </div>

            {/* Peso Cognitivo */}
            <div>
              <label className="form-label">
                Peso Cognitivo no Horário (Importância de Posicionamento)
              </label>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="horario-weight-card"
                  data-selected={singleDiscPeso === 'alto'}
                  onClick={() => {
                    setSingleDiscPeso('alto')
                    setSingleDiscEvitarFim(true)
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span>🧠</span> Alto (1ºs horários)
                  </div>
                  <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                    Prioriza 1ª, 2ª e 3ª aulas da manhã quando o foco é maior (Matemática, Física, Redação).
                  </div>
                </button>

                <button
                  type="button"
                  className="horario-weight-card"
                  data-selected={singleDiscPeso === 'medio'}
                  onClick={() => setSingleDiscPeso('medio')}
                >
                  <div style={{ fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span>⚖️</span> Médio (Equilibrado)
                  </div>
                  <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                    Distribuição balanceada ao longo do dia (História, Geografia, Biologia, Inglês).
                  </div>
                </button>

                <button
                  type="button"
                  className="horario-weight-card"
                  data-selected={singleDiscPeso === 'baixo'}
                  onClick={() => {
                    setSingleDiscPeso('baixo')
                    setSingleDiscEvitarFim(false)
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span>🎨</span> Baixo (Flexível)
                  </div>
                  <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>
                    Flexível, excelente para os últimos horários do turno (Artes, Ed. Física, Projetos).
                  </div>
                </button>
              </div>
            </div>

            {/* Evitar Últimos Horários + Ambiente Padrão */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label className="form-label">Ambiente Especial Padrão</label>
                <select
                  className="form-input"
                  value={singleDiscAmb}
                  onChange={e => setSingleDiscAmb(e.target.value)}
                >
                  <option value="">Sala padrão da turma</option>
                  {projeto.ambientes.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.nome}
                    </option>
                  ))}
                </select>
                <p style={{ fontSize: 11, color: 'hsl(var(--text-muted))', margin: '4px 0 0' }}>
                  Ex: Quadra para Ed. Física, Laboratório para Ciências
                </p>
              </div>

              <div>
                <label className="form-label">Restrição de Fim de Turno</label>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'hsl(var(--bg-elevated))',
                    border: '1px solid hsl(var(--border-subtle))',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={singleDiscEvitarFim}
                    onChange={e => setSingleDiscEvitarFim(e.target.checked)}
                  />
                  <span>Evitar 5ª e 6ª aulas</span>
                </label>
                <p style={{ fontSize: 11, color: 'hsl(var(--text-muted))', margin: '4px 0 0' }}>
                  O otimizador penalizará aulas desta disciplina no fim do turno
                </p>
              </div>
            </div>

            {/* Estatísticas de uso na escola (quando editando) */}
            {!singleDiscIsNew && (
              <div
                style={{
                  padding: 10,
                  borderRadius: 10,
                  background: 'hsl(var(--bg-elevated))',
                  border: '1px solid hsl(var(--border-subtle))',
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                  Uso Atual na Escola:
                </div>
                {(() => {
                  const info = cargaPorDisciplina.get(singleDiscId)
                  if (!info || info.totalAulas === 0) {
                    return (
                      <span style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                        Esta disciplina ainda não possui aulas alocadas em nenhuma turma.
                      </span>
                    )
                  }
                  return (
                    <div>
                      <div style={{ fontSize: 12, color: 'hsl(var(--text-secondary))', marginBottom: 6 }}>
                        Alocada em <strong>{info.turmasCount} turma(s)</strong>, totalizando{' '}
                        <strong>{info.totalAulas} aulas semanais</strong>.
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {info.turmas.map(t => (
                          <span
                            key={t.id}
                            className="badge badge-subtle"
                            style={{ fontSize: 10, fontWeight: 600 }}
                          >
                            {t.nome}: {t.aulas}h
                          </span>
                        ))}
                      </div>
                    </div>
                  )
                })()}
              </div>
            )}

            {/* Rodapé do Form */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTop: '1px solid hsl(var(--border-subtle))' }}>
              {!singleDiscIsNew ? (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    const disc = projeto.disciplinas.find(d => d.id === singleDiscId)
                    if (disc) requestDeleteDisc(disc)
                  }}
                >
                  <Trash2 size={13} /> Excluir Disciplina
                </button>
              ) : (
                <div />
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSingleDiscModalOpen(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Check size={14} /> {singleDiscIsNew ? 'Adicionar Disciplina' : 'Salvar Alterações'}
                </button>
              </div>
            </div>
          </form>
        )}
      </dialog>

      {/* Modal: Confirmação de Exclusão de Disciplina */}
      <dialog
        ref={deleteConfirmDialogRef}
        aria-labelledby="delete-confirm-title"
        closedby="any"
        onClose={() => setDeleteConfirmOpen(false)}
        style={{
          margin: 'auto',
          padding: 0,
          borderRadius: 18,
          border: '1px solid hsl(var(--border-default))',
          background: 'hsl(var(--bg-surface))',
          color: 'hsl(var(--text-primary))',
          width: 'min(92vw, 480px)',
          boxShadow: '0 24px 80px rgba(0,0,0,0.5)',
        }}
      >
        {deleteConfirmOpen && discToDelete && (
          <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'var(--h-accent-red-soft)',
                  border: '1px solid var(--h-accent-red-border)',
                  color: 'var(--h-accent-red)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <AlertTriangle size={20} />
              </div>
              <div>
                <h1 id="delete-confirm-title" style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>
                  Excluir Disciplina?
                </h1>
                <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '2px 0 0' }}>
                  {discToDelete.sigla} • {discToDelete.nome}
                </p>
              </div>
            </div>

            {(() => {
              const info = cargaPorDisciplina.get(discToDelete.id)
              const totalAulas = info?.totalAulas || 0
              const turmasCount = info?.turmasCount || 0

              if (totalAulas > 0) {
                return (
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: 'var(--h-accent-red-soft)',
                      border: '1px solid var(--h-accent-red-border)',
                      fontSize: 12,
                      color: 'hsl(var(--text-primary))',
                      lineHeight: 1.5,
                    }}
                  >
                    <strong>Atenção:</strong> Esta disciplina está sendo utilizada em{' '}
                    <strong>{turmasCount} turma(s)</strong>, somando um total de{' '}
                    <strong>{totalAulas} aulas semanais</strong>.
                    <div style={{ marginTop: 6, color: 'var(--h-accent-red)', fontWeight: 700 }}>
                      Ao confirmar, todas as {totalAulas} aulas serão removidas da matriz curricular e dos horários gerados!
                    </div>
                  </div>
                )
              }
              return (
                <p style={{ fontSize: 13, color: 'hsl(var(--text-secondary))', margin: 0 }}>
                  Tem certeza que deseja remover esta disciplina? Esta matéria não possui aulas ativas na matriz.
                </p>
              )
            })()}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 6, borderTop: '1px solid hsl(var(--border-subtle))' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setDeleteConfirmOpen(false)
                  setDiscToDelete(null)
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={confirmDeleteDisc}
              >
                <Trash2 size={13} /> Sim, Excluir Disciplina
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  )
}

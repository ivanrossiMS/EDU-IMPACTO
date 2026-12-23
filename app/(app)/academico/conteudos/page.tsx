'use client'

import { useState, useEffect, useMemo } from 'react'
import { resolveSystemSchoolYears } from '@/lib/schoolYearUtils'
import { usePedagogicoData, useGlobalData } from '@/lib/dataContext'
import { useApiQuery } from '@/hooks/useApi'
import { useApp } from '@/lib/context'
import { useIsMobile } from '@/lib/hooks/useIsMobile'
import { useQueryClient } from '@tanstack/react-query'
import { 
  BookMarked, Plus, Search, Calendar, Edit, Trash2, Filter, 
  Sparkles, CheckCircle, AlertTriangle, Clock, ArrowRight, ChevronDown,
  ArrowLeft, BookOpen, ClipboardList, ListChecks, School, Printer
} from 'lucide-react'
import { CardSkeleton } from '@/components/skeletons/CardSkeleton'
import { TableSkeleton } from '@/components/skeletons/TableSkeleton'
import { ListSkeleton } from '@/components/skeletons/ListSkeleton'



interface Registro {
  id: string
  turma_id: string
  ano: string
  data: string
  disciplina: string
  conteudo: string
  observacoes?: string
  aulas?: number
  tipo: 'conteudo' | 'tarefa'
  data_entrega?: string
  created_at?: string
}

const BLANK: Omit<Registro, 'id' | 'created_at'> = {
  turma_id: '',
  ano: '',
  data: new Date().toISOString().split('T')[0],
  disciplina: '',
  conteudo: '',
  observacoes: '',
  aulas: 1,
  tipo: 'conteudo',
  data_entrega: ''
}

const SEG_COLORS: Record<string,string> = { EI:'#10b981', EF1:'#3b82f6', EF2:'#8b5cf6', EM:'#f59e0b', EJA:'#ec4899' }
const SEG_NAMES: Record<string,string> = { 
  'EI': 'Educação Infantil', 
  'EF1': 'Ensino Fundamental I', 
  'EF2': 'Ensino Fundamental II', 
  'EM': 'Ensino Médio', 
  'EJA': 'EJA',
  'Infantil': 'Educação Infantil',
  'Fundamental 1': 'Ensino Fundamental I',
  'Fundamental 2': 'Ensino Fundamental II',
  'Medio': 'Ensino Médio'
}

const getRegistroAno = (r: Partial<Registro> | null | undefined, turmasList: any[] = []): string => {
  if (!r) return ''
  const directAno = String(r.ano || (r as any).ano_letivo || '').trim()
  if (/^\d{4}$/.test(directAno)) return directAno

  const rTurmaId = String(r.turma_id || '').trim()
  if (rTurmaId && Array.isArray(turmasList)) {
    const byId = turmasList.find((t: any) => String(t?.id || '').trim() === rTurmaId)
    if (byId?.ano && /^\d{4}$/.test(String(byId.ano).trim())) {
      return String(byId.ano).trim()
    }
  }

  const d = String(r.data || '').trim()
  if (d) {
    const mIso = d.match(/^(\d{4})-\d{2}-\d{2}/)
    if (mIso) return mIso[1]
    const mBr = d.match(/^\d{2}\/\d{2}\/(\d{4})/)
    if (mBr) return mBr[1]
  }

  const c = String(r.created_at || '').trim()
  if (c) {
    const m = c.match(/^(\d{4})/)
    if (m) return m[1]
  }

  return ''
}

const doesConteudoMatchTurma = (r: Registro, turmaObj: any, turmasList: any[] = []): boolean => {
  if (!r || !turmaObj) return false
  const tId = String(turmaObj.id || '').trim()
  const tNome = String(turmaObj.nome || '').trim().toLowerCase()
  const tCodigo = String(turmaObj.codigo || '').trim().toLowerCase()
  const tAno = String(turmaObj.ano || '').trim()

  const rTurmaRaw = String(r.turma_id || '').trim()
  if (!rTurmaRaw) return false
  const rTurmaLower = rTurmaRaw.toLowerCase()
  const rAno = getRegistroAno(r, turmasList)

  // Isolamento estrito por ano letivo: lançamentos de outro ano nunca vazam para a turma atual
  if (tAno && rAno && rAno !== tAno) {
    return false
  }

  // 1. Correspondência canônica pelo ID único da turma
  if (tId && rTurmaRaw === tId) {
    return true
  }

  // 2. Se o registro referencia o ID explícito de outra turma, não pertence a esta
  const matchesAnotherTurmaId =
    Boolean(rTurmaRaw) &&
    turmasList.some((other: any) => {
      const otherId = String(other?.id || '').trim()
      return otherId && otherId === rTurmaRaw && otherId !== tId
    })
  if (matchesAnotherTurmaId) {
    return false
  }

  // 3. Compatibilidade com registros legados salvos por nome ou código da turma
  if (tNome && rTurmaLower === tNome) {
    return !tAno || !rAno || rAno === tAno
  }
  if (tCodigo && rTurmaLower === tCodigo) {
    return !tAno || !rAno || rAno === tAno
  }

  return false
}

export default function ConteudosTarefasPage() {
  const isMobile = useIsMobile()
  const { turmas: rawTurmas, turmasLoading = false, cfgCalendarioLetivo = [], cfgNiveisEnsino = [] } = usePedagogicoData()
  const { logSystemAction } = useGlobalData()
  const turmas = rawTurmas || []

  const { currentUser: authUser } = useApp()
  const currentUser: any = authUser || {}

  const queryClient = useQueryClient()

  const { data: registrosData, isLoading: loading, isFetching } = useApiQuery<Registro[]>(
    ['conteudos'],
    '/api/conteudos',
    { limit: 5000 }
  )
  const registros = registrosData || []
  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState(BLANK)
  const [editingId, setEditingId] = useState<string | null>(null)

  // Estados de Paginação e Visualização
  const [pagina, setPagina] = useState(1)
  const [itensPorPagina, setItensPorPagina] = useState(10)
  const [viewModalOpen, setViewModalOpen] = useState(false)
  const [registroSelecionado, setRegistroSelecionado] = useState<Registro | null>(null)
  const [metaCriacao, setMetaCriacao] = useState('')

  // Estados de Navegação
  const [turmaSel, setTurmaSel] = useState<string | null>(null)
  const [anoLetivoSel, setAnoLetivoSel] = useState<string | null>(null)

  // Filtros Home
  const [filtroAno, setFiltroAno] = useState('todos')
  const [filtroSeg, setFiltroSeg] = useState('todos')
  const [busca, setBusca] = useState('')

  const { anoVigente, anosDisponiveis } = useMemo(() => {
    const extraYears = (registros || [])
      .map((r: Registro) => getRegistroAno(r, turmas))
      .filter((y: string) => /^\d{4}$/.test(y))
    return resolveSystemSchoolYears({
      cfgCalendarioLetivo,
      turmas,
      extraYears,
      fallbackYears: [],
    })
  }, [cfgCalendarioLetivo, turmas, registros])

  const resumoPorAno = useMemo(() => {
    const map: Record<string, { turmasCount: number; registrosCount: number }> = {}
    for (const ano of anosDisponiveis) {
      map[ano] = { turmasCount: 0, registrosCount: 0 }
    }
    for (const t of turmas) {
      const tAno = String((t as any)?.ano ?? '').trim()
      if (!tAno) continue
      if (!map[tAno]) map[tAno] = { turmasCount: 0, registrosCount: 0 }
      map[tAno].turmasCount += 1
    }
    for (const r of registros) {
      const rAno = getRegistroAno(r, turmas)
      if (!rAno) continue
      if (!map[rAno]) map[rAno] = { turmasCount: 0, registrosCount: 0 }
      map[rAno].registrosCount += 1
    }
    return map
  }, [anosDisponiveis, turmas, registros])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const anoParam = (params.get('ano') || '').trim()
    if (anoParam && (anoParam === 'todos' || /^\d{4}$/.test(anoParam))) {
      setAnoLetivoSel(anoParam)
      setFiltroAno(anoParam)
    }
  }, [])

  const handleSelectAnoLetivo = (nextAno: string) => {
    setAnoLetivoSel(nextAno)
    setFiltroAno(nextAno)
    setTurmaSel(null)
    setPagina(1)
  }

  const handleFiltroAnoChange = (nextAno: string) => {
    setAnoLetivoSel(nextAno)
    setFiltroAno(nextAno)
    setPagina(1)
  }

  const selectedTurmaObj = useMemo(() => {
    if (!turmaSel) return null
    return (
      turmas.find((t: any) => String(t.id) === String(turmaSel)) ||
      (filtroAno !== 'todos'
        ? turmas.find((t: any) => t.nome === turmaSel && String(t.ano) === String(filtroAno))
        : null) ||
      turmas.find((t: any) => t.nome === turmaSel) ||
      null
    )
  }, [turmaSel, turmas, filtroAno])

  // Registros são carregados via useApiQuery acima

  const handleSave = async () => {
    if (!form.turma_id || !form.conteudo) {
      alert('Preencha todos os campos obrigatórios (*)')
      return
    }

    const targetAnoRef = (form.ano && form.ano !== 'todos' ? form.ano : '') || (filtroAno !== 'todos' ? filtroAno : '')
    const turmaObj =
      turmas.find((t: any) => String(t.id) === String(form.turma_id)) ||
      (targetAnoRef
        ? turmas.find((t: any) => t.nome === form.turma_id && String(t.ano) === String(targetAnoRef))
        : null) ||
      turmas.find((t: any) => t.nome === form.turma_id)
    const effectiveAno = String(turmaObj?.ano || targetAnoRef || anoVigente || new Date().getFullYear())
    const effectiveTurmaId = String(turmaObj?.id || form.turma_id)
    
    const now = new Date()
    const dataHora = now.toLocaleDateString('pt-BR') + ' às ' + now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    
    let userInfo = ''
    if (editingId) {
      const editInfo = `[Editado por: ${currentUser.nome || 'Usuário'} em ${dataHora}]`
      userInfo = metaCriacao ? `${metaCriacao}\n${editInfo}` : editInfo
    } else {
      userInfo = `[Lançado por: ${currentUser.nome || 'Usuário'} em ${dataHora}]`
    }

    const payload = {
      ...form,
      id: editingId,
      turma_id: effectiveTurmaId,
      ano: effectiveAno,
      disciplina: form.disciplina || 'Geral',
      tipo: form.tipo || 'conteudo',
      aulas: Number(form.aulas) || 1,
      data_entrega: form.tipo === 'tarefa' ? (form.data_entrega || undefined) : undefined,
      observacoes: form.observacoes ? `${userInfo}\n${form.observacoes}` : userInfo
    }

    try {
      const res = await fetch('/api/conteudos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })

      if (res.ok) {
        const savedData = await res.json()
        const realId = savedData.id || editingId || payload.id
        logSystemAction(
          'Acadêmico (Conteúdos)',
          editingId ? 'Edição' : 'Cadastro',
          `${editingId ? 'Atualização' : 'Cadastro'} de conteúdo: ${payload.conteudo}`,
          { registroId: realId, detalhesDepois: payload }
        )
        
        setModalOpen(false)
        setForm(BLANK)
        setEditingId(null)
        queryClient.invalidateQueries({ queryKey: ['conteudos'] })
      } else {
        const err = await res.json()
        alert('Erro ao salvar: ' + err.error)
      }
    } catch (error) {
      console.error('Erro ao salvar registro:', error)
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Tem certeza que deseja excluir este registro?')) return
    try {
      const res = await fetch(`/api/conteudos?id=${id}`, { method: 'DELETE' })
      if (res.ok) {
        const conteudoExcluido = registrosData?.find((c: any) => c.id === id)
        const tituloConteudo = conteudoExcluido?.conteudo || id
        logSystemAction(
          'Acadêmico (Conteúdos)',
          'Exclusão',
          `Exclusão do conteúdo ${tituloConteudo}`,
          { registroId: id, detalhesAntes: conteudoExcluido }
        )
        queryClient.invalidateQueries({ queryKey: ['conteudos'] })
      }
    } catch (error) {
      console.error('Erro ao excluir:', error)
    }
  }

  const openNew = (turmaTarget?: any) => {
    setEditingId(null)
    setMetaCriacao('')
    const resolvedTurma =
      (turmaTarget && typeof turmaTarget === 'object' ? turmaTarget : null) ||
      (typeof turmaTarget === 'string'
        ? turmas.find((t: any) => String(t.id) === turmaTarget) ||
          (filtroAno !== 'todos'
            ? turmas.find((t: any) => t.nome === turmaTarget && String(t.ano) === String(filtroAno))
            : null) ||
          turmas.find((t: any) => t.nome === turmaTarget)
        : null) ||
      selectedTurmaObj

    const resolvedAno =
      (resolvedTurma?.ano ? String(resolvedTurma.ano) : '') ||
      (filtroAno !== 'todos' ? filtroAno : '') ||
      anoVigente ||
      new Date().getFullYear().toString()

    setForm({ 
      ...BLANK, 
      tipo: 'conteudo', 
      turma_id: resolvedTurma
        ? String(resolvedTurma.id || resolvedTurma.nome)
        : (typeof turmaTarget === 'string' ? turmaTarget : (turmaSel || '')),
      ano: resolvedAno
    })
    setModalOpen(true)
  }

  const openEdit = (r: Registro) => {
    setEditingId(r.id)
    const obs = r.observacoes || ''
    
    const lines = obs.split('\n')
    let lancadoLine = ''
    let resto = []
    
    for (const line of lines) {
      if (line.startsWith('[Lançado por:')) {
        lancadoLine = line
      } else if (line.startsWith('[Editado por:')) {
        // Ignora a linha de edição antiga ao carregar para o form
      } else {
        resto.push(line)
      }
    }
    
    const rAno = getRegistroAno(r, turmas)
    const matchedTurma =
      turmas.find((t: any) => String(t.id) === String(r.turma_id)) ||
      turmas.find((t: any) => t.nome === r.turma_id && (!rAno || String(t.ano) === rAno))

    setMetaCriacao(lancadoLine)
    setForm({
      turma_id: matchedTurma ? String(matchedTurma.id || matchedTurma.nome) : r.turma_id,
      ano: rAno || (matchedTurma?.ano ? String(matchedTurma.ano) : ''),
      data: r.data,
      disciplina: r.disciplina,
      conteudo: r.conteudo,
      observacoes: resto.join('\n').trim(),
      aulas: r.aulas || 1,
      tipo: r.tipo,
      data_entrega: r.data_entrega || ''
    })
    setModalOpen(true)
  }

  const handlePrintConteudo = () => {
    const printWindow = window.open('', '_blank')
    if (!printWindow) return

    const registrosParaImpressao = [...registrosDaTurma].sort((a, b) => b.data.localeCompare(a.data))
    const turmaTitulo = selectedTurmaObj?.nome || turmaSel || ''
    const turmaAnoLabel = selectedTurmaObj?.ano ? ` (${selectedTurmaObj.ano})` : ''

    // Grouping records by month and year
    const grouped: Record<string, Registro[]> = {}
    registrosParaImpressao.forEach(r => {
      // r.data is usually YYYY-MM-DD
      const dateObj = new Date(r.data + 'T12:00:00')
      const monthYear = dateObj.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).toUpperCase()
      if (!grouped[monthYear]) grouped[monthYear] = []
      grouped[monthYear].push(r)
    })

    const dataAtual = new Date().toLocaleDateString('pt-BR')

    let contentHtml = ''
    
    Object.keys(grouped).forEach(month => {
      contentHtml += `
        <div class="month-section">
          <div class="month-title">${month}</div>
          <table class="content-table">
            <thead>
              <tr>
                <th style="width: 15%;">Data</th>
                <th style="width: 25%;">Disciplina</th>
                <th style="width: 60%;">Conteúdo / Observações</th>
              </tr>
            </thead>
            <tbody>
      `
      grouped[month].forEach(r => {
        const dataFormatada = new Date(r.data + 'T12:00:00').toLocaleDateString('pt-BR')
        
        let obsHtml = ''
        if (r.observacoes) {
          const obsClean = r.observacoes.replace(/\[Lançado por:.*?\]/g, '').replace(/\[Editado por:.*?\]/g, '').trim()
          if (obsClean) {
            obsHtml = `<div class="obs-text"><strong>Obs:</strong> ${obsClean.replace(/\\n/g, '<br>')}</div>`
          }
        }
        
        const conteudoFormatted = r.conteudo.replace(/\\n/g, '<br>').replace(/\\*\\*(.*?)\\*\\*/g, '<strong>$1</strong>')

        contentHtml += `
              <tr>
                <td class="col-date">${dataFormatada}</td>
                <td class="col-disc"><strong>${r.disciplina}</strong><br><span class="badge-aulas">${r.aulas} aula(s)</span></td>
                <td class="col-content">
                  <div class="content-text">${conteudoFormatted}</div>
                  ${obsHtml}
                </td>
              </tr>
        `
      })
      contentHtml += `
            </tbody>
          </table>
        </div>
      `
    })

    if (Object.keys(grouped).length === 0) {
      contentHtml = `<div style="text-align: center; padding: 40px; color: #64748b;">Nenhum conteúdo lançado para esta turma.</div>`
    }

    printWindow.document.write(`
      <html>
        <head>
          <title>Diário Digital - Conteúdos Lançados</title>
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;800;900&family=Inter:wght@400;500;600&display=swap');
            
            body { font-family: 'Inter', sans-serif; padding: 20px; color: #0f172a; margin: 0; background: #fff; font-size: 12px; }
            .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #e2e8f0; padding-bottom: 12px; margin-bottom: 20px; }
            .logo-placeholder { font-family: 'Outfit', sans-serif; font-weight: 900; font-size: 18px; color: #2563eb; letter-spacing: -0.5px; }
            .title { font-family: 'Outfit', sans-serif; font-size: 20px; font-weight: 800; margin: 0; letter-spacing: -0.5px; color: #0f172a; }
            .meta { font-size: 12px; color: #64748b; margin-top: 4px; font-weight: 500; }
            
            .month-section { margin-bottom: 30px; page-break-inside: avoid; }
            .month-title { font-family: 'Outfit', sans-serif; font-size: 14px; font-weight: 800; color: #1e293b; background: #f8fafc; padding: 8px 12px; border-left: 4px solid #3b82f6; border-radius: 4px; margin-bottom: 10px; text-transform: uppercase; letter-spacing: 1px; }
            
            .content-table { width: 100%; border-collapse: collapse; }
            .content-table th, .content-table td { border-bottom: 1px solid #f1f5f9; padding: 10px 12px; text-align: left; vertical-align: top; }
            .content-table th { font-weight: 700; color: #64748b; text-transform: uppercase; font-size: 10px; letter-spacing: 0.5px; background: #fafaf9; }
            .content-table tr:nth-child(even) { background-color: #f8fafc; }
            .content-table tr:last-child td { border-bottom: none; }
            
            .col-date { font-weight: 600; color: #334155; font-size: 11px; white-space: nowrap; }
            .col-disc { font-size: 11px; color: #0f172a; }
            .badge-aulas { display: inline-block; margin-top: 4px; font-size: 9px; padding: 2px 6px; background: #e0e7ff; color: #4338ca; border-radius: 4px; font-weight: 600; }
            
            .col-content { font-size: 11px; color: #334155; line-height: 1.5; }
            .content-text { margin-bottom: 4px; }
            .obs-text { margin-top: 6px; padding: 6px 8px; background: #fffbeb; border-left: 2px solid #f59e0b; font-size: 10px; color: #92400e; border-radius: 0 4px 4px 0; }
            
            .footer { margin-top: 40px; text-align: center; font-size: 10px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 12px; }
            .signature-row { display: flex; justify-content: space-around; margin-top: 60px; page-break-inside: avoid; }
            .signature-box { border-top: 1px solid #cbd5e1; width: 220px; text-align: center; padding-top: 8px; font-size: 11px; color: #475569; font-weight: 600; }
            
            @media print {
              body { padding: 0; }
              @page { margin: 1cm; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1 class="title">Conteúdos Lançados - ${turmaTitulo}${turmaAnoLabel}</h1>
              <div class="meta">Diário Digital | Emitido em: <strong>${dataAtual}</strong></div>
            </div>
            <div class="logo-placeholder">EDU-IMPACTO</div>
          </div>
          
          ${contentHtml}

          <div class="signature-row">
            <div class="signature-box">Assinatura do Professor(a)</div>
            <div class="signature-box">Visto da Coordenação</div>
          </div>
          
          <div class="footer">
            Documento gerado pelo sistema EDU-IMPACTO em ${new Date().toLocaleString('pt-BR')}
          </div>
          
          <script>
            window.onload = function() {
              window.print();
              setTimeout(function() { window.close(); }, 500);
            }
          </script>
        </body>
      </html>
    `)
    printWindow.document.close()
  }

  // Filtragem de Turmas para a Home
  const turmasFiltradas = useMemo(() => {
    return turmas.filter(t => {
      const matchesAno = filtroAno === 'todos' || String(t.ano) === filtroAno
      const segVal = (t as any).dados?.segmento || (t as any).segmento || ''
      const segNome = SEG_NAMES[segVal] || segVal
      const matchesSeg = filtroSeg === 'todos' || segVal === filtroSeg || segNome === filtroSeg
      const matchesBusca = !busca || t.nome.toLowerCase().includes(busca.toLowerCase())
      return matchesAno && matchesSeg && matchesBusca
    })
  }, [turmas, filtroAno, filtroSeg, busca])

  const registrosDaTurma = useMemo(() => {
    if (!turmaSel) return []
    if (selectedTurmaObj) {
      return registros.filter(r => doesConteudoMatchTurma(r, selectedTurmaObj, turmas))
    }
    return registros.filter(r => {
      const rAno = getRegistroAno(r, turmas)
      return String(r.turma_id) === String(turmaSel) && (filtroAno === 'todos' || !rAno || rAno === filtroAno)
    })
  }, [registros, turmaSel, selectedTurmaObj, turmas, filtroAno])
  
  // Ordenar por data decrescente
  const registrosOrdenados = [...registrosDaTurma].sort((a, b) => b.data.localeCompare(a.data))
  
  // Paginação
  const totalPages = Math.ceil(registrosOrdenados.length / itensPorPagina)
  const paginatedItems = registrosOrdenados.slice((pagina - 1) * itensPorPagina, pagina * itensPorPagina)

  const renderConteudo = (text: string) => {
    if (!text) return null;
    return text.split('\n').map((line, i) => (
      <span key={i}>
        {line.split(/(\*\*.*?\*\*)/g).map((part, j) => 
          part.startsWith('**') && part.endsWith('**') 
            ? <strong key={j}>{part.slice(2, -2)}</strong> 
            : part
        )}
        <br />
      </span>
    ));
  }

  if (anoLetivoSel === null) {
    const waitingInitialYears =
      turmasLoading &&
      loading &&
      (!Array.isArray(cfgCalendarioLetivo) || cfgCalendarioLetivo.length === 0) &&
      anosDisponiveis.length <= 1

    return (
      <div className="conteudos-page-container" style={{ padding: '28px 32px 48px', background: 'linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%)', minHeight: '100vh', fontFamily: 'Inter, sans-serif' }}>
        <style>{`
          .conteudos-ano-card {
            position: relative;
            background: #ffffff;
            border: 1.5px solid #e2e8f0;
            border-radius: 20px;
            padding: 26px 34px;
            cursor: pointer;
            transition: transform 160ms ease-out, border-color 160ms ease-out, box-shadow 160ms ease-out;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 8px;
            min-width: 210px;
            box-shadow: 0 4px 14px -4px rgba(15, 23, 42, 0.06);
          }
          .conteudos-ano-card[data-vigente="true"] {
            border-color: #2563eb;
            border-width: 2px;
          }
          .conteudos-ano-card:hover {
            transform: translateY(-4px);
            border-color: #2563eb;
            box-shadow: 0 16px 28px -8px rgba(37, 99, 235, 0.2);
          }
          .conteudos-ano-card:active {
            transform: translateY(-1px) scale(0.98);
          }
          .conteudos-ano-card:focus-visible,
          .conteudos-ano-secondary-btn:focus-visible {
            outline: 3px solid #2563eb;
            outline-offset: 3px;
          }
          .conteudos-ano-secondary-btn {
            transition: background-color 150ms ease-out, border-color 150ms ease-out, transform 150ms ease-out;
          }
          .conteudos-ano-secondary-btn:hover {
            background: #f8fafc !important;
            border-color: #94a3b8 !important;
          }
          .conteudos-ano-secondary-btn:active {
            transform: scale(0.98);
          }
          @media (prefers-reduced-motion: reduce) {
            .conteudos-ano-card,
            .conteudos-ano-secondary-btn {
              transition: none;
            }
            .conteudos-ano-card:hover,
            .conteudos-ano-card:active,
            .conteudos-ano-secondary-btn:active {
              transform: none;
            }
          }
        `}</style>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '72vh',
            textAlign: 'center',
          }}
        >
          <div
            aria-hidden="true"
            style={{
              width: 82,
              height: 82,
              borderRadius: 24,
              background: 'linear-gradient(135deg, #0f172a 0%, #1e40af 100%)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 22,
              boxShadow: '0 14px 34px rgba(30, 64, 175, 0.28)',
            }}
          >
            <BookMarked size={40} />
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 12px',
              borderRadius: 999,
              background: 'rgba(37, 99, 235, 0.08)',
              border: '1px solid rgba(37, 99, 235, 0.16)',
              marginBottom: 12,
            }}
          >
            <Sparkles size={13} style={{ color: '#2563eb' }} aria-hidden="true" />
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: '#2563eb',
                textTransform: 'uppercase',
                letterSpacing: '0.8px',
              }}
            >
              Diário Digital
            </span>
          </div>

          <h1
            style={{
              fontSize: 32,
              fontWeight: 900,
              margin: '0 0 8px 0',
              fontFamily: 'Outfit, sans-serif',
              color: '#0f172a',
              letterSpacing: '-0.6px',
            }}
          >
            Conteúdos e Tarefas
          </h1>
          <p
            style={{
              color: '#64748b',
              margin: '0 0 34px 0',
              fontSize: 15.5,
              maxWidth: 560,
              lineHeight: 1.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <span>Selecione o ano letivo para entrar com as turmas e lançamentos já filtrados.</span>
            {(isFetching || turmasLoading) && (
              <span style={{ fontSize: 13, color: '#2563eb', fontWeight: 700 }}>• Atualizando...</span>
            )}
          </p>

          <div
            style={{
              display: 'flex',
              gap: 18,
              flexWrap: 'wrap',
              justifyContent: 'center',
              maxWidth: 900,
              marginBottom: 28,
            }}
          >
            {waitingInitialYears ? (
              <CardSkeleton count={3} />
            ) : (
              anosDisponiveis.map(ano => {
                const stats = resumoPorAno[ano] || { turmasCount: 0, registrosCount: 0 }
                const isVigente = String(ano) === String(anoVigente)
                return (
                  <button
                    key={ano}
                    type="button"
                    className="conteudos-ano-card"
                    data-vigente={isVigente ? 'true' : 'false'}
                    onClick={() => handleSelectAnoLetivo(ano)}
                  >
                    {isVigente && (
                      <span
                        style={{
                          position: 'absolute',
                          top: -11,
                          background: '#2563eb',
                          color: '#ffffff',
                          fontSize: 10,
                          fontWeight: 800,
                          padding: '3px 11px',
                          borderRadius: 999,
                          letterSpacing: '0.05em',
                          textTransform: 'uppercase',
                        }}
                      >
                        Vigente
                      </span>
                    )}
                    <div
                      style={{
                        fontSize: 38,
                        fontWeight: 900,
                        color: '#1e40af',
                        fontFamily: 'Outfit, sans-serif',
                        lineHeight: 1.1,
                      }}
                    >
                      {ano}
                    </div>
                    <div style={{ fontSize: 13, color: '#64748b', fontWeight: 600 }}>
                      {stats.turmasCount} {stats.turmasCount === 1 ? 'turma' : 'turmas'}
                    </div>
                    <span
                      style={{
                        marginTop: 4,
                        fontSize: 12,
                        fontWeight: 700,
                        padding: '3px 10px',
                        borderRadius: 999,
                        background: stats.registrosCount > 0 ? '#eff6ff' : '#f1f5f9',
                        color: stats.registrosCount > 0 ? '#1d4ed8' : '#64748b',
                      }}
                    >
                      {stats.registrosCount} {stats.registrosCount === 1 ? 'lançamento' : 'lançamentos'}
                    </span>
                  </button>
                )
              })
            )}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className="conteudos-ano-secondary-btn"
              onClick={() => handleSelectAnoLetivo('todos')}
              style={{
                padding: '10px 18px',
                borderRadius: 12,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              <Calendar size={15} color="#2563eb" aria-hidden="true" />
              Ver Todos os Anos ({registros.length} lançamentos)
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="conteudos-page-container" style={{ padding: '32px', background: '#f8fafc', minHeight: '100vh', fontFamily: 'Inter, sans-serif' }}>

      
      {!turmaSel ? (
        /* ================= VISTA HOME (LISTA DE TURMAS) ================= */
        <div>
          {/* Header */}
          <div className="conteudos-header" style={{ marginBottom: '32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
              <button
                type="button"
                onClick={() => setAnoLetivoSel(null)}
                aria-label="Voltar para seleção de ano letivo"
                title="Trocar ano letivo"
                style={{
                  marginTop: '4px',
                  width: '40px',
                  height: '40px',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  background: '#ffffff',
                  color: '#475569',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                  boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)',
                }}
              >
                <ArrowLeft size={18} />
              </button>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <Sparkles size={20} style={{ color: '#2563eb' }} />
                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#2563eb', textTransform: 'uppercase', letterSpacing: '1px' }}>Diário Digital</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  <h1 style={{ fontFamily: 'Outfit,sans-serif', fontWeight: 900, fontSize: 32, color: '#0f172a', margin: 0, letterSpacing: '-0.5px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    Conteúdos e Tarefas
                    {isFetching && (
                      <span style={{ fontSize: '14px', color: '#3b82f6', fontWeight: 600 }}>• Atualizando...</span>
                    )}
                  </h1>
                  <button
                    type="button"
                    onClick={() => setAnoLetivoSel(null)}
                    title="Clique para trocar o ano letivo"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '4px 12px',
                      borderRadius: '10px',
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      fontSize: '13px',
                      fontWeight: 800,
                      color: '#1d4ed8',
                      cursor: 'pointer',
                    }}
                  >
                    <Calendar size={14} />
                    {filtroAno === 'todos' ? 'Todos os Anos Letivos' : `Ano Letivo ${filtroAno}`}
                  </button>
                </div>
                <p style={{ fontSize: 14, color: '#64748b', margin: '4px 0 0 0' }}>Gerencie os conteúdos lecionados e as tarefas agendadas por turma.</p>
              </div>
            </div>
          </div>

          {/* Barra de Filtros */}
          <div className="conteudos-filter-bar" style={{
            background: '#fff', padding: '16px', borderRadius: '16px',
            border: '1px solid #e2e8f0', marginBottom: '24px',
            display: 'flex', flexDirection: isMobile ? 'column' : 'row',
            gap: isMobile ? '10px' : '16px', alignItems: isMobile ? 'stretch' : 'center'
          }}>
            <div className="conteudos-filter-selects" style={{
              display: isMobile ? 'grid' : 'flex',
              gridTemplateColumns: isMobile ? '1fr 1fr' : undefined,
              gap: isMobile ? '8px' : '16px'
            }}>
              <div style={{ width: isMobile ? '100%' : '120px' }}>
                <select 
                  className="form-input" 
                  style={{ height: '40px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '13px', width: '100%', fontWeight: 600, color: '#1e40af' }}
                  value={filtroAno}
                  onChange={e => handleFiltroAnoChange(e.target.value)}
                >
                  <option value="todos">Todos os Anos</option>
                  {anosDisponiveis.map((ano: string) => (
                    <option key={ano} value={ano}>{ano}</option>
                  ))}
                </select>
              </div>

              <div style={{ width: isMobile ? '100%' : '150px' }}>
                <select 
                  className="form-input" 
                  style={{ height: '40px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '13px', width: '100%' }}
                  value={filtroSeg}
                  onChange={e => setFiltroSeg(e.target.value)}
                >
                  <option value="todos">Todos Segmentos</option>
                  {cfgNiveisEnsino.map((n: any) => (
                    <option key={n.id} value={n.nome}>{n.nome}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="conteudos-filter-search" style={{ flex: 1, position: 'relative', width: '100%' }}>
              <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
              <input 
                className="form-input" 
                style={{ paddingLeft: 36, height: '40px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '13px', width: '100%' }} 
                placeholder="Buscar turma..."
                value={busca}
                onChange={e => setBusca(e.target.value)}
              />
            </div>
          </div>

          {/* Tabela de Turmas */}
          <div className="conteudos-table-container" style={{ background: '#fff', borderRadius: '16px', border: '1px solid #e2e8f0', overflow: 'hidden', overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '16px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>Turma</th>
                  <th style={{ padding: '16px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>Série</th>
                  <th style={{ padding: '16px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>Segmento</th>
                  <th style={{ padding: '16px', textAlign: 'center', fontSize: '12px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>Lançamentos</th>
                  <th style={{ padding: '16px', textAlign: 'center', fontSize: '12px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <TableSkeleton rows={5} cols={5} />
                ) : turmasFiltradas.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>Nenhuma turma encontrada.</td>
                  </tr>
                ) : (
                  turmasFiltradas.map(turma => {
                    const conts = registros.filter(r => doesConteudoMatchTurma(r, turma, turmas)).length
                    const color = SEG_COLORS[turma.serie] || '#3b82f6'
                    const segValue = (turma as any).dados?.segmento || (turma as any).segmento
                    const segmentoNome = SEG_NAMES[segValue] || SEG_NAMES[turma.serie] || segValue || turma.serie || 'Não Definido'

                    return (
                      <tr key={turma.id || `${turma.nome}-${turma.ano}`} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '16px' }}>
                          <div style={{ fontWeight: 700, color: '#0f172a' }}>{turma.nome}</div>
                          <div style={{ fontSize: '12px', color: '#64748b' }}>{turma.ano} • {turma.turno}</div>
                        </td>
                        <td style={{ padding: '16px' }}>
                          <span style={{ padding: '4px 8px', borderRadius: '4px', background: `${color}15`, color, fontSize: '11px', fontWeight: 700 }}>
                            {turma.serie}
                          </span>
                        </td>
                        <td style={{ padding: '16px' }}>
                          <span style={{ fontSize: '13px', color: '#475569' }}>
                            {segmentoNome}
                          </span>
                        </td>
                        <td style={{ padding: '16px', textAlign: 'center' }}>
                          <span style={{ fontWeight: 700, color: conts > 0 ? '#2563eb' : '#94a3b8' }}>{conts}</span>
                        </td>
                        <td style={{ padding: '16px' }}>
                          <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                            <button 
                              onClick={() => openNew(turma)}
                              style={{ height: '32px', padding: '0 12px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                            >
                              <Plus size={14} /> Lançar
                            </button>
                            <button 
                              onClick={() => { setTurmaSel(String(turma.id || turma.nome)); setPagina(1); }}
                              style={{ height: '32px', padding: '0 12px', background: '#fff', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                            >
                              Gerenciar <ArrowRight size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* ================= VISTA INTERNA (GERENCIAR TURMA) ================= */
        <div>
          {/* Header Interno */}
          <div style={{
            display: 'flex',
            flexDirection: isMobile ? 'column' : 'row',
            alignItems: isMobile ? 'stretch' : 'center',
            justifyContent: 'space-between',
            gap: 16,
            marginBottom: '24px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <button 
                style={{ border: '1px solid #e2e8f0', background: '#fff', width: '40px', height: '40px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#0f172a', flexShrink: 0 }} 
                onClick={() => setTurmaSel(null)}
              >
                <ArrowLeft size={18} />
              </button>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <h1 style={{ fontFamily: 'Outfit,sans-serif', fontWeight: 900, fontSize: isMobile ? 20 : 24, color: '#0f172a', margin: 0 }}>
                    {selectedTurmaObj?.nome || turmaSel}
                  </h1>
                  {(selectedTurmaObj?.ano || (filtroAno !== 'todos' && filtroAno)) && (
                    <span style={{ padding: '3px 10px', borderRadius: 20, background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Calendar size={11} /> Ano {selectedTurmaObj?.ano || filtroAno}
                    </span>
                  )}
                </div>
                <p style={{ fontSize: isMobile ? 12 : 13, color: '#64748b', margin: '2px 0 0 0' }}>Visualizando lançamentos da turma.</p>
              </div>
            </div>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: isMobile ? '100%' : 'auto' }}>
              <button 
                onClick={handlePrintConteudo}
                style={{
                  flex: isMobile ? 1 : 'none',
                  height: '42px', padding: '0 16px', background: '#fff', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: '10px', fontSize: '13px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                }}
              >
                <Printer size={16} />
                <span>Imprimir</span>
              </button>
              <button 
                onClick={() => openNew()}
                style={{
                  flex: isMobile ? 1 : 'none',
                  height: '42px', padding: '0 20px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: '10px', fontSize: '13px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', boxShadow: '0 4px 6px -1px rgba(37, 99, 235, 0.2)'
                }}
              >
                <Plus size={16} />
                <span>Novo Lançamento</span>
              </button>
            </div>
          </div>

          {/* Listagem Paginada */}
          {loading ? (
            <ListSkeleton count={3} />
          ) : registrosOrdenados.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', background: '#fff', borderRadius: '16px', border: '1px solid #e2e8f0', color: '#64748b' }}>
              Nenhum registro encontrado para esta turma.
            </div>
          ) : (
            <div>
              {/* Controles de Paginação (Topo) */}
              <div style={{
                display: 'flex',
                flexDirection: isMobile ? 'column' : 'row',
                justifyContent: 'space-between',
                alignItems: isMobile ? 'flex-start' : 'center',
                gap: 8,
                marginBottom: '16px'
              }}>
                <div style={{ fontSize: '13px', color: '#64748b' }}>
                  Mostrando <strong>{paginatedItems.length}</strong> de <strong>{registrosOrdenados.length}</strong> lançamentos.
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '12.5px', color: '#64748b' }}>Itens por página:</span>
                  <select 
                    value={itensPorPagina} 
                    onChange={e => { setItensPorPagina(Number(e.target.value)); setPagina(1); }}
                    style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #e2e8f0', background: '#fff', fontSize: '12px' }}
                  >
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                </div>
              </div>

              {/* Lista de Lançamentos */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {paginatedItems.map(r => {
                  const obs = r.observacoes || ''
                  const match = obs.match(/^\[Lançado por: ([^\]]+)\]\s*([\s\S]*)$/)
                  const usuario = match ? match[1] : 'Usuário'
                  
                  return (
                    <div 
                      key={r.id}
                      onClick={() => { setRegistroSelecionado(r); setViewModalOpen(true); }}
                      style={{
                        background: '#fff',
                        padding: isMobile ? '14px 16px' : '16px 24px',
                        borderRadius: '14px',
                        border: '1px solid #e2e8f0',
                        cursor: 'pointer',
                        transition: 'all 0.2s',
                        display: 'flex',
                        flexDirection: isMobile ? 'column' : 'row',
                        alignItems: isMobile ? 'stretch' : 'center',
                        justifyContent: 'space-between',
                        gap: isMobile ? 10 : 16,
                        boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
                      }}
                      onMouseEnter={e => { e.currentTarget.style.borderColor = '#2563eb'; e.currentTarget.style.background = '#f8fafc'; }}
                      onMouseLeave={e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.background = '#fff'; }}
                    >
                      <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', alignItems: isMobile ? 'stretch' : 'center', gap: isMobile ? 8 : 24, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minWidth: isMobile ? 'auto' : '120px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Calendar size={16} style={{ color: '#2563eb' }} />
                            <span style={{ fontWeight: 800, color: '#0f172a', fontSize: '14px' }}>{r.data.split('T')[0].split('-').reverse().join('/')}</span>
                          </div>
                          {isMobile && (
                            <div style={{ display: 'flex', gap: '6px' }} onClick={e => e.stopPropagation()}>
                              <button 
                                onClick={(e) => { e.stopPropagation(); openEdit(r); }}
                                aria-label="Editar"
                                style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#fff', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                              >
                                <Edit size={14} />
                              </button>
                              <button 
                                onClick={(e) => { e.stopPropagation(); handleDelete(r.id); }}
                                aria-label="Excluir"
                                style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid #fee2e2', background: '#fef2f2', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          )}
                        </div>
                        
                        <div style={{ fontSize: isMobile ? '12px' : '13px', color: '#64748b', display: 'flex', alignItems: 'flex-start', gap: '6px', lineHeight: 1.4 }}>
                          <Clock size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                          <span>Registrado por: <strong style={{ color: '#1e293b' }}>{usuario}</strong></span>
                        </div>
                      </div>
                      
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: isMobile ? 'space-between' : 'flex-end',
                        gap: '16px',
                        borderTop: isMobile ? '1px solid #f1f5f9' : 'none',
                        paddingTop: isMobile ? 8 : 0
                      }}>
                        <span style={{ fontSize: '13px', color: '#2563eb', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                          Ver Detalhes →
                        </span>
                        {!isMobile && (
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button 
                              onClick={(e) => { e.stopPropagation(); openEdit(r); }}
                              style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#fff', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                            >
                              <Edit size={14} />
                            </button>
                            <button 
                              onClick={(e) => { e.stopPropagation(); handleDelete(r.id); }}
                              style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#fff', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Controles de Paginação (Rodapé) */}
              {totalPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '24px' }}>
                  <button 
                    disabled={pagina === 1}
                    onClick={() => setPagina(p => Math.max(1, p - 1))}
                    style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#fff', cursor: pagina === 1 ? 'not-allowed' : 'pointer', color: pagina === 1 ? '#cbd5e1' : '#0f172a' }}
                  >
                    Anterior
                  </button>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                      <button
                        key={p}
                        onClick={() => setPagina(p)}
                        style={{ width: '36px', height: '36px', borderRadius: '8px', border: '1px solid', borderColor: p === pagina ? '#2563eb' : '#e2e8f0', background: p === pagina ? '#2563eb' : '#fff', color: p === pagina ? '#fff' : '#0f172a', cursor: 'pointer', fontWeight: 600 }}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                  <button 
                    disabled={pagina === totalPages}
                    onClick={() => setPagina(p => Math.min(totalPages, p + 1))}
                    style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#fff', cursor: pagina === totalPages ? 'not-allowed' : 'pointer', color: pagina === totalPages ? '#cbd5e1' : '#0f172a' }}
                  >
                    Próximo
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Modal de Lançamento */}
      {modalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.75)', backdropFilter: 'blur(4px)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: '#fff', borderRadius: '16px', width: '100%', maxWidth: '600px', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', overflow: 'hidden' }}>
            
            <div style={{ padding: '24px 32px', background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ fontFamily: 'Outfit,sans-serif', fontWeight: 900, fontSize: '20px', color: '#fff', margin: 0 }}>
                  {editingId ? 'Editar' : 'Novo'} Lançamento
                </h2>
                <p style={{ fontSize: '13px', color: '#e0e7ff', margin: '4px 0 0 0' }}>Preencha os dados abaixo.</p>
              </div>
              <button onClick={() => setModalOpen(false)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', fontSize: '24px' }}>&times;</button>
            </div>
            
            <div style={{ padding: '32px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#475569', marginBottom: '8px', display: 'block', textTransform: 'uppercase' }}>Turma *</label>
                  <select 
                    className="form-input" 
                    style={{ height: '48px', borderRadius: '12px', background: '#f1f5f9', border: '1px solid #e2e8f0', fontSize: '14px', color: '#475569' }}
                    value={form.turma_id}
                    onChange={e => setForm(p => ({ ...p, turma_id: e.target.value }))}
                    disabled={!!form.turma_id}
                  >
                    <option value="">Selecione a Turma</option>
                    {turmas
                      .filter((t: any) => {
                        const anoRef = (form.ano && form.ano !== 'todos' ? form.ano : '') || (filtroAno !== 'todos' ? filtroAno : '')
                        return !anoRef || String(t.ano) === String(anoRef)
                      })
                      .map((t: any) => (
                        <option key={t.id || `${t.nome}-${t.ano}`} value={String(t.id || t.nome)}>
                          {t.nome} ({t.ano})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#475569', marginBottom: '8px', display: 'block', textTransform: 'uppercase' }}>Data *</label>
                  <input 
                    type="date"
                    className="form-input" 
                    style={{ height: '48px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '14px' }}
                    value={form.data}
                    onChange={e => setForm(p => ({ ...p, data: e.target.value }))}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#475569', marginBottom: '8px', display: 'block', textTransform: 'uppercase' }}>Disciplina</label>
                  <input 
                    type="text"
                    className="form-input" 
                    placeholder="Ex: Matemática, Português, Geral..."
                    style={{ height: '48px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '14px' }}
                    value={form.disciplina || ''}
                    onChange={e => setForm(p => ({ ...p, disciplina: e.target.value }))}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#475569', marginBottom: '8px', display: 'block', textTransform: 'uppercase' }}>Tipo de Registro</label>
                  <select 
                    className="form-input" 
                    style={{ height: '48px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '14px' }}
                    value={form.tipo || 'conteudo'}
                    onChange={e => setForm(p => ({ ...p, tipo: e.target.value as 'conteudo' | 'tarefa' }))}
                  >
                    <option value="conteudo">Conteúdo Ministrado</option>
                    <option value="tarefa">Tarefa / Para Casa</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#475569', marginBottom: '8px', display: 'block', textTransform: 'uppercase' }}>Nº de Aulas</label>
                  <input 
                    type="number"
                    min={1}
                    max={10}
                    className="form-input" 
                    style={{ height: '48px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '14px' }}
                    value={form.aulas ?? 1}
                    onChange={e => setForm(p => ({ ...p, aulas: Math.max(1, parseInt(e.target.value) || 1) }))}
                  />
                </div>

                {form.tipo === 'tarefa' && (
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 700, color: '#475569', marginBottom: '8px', display: 'block', textTransform: 'uppercase' }}>Data de Entrega</label>
                    <input 
                      type="date"
                      className="form-input" 
                      style={{ height: '48px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '14px' }}
                      value={form.data_entrega || ''}
                      onChange={e => setForm(p => ({ ...p, data_entrega: e.target.value }))}
                    />
                  </div>
                )}

                <div style={{ gridColumn: '1/-1', background: '#f8fafc', padding: '12px 16px', borderRadius: '10px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Clock size={16} style={{ color: '#2563eb' }} />
                  <span style={{ fontSize: '13px', color: '#64748b' }}>
                    Registrado por <strong>{currentUser.nome || 'Usuário'}</strong> em {new Date().toLocaleDateString('pt-BR')} às {new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>

                <div style={{ gridColumn: '1/-1' }}>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#475569', marginBottom: '8px', display: 'block', textTransform: 'uppercase' }}>Conteúdo e Tarefa do Dia *</label>
                  <textarea 
                    className="form-input" 
                    style={{ height: '150px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '14px', padding: '12px', resize: 'none' }}
                    placeholder="Digite aqui o conteúdo lecionado e as tarefas agendadas..."
                    value={form.conteudo}
                    onChange={e => setForm(p => ({ ...p, conteudo: e.target.value }))}
                  />
                </div>

                <div style={{ gridColumn: '1/-1' }}>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#475569', marginBottom: '8px', display: 'block', textTransform: 'uppercase' }}>Observações</label>
                  <textarea 
                    className="form-input" 
                    style={{ height: '60px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '14px', padding: '12px', resize: 'none' }}
                    placeholder="Observações adicionais..."
                    value={form.observacoes}
                    onChange={e => setForm(p => ({ ...p, observacoes: e.target.value }))}
                  />
                </div>
                
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '32px' }}>
                <button 
                  onClick={() => setModalOpen(false)}
                  style={{ height: '44px', padding: '0 20px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', color: '#0f172a', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Cancelar
                </button>
                <button 
                  onClick={handleSave}
                  style={{ height: '44px', padding: '0 20px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: '10px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <CheckCircle size={16} />
                  <span>Salvar</span>
                </button>
              </div>
            </div>
            
          </div>
        </div>
      )}

      {/* Modal de Detalhes */}
      {viewModalOpen && registroSelecionado && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.75)', backdropFilter: 'blur(4px)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: '#fff', borderRadius: '16px', width: '100%', maxWidth: '600px', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)', overflow: 'hidden' }}>
            
            <div style={{ padding: '24px 32px', background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ fontFamily: 'Outfit,sans-serif', fontWeight: 900, fontSize: '20px', color: '#fff', margin: 0 }}>
                  Detalhes do Lançamento
                </h2>
                <p style={{ fontSize: '13px', color: '#e0e7ff', margin: '4px 0 0 0' }}>Visualizando informações completas.</p>
              </div>
              <button onClick={() => setViewModalOpen(false)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', fontSize: '24px' }}>&times;</button>
            </div>
            
            <div style={{ padding: '32px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                
                <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
                  <div>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Turma</span>
                    <div style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>
                      {turmas.find((t: any) => String(t.id) === String(registroSelecionado.turma_id))?.nome || registroSelecionado.turma_id}
                    </div>
                  </div>
                  <div>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Ano Letivo</span>
                    <div style={{ fontSize: '16px', fontWeight: 700, color: '#1d4ed8' }}>
                      {getRegistroAno(registroSelecionado, turmas) || '—'}
                    </div>
                  </div>
                  <div>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Data</span>
                    <div style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>{registroSelecionado.data.split('T')[0].split('-').reverse().join('/')}</div>
                  </div>
                </div>

                {/* Bloco de Usuário */}
                {(() => {
                  const obs = registroSelecionado.observacoes || ''
                  
                  const lines = obs.split('\n')
                  let lancado = ''
                  let editado = ''
                  let resto = []
                  
                  for (const line of lines) {
                    if (line.startsWith('[Lançado por:')) {
                      lancado = line.replace('[Lançado por: ', '').replace(']', '')
                    } else if (line.startsWith('[Editado por:')) {
                      editado = line.replace('[Editado por: ', '').replace(']', '')
                    } else {
                      resto.push(line)
                    }
                  }
                  
                  const infoReal = resto.join('\n').trim()
                  
                  return (
                    <>
                      <div style={{ background: '#f8fafc', padding: '12px 16px', borderRadius: '10px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {lancado && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Clock size={14} style={{ color: '#2563eb' }} />
                            <span style={{ fontSize: '13px', color: '#64748b' }}>
                              Registrado por <strong>{lancado}</strong>
                            </span>
                          </div>
                        )}
                        {editado && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Edit size={14} style={{ color: '#10b981' }} />
                            <span style={{ fontSize: '13px', color: '#64748b' }}>
                              Editado por <strong>{editado}</strong>
                            </span>
                          </div>
                        )}
                        {!lancado && !editado && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Clock size={14} style={{ color: '#2563eb' }} />
                            <span style={{ fontSize: '13px', color: '#64748b' }}>
                              Registrado por <strong>Usuário</strong>
                            </span>
                          </div>
                        )}
                      </div>

                      <div>
                        <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Conteúdo e Tarefa</span>
                        <div style={{ fontSize: '14px', color: '#334155', background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0', whiteSpace: 'pre-wrap', marginTop: '4px', lineHeight: 1.5 }}>
                          {renderConteudo(registroSelecionado.conteudo)}
                        </div>
                      </div>

                      {infoReal && (
                        <div>
                          <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Observações</span>
                          <div style={{ fontSize: '14px', color: '#64748b', marginTop: '4px' }}>
                            {infoReal}
                          </div>
                        </div>
                      )}
                    </>
                  )
                })()}
                
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '32px' }}>
                <button 
                  onClick={() => setViewModalOpen(false)}
                  style={{ height: '44px', padding: '0 20px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', color: '#0f172a', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Fechar
                </button>
                <button 
                  onClick={() => { setViewModalOpen(false); openEdit(registroSelecionado); }}
                  style={{ height: '44px', padding: '0 20px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: '10px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <Edit size={16} />
                  <span>Editar</span>
                </button>
              </div>
            </div>
            
          </div>
        </div>
      )}
    </div>
  )
}

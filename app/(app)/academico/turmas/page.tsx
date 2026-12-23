'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { resolveSystemSchoolYears } from '@/lib/schoolYearUtils'
import { 
  Users, Search, Plus, Filter, 
  School, Calendar, BookOpen, 
  ChevronLeft, ChevronRight, Edit, Trash2,
  FileSpreadsheet, AlertTriangle, X, Sparkles, ArrowUpDown, Printer,
  EyeOff, Loader2
} from 'lucide-react'
import { useData } from '@/lib/dataContext'
import { useApp } from '@/lib/context'
import { resolveUserPerfil, isTurmasCardHidden } from '@/lib/auth/moduleRouting'
import { TableSkeleton } from '@/components/skeletons/TableSkeleton'
import { UpdatingIndicator } from '@/components/skeletons/States'
import { useApiQuery } from '@/hooks/useApi'
import { useQueryClient } from '@tanstack/react-query'
import { invalidateCache } from '@/lib/useSupabaseCollection'
import ImportarTurmasModal from '@/components/turmas/ImportarTurmasModal'
import { compareTurmasBySerie } from '@/lib/studentTurmaUtils'

const getTurnoBadgeStyle = (turno: string) => {
  const t = (turno || '').toLowerCase().trim()
  if (!t || t === '---') {
    return { background: '#f1f5f9', color: '#64748b' }
  }
  if (t.includes('integral') || t.includes('intermediario') || t.includes('intermediário')) {
    return { background: '#f3e8ff', color: '#6b21a8' }
  }
  if (t.includes('matutino') || t.includes('manha') || t.includes('manhã')) {
    return { background: '#dbeafe', color: '#1e40af' }
  }
  if (t.includes('vespertino') || t.includes('tarde')) {
    return { background: '#fef3c7', color: '#b45309' }
  }
  return { background: '#fef3c7', color: '#b45309' }
}

export default function TurmasPage() {
  const { cfgNiveisEnsino, cfgSeries, cfgTurnos, cfgCalendarioLetivo, logSystemAction, perfis, perfisLoading } = useData()
  const { currentUser, currentUserPerfil, hydrated } = useApp()
  const queryClient = useQueryClient()

  // ── Resolução de Permissões de Visualização dos Cards (Zero-Flash)
  const userPerfilObj = useMemo(
    () => resolveUserPerfil(perfis, currentUserPerfil, currentUser),
    [perfis, currentUserPerfil, currentUser]
  )
  const isResolvingPerms = !hydrated || (perfisLoading && (!perfis || perfis.length === 0))
  const hideTurmasTotalKpi = isTurmasCardHidden(userPerfilObj, 'total_turmas')
  const hideTurmasAlunosKpi = isTurmasCardHidden(userPerfilObj, 'alunos_matriculados')
  const hideTurmasIntegralKpi = isTurmasCardHidden(userPerfilObj, 'integral')
  const hideTurmasVagasKpi = isTurmasCardHidden(userPerfilObj, 'vagas_ocupadas')
  
  const [search, setSearch] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [isImportModalOpen, setIsImportModalOpen] = useState(false)
  const [ano, setAno] = useState(new Date().getFullYear().toString())
  const [segmento, setSegmento] = useState('')
  const [paginaAtual, setPaginaAtual] = useState(1)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isAlunosModalOpen, setIsAlunosModalOpen] = useState(false)
  const [alunosDaTurma, setAlunosDaTurma] = useState<any[]>([])
  const [loadingAlunos, setLoadingAlunos] = useState(false)
  const [selectedTurma, setSelectedTurma] = useState<any>(null)
  const [isEditing, setIsEditing] = useState(false)
  
  const [isIntegralModalOpen, setIsIntegralModalOpen] = useState(false)
  const [alunosIntegralList, setAlunosIntegralList] = useState<any[]>([])
  const [loadingIntegralAlunos, setLoadingIntegralAlunos] = useState(false)
  const [searchIntegralModal, setSearchIntegralModal] = useState('')
  const [sortIntegralField, setSortIntegralField] = useState<'nome' | 'turma'>('nome')
  const [sortIntegralOrder, setSortIntegralOrder] = useState<'asc' | 'desc'>('asc')
  
  const [turmaToDelete, setTurmaToDelete] = useState<any>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  
  const [validationErrors, setValidationErrors] = useState<any[]>([])
  const [isValidationModalOpen, setIsValidationModalOpen] = useState(false)
  const hasError = (fieldId: string) => validationErrors.some(e => e.field === fieldId)

  const anosLetivosOrdenados = useMemo(() => {
    return [...(cfgCalendarioLetivo || [])]
      .filter((c: any) => c?.ano !== undefined && c?.ano !== null && String(c.ano).trim() !== '')
      .sort((a: any, b: any) => Number(b.ano) - Number(a.ano))
  }, [cfgCalendarioLetivo])

  const anoMaisRecente = useMemo(() => {
    return anosLetivosOrdenados[0]?.ano?.toString() || new Date().getFullYear().toString()
  }, [anosLetivosOrdenados])

  const userChangedAnoRef = useRef(false)
  const syncedAnoRef = useRef(false)

  // Sincronizar ano vigente inicial no filtro
  useEffect(() => {
    if (!Array.isArray(cfgCalendarioLetivo) || cfgCalendarioLetivo.length === 0) return
    if (syncedAnoRef.current || userChangedAnoRef.current) return
    const { anoVigente } = resolveSystemSchoolYears({ cfgCalendarioLetivo, fallbackYears: [] })
    if (anoVigente) {
      setAno(anoVigente)
      syncedAnoRef.current = true
    }
  }, [cfgCalendarioLetivo])

  // Manter o ano letivo mais recente selecionado para novas turmas
  useEffect(() => {
    if (!isModalOpen && !isEditing) {
      setFormData(prev => ({ ...prev, ano: anoMaisRecente }))
    }
  }, [anoMaisRecente, isModalOpen, isEditing])
  
  // Form para nova turma
  const [formData, setFormData] = useState({
    nome: '',
    serie: '',
    segmento: '',
    turno: 'Matutino',
    ano: anoMaisRecente,
    capacidade: '30'
  })

  const [itensPorPagina, setItensPorPagina] = useState(50)

  // Query para buscar turmas (Cache via React Query)
  const { data: apiResponse, isLoading: loading, isFetching } = useApiQuery<{ 
    data: any[], 
    total: number,
    stats?: {
      totalTurmas: number,
      totalAlunosMatriculados: number,
      totalAlunosIntegral: number,
      capacidadeTotal: number,
      vagasOcupadasPercent: number
    }
  }>(
    ['turmas-paginadas'],
    '/api/turmas',
    { page: paginaAtual, limit: itensPorPagina, search: searchQuery, ano: ano, segmento: segmento }
  )

  const turmas = apiResponse?.data || []
  const totalItens = apiResponse?.total || 0
  const stats = apiResponse?.stats

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setPaginaAtual(1)
    setSearchQuery(search)
  }

  const validateForm = () => {
    const errors: any[] = []

    if (!formData.nome || !formData.nome.trim()) {
      errors.push({ field: 'nome', label: 'Nome da Turma' })
    }
    if (!formData.ano || !formData.ano.trim()) {
      errors.push({ field: 'ano', label: 'Ano Letivo' })
    }
    if (!formData.segmento || !formData.segmento.trim()) {
      errors.push({ field: 'segmento', label: 'Segmento' })
    }
    if (!formData.serie || !formData.serie.trim()) {
      errors.push({ field: 'serie', label: 'Série / Ano Escolar' })
    }
    if (!formData.turno || !formData.turno.trim()) {
      errors.push({ field: 'turno', label: 'Turno' })
    }
    if (!formData.capacidade || !formData.capacidade.trim() || isNaN(Number(formData.capacidade)) || Number(formData.capacidade) <= 0) {
      errors.push({ field: 'capacidade', label: 'Capacidade (deve ser maior que 0)' })
    }

    return errors
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    
    const errors = validateForm()
    if (errors.length > 0) {
      setValidationErrors(errors)
      setIsValidationModalOpen(true)
      return
    }

    try {
      const url = '/api/turmas'
      const method = isEditing ? 'PUT' : 'POST'
      const body = isEditing ? { ...formData, id: selectedTurma.id } : formData

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      
      if (res.ok) {
        const savedData = await res.json()
        const newId = savedData?.data?.id || savedData?.id
        const realId = newId || selectedTurma?.id
        logSystemAction(
          'Acadêmico (Turmas)',
          isEditing ? 'Edição' : 'Cadastro',
          `${isEditing ? 'Atualização' : 'Cadastro'} da turma ${formData.nome}`,
          { registroId: realId, detalhesDepois: formData }
        )
        
        setIsModalOpen(false)
        setIsEditing(false)
        setSelectedTurma(null)
        setFormData({
          nome: '',
          serie: '',
          segmento: '',
          turno: 'Matutino',
          ano: anoMaisRecente,
          capacidade: '30'
        })
        setValidationErrors([])
        setIsValidationModalOpen(false)
        queryClient.invalidateQueries({ queryKey: ['turmas-paginadas'] })
        invalidateCache('turmas')
        invalidateCache('agenda/grupos')
      } else {
        const errData = await res.json().catch(() => ({}))
        alert(`Erro ao salvar turma: ${errData.error || 'Falha na comunicação com o servidor.'}`)
      }
    } catch (error) {
      console.error('Erro ao salvar turma:', error)
      alert('Erro de conexão ao salvar turma.')
    }
  }

  const handleOpenDeleteModal = (turma: any) => {
    setTurmaToDelete(turma)
    setDeleteError(null)
  }

  const handleExecuteDelete = async () => {
    if (!turmaToDelete) return
    setIsDeleting(true)
    setDeleteError(null)
    try {
      const res = await fetch(`/api/turmas?id=${turmaToDelete.id}`, {
        method: 'DELETE'
      })
      const resData = await res.json().catch(() => ({}))

      if (res.ok && resData.success) {
        logSystemAction(
          'Acadêmico (Turmas)',
          'Exclusão',
          `Exclusão da turma ${turmaToDelete.nome || turmaToDelete.id}`,
          { registroId: turmaToDelete.id, detalhesAntes: turmaToDelete }
        )
        queryClient.invalidateQueries({ queryKey: ['turmas-paginadas'] })
        invalidateCache('turmas')
        invalidateCache('agenda/grupos')
        setTurmaToDelete(null)
      } else {
        setDeleteError(resData.error || 'Erro ao excluir turma. Verifique se a turma possui registros vinculados.')
      }
    } catch (error) {
      console.error('Erro ao excluir turma:', error)
      setDeleteError('Erro de conexão ao se comunicar com o servidor.')
    } finally {
      setIsDeleting(false)
    }
  }

  const handleEdit = (turma: any) => {
    setIsEditing(true)
    setSelectedTurma(turma)
    setFormData({
      nome: turma.nome,
      serie: turma.serie,
      segmento: turma.dados?.segmento || '',
      turno: turma.turno,
      ano: turma.ano.toString(),
      capacidade: turma.capacidade.toString()
    })
    setValidationErrors([])
    setIsValidationModalOpen(false)
    setIsModalOpen(true)
  }

  const handleCloseModal = () => {
    setIsModalOpen(false)
    setIsEditing(false)
    setSelectedTurma(null)
    setFormData({
      nome: '',
      serie: '',
      segmento: '',
      turno: 'Matutino',
      ano: anoMaisRecente,
      capacidade: '30'
    })
    setValidationErrors([])
    setIsValidationModalOpen(false)
  }

  const handleOpenCreateModal = () => {
    setIsEditing(false)
    setSelectedTurma(null)
    setFormData({
      nome: '',
      serie: '',
      segmento: '',
      turno: 'Matutino',
      ano: anoMaisRecente,
      capacidade: '30'
    })
    setValidationErrors([])
    setIsValidationModalOpen(false)
    setIsModalOpen(true)
  }

  const handleOpenAlunos = async (turma: any) => {
    setSelectedTurma(turma)
    setIsAlunosModalOpen(true)
    setLoadingAlunos(true)
    try {
      const turmaAno = turma.ano || ano
      const res = await fetch(`/api/alunos?turma=${turma.id}&ano=${turmaAno}&limit=100`)
      const data = await res.json()
      setAlunosDaTurma(data.data || [])
    } catch (error) {
      console.error('Erro ao buscar alunos da turma:', error)
    } finally {
      setLoadingAlunos(false)
    }
  }

  const handleOpenIntegralModal = async () => {
    setIsIntegralModalOpen(true)
    setLoadingIntegralAlunos(true)
    setSearchIntegralModal('')
    try {
      const res = await fetch(`/api/alunos?integralIntermediario=sim&ano=${ano}&limit=1000`)
      const data = await res.json()
      setAlunosIntegralList(data.data || [])
    } catch (error) {
      console.error('Erro ao buscar alunos do integral/intermediário:', error)
    } finally {
      setLoadingIntegralAlunos(false)
    }
  }

  const filteredIntegralAlunos = alunosIntegralList
    .filter((aluno: any) => {
      if (!searchIntegralModal.trim()) return true
      const q = searchIntegralModal.toLowerCase()
      const nomeMatch = (aluno.nome || '').toLowerCase().includes(q)
      const matriculaMatch = (aluno.matricula || aluno.id || '').toString().toLowerCase().includes(q)
      const turmaDisplay = aluno.turma_nome || turmas.find((t: any) => String(t.id) === String(aluno.turma))?.nome || aluno.turma || ''
      const turmaMatch = turmaDisplay.toLowerCase().includes(q)
      return nomeMatch || matriculaMatch || turmaMatch
    })
    .sort((a: any, b: any) => {
      let comparison = 0
      const turmaA = (a.turma_nome || turmas.find((t: any) => String(t.id) === String(a.turma))?.nome || a.turma || 'Sem Turma').toString()
      const turmaB = (b.turma_nome || turmas.find((t: any) => String(t.id) === String(b.turma))?.nome || b.turma || 'Sem Turma').toString()
      
      if (sortIntegralField === 'turma') {
        comparison = turmaA.localeCompare(turmaB, 'pt-BR', { numeric: true, sensitivity: 'base' })
        if (comparison === 0) {
          comparison = (a.nome || '').localeCompare(b.nome || '', 'pt-BR', { sensitivity: 'base' })
        }
      } else {
        comparison = (a.nome || '').localeCompare(b.nome || '', 'pt-BR', { sensitivity: 'base' })
        if (comparison === 0) {
          comparison = turmaA.localeCompare(turmaB, 'pt-BR', { numeric: true, sensitivity: 'base' })
        }
      }
      return sortIntegralOrder === 'asc' ? comparison : -comparison
    })

  const handlePrintIntegralAlunos = () => {
    const printWindow = window.open('', '_blank')
    if (!printWindow) return

    const dataAtual = new Date().toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })

    const ordenacaoTexto = sortIntegralField === 'turma'
      ? `Turma / Série (${sortIntegralOrder === 'asc' ? 'A-Z' : 'Z-A'})`
      : `Nome do Aluno (${sortIntegralOrder === 'asc' ? 'A-Z' : 'Z-A'})`

    const buscaTexto = searchIntegralModal.trim() ? `"${searchIntegralModal}"` : 'Todos os Alunos'

    const rowsHtml = filteredIntegralAlunos.map((aluno: any, index: number) => {
      const turmaDisplay = aluno.turma_nome || turmas.find((t: any) => String(t.id) === String(aluno.turma))?.nome || aluno.turma || 'Sem Turma'

      return `
        <tr>
          <td style="text-align: center; font-weight: 600; color: #64748b; font-size: 9px;">${index + 1}</td>
          <td style="font-weight: 700; color: #334155; font-size: 9.5px;">${aluno.matricula || aluno.id || 'N/A'}</td>
          <td style="font-weight: 700; color: #0f172a; font-size: 10px;">${aluno.nome || 'Sem Nome'}</td>
          <td>
            <span style="background: #eff6ff; color: #1e40af; border: 1px solid #bfdbfe; padding: 1px 6px; border-radius: 4px; font-weight: 700; font-size: 9px; display: inline-block;">
              ${turmaDisplay}
            </span>
          </td>
          <td>
            <span style="background: #f3e8ff; color: #6b21a8; border: 1px solid #e9d5ff; padding: 1px 6px; border-radius: 8px; font-weight: 700; font-size: 9px; display: inline-block;">
              Integral / Intermediário
            </span>
          </td>
        </tr>
      `
    }).join('')

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8">
        <title>Relatório de Alunos Integral / Intermediário — Impacto EDU</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 8mm 10mm;
          }
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body {
            font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif;
            color: #0f172a;
            background: #fff;
            margin: 0;
            padding: 0;
            font-size: 10px;
            line-height: 1.3;
          }
          .header-container {
            border-bottom: 2px solid #6d28d9;
            padding-bottom: 8px;
            margin-bottom: 10px;
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
          }
          .header-title h1 {
            font-size: 17px;
            font-weight: 900;
            color: #5b21b6;
            margin: 0 0 1px 0;
            letter-spacing: -0.5px;
          }
          .header-title h2 {
            font-size: 11px;
            font-weight: 700;
            color: #475569;
            margin: 0;
          }
          .header-meta {
            text-align: right;
            font-size: 9.5px;
            color: #64748b;
            line-height: 1.4;
          }
          .header-meta strong {
            color: #0f172a;
          }
          .summary-box {
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 6px;
            padding: 6px 10px;
            margin-bottom: 10px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 12px;
          }
          .summary-item {
            display: flex;
            flex-direction: column;
          }
          .summary-label {
            font-size: 8.5px;
            text-transform: uppercase;
            font-weight: 700;
            color: #64748b;
            letter-spacing: 0.5px;
          }
          .summary-value {
            font-size: 11px;
            font-weight: 700;
            color: #0f172a;
            margin-top: 1px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 2px;
          }
          th {
            background: #6d28d9;
            color: #ffffff;
            font-weight: 700;
            font-size: 9.5px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            padding: 5px 8px;
            text-align: left;
            border: 1px solid #5b21b6;
          }
          td {
            padding: 3.5px 8px;
            border: 1px solid #e2e8f0;
            font-size: 9.5px;
            vertical-align: middle;
          }
          tr:nth-child(even) td {
            background: #f8fafc;
          }
          tr {
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .footer-note {
            margin-top: 12px;
            padding-top: 6px;
            border-top: 1px solid #cbd5e1;
            display: flex;
            justify-content: space-between;
            font-size: 8.5px;
            color: #64748b;
          }
          .no-print-btn {
            position: fixed;
            top: 12px;
            right: 12px;
            background: #6d28d9;
            color: white;
            padding: 8px 14px;
            border-radius: 6px;
            border: none;
            font-weight: bold;
            font-size: 12px;
            cursor: pointer;
            box-shadow: 0 4px 14px rgba(109, 40, 217, 0.3);
            z-index: 9999;
          }
          .no-print-btn:hover {
            background: #5b21b6;
          }
          @media print {
            .no-print-btn {
              display: none !important;
            }
          }
        </style>
      </head>
      <body>
        <button class="no-print-btn" onclick="window.print()">🖨️ Imprimir / Salvar PDF</button>

        <div class="header-container">
          <div class="header-title">
            <h1>IMPACTO EDU</h1>
            <h2>Relatório de Alunos — Integral / Intermediário</h2>
          </div>
          <div class="header-meta">
            <div>Emissão: <strong>${dataAtual}</strong></div>
            <div>Sistema de Gestão Escolar</div>
          </div>
        </div>

        <div class="summary-box">
          <div class="summary-item">
            <span class="summary-label">Total de Alunos</span>
            <span class="summary-value" style="color: #6d28d9;">${filteredIntegralAlunos.length} Alunos</span>
          </div>
          <div class="summary-item">
            <span class="summary-label">Busca Aplicada</span>
            <span class="summary-value">${buscaTexto}</span>
          </div>
          <div class="summary-item">
            <span class="summary-label">Ordenação</span>
            <span class="summary-value">${ordenacaoTexto}</span>
          </div>
          <div class="summary-item">
            <span class="summary-label">Modalidade</span>
            <span class="summary-value">Integral / Intermediário</span>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 25px; text-align: center;">#</th>
              <th style="width: 75px;">Matrícula</th>
              <th>Nome do Aluno</th>
              <th style="width: 170px;">Turma / Série</th>
              <th style="width: 140px;">Modalidade</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div class="footer-note">
          <span>Relatório gerado automaticamente via Sistema Impacto EDU</span>
          <span>Impresso em ${dataAtual}</span>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          };
        </script>
      </body>
      </html>
    `)
    printWindow.document.close()
  }


  const totalPaginas = Math.ceil(totalItens / itensPorPagina)

  const selectedNivel = cfgNiveisEnsino?.find((n: any) => n.nome === formData.segmento)
  const seriesByNivel = (cfgSeries || []).filter((s: any) =>
    selectedNivel && (
      String(s.nivelEnsinoId || s.nivelId || '') === String(selectedNivel.id) ||
      String(s.nivelEnsinoId || s.nivelId || '') === String(selectedNivel.codigo) ||
      String(s.segmento || '') === String(selectedNivel.nome)
    )
  )
  const seriesDisponiveis = seriesByNivel.length > 0 ? seriesByNivel : (selectedNivel?.series || [])

  return (
    <div className="turmas-page-container" style={{ padding: '24px', background: '#f8fafc', minHeight: '100vh' }}>
      {/* Header */}
      <div className="turmas-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontFamily: 'Outfit,sans-serif', fontWeight: 900, fontSize: 28, color: '#0f172a', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            Gestão de Turmas
            {isFetching && <UpdatingIndicator />}
          </h1>
          <p style={{ fontSize: 14, color: '#64748b', margin: '4px 0 0 0' }}>Gerencie as turmas e organizações escolares</p>
        </div>
        
        <div className="turmas-header-actions" style={{ display: 'flex', gap: '12px' }}>
          <button 
            onClick={() => setIsImportModalOpen(true)}
            className="neo-btn neo-btn-secondary"
            style={{ padding: '10px 20px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8, border: '1px solid #e2e8f0', borderRadius: '8px', cursor: 'pointer' }}
          >
            <FileSpreadsheet size={16} /> Importar Turmas
          </button>
          <button 
            onClick={handleOpenCreateModal}
            className="neo-btn neo-btn-primary"
            style={{ padding: '10px 20px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8, background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', boxShadow: '0 4px 12px rgba(37, 99, 235, 0.2)' }}
          >
            <Plus size={16} /> Nova Turma
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="turmas-kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        {/* Total de Turmas */}
        <div className="turmas-kpi-card" style={{ background: '#fff', padding: '16px', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <div className="turmas-kpi-card-inner" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div className="turmas-kpi-icon" style={{ background: 'rgba(37, 99, 235, 0.1)', color: '#2563eb', padding: '10px', borderRadius: '8px', flexShrink: 0 }}>
              <School size={20} />
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <p className="turmas-kpi-label" style={{ fontSize: 12, color: '#64748b', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Total de Turmas</p>
              <h3 className="turmas-kpi-value" style={{ fontSize: 20, fontWeight: 700, color: '#0f172a', margin: 0 }}>
                {isResolvingPerms || (loading && !hideTurmasTotalKpi) ? (
                  <Loader2 className="animate-spin" size={18} style={{ color: '#2563eb', margin: '3px 0' }} />
                ) : hideTurmasTotalKpi ? (
                  <span
                    aria-label="Dado restrito para este perfil"
                    title="Visualização restrita para o seu perfil"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, userSelect: 'none' }}
                  >
                    <span style={{ letterSpacing: '0.12em', opacity: 0.55 }}>••••</span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '2px 6px',
                        borderRadius: 6,
                        background: 'rgba(37, 99, 235, 0.08)',
                        color: '#2563eb',
                        border: '1px solid rgba(37, 99, 235, 0.22)',
                      }}
                    >
                      <EyeOff size={10} strokeWidth={2.4} />
                      <span>Oculto</span>
                    </span>
                  </span>
                ) : (
                  stats?.totalTurmas ?? totalItens
                )}
              </h3>
            </div>
          </div>
        </div>
        
        {/* Alunos Matriculados (Total Único Real de Alunos Ativos) */}
        <div className="turmas-kpi-card" style={{ background: '#fff', padding: '16px', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <div className="turmas-kpi-card-inner" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div className="turmas-kpi-icon" style={{ background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', padding: '10px', borderRadius: '8px', flexShrink: 0 }}>
              <Users size={20} />
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <p className="turmas-kpi-label" style={{ fontSize: 12, color: '#64748b', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Alunos Matriculados</p>
              <h3 className="turmas-kpi-value" style={{ fontSize: 20, fontWeight: 700, color: '#0f172a', margin: 0 }}>
                {isResolvingPerms || (loading && !hideTurmasAlunosKpi) ? (
                  <Loader2 className="animate-spin" size={18} style={{ color: '#10b981', margin: '3px 0' }} />
                ) : hideTurmasAlunosKpi ? (
                  <span
                    aria-label="Dado restrito para este perfil"
                    title="Visualização restrita para o seu perfil"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, userSelect: 'none' }}
                  >
                    <span style={{ letterSpacing: '0.12em', opacity: 0.55 }}>••••</span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '2px 6px',
                        borderRadius: 6,
                        background: 'rgba(16, 185, 129, 0.08)',
                        color: '#10b981',
                        border: '1px solid rgba(16, 185, 129, 0.22)',
                      }}
                    >
                      <EyeOff size={10} strokeWidth={2.4} />
                      <span>Oculto</span>
                    </span>
                  </span>
                ) : (
                  stats?.totalAlunosMatriculados ?? 0
                )}
              </h3>
            </div>
          </div>
        </div>

        {/* Alunos INTEGRAL / INTERMEDIÁRIO (Novo Card!) */}
        <div 
          className="turmas-kpi-card"
          onClick={handleOpenIntegralModal}
          style={{ 
            background: '#fff', 
            padding: '16px', 
            borderRadius: '12px', 
            border: '1px solid #e2e8f0', 
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
          onMouseEnter={e => {
            e.currentTarget.style.transform = 'translateY(-2px)'
            e.currentTarget.style.boxShadow = '0 6px 16px rgba(139, 92, 246, 0.15)'
            e.currentTarget.style.borderColor = '#c084fc'
          }}
          onMouseLeave={e => {
            e.currentTarget.style.transform = 'translateY(0)'
            e.currentTarget.style.boxShadow = '0 1px 3px rgba(0,0,0,0.05)'
            e.currentTarget.style.borderColor = '#e2e8f0'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div className="turmas-kpi-card-inner" style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
              <div className="turmas-kpi-icon" style={{ background: 'rgba(139, 92, 246, 0.1)', color: '#8b5cf6', padding: '10px', borderRadius: '8px', flexShrink: 0 }}>
                <Sparkles size={20} />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <p className="turmas-kpi-label" style={{ fontSize: 12, color: '#64748b', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Integral / Intermed.</p>
                <h3 className="turmas-kpi-value" style={{ fontSize: 20, fontWeight: 700, color: '#0f172a', margin: 0 }}>
                  {isResolvingPerms || (loading && !hideTurmasIntegralKpi) ? (
                    <Loader2 className="animate-spin" size={18} style={{ color: '#8b5cf6', margin: '3px 0' }} />
                  ) : hideTurmasIntegralKpi ? (
                    <span
                      aria-label="Dado restrito para este perfil"
                      title="Visualização restrita para o seu perfil"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, userSelect: 'none' }}
                    >
                      <span style={{ letterSpacing: '0.12em', opacity: 0.55 }}>••••</span>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 10,
                          fontWeight: 800,
                          padding: '2px 6px',
                          borderRadius: 6,
                          background: 'rgba(139, 92, 246, 0.08)',
                          color: '#8b5cf6',
                          border: '1px solid rgba(139, 92, 246, 0.22)',
                        }}
                      >
                        <EyeOff size={10} strokeWidth={2.4} />
                        <span>Oculto</span>
                      </span>
                    </span>
                  ) : (
                    stats?.totalAlunosIntegral ?? 0
                  )}
                </h3>
              </div>
            </div>
            <span className="turmas-kpi-badge" style={{ fontSize: '11px', color: '#8b5cf6', fontWeight: 600, background: 'rgba(139, 92, 246, 0.08)', padding: '4px 8px', borderRadius: '6px', flexShrink: 0 }}>
              Ver alunos &rarr;
            </span>
          </div>
        </div>

        {/* Vagas Ocupadas */}
        <div className="turmas-kpi-card" style={{ background: '#fff', padding: '16px', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <div className="turmas-kpi-card-inner" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div className="turmas-kpi-icon" style={{ background: 'rgba(245, 158, 11, 0.1)', color: '#f59e0b', padding: '10px', borderRadius: '8px', flexShrink: 0 }}>
              <BookOpen size={20} />
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <p className="turmas-kpi-label" style={{ fontSize: 12, color: '#64748b', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Vagas Ocupadas</p>
              <h3 className="turmas-kpi-value" style={{ fontSize: 20, fontWeight: 700, color: '#0f172a', margin: 0 }}>
                {isResolvingPerms || (loading && !hideTurmasVagasKpi) ? (
                  <Loader2 className="animate-spin" size={18} style={{ color: '#f59e0b', margin: '3px 0' }} />
                ) : hideTurmasVagasKpi ? (
                  <span
                    aria-label="Dado restrito para este perfil"
                    title="Visualização restrita para o seu perfil"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, userSelect: 'none' }}
                  >
                    <span style={{ letterSpacing: '0.12em', opacity: 0.55 }}>••••</span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '2px 6px',
                        borderRadius: 6,
                        background: 'rgba(245, 158, 11, 0.08)',
                        color: '#f59e0b',
                        border: '1px solid rgba(245, 158, 11, 0.22)',
                      }}
                    >
                      <EyeOff size={10} strokeWidth={2.4} />
                      <span>Oculto</span>
                    </span>
                  </span>
                ) : (
                  `${stats?.vagasOcupadasPercent ?? 0}%`
                )}
              </h3>
            </div>
          </div>
        </div>
      </div>

      {/* Toolbar / Filters */}
      <div style={{ background: '#fff', padding: '16px', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '24px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
        <form onSubmit={handleSearch} style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '200px', position: 'relative' }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
            <input 
              className="form-input" 
              style={{ paddingLeft: '36px', width: '100%', height: '40px', borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '13px' }} 
              placeholder="Buscar por nome ou código..." 
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          
          <div style={{ width: '120px' }}>
            <select 
              className="form-input" 
              style={{ width: '100%', height: '40px', borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '13px' }}
              value={ano}
              onChange={e => {
                userChangedAnoRef.current = true
                setAno(e.target.value)
              }}
            >
              {(cfgCalendarioLetivo && cfgCalendarioLetivo.length > 0) ? (
                [...cfgCalendarioLetivo].sort((a,b) => Number(b.ano) - Number(a.ano)).map((c: any) => (
                  <option key={c.id} value={c.ano}>{c.ano}</option>
                ))
              ) : (
                <>
                  <option value="2026">2026</option>
                  <option value="2025">2025</option>
                  <option value="2024">2024</option>
                </>
              )}
            </select>
          </div>

          <div style={{ width: '180px' }}>
            <select 
              className="form-input" 
              style={{ width: '100%', height: '40px', borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '13px' }}
              value={segmento}
              onChange={e => setSegmento(e.target.value)}
            >
              <option value="">Todos Segmentos</option>
              <option value="---">---</option>
              {cfgNiveisEnsino?.filter((n: any) => n.nome !== '---').map((n: any) => (
                <option key={n.id} value={n.nome}>{n.nome}</option>
              ))}
            </select>
          </div>

          <button 
            type="submit"
            className="neo-btn neo-btn-secondary"
            style={{ height: '40px', padding: '0 16px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, fontSize: '13px' }}
          >
            <Filter size={16} /> Filtrar
          </button>
        </form>
      </div>

      {/* Table */}
      <div style={{ background: '#fff', borderRadius: '12px', border: '1px solid #e2e8f0', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              <th style={{ textAlign: 'left', padding: '14px 16px', fontSize: '12px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>ID</th>
              <th style={{ textAlign: 'left', padding: '14px 16px', fontSize: '12px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Nome da Turma</th>
              <th style={{ textAlign: 'left', padding: '14px 16px', fontSize: '12px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Série</th>
              <th style={{ textAlign: 'left', padding: '14px 16px', fontSize: '12px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Segmento</th>
              <th style={{ textAlign: 'left', padding: '14px 16px', fontSize: '12px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Turno</th>
              <th style={{ textAlign: 'center', padding: '14px 16px', fontSize: '12px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Alunos</th>
              <th style={{ textAlign: 'center', padding: '14px 16px', fontSize: '12px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton rows={10} cols={7} />
            ) : turmas.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: '#64748b' }}>Nenhuma turma encontrada.</td>
              </tr>
            ) : (
              [...turmas].sort(compareTurmasBySerie).map(turma => (
                <tr key={turma.id} style={{ borderBottom: '1px solid #e2e8f0', transition: 'background 0.2s' }} onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'} onMouseLeave={e => e.currentTarget.style.background = '#fff'}>
                  <td style={{ padding: '14px 16px', fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>{turma.id}</td>
                  <td 
                    style={{ padding: '14px 16px', fontSize: '13px', fontWeight: 500, color: '#2563eb', cursor: 'pointer' }} 
                    onClick={() => handleOpenAlunos(turma)}
                  >
                    {turma.nome}
                  </td>
                  <td style={{ padding: '14px 16px', fontSize: '13px', color: '#475569' }}>{turma.serie}</td>
                  <td style={{ padding: '14px 16px', fontSize: '13px', color: '#475569' }}>
                    <span style={{ padding: '2px 8px', background: '#e2e8f0', color: '#475569', borderRadius: '12px', fontSize: '11px', fontWeight: 700 }}>
                      {turma.dados?.segmento || 'Não definido'}
                    </span>
                  </td>
                  <td style={{ padding: '14px 16px', fontSize: '13px', color: '#475569' }}>
                    <span style={{ padding: '2px 8px', ...getTurnoBadgeStyle(turma.turno), borderRadius: '12px', fontSize: '11px', fontWeight: 700 }}>
                      {turma.turno}
                    </span>
                  </td>
                  <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                    <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>{turma.matriculados || 0}</span>
                    <span style={{ fontSize: '11px', color: '#64748b' }}> / {turma.capacidade || 30}</span>
                  </td>
                  <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                    <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                      <button 
                        style={{ border: 'none', background: 'none', color: '#64748b', cursor: 'pointer', padding: '4px' }} 
                        title="Editar"
                        onClick={() => handleEdit(turma)}
                      >
                        <Edit size={16} />
                      </button>
                      <button 
                        style={{ border: 'none', background: 'none', color: '#ef4444', cursor: 'pointer', padding: '4px' }} 
                        title="Excluir"
                        onClick={() => handleOpenDeleteModal(turma)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        
        {/* Pagination */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderTop: '1px solid #e2e8f0', background: '#f8fafc' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <span style={{ fontSize: '13px', color: '#64748b' }}>
              {isResolvingPerms || hideTurmasTotalKpi
                ? `Mostrando ${turmas.length} turmas nesta página`
                : `Mostrando ${turmas.length} de ${totalItens} turmas`}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>Exibir:</span>
              <select 
                value={itensPorPagina} 
                onChange={(e) => {
                  setItensPorPagina(parseInt(e.target.value))
                  setPaginaAtual(1)
                }}
                style={{ border: '1px solid #e2e8f0', background: '#fff', borderRadius: '6px', padding: '2px 6px', fontSize: '12px', cursor: 'pointer', color: '#0f172a', fontWeight: 600 }}
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>
          
          <div style={{ display: 'flex', gap: '8px' }}>
            <button 
              disabled={paginaAtual === 1}
              onClick={() => setPaginaAtual(prev => prev - 1)}
              style={{ border: '1px solid #e2e8f0', background: '#fff', borderRadius: '6px', padding: '4px 8px', cursor: paginaAtual === 1 ? 'not-allowed' : 'pointer', opacity: paginaAtual === 1 ? 0.5 : 1 }}
            >
              <ChevronLeft size={16} />
            </button>
            <span style={{ fontSize: '13px', display: 'flex', alignItems: 'center', padding: '0 8px', fontWeight: 700 }}>
              {paginaAtual} de {totalPaginas || 1}
            </span>
            <button 
              disabled={paginaAtual === totalPaginas || totalPaginas === 0}
              onClick={() => setPaginaAtual(prev => prev + 1)}
              style={{ border: '1px solid #e2e8f0', background: '#fff', borderRadius: '6px', padding: '4px 8px', cursor: paginaAtual === totalPaginas || totalPaginas === 0 ? 'not-allowed' : 'pointer', opacity: paginaAtual === totalPaginas || totalPaginas === 0 ? 0.5 : 1 }}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Modal Nova Turma */}
      {isModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(10px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
          <div 
            className="glass-card ultra-modal modal-enter-active"
            style={{ 
              background: '#fff', 
              borderRadius: '24px', 
              width: '100%', 
              maxWidth: '500px', 
              boxShadow: '0 30px 60px rgba(0,0,0,0.15)',
              border: '1px solid rgba(0,0,0,0.05)',
              position: 'relative',
              overflow: 'hidden'
            }}
          >
            {/* Modal Header com Gradiente Moderno */}
            <div style={{ 
              background: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)', 
              padding: '24px 32px', 
              color: '#fff', 
              display: 'flex', 
              alignItems: 'center', 
              gap: '16px',
              position: 'relative'
            }}>
              <div style={{ 
                width: '48px', 
                height: '48px', 
                borderRadius: '16px', 
                background: 'rgba(255, 255, 255, 0.2)', 
                color: '#fff', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                boxShadow: 'inset 0 0 10px rgba(255,255,255,0.2)'
              }}>
                <School size={22} />
              </div>
              <div>
                <h2 style={{ fontFamily: 'Outfit,sans-serif', fontWeight: 900, fontSize: 22, color: '#fff', margin: 0 }}>
                  {isEditing ? 'Editar Turma' : 'Criar Nova Turma'}
                </h2>
                <p style={{ fontSize: 13, color: 'rgba(255, 255, 255, 0.8)', margin: '2px 0 0 0' }}>Preencha todos os campos obrigatórios abaixo</p>
              </div>
              <button 
                type="button"
                onClick={handleCloseModal} 
                style={{ 
                  position: 'absolute', 
                  top: 24, 
                  right: 24, 
                  width: '32px', 
                  height: '32px', 
                  borderRadius: '50%', 
                  border: 'none', 
                  background: 'rgba(255, 255, 255, 0.15)', 
                  cursor: 'pointer', 
                  color: '#fff', 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center',
                  transition: 'all 0.2s'
                }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255, 255, 255, 0.3)' }}
                onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255, 255, 255, 0.15)' }}
              >
                <X size={16} />
              </button>
            </div>
            
            <form onSubmit={handleCreate} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '32px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Nome da Turma <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input 
                  id="nome"
                  name="nome"
                  className="form-input" 
                  style={{ 
                    width: '100%', 
                    height: '40px', 
                    borderRadius: '12px', 
                    border: hasError('nome') ? '1.5px solid #ef4444' : '1px solid #e2e8f0', 
                    padding: '0 16px', 
                    fontSize: '13px',
                    background: '#f8fafc',
                    color: '#0f172a',
                    transition: 'all 0.2s',
                    outline: 'none',
                    boxShadow: hasError('nome') ? '0 0 0 3px rgba(239, 68, 68, 0.1)' : 'none'
                  }}
                  placeholder="Ex: 1º Ano A" 
                  value={formData.nome}
                  onChange={e => {
                    setFormData({ ...formData, nome: e.target.value })
                    setValidationErrors(prev => prev.filter(err => err.field !== 'nome'))
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Ano Letivo <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <select 
                  id="ano"
                  name="ano"
                  className="form-input" 
                  style={{ 
                    width: '100%', 
                    height: '40px', 
                    borderRadius: '12px', 
                    border: hasError('ano') ? '1.5px solid #ef4444' : '1px solid #e2e8f0', 
                    padding: '0 16px', 
                    fontSize: '13px',
                    background: '#f8fafc',
                    color: '#0f172a',
                    transition: 'all 0.2s',
                    outline: 'none',
                    boxShadow: hasError('ano') ? '0 0 0 3px rgba(239, 68, 68, 0.1)' : 'none'
                  }}
                  value={formData.ano}
                  onChange={e => {
                    setFormData({ ...formData, ano: e.target.value })
                    setValidationErrors(prev => prev.filter(err => err.field !== 'ano'))
                  }}
                >
                  <option value="">Selecione…</option>
                  {anosLetivosOrdenados.length > 0 ? (
                    anosLetivosOrdenados.map((c: any) => (
                      <option key={c.id} value={c.ano}>{c.ano}</option>
                    ))
                  ) : (
                    <option value={anoMaisRecente}>{anoMaisRecente}</option>
                  )}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Segmento <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <select 
                  id="segmento"
                  name="segmento"
                  className="form-input" 
                  style={{ 
                    width: '100%', 
                    height: '40px', 
                    borderRadius: '12px', 
                    border: hasError('segmento') ? '1.5px solid #ef4444' : '1px solid #e2e8f0', 
                    padding: '0 16px', 
                    fontSize: '13px',
                    background: '#f8fafc',
                    color: '#0f172a',
                    transition: 'all 0.2s',
                    outline: 'none',
                    boxShadow: hasError('segmento') ? '0 0 0 3px rgba(239, 68, 68, 0.1)' : 'none'
                  }}
                  value={formData.segmento}
                  onChange={e => {
                    setFormData({ ...formData, segmento: e.target.value, serie: '' })
                    setValidationErrors(prev => prev.filter(err => err.field !== 'segmento'))
                  }}
                >
                  <option value="">Selecione…</option>
                  <option value="---">---</option>
                  {cfgNiveisEnsino?.filter((n: any) => n.nome !== '---').map((n: any) => (
                    <option key={n.id} value={n.nome}>{n.nome}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Série / Ano Escolar <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <select 
                  id="serie"
                  name="serie"
                  className="form-input" 
                  style={{ 
                    width: '100%', 
                    height: '40px', 
                    borderRadius: '12px', 
                    border: hasError('serie') ? '1.5px solid #ef4444' : '1px solid #e2e8f0', 
                    padding: '0 16px', 
                    fontSize: '13px',
                    background: '#f8fafc',
                    color: '#0f172a',
                    transition: 'all 0.2s',
                    outline: 'none',
                    boxShadow: hasError('serie') ? '0 0 0 3px rgba(239, 68, 68, 0.1)' : 'none'
                  }}
                  value={formData.serie}
                  onChange={e => {
                    setFormData({ ...formData, serie: e.target.value })
                    setValidationErrors(prev => prev.filter(err => err.field !== 'serie'))
                  }}
                  disabled={!formData.segmento}
                >
                  <option value="">Selecione…</option>
                  <option value="---">---</option>
                  {seriesDisponiveis.filter((s: any) => s.nome !== '---').map((s: any) => (
                    <option key={s.id} value={s.nome}>{s.nome}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', gap: '16px' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '6px' }}>
                    Turno <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <select 
                    id="turno"
                    name="turno"
                    className="form-input" 
                    style={{ 
                      width: '100%', 
                      height: '40px', 
                      borderRadius: '12px', 
                      border: hasError('turno') ? '1.5px solid #ef4444' : '1px solid #e2e8f0', 
                      padding: '0 16px', 
                      fontSize: '13px',
                      background: '#f8fafc',
                      color: '#0f172a',
                      transition: 'all 0.2s',
                      outline: 'none',
                      boxShadow: hasError('turno') ? '0 0 0 3px rgba(239, 68, 68, 0.1)' : 'none'
                    }}
                    value={formData.turno}
                    onChange={e => {
                      setFormData({ ...formData, turno: e.target.value })
                      setValidationErrors(prev => prev.filter(err => err.field !== 'turno'))
                    }}
                  >
                    <option value="">Selecione…</option>
                    <option value="---">---</option>
                    {['Matutino', 'Vespertino', 'Integral/Intermediário'].map((t: string) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '6px' }}>
                    Capacidade <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input 
                    id="capacidade"
                    name="capacidade"
                    type="number"
                    className="form-input" 
                    style={{ 
                      width: '100%', 
                      height: '40px', 
                      borderRadius: '12px', 
                      border: hasError('capacidade') ? '1.5px solid #ef4444' : '1px solid #e2e8f0', 
                      padding: '0 16px', 
                      fontSize: '13px',
                      background: '#f8fafc',
                      color: '#0f172a',
                      transition: 'all 0.2s',
                      outline: 'none',
                      boxShadow: hasError('capacidade') ? '0 0 0 3px rgba(239, 68, 68, 0.1)' : 'none'
                    }}
                    value={formData.capacidade}
                    onChange={e => {
                      setFormData({ ...formData, capacidade: e.target.value })
                      setValidationErrors(prev => prev.filter(err => err.field !== 'capacidade'))
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px' }}>
                <button 
                  type="button"
                  onClick={handleCloseModal}
                  style={{ 
                    height: '44px', 
                    padding: '0 24px', 
                    borderRadius: '12px', 
                    border: '1px solid #e2e8f0', 
                    background: '#fff', 
                    cursor: 'pointer', 
                    fontSize: '13px', 
                    fontWeight: 600, 
                    color: '#64748b',
                    transition: 'all 0.2s'
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = '#f8fafc'; e.currentTarget.style.color = '#0f172a' }}
                  onMouseLeave={e => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.color = '#64748b' }}
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  className="neo-btn neo-btn-primary"
                  style={{ 
                    height: '44px', 
                    padding: '0 24px', 
                    borderRadius: '12px', 
                    border: 'none', 
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)', 
                    color: '#fff', 
                    cursor: 'pointer', 
                    fontSize: '13px', 
                    fontWeight: 600,
                    boxShadow: '0 4px 12px rgba(37, 99, 235, 0.2)',
                    transition: 'all 0.2s'
                  }}
                  onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-1px)'; e.currentTarget.style.boxShadow = '0 6px 16px rgba(37, 99, 235, 0.3)' }}
                  onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(37, 99, 235, 0.2)' }}
                >
                  {isEditing ? 'Salvar Alterações' : 'Criar Turma'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Erros de Validação da Turma */}
      {isValidationModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(8px)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div 
            className="glass-card ultra-modal modal-enter-active shake-element" 
            style={{ 
              width: '100%', 
              maxWidth: 500, 
              padding: 32, 
              textAlign: 'center', 
              position: 'relative', 
              boxShadow: '0 30px 60px rgba(0,0,0,0.25)', 
              border: '1px solid rgba(255,255,255,0.08)',
              background: '#ffffff',
              borderRadius: '24px'
            }}
          >
            <button 
              onClick={() => setIsValidationModalOpen(false)} 
              style={{ position: 'absolute', top: 20, right: 20, width: 32, height: 32, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#64748b', transition: 'all 0.2s' }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(0,0,0,0.1)'; e.currentTarget.style.color = '#0f172a' }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(0,0,0,0.05)'; e.currentTarget.style.color = '#64748b' }}
            >
              <X size={16} />
            </button>

            <div className="pulse-warning" style={{ width: 64, height: 64, borderRadius: 20, background: 'rgba(239, 68, 68, 0.1)', border: '1.5px dashed rgba(239, 68, 68, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
              <AlertTriangle size={28} color="#ef4444" />
            </div>

            <h3 style={{ fontSize: 22, fontWeight: 900, color: '#0f172a', margin: '0 0 8px', fontFamily: 'Outfit, sans-serif' }}>Campos Obrigatórios Pendentes</h3>
            <p style={{ fontSize: 13, color: '#64748b', lineHeight: '1.6', margin: '0 0 24px' }}>
              Por favor, preencha todos os dados da turma para prosseguir com o salvamento.
            </p>

            <div style={{ textAlign: 'left', maxHeight: 240, overflowY: 'auto', background: 'rgba(248, 250, 252, 0.8)', padding: 16, borderRadius: 16, border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 24 }}>
              {validationErrors.map((err, i) => (
                <div 
                  key={i} 
                  onClick={() => {
                    setIsValidationModalOpen(false)
                    // Focus the element by ID or name
                    const el = document.getElementsByName(err.field)[0] || document.getElementById(err.field)
                    if (el) {
                      (el as HTMLElement).focus()
                    }
                  }}
                  style={{ fontSize: 13, color: '#475569', display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '6px 8px', borderRadius: 8, transition: 'background 0.2s' }}
                  onMouseEnter={e => e.currentTarget.style.background = '#f1f5f9'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  <span style={{ color: '#ef4444', fontWeight: 900 }}>•</span>
                  <span>{err.label}</span>
                  <span style={{ fontSize: 10, color: '#3b82f6', marginLeft: 'auto', fontWeight: 600 }}>Focar Campo →</span>
                </div>
              ))}
            </div>

            <button
              onClick={() => setIsValidationModalOpen(false)}
              className="neo-btn neo-btn-primary"
              style={{ width: '100%', padding: '12px 0', fontSize: 14, borderRadius: 12, border: 'none', cursor: 'pointer' }}
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      {/* Modal Listagem de Alunos */}
      {isAlunosModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
          <div style={{ background: '#fff', borderRadius: '12px', width: '100%', maxWidth: '700px', maxHeight: '80vh', overflow: 'hidden', boxShadow: '0 10px 25px rgba(0,0,0,0.1)', display: 'flex', flexDirection: 'column' }}>
            
            {/* Header Gradiente Ultra Moderno */}
            <div style={{ background: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)', padding: '24px', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', boxShadow: '0 4px 20px rgba(0,0,0,0.15)', zIndex: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'inset 0 0 10px rgba(255,255,255,0.3)' }}>
                  <Users size={24} color="#fff" />
                </div>
                <div>
                  <h2 style={{ fontFamily: 'Outfit,sans-serif', fontWeight: 900, fontSize: 22, color: '#fff', margin: 0, letterSpacing: '-0.5px' }}>Alunos da Turma</h2>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', fontSize: '13px', color: 'rgba(255,255,255,0.8)' }}>
                    <span style={{ fontWeight: 700, color: '#fff' }}>{selectedTurma?.nome}</span>
                    <span>•</span>
                    <span>{selectedTurma?.serie}</span>
                    <span>•</span>
                    <span style={{ padding: '1px 6px', background: 'rgba(255,255,255,0.2)', borderRadius: '4px', fontSize: '11px', fontWeight: 700 }}>{selectedTurma?.turno}</span>
                    <span>•</span>
                    <span>{selectedTurma?.ano}</span>
                    <span>•</span>
                    <span style={{ fontWeight: 700, color: '#fff' }}>{alunosDaTurma.length}/{selectedTurma?.capacidade}</span> Vagas
                  </div>
                </div>
              </div>
              <button onClick={() => setIsAlunosModalOpen(false)} style={{ border: 'none', background: 'rgba(255,255,255,0.1)', width: '32px', height: '32px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px', cursor: 'pointer', color: '#fff', transition: 'all 0.2s' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.2)'} onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.1)'}>&times;</button>
            </div>
            
            {/* Conteúdo com Scroll */}
            <div style={{ padding: '24px', overflowY: 'auto', flex: 1 }}>
              {loadingAlunos ? (
                <div style={{ textAlign: 'center', padding: '20px', color: '#64748b' }}>Carregando alunos...</div>
              ) : alunosDaTurma.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '20px', color: '#64748b' }}>Nenhum aluno matriculado nesta turma.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {alunosDaTurma.map((aluno: any) => (
                    <div key={aluno.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', border: '1px solid #e2e8f0', borderRadius: '8px', background: '#f8fafc', transition: 'background 0.2s' }} onMouseEnter={e => e.currentTarget.style.background = '#f1f5f9'} onMouseLeave={e => e.currentTarget.style.background = '#f8fafc'}>
                      
                      {/* Aluno (Foto + Nome + Matrícula) */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1 }}>
                        <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: aluno.foto ? `url(${aluno.foto}) center/cover` : '#cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: '18px' }}>
                          {!aluno.foto && aluno.nome.charAt(0)}
                        </div>
                        <div>
                          <p style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a', margin: 0 }}>{aluno.nome}</p>
                          <p style={{ fontSize: '11px', color: '#64748b', margin: 0 }}>Matrícula: {aluno.matricula || aluno.id}</p>
                        </div>
                      </div>

                      {/* Responsáveis (Todas as linhas) */}
                      <div style={{ flex: 2, display: 'flex', flexDirection: 'column', gap: '4px', paddingLeft: '20px' }}>
                        {aluno.responsaveis && aluno.responsaveis.length > 0 ? (
                          aluno.responsaveis.map((resp: any, idx: number) => (
                            <div key={idx} style={{ fontSize: '12px', color: '#475569', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span style={{ fontWeight: 600, color: '#0f172a' }}>{resp.nome}</span>
                              <span style={{ padding: '1px 6px', background: '#e2e8f0', color: '#475569', borderRadius: '8px', fontSize: '10px', fontWeight: 700 }}>
                                {resp.parentesco || 'N/A'}
                              </span>
                              {resp.isFinanceiro && (
                                <span style={{ padding: '1px 4px', background: '#dbeafe', color: '#1e40af', borderRadius: '4px', fontSize: '9px', fontWeight: 700 }}>Fin</span>
                              )}
                              {resp.isPedagogico && (
                                <span style={{ padding: '1px 4px', background: '#fef3c7', color: '#b45309', borderRadius: '4px', fontSize: '9px', fontWeight: 700 }}>Ped</span>
                              )}
                              {resp.isOutro && (
                                <span style={{ padding: '1px 4px', background: '#e2e8f0', color: '#475569', borderRadius: '4px', fontSize: '9px', fontWeight: 700 }}>Outro</span>
                              )}
                            </div>
                          ))
                        ) : (
                          <span style={{ fontSize: '12px', color: '#cbd5e1' }}>Nenhum responsável</span>
                        )}
                      </div>

                      {/* Status */}
                      <span style={{ padding: '2px 8px', background: aluno.status === 'Ativo' ? '#dbeafe' : '#f3f4f6', color: aluno.status === 'Ativo' ? '#1e40af' : '#475569', borderRadius: '12px', fontSize: '11px', fontWeight: 700 }}>
                        {aluno.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '20px' }}>
                <button 
                  onClick={() => setIsAlunosModalOpen(false)}
                  style={{ height: '40px', padding: '0 20px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#fff', cursor: 'pointer', fontSize: '13px' }}
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Alunos Integral / Intermediário */}
      {isIntegralModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(8px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
          <div style={{ background: '#fff', borderRadius: '20px', width: '100%', maxWidth: '750px', maxHeight: '85vh', overflow: 'hidden', boxShadow: '0 20px 40px rgba(0,0,0,0.2)', display: 'flex', flexDirection: 'column' }}>
            
            {/* Header Gradiente Roxo / Violeta */}
            <div style={{ background: 'linear-gradient(135deg, #6d28d9 0%, #8b5cf6 100%)', padding: '24px', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', boxShadow: '0 4px 20px rgba(0,0,0,0.15)', zIndex: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                <div style={{ width: '48px', height: '48px', borderRadius: '14px', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'inset 0 0 10px rgba(255,255,255,0.3)' }}>
                  <Sparkles size={24} color="#fff" />
                </div>
                <div>
                  <h2 style={{ fontFamily: 'Outfit,sans-serif', fontWeight: 900, fontSize: 22, color: '#fff', margin: 0, letterSpacing: '-0.5px' }}>
                    Alunos Integral / Intermediário
                  </h2>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', fontSize: '13px', color: 'rgba(255,255,255,0.85)' }}>
                    <span>Total de alunos no Integral/Intermediário:</span>
                    <span style={{ fontWeight: 800, color: '#fff', background: 'rgba(255,255,255,0.25)', padding: '2px 8px', borderRadius: '12px', fontSize: '12px' }}>
                      {stats?.totalAlunosIntegral ?? alunosIntegralList.length} Alunos
                    </span>
                  </div>
                </div>
              </div>
              <button 
                onClick={() => setIsIntegralModalOpen(false)} 
                style={{ border: 'none', background: 'rgba(255,255,255,0.15)', width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#fff', transition: 'all 0.2s' }} 
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.3)'} 
                onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.15)'}
              >
                <X size={20} />
              </button>
            </div>

            {/* Barra de Busca e Filtro interno do Modal */}
            <div style={{ padding: '16px 24px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '200px', position: 'relative' }}>
                <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input 
                  type="text"
                  className="form-input" 
                  style={{ paddingLeft: '36px', width: '100%', height: '38px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', background: '#fff' }} 
                  placeholder="Buscar por nome do aluno, matrícula ou turma..." 
                  value={searchIntegralModal}
                  onChange={e => setSearchIntegralModal(e.target.value)}
                />
              </div>

              {/* Seletor de Ordenação */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>Ordenar:</span>
                <select
                  value={sortIntegralField}
                  onChange={e => setSortIntegralField(e.target.value as 'nome' | 'turma')}
                  style={{ 
                    height: '38px', 
                    padding: '0 10px', 
                    borderRadius: '8px', 
                    border: '1px solid #cbd5e1', 
                    fontSize: '13px', 
                    background: '#fff', 
                    color: '#0f172a',
                    fontWeight: 600,
                    cursor: 'pointer' 
                  }}
                >
                  <option value="nome">Nome</option>
                  <option value="turma">Turma</option>
                </select>

                <button
                  type="button"
                  onClick={() => setSortIntegralOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                  title={`Ordem: ${sortIntegralOrder === 'asc' ? 'Crescente' : 'Decrescente'}`}
                  style={{
                    height: '38px',
                    padding: '0 10px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#fff',
                    color: '#6d28d9',
                    fontSize: '12px',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease'
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = '#f3e8ff'}
                  onMouseLeave={e => e.currentTarget.style.background = '#fff'}
                >
                  <ArrowUpDown size={14} />
                  <span>{sortIntegralOrder === 'asc' ? 'A-Z' : 'Z-A'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handlePrintIntegralAlunos}
                title="Imprimir ou Salvar em PDF"
                style={{
                  height: '38px',
                  padding: '0 14px',
                  borderRadius: '8px',
                  border: '1px solid #c084fc',
                  background: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)',
                  color: '#fff',
                  fontSize: '12px',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(109, 40, 217, 0.25)',
                  transition: 'all 0.2s ease'
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.transform = 'translateY(-1px)'
                  e.currentTarget.style.boxShadow = '0 4px 12px rgba(109, 40, 217, 0.35)'
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.transform = 'translateY(0)'
                  e.currentTarget.style.boxShadow = '0 2px 8px rgba(109, 40, 217, 0.25)'
                }}
              >
                <Printer size={15} color="#fff" />
                <span>Imprimir / PDF</span>
              </button>

              <div style={{ fontSize: '12px', color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap', marginLeft: 'auto' }}>
                {isResolvingPerms || hideTurmasIntegralKpi
                  ? 'Contagem restrita'
                  : `${filteredIntegralAlunos.length} de ${alunosIntegralList.length} alunos`}
              </div>
            </div>

            {/* Conteúdo da Lista de Alunos */}
            <div style={{ padding: '24px', overflowY: 'auto', flex: 1 }}>
              {loadingIntegralAlunos ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#64748b', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
                  <div style={{ width: '24px', height: '24px', border: '3px solid #8b5cf6', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                  <span>Carregando alunos do Integral / Intermediário...</span>
                </div>
              ) : filteredIntegralAlunos.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b' }}>
                  <Users size={36} style={{ margin: '0 auto 12px auto', opacity: 0.4, color: '#8b5cf6' }} />
                  <p style={{ margin: 0, fontWeight: 600, fontSize: '15px' }}>Nenhum aluno encontrado</p>
                  <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#94a3b8' }}>
                    {searchIntegralModal ? 'Nenhum resultado corresponde à sua busca.' : 'Não há alunos cadastrados no Integral / Intermediário.'}
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {filteredIntegralAlunos.map((aluno: any) => {
                    const turmaDisplay = aluno.turma_nome || turmas.find((t: any) => String(t.id) === String(aluno.turma))?.nome || aluno.turma || 'Sem Turma';
                    return (
                      <div 
                        key={aluno.id} 
                        style={{ 
                          display: 'flex', 
                          justifyContent: 'space-between', 
                          alignItems: 'center', 
                          padding: '8px 14px', 
                          border: '1px solid #e2e8f0', 
                          borderRadius: '10px', 
                          background: '#ffffff', 
                          transition: 'all 0.2s ease',
                          boxShadow: '0 1px 2px rgba(0,0,0,0.02)'
                        }} 
                        onMouseEnter={e => {
                          e.currentTarget.style.background = '#faf5ff';
                          e.currentTarget.style.borderColor = '#d8b4fe';
                        }} 
                        onMouseLeave={e => {
                          e.currentTarget.style.background = '#ffffff';
                          e.currentTarget.style.borderColor = '#e2e8f0';
                        }}
                      >
                        {/* Aluno (Foto + Nome + Matrícula) */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1.5 }}>
                          <div style={{ 
                            width: '38px', 
                            height: '38px', 
                            borderRadius: '50%', 
                            background: aluno.foto ? `url(${aluno.foto}) center/cover` : 'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)', 
                            display: 'flex', 
                            alignItems: 'center', 
                            justifyContent: 'center', 
                            color: '#fff', 
                            fontWeight: 700, 
                            fontSize: '14px',
                            flexShrink: 0
                          }}>
                            {!aluno.foto && (aluno.nome ? aluno.nome.charAt(0).toUpperCase() : 'A')}
                          </div>
                          <div>
                            <p 
                              onClick={() => {
                                if (sortIntegralField === 'nome') {
                                  setSortIntegralOrder(prev => prev === 'asc' ? 'desc' : 'asc')
                                } else {
                                  setSortIntegralField('nome')
                                  setSortIntegralOrder('asc')
                                }
                              }}
                              title="Clique para ordenar por Nome"
                              style={{ 
                                fontSize: '13px', 
                                fontWeight: 700, 
                                color: sortIntegralField === 'nome' ? '#6d28d9' : '#0f172a', 
                                margin: 0,
                                cursor: 'pointer'
                              }}
                            >
                              {aluno.nome}
                            </p>
                            <p style={{ fontSize: '11px', color: '#64748b', margin: '1px 0 0 0' }}>
                              Matrícula: <span style={{ fontWeight: 600, color: '#475569' }}>{aluno.matricula || aluno.id}</span>
                            </p>
                          </div>
                        </div>

                        {/* Turma do Aluno */}
                        <div style={{ flex: 1.2, padding: '0 10px' }}>
                          <span style={{ fontSize: '10px', color: '#64748b', display: 'block', marginBottom: '1px', fontWeight: 600 }}>Turma / Série</span>
                          <span 
                            onClick={() => {
                              if (sortIntegralField === 'turma') {
                                setSortIntegralOrder(prev => prev === 'asc' ? 'desc' : 'asc')
                              } else {
                                setSortIntegralField('turma')
                                setSortIntegralOrder('asc')
                              }
                            }}
                            title="Clique para ordenar por Turma"
                            style={{ 
                              fontSize: '11px', 
                              fontWeight: 700, 
                              color: sortIntegralField === 'turma' ? '#1d4ed8' : '#1e40af', 
                              background: sortIntegralField === 'turma' ? '#dbeafe' : '#eff6ff', 
                              padding: '2px 8px', 
                              borderRadius: '5px', 
                              border: sortIntegralField === 'turma' ? '1px solid #93c5fd' : '1px solid #bfdbfe',
                              display: 'inline-block',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease' 
                            }}
                          >
                            {turmaDisplay}
                          </span>
                        </div>

                        {/* Badge Modalidade */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ 
                            padding: '2px 8px', 
                            background: '#f3e8ff', 
                            color: '#7e22ce', 
                            borderRadius: '16px', 
                            fontSize: '10.5px', 
                            fontWeight: 700,
                            border: '1px solid #e9d5ff',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}>
                            <Sparkles size={11} /> Integral / Intermediário
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer com resumo e botões */}
            <div style={{ padding: '16px 24px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '13px', color: '#475569', fontWeight: 600 }}>
                Total de alunos no Integral / Intermediário:{' '}
                <strong style={{ color: '#6d28d9' }}>
                  {isResolvingPerms || hideTurmasIntegralKpi ? '••••' : alunosIntegralList.length}
                </strong>
              </span>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button 
                  onClick={handlePrintIntegralAlunos}
                  style={{ height: '38px', padding: '0 18px', borderRadius: '8px', border: '1px solid #c084fc', background: '#f3e8ff', cursor: 'pointer', fontSize: '13px', fontWeight: 700, color: '#6d28d9', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Printer size={15} /> Imprimir / PDF
                </button>
                <button 
                  onClick={() => setIsIntegralModalOpen(false)}
                  style={{ height: '38px', padding: '0 24px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontSize: '13px', fontWeight: 700, color: '#334155', boxShadow: '0 1px 2px rgba(0,0,0,0.05)' }}
                >
                  Fechar
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      <ImportarTurmasModal 
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['turmas-paginadas'] })
          invalidateCache('turmas')
          invalidateCache('agenda/grupos')
        }}
      />

      {/* Modal Ultra Moderno de Confirmação de Exclusão */}
      {turmaToDelete && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.75)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          animation: 'fadeIn 0.2s ease-out'
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '24px',
            maxWidth: '460px',
            width: '100%',
            padding: '32px',
            boxShadow: '0 25px 60px -15px rgba(239, 68, 68, 0.25), 0 10px 30px rgba(0, 0, 0, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.2)',
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            overflow: 'hidden'
          }}>
            {/* Ambient Background Glow */}
            <div style={{
              position: 'absolute',
              top: '-60px',
              left: '50%',
              transform: 'translateX(-50%)',
              width: '180px',
              height: '180px',
              background: 'radial-gradient(circle, rgba(239, 68, 68, 0.15) 0%, rgba(255,255,255,0) 70%)',
              pointerEvents: 'none',
              borderRadius: '50%'
            }} />

            {/* Ícone com gradiente e borda brilhante */}
            <div style={{
              width: '72px',
              height: '72px',
              borderRadius: '24px',
              background: 'linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)',
              border: '2px solid rgba(239, 68, 68, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#dc2626',
              marginBottom: '20px',
              boxShadow: '0 12px 24px -6px rgba(239, 68, 68, 0.25)'
            }}>
              <AlertTriangle size={36} />
            </div>

            {/* Título & Descrição */}
            <h3 style={{
              fontFamily: 'Outfit, sans-serif',
              fontWeight: 800,
              fontSize: '22px',
              color: '#0f172a',
              margin: '0 0 8px 0',
              letterSpacing: '-0.5px'
            }}>
              Excluir Turma Definitivamente?
            </h3>
            
            <p style={{ fontSize: '14px', color: '#64748b', margin: '0 0 20px 0', lineHeight: 1.5 }}>
              Você está prestes a remover permanentemente a turma abaixo. Esta ação não poderá ser desfeita.
            </p>

            {/* Card com Detalhes da Turma */}
            <div style={{
              width: '100%',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '16px',
              padding: '16px',
              marginBottom: '20px',
              textAlign: 'left',
              boxSizing: 'border-box'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  ID #{turmaToDelete.id}
                </span>
                <span style={{
                  padding: '3px 10px',
                  ...getTurnoBadgeStyle(turmaToDelete.turno),
                  borderRadius: '20px',
                  fontSize: '11px',
                  fontWeight: 700
                }}>
                  {turmaToDelete.turno || 'Turno N/A'}
                </span>
              </div>

              <h4 style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', margin: '0 0 6px 0' }}>
                {turmaToDelete.nome}
              </h4>

              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '13px', color: '#475569' }}>
                <span>Série: <strong>{turmaToDelete.serie || 'N/A'}</strong></span>
                <span>•</span>
                <span>Alunos: <strong>{turmaToDelete.matriculados || 0} / {turmaToDelete.capacidade || 30}</strong></span>
              </div>
            </div>

            {/* Alerta de erro se houver */}
            {deleteError && (
              <div style={{
                width: '100%',
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#991b1b',
                padding: '12px 14px',
                borderRadius: '12px',
                fontSize: '13px',
                marginBottom: '20px',
                textAlign: 'left',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                boxSizing: 'border-box'
              }}>
                <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>{deleteError}</span>
              </div>
            )}

            {/* Botões de Ação */}
            <div style={{ display: 'flex', gap: '12px', width: '100%' }}>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setTurmaToDelete(null)}
                style={{
                  flex: 1,
                  height: '46px',
                  borderRadius: '12px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  fontWeight: 700,
                  fontSize: '14px',
                  cursor: isDeleting ? 'not-allowed' : 'pointer',
                  transition: 'all 0.2s ease',
                  opacity: isDeleting ? 0.6 : 1
                }}
                onMouseEnter={e => { if (!isDeleting) e.currentTarget.style.background = '#f1f5f9' }}
                onMouseLeave={e => { if (!isDeleting) e.currentTarget.style.background = '#ffffff' }}
              >
                Cancelar
              </button>

              <button
                type="button"
                disabled={isDeleting}
                onClick={handleExecuteDelete}
                style={{
                  flex: 1,
                  height: '46px',
                  borderRadius: '12px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '14px',
                  cursor: isDeleting ? 'not-allowed' : 'pointer',
                  boxShadow: '0 4px 14px rgba(239, 68, 68, 0.35)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  transition: 'all 0.2s ease',
                  opacity: isDeleting ? 0.8 : 1
                }}
                onMouseEnter={e => { if (!isDeleting) e.currentTarget.style.transform = 'translateY(-1px)' }}
                onMouseLeave={e => { if (!isDeleting) e.currentTarget.style.transform = 'translateY(0)' }}
              >
                {isDeleting ? (
                  <>
                    <div style={{ width: '16px', height: '16px', border: '2px solid #ffffff', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                    Excluindo...
                  </>
                ) : (
                  <>
                    <Trash2 size={18} />
                    Sim, Excluir
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

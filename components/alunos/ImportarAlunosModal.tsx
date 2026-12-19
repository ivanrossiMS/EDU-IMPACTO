'use client'

import { useState, useEffect, useMemo } from 'react'
import {
  X, Upload, Check, AlertTriangle, ArrowRight, ArrowLeft,
  FileSpreadsheet, Loader2, Users, Camera, FileArchive, Trash2,
  Image as ImageIcon, Shield, History, RotateCcw, Download,
  CheckCircle2, AlertCircle, Edit2, Plus, Sparkles, Filter, ChevronDown
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

import { SYSTEM_FIELDS } from '@/lib/importacao/systemFields'
import { autoMapHeaders } from '@/lib/importacao/autoMapper'
import { downloadAllInOneTemplate } from '@/lib/importacao/templateGenerator'
import { validateRows, validateSingleRowData, KnownTurmaRef } from '@/lib/importacao/validator'
import { formatParentescoLabel, normalizeParentesco, parsePortugueseBoolean } from '@/lib/importacao/normalizers'
import { RowValidationResult, ValidationIssue } from '@/lib/importacao/types'

const PARENTESCO_OPTIONS = [
  { value: 'pai', label: 'Pai' },
  { value: 'mae', label: 'Mãe' },
  { value: 'responsavel_legal', label: 'Responsável Legal' },
  { value: 'padrasto', label: 'Padrasto' },
  { value: 'madrasta', label: 'Madrasta' },
  { value: 'avo', label: 'Avô / Avó' },
  { value: 'tio', label: 'Tio / Tia' },
  { value: 'irmao', label: 'Irmão / Irmã' },
  { value: 'outro', label: 'Outro' },
]

function looksLikeHeaderlessDataRow(row: any[]): boolean {
  if (!Array.isArray(row) || row.length === 0) return false
  const cells = row.map(c => String(c ?? '').trim()).filter(Boolean)
  if (cells.length === 0) return false
  const { mappedCount } = autoMapHeaders(cells)
  if (mappedCount > 0) return false
  return cells.some(c => /^\d{2,}$/.test(c) || /^(sim|nao|não)$/i.test(c) || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(c))
}

interface ImportarAlunosModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
}

interface PhotoItem {
  id: string
  name: string
  base64: string
  size: number
  status: 'pending' | 'success' | 'error'
  error?: string
}

export default function ImportarAlunosModal({ isOpen, onClose, onSuccess }: ImportarAlunosModalProps) {
  // Passos: 1: Upload & Mapeamento | 2: Data Studio & Validação | 3: Progresso & Relatório | 4: Fotos | 5: Histórico de Lotes
  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4 | 5>(1)

  // Arquivo e Dados Brutos
  const [file, setFile] = useState<File | null>(null)
  const [rawData, setRawData] = useState<any[][]>([])
  const [headers, setHeaders] = useState<string[]>([])
  const [hasHeaders, setHasHeaders] = useState(true)
  const [autoDetectedNoHeaders, setAutoDetectedNoHeaders] = useState(false)

  // Mapeamento
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [savedProfiles, setSavedProfiles] = useState<Record<string, Record<string, string>>>({})
  const [profileNameInput, setProfileNameInput] = useState('')
  const [showProfileModal, setShowProfileModal] = useState(false)

  // Dados Validados no Data Studio
  const [validationResults, setValidationResults] = useState<RowValidationResult[]>([])
  const [statusFilter, setStatusFilter] = useState<'all' | 'ready' | 'warning' | 'error'>('all')
  const [editingCell, setEditingCell] = useState<{ rowIndex: number; field: string } | null>(null)
  const [editValue, setEditValue] = useState('')

  // Turmas do Sistema e Conciliação
  const [knownTurmas, setKnownTurmas] = useState<KnownTurmaRef[]>([])
  const [unmatchedTurmas, setUnmatchedTurmas] = useState<string[]>([])
  const [turmaOverrides, setTurmaOverrides] = useState<Record<string, string>>({}) // planilhaTurma -> sistemaTurmaId
  const [creatingTurmaName, setCreatingTurmaName] = useState<string | null>(null)

  // Configurações da Importação
  const [tipoTurmaConfig, setTipoTurmaConfig] = useState<'acrescentar' | 'substituir'>('acrescentar')
  const [tipoResponsavelConfig, setTipoResponsavelConfig] = useState<'acrescentar' | 'substituir'>('acrescentar')
  const [inativarAusentes, setInativarAusentes] = useState(false)

  // Definição em lote do Responsável no Data Studio (Genérico -> Parentesco / Financeiro / Pedagógico)
  const [bulkParentesco, setBulkParentesco] = useState<string>('')
  const [bulkFinanceiro, setBulkFinanceiro] = useState<'sheet' | 'sim' | 'nao'>('sheet')
  const [bulkPedagogico, setBulkPedagogico] = useState<'sheet' | 'sim' | 'nao'>('sheet')
  const [bulkRetirar, setBulkRetirar] = useState<'sheet' | 'sim' | 'nao'>('sheet')

  // Execução e Progresso
  const [loading, setLoading] = useState(false)
  const [importProgress, setImportProgress] = useState<{ current: number; total: number } | null>(null)
  const [importSummary, setImportSummary] = useState<{
    batchId: string
    inseridos: number
    atualizados: number
    erros: number
    saudacoesEnviadas: number
    total: number
    erroDetails: Array<{ linha: number; alunoNome?: string; msg: string; rawRow?: any }>
  } | null>(null)

  // Rollback e Histórico
  const [batchesList, setBatchesList] = useState<any[]>([])
  const [revertingBatchId, setRevertingBatchId] = useState<string | null>(null)

  // Fotos
  const [photos, setPhotos] = useState<PhotoItem[]>([])
  const [photoLoading, setPhotoLoading] = useState(false)

  // 1. Carregar turmas do sistema e perfis salvos ao abrir
  useEffect(() => {
    if (!isOpen) return

    fetch('/api/turmas?all=true')
      .then(res => res.json())
      .then(json => {
        if (json.data && Array.isArray(json.data)) {
          setKnownTurmas(json.data.map((t: any) => ({
            id: String(t.id),
            nome: t.nome,
            codigo: t.codigo ? String(t.codigo) : undefined,
            serie: t.serie,
            turno: t.turno,
            ano: t.ano
          })))
        }
      })
      .catch(err => console.error('Erro ao buscar turmas:', err))

    try {
      const stored = localStorage.getItem('impacto_import_profiles')
      if (stored) setSavedProfiles(JSON.parse(stored))
    } catch {}
  }, [isOpen])

  // Carregar histórico de lotes
  const fetchBatches = async () => {
    try {
      const res = await fetch('/api/importacao/rollback')
      const json = await res.json()
      if (json.batches) setBatchesList(json.batches)
    } catch (e) {
      console.error('Erro ao buscar lotes:', e)
    }
  }

  // 2. Manipular Upload de Arquivo Excel / CSV
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploadedFile = e.target.files?.[0]
    if (!uploadedFile) return
    setFile(uploadedFile)
    setValidationResults([])
    setUnmatchedTurmas([])
    setTurmaOverrides({})
    setImportSummary(null)
    setStatusFilter('all')
    setEditingCell(null)
    setBulkParentesco('')
    setBulkFinanceiro('sheet')
    setBulkPedagogico('sheet')
    setBulkRetirar('sheet')

    const reader = new FileReader()
    reader.onload = async (evt) => {
      try {
        const XLSX = await import('xlsx')
        const buf = evt.target?.result
        const wb = XLSX.read(buf, { type: 'array' })
        const ws = wb.Sheets[wb.SheetNames[0]]
        const data = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }) as any[][]

        if (!data || data.length === 0) {
          alert('A planilha selecionada está vazia!')
          return
        }

        const detectedNoHeaders = looksLikeHeaderlessDataRow(data[0])
        const effectiveHasHeaders = !detectedNoHeaders
        setHasHeaders(effectiveHasHeaders)
        setAutoDetectedNoHeaders(detectedNoHeaders)
        setRawData(data)
        processHeadersAndAutoMap(data, effectiveHasHeaders)
      } catch (err: any) {
        alert('Erro ao processar planilha: ' + err.message)
      }
    }
    reader.readAsArrayBuffer(uploadedFile)
  }

  const processHeadersAndAutoMap = (data: any[][], useHeaders: boolean) => {
    if (!data || data.length === 0) return
    const maxCols = Math.max(...data.map(r => (Array.isArray(r) ? r.length : 0)), 0)
    const rawHeaders = useHeaders
      ? Array.from({ length: maxCols }, (_, i) => String(data[0]?.[i] ?? '').trim() || `Coluna ${i + 1}`)
      : Array.from({ length: maxCols }, (_, i) => `Coluna ${i + 1}`)

    // Desambiguar cabeçalhos duplicados para evitar colisão no mapa
    const seenCounts = new Map<string, number>()
    const detHeaders = rawHeaders.map(h => {
      const count = (seenCounts.get(h) || 0) + 1
      seenCounts.set(h, count)
      return count === 1 ? h : `${h} (${count})`
    })

    setHeaders(detHeaders)
    const { mapping: autoMapped } = autoMapHeaders(detHeaders)
    setMapping(autoMapped)
  }

  const toggleHasHeaders = (val: boolean) => {
    setHasHeaders(val)
    setAutoDetectedNoHeaders(false)
    if (rawData.length > 0) {
      processHeadersAndAutoMap(rawData, val)
    }
  }

  // Salvar Perfil de Mapeamento
  const handleSaveProfile = () => {
    if (!profileNameInput.trim()) return
    const updated = { ...savedProfiles, [profileNameInput.trim()]: mapping }
    setSavedProfiles(updated)
    localStorage.setItem('impacto_import_profiles', JSON.stringify(updated))
    setProfileNameInput('')
    setShowProfileModal(false)
  }

  const handleLoadProfile = (name: string) => {
    if (savedProfiles[name]) {
      const normalizedProfile: Record<string, string> = {}
      for (const [col, target] of Object.entries(savedProfiles[name])) {
        if (!target) continue
        if (target.startsWith('resp1_')) {
          normalizedProfile[col] = target.replace('resp1_', 'resp_')
        } else {
          normalizedProfile[col] = target
        }
      }
      setMapping(normalizedProfile)
    }
  }

  // 3. Avançar para o Data Studio e disparar pré-validação
  const handleProceedToDataStudio = () => {
    if (!file || rawData.length === 0) return

    // Validar se mapeou ao menos o nome do aluno
    const mappedValues = Object.values(mapping)
    if (!mappedValues.includes('aluno_nome')) {
      alert('A coluna correspondente ao "Nome Completo do Aluno" é obrigatória e deve ser mapeada!')
      return
    }

    const dataRows = hasHeaders ? rawData.slice(1) : rawData
    const validation = validateRows(dataRows, headers, mapping, knownTurmas, hasHeaders)
    setValidationResults(validation.results)
    setUnmatchedTurmas(validation.unmatchedTurmas)
    setBulkParentesco('')
    setBulkFinanceiro('sheet')
    setBulkPedagogico('sheet')
    setBulkRetirar('sheet')
    setActiveStep(2)
  }

  const updateRowFieldDirect = (rowIndex: number, field: string, value: any) => {
    setValidationResults(prev => {
      const updated = [...prev]
      const targetIdx = updated.findIndex(r => r.rowIndex === rowIndex)
      if (targetIdx !== -1) {
        const current = updated[targetIdx]
        const nextData = { ...current.data, [field]: value }
        const { result: revalidated } = validateSingleRowData(
          current.rowIndex,
          nextData,
          current.originalRow,
          knownTurmas
        )
        updated[targetIdx] = revalidated
      }
      return updated
    })
  }

  const getOriginalSheetFieldValue = (originalRow: any[], field: string) => {
    const mappedHeader = Object.keys(mapping).find(k => mapping[k] === field)
    if (!mappedHeader) return undefined
    const colIdx = headers.indexOf(mappedHeader)
    if (colIdx === -1) return undefined
    const rawVal = originalRow?.[colIdx]
    if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') return undefined
    if (field === 'resp_parentesco') return normalizeParentesco(rawVal, '')
    const parsedBool = parsePortugueseBoolean(rawVal)
    return parsedBool !== undefined ? parsedBool : rawVal
  }

  const applyBulkRespSetting = (field: 'resp_parentesco' | 'resp_financeiro' | 'resp_pedagogico' | 'resp_retirar', value: any) => {
    setValidationResults(prev =>
      prev.map(row => {
        if (!row.data.resp_nome && !row.data.resp_codigo) return row
        const nextData = { ...row.data }
        if (value === undefined) {
          const orig = getOriginalSheetFieldValue(row.originalRow, field)
          if (orig === undefined) {
            delete nextData[field]
          } else {
            nextData[field] = orig
          }
        } else {
          nextData[field] = value
        }
        return { ...row, data: nextData }
      })
    )
  }

  // Edição Direta na Grade (Inline Editing)
  const handleStartCellEdit = (rowIndex: number, field: string, currentValue: any) => {
    setEditingCell({ rowIndex, field })
    setEditValue(currentValue !== undefined && currentValue !== null ? String(currentValue) : '')
  }

  const handleSaveCellEdit = () => {
    if (!editingCell) return
    const { rowIndex, field } = editingCell

    setValidationResults(prev => {
      const updated = [...prev]
      const targetIdx = updated.findIndex(r => r.rowIndex === rowIndex)
      if (targetIdx !== -1) {
        const current = updated[targetIdx]
        const nextData = { ...current.data, [field]: editValue }
        const { result: revalidated } = validateSingleRowData(
          current.rowIndex,
          nextData,
          current.originalRow,
          knownTurmas
        )
        updated[targetIdx] = revalidated
      }
      return updated
    })

    setEditingCell(null)
    setEditValue('')
  }

  const applyTurmaReconciliation = (tName: string, turmaId: string) => {
    setTurmaOverrides(prev => {
      const next = { ...prev }
      if (turmaId) next[tName] = turmaId
      else delete next[tName]
      return next
    })
    setValidationResults(prev =>
      prev.map(row => {
        if (String(row.data.aluno_turma || '').trim() !== tName) return row
        const nextIssues = turmaId
          ? row.issues.filter(i => i.field !== 'aluno_turma')
          : row.issues
        const hasErr = nextIssues.some(i => i.type === 'error')
        const hasWarn = nextIssues.some(i => i.type === 'warning')
        return {
          ...row,
          issues: nextIssues,
          status: hasErr ? 'error' : hasWarn ? 'warning' : 'ready'
        }
      })
    )
  }

  // Criar Turma Rápida durante a Conciliação
  const handleCreateTurma = async (turmaNome: string) => {
    setCreatingTurmaName(turmaNome)
    try {
      const res = await fetch('/api/turmas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: turmaNome, capacidade: 35, ano: new Date().getFullYear() })
      })
      const json = await res.json()
      if (res.ok && json.data) {
        setKnownTurmas(prev => [...prev, { id: String(json.data.id), nome: json.data.nome }])
        applyTurmaReconciliation(turmaNome, String(json.data.id))
        setUnmatchedTurmas(prev => prev.filter(t => t !== turmaNome))
      } else {
        alert(json.error || 'Erro ao criar turma')
      }
    } catch (e: any) {
      alert('Erro ao criar turma: ' + e.message)
    }
    setCreatingTurmaName(null)
  }

  // 4. Executar Importação em Lote
  const handleExecuteImport = async () => {
    // Filtrar linhas com status diferente de erro impeditivo
    const rowsToImport = validationResults.filter(r => r.status !== 'error')
    if (rowsToImport.length === 0) {
      alert('Não há registros válidos para importar! Corrija os erros na grade antes de prosseguir.')
      return
    }

    setLoading(true)
    setActiveStep(3)
    setImportProgress({ current: 0, total: rowsToImport.length })

    const batchId = `LOTE-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`
    const chunkSize = 25
    let totalInseridos = 0
    let totalAtualizados = 0
    let totalErros = 0
    let totalSaudacoes = 0
    let allErroDetails: any[] = []
    let accumulatedIds: string[] = []
    let currentTracker: any = {
      alunoIdsCriados: [],
      alunoIdsAtualizados: [],
      respIdsCriados: [],
      vinculoIdsCriados: [],
      alunosInativados: [],
      saudacaoIdsCriados: [],
      substituirClearedAlunoIds: [],
      previousSnapshots: {},
      previousRespSnapshots: {},
      previousLinkSnapshots: {}
    }

    try {
      for (let i = 0; i < rowsToImport.length; i += chunkSize) {
        const chunk = rowsToImport.slice(i, i + chunkSize)
        const isLastChunk = i + chunkSize >= rowsToImport.length

        setImportProgress({
          current: Math.min(i + chunkSize, rowsToImport.length),
          total: rowsToImport.length
        })

        // Preparar chunk estruturado preservando edições inline, overrides de turma e número real da linha
        const structuredChunkRows = chunk.map(c => {
          const effectiveData = { ...c.data }
          const rawTurma = String(c.data.aluno_turma || '').trim()
          if (rawTurma && turmaOverrides[rawTurma]) {
            effectiveData.aluno_turma_id = turmaOverrides[rawTurma]
          }
          return {
            rowIndex: c.rowIndex,
            data: effectiveData,
            rawRow: c.originalRow
          }
        })

        const res = await fetch('/api/importacao/alunos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rows: structuredChunkRows,
            mapping,
            headers: hasHeaders ? headers : null,
            hasHeaders,
            tipoTurmaConfig,
            tipoResponsavelConfig,
            inativarAusentes: isLastChunk ? inativarAusentes : false,
            accumulatedIds,
            batchId,
            isLastChunk,
            batchTracker: currentTracker
          })
        })

        const result = await res.json()
        if (res.ok) {
          totalInseridos += result.inseridos || 0
          totalAtualizados += result.atualizados || 0
          totalErros += result.erros || 0
          totalSaudacoes += result.saudacoesEnviadas || 0
          if (result.erroDetails && result.erroDetails.length > 0) {
            allErroDetails = [...allErroDetails, ...result.erroDetails]
          }
          if (result.processedIds) accumulatedIds = result.processedIds
          if (result.batchTracker) currentTracker = result.batchTracker
        } else {
          totalErros += chunk.length
          allErroDetails.push({ linha: i + 1, msg: result.error || 'Erro no servidor' })
        }
      }

      setImportSummary({
        batchId,
        total: rowsToImport.length,
        inseridos: totalInseridos,
        atualizados: totalAtualizados,
        erros: totalErros,
        saudacoesEnviadas: totalSaudacoes,
        erroDetails: allErroDetails
      })

      onSuccess()
    } catch (e: any) {
      allErroDetails.push({ linha: 0, msg: e.message })
      setImportSummary({
        batchId,
        total: rowsToImport.length,
        inseridos: totalInseridos,
        atualizados: totalAtualizados,
        erros: totalErros + 1,
        saudacoesEnviadas: totalSaudacoes,
        erroDetails: allErroDetails
      })
    } finally {
      setLoading(false)
      setImportProgress(null)
    }
  }

  // Baixar Planilha com Apenas os Alunos Rejeitados
  const handleDownloadRejeitados = async () => {
    if (!importSummary || importSummary.erroDetails.length === 0) return
    const XLSX = await import('xlsx')

    const exportRows = importSummary.erroDetails.map(err => {
      const originalRow = err.rawRow ? err.rawRow : []
      return [
        err.linha,
        err.msg,
        err.alunoNome || '',
        ...originalRow
      ]
    })

    const exportHeaders = ['LINHA ORIGINAL', 'MOTIVO DO ERRO', 'ALUNO', ...headers]
    const ws = XLSX.utils.aoa_to_sheet([exportHeaders, ...exportRows])
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Alunos com Erro')
    XLSX.writeFile(wb, `alunos_rejeitados_${importSummary.batchId}.xlsx`)
  }

  // Desfazer Importação (Rollback)
  const handleRollback = async (batchId: string) => {
    if (!confirm(`Tem certeza que deseja DESFAZER toda a importação do lote ${batchId}? Alunos novos cadastrados por este lote serão removidos e alunos inativados serão restaurados.`)) {
      return
    }

    setRevertingBatchId(batchId)
    try {
      const res = await fetch('/api/importacao/rollback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batchId })
      })
      const json = await res.json()
      if (res.ok) {
        alert(`Sucesso! ${json.details?.alunosRemovidos || 0} alunos removidos, ${json.details?.alunosReativados || 0} alunos reativados.`)
        onSuccess()
        fetchBatches()
        if (importSummary?.batchId === batchId) {
          setImportSummary(null)
          setActiveStep(1)
        }
      } else {
        alert(json.error || 'Erro ao reverter importação')
      }
    } catch (e: any) {
      alert('Erro ao reverter: ' + e.message)
    } finally {
      setRevertingBatchId(null)
    }
  }

  // Upload e Importação de Fotos
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return
    setPhotoLoading(true)
    const newPhotos: PhotoItem[] = []

    for (let i = 0; i < files.length; i++) {
      const f = files[i]
      if (f.type === 'application/zip' || f.name.endsWith('.zip')) {
        const JSZip = (await import('jszip')).default
        const zip = await JSZip.loadAsync(f)
        const entries = Object.keys(zip.files).filter(name => !zip.files[name].dir && /\.(png|jpe?g|webp)$/i.test(name))
        for (const name of entries) {
          const blob = await zip.files[name].async('blob')
          const base64 = await blobToBase64(blob)
          const id = name.split('/').pop()?.split('.')[0] || ''
          newPhotos.push({ id, name, base64, size: blob.size, status: 'pending' })
        }
      } else if (f.type.startsWith('image/')) {
        const base64 = await blobToBase64(f)
        const id = f.name.split('.')[0]
        newPhotos.push({ id, name: f.name, base64, size: f.size, status: 'pending' })
      }
    }
    setPhotos(prev => [...prev, ...newPhotos])
    setPhotoLoading(false)
  }

  const blobToBase64 = (blob: Blob): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(reader.result as string)
      reader.readAsDataURL(blob)
    })
  }

  const handleImportPhotos = async () => {
    if (photos.length === 0) return
    setLoading(true)
    try {
      const res = await fetch('/api/importacao/fotos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photos: photos.map(p => ({ id: p.id, base64: p.base64 })) })
      })
      const result = await res.json()
      if (res.ok) {
        alert(`Fotos importadas com sucesso! ${result.atualizados || photos.length} fotos vinculadas aos alunos.`)
        onSuccess()
        onClose()
      } else {
        alert(result.error || 'Erro ao importar fotos')
      }
    } catch (e: any) {
      alert('Erro: ' + e.message)
    }
    setLoading(false)
  }

  // Filtragem dos Resultados da Grade
  const filteredRows = useMemo(() => {
    if (statusFilter === 'all') return validationResults
    return validationResults.filter(r => r.status === statusFilter)
  }, [validationResults, statusFilter])

  const totalReady = validationResults.filter(r => r.status === 'ready').length
  const totalWarning = validationResults.filter(r => r.status === 'warning').length
  const totalError = validationResults.filter(r => r.status === 'error').length

  if (!isOpen) return null

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.75)',
        backdropFilter: 'blur(10px)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20
      }}
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0, y: 15 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        style={{
          background: 'hsl(var(--bg-elevated))',
          border: '1px solid hsl(var(--border-subtle))',
          borderRadius: 24,
          width: '100%',
          maxWidth: 1100,
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 25px 80px rgba(0,0,0,0.6)'
        }}
      >
        {/* Header Superior */}
        <div style={{
          padding: '20px 28px',
          background: 'linear-gradient(135deg, #2563eb 0%, #1e40af 100%)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              background: 'rgba(255, 255, 255, 0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff'
            }}>
              <FileSpreadsheet size={24} />
            </div>
            <div>
              <h2 style={{ fontSize: 20, fontWeight: 900, color: '#fff', margin: 0, fontFamily: 'Outfit, sans-serif' }}>
                Central de Importação Inteligente
              </h2>
              <p style={{ fontSize: 13, color: 'rgba(255, 255, 255, 0.85)', margin: '2px 0 0 0' }}>
                Importe alunos, turmas e responsáveis em planilha única com auto-validação
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              onClick={() => {
                fetchBatches()
                setActiveStep(5)
              }}
              style={{
                background: 'rgba(255, 255, 255, 0.15)',
                border: 'none',
                color: '#fff',
                padding: '8px 14px',
                borderRadius: 12,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                transition: 'all 0.2s'
              }}
            >
              <History size={16} /> Histórico / Desfazer
            </button>
            <button
              onClick={onClose}
              style={{
                width: 36,
                height: 36,
                borderRadius: '50%',
                border: 'none',
                background: 'rgba(255, 255, 255, 0.2)',
                cursor: 'pointer',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Stepper Moderno */}
        <div style={{
          display: 'flex',
          background: 'hsl(var(--bg-base))',
          borderBottom: '1px solid hsl(var(--border-subtle))',
          padding: '12px 28px',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          {[
            { num: 1, label: '1. Upload & Mapeamento', icon: Upload },
            { num: 2, label: '2. Data Studio & Validação', icon: Sparkles },
            { num: 3, label: '3. Execução & Conclusão', icon: CheckCircle2 },
            { num: 4, label: '📷 Fotos dos Alunos', icon: Camera }
          ].map(s => {
            const isActive = activeStep === s.num
            const isDone = activeStep > s.num && activeStep !== 5
            return (
              <div
                key={s.num}
                onClick={() => {
                  if (s.num === 1 || (s.num === 2 && file) || (s.num === 4)) {
                    setActiveStep(s.num as any)
                  }
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: s.num <= 2 || s.num === 4 ? 'pointer' : 'default',
                  opacity: isActive || isDone ? 1 : 0.45
                }}
              >
                <div style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  background: isDone ? '#10b981' : isActive ? '#2563eb' : 'hsl(var(--bg-elevated))',
                  color: isDone || isActive ? '#fff' : 'hsl(var(--text-muted))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  fontWeight: 800
                }}>
                  {isDone ? <Check size={14} /> : s.num}
                </div>
                <span style={{
                  fontSize: 13,
                  fontWeight: isActive ? 800 : 600,
                  color: isActive ? '#2563eb' : 'hsl(var(--text-primary))'
                }}>
                  {s.label}
                </span>
              </div>
            )
          })}
        </div>

        {/* Conteúdo Principal do Modal */}
        <div style={{ padding: 28, overflowY: 'auto', flex: 1, background: 'hsl(var(--bg-base))' }}>
          
          {/* ========================================================
              PASSO 1: UPLOAD & MAPEAMENTO INTELIGENTE
             ======================================================== */}
          {activeStep === 1 && (
            <div>
              {!file ? (
                <div style={{
                  textAlign: 'center',
                  padding: '50px 30px',
                  border: '2px dashed #2563eb',
                  borderRadius: 20,
                  background: 'rgba(37, 99, 235, 0.03)'
                }}>
                  <div style={{
                    width: 64,
                    height: 64,
                    borderRadius: '50%',
                    background: 'rgba(37, 99, 235, 0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 16px',
                    color: '#2563eb'
                  }}>
                    <Upload size={32} />
                  </div>
                  <h3 style={{ fontSize: 18, fontWeight: 800, margin: '0 0 6px 0', color: 'hsl(var(--text-primary))' }}>
                    Selecione a Planilha de Alunos e Responsáveis
                  </h3>
                  <p style={{ color: 'hsl(var(--text-muted))', fontSize: 13, maxWidth: 500, margin: '0 auto 24px' }}>
                    O sistema aceita a <b>Planilha Única Oficial</b> (Aluno, Mãe e Pai na mesma linha) ou arquivos exportados de outros ERPs escolares (Totvs, Sophia, Sponte, etc.).
                  </p>

                  <div style={{ display: 'flex', gap: 14, justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' }}>
                    <label className="btn btn-primary" style={{ padding: '12px 28px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                      <Upload size={16} /> Escolher Arquivo (.xlsx, .xls, .csv)
                      <input type="file" accept=".xls,.xlsx,.csv" style={{ display: 'none' }} onChange={handleFileUpload} />
                    </label>

                    <button
                      type="button"
                      onClick={downloadAllInOneTemplate}
                      className="btn btn-secondary"
                      style={{ padding: '12px 24px', display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}
                    >
                      <Download size={16} color="#10b981" /> Baixar Modelo All-in-One
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  {/* Top Bar do Arquivo Carregado */}
                  <div style={{
                    background: 'hsl(var(--bg-elevated))',
                    border: '1px solid hsl(var(--border-subtle))',
                    borderRadius: 16,
                    padding: '16px 20px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 20
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <FileSpreadsheet color="#10b981" size={24} />
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 14 }}>{file.name}</div>
                        <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
                          {rawData.length} linhas carregadas • {headers.length} colunas encontradas
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={hasHeaders}
                          onChange={(e) => toggleHasHeaders(e.target.checked)}
                          style={{ width: 16, height: 16, accentColor: '#2563eb' }}
                        />
                        <span style={{ fontWeight: 600 }}>Primeira linha é cabeçalho</span>
                      </label>
                      <button className="btn btn-ghost btn-sm" onClick={() => setFile(null)}>Trocar arquivo</button>
                    </div>
                  </div>

                  {/* Banner de Mapeamento com Perfis */}
                  <div style={{
                    background: 'rgba(37, 99, 235, 0.04)',
                    border: '1px solid rgba(37, 99, 235, 0.15)',
                    borderRadius: 16,
                    padding: '14px 20px',
                    marginBottom: 20,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 12
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                      <Sparkles size={18} color="#2563eb" />
                      <span>
                        <b>Auto-Mapeamento:</b> O sistema detectou <b>{Object.keys(mapping).length}</b> colunas correspondentes automaticamente.
                        {autoDetectedNoHeaders && (
                          <span style={{ marginLeft: 8, color: '#2563eb', fontWeight: 700 }}>
                            (Linha 1 detectada como dados — cabeçalho desmarcado automaticamente)
                          </span>
                        )}
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: 8 }}>
                      {Object.keys(savedProfiles).length > 0 && (
                        <select
                          className="form-input"
                          style={{ fontSize: 12, padding: '4px 10px' }}
                          onChange={(e) => handleLoadProfile(e.target.value)}
                          defaultValue=""
                        >
                          <option value="" disabled>Carregar Perfil Salvo...</option>
                          {Object.keys(savedProfiles).map(p => (
                            <option key={p} value={p}>{p}</option>
                          ))}
                        </select>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowProfileModal(true)}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: 12 }}
                      >
                        Salvar Layout Atual
                      </button>
                    </div>
                  </div>

                  {/* Modal de Salvar Perfil */}
                  {showProfileModal && (
                    <div style={{
                      padding: 16,
                      background: 'hsl(var(--bg-elevated))',
                      border: '1px solid hsl(var(--border-subtle))',
                      borderRadius: 14,
                      marginBottom: 20,
                      display: 'flex',
                      gap: 10,
                      alignItems: 'center'
                    }}>
                      <input
                        type="text"
                        placeholder="Nome do Perfil (ex: Exportação Totvs, Padrão 2026)..."
                        value={profileNameInput}
                        onChange={(e) => setProfileNameInput(e.target.value)}
                        className="form-input"
                        style={{ flex: 1, fontSize: 13 }}
                      />
                      <button className="btn btn-primary btn-sm" onClick={handleSaveProfile}>Salvar Perfil</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => setShowProfileModal(false)}>Cancelar</button>
                    </div>
                  )}

                  {/* Grade de Mapeamento de Colunas */}
                  <div style={{
                    maxHeight: 380,
                    overflowY: 'auto',
                    border: '1px solid hsl(var(--border-subtle))',
                    borderRadius: 16,
                    background: 'hsl(var(--bg-elevated))'
                  }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead style={{ position: 'sticky', top: 0, background: 'hsl(var(--bg-elevated))', zIndex: 10 }}>
                        <tr style={{ borderBottom: '1px solid hsl(var(--border-subtle))' }}>
                          <th style={{ padding: '12px 16px', textAlign: 'left', fontWeight: 800 }}>Coluna na sua Planilha</th>
                          <th style={{ padding: '12px 16px', textAlign: 'left', fontWeight: 800 }}>Campo Correspondente no Impacto Edu</th>
                          <th style={{ padding: '12px 16px', textAlign: 'left', fontWeight: 800 }}>Exemplo de Dado (Linha 1)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {headers.map((h, idx) => {
                          const isMapped = !!mapping[h]
                          const sampleVal = rawData[hasHeaders ? 1 : 0]?.[idx]
                          return (
                            <tr key={idx} style={{
                              borderBottom: '1px solid hsl(var(--border-subtle))',
                              background: isMapped ? 'rgba(37, 99, 235, 0.02)' : 'transparent'
                            }}>
                              <td style={{ padding: '10px 16px', fontWeight: isMapped ? 700 : 500 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                  {isMapped ? <CheckCircle2 size={14} color="#10b981" /> : <div style={{ width: 14 }} />}
                                  <span>{h}</span>
                                </div>
                              </td>
                              <td style={{ padding: '8px 16px' }}>
                                <select
                                  value={mapping[h] || ''}
                                  onChange={(e) => {
                                    const nextVal = e.target.value
                                    setMapping(prev => {
                                      const next = { ...prev }
                                      if (nextVal) {
                                        for (const key of Object.keys(next)) {
                                          if (key !== h && next[key] === nextVal) {
                                            delete next[key]
                                          }
                                        }
                                        next[h] = nextVal
                                      } else {
                                        delete next[h]
                                      }
                                      return next
                                    })
                                  }}
                                  className="form-input"
                                  style={{
                                    fontSize: 12,
                                    borderColor: isMapped ? '#2563eb' : 'hsl(var(--border-subtle))',
                                    fontWeight: isMapped ? 700 : 400
                                  }}
                                >
                                  <option value="">Ignorar esta coluna</option>
                                  <optgroup label="🎓 DADOS DO ALUNO">
                                    {SYSTEM_FIELDS.filter(f => f.category === 'aluno').map(f => (
                                      <option key={f.value} value={f.value}>{f.label} {f.required ? '(*)' : ''}</option>
                                    ))}
                                  </optgroup>
                                  <optgroup label="👨‍👩‍👧 RESPONSÁVEL (GENÉRICO - PAI / MÃE / OUTRO)">
                                    {SYSTEM_FIELDS.filter(f => f.category === 'resp').map(f => (
                                      <option key={f.value} value={f.value}>{f.label}</option>
                                    ))}
                                  </optgroup>
                                </select>
                              </td>
                              <td style={{ padding: '10px 16px', color: 'hsl(var(--text-muted))', maxWidth: 250, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {String(sampleVal ?? '')}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      className="btn btn-primary"
                      onClick={handleProceedToDataStudio}
                      style={{ padding: '12px 28px', display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}
                    >
                      Avançar para o Data Studio e Validação <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================
              PASSO 2: DATA STUDIO & PRÉ-VALIDAÇÃO VISUAL
             ======================================================== */}
          {activeStep === 2 && (
            <div>
              {/* Painel de Auditoria Prévia (Status Pills) */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: 14,
                marginBottom: 20
              }}>
                <div
                  onClick={() => setStatusFilter('all')}
                  style={{
                    background: statusFilter === 'all' ? 'rgba(37, 99, 235, 0.1)' : 'hsl(var(--bg-elevated))',
                    border: statusFilter === 'all' ? '2px solid #2563eb' : '1px solid hsl(var(--border-subtle))',
                    borderRadius: 16,
                    padding: 14,
                    cursor: 'pointer',
                    textAlign: 'center'
                  }}
                >
                  <div style={{ fontSize: 24, fontWeight: 900, color: 'hsl(var(--text-primary))' }}>{validationResults.length}</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>TOTAL DE LINHAS</div>
                </div>

                <div
                  onClick={() => setStatusFilter('ready')}
                  style={{
                    background: statusFilter === 'ready' ? 'rgba(16, 185, 129, 0.1)' : 'hsl(var(--bg-elevated))',
                    border: statusFilter === 'ready' ? '2px solid #10b981' : '1px solid hsl(var(--border-subtle))',
                    borderRadius: 16,
                    padding: 14,
                    cursor: 'pointer',
                    textAlign: 'center'
                  }}
                >
                  <div style={{ fontSize: 24, fontWeight: 900, color: '#10b981' }}>{totalReady}</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#10b981' }}>🟢 100% PRONTOS</div>
                </div>

                <div
                  onClick={() => setStatusFilter('warning')}
                  style={{
                    background: statusFilter === 'warning' ? 'rgba(245, 158, 11, 0.1)' : 'hsl(var(--bg-elevated))',
                    border: statusFilter === 'warning' ? '2px solid #f59e0b' : '1px solid hsl(var(--border-subtle))',
                    borderRadius: 16,
                    padding: 14,
                    cursor: 'pointer',
                    textAlign: 'center'
                  }}
                >
                  <div style={{ fontSize: 24, fontWeight: 900, color: '#f59e0b' }}>{totalWarning}</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#f59e0b' }}>🟡 COM AVISOS</div>
                </div>

                <div
                  onClick={() => setStatusFilter('error')}
                  style={{
                    background: statusFilter === 'error' ? 'rgba(239, 68, 68, 0.1)' : 'hsl(var(--bg-elevated))',
                    border: statusFilter === 'error' ? '2px solid #ef4444' : '1px solid hsl(var(--border-subtle))',
                    borderRadius: 16,
                    padding: 14,
                    cursor: 'pointer',
                    textAlign: 'center'
                  }}
                >
                  <div style={{ fontSize: 24, fontWeight: 900, color: '#ef4444' }}>{totalError}</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#ef4444' }}>🔴 ERROS BLOQUEANTES</div>
                </div>
              </div>

              {/* Card de Conciliação Visual de Turmas */}
              {unmatchedTurmas.length > 0 && (
                <div style={{
                  background: 'rgba(245, 158, 11, 0.05)',
                  border: '1px solid rgba(245, 158, 11, 0.3)',
                  borderRadius: 16,
                  padding: '16px 20px',
                  marginBottom: 20
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, color: '#d97706', fontWeight: 800, fontSize: 14 }}>
                    <AlertTriangle size={18} />
                    Conciliação de Turmas ({unmatchedTurmas.length} turmas da planilha não foram encontradas no sistema)
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {unmatchedTurmas.map((tName, i) => (
                      <div key={i} style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        background: 'hsl(var(--bg-elevated))',
                        padding: '10px 14px',
                        borderRadius: 12,
                        border: '1px solid hsl(var(--border-subtle))',
                        flexWrap: 'wrap'
                      }}>
                        <span style={{ fontSize: 13, fontWeight: 700 }}>Turma na planilha: &quot;{tName}&quot;</span>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <select
                            className="form-input"
                            style={{ fontSize: 12, minWidth: 200 }}
                            value={turmaOverrides[tName] || ''}
                            onChange={(e) => applyTurmaReconciliation(tName, e.target.value)}
                          >
                            <option value="">Vincular a uma turma existente...</option>
                            {knownTurmas.map(kt => (
                              <option key={kt.id} value={kt.id}>{kt.nome}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={creatingTurmaName === tName}
                            onClick={() => handleCreateTurma(tName)}
                            className="btn btn-secondary btn-sm"
                            style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}
                          >
                            {creatingTurmaName === tName ? <Loader2 size={12} className="animate-spin" /> : <Plus size={14} />}
                            Criar Turma Agora
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Configurações Adicionais de Vínculo e Inativação */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                gap: 14,
                marginBottom: 20
              }}>
                <div style={{
                  background: 'hsl(var(--bg-elevated))',
                  border: '1px solid hsl(var(--border-subtle))',
                  borderRadius: 16,
                  padding: 14,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between'
                }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800 }}>Histórico de Turmas</div>
                    <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>Como registrar a turma se o aluno já existir?</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => setTipoTurmaConfig('acrescentar')}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 8,
                        fontSize: 11,
                        fontWeight: 700,
                        border: tipoTurmaConfig === 'acrescentar' ? '2px solid #2563eb' : '1px solid hsl(var(--border-subtle))',
                        background: tipoTurmaConfig === 'acrescentar' ? 'rgba(37, 99, 235, 0.1)' : 'transparent',
                        color: tipoTurmaConfig === 'acrescentar' ? '#2563eb' : 'hsl(var(--text-muted))'
                      }}
                    >
                      Acrescentar
                    </button>
                    <button
                      type="button"
                      onClick={() => setTipoTurmaConfig('substituir')}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 8,
                        fontSize: 11,
                        fontWeight: 700,
                        border: tipoTurmaConfig === 'substituir' ? '2px solid #ef4444' : '1px solid hsl(var(--border-subtle))',
                        background: tipoTurmaConfig === 'substituir' ? 'rgba(239, 68, 68, 0.1)' : 'transparent',
                        color: tipoTurmaConfig === 'substituir' ? '#ef4444' : 'hsl(var(--text-muted))'
                      }}
                    >
                      Substituir
                    </button>
                  </div>
                </div>

                <div style={{
                  background: 'hsl(var(--bg-elevated))',
                  border: '1px solid hsl(var(--border-subtle))',
                  borderRadius: 16,
                  padding: 14,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between'
                }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800 }}>Vínculo de Responsáveis</div>
                    <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>Como tratar vínculos se o aluno já existir?</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => setTipoResponsavelConfig('acrescentar')}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 8,
                        fontSize: 11,
                        fontWeight: 700,
                        border: tipoResponsavelConfig === 'acrescentar' ? '2px solid #2563eb' : '1px solid hsl(var(--border-subtle))',
                        background: tipoResponsavelConfig === 'acrescentar' ? 'rgba(37, 99, 235, 0.1)' : 'transparent',
                        color: tipoResponsavelConfig === 'acrescentar' ? '#2563eb' : 'hsl(var(--text-muted))'
                      }}
                    >
                      Acrescentar
                    </button>
                    <button
                      type="button"
                      onClick={() => setTipoResponsavelConfig('substituir')}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 8,
                        fontSize: 11,
                        fontWeight: 700,
                        border: tipoResponsavelConfig === 'substituir' ? '2px solid #ef4444' : '1px solid hsl(var(--border-subtle))',
                        background: tipoResponsavelConfig === 'substituir' ? 'rgba(239, 68, 68, 0.1)' : 'transparent',
                        color: tipoResponsavelConfig === 'substituir' ? '#ef4444' : 'hsl(var(--text-muted))'
                      }}
                    >
                      Substituir
                    </button>
                  </div>
                </div>

                <div style={{
                  background: 'hsl(var(--bg-elevated))',
                  border: '1px solid hsl(var(--border-subtle))',
                  borderRadius: 16,
                  padding: 14,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between'
                }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: inativarAusentes ? '#ef4444' : 'inherit' }}>
                      Inativar Alunos Ausentes
                    </div>
                    <div style={{ fontSize: 11, color: 'hsl(var(--text-muted))' }}>Inativa quem não estiver nesta planilha</div>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                    <div style={{
                      position: 'relative',
                      width: 40,
                      height: 22,
                      background: inativarAusentes ? '#ef4444' : 'hsl(var(--border-subtle))',
                      borderRadius: 11,
                      transition: 'all 0.3s'
                    }}>
                      <div style={{
                        position: 'absolute',
                        top: 2,
                        left: inativarAusentes ? 20 : 2,
                        width: 18,
                        height: 18,
                        background: '#fff',
                        borderRadius: '50%',
                        transition: 'all 0.3s'
                      }} />
                    </div>
                    <input
                      type="checkbox"
                      checked={inativarAusentes}
                      onChange={(e) => setInativarAusentes(e.target.checked)}
                      style={{ display: 'none' }}
                    />
                  </label>
                </div>
              </div>

              {/* Definição em Lote do Responsável (Parentesco / Financeiro / Pedagógico / Retirar) */}
              {validationResults.some(r => r.data.resp_nome || r.data.resp_codigo) && (
                <div style={{
                  background: 'rgba(37, 99, 235, 0.04)',
                  border: '1px solid rgba(37, 99, 235, 0.2)',
                  borderRadius: 16,
                  padding: '14px 18px',
                  marginBottom: 16
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, fontSize: 13, fontWeight: 800, color: '#2563eb' }}>
                    <Users size={16} />
                    Definição do Responsável (Aplique em lote ou ajuste linha a linha na grade abaixo)
                  </div>
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                    gap: 12
                  }}>
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))', marginBottom: 4 }}>
                        Parentesco (para todos):
                      </div>
                      <select
                        className="form-input"
                        style={{ fontSize: 12, padding: '6px 10px' }}
                        value={bulkParentesco}
                        onChange={(e) => {
                          const val = e.target.value
                          setBulkParentesco(val)
                          applyBulkRespSetting('resp_parentesco', val || undefined)
                        }}
                      >
                        <option value="">Definir por linha / Manter da planilha</option>
                        {PARENTESCO_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))', marginBottom: 4 }}>
                        Responsável Financeiro?
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {[
                          { key: 'sheet', label: 'Planilha', val: undefined },
                          { key: 'sim', label: 'Sim (Todos)', val: true },
                          { key: 'nao', label: 'Não (Todos)', val: false },
                        ].map(opt => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => {
                              setBulkFinanceiro(opt.key as any)
                              applyBulkRespSetting('resp_financeiro', opt.val)
                            }}
                            style={{
                              flex: 1,
                              padding: '6px 8px',
                              borderRadius: 8,
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                              border: bulkFinanceiro === opt.key ? '2px solid #2563eb' : '1px solid hsl(var(--border-subtle))',
                              background: bulkFinanceiro === opt.key ? 'rgba(37, 99, 235, 0.1)' : 'hsl(var(--bg-elevated))',
                              color: bulkFinanceiro === opt.key ? '#2563eb' : 'hsl(var(--text-muted))'
                            }}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))', marginBottom: 4 }}>
                        Responsável Pedagógico?
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {[
                          { key: 'sheet', label: 'Planilha', val: undefined },
                          { key: 'sim', label: 'Sim (Todos)', val: true },
                          { key: 'nao', label: 'Não (Todos)', val: false },
                        ].map(opt => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => {
                              setBulkPedagogico(opt.key as any)
                              applyBulkRespSetting('resp_pedagogico', opt.val)
                            }}
                            style={{
                              flex: 1,
                              padding: '6px 8px',
                              borderRadius: 8,
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                              border: bulkPedagogico === opt.key ? '2px solid #7c3aed' : '1px solid hsl(var(--border-subtle))',
                              background: bulkPedagogico === opt.key ? 'rgba(124, 58, 237, 0.1)' : 'hsl(var(--bg-elevated))',
                              color: bulkPedagogico === opt.key ? '#7c3aed' : 'hsl(var(--text-muted))'
                            }}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))', marginBottom: 4 }}>
                        Autorizado Retirar?
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {[
                          { key: 'sheet', label: 'Planilha', val: undefined },
                          { key: 'sim', label: 'Sim (Todos)', val: true },
                          { key: 'nao', label: 'Não (Todos)', val: false },
                        ].map(opt => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => {
                              setBulkRetirar(opt.key as any)
                              applyBulkRespSetting('resp_retirar', opt.val)
                            }}
                            style={{
                              flex: 1,
                              padding: '6px 8px',
                              borderRadius: 8,
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                              border: bulkRetirar === opt.key ? '2px solid #10b981' : '1px solid hsl(var(--border-subtle))',
                              background: bulkRetirar === opt.key ? 'rgba(16, 185, 129, 0.1)' : 'hsl(var(--bg-elevated))',
                              color: bulkRetirar === opt.key ? '#059669' : 'hsl(var(--text-muted))'
                            }}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Grade Interativa com Edição Inline e Alertas Visuais */}
              {(() => {
                const showNascimentoCol =
                  validationResults.some(r => Boolean(r.data.aluno_data_nascimento)) ||
                  Object.values(mapping).includes('aluno_data_nascimento')
                const showTurmaCol =
                  validationResults.some(r => Boolean(r.data.aluno_turma)) ||
                  Object.values(mapping).includes('aluno_turma')
                const showRespCols =
                  validationResults.some(r => Boolean(r.data.resp_nome || r.data.resp_codigo)) ||
                  Object.values(mapping).some(v => v.startsWith('resp_'))

                return (
              <div style={{
                maxHeight: 330,
                overflow: 'auto',
                border: '1px solid hsl(var(--border-subtle))',
                borderRadius: 16,
                background: 'hsl(var(--bg-elevated))'
              }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead style={{ position: 'sticky', top: 0, background: 'hsl(var(--bg-elevated))', zIndex: 10 }}>
                    <tr style={{ borderBottom: '1px solid hsl(var(--border-subtle))' }}>
                      <th style={{ padding: '10px 8px', width: 48, textAlign: 'center', fontWeight: 800 }}>Linha</th>
                      <th style={{ padding: '10px 8px', width: 72, textAlign: 'center', fontWeight: 800 }}>Status</th>
                      <th style={{ padding: '10px 8px', width: 82, textAlign: 'left', fontWeight: 800 }}>ID Aluno</th>
                      <th style={{ padding: '10px 8px', textAlign: 'left', fontWeight: 800 }}>Aluno (2x clique)</th>
                      {showNascimentoCol && (
                        <th style={{ padding: '10px 8px', width: 92, textAlign: 'left', fontWeight: 800 }}>Nascimento</th>
                      )}
                      {showTurmaCol && (
                        <th style={{ padding: '10px 8px', textAlign: 'left', fontWeight: 800 }}>Turma</th>
                      )}
                      {showRespCols && (
                        <>
                          <th style={{ padding: '10px 8px', width: 82, textAlign: 'left', fontWeight: 800 }}>ID Resp.</th>
                          <th style={{ padding: '10px 8px', textAlign: 'left', fontWeight: 800 }}>Responsável (2x clique)</th>
                          <th style={{ padding: '10px 8px', width: 135, textAlign: 'left', fontWeight: 800 }}>Parentesco</th>
                          <th style={{ padding: '10px 8px', width: 175, textAlign: 'left', fontWeight: 800 }}>Perfil / Retirada</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.map((r, rIdx) => {
                      const isEditingAlunoCod = editingCell?.rowIndex === r.rowIndex && editingCell?.field === 'aluno_codigo'
                      const isEditingNome = editingCell?.rowIndex === r.rowIndex && editingCell?.field === 'aluno_nome'
                      const isEditingNasc = editingCell?.rowIndex === r.rowIndex && editingCell?.field === 'aluno_data_nascimento'
                      const isEditingRespCod = editingCell?.rowIndex === r.rowIndex && editingCell?.field === 'resp_codigo'
                      const isEditingRespNome = editingCell?.rowIndex === r.rowIndex && editingCell?.field === 'resp_nome'

                      const nomeError = r.issues.find((i: ValidationIssue) => i.field === 'aluno_nome')
                      const nascWarning = r.issues.find((i: ValidationIssue) => i.field === 'aluno_data_nascimento')
                      const codWarning = r.issues.find((i: ValidationIssue) => i.field === 'aluno_codigo')
                      const turmaRaw = String(r.data.aluno_turma || '').trim()
                      const turmaReconciledName = turmaRaw && turmaOverrides[turmaRaw]
                        ? knownTurmas.find(k => k.id === turmaOverrides[turmaRaw])?.nome
                        : null

                      const hasResp = Boolean(r.data.resp_nome || r.data.resp_codigo)
                      const respParentesco = r.data.resp_parentesco ? normalizeParentesco(r.data.resp_parentesco, '') : ''
                      const parsedFin = parsePortugueseBoolean(r.data.resp_financeiro)
                      const parsedPed = parsePortugueseBoolean(r.data.resp_pedagogico)
                      const parsedRet = parsePortugueseBoolean(r.data.resp_retirar)
                      const isFin = parsedFin === true
                      const isPed = parsedPed !== undefined ? parsedPed : (respParentesco === 'mae' || respParentesco === 'pai')
                      const isRet = parsedRet !== false

                      return (
                        <tr key={rIdx} style={{
                          borderBottom: '1px solid hsl(var(--border-subtle))',
                          background: r.status === 'error' ? 'rgba(239, 68, 68, 0.04)' : r.status === 'warning' ? 'rgba(245, 158, 11, 0.03)' : 'transparent'
                        }}>
                          <td style={{ padding: '10px 8px', textAlign: 'center', fontWeight: 700, color: 'hsl(var(--text-muted))' }}>
                            {r.rowIndex}
                          </td>
                          <td
                            style={{ padding: '10px 8px', textAlign: 'center' }}
                            title={r.issues.map(i => i.message).join('\n')}
                          >
                            {r.status === 'ready' && <span style={{ color: '#10b981', fontWeight: 800, fontSize: 11 }}>🟢 Pronto</span>}
                            {r.status === 'warning' && (
                              <div>
                                <span style={{ color: '#f59e0b', fontWeight: 800, fontSize: 11 }}>🟡 Aviso</span>
                                <div style={{ fontSize: 9, color: '#d97706', marginTop: 2 }}>{r.issues.length} alerta(s)</div>
                              </div>
                            )}
                            {r.status === 'error' && <span style={{ color: '#ef4444', fontWeight: 800, fontSize: 11 }}>🔴 Erro</span>}
                          </td>

                          {/* ID / Matrícula do Aluno */}
                          <td
                            onDoubleClick={() => handleStartCellEdit(r.rowIndex, 'aluno_codigo', r.data.aluno_codigo)}
                            style={{ padding: '8px', cursor: 'pointer', fontFamily: 'monospace' }}
                            title="Duplo-clique para editar Matrícula / ID"
                          >
                            {isEditingAlunoCod ? (
                              <input
                                autoFocus
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                onBlur={handleSaveCellEdit}
                                onKeyDown={(e) => e.key === 'Enter' && handleSaveCellEdit()}
                                style={{ width: '100%', fontSize: 12, padding: '4px 6px', borderRadius: 6, border: '1px solid #2563eb' }}
                              />
                            ) : (
                              <div>
                                <span style={{
                                  fontWeight: 700,
                                  fontSize: 11,
                                  padding: '2px 6px',
                                  borderRadius: 6,
                                  background: r.data.aluno_codigo ? 'rgba(37, 99, 235, 0.1)' : 'rgba(148, 163, 184, 0.12)',
                                  color: r.data.aluno_codigo ? '#2563eb' : 'hsl(var(--text-muted))'
                                }}>
                                  {r.data.aluno_codigo || 'auto'}
                                </span>
                                {codWarning && <div style={{ fontSize: 9, color: '#d97706', marginTop: 2 }}>{codWarning.message}</div>}
                              </div>
                            )}
                          </td>

                          {/* Nome do Aluno com Edição Direta */}
                          <td
                            onDoubleClick={() => handleStartCellEdit(r.rowIndex, 'aluno_nome', r.data.aluno_nome)}
                            style={{
                              padding: '8px',
                              cursor: 'pointer',
                              border: nomeError ? '1px dashed #ef4444' : 'none'
                            }}
                          >
                            {isEditingNome ? (
                              <input
                                autoFocus
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                onBlur={handleSaveCellEdit}
                                onKeyDown={(e) => e.key === 'Enter' && handleSaveCellEdit()}
                                style={{ width: '100%', fontSize: 12, padding: '4px 8px', borderRadius: 6, border: '1px solid #2563eb' }}
                              />
                            ) : (
                              <div>
                                <div style={{ fontWeight: 700, color: nomeError ? '#ef4444' : 'inherit' }}>
                                  {r.data.aluno_nome || <span style={{ color: '#ef4444', fontStyle: 'italic' }}>[Nome não preenchido]</span>}
                                </div>
                                {nomeError && <div style={{ fontSize: 10, color: '#ef4444' }}>{nomeError.message}</div>}
                              </div>
                            )}
                          </td>

                          {/* Data de Nascimento com Edição Direta */}
                          {showNascimentoCol && (
                            <td
                              onDoubleClick={() => handleStartCellEdit(r.rowIndex, 'aluno_data_nascimento', r.data.aluno_data_nascimento)}
                              style={{ padding: '8px', cursor: 'pointer' }}
                            >
                              {isEditingNasc ? (
                                <input
                                  autoFocus
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                  onBlur={handleSaveCellEdit}
                                  onKeyDown={(e) => e.key === 'Enter' && handleSaveCellEdit()}
                                  style={{ width: '100%', fontSize: 12, padding: '4px 8px', borderRadius: 6, border: '1px solid #2563eb' }}
                                />
                              ) : (
                                <div>
                                  <span>{r.data.aluno_data_nascimento || '-'}</span>
                                  {nascWarning && <div style={{ fontSize: 10, color: '#f59e0b' }}>{nascWarning.message}</div>}
                                </div>
                              )}
                            </td>
                          )}

                          {showTurmaCol && (
                            <td style={{ padding: '8px' }}>
                              {turmaReconciledName ? (
                                <span style={{ color: '#10b981', fontWeight: 700 }}>{turmaReconciledName}</span>
                              ) : (
                                r.data.aluno_turma || '-'
                              )}
                            </td>
                          )}

                          {/* ID do Responsável */}
                          {showRespCols && (
                            <>
                              <td
                                onDoubleClick={() => hasResp && handleStartCellEdit(r.rowIndex, 'resp_codigo', r.data.resp_codigo)}
                                style={{ padding: '8px', cursor: hasResp ? 'pointer' : 'default', fontFamily: 'monospace' }}
                                title={hasResp ? 'Duplo-clique para editar ID do Responsável' : undefined}
                              >
                                {isEditingRespCod ? (
                                  <input
                                    autoFocus
                                    value={editValue}
                                    onChange={(e) => setEditValue(e.target.value)}
                                    onBlur={handleSaveCellEdit}
                                    onKeyDown={(e) => e.key === 'Enter' && handleSaveCellEdit()}
                                    style={{ width: '100%', fontSize: 12, padding: '4px 6px', borderRadius: 6, border: '1px solid #2563eb' }}
                                  />
                                ) : hasResp ? (
                                  <span style={{
                                    fontWeight: 700,
                                    fontSize: 11,
                                    padding: '2px 6px',
                                    borderRadius: 6,
                                    background: r.data.resp_codigo ? 'rgba(16, 185, 129, 0.12)' : 'rgba(148, 163, 184, 0.15)',
                                    color: r.data.resp_codigo ? '#059669' : 'hsl(var(--text-muted))'
                                  }}>
                                    {r.data.resp_codigo || 'auto'}
                                  </span>
                                ) : '-'}
                              </td>

                              {/* Nome do Responsável */}
                              <td
                                onDoubleClick={() => hasResp && handleStartCellEdit(r.rowIndex, 'resp_nome', r.data.resp_nome)}
                                style={{ padding: '8px', cursor: hasResp ? 'pointer' : 'default' }}
                                title={hasResp ? 'Duplo-clique para editar Nome do Responsável' : undefined}
                              >
                                {isEditingRespNome ? (
                                  <input
                                    autoFocus
                                    value={editValue}
                                    onChange={(e) => setEditValue(e.target.value)}
                                    onBlur={handleSaveCellEdit}
                                    onKeyDown={(e) => e.key === 'Enter' && handleSaveCellEdit()}
                                    style={{ width: '100%', fontSize: 12, padding: '4px 6px', borderRadius: 6, border: '1px solid #2563eb' }}
                                  />
                                ) : hasResp ? (
                                  <div>
                                    <div style={{ fontWeight: 600 }}>
                                      {r.data.resp_nome || <span style={{ color: '#f59e0b', fontStyle: 'italic' }}>[Vincular por ID]</span>}
                                    </div>
                                    {(r.data.resp_telefone || r.data.resp_email) && (
                                      <div style={{ fontSize: 10, color: 'hsl(var(--text-muted))' }}>
                                        {[r.data.resp_telefone, r.data.resp_email].filter(Boolean).join(' • ')}
                                      </div>
                                    )}
                                  </div>
                                ) : '-'}
                              </td>

                              {/* Parentesco (Select direto por linha) */}
                              <td style={{ padding: '8px' }}>
                                {hasResp ? (
                                  <select
                                    className="form-input"
                                    value={respParentesco}
                                    onChange={(e) => updateRowFieldDirect(r.rowIndex, 'resp_parentesco', e.target.value)}
                                    style={{ fontSize: 11, padding: '4px 6px', height: 28, fontWeight: 700 }}
                                  >
                                    <option value="">Manter / Outro</option>
                                    {PARENTESCO_OPTIONS.map(opt => (
                                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                                    ))}
                                  </select>
                                ) : '-'}
                              </td>

                              {/* Perfil: Financeiro / Pedagógico / Retirar (Toggles clicáveis) */}
                              <td style={{ padding: '8px' }}>
                                {hasResp ? (
                                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                    <button
                                      type="button"
                                      onClick={() => updateRowFieldDirect(r.rowIndex, 'resp_financeiro', !isFin)}
                                      title="Alternar Responsável Financeiro"
                                      style={{
                                        padding: '2px 6px',
                                        borderRadius: 6,
                                        fontSize: 10,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                        border: isFin ? '1px solid #2563eb' : '1px solid hsl(var(--border-subtle))',
                                        background: isFin ? 'rgba(37, 99, 235, 0.14)' : 'transparent',
                                        color: isFin ? '#2563eb' : 'hsl(var(--text-muted))'
                                      }}
                                    >
                                      {isFin ? '✓ Fin' : 'Fin'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => updateRowFieldDirect(r.rowIndex, 'resp_pedagogico', !isPed)}
                                      title="Alternar Responsável Pedagógico"
                                      style={{
                                        padding: '2px 6px',
                                        borderRadius: 6,
                                        fontSize: 10,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                        border: isPed ? '1px solid #7c3aed' : '1px solid hsl(var(--border-subtle))',
                                        background: isPed ? 'rgba(124, 58, 237, 0.14)' : 'transparent',
                                        color: isPed ? '#7c3aed' : 'hsl(var(--text-muted))'
                                      }}
                                    >
                                      {isPed ? '✓ Ped' : 'Ped'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => updateRowFieldDirect(r.rowIndex, 'resp_retirar', !isRet)}
                                      title={isRet ? 'Autorizado a retirar de segunda a sexta (Seg–Sex)' : 'Retirada proibida em todos os dias'}
                                      style={{
                                        padding: '2px 6px',
                                        borderRadius: 6,
                                        fontSize: 10,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                        border: isRet ? '1px solid #10b981' : '1px solid rgba(239, 68, 68, 0.45)',
                                        background: isRet ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                                        color: isRet ? '#059669' : '#ef4444'
                                      }}
                                    >
                                      {isRet ? '✓ Retirar' : '✕ Proibido'}
                                    </button>
                                  </div>
                                ) : '-'}
                              </td>
                            </>
                          )}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
                )
              })()}

              {/* Botões de Ação do Data Studio */}
              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <button className="btn btn-secondary" onClick={() => setActiveStep(1)}>
                  <ArrowLeft size={16} /> Voltar ao Mapeamento
                </button>

                <div style={{ display: 'flex', gap: 12 }}>
                  <button
                    className="btn btn-primary"
                    onClick={handleExecuteImport}
                    disabled={totalReady + totalWarning === 0}
                    style={{ padding: '12px 28px', display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}
                  >
                    Importar {totalReady + totalWarning} Alunos Válidos <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================
              PASSO 3: EXECUÇÃO & RELATÓRIO COM ROLLBACK
             ======================================================== */}
          {activeStep === 3 && (
            <div>
              {loading && importProgress && (
                <div style={{ textAlign: 'center', padding: '60px 20px' }}>
                  <Loader2 size={48} color="#2563eb" className="animate-spin" style={{ margin: '0 auto 20px' }} />
                  <h3 style={{ fontSize: 20, fontWeight: 900, marginBottom: 8 }}>
                    Importando registros no banco de dados...
                  </h3>
                  <p style={{ color: 'hsl(var(--text-muted))', fontSize: 13, marginBottom: 24 }}>
                    Processando alunos, vinculando responsáveis e conciliando turmas.
                  </p>

                  <div style={{ width: '100%', maxWidth: 450, background: 'hsl(var(--bg-elevated))', height: 12, borderRadius: 6, margin: '0 auto', overflow: 'hidden', border: '1px solid hsl(var(--border-subtle))' }}>
                    <div style={{
                      width: `${(importProgress.current / importProgress.total) * 100}%`,
                      background: 'linear-gradient(90deg, #2563eb, #10b981)',
                      height: '100%',
                      transition: 'width 0.3s ease'
                    }} />
                  </div>
                  <div style={{ marginTop: 10, fontSize: 12, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>
                    {importProgress.current} de {importProgress.total} registros ({Math.round((importProgress.current / importProgress.total) * 100)}%)
                  </div>
                </div>
              )}

              {!loading && importSummary && (
                <div style={{ textAlign: 'center', padding: '30px 10px' }}>
                  <div style={{
                    width: 72,
                    height: 72,
                    borderRadius: '50%',
                    background: 'rgba(16, 185, 129, 0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 16px',
                    color: '#10b981'
                  }}>
                    <Check size={40} />
                  </div>

                  <h3 style={{ fontSize: 22, fontWeight: 900, marginBottom: 4 }}>
                    Importação Concluída com Sucesso!
                  </h3>
                  <p style={{ color: 'hsl(var(--text-muted))', fontSize: 13, marginBottom: 24 }}>
                    Identificador do Lote: <b>{importSummary.batchId}</b>
                  </p>

                  {/* Estatísticas */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: 16,
                    maxWidth: 600,
                    margin: '0 auto 28px'
                  }}>
                    <div style={{ background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 16, padding: 16 }}>
                      <div style={{ fontSize: 28, fontWeight: 900, color: '#10b981' }}>{importSummary.inseridos}</div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>NOVOS ALUNOS</div>
                    </div>
                    <div style={{ background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 16, padding: 16 }}>
                      <div style={{ fontSize: 28, fontWeight: 900, color: '#2563eb' }}>{importSummary.atualizados}</div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>ATUALIZADOS</div>
                    </div>
                    <div style={{ background: 'hsl(var(--bg-elevated))', border: '1px solid hsl(var(--border-subtle))', borderRadius: 16, padding: 16 }}>
                      <div style={{ fontSize: 28, fontWeight: 900, color: importSummary.erros > 0 ? '#ef4444' : 'hsl(var(--text-muted))' }}>
                        {importSummary.erros}
                      </div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'hsl(var(--text-muted))' }}>REJEITADOS / ERROS</div>
                    </div>
                  </div>

                  {importSummary.saudacoesEnviadas > 0 && (
                    <div style={{
                      maxWidth: 600,
                      margin: '-12px auto 24px',
                      padding: '10px 16px',
                      borderRadius: 12,
                      background: 'rgba(16, 185, 129, 0.08)',
                      border: '1px solid rgba(16, 185, 129, 0.28)',
                      color: '#059669',
                      fontSize: 12,
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                    }}>
                      <Sparkles size={15} />
                      {importSummary.saudacoesEnviadas} {importSummary.saudacoesEnviadas === 1 ? 'mensagem de saudação enviada' : 'mensagens de saudação enviadas'} para alunos e responsáveis
                    </div>
                  )}

                  {/* Detalhes dos Erros diretamente na tela */}
                  {importSummary.erroDetails.length > 0 && (
                    <div style={{
                      maxWidth: 720,
                      margin: '0 auto 24px',
                      textAlign: 'left',
                      background: 'rgba(239, 68, 68, 0.04)',
                      border: '1px solid rgba(239, 68, 68, 0.25)',
                      borderRadius: 14,
                      maxHeight: 200,
                      overflowY: 'auto',
                      padding: 12
                    }}>
                      <div style={{ fontSize: 12, fontWeight: 800, color: '#ef4444', marginBottom: 8 }}>
                        Registros não importados ({importSummary.erroDetails.length}):
                      </div>
                      {importSummary.erroDetails.map((err, idx) => (
                        <div key={idx} style={{ fontSize: 11, padding: '4px 0', borderBottom: '1px solid rgba(239, 68, 68, 0.1)' }}>
                          <b>Linha {err.linha}</b> {err.alunoNome ? `(${err.alunoNome})` : ''}: {err.msg}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Ações Especiais de Segurança e Devolução */}
                  <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
                    {importSummary.erros > 0 && (
                      <button
                        type="button"
                        onClick={handleDownloadRejeitados}
                        className="btn btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}
                      >
                        <Download size={16} color="#ef4444" /> Baixar Planilha de Rejeitados (.xlsx)
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={revertingBatchId === importSummary.batchId}
                      onClick={() => handleRollback(importSummary.batchId)}
                      className="btn btn-ghost"
                      style={{ color: '#ef4444', display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}
                    >
                      <RotateCcw size={16} /> Desfazer esta Importação (Rollback)
                    </button>

                    <button
                      className="btn btn-primary"
                      onClick={onClose}
                      style={{ padding: '10px 24px', fontWeight: 800 }}
                    >
                      Finalizar e Fechar
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================
              PASSO 4: FOTOS DOS ALUNOS
             ======================================================== */}
          {activeStep === 4 && (
            <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
              <div style={{
                flex: 1,
                minWidth: 300,
                padding: 32,
                border: '2px dashed #2563eb',
                borderRadius: 20,
                textAlign: 'center',
                background: 'rgba(37, 99, 235, 0.02)'
              }}>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 14, marginBottom: 16 }}>
                  <ImageIcon size={32} color="#2563eb" />
                  <FileArchive size={32} color="#2563eb" />
                </div>
                <h3 style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>Importar Fotos em Lote</h3>
                <p style={{ color: 'hsl(var(--text-muted))', fontSize: 13, marginBottom: 20 }}>
                  Selecione fotos individuais ou um arquivo <b>.ZIP</b>.<br />
                  O nome de cada arquivo deve ser a <b>Matrícula ou Código</b> do aluno (ex: <code>10001.jpg</code>).
                </p>
                <label className="btn btn-primary" style={{ padding: '12px 28px', cursor: 'pointer' }}>
                  Selecionar Fotos / Arquivo .ZIP
                  <input type="file" multiple accept="image/*,.zip" style={{ display: 'none' }} onChange={handlePhotoUpload} />
                </label>
              </div>

              {photos.length > 0 && (
                <div style={{ flex: 1.5, minWidth: 300, background: 'hsl(var(--bg-elevated))', borderRadius: 20, padding: 20, border: '1px solid hsl(var(--border-subtle))' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                    <span style={{ fontWeight: 800, fontSize: 14 }}>Fotos Identificadas ({photos.length})</span>
                    <button className="btn btn-ghost btn-sm text-red-500" onClick={() => setPhotos([])}>
                      <Trash2 size={14} /> Limpar
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(75px, 1fr))', gap: 10, maxHeight: 280, overflowY: 'auto', padding: 4 }}>
                    {photos.map((p, i) => (
                      <div key={i} style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', aspectRatio: '1/1', border: '1px solid hsl(var(--border-subtle))' }}>
                        <img src={p.base64} alt={p.id} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(0,0,0,0.7)', color: '#fff', fontSize: 9, padding: '2px 4px', textAlign: 'center' }}>
                          {p.id}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div style={{ marginTop: 20, textAlign: 'right' }}>
                    <button className="btn btn-primary" onClick={handleImportPhotos} disabled={loading}>
                      {loading ? <Loader2 size={16} className="animate-spin" /> : `Vincular ${photos.length} Fotos aos Alunos`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================
              PASSO 5: HISTÓRICO DE LOTES & ROLLBACK
             ======================================================== */}
          {activeStep === 5 && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Histórico de Importações</h3>
                  <p style={{ fontSize: 12, color: 'hsl(var(--text-muted))', margin: '4px 0 0 0' }}>
                    Veja os lotes importados e reverta qualquer importação acidental com 1 clique.
                  </p>
                </div>
                <button className="btn btn-secondary btn-sm" onClick={() => setActiveStep(1)}>
                  <ArrowLeft size={14} /> Voltar à Importação
                </button>
              </div>

              {batchesList.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '60px 20px', color: 'hsl(var(--text-muted))' }}>
                  Nenhum lote de importação registrado até o momento.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {batchesList.map(b => (
                    <div
                      key={b.id}
                      style={{
                        background: 'hsl(var(--bg-elevated))',
                        border: '1px solid hsl(var(--border-subtle))',
                        borderRadius: 16,
                        padding: 16,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 12
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontWeight: 800, fontSize: 14 }}>{b.id}</span>
                          <span style={{
                            fontSize: 10,
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: 6,
                            background: b.status === 'revertido' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)',
                            color: b.status === 'revertido' ? '#ef4444' : '#10b981'
                          }}>
                            {b.status === 'revertido' ? 'REVERTIDO' : 'CONCLUÍDO'}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))', marginTop: 4 }}>
                          {new Date(b.data).toLocaleString('pt-BR')} • {b.total} alunos • {b.inseridos} novos • {b.atualizados} atualizados
                        </div>
                      </div>

                      {b.status !== 'revertido' && (
                        <button
                          type="button"
                          disabled={revertingBatchId === b.id}
                          onClick={() => handleRollback(b.id)}
                          className="btn btn-secondary btn-sm"
                          style={{ color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.3)', display: 'flex', alignItems: 'center', gap: 6 }}
                        >
                          {revertingBatchId === b.id ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                          Desfazer Lote
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

        </div>

        {/* Footer Inferior */}
        <div style={{
          padding: '16px 28px',
          background: 'hsl(var(--bg-elevated))',
          borderTop: '1px solid hsl(var(--border-subtle))',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <button className="btn btn-secondary" onClick={onClose}>Fechar</button>
          <div style={{ fontSize: 12, color: 'hsl(var(--text-muted))' }}>
            Impacto Edu ERP • Módulo de Importação Inteligente
          </div>
        </div>
      </motion.div>
    </motion.div>
  )
}

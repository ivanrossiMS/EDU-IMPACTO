'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Filter,
  Loader2,
  MessageCircle,
  Phone,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  Smartphone,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { useApiQuery } from '@/hooks/useApi'
import { getInitials } from '@/lib/utils'
import {
  avaliarAlunosParaComunicacao,
  buildEnvioKey,
  buildNotasWhatsappUrl,
  DEFAULT_NOTAS_WHATSAPP_TEMPLATES,
  exportComunicacoesCsv,
  formatBrPhoneDisplay,
  formatNotaPtBr,
  formatarMensagemNotasWhatsApp,
  MODOS_COMUNICACAO_META,
  normalizeBrWhatsappPhone,
  VARIAVEIS_TEMPLATE_NOTAS,
  type AvaliacaoAlunoComunicacao,
  type ModoComunicacaoNotas,
  type PeriodoReferenciaNotas,
  type RegistroEnvioNotasWhatsapp,
  type TemplateConfigNotas,
} from '@/lib/notasWhatsapp'

export interface NotasComunicacaoWhatsAppTabProps {
  anoLetivo: number
  turmas: any[]
  alunos: any[]
  cfgNiveisEnsino?: any[]
  usuarioAtual: string
  /** Quando passado (ex: dentro da visualização de uma turma específica), trava/pré-filtra na turma */
  turmaFixa?: any | null
  /** Boletins já carregados da turma fixa, evitando fetch duplicado */
  boletinsTurmaFixa?: any[]
  isLoadingBoletinsTurmaFixa?: boolean
  onOpenBoletimModal: (aluno: any, initialBimestre: 'media_anual' | number) => void
}

type FaixaPreset = 'abaixo_7' | 'faixa_5_7' | 'abaixo_5' | 'abaixo_6' | 'personalizado'

const CONFIG_KEY = 'notas_whatsapp_config_v1'
const LOCAL_CONFIG_STORAGE_KEY = 'impacto_notas_whatsapp_config_v1'

export function NotasComunicacaoWhatsAppTab({
  anoLetivo,
  turmas,
  alunos,
  cfgNiveisEnsino = [],
  usuarioAtual,
  turmaFixa = null,
  boletinsTurmaFixa,
  isLoadingBoletinsTurmaFixa = false,
  onOpenBoletimModal,
}: NotasComunicacaoWhatsAppTabProps) {
  const enviosConfigKey = `notas_whatsapp_envios_${anoLetivo}`
  const localEnviosStorageKey = `impacto_notas_whatsapp_envios_${anoLetivo}`

  // ── Modo e Período ──────────────────────────────────────────────────────────
  const [modo, setModo] = useState<ModoComunicacaoNotas>('nota_baixa')
  const [periodoNotaBaixa, setPeriodoNotaBaixa] = useState<PeriodoReferenciaNotas>('1º Bimestre')
  const periodoEfetivo: PeriodoReferenciaNotas =
    modo === 'nota_baixa' ? periodoNotaBaixa : 'media_anual'

  // ── Filtros e Critérios ─────────────────────────────────────────────────────
  const [turmaFiltroId, setTurmaFiltroId] = useState<string>(
    turmaFixa?.id ? String(turmaFixa.id) : 'todas'
  )
  const [segmentoFiltro, setSegmentoFiltro] = useState<string>('todos')
  const [faixaPreset, setFaixaPreset] = useState<FaixaPreset>('abaixo_7')
  const [notaMinCustom, setNotaMinCustom] = useState<string>('0')
  const [notaCorteCustom, setNotaCorteCustom] = useState<string>('7')
  const [statusFiltro, setStatusFiltro] = useState<'todos' | 'pendentes' | 'enviados'>('todos')
  const [whatsappFiltro, setWhatsappFiltro] = useState<'todos' | 'com_wpp' | 'sem_wpp'>('todos')
  const [busca, setBusca] = useState<string>('')
  const [incluirNotaNaMensagem, setIncluirNotaNaMensagem] = useState<boolean>(true)
  const [detalharBimestresNaMsg, setDetalharBimestresNaMsg] = useState<boolean>(false)
  const [preferirMediaGeralBimestre, setPreferirMediaGeralBimestre] = useState<boolean>(false)
  const [incluirInativos, setIncluirInativos] = useState<boolean>(false)

  // Sincroniza turmaFixa quando entra/sai de uma turma
  useEffect(() => {
    if (turmaFixa?.id) {
      setTurmaFiltroId(String(turmaFixa.id))
    } else {
      setTurmaFiltroId('todas')
    }
  }, [turmaFixa?.id])

  // Calcula faixa numérica efetiva
  const { notaMinimaFaixa, notaMaximaCorte } = useMemo(() => {
    if (faixaPreset === 'abaixo_7') return { notaMinimaFaixa: 0, notaMaximaCorte: 7.0 }
    if (faixaPreset === 'faixa_5_7') return { notaMinimaFaixa: 5.0, notaMaximaCorte: 7.0 }
    if (faixaPreset === 'abaixo_5') return { notaMinimaFaixa: 0, notaMaximaCorte: 5.0 }
    if (faixaPreset === 'abaixo_6') return { notaMinimaFaixa: 0, notaMaximaCorte: 6.0 }
    const min = parseFloat(notaMinCustom.replace(',', '.'))
    const max = parseFloat(notaCorteCustom.replace(',', '.'))
    return {
      notaMinimaFaixa: isNaN(min) ? 0 : Math.max(0, min),
      notaMaximaCorte: isNaN(max) ? 7.0 : Math.max(0.1, max),
    }
  }, [faixaPreset, notaMinCustom, notaCorteCustom])

  // ── Templates, Observação Adicional e Envios Persistidos ────────────────────
  const [templates, setTemplates] = useState<TemplateConfigNotas>(DEFAULT_NOTAS_WHATSAPP_TEMPLATES)
  const [observacaoPorModo, setObservacaoPorModo] = useState<Record<ModoComunicacaoNotas, string>>({
    nota_baixa: '',
    recuperacao: '',
    exame: '',
  })
  const [enviosMap, setEnviosMap] = useState<Record<string, RegistroEnvioNotasWhatsapp>>({})
  const [showTemplateEditor, setShowTemplateEditor] = useState<boolean>(false)
  const [savingTemplate, setSavingTemplate] = useState<boolean>(false)
  const [previewStudentIndex, setPreviewStudentIndex] = useState<number>(0)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  // Overrides de contato/telefone por aluno nesta sessão
  const [selectedContactByAluno, setSelectedContactByAluno] = useState<Record<string, string>>({})
  const [manualPhoneByAluno, setManualPhoneByAluno] = useState<Record<string, string>>({})
  const [editingPhoneAlunoId, setEditingPhoneAlunoId] = useState<string | null>(null)
  const [editingPhoneValue, setEditingPhoneValue] = useState<string>('')

  // Modal individual de prévia / edição antes de enviar
  const [modalEnvioItem, setModalEnvioItem] = useState<AvaliacaoAlunoComunicacao | null>(null)
  const [modalCustomText, setModalCustomText] = useState<string>('')
  const [modalPhoneInput, setModalPhoneInput] = useState<string>('')
  const [modalRespNameInput, setModalRespNameInput] = useState<string>('')

  // Carrega configurações e histórico persistido no Supabase (com cache local)
  useEffect(() => {
    try {
      const cachedCfg = localStorage.getItem(LOCAL_CONFIG_STORAGE_KEY)
      if (cachedCfg) {
        const parsed = JSON.parse(cachedCfg)
        if (parsed?.templates) {
          setTemplates({ ...DEFAULT_NOTAS_WHATSAPP_TEMPLATES, ...parsed.templates })
        }
        if (parsed?.observacaoPorModo) {
          setObservacaoPorModo((prev) => ({ ...prev, ...parsed.observacaoPorModo }))
        }
      }
      const cachedEnv = localStorage.getItem(localEnviosStorageKey)
      if (cachedEnv) {
        const parsedEnv = JSON.parse(cachedEnv)
        if (parsedEnv && typeof parsedEnv === 'object') {
          setEnviosMap(parsedEnv)
        }
      }
    } catch {
      // ignora erro de localStorage
    }

    let cancelled = false
    fetch(`/api/configuracoes?chaves=${encodeURIComponent(`${CONFIG_KEY},${enviosConfigKey}`)}`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return
        const cfg = data[CONFIG_KEY]
        if (cfg && typeof cfg === 'object') {
          if (cfg.templates) {
            setTemplates({ ...DEFAULT_NOTAS_WHATSAPP_TEMPLATES, ...cfg.templates })
          }
          if (cfg.observacaoPorModo) {
            setObservacaoPorModo((prev) => ({ ...prev, ...cfg.observacaoPorModo }))
          }
          try {
            localStorage.setItem(LOCAL_CONFIG_STORAGE_KEY, JSON.stringify(cfg))
          } catch {}
        }
        const env = data[enviosConfigKey]
        if (env && typeof env === 'object') {
          setEnviosMap(env)
          try {
            localStorage.setItem(localEnviosStorageKey, JSON.stringify(env))
          } catch {}
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [enviosConfigKey, localEnviosStorageKey])

  // ── Turmas do Ano ───────────────────────────────────────────────────────────
  const turmasDoAno = useMemo(() => {
    return (turmas || [])
      .filter((t) => String(t.ano) === String(anoLetivo))
      .sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'))
  }, [turmas, anoLetivo])

  const turmaIdsQueryParam = useMemo(() => {
    if (turmaFixa?.id) return String(turmaFixa.id)
    if (turmaFiltroId !== 'todas') return turmaFiltroId
    return turmasDoAno.map((t) => String(t.id)).filter(Boolean).join(',')
  }, [turmaFixa?.id, turmaFiltroId, turmasDoAno])

  const shouldFetchBoletins = !turmaFixa && turmasDoAno.length > 0

  const {
    data: fetchedBoletinsRes,
    isLoading: loadingFetchedBoletins,
    isFetching: fetchingFetchedBoletins,
    refetch: refetchBoletins,
  } = useApiQuery<any>(
    ['boletins-wpp-ano', String(anoLetivo), turmaFiltroId],
    turmaFiltroId !== 'todas'
      ? `/api/boletins?turma_id=${encodeURIComponent(turmaFiltroId)}&limit=2000`
      : `/api/boletins?turma_ids=${encodeURIComponent(turmaIdsQueryParam)}&limit=5000`,
    undefined,
    { enabled: shouldFetchBoletins, staleTime: 30000 }
  )

  const boletinsAtivos = useMemo(() => {
    if (turmaFixa) return boletinsTurmaFixa || []
    return fetchedBoletinsRes?.data || []
  }, [turmaFixa, boletinsTurmaFixa, fetchedBoletinsRes])

  const loadingBoletins = turmaFixa ? isLoadingBoletinsTurmaFixa : loadingFetchedBoletins

  // ── Avaliação dos Alunos ────────────────────────────────────────────────────
  const todosAlunosEmAlerta = useMemo(() => {
    if (loadingBoletins) return []
    return avaliarAlunosParaComunicacao({
      alunos,
      boletins: boletinsAtivos,
      turmas,
      anoLetivo,
      periodo: periodoEfetivo,
      notaMinimaFaixa,
      notaMaximaCorte,
      turmaFiltroId: turmaFixa?.id
        ? String(turmaFixa.id)
        : turmaFiltroId !== 'todas'
          ? turmaFiltroId
          : null,
      segmentoFiltro: turmaFixa ? 'todos' : segmentoFiltro,
      preferirMediaGeralBimestre,
      incluirInativos,
    })
  }, [
    loadingBoletins,
    alunos,
    boletinsAtivos,
    turmas,
    anoLetivo,
    periodoEfetivo,
    notaMinimaFaixa,
    notaMaximaCorte,
    turmaFixa,
    turmaFiltroId,
    segmentoFiltro,
    preferirMediaGeralBimestre,
    incluirInativos,
  ])

  // Helper para resolver contato/telefone efetivo de um aluno
  const resolveContatoEfetivo = (item: AvaliacaoAlunoComunicacao) => {
    const manualRaw = manualPhoneByAluno[item.alunoIdNorm]
    const selectedPhoneId = selectedContactByAluno[item.alunoIdNorm]
    const selectedFromList = selectedPhoneId
      ? item.contatos.find((c) => c.id === selectedPhoneId)
      : null
    const baseContact = selectedFromList || item.contatoPrincipal

    if (manualRaw !== undefined && manualRaw.trim() !== '') {
      const norm = normalizeBrWhatsappPhone(manualRaw)
      return {
        nome: baseContact?.nome || item.aluno.responsavel || 'Responsável',
        papel: 'Telefone editado',
        telefoneNorm: norm,
        telefoneDisplay: norm ? formatBrPhoneDisplay(norm) : manualRaw,
        hasValidPhone: !!norm,
      }
    }

    if (baseContact) {
      return {
        nome: baseContact.nome,
        papel: baseContact.papel,
        telefoneNorm: baseContact.telefoneNorm,
        telefoneDisplay: baseContact.telefoneDisplay,
        hasValidPhone: !!baseContact.telefoneNorm,
      }
    }

    return {
      nome: item.aluno.responsavel || 'Responsável',
      papel: 'Sem telefone cadastrado',
      telefoneNorm: '',
      telefoneDisplay: '',
      hasValidPhone: false,
    }
  }

  // Filtragem final por busca, status de envio e WhatsApp
  const itensFiltrados = useMemo(() => {
    const q = busca
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')

    return todosAlunosEmAlerta.filter((item) => {
      const key = buildEnvioKey(item.alunoIdNorm, modo, periodoEfetivo)
      const jaEnviado = !!enviosMap[key]
      const contato = resolveContatoEfetivo(item)

      if (statusFiltro === 'pendentes' && jaEnviado) return false
      if (statusFiltro === 'enviados' && !jaEnviado) return false

      if (whatsappFiltro === 'com_wpp' && !contato.hasValidPhone) return false
      if (whatsappFiltro === 'sem_wpp' && contato.hasValidPhone) return false

      if (q) {
        const nomeAluno = String(item.aluno.nome || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
        const mat = String(item.aluno.matricula || item.aluno.id || '').toLowerCase()
        const turmaStr = String(item.turmaNome || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
        const discsStr = item.disciplinasAlerta
          .map((d) => d.nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
          .join(' ')

        if (
          !nomeAluno.includes(q) &&
          !mat.includes(q) &&
          !turmaStr.includes(q) &&
          !discsStr.includes(q)
        ) {
          return false
        }
      }

      return true
    })
  }, [
    todosAlunosEmAlerta,
    busca,
    statusFiltro,
    whatsappFiltro,
    modo,
    periodoEfetivo,
    enviosMap,
    manualPhoneByAluno,
    selectedContactByAluno,
  ])

  // KPIs do recorte atual
  const stats = useMemo(() => {
    let comWpp = 0
    let enviados = 0
    let pendentesComWpp = 0
    let totalDisciplinasAlerta = 0

    for (const item of todosAlunosEmAlerta) {
      const key = buildEnvioKey(item.alunoIdNorm, modo, periodoEfetivo)
      const isEnviado = !!enviosMap[key]
      const contato = resolveContatoEfetivo(item)
      totalDisciplinasAlerta += item.disciplinasAlerta.length
      if (contato.hasValidPhone) comWpp++
      if (isEnviado) enviados++
      else if (contato.hasValidPhone) pendentesComWpp++
    }

    return {
      total: todosAlunosEmAlerta.length,
      comWpp,
      enviados,
      pendentes: todosAlunosEmAlerta.length - enviados,
      pendentesComWpp,
      totalDisciplinasAlerta,
    }
  }, [
    todosAlunosEmAlerta,
    modo,
    periodoEfetivo,
    enviosMap,
    manualPhoneByAluno,
    selectedContactByAluno,
  ])

  // ── Persistência no Supabase ────────────────────────────────────────────────
  const persistEnviosMap = async (nextMap: Record<string, RegistroEnvioNotasWhatsapp>) => {
    setEnviosMap(nextMap)
    try {
      localStorage.setItem(localEnviosStorageKey, JSON.stringify(nextMap))
    } catch {}

    try {
      await fetch('/api/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chave: enviosConfigKey,
          valor: nextMap,
        }),
      })
    } catch (err) {
      console.warn('[NotasWhatsApp] Falha ao sincronizar histórico de envios:', err)
    }
  }

  const handleSaveTemplateConfig = async () => {
    setSavingTemplate(true)
    const payload = {
      templates,
      observacaoPorModo,
      updatedAt: new Date().toISOString(),
      updatedBy: usuarioAtual,
    }
    try {
      localStorage.setItem(LOCAL_CONFIG_STORAGE_KEY, JSON.stringify(payload))
    } catch {}

    try {
      const res = await fetch('/api/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chave: CONFIG_KEY,
          valor: payload,
        }),
      })
      if (!res.ok) throw new Error('Falha ao salvar modelo')
      toast.success('Mensagem predefinida salva para toda a equipe!')
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar modelo no servidor.')
    } finally {
      setSavingTemplate(false)
    }
  }

  const handleRestoreDefaultTemplate = () => {
    setTemplates((prev) => ({
      ...prev,
      [modo]: DEFAULT_NOTAS_WHATSAPP_TEMPLATES[modo],
    }))
    toast.info(`Modelo padrão de "${MODOS_COMUNICACAO_META[modo].titulo}" restaurado.`)
  }

  const insertVariableAtCursor = (tag: string) => {
    const el = textareaRef.current
    const currentText = templates[modo] || ''
    if (!el) {
      setTemplates((prev) => ({ ...prev, [modo]: currentText + tag }))
      return
    }
    const start = el.selectionStart ?? currentText.length
    const end = el.selectionEnd ?? currentText.length
    const nextText = currentText.slice(0, start) + tag + currentText.slice(end)
    setTemplates((prev) => ({ ...prev, [modo]: nextText }))
    requestAnimationFrame(() => {
      el.focus()
      const nextPos = start + tag.length
      el.setSelectionRange(nextPos, nextPos)
    })
  }

  // ── Geração da Mensagem por Aluno ───────────────────────────────────────────
  const gerarMensagemParaItem = (
    item: AvaliacaoAlunoComunicacao,
    responsavelOverride?: string
  ) => {
    const contato = resolveContatoEfetivo(item)
    return formatarMensagemNotasWhatsApp(templates[modo], {
      responsavel: responsavelOverride ?? contato.nome,
      aluno: item.aluno.nome,
      turma: item.turmaNome,
      ano: anoLetivo,
      periodoLabel: item.periodoLabel,
      notaCorte: notaMaximaCorte,
      disciplinas: item.disciplinasAlerta,
      mediaGlobal: item.mediaGlobal,
      observacaoExtra: observacaoPorModo[modo],
      escola: 'Colégio Impacto',
      incluirNota: incluirNotaNaMensagem,
      detalharBimestres: detalharBimestresNaMsg && item.isAnual,
      isAnual: item.isAnual,
    })
  }

  const registrarEnvio = (
    item: AvaliacaoAlunoComunicacao,
    telefone: string,
    responsavel: string
  ) => {
    const key = buildEnvioKey(item.alunoIdNorm, modo, periodoEfetivo)
    const registro: RegistroEnvioNotasWhatsapp = {
      chave: key,
      alunoId: item.alunoIdNorm,
      alunoNome: item.aluno.nome,
      modo,
      periodo: periodoEfetivo,
      enviadoEm: new Date().toISOString(),
      enviadoPor: usuarioAtual,
      telefone,
      responsavel,
      disciplinas: item.disciplinasAlerta.map((d) => `${d.nome} (${d.notaFormatada})`),
    }
    const nextMap = { ...enviosMap, [key]: registro }
    persistEnviosMap(nextMap)
  }

  const handleToggleStatusEnvio = (item: AvaliacaoAlunoComunicacao) => {
    const key = buildEnvioKey(item.alunoIdNorm, modo, periodoEfetivo)
    if (enviosMap[key]) {
      const nextMap = { ...enviosMap }
      delete nextMap[key]
      persistEnviosMap(nextMap)
      toast.info(`Status de ${item.aluno.nome} alterado para Pendente.`)
    } else {
      const contato = resolveContatoEfetivo(item)
      registrarEnvio(item, contato.telefoneDisplay || 'Manual', contato.nome)
      toast.success(`${item.aluno.nome} marcado como Enviado!`)
    }
  }

  const handleEnviarWhatsappDireto = (
    item: AvaliacaoAlunoComunicacao,
    customText?: string,
    customPhone?: string,
    customResp?: string
  ) => {
    const contato = resolveContatoEfetivo(item)
    const phoneToUse = customPhone !== undefined ? customPhone : contato.telefoneNorm
    const normPhone = normalizeBrWhatsappPhone(phoneToUse)

    if (!normPhone) {
      toast.error(
        `O(a) estudante ${item.aluno.nome} não possui número de WhatsApp válido. Clique no lápis ao lado do telefone para informar.`
      )
      return
    }

    const respToUse = customResp !== undefined ? customResp : contato.nome
    const texto = customText !== undefined ? customText : gerarMensagemParaItem(item, respToUse)
    const url = buildNotasWhatsappUrl(normPhone, texto)

    window.open(url, '_blank', 'noopener,noreferrer')
    registrarEnvio(item, formatBrPhoneDisplay(normPhone), respToUse)
    toast.success(`Abrindo WhatsApp para ${respToUse} (${item.aluno.nome})...`)
  }

  const handleEnviarProximoPendente = () => {
    const nextItem = itensFiltrados.find((item) => {
      const key = buildEnvioKey(item.alunoIdNorm, modo, periodoEfetivo)
      if (enviosMap[key]) return false
      return resolveContatoEfetivo(item).hasValidPhone
    })

    if (!nextItem) {
      toast.info('Não há mais alunos pendentes com WhatsApp válido na lista atual.')
      return
    }

    handleEnviarWhatsappDireto(nextItem)
  }

  const handleAbrirModalIndividual = (item: AvaliacaoAlunoComunicacao) => {
    const contato = resolveContatoEfetivo(item)
    setModalEnvioItem(item)
    setModalRespNameInput(contato.nome)
    setModalPhoneInput(contato.telefoneDisplay || '')
    setModalCustomText(gerarMensagemParaItem(item, contato.nome))
  }

  // Fecha modal individual com Escape
  useEffect(() => {
    if (!modalEnvioItem) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalEnvioItem(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [modalEnvioItem])

  // Item usado na pré-visualização ao vivo do editor de template
  const previewSampleItem = useMemo<AvaliacaoAlunoComunicacao>(() => {
    if (itensFiltrados.length > 0) {
      const safeIdx = Math.min(previewStudentIndex, itensFiltrados.length - 1)
      return itensFiltrados[safeIdx]
    }
    if (todosAlunosEmAlerta.length > 0) {
      return todosAlunosEmAlerta[0]
    }
    return {
      aluno: { id: 'demo', nome: 'Lucas Gabriel Ferreira', matricula: '4421' },
      alunoIdNorm: 'demo',
      turmaId: 'demo',
      turmaNome: turmaFixa?.nome || '1ª SÉRIE - ENSINO MÉDIO',
      segmento: 'Ensino Médio',
      periodoLabel: modo === 'nota_baixa' ? periodoEfetivo : 'Média Anual',
      isAnual: modo !== 'nota_baixa' || periodoEfetivo === 'media_anual',
      disciplinasAlerta: [
        {
          nome: 'MATEMÁTICA',
          notaNum: 5.5,
          notaFormatada: '5,5',
          bimestersResumo: [
            { bimNum: 1, valorStr: '5,0', lancado: true },
            { bimNum: 2, valorStr: '6,0', lancado: true },
            { bimNum: 3, valorStr: '5,5', lancado: true },
            { bimNum: 4, valorStr: '5,5', lancado: true },
          ],
        },
        {
          nome: 'FÍSICA',
          notaNum: 6.0,
          notaFormatada: '6,0',
          bimestersResumo: [
            { bimNum: 1, valorStr: '6,5', lancado: true },
            { bimNum: 2, valorStr: '5,5', lancado: true },
            { bimNum: 3, valorStr: '6,0', lancado: true },
            { bimNum: 4, valorStr: '6,0', lancado: true },
          ],
        },
      ],
      totalDisciplinasAvaliadas: 10,
      mediaGlobal: 6.8,
      contatos: [
        {
          id: 'demo-1',
          nome: 'Ana Paula Ferreira',
          papel: 'Mãe (Pedagógico)',
          telefoneRaw: '67999990000',
          telefoneNorm: '5567999990000',
          telefoneDisplay: '(67) 99999-0000',
          prioridade: 10,
        },
      ],
      contatoPrincipal: {
        id: 'demo-1',
        nome: 'Ana Paula Ferreira',
        papel: 'Mãe (Pedagógico)',
        telefoneRaw: '67999990000',
        telefoneNorm: '5567999990000',
        telefoneDisplay: '(67) 99999-0000',
        prioridade: 10,
      },
      bimestresLancados: [1, 2, 3, 4],
    }
  }, [itensFiltrados, todosAlunosEmAlerta, previewStudentIndex, turmaFixa?.nome, modo, periodoEfetivo])

  const livePreviewMessage = useMemo(() => {
    return gerarMensagemParaItem(previewSampleItem)
  }, [
    previewSampleItem,
    templates,
    modo,
    observacaoPorModo,
    notaMaximaCorte,
    incluirNotaNaMensagem,
    detalharBimestresNaMsg,
    anoLetivo,
    selectedContactByAluno,
    manualPhoneByAluno,
  ])

  const modoMeta = MODOS_COMUNICACAO_META[modo]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, animation: 'fadeIn 0.25s ease' }}>
      {/* ── 1. SELETOR DO TIPO DE COMUNICAÇÃO (NOTAS BAIXAS / RECUPERAÇÃO / EXAME) ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
          gap: 14,
        }}
      >
        {(Object.keys(MODOS_COMUNICACAO_META) as ModoComunicacaoNotas[]).map((mKey) => {
          const meta = MODOS_COMUNICACAO_META[mKey]
          const isSelected = modo === mKey
          const IconComp =
            mKey === 'nota_baixa' ? AlertTriangle : mKey === 'recuperacao' ? RefreshCw : Award
          return (
            <button
              key={mKey}
              type="button"
              onClick={() => setModo(mKey)}
              style={{
                textAlign: 'left',
                padding: '16px 18px',
                borderRadius: 16,
                border: `2px solid ${isSelected ? meta.cor : '#e2e8f0'}`,
                background: isSelected ? meta.corBg : '#ffffff',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 14,
                boxShadow: isSelected
                  ? `0 8px 20px -6px ${meta.cor}33`
                  : '0 1px 3px rgba(15,23,42,0.04)',
              }}
            >
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  background: isSelected ? meta.cor : '#f1f5f9',
                  color: isSelected ? '#ffffff' : '#64748b',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  transition: 'all 0.15s ease',
                }}
              >
                <IconComp size={20} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginBottom: 4,
                  }}
                >
                  <span style={{ fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
                    {meta.titulo}
                  </span>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: 999,
                      background: isSelected ? '#ffffff' : '#f1f5f9',
                      color: isSelected ? meta.cor : '#64748b',
                      border: `1px solid ${isSelected ? meta.corBorder : '#e2e8f0'}`,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {meta.badge}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: '#475569', lineHeight: 1.4 }}>
                  {meta.subtitulo}
                </div>
              </div>
            </button>
          )
        })}
      </div>

      {/* ── 2. BARRA DE CRITÉRIOS E FILTROS ── */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 16,
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          boxShadow: '0 2px 6px rgba(15,23,42,0.03)',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: 12,
            alignItems: 'end',
          }}
        >
          {/* Período */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: 11.5,
                fontWeight: 700,
                color: '#475569',
                marginBottom: 5,
                textTransform: 'uppercase',
                letterSpacing: '0.4px',
              }}
            >
              Base de Cálculo / Período
            </label>
            {modo === 'nota_baixa' ? (
              <select
                className="form-input"
                value={periodoNotaBaixa}
                onChange={(e) => setPeriodoNotaBaixa(e.target.value as PeriodoReferenciaNotas)}
                style={{
                  width: '100%',
                  height: 40,
                  borderRadius: 10,
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  fontSize: 13,
                  fontWeight: 600,
                  color: '#0f172a',
                }}
              >
                <option value="1º Bimestre">1º Bimestre</option>
                <option value="2º Bimestre">2º Bimestre</option>
                <option value="3º Bimestre">3º Bimestre</option>
                <option value="4º Bimestre">4º Bimestre</option>
                <option value="media_anual">Média Anual (Consolidada)</option>
              </select>
            ) : (
              <div
                style={{
                  height: 40,
                  padding: '0 12px',
                  borderRadius: 10,
                  background: modoMeta.corBg,
                  border: `1px solid ${modoMeta.corBorder}`,
                  color: modoMeta.cor,
                  fontSize: 13,
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <Sparkles size={14} />
                Média Anual ({anoLetivo})
              </div>
            )}
          </div>

          {/* Faixa de Nota */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: 11.5,
                fontWeight: 700,
                color: '#475569',
                marginBottom: 5,
                textTransform: 'uppercase',
                letterSpacing: '0.4px',
              }}
            >
              Critério de Nota
            </label>
            <select
              className="form-input"
              value={faixaPreset}
              onChange={(e) => setFaixaPreset(e.target.value as FaixaPreset)}
              style={{
                width: '100%',
                height: 40,
                borderRadius: 10,
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                fontSize: 13,
                fontWeight: 600,
                color: '#0f172a',
              }}
            >
              <option value="abaixo_7">Abaixo de 7,0 (0,0 a 6,9)</option>
              <option value="faixa_5_7">Entre 5,0 e 6,9 (Faixa Exame)</option>
              <option value="abaixo_5">Abaixo de 5,0 (0,0 a 4,9)</option>
              <option value="abaixo_6">Abaixo de 6,0 (0,0 a 5,9)</option>
              <option value="personalizado">Faixa Personalizada...</option>
            </select>
          </div>

          {/* Faixa Personalizada (se selecionada) */}
          {faixaPreset === 'personalizado' && (
            <div style={{ display: 'flex', gap: 8 }}>
              <div style={{ flex: 1 }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#475569',
                    marginBottom: 5,
                  }}
                >
                  De (&gt;=)
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={notaMinCustom}
                  onChange={(e) => setNotaMinCustom(e.target.value)}
                  placeholder="0,0"
                  style={{ height: 40, borderRadius: 10, textAlign: 'center', fontWeight: 700 }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#475569',
                    marginBottom: 5,
                  }}
                >
                  Menor que (&lt;)
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={notaCorteCustom}
                  onChange={(e) => setNotaCorteCustom(e.target.value)}
                  placeholder="7,0"
                  style={{ height: 40, borderRadius: 10, textAlign: 'center', fontWeight: 700 }}
                />
              </div>
            </div>
          )}

          {/* Turma (se não estiver fixa) */}
          {!turmaFixa && (
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: '#475569',
                  marginBottom: 5,
                  textTransform: 'uppercase',
                  letterSpacing: '0.4px',
                }}
              >
                Turma
              </label>
              <select
                className="form-input"
                value={turmaFiltroId}
                onChange={(e) => setTurmaFiltroId(e.target.value)}
                style={{
                  width: '100%',
                  height: 40,
                  borderRadius: 10,
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  fontSize: 13,
                  fontWeight: 600,
                  color: '#0f172a',
                }}
              >
                <option value="todas">Todas as turmas ({turmasDoAno.length})</option>
                {turmasDoAno.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Segmento (se não estiver em turma fixa) */}
          {!turmaFixa && (
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: '#475569',
                  marginBottom: 5,
                  textTransform: 'uppercase',
                  letterSpacing: '0.4px',
                }}
              >
                Segmento
              </label>
              <select
                className="form-input"
                value={segmentoFiltro}
                onChange={(e) => setSegmentoFiltro(e.target.value)}
                style={{
                  width: '100%',
                  height: 40,
                  borderRadius: 10,
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  fontSize: 13,
                  fontWeight: 600,
                  color: '#0f172a',
                }}
              >
                <option value="todos">Todos os segmentos</option>
                {cfgNiveisEnsino.map((n: any) => (
                  <option key={n.id} value={n.nome}>
                    {n.nome}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Status de Envio */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: 11.5,
                fontWeight: 700,
                color: '#475569',
                marginBottom: 5,
                textTransform: 'uppercase',
                letterSpacing: '0.4px',
              }}
            >
              Status de Envio
            </label>
            <select
              className="form-input"
              value={statusFiltro}
              onChange={(e) => setStatusFiltro(e.target.value as any)}
              style={{
                width: '100%',
                height: 40,
                borderRadius: 10,
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                fontSize: 13,
                fontWeight: 600,
                color: '#0f172a',
              }}
            >
              <option value="todos">Todos os status</option>
              <option value="pendentes">Somente Pendentes</option>
              <option value="enviados">Já Enviados</option>
            </select>
          </div>
        </div>

        {/* Linha 2: Busca, Filtro WhatsApp e Toggles */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: 10,
            borderTop: '1px solid #f1f5f9',
          }}
        >
          <div style={{ display: 'flex', gap: 10, flex: '1 1 320px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: '1 1 240px', minWidth: 200 }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#94a3b8',
                }}
              />
              <input
                type="text"
                className="form-input"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar aluno, matrícula ou disciplina (ex: Matemática)..."
                style={{
                  width: '100%',
                  height: 38,
                  paddingLeft: 36,
                  paddingRight: busca ? 30 : 12,
                  borderRadius: 10,
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  fontSize: 13,
                }}
              />
              {busca && (
                <button
                  type="button"
                  onClick={() => setBusca('')}
                  aria-label="Limpar busca"
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    border: 'none',
                    background: 'transparent',
                    color: '#94a3b8',
                    cursor: 'pointer',
                    display: 'flex',
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <select
              className="form-input"
              value={whatsappFiltro}
              onChange={(e) => setWhatsappFiltro(e.target.value as any)}
              style={{
                width: 175,
                height: 38,
                borderRadius: 10,
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              <option value="todos">WhatsApp: Todos</option>
              <option value="com_wpp">Com WhatsApp válido</option>
              <option value="sem_wpp">Sem WhatsApp</option>
            </select>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.5,
                color: '#334155',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={incluirNotaNaMensagem}
                onChange={(e) => setIncluirNotaNaMensagem(e.target.checked)}
                style={{ accentColor: '#2563eb', width: 15, height: 15 }}
              />
              Incluir notas na mensagem
            </label>

            {periodoEfetivo === 'media_anual' && (
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12.5,
                  color: '#334155',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={detalharBimestresNaMsg}
                  onChange={(e) => setDetalharBimestresNaMsg(e.target.checked)}
                  style={{ accentColor: '#2563eb', width: 15, height: 15 }}
                />
                Detalhar notas por bimestre
              </label>
            )}

            <label
              title="Use esta opção se a nota final do bimestre após recuperação estiver na coluna MédGeral"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.5,
                color: '#334155',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={preferirMediaGeralBimestre}
                onChange={(e) => setPreferirMediaGeralBimestre(e.target.checked)}
                style={{ accentColor: '#2563eb', width: 15, height: 15 }}
              />
              Usar MédGeral (pós-Rec)
            </label>

            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.5,
                color: '#64748b',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={incluirInativos}
                onChange={(e) => setIncluirInativos(e.target.checked)}
                style={{ accentColor: '#2563eb', width: 15, height: 15 }}
              />
              Incluir inativos
            </label>
          </div>
        </div>
      </div>

      {/* ── 3. KPIs + AÇÕES PRINCIPAIS ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 12,
        }}
      >
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 14,
            padding: '14px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: modoMeta.corBg,
              color: modoMeta.cor,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Users size={18} />
          </div>
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>
              Alunos Encontrados
            </div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 900,
                color: '#0f172a',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {stats.total}
              <span style={{ fontSize: 11.5, fontWeight: 600, color: '#64748b', marginLeft: 6 }}>
                ({stats.totalDisciplinasAlerta} disc.)
              </span>
            </div>
          </div>
        </div>

        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 14,
            padding: '14px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: '#f3e8ff',
              color: '#7c3aed',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Smartphone size={18} />
          </div>
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>
              Com WhatsApp Válido
            </div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 900,
                color: '#0f172a',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {stats.comWpp}
            </div>
          </div>
        </div>

        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 14,
            padding: '14px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: '#fffbeb',
              color: '#d97706',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Clock size={18} />
          </div>
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>
              Pendentes de Envio
            </div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 900,
                color: '#0f172a',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {stats.pendentes}
            </div>
          </div>
        </div>

        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 14,
            padding: '14px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: '#ecfdf5',
              color: '#059669',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <CheckCircle2 size={18} />
          </div>
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>Já Enviados</div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 900,
                color: '#059669',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {stats.enviados}
            </div>
          </div>
        </div>
      </div>

      {/* Barra de ações rápidas + botão de editor de mensagem */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '12px 16px',
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 14,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setShowTemplateEditor((v) => !v)}
            style={{
              height: 38,
              padding: '0 14px',
              borderRadius: 10,
              border: `1px solid ${showTemplateEditor ? '#2563eb' : '#cbd5e1'}`,
              background: showTemplateEditor ? '#eff6ff' : '#ffffff',
              color: showTemplateEditor ? '#1d4ed8' : '#334155',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
            }}
          >
            <Settings2 size={15} />
            {showTemplateEditor
              ? 'Ocultar Mensagem Predefinida'
              : `Configurar Mensagem Predefinida (${modoMeta.titulo})`}
          </button>

          {!turmaFixa && (
            <button
              type="button"
              onClick={() => refetchBoletins()}
              disabled={fetchingFetchedBoletins}
              style={{
                height: 38,
                padding: '0 12px',
                borderRadius: 10,
                border: '1px solid #e2e8f0',
                background: '#f8fafc',
                color: '#475569',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
              title="Recarregar boletins do servidor"
            >
              <RefreshCw size={14} className={fetchingFetchedBoletins ? 'animate-spin' : ''} />
              Atualizar Notas
            </button>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => exportComunicacoesCsv(itensFiltrados, modo, periodoEfetivo, enviosMap)}
            disabled={itensFiltrados.length === 0}
            style={{
              height: 38,
              padding: '0 14px',
              borderRadius: 10,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#334155',
              fontSize: 13,
              fontWeight: 700,
              cursor: itensFiltrados.length === 0 ? 'not-allowed' : 'pointer',
              opacity: itensFiltrados.length === 0 ? 0.5 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
            }}
          >
            <FileSpreadsheet size={15} />
            Exportar Lista (CSV)
          </button>

          <button
            type="button"
            onClick={handleEnviarProximoPendente}
            disabled={stats.pendentesComWpp === 0}
            style={{
              height: 38,
              padding: '0 18px',
              borderRadius: 10,
              border: 'none',
              background:
                stats.pendentesComWpp === 0
                  ? '#94a3b8'
                  : 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
              color: '#ffffff',
              fontSize: 13,
              fontWeight: 800,
              cursor: stats.pendentesComWpp === 0 ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              boxShadow:
                stats.pendentesComWpp === 0 ? 'none' : '0 4px 12px rgba(22, 163, 74, 0.25)',
            }}
          >
            <Send size={15} />
            Enviar Próximo Pendente ({stats.pendentesComWpp})
          </button>
        </div>
      </div>

      {/* ── 4. EDITOR DE MENSAGEM PREDEFINIDA + PRÉ-VISUALIZAÇÃO WHATSAPP AO VIVO ── */}
      {showTemplateEditor && (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #bfdbfe',
            borderRadius: 18,
            padding: 20,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: 20,
            boxShadow: '0 8px 24px -8px rgba(37, 99, 235, 0.12)',
          }}
        >
          {/* Coluna Esquerda: Editor */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
                  Mensagem Predefinida: {modoMeta.titulo}
                </div>
                <div style={{ fontSize: 12, color: '#64748b' }}>
                  Clique nas variáveis para inserir automaticamente os dados e as disciplinas do aluno.
                </div>
              </div>
              <button
                type="button"
                onClick={handleRestoreDefaultTemplate}
                style={{
                  padding: '5px 10px',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  color: '#475569',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <RotateCcw size={12} />
                Restaurar Padrão
              </button>
            </div>

            {/* Observação / Datas das provas */}
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#334155',
                  marginBottom: 4,
                }}
              >
                Datas / Informações adicionais para {modoMeta.titulo} (opcional — injeta em{' '}
                <code>{'{observacao_bloco}'}</code>)
              </label>
              <input
                type="text"
                className="form-input"
                value={observacaoPorModo[modo]}
                onChange={(e) =>
                  setObservacaoPorModo((prev) => ({ ...prev, [modo]: e.target.value }))
                }
                placeholder={
                  modo === 'recuperacao'
                    ? 'Ex: Provas de Recuperação de 15/12 a 19/12, às 07h30.'
                    : modo === 'exame'
                      ? 'Ex: Exame Final nos dias 22/12 e 23/12 conforme calendário.'
                      : 'Ex: Plantão de dúvidas toda terça-feira às 14h.'
                }
                style={{
                  width: '100%',
                  height: 38,
                  borderRadius: 10,
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  fontSize: 12.5,
                }}
              />
            </div>

            {/* Chips de Variáveis */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {VARIAVEIS_TEMPLATE_NOTAS.map((v) => (
                <button
                  key={v.tag}
                  type="button"
                  onClick={() => insertVariableAtCursor(v.tag)}
                  title={v.desc}
                  style={{
                    padding: '4px 9px',
                    borderRadius: 8,
                    border: '1px solid #dbeafe',
                    background: '#eff6ff',
                    color: '#1d4ed8',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {v.tag}
                </button>
              ))}
            </div>

            <textarea
              ref={textareaRef}
              value={templates[modo]}
              onChange={(e) =>
                setTemplates((prev) => ({ ...prev, [modo]: e.target.value }))
              }
              rows={9}
              style={{
                width: '100%',
                padding: 12,
                borderRadius: 12,
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                fontSize: 13,
                lineHeight: 1.5,
                color: '#0f172a',
                fontFamily: 'inherit',
                resize: 'vertical',
              }}
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={handleSaveTemplateConfig}
                disabled={savingTemplate}
                style={{
                  height: 38,
                  padding: '0 18px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#2563eb',
                  color: '#ffffff',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: savingTemplate ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                }}
              >
                {savingTemplate ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Save size={14} />
                )}
                Salvar Modelo para a Equipe
              </button>
            </div>
          </div>

          {/* Coluna Direita: Preview Estilo WhatsApp */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a' }}>
                Pré-visualização Real (WhatsApp)
              </div>
              {itensFiltrados.length > 1 && (
                <select
                  value={Math.min(previewStudentIndex, itensFiltrados.length - 1)}
                  onChange={(e) => setPreviewStudentIndex(Number(e.target.value))}
                  style={{
                    fontSize: 11.5,
                    padding: '4px 8px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    maxWidth: 220,
                  }}
                >
                  {itensFiltrados.slice(0, 30).map((it, idx) => (
                    <option key={it.alunoIdNorm} value={idx}>
                      Simular: {it.aluno.nome}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div
              style={{
                flex: 1,
                background: '#efeae2',
                borderRadius: 16,
                border: '1px solid #d6d3cd',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div
                style={{
                  background: '#075e54',
                  color: '#ffffff',
                  padding: '10px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: 'rgba(255,255,255,0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    fontWeight: 800,
                  }}
                >
                  CI
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>
                    {resolveContatoEfetivo(previewSampleItem).nome}
                  </div>
                  <div style={{ fontSize: 11, opacity: 0.85 }}>
                    {resolveContatoEfetivo(previewSampleItem).telefoneDisplay ||
                      '(sem número cadastrado)'}
                  </div>
                </div>
              </div>

              <div style={{ padding: 14, flex: 1 }}>
                <div
                  style={{
                    background: '#d9fdd3',
                    color: '#111b21',
                    padding: '10px 14px',
                    borderRadius: '12px 2px 12px 12px',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
                    fontSize: 12.5,
                    lineHeight: 1.5,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {livePreviewMessage}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 5. LISTAGEM DE ALUNOS COM NOTAS BAIXAS / RECUPERAÇÃO / EXAME ── */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 16,
          overflow: 'hidden',
          boxShadow: '0 4px 6px -1px rgba(0,0,0,0.04)',
        }}
      >
        {loadingBoletins ? (
          <div
            style={{
              padding: '56px 24px',
              textAlign: 'center',
              color: '#64748b',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <Loader2 size={28} className="animate-spin" color="#2563eb" />
            <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
              Analisando boletins e calculando médias de {anoLetivo}...
            </div>
            <div style={{ fontSize: 12.5 }}>
              Verificando disciplinas abaixo da média e contatos dos responsáveis.
            </div>
          </div>
        ) : itensFiltrados.length === 0 ? (
          <div style={{ padding: '56px 24px', textAlign: 'center', color: '#64748b' }}>
            <CheckCircle2
              size={38}
              color="#10b981"
              style={{ margin: '0 auto 12px auto', display: 'block' }}
            />
            <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a', marginBottom: 6 }}>
              Nenhum aluno encontrado para este critério
            </div>
            <div style={{ fontSize: 13, maxWidth: 460, margin: '0 auto' }}>
              Nenhum estudante apresentou notas na faixa{' '}
              <strong>
                {formatNotaPtBr(notaMinimaFaixa, 1)} a{' '}
                {formatNotaPtBr(Math.max(0, notaMaximaCorte - 0.1), 1)}
              </strong>{' '}
              em <strong>{periodoEfetivo === 'media_anual' ? 'Média Anual' : periodoEfetivo}</strong>{' '}
              com os filtros atuais.
            </div>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Lista de comunicações por aluno">
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                textAlign: 'left',
                minWidth: 920,
              }}
            >
              <thead>
                <tr
                  style={{
                    background: '#f8fafc',
                    borderBottom: '1px solid #e2e8f0',
                    fontSize: 11.5,
                    fontWeight: 800,
                    color: '#475569',
                    textTransform: 'uppercase',
                    letterSpacing: '0.4px',
                  }}
                >
                  <th style={{ padding: '14px 18px' }}>Aluno / Turma</th>
                  <th style={{ padding: '14px 16px' }}>
                    Disciplinas ({periodoEfetivo === 'media_anual' ? 'Média Anual' : periodoEfetivo})
                  </th>
                  <th style={{ padding: '14px 16px', width: 255 }}>Responsável / WhatsApp</th>
                  <th style={{ padding: '14px 14px', width: 135 }}>Status</th>
                  <th style={{ padding: '14px 18px', textAlign: 'right', width: 245 }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {itensFiltrados.map((item) => {
                  const key = buildEnvioKey(item.alunoIdNorm, modo, periodoEfetivo)
                  const envio = enviosMap[key]
                  const contato = resolveContatoEfetivo(item)
                  const isEditingPhone = editingPhoneAlunoId === item.alunoIdNorm

                  return (
                    <tr
                      key={item.alunoIdNorm}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        background: envio ? '#f0fdf455' : '#ffffff',
                        transition: 'background 0.15s ease',
                      }}
                    >
                      {/* Aluno e Turma */}
                      <td style={{ padding: '14px 18px', verticalAlign: 'top' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                          <div
                            style={{
                              width: 38,
                              height: 38,
                              borderRadius: 10,
                              background: modoMeta.corBg,
                              color: modoMeta.cor,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 13,
                              fontWeight: 800,
                              flexShrink: 0,
                            }}
                          >
                            {getInitials(item.aluno.nome)}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
                              {item.aluno.nome}
                            </div>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                flexWrap: 'wrap',
                                marginTop: 2,
                                fontSize: 11.5,
                                color: '#64748b',
                              }}
                            >
                              <span
                                style={{
                                  background: '#eff6ff',
                                  color: '#1d4ed8',
                                  padding: '1px 7px',
                                  borderRadius: 6,
                                  fontWeight: 700,
                                }}
                              >
                                {item.turmaNome}
                              </span>
                              <span>Mat: {item.aluno.matricula || item.aluno.id}</span>
                              <span>
                                • Méd. Global:{' '}
                                <strong style={{ color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
                                  {formatNotaPtBr(item.mediaGlobal, 1)}
                                </strong>
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Disciplinas em Alerta */}
                      <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {item.disciplinasAlerta.map((d) => {
                            const isCritico = d.notaNum < 5.0
                            const bimsTitle =
                              d.bimestersResumo && d.bimestersResumo.length > 0
                                ? d.bimestersResumo
                                    .filter((b) => b.lancado)
                                    .map((b) => `${b.bimNum}º Bim: ${b.valorStr}`)
                                    .join(' | ')
                                : undefined
                            return (
                              <span
                                key={d.nome}
                                title={bimsTitle}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  padding: '4px 9px',
                                  borderRadius: 8,
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  background: isCritico ? '#fef2f2' : '#fffbeb',
                                  color: isCritico ? '#b91c1c' : '#b45309',
                                  border: `1px solid ${isCritico ? '#fecaca' : '#fde68a'}`,
                                  fontVariantNumeric: 'tabular-nums',
                                }}
                              >
                                <span>{d.nome}</span>
                                <span
                                  style={{
                                    padding: '1px 5px',
                                    borderRadius: 5,
                                    background: isCritico ? '#fee2e2' : '#fef3c7',
                                    fontWeight: 900,
                                  }}
                                >
                                  {d.notaFormatada}
                                </span>
                              </span>
                            )
                          })}
                        </div>
                        {item.isAnual && (
                          <div style={{ fontSize: 11, color: '#64748b', marginTop: 5 }}>
                            Base: {item.bimestresLancados.map((b) => `${b}ºB`).join(', ')} (
                            {item.disciplinasAlerta.length} de {item.totalDisciplinasAvaliadas}{' '}
                            disciplinas)
                          </div>
                        )}
                      </td>

                      {/* Responsável e WhatsApp */}
                      <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                        {isEditingPhone ? (
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input
                              type="text"
                              className="form-input"
                              value={editingPhoneValue}
                              onChange={(e) => setEditingPhoneValue(e.target.value)}
                              placeholder="(67) 99999-9999"
                              style={{ height: 32, fontSize: 12, padding: '0 8px' }}
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setManualPhoneByAluno((prev) => ({
                                  ...prev,
                                  [item.alunoIdNorm]: editingPhoneValue,
                                }))
                                setEditingPhoneAlunoId(null)
                                toast.success('Número atualizado para o envio!')
                              }}
                              title="Confirmar número"
                              style={{
                                width: 30,
                                height: 30,
                                borderRadius: 8,
                                border: 'none',
                                background: '#16a34a',
                                color: '#fff',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              <Check size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPhoneAlunoId(null)}
                              title="Cancelar"
                              style={{
                                width: 30,
                                height: 30,
                                borderRadius: 8,
                                border: '1px solid #cbd5e1',
                                background: '#fff',
                                color: '#64748b',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              <X size={14} />
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {item.contatos.length > 1 && !manualPhoneByAluno[item.alunoIdNorm] ? (
                              <select
                                value={
                                  selectedContactByAluno[item.alunoIdNorm] ||
                                  item.contatoPrincipal?.id ||
                                  ''
                                }
                                onChange={(e) =>
                                  setSelectedContactByAluno((prev) => ({
                                    ...prev,
                                    [item.alunoIdNorm]: e.target.value,
                                  }))
                                }
                                style={{
                                  width: '100%',
                                  padding: '5px 8px',
                                  borderRadius: 8,
                                  border: '1px solid #cbd5e1',
                                  background: '#f8fafc',
                                  fontSize: 12,
                                  fontWeight: 600,
                                  color: '#0f172a',
                                }}
                              >
                                {item.contatos.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.papel}: {c.nome} ({c.telefoneDisplay})
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <div>
                                <div
                                  style={{
                                    fontSize: 12.5,
                                    fontWeight: 700,
                                    color: '#0f172a',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    maxWidth: 215,
                                  }}
                                >
                                  {contato.nome}
                                </div>
                                <div style={{ fontSize: 11, color: '#64748b' }}>
                                  {contato.papel}
                                </div>
                              </div>
                            )}

                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span
                                style={{
                                  fontSize: 12,
                                  fontWeight: 700,
                                  color: contato.hasValidPhone ? '#059669' : '#dc2626',
                                  fontVariantNumeric: 'tabular-nums',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                <Phone size={11} />
                                {contato.hasValidPhone
                                  ? contato.telefoneDisplay
                                  : 'Sem WhatsApp'}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPhoneAlunoId(item.alunoIdNorm)
                                  setEditingPhoneValue(contato.telefoneDisplay || '')
                                }}
                                title="Editar/informar telefone"
                                style={{
                                  border: 'none',
                                  background: '#f1f5f9',
                                  color: '#475569',
                                  borderRadius: 6,
                                  padding: '2px 6px',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 3,
                                  fontSize: 10.5,
                                  fontWeight: 600,
                                }}
                              >
                                <Edit3 size={10} />
                                Editar
                              </button>
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Status de Envio */}
                      <td style={{ padding: '14px 14px', verticalAlign: 'top' }}>
                        <button
                          type="button"
                          onClick={() => handleToggleStatusEnvio(item)}
                          title="Clique para alternar entre Pendente e Enviado"
                          style={{
                            padding: '5px 10px',
                            borderRadius: 999,
                            border: `1px solid ${envio ? '#bbf7d0' : '#fde68a'}`,
                            background: envio ? '#dcfce7' : '#fffbeb',
                            color: envio ? '#15803d' : '#b45309',
                            fontSize: 11.5,
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          {envio ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                          {envio ? 'Enviado' : 'Pendente'}
                        </button>
                        {envio && (
                          <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 4 }}>
                            {new Date(envio.enviadoEm).toLocaleDateString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                            })}{' '}
                            às{' '}
                            {new Date(envio.enviadoEm).toLocaleTimeString('pt-BR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        )}
                      </td>

                      {/* Ações */}
                      <td style={{ padding: '14px 18px', verticalAlign: 'top', textAlign: 'right' }}>
                        <div
                          style={{
                            display: 'inline-flex',
                            gap: 6,
                            alignItems: 'center',
                            justifyContent: 'flex-end',
                            flexWrap: 'wrap',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onOpenBoletimModal(
                                {
                                  ...item.aluno,
                                  turmaDisplay: item.turmaNome,
                                },
                                periodoEfetivo === 'media_anual'
                                  ? 'media_anual'
                                  : Number(periodoEfetivo.match(/\d+/)?.[0] || 1)
                              )
                            }
                            title="Ver boletim completo do aluno"
                            style={{
                              height: 34,
                              padding: '0 10px',
                              borderRadius: 9,
                              border: '1px solid #dbeafe',
                              background: '#eff6ff',
                              color: '#1d4ed8',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <Eye size={13} />
                            Boletim
                          </button>

                          <button
                            type="button"
                            onClick={() => handleAbrirModalIndividual(item)}
                            title="Ver e editar mensagem antes de enviar"
                            style={{
                              height: 34,
                              padding: '0 10px',
                              borderRadius: 9,
                              border: '1px solid #cbd5e1',
                              background: '#ffffff',
                              color: '#334155',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <MessageCircle size={13} />
                            Prévia
                          </button>

                          <button
                            type="button"
                            onClick={() => handleEnviarWhatsappDireto(item)}
                            disabled={!contato.hasValidPhone}
                            title={
                              contato.hasValidPhone
                                ? `Enviar para ${contato.telefoneDisplay}`
                                : 'Cadastre ou edite um número de WhatsApp válido'
                            }
                            style={{
                              height: 34,
                              padding: '0 12px',
                              borderRadius: 9,
                              border: 'none',
                              background: contato.hasValidPhone
                                ? envio
                                  ? '#059669'
                                  : '#16a34a'
                                : '#cbd5e1',
                              color: '#ffffff',
                              fontSize: 12,
                              fontWeight: 800,
                              cursor: contato.hasValidPhone ? 'pointer' : 'not-allowed',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                            }}
                          >
                            <Send size={13} />
                            {envio ? 'Reenviar' : 'Enviar'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── 6. MODAL INDIVIDUAL DE PRÉVIA / EDIÇÃO DA MENSAGEM ── */}
      {modalEnvioItem && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(6px)',
            zIndex: 2500,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setModalEnvioItem(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-wpp-individual-title"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#ffffff',
              width: '100%',
              maxWidth: 600,
              borderRadius: 22,
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '90vh',
            }}
          >
            <div
              style={{
                background: 'linear-gradient(135deg, #075e54 0%, #128c7e 100%)',
                padding: '18px 24px',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.85, textTransform: 'uppercase' }}>
                  Comunicação Individual • {modoMeta.titulo}
                </div>
                <h3
                  id="modal-wpp-individual-title"
                  style={{ margin: 0, fontSize: 18, fontWeight: 800 }}
                >
                  {modalEnvioItem.aluno.nome}
                </h3>
                <div style={{ fontSize: 12, opacity: 0.9 }}>{modalEnvioItem.turmaNome}</div>
              </div>
              <button
                type="button"
                onClick={() => setModalEnvioItem(null)}
                aria-label="Fechar"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: 'none',
                  background: 'rgba(255,255,255,0.18)',
                  color: '#ffffff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={17} />
              </button>
            </div>

            <div
              style={{
                padding: 20,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                overflowY: 'auto',
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: 12,
                }}
              >
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: '#475569',
                      marginBottom: 4,
                    }}
                  >
                    Destinatário
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    value={modalRespNameInput}
                    onChange={(e) => {
                      const nextName = e.target.value
                      setModalRespNameInput(nextName)
                      setModalCustomText(gerarMensagemParaItem(modalEnvioItem, nextName))
                    }}
                    style={{ height: 38, borderRadius: 10, fontSize: 13 }}
                  />
                </div>
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: '#475569',
                      marginBottom: 4,
                    }}
                  >
                    WhatsApp (com DDD)
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    value={modalPhoneInput}
                    onChange={(e) => setModalPhoneInput(e.target.value)}
                    placeholder="(67) 99999-9999"
                    style={{ height: 38, borderRadius: 10, fontSize: 13 }}
                  />
                </div>
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: '#475569',
                    marginBottom: 4,
                  }}
                >
                  Mensagem (você pode ajustar livremente antes de enviar)
                </label>
                <textarea
                  value={modalCustomText}
                  onChange={(e) => setModalCustomText(e.target.value)}
                  rows={11}
                  style={{
                    width: '100%',
                    padding: 12,
                    borderRadius: 12,
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    fontSize: 13,
                    lineHeight: 1.5,
                    color: '#0f172a',
                    fontFamily: 'inherit',
                  }}
                />
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(modalCustomText)
                    toast.success('Mensagem copiada para a área de transferência!')
                  }}
                  style={{
                    height: 40,
                    padding: '0 14px',
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#334155',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Copy size={14} />
                  Copiar Texto
                </button>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => setModalEnvioItem(null)}
                    style={{
                      height: 40,
                      padding: '0 16px',
                      borderRadius: 10,
                      border: '1px solid #e2e8f0',
                      background: '#ffffff',
                      color: '#475569',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const norm = normalizeBrWhatsappPhone(modalPhoneInput)
                      if (!norm) {
                        toast.error('Informe um número de WhatsApp válido com DDD.')
                        return
                      }
                      setManualPhoneByAluno((prev) => ({
                        ...prev,
                        [modalEnvioItem.alunoIdNorm]: modalPhoneInput,
                      }))
                      handleEnviarWhatsappDireto(
                        modalEnvioItem,
                        modalCustomText,
                        norm,
                        modalRespNameInput
                      )
                      setModalEnvioItem(null)
                    }}
                    style={{
                      height: 40,
                      padding: '0 18px',
                      borderRadius: 10,
                      border: 'none',
                      background: '#16a34a',
                      color: '#ffffff',
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                    }}
                  >
                    <Send size={14} />
                    Abrir no WhatsApp
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

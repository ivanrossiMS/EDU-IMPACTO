'use client'

import React, { useState, useMemo, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Calculator, Sparkles, MessageSquare, Copy, Send, Check,
  Printer, Layers, DollarSign, Calendar,
  Percent, ArrowRight, ShieldCheck, CheckCircle2,
  FileSpreadsheet, Award, BookOpen,
  Search, HeartHandshake, Phone, User,
  CheckCheck, GraduationCap, ChevronRight, HelpCircle,
  Clock, ArrowUpRight, Sparkle, Tag, RotateCcw, X, Loader2,
  Users, UserCheck, Settings, Save, Edit3, Plus, Trash2, CheckSquare,
  Camera, Download, FileText, Utensils, CreditCard
} from 'lucide-react'
import { useApp } from '@/lib/context'
import { useConfigDb } from '@/lib/useConfigDb'
import AmpliacaoPeriodoTab from './components/AmpliacaoPeriodoTab'
import ConfiguracoesAnoTab from './components/ConfiguracoesAnoTab'
import {
  CampanhaEtapaConfig,
  ResponsavelOption,
  SerieConfig,
  StudentSearchResult,
  ValoresAnoConfig,
  ValoresWhatsAppTemplate,
} from './types'
import {
  CAMPANHA_TEMAS,
  DEFAULT_VALORES_TEMPLATES,
  buildDefaultConfig2027,
  buildEmptyAnoConfig,
  getDefaultMaterialIdsForSeriesDynamic,
  interpolateWhatsAppTemplate,
  resolveCampanhaDefaultMeses,
} from './defaults'

export type { ResponsavelOption, StudentSearchResult, ValoresWhatsAppTemplate }

type SeriePricing = SerieConfig

function formatPhoneNumber(val: any): string {
  if (!val) return ''
  const digits = String(val).replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length <= 2) return `(${digits}`
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`
}

function detectSerieIdFromTurma(turmaOrSerie: string, seriesList: SeriePricing[] = []): string | null {
  if (!turmaOrSerie) return null
  const t = turmaOrSerie.toLowerCase()

  // 1. Tenta palavras-chave configuradas em cada série do ano letivo
  for (const s of seriesList) {
    if (Array.isArray(s.keywordsAutoDetect) && s.keywordsAutoDetect.length > 0) {
      if (s.keywordsAutoDetect.some(kw => kw && t.includes(kw.toLowerCase()))) {
        return s.id
      }
    }
  }

  // 2. Fallback por padrão de nomenclatura legado
  if (t.includes('integral')) return seriesList.find(s => s.id === 'integral' || s.nome.toLowerCase().includes('integral'))?.id || 'integral'
  if (t.includes('intermed')) return seriesList.find(s => s.id === 'intermediario' || s.nome.toLowerCase().includes('intermed'))?.id || 'intermediario'
  if (t.includes('3ª série') || t.includes('3a serie') || t.includes('terceir') || t.includes('3º em') || t.includes('3º médio') || t.includes('vestibular')) return 'em-3'
  if (t.includes('1ª série') || t.includes('1a serie') || t.includes('1º em') || t.includes('1º médio') ||
      t.includes('2ª série') || t.includes('2a serie') || t.includes('2º em') || t.includes('2º médio') ||
      t.includes('1ª e 2ª') || t.includes('1a e 2a') || t.includes('médio') || t.includes('medio')) return 'em-1-2'
  if (t.includes('6º') || t.includes('7º') || t.includes('8º') || t.includes('9º') ||
      t.includes('6o') || t.includes('7o') || t.includes('8o') || t.includes('9o') ||
      t.includes('fund 2') || t.includes('fundamental 2') || t.includes('fundamental ii')) return 'fund-2'
  if (t.includes('1º') || t.includes('2º') || t.includes('3º') || t.includes('4º') || t.includes('5º') ||
      t.includes('1o') || t.includes('2o') || t.includes('3o') || t.includes('4o') || t.includes('5o') ||
      t.includes('fund 1') || t.includes('fundamental 1') || t.includes('fundamental i')) return 'fund-1'
  if (t.includes('infantil') || t.includes('n3') || t.includes('n4') || t.includes('n5') || t.includes('nível 3') || t.includes('nível 4') || t.includes('nível 5')) return 'ed-infantil'
  if (t.includes('n1') || t.includes('n2') || t.includes('maternal') || t.includes('berçario') || t.includes('bercario') || t.includes('baby') || t.includes('berçário') || t.includes('nível 1') || t.includes('nível 2')) return 'villa-baby-n1'
  return null
}

const formatListWithAnd = (items: string[]) => {
  if (items.length === 0) return ''
  if (items.length === 1) return items[0]
  if (items.length === 2) return `${items[0]} e ${items[1]}`
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`
}

interface PropostaBadgeProps {
  children: React.ReactNode
  icon?: React.ReactNode
  bg?: string
  border?: string
  color?: string
  fontSize?: number | string
  fontWeight?: number | string
  minHeight?: number | string
  padding?: string
  borderRadius?: number | string
  style?: React.CSSProperties
  className?: string
}

function PropostaBadge({
  children,
  icon,
  bg = '#f1f5f9',
  border,
  color = '#475569',
  fontSize = 10,
  fontWeight = 800,
  minHeight,
  padding = '3px 8px',
  borderRadius = 6,
  style,
  className = ''
}: PropostaBadgeProps) {
  return (
    <span
      className={`proposta-badge ${className}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        verticalAlign: 'middle',
        boxSizing: 'border-box',
        whiteSpace: 'nowrap',
        lineHeight: 1,
        background: bg,
        border: border ? `1px solid ${border}` : 'none',
        borderRadius,
        padding,
        color,
        fontSize,
        fontWeight,
        flexShrink: 0,
        minHeight: minHeight ?? 'auto',
        ...style
      }}
    >
      {icon && (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            marginRight: 4,
            lineHeight: 1
          }}
        >
          {icon}
        </span>
      )}
      <span
        style={{
          display: 'inline-block',
          textAlign: 'center',
          lineHeight: 1.15,
          whiteSpace: 'nowrap'
        }}
      >
        {children}
      </span>
    </span>
  )
}

export default function ValoresPage() {
  const { currentUser } = useApp()
  const currentUserName = currentUser?.nome || currentUser?.email || 'Administrador'

  const [activeTab, setActiveTab] = useState<'simulador' | 'tabela-matriculas' | 'matriz-mensalidades' | 'ampliacao-periodo' | 'servicos' | 'configuracoes'>('simulador')
  const [anoLetivo, setAnoLetivo] = useState<string>('2027')
  const [configIsDirty, setConfigIsDirty] = useState<boolean>(false)

  // Anos Letivos criados no sistema (Supabase) via useConfigDb
  const { data: dbCalendario = [] } = useConfigDb<any>('cfgCalendarioLetivo')
  const { data: dbValoresPorAno = [], setData: setDbValoresPorAno, loading: loadingValoresAno } = useConfigDb<ValoresAnoConfig>('cfgValoresPorAno')
  const { data: dbTemplatesLegacy = [], loading: loadingTemplatesLegacy } = useConfigDb<ValoresWhatsAppTemplate>('cfgWhatsAppValores')
  const { data: globalConvenios = [] } = useConfigDb<any>('cfgConvenios')

  const anosDisponiveis = useMemo(() => {
    if (!dbCalendario || dbCalendario.length === 0) {
      return ['2027', '2026'] // Fallback seguro caso banco esteja carregando
    }
    const anosSet = new Set<string>()
    for (const c of dbCalendario) {
      const a = String(c?.ano || '').trim()
      if (a) anosSet.add(a)
    }
    if (anosSet.size === 0) return ['2027']
    // Ordenação decrescente: o ano mais recente primeiro (ex: 2027, 2026)
    return Array.from(anosSet).sort((a, b) => Number(b) - Number(a))
  }, [dbCalendario])

  // Garante que o ano selecionado existe entre os anos criados no sistema
  useEffect(() => {
    if (anosDisponiveis.length > 0 && !anosDisponiveis.includes(anoLetivo)) {
      if (anosDisponiveis.includes('2027')) {
        setAnoLetivo('2027')
      } else {
        setAnoLetivo(anosDisponiveis[0])
      }
    }
  }, [anosDisponiveis, anoLetivo])

  // Migração / Seed único e seguro para 2027 preservando templates legados de cfgWhatsAppValores
  const seeded2027Ref = useRef(false)
  useEffect(() => {
    if (loadingValoresAno || loadingTemplatesLegacy || seeded2027Ref.current) return
    const has2027 = dbValoresPorAno.some(c => String(c.ano) === '2027')
    seeded2027Ref.current = true
    if (!has2027) {
      const seed = buildDefaultConfig2027(dbTemplatesLegacy.length > 0 ? dbTemplatesLegacy : undefined)
      setDbValoresPorAno(prev => {
        if (prev.some(c => String(c.ano) === '2027')) return prev
        return [...prev, seed]
      })
    }
  }, [loadingValoresAno, loadingTemplatesLegacy, dbValoresPorAno, dbTemplatesLegacy, setDbValoresPorAno])

  const allConfigs = useMemo<ValoresAnoConfig[]>(() => {
    const has2027 = dbValoresPorAno.some(c => String(c.ano) === '2027')
    if (has2027) return dbValoresPorAno
    return [...dbValoresPorAno, buildDefaultConfig2027(dbTemplatesLegacy.length > 0 ? dbTemplatesLegacy : undefined)]
  }, [dbValoresPorAno, dbTemplatesLegacy])

  const currentAnoConfig = useMemo<ValoresAnoConfig | null>(() => {
    const found = dbValoresPorAno.find(c => String(c.ano) === String(anoLetivo))
    if (found) return found
    if (String(anoLetivo) === '2027') {
      return buildDefaultConfig2027(dbTemplatesLegacy.length > 0 ? dbTemplatesLegacy : undefined)
    }
    return null
  }, [dbValoresPorAno, anoLetivo, dbTemplatesLegacy])

  const handleSaveAnoConfig = (newCfg: ValoresAnoConfig) => {
    setDbValoresPorAno(prev => {
      const exists = prev.some(c => String(c.ano) === String(newCfg.ano))
      if (exists) {
        return prev.map(c => (String(c.ano) === String(newCfg.ano) ? newCfg : c))
      }
      return [...prev, newCfg]
    })
  }

  const handleSelectAnoLetivo = (nextAno: string) => {
    if (nextAno === anoLetivo) return
    if (configIsDirty && activeTab === 'configuracoes') {
      if (!confirm(`Existem alterações não salvas nas configurações de ${anoLetivo}. Deseja trocar para ${nextAno} e descartar essas alterações?`)) {
        return
      }
      setConfigIsDirty(false)
    }
    setAnoLetivo(nextAno)
  }

  const handleSelectMainTab = (tabId: typeof activeTab) => {
    if (tabId === activeTab) return
    if (configIsDirty && activeTab === 'configuracoes') {
      if (!confirm(`Existem alterações não salvas nas configurações de ${anoLetivo}. Deseja sair da aba e descartar essas alterações?`)) {
        return
      }
      setConfigIsDirty(false)
    }
    setActiveTab(tabId)
  }

  // Entidades derivadas dinamicamente do Ano Letivo selecionado
  const seriesList = useMemo<SeriePricing[]>(() => {
    return [...(currentAnoConfig?.series || [])]
      .filter(s => s.ativo !== false)
      .sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99))
  }, [currentAnoConfig])

  const hasData = seriesList.length > 0

  const etapasAtivas = useMemo<CampanhaEtapaConfig[]>(() => {
    return [...(currentAnoConfig?.campanha?.etapas || [])]
      .filter(e => e.ativo !== false)
      .sort((a, b) => a.ordem - b.ordem)
  }, [currentAnoConfig])

  const maxParcelasCampanha = currentAnoConfig?.campanha?.maxParcelasGeral || 5
  const nomeCampanha = currentAnoConfig?.campanha?.nomeCampanha || 'Campanha de Matrícula Antecipada'
  const desmarcarMesesPassados = currentAnoConfig?.campanha?.desmarcarMesesPassados !== false

  const ANTECIPACAO_REGRAS = useMemo(() => {
    if (etapasAtivas.length === 0) return []
    const maxAVista = Math.max(...etapasAtivas.map(e => e.aVistaPct), 0)
    const maxParc = Math.max(...etapasAtivas.map(e => e.parceladoPct), 0)
    const mapped = etapasAtivas.map(e => {
      const tema = CAMPANHA_TEMAS[e.corTema] || CAMPANHA_TEMAS.slate
      return {
        ...e,
        corBg: tema.corBg,
        corBorder: tema.corBorder,
        corText: tema.corText,
      }
    })
    if (etapasAtivas.length > 1) {
      mapped.push({
        id: 'etapa-todas',
        mes: 'Todas',
        labelProposta: 'Todas',
        mesCalendario: null,
        tag: 'Cronograma Geral',
        aVistaPct: maxAVista,
        parceladoPct: maxParc,
        maxParcelas: maxParcelasCampanha,
        destaque: 'Todas as Opções',
        descricao: etapasAtivas.map(e => e.mes.slice(0, 3)).join(', '),
        corTema: 'slate',
        ordem: 999,
        ativo: true,
        corBg: '#fdf4ff',
        corBorder: '#f0abfc',
        corText: '#86198f',
      })
    }
    return mapped
  }, [etapasAtivas, maxParcelasCampanha])

  const OPCOES_MATERIAIS = useMemo(() => {
    return (currentAnoConfig?.servicos?.materiais || []).filter(m => m.ativo !== false)
  }, [currentAnoConfig])

  const MAX_PARCELAS_MATERIAL = currentAnoConfig?.servicos?.maxParcelasMaterial || 10
  const CONVENIOS = useMemo(() => {
    return (currentAnoConfig?.descontos?.convenios || []).filter(c => c.ativo !== false)
  }, [currentAnoConfig])
  const descontoAtalhos = currentAnoConfig?.descontos?.atalhos || []
  const maxSliderPct = currentAnoConfig?.descontos?.maxSliderPct ?? 50
  const gradeColunas = currentAnoConfig?.descontos?.gradeColunas || []
  const diariasList = useMemo(() => (currentAnoConfig?.servicos?.diarias || []).filter(d => d.ativo !== false), [currentAnoConfig])
  const dpConfig = currentAnoConfig?.servicos?.dp || { ativo: true, valorPorMateria: 300, maxMaterias: 3, descricao: 'Dependência curricular' }
  const extrasConfig = currentAnoConfig?.servicos?.extracurriculares || { ativo: true, valorMensal: 180, frequenciaTexto: '2 aulas por semana', observacao: '', modalidades: [] }
  const idadesCorteConfig = currentAnoConfig?.servicos?.idadesCorte || { dataCorteTexto: `31/03/${anoLetivo}`, itens: [] }
  const propostaConfig = currentAnoConfig?.proposta || {
    nomeInstituicao: 'Colégio Impacto',
    subtituloProposta: 'Orçamento Comercial',
    seloProposta: 'Proposta Oficial',
    observacaoTabelaMatriculas: 'COMO LER A TABELA: Anuidade = 12 mensalidades. Descontos sobre uma mensalidade, usada como base da matrícula.',
    observacaoGradeMensalidades: 'Cada percentual é aplicado separadamente sobre a mensalidade original. Valores válidos para pagamento até o vencimento.',
  }

  const templates = useMemo(() => {
    if (currentAnoConfig?.templatesWhatsApp && currentAnoConfig.templatesWhatsApp.length > 0) {
      return currentAnoConfig.templatesWhatsApp
    }
    return DEFAULT_VALORES_TEMPLATES
  }, [currentAnoConfig])

  // Mapa de Turmas (Código/ID -> Nome) carregado do banco
  const [turmasMap, setTurmasMap] = useState<Record<string, string>>({})

  useEffect(() => {
    fetch('/api/turmas?all=true')
      .then(res => res.ok ? res.json() : null)
      .then(json => {
        if (!json) return
        const list = Array.isArray(json) ? json : (json.data || [])
        const map: Record<string, string> = {}
        for (const t of list) {
          if (t.id && t.nome) map[String(t.id)] = t.nome
          if (t.codigo && t.nome) map[String(t.codigo)] = t.nome
          if (t.nome) map[String(t.nome)] = t.nome
        }
        setTurmasMap(map)
      })
      .catch(err => console.error('Erro ao carregar mapa de turmas:', err))
  }, [])

  // Estados do Simulador
  const [selectedSerieIds, setSelectedSerieIds] = useState<string[]>(['integral'])
  const [descontoPercent, setDescontoPercent] = useState<number>(0)
  const [convenioSelecionado, setConvenioSelecionado] = useState<string>('')
  const [selectedMeses, setSelectedMeses] = useState<string[]>(() =>
    resolveCampanhaDefaultMeses(anoLetivo, etapasAtivas, desmarcarMesesPassados).selectedMeses
  )
  const [selectedMesReferencia, setSelectedMesReferencia] = useState<string>(() =>
    resolveCampanhaDefaultMeses(anoLetivo, etapasAtivas, desmarcarMesesPassados).selectedMesReferencia
  )
  const [formaMatricula, setFormaMatricula] = useState<'avista' | 'parcelado' | 'ambos'>('ambos')
  const [numParcelasMatricula, setNumParcelasMatricula] = useState<number>(5)

  // Atualiza meses, referência e limites ao mudar Ano Letivo ou etapas da campanha configuradas
  const campanhaSignature = useMemo(
    () => `${anoLetivo}::${desmarcarMesesPassados}::${etapasAtivas.map(e => e.mes).join(',')}`,
    [anoLetivo, desmarcarMesesPassados, etapasAtivas]
  )
  const prevCampanhaSigRef = useRef<string>(campanhaSignature)
  useEffect(() => {
    if (prevCampanhaSigRef.current !== campanhaSignature) {
      prevCampanhaSigRef.current = campanhaSignature
      const defaults = resolveCampanhaDefaultMeses(anoLetivo, etapasAtivas, desmarcarMesesPassados)
      setSelectedMeses(defaults.selectedMeses)
      setSelectedMesReferencia(defaults.selectedMesReferencia)
    }
  }, [campanhaSignature, anoLetivo, etapasAtivas, desmarcarMesesPassados])

  useEffect(() => {
    if (numParcelasMatricula > maxParcelasCampanha) {
      setNumParcelasMatricula(maxParcelasCampanha)
    }
  }, [maxParcelasCampanha, numParcelasMatricula])

  // Status de Seleção de Etapas da Campanha
  const isAllMeses = etapasAtivas.length > 0 && selectedMeses.length === etapasAtivas.length
  const isMultiMeses = selectedMeses.length > 1
  const mesAntecipacao = isAllMeses ? 'Todas' : (selectedMeses.length === 1 ? selectedMeses[0] : selectedMeses.join(', '))

  // Informações do Aluno / Responsável
  const [nomeAluno, setNomeAluno] = useState<string>('')
  const [nomeResponsavel, setNomeResponsavel] = useState<string>('')
  const [telefone, setTelefone] = useState<string>('')

  // Busca de Alunos e Responsáveis no ERP
  const [studentSearchInput, setStudentSearchInput] = useState<string>('')
  const [isSearchingStudents, setIsSearchingStudents] = useState<boolean>(false)
  const [isStudentDropdownOpen, setIsStudentDropdownOpen] = useState<boolean>(false)
  const [studentSearchResults, setStudentSearchResults] = useState<StudentSearchResult[]>([])
  const [availableResponsaveis, setAvailableResponsaveis] = useState<ResponsavelOption[]>([])
  const [selectedResponsavelId, setSelectedResponsavelId] = useState<string | null>(null)
  const searchContainerRef = useRef<HTMLDivElement>(null)
  const propostaCardRef = useRef<HTMLDivElement>(null)
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false)
  const [pdfSavedSuccess, setPdfSavedSuccess] = useState<boolean>(false)
  const [isCopyingProposal, setIsCopyingProposal] = useState<boolean>(false)
  const [proposalCopiedSuccess, setProposalCopiedSuccess] = useState<boolean>(false)
  const [isDownloadingImage, setIsDownloadingImage] = useState<boolean>(false)
  const [imageDownloadedSuccess, setImageDownloadedSuccess] = useState<boolean>(false)

  // Opcionais
  const [incluirMaterial, setIncluirMaterial] = useState<boolean>(false)
  const [selectedMaterialIds, setSelectedMaterialIds] = useState<string[]>(['mat-n1'])
  const [incluirExtracurricular, setIncluirExtracurricular] = useState<boolean>(false)
  const selectedAtividadesExtras = extrasConfig.modalidades
  const [incluirDP, setIncluirDP] = useState<boolean>(false)
  const [numMateriasDP, setNumMateriasDP] = useState<number>(1)

  useEffect(() => {
    if (!dpConfig.ativo && incluirDP) setIncluirDP(false)
    if (numMateriasDP > dpConfig.maxMaterias) setNumMateriasDP(Math.max(1, dpConfig.maxMaterias))
  }, [dpConfig.ativo, dpConfig.maxMaterias, incluirDP, numMateriasDP])

  useEffect(() => {
    if (!extrasConfig.ativo && incluirExtracurricular) setIncluirExtracurricular(false)
  }, [extrasConfig.ativo, incluirExtracurricular])

  const handleToggleMaterial = (matId: string) => {
    setSelectedMaterialIds(prev => {
      if (prev.includes(matId)) {
        return prev.filter(id => id !== matId)
      } else {
        return [...prev, matId]
      }
    })
  }

  const handleToggleIncluirMaterial = (checked: boolean) => {
    setIncluirMaterial(checked)
    if (checked && selectedMaterialIds.length === 0) {
      setSelectedMaterialIds(getDefaultMaterialIdsForSeriesDynamic(selectedSeries, OPCOES_MATERIAIS))
    }
  }

  const handleToggleIncluirExtracurricular = (checked: boolean) => {
    setIncluirExtracurricular(checked)
  }

  // Modelo de WhatsApp Selecionado
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('proposta-valores')
  const [customMsgOverride, setCustomMsgOverride] = useState<string>('')
  const [copiedSuccess, setCopiedSuccess] = useState<boolean>(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  // Modal de Edição de Modelos
  const [isEditorModalOpen, setIsEditorModalOpen] = useState<boolean>(false)
  const [editingTemplate, setEditingTemplate] = useState<ValoresWhatsAppTemplate | null>(null)
  const [isSavingDb, setIsSavingDb] = useState<boolean>(false)
  const templateTextareaRef = useRef<HTMLTextAreaElement>(null)

  // Busca de Séries
  const [searchQuery, setSearchQuery] = useState<string>('')

  const showToast = (msg: string) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(null), 3500)
  }

  const extractResponsaveisDoAluno = (a: any): ResponsavelOption[] => {
    const list: ResponsavelOption[] = []

    const addOrMergeResp = (tipo: string, nome: any, tel: any, id?: string) => {
      if (!nome || typeof nome !== 'string') return
      const cleanNome = nome.trim()
      if (!cleanNome || cleanNome.length < 2) return
      
      const cleanTel = (tel && String(tel).trim()) ? formatPhoneNumber(String(tel).trim()) : ''

      const existing = list.find(r => r.nome.toLowerCase() === cleanNome.toLowerCase())
      if (existing) {
        if (!existing.telefone && cleanTel) existing.telefone = cleanTel
        if (existing.tipo === 'Responsável' && tipo !== 'Responsável') existing.tipo = tipo
        if (id && !existing.id.startsWith('resp-db-')) existing.id = id
        return
      }

      list.push({
        id: id || `resp-${list.length + 1}-${Math.random().toString(36).substring(2, 6)}`,
        tipo,
        nome: cleanNome,
        telefone: cleanTel
      })
    }

    if (Array.isArray(a.responsaveis)) {
      for (const r of a.responsaveis) {
        if (r && r.nome) {
          let tipo = 'Responsável'
          if (r.isFinanceiro || r.resp_financeiro || r.respFinanceiro) tipo = 'Resp. Financeiro'
          else if (r.isPedagogico || r.resp_pedagogico || r.respPedagogico) tipo = 'Resp. Pedagógico'
          else if (r.parentesco) tipo = r.parentesco.charAt(0).toUpperCase() + r.parentesco.slice(1)

          addOrMergeResp(tipo, r.nome, r.telefone || r.celular || r.tel, r.id)
        }
      }
    }

    const rfNome = a.responsavel_financeiro || a.dados?.responsavel_financeiro?.nome || a.dados?.responsavelFinanceiro?.nome
    const rfTel = a.tel_responsavel_financeiro || a.dados?.responsavel_financeiro?.celular || a.dados?.responsavel_financeiro?.telefone || a.dados?.responsavelFinanceiro?.celular || a.dados?.responsavelFinanceiro?.telefone
    if (rfNome) addOrMergeResp('Resp. Financeiro', rfNome, rfTel)

    const maeNome = a.dados?.mae?.nome || a.dados?.filiacao1?.nome
    const maeTel = a.dados?.mae?.celular || a.dados?.mae?.telefone || a.dados?.filiacao1?.celular || a.dados?.filiacao1?.telefone
    if (maeNome) addOrMergeResp('Mãe', maeNome, maeTel)

    const paiNome = a.dados?.pai?.nome || a.dados?.filiacao2?.nome
    const paiTel = a.dados?.pai?.celular || a.dados?.pai?.telefone || a.dados?.filiacao2?.celular || a.dados?.filiacao2?.telefone
    if (paiNome) addOrMergeResp('Pai', paiNome, paiTel)

    const rpNome = a.responsavel_pedagogico || a.dados?.responsavel_pedagogico?.nome || a.dados?.responsavelPedagogico?.nome
    const rpTel = a.tel_responsavel_pedagogico || a.dados?.responsavel_pedagogico?.celular || a.dados?.responsavel_pedagogico?.telefone || a.dados?.responsavelPedagogico?.celular || a.dados?.responsavelPedagogico?.telefone
    if (rpNome) addOrMergeResp('Resp. Pedagógico', rpNome, rpTel)

    if (Array.isArray(a.dados?.responsaveis)) {
      for (const r of a.dados.responsaveis) {
        if (r && r.nome) addOrMergeResp(r.parentesco || r.tipo || 'Responsável', r.nome, r.celular || r.telefone, r.id)
      }
    }

    if (a.responsavel) addOrMergeResp('Responsável', a.responsavel, a.telefone || a.tel_responsavel)

    return list
  }

  useEffect(() => {
    const q = studentSearchInput.trim()
    if (q.length < 2) {
      setStudentSearchResults([])
      setIsSearchingStudents(false)
      return
    }

    setIsSearchingStudents(true)
    const timeoutId = setTimeout(async () => {
      try {
        const [alunosRes, respRes] = await Promise.allSettled([
          fetch(`/api/alunos?search=${encodeURIComponent(q)}&limit=10`),
          fetch(`/api/responsaveis?search=${encodeURIComponent(q)}&limit=10`)
        ])

        const combined: StudentSearchResult[] = []

        if (alunosRes.status === 'fulfilled' && alunosRes.value.ok) {
          const json = await alunosRes.value.json()
          const list = Array.isArray(json) ? json : (json.data || [])
          for (const a of list) {
            const responsaveis = extractResponsaveisDoAluno(a)
            const turmaNome = a.turma_nome || turmasMap[String(a.turma)] || turmasMap[String(a.dados?.turma)] || a.turma || a.serie || ''
            combined.push({
              id: `aluno-${a.id}`,
              rawId: String(a.id),
              nomeAluno: a.nome || '',
              turma: turmaNome,
              origem: 'aluno',
              responsaveis
            })
          }
        }

        if (respRes.status === 'fulfilled' && respRes.value.ok) {
          const json = await respRes.value.json()
          const list = Array.isArray(json) ? json : (json.data || [])
          for (const r of list) {
            const tel = r.telefone || r.celular || ''
            const respNome = r.nome || ''
            const respOption: ResponsavelOption = {
              id: `resp-db-${r.id}`,
              tipo: 'Responsável',
              nome: respNome,
              telefone: formatPhoneNumber(tel)
            }

            if (Array.isArray(r.alunos) && r.alunos.length > 0) {
              for (const a of r.alunos) {
                const turmaNome = a.turma_nome || turmasMap[String(a.turma)] || turmasMap[String(a.dados?.turma)] || a.turma || a.serie || ''
                const existing = combined.find(c => c.nomeAluno.toLowerCase() === (a.nome || '').toLowerCase())
                if (existing) {
                  if (!existing.turma && turmaNome) existing.turma = turmaNome
                  const match = existing.responsaveis.find(res => res.nome.toLowerCase() === respNome.toLowerCase())
                  if (match) {
                    if (tel) match.telefone = formatPhoneNumber(tel)
                  } else {
                    existing.responsaveis.push(respOption)
                  }
                } else {
                  combined.push({
                    id: `resp-${r.id}-${a.id || Math.random()}`,
                    rawId: String(a.id || ''),
                    nomeAluno: a.nome || '',
                    turma: turmaNome,
                    origem: 'responsavel',
                    responsaveis: [respOption]
                  })
                }
              }
            } else {
              combined.push({
                id: `resp-only-${r.id}`,
                nomeAluno: '',
                turma: '',
                origem: 'responsavel',
                responsaveis: [respOption]
              })
            }
          }
        }

        setStudentSearchResults(combined.slice(0, 10))
        setIsStudentDropdownOpen(true)
      } catch (err) {
        console.error('Erro na busca de alunos/responsáveis:', err)
      } finally {
        setIsSearchingStudents(false)
      }
    }, 250)

    return () => clearTimeout(timeoutId)
  }, [studentSearchInput])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsStudentDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSelectStudent = (student: StudentSearchResult, specificResp?: ResponsavelOption) => {
    setNomeAluno(student.nomeAluno)
    setAvailableResponsaveis(student.responsaveis)

    const detectedSerie = detectSerieIdFromTurma(student.turma, seriesList)
    if (detectedSerie && seriesList.some(s => s.id === detectedSerie)) {
      setSelectedSerieIds([detectedSerie])
    }

    const targetResp = specificResp || student.responsaveis.find(r => !!r.telefone) || student.responsaveis[0]
    if (targetResp) {
      setSelectedResponsavelId(targetResp.id)
      setNomeResponsavel(targetResp.nome)
      setTelefone(formatPhoneNumber(targetResp.telefone))
    } else {
      setSelectedResponsavelId(null)
      setNomeResponsavel('')
      setTelefone('')
    }

    setStudentSearchInput(student.nomeAluno || targetResp?.nome || '')
    setIsStudentDropdownOpen(false)

    if (student.rawId) {
      fetch(`/api/alunos/${encodeURIComponent(student.rawId)}`)
        .then(r => r.ok ? r.json() : null)
        .then(detail => {
          if (detail && Array.isArray(detail.responsaveis) && detail.responsaveis.length > 0) {
            const detailedList: ResponsavelOption[] = detail.responsaveis.map((r: any, idx: number) => {
              let tipo = 'Responsável'
              if (r.isFinanceiro || r.resp_financeiro || r.respFinanceiro) tipo = 'Resp. Financeiro'
              else if (r.isPedagogico || r.resp_pedagogico || r.respPedagogico) tipo = 'Resp. Pedagógico'
              else if (r.parentesco) tipo = r.parentesco.charAt(0).toUpperCase() + r.parentesco.slice(1)

              return {
                id: r.id || `resp-detail-${idx}`,
                tipo,
                nome: r.nome || '',
                telefone: formatPhoneNumber(r.telefone || r.celular || r.tel || '')
              }
            }).filter((r: ResponsavelOption) => r.nome && r.nome.length > 1)

            if (detailedList.length > 0) {
              setAvailableResponsaveis(detailedList)
              const activeName = (specificResp?.nome || targetResp?.nome || '').toLowerCase()
              const match = detailedList.find(r => r.nome.toLowerCase() === activeName) || detailedList[0]
              if (match) {
                setSelectedResponsavelId(match.id)
                setNomeResponsavel(match.nome)
                if (match.telefone) setTelefone(match.telefone)
              }
            }
          }
        })
        .catch(err => console.error('Erro ao buscar detalhes do aluno:', err))
    }
  }

  const handleSelectResponsavelPill = (resp: ResponsavelOption) => {
    setSelectedResponsavelId(resp.id)
    setNomeResponsavel(resp.nome)
    setTelefone(formatPhoneNumber(resp.telefone))
  }

  const handleClearStudent = () => {
    setNomeAluno('')
    setNomeResponsavel('')
    setTelefone('')
    setStudentSearchInput('')
    setAvailableResponsaveis([])
    setSelectedResponsavelId(null)
    setSelectedSerieIds(seriesList.length > 0 ? [seriesList[0].id] : [])
    setIncluirMaterial(false)
    setSelectedMaterialIds(getDefaultMaterialIdsForSeriesDynamic(seriesList.slice(0, 1), OPCOES_MATERIAIS))
    setIncluirDP(false)
    setNumMateriasDP(1)
  }

  // Ordem de apresentação nos textos e propostas:
  // Usa a ordem configurada pelo usuário na aba Configurações (com fallback legado)
  const getSerieOrderPriority = (serie: SeriePricing): number => {
    if (typeof serie.ordem === 'number') return serie.ordem
    const id = serie.id
    if (id === 'villa-baby-n1' || id === 'villa-baby-n2' || id === 'villa-baby') return 10
    if (id === 'ed-infantil') return 20
    if (id === 'fund-1') return 30
    if (id === 'fund-2') return 40
    if (id === 'em-1-2' || id === 'em-1' || id === 'em-2') return 50
    if (id === 'em-3') return 60
    if (id === 'intermediario') return 90
    if (id === 'integral') return 100
    return 70
  }

  const selectedSeries = useMemo(() => {
    if (seriesList.length === 0) return []
    const list = seriesList.filter(s =>
      selectedSerieIds.includes(s.id) ||
      (selectedSerieIds.includes('em-2') && s.id === 'em-1-2') ||
      (selectedSerieIds.includes('em-1') && s.id === 'em-1-2') ||
      (selectedSerieIds.includes('villa-baby') && s.id === 'villa-baby-n1') ||
      (selectedSerieIds.includes('villa-baby-n2') && s.id === 'villa-baby-n1')
    )
    const sorted = [...list].sort((a, b) => getSerieOrderPriority(a) - getSerieOrderPriority(b))
    return sorted.length > 0 ? sorted : (seriesList.length > 0 ? [seriesList[0]] : [])
  }, [seriesList, selectedSerieIds])

  const currentSerie = selectedSeries[0] || null
  const isMultiSerie = selectedSeries.length > 1

  useEffect(() => {
    if (seriesList.length > 0) {
      setSelectedSerieIds(prev => {
        const valid = prev.filter(id => seriesList.some(s => s.id === id))
        return valid.length > 0 ? valid : [seriesList[0].id]
      })
    } else {
      setSelectedSerieIds([])
    }
  }, [seriesList])

  useEffect(() => {
    if (!incluirMaterial) {
      setSelectedMaterialIds(getDefaultMaterialIdsForSeriesDynamic(selectedSeries, OPCOES_MATERIAIS))
    }
  }, [selectedSeries, incluirMaterial, OPCOES_MATERIAIS])

  const handleToggleSerie = (id: string) => {
    setSelectedSerieIds(prev => {
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev
        return prev.filter(x => x !== id)
      } else {
        return [...prev, id]
      }
    })
  }

  const handleSelectAllSeries = () => {
    setSelectedSerieIds(seriesList.map(s => s.id))
  }

  const handleToggleMes = (mes: string) => {
    const order = etapasAtivas.map(e => e.mes)
    if (mes === 'Todas') {
      if (etapasAtivas.length > 0 && selectedMeses.length === etapasAtivas.length) {
        const def = resolveCampanhaDefaultMeses(anoLetivo, etapasAtivas, desmarcarMesesPassados)
        const refToKeep = selectedMeses.includes(selectedMesReferencia) ? selectedMesReferencia : def.selectedMesReferencia
        setSelectedMeses([refToKeep])
        setSelectedMesReferencia(refToKeep)
      } else {
        setSelectedMeses(order)
        if (!selectedMesReferencia || !order.includes(selectedMesReferencia)) {
          const def = resolveCampanhaDefaultMeses(anoLetivo, etapasAtivas, desmarcarMesesPassados)
          setSelectedMesReferencia(def.selectedMesReferencia)
        }
      }
      return
    }

    // Se o mês já está selecionado mas não é a referência atual, ativa-o como referência principal
    if (selectedMeses.includes(mes) && selectedMesReferencia !== mes) {
      setSelectedMesReferencia(mes)
      return
    }

    setSelectedMeses(prev => {
      if (prev.includes(mes)) {
        if (prev.length <= 1) {
          showToast('⚠️ Mantenha ao menos uma etapa selecionada.')
          return prev
        }
        const updated = prev.filter(m => m !== mes)
        if (selectedMesReferencia === mes) {
          const nextRef = order.find(m => updated.includes(m)) || updated[0] || 'Regular'
          setSelectedMesReferencia(nextRef)
        }
        return updated
      } else {
        const next = [...prev, mes]
        setSelectedMesReferencia(mes)
        return order.filter(m => next.includes(m))
      }
    })
  }

  const handleSelectMesReferencia = (mes: string) => {
    const order = etapasAtivas.map(e => e.mes)
    setSelectedMesReferencia(mes)
    if (!selectedMeses.includes(mes)) {
      setSelectedMeses(prev => {
        const next = [...prev, mes]
        return order.filter(m => next.includes(m))
      })
    }
  }

  const currentAntecipacao = useMemo(() => {
    const order = etapasAtivas.map(e => e.mes)
    const effectiveMes = (selectedMesReferencia && selectedMeses.includes(selectedMesReferencia))
      ? selectedMesReferencia
      : (order.find(m => selectedMeses.includes(m)) || selectedMeses[0] || order[0] || 'Regular')
    return (
      ANTECIPACAO_REGRAS.find(r => r.mes === effectiveMes) ||
      ANTECIPACAO_REGRAS[0] || {
        id: 'fallback-regular',
        mes: 'Regular',
        labelProposta: 'A partir de Jan',
        mesCalendario: null,
        tag: 'Tabela Padrão',
        aVistaPct: 0,
        parceladoPct: 0,
        maxParcelas: 1,
        destaque: 'Sem desconto',
        descricao: 'Valor integral',
        corTema: 'slate' as const,
        ordem: 1,
        ativo: true,
        corBg: '#f8fafc',
        corBorder: '#e2e8f0',
        corText: '#475569',
      }
    )
  }, [selectedMeses, selectedMesReferencia, etapasAtivas, ANTECIPACAO_REGRAS])

  const primeiroMesNome = useMemo(() => {
    if (currentAntecipacao.labelProposta) return currentAntecipacao.labelProposta
    return currentAntecipacao.mes === 'Regular' ? 'A partir de Jan' : currentAntecipacao.mes
  }, [currentAntecipacao])

  const fmt = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val)
  }

  const calculations = useMemo(() => {
    // Cálculos por série individual
    const seriesCalc = selectedSeries.map(serie => {
      const mensalidadeOrig = serie.mensalidadeBase
      const descMensal = mensalidadeOrig * (descontoPercent / 100)
      const mensalidadeLiq = mensalidadeOrig - descMensal
      const anuidadeOrig = serie.anuidadeAutomatica !== false ? mensalidadeOrig * 12 : (serie.anuidadeBase || mensalidadeOrig * 12)
      const anuidadeLiq = mensalidadeLiq * 12
      const econAnualMensalidades = descMensal * 12

      const matOrig = mensalidadeOrig

      // Matrícula por mês da campanha
      const matCampanha = ANTECIPACAO_REGRAS.filter(r => r.mes !== 'Todas').map(regra => {
        const descAVista = matOrig * (regra.aVistaPct / 100)
        const finalAVista = matOrig - descAVista
        const descParc = matOrig * (regra.parceladoPct / 100)
        const finalParc = matOrig - descParc
        const parcela = numParcelasMatricula > 0 ? (finalParc / numParcelasMatricula) : finalParc
        return {
          mes: regra.mes,
          aVistaPct: regra.aVistaPct,
          parceladoPct: regra.parceladoPct,
          descAVista,
          finalAVista,
          descParc,
          finalParc,
          parcela
        }
      })

      // Regra de referência para o primeiro mês selecionado da campanha
      const regraRef = currentAntecipacao

      const aVistaPct = regraRef.aVistaPct
      const descMatAVista = matOrig * (aVistaPct / 100)
      const finalMatAVista = matOrig - descMatAVista

      const parceladoPct = regraRef.parceladoPct
      const descMatParcelado = matOrig * (parceladoPct / 100)
      const finalMatParcelado = matOrig - descMatParcelado
      const parcelaMat = numParcelasMatricula > 0 ? (finalMatParcelado / numParcelasMatricula) : finalMatParcelado

      let descMatriculaPct = aVistaPct
      let valorDescMatricula = descMatAVista
      let valorMatFinal = finalMatAVista

      if (formaMatricula === 'parcelado') {
        descMatriculaPct = parceladoPct
        valorDescMatricula = descMatParcelado
        valorMatFinal = finalMatParcelado
      }

      const material = incluirMaterial ? (serie.taxaMaterial || 0) : 0

      return {
        serie,
        mensalidadeOrig,
        descMensal,
        mensalidadeLiq,
        anuidadeOrig,
        anuidadeLiq,
        econAnualMensalidades,
        matOrig,
        matCampanha,
        aVistaPct,
        descMatAVista,
        finalMatAVista,
        parceladoPct,
        descMatParcelado,
        finalMatParcelado,
        parcelaMat,
        descMatriculaPct,
        valorDescMatricula,
        valorMatFinal,
        material
      }
    })

    // Totais consolidados
    const mensalidadeOriginal = seriesCalc.reduce((acc, c) => acc + c.mensalidadeOrig, 0)
    const valorDescontoMensal = seriesCalc.reduce((acc, c) => acc + c.descMensal, 0)
    const mensalidadeComDesconto = seriesCalc.reduce((acc, c) => acc + c.mensalidadeLiq, 0)

    const anuidadeOriginal = seriesCalc.reduce((acc, c) => acc + c.anuidadeOrig, 0)
    const anuidadeComDesconto = seriesCalc.reduce((acc, c) => acc + c.anuidadeLiq, 0)
    const economiaAnualMensalidades = seriesCalc.reduce((acc, c) => acc + c.econAnualMensalidades, 0)

    const valorMatriculaOriginal = seriesCalc.reduce((acc, c) => acc + c.matOrig, 0)
    const valorDescontoMatriculaAVista = seriesCalc.reduce((acc, c) => acc + c.descMatAVista, 0)
    const valorMatriculaFinalAVista = seriesCalc.reduce((acc, c) => acc + c.finalMatAVista, 0)

    const valorDescontoMatriculaParcelado = seriesCalc.reduce((acc, c) => acc + c.descMatParcelado, 0)
    const valorMatriculaFinalParcelado = seriesCalc.reduce((acc, c) => acc + c.finalMatParcelado, 0)
    const valorParcelaMatricula = numParcelasMatricula > 0 ? (valorMatriculaFinalParcelado / numParcelasMatricula) : valorMatriculaFinalParcelado

    let descontoMatriculaPct = currentAntecipacao.aVistaPct
    let valorDescontoMatricula = valorDescontoMatriculaAVista
    let valorMatriculaFinal = valorMatriculaFinalAVista

    if (formaMatricula === 'parcelado') {
      descontoMatriculaPct = currentAntecipacao.parceladoPct
      valorDescontoMatricula = valorDescontoMatriculaParcelado
      valorMatriculaFinal = valorMatriculaFinalParcelado
    }

    // Totais por etapa da campanha de antecipação
    const campanhaEtapasTotais = ANTECIPACAO_REGRAS.filter(r => r.mes !== 'Todas').map(regra => {
      const aVistaTot = seriesCalc.reduce((acc, c) => {
        const item = c.matCampanha.find(m => m.mes === regra.mes)
        return acc + (item ? item.finalAVista : 0)
      }, 0)
      const descAVistaTot = seriesCalc.reduce((acc, c) => {
        const item = c.matCampanha.find(m => m.mes === regra.mes)
        return acc + (item ? item.descAVista : 0)
      }, 0)
      const parcTot = seriesCalc.reduce((acc, c) => {
        const item = c.matCampanha.find(m => m.mes === regra.mes)
        return acc + (item ? item.finalParc : 0)
      }, 0)
      const descParcTot = seriesCalc.reduce((acc, c) => {
        const item = c.matCampanha.find(m => m.mes === regra.mes)
        return acc + (item ? item.descParc : 0)
      }, 0)
      const parcelaTot = numParcelasMatricula > 0 ? (parcTot / numParcelasMatricula) : parcTot

      return {
        mes: regra.mes,
        destaque: regra.destaque,
        aVistaPct: regra.aVistaPct,
        parceladoPct: regra.parceladoPct,
        aVistaTot,
        descAVistaTot,
        parcTot,
        descParcTot,
        parcelaTot
      }
    })

    const selectedMats = OPCOES_MATERIAIS.filter(m => selectedMaterialIds.includes(m.id))
    const valorMaterial = incluirMaterial ? selectedMats.reduce((acc, m) => acc + m.valor, 0) : 0
    const valorExtracurricular = 0 // Demonstrativo apenas (não soma na mensalidade)
    const valorDP = incluirDP && dpConfig.ativo ? (numMateriasDP * dpConfig.valorPorMateria) : 0

    const mensalidadeTotalFinal = mensalidadeComDesconto + valorExtracurricular
    const economiaTotalGeral = economiaAnualMensalidades + valorDescontoMatricula
    const investimentoAnualTotal = anuidadeComDesconto + valorMatriculaFinal + valorMaterial + (valorExtracurricular * 12) + valorDP

    return {
      seriesCalc,
      mensalidadeOriginal,
      valorDescontoMensal,
      mensalidadeComDesconto,
      anuidadeOriginal,
      anuidadeComDesconto,
      economiaAnualMensalidades,
      valorMatriculaOriginal,
      valorDescontoMatriculaAVista,
      valorMatriculaFinalAVista,
      valorDescontoMatriculaParcelado,
      valorMatriculaFinalParcelado,
      valorParcelaMatricula,
      descontoMatriculaPct,
      valorDescontoMatricula,
      valorMatriculaFinal,
      aVistaPct: currentAntecipacao.aVistaPct,
      parceladoPct: currentAntecipacao.parceladoPct,
      valorMaterial,
      selectedMats,
      valorExtracurricular,
      valorDP,
      numMateriasDP,
      mensalidadeTotalFinal,
      economiaTotalGeral,
      investimentoAnualTotal,
      campanhaEtapasTotais
    }
  }, [
    selectedSeries,
    descontoPercent,
    selectedMeses,
    isMultiMeses,
    formaMatricula,
    numParcelasMatricula,
    incluirMaterial,
    selectedMaterialIds,
    incluirExtracurricular,
    selectedAtividadesExtras,
    incluirDP,
    numMateriasDP,
    currentAntecipacao,
    ANTECIPACAO_REGRAS,
    OPCOES_MATERIAIS,
    dpConfig.ativo,
    dpConfig.valorPorMateria
  ])

  const handleSelectConvenio = (nome: string) => {
    setConvenioSelecionado(nome)
    const conv = CONVENIOS.find(c => c.nome === nome)
    if (conv) setDescontoPercent(conv.desconto)
  }

  const activeTemplate = useMemo(() => {
    return templates.find(t => t.id === selectedTemplateId) || templates[0] || DEFAULT_VALORES_TEMPLATES[0]
  }, [templates, selectedTemplateId])

  const rawTemplateMessage = customMsgOverride !== '' ? customMsgOverride : (activeTemplate?.conteudo || '')
  const activeMessage = useMemo(() => {
    if (customMsgOverride !== '') return customMsgOverride
    const seriesLabel = selectedSeries.map(s => s.nome).join(', ')
    const mensalLabel = hasData ? fmt(calculations.mensalidadeComDesconto) : ''
    const matLabel = hasData ? fmt(calculations.valorMatriculaFinalAVista) : ''
    return interpolateWhatsAppTemplate(rawTemplateMessage, {
      ano: String(anoLetivo),
      aluno: nomeAluno,
      responsavel: nomeResponsavel,
      series: seriesLabel,
      mensalidade: mensalLabel,
      matricula: matLabel,
    })
  }, [
    customMsgOverride,
    rawTemplateMessage,
    anoLetivo,
    nomeAluno,
    nomeResponsavel,
    selectedSeries,
    hasData,
    calculations.mensalidadeComDesconto,
    calculations.valorMatriculaFinalAVista
  ])

  const setDbTemplates = async (updated: ValoresWhatsAppTemplate[]) => {
    const baseCfg = currentAnoConfig
      ? { ...currentAnoConfig }
      : buildEmptyAnoConfig(anoLetivo, currentUserName)
    handleSaveAnoConfig({
      ...baseCfg,
      atualizadoEm: new Date().toISOString(),
      atualizadoPor: currentUserName,
      templatesWhatsApp: updated,
    })
  }

  const handleSaveCurrentAsDefault = async () => {
    if (!customMsgOverride.trim()) return
    setIsSavingDb(true)
    try {
      const updated = templates.map(t => {
        if (t.id === selectedTemplateId) {
          return { ...t, conteudo: customMsgOverride }
        }
        return t
      })
      await setDbTemplates(updated)
      setCustomMsgOverride('')
      showToast('✅ Modelo salvo no banco de dados com sucesso!')
    } catch (e) {
      console.error('Erro ao salvar template:', e)
      showToast('❌ Erro ao salvar no banco de dados.')
    } finally {
      setIsSavingDb(false)
    }
  }

  const handleOpenEditorModal = () => {
    setEditingTemplate({ ...activeTemplate })
    setIsEditorModalOpen(true)
  }

  const handleSaveModalTemplate = async () => {
    if (!editingTemplate) return
    setIsSavingDb(true)
    try {
      const exists = templates.some(t => t.id === editingTemplate.id)
      let updated: ValoresWhatsAppTemplate[]
      if (exists) {
        updated = templates.map(t => t.id === editingTemplate.id ? editingTemplate : t)
      } else {
        updated = [...templates, editingTemplate]
      }
      await setDbTemplates(updated)
      setIsEditorModalOpen(false)
      setCustomMsgOverride('')
      showToast('✅ Modelos de WhatsApp salvos no banco de dados!')
    } catch (e) {
      console.error('Erro ao salvar no banco:', e)
      showToast('❌ Erro ao salvar no banco de dados.')
    } finally {
      setIsSavingDb(false)
    }
  }



  const handleRestoreDefaults = async () => {
    if (confirm('Deseja restaurar todos os modelos de mensagem para o padrão original de fábrica?')) {
      setIsSavingDb(true)
      try {
        await setDbTemplates(DEFAULT_VALORES_TEMPLATES)
        setCustomMsgOverride('')
        setIsEditorModalOpen(false)
        showToast('🔄 Modelos restaurados para o padrão original!')
      } catch (e) {
        showToast('❌ Erro ao restaurar modelos.')
      } finally {
        setIsSavingDb(false)
      }
    }
  }

  const handleCreateNewTemplate = () => {
    const newId = `custom-${Date.now()}`
    setEditingTemplate({
      id: newId,
      titulo: 'Novo Modelo',
      conteudo: ''
    })
  }

  const handleDeleteTemplate = async (id: string) => {
    if (templates.length <= 1) {
      showToast('⚠️ É necessário manter pelo menos um modelo de mensagem.')
      return
    }
    const tplToDelete = templates.find(t => t.id === id)
    const tplName = tplToDelete?.titulo || 'este modelo'
    if (!confirm(`Deseja realmente excluir o modelo "${tplName}"? Esta ação não pode ser desfeita.`)) return
    setIsSavingDb(true)
    try {
      const updated = templates.filter(t => t.id !== id)
      await setDbTemplates(updated)
      if (selectedTemplateId === id) {
        setSelectedTemplateId(updated[0]?.id || '')
        setCustomMsgOverride('')
      }
      if (editingTemplate?.id === id) {
        setEditingTemplate(updated[0] ? { ...updated[0] } : null)
      }
      showToast('🗑️ Modelo excluído com sucesso!')
    } catch (e) {
      console.error('Erro ao excluir modelo:', e)
      showToast('❌ Erro ao excluir modelo.')
    } finally {
      setIsSavingDb(false)
    }
  }

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(activeMessage)
      setCopiedSuccess(true)
      setTimeout(() => setCopiedSuccess(false), 2500)
    } catch (err) {
      console.error('Falha ao copiar:', err)
    }
  }

  const handleOpenWhatsApp = () => {
    try {
      navigator.clipboard.writeText(activeMessage).catch(() => {})
    } catch {}

    const cleanPhone = telefone.replace(/\D/g, '')
    const encoded = encodeURIComponent(activeMessage)
    let url = ''
    if (cleanPhone) {
      const fullPhone = cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`
      url = `https://api.whatsapp.com/send?phone=${fullPhone}&text=${encoded}`
    } else {
      url = `https://api.whatsapp.com/send?text=${encoded}`
    }
    window.open(url, '_blank')
    showToast('Abrindo WhatsApp... 🚀')
  }

  const handlePrint = () => {
    const cardEl = document.getElementById('proposta-card-imprimir')
    if (cardEl) {
      document.body.classList.add('printing-simulador-mode')
      const cardHeight = cardEl.scrollHeight
      const maxSinglePageHeight = 1040 // Altura máxima imprimível em 1 página A4 com margens mínimas
      if (cardHeight > maxSinglePageHeight) {
        const scaleRatio = Math.max(0.60, Math.min(1, maxSinglePageHeight / cardHeight))
        cardEl.style.setProperty('--print-scale', scaleRatio.toFixed(3))
        cardEl.classList.add('force-single-page-print')
      } else {
        cardEl.classList.remove('force-single-page-print')
      }

      window.addEventListener('afterprint', () => {
        document.body.classList.remove('printing-simulador-mode')
        cardEl.classList.remove('force-single-page-print')
      }, { once: true })
    }
    window.print()
  }

  // Renderiza o card da proposta em um canvas de alta fidelidade (3x Ultra-HD)
  const generateProposalCanvas = async (): Promise<{ canvas: HTMLCanvasElement; baseFileName: string }> => {
    if (!propostaCardRef.current) throw new Error('Card da proposta não encontrado')

    // 1. Aguarda as fontes carregarem completamente no documento principal
    if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
      try {
        await (document as any).fonts.ready
      } catch (e) {
        console.warn('Falha ao aguardar fonts.ready:', e)
      }
    }

    const cardEl = propostaCardRef.current
    const targetWidth = 860
    const scale = 3

    // 2. Cria um palco offscreen isolado com largura fixa consistente (860px)
    // para que a captura nunca dependa da largura da janela, coluna responsiva ou scroll atual.
    const stage = document.createElement('div')
    stage.setAttribute('aria-hidden', 'true')
    stage.style.cssText = [
      'position: fixed',
      'left: -99999px',
      'top: 0',
      `width: ${targetWidth}px`,
      `min-width: ${targetWidth}px`,
      `max-width: ${targetWidth}px`,
      'height: auto',
      'max-height: none',
      'overflow: visible',
      'background: #ffffff',
      'padding: 0',
      'margin: 0',
      'z-index: -9999',
      'pointer-events: none',
      'box-sizing: border-box',
    ].join('; ')

    const clonedCard = cardEl.cloneNode(true) as HTMLElement
    clonedCard.id = 'proposta-card-export-clone'
    clonedCard.style.width = `${targetWidth}px`
    clonedCard.style.minWidth = `${targetWidth}px`
    clonedCard.style.maxWidth = `${targetWidth}px`
    clonedCard.style.height = 'auto'
    clonedCard.style.maxHeight = 'none'
    clonedCard.style.margin = '0'
    clonedCard.style.padding = '0'
    clonedCard.style.boxShadow = 'none'
    clonedCard.style.boxSizing = 'border-box'
    clonedCard.style.position = 'static'
    clonedCard.style.transform = 'none'
    clonedCard.style.background = '#ffffff'

    // Remove elementos marcados para não exportar
    clonedCard.querySelectorAll('.no-export, .no-print').forEach((node) => node.remove())

    stage.appendChild(clonedCard)
    document.body.appendChild(stage)

    try {
      // 3. Converte todas as imagens internas para Data URL e aguarda decodificação completa
      const origImages = Array.from(cardEl.querySelectorAll('img'))
      const clonedImages = Array.from(clonedCard.querySelectorAll('img'))
      await Promise.all(
        clonedImages.map(async (img, idx) => {
          try {
            img.loading = 'eager'
            img.decoding = 'sync'
            const origImg = origImages[idx]
            if (origImg && origImg.complete && origImg.naturalWidth > 0) {
              const imgCanvas = document.createElement('canvas')
              imgCanvas.width = origImg.naturalWidth
              imgCanvas.height = origImg.naturalHeight
              const ctx = imgCanvas.getContext('2d')
              if (ctx) {
                ctx.drawImage(origImg, 0, 0)
                img.src = imgCanvas.toDataURL('image/png')
              }
            } else if (img.src && !img.src.startsWith('data:')) {
              const res = await fetch(img.src)
              const blob = await res.blob()
              const dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader()
                reader.onloadend = () => resolve(String(reader.result || ''))
                reader.onerror = reject
                reader.readAsDataURL(blob)
              })
              if (dataUrl) img.src = dataUrl
            }
            if (typeof img.decode === 'function') {
              await img.decode().catch(() => {})
            }
          } catch (imgErr) {
            console.warn('Aviso ao preparar imagem para exportação:', imgErr)
          }
        })
      )

      // 4. Aguarda estabilização completa do layout após aplicar estilos e imagens
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )

      const rect = clonedCard.getBoundingClientRect()
      const exportWidth = targetWidth
      const exportHeight = Math.ceil(Math.max(rect.height, clonedCard.scrollHeight, clonedCard.offsetHeight))

      // 5. Renderiza usando o motor nativo do navegador via SVG foreignObject (html-to-image) em 3x Ultra-HD
      const { toCanvas } = await import('html-to-image')
      const canvas = await toCanvas(clonedCard, {
        width: exportWidth,
        height: exportHeight,
        canvasWidth: exportWidth,
        canvasHeight: exportHeight,
        pixelRatio: scale,
        backgroundColor: '#ffffff',
        skipFonts: true,
        cacheBust: false,
        style: {
          margin: '0',
          padding: '0',
          width: `${exportWidth}px`,
          minWidth: `${exportWidth}px`,
          maxWidth: `${exportWidth}px`,
          height: `${exportHeight}px`,
          position: 'static',
          transform: 'none',
          boxShadow: 'none',
        },
      })

      const nomeLimpo = (nomeAluno || 'comercial').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')
      const baseFileName = `proposta-impacto-${nomeLimpo}-${anoLetivo}`

      return { canvas, baseFileName }
    } finally {
      if (stage.parentNode) {
        stage.parentNode.removeChild(stage)
      }
    }
  }

  // Gera o arquivo PDF oficial no tamanho EXATO da proposta (Single Page, alta fidelidade e zero sobras em branco)
  const generateProposalPdfBlob = async (): Promise<{ blob: Blob; fileName: string; canvas: HTMLCanvasElement }> => {
    const { canvas, baseFileName } = await generateProposalCanvas()
    const { jsPDF } = await import('jspdf')
    const targetWidth = 860

    const imgData = canvas.toDataURL('image/png', 1.0)
    const pdfWidth = targetWidth
    // Altura proporcional exata da proposta — tamanho dinâmico e automático para não sobrar espaço
    const pdfHeight = Math.round((canvas.height / canvas.width) * pdfWidth)

    const pdf = new jsPDF({
      orientation: pdfWidth > pdfHeight ? 'landscape' : 'portrait',
      unit: 'px',
      format: [pdfWidth, pdfHeight],
      hotfixes: ['px_scaling']
    })

    pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight, undefined, 'SLOW')

    const blob = pdf.output('blob')
    const fileName = `${baseFileName}.pdf`

    return { blob, fileName, canvas }
  }

  // Salvar a proposta em PDF oficial (abre caixa para escolher onde vai salvar e com qual nome)
  const handleSavePDF = async () => {
    if (isGeneratingPdf) return
    setIsGeneratingPdf(true)
    showToast('Gerando PDF oficial da proposta... 📄')

    try {
      const { blob, fileName } = await generateProposalPdfBlob()

      // Tenta abrir a caixa nativa "Salvar como..." para o usuário escolher o local e o nome do arquivo
      if (typeof window !== 'undefined' && 'showSaveFilePicker' in window) {
        try {
          const handle = await (window as any).showSaveFilePicker({
            suggestedName: fileName,
            types: [
              {
                description: 'Documento PDF (*.pdf)',
                accept: { 'application/pdf': ['.pdf'] }
              }
            ]
          })
          const writable = await handle.createWritable()
          await writable.write(blob)
          await writable.close()

          setPdfSavedSuccess(true)
          setTimeout(() => setPdfSavedSuccess(false), 3500)
          showToast('📄 Proposta salva com sucesso no local e nome escolhidos!')
          return
        } catch (pickerErr: any) {
          if (pickerErr.name === 'AbortError') {
            showToast('Operação de salvar PDF cancelada.')
            return
          }
          console.warn('showSaveFilePicker falhou, usando download padrão:', pickerErr)
        }
      }

      // Fallback para navegadores sem showSaveFilePicker
      const downloadUrl = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = downloadUrl
      a.download = fileName
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 10000)

      setPdfSavedSuccess(true)
      setTimeout(() => setPdfSavedSuccess(false), 3500)
      showToast('📄 PDF gerado e baixado com sucesso!')
    } catch (err: any) {
      console.error('Erro ao gerar PDF:', err)
      showToast('Erro ao gerar PDF da proposta. Tente novamente.')
    } finally {
      setIsGeneratingPdf(false)
    }
  }

  // Copiar imagem da proposta para a área de transferência (para colar onde quiser: Ctrl+V / Cmd+V)
  const handleCopyProposal = async () => {
    if (isCopyingProposal) return
    setIsCopyingProposal(true)
    showToast('Copiando proposta para a Área de Transferência... 📋')

    // Garante foco na janela atual logo no clique do usuário para autorizar a API de Clipboard
    if (typeof window !== 'undefined') {
      window.focus()
    }

    const nomeLimpo = (nomeAluno || 'comercial').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')
    let fallbackFileName = `proposta-impacto-${nomeLimpo}-${anoLetivo}.png`
    let generatedBlob: Blob | null = null

    // Função de download direto como contingência caso a área de transferência esteja bloqueada pelo sistema/foco
    const downloadImageFallback = (blob: Blob, toastMsg?: string) => {
      const downloadUrl = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = downloadUrl
      a.download = fallbackFileName
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 10000)
      showToast(toastMsg || 'Imagem baixada para colar onde quiser! 📥')
    }

    try {
      // Método 1: Modern ClipboardItem com Promise (Chromium 121+, Safari 16.4+)
      // Dispara o navigator.clipboard.write imediatamente no contexto do clique do usuário,
      // evitando expiração do user activation e erro "Document is not focused" durante o processamento do html2canvas.
      if (typeof window !== 'undefined' && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        try {
          const blobPromise = (async () => {
            const { canvas, baseFileName } = await generateProposalCanvas()
            fallbackFileName = `${baseFileName}.png`
            const b = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
            if (!b) throw new Error('Falha ao renderizar imagem')
            generatedBlob = b
            return b
          })()

          // Chamada imediata preserva a transient activation do clique
          await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': blobPromise })
          ])

          setProposalCopiedSuccess(true)
          setTimeout(() => setProposalCopiedSuccess(false), 3500)
          showToast('📋 Proposta copiada para a Área de Transferência! Cole onde desejar (Ctrl+V ou Cmd+V).')
          return
        } catch (firstErr: any) {
          console.warn('Tentativa 1 (Promise em ClipboardItem) falhou:', firstErr)
          // Se o erro foi rejeição ou falta de suporte à promise no ClipboardItem, tenta o método 2
        }
      }

      // Método 2: Obter o blob pronto (se já não foi gerado pelo blobPromise) e tentar copiar com foco
      if (!generatedBlob) {
        const { canvas, baseFileName } = await generateProposalCanvas()
        fallbackFileName = `${baseFileName}.png`
        const b = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
        if (!b) throw new Error('Falha ao gerar imagem da proposta')
        generatedBlob = b
      }

      // Tenta re-focar antes da escrita direta
      if (typeof window !== 'undefined') {
        window.focus()
      }

      if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': generatedBlob })
          ])
          setProposalCopiedSuccess(true)
          setTimeout(() => setProposalCopiedSuccess(false), 3500)
          showToast('📋 Proposta copiada para a Área de Transferência! Cole onde desejar (Ctrl+V ou Cmd+V).')
          return
        } catch (secondErr: any) {
          console.warn('Tentativa 2 (Blob direto em ClipboardItem) falhou:', secondErr)
        }
      }

      // Fallback seguro: se a API de Clipboard falhou (ex: Document is not focused / NotAllowedError / permissão negada)
      // baixa a imagem PNG para garantir que o usuário nunca fique na mão
      if (generatedBlob) {
        downloadImageFallback(
          generatedBlob,
          'A janela perdeu o foco para cópia direta. Baixamos a imagem PNG para você! 📥'
        )
      }
    } catch (err: any) {
      console.error('Erro ao processar proposta para cópia:', err)
      if (generatedBlob) {
        downloadImageFallback(generatedBlob)
      } else {
        showToast('Não foi possível copiar imagem. Tente salvar em PDF.')
      }
    } finally {
      setIsCopyingProposal(false)
    }
  }

  // Baixar imagem PNG oficial da proposta em Ultra-HD (3x resolução)
  const handleDownloadImage = async () => {
    if (isDownloadingImage) return
    setIsDownloadingImage(true)
    showToast('Gerando imagem em altíssima resolução... 🖼️')
    try {
      const { canvas, baseFileName } = await generateProposalCanvas()
      const b = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!b) throw new Error('Falha ao gerar imagem')
      const downloadUrl = URL.createObjectURL(b)
      const a = document.createElement('a')
      a.href = downloadUrl
      a.download = `${baseFileName}.png`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 10000)
      setImageDownloadedSuccess(true)
      setTimeout(() => setImageDownloadedSuccess(false), 3500)
      showToast('🖼️ Imagem Ultra-HD baixada com sucesso!')
    } catch (err: any) {
      console.error('Erro ao baixar imagem:', err)
      showToast('Erro ao baixar imagem da proposta.')
    } finally {
      setIsDownloadingImage(false)
    }
  }


  const filteredSeries = useMemo(() => {
    if (!searchQuery.trim()) return seriesList
    const q = searchQuery.toLowerCase()
    return seriesList.filter(s => 
      s.nome.toLowerCase().includes(q) || 
      s.segmento.toLowerCase().includes(q) ||
      (s.detalhe && s.detalhe.toLowerCase().includes(q))
    )
  }, [seriesList, searchQuery])

  return (
    <div
      className={`matriculas-valores-root ${activeTab === 'simulador' ? 'printing-simulador-mode' : ''}`}
      style={{ minHeight: '100vh', background: '#f8fafc', color: '#0f172a', padding: '24px', fontFamily: 'Outfit, system-ui, -apple-system, sans-serif' }}
    >
      {/* Estilos Globais e Específicos para Impressão Perfeita da Proposta Oficial */}
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 4mm 6mm;
          }

          html, body {
            background: #ffffff !important;
            color: #0f172a !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            height: 100% !important;
            max-height: 100vh !important;
            overflow: hidden !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          /* Oculta tudo que for navegação, sidebar e botões */
          aside,
          nav,
          header,
          .sidebar,
          [data-sidebar],
          .app-wrapper > aside,
          .main-content > div:first-child,
          .no-print,
          .no-export {
            display: none !important;
          }

          /* Na aba do simulador, oculta o topo, abas, coluna do formulário e card do whatsapp */
          .printing-simulador-mode .valores-header-container,
          .printing-simulador-mode .valores-tabs-container,
          .printing-simulador-mode .valores-form-container,
          .printing-simulador-mode .valores-actions-toolbar,
          .printing-simulador-mode .valores-whatsapp-container {
            display: none !important;
          }

          /* Reset completo dos wrappers para ocupar 100% da folha sem sobras */
          .app-wrapper,
          .main-content,
          .page-content,
          .matriculas-valores-root,
          .matriculas-valores-inner,
          .valores-grid-wrapper,
          .valores-proposal-wrapper {
            display: block !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            box-shadow: none !important;
            background: transparent !important;
          }

          /* Card Oficial da Proposta Comercial */
          #proposta-card-imprimir {
            display: block !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 auto !important;
            padding: 0 !important;
            border: 1px solid #cbd5e1 !important;
            border-radius: 14px !important;
            box-shadow: none !important;
            background: #ffffff !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            page-break-before: avoid !important;
            break-before: avoid !important;
            page-break-after: avoid !important;
            break-after: avoid !important;
          }

          /* Ajuste automático para caber 100% em 1 PÁGINA sem quebras */
          #proposta-card-imprimir.force-single-page-print {
            zoom: var(--print-scale, 0.85) !important;
          }

          .print-avoid-break {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
        }

        /* Padrão Universal de Badges Responsivos e Imutáveis */
        .proposta-badge,
        .badge-auto {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          text-align: center;
          vertical-align: middle;
          white-space: nowrap;
          line-height: 1;
          flex-shrink: 0;
          box-sizing: border-box;
        }

        .proposta-badge > span,
        .badge-auto > span {
          white-space: nowrap;
          display: inline-block;
          text-align: center;
          vertical-align: middle;
          line-height: 1.15;
        }
      `}</style>

      {/* Toast de Notificação */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            style={{
              position: 'fixed', top: 24, right: 24, zIndex: 9999,
              background: '#0f172a', color: '#ffffff', padding: '12px 20px',
              borderRadius: 14, boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
              fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8
            }}
          >
            <Sparkles size={16} color="#10b981" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="matriculas-valores-inner" style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 24 }}>

        {/* ─── TOPO / CABEÇALHO COM GRADIENTE CLEAN ─── */}
        <div className="valores-header-container no-print" style={{
          background: '#ffffff',
          borderRadius: 20,
          border: '1px solid #e2e8f0',
          boxShadow: '0 4px 20px -2px rgba(0, 0, 0, 0.05)',
          overflow: 'hidden'
        }}>
          <div className="valores-header-card" style={{
            background: 'linear-gradient(135deg, #f8fafc 0%, #eff6ff 50%, #f0fdf4 100%)',
            padding: '24px 28px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 16
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <PropostaBadge
                  icon={<Calculator size={13} color="#2563eb" />}
                  bg="#ffffff"
                  border="#bfdbfe"
                  color="#1d4ed8"
                  fontSize={11}
                  fontWeight={800}
                  padding="3px 9px"
                  style={{ boxShadow: '0 1px 3px rgba(37,99,235,0.08)' }}
                >
                  MATRÍCULAS & MENSALIDADES
                </PropostaBadge>

                <PropostaBadge
                  icon={<Sparkles size={13} color="#059669" />}
                  bg="#ffffff"
                  border="#a7f3d0"
                  color="#047857"
                  fontSize={11}
                  fontWeight={800}
                  padding="3px 9px"
                  style={{ boxShadow: '0 1px 3px rgba(5,150,105,0.08)' }}
                >
                  ANO LETIVO {anoLetivo}
                </PropostaBadge>
              </div>

              <h1 style={{ fontSize: 26, fontWeight: 900, color: '#0f172a', margin: '0 0 4px', letterSpacing: '-0.02em' }}>
                Tabela de Valores & Simulador Comercial
              </h1>
              <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>
                Busca de alunos e responsáveis sincronizada com o ERP, cálculo automático de descontos e modelos de WhatsApp personalizáveis salvos no banco.
              </p>
            </div>

            {/* Ações do Topo */}
            <div className="valores-header-actions" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', background: '#ffffff', padding: '4px', borderRadius: 12, border: '1px solid #cbd5e1', gap: 4, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                {anosDisponiveis.map(ano => {
                  const isCur = anoLetivo === ano
                  const hasCfg = allConfigs.some(c => String(c.ano) === String(ano) && c.series.length > 0)
                  return (
                    <button
                      key={ano}
                      onClick={() => handleSelectAnoLetivo(ano)}
                      title={hasCfg ? `Ano Letivo ${ano} configurado` : `Ano Letivo ${ano} sem configuração`}
                      style={{
                        padding: '6px 14px',
                        borderRadius: 8,
                        fontSize: 12,
                        fontWeight: 800,
                        border: 'none',
                        cursor: 'pointer',
                        background: isCur ? '#2563eb' : 'transparent',
                        color: isCur ? '#ffffff' : '#64748b',
                        boxShadow: isCur ? '0 2px 6px rgba(37,99,235,0.25)' : 'none',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      {ano}
                    </button>
                  )
                })}
              </div>

              <button
                onClick={handlePrint}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  background: '#ffffff', color: '#334155',
                  border: '1px solid #cbd5e1', borderRadius: 12,
                  padding: '8px 16px', fontSize: 12, fontWeight: 700,
                  cursor: 'pointer', boxShadow: '0 2px 4px rgba(0,0,0,0.04)',
                  transition: 'all 0.2s'
                }}
              >
                <Printer size={15} color="#64748b" />
                <span>Imprimir / PDF</span>
              </button>
            </div>
          </div>

          {/* Abas */}
          <div className="valores-tabs-container no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '14px 28px', background: '#ffffff' }}>
            {[
              { id: 'simulador', label: 'Simulador & WhatsApp', icon: <Sparkles size={16} /> },
              { id: 'tabela-matriculas', label: `Tabela de Matrículas (Antecipação ${anoLetivo})`, icon: <FileSpreadsheet size={16} /> },
              { id: 'matriz-mensalidades', label: 'Grade de Mensalidades', icon: <Percent size={16} /> },
              { id: 'ampliacao-periodo', label: 'Ampliação de Período (2x e 3x)', icon: <Clock size={16} /> },
              { id: 'servicos', label: 'Serviços & Convênios', icon: <Layers size={16} /> },
              { id: 'configuracoes', label: `Configurações (${anoLetivo})`, icon: <Settings size={16} /> },
            ].map(tab => {
              const isActive = activeTab === tab.id
              const isCfgTab = tab.id === 'configuracoes'
              return (
                <button
                  key={tab.id}
                  onClick={() => handleSelectMainTab(tab.id as any)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    padding: '10px 18px', borderRadius: 12, fontSize: 13, fontWeight: 700,
                    cursor: 'pointer',
                    border: isCfgTab && !isActive ? '1px solid #cbd5e1' : 'none',
                    transition: 'all 0.2s ease',
                    background: isActive ? (isCfgTab ? '#0f172a' : '#2563eb') : (isCfgTab ? '#f8fafc' : '#f1f5f9'),
                    color: isActive ? '#ffffff' : (isCfgTab ? '#0f172a' : '#475569'),
                    boxShadow: isActive ? '0 4px 12px rgba(37, 99, 235, 0.25)' : 'none',
                    marginLeft: isCfgTab ? 'auto' : 0
                  }}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {isCfgTab && configIsDirty && (
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#f59e0b' }} />
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {/* ─── ABA 1: SIMULADOR & GERADOR WHATSAPP ─── */}
        {activeTab === 'simulador' && (
          <div className="valores-grid-wrapper" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 24, alignItems: 'start' }}>
            
            {/* Coluna Esquerda: Formulário do Simulador */}
            <div className="valores-form-container no-print" style={{ display: 'flex', flexDirection: 'column', gap: 20, position: 'relative', zIndex: isStudentDropdownOpen ? 40 : 1 }}>
              
              {/* Card 1: Busca & Identificação da Família */}
              <div style={{
                background: '#ffffff',
                borderRadius: 20,
                border: '1px solid #e2e8f0',
                boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)',
                overflow: 'visible',
                position: 'relative',
                zIndex: isStudentDropdownOpen ? 50 : 2,
                display: 'flex',
                flexDirection: 'column'
              }}>
                <div style={{
                  background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #1e3a8a 100%)',
                  padding: '16px 22px',
                  borderBottom: '1px solid #1e293b',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  borderTopLeftRadius: 19,
                  borderTopRightRadius: 19
                }}>
                  <h2 style={{ fontSize: 14, fontWeight: 800, color: '#ffffff', display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                    <User size={18} color="#60a5fa" />
                    1. Identificação & Busca no Banco de Alunos
                  </h2>
                  {nomeAluno && (
                    <button
                      onClick={handleClearStudent}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 4,
                        fontSize: 11, fontWeight: 700, color: '#f87171',
                        background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.3)',
                        padding: '4px 10px', borderRadius: 8, cursor: 'pointer',
                        boxShadow: '0 1px 2px rgba(0,0,0,0.2)'
                      }}
                    >
                      <X size={12} />
                      Limpar Seleção
                    </button>
                  )}
                </div>

                <div style={{ padding: 22, display: 'flex', flexDirection: 'column' }}>
                  {/* Campo de Busca Rápida no ERP com Autocomplete */}
                  <div ref={searchContainerRef} style={{ position: 'relative', marginBottom: 16, zIndex: 100 }}>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 800, color: '#1e40af', marginBottom: 6 }}>
                      🔍 Buscar Aluno ou Responsável cadastrado no sistema:
                    </label>
                    <div style={{ position: 'relative' }}>
                      <Search size={16} color="#64748b" style={{ position: 'absolute', left: 12, top: 12 }} />
                      <input
                        type="text"
                        placeholder="Digite o nome do aluno ou responsável..."
                        value={studentSearchInput}
                        onChange={e => {
                          setStudentSearchInput(e.target.value)
                          setIsStudentDropdownOpen(true)
                        }}
                        onFocus={() => {
                          if (studentSearchResults.length > 0) setIsStudentDropdownOpen(true)
                        }}
                        style={{
                          width: '100%', padding: '10px 36px 10px 38px', borderRadius: 12,
                          border: '2px solid #93c5fd', background: '#f0f7ff',
                          fontSize: 13, fontWeight: 600, color: '#000000', outline: 'none', boxSizing: 'border-box'
                        }}
                      />
                      {isSearchingStudents ? (
                        <Loader2 size={16} color="#2563eb" className="animate-spin" style={{ position: 'absolute', right: 12, top: 12 }} />
                      ) : studentSearchInput ? (
                        <X size={16} color="#94a3b8" onClick={() => setStudentSearchInput('')} style={{ position: 'absolute', right: 12, top: 12, cursor: 'pointer' }} />
                      ) : null}
                    </div>

                    {/* Dropdown de Resultados da Busca */}
                    {isStudentDropdownOpen && studentSearchResults.length > 0 && (
                      <div style={{
                        position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 9999, marginTop: 4,
                        background: '#ffffff', borderRadius: 14, border: '1px solid #cbd5e1',
                        boxShadow: '0 12px 36px rgba(0,0,0,0.22)', maxHeight: 280, overflowY: 'auto'
                      }}>
                        {studentSearchResults.map(res => (
                          <div
                            key={res.id}
                            onClick={() => handleSelectStudent(res)}
                            style={{
                              padding: '10px 14px', borderBottom: '1px solid #f1f5f9', cursor: 'pointer',
                              transition: 'background 0.15s ease'
                            }}
                            onMouseEnter={e => (e.currentTarget.style.background = '#eff6ff')}
                            onMouseLeave={e => (e.currentTarget.style.background = '#ffffff')}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ fontSize: 13, fontWeight: 800, color: '#0f172a' }}>{res.nomeAluno || 'Responsável sem aluno vinculado'}</span>
                              {res.turma && (
                                <span style={{ fontSize: 10, fontWeight: 800, color: '#1d4ed8', background: '#eff6ff', padding: '2px 8px', borderRadius: 6 }}>
                                  {res.turma}
                                </span>
                              )}
                            </div>

                            {res.responsaveis.length > 0 && (
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                                {res.responsaveis.map(resp => (
                                  <span
                                    key={resp.id}
                                    style={{
                                      fontSize: 11, color: '#475569', background: '#f8fafc', border: '1px solid #e2e8f0',
                                      padding: '2px 6px', borderRadius: 4, display: 'inline-flex', alignItems: 'center', gap: 4
                                    }}
                                  >
                                    <strong>{resp.tipo}:</strong> {resp.nome} {resp.telefone ? `(${resp.telefone})` : ''}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Pílulas de Seleção de Responsáveis Vinculados */}
                  {availableResponsaveis.length > 0 && (
                    <div style={{ marginBottom: 14, padding: 12, borderRadius: 12, background: '#eff6ff', border: '1px solid #bfdbfe' }}>
                      <span style={{ display: 'block', fontSize: 11, fontWeight: 800, color: '#1e40af', marginBottom: 6 }}>
                        👥 Responsáveis Vinculados a este Aluno (Clique para selecionar o destinatário):
                      </span>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {availableResponsaveis.map(resp => {
                          const isSelected = selectedResponsavelId === resp.id || nomeResponsavel.toLowerCase() === resp.nome.toLowerCase()
                          return (
                            <button
                              key={resp.id}
                              onClick={() => handleSelectResponsavelPill(resp)}
                              style={{
                                display: 'flex', alignItems: 'center', gap: 6,
                                padding: '6px 12px', borderRadius: 10, fontSize: 11, fontWeight: 800,
                                cursor: 'pointer', border: isSelected ? '1px solid #2563eb' : '1px solid #cbd5e1',
                                background: isSelected ? '#2563eb' : '#ffffff',
                                color: isSelected ? '#ffffff' : '#334155',
                                boxShadow: isSelected ? '0 2px 6px rgba(37, 99, 235, 0.25)' : 'none',
                                transition: 'all 0.15s ease'
                              }}
                            >
                              <UserCheck size={13} color={isSelected ? '#ffffff' : '#2563eb'} />
                              <span>{resp.tipo}: <strong>{resp.nome}</strong></span>
                              {resp.telefone && <span style={{ opacity: isSelected ? 0.9 : 0.7, fontSize: 10 }}>• {resp.telefone}</span>}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {/* Campos de Entrada Editáveis */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 5 }}>Nome do Aluno</label>
                      <input
                        type="text"
                        placeholder="Ex: Gabriel Rossi"
                        value={nomeAluno}
                        onChange={e => setNomeAluno(e.target.value)}
                        style={{
                          width: '100%', padding: '9px 12px', borderRadius: 10,
                          border: '1px solid #cbd5e1', background: '#f8fafc',
                          fontSize: 12, color: '#000000', fontWeight: 600, outline: 'none', boxSizing: 'border-box'
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 5 }}>Nome do Responsável</label>
                      <input
                        type="text"
                        placeholder="Ex: Patrícia Rossi"
                        value={nomeResponsavel}
                        onChange={e => setNomeResponsavel(e.target.value)}
                        style={{
                          width: '100%', padding: '9px 12px', borderRadius: 10,
                          border: '1px solid #cbd5e1', background: '#f8fafc',
                          fontSize: 12, color: '#000000', fontWeight: 600, outline: 'none', boxSizing: 'border-box'
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 5 }}>WhatsApp / Celular</label>
                      <input
                        type="text"
                        placeholder="(67) 99999-9999"
                        value={telefone}
                        onChange={e => setTelefone(formatPhoneNumber(e.target.value))}
                        style={{
                          width: '100%', padding: '9px 12px', borderRadius: 10,
                          border: '1px solid #cbd5e1', background: '#f8fafc',
                          fontSize: 12, color: '#000000', fontWeight: 600, outline: 'none', boxSizing: 'border-box'
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Card 2: Série & Mensalidade */}
              <div style={{
                background: '#ffffff',
                borderRadius: 20,
                border: '1px solid #e2e8f0',
                boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column'
              }}>
                <div style={{
                  background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #2e1065 100%)',
                  padding: '16px 22px',
                  borderBottom: '1px solid #1e1b4b',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <h2 style={{ fontSize: 14, fontWeight: 800, color: '#ffffff', display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                      <GraduationCap size={18} color="#a5b4fc" />
                      2. Escolha a Série & Defina o Desconto
                    </h2>
                    <span style={{
                      fontSize: 10,
                      fontWeight: 800,
                      color: '#ffffff',
                      background: selectedSerieIds.length > 1 ? '#2563eb' : 'rgba(255, 255, 255, 0.15)',
                      border: '1px solid rgba(255, 255, 255, 0.25)',
                      padding: '2px 8px',
                      borderRadius: 12
                    }}>
                      {selectedSerieIds.length === 1 ? '1 série' : `${selectedSerieIds.length} séries`}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      onClick={handleSelectAllSeries}
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: '#e0e7ff',
                        background: 'rgba(255, 255, 255, 0.1)',
                        border: '1px solid rgba(255, 255, 255, 0.2)',
                        padding: '3px 8px',
                        borderRadius: 6,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      Todas as Séries
                    </button>
                    {selectedSerieIds.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setSelectedSerieIds([selectedSerieIds[0]])}
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: '#fca5a5',
                          background: 'rgba(239, 68, 68, 0.15)',
                          border: '1px solid rgba(239, 68, 68, 0.3)',
                          padding: '3px 8px',
                          borderRadius: 6,
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        Limpar Múltiplas
                      </button>
                    )}
                    <PropostaBadge
                      bg="rgba(255, 255, 255, 0.12)"
                      border="rgba(255, 255, 255, 0.2)"
                      color="#e0e7ff"
                      fontSize={11}
                      fontWeight={800}
                      padding="2.5px 8px"
                      style={{ boxShadow: '0 1px 2px rgba(0,0,0,0.1)' }}
                    >
                      Tabela Oficial {anoLetivo}
                    </PropostaBadge>
                  </div>
                </div>

                <div style={{ padding: 22, display: 'flex', flexDirection: 'column' }}>
                  {!hasData ? (
                    <div style={{
                      padding: '36px 20px',
                      textAlign: 'center',
                      background: '#f8fafc',
                      borderRadius: 14,
                      border: '1.5px dashed #cbd5e1',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 12
                    }}>
                      <div style={{
                        width: 48,
                        height: 48,
                        borderRadius: 14,
                        background: '#e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <Calendar size={24} color="#64748b" />
                      </div>
                      <div>
                        <h4 style={{ fontSize: 15, fontWeight: 800, color: '#1e293b', margin: '0 0 4px' }}>
                          Nenhuma tabela de valores cadastrada para {anoLetivo}
                        </h4>
                        <p style={{ fontSize: 13, color: '#64748b', margin: 0, maxWidth: 440 }}>
                          Configure as séries, mensalidades e campanhas deste ano letivo ou puxe de outro ano cadastrado.
                        </p>
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 6 }}>
                        <button
                          onClick={() => handleSelectMainTab('configuracoes')}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                            padding: '8px 18px',
                            borderRadius: 10,
                            background: '#2563eb',
                            color: '#ffffff',
                            fontWeight: 700,
                            fontSize: 12,
                            border: 'none',
                            cursor: 'pointer',
                            boxShadow: '0 2px 6px rgba(37, 99, 235, 0.25)'
                          }}
                        >
                          <Settings size={14} />
                          Configurar Ano {anoLetivo}
                        </button>
                        {anosDisponiveis.includes('2027') && anoLetivo !== '2027' && (
                          <button
                            onClick={() => handleSelectAnoLetivo('2027')}
                            style={{
                              padding: '8px 18px',
                              borderRadius: 10,
                              background: '#ffffff',
                              color: '#1e293b',
                              fontWeight: 700,
                              fontSize: 12,
                              border: '1px solid #cbd5e1',
                              cursor: 'pointer',
                            }}
                          >
                            Ir para 2027
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Dica de seleção múltipla */}
                      <div style={{
                    fontSize: 11,
                    color: '#475569',
                    marginBottom: 10,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: '#f8fafc',
                    padding: '6px 12px',
                    borderRadius: 8,
                    border: '1px solid #e2e8f0'
                  }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Sparkles size={13} color="#2563eb" />
                      <strong>Seleção Múltipla Ativa:</strong> Clique nos cards para marcar ou desmarcar mais de uma série.
                    </span>
                    {selectedSerieIds.length > 1 && (
                      <span style={{ fontSize: 10, fontWeight: 800, color: '#2563eb' }}>
                        Valores individuais e totais incluídos no WhatsApp
                      </span>
                    )}
                  </div>

                  {/* Grade de Séries com Checkbox */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10, maxHeight: 250, overflowY: 'auto', paddingRight: 4 }}>
                    {seriesList.map(serie => {
                      const isSelected = selectedSerieIds.includes(serie.id)
                      return (
                        <div
                          key={serie.id}
                          onClick={() => handleToggleSerie(serie.id)}
                          style={{
                            padding: 12, borderRadius: 12,
                            border: isSelected ? '2px solid #2563eb' : '1px solid #e2e8f0',
                            background: isSelected ? '#eff6ff' : '#ffffff',
                            cursor: 'pointer',
                            display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
                            minHeight: 88,
                            boxShadow: isSelected ? '0 2px 8px rgba(37, 99, 235, 0.12)' : 'none',
                            transition: 'all 0.15s ease',
                            position: 'relative'
                          }}
                        >
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontSize: 13, fontWeight: 900, color: isSelected ? '#1e3a8a' : '#1e293b' }}>
                                {serie.nome}
                              </span>
                              <div style={{
                                width: 18,
                                height: 18,
                                borderRadius: 6,
                                background: isSelected ? '#2563eb' : '#f8fafc',
                                border: isSelected ? 'none' : '1.5px solid #cbd5e1',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                                transition: 'all 0.15s ease'
                              }}>
                                {isSelected && <Check size={12} color="#ffffff" strokeWidth={3} />}
                              </div>
                            </div>
                            {serie.detalhe && (
                              <span style={{ fontSize: 10, color: '#64748b', display: 'block', marginTop: 2 }}>{serie.detalhe}</span>
                            )}
                          </div>
                          <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                            <span style={{ fontSize: 10, color: '#94a3b8' }}>Mensalidade:</span>
                            <span style={{ fontSize: 12, fontWeight: 900, color: isSelected ? '#1d4ed8' : '#2563eb' }}>{fmt(serie.mensalidadeBase)}</span>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {/* Seletor de Desconto */}
                  <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid #f1f5f9', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 12, fontWeight: 800, color: '#334155', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Percent size={14} color="#d97706" />
                        Desconto na Mensalidade:
                      </span>
                      <span style={{ fontSize: 12, fontWeight: 900, color: '#000000', background: '#fef3c7', border: '1px solid #fde68a', padding: '4px 10px', borderRadius: 8 }}>
                        {descontoPercent > 0 ? `${descontoPercent}% (-${fmt(calculations.valorDescontoMensal)} / mês)` : '0% (Sem desconto)'}
                      </span>
                    </div>

                    {/* Atalhos */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {descontoAtalhos.map(btn => {
                        const isSel = descontoPercent === btn.val
                        return (
                          <button
                            key={btn.id || btn.val}
                            onClick={() => {
                              setDescontoPercent(btn.val)
                              if (!btn.isConvenio) setConvenioSelecionado('')
                            }}
                            style={{
                              padding: '6px 12px', borderRadius: 8, fontSize: 11, fontWeight: 800,
                              border: isSel ? '1px solid #d97706' : '1px solid #e2e8f0',
                              background: isSel ? '#d97706' : '#f8fafc',
                              color: isSel ? '#ffffff' : '#475569',
                              cursor: 'pointer', transition: 'all 0.15s'
                            }}
                          >
                            {btn.label}
                          </button>
                        )
                      })}
                    </div>

                    {/* Seletor rápido de Convênio (quando houver convênios cadastrados) */}
                    {CONVENIOS.length > 0 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>Convênio:</span>
                        <select
                          value={convenioSelecionado}
                          onChange={e => {
                            const nome = e.target.value
                            if (!nome) {
                              setConvenioSelecionado('')
                            } else {
                              handleSelectConvenio(nome)
                            }
                          }}
                          style={{
                            flex: 1, minWidth: 180, padding: '6px 10px', borderRadius: 8,
                            border: '1px solid #cbd5e1', background: '#f8fafc',
                            fontSize: 11.5, fontWeight: 700, color: '#1e293b', outline: 'none'
                          }}
                        >
                          <option value="">Sem convênio específico selecionado</option>
                          {CONVENIOS.map(c => (
                            <option key={c.id} value={c.nome}>
                              {c.nome} ({c.desconto}%)
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Slider com Input Amplo e Nítido */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 }}>
                      <input
                        type="range"
                        min="0"
                        max={maxSliderPct}
                        step="0.5"
                        value={Math.min(descontoPercent, maxSliderPct)}
                        onChange={e => {
                          setDescontoPercent(parseFloat(e.target.value) || 0)
                          setConvenioSelecionado('')
                        }}
                        style={{ flex: 1, accentColor: '#d97706', cursor: 'pointer' }}
                      />
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: '#ffffff',
                        border: '2px solid #cbd5e1',
                        borderRadius: 10,
                        padding: '6px 12px',
                        gap: 4,
                        minWidth: 80,
                        boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                      }}>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={descontoPercent}
                          onChange={e => {
                            const val = e.target.value.replace(',', '.')
                            if (val === '') {
                              setDescontoPercent(0)
                              setConvenioSelecionado('')
                              return
                            }
                            if (/^\d*\.?\d*$/.test(val)) {
                              const num = parseFloat(val)
                              if (!isNaN(num)) {
                                setDescontoPercent(num > 100 ? 100 : num)
                                setConvenioSelecionado('')
                              }
                            }
                          }}
                          style={{
                            width: 50,
                            background: 'transparent',
                            border: 'none',
                            fontSize: 15,
                            fontWeight: 900,
                            color: '#000000',
                            textAlign: 'center',
                            outline: 'none',
                            padding: 0
                          }}
                        />
                        <span style={{ fontSize: 14, fontWeight: 900, color: '#000000' }}>%</span>
                      </div>
                    </div>
                  </div>
                    </>
                  )}
                </div>
              </div>

              {hasData && (
                <>
                  {/* Card 3: Campanha de Matrícula Antecipada com Opção "Todas" */}
                  <div style={{
                background: '#ffffff',
                borderRadius: 20,
                border: '1px solid #e2e8f0',
                boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column'
              }}>
                <div style={{
                  background: 'linear-gradient(135deg, #022c22 0%, #064e3b 50%, #065f46 100%)',
                  padding: '16px 22px',
                  borderBottom: '1px solid #064e3b',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}>
                  <h2 style={{ fontSize: 14, fontWeight: 800, color: '#ffffff', display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                    <Calendar size={18} color="#6ee7b7" />
                    3. {nomeCampanha} ({anoLetivo})
                  </h2>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {isMultiMeses && (
                      <PropostaBadge
                        bg="rgba(255, 255, 255, 0.15)"
                        border="rgba(255, 255, 255, 0.25)"
                        color="#a7f3d0"
                        fontSize={11}
                        fontWeight={800}
                        padding="2.5px 8px"
                      >
                        {isAllMeses ? `Todas as ${etapasAtivas.length} etapas` : `${selectedMeses.length} etapas selecionadas`}
                      </PropostaBadge>
                    )}
                    <PropostaBadge
                      bg="rgba(255, 255, 255, 0.12)"
                      border="rgba(255, 255, 255, 0.2)"
                      color="#a7f3d0"
                      fontSize={11}
                      fontWeight={800}
                      padding="2.5px 8px"
                      style={{ boxShadow: '0 1px 2px rgba(0,0,0,0.1)' }}
                    >
                      Base: 1 Mensalidade
                    </PropostaBadge>
                  </div>
                </div>

                <div style={{ padding: 22, display: 'flex', flexDirection: 'column' }}>
                  {/* Meses de Antecipação incluindo o botão TODAS */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
                    {ANTECIPACAO_REGRAS.map(regra => {
                      const isTodas = regra.mes === 'Todas'
                      const isSelected = isTodas ? isAllMeses : selectedMeses.includes(regra.mes)
                      const isRef = !isTodas && isSelected && currentAntecipacao.mes === regra.mes
                      return (
                        <div
                          key={regra.mes}
                          onClick={() => handleToggleMes(regra.mes)}
                          role="button"
                          tabIndex={0}
                          title={isTodas ? 'Selecionar todas as etapas' : `Selecionar ${regra.mes}`}
                          style={{
                            padding: 12, borderRadius: 12,
                            border: isRef
                              ? '2.5px solid #059669'
                              : (isSelected
                                ? (isTodas ? '2px solid #8b5cf6' : '1.5px solid #10b981')
                                : (isTodas ? '1px solid #e9d5ff' : '1px solid #e2e8f0')),
                            background: isRef
                              ? '#ecfdf5'
                              : (isSelected
                                ? (isTodas ? '#f5f3ff' : '#f0fdf4')
                                : (isTodas ? '#faf5ff' : '#ffffff')),
                            cursor: 'pointer',
                            boxShadow: isRef
                              ? '0 3px 10px rgba(5, 150, 105, 0.22)'
                              : (isSelected
                                ? (isTodas ? '0 2px 10px rgba(139, 92, 246, 0.25)' : '0 2px 6px rgba(5, 150, 105, 0.1)')
                                : 'none'),
                            transition: 'all 0.15s ease',
                            userSelect: 'none'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: 12, fontWeight: 800, color: isTodas ? '#6b21a8' : '#0f172a' }}>
                              {regra.mes === 'Todas' ? 'Todas' : regra.mes}
                            </span>
                            <div style={{
                              width: 18, height: 18, borderRadius: '50%',
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                              background: isSelected ? (isTodas ? '#7c3aed' : '#059669') : 'transparent',
                              border: isSelected ? 'none' : '1.5px solid #cbd5e1'
                            }}>
                              {isSelected && (
                                <Check size={12} color="#ffffff" strokeWidth={3} />
                              )}
                            </div>
                          </div>
                          <div style={{ fontSize: 11, fontWeight: 900, color: isTodas ? '#7c3aed' : '#047857', marginTop: 4 }}>
                            {regra.destaque}
                          </div>
                          <div style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>{regra.descricao}</div>
                        </div>
                      )
                    })}
                  </div>

                  {/* Forma de Pagamento */}
                  <div style={{ marginTop: 14, padding: 14, borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#334155' }}>Condição de Pagamento:</span>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          onClick={() => setFormaMatricula('avista')}
                          style={{
                            padding: '6px 12px', borderRadius: 8, fontSize: 11, fontWeight: 800, border: 'none', cursor: 'pointer',
                            background: formaMatricula === 'avista' ? '#059669' : '#ffffff',
                            color: formaMatricula === 'avista' ? '#ffffff' : '#475569',
                            boxShadow: formaMatricula === 'avista' ? '0 2px 6px rgba(5,150,105,0.25)' : '0 1px 3px rgba(0,0,0,0.05)',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          À Vista {isMultiMeses ? `(até ${Math.max(...calculations.campanhaEtapasTotais.filter(e => selectedMeses.includes(e.mes)).map(e => e.aVistaPct), 0)}% desc.)` : `(${currentAntecipacao.aVistaPct}% desc.)`}
                        </button>
                        <button
                          onClick={() => setFormaMatricula('parcelado')}
                          style={{
                            padding: '6px 12px', borderRadius: 8, fontSize: 11, fontWeight: 800, border: 'none', cursor: 'pointer',
                            background: formaMatricula === 'parcelado' ? '#059669' : '#ffffff',
                            color: formaMatricula === 'parcelado' ? '#ffffff' : '#475569',
                            boxShadow: formaMatricula === 'parcelado' ? '0 2px 6px rgba(5,150,105,0.25)' : '0 1px 3px rgba(0,0,0,0.05)',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          Parcelado {isMultiMeses ? `(até ${Math.max(...calculations.campanhaEtapasTotais.filter(e => selectedMeses.includes(e.mes)).map(e => e.parceladoPct), 0)}% desc.)` : `(${currentAntecipacao.parceladoPct}% desc.)`}
                        </button>
                        <button
                          onClick={() => setFormaMatricula('ambos')}
                          style={{
                            padding: '6px 12px', borderRadius: 8, fontSize: 11, fontWeight: 800, border: 'none', cursor: 'pointer',
                            background: formaMatricula === 'ambos' ? 'linear-gradient(135deg, #059669, #2563eb)' : '#ffffff',
                            color: formaMatricula === 'ambos' ? '#ffffff' : '#475569',
                            boxShadow: formaMatricula === 'ambos' ? '0 2px 8px rgba(37,99,235,0.3)' : '0 1px 3px rgba(0,0,0,0.05)',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          Ambos (À Vista + Parcelado)
                        </button>
                      </div>
                    </div>

                    {(formaMatricula === 'parcelado' || formaMatricula === 'ambos') && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #e2e8f0', paddingTop: 8, flexWrap: 'wrap', gap: 6 }}>
                        <span style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Parcelas do Cartão (em até {maxParcelasCampanha}x sem juros):</span>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {Array.from({ length: maxParcelasCampanha }, (_, i) => i + 1).map(p => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setNumParcelasMatricula(p)}
                              style={{
                                width: 28, height: 28, borderRadius: 6, fontSize: 11, fontWeight: 800, cursor: 'pointer',
                                background: numParcelasMatricula === p ? '#059669' : '#ffffff',
                                color: numParcelasMatricula === p ? '#ffffff' : '#475569',
                                border: numParcelasMatricula === p ? 'none' : '1px solid #cbd5e1'
                              }}
                            >
                              {p}x
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Valor Calculado - Exibição para Múltiplos Meses ou para Mês Específico */}
                    {isMultiMeses ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '8px 12px',
                          borderRadius: 8,
                          background: '#f5f3ff',
                          border: '1px solid #ddd6fe'
                        }}>
                          <span style={{ fontSize: 11, fontWeight: 800, color: '#6d28d9', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <Calendar size={14} /> {isAllMeses ? `Cronograma Completo da Campanha (${anoLetivo}):` : `Etapas Selecionadas (${selectedMeses.length}):`}
                          </span>
                          <span style={{ fontSize: 10, fontWeight: 700, color: '#7c3aed' }}>
                            {isAllMeses ? 'Todas as etapas e descontos incluídos no WhatsApp' : formatListWithAnd(selectedMeses)}
                          </span>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
                          {calculations.campanhaEtapasTotais.filter(e => selectedMeses.includes(e.mes)).map(etapa => {
                            const isRef = etapa.mes === currentAntecipacao.mes
                            return (
                              <div
                                key={etapa.mes}
                                style={{
                                  background: '#ffffff',
                                  borderRadius: 10,
                                  padding: '10px 12px',
                                  border: isRef ? '1.5px solid #059669' : '1px solid #e2e8f0',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 4
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <span style={{ fontSize: 11, fontWeight: 800, color: '#0f172a' }}>{etapa.mes}</span>
                                  <span style={{
                                    fontSize: 9,
                                    fontWeight: 800,
                                    color: isRef ? '#047857' : '#475569',
                                    background: isRef ? '#ecfdf5' : '#f1f5f9',
                                    padding: '1px 5px',
                                    borderRadius: 4
                                  }}>
                                    {etapa.destaque}
                                  </span>
                                </div>

                                {(formaMatricula === 'avista' || formaMatricula === 'ambos') && (
                                  <div>
                                    <span style={{ fontSize: 9, color: '#64748b', display: 'block' }}>
                                      À Vista {etapa.aVistaPct > 0 ? `(${etapa.aVistaPct}% OFF)` : '(Tabela)'}:
                                    </span>
                                    <span style={{ fontSize: 13, fontWeight: 900, color: '#047857' }}>
                                      {fmt(etapa.aVistaTot)}
                                    </span>
                                  </div>
                                )}

                                {(formaMatricula === 'parcelado' || formaMatricula === 'ambos') && (
                                  <div>
                                    <span style={{ fontSize: 9, color: '#64748b', display: 'block' }}>
                                      Parcelado {etapa.parceladoPct > 0 ? `(${etapa.parceladoPct}% OFF)` : '(Tabela)'}:
                                    </span>
                                    <span style={{ fontSize: 11, fontWeight: 800, color: '#1d4ed8' }}>
                                      {numParcelasMatricula}x de {fmt(etapa.parcelaTot)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ) : formaMatricula === 'ambos' ? (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 }}>
                        {/* Opção 1: À Vista */}
                        <div style={{ background: '#ffffff', borderRadius: 10, padding: '10px 12px', border: '1px solid #a7f3d0', display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span style={{ fontSize: 10, fontWeight: 800, color: '#047857', textTransform: 'uppercase' }}>
                            1. À Vista ({calculations.aVistaPct}% OFF):
                          </span>
                          <span style={{ fontSize: 16, fontWeight: 900, color: '#047857' }}>
                            {fmt(calculations.valorMatriculaFinalAVista)}
                          </span>
                          <span style={{ fontSize: 10, color: '#64748b' }}>
                            De ~{fmt(calculations.valorMatriculaOriginal)}~ (Economia de {fmt(calculations.valorDescontoMatriculaAVista)})
                          </span>
                        </div>

                        {/* Opção 2: Parcelado */}
                        <div style={{ background: '#ffffff', borderRadius: 10, padding: '10px 12px', border: '1px solid #bfdbfe', display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span style={{ fontSize: 10, fontWeight: 800, color: '#1d4ed8', textTransform: 'uppercase' }}>
                            2. Parcelado ({calculations.parceladoPct}% OFF):
                          </span>
                          <span style={{ fontSize: 16, fontWeight: 900, color: '#1d4ed8' }}>
                            {fmt(calculations.valorMatriculaFinalParcelado)}
                          </span>
                          <span style={{ fontSize: 10, fontWeight: 700, color: '#475569' }}>
                            {numParcelasMatricula}x de {fmt(calculations.valorParcelaMatricula)} sem juros
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div style={{ background: '#ffffff', borderRadius: 10, padding: '10px 14px', border: '1px solid #a7f3d0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <span style={{ fontSize: 11, fontWeight: 700, color: '#0f172a', display: 'block' }}>
                            Matrícula ({formaMatricula === 'avista' ? 'À Vista' : `${numParcelasMatricula}x`}):
                          </span>
                          <span style={{ fontSize: 10, color: '#64748b' }}>De ~{fmt(calculations.valorMatriculaOriginal)}~</span>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <span style={{ fontSize: 16, fontWeight: 900, color: '#047857', display: 'block' }}>
                            {fmt(calculations.valorMatriculaFinal)}
                          </span>
                          {formaMatricula === 'parcelado' && (
                            <span style={{ fontSize: 11, fontWeight: 700, color: '#475569' }}>
                              ({numParcelasMatricula}x de {fmt(calculations.valorParcelaMatricula)})
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Card 4: Serviços Opcionais */}
              <div style={{
                background: '#ffffff',
                borderRadius: 20,
                border: '1px solid #e2e8f0',
                boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column'
              }}>
                <div style={{
                  background: 'linear-gradient(135deg, #1e1b4b 0%, #2e1065 50%, #4c1d95 100%)',
                  padding: '16px 22px',
                  borderBottom: '1px solid #2e1065',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}>
                  <h2 style={{ fontSize: 14, fontWeight: 800, color: '#ffffff', display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                    <Layers size={18} color="#c084fc" />
                    4. Serviços Opcionais & Extracurriculares
                  </h2>
                  <PropostaBadge
                    bg="rgba(255, 255, 255, 0.12)"
                    border="rgba(255, 255, 255, 0.2)"
                    color="#e9d5ff"
                    fontSize={11}
                    fontWeight={700}
                    padding="2.5px 8px"
                    style={{ boxShadow: '0 1px 2px rgba(0,0,0,0.1)' }}
                  >
                    Marque para incluir
                  </PropostaBadge>
                </div>

                <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {/* Material Didático / Livros com Seleção Múltipla */}
                  <div style={{
                    padding: '12px 14px', borderRadius: 12,
                    background: incluirMaterial ? '#faf5ff' : '#f8fafc',
                    border: incluirMaterial ? '1.5px solid #a855f7' : '1px solid #e2e8f0',
                    display: 'flex', flexDirection: 'column', gap: 10,
                    transition: 'all 0.15s ease'
                  }}>
                    <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <input
                          type="checkbox"
                          checked={incluirMaterial}
                          onChange={e => handleToggleIncluirMaterial(e.target.checked)}
                          style={{ width: 17, height: 17, accentColor: '#7c3aed', cursor: 'pointer' }}
                        />
                        <div>
                          <span style={{ fontSize: 12, fontWeight: 800, color: '#1e293b', display: 'block' }}>
                            Taxa de Material Didático / Livros
                          </span>
                          <span style={{ fontSize: 10, color: '#64748b' }}>
                            {incluirMaterial
                              ? `${selectedMaterialIds.length} ${selectedMaterialIds.length === 1 ? 'material selecionado' : 'materiais selecionados'} • Parcelamento em até ${MAX_PARCELAS_MATERIAL}x no cartão`
                              : `Opcional (anual) • Parcelamento em até ${MAX_PARCELAS_MATERIAL}x no cartão sem juros`}
                          </span>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <span style={{ fontSize: 13, fontWeight: 900, color: incluirMaterial ? '#6d28d9' : '#334155', display: 'block' }}>
                          {incluirMaterial && selectedMaterialIds.length > 1
                            ? `Valores por item (até ${MAX_PARCELAS_MATERIAL}x)`
                            : fmt(calculations.valorMaterial)}
                        </span>
                        <span style={{ fontSize: 9, color: incluirMaterial ? '#7c3aed' : '#94a3b8', fontWeight: 700 }}>
                          {incluirMaterial
                            ? (selectedMaterialIds.length > 1 ? '✓ Demonstrados abaixo com parcelamento' : `✓ Incluído na Proposta (em até ${MAX_PARCELAS_MATERIAL}x)`)
                            : 'Opcional (anual)'}
                        </span>
                      </div>
                    </label>

                    {incluirMaterial && (
                      <div style={{
                        borderTop: '1px solid #e9d5ff',
                        paddingTop: 10,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: 10, fontWeight: 800, color: '#6d28d9', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            Selecione os materiais (parcelamento em até {MAX_PARCELAS_MATERIAL}x sem juros):
                          </span>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedMaterialIds(getDefaultMaterialIdsForSeriesDynamic(selectedSeries, OPCOES_MATERIAIS))
                              }}
                              style={{
                                background: 'none', border: 'none', fontSize: 10, color: '#7c3aed',
                                fontWeight: 700, cursor: 'pointer', textDecoration: 'underline', padding: 0
                              }}
                            >
                              Sugerido
                            </button>
                            <span style={{ fontSize: 10, color: '#cbd5e1' }}>•</span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedMaterialIds(OPCOES_MATERIAIS.map(m => m.id))
                              }}
                              style={{
                                background: 'none', border: 'none', fontSize: 10, color: '#7c3aed',
                                fontWeight: 700, cursor: 'pointer', textDecoration: 'underline', padding: 0
                              }}
                            >
                              Marcar Todos
                            </button>
                          </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 6 }}>
                          {OPCOES_MATERIAIS.map(opcao => {
                            const isSelected = selectedMaterialIds.includes(opcao.id)
                            return (
                              <div
                                key={opcao.id}
                                onClick={() => handleToggleMaterial(opcao.id)}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  padding: '8px 12px',
                                  borderRadius: 8,
                                  background: isSelected ? '#f5f3ff' : '#ffffff',
                                  border: isSelected ? '1.5px solid #7c3aed' : '1px solid #e2e8f0',
                                  cursor: 'pointer',
                                  transition: 'all 0.12s ease'
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => {}} // Evento tratado pelo card pai
                                    style={{ width: 15, height: 15, accentColor: '#7c3aed', cursor: 'pointer' }}
                                  />
                                  <div>
                                    <span style={{ fontSize: 11, fontWeight: isSelected ? 800 : 700, color: isSelected ? '#581c87' : '#1e293b', display: 'block' }}>
                                      {opcao.nome}
                                    </span>
                                    <span style={{ fontSize: 9.5, color: '#64748b' }}>
                                      {opcao.segmento}
                                    </span>
                                  </div>
                                </div>
                                <div style={{ textAlign: 'right' }}>
                                  <span style={{
                                    fontSize: 11.5,
                                    fontWeight: 900,
                                    color: isSelected ? '#7c3aed' : '#475569',
                                    background: isSelected ? '#ede9fe' : '#f1f5f9',
                                    padding: '2px 8px',
                                    borderRadius: 6,
                                    display: 'block'
                                  }}>
                                    {fmt(opcao.valor)}
                                  </span>
                                  <span style={{ fontSize: 9, color: isSelected ? '#6d28d9' : '#64748b', fontWeight: 700 }}>
                                    ou até {MAX_PARCELAS_MATERIAL}x de {fmt(opcao.valor / MAX_PARCELAS_MATERIAL)}
                                  </span>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Extracurricular (Apenas Conjunto Informativo) */}
                  {extrasConfig.ativo && (
                  <div style={{
                    padding: '14px 16px', borderRadius: 14,
                    background: incluirExtracurricular ? '#eff6ff' : '#f8fafc',
                    border: incluirExtracurricular ? '1.5px solid #3b82f6' : '1px solid #e2e8f0',
                    display: 'flex', flexDirection: 'column', gap: 10,
                    transition: 'all 0.15s ease'
                  }}>
                    <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', margin: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <input
                          type="checkbox"
                          checked={incluirExtracurricular}
                          onChange={e => handleToggleIncluirExtracurricular(e.target.checked)}
                          style={{ width: 17, height: 17, accentColor: '#2563eb', cursor: 'pointer' }}
                        />
                        <div>
                          <span style={{ fontSize: 12.5, fontWeight: 800, color: '#1e293b', display: 'block' }}>
                            Atividades Extracurriculares ({extrasConfig.frequenciaTexto})
                          </span>
                          <span style={{ fontSize: 10.5, color: '#64748b' }}>
                            {extrasConfig.modalidades.length > 0 ? extrasConfig.modalidades.join(' • ') : 'Sem modalidades cadastradas'} • {fmt(extrasConfig.valorMensal)}/mês cada
                          </span>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <span style={{ fontSize: 13, fontWeight: 900, color: incluirExtracurricular ? '#2563eb' : '#334155', display: 'block' }}>
                          {`${fmt(extrasConfig.valorMensal)} / mês cada`}
                        </span>
                        <span style={{ fontSize: 9.5, color: incluirExtracurricular ? '#2563eb' : '#94a3b8', fontWeight: 700 }}>
                          {incluirExtracurricular ? `✓ Informado na Proposta (${fmt(extrasConfig.valorMensal)} cada)` : 'Opcional (por modalidade)'}
                        </span>
                      </div>
                    </label>

                    {incluirExtracurricular && (
                      <div style={{
                        borderTop: '1px solid #bfdbfe',
                        paddingTop: 10,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: 10, fontWeight: 800, color: '#1d4ed8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            Modalidades inclusas na proposta ({fmt(extrasConfig.valorMensal)}/mês cada):
                          </span>
                          <span style={{ fontSize: 9.5, fontWeight: 700, color: '#1d4ed8', background: '#dbeafe', padding: '2px 8px', borderRadius: 10 }}>
                            Conjunto Informativo
                          </span>
                        </div>

                        <div style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                          gap: 8
                        }}>
                          {extrasConfig.modalidades.map(ativ => (
                            <div
                              key={ativ}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '8px 12px',
                                borderRadius: 8,
                                background: '#ffffff',
                                border: '1px solid #bfdbfe',
                                boxShadow: '0 1px 3px rgba(37, 99, 235, 0.08)'
                              }}
                            >
                              <span style={{
                                fontSize: 11.5,
                                fontWeight: 700,
                                color: '#1e40af',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6
                              }}>
                                <Award size={13} color="#2563eb" />
                                {ativ}
                              </span>
                              <span style={{
                                fontSize: 10,
                                fontWeight: 800,
                                color: '#2563eb',
                                background: '#eff6ff',
                                padding: '2px 6px',
                                borderRadius: 6
                              }}>
                                {fmt(extrasConfig.valorMensal)}/mês
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  )}

                  {/* Progressão Parcial (DP) */}
                  {dpConfig.ativo && (
                  <div style={{
                    padding: '12px 14px', borderRadius: 12,
                    background: incluirDP ? '#fffbeb' : '#f8fafc',
                    border: incluirDP ? '1.5px solid #f59e0b' : '1px solid #e2e8f0',
                    display: 'flex', flexDirection: 'column', gap: 8,
                    transition: 'all 0.15s ease'
                  }}>
                    <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <input
                          type="checkbox"
                          checked={incluirDP}
                          onChange={e => setIncluirDP(e.target.checked)}
                          style={{ width: 17, height: 17, accentColor: '#d97706', cursor: 'pointer' }}
                        />
                        <div>
                          <span style={{ fontSize: 12, fontWeight: 800, color: '#1e293b', display: 'block' }}>Progressão Parcial (DP)</span>
                          <span style={{ fontSize: 10, color: '#64748b' }}>
                            Dependência curricular • {fmt(dpConfig.valorPorMateria)}/mês por matéria (até {dpConfig.maxMaterias})
                          </span>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <span style={{ fontSize: 13, fontWeight: 900, color: incluirDP ? '#d97706' : '#334155', display: 'block' }}>
                          {fmt(dpConfig.valorPorMateria * numMateriasDP)}/mês
                        </span>
                        <span style={{ fontSize: 9, color: incluirDP ? '#d97706' : '#94a3b8', fontWeight: 700 }}>
                          {incluirDP ? `✓ ${numMateriasDP} ${numMateriasDP > 1 ? 'matérias' : 'matéria'} • mensal` : `${fmt(dpConfig.valorPorMateria)}/mês cada`}
                        </span>
                      </div>
                    </label>

                    {incluirDP && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #fef3c7', paddingTop: 8, flexWrap: 'wrap', gap: 6 }}>
                        <span style={{ fontSize: 11, color: '#92400e', fontWeight: 700 }}>Quantidade de matérias em DP:</span>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                          {Array.from({ length: dpConfig.maxMaterias }, (_, i) => i + 1).map(n => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setNumMateriasDP(n)}
                              style={{
                                padding: '4px 12px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer',
                                background: numMateriasDP === n ? '#d97706' : '#ffffff',
                                color: numMateriasDP === n ? '#ffffff' : '#475569',
                                border: numMateriasDP === n ? 'none' : '1px solid #cbd5e1',
                                boxShadow: numMateriasDP === n ? '0 1px 3px rgba(217,119,6,0.25)' : 'none'
                              }}
                            >
                              {n} {n === 1 ? 'matéria' : 'matérias'} ({fmt(n * dpConfig.valorPorMateria)}/mês)
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  )}
                </div>
              </div>
                </>
              )}

            </div>

            {/* Coluna Direita: Resumo da Proposta & WhatsApp */}
            <div className="valores-proposal-wrapper" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              
              {/* Barra de Ações Rápidas da Proposta */}
              <div className="valores-actions-toolbar no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: '#1e293b', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={15} color="#2563eb" />
                  Orçamento Comercial • Proposta Oficial
                </span>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>

                  {/* 1. Salvar Proposta em PDF Oficial (1 página no tamanho exato) */}
                  <button
                    onClick={hasData ? handleSavePDF : () => showToast(`Nenhum valor cadastrado para o Ano Letivo ${anoLetivo}`)}
                    disabled={isGeneratingPdf || !hasData}
                    title={hasData ? "Salvar proposta comercial em PDF oficial (escolher local e nome)" : `Nenhum valor cadastrado para ${anoLetivo}`}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6,
                      background: pdfSavedSuccess
                        ? 'linear-gradient(135deg, #059669 0%, #047857 100%)'
                        : 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: 10,
                      padding: '7px 14px',
                      fontSize: 12,
                      fontWeight: 800,
                      opacity: hasData ? 1 : 0.45,
                      cursor: !hasData ? 'not-allowed' : isGeneratingPdf ? 'not-allowed' : 'pointer',
                      boxShadow: pdfSavedSuccess
                        ? '0 2px 8px rgba(5,150,105,0.3)'
                        : '0 2px 8px rgba(37,99,235,0.3)',
                      transition: 'all 0.15s'
                    }}
                  >
                    {isGeneratingPdf ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : pdfSavedSuccess ? (
                      <CheckCheck size={15} />
                    ) : (
                      <Download size={15} />
                    )}
                    <span>{isGeneratingPdf ? 'Gerando PDF...' : pdfSavedSuccess ? 'PDF Salvo!' : 'Salvar PDF'}</span>
                  </button>

                  {/* 2. Baixar Imagem Oficial em Ultra-HD (PNG) */}
                  <button
                    onClick={hasData ? handleDownloadImage : () => showToast(`Nenhum valor cadastrado para o Ano Letivo ${anoLetivo}`)}
                    disabled={isDownloadingImage || !hasData}
                    title={hasData ? "Baixar imagem da proposta em altíssima resolução (PNG Ultra-HD)" : `Nenhum valor cadastrado para ${anoLetivo}`}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6,
                      background: imageDownloadedSuccess
                        ? 'linear-gradient(135deg, #059669 0%, #047857 100%)'
                        : 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: 10,
                      padding: '7px 14px',
                      fontSize: 12,
                      fontWeight: 800,
                      opacity: hasData ? 1 : 0.45,
                      cursor: !hasData ? 'not-allowed' : isDownloadingImage ? 'not-allowed' : 'pointer',
                      boxShadow: imageDownloadedSuccess
                        ? '0 2px 8px rgba(5,150,105,0.3)'
                        : '0 2px 8px rgba(2,132,199,0.3)',
                      transition: 'all 0.15s'
                    }}
                  >
                    {isDownloadingImage ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : imageDownloadedSuccess ? (
                      <CheckCheck size={15} />
                    ) : (
                      <Camera size={15} />
                    )}
                    <span>{isDownloadingImage ? 'Baixando...' : imageDownloadedSuccess ? 'Imagem Baixada!' : 'Baixar Imagem'}</span>
                  </button>

                  {/* 3. Copiar Imagem da Proposta (Colar onde quiser: Ctrl+V / Cmd+V) */}
                  <button
                    onClick={hasData ? handleCopyProposal : () => showToast(`Nenhum valor cadastrado para o Ano Letivo ${anoLetivo}`)}
                    disabled={isCopyingProposal || !hasData}
                    title={hasData ? "Copiar proposta para a área de transferência (colar no WhatsApp, Word, etc.)" : `Nenhum valor cadastrado para ${anoLetivo}`}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6,
                      background: proposalCopiedSuccess
                        ? 'linear-gradient(135deg, #059669 0%, #047857 100%)'
                        : 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: 10,
                      padding: '7px 14px',
                      fontSize: 12,
                      fontWeight: 800,
                      opacity: hasData ? 1 : 0.45,
                      cursor: !hasData ? 'not-allowed' : isCopyingProposal ? 'not-allowed' : 'pointer',
                      boxShadow: proposalCopiedSuccess
                        ? '0 2px 8px rgba(5,150,105,0.3)'
                        : '0 2px 8px rgba(99,102,241,0.3)',
                      transition: 'all 0.15s'
                    }}
                  >
                    {isCopyingProposal ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : proposalCopiedSuccess ? (
                      <CheckCheck size={15} />
                    ) : (
                      <Copy size={15} />
                    )}
                    <span>{isCopyingProposal ? 'Copiando...' : proposalCopiedSuccess ? 'Proposta Copiada!' : 'Copiar Proposta'}</span>
                  </button>

                  {/* 4. Imprimir Proposta (Folha A4 Limpa) */}
                  <button
                    onClick={hasData ? handlePrint : () => showToast(`Nenhum valor cadastrado para o Ano Letivo ${anoLetivo}`)}
                    disabled={!hasData}
                    title={hasData ? "Imprimir proposta oficial em folha A4" : `Nenhum valor cadastrado para ${anoLetivo}`}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 5,
                      background: '#ffffff', color: '#334155',
                      border: '1px solid #cbd5e1', borderRadius: 10,
                      padding: '7px 12px', fontSize: 11.5, fontWeight: 700,
                      opacity: hasData ? 1 : 0.45,
                      cursor: !hasData ? 'not-allowed' : 'pointer',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
                    }}
                  >
                    <Printer size={14} />
                    <span>Imprimir</span>
                  </button>
                </div>
              </div>

              {/* Card Resumo do Orçamento (Proposta Comercial Oficial) */}
              <div
                ref={propostaCardRef}
                id="proposta-card-imprimir"
                style={{
                  background: '#ffffff',
                  borderRadius: 20,
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
                  WebkitFontSmoothing: 'antialiased',
                  MozOsxFontSmoothing: 'grayscale',
                  textRendering: 'optimizeLegibility'
                }}
              >
                <div style={{
                  background: 'linear-gradient(135deg, #1e40af 0%, #2563eb 50%, #60a5fa 100%)',
                  padding: '20px 24px',
                  borderBottom: '1px solid rgba(255, 255, 255, 0.2)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 14
                }}>
                  {/* Lado Esquerdo: Logo + Título + Aluno/Séries */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1 }}>
                    {/* Logo do Colégio Impacto */}
                    <div style={{
                      width: 56,
                      height: 56,
                      borderRadius: 16,
                      background: '#ffffff',
                      padding: 6,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 4px 16px rgba(0, 0, 0, 0.20)',
                      flexShrink: 0
                    }}>
                      <img
                        src="/logo-impacto.png"
                        alt="Colégio Impacto"
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      />
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <span style={{
                        fontSize: 11.5,
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        letterSpacing: '0.07em',
                        color: '#dbeafe',
                        display: 'block'
                      }}>
                        {propostaConfig.nomeInstituicao} • {propostaConfig.subtituloProposta}
                      </span>

                      <h3 style={{ fontSize: 23, fontWeight: 900, color: '#ffffff', margin: '3px 0 0 0', lineHeight: 1.2 }}>
                        {!hasData
                          ? `Sem Valores para ${anoLetivo}`
                          : selectedSeries.length === 1
                          ? currentSerie?.nome
                          : `${selectedSeries.length} Opções de Turno`}
                      </h3>

                      {/* Nome do Aluno quando houver */}
                      {nomeAluno.trim() ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                          <span style={{
                            fontSize: 12.5,
                            fontWeight: 800,
                            color: '#ffffff',
                            background: 'rgba(255, 255, 255, 0.25)',
                            border: '1px solid rgba(255, 255, 255, 0.35)',
                            padding: '3px 12px',
                            borderRadius: 20,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6
                          }}>
                            <GraduationCap size={14} color="#ffffff" />
                            Aluno(a): {nomeAluno.trim()}
                          </span>

                          {nomeResponsavel.trim() && (
                            <span style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: '#eff6ff',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5
                            }}>
                              <User size={13} color="#bfdbfe" />
                              Resp: {nomeResponsavel.trim()}
                            </span>
                          )}

                          {selectedSeries.length > 1 && (
                            <span style={{ fontSize: 11.5, color: '#dbeafe', fontWeight: 600 }}>
                              • {selectedSeries.map(s => s.nome).join(' • ')}
                            </span>
                          )}
                        </div>
                      ) : (
                        selectedSeries.length > 1 && (
                          <span style={{ fontSize: 12, color: '#e0f2fe', display: 'block', marginTop: 4, fontWeight: 600 }}>
                            {selectedSeries.map(s => s.nome).join(' • ')}
                          </span>
                        )
                      )}
                    </div>
                  </div>

                  {/* Lado Direito: Badges Oficiais da Proposta */}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 7, flexShrink: 0 }}>
                    <PropostaBadge
                      icon={<Sparkles size={13} color="#ffffff" />}
                      bg="rgba(255, 255, 255, 0.20)"
                      border="rgba(255, 255, 255, 0.40)"
                      color="#ffffff"
                      fontSize={12}
                      fontWeight={900}
                      padding="4px 12px"
                      borderRadius={8}
                      style={{ boxShadow: '0 2px 8px rgba(0, 0, 0, 0.10)' }}
                    >
                      Ano Letivo {anoLetivo}
                    </PropostaBadge>

                    <PropostaBadge
                      icon={<CheckCircle2 size={12} color="#93c5fd" />}
                      bg="rgba(15, 23, 42, 0.25)"
                      border="rgba(255, 255, 255, 0.25)"
                      color="#e0f2fe"
                      fontSize={11.5}
                      fontWeight={800}
                      padding="4px 12px"
                      borderRadius={8}
                    >
                      {hasData ? propostaConfig.seloProposta : 'Sem Dados'}
                    </PropostaBadge>
                  </div>
                </div>


                <div style={{ padding: '22px 26px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {!hasData ? (
                    <div style={{
                      padding: '48px 24px',
                      textAlign: 'center',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 12
                    }}>
                      <div style={{
                        width: 56,
                        height: 56,
                        borderRadius: 16,
                        background: '#f1f5f9',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <Calendar size={28} color="#94a3b8" />
                      </div>
                      <h4 style={{ fontSize: 17, fontWeight: 900, color: '#1e293b', margin: 0 }}>
                        Nenhum valor cadastrado para {anoLetivo}
                      </h4>
                      <p style={{ fontSize: 13, color: '#64748b', margin: 0, maxWidth: 380, lineHeight: 1.5 }}>
                        Configure as séries, descontos e campanhas do <strong>Ano Letivo {anoLetivo}</strong> ou importe os dados de outro ano.
                      </p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 8 }}>
                        <button
                          onClick={() => handleSelectMainTab('configuracoes')}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                            padding: '9px 20px',
                            borderRadius: 10,
                            background: '#2563eb',
                            color: '#ffffff',
                            fontSize: 12,
                            fontWeight: 800,
                            border: 'none',
                            cursor: 'pointer',
                            boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)'
                          }}
                        >
                          <Settings size={14} />
                          Configurar Ano {anoLetivo}
                        </button>
                        {anosDisponiveis.includes('2027') && anoLetivo !== '2027' && (
                          <button
                            onClick={() => handleSelectAnoLetivo('2027')}
                            style={{
                              padding: '9px 18px',
                              borderRadius: 10,
                              background: '#ffffff',
                              color: '#1e293b',
                              fontSize: 12,
                              fontWeight: 800,
                              border: '1px solid #cbd5e1',
                              cursor: 'pointer',
                            }}
                          >
                            Ir para 2027
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Métricas Principais (Sem somar mensalidades) */}
                  {selectedSeries.length === 1 ? (
                    <div className="print-avoid-break" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                      <div style={{ padding: '16px 20px', borderRadius: 16, background: '#eff6ff', border: '1.5px solid #bfdbfe', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: '0 2px 8px rgba(37, 99, 235, 0.04)' }}>
                        <div>
                          <span style={{ fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#1e40af', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                            <DollarSign size={15} color="#2563eb" />
                            Mensalidade {anoLetivo}
                          </span>
                          <span style={{ fontSize: 27, fontWeight: 900, color: '#1d4ed8', display: 'block', lineHeight: 1.15 }}>
                            {fmt(calculations.seriesCalc[0]?.mensalidadeLiq || 0)}
                            <span style={{ fontSize: 13.5, fontWeight: 600, color: '#64748b', marginLeft: 3 }}>/mês</span>
                          </span>
                        </div>
                        {descontoPercent > 0 && (
                          <div style={{ marginTop: 8 }}>
                            <PropostaBadge
                              bg="#ecfdf5"
                              border="#a7f3d0"
                              color="#059669"
                              fontSize={11.5}
                              fontWeight={800}
                              padding="4px 10px"
                            >
                              Economia: -{fmt(calculations.seriesCalc[0]?.descMensal || 0)}/mês
                            </PropostaBadge>
                          </div>
                        )}
                      </div>

                      <div style={{ padding: '16px 20px', borderRadius: 16, background: '#ecfdf5', border: '1.5px solid #a7f3d0', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: '0 2px 8px rgba(5, 150, 105, 0.04)' }}>
                        <div>
                          <span style={{ fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#065f46', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                            <Calendar size={15} color="#059669" />
                            Matrícula ({primeiroMesNome})
                          </span>
                          <span style={{ fontSize: 27, fontWeight: 900, color: '#047857', display: 'block', lineHeight: 1.15 }}>
                            {fmt(calculations.seriesCalc[0]?.finalMatAVista || 0)}
                            <span style={{ fontSize: 13.5, fontWeight: 700, color: '#059669', marginLeft: 4 }}>à vista</span>
                          </span>
                        </div>
                        <span style={{ fontSize: 12, fontWeight: 600, color: '#334155', display: 'block', marginTop: 6 }}>
                          ou em até <strong style={{ color: '#047857', fontWeight: 800 }}>{numParcelasMatricula}x de {fmt(calculations.seriesCalc[0]?.parcelaMat || 0)}</strong>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="print-avoid-break" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                      <div style={{ padding: '16px 20px', borderRadius: 16, background: '#eff6ff', border: '1.5px solid #bfdbfe', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: '0 2px 8px rgba(37, 99, 235, 0.04)' }}>
                        <div>
                          <span style={{ fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#1e40af', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                            <Layers size={15} color="#2563eb" />
                            Modalidades Selecionadas
                          </span>
                          <span style={{ fontSize: 24, fontWeight: 900, color: '#1d4ed8', display: 'block', lineHeight: 1.15 }}>
                            {selectedSeries.length} Opções de Turno
                          </span>
                        </div>
                        <span style={{ fontSize: 12, color: '#64748b', display: 'block', marginTop: 5, fontWeight: 500 }}>
                          Valores individuais detalhados abaixo
                        </span>
                      </div>

                      <div style={{ padding: '16px 20px', borderRadius: 16, background: '#ecfdf5', border: '1.5px solid #a7f3d0', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: '0 2px 8px rgba(5, 150, 105, 0.04)' }}>
                        <div>
                          <span style={{ fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#065f46', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                            <Sparkles size={15} color="#059669" />
                            Campanha ({primeiroMesNome})
                          </span>
                          <span style={{ fontSize: 24, fontWeight: 900, color: '#047857', display: 'block', lineHeight: 1.15 }}>
                            {calculations.aVistaPct > 0 ? `Até ${calculations.aVistaPct}% OFF` : 'Tabela Regular'}
                          </span>
                        </div>
                        <span style={{ fontSize: 12, color: '#475569', display: 'block', marginTop: 5, fontWeight: 500 }}>
                          Parcelamento em até {numParcelasMatricula}x sem juros
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Detalhamento Individual por Série (NUNCA SOMA MENSALIDADES) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#334155', display: 'flex', alignItems: 'center', gap: 7 }}>
                        <Layers size={16} color="#2563eb" />
                        {selectedSeries.length === 1 ? 'Condições da Série' : `Opções de Valores (${selectedSeries.length} modalidades)`}
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      {calculations.seriesCalc.map(sc => {
                        const isIntegral = sc.serie.temaCard === 'integral' || sc.serie.id === 'integral' || sc.serie.nome.toLowerCase().includes('integral')
                        const isIntermediario = sc.serie.temaCard === 'intermediario' || sc.serie.id === 'intermediario' || sc.serie.nome.toLowerCase().includes('intermediário') || sc.serie.nome.toLowerCase().includes('intermediario')

                        const theme = isIntegral
                          ? {
                              tag: 'Turno Integral',
                              badgeBg: '#f5f3ff',
                              badgeBorder: '#ddd6fe',
                              accentColor: '#7c3aed',
                              iconBoxBg: '#ede9fe',
                              icon: <Sparkles size={18} color="#7c3aed" />
                            }
                          : isIntermediario
                          ? {
                              tag: 'Turno Intermediário',
                              badgeBg: '#fffbeb',
                              badgeBorder: '#fde68a',
                              accentColor: '#d97706',
                              iconBoxBg: '#fef3c7',
                              icon: <Clock size={18} color="#d97706" />
                            }
                          : {
                              tag: 'Meio Período',
                              badgeBg: '#eff6ff',
                              badgeBorder: '#bfdbfe',
                              accentColor: '#2563eb',
                              iconBoxBg: '#eff6ff',
                              icon: <GraduationCap size={18} color="#2563eb" />
                            }

                        return (
                          <div
                            key={sc.serie.id}
                            className="print-avoid-break"
                            style={{
                              background: '#ffffff',
                              borderRadius: 18,
                              border: '1.5px solid #e2e8f0',
                              padding: '16px 18px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 13,
                              boxShadow: '0 2px 10px -2px rgba(15, 23, 42, 0.05)'
                            }}
                          >

                            {/* Cabeçalho Ultra Moderno da Opção */}
                            <div style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              gap: 10,
                              paddingBottom: 13,
                              borderBottom: '1px solid #f1f5f9'
                            }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'nowrap', minWidth: 0, flex: 1 }}>
                                <div style={{
                                  width: 44,
                                  height: 44,
                                  borderRadius: 12,
                                  background: theme.iconBoxBg,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0
                                }}>
                                  {theme.icon}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0, flex: 1 }}>
                                  <span style={{ fontSize: 20, fontWeight: 900, color: '#0f172a', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                                    {sc.serie.nome}
                                  </span>
                                  <PropostaBadge
                                    bg={theme.badgeBg}
                                    border={theme.badgeBorder}
                                    color={theme.accentColor}
                                    fontSize={11}
                                    fontWeight={800}
                                    padding="3.5px 10px"
                                    borderRadius={7}
                                  >
                                    {theme.tag.toUpperCase()}
                                  </PropostaBadge>
                                  {sc.serie.detalhe && (
                                    <PropostaBadge
                                      icon={<Utensils size={12} color="#92400e" />}
                                      bg="#fef3c7"
                                      border="#fde68a"
                                      color="#92400e"
                                      fontSize={11}
                                      fontWeight={800}
                                      padding="3.5px 10px"
                                      borderRadius={7}
                                    >
                                      {sc.serie.detalhe}
                                    </PropostaBadge>
                                  )}
                                </div>
                              </div>

                              {descontoPercent > 0 ? (
                                <PropostaBadge
                                  icon={<Sparkles size={12} color="#059669" />}
                                  bg="linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)"
                                  border="#a7f3d0"
                                  color="#065f46"
                                  fontSize={11.5}
                                  fontWeight={800}
                                  padding="3.5px 11px"
                                  borderRadius={7}
                                  style={{ boxShadow: '0 1px 2px rgba(5, 150, 105, 0.06)' }}
                                >
                                  Economia Anual: <strong style={{ color: '#047857', marginLeft: 4 }}>{fmt(sc.econAnualMensalidades)}</strong>
                                </PropostaBadge>
                              ) : (
                                <PropostaBadge
                                  icon={<ShieldCheck size={12} color="#64748b" />}
                                  bg="#f8fafc"
                                  border="#e2e8f0"
                                  color="#64748b"
                                  fontSize={11}
                                  fontWeight={700}
                                  padding="3.5px 10px"
                                  borderRadius={7}
                                >
                                  Tabela Padrão
                                </PropostaBadge>
                              )}
                            </div>

                            {/* Mensalidade Escolar */}
                            <div style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              background: descontoPercent > 0
                                ? 'linear-gradient(135deg, #f8fafc 0%, #f0fdf4 100%)'
                                : '#f8fafc',
                              padding: '13px 16px',
                              borderRadius: 14,
                              border: descontoPercent > 0 ? '1.5px solid #bbf7d0' : '1.5px solid #e2e8f0',
                              flexWrap: 'nowrap',
                              gap: 12
                            }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                                  <span style={{
                                    fontSize: 11.5,
                                    color: '#475569',
                                    fontWeight: 800,
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.04em',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 5
                                  }}>
                                    <DollarSign size={14} color="#2563eb" />
                                    Investimento Mensal ({anoLetivo}):
                                  </span>
                                </div>

                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                                  <span style={{
                                    fontSize: 25,
                                    fontWeight: 900,
                                    color: '#1d4ed8',
                                    whiteSpace: 'nowrap',
                                    lineHeight: 1.15
                                  }}>
                                    {fmt(sc.mensalidadeLiq)}
                                    <span style={{ fontSize: 13, fontWeight: 600, color: '#64748b', marginLeft: 3 }}>/mês</span>
                                  </span>

                                  {descontoPercent > 0 && (
                                    <span style={{
                                      fontSize: 12.5,
                                      color: '#94a3b8',
                                      textDecoration: 'line-through',
                                      fontWeight: 600,
                                      whiteSpace: 'nowrap'
                                    }}>
                                      Tabela: {fmt(sc.mensalidadeOrig)}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {descontoPercent > 0 ? (
                                <div style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'flex-end',
                                  gap: 3,
                                  flexShrink: 0
                                }}>
                                  <PropostaBadge
                                    icon={<Percent size={11} color="#059669" />}
                                    bg="#ecfdf5"
                                    border="#a7f3d0"
                                    color="#065f46"
                                    fontSize={11.5}
                                    fontWeight={800}
                                    padding="4px 10px"
                                  >
                                    Economia: <strong style={{ color: '#047857', marginLeft: 3 }}>-{fmt(sc.descMensal)}/mês</strong>
                                  </PropostaBadge>
                                  <span style={{ fontSize: 10.5, color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap' }}>
                                    12 parcelas com desconto garantido
                                  </span>
                                </div>
                              ) : (
                                <div style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'flex-end',
                                  gap: 3,
                                  flexShrink: 0
                                }}>
                                  <PropostaBadge
                                    bg="#f1f5f9"
                                    border="#e2e8f0"
                                    color="#64748b"
                                    fontSize={11}
                                    fontWeight={700}
                                    padding="3.5px 10px"
                                    borderRadius={7}
                                  >
                                    12 parcelas regulares
                                  </PropostaBadge>
                                </div>
                              )}
                            </div>

                            {/* Cronograma de Parcelamento e Matrícula de Todos os Meses */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                                <span style={{ fontSize: 12, fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <Calendar size={14} color="#059669" />
                                  Opções de Matrícula & Parcelamento por Mês:
                                </span>
                                <PropostaBadge
                                  bg="#f0fdf4"
                                  border="#bbf7d0"
                                  color="#065f46"
                                  fontSize={10.5}
                                  fontWeight={700}
                                  padding="3px 9px"
                                  borderRadius={6}
                                >
                                  Em até {numParcelasMatricula}x sem juros
                                </PropostaBadge>
                              </div>

                            <div style={{
                              display: 'grid',
                              gridTemplateColumns: `repeat(${sc.matCampanha.length}, minmax(0, 1fr))`,
                              gap: 8
                            }}>
                              {sc.matCampanha.map(m => {
                                const isSelectedMonth = selectedMeses.includes(m.mes)
                                const isRegular = m.mes === 'Regular'
                                const labelMes = isRegular ? 'A partir de Jan' : m.mes
                                const isHighlighted = isSelectedMonth && m.mes === currentAntecipacao.mes
                                const regraInfo = ANTECIPACAO_REGRAS.find(r => r.mes === m.mes)
                                const tagDestaque = m.aVistaPct > 0 ? (regraInfo?.destaque || `Até ${m.aVistaPct}% OFF`) : 'Padrão'

                                return (
                                  <div
                                    key={m.mes}
                                    onClick={() => handleSelectMesReferencia(m.mes)}
                                    role="button"
                                    tabIndex={0}
                                    title={`Clique para selecionar as condições de ${labelMes}`}
                                    style={{
                                      padding: '10px 11px',
                                      borderRadius: 14,
                                      background: isHighlighted
                                        ? 'linear-gradient(180deg, #f0fdf4 0%, #ffffff 50%)'
                                        : '#ffffff',
                                      border: isHighlighted
                                        ? '1.5px solid #10b981'
                                        : (isSelectedMonth ? '1.5px solid #cbd5e1' : '1px solid #f1f5f9'),
                                      boxShadow: isHighlighted
                                        ? '0 3px 10px -2px rgba(16, 185, 129, 0.18)'
                                        : '0 1px 4px rgba(0, 0, 0, 0.03)',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      justifyContent: 'space-between',
                                      gap: 7,
                                      opacity: isSelectedMonth ? 1 : 0.5,
                                      position: 'relative',
                                      cursor: 'pointer',
                                      transition: 'all 0.15s ease'
                                    }}
                                  >
                                    {/* Cabeçalho do Mês Sincronizado com o Site */}
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4, minHeight: 22 }}>
                                      <span style={{
                                        fontSize: 12.5,
                                        fontWeight: 900,
                                        color: isHighlighted ? '#065f46' : '#1e293b',
                                        whiteSpace: 'nowrap',
                                        lineHeight: 1.2
                                      }}>
                                        {labelMes}
                                      </span>
                                      <PropostaBadge
                                        bg={m.aVistaPct >= 20 ? '#ecfdf5' : (m.aVistaPct >= 15 ? '#eff6ff' : (m.aVistaPct > 0 ? '#fffbeb' : '#f8fafc'))}
                                        border={m.aVistaPct >= 20 ? '#a7f3d0' : (m.aVistaPct >= 15 ? '#bfdbfe' : (m.aVistaPct > 0 ? '#fde68a' : '#cbd5e1'))}
                                        color={m.aVistaPct >= 20 ? '#047857' : (m.aVistaPct >= 15 ? '#1e40af' : (m.aVistaPct > 0 ? '#92400e' : '#475569'))}
                                        fontSize={9.5}
                                        fontWeight={800}
                                        padding="2.5px 7px"
                                        borderRadius={6}
                                      >
                                        {tagDestaque}
                                      </PropostaBadge>
                                    </div>

                                    {/* Bloco À Vista */}
                                    <div style={{
                                      background: isHighlighted ? '#ffffff' : '#f8fafc',
                                      padding: '7px 9px',
                                      borderRadius: 9,
                                      border: isHighlighted ? '1px solid #bbf7d0' : '1px solid #e2e8f0',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 2.5
                                    }}>
                                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                                        <span style={{ fontSize: 9.5, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                                          À Vista
                                        </span>
                                        <PropostaBadge
                                          bg={m.aVistaPct > 0 ? '#dcfce7' : '#f1f5f9'}
                                          border={m.aVistaPct > 0 ? '#bbf7d0' : '#e2e8f0'}
                                          color={m.aVistaPct > 0 ? '#047857' : '#64748b'}
                                          fontSize={9.5}
                                          fontWeight={m.aVistaPct > 0 ? 800 : 700}
                                          padding="2px 6px"
                                          borderRadius={5}
                                        >
                                          {m.aVistaPct > 0 ? `${m.aVistaPct}% desc.` : 'Integral'}
                                        </PropostaBadge>
                                      </div>
                                      <div style={{
                                        fontSize: 15.5,
                                        fontWeight: 900,
                                        color: isHighlighted ? '#047857' : '#0f172a',
                                        lineHeight: 1.2,
                                        whiteSpace: 'nowrap'
                                      }}>
                                        {fmt(m.finalAVista)}
                                      </div>
                                      <div style={{
                                        fontSize: 9.5,
                                        color: m.descAVista > 0 ? '#059669' : '#94a3b8',
                                        fontWeight: m.descAVista > 0 ? 700 : 500,
                                        lineHeight: 1.2,
                                        whiteSpace: 'nowrap'
                                      }}>
                                        {m.descAVista > 0 ? `Economia: ${fmt(m.descAVista)}` : 'Sem desconto'}
                                      </div>
                                    </div>

                                    {/* Bloco Parcelado */}
                                    <div style={{
                                      background: isHighlighted ? '#ffffff' : '#f8fafc',
                                      padding: '7px 9px',
                                      borderRadius: 9,
                                      border: isHighlighted ? '1px solid #bbf7d0' : '1px solid #e2e8f0',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 2.5
                                    }}>
                                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                                        <span style={{ fontSize: 9.5, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                                          Até {numParcelasMatricula}x
                                        </span>
                                        <PropostaBadge
                                          bg={m.parceladoPct > 0 ? '#eff6ff' : '#f1f5f9'}
                                          border={m.parceladoPct > 0 ? '#bfdbfe' : '#e2e8f0'}
                                          color={m.parceladoPct > 0 ? '#1e40af' : '#64748b'}
                                          fontSize={9.5}
                                          fontWeight={m.parceladoPct > 0 ? 800 : 700}
                                          padding="2px 6px"
                                          borderRadius={5}
                                        >
                                          {m.parceladoPct > 0 ? `${m.parceladoPct}% desc.` : 'Sem juros'}
                                        </PropostaBadge>
                                      </div>
                                      <div style={{
                                        fontSize: 13.5,
                                        fontWeight: 900,
                                        color: '#1d4ed8',
                                        whiteSpace: 'nowrap',
                                        lineHeight: 1.2
                                      }}>
                                        {numParcelasMatricula}x de {fmt(m.parcela)}
                                      </div>
                                      <div style={{
                                        fontSize: 9.5,
                                        color: '#64748b',
                                        fontWeight: 600,
                                        lineHeight: 1.2,
                                        whiteSpace: 'nowrap'
                                      }}>
                                        Total: {fmt(m.finalParc)}
                                      </div>
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                    </div>
                  </div>

                  {/* Material Didático (se selecionado) */}
                  {incluirMaterial && selectedMaterialIds.length > 0 && (
                    <div className="print-avoid-break" style={{
                      background: '#faf5ff',
                      borderRadius: 14,
                      border: '1.5px solid #d8b4fe',
                      padding: '16px 20px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12
                    }}>
                      {/* Topo do Card de Materiais - Sem informação abaixo do título e sem badges */}
                      <div style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                        paddingBottom: 8,
                        borderBottom: '1.5px solid #ede9fe'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                          <BookOpen size={19} color="#7e22ce" />
                          <span style={{
                            fontSize: 14,
                            fontWeight: 900,
                            color: '#581c87',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em'
                          }}>
                            Material Didático & Livros ({selectedMaterialIds.length})
                          </span>
                        </div>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: '#7e22ce' }}>
                          Em até {MAX_PARCELAS_MATERIAL}x sem juros no cartão
                        </span>
                      </div>

                      {/* Lista Estruturada de Materiais - Sem informação abaixo do nome e parcelamento em texto puro (sem badge) */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {OPCOES_MATERIAIS.filter(m => selectedMaterialIds.includes(m.id)).map(m => (
                          <div
                            key={m.id}
                            style={{
                              background: '#ffffff',
                              borderRadius: 10,
                              border: '1px solid #e9d5ff',
                              padding: '11px 16px',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 14
                            }}
                          >
                            <span style={{ fontSize: 14, fontWeight: 800, color: '#1e1b4b' }}>
                              • {m.nome}
                            </span>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexShrink: 0 }}>
                              <span style={{ fontSize: 16, fontWeight: 900, color: '#581c87' }}>
                                {fmt(m.valor)}
                              </span>
                              <span style={{ fontSize: 12.5, fontWeight: 600, color: '#7e22ce' }}>
                                ({MAX_PARCELAS_MATERIAL}x de {fmt(m.valor / MAX_PARCELAS_MATERIAL)} sem juros)
                              </span>
                            </div>
                          </div>
                        ))}

                        {/* Totalizador quando houver mais de 1 material */}
                        {selectedMaterialIds.length > 1 && (
                          <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '12px 16px',
                            background: '#f3e8ff',
                            borderRadius: 10,
                            border: '1.5px solid #d8b4fe',
                            marginTop: 2,
                            gap: 14
                          }}>
                            <span style={{ fontSize: 14, fontWeight: 900, color: '#4c1d95' }}>
                              Total Material Didático:
                            </span>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexShrink: 0 }}>
                              <span style={{ fontSize: 17, fontWeight: 900, color: '#4c1d95' }}>
                                {fmt(calculations.valorMaterial)}
                              </span>
                              <span style={{ fontSize: 12.5, fontWeight: 700, color: '#7e22ce' }}>
                                ({MAX_PARCELAS_MATERIAL}x de {fmt(calculations.valorMaterial / MAX_PARCELAS_MATERIAL)} sem juros)
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Extracurriculares (se selecionado) */}
                  {incluirExtracurricular && extrasConfig.ativo && (
                    <div className="print-avoid-break" style={{
                      background: 'linear-gradient(135deg, #ffffff 0%, #f0f9ff 100%)',
                      borderRadius: 16,
                      border: '1.5px solid #bfdbfe',
                      padding: '15px 18px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      boxShadow: '0 2px 8px rgba(37, 99, 235, 0.04)'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{
                            width: 36,
                            height: 36,
                            borderRadius: 10,
                            background: '#dbeafe',
                            border: '1px solid #bfdbfe',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}>
                            <Award size={18} color="#2563eb" />
                          </div>
                          <div>
                            <span style={{ fontSize: 13.5, fontWeight: 900, color: '#1e40af', display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                              Atividades Extracurriculares
                            </span>
                            <span style={{ fontSize: 11.5, color: '#2563eb', fontWeight: 600 }}>
                              {extrasConfig.frequenciaTexto} por modalidade
                            </span>
                          </div>
                        </div>
                        <span style={{ fontSize: 13.5, fontWeight: 900, color: '#1d4ed8' }}>
                          {fmt(extrasConfig.valorMensal)}/mês cada
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 2 }}>
                        {extrasConfig.modalidades.map(at => (
                          <PropostaBadge
                            key={at}
                            bg="#ffffff"
                            border="#93c5fd"
                            color="#1e40af"
                            fontSize={12}
                            fontWeight={800}
                            padding="4px 14px"
                            borderRadius={8}
                            style={{
                              boxShadow: '0 1px 3px rgba(37, 99, 235, 0.08)'
                            }}
                          >
                            {at}
                          </PropostaBadge>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Progressão Parcial (DP) (se selecionado) */}
                  {incluirDP && dpConfig.ativo && (
                    <div className="print-avoid-break" style={{
                      background: '#fffbeb',
                      borderRadius: 14,
                      border: '1.5px solid #fde68a',
                      padding: '13px 18px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: 12.5,
                      color: '#92400e'
                    }}>
                      <span style={{ fontWeight: 800 }}>
                        Progressão Parcial ({numMateriasDP} {numMateriasDP > 1 ? 'matérias' : 'matéria'} • mensal):
                      </span>
                      <span style={{ fontWeight: 900, color: '#78350f', fontSize: 13.5 }}>
                        + {fmt(calculations.valorDP)}/mês ({fmt(dpConfig.valorPorMateria)}/mês cada)
                      </span>
                    </div>
                  )}

                  {/* Banner de Condições e Economia da Campanha */}
                  {(Boolean(currentAntecipacao) || calculations.aVistaPct > 0 || descontoPercent > 0) && (
                    <div className="print-avoid-break" style={{
                      marginTop: 2,
                      padding: '14px 20px',
                      borderRadius: 16,
                      background: 'linear-gradient(135deg, #064e3b 0%, #047857 50%, #059669 100%)',
                      color: '#ffffff',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 14,
                      boxShadow: '0 3px 12px rgba(5, 150, 105, 0.18)'
                    }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <Sparkles size={16} color="#6ee7b7" />
                          <span style={{ fontSize: 12, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#6ee7b7' }}>
                            Condições Especiais • {anoLetivo}
                          </span>
                        </div>

                        <span style={{ fontSize: 12.5, color: '#e6fffa', display: 'block', marginTop: 3, fontWeight: 600 }}>
                          {primeiroMesNome} • Cartão de crédito em até {numParcelasMatricula}x {currentAntecipacao.parceladoPct > 0 ? `com ${currentAntecipacao.parceladoPct}% off` : 'sem juros'}
                        </span>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <span style={{ fontSize: 10.5, color: '#a7f3d0', textTransform: 'uppercase', fontWeight: 800, display: 'block' }}>
                          Matrícula
                        </span>
                        {currentAntecipacao.aVistaPct > 0 ? (
                          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: 5, whiteSpace: 'nowrap' }}>
                            <span style={{ fontSize: 19, fontWeight: 900, color: '#ffffff', letterSpacing: '-0.02em' }}>
                              {currentAntecipacao.aVistaPct}% OFF
                            </span>
                            <span style={{ fontSize: 11, fontWeight: 800, color: '#a7f3d0', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                              à vista
                            </span>
                          </div>
                        ) : (
                          <span style={{ fontSize: 14, fontWeight: 900, color: '#ffffff', whiteSpace: 'nowrap', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                            Tabela Padrão
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                    </>
                  )}
                </div>
              </div>

              {/* Card WhatsApp com Gerenciador de Modelos */}
              <div
                className="valores-whatsapp-container no-print"
                style={{
                  background: '#ffffff',
                  borderRadius: 20,
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)',
                  overflow: 'hidden',
                  display: 'flex',
                flexDirection: 'column'
              }}>
                <div style={{
                  background: 'linear-gradient(135deg, #022c22 0%, #064e3b 50%, #047857 100%)',
                  padding: '18px 24px',
                  borderBottom: '1px solid #064e3b',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}>
                  <h3 style={{ fontSize: 14, fontWeight: 800, color: '#ffffff', display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                    <MessageSquare size={18} color="#34d399" />
                    Gerador de Mensagem WhatsApp
                  </h3>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      onClick={handleOpenEditorModal}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 4,
                        fontSize: 11, fontWeight: 800, color: '#ffffff',
                        background: 'rgba(255, 255, 255, 0.15)', border: '1px solid rgba(255, 255, 255, 0.3)',
                        padding: '4px 10px', borderRadius: 8, cursor: 'pointer',
                        boxShadow: '0 1px 2px rgba(0,0,0,0.1)'
                      }}
                    >
                      <Settings size={13} />
                      Editar Modelos
                    </button>
                    <span style={{ fontSize: 11, fontWeight: 800, color: '#6ee7b7', background: 'rgba(255, 255, 255, 0.1)', border: '1px solid rgba(255, 255, 255, 0.2)', padding: '3px 8px', borderRadius: 6, boxShadow: '0 1px 2px rgba(0,0,0,0.1)' }}>
                      Banco Conectado 🟢
                    </span>
                  </div>
                </div>

                <div style={{ padding: 24, display: 'flex', flexDirection: 'column' }}>
                  {!hasData ? (
                    <div style={{
                      padding: '36px 20px',
                      textAlign: 'center',
                      background: '#f8fafc',
                      borderRadius: 12,
                      border: '1px dashed #cbd5e1',
                      color: '#64748b',
                      fontSize: 13
                    }}>
                      <MessageSquare size={28} color="#94a3b8" style={{ margin: '0 auto 8px', display: 'block' }} />
                      <strong style={{ color: '#1e293b', display: 'block', marginBottom: 4 }}>
                        Propostas WhatsApp indisponíveis para {anoLetivo}
                      </strong>
                      Não há séries ou mensalidades cadastradas para este ano letivo. Acesse a aba <strong>Configurações ({anoLetivo})</strong> para cadastrar ou puxar os dados de outro ano.
                    </div>
                  ) : (
                    <>
                      {/* Seletor de Modelos */}
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                    {templates.map(tpl => {
                      const isSel = selectedTemplateId === tpl.id
                      return (
                        <button
                          key={tpl.id}
                          onClick={() => {
                            setSelectedTemplateId(tpl.id)
                            setCustomMsgOverride('')
                          }}
                          style={{
                            padding: '6px 12px', borderRadius: 8, fontSize: 11, fontWeight: 800, border: 'none', cursor: 'pointer',
                            background: isSel ? '#10b981' : '#f1f5f9',
                            color: isSel ? '#ffffff' : '#475569',
                            boxShadow: isSel ? '0 2px 6px rgba(16,185,129,0.25)' : 'none',
                            transition: 'all 0.15s'
                          }}
                        >
                          {tpl.titulo}
                        </button>
                      )
                    })}
                  </div>

                  {/* Textarea de Edição Direta */}
                  <div style={{ position: 'relative', marginBottom: 14 }}>
                    <textarea
                      rows={9}
                      value={activeMessage}
                      onChange={e => setCustomMsgOverride(e.target.value)}
                      style={{
                        width: '100%', padding: 12, borderRadius: 12,
                        border: '1px solid #a7f3d0', background: '#f0fdf4',
                        fontSize: 12, color: '#000000', fontWeight: 500, fontFamily: 'monospace',
                        lineHeight: 1.5, outline: 'none', resize: 'vertical', boxSizing: 'border-box'
                      }}
                    />
                    {customMsgOverride && (
                      <div style={{ position: 'absolute', right: 10, bottom: 10, display: 'flex', gap: 6 }}>
                        <button
                          onClick={handleSaveCurrentAsDefault}
                          disabled={isSavingDb}
                          style={{
                            display: 'flex', alignItems: 'center', gap: 4,
                            fontSize: 10, fontWeight: 800,
                            background: '#047857', color: '#ffffff',
                            border: 'none', borderRadius: 6,
                            padding: '4px 10px', cursor: 'pointer',
                            boxShadow: '0 2px 6px rgba(4,120,87,0.3)'
                          }}
                        >
                          {isSavingDb ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                          Salvar no Banco
                        </button>
                        <button
                          onClick={() => setCustomMsgOverride('')}
                          style={{
                            fontSize: 10, fontWeight: 700,
                            background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 6,
                            padding: '4px 8px', cursor: 'pointer', color: '#475569'
                          }}
                        >
                          Descartar
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Botões de Ação da Mensagem */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                    <button
                      onClick={handleCopyText}
                      style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                        padding: '12px 16px', borderRadius: 12, fontSize: 13, fontWeight: 800, border: '1px solid #cbd5e1',
                        background: copiedSuccess ? '#059669' : '#f8fafc',
                        color: copiedSuccess ? '#ffffff' : '#1e293b',
                        cursor: 'pointer', transition: 'all 0.15s',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                      }}
                    >
                      {copiedSuccess ? <CheckCheck size={16} /> : <FileText size={16} />}
                      <span>{copiedSuccess ? 'Texto Copiado!' : 'Copiar Texto da Mensagem'}</span>
                    </button>

                    <button
                      onClick={handleOpenWhatsApp}
                      style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                        padding: '12px 16px', borderRadius: 12, fontSize: 13, fontWeight: 800, border: 'none',
                        background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                        color: '#ffffff',
                        boxShadow: '0 4px 14px rgba(16, 185, 129, 0.3)',
                        cursor: 'pointer', transition: 'all 0.15s'
                      }}
                    >
                      <Send size={16} />
                      <span>{telefone.replace(/\D/g, '') ? 'Conversar com Responsável' : 'Abrir WhatsApp'}</span>
                    </button>
                  </div>
                    </>
                  )}
                </div>
              </div>

            </div>

          </div>
        )}

        {/* ─── ABA 2: TABELA DE MATRÍCULAS DINÂMICA ─── */}
        {activeTab === 'tabela-matriculas' && (() => {
          const etapasComDesconto = etapasAtivas.filter(e => e.aVistaPct > 0 || e.parceladoPct > 0)
          const colunasEtapas = etapasComDesconto.length > 0 ? etapasComDesconto : etapasAtivas
          const totalCols = 4 + colunasEtapas.length
          const maxDescTabela = colunasEtapas.length > 0 ? Math.max(...colunasEtapas.map(e => e.aVistaPct), 0) : 0

          return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            
            <div style={{
              background: '#ffffff',
              borderRadius: 20,
              border: '1px solid #e2e8f0',
              boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)',
              overflow: 'hidden'
            }}>
              <div style={{
                background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #1e3a8a 100%)',
                padding: '22px 28px',
                borderBottom: '1px solid #1e293b',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 14
              }}>
                <div>
                  <span style={{ fontSize: 11, fontWeight: 800, color: '#93c5fd', textTransform: 'uppercase' }}>{propostaConfig.nomeInstituicao} • {anoLetivo}</span>
                  <h2 style={{ fontSize: 20, fontWeight: 900, color: '#ffffff', margin: '2px 0 0' }}>Matrículas, Mensalidades e Serviços</h2>
                  <p style={{ fontSize: 12, color: '#94a3b8', margin: 0 }}>
                    {maxDescTabela > 0
                      ? `Descontos de antecipação com até ${maxDescTabela}% de desconto e parcelamento em até ${maxParcelasCampanha}x sem juros.`
                      : `Valores de matrícula e mensalidades para o Ano Letivo ${anoLetivo}.`}
                  </p>
                </div>

                <div style={{ position: 'relative', width: 260 }}>
                  <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: 10, top: 11 }} />
                  <input
                    type="text"
                    placeholder="Buscar série..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    style={{
                      width: '100%', padding: '8px 10px 8px 30px', borderRadius: 10,
                      border: '1px solid #cbd5e1', background: '#ffffff',
                      fontSize: 12, color: '#000000', outline: 'none', boxSizing: 'border-box'
                    }}
                  />
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 800 }}>
                      <th style={{ padding: '14px 16px' }}>Série / Modalidade</th>
                      <th style={{ padding: '14px 12px', textAlign: 'right' }}>Anuidade (12x)</th>
                      <th style={{ padding: '14px 12px', textAlign: 'right', background: '#eff6ff', color: '#1e40af' }}>Mensalidade {anoLetivo}</th>
                      {colunasEtapas.map(etapa => {
                        const tema = CAMPANHA_TEMAS[etapa.corTema] || CAMPANHA_TEMAS.slate
                        const parcQtd = etapa.maxParcelas || maxParcelasCampanha
                        return (
                          <th
                            key={etapa.id}
                            style={{
                              padding: '14px 12px',
                              textAlign: 'center',
                              background: tema.corBg,
                              color: tema.corText,
                              borderLeft: '1px solid #e2e8f0'
                            }}
                          >
                            <div>{etapa.mes.toUpperCase()}</div>
                            <div style={{ fontSize: 10, fontWeight: 700, color: tema.badgeText }}>
                              {etapa.aVistaPct}% À Vista | {etapa.parceladoPct}% {parcQtd}x
                            </div>
                          </th>
                        )
                      })}
                      <th style={{ padding: '14px 12px', textAlign: 'center' }}>Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSeries.length === 0 ? (
                      <tr>
                        <td colSpan={totalCols} style={{ textAlign: 'center', padding: '56px 20px', color: '#64748b' }}>
                          <div style={{
                            width: 52,
                            height: 52,
                            borderRadius: 14,
                            background: '#f1f5f9',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginBottom: 12
                          }}>
                            <FileSpreadsheet size={28} color="#94a3b8" />
                          </div>
                          <div style={{ fontSize: 16, fontWeight: 800, color: '#1e293b' }}>
                            {seriesList.length === 0
                              ? `Nenhum valor de matrícula cadastrado para o Ano Letivo ${anoLetivo}`
                              : `Nenhuma série encontrada para a busca "${searchQuery}"`}
                          </div>
                          {seriesList.length === 0 && (
                            <div style={{ fontSize: 13, color: '#64748b', marginTop: 4, maxWidth: 460, margin: '6px auto 16px' }}>
                              Configure as séries e descontos de campanha na aba <strong>Configurações ({anoLetivo})</strong> ou importe de outro ano.
                            </div>
                          )}
                          {seriesList.length === 0 && (
                            <button
                              onClick={() => handleSelectMainTab('configuracoes')}
                              style={{
                                display: 'inline-flex', alignItems: 'center', gap: 6,
                                padding: '8px 18px',
                                borderRadius: 10,
                                background: '#2563eb',
                                color: '#ffffff',
                                fontWeight: 700,
                                fontSize: 12,
                                border: 'none',
                                cursor: 'pointer',
                                boxShadow: '0 2px 6px rgba(37, 99, 235, 0.25)'
                              }}
                            >
                              <Settings size={14} />
                              Configurar Ano {anoLetivo}
                            </button>
                          )}
                        </td>
                      </tr>
                    ) : (
                      filteredSeries.map((serie, idx) => {
                        const base = serie.mensalidadeBase
                        const anuidade = serie.anuidadeAutomatica !== false ? base * 12 : serie.anuidadeBase

                        return (
                          <tr key={serie.id} style={{ borderBottom: '1px solid #f1f5f9', background: idx % 2 === 0 ? '#ffffff' : '#fafafa' }}>
                            <td style={{ padding: '12px 16px' }}>
                              <span style={{ fontWeight: 800, color: '#0f172a', display: 'block' }}>{serie.nome}</span>
                              {serie.detalhe && <span style={{ fontSize: 10, color: '#64748b' }}>{serie.detalhe}</span>}
                            </td>
                            <td style={{ padding: '12px', textAlign: 'right', color: '#64748b', fontWeight: 600 }}>{fmt(anuidade)}</td>
                            <td style={{ padding: '12px', textAlign: 'right', fontWeight: 900, color: '#2563eb', background: 'rgba(239, 246, 255, 0.4)' }}>
                              {fmt(base)}
                            </td>
                            {colunasEtapas.map(etapa => {
                              const tema = CAMPANHA_TEMAS[etapa.corTema] || CAMPANHA_TEMAS.slate
                              const aVistaVal = base * (1 - etapa.aVistaPct / 100)
                              const parcTotal = base * (1 - etapa.parceladoPct / 100)
                              const parcQtd = etapa.maxParcelas || maxParcelasCampanha
                              const parcVal = parcQtd > 0 ? parcTotal / parcQtd : parcTotal
                              return (
                                <td
                                  key={etapa.id}
                                  style={{
                                    padding: '12px',
                                    textAlign: 'center',
                                    borderLeft: '1px solid #f1f5f9',
                                    background: tema.badgeBg
                                  }}
                                >
                                  <span style={{ fontWeight: 900, color: tema.badgeText, display: 'block' }}>{fmt(aVistaVal)}</span>
                                  <span style={{ fontSize: 10, color: '#64748b' }}>{parcQtd}x de <strong>{fmt(parcVal)}</strong></span>
                                </td>
                              )
                            })}
                            <td style={{ padding: '12px', textAlign: 'center' }}>
                              <button
                                onClick={() => {
                                  setSelectedSerieIds([serie.id])
                                  handleSelectMainTab('simulador')
                                }}
                                style={{
                                  padding: '5px 12px', borderRadius: 8, fontSize: 11, fontWeight: 800,
                                  border: '1px solid #bfdbfe', background: '#eff6ff', color: '#1d4ed8',
                                  cursor: 'pointer'
                                }}
                              >
                                Simular
                              </button>
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div style={{ padding: '14px 18px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, color: '#64748b', flexWrap: 'wrap', gap: 10 }}>
                <span>{propostaConfig.observacaoTabelaMatriculas}</span>
                <span>Valores válidos para o Ano Letivo de {anoLetivo}.</span>
              </div>
            </div>

          </div>
          )
        })()}

        {/* ─── ABA 3: GRADE DE MENSALIDADES DINÂMICA ─── */}
        {activeTab === 'matriz-mensalidades' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            
            <div style={{
              background: '#ffffff',
              borderRadius: 20,
              border: '1px solid #e2e8f0',
              boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)',
              overflow: 'hidden'
            }}>
              <div style={{
                background: 'linear-gradient(135deg, #1e293b 0%, #451a03 50%, #78350f 100%)',
                padding: '22px 28px',
                borderBottom: '1px solid #451a03',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 14
              }}>
                <div>
                  <span style={{ fontSize: 11, fontWeight: 800, color: '#fcd34d', textTransform: 'uppercase' }}>{propostaConfig.nomeInstituicao} • {anoLetivo}</span>
                  <h2 style={{ fontSize: 20, fontWeight: 900, color: '#ffffff', margin: '2px 0 0' }}>Grade de Mensalidades e Descontos</h2>
                  <p style={{ fontSize: 12, color: '#cbd5e1', margin: 0 }}>Valores mensais líquidos por faixa de desconto configurada para {anoLetivo}.</p>
                </div>

                <div style={{ position: 'relative', width: 260 }}>
                  <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: 10, top: 11 }} />
                  <input
                    type="text"
                    placeholder="Buscar série..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    style={{
                      width: '100%', padding: '8px 10px 8px 30px', borderRadius: 10,
                      border: '1px solid #cbd5e1', background: '#ffffff',
                      fontSize: 12, color: '#000000', outline: 'none', boxSizing: 'border-box'
                    }}
                  />
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 800 }}>
                      <th style={{ padding: '14px 16px' }}>Série / Modalidade</th>
                      <th style={{ padding: '14px 12px', textAlign: 'right', background: '#f1f5f9', color: '#0f172a', borderRight: '1px solid #e2e8f0' }}>Mensalidade Original</th>
                      {gradeColunas.map(col => (
                        <th
                          key={col.id}
                          style={{
                            padding: '14px 12px', textAlign: 'right',
                            background: col.destaqueConvenio ? '#fff1f2' : 'transparent',
                            color: col.destaqueConvenio ? '#9f1239' : '#475569',
                            borderLeft: col.destaqueConvenio ? '1px solid #fecdd3' : 'none',
                            borderRight: col.destaqueConvenio ? '1px solid #fecdd3' : 'none'
                          }}
                        >
                          <div>{col.label}</div>
                          {col.destaqueConvenio && col.badgeTexto && <span style={{ fontSize: 9, color: '#e11d48' }}>{col.badgeTexto}</span>}
                        </th>
                      ))}
                      <th style={{ padding: '14px 12px', textAlign: 'center' }}>Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSeries.length === 0 ? (
                      <tr>
                        <td colSpan={3 + gradeColunas.length} style={{ textAlign: 'center', padding: '56px 20px', color: '#64748b' }}>
                          <div style={{
                            width: 52,
                            height: 52,
                            borderRadius: 14,
                            background: '#f1f5f9',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginBottom: 12
                          }}>
                            <Percent size={28} color="#94a3b8" />
                          </div>
                          <div style={{ fontSize: 16, fontWeight: 800, color: '#1e293b' }}>
                            {seriesList.length === 0
                              ? `Nenhuma grade de mensalidades cadastrada para o Ano Letivo ${anoLetivo}`
                              : `Nenhuma série encontrada para a busca "${searchQuery}"`}
                          </div>
                          {seriesList.length === 0 && (
                            <div style={{ fontSize: 13, color: '#64748b', marginTop: 4, maxWidth: 460, margin: '6px auto 16px' }}>
                              Cadastre as séries e faixas de desconto na aba <strong>Configurações ({anoLetivo})</strong>.
                            </div>
                          )}
                          {seriesList.length === 0 && (
                            <button
                              onClick={() => handleSelectMainTab('configuracoes')}
                              style={{
                                display: 'inline-flex', alignItems: 'center', gap: 6,
                                padding: '8px 18px',
                                borderRadius: 10,
                                background: '#2563eb',
                                color: '#ffffff',
                                fontWeight: 700,
                                fontSize: 12,
                                border: 'none',
                                cursor: 'pointer',
                                boxShadow: '0 2px 6px rgba(37, 99, 235, 0.25)'
                              }}
                            >
                              <Settings size={14} />
                              Configurar Ano {anoLetivo}
                            </button>
                          )}
                        </td>
                      </tr>
                    ) : (
                      filteredSeries.map((serie, idx) => {
                        const base = serie.mensalidadeBase
                        return (
                          <tr key={serie.id} style={{ borderBottom: '1px solid #f1f5f9', background: idx % 2 === 0 ? '#ffffff' : '#fafafa' }}>
                            <td style={{ padding: '12px 16px' }}>
                              <span style={{ fontWeight: 800, color: '#0f172a', display: 'block' }}>{serie.nome}</span>
                              {serie.detalhe && <span style={{ fontSize: 10, color: '#64748b' }}>{serie.detalhe}</span>}
                            </td>
                            <td style={{ padding: '12px', textAlign: 'right', fontWeight: 900, color: '#0f172a', background: 'rgba(241, 245, 249, 0.6)', borderRight: '1px solid #f1f5f9' }}>
                              {fmt(base)}
                            </td>
                            {gradeColunas.map(col => {
                              const val = base * (1 - (col.pct / 100))
                              const isConv = Boolean(col.destaqueConvenio)
                              return (
                                <td
                                  key={col.id}
                                  style={{
                                    padding: '12px', textAlign: 'right', fontWeight: 800,
                                    color: isConv ? '#be123c' : '#334155',
                                    background: isConv ? 'rgba(255, 241, 242, 0.5)' : 'transparent'
                                  }}
                                >
                                  {fmt(val)}
                                </td>
                              )
                            })}
                            <td style={{ padding: '12px', textAlign: 'center' }}>
                              <button
                                onClick={() => {
                                  setSelectedSerieIds([serie.id])
                                  handleSelectMainTab('simulador')
                                }}
                                style={{
                                  padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 800,
                                  border: '1px solid #fde68a', background: '#fef3c7', color: '#b45309',
                                  cursor: 'pointer'
                                }}
                              >
                                Calcular
                              </button>
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div style={{ padding: '14px 18px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', fontSize: 11, color: '#64748b' }}>
                {propostaConfig.observacaoGradeMensalidades}
              </div>
            </div>

          </div>
        )}

        {/* ─── ABA 4: AMPLIAÇÃO DE PERÍODO (COMPLEMENTO DE TURNO 2X E 3X) ─── */}
        {activeTab === 'ampliacao-periodo' && (
          <AmpliacaoPeriodoTab
            anoLetivo={String(anoLetivo)}
            nomeAluno={nomeAluno}
            nomeResponsavel={nomeResponsavel}
            whatsappCelular={telefone}
            dados={currentAnoConfig?.ampliacaoPeriodo}
            onOpenConfig={() => handleSelectMainTab('configuracoes')}
          />
        )}

        {/* ─── ABA 5: SERVIÇOS & CONVÊNIOS COM GRADIENTES SUAVES ─── */}
        {activeTab === 'servicos' && (
          (!currentAnoConfig || (!hasData && OPCOES_MATERIAIS.length === 0 && CONVENIOS.length === 0)) ? (
            <div style={{
              background: '#ffffff',
              borderRadius: 20,
              border: '1px solid #e2e8f0',
              boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)',
              overflow: 'hidden'
            }}>
              <div style={{
                background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #1e3a8a 100%)',
                padding: '22px 28px',
                borderBottom: '1px solid #1e293b'
              }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: '#93c5fd', textTransform: 'uppercase' }}>{propostaConfig.nomeInstituicao} • {anoLetivo}</span>
                <h2 style={{ fontSize: 20, fontWeight: 900, color: '#ffffff', margin: '2px 0 0' }}>Serviços Adicionais & Convênios</h2>
                <p style={{ fontSize: 12, color: '#94a3b8', margin: 0 }}>Diárias, progressão parcial (DP), materiais didáticos e convênios.</p>
              </div>
              <div style={{
                padding: '60px 24px',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12
              }}>
                <div style={{
                  width: 56,
                  height: 56,
                  borderRadius: 16,
                  background: '#f1f5f9',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <Layers size={28} color="#94a3b8" />
                </div>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: '#1e293b', margin: 0 }}>
                  Nenhum serviço ou valor adicional cadastrado para o Ano Letivo {anoLetivo}
                </h3>
                <p style={{ fontSize: 13, color: '#64748b', margin: 0, maxWidth: 460 }}>
                  Configure materiais, diárias, DP, atividades extracurriculares e convênios na aba <strong>Configurações ({anoLetivo})</strong>.
                </p>
                <button
                  onClick={() => handleSelectMainTab('configuracoes')}
                  style={{
                    marginTop: 6,
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    padding: '8px 18px',
                    borderRadius: 10,
                    background: '#2563eb',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: 12,
                    border: 'none',
                    cursor: 'pointer',
                    boxShadow: '0 2px 6px rgba(37, 99, 235, 0.25)'
                  }}
                >
                  <Settings size={14} />
                  Configurar Ano {anoLetivo}
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
            
            {/* Card 1: Diárias */}
            <div style={{ background: '#ffffff', borderRadius: 20, border: '1px solid #e2e8f0', boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
              <div style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #1e3a8a 100%)', padding: '16px 20px', borderBottom: '1px solid #1e293b', display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ padding: 8, borderRadius: 10, background: 'rgba(255, 255, 255, 0.15)', color: '#60a5fa', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }}><Calendar size={18} /></div>
                <div>
                  <h3 style={{ fontSize: 14, fontWeight: 800, color: '#ffffff', margin: 0 }}>Diárias Adicionais</h3>
                  <span style={{ fontSize: 11, color: '#93c5fd' }}>Permanência avulsa no contraturno</span>
                </div>
              </div>
              <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {diariasList.length === 0 ? (
                  <span style={{ fontSize: 12, color: '#64748b' }}>Nenhuma diária cadastrada.</span>
                ) : (
                  diariasList.map((d, i) => (
                    <div key={d.id} style={{ padding: '10px 14px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#1e293b' }}>{d.nome}</span>
                      <span style={{ fontSize: 14, fontWeight: 900, color: i === 0 ? '#2563eb' : '#475569' }}>{fmt(d.valor)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Card 2: DP */}
            {dpConfig.ativo && (
            <div style={{ background: '#ffffff', borderRadius: 20, border: '1px solid #e2e8f0', boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
              <div style={{ background: 'linear-gradient(135deg, #1e293b 0%, #451a03 50%, #78350f 100%)', padding: '16px 20px', borderBottom: '1px solid #451a03', display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ padding: 8, borderRadius: 10, background: 'rgba(255, 255, 255, 0.15)', color: '#fbbf24', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }}><BookOpen size={18} /></div>
                <div>
                  <h3 style={{ fontSize: 14, fontWeight: 800, color: '#ffffff', margin: 0 }}>Progressão Parcial (DP)</h3>
                  <span style={{ fontSize: 11, color: '#fde68a' }}>Dependência curricular • Cobrança mensal</span>
                </div>
              </div>
              <div style={{ padding: 20 }}>
                <div style={{ padding: '14px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#1e293b', display: 'block' }}>Taxa Mensal por Matéria</span>
                    <span style={{ fontSize: 10, color: '#64748b' }}>{dpConfig.descricao}</span>
                  </div>
                  <span style={{ fontSize: 16, fontWeight: 900, color: '#d97706', whiteSpace: 'nowrap' }}>
                    {fmt(dpConfig.valorPorMateria)} <span style={{ fontSize: 11, color: '#92400e', fontWeight: 700 }}>/ mês por matéria</span>
                  </span>
                </div>
              </div>
            </div>
            )}

            {/* Card 3: Material e Livros Didáticos */}
            <div style={{ background: '#ffffff', borderRadius: 20, border: '1px solid #e2e8f0', boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
              <div style={{ background: 'linear-gradient(135deg, #1e1b4b 0%, #2e1065 50%, #4c1d95 100%)', padding: '16px 20px', borderBottom: '1px solid #2e1065', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ padding: 8, borderRadius: 10, background: 'rgba(255, 255, 255, 0.15)', color: '#c084fc', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }}><Layers size={18} /></div>
                  <div>
                    <h3 style={{ fontSize: 14, fontWeight: 800, color: '#ffffff', margin: 0 }}>Material Didático & Livros</h3>
                    <span style={{ fontSize: 11, color: '#e9d5ff' }}>Tabela Oficial Anual</span>
                  </div>
                </div>
                <span style={{ fontSize: 10, fontWeight: 800, color: '#e9d5ff', background: 'rgba(255, 255, 255, 0.12)', border: '1px solid rgba(255, 255, 255, 0.2)', padding: '2px 8px', borderRadius: 12 }}>
                  Até {MAX_PARCELAS_MATERIAL}x no cartão
                </span>
              </div>
              <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {OPCOES_MATERIAIS.length === 0 ? (
                  <span style={{ fontSize: 12, color: '#64748b' }}>Nenhum material cadastrado.</span>
                ) : (
                  OPCOES_MATERIAIS.map((item) => (
                    <div key={item.id} style={{ padding: '8px 12px', borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <span style={{ fontSize: 11, fontWeight: 800, color: '#1e293b', display: 'block' }}>{item.nome}</span>
                        <span style={{ fontSize: 9, color: '#64748b' }}>{item.segmento}</span>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <span style={{ fontSize: 13, fontWeight: 900, color: '#7c3aed', display: 'block' }}>{fmt(item.valor)}</span>
                        <span style={{ fontSize: 9, color: '#6b21a8', fontWeight: 600 }}>até {MAX_PARCELAS_MATERIAL}x de {fmt(item.valor / MAX_PARCELAS_MATERIAL)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Card 4: Idades */}
            <div style={{ background: '#ffffff', borderRadius: 20, border: '1px solid #e2e8f0', boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
              <div style={{ background: 'linear-gradient(135deg, #022c22 0%, #064e3b 50%, #065f46 100%)', padding: '16px 20px', borderBottom: '1px solid #064e3b', display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ padding: 8, borderRadius: 10, background: 'rgba(255, 255, 255, 0.15)', color: '#6ee7b7', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }}><ShieldCheck size={18} /></div>
                <div>
                  <h3 style={{ fontSize: 14, fontWeight: 800, color: '#ffffff', margin: 0 }}>Idades por Nível</h3>
                  <span style={{ fontSize: 11, color: '#a7f3d0' }}>Completos até {idadesCorteConfig.dataCorteTexto}</span>
                </div>
              </div>
              <div style={{ padding: 20, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {idadesCorteConfig.itens.map(item => (
                  <div key={item.id || item.nivel} style={{ padding: '10px 12px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block' }}>{item.nivel}</span>
                    <span style={{ fontSize: 14, fontWeight: 900, color: '#047857' }}>{item.idade}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Card 5: Convênios */}
            <div style={{ background: '#ffffff', borderRadius: 20, border: '1px solid #e2e8f0', boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
              <div style={{ background: 'linear-gradient(135deg, #4c0519 0%, #881337 50%, #9f1239 100%)', padding: '16px 20px', borderBottom: '1px solid #881337', display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ padding: 8, borderRadius: 10, background: 'rgba(255, 255, 255, 0.15)', color: '#fda4af', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }}><HeartHandshake size={18} /></div>
                <div>
                  <h3 style={{ fontSize: 14, fontWeight: 800, color: '#ffffff', margin: 0 }}>Descontos por Convênio</h3>
                  <span style={{ fontSize: 11, color: '#fecdd3' }}>Parcerias e benefícios familiares</span>
                </div>
              </div>
              <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {CONVENIOS.length === 0 ? (
                  <span style={{ fontSize: 12, color: '#64748b' }}>Nenhum convênio cadastrado.</span>
                ) : (
                  CONVENIOS.map(conv => (
                    <div key={conv.id} style={{ padding: '6px 12px', borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div>
                        <span style={{ fontSize: 11, fontWeight: 700, color: '#334155', display: 'block' }}>{conv.nome}</span>
                        {conv.desc && <span style={{ fontSize: 9.5, color: '#64748b' }}>{conv.desc}</span>}
                      </div>
                      <span style={{ fontSize: 11, fontWeight: 800, color: '#be123c', background: '#ffe4e6', padding: '2px 6px', borderRadius: 4, flexShrink: 0 }}>
                        {conv.desconto}%
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Card 6: Extracurriculares */}
            {extrasConfig.ativo && (
            <div style={{ background: '#ffffff', borderRadius: 20, border: '1px solid #e2e8f0', boxShadow: '0 4px 20px -2px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
              <div style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #1e3a8a 100%)', padding: '16px 20px', borderBottom: '1px solid #1e293b', display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ padding: 8, borderRadius: 10, background: 'rgba(255, 255, 255, 0.15)', color: '#60a5fa', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }}><Award size={18} /></div>
                <div>
                  <h3 style={{ fontSize: 14, fontWeight: 800, color: '#ffffff', margin: 0 }}>Atividades Extracurriculares</h3>
                  <span style={{ fontSize: 11, color: '#93c5fd' }}>{extrasConfig.frequenciaTexto}</span>
                </div>
              </div>
              <div style={{ padding: 20 }}>
                <div style={{ padding: '12px 14px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#1e293b', display: 'block' }}>
                      {extrasConfig.modalidades.length > 0 ? extrasConfig.modalidades.join(' • ') : 'Sem modalidades cadastradas'}
                    </span>
                    <span style={{ fontSize: 10, color: '#64748b' }}>{extrasConfig.observacao}</span>
                  </div>
                  <span style={{ fontSize: 15, fontWeight: 900, color: '#2563eb', whiteSpace: 'nowrap' }}>
                    {fmt(extrasConfig.valorMensal)} <span style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>/ mês cada</span>
                  </span>
                </div>
              </div>
            </div>
            )}
            </div>
          )
        )}

        {/* ─── ABA 6: CONFIGURAÇÕES POR ANO LETIVO ─── */}
        {activeTab === 'configuracoes' && (
          <ConfiguracoesAnoTab
            anoLetivo={String(anoLetivo)}
            anosDisponiveis={anosDisponiveis}
            allConfigs={allConfigs}
            currentConfig={currentAnoConfig}
            onSaveConfig={handleSaveAnoConfig}
            onDirtyChange={setConfigIsDirty}
            currentUserName={currentUserName}
            globalConvenios={globalConvenios}
            showToast={showToast}
          />
        )}

      </div>

      {/* ─── MODAL DE EDIÇÃO DOS MODELOS DE WHATSAPP (SALVA NO SUPABASE) ─── */}
      <AnimatePresence>
        {isEditorModalOpen && editingTemplate && (
          <div style={{
            position: 'fixed', inset: 0, zIndex: 99999,
            background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20
          }}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              style={{
                background: '#ffffff', borderRadius: 20, width: '100%', maxWidth: 780,
                maxHeight: '90vh', overflowY: 'auto', padding: 28,
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                display: 'flex', flexDirection: 'column', gap: 20
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ padding: 8, borderRadius: 10, background: '#eff6ff', color: '#2563eb' }}>
                    <Edit3 size={20} />
                  </div>
                  <div>
                    <h3 style={{ fontSize: 18, fontWeight: 900, color: '#0f172a', margin: 0 }}>
                      Editor de Modelos do WhatsApp
                    </h3>
                    <p style={{ fontSize: 12, color: '#64748b', margin: '2px 0 0' }}>
                      Personalize os textos oficiais. Todas as alterações serão salvas no banco de dados.
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setIsEditorModalOpen(false)}
                  style={{ background: '#f1f5f9', border: 'none', borderRadius: 8, padding: 6, cursor: 'pointer' }}
                >
                  <X size={18} color="#64748b" />
                </button>
              </div>

              {/* Seletor do Modelo em Edição */}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {templates.map(tpl => {
                  const isCurrent = editingTemplate.id === tpl.id
                  return (
                    <div
                      key={tpl.id}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 0,
                        borderRadius: 10,
                        border: isCurrent ? '2px solid #2563eb' : '1px solid #e2e8f0',
                        background: isCurrent ? '#eff6ff' : '#ffffff',
                        overflow: 'hidden'
                      }}
                    >
                      <button
                        onClick={() => setEditingTemplate({ ...tpl })}
                        style={{
                          padding: '6px 12px', fontSize: 12, fontWeight: 800,
                          border: 'none',
                          background: 'transparent',
                          color: isCurrent ? '#1d4ed8' : '#475569',
                          cursor: 'pointer'
                        }}
                      >
                        {tpl.titulo}
                      </button>
                      {templates.length > 1 && (
                        <button
                          onClick={e => { e.stopPropagation(); handleDeleteTemplate(tpl.id) }}
                          title={`Excluir modelo "${tpl.titulo}"`}
                          disabled={isSavingDb}
                          style={{
                            padding: '4px 8px', border: 'none',
                            background: 'transparent',
                            color: isCurrent ? '#ef4444' : '#94a3b8',
                            cursor: 'pointer', display: 'flex', alignItems: 'center',
                            borderLeft: '1px solid #e2e8f0',
                            transition: 'color 0.15s'
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  )
                })}
                {/* Botão Novo Modelo */}
                <button
                  onClick={handleCreateNewTemplate}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 5,
                    padding: '6px 12px', borderRadius: 10, fontSize: 12, fontWeight: 800,
                    border: '2px dashed #10b981',
                    background: '#f0fdf4', color: '#059669',
                    cursor: 'pointer'
                  }}
                >
                  <Plus size={14} />
                  Novo Modelo
                </button>
              </div>

              {/* Título do Modelo */}
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 800, color: '#334155', marginBottom: 6 }}>
                  Nome / Título do Modelo:
                </label>
                <input
                  type="text"
                  value={editingTemplate.titulo}
                  onChange={e => setEditingTemplate({ ...editingTemplate, titulo: e.target.value })}
                  style={{
                    width: '100%', padding: '10px 14px', borderRadius: 10,
                    border: '1px solid #cbd5e1', background: '#f8fafc',
                    fontSize: 13, fontWeight: 700, color: '#000000', outline: 'none', boxSizing: 'border-box'
                  }}
                />
              </div>

              {/* Conteúdo do Modelo */}
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 800, color: '#334155', marginBottom: 6 }}>
                  Corpo da Mensagem (Suporta formatação do WhatsApp como *negrito*, ~tachado~ e emojis):
                </label>
                <textarea
                  ref={templateTextareaRef}
                  rows={12}
                  value={editingTemplate.conteudo}
                  onChange={e => setEditingTemplate({ ...editingTemplate, conteudo: e.target.value })}
                  style={{
                    width: '100%', padding: 14, borderRadius: 12,
                    border: '1px solid #cbd5e1', background: '#ffffff',
                    fontSize: 12, color: '#000000', fontFamily: 'monospace',
                    lineHeight: 1.5, outline: 'none', resize: 'vertical', boxSizing: 'border-box'
                  }}
                />
              </div>

              {/* Ações do Modal */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #f1f5f9', paddingTop: 16, flexWrap: 'wrap', gap: 12 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    onClick={handleRestoreDefaults}
                    disabled={isSavingDb}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6,
                      padding: '8px 14px', borderRadius: 10, fontSize: 11, fontWeight: 800,
                      border: '1px solid #cbd5e1', background: '#f8fafc', color: '#475569',
                      cursor: 'pointer'
                    }}
                  >
                    <RotateCcw size={14} />
                    Restaurar Padrões
                  </button>

                  {templates.length > 1 && (
                    <button
                      onClick={() => handleDeleteTemplate(editingTemplate.id)}
                      disabled={isSavingDb}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 6,
                        padding: '8px 14px', borderRadius: 10, fontSize: 11, fontWeight: 800,
                        border: '1px solid #fecaca', background: '#fef2f2', color: '#b91c1c',
                        cursor: 'pointer'
                      }}
                    >
                      <Trash2 size={14} />
                      Excluir Este Modelo
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    onClick={() => setIsEditorModalOpen(false)}
                    style={{
                      padding: '10px 18px', borderRadius: 12, fontSize: 12, fontWeight: 800,
                      border: '1px solid #cbd5e1', background: '#f8fafc', color: '#475569',
                      cursor: 'pointer'
                    }}
                  >
                    Cancelar
                  </button>

                  <button
                    onClick={handleSaveModalTemplate}
                    disabled={isSavingDb}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6,
                      padding: '10px 20px', borderRadius: 12, fontSize: 12, fontWeight: 900,
                      border: 'none',
                      background: templates.some(t => t.id === editingTemplate.id) ? '#2563eb' : '#059669',
                      color: '#ffffff',
                      boxShadow: templates.some(t => t.id === editingTemplate.id)
                        ? '0 4px 14px rgba(37, 99, 235, 0.3)'
                        : '0 4px 14px rgba(5, 150, 105, 0.3)',
                      cursor: 'pointer'
                    }}
                  >
                    {isSavingDb ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                    {templates.some(t => t.id === editingTemplate.id) ? 'Salvar no Banco de Dados' : 'Criar Modelo'}
                  </button>
                </div>
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  )
}

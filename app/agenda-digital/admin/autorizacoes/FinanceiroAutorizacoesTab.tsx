'use client'

import React, { useState, useEffect, useMemo, useRef, useId, useCallback } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  DollarSign,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  RefreshCw,
  FileSpreadsheet,
  FileBadge2,
  Printer,
  Copy,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  SlidersHorizontal,
  ArrowRight,
  Users,
  UserPlus,
  UserCheck,
  Lock,
  Unlock,
  History,
  MessageCircle,
  AlertTriangle,
  Receipt,
  QrCode,
  FileText,
  Smartphone,
  CalendarClock,
  Loader2,
  Crown,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { supabase } from '@/lib/supabase'
import { getInitials } from '@/lib/utils'
import { SCHOOL_TIMEZONE, formatDateTimeSchoolBR } from '@/lib/autorizacoes/saidaSozinhoUtils'
import type {
  AdminFinanceiroMovimento,
  AdminFinanceiroAlunoResumo,
  AdminFinanceiroDelegadoItem,
} from '@/app/api/agenda/autorizacoes-financeiras/admin/route'

export interface FinanceiroAutorizacoesCounts {
  totalMovimentacoes: number
  delegacoesVigentes: number
  alunosComDelegacaoVigente: number
  movimentacoesHoje: number
}

interface FinanceiroAutorizacoesTabProps {
  onCountsChange?: (counts: FinanceiroAutorizacoesCounts) => void
}

interface AdminFinanceiroApiPayload {
  movimentacoes: AdminFinanceiroMovimento[]
  alunosDelegacoes: AdminFinanceiroAlunoResumo[]
  turmas: string[]
  stats: {
    totalMovimentacoes: number
    totalAutorizacoes: number
    totalRevogacoes: number
    delegacoesVigentes: number
    alunosComDelegacaoVigente: number
    movimentacoesHoje: number
    movimentacoes7Dias: number
    concessoresUnicos: number
  }
}

interface SingleAlunoGuardiansPayload {
  aluno: {
    id: string
    nome: string
    matricula: string
    turma: string
    titularNome: string
  }
  responsaveis: {
    id: string
    nome: string
    parentesco: string
    email: string
    telefone: string
    cpfMascarado: string
    foto: string | null
    respFinanceiro: boolean
    respPedagogico: boolean
    isTitular: boolean
  }[]
}

function escapeHtml(text?: string | null): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function legacyCopyText(text: string): boolean {
  const field = Object.assign(document.createElement('textarea'), { value: text })
  field.setAttribute('readonly', '')
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0'
  document.body.append(field)
  field.select()
  try {
    return document.execCommand('copy')
  } finally {
    field.remove()
  }
}

function buildFinanceiroWhatsAppUrl(
  rawPhone: string | null | undefined,
  destNome: string | null | undefined,
  alunoNome: string,
  acaoLabel?: string
): string | null {
  if (!rawPhone) return null
  const digits = rawPhone.replace(/\D/g, '')
  if (digits.length < 10) return null
  const intlDigits = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`
  const saudacao = destNome ? `Olá, ${destNome.split(' ')[0]}!` : 'Olá!'
  const contexto = acaoLabel
    ? `sobre a ${acaoLabel} referente ao setor financeiro do(a) aluno(a) ${alunoNome} na Agenda Digital.`
    : `sobre o acesso financeiro do(a) aluno(a) ${alunoNome} na Agenda Digital.`
  const msg = `${saudacao} Tudo bem? Aqui é da equipe do Colégio Impacto. Entramos em contato ${contexto}`
  return `https://wa.me/${intlDigits}?text=${encodeURIComponent(msg)}`
}

export function FinanceiroAutorizacoesTab({ onCountsChange }: FinanceiroAutorizacoesTabProps) {
  const [viewMode, setViewMode] = useState<'movimentacoes' | 'alunos'>('movimentacoes')
  const [statusFiltro, setStatusFiltro] = useState<'todos' | 'autorizado' | 'revogado' | 'vigentes'>('todos')
  const [turmaFiltro, setTurmaFiltro] = useState<string>('todas')
  const [periodoFiltro, setPeriodoFiltro] = useState<'todos' | 'hoje' | '7d' | '30d'>('todos')
  const [incluirSecretaria, setIncluirSecretaria] = useState<boolean>(false)
  const [busca, setBusca] = useState<string>('')
  const [page, setPage] = useState<number>(1)
  const [pageSize, setPageSize] = useState<number>(20)

  // Modal de Comprovante & Auditoria
  const [selectedMov, setSelectedMov] = useState<AdminFinanceiroMovimento | null>(null)
  const [selectedHistory, setSelectedHistory] = useState<AdminFinanceiroMovimento[]>([])
  const [moderationMode, setModerationMode] = useState<'AUTORIZAR' | 'REVOGAR' | null>(null)
  const [moderationMotivo, setModerationMotivo] = useState<string>('')
  const [moderationAllSiblings, setModerationAllSiblings] = useState<boolean>(false)
  const [moderationPush, setModerationPush] = useState<boolean>(true)
  const [isSubmittingMod, setIsSubmittingMod] = useState<boolean>(false)

  // Modal Nova Delegação / Gerenciar Aluno
  const [novaOpen, setNovaOpen] = useState<boolean>(false)
  const [studentSearchTerm, setStudentSearchTerm] = useState<string>('')
  const [studentResults, setStudentResults] = useState<any[]>([])
  const [isSearchingStudents, setIsSearchingStudents] = useState<boolean>(false)
  const [pickedAlunoId, setPickedAlunoId] = useState<string | null>(null)
  const [pickedAlunoData, setPickedAlunoData] = useState<SingleAlunoGuardiansPayload | null>(null)
  const [isLoadingPicked, setIsLoadingPicked] = useState<boolean>(false)
  const [novaTargetResp, setNovaTargetResp] = useState<SingleAlunoGuardiansPayload['responsaveis'][number] | null>(null)
  const [novaMotivo, setNovaMotivo] = useState<string>('')
  const [novaAllSiblings, setNovaAllSiblings] = useState<boolean>(false)
  const [novaPush, setNovaPush] = useState<boolean>(true)
  const [isSavingNova, setIsSavingNova] = useState<boolean>(false)

  // Copy feedback
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [copyStatusMsg, setCopyStatusMsg] = useState('')
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastAnnouncementRef = useRef<string>('')

  const detailDialogRef = useRef<HTMLDialogElement | null>(null)
  const novaDialogRef = useRef<HTMLDialogElement | null>(null)
  const detailTitleId = useId()
  const novaTitleId = useId()
  const searchInputId = useId()
  const turmaSelectId = useId()
  const periodoSelectId = useId()
  const novaSearchId = useId()

  const { data, isLoading, isFetching, refetch } = useQuery<AdminFinanceiroApiPayload>({
    queryKey: ['agenda', 'admin', 'autorizacoes-financeiras', incluirSecretaria],
    queryFn: async () => {
      const res = await apiFetch(
        `/api/agenda/autorizacoes-financeiras/admin?incluir_secretaria=${incluirSecretaria ? 'true' : 'false'}`
      )
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Erro ao carregar autorizações financeiras')
      }
      return res.json()
    },
    staleTime: 20_000,
  })

  // Notifica contadores para a badge da aba superior
  useEffect(() => {
    if (!data?.stats || !onCountsChange) return
    onCountsChange({
      totalMovimentacoes: data.stats.totalMovimentacoes,
      delegacoesVigentes: data.stats.delegacoesVigentes,
      alunosComDelegacaoVigente: data.stats.alunosComDelegacaoVigente,
      movimentacoesHoje: data.stats.movimentacoesHoje,
    })
  }, [data?.stats, onCountsChange])

  // Atualização em tempo real quando houver alteração em aluno_responsavel ou autorizacoes_financeiras_logs
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const triggerRefresh = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        refetch()
      }, 650)
    }

    const channel = supabase
      .channel('ad_admin_autorizacoes_financeiras_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'aluno_responsavel' }, triggerRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'autorizacoes_financeiras_logs' }, triggerRefresh)
      .subscribe()

    const onPullRefresh = () => refetch()
    window.addEventListener('ad:pull-to-refresh', onPullRefresh)

    return () => {
      if (timer) clearTimeout(timer)
      window.removeEventListener('ad:pull-to-refresh', onPullRefresh)
      supabase.removeChannel(channel)
    }
  }, [refetch])

  useEffect(() => {
    setPage(1)
  }, [viewMode, statusFiltro, turmaFiltro, periodoFiltro, busca, incluirSecretaria])

  const stats = data?.stats || {
    totalMovimentacoes: 0,
    totalAutorizacoes: 0,
    totalRevogacoes: 0,
    delegacoesVigentes: 0,
    alunosComDelegacaoVigente: 0,
    movimentacoesHoje: 0,
    movimentacoes7Dias: 0,
    concessoresUnicos: 0,
  }

  const turmasDisponiveis = data?.turmas || []

  const filteredMovimentacoes = useMemo(() => {
    const nowMs = Date.now()
    const q = busca.trim().toLowerCase()

    return (data?.movimentacoes || []).filter((item) => {
      if (statusFiltro === 'autorizado' && item.acao !== 'AUTORIZAR') return false
      if (statusFiltro === 'revogado' && item.acao !== 'REVOGAR') return false
      if (statusFiltro === 'vigentes' && (!item.isRegistroVigente || !item.atualRespFinanceiro)) return false

      if (turmaFiltro !== 'todas' && item.alunoTurma !== turmaFiltro) return false

      if (periodoFiltro === 'hoje' && !item.isHoje) return false
      if (periodoFiltro === '7d' || periodoFiltro === '30d') {
        const ts = new Date(item.dataHoraIso || 0).getTime()
        const maxAgeMs = (periodoFiltro === '7d' ? 7 : 30) * 24 * 60 * 60 * 1000
        if (!ts || nowMs - ts > maxAgeMs) return false
      }

      if (q) {
        const haystack = [
          item.alunoNome,
          item.alunoMatricula,
          item.alunoTurma,
          item.titularNome,
          item.concessorNome,
          item.concessorEmail,
          item.concessorCpfMascarado,
          item.autorizadoNome,
          item.autorizadoEmail,
          item.autorizadoCpfMascarado,
          item.protocolo,
          item.motivo,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }

      return true
    })
  }, [data?.movimentacoes, statusFiltro, turmaFiltro, periodoFiltro, busca])

  const filteredAlunos = useMemo(() => {
    const nowMs = Date.now()
    const q = busca.trim().toLowerCase()

    return (data?.alunosDelegacoes || []).filter((al) => {
      if (statusFiltro === 'autorizado' && al.ativosCount === 0 && !al.delegados.some((d) => d.ultimaAcao === 'AUTORIZAR')) {
        return false
      }
      if (statusFiltro === 'revogado' && al.revogadosCount === 0) return false
      if (statusFiltro === 'vigentes' && al.ativosCount === 0) return false

      if (turmaFiltro !== 'todas' && al.alunoTurma !== turmaFiltro) return false

      if (periodoFiltro === 'hoje') {
        const todayYmd = new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TIMEZONE }).format(new Date())
        let itemYmd = ''
        try {
          if (al.ultimaMovimentacaoIso) {
            itemYmd = new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TIMEZONE }).format(
              new Date(al.ultimaMovimentacaoIso)
            )
          }
        } catch {}
        if (itemYmd !== todayYmd) return false
      } else if (periodoFiltro === '7d' || periodoFiltro === '30d') {
        const ts = new Date(al.ultimaMovimentacaoIso || 0).getTime()
        const maxAgeMs = (periodoFiltro === '7d' ? 7 : 30) * 24 * 60 * 60 * 1000
        if (!ts || nowMs - ts > maxAgeMs) return false
      }

      if (q) {
        const haystack = [
          al.alunoNome,
          al.alunoMatricula,
          al.alunoTurma,
          al.titularNome,
          ...al.delegados.flatMap((d) => [d.nome, d.email, d.cpfMascarado, d.ultimoProtocolo, d.ultimoConcessorNome]),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }

      return true
    })
  }, [data?.alunosDelegacoes, statusFiltro, turmaFiltro, periodoFiltro, busca])

  const activeListLength = viewMode === 'movimentacoes' ? filteredMovimentacoes.length : filteredAlunos.length
  const totalPages = Math.max(1, Math.ceil(activeListLength / pageSize))
  const safePage = Math.min(page, totalPages)

  const paginatedMovimentacoes = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filteredMovimentacoes.slice(start, start + pageSize)
  }, [filteredMovimentacoes, safePage, pageSize])

  const paginatedAlunos = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filteredAlunos.slice(start, start + pageSize)
  }, [filteredAlunos, safePage, pageSize])

  // Hook de dialog nativo para Detalhes/Comprovante
  useEffect(() => {
    const dialog = detailDialogRef.current
    if (!dialog) return

    const handleClose = () => {
      dialog.returnValue = ''
      setSelectedMov(null)
      setSelectedHistory([])
      setModerationMode(null)
      setModerationMotivo('')
    }

    dialog.addEventListener('close', handleClose)

    let removeFallback: (() => void) | undefined
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect()
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
      }
      const onPointerDown = (e: PointerEvent) => {
        if (dialog.open) pressedOutside = isOutside(e)
      }
      const onPointerUp = (e: PointerEvent) => {
        if (dialog.open && pressedOutside && isOutside(e)) {
          dialog.close('')
        }
        pressedOutside = false
      }
      dialog.addEventListener('pointerdown', onPointerDown)
      dialog.addEventListener('pointerup', onPointerUp)
      removeFallback = () => {
        dialog.removeEventListener('pointerdown', onPointerDown)
        dialog.removeEventListener('pointerup', onPointerUp)
      }
    }

    return () => {
      dialog.removeEventListener('close', handleClose)
      removeFallback?.()
    }
  }, [])

  // Hook de dialog nativo para Nova Delegação
  useEffect(() => {
    const dialog = novaDialogRef.current
    if (!dialog) return

    const handleClose = () => {
      dialog.returnValue = ''
      setNovaOpen(false)
      setStudentSearchTerm('')
      setStudentResults([])
      setPickedAlunoId(null)
      setPickedAlunoData(null)
      setNovaTargetResp(null)
      setNovaMotivo('')
    }

    dialog.addEventListener('close', handleClose)

    let removeFallback: (() => void) | undefined
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect()
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
      }
      const onPointerDown = (e: PointerEvent) => {
        if (dialog.open) pressedOutside = isOutside(e)
      }
      const onPointerUp = (e: PointerEvent) => {
        if (dialog.open && pressedOutside && isOutside(e)) {
          dialog.close('')
        }
        pressedOutside = false
      }
      dialog.addEventListener('pointerdown', onPointerDown)
      dialog.addEventListener('pointerup', onPointerUp)
      removeFallback = () => {
        dialog.removeEventListener('pointerdown', onPointerDown)
        dialog.removeEventListener('pointerup', onPointerUp)
      }
    }

    return () => {
      dialog.removeEventListener('close', handleClose)
      removeFallback?.()
    }
  }, [])

  const openMovDetails = useCallback(
    (mov: AdminFinanceiroMovimento, initialModeration: 'AUTORIZAR' | 'REVOGAR' | null = null) => {
      const pairHist = (data?.movimentacoes || []).filter(
        (m) => m.alunoId === mov.alunoId && m.autorizadoId === mov.autorizadoId
      )
      setSelectedMov(mov)
      setSelectedHistory(pairHist.length > 0 ? pairHist : [mov])
      setModerationMode(initialModeration)
      setModerationMotivo('')
      setModerationAllSiblings(false)
      setModerationPush(true)
      setCopyState('idle')
      setCopyStatusMsg('')
      const dialog = detailDialogRef.current
      if (dialog && !dialog.open) {
        dialog.showModal()
      }
    },
    [data?.movimentacoes]
  )

  const openDelegadoDetails = useCallback(
    (aluno: AdminFinanceiroAlunoResumo, delegado: AdminFinanceiroDelegadoItem, initialModeration: 'AUTORIZAR' | 'REVOGAR' | null = null) => {
      const baseMov: AdminFinanceiroMovimento =
        delegado.ultimoMovimento || {
          id: `virt-${aluno.alunoId}-${delegado.responsavelId}`,
          protocolo: delegado.ultimoProtocolo || 'CAD-MATRICULA',
          hashVerificacao: 'CADASTRO-DIRETO',
          acao: delegado.ativoAtualmente ? 'AUTORIZAR' : 'REVOGAR',
          autorizado: delegado.ativoAtualmente,
          atualRespFinanceiro: delegado.ativoAtualmente,
          isRegistroVigente: true,
          isHoje: false,
          is7Dias: false,
          dataHoraIso: delegado.ultimaDataIso,
          dataHoraFormatada: delegado.ultimaDataFormatada,
          alunoId: aluno.alunoId,
          alunoNome: aluno.alunoNome,
          alunoMatricula: aluno.alunoMatricula,
          alunoTurma: aluno.alunoTurma,
          alunoFoto: aluno.alunoFoto,
          titularNome: aluno.titularNome,
          concessorId: '',
          concessorNome: delegado.ultimoConcessorNome,
          concessorParentesco: delegado.ultimoConcessorParentesco,
          concessorEmail: aluno.titularEmail,
          concessorTelefone: aluno.titularTelefone,
          concessorCpfMascarado: aluno.titularCpfMascarado,
          concessorIsTitular: true,
          autorizadoId: delegado.responsavelId,
          autorizadoNome: delegado.nome,
          autorizadoParentesco: delegado.parentesco,
          autorizadoEmail: delegado.email,
          autorizadoTelefone: delegado.telefone,
          autorizadoCpfMascarado: delegado.cpfMascarado,
          autorizadoFoto: delegado.foto,
          autorizadoIsTitular: delegado.isTitular,
          motivo: delegado.ultimoMotivo,
          ip: '',
          userAgent: '',
          dispositivoResumo: 'Cadastro Escolar',
          origem: delegado.origem,
          outrosAlunosCompartilhados: [],
        }

      setSelectedMov(baseMov)
      setSelectedHistory(delegado.historico.length > 0 ? delegado.historico : [baseMov])
      setModerationMode(initialModeration)
      setModerationMotivo('')
      setModerationAllSiblings(false)
      setModerationPush(true)
      setCopyState('idle')
      setCopyStatusMsg('')
      const dialog = detailDialogRef.current
      if (dialog && !dialog.open) {
        dialog.showModal()
      }
    },
    []
  )

  const closeDetailDialog = useCallback(() => {
    const dialog = detailDialogRef.current
    if (dialog && dialog.open) {
      dialog.close('')
    }
  }, [])

  const openNovaDelegacaoDialog = useCallback(() => {
    setNovaOpen(true)
    setStudentSearchTerm('')
    setStudentResults([])
    setPickedAlunoId(null)
    setPickedAlunoData(null)
    setNovaTargetResp(null)
    setNovaMotivo('')
    const dialog = novaDialogRef.current
    if (dialog && !dialog.open) {
      dialog.showModal()
    }
  }, [])

  const closeNovaDelegacaoDialog = useCallback(() => {
    const dialog = novaDialogRef.current
    if (dialog && dialog.open) {
      dialog.close('')
    }
  }, [])

  // Busca alunos no modal Nova Delegação (debounced)
  useEffect(() => {
    if (!novaOpen) return
    const q = studentSearchTerm.trim()
    if (q.length < 2) {
      setStudentResults([])
      return
    }
    let active = true
    const timer = setTimeout(async () => {
      setIsSearchingStudents(true)
      try {
        const res = await apiFetch(`/api/alunos/search?q=${encodeURIComponent(q)}&limit=8`)
        if (res.ok && active) {
          const json = await res.json()
          setStudentResults(Array.isArray(json.data) ? json.data : [])
        }
      } catch {
        // Ignore transient search errors
      } finally {
        if (active) setIsSearchingStudents(false)
      }
    }, 260)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [novaOpen, studentSearchTerm])

  const loadStudentGuardians = useCallback(async (alunoId: string) => {
    setPickedAlunoId(alunoId)
    setPickedAlunoData(null)
    setNovaTargetResp(null)
    setIsLoadingPicked(true)
    try {
      const res = await apiFetch(`/api/agenda/autorizacoes-financeiras/admin?aluno_id=${encodeURIComponent(alunoId)}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao carregar responsáveis')
      setPickedAlunoData(json)
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível carregar os responsáveis do aluno.')
    } finally {
      setIsLoadingPicked(false)
    }
  }, [])

  const handleCopyProtocolo = async (text: string) => {
    if (!text) return
    clearTimeout(copyTimerRef.current ?? undefined)

    let ok = false
    try {
      await navigator.clipboard.writeText(text)
      ok = true
    } catch {
      ok = legacyCopyText(text)
    }

    let msg = ok ? 'Protocolo copiado' : 'Falha ao copiar'
    if (msg === lastAnnouncementRef.current) msg += '\u00A0'
    lastAnnouncementRef.current = msg

    setCopyState(ok ? 'copied' : 'failed')
    setCopyStatusMsg('')
    requestAnimationFrame(() => setCopyStatusMsg(msg))

    copyTimerRef.current = setTimeout(() => {
      setCopyState('idle')
      setCopyStatusMsg('')
    }, 2200)
  }

  const handleConfirmModeration = async () => {
    if (!selectedMov || !moderationMode) return
    setIsSubmittingMod(true)
    try {
      const res = await apiFetch('/api/agenda/autorizacoes-financeiras/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: moderationMode,
          alunoId: selectedMov.alunoId,
          responsavelId: selectedMov.autorizadoId,
          motivo: moderationMotivo.trim(),
          aplicarTodosAlunos: moderationAllSiblings,
          notificarPush: moderationPush,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Erro ao atualizar acesso financeiro')
      toast.success(json.message || 'Atualização registrada com sucesso!')
      setModerationMode(null)
      setModerationMotivo('')
      closeDetailDialog()
      await refetch()
    } catch (err: any) {
      toast.error(err?.message || 'Falha ao processar ação.')
    } finally {
      setIsSubmittingMod(false)
    }
  }

  const handleConfirmNovaDelegacao = async () => {
    if (!pickedAlunoData || !novaTargetResp) return
    const nextAction = novaTargetResp.respFinanceiro ? 'REVOGAR' : 'AUTORIZAR'
    setIsSavingNova(true)
    try {
      const res = await apiFetch('/api/agenda/autorizacoes-financeiras/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: nextAction,
          alunoId: pickedAlunoData.aluno.id,
          responsavelId: novaTargetResp.id,
          motivo: novaMotivo.trim(),
          aplicarTodosAlunos: novaAllSiblings,
          notificarPush: novaPush,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Erro ao salvar delegação financeira')
      toast.success(json.message || 'Delegação financeira atualizada!')
      setNovaTargetResp(null)
      setNovaMotivo('')
      await Promise.all([loadStudentGuardians(pickedAlunoData.aluno.id), refetch()])
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar delegação.')
    } finally {
      setIsSavingNova(false)
    }
  }

  const handleExportExcel = async () => {
    if (viewMode === 'movimentacoes') {
      if (filteredMovimentacoes.length === 0) {
        toast.info('Nenhuma movimentação encontrada para exportar.')
        return
      }
      const rows = filteredMovimentacoes.map((m) => ({
        Protocolo: m.protocolo,
        DataHora: m.dataHoraFormatada,
        Acao: m.acao === 'AUTORIZAR' ? 'Autorização Financeira' : 'Revogação Financeira',
        SituacaoAtualNoSistema: m.atualRespFinanceiro ? 'Acesso Financeiro Ativo' : 'Acesso Revogado/Inativo',
        RegistroVigente: m.isRegistroVigente ? 'Sim' : 'Histórico',
        Aluno: m.alunoNome,
        Matricula: m.alunoMatricula,
        Turma: m.alunoTurma,
        TitularContrato: m.titularNome,
        ConcessorNome: m.concessorNome,
        ConcessorParentesco: m.concessorParentesco,
        ConcessorCPFMascarado: m.concessorCpfMascarado || '-',
        ResponsavelAutorizado: m.autorizadoNome,
        AutorizadoParentesco: m.autorizadoParentesco,
        AutorizadoEmail: m.autorizadoEmail || '-',
        AutorizadoTelefone: m.autorizadoTelefone || '-',
        AutorizadoCPFMascarado: m.autorizadoCpfMascarado || '-',
        Origem: m.origem === 'agenda_digital' ? 'Agenda Digital (Responsável)' : 'Secretaria / Gestão',
        Dispositivo: m.dispositivoResumo,
        IP: m.ip || '-',
        Motivo: m.motivo || '',
        HashVerificacao: m.hashVerificacao,
      }))
      const XLSX = await import('xlsx')
      const ws = XLSX.utils.json_to_sheet(rows)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'AutorizacoesFinanceiras')
      const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TIMEZONE }).format(new Date())
      XLSX.writeFile(wb, `autorizacoes_financeiras_${ymd}.xlsx`)
      toast.success('Planilha exportada com sucesso!')
      return
    }

    if (filteredAlunos.length === 0) {
      toast.info('Nenhum aluno encontrado para exportar.')
      return
    }
    const rows = filteredAlunos.flatMap((al) =>
      al.delegados.map((d) => ({
        Aluno: al.alunoNome,
        Matricula: al.alunoMatricula,
        Turma: al.alunoTurma,
        TitularContrato: al.titularNome,
        ResponsavelDelegado: d.nome,
        Parentesco: d.parentesco,
        Email: d.email || '-',
        Telefone: d.telefone || '-',
        StatusAtual: d.ativoAtualmente ? 'Acesso Financeiro Ativo' : 'Acesso Revogado',
        UltimaAcao:
          d.ultimaAcao === 'AUTORIZAR'
            ? 'Autorizado'
            : d.ultimaAcao === 'REVOGAR'
              ? 'Revogado'
              : 'Vínculo Direto',
        UltimaData: d.ultimaDataFormatada,
        ConcedidoPor: d.ultimoConcessorNome,
        Protocolo: d.ultimoProtocolo,
        Motivo: d.ultimoMotivo || '',
      }))
    )
    const XLSX = await import('xlsx')
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'DelegacoesPorAluno')
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TIMEZONE }).format(new Date())
    XLSX.writeFile(wb, `delegacoes_financeiras_alunos_${ymd}.xlsx`)
    toast.success('Planilha consolidada exportada com sucesso!')
  }

  const handlePrintComprovante = (item: AdminFinanceiroMovimento) => {
    if (typeof window === 'undefined') return
    const isAuth = item.acao === 'AUTORIZAR'
    const statusColor = isAuth ? '#047857' : '#be123c'
    const statusBg = isAuth ? '#ecfdf5' : '#fff1f2'
    const statusLabel = isAuth
      ? 'AUTORIZAÇÃO DE ACESSO FINANCEIRO CONCEDIDA'
      : 'REVOGAÇÃO DE ACESSO FINANCEIRO REGISTRADA'

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Comprovante ${escapeHtml(item.protocolo)} - Colégio Impacto</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap" />
  <style>
    body { font-family: 'Inter', system-ui, sans-serif; color: #0f172a; margin: 0; padding: 32px; background: #fff; }
    .sheet { max-width: 740px; margin: 0 auto; border: 1.5px solid #cbd5e1; border-radius: 16px; overflow: hidden; }
    .top { background: linear-gradient(135deg, #0369a1 0%, #0d9488 100%); color: #fff; padding: 22px 26px; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
    .top h1 { margin: 0; font-size: 18px; font-weight: 800; }
    .top p { margin: 4px 0 0; font-size: 12px; opacity: 0.92; }
    .proto { font-family: monospace; font-size: 12px; background: rgba(255,255,255,0.18); padding: 6px 10px; border-radius: 8px; }
    .body { padding: 24px 26px; }
    .badge { display: inline-block; padding: 7px 14px; border-radius: 999px; font-size: 12px; font-weight: 800; color: ${statusColor}; background: ${statusBg}; border: 1px solid ${statusColor}33; margin-bottom: 18px; }
    .flow { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 18px; }
    .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px; }
    .lbl { font-size: 10px; font-weight: 800; text-transform: uppercase; color: #64748b; letter-spacing: 0.05em; }
    .val { font-size: 14px; font-weight: 800; color: #0f172a; margin-top: 3px; }
    .sub { font-size: 11.5px; color: #475569; margin-top: 3px; }
    .scope { font-size: 12px; line-height: 1.6; color: #334155; background: #f0f9ff; border-left: 3px solid #0284c7; padding: 12px 14px; border-radius: 6px; margin-bottom: 18px; }
    .foot { font-size: 10.5px; color: #64748b; margin-top: 18px; display: flex; justify-content: space-between; border-top: 1px solid #e2e8f0; padding-top: 12px; flex-wrap: wrap; gap: 8px; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="top">
      <div>
        <h1>Colégio Impacto — Comprovante de Autorização Financeira</h1>
        <p>Registro eletrônico de delegação de acesso financeiro na Agenda Digital</p>
      </div>
      <div class="proto">${escapeHtml(item.protocolo)}</div>
    </div>
    <div class="body">
      <div class="badge">${statusLabel}</div>
      <div class="flow">
        <div class="box">
          <div class="lbl">Aluno(a) &amp; Contrato</div>
          <div class="val">${escapeHtml(item.alunoNome)}</div>
          <div class="sub">Matrícula #${escapeHtml(item.alunoMatricula)} • ${escapeHtml(item.alunoTurma)}</div>
          <div class="sub">Titular do contrato: <strong>${escapeHtml(item.titularNome)}</strong></div>
        </div>
        <div class="box">
          <div class="lbl">Data, Hora e Origem</div>
          <div class="val">${escapeHtml(item.dataHoraFormatada)}</div>
          <div class="sub">Origem: ${item.origem === 'agenda_digital' ? 'Agenda Digital (Responsável)' : 'Secretaria / Gestão Escolar'}</div>
          ${item.ip ? `<div class="sub">IP: ${escapeHtml(item.ip)} • ${escapeHtml(item.dispositivoResumo)}</div>` : ''}
        </div>
        <div class="box">
          <div class="lbl">Responsável Concessor (Quem ${isAuth ? 'Autorizou' : 'Revogou'})</div>
          <div class="val">${escapeHtml(item.concessorNome)}</div>
          <div class="sub">${escapeHtml(item.concessorParentesco)}${item.concessorCpfMascarado ? ` • CPF ${escapeHtml(item.concessorCpfMascarado)}` : ''}</div>
          ${item.concessorEmail ? `<div class="sub">${escapeHtml(item.concessorEmail)}</div>` : ''}
        </div>
        <div class="box">
          <div class="lbl">Responsável ${isAuth ? 'Autorizado' : 'Desvinculado'}</div>
          <div class="val">${escapeHtml(item.autorizadoNome)}</div>
          <div class="sub">${escapeHtml(item.autorizadoParentesco)}${item.autorizadoCpfMascarado ? ` • CPF ${escapeHtml(item.autorizadoCpfMascarado)}` : ''}</div>
          ${item.autorizadoEmail ? `<div class="sub">${escapeHtml(item.autorizadoEmail)}</div>` : ''}
        </div>
      </div>
      <div class="scope">
        <strong>Escopo da Delegação Financeira:</strong> Faturas e mensalidades escolares, geração de QR Code PIX e código de barras, além de emissão de comprovantes e Declaração de IRPF. O titular financeiro contratual permanece sendo <strong>${escapeHtml(item.titularNome)}</strong>.
      </div>
      ${item.motivo ? `<div class="box"><div class="lbl">Observação / Motivo Registrado</div><div class="sub" style="font-weight:600;color:#0f172a;">${escapeHtml(item.motivo)}</div></div>` : ''}
      <div class="foot">
        <span>Hash SHA-256: <strong>${escapeHtml(item.hashVerificacao)}</strong></span>
        <span>Impresso em ${escapeHtml(formatDateTimeSchoolBR(new Date().toISOString()))}</span>
      </div>
    </div>
  </div>
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };</script>
</body>
</html>`

    const win = window.open('', '_blank', 'width=840,height=740')
    if (win) {
      win.document.open()
      win.document.write(html)
      win.document.close()
    } else {
      toast.error('Permita pop-ups para imprimir ou salvar o comprovante em PDF.')
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Cabeçalho da Aba */}
      <div
        className="ad-aut-saida-header"
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 20,
          padding: '18px 22px',
          boxShadow: '0 4px 18px -6px rgba(15, 23, 42, 0.05)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: '1 1 280px' }}>
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 15,
              background: 'linear-gradient(135deg, #0284c7 0%, #0d9488 100%)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 8px 18px -4px rgba(2, 132, 199, 0.3)',
              flexShrink: 0,
            }}
          >
            <DollarSign size={22} strokeWidth={2.4} aria-hidden="true" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2
                style={{
                  margin: 0,
                  fontSize: 18.5,
                  fontWeight: 900,
                  color: '#0f172a',
                  lineHeight: 1.2,
                  textWrap: 'balance',
                }}
              >
                Autorizações de Responsável Financeiro
              </h2>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 800,
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: '#e0f2fe',
                  color: '#0369a1',
                  border: '1px solid #bae6fd',
                }}
              >
                {activeListLength} {activeListLength === 1 ? 'registro' : 'registros'}
              </span>
            </div>
            <p
              style={{
                margin: '3px 0 0 0',
                fontSize: 12.5,
                color: '#64748b',
                fontWeight: 500,
                textWrap: 'pretty',
              }}
            >
              Acompanhe em tempo real quando responsáveis financeiros liberam ou revogam o acesso de outro responsável ao setor financeiro dos alunos.
            </p>
          </div>
        </div>

        <div
          className="ad-aut-saida-header-btns"
          style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
        >
          <button
            type="button"
            onClick={openNovaDelegacaoDialog}
            className="ad-aut-focusable"
            style={{
              minBlockSize: 'var(--ad-aut-target)',
              padding: '0 14px',
              borderRadius: 11,
              border: '1px solid #bae6fd',
              background: '#f0f9ff',
              color: '#0369a1',
              fontSize: 12.5,
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <UserPlus size={15} aria-hidden="true" />
            <span>Gerenciar / Nova Delegação</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="ad-aut-focusable"
            style={{
              minBlockSize: 'var(--ad-aut-target)',
              padding: '0 14px',
              borderRadius: 11,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#334155',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <FileSpreadsheet size={15} color="#059669" aria-hidden="true" />
            <span>Exportar Excel</span>
          </button>

          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="ad-aut-focusable"
            style={{
              minBlockSize: 'var(--ad-aut-target)',
              padding: '0 14px',
              borderRadius: 11,
              border: 'none',
              background: 'linear-gradient(135deg, #0284c7 0%, #0d9488 100%)',
              color: '#ffffff',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: isFetching ? 'wait' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: '0 6px 14px -4px rgba(2, 132, 199, 0.35)',
            }}
          >
            <RefreshCw size={14} className={isFetching ? 'animate-spin' : ''} aria-hidden="true" />
            <span>{isFetching ? 'Atualizando...' : 'Atualizar'}</span>
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="ad-aut-kpis">
        {[
          {
            label: 'Total de Movimentações',
            value: stats.totalMovimentacoes,
            sub: `${stats.totalAutorizacoes} lib. • ${stats.totalRevogacoes} revog.`,
            color: '#0284c7',
            bg: '#e0f2fe',
            icon: <History size={17} aria-hidden="true" />,
          },
          {
            label: 'Delegações Vigentes',
            value: stats.delegacoesVigentes,
            sub: `Em ${stats.alunosComDelegacaoVigente} aluno(s) atualmente`,
            color: '#059669',
            bg: '#ecfdf5',
            icon: <UserCheck size={17} aria-hidden="true" />,
          },
          {
            label: 'Acessos Revogados',
            value: stats.totalRevogacoes,
            sub: `${stats.concessoresUnicos} titular(es) movimentaram`,
            color: '#e11d48',
            bg: '#fff1f2',
            icon: <Lock size={17} aria-hidden="true" />,
          },
          {
            label: 'Registros Hoje',
            value: stats.movimentacoesHoje,
            sub: `${stats.movimentacoes7Dias} nos últimos 7 dias`,
            color: '#4f46e5',
            bg: '#eef2ff',
            icon: <CalendarClock size={17} aria-hidden="true" />,
          },
        ].map((kpi, idx) => (
          <div
            key={idx}
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 16,
              padding: '13px 15px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              boxShadow: '0 2px 10px -4px rgba(15, 23, 42, 0.04)',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 10.5,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  color: '#64748b',
                }}
              >
                {kpi.label}
              </div>
              <div
                style={{
                  fontSize: 21,
                  fontWeight: 900,
                  color: kpi.color,
                  lineHeight: 1.15,
                  marginTop: 4,
                }}
              >
                {kpi.value}
              </div>
              <div style={{ fontSize: 11, color: '#64748b', fontWeight: 500, marginTop: 2 }}>
                {kpi.sub}
              </div>
            </div>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                background: kpi.bg,
                color: kpi.color,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {kpi.icon}
            </div>
          </div>
        ))}
      </div>

      {/* Barra de Modos & Filtros */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 18,
          padding: '14px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          boxShadow: '0 2px 10px -4px rgba(15, 23, 42, 0.04)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div
            role="group"
            aria-label="Modo de visualização de autorizações financeiras"
            style={{
              display: 'inline-flex',
              background: '#f1f5f9',
              padding: 4,
              borderRadius: 12,
              gap: 4,
              maxWidth: '100%',
              overflowX: 'auto',
            }}
          >
            <button
              type="button"
              aria-pressed={viewMode === 'movimentacoes'}
              onClick={() => setViewMode('movimentacoes')}
              className="ad-aut-focusable"
              style={{
                minBlockSize: 'var(--ad-aut-target)',
                padding: '0 13px',
                borderRadius: 9,
                border: 'none',
                background: viewMode === 'movimentacoes' ? '#ffffff' : 'transparent',
                color: viewMode === 'movimentacoes' ? '#0f172a' : '#64748b',
                fontSize: 12.5,
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: viewMode === 'movimentacoes' ? '0 2px 6px rgba(15,23,42,0.08)' : 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                whiteSpace: 'nowrap',
              }}
            >
              <History size={14} aria-hidden="true" />
              <span>Movimentações ({data?.movimentacoes?.length || 0})</span>
            </button>

            <button
              type="button"
              aria-pressed={viewMode === 'alunos'}
              onClick={() => setViewMode('alunos')}
              className="ad-aut-focusable"
              style={{
                minBlockSize: 'var(--ad-aut-target)',
                padding: '0 13px',
                borderRadius: 9,
                border: 'none',
                background: viewMode === 'alunos' ? '#ffffff' : 'transparent',
                color: viewMode === 'alunos' ? '#0f172a' : '#64748b',
                fontSize: 12.5,
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: viewMode === 'alunos' ? '0 2px 6px rgba(15,23,42,0.08)' : 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                whiteSpace: 'nowrap',
              }}
            >
              <Users size={14} aria-hidden="true" />
              <span>Por Aluno ({data?.alunosDelegacoes?.length || 0})</span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minBlockSize: 'var(--ad-aut-target)',
                gap: 7,
                fontSize: 12,
                fontWeight: 700,
                color: '#475569',
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <input
                type="checkbox"
                checked={incluirSecretaria}
                onChange={(e) => setIncluirSecretaria(e.target.checked)}
                style={{ width: 16, height: 16, accentColor: '#0284c7', cursor: 'pointer' }}
              />
              <span>Incluir alterações da Secretaria</span>
            </label>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {[10, 20, 50].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPageSize(sz)}
                  className="ad-aut-focusable"
                  style={{
                    minBlockSize: 32,
                    padding: '4px 9px',
                    borderRadius: 8,
                    border: '1px solid',
                    borderColor: pageSize === sz ? '#0284c7' : '#e2e8f0',
                    background: pageSize === sz ? '#e0f2fe' : '#ffffff',
                    color: pageSize === sz ? '#0369a1' : '#64748b',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {sz}
                </button>
              ))}
              <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600, marginLeft: 2 }}>
                / pág
              </span>
            </div>
          </div>
        </div>

        <div className="ad-aut-filters">
          <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
            {[
              { id: 'todos' as const, label: 'Todas', color: '#334155', bg: '#f1f5f9', border: '#cbd5e1' },
              { id: 'autorizado' as const, label: 'Autorizações', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
              { id: 'revogado' as const, label: 'Revogações', color: '#be123c', bg: '#fff1f2', border: '#fecdd3' },
              { id: 'vigentes' as const, label: 'Vigentes Agora', color: '#0369a1', bg: '#e0f2fe', border: '#bae6fd' },
            ].map((pill) => {
              const active = statusFiltro === pill.id
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFiltro(pill.id)}
                  className="ad-aut-focusable"
                  style={{
                    minBlockSize: 'var(--ad-aut-target)',
                    padding: '0 12px',
                    borderRadius: 10,
                    border: `1.5px solid ${active ? pill.border : '#e2e8f0'}`,
                    background: active ? pill.bg : '#ffffff',
                    color: active ? pill.color : '#64748b',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  {pill.id === 'autorizado' && <CheckCircle2 size={13} color="#10b981" aria-hidden="true" />}
                  {pill.id === 'revogado' && <XCircle size={13} color="#ef4444" aria-hidden="true" />}
                  {pill.id === 'vigentes' && <ShieldCheck size={13} color="#0284c7" aria-hidden="true" />}
                  <span>{pill.label}</span>
                </button>
              )
            })}
          </div>

          <select
            id={turmaSelectId}
            aria-label="Filtrar por turma"
            value={turmaFiltro}
            onChange={(e) => setTurmaFiltro(e.target.value)}
            className="ad-aut-focusable"
            style={{
              minBlockSize: 'var(--ad-aut-target)',
              padding: '0 12px',
              borderRadius: 10,
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              color: '#0f172a',
              fontSize: 12.5,
              fontWeight: 600,
              flex: '1 1 160px',
            }}
          >
            <option value="todas">Todas as Turmas</option>
            {turmasDisponiveis.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            id={periodoSelectId}
            aria-label="Filtrar por período"
            value={periodoFiltro}
            onChange={(e) => setPeriodoFiltro(e.target.value as any)}
            className="ad-aut-focusable"
            style={{
              minBlockSize: 'var(--ad-aut-target)',
              padding: '0 12px',
              borderRadius: 10,
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              color: '#0f172a',
              fontSize: 12.5,
              fontWeight: 600,
              flex: '1 1 150px',
            }}
          >
            <option value="todos">Todo o período</option>
            <option value="hoje">Somente hoje</option>
            <option value="7d">Últimos 7 dias</option>
            <option value="30d">Últimos 30 dias</option>
          </select>

          <div style={{ flex: '2 1 240px', minInlineSize: 0, position: 'relative' }}>
            <label
              htmlFor={searchInputId}
              style={{
                position: 'absolute',
                width: 1,
                height: 1,
                overflow: 'hidden',
                clipPath: 'inset(50%)',
              }}
            >
              Buscar por aluno, matrícula, titular, autorizado, CPF ou protocolo
            </label>
            <Search
              size={15}
              color="#94a3b8"
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                pointerEvents: 'none',
              }}
            />
            <input
              id={searchInputId}
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar aluno, matrícula, responsável, CPF ou protocolo..."
              className="ad-aut-focusable"
              style={{
                width: '100%',
                minBlockSize: 'var(--ad-aut-target)',
                padding: '0 12px 0 36px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                color: '#0f172a',
                fontSize: 12.5,
                fontWeight: 600,
                boxSizing: 'border-box',
              }}
            />
          </div>
        </div>
      </div>

      {/* Conteúdo Principal */}
      {isLoading ? (
        <div
          style={{
            background: '#ffffff',
            borderRadius: 20,
            border: '1px solid #e2e8f0',
            padding: 48,
            textAlign: 'center',
            color: '#64748b',
            fontSize: 13.5,
            fontWeight: 600,
          }}
        >
          Carregando autorizações financeiras registradas pelos responsáveis...
        </div>
      ) : activeListLength === 0 ? (
        <div
          style={{
            background: '#ffffff',
            borderRadius: 20,
            border: '1px dashed #cbd5e1',
            padding: '48px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 16,
              background: '#f0f9ff',
              color: '#0284c7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <SlidersHorizontal size={22} aria-hidden="true" />
          </div>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
            Nenhuma autorização financeira encontrada com estes filtros
          </div>
          <div style={{ fontSize: 12.5, color: '#64748b', maxWidth: 460, textWrap: 'pretty' }}>
            Quando um responsável financeiro titular autorizar ou revogar o acesso de outro responsável pelo perfil do aluno na Agenda Digital, todo o histórico auditado aparecerá aqui automaticamente.
          </div>
          {!incluirSecretaria && (
            <button
              type="button"
              onClick={() => setIncluirSecretaria(true)}
              style={{
                marginTop: 4,
                padding: '7px 14px',
                borderRadius: 10,
                border: '1px solid #bae6fd',
                background: '#f0f9ff',
                color: '#0369a1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Verificar também alterações da Secretaria
            </button>
          )}
        </div>
      ) : viewMode === 'movimentacoes' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {paginatedMovimentacoes.map((item) => {
            const isAuth = item.acao === 'AUTORIZAR'
            return (
              <div
                key={item.id}
                className="ad-aut-card-row"
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderLeft: `4px solid ${isAuth ? '#10b981' : '#ef4444'}`,
                  borderRadius: 18,
                  padding: '15px 18px',
                  boxShadow: '0 2px 12px -6px rgba(15, 23, 42, 0.06)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: 14,
                      background: 'linear-gradient(135deg, #e0f2fe 0%, #ccfbf1 100%)',
                      color: '#0369a1',
                      fontWeight: 900,
                      fontSize: 15,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      flexShrink: 0,
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    {item.alunoFoto ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.alunoFoto}
                        alt={item.alunoNome}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      getInitials(item.alunoNome)
                    )}
                  </div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    {/* Linha 1: Aluno + Badges */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 14.5, fontWeight: 800, color: '#0f172a' }}>
                        {item.alunoNome}
                      </span>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: '#64748b',
                          background: '#f1f5f9',
                          padding: '2px 7px',
                          borderRadius: 6,
                        }}
                      >
                        #{item.alunoMatricula}
                      </span>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          color: '#0369a1',
                          background: '#e0f2fe',
                          padding: '2px 8px',
                          borderRadius: 6,
                        }}
                      >
                        {item.alunoTurma}
                      </span>

                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '3px 9px',
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 800,
                          background: isAuth ? '#ecfdf5' : '#fff1f2',
                          color: isAuth ? '#047857' : '#be123c',
                          border: `1px solid ${isAuth ? '#a7f3d0' : '#fecdd3'}`,
                        }}
                      >
                        {isAuth ? (
                          <CheckCircle2 size={12} color="#10b981" aria-hidden="true" />
                        ) : (
                          <XCircle size={12} color="#ef4444" aria-hidden="true" />
                        )}
                        <span>
                          {isAuth ? 'Acesso Financeiro Liberado' : 'Acesso Financeiro Revogado'}
                        </span>
                      </span>

                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: item.isRegistroVigente ? '#f0fdfa' : '#f8fafc',
                          color: item.isRegistroVigente ? '#0f766e' : '#94a3b8',
                          border: `1px solid ${item.isRegistroVigente ? '#99f6e4' : '#e2e8f0'}`,
                        }}
                      >
                        {item.isRegistroVigente ? 'VIGENTE' : 'HISTÓRICO'}
                      </span>

                      {item.origem === 'gestao_escolar' && (
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 6,
                            background: '#fffbeb',
                            color: '#b45309',
                            border: '1px solid #fde68a',
                          }}
                        >
                          Secretaria
                        </span>
                      )}
                    </div>

                    {/* Linha 2: Fluxo visual Concessor -> Autorizado */}
                    <div
                      style={{
                        marginTop: 8,
                        padding: '8px 11px',
                        borderRadius: 12,
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        maxWidth: '100%',
                      }}
                    >
                      <span style={{ fontSize: 12, color: '#334155', fontWeight: 600 }}>
                        <strong style={{ color: '#0f172a' }}>{item.concessorNome}</strong>{' '}
                        <span style={{ color: '#64748b' }}>({item.concessorParentesco})</span>
                      </span>

                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 11,
                          fontWeight: 800,
                          color: isAuth ? '#047857' : '#be123c',
                          background: isAuth ? '#d1fae5' : '#ffe4e6',
                          padding: '2px 8px',
                          borderRadius: 999,
                        }}
                      >
                        <ArrowRight size={12} aria-hidden="true" />
                        <span>{isAuth ? 'autorizou' : 'revogou'}</span>
                      </span>

                      <span style={{ fontSize: 12, color: '#334155', fontWeight: 600 }}>
                        <strong style={{ color: '#0f172a' }}>{item.autorizadoNome}</strong>{' '}
                        <span style={{ color: '#64748b' }}>({item.autorizadoParentesco})</span>
                      </span>
                    </div>

                    {/* Linha 3: Metadados */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        flexWrap: 'wrap',
                        marginTop: 7,
                        fontSize: 12,
                        color: '#475569',
                        fontWeight: 500,
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Clock size={13} color="#64748b" aria-hidden="true" />
                        <span>{item.dataHoraFormatada}</span>
                      </span>

                      {item.concessorCpfMascarado && (
                        <span style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>
                          Concessor CPF {item.concessorCpfMascarado}
                        </span>
                      )}

                      {item.dispositivoResumo && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: '#64748b' }}>
                          <Smartphone size={12} aria-hidden="true" />
                          <span>{item.dispositivoResumo}</span>
                        </span>
                      )}

                      {item.outrosAlunosCompartilhados.length > 0 && (
                        <span
                          title={item.outrosAlunosCompartilhados.map((o) => o.nome).join(', ')}
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: '#0369a1',
                            background: '#f0f9ff',
                            padding: '1.5px 7px',
                            borderRadius: 6,
                            border: '1px solid #bae6fd',
                          }}
                        >
                          +{item.outrosAlunosCompartilhados.length} filho(s) em comum
                        </span>
                      )}
                    </div>

                    {item.motivo && (
                      <div
                        style={{
                          marginTop: 6,
                          fontSize: 11.5,
                          color: '#475569',
                          background: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: 8,
                          padding: '4px 9px',
                          display: 'inline-block',
                        }}
                      >
                        <strong>Motivo:</strong> {item.motivo}
                      </div>
                    )}
                  </div>
                </div>

                <div
                  className="ad-aut-card-actions"
                  style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}
                >
                  <code
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: '#475569',
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      padding: '5px 9px',
                      borderRadius: 8,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {item.protocolo}
                  </code>

                  {item.isRegistroVigente && item.atualRespFinanceiro && !item.autorizadoIsTitular && (
                    <button
                      type="button"
                      onClick={() => openMovDetails(item, 'REVOGAR')}
                      className="ad-aut-focusable"
                      title="Revogar acesso financeiro deste responsável"
                      style={{
                        minBlockSize: 'var(--ad-aut-target)',
                        padding: '0 11px',
                        borderRadius: 10,
                        border: '1px solid #fecdd3',
                        background: '#fff1f2',
                        color: '#be123c',
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <Lock size={13} aria-hidden="true" />
                      <span>Revogar</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openMovDetails(item, null)}
                    className="ad-aut-focusable"
                    style={{
                      minBlockSize: 'var(--ad-aut-target)',
                      padding: '0 13px',
                      borderRadius: 10,
                      border: '1px solid #bae6fd',
                      background: '#e0f2fe',
                      color: '#0369a1',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <FileBadge2 size={14} aria-hidden="true" />
                    <span>Ver Comprovante</span>
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        /* Modo Por Aluno (Consolidado) */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {paginatedAlunos.map((al) => (
            <div
              key={al.alunoId}
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderLeft: `4px solid ${al.ativosCount > 0 ? '#0284c7' : '#94a3b8'}`,
                borderRadius: 18,
                padding: '16px 18px',
                boxShadow: '0 2px 12px -6px rgba(15, 23, 42, 0.06)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              {/* Cabeçalho do Aluno + Titular */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 13,
                      background: 'linear-gradient(135deg, #e0f2fe 0%, #ccfbf1 100%)',
                      color: '#0369a1',
                      fontWeight: 900,
                      fontSize: 14.5,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      flexShrink: 0,
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    {al.alunoFoto ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={al.alunoFoto} alt={al.alunoNome} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      getInitials(al.alunoNome)
                    )}
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 15, fontWeight: 800, color: '#0f172a' }}>{al.alunoNome}</span>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: '#64748b',
                          background: '#f1f5f9',
                          padding: '2px 7px',
                          borderRadius: 6,
                        }}
                      >
                        #{al.alunoMatricula}
                      </span>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          color: '#0369a1',
                          background: '#e0f2fe',
                          padding: '2px 8px',
                          borderRadius: 6,
                        }}
                      >
                        {al.alunoTurma}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          padding: '2.5px 9px',
                          borderRadius: 999,
                          background: al.ativosCount > 0 ? '#ecfdf5' : '#f1f5f9',
                          color: al.ativosCount > 0 ? '#047857' : '#475569',
                          border: `1px solid ${al.ativosCount > 0 ? '#a7f3d0' : '#cbd5e1'}`,
                        }}
                      >
                        {al.ativosCount > 0
                          ? `${al.ativosCount} delegado(s) ativo(s)`
                          : 'Nenhuma delegação ativa'}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        marginTop: 4,
                        fontSize: 12,
                        color: '#475569',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Crown size={13} color="#d97706" aria-hidden="true" />
                        <span>
                          Titular do Contrato: <strong style={{ color: '#0f172a' }}>{al.titularNome}</strong> ({al.titularParentesco})
                        </span>
                      </span>
                      {al.titularCpfMascarado && (
                        <span style={{ fontSize: 11.5, color: '#64748b' }}>CPF {al.titularCpfMascarado}</span>
                      )}
                    </div>
                  </div>
                </div>

                <Link
                  href={`/agenda-digital/admin/pessoas/${encodeURIComponent(al.alunoId)}`}
                  className="ad-aut-focusable"
                  style={{
                    minBlockSize: 34,
                    padding: '0 12px',
                    borderRadius: 9,
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    color: '#334155',
                    fontSize: 12,
                    fontWeight: 700,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  <span>Perfil do Aluno</span>
                </Link>
              </div>

              {/* Lista de Responsáveis Delegados deste Aluno */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {al.delegados.map((del) => {
                  const waUrl = buildFinanceiroWhatsAppUrl(
                    del.telefone,
                    del.nome,
                    al.alunoNome,
                    del.ativoAtualmente ? 'autorização financeira' : 'revogação de acesso financeiro'
                  )
                  return (
                    <div
                      key={del.responsavelId}
                      style={{
                        padding: '11px 14px',
                        borderRadius: 13,
                        background: del.ativoAtualmente ? '#f0fdf4' : '#f8fafc',
                        border: `1px solid ${del.ativoAtualmente ? '#bbf7d0' : '#e2e8f0'}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0, flex: '1 1 260px' }}>
                        <div
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 10,
                            background: del.ativoAtualmente ? '#dcfce7' : '#e2e8f0',
                            color: del.ativoAtualmente ? '#15803d' : '#475569',
                            fontWeight: 800,
                            fontSize: 12.5,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            overflow: 'hidden',
                            flexShrink: 0,
                          }}
                        >
                          {del.foto ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={del.foto} alt={del.nome} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            getInitials(del.nome)
                          )}
                        </div>

                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 13.5, fontWeight: 800, color: '#0f172a' }}>{del.nome}</span>
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 800,
                                padding: '2px 7px',
                                borderRadius: 6,
                                background: '#e0e7ff',
                                color: '#3730a3',
                                textTransform: 'uppercase',
                              }}
                            >
                              {del.parentesco}
                            </span>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 800,
                                padding: '2px 8px',
                                borderRadius: 999,
                                background: del.ativoAtualmente ? '#dcfce7' : '#fee2e2',
                                color: del.ativoAtualmente ? '#166534' : '#991b1b',
                              }}
                            >
                              {del.ativoAtualmente ? 'Financeiro Ativo' : 'Acesso Revogado'}
                            </span>
                            {del.origem === 'gestao_escolar' && (
                              <span
                                style={{
                                  fontSize: 10,
                                  fontWeight: 700,
                                  padding: '2px 7px',
                                  borderRadius: 6,
                                  background: '#fffbeb',
                                  color: '#b45309',
                                  border: '1px solid #fde68a',
                                }}
                              >
                                Secretaria
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#475569', marginTop: 2 }}>
                            {del.ultimaAcao === 'AUTORIZAR'
                              ? `Autorizado por ${del.ultimoConcessorNome}`
                              : del.ultimaAcao === 'REVOGAR'
                                ? `Revogado por ${del.ultimoConcessorNome}`
                                : 'Configurado diretamente no cadastro'}{' '}
                            • {del.ultimaDataFormatada}
                            {del.totalMovimentacoes > 1 ? ` • ${del.totalMovimentacoes} movimentações` : ''}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ad-aut-focusable"
                            style={{
                              minBlockSize: 32,
                              padding: '0 10px',
                              borderRadius: 8,
                              border: '1px solid #a7f3d0',
                              background: '#ffffff',
                              color: '#047857',
                              fontSize: 11.5,
                              fontWeight: 700,
                              textDecoration: 'none',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <MessageCircle size={13} aria-hidden="true" />
                            <span>WhatsApp</span>
                          </a>
                        )}

                        {!del.isTitular && (
                          <button
                            type="button"
                            onClick={() =>
                              openDelegadoDetails(al, del, del.ativoAtualmente ? 'REVOGAR' : 'AUTORIZAR')
                            }
                            className="ad-aut-focusable"
                            style={{
                              minBlockSize: 32,
                              padding: '0 10px',
                              borderRadius: 8,
                              border: `1px solid ${del.ativoAtualmente ? '#fecdd3' : '#a7f3d0'}`,
                              background: del.ativoAtualmente ? '#fff1f2' : '#ecfdf5',
                              color: del.ativoAtualmente ? '#be123c' : '#047857',
                              fontSize: 11.5,
                              fontWeight: 800,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            {del.ativoAtualmente ? (
                              <>
                                <Lock size={12} aria-hidden="true" />
                                <span>Revogar</span>
                              </>
                            ) : (
                              <>
                                <Unlock size={12} aria-hidden="true" />
                                <span>Reativar</span>
                              </>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openDelegadoDetails(al, del, null)}
                          className="ad-aut-focusable"
                          style={{
                            minBlockSize: 32,
                            padding: '0 11px',
                            borderRadius: 8,
                            border: '1px solid #bae6fd',
                            background: '#ffffff',
                            color: '#0369a1',
                            fontSize: 11.5,
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          <FileBadge2 size={13} aria-hidden="true" />
                          <span>Comprovante & Histórico</span>
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Paginação */}
      {totalPages > 1 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 14,
            padding: '10px 16px',
            fontSize: 12.5,
            fontWeight: 600,
            color: '#475569',
          }}
        >
          <span>
            Página <strong>{safePage}</strong> de <strong>{totalPages}</strong> ({activeListLength} registros)
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              className="ad-aut-focusable"
              style={{
                minBlockSize: 'var(--ad-aut-target)',
                padding: '0 11px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                cursor: safePage <= 1 ? 'not-allowed' : 'pointer',
                opacity: safePage <= 1 ? 0.5 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <ChevronLeft size={14} aria-hidden="true" /> Anterior
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              className="ad-aut-focusable"
              style={{
                minBlockSize: 'var(--ad-aut-target)',
                padding: '0 11px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                cursor: safePage >= totalPages ? 'not-allowed' : 'pointer',
                opacity: safePage >= totalPages ? 0.5 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              Próxima <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Modal Nativo <dialog>: Comprovante, Linha do Tempo e Moderação */}
      <dialog
        ref={detailDialogRef}
        className="ad-aut-dialog"
        style={{ width: 'min(660px, calc(100vw - 20px))' }}
        aria-labelledby={detailTitleId}
        {...({ closedby: 'any' } as any)}
      >
        {selectedMov && (
          <>
            <div
              style={{
                padding: '18px 22px',
                borderBottom: '1px solid #f1f5f9',
                background:
                  selectedMov.acao === 'AUTORIZAR'
                    ? 'linear-gradient(135deg, #ecfdf5 0%, #f0f9ff 100%)'
                    : 'linear-gradient(135deg, #fff1f2 0%, #fef2f2 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <FileBadge2
                  size={22}
                  color={selectedMov.acao === 'AUTORIZAR' ? '#047857' : '#e11d48'}
                  aria-hidden="true"
                />
                <div style={{ minWidth: 0 }}>
                  <h1 id={detailTitleId} style={{ margin: 0, fontSize: 16.5, fontWeight: 900, color: '#0f172a' }}>
                    Comprovante de {selectedMov.acao === 'AUTORIZAR' ? 'Autorização Financeira' : 'Revogação Financeira'}
                  </h1>
                  <p style={{ margin: '2px 0 0 0', fontSize: 12, color: '#64748b', fontWeight: 600 }}>
                    {selectedMov.alunoNome} • #{selectedMov.alunoMatricula} • {selectedMov.alunoTurma}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeDetailDialog}
                aria-label="Fechar comprovante"
                className="ad-aut-focusable"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: '1px solid #e2e8f0',
                  background: '#ffffff',
                  color: '#64748b',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={17} aria-hidden="true" />
              </button>
            </div>

            <div style={{ padding: '18px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Barra de Protocolo */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    Protocolo:
                  </span>
                  <code style={{ fontSize: 12.5, fontWeight: 800, color: '#0f172a', overflowWrap: 'anywhere' }}>
                    {selectedMov.protocolo}
                  </code>
                </div>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => handleCopyProtocolo(selectedMov.protocolo)}
                    aria-label={`Copiar protocolo ${selectedMov.protocolo}`}
                    className="ad-aut-copy-btn ad-aut-focusable"
                    data-copied={copyState === 'copied' ? '' : undefined}
                    data-failed={copyState === 'failed' ? '' : undefined}
                  >
                    {copyState === 'copied' ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                    <span>{copyState === 'copied' ? 'Copiado' : 'Copiar'}</span>
                  </button>
                  <span
                    className={`ad-aut-copy-tip ${copyStatusMsg ? 'visible' : ''} ${copyState === 'failed' ? 'failed' : ''}`}
                    role="status"
                  >
                    {copyStatusMsg}
                  </span>
                </div>
              </div>

              {/* Fluxo Concessor -> Autorizado */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                <div style={{ padding: '12px 14px', borderRadius: 14, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: '#64748b' }}>
                    Concessor (Quem {selectedMov.acao === 'AUTORIZAR' ? 'Autorizou' : 'Revogou'})
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
                    {selectedMov.concessorNome}
                  </div>
                  <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
                    {selectedMov.concessorParentesco}
                    {selectedMov.concessorIsTitular ? ' • Titular do Contrato' : ''}
                  </div>
                  {selectedMov.concessorCpfMascarado && (
                    <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                      CPF {selectedMov.concessorCpfMascarado}
                    </div>
                  )}
                  {selectedMov.concessorEmail && (
                    <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2, overflowWrap: 'anywhere' }}>
                      {selectedMov.concessorEmail}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 14,
                    background: selectedMov.atualRespFinanceiro ? '#f0fdf4' : '#fff1f2',
                    border: `1px solid ${selectedMov.atualRespFinanceiro ? '#bbf7d0' : '#fecdd3'}`,
                  }}
                >
                  <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: '#64748b' }}>
                    Responsável {selectedMov.acao === 'AUTORIZAR' ? 'Autorizado' : 'Desvinculado'}
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
                    {selectedMov.autorizadoNome}
                  </div>
                  <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
                    {selectedMov.autorizadoParentesco} •{' '}
                    <strong style={{ color: selectedMov.atualRespFinanceiro ? '#047857' : '#be123c' }}>
                      {selectedMov.atualRespFinanceiro ? 'Acesso Ativo Agora' : 'Acesso Inativo Agora'}
                    </strong>
                  </div>
                  {selectedMov.autorizadoCpfMascarado && (
                    <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                      CPF {selectedMov.autorizadoCpfMascarado}
                    </div>
                  )}
                  {(selectedMov.autorizadoEmail || selectedMov.autorizadoTelefone) && (
                    <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2, overflowWrap: 'anywhere' }}>
                      {[selectedMov.autorizadoEmail, selectedMov.autorizadoTelefone].filter(Boolean).join(' • ')}
                    </div>
                  )}
                </div>
              </div>

              {/* Metadados Técnicos */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
                <div style={{ padding: '10px 12px', borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: '#64748b' }}>
                    Data e Hora (MS)
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 800, color: '#0f172a', marginTop: 3 }}>
                    {selectedMov.dataHoraFormatada}
                  </div>
                </div>

                <div style={{ padding: '10px 12px', borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: '#64748b' }}>
                    Origem & Dispositivo
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0f172a', marginTop: 3 }}>
                    {selectedMov.origem === 'agenda_digital' ? 'Agenda Digital' : 'Secretaria / Gestão'}
                  </div>
                  <div style={{ fontSize: 11, color: '#64748b', marginTop: 1 }}>
                    {selectedMov.dispositivoResumo}
                    {selectedMov.ip ? ` • IP ${selectedMov.ip}` : ''}
                  </div>
                </div>

                <div style={{ padding: '10px 12px', borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: '#64748b' }}>
                    Autenticidade (SHA-256)
                  </div>
                  <div
                    style={{
                      fontFamily: 'monospace',
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: '#334155',
                      marginTop: 3,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {selectedMov.hashVerificacao}
                  </div>
                </div>
              </div>

              {/* Escopo das Permissões Financeiras */}
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 14,
                  background: '#f0f9ff',
                  border: '1px solid #bae6fd',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 11.5, fontWeight: 800, color: '#0369a1', textTransform: 'uppercase' }}>
                  Escopo da Autorização Financeira
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                  {[
                    { icon: <Receipt size={14} color="#0284c7" />, label: 'Faturas e mensalidades' },
                    { icon: <QrCode size={14} color="#0284c7" />, label: 'PIX e código de barras' },
                    { icon: <FileText size={14} color="#0284c7" />, label: 'Recibos e Declaração IRPF' },
                  ].map((perm, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: '#0f172a' }}>
                      {perm.icon}
                      <span>{perm.label}</span>
                    </div>
                  ))}
                </div>
                <div style={{ fontSize: 11.5, color: '#475569' }}>
                  Titular contratual preservado: <strong>{selectedMov.titularNome}</strong>. Permissões pedagógicas e de portaria permanecem independentes.
                </div>
              </div>

              {selectedMov.motivo && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#92400e',
                  }}
                >
                  <strong>Motivo / Observação:</strong> {selectedMov.motivo}
                </div>
              )}

              {/* Moderação Administrativa Inline */}
              {!selectedMov.autorizadoIsTitular && moderationMode && (
                <div
                  style={{
                    padding: 14,
                    borderRadius: 16,
                    background: moderationMode === 'REVOGAR' ? '#fff1f2' : '#f0fdf4',
                    border: `1.5px solid ${moderationMode === 'REVOGAR' ? '#fecdd3' : '#bbf7d0'}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 800, color: moderationMode === 'REVOGAR' ? '#991b1b' : '#166534' }}>
                    {moderationMode === 'REVOGAR' ? <AlertTriangle size={16} /> : <ShieldCheck size={16} />}
                    <span>
                      {moderationMode === 'REVOGAR'
                        ? `Confirmar revogação do acesso financeiro de ${selectedMov.autorizadoNome}?`
                        : `Confirmar liberação do acesso financeiro para ${selectedMov.autorizadoNome}?`}
                    </span>
                  </div>

                  <input
                    type="text"
                    value={moderationMotivo}
                    onChange={(e) => setModerationMotivo(e.target.value)}
                    placeholder="Motivo / observação para o log de auditoria (opcional)..."
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      fontSize: 12.5,
                      boxSizing: 'border-box',
                    }}
                  />

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {selectedMov.outrosAlunosCompartilhados.length > 0 && (
                      <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={moderationAllSiblings}
                          onChange={(e) => setModerationAllSiblings(e.target.checked)}
                          style={{ accentColor: moderationMode === 'REVOGAR' ? '#e11d48' : '#059669' }}
                        />
                        <span>
                          Aplicar também aos outros filhos vinculados ({selectedMov.outrosAlunosCompartilhados.map((o) => o.nome).join(', ')})
                        </span>
                      </label>
                    )}

                    <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={moderationPush}
                        onChange={(e) => setModerationPush(e.target.checked)}
                        style={{ accentColor: '#0284c7' }}
                      />
                      <span>Enviar notificação Push ao responsável sobre a alteração</span>
                    </label>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => setModerationMode(null)}
                      disabled={isSubmittingMod}
                      style={{
                        padding: '7px 13px',
                        borderRadius: 9,
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        color: '#475569',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmModeration}
                      disabled={isSubmittingMod}
                      style={{
                        padding: '7px 14px',
                        borderRadius: 9,
                        border: 'none',
                        background: moderationMode === 'REVOGAR' ? '#e11d48' : '#059669',
                        color: '#ffffff',
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: isSubmittingMod ? 'wait' : 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      {isSubmittingMod && <Loader2 size={13} className="animate-spin" />}
                      <span>{moderationMode === 'REVOGAR' ? 'Confirmar Revogação' : 'Confirmar Liberação'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Linha do Tempo do Vínculo */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', color: '#64748b' }}>
                  Linha do Tempo deste Vínculo ({selectedHistory.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {selectedHistory.map((h, i) => {
                    const isA = h.acao === 'AUTORIZAR'
                    return (
                      <div
                        key={h.id || i}
                        style={{
                          padding: '9px 12px',
                          borderRadius: 11,
                          background: isA ? '#f0fdf4' : '#fff1f2',
                          border: `1px solid ${isA ? '#bbf7d0' : '#fecdd3'}`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 12.5, fontWeight: 800, color: isA ? '#047857' : '#be123c' }}>
                            {isA ? 'Acesso Autorizado' : 'Acesso Revogado'} • por {h.concessorNome}
                          </div>
                          {h.motivo && (
                            <div style={{ fontSize: 11, color: '#475569', marginTop: 1 }}>{h.motivo}</div>
                          )}
                        </div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>{h.dataHoraFormatada}</div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>

            <div
              style={{
                padding: '14px 22px',
                borderTop: '1px solid #f1f5f9',
                background: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Link
                  href={`/agenda-digital/admin/pessoas/${encodeURIComponent(selectedMov.alunoId)}`}
                  className="ad-aut-focusable"
                  style={{
                    minBlockSize: 38,
                    padding: '0 13px',
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#334155',
                    fontSize: 12.5,
                    fontWeight: 700,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <ExternalLink size={14} aria-hidden="true" />
                  <span>Perfil do Aluno</span>
                </Link>

                {!selectedMov.autorizadoIsTitular && !moderationMode && (
                  <button
                    type="button"
                    onClick={() => setModerationMode(selectedMov.atualRespFinanceiro ? 'REVOGAR' : 'AUTORIZAR')}
                    className="ad-aut-focusable"
                    style={{
                      minBlockSize: 38,
                      padding: '0 13px',
                      borderRadius: 10,
                      border: `1px solid ${selectedMov.atualRespFinanceiro ? '#fecdd3' : '#a7f3d0'}`,
                      background: selectedMov.atualRespFinanceiro ? '#fff1f2' : '#ecfdf5',
                      color: selectedMov.atualRespFinanceiro ? '#be123c' : '#047857',
                      fontSize: 12.5,
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    {selectedMov.atualRespFinanceiro ? <Lock size={14} /> : <Unlock size={14} />}
                    <span>{selectedMov.atualRespFinanceiro ? 'Revogar Acesso' : 'Reativar Acesso'}</span>
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => handlePrintComprovante(selectedMov)}
                  className="ad-aut-focusable"
                  style={{
                    minBlockSize: 38,
                    padding: '0 14px',
                    borderRadius: 10,
                    border: 'none',
                    background: 'linear-gradient(135deg, #0284c7 0%, #0d9488 100%)',
                    color: '#ffffff',
                    fontSize: 12.5,
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Printer size={14} aria-hidden="true" />
                  <span>Imprimir / PDF</span>
                </button>

                <button
                  type="button"
                  onClick={closeDetailDialog}
                  className="ad-aut-focusable"
                  style={{
                    minBlockSize: 38,
                    padding: '0 14px',
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Fechar
                </button>
              </div>
            </div>
          </>
        )}
      </dialog>

      {/* Modal Nativo <dialog>: Gerenciar / Nova Delegação Financeira */}
      <dialog
        ref={novaDialogRef}
        className="ad-aut-dialog"
        style={{ width: 'min(620px, calc(100vw - 20px))' }}
        aria-labelledby={novaTitleId}
        {...({ closedby: 'any' } as any)}
      >
        <div
          style={{
            padding: '18px 22px',
            borderBottom: '1px solid #f1f5f9',
            background: 'linear-gradient(135deg, #f0f9ff 0%, #f0fdfa 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <UserPlus size={21} color="#0284c7" aria-hidden="true" />
            <div>
              <h1 id={novaTitleId} style={{ margin: 0, fontSize: 16.5, fontWeight: 900, color: '#0f172a' }}>
                Gerenciar Autorização Financeira
              </h1>
              <p style={{ margin: '2px 0 0 0', fontSize: 12, color: '#64748b', fontWeight: 600 }}>
                Consulte os responsáveis de um aluno para liberar ou revogar acesso financeiro com auditoria.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeNovaDelegacaoDialog}
            aria-label="Fechar janela"
            className="ad-aut-focusable"
            style={{
              width: 34,
              height: 34,
              borderRadius: '50%',
              border: '1px solid #e2e8f0',
              background: '#ffffff',
              color: '#64748b',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <div style={{ padding: '18px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label
              htmlFor={novaSearchId}
              style={{ display: 'block', fontSize: 11.5, fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: 6 }}
            >
              1. Buscar Aluno
            </label>
            <div style={{ position: 'relative' }}>
              <Search
                size={15}
                color="#94a3b8"
                aria-hidden="true"
                style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
              />
              <input
                id={novaSearchId}
                type="search"
                autoFocus
                value={studentSearchTerm}
                onChange={(e) => setStudentSearchTerm(e.target.value)}
                placeholder="Digite o nome do aluno, matrícula ou CPF do responsável..."
                style={{
                  width: '100%',
                  height: 42,
                  padding: '0 14px 0 36px',
                  borderRadius: 11,
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  fontSize: 13,
                  fontWeight: 600,
                  color: '#0f172a',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            {isSearchingStudents && (
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 6 }}>Buscando alunos...</div>
            )}

            {studentResults.length > 0 && (
              <div
                style={{
                  marginTop: 8,
                  border: '1px solid #e2e8f0',
                  borderRadius: 12,
                  overflow: 'hidden',
                  maxHeight: 190,
                  overflowY: 'auto',
                }}
              >
                {studentResults.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => loadStudentGuardians(String(st.id))}
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      border: 'none',
                      borderBottom: '1px solid #f1f5f9',
                      background: pickedAlunoId === String(st.id) ? '#e0f2fe' : '#ffffff',
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a' }}>{st.nome}</div>
                      <div style={{ fontSize: 11.5, color: '#64748b' }}>
                        #{st.matricula} • {st.turma || 'Sem turma'}
                      </div>
                    </div>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: '#0284c7' }}>Selecionar</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {isLoadingPicked && (
            <div style={{ padding: 24, textAlign: 'center', fontSize: 13, color: '#64748b' }}>
              Carregando responsáveis vinculados...
            </div>
          )}

          {pickedAlunoData && !isLoadingPicked && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ fontSize: 13.5, fontWeight: 800, color: '#0f172a' }}>
                  {pickedAlunoData.aluno.nome}{' '}
                  <span style={{ fontWeight: 600, color: '#64748b', fontSize: 12 }}>
                    (#{pickedAlunoData.aluno.matricula} • {pickedAlunoData.aluno.turma})
                  </span>
                </div>
                <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
                  Titular do Contrato: <strong>{pickedAlunoData.aluno.titularNome || 'Não definido'}</strong>
                </div>
              </div>

              <div style={{ fontSize: 11.5, fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>
                2. Responsáveis Vinculados ({pickedAlunoData.responsaveis.length})
              </div>

              {pickedAlunoData.responsaveis.length === 0 ? (
                <div style={{ padding: 16, borderRadius: 12, border: '1px dashed #cbd5e1', textAlign: 'center', fontSize: 12.5, color: '#64748b' }}>
                  Este aluno não possui responsáveis vinculados na tabela de vínculos.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {pickedAlunoData.responsaveis.map((r) => {
                    const isSelected = novaTargetResp?.id === r.id
                    return (
                      <div
                        key={r.id}
                        style={{
                          padding: '10px 13px',
                          borderRadius: 12,
                          border: `1.5px solid ${isSelected ? '#0284c7' : r.respFinanceiro ? '#bbf7d0' : '#e2e8f0'}`,
                          background: isSelected ? '#f0f9ff' : r.respFinanceiro ? '#f0fdf4' : '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 13, fontWeight: 800, color: '#0f172a' }}>{r.nome}</span>
                            <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 6, background: '#e0e7ff', color: '#3730a3', textTransform: 'uppercase' }}>
                              {r.parentesco}
                            </span>
                            {r.isTitular && (
                              <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 6, background: '#fef3c7', color: '#92400e' }}>
                                Titular
                              </span>
                            )}
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 800,
                                padding: '2px 8px',
                                borderRadius: 999,
                                background: r.respFinanceiro ? '#dcfce7' : '#f1f5f9',
                                color: r.respFinanceiro ? '#166534' : '#64748b',
                              }}
                            >
                              {r.respFinanceiro ? 'Financeiro Ativo' : 'Sem Acesso Financeiro'}
                            </span>
                          </div>
                          <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                            {[r.cpfMascarado ? `CPF ${r.cpfMascarado}` : '', r.email, r.telefone].filter(Boolean).join(' • ') || 'Sem contato'}
                          </div>
                        </div>

                        {r.isTitular ? (
                          <span style={{ fontSize: 11, fontWeight: 700, color: '#92400e' }}>Titular protegido</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setNovaTargetResp(isSelected ? null : r)
                              setNovaMotivo('')
                            }}
                            style={{
                              padding: '6px 12px',
                              borderRadius: 9,
                              border: `1px solid ${r.respFinanceiro ? '#fecdd3' : '#a7f3d0'}`,
                              background: r.respFinanceiro ? '#fff1f2' : '#ecfdf5',
                              color: r.respFinanceiro ? '#be123c' : '#047857',
                              fontSize: 12,
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            {isSelected ? 'Selecionado' : r.respFinanceiro ? 'Revogar Acesso' : 'Autorizar Financeiro'}
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {novaTargetResp && (
                <div
                  style={{
                    marginTop: 4,
                    padding: 13,
                    borderRadius: 13,
                    background: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 9,
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 800, color: '#0f172a' }}>
                    {novaTargetResp.respFinanceiro
                      ? `Revogar acesso financeiro de ${novaTargetResp.nome}`
                      : `Autorizar acesso financeiro para ${novaTargetResp.nome}`}
                  </div>
                  <input
                    type="text"
                    value={novaMotivo}
                    onChange={(e) => setNovaMotivo(e.target.value)}
                    placeholder="Motivo / solicitação do responsável (ex: Solicitado pela mãe via atendimento)..."
                    style={{
                      width: '100%',
                      padding: '8px 11px',
                      borderRadius: 9,
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      fontSize: 12.5,
                      boxSizing: 'border-box',
                    }}
                  />
                  <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={novaAllSiblings}
                      onChange={(e) => setNovaAllSiblings(e.target.checked)}
                      style={{ accentColor: '#0284c7' }}
                    />
                    <span>Aplicar também aos demais filhos vinculados a este responsável</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={novaPush}
                      onChange={(e) => setNovaPush(e.target.checked)}
                      style={{ accentColor: '#0284c7' }}
                    />
                    <span>Notificar responsável via Push</span>
                  </label>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => setNovaTargetResp(null)}
                      disabled={isSavingNova}
                      style={{
                        padding: '7px 12px',
                        borderRadius: 9,
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        color: '#475569',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmNovaDelegacao}
                      disabled={isSavingNova}
                      style={{
                        padding: '7px 15px',
                        borderRadius: 9,
                        border: 'none',
                        background: novaTargetResp.respFinanceiro ? '#e11d48' : '#059669',
                        color: '#ffffff',
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: isSavingNova ? 'wait' : 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      {isSavingNova && <Loader2 size={13} className="animate-spin" />}
                      <span>{novaTargetResp.respFinanceiro ? 'Confirmar Revogação' : 'Confirmar Liberação'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div
          style={{
            padding: '13px 22px',
            borderTop: '1px solid #f1f5f9',
            background: '#f8fafc',
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <button
            type="button"
            onClick={closeNovaDelegacaoDialog}
            className="ad-aut-focusable"
            style={{
              minBlockSize: 38,
              padding: '0 16px',
              borderRadius: 10,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#475569',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Fechar
          </button>
        </div>
      </dialog>
    </div>
  )
}

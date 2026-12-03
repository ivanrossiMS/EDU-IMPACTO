'use client'

import React, { useState, useEffect, useMemo, useRef, useId, useCallback } from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Camera,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  RefreshCw,
  FileSpreadsheet,
  Copy,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  SlidersHorizontal,
  ArrowRight,
  RotateCcw,
  Cpu,
  MessageCircle,
  AlertTriangle,
  Eye,
  Download,
  UserCheck,
  History,
  CheckCheck,
  Send,
  Columns2,
  Sliders,
  ScanFace,
  Loader2,
  ShieldCheck,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { supabase } from '@/lib/supabase'
import { getInitials } from '@/lib/utils'
import { SCHOOL_TIMEZONE } from '@/lib/autorizacoes/saidaSozinhoUtils'
import type {
  AdminFotoTrocaRegistro,
  FotoRevisaoStatus,
  PortariaFotoEstado,
} from '@/app/api/agenda/aluno-foto/admin/route'

export interface FotosTrocasCounts {
  totalTrocas: number
  pendentesRevisao: number
  trocasHoje: number
  portariaPendentes: number
}

interface FotosTrocasTabProps {
  onCountsChange?: (counts: FotosTrocasCounts) => void
}

interface AdminFotosApiPayload {
  registros: AdminFotoTrocaRegistro[]
  alunosResumo: AdminFotoTrocaRegistro[]
  turmas: string[]
  dispositivosTotal: number
  stats: {
    totalTrocas: number
    trocasHoje: number
    trocas7Dias: number
    alunosUnicos: number
    pendentesRevisao: number
    aprovadas: number
    reprovadasOuRevertidas: number
    portariaSincronizadas: number
    portariaPendentes: number
  }
}

const MOTIVOS_SOLICITAR_NOVA_FOTO = [
  'Foto escura, borrada ou com baixa nitidez',
  'Rosto cortado ou muito distante para a catraca facial',
  'Aluno usando óculos escuros, boné ou objeto cobrindo o rosto',
  'Imagem não corresponde ao rosto frontal do(a) aluno(a)',
]

function formatResponsavelAbreviado(fullName?: string | null): string {
  const clean = String(fullName || '').trim().replace(/\s+/g, ' ')
  if (!clean) return 'Responsável'
  const parts = clean.split(' ').filter(Boolean)
  if (parts.length <= 2) return clean
  if (clean.length <= 18) return clean

  const preps = new Set(['de', 'da', 'do', 'dos', 'das', 'e', 'di', 'd'])
  const first = parts[0]
  const last = parts[parts.length - 1]
  const middles = parts
    .slice(1, -1)
    .map((m) => {
      if (preps.has(m.toLowerCase())) return ''
      return `${m.charAt(0).toUpperCase()}.`
    })
    .filter(Boolean)

  const assembled = [first, ...middles, last].join(' ')
  if (assembled.length > 26) {
    return `${first} ${last}`
  }
  return assembled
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

function buildFotoWhatsAppUrl(
  rawPhone: string | null | undefined,
  responsavelNome: string | null | undefined,
  alunoNome: string,
  motivo?: string
): string | null {
  if (!rawPhone) return null
  const digits = rawPhone.replace(/\D/g, '')
  if (digits.length < 10) return null
  const intlDigits = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`
  const saudacao = responsavelNome ? `Olá, ${responsavelNome.split(' ')[0]}!` : 'Olá!'
  const detalheMotivo = motivo
    ? ` Motivo: ${motivo}.`
    : ' Para que o reconhecimento facial nas catracas funcione corretamente, precisamos de uma foto nítida, bem iluminada e focada no rosto inteiro.'
  const msg = `${saudacao} Tudo bem? Aqui é da Secretaria do Colégio Impacto. Verificamos a atualização da foto de perfil de ${alunoNome} na Agenda Digital.${detalheMotivo} Poderia enviar uma nova foto pelo perfil do aluno na Agenda Digital, por gentileza?`
  return `https://wa.me/${intlDigits}?text=${encodeURIComponent(msg)}`
}

function getRevisaoMeta(status: FotoRevisaoStatus) {
  switch (status) {
    case 'aprovada':
      return {
        label: 'Conferida',
        bg: '#ecfdf5',
        color: '#047857',
        border: '#a7f3d0',
        accent: '#10b981',
      }
    case 'reprovada':
      return {
        label: 'Nova Foto Solicitada',
        bg: '#fff1f2',
        color: '#be123c',
        border: '#fecdd3',
        accent: '#f43f5e',
      }
    case 'revertida':
      return {
        label: 'Foto Revertida',
        bg: '#f5f3ff',
        color: '#6d28d9',
        border: '#ddd6fe',
        accent: '#8b5cf6',
      }
    default:
      return {
        label: 'Aguardando Conferência',
        bg: '#fffbeb',
        color: '#b45309',
        border: '#fde68a',
        accent: '#f59e0b',
      }
  }
}

function getPortariaMeta(estado: PortariaFotoEstado, sincronizados: number, total: number) {
  switch (estado) {
    case 'sincronizado':
      return {
        label: `Catracas OK (${sincronizados}/${total})`,
        bg: '#ecfdf5',
        color: '#047857',
        border: '#a7f3d0',
      }
    case 'erro':
      return {
        label: 'Erro na Catraca',
        bg: '#fef2f2',
        color: '#b91c1c',
        border: '#fecaca',
      }
    case 'pendente':
      return {
        label: `Catraca Pendente (${sincronizados}/${total})`,
        bg: '#eff6ff',
        color: '#1d4ed8',
        border: '#bfdbfe',
      }
    case 'nao_enfileirado':
      return {
        label: 'Não Enfileirado',
        bg: '#f8fafc',
        color: '#475569',
        border: '#cbd5e1',
      }
    default:
      return {
        label: 'Sem Catracas',
        bg: '#f8fafc',
        color: '#64748b',
        border: '#e2e8f0',
      }
  }
}

export function FotosTrocasTab({ onCountsChange }: FotosTrocasTabProps) {
  const queryClient = useQueryClient()

  const [viewMode, setViewMode] = useState<'registros' | 'alunos'>('registros')
  const [statusFiltro, setStatusFiltro] = useState<
    'todos' | 'pendente_revisao' | 'aprovada' | 'reprovada_revertida' | 'portaria_pendente'
  >('todos')
  const [turmaFiltro, setTurmaFiltro] = useState<string>('todas')
  const [periodoFiltro, setPeriodoFiltro] = useState<'todos' | 'hoje' | '7d' | '30d'>('todos')
  const [incluirEquipe, setIncluirEquipe] = useState<boolean>(false)
  const [busca, setBusca] = useState<string>('')
  const [page, setPage] = useState<number>(1)
  const [pageSize, setPageSize] = useState<number>(12)

  // Modal de comparação e moderação
  const [selectedItem, setSelectedItem] = useState<AdminFotoTrocaRegistro | null>(null)
  const [compareMode, setCompareMode] = useState<'lado_a_lado' | 'cortina'>('lado_a_lado')
  const [sliderPercent, setSliderPercent] = useState<number>(50)
  const [showFaceGuide, setShowFaceGuide] = useState<boolean>(true)
  const [showRejectBox, setShowRejectBox] = useState<boolean>(false)
  const [rejectMotivo, setRejectMotivo] = useState<string>('')
  const [notifyPushOnReject, setNotifyPushOnReject] = useState<boolean>(true)
  const [confirmRevertOpen, setConfirmRevertOpen] = useState<boolean>(false)
  const [actionBusy, setActionBusy] = useState<string | null>(null)

  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [copyStatusMsg, setCopyStatusMsg] = useState('')
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastAnnouncementRef = useRef<string>('')

  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const dialogTitleId = useId()
  const searchInputId = useId()
  const turmaSelectId = useId()
  const periodoSelectId = useId()
  const sliderInputId = useId()
  const rejectReasonId = useId()

  const { data, isLoading, isFetching, refetch } = useQuery<AdminFotosApiPayload>({
    queryKey: ['agenda', 'admin', 'aluno-foto-trocas', incluirEquipe],
    queryFn: async () => {
      const res = await apiFetch(
        `/api/agenda/aluno-foto/admin?incluir_equipe=${incluirEquipe ? 'true' : 'false'}`
      )
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Erro ao carregar trocas de fotos')
      }
      return res.json()
    },
    staleTime: 20_000,
  })

  // Notifica os contadores para a badge da aba superior
  useEffect(() => {
    if (!data?.stats || !onCountsChange) return
    onCountsChange({
      totalTrocas: data.stats.totalTrocas,
      pendentesRevisao: data.stats.pendentesRevisao,
      trocasHoje: data.stats.trocasHoje,
      portariaPendentes: data.stats.portariaPendentes,
    })
  }, [data?.stats, onCountsChange])

  // Tempo real quando um responsável troca a foto ou a catraca conclui a sincronização
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const triggerRefresh = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        refetch()
      }, 700)
    }

    const channel = supabase
      .channel('ad_admin_fotos_trocas_realtime')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'alunos' }, triggerRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'portaria_sync' }, triggerRefresh)
      .subscribe()

    const onPullRefresh = () => {
      refetch()
    }
    window.addEventListener('ad:pull-to-refresh', onPullRefresh)

    return () => {
      if (timer) clearTimeout(timer)
      window.removeEventListener('ad:pull-to-refresh', onPullRefresh)
      supabase.removeChannel(channel)
    }
  }, [refetch])

  // Sincroniza item aberto no modal após refetch
  useEffect(() => {
    if (!selectedItem || !data?.registros) return
    const updated = data.registros.find((r) => r.id === selectedItem.id)
    if (updated) {
      setSelectedItem(updated)
    }
  }, [data?.registros, selectedItem])

  useEffect(() => {
    setPage(1)
  }, [viewMode, statusFiltro, turmaFiltro, periodoFiltro, busca, incluirEquipe])

  const stats = data?.stats || {
    totalTrocas: 0,
    trocasHoje: 0,
    trocas7Dias: 0,
    alunosUnicos: 0,
    pendentesRevisao: 0,
    aprovadas: 0,
    reprovadasOuRevertidas: 0,
    portariaSincronizadas: 0,
    portariaPendentes: 0,
  }

  const turmasDisponiveis = data?.turmas || []

  const activeSourceList = useMemo(() => {
    return viewMode === 'alunos' ? data?.alunosResumo || [] : data?.registros || []
  }, [viewMode, data?.alunosResumo, data?.registros])

  const filteredList = useMemo(() => {
    const nowMs = Date.now()
    const q = busca.trim().toLowerCase()

    return activeSourceList.filter((item) => {
      if (statusFiltro === 'pendente_revisao' && item.revisaoStatus !== 'pendente_revisao') return false
      if (statusFiltro === 'aprovada' && item.revisaoStatus !== 'aprovada') return false
      if (
        statusFiltro === 'reprovada_revertida' &&
        item.revisaoStatus !== 'reprovada' &&
        item.revisaoStatus !== 'revertida'
      ) {
        return false
      }
      if (
        statusFiltro === 'portaria_pendente' &&
        item.portaria.estado !== 'pendente' &&
        item.portaria.estado !== 'erro' &&
        item.portaria.estado !== 'nao_enfileirado'
      ) {
        return false
      }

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
          item.responsavelNome,
          item.responsavelParentesco,
          item.responsavelEmail,
          item.protocolo,
          item.revisaoMotivo,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }

      return true
    })
  }, [activeSourceList, statusFiltro, turmaFiltro, periodoFiltro, busca])

  const totalPages = Math.max(1, Math.ceil(filteredList.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const paginatedList = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filteredList.slice(start, start + pageSize)
  }, [filteredList, safePage, pageSize])

  const openInspectDialog = (item: AdminFotoTrocaRegistro) => {
    setSelectedItem(item)
    setCompareMode(item.fotoAnterior && item.fotoNova ? 'lado_a_lado' : 'lado_a_lado')
    setSliderPercent(50)
    setShowRejectBox(false)
    setRejectMotivo('')
    setConfirmRevertOpen(false)
    setCopyState('idle')
    setCopyStatusMsg('')
    const dialog = dialogRef.current
    if (dialog && !dialog.open) {
      dialog.showModal()
    }
  }

  const closeInspectDialog = useCallback(() => {
    const dialog = dialogRef.current
    if (dialog && dialog.open) {
      dialog.close('')
    }
    setSelectedItem(null)
    setShowRejectBox(false)
    setConfirmRevertOpen(false)
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    const handleClose = () => {
      dialog.returnValue = ''
      setSelectedItem(null)
      setShowRejectBox(false)
      setConfirmRevertOpen(false)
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

  const handleDownloadPhoto = (src: string | null, alunoNome: string, sufixo: string) => {
    if (!src) return
    const safeName = alunoNome
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
    const a = document.createElement('a')
    a.href = src
    a.download = `foto-${safeName || 'aluno'}-${sufixo}.jpg`
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const invalidateRelatedCaches = async () => {
    await Promise.all([
      refetch(),
      queryClient.invalidateQueries({ queryKey: ['alunos'] }),
    ])
  }

  const handleAprovar = async (item: AdminFotoTrocaRegistro) => {
    setActionBusy(`aprovar:${item.id}`)
    try {
      const res = await apiFetch('/api/agenda/aluno-foto/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'aprovar',
          logId: item.id,
          alunoId: item.alunoId,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Falha ao aprovar conferência')
      toast.success(`Foto de ${item.alunoNome} marcada como conferida!`)
      await invalidateRelatedCaches()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao aprovar foto')
    } finally {
      setActionBusy(null)
    }
  }

  const handleAprovarLotePendentes = async () => {
    const pendentes = (data?.alunosResumo || []).filter((r) => r.revisaoStatus === 'pendente_revisao')
    if (pendentes.length === 0) {
      toast.info('Não há fotos aguardando conferência.')
      return
    }
    setActionBusy('aprovar_lote')
    try {
      const res = await apiFetch('/api/agenda/aluno-foto/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'aprovar_lote',
          items: pendentes.map((p) => ({ logId: p.id, alunoId: p.alunoId })),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Falha ao aprovar em lote')
      toast.success(`${json.approvedCount || pendentes.length} foto(s) conferida(s) com sucesso!`)
      await invalidateRelatedCaches()
    } catch (err: any) {
      toast.error(err?.message || 'Erro na aprovação em lote')
    } finally {
      setActionBusy(null)
    }
  }

  const handleReprovar = async (item: AdminFotoTrocaRegistro) => {
    const motivoClean = rejectMotivo.trim()
    if (!motivoClean) {
      toast.error('Selecione ou informe o motivo da solicitação de nova foto.')
      return
    }
    setActionBusy(`reprovar:${item.id}`)
    try {
      const res = await apiFetch('/api/agenda/aluno-foto/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reprovar',
          logId: item.id,
          alunoId: item.alunoId,
          motivo: motivoClean,
          notificarPush: notifyPushOnReject,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Falha ao solicitar nova foto')
      toast.success(
        json.pushEnviado
          ? 'Solicitação registrada e notificação Push enviada ao responsável!'
          : 'Solicitação de nova foto registrada!'
      )
      setShowRejectBox(false)
      setRejectMotivo('')
      await invalidateRelatedCaches()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao solicitar nova foto')
    } finally {
      setActionBusy(null)
    }
  }

  const handleReverterFoto = async (item: AdminFotoTrocaRegistro) => {
    if (!item.fotoAnterior) return
    setActionBusy(`reverter:${item.id}`)
    try {
      const res = await apiFetch('/api/agenda/aluno-foto/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reverter',
          logId: item.id,
          alunoId: item.alunoId,
          fotoAnteriorFallback: item.fotoAnterior,
          motivo: 'Foto restaurada para a versão anterior pela secretaria',
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Falha ao restaurar foto anterior')
      toast.success(`Foto anterior de ${item.alunoNome} restaurada e enviada para as catracas!`)
      setConfirmRevertOpen(false)
      await invalidateRelatedCaches()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao restaurar foto anterior')
    } finally {
      setActionBusy(null)
    }
  }

  const handleSincronizarPortaria = async (item: AdminFotoTrocaRegistro) => {
    setActionBusy(`sync:${item.id}`)
    try {
      const res = await apiFetch('/api/agenda/aluno-foto/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sincronizar_portaria',
          alunoId: item.alunoId,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Falha ao acionar sincronização das catracas')
      toast.success(json.message || 'Sincronização com as catracas acionada!')
      await refetch()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao sincronizar com catracas')
    } finally {
      setActionBusy(null)
    }
  }

  const handleExportExcel = async () => {
    if (filteredList.length === 0) {
      toast.info('Nenhum registro encontrado para exportar.')
      return
    }
    const rows = filteredList.map((r) => ({
      Protocolo: r.protocolo,
      DataHora: r.dataHoraFormatada,
      Aluno: r.alunoNome,
      Matricula: r.alunoMatricula,
      Turma: r.alunoTurma,
      TrocaNumeroAluno: r.trocasDoAlunoCount,
      PossuiFotoAnterior: r.fotoAnterior ? 'Sim' : 'Não',
      Responsavel: r.responsavelNome,
      Parentesco: r.responsavelParentesco,
      Email: r.responsavelEmail || '-',
      Telefone: r.responsavelTelefone || '-',
      Origem: r.origem === 'agenda_digital' ? 'Agenda Digital (Responsável)' : 'Secretaria / Equipe',
      StatusConferencia: getRevisaoMeta(r.revisaoStatus).label,
      ConferidoPor: r.revisaoPor || '-',
      MotivoObservacao: r.revisaoMotivo || '',
      StatusCatracas: getPortariaMeta(
        r.portaria.estado,
        r.portaria.sincronizados,
        r.portaria.totalDispositivos
      ).label,
      UltimaSyncCatraca: r.portaria.ultimaSyncFormatada || '-',
    }))
    const XLSX = await import('xlsx')
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'TrocasFotosAlunos')
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TIMEZONE }).format(new Date())
    XLSX.writeFile(wb, `trocas_fotos_alunos_${ymd}.xlsx`)
    toast.success('Planilha exportada com sucesso!')
  }

  const taxaConferidas =
    stats.alunosUnicos > 0 ? Math.round((stats.aprovadas / stats.alunosUnicos) * 100) : 0

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <style
        dangerouslySetInnerHTML={{
          __html: `
            .ad-foto-admin-header-btns {
              display: flex;
              align-items: center;
              gap: 8px;
              flex-wrap: wrap;
            }
            .ad-foto-admin-thumb {
              width: 68px;
              height: 68px;
              border-radius: 16px;
              overflow: hidden;
              display: flex;
              align-items: center;
              justify-content: center;
              flex-shrink: 0;
              position: relative;
              padding: 0;
              cursor: pointer;
              transition: transform 0.16s ease, box-shadow 0.16s ease;
            }
            .ad-foto-admin-thumb:hover {
              transform: translateY(-1px);
            }
            .ad-foto-cortina-stage {
              position: relative;
              width: min(310px, 100%);
              aspect-ratio: 1 / 1;
              margin: 0 auto;
              border-radius: 22px;
              overflow: hidden;
              border: 2px solid #cbd5e1;
              background: #f1f5f9;
              box-shadow: 0 12px 30px -10px rgba(15, 23, 42, 0.22);
              user-select: none;
            }
            .ad-foto-compare-grid {
              display: grid;
              grid-template-columns: repeat(2, minmax(0, 1fr));
              gap: 14px;
            }
            @container aut-main (inline-size < 640px) {
              .ad-foto-admin-header {
                padding: 14px 15px !important;
              }
              .ad-foto-admin-header-btns {
                width: 100%;
              }
              .ad-foto-admin-header-btns > button {
                flex: 1;
                justify-content: center;
              }
              .ad-foto-admin-thumb {
                width: 56px;
                height: 56px;
                border-radius: 14px;
              }
              .ad-foto-compare-grid {
                grid-template-columns: 1fr;
              }
            }
          `,
        }}
      />

      {/* Cabeçalho da Aba Trocas de Fotos */}
      <div
        className="ad-foto-admin-header"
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
              background: 'linear-gradient(135deg, #7c3aed 0%, #2563eb 100%)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 8px 18px -4px rgba(124, 58, 237, 0.32)',
              flexShrink: 0,
            }}
          >
            <Camera size={22} strokeWidth={2.3} aria-hidden="true" />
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
                Trocas de Fotos dos Alunos
              </h2>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 800,
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: '#f5f3ff',
                  color: '#6d28d9',
                  border: '1px solid #ddd6fe',
                }}
              >
                {filteredList.length} {filteredList.length === 1 ? 'registro' : 'registros'}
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
              Histórico visual (antes e depois) das fotos atualizadas pelos responsáveis na Agenda Digital, com conferência facial e status das catracas.
            </p>
          </div>
        </div>

        <div className="ad-foto-admin-header-btns">
          {stats.pendentesRevisao > 0 && (
            <button
              type="button"
              onClick={handleAprovarLotePendentes}
              disabled={actionBusy === 'aprovar_lote'}
              className="ad-aut-focusable"
              style={{
                minBlockSize: 'var(--ad-aut-target)',
                padding: '0 13px',
                borderRadius: 11,
                border: '1px solid #a7f3d0',
                background: '#ecfdf5',
                color: '#047857',
                fontSize: 12.5,
                fontWeight: 800,
                cursor: actionBusy === 'aprovar_lote' ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {actionBusy === 'aprovar_lote' ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <CheckCheck size={15} aria-hidden="true" />
              )}
              <span>Conferir Pendentes ({stats.pendentesRevisao})</span>
            </button>
          )}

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
              background: 'linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)',
              color: '#ffffff',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: isFetching ? 'wait' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: '0 6px 14px -4px rgba(124, 58, 237, 0.35)',
            }}
          >
            <RefreshCw size={14} className={isFetching ? 'animate-spin' : ''} aria-hidden="true" />
            <span>{isFetching ? 'Atualizando...' : 'Atualizar'}</span>
          </button>
        </div>
      </div>

      {/* KPIs Interativos */}
      <div className="ad-aut-kpis">
        {[
          {
            label: 'Trocas Registradas',
            value: stats.totalTrocas,
            sub: `${stats.trocasHoje} hoje • ${stats.trocas7Dias} nos últimos 7d`,
            color: '#7c3aed',
            bg: '#f5f3ff',
            icon: <Camera size={17} aria-hidden="true" />,
            onClick: () => setStatusFiltro('todos'),
            active: statusFiltro === 'todos',
          },
          {
            label: 'Aguardando Conferência',
            value: stats.pendentesRevisao,
            sub: `${stats.alunosUnicos} aluno(s) com troca`,
            color: '#d97706',
            bg: '#fffbeb',
            icon: <Clock size={17} aria-hidden="true" />,
            onClick: () =>
              setStatusFiltro((prev) => (prev === 'pendente_revisao' ? 'todos' : 'pendente_revisao')),
            active: statusFiltro === 'pendente_revisao',
          },
          {
            label: 'Fotos Conferidas',
            value: stats.aprovadas,
            sub: `${taxaConferidas}% validadas para portaria`,
            color: '#059669',
            bg: '#ecfdf5',
            icon: <CheckCircle2 size={17} aria-hidden="true" />,
            onClick: () => setStatusFiltro((prev) => (prev === 'aprovada' ? 'todos' : 'aprovada')),
            active: statusFiltro === 'aprovada',
          },
          {
            label: 'Catracas (Portaria)',
            value: stats.portariaPendentes,
            sub: `${stats.portariaSincronizadas} aluno(s) 100% sincronizados`,
            color: stats.portariaPendentes > 0 ? '#0284c7' : '#059669',
            bg: stats.portariaPendentes > 0 ? '#e0f2fe' : '#ecfdf5',
            icon: <Cpu size={17} aria-hidden="true" />,
            onClick: () =>
              setStatusFiltro((prev) => (prev === 'portaria_pendente' ? 'todos' : 'portaria_pendente')),
            active: statusFiltro === 'portaria_pendente',
          },
        ].map((kpi, idx) => (
          <button
            key={idx}
            type="button"
            onClick={kpi.onClick}
            className="ad-aut-focusable"
            style={{
              textAlign: 'left',
              background: '#ffffff',
              border: kpi.active ? `1.5px solid ${kpi.color}` : '1px solid #e2e8f0',
              borderRadius: 16,
              padding: '13px 15px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              cursor: 'pointer',
              boxShadow: kpi.active
                ? `0 6px 18px -8px ${kpi.color}55`
                : '0 2px 10px -4px rgba(15, 23, 42, 0.04)',
              transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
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
          </button>
        ))}
      </div>

      {/* Barra de Filtros e Modos */}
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
            aria-label="Modo de visualização das trocas de fotos"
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
              aria-pressed={viewMode === 'registros'}
              onClick={() => setViewMode('registros')}
              className="ad-aut-focusable"
              style={{
                minBlockSize: 'var(--ad-aut-target)',
                padding: '0 13px',
                borderRadius: 9,
                border: 'none',
                background: viewMode === 'registros' ? '#ffffff' : 'transparent',
                color: viewMode === 'registros' ? '#0f172a' : '#64748b',
                fontSize: 12.5,
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: viewMode === 'registros' ? '0 2px 6px rgba(15,23,42,0.08)' : 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                whiteSpace: 'nowrap',
              }}
            >
              <History size={14} aria-hidden="true" />
              <span>Histórico de Trocas ({data?.registros?.length || 0})</span>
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
              <UserCheck size={14} aria-hidden="true" />
              <span>Por Aluno ({data?.alunosResumo?.length || 0})</span>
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
                checked={incluirEquipe}
                onChange={(e) => setIncluirEquipe(e.target.checked)}
                style={{ width: 16, height: 16, accentColor: '#7c3aed', cursor: 'pointer' }}
              />
              <span>Incluir alterações da Secretaria/Equipe</span>
            </label>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {[12, 24, 48].map((sz) => (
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
                    borderColor: pageSize === sz ? '#7c3aed' : '#e2e8f0',
                    background: pageSize === sz ? '#f5f3ff' : '#ffffff',
                    color: pageSize === sz ? '#6d28d9' : '#64748b',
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
              {
                id: 'pendente_revisao' as const,
                label: 'Aguardando Conferência',
                color: '#b45309',
                bg: '#fffbeb',
                border: '#fde68a',
              },
              {
                id: 'aprovada' as const,
                label: 'Conferidas',
                color: '#047857',
                bg: '#ecfdf5',
                border: '#a7f3d0',
              },
              {
                id: 'reprovada_revertida' as const,
                label: 'Solicitadas / Revertidas',
                color: '#be123c',
                bg: '#fff1f2',
                border: '#fecdd3',
              },
              {
                id: 'portaria_pendente' as const,
                label: 'Catraca Pendente',
                color: '#1d4ed8',
                bg: '#eff6ff',
                border: '#bfdbfe',
              },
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
              flex: '1 1 150px',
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
              flex: '1 1 140px',
            }}
          >
            <option value="todos">Todo o período</option>
            <option value="hoje">Somente hoje</option>
            <option value="7d">Últimos 7 dias</option>
            <option value="30d">Últimos 30 dias</option>
          </select>

          <div style={{ flex: '2 1 220px', minInlineSize: 0, position: 'relative' }}>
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
              Buscar por aluno, matrícula, responsável ou protocolo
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
              placeholder="Buscar aluno, matrícula, responsável ou protocolo..."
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

      {/* Lista de Trocas de Fotos */}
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
          Carregando trocas de fotos realizadas pelos responsáveis...
        </div>
      ) : paginatedList.length === 0 ? (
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
              background: '#f5f3ff',
              color: '#7c3aed',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <SlidersHorizontal size={22} aria-hidden="true" />
          </div>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
            Nenhuma troca de foto encontrada com estes filtros
          </div>
          <div style={{ fontSize: 12.5, color: '#64748b', maxWidth: 460, textWrap: 'pretty' }}>
            Sempre que um responsável atualizar ou enviar uma nova foto pelo perfil do aluno na Agenda Digital, a comparação antes/depois e o status das catracas aparecerão aqui em tempo real.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {paginatedList.map((item) => {
            const revMeta = getRevisaoMeta(item.revisaoStatus)
            const portMeta = getPortariaMeta(
              item.portaria.estado,
              item.portaria.sincronizados,
              item.portaria.totalDispositivos
            )
            const waUrl = buildFotoWhatsAppUrl(
              item.responsavelTelefone,
              item.responsavelNome,
              item.alunoNome,
              item.revisaoStatus === 'reprovada' ? item.revisaoMotivo : undefined
            )

            return (
              <div
                key={item.id}
                className="ad-aut-card-row"
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderLeft: `4px solid ${revMeta.accent}`,
                  borderRadius: 18,
                  padding: '14px 18px',
                  boxShadow: '0 2px 12px -6px rgba(15, 23, 42, 0.06)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 16,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1, flexWrap: 'wrap' }}>
                  {/* Bloco Visual Antes -> Depois */}
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: 6,
                      borderRadius: 18,
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      flexShrink: 0,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => openInspectDialog(item)}
                      className="ad-foto-admin-thumb ad-aut-focusable"
                      title={item.fotoAnterior ? 'Ver comparação (foto anterior)' : 'Sem foto anterior registrada'}
                      aria-label={`Inspecionar foto anterior de ${item.alunoNome}`}
                      style={{
                        background: item.fotoAnterior ? '#e2e8f0' : '#f1f5f9',
                        border: item.fotoAnterior ? '1.5px solid #cbd5e1' : '1.5px dashed #cbd5e1',
                        color: '#64748b',
                        fontSize: 10,
                        fontWeight: 800,
                      }}
                    >
                      {item.fotoAnterior ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.fotoAnterior}
                          alt={`Foto anterior de ${item.alunoNome}`}
                          loading="lazy"
                          decoding="async"
                          style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.88 }}
                        />
                      ) : (
                        <span style={{ padding: 4, textAlign: 'center', lineHeight: 1.15 }}>
                          Sem foto anterior
                        </span>
                      )}
                      <span
                        style={{
                          position: 'absolute',
                          bottom: 3,
                          left: 3,
                          right: 3,
                          fontSize: 8.5,
                          fontWeight: 900,
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          background: 'rgba(15, 23, 42, 0.72)',
                          color: '#ffffff',
                          borderRadius: 5,
                          padding: '1.5px 4px',
                          textAlign: 'center',
                        }}
                      >
                        Antes
                      </span>
                    </button>

                    <ArrowRight size={15} color="#7c3aed" strokeWidth={2.5} aria-hidden="true" />

                    <button
                      type="button"
                      onClick={() => openInspectDialog(item)}
                      className="ad-foto-admin-thumb ad-aut-focusable"
                      title="Clique para ampliar e conferir enquadramento facial"
                      aria-label={`Inspecionar nova foto de ${item.alunoNome}`}
                      style={{
                        background: 'linear-gradient(135deg, #ede9fe 0%, #e0e7ff 100%)',
                        border: '2px solid #7c3aed',
                        color: '#5b21b6',
                        fontSize: 16,
                        fontWeight: 900,
                        boxShadow: '0 6px 14px -4px rgba(124, 58, 237, 0.28)',
                      }}
                    >
                      {item.fotoNova || item.alunoFotoAtual ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.fotoNova || item.alunoFotoAtual || ''}
                          alt={`Nova foto de ${item.alunoNome}`}
                          loading="lazy"
                          decoding="async"
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      ) : (
                        getInitials(item.alunoNome)
                      )}
                      <span
                        style={{
                          position: 'absolute',
                          bottom: 3,
                          left: 3,
                          right: 3,
                          fontSize: 8.5,
                          fontWeight: 900,
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          background: 'linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%)',
                          color: '#ffffff',
                          borderRadius: 5,
                          padding: '1.5px 4px',
                          textAlign: 'center',
                        }}
                      >
                        Nova
                      </span>
                    </button>
                  </div>

                  {/* Informações Principais */}
                  <div style={{ minWidth: 0, flex: '1 1 260px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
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
                          color: '#4338ca',
                          background: '#eef2ff',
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
                          background: revMeta.bg,
                          color: revMeta.color,
                          border: `1px solid ${revMeta.border}`,
                        }}
                      >
                        {item.revisaoStatus === 'aprovada' ? (
                          <CheckCircle2 size={12} aria-hidden="true" />
                        ) : item.revisaoStatus === 'reprovada' ? (
                          <XCircle size={12} aria-hidden="true" />
                        ) : item.revisaoStatus === 'revertida' ? (
                          <RotateCcw size={12} aria-hidden="true" />
                        ) : (
                          <Clock size={12} aria-hidden="true" />
                        )}
                        <span>{revMeta.label}</span>
                      </span>

                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '2.5px 8px',
                          borderRadius: 999,
                          fontSize: 10.5,
                          fontWeight: 800,
                          background: portMeta.bg,
                          color: portMeta.color,
                          border: `1px solid ${portMeta.border}`,
                        }}
                      >
                        <Cpu size={11} aria-hidden="true" />
                        <span>{portMeta.label}</span>
                      </span>

                      {viewMode === 'registros' && (
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 800,
                            padding: '2px 7px',
                            borderRadius: 6,
                            background: item.isRegistroAtual ? '#f0fdfa' : '#f8fafc',
                            color: item.isRegistroAtual ? '#0f766e' : '#94a3b8',
                            border: `1px solid ${item.isRegistroAtual ? '#99f6e4' : '#e2e8f0'}`,
                          }}
                        >
                          {item.isRegistroAtual ? 'FOTO VIGENTE' : 'HISTÓRICO'}
                        </span>
                      )}

                      {item.trocasDoAlunoCount > 1 && (
                        <span
                          title={`Este aluno teve ${item.trocasDoAlunoCount} trocas de foto registradas`}
                          style={{
                            fontSize: 10,
                            fontWeight: 800,
                            padding: '2px 7px',
                            borderRadius: 6,
                            background: '#f5f3ff',
                            color: '#6d28d9',
                            border: '1px solid #ddd6fe',
                          }}
                        >
                          {item.trocasDoAlunoCount} trocas
                        </span>
                      )}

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
                          Secretaria / Equipe
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        flexWrap: 'wrap',
                        marginTop: 6,
                        fontSize: 12,
                        color: '#475569',
                        fontWeight: 500,
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Camera size={13} color="#7c3aed" aria-hidden="true" />
                        <span>
                          Trocada por{' '}
                          <strong style={{ color: '#0f172a' }} title={item.responsavelNome}>
                            {formatResponsavelAbreviado(item.responsavelNome)}
                          </strong>{' '}
                          ({item.responsavelParentesco})
                        </span>
                      </span>

                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Clock size={13} color="#64748b" aria-hidden="true" />
                        <span>{item.dataHoraFormatada}</span>
                      </span>

                      {item.responsavelEmail && (
                        <span style={{ fontSize: 11.5, color: '#64748b' }}>
                          {item.responsavelEmail}
                        </span>
                      )}
                    </div>

                    {item.revisaoMotivo && (
                      <div
                        style={{
                          marginTop: 6,
                          fontSize: 11.5,
                          color: item.revisaoStatus === 'reprovada' ? '#9f1239' : '#475569',
                          background: item.revisaoStatus === 'reprovada' ? '#fff1f2' : '#f8fafc',
                          border: `1px solid ${item.revisaoStatus === 'reprovada' ? '#fecdd3' : '#e2e8f0'}`,
                          borderRadius: 8,
                          padding: '4px 9px',
                          display: 'inline-block',
                        }}
                      >
                        <strong>Obs.:</strong> {item.revisaoMotivo}
                        {item.revisaoPor ? ` — ${item.revisaoPor}` : ''}
                      </div>
                    )}
                  </div>
                </div>

                {/* Ações do Card */}
                <div
                  className="ad-aut-card-actions"
                  style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}
                >
                  {item.revisaoStatus === 'pendente_revisao' && (
                    <button
                      type="button"
                      onClick={() => handleAprovar(item)}
                      disabled={actionBusy === `aprovar:${item.id}`}
                      title="Aprovar e marcar foto como conferida"
                      className="ad-aut-focusable"
                      style={{
                        minBlockSize: 'var(--ad-aut-target)',
                        padding: '0 12px',
                        borderRadius: 10,
                        border: '1px solid #a7f3d0',
                        background: '#ecfdf5',
                        color: '#047857',
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: actionBusy === `aprovar:${item.id}` ? 'wait' : 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      {actionBusy === `aprovar:${item.id}` ? (
                        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 size={14} aria-hidden="true" />
                      )}
                      <span>Conferida</span>
                    </button>
                  )}

                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Contatar ${item.responsavelNome} via WhatsApp`}
                      aria-label={`Contatar ${item.responsavelNome} via WhatsApp`}
                      className="ad-aut-focusable"
                      style={{
                        minBlockSize: 'var(--ad-aut-target)',
                        padding: '0 10px',
                        borderRadius: 10,
                        border: '1px solid #bbf7d0',
                        background: '#f0fdf4',
                        color: '#15803d',
                        fontSize: 12,
                        fontWeight: 800,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <MessageCircle size={14} aria-hidden="true" />
                      <span>WhatsApp</span>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => openInspectDialog(item)}
                    className="ad-aut-focusable"
                    style={{
                      minBlockSize: 'var(--ad-aut-target)',
                      padding: '0 13px',
                      borderRadius: 10,
                      border: '1px solid #ddd6fe',
                      background: '#f5f3ff',
                      color: '#5b21b6',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Eye size={14} aria-hidden="true" />
                    <span>Comparar / Ações</span>
                  </button>
                </div>
              </div>
            )
          })}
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
            Página <strong>{safePage}</strong> de <strong>{totalPages}</strong> (
            {filteredList.length} registros)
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

      {/* Dialog Nativo de Comparação Antes/Depois, Auditoria e Moderação */}
      <dialog
        ref={dialogRef}
        className="ad-aut-dialog"
        style={{ width: 'min(740px, calc(100vw - 20px))' }}
        aria-labelledby={dialogTitleId}
        {...({ closedby: 'any' } as any)}
      >
        {selectedItem && (() => {
          const revMeta = getRevisaoMeta(selectedItem.revisaoStatus)
          const portMeta = getPortariaMeta(
            selectedItem.portaria.estado,
            selectedItem.portaria.sincronizados,
            selectedItem.portaria.totalDispositivos
          )
          const novaFotoSrc = selectedItem.fotoNova || selectedItem.alunoFotoAtual
          const canUseCortina = Boolean(selectedItem.fotoAnterior && novaFotoSrc)
          const waModalUrl = buildFotoWhatsAppUrl(
            selectedItem.responsavelTelefone,
            selectedItem.responsavelNome,
            selectedItem.alunoNome,
            rejectMotivo.trim() || selectedItem.revisaoMotivo || undefined
          )

          return (
            <>
              {/* Header do Modal */}
              <div
                style={{
                  padding: '18px 22px',
                  borderBottom: '1px solid #f1f5f9',
                  background: 'linear-gradient(135deg, #f5f3ff 0%, #eef2ff 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 12,
                      background: 'linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%)',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Camera size={20} aria-hidden="true" />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <h1
                      id={dialogTitleId}
                      style={{ margin: 0, fontSize: 16.5, fontWeight: 900, color: '#0f172a' }}
                    >
                      Inspeção da Troca de Foto
                    </h1>
                    <p style={{ margin: '2px 0 0 0', fontSize: 12, color: '#64748b', fontWeight: 600 }}>
                      {selectedItem.alunoNome} • #{selectedItem.alunoMatricula} • {selectedItem.alunoTurma}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeInspectDialog}
                  aria-label="Fechar inspeção de foto"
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

              {/* Corpo Scrollável */}
              <div style={{ padding: '18px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Barra de Controles de Comparação */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      aria-pressed={compareMode === 'lado_a_lado'}
                      onClick={() => setCompareMode('lado_a_lado')}
                      className="ad-aut-focusable"
                      style={{
                        minBlockSize: 34,
                        padding: '0 11px',
                        borderRadius: 9,
                        border: '1px solid',
                        borderColor: compareMode === 'lado_a_lado' ? '#7c3aed' : '#cbd5e1',
                        background: compareMode === 'lado_a_lado' ? '#f5f3ff' : '#ffffff',
                        color: compareMode === 'lado_a_lado' ? '#6d28d9' : '#475569',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <Columns2 size={14} aria-hidden="true" />
                      <span>Lado a Lado</span>
                    </button>

                    {canUseCortina && (
                      <button
                        type="button"
                        aria-pressed={compareMode === 'cortina'}
                        onClick={() => setCompareMode('cortina')}
                        className="ad-aut-focusable"
                        style={{
                          minBlockSize: 34,
                          padding: '0 11px',
                          borderRadius: 9,
                          border: '1px solid',
                          borderColor: compareMode === 'cortina' ? '#7c3aed' : '#cbd5e1',
                          background: compareMode === 'cortina' ? '#f5f3ff' : '#ffffff',
                          color: compareMode === 'cortina' ? '#6d28d9' : '#475569',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                        }}
                      >
                        <Sliders size={14} aria-hidden="true" />
                        <span>Cortina Comparativa</span>
                      </button>
                    )}
                  </div>

                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      color: '#334155',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={showFaceGuide}
                      onChange={(e) => setShowFaceGuide(e.target.checked)}
                      style={{ width: 15, height: 15, accentColor: '#7c3aed' }}
                    />
                    <ScanFace size={14} color="#7c3aed" aria-hidden="true" />
                    <span>Guia de enquadramento da catraca</span>
                  </label>
                </div>

                {/* Palco Visual: Lado a Lado vs Cortina */}
                {compareMode === 'cortina' && canUseCortina ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
                    <div className="ad-foto-cortina-stage">
                      {/* Foto Nova ao fundo (direita) */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={novaFotoSrc!}
                        alt={`Nova foto de ${selectedItem.alunoNome}`}
                        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      {/* Foto Anterior recortada à esquerda pelo sliderPercent */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={selectedItem.fotoAnterior!}
                        alt={`Foto anterior de ${selectedItem.alunoNome}`}
                        style={{
                          position: 'absolute',
                          inset: 0,
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          clipPath: `inset(0 ${100 - sliderPercent}% 0 0)`,
                        }}
                      />
                      {/* Linha divisória */}
                      <div
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          top: 0,
                          bottom: 0,
                          left: `${sliderPercent}%`,
                          width: 2.5,
                          background: '#ffffff',
                          boxShadow: '0 0 10px rgba(15, 23, 42, 0.5)',
                          transform: 'translateX(-50%)',
                          pointerEvents: 'none',
                        }}
                      />
                      {showFaceGuide && (
                        <div
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            inset: 14,
                            borderRadius: '50%',
                            border: '1.5px dashed rgba(255,255,255,0.85)',
                            pointerEvents: 'none',
                          }}
                        />
                      )}
                      <span
                        style={{
                          position: 'absolute',
                          top: 10,
                          left: 10,
                          padding: '3px 8px',
                          borderRadius: 7,
                          background: 'rgba(15, 23, 42, 0.72)',
                          color: '#ffffff',
                          fontSize: 10.5,
                          fontWeight: 800,
                        }}
                      >
                        ANTES
                      </span>
                      <span
                        style={{
                          position: 'absolute',
                          top: 10,
                          right: 10,
                          padding: '3px 8px',
                          borderRadius: 7,
                          background: 'rgba(124, 58, 237, 0.9)',
                          color: '#ffffff',
                          fontSize: 10.5,
                          fontWeight: 800,
                        }}
                      >
                        DEPOIS
                      </span>
                    </div>

                    <div style={{ width: 'min(310px, 100%)', display: 'flex', alignItems: 'center', gap: 10 }}>
                      <label htmlFor={sliderInputId} style={{ fontSize: 11, fontWeight: 800, color: '#64748b' }}>
                        Antes
                      </label>
                      <input
                        id={sliderInputId}
                        type="range"
                        min={0}
                        max={100}
                        value={sliderPercent}
                        onChange={(e) => setSliderPercent(Number(e.target.value))}
                        aria-label="Comparar foto anterior e nova foto"
                        style={{ flex: 1, accentColor: '#7c3aed', cursor: 'pointer' }}
                      />
                      <span style={{ fontSize: 11, fontWeight: 800, color: '#6d28d9' }}>Depois</span>
                    </div>
                  </div>
                ) : (
                  <div className="ad-foto-compare-grid">
                    {/* Card Foto Anterior */}
                    <div
                      style={{
                        borderRadius: 18,
                        border: '1px solid #e2e8f0',
                        background: '#f8fafc',
                        padding: 12,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: '#64748b' }}>
                          Foto Anterior
                        </span>
                        {selectedItem.fotoAnterior && (
                          <button
                            type="button"
                            onClick={() =>
                              handleDownloadPhoto(selectedItem.fotoAnterior, selectedItem.alunoNome, 'anterior')
                            }
                            aria-label="Baixar foto anterior"
                            className="ad-aut-focusable"
                            style={{
                              border: '1px solid #cbd5e1',
                              background: '#ffffff',
                              color: '#475569',
                              borderRadius: 8,
                              padding: '3px 8px',
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <Download size={12} aria-hidden="true" /> Baixar
                          </button>
                        )}
                      </div>

                      <div
                        style={{
                          position: 'relative',
                          width: '100%',
                          maxWidth: 230,
                          aspectRatio: '1 / 1',
                          borderRadius: 20,
                          overflow: 'hidden',
                          background: '#f1f5f9',
                          border: selectedItem.fotoAnterior ? '1.5px solid #cbd5e1' : '1.5px dashed #cbd5e1',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#64748b',
                          fontSize: 12.5,
                          fontWeight: 700,
                          textAlign: 'center',
                          padding: selectedItem.fotoAnterior ? 0 : 16,
                        }}
                      >
                        {selectedItem.fotoAnterior ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={selectedItem.fotoAnterior}
                            alt={`Foto anterior de ${selectedItem.alunoNome}`}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <span>Sem foto anterior registrada no histórico</span>
                        )}
                      </div>
                    </div>

                    {/* Card Nova Foto */}
                    <div
                      style={{
                        borderRadius: 18,
                        border: '1.5px solid #c4b5fd',
                        background: 'linear-gradient(135deg, #faf5ff 0%, #f5f3ff 100%)',
                        padding: 12,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: '#6d28d9' }}>
                          Nova Foto Enviada
                        </span>
                        {novaFotoSrc && (
                          <button
                            type="button"
                            onClick={() => handleDownloadPhoto(novaFotoSrc, selectedItem.alunoNome, 'nova')}
                            aria-label="Baixar nova foto"
                            className="ad-aut-focusable"
                            style={{
                              border: '1px solid #ddd6fe',
                              background: '#ffffff',
                              color: '#5b21b6',
                              borderRadius: 8,
                              padding: '3px 8px',
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <Download size={12} aria-hidden="true" /> Baixar
                          </button>
                        )}
                      </div>

                      <div
                        style={{
                          position: 'relative',
                          width: '100%',
                          maxWidth: 230,
                          aspectRatio: '1 / 1',
                          borderRadius: 20,
                          overflow: 'hidden',
                          background: '#ede9fe',
                          border: '2px solid #7c3aed',
                          boxShadow: '0 10px 24px -8px rgba(124, 58, 237, 0.3)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#5b21b6',
                          fontSize: 32,
                          fontWeight: 900,
                        }}
                      >
                        {novaFotoSrc ? (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={novaFotoSrc}
                              alt={`Nova foto de ${selectedItem.alunoNome}`}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                            {showFaceGuide && (
                              <div
                                aria-hidden="true"
                                style={{
                                  position: 'absolute',
                                  inset: 10,
                                  borderRadius: '50%',
                                  border: '1.5px dashed rgba(255,255,255,0.88)',
                                  boxShadow: '0 0 0 999px rgba(15, 23, 42, 0.14)',
                                  pointerEvents: 'none',
                                }}
                              />
                            )}
                          </>
                        ) : (
                          getInitials(selectedItem.alunoNome)
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Protocolo & Cópia */}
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
                      {selectedItem.protocolo}
                    </code>
                  </div>

                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => handleCopyProtocolo(selectedItem.protocolo)}
                      aria-label={`Copiar protocolo ${selectedItem.protocolo}`}
                      className="ad-aut-copy-btn ad-aut-focusable"
                      data-copied={copyState === 'copied' ? '' : undefined}
                      data-failed={copyState === 'failed' ? '' : undefined}
                    >
                      {copyState === 'copied' ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                      <span>{copyState === 'copied' ? 'Copiado' : 'Copiar'}</span>
                    </button>
                    <span
                      className={`ad-aut-copy-tip ${copyStatusMsg ? 'visible' : ''} ${
                        copyState === 'failed' ? 'failed' : ''
                      }`}
                      role="status"
                    >
                      {copyStatusMsg}
                    </span>
                  </div>
                </div>

                {/* Metadados da Troca */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                  <div style={{ padding: '10px 12px', borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: '#64748b' }}>
                      Data e Hora (MS)
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginTop: 3 }}>
                      {selectedItem.dataHoraFormatada}
                    </div>
                  </div>

                  <div style={{ padding: '10px 12px', borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: '#64748b' }}>
                      Responsável pela Troca
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginTop: 3 }}>
                      {selectedItem.responsavelNome} ({selectedItem.responsavelParentesco})
                    </div>
                    {(selectedItem.responsavelEmail || selectedItem.responsavelCpfMascarado) && (
                      <div style={{ fontSize: 11, color: '#64748b', marginTop: 2, overflowWrap: 'anywhere' }}>
                        {[selectedItem.responsavelEmail, selectedItem.responsavelCpfMascarado]
                          .filter(Boolean)
                          .join(' • ')}
                      </div>
                    )}
                  </div>

                  <div style={{ padding: '10px 12px', borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: '#64748b' }}>
                      Status da Conferência
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: revMeta.color, marginTop: 3 }}>
                      {revMeta.label}
                    </div>
                    {selectedItem.revisaoPor && (
                      <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                        Por {selectedItem.revisaoPor}
                        {selectedItem.revisaoEmFormatada ? ` • ${selectedItem.revisaoEmFormatada}` : ''}
                      </div>
                    )}
                  </div>

                  <div style={{ padding: '10px 12px', borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: '#64748b' }}>
                      Portaria / Origem
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: portMeta.color, marginTop: 3 }}>
                      {portMeta.label}
                    </div>
                    <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                      {selectedItem.origem === 'agenda_digital' ? 'Agenda Digital' : 'Secretaria / Equipe'}
                      {selectedItem.ip ? ` • IP ${selectedItem.ip}` : ''}
                    </div>
                  </div>
                </div>

                {/* Detalhamento das Catracas */}
                <div
                  style={{
                    borderRadius: 14,
                    border: '1px solid #e2e8f0',
                    background: '#ffffff',
                    padding: '12px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <Cpu size={15} color="#0284c7" aria-hidden="true" />
                      <span style={{ fontSize: 12.5, fontWeight: 800, color: '#0f172a' }}>
                        Sincronização Facial nas Catracas
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSincronizarPortaria(selectedItem)}
                      disabled={actionBusy === `sync:${selectedItem.id}`}
                      className="ad-aut-focusable"
                      style={{
                        minBlockSize: 32,
                        padding: '0 11px',
                        borderRadius: 9,
                        border: '1px solid #bae6fd',
                        background: '#f0f9ff',
                        color: '#0369a1',
                        fontSize: 11.5,
                        fontWeight: 800,
                        cursor: actionBusy === `sync:${selectedItem.id}` ? 'wait' : 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <RefreshCw
                        size={12}
                        className={actionBusy === `sync:${selectedItem.id}` ? 'animate-spin' : ''}
                        aria-hidden="true"
                      />
                      <span>Reenviar para Catracas</span>
                    </button>
                  </div>

                  {selectedItem.portaria.dispositivos.length === 0 ? (
                    <div style={{ fontSize: 12, color: '#64748b' }}>
                      Nenhuma catraca iDFace cadastrada no momento.
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
                      {selectedItem.portaria.dispositivos.map((dev) => {
                        const ok = dev.syncStatus === 'sincronizado' && dev.fotoEnviada
                        const err = dev.syncStatus === 'erro'
                        return (
                          <div
                            key={dev.dispositivoId}
                            style={{
                              padding: '8px 10px',
                              borderRadius: 10,
                              border: `1px solid ${ok ? '#a7f3d0' : err ? '#fecaca' : '#e2e8f0'}`,
                              background: ok ? '#f0fdf4' : err ? '#fef2f2' : '#f8fafc',
                              fontSize: 11.5,
                            }}
                          >
                            <div style={{ fontWeight: 800, color: '#0f172a', display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                              <span>{dev.nome}</span>
                              <span style={{ color: ok ? '#047857' : err ? '#b91c1c' : '#1d4ed8' }}>
                                {ok ? 'Foto OK' : err ? 'Erro' : dev.syncStatus === 'pendente' ? 'Na fila' : 'Aguardando'}
                              </span>
                            </div>
                            <div style={{ color: '#64748b', fontSize: 10.5, marginTop: 2 }}>
                              {dev.ultimaSyncFormatada ? `Última sync: ${dev.ultimaSyncFormatada}` : dev.ip || 'Sem histórico'}
                            </div>
                            {dev.erroDetalhe && !ok && (
                              <div style={{ color: '#92400e', fontSize: 10.5, marginTop: 3, overflowWrap: 'anywhere' }}>
                                {dev.erroDetalhe}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Painel de Moderação (Solicitar Nova Foto / Reverter) */}
                {showRejectBox && (
                  <div
                    style={{
                      borderRadius: 14,
                      border: '1.5px solid #fecdd3',
                      background: '#fff1f2',
                      padding: 14,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#9f1239', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <AlertTriangle size={15} aria-hidden="true" />
                      <span>Solicitar Nova Foto ao Responsável</span>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {MOTIVOS_SOLICITAR_NOVA_FOTO.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setRejectMotivo(preset)}
                          style={{
                            padding: '5px 10px',
                            borderRadius: 8,
                            border: '1px solid #fda4af',
                            background: rejectMotivo === preset ? '#be123c' : '#ffffff',
                            color: rejectMotivo === preset ? '#ffffff' : '#9f1239',
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>

                    <div>
                      <label htmlFor={rejectReasonId} style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#881337', marginBottom: 4 }}>
                        Motivo / Orientação para o responsável:
                      </label>
                      <textarea
                        id={rejectReasonId}
                        rows={2}
                        value={rejectMotivo}
                        onChange={(e) => setRejectMotivo(e.target.value)}
                        placeholder="Ex.: Foto está muito escura ou com o rosto cortado. Por favor, envie uma foto frontal bem iluminada."
                        style={{
                          width: '100%',
                          boxSizing: 'border-box',
                          borderRadius: 10,
                          border: '1px solid #fda4af',
                          padding: '8px 10px',
                          fontSize: 12.5,
                          fontFamily: 'inherit',
                        }}
                      />
                    </div>

                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 700, color: '#881337', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={notifyPushOnReject}
                        onChange={(e) => setNotifyPushOnReject(e.target.checked)}
                        style={{ width: 15, height: 15, accentColor: '#be123c' }}
                      />
                      <span>Enviar notificação Push na Agenda Digital do responsável</span>
                    </label>

                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => setShowRejectBox(false)}
                        style={{
                          minBlockSize: 36,
                          padding: '0 12px',
                          borderRadius: 9,
                          border: '1px solid #fda4af',
                          background: '#ffffff',
                          color: '#881337',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReprovar(selectedItem)}
                        disabled={actionBusy === `reprovar:${selectedItem.id}`}
                        style={{
                          minBlockSize: 36,
                          padding: '0 14px',
                          borderRadius: 9,
                          border: 'none',
                          background: '#be123c',
                          color: '#ffffff',
                          fontSize: 12,
                          fontWeight: 800,
                          cursor: actionBusy === `reprovar:${selectedItem.id}` ? 'wait' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <Send size={13} aria-hidden="true" />
                        <span>Confirmar Solicitação</span>
                      </button>
                    </div>
                  </div>
                )}

                {confirmRevertOpen && selectedItem.fotoAnterior && (
                  <div
                    style={{
                      borderRadius: 14,
                      border: '1.5px solid #ddd6fe',
                      background: '#f5f3ff',
                      padding: 14,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#5b21b6' }}>
                      Deseja restaurar a foto anterior de {selectedItem.alunoNome}?
                    </div>
                    <p style={{ margin: 0, fontSize: 12, color: '#4c1d95', lineHeight: 1.45 }}>
                      A foto anterior voltará a ser a foto oficial do cadastro do aluno e será reenviada automaticamente para as catracas da portaria.
                    </p>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        onClick={() => handleReverterFoto(selectedItem)}
                        disabled={actionBusy === `reverter:${selectedItem.id}`}
                        style={{
                          minBlockSize: 36,
                          padding: '0 14px',
                          borderRadius: 9,
                          border: 'none',
                          background: '#6d28d9',
                          color: '#ffffff',
                          fontSize: 12,
                          fontWeight: 800,
                          cursor: actionBusy === `reverter:${selectedItem.id}` ? 'wait' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                        }}
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                        <span>Sim, Restaurar Anterior</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRevertOpen(false)}
                        style={{
                          minBlockSize: 36,
                          padding: '0 12px',
                          borderRadius: 9,
                          border: '1px solid #c4b5fd',
                          background: '#ffffff',
                          color: '#5b21b6',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Rodapé com Ações de Moderação */}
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
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Link
                    href={`/agenda-digital/admin/pessoas/${encodeURIComponent(selectedItem.alunoId)}`}
                    className="ad-aut-focusable"
                    style={{
                      minBlockSize: 38,
                      padding: '0 12px',
                      borderRadius: 10,
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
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
                    <span>Perfil</span>
                  </Link>

                  {waModalUrl && (
                    <a
                      href={waModalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ad-aut-focusable"
                      style={{
                        minBlockSize: 38,
                        padding: '0 12px',
                        borderRadius: 10,
                        border: '1px solid #bbf7d0',
                        background: '#f0fdf4',
                        color: '#15803d',
                        fontSize: 12,
                        fontWeight: 800,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <MessageCircle size={13} aria-hidden="true" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {selectedItem.fotoAnterior && selectedItem.isRegistroAtual && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowRejectBox(false)
                        setConfirmRevertOpen((v) => !v)
                      }}
                      className="ad-aut-focusable"
                      style={{
                        minBlockSize: 38,
                        padding: '0 12px',
                        borderRadius: 10,
                        border: '1px solid #ddd6fe',
                        background: '#ffffff',
                        color: '#6d28d9',
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      <span>Restaurar Anterior</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmRevertOpen(false)
                      setShowRejectBox((v) => !v)
                    }}
                    className="ad-aut-focusable"
                    style={{
                      minBlockSize: 38,
                      padding: '0 12px',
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
                    <XCircle size={14} aria-hidden="true" />
                    <span>Solicitar Nova Foto</span>
                  </button>

                  {selectedItem.revisaoStatus !== 'aprovada' && (
                    <button
                      type="button"
                      onClick={() => handleAprovar(selectedItem)}
                      disabled={actionBusy === `aprovar:${selectedItem.id}`}
                      className="ad-aut-focusable"
                      style={{
                        minBlockSize: 38,
                        padding: '0 14px',
                        borderRadius: 10,
                        border: 'none',
                        background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
                        color: '#ffffff',
                        fontSize: 12.5,
                        fontWeight: 800,
                        cursor: actionBusy === `aprovar:${selectedItem.id}` ? 'wait' : 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <ShieldCheck size={14} aria-hidden="true" />
                      <span>Marcar Conferida</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={closeInspectDialog}
                    className="ad-aut-focusable"
                    style={{
                      minBlockSize: 38,
                      padding: '0 13px',
                      borderRadius: 10,
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#475569',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Fechar
                  </button>
                </div>
              </div>
            </>
          )
        })()}
      </dialog>
    </div>
  )
}

'use client'
import { useAgendaDigital } from '@/lib/agendaDigitalContext'
import { useApiQuery } from '@/hooks/useApi'
import React, { useMemo, useState, useEffect } from 'react'
import { useParams } from 'next/navigation'
import {
  AlertTriangle,
  AlertCircle,
  Check,
  Loader2,
  Filter,
  FileText,
  ShieldCheck,
  Sparkles,
  GraduationCap,
  User,
  Clock,
  Calendar,
  Paperclip,
  CheckCircle2,
  X,
} from 'lucide-react'
import { useApp } from '@/lib/context'
import { useSelectedStudent } from '@/lib/selectedStudentContext'
import { useQueryClient } from '@tanstack/react-query'
import { useAgendaRealtime } from '@/hooks/useAgendaRealtime'
import { apiFetch } from '@/lib/api/apiClient'
import { OcorrenciaAnexoCard } from '@/components/ocorrencias/OcorrenciaAnexoCard'
import { OcorrenciaAssinaturaModal } from '@/components/ocorrencias/OcorrenciaAssinaturaModal'
import { OcorrenciaAssinaturaComprovante } from '@/components/ocorrencias/OcorrenciaAssinaturaComprovante'
import { getOcorrenciaAnexo, normalizeOcorrenciaRecord } from '@/lib/utils/ocorrenciaAnexo'

import { EmptyStateCard } from '../../components/EmptyStateCard'

const OCORRENCIA_TIME_FORMATTER = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
const OCORRENCIA_DATE_FORMATTER = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' })
const OCORRENCIA_DATETIME_DATE_FORMATTER = new Intl.DateTimeFormat('pt-BR')

function normalizeIdCompare(val: any): string {
  return String(val || '').replace(/^(?:a_|_ALU)/i, '').trim().replace(/^0+/, '')
}

function doesAlunoIdMatch(oc: any, candidates: string[]): boolean {
  const ocIds = [oc?.aluno_id, oc?.alunoId, oc?.dados?.aluno_id, oc?.dados?.alunoId]
    .map(v => String(v || '').replace(/^(?:a_|_ALU)/i, '').trim())
    .filter(Boolean)
  const ocNormalized = ocIds.map(v => v.replace(/^0+/, '')).filter(Boolean)

  for (const cand of candidates) {
    const raw = String(cand || '').replace(/^(?:a_|_ALU)/i, '').trim()
    const norm = raw.replace(/^0+/, '')
    if (!raw) continue
    if (ocIds.includes(raw) || (norm && ocNormalized.includes(norm))) {
      return true
    }
  }
  return false
}

function formatDateSeparatorCached(dateStr: string, todayKey: string): string {
  const cleanDate = String(dateStr || '').trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    const parsed = new Date(dateStr)
    if (isNaN(parsed.getTime())) return String(dateStr || '')
    const parts = OCORRENCIA_DATE_FORMATTER.format(parsed).split(' de ')
    const monthShort = (parts[1] || '').replace('.', '').substring(0, 3)
    return `${parts[0]} de ${monthShort}.`
  }
  const d = new Date(`${cleanDate}T12:00:00`)
  if (isNaN(d.getTime())) return cleanDate
  const parts = OCORRENCIA_DATE_FORMATTER.format(d).split(' de ')
  const monthShort = (parts[1] || '').replace('.', '').substring(0, 3)
  const formatted = `${parts[0]} de ${monthShort}.`
  return cleanDate === todayKey ? `Hoje, ${formatted}` : formatted
}

function formatCienciaDateTime(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return String(iso)
  return `${OCORRENCIA_DATETIME_DATE_FORMATTER.format(d)} às ${OCORRENCIA_TIME_FORMATTER.format(d)}`
}

export default function ADOcorrenciasPage() {
  const { adConfig } = useAgendaDigital()
  const isOcorrenciasRestricted = adConfig?.permissoes?.visualizarOcorrencias === false

  const { currentUser } = useApp()
  const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
  const espelharRespId = searchParams?.get('espelhar_responsavel')
  const espelharAluno = searchParams?.get('espelhar_aluno') === 'true'
  const queryItemId = searchParams?.get('id') || searchParams?.get('ocorrencia_id') || searchParams?.get('item_id')
  const isMirroring = !!(espelharRespId || espelharAluno)
  const isAlunoLogado = Boolean(
    espelharAluno ||
      currentUser?.cargo === 'Aluno' ||
      currentUser?.perfil === 'Aluno' ||
      (currentUser as any)?.userType === 'aluno' ||
      ((currentUser as any)?.aluno_id && currentUser?.cargo !== 'Responsável' && !(currentUser as any)?.responsavel_id)
  )
  const [signingIds, setSigningIds] = useState<Record<string, boolean>>({})
  const [signingModalOc, setSigningModalOc] = useState<any | null>(null)
  const [signingModalError, setSigningModalError] = useState<string | null>(null)
  const [selectedYear, setSelectedYear] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<'todas' | 'pendentes' | 'confirmadas'>('todas')
  const [onlyWithAnexo, setOnlyWithAnexo] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({})
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const hasAutoOpenedRef = React.useRef(false)

  const { aluno } = useSelectedStudent()
  const paramsHook = useParams<{ slug: string }>()
  const routeSlug = paramsHook?.slug || ''
  const targetAlunoId = aluno?.id || routeSlug || ''

  const endpoint = targetAlunoId ? `/api/ocorrencias?aluno_id=${targetAlunoId}` : ''
  const { data: rawOcorrencias, refetch, isLoading } = useApiQuery<any[]>(
    ['ocorrencias', targetAlunoId],
    endpoint,
    undefined,
    { enabled: !!endpoint && !isOcorrenciasRestricted }
  )

  const ocorrencias = useMemo(
    () => (Array.isArray(rawOcorrencias) ? rawOcorrencias.map(o => normalizeOcorrenciaRecord(o)) : []),
    [rawOcorrencias]
  )

  const queryClient = useQueryClient()

  const candidateAlunoIds = useMemo(
    () =>
      Array.from(
        new Set(
          [
            targetAlunoId,
            aluno?.id,
            aluno?.matricula,
            routeSlug,
          ]
            .map(v => String(v || '').trim())
            .filter(Boolean)
        )
      ),
    [targetAlunoId, aluno?.id, aluno?.matricula, routeSlug]
  )

  useAgendaRealtime({
    table: 'ocorrencias',
    toastConfig: {
      enabled: true,
      insertMessage: () => `Nova ocorrência registrada!`,
      updateMessage: () => `Ocorrência atualizada!`,
      icon: <AlertTriangle size={18} color="#ef4444" />,
    },
    onInsert: payload => {
      if (payload && payload.new) {
        const normalized = normalizeOcorrenciaRecord(payload.new)
        if (!doesAlunoIdMatch(normalized, candidateAlunoIds)) return
        queryClient.setQueryData(['ocorrencias', targetAlunoId], (old: any) => {
          if (!Array.isArray(old)) return [normalized]
          if (old.some((item: any) => String(item.id) === String(normalized.id))) {
            return old.map((item: any) => (String(item.id) === String(normalized.id) ? normalized : item))
          }
          return [normalized, ...old]
        })
      }
    },
    onUpdate: payload => {
      if (payload && payload.new) {
        const normalized = normalizeOcorrenciaRecord(payload.new)
        queryClient.setQueryData(['ocorrencias', targetAlunoId], (old: any) => {
          if (!Array.isArray(old)) return old
          const exists = old.some((item: any) => String(item.id) === String(normalized.id))
          if (!exists) {
            return doesAlunoIdMatch(normalized, candidateAlunoIds) ? [normalized, ...old] : old
          }
          return old.map((item: any) => (String(item.id) === String(normalized.id) ? normalized : item))
        })
      }
    },
    onDelete: payload => {
      if (payload && payload.old) {
        queryClient.setQueryData(['ocorrencias', targetAlunoId], (old: any) => {
          if (!Array.isArray(old)) return old
          return old.filter((item: any) => String(item.id) !== String(payload.old.id))
        })
      }
    },
  })

  const ocorrenciasDoAluno = useMemo(() => {
    return ocorrencias
      .filter(o => doesAlunoIdMatch(o, candidateAlunoIds))
      .sort((a, b) => {
        const dateCompare = String(b.data || '').localeCompare(String(a.data || ''))
        if (dateCompare !== 0) return dateCompare
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      })
  }, [ocorrencias, candidateAlunoIds])

  const anosDisponiveis = useMemo(() => {
    const currentYear = String(new Date().getFullYear())
    const years = ocorrenciasDoAluno.map(o => String(o.ano || (o.data ? String(o.data).substring(0, 4) : currentYear)))
    const uniqueYears = Array.from(new Set(years)).sort((a, b) => b.localeCompare(a))
    if (uniqueYears.length === 0) {
      uniqueYears.push(currentYear)
    }
    return uniqueYears
  }, [ocorrenciasDoAluno])

  useEffect(() => {
    if (anosDisponiveis.length > 0 && (!selectedYear || !anosDisponiveis.includes(selectedYear))) {
      setSelectedYear(anosDisponiveis[0])
    }
  }, [anosDisponiveis, selectedYear])

  // Auto-expand e scroll suave direto para a ocorrência da notificação push (?id=...)
  useEffect(() => {
    if (!queryItemId || hasAutoOpenedRef.current || ocorrenciasDoAluno.length === 0) return

    const rawTarget = String(queryItemId).trim()
    const target = ocorrenciasDoAluno.find(o => String(o.id) === rawTarget)

    if (target) {
      hasAutoOpenedRef.current = true
      const targetAno = target.ano || (target.data ? String(target.data).substring(0, 4) : '')
      if (targetAno && targetAno !== selectedYear) {
        setSelectedYear(targetAno)
      }
      setStatusFilter('todas')
      setOnlyWithAnexo(false)
      setExpandedIds(prev => ({ ...prev, [target.id]: true }))
      setCollapsedIds(prev => ({ ...prev, [target.id]: false }))
      setHighlightedId(String(target.id))

      let retryTimer: ReturnType<typeof setTimeout> | null = null
      const tryScroll = (attempts = 0) => {
        const el = document.getElementById(`ocorrencia-${target.id}`)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        } else if (attempts < 6) {
          retryTimer = setTimeout(() => tryScroll(attempts + 1), 150)
        }
      }

      const initTimer = setTimeout(() => tryScroll(0), 150)

      const timer = setTimeout(() => {
        setHighlightedId(null)
      }, 6000)
      return () => {
        clearTimeout(initTimer)
        if (retryTimer) clearTimeout(retryTimer)
        clearTimeout(timer)
      }
    }
  }, [queryItemId, ocorrenciasDoAluno, selectedYear])

  const hasAnyAnexo = useMemo(
    () => ocorrenciasDoAluno.some(o => Boolean(getOcorrenciaAnexo(o))),
    [ocorrenciasDoAluno]
  )

  const ocorrenciasFiltradas = useMemo(() => {
    if (!selectedYear) return []
    const fallbackYear = String(new Date().getFullYear())
    return ocorrenciasDoAluno.filter(o => {
      const ano = String(o.ano || (o.data ? String(o.data).substring(0, 4) : fallbackYear))
      if (ano !== selectedYear) return false
      const isConf = Boolean(o.ciencia_responsavel || o.dados?.ciencia_responsavel)
      if (statusFilter === 'pendentes' && isConf) return false
      if (statusFilter === 'confirmadas' && !isConf) return false
      if (onlyWithAnexo && !getOcorrenciaAnexo(o)) return false
      return true
    })
  }, [ocorrenciasDoAluno, selectedYear, statusFilter, onlyWithAnexo])

  const activeFiltersCount =
    (statusFilter !== 'todas' ? 1 : 0) +
    (onlyWithAnexo ? 1 : 0) +
    (anosDisponiveis.length > 1 && selectedYear && selectedYear !== anosDisponiveis[0] ? 1 : 0)

  // Agrupamento O(N) com pré-computação dos campos de exibição fora do JSX
  const groupedOcorrencias = useMemo(() => {
    const now = new Date()
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const map = new Map<string, any[]>()
    for (const o of ocorrenciasFiltradas) {
      const rawDate = o.data || (o.created_at ? new Date(o.created_at).toISOString().split('T')[0] : todayKey)
      const oDate = String(rawDate).slice(0, 10)
      const lines = String(o.descricao || '').split('\n')
      let lancado = ''
      let confirmado = ''
      const descLines: string[] = []
      for (const line of lines) {
        if (line.startsWith('[Lançado por:')) {
          lancado = line.replace('[Lançado por: ', '').replace(']', '')
        } else if (line.startsWith('[Confirmado por:')) {
          confirmado = line.replace('[Confirmado por:', '').replace(/\]$/, '').trim()
        } else if (!line.startsWith('[Editado por:')) {
          descLines.push(line)
        }
      }
      const cleanedDesc = descLines.join('\n').trim()
      const textStr = cleanedDesc || o.descricao || ''
      const timeParsed = o.created_at ? new Date(o.created_at) : null
      const timeStr = timeParsed && !isNaN(timeParsed.getTime()) ? OCORRENCIA_TIME_FORMATTER.format(timeParsed) : ''
      const dataStr = formatDateSeparatorCached(oDate || o.created_at, todayKey)
      const turmaStr = o.turmaNome || o.dados?.turmaNome || o.dados?.turma || o.turma || aluno?.turma || 'Turma não informada'
      const autorStr = lancado ? lancado.split(' em ')[0] : o.responsavel || 'Coordenação'
      const anexoInfo = getOcorrenciaAnexo(o)
      const cienciaResumo = confirmado || (
        o.responsavel_ciencia
          ? `${o.responsavel_ciencia}${o.data_ciencia ? ` em ${formatCienciaDateTime(o.data_ciencia)}` : ''}`
          : o.data_ciencia
            ? `Registrada em ${formatCienciaDateTime(o.data_ciencia)}`
            : ''
      )

      const enriched = {
        ...o,
        _textStr: textStr,
        _timeStr: timeStr,
        _dataStr: dataStr,
        _turmaStr: turmaStr,
        _autorStr: autorStr,
        _anexoInfo: anexoInfo,
        _cienciaResumo: cienciaResumo,
      }
      const list = map.get(oDate)
      if (list) list.push(enriched)
      else map.set(oDate, [enriched])
    }
    return Array.from(map.entries()).map(([date, items]) => ({ date, items }))
  }, [ocorrenciasFiltradas, aluno?.turma])

  useEffect(() => {
    if (!aluno?.id || ocorrenciasFiltradas.length === 0) return

    const currentReaderId = currentUser?.id
    if (!currentReaderId) return

    if (isMirroring) return // Do not mark as read in mirror mode

    const unreadIds = ocorrenciasFiltradas
      .filter(o => {
        const leituras = (o as any).dados?.leituras || (o as any).leituras || {}
        return !leituras[currentReaderId]
      })
      .map(o => o.id)

    if (unreadIds.length > 0) {
      const unreadSet = new Set(unreadIds)
      queryClient.setQueryData(['ocorrencias', targetAlunoId], (old: any) => {
        if (!Array.isArray(old)) return old
        return old.map((item: any) => {
          if (!unreadSet.has(item.id)) return item
          const prevLeituras = item.leituras || item.dados?.leituras || {}
          return {
            ...item,
            leituras: { ...prevLeituras, [currentReaderId]: true },
            dados: item.dados ? { ...item.dados, leituras: { ...prevLeituras, [currentReaderId]: true } } : item.dados,
          }
        })
      })

      apiFetch('/api/agenda/notificacoes/marcar-lido', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo: 'ocorrencia', ids: unreadIds, alunoId: aluno.id }),
      })
        .then(res => {
          if (res.ok) window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'))
        })
        .catch(err => console.error(err))
    }
  }, [ocorrenciasFiltradas, aluno?.id, currentUser?.id, isMirroring, queryClient, targetAlunoId])

  const submitAssinatura = async (id: string, cpfCiencia?: string): Promise<boolean> => {
    if (isMirroring || isAlunoLogado) return false
    const oc = ocorrencias.find(o => o.id === id)
    if (!oc) return false

    setSigningIds(prev => ({ ...prev, [id]: true }))
    setSigningModalError(null)

    const nowIso = new Date().toISOString()
    const userLabel = currentUser?.nome || 'Responsável'

    const payload: Record<string, any> = {
      id: oc.id,
      ciencia_responsavel: true,
      data_ciencia: nowIso,
      responsavel_ciencia: userLabel,
    }
    if (cpfCiencia) {
      payload.cpf_ciencia = cpfCiencia
    }

    try {
      const response = await apiFetch('/api/ocorrencias', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (response.ok) {
        const updatedRaw = await response.json().catch(() => null)
        const updatedOc = updatedRaw ? normalizeOcorrenciaRecord(updatedRaw) : null
        if (updatedOc?.id) {
          queryClient.setQueryData(['ocorrencias', targetAlunoId], (old: any) => {
            if (!Array.isArray(old)) return old
            return old.map((item: any) =>
              String(item.id) === String(id) ? { ...item, ...updatedOc } : item
            )
          })
        }
        window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'))
        refetch()
        return true
      } else {
        const err = await response.json().catch(() => ({}))
        const msg = err.error || response.statusText || 'Erro desconhecido'
        if (cpfCiencia) {
          setSigningModalError(msg)
        } else {
          alert('Erro ao registrar ciência: ' + msg)
        }
        return false
      }
    } catch (error: any) {
      const msg = error?.message || 'Erro de conexão ao servidor'
      if (cpfCiencia) {
        setSigningModalError(msg)
      } else {
        alert('Erro de conexão ao servidor: ' + msg)
      }
      return false
    } finally {
      setSigningIds(prev => ({ ...prev, [id]: false }))
    }
  }

  const handleAssinar = async (id: string) => {
    if (isMirroring || isAlunoLogado) return
    const oc = ocorrencias.find(o => o.id === id)
    if (!oc) return

    if (getOcorrenciaAnexo(oc)) {
      setSigningModalError(null)
      setSigningModalOc(oc)
      return
    }

    await submitAssinatura(id)
  }

  if (isOcorrenciasRestricted) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh', padding: 24 }}>
        <EmptyStateCard
          title="Acesso Restrito"
          description="A visualização de ocorrências disciplinares está desativada para a sua conta ou suspensa temporariamente pela coordenação pedagógica."
          icon={<AlertCircle size={48} style={{ color: '#ef4444', opacity: 0.8 }} />}
        />
      </div>
    )
  }

  return (
    <div style={{ padding: '24px 20px 100px 20px', minHeight: '100vh', background: 'transparent', fontFamily: 'Outfit, Inter, sans-serif' }}>
      {/* Header aligned with the image */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: filtersOpen ? 16 : 32 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ background: '#fef2f2', padding: 8, borderRadius: 10 }}>
            <FileText size={20} color="#f97316" />
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, color: '#0f172a' }}>Ocorrências</h1>
        </div>

        <button
          type="button"
          onClick={() => setFiltersOpen(prev => !prev)}
          style={{
            background: filtersOpen || activeFiltersCount > 0 ? '#f5f3ff' : '#fff',
            border: `1px solid ${filtersOpen || activeFiltersCount > 0 ? '#c4b5fd' : '#e2e8f0'}`,
            borderRadius: 20,
            padding: '8px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 14,
            fontWeight: 600,
            color: filtersOpen || activeFiltersCount > 0 ? '#6d28d9' : '#475569',
            boxShadow: '0 2px 4px rgba(0,0,0,0.02)',
            cursor: 'pointer',
          }}
        >
          <Filter size={14} />
          <span>Filtros</span>
          {activeFiltersCount > 0 && (
            <span
              style={{
                background: '#7c3aed',
                color: '#fff',
                fontSize: 10.5,
                fontWeight: 800,
                minWidth: 18,
                height: 18,
                borderRadius: 999,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 5px',
              }}
            >
              {activeFiltersCount}
            </span>
          )}
          <svg
            style={{ transform: filtersOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
      </div>

      {/* Painel de Filtros */}
      {filtersOpen && (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid rgba(216, 180, 254, 0.5)',
            borderRadius: 20,
            padding: '14px 16px',
            marginBottom: 24,
            boxShadow: '0 10px 26px -8px rgba(124, 58, 237, 0.12)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            animation: 'adFadeIn 0.15s ease',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Filtrar registros
            </span>
            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('todas')
                  setOnlyWithAnexo(false)
                  if (anosDisponiveis.length > 0) setSelectedYear(anosDisponiveis[0])
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#7c3aed',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <X size={12} /> Limpar
              </button>
            )}
          </div>

          {anosDisponiveis.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#475569', marginRight: 4 }}>Ano:</span>
              {anosDisponiveis.map(ano => (
                <button
                  key={ano}
                  type="button"
                  onClick={() => setSelectedYear(ano)}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 999,
                    border: `1px solid ${selectedYear === ano ? '#7c3aed' : '#e2e8f0'}`,
                    background: selectedYear === ano ? '#f3e8ff' : '#f8fafc',
                    color: selectedYear === ano ? '#6d28d9' : '#475569',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {ano}
                </button>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                { id: 'todas', label: 'Todas' },
                { id: 'pendentes', label: 'Aguardando Ciência' },
                { id: 'confirmadas', label: 'Ciência Confirmada' },
              ] as const
            ).map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 999,
                  border: `1px solid ${statusFilter === opt.id ? '#7c3aed' : '#e2e8f0'}`,
                  background: statusFilter === opt.id ? '#f3e8ff' : '#f8fafc',
                  color: statusFilter === opt.id ? '#6d28d9' : '#475569',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            ))}

            {hasAnyAnexo && (
              <button
                type="button"
                onClick={() => setOnlyWithAnexo(prev => !prev)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 999,
                  border: `1px solid ${onlyWithAnexo ? '#7c3aed' : '#e2e8f0'}`,
                  background: onlyWithAnexo ? '#f3e8ff' : '#f8fafc',
                  color: onlyWithAnexo ? '#6d28d9' : '#475569',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Paperclip size={12} /> Com Anexo
              </button>
            )}
          </div>
        </div>
      )}

      {isLoading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {[1, 2, 3].map(idx => (
            <div key={idx} style={{ padding: 24, display: 'flex', gap: 18, background: '#fff', borderRadius: 24, border: '1px solid rgba(0,0,0,0.04)', boxShadow: '0 4px 20px rgba(0,0,0,0.02)' }}>
              <div style={{ width: 64, height: 64, borderRadius: 18, background: '#f1f5f9', animation: 'pulse-skeleton 1.5s infinite', flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <div style={{ width: '40%', height: 20, background: '#f1f5f9', borderRadius: 6, marginBottom: 10, animation: 'pulse-skeleton 1.5s infinite' }} />
                <div style={{ width: '80%', height: 14, background: '#f1f5f9', borderRadius: 6, marginBottom: 8, animation: 'pulse-skeleton 1.5s infinite' }} />
                <div style={{ width: '60%', height: 14, background: '#f1f5f9', borderRadius: 6, animation: 'pulse-skeleton 1.5s infinite' }} />
              </div>
            </div>
          ))}
        </div>
      ) : ocorrenciasFiltradas.length === 0 ? (
        <div
          style={{
            background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
            padding: '80px 40px',
            borderRadius: 32,
            textAlign: 'center',
            border: '1px solid rgba(226, 232, 240, 0.85)',
            boxShadow: '0 16px 32px rgba(15, 23, 42, 0.04)',
            position: 'relative',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            animation: 'adFadeIn 0.25s ease',
          }}
        >
          <div
            style={{
              width: 80,
              height: 80,
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 24,
              position: 'relative',
              zIndex: 1,
              boxShadow: '0 8px 20px rgba(16, 185, 129, 0.14)',
            }}
          >
            <ShieldCheck size={40} color="#059669" strokeWidth={1.5} />
            <div style={{ position: 'absolute', inset: -10, border: '1px dashed rgba(16, 185, 129, 0.3)', borderRadius: '50%' }} />
            <div style={{ position: 'absolute', top: -4, right: -4, background: '#fff', borderRadius: '50%', padding: 4, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
              <Sparkles size={16} color="#10b981" />
            </div>
          </div>

          <h3 style={{ fontSize: 24, fontWeight: 800, color: '#0f172a', marginBottom: 12, letterSpacing: '-0.02em', position: 'relative', zIndex: 1 }}>
            {activeFiltersCount > 0 ? 'Nenhum registro com este filtro' : 'Histórico Exemplar'}
          </h3>

          <p style={{ fontSize: 15, color: '#64748b', lineHeight: 1.6, margin: 0, maxWidth: 400, position: 'relative', zIndex: 1 }}>
            {activeFiltersCount > 0
              ? 'Não encontramos ocorrências correspondentes aos filtros aplicados.'
              : 'Tudo certo por aqui! Não existem registros disciplinares ou de ocorrências para este aluno. Um excelente sinal de bom comportamento.'}
          </p>
        </div>
      ) : (
        <div style={{ position: 'relative' }}>
          {/* Vertical continuous timeline line */}
          <div style={{ position: 'absolute', top: 26, bottom: 0, left: 14, width: 1, background: '#e2e8f0', zIndex: 0 }} />

          <div>
            {groupedOcorrencias.map(group => (
              <div key={group.date}>
                {group.items.map(o => {
                  const isConfirmada = Boolean(o.ciencia_responsavel || o.dados?.ciencia_responsavel)
                  const textStr = o._textStr
                  const isExpanded = !!expandedIds[o.id]
                  const maxLength = 100
                  const shouldTruncate = textStr.length > maxLength && !isExpanded
                  const displayText = shouldTruncate ? textStr.slice(0, maxLength).trim() + '...' : textStr

                  const timeStr = o._timeStr
                  const dataStr = o._dataStr
                  const turmaStr = o._turmaStr
                  const autorStr = o._autorStr
                  const hasAnexo = Boolean(o._anexoInfo)

                  return (
                    <div
                      key={o.id}
                      id={`ocorrencia-${o.id}`}
                      style={{
                        position: 'relative',
                        paddingLeft: 38,
                        marginBottom: 20,
                        animation: 'adFadeIn 0.2s ease',
                      }}
                    >
                      {/* Timeline Dot centered on the vertical line (which is at left: 14px) */}
                      <div
                        style={{
                          position: 'absolute',
                          left: 14,
                          top: 26,
                          transform: 'translate(-50%, -50%)',
                          zIndex: 2,
                          width: 22,
                          height: 22,
                          borderRadius: '50%',
                          background: '#fff',
                          border: `2.5px solid ${isConfirmada ? '#10b981' : '#8b5cf6'}`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          boxShadow: '0 0 0 5px #fdfdfd',
                        }}
                      >
                        <div style={{ width: 10, height: 10, borderRadius: '50%', background: isConfirmada ? '#10b981' : '#8b5cf6' }} />
                      </div>

                      {/* ============================================================ */}
                      {/* TIMELINE AURORA GLOW (Versão 4 Definitiva)                  */}
                      {/* ============================================================ */}
                      <div
                        style={{
                          position: 'relative',
                          background: '#ffffff',
                          border: highlightedId === String(o.id) ? '2px solid #8b5cf6' : '1px solid rgba(216, 180, 254, 0.45)',
                          borderRadius: 24,
                          padding: '18px 20px',
                          boxShadow:
                            highlightedId === String(o.id)
                              ? '0 0 0 4px rgba(139, 92, 246, 0.25), 0 20px 40px rgba(139, 92, 246, 0.2)'
                              : '0 16px 36px -6px rgba(168, 85, 247, 0.08), 0 4px 12px rgba(0, 0, 0, 0.02)',
                          overflow: 'hidden',
                          transition: 'all 0.4s ease',
                        }}
                      >
                        {highlightedId === String(o.id) && (
                          <div
                            style={{
                              position: 'absolute',
                              top: 10,
                              right: 14,
                              background: 'linear-gradient(135deg, #7c3aed, #ec4899)',
                              color: '#ffffff',
                              fontSize: 10,
                              fontWeight: 700,
                              padding: '2px 10px',
                              borderRadius: 999,
                              boxShadow: '0 4px 12px rgba(124, 58, 237, 0.3)',
                              zIndex: 10,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <Sparkles size={11} />
                            Notificação
                          </div>
                        )}
                        {/* Aurora Glowing Accent Top Bar */}
                        <div
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 16,
                            right: 16,
                            height: 4,
                            borderRadius: '0 0 4px 4px',
                            background: isConfirmada
                              ? 'linear-gradient(90deg, #10b981, #3b82f6)'
                              : 'linear-gradient(90deg, #f59e0b, #ec4899, #8b5cf6)',
                          }}
                        />

                        {/* Card Header: Status Badge + Title + Time + Collapse */}
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, marginTop: 4, marginBottom: 12 }}>
                          <div style={{ minWidth: 0 }}>
                            <span
                              style={{
                                display: 'inline-block',
                                fontSize: 10,
                                fontWeight: 800,
                                textTransform: 'uppercase',
                                padding: '3px 9px',
                                borderRadius: 999,
                                background: isConfirmada ? '#ecfdf5' : '#fef3c7',
                                color: isConfirmada ? '#059669' : '#d97706',
                                border: isConfirmada ? '1px solid #a7f3d0' : '1px solid #fde68a',
                                letterSpacing: '0.04em',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {isConfirmada ? 'Ciência Confirmada' : 'Aguardando Ciência'}
                            </span>
                            <h3 style={{ fontSize: 18, fontWeight: 800, margin: '6px 0 0 0', color: '#0f172a', letterSpacing: '-0.01em', lineHeight: 1.2 }}>
                              Ocorrência Disciplinar
                            </h3>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', flexShrink: 0 }}>
                            <span
                              style={{
                                fontSize: 11.5,
                                fontWeight: 700,
                                color: '#7c3aed',
                                background: '#f3e8ff',
                                padding: '4px 10px',
                                borderRadius: 999,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <Calendar size={11} color="#7c3aed" />
                              {dataStr}
                            </span>

                            {timeStr && (
                              <span
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  color: '#7c3aed',
                                  background: '#f3e8ff',
                                  padding: '4px 10px',
                                  borderRadius: 999,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                <Clock size={11} color="#7c3aed" />
                                {timeStr}
                              </span>
                            )}

                            <button
                              type="button"
                              aria-label={collapsedIds[o.id] ? 'Expandir ocorrência' : 'Recolher ocorrência'}
                              onClick={() => setCollapsedIds(p => ({ ...p, [o.id]: !p[o.id] }))}
                              style={{
                                width: 28,
                                height: 28,
                                borderRadius: '50%',
                                background: '#f8fafc',
                                border: '1px solid #e2e8f0',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                color: '#64748b',
                              }}
                            >
                              <svg
                                style={{ transform: collapsedIds[o.id] ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}
                                width="14"
                                height="14"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.5"
                              >
                                <polyline points="6 9 12 15 18 9" />
                              </svg>
                            </button>
                          </div>
                        </div>

                        {!collapsedIds[o.id] && (
                          <div style={{ animation: 'adFadeIn 0.15s ease' }}>
                            {/* Floating Aurora Badges: Turma, Autor & Anexo */}
                            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 14 }}>
                              <span
                                style={{
                                  background: '#fdf4ff',
                                  border: '1px solid #f0abfc',
                                  color: '#86198f',
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  padding: '4px 10px',
                                  borderRadius: 10,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                }}
                              >
                                <GraduationCap size={13} color="#a21caf" />
                                {turmaStr}
                              </span>

                              <span
                                style={{
                                  background: '#f8fafc',
                                  border: '1px solid #e2e8f0',
                                  color: '#334155',
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  padding: '4px 10px',
                                  borderRadius: 10,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                }}
                              >
                                <User size={13} color="#64748b" />
                                {autorStr}
                              </span>

                              {hasAnexo && (
                                <span
                                  style={{
                                    background: '#eff6ff',
                                    border: '1px solid #bfdbfe',
                                    color: '#1d4ed8',
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    padding: '4px 10px',
                                    borderRadius: 10,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                  }}
                                >
                                  <Paperclip size={12} color="#2563eb" />
                                  Com Anexo
                                </span>
                              )}
                            </div>

                            {/* Motivo / Descrição Pedagógica com Aurora Glow sutil */}
                            <div
                              style={{
                                background: 'linear-gradient(135deg, #faf5ff 0%, #ffffff 100%)',
                                border: '1px solid #f3e8ff',
                                borderRadius: 14,
                                padding: '12px 14px',
                                marginBottom: hasAnexo ? 12 : 16,
                                fontSize: 13.5,
                                color: '#475569',
                                lineHeight: 1.6,
                              }}
                            >
                              <strong style={{ color: '#581c87', display: 'block', fontSize: 11, marginBottom: 4 }}>
                                Relato Pedagógico:
                              </strong>
                              <p style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                                {displayText}
                                {shouldTruncate && (
                                  <span
                                    onClick={() => setExpandedIds(p => ({ ...p, [o.id]: true }))}
                                    style={{ color: '#7c3aed', fontWeight: 700, cursor: 'pointer', marginLeft: 4 }}
                                  >
                                    Ver mais
                                  </span>
                                )}
                              </p>
                            </div>

                            {/* Arquivo / Evidência Anexa (visível antes da assinatura de ciência) */}
                            {hasAnexo && (
                              <OcorrenciaAnexoCard
                                ocorrencia={o}
                                variant="aurora"
                                label="Arquivo / Evidência Anexa"
                              />
                            )}

                            {/* Botão de Assinar Ciência com Gradiente Aurora */}
                            {!isMirroring && (!isAlunoLogado || isConfirmada) && (
                              <div>
                                <button
                                  type="button"
                                  onClick={() => !isConfirmada && !isAlunoLogado && handleAssinar(o.id)}
                                  disabled={!!signingIds[o.id] || isConfirmada || isAlunoLogado}
                                  style={{
                                    width: '100%',
                                    height: 44,
                                    borderRadius: 14,
                                    border: isConfirmada ? '1px solid #a7f3d0' : 'none',
                                    background: isConfirmada
                                      ? '#ecfdf5'
                                      : 'linear-gradient(135deg, #7c3aed 0%, #4f46e5 50%, #f59e0b 100%)',
                                    color: isConfirmada ? '#059669' : '#ffffff',
                                    fontWeight: 800,
                                    fontSize: 13.5,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 8,
                                    cursor: signingIds[o.id] || isConfirmada ? 'default' : 'pointer',
                                    boxShadow: isConfirmada
                                      ? 'none'
                                      : '0 8px 20px rgba(124, 58, 237, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.35)',
                                  }}
                                >
                                  {signingIds[o.id] ? (
                                    <Loader2 size={16} className="spin-animation" />
                                  ) : hasAnexo && !isConfirmada ? (
                                    <ShieldCheck size={17} />
                                  ) : (
                                    <Check size={16} strokeWidth={3} />
                                  )}
                                  {isConfirmada
                                    ? 'Ciência Registrada'
                                    : hasAnexo
                                      ? 'Assinar Ciência Digital (CPF)'
                                      : 'Assinar Ciência'}
                                </button>
                                {isConfirmada && o._cienciaResumo && !o.assinatura_digital && (
                                  <div
                                    style={{
                                      marginTop: 8,
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      gap: 5,
                                      fontSize: 11.5,
                                      fontWeight: 600,
                                      color: '#059669',
                                      textAlign: 'center',
                                    }}
                                  >
                                    <CheckCircle2 size={13} style={{ flexShrink: 0 }} />
                                    <span>Confirmado por {o._cienciaResumo}</span>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Comprovante Criptográfico da Assinatura Digital */}
                            {isConfirmada && o.assinatura_digital && (
                              <OcorrenciaAssinaturaComprovante ocorrencia={o} />
                            )}

                            {/* Aviso informativo quando aluno visualiza ocorrência pendente de assinatura do responsável */}
                            {!isMirroring && isAlunoLogado && !isConfirmada && (
                              <div
                                style={{
                                  width: '100%',
                                  padding: '10px 14px',
                                  borderRadius: 12,
                                  background: '#fffbeb',
                                  border: '1px solid #fde68a',
                                  color: '#b45309',
                                  fontSize: 12,
                                  fontWeight: 700,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: 7,
                                }}
                              >
                                <Clock size={14} style={{ flexShrink: 0 }} />
                                <span>Aguardando assinatura de ciência pelo responsável</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      <OcorrenciaAssinaturaModal
        isOpen={Boolean(signingModalOc)}
        ocorrencia={signingModalOc}
        responsavelNome={currentUser?.nome || 'Responsável'}
        isSubmitting={Boolean(signingModalOc && signingIds[signingModalOc.id])}
        errorMessage={signingModalError}
        onClose={() => {
          if (signingModalOc && signingIds[signingModalOc.id]) return
          setSigningModalOc(null)
          setSigningModalError(null)
        }}
        onConfirm={async cpfFormatted => {
          if (!signingModalOc) return
          const ok = await submitAssinatura(signingModalOc.id, cpfFormatted)
          if (ok) {
            setSigningModalOc(null)
            setSigningModalError(null)
          }
        }}
      />

      <style>{`
        .spin-animation {
          animation: spin 1s linear infinite;
        }
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        @keyframes pulse-skeleton {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
      `}</style>
    </div>
  )
}

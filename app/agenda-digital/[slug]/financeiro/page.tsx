'use client'

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import {
  Wallet,
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Smartphone,
  ExternalLink,
  ShieldCheck,
  CalendarDays,
  Receipt,
  Search,
  ArrowUpRight,
  Sparkles,
  DollarSign,
  FileCheck2,
  Percent,
  CalendarCheck,
  CreditCard,
  CircleAlert,
  GraduationCap,
  AlertCircle,
  User,
  Users,
  FileText,
  Lock,
  HelpCircle,
  MessageCircle,
  ArrowLeft
} from 'lucide-react'

import dynamic from 'next/dynamic'
import { useAgendaDigital } from '@/lib/agendaDigitalContext'
import { useSelectedStudent } from '@/lib/selectedStudentContext'
import { useData } from '@/lib/dataContext'
import { resolveSystemSchoolYears } from '@/lib/schoolYearUtils'
import { apiFetch, parseJsonResponseSafely } from '@/lib/api/apiClient'
import { triggerHaptic } from '@/lib/utils/haptics'
import { EmptyStateCard } from '../../components/EmptyStateCard'
import { PixBottomSheet } from '../../components/PixBottomSheet'
import { getWhatsAppShareUrl } from '@/lib/whatsapp'

const DeclaracaoIrpfModal = dynamic(
  () => import('../../components/DeclaracaoIrpfModal').then(mod => mod.DeclaracaoIrpfModal),
  { ssr: false }
)

// ─── Tipos ───────────────────────────────────────────────────────────────────

type ParcelaStatus = 'OPEN' | 'PAID' | 'OVERDUE' | 'CANCELED' | 'AGGLUTINATED' | 'RENEGOTIATED'

interface Desconto {
  valor: string
  descricao: string
}

interface Parcela {
  id: string
  descricao: string
  tipo: string
  status: ParcelaStatus
  vencimento: string
  vencimentoOriginal?: string | null
  isDueToday?: boolean
  dataPagamento: string | null
  competencia: string
  anoReferencia: string
  valorBase: number
  valorEfetivo: number
  valorPago: number
  valorFormatado: string
  valorPagoFormatado: string
  valorBaseFormatado: string
  descontos: Desconto[]
  aluno: string
  alunoId: string
  responsavel: string
  multa: number
  juros: number
  multaFormatado: string
  jurosFormatado: string
  receivables: any[] | null
  contractId: string
}

interface Summary {
  totalEmAberto: number
  totalEmAbertoFormatado: string
  totalVencido?: number
  totalVencidoFormatado?: string
  totalPago: number
  totalPagoFormatado: string
  quantidadeEmAberto: number
  quantidadeVencidas: number
  quantidadePagas: number
  proximoVencimento: {
    valor: string
    data: string
    descricao: string
    aluno?: string
    id?: string
    receivables?: any[] | null
  } | null
  isAdimplente: boolean
}

interface IsaacData {
  parcelas: Parcela[]
  summary: Summary
  guardianId: string
  ano: string
}

type TabKey = 'emAberto' | 'pagas' | 'todas'
type AnoFilter = string

// ─── Helpers de Formatação e Estilo ──────────────────────────────────────────

const STATUS_THEMES: Record<
  ParcelaStatus,
  {
    label: string
    badgeBg: string
    badgeText: string
    badgeBorder: string
    dotColor: string
    icon: React.ReactNode
  }
> = {
  OPEN: {
    label: 'A Vencer',
    badgeBg: '#f0f9ff',
    badgeText: '#0284c7',
    badgeBorder: '#bae6fd',
    dotColor: '#0284c7',
    icon: <Clock size={11} strokeWidth={2.5} />,
  },
  OVERDUE: {
    label: 'Vencida',
    badgeBg: '#fef2f2',
    badgeText: '#dc2626',
    badgeBorder: '#fecaca',
    dotColor: '#dc2626',
    icon: <AlertTriangle size={11} strokeWidth={2.5} />,
  },
  PAID: {
    label: 'Quitada',
    badgeBg: '#ecfdf5',
    badgeText: '#059669',
    badgeBorder: '#a7f3d0',
    dotColor: '#10b981',
    icon: <CheckCircle2 size={11} strokeWidth={2.5} />,
  },
  CANCELED: {
    label: 'Cancelada',
    badgeBg: '#f8fafc',
    badgeText: '#64748b',
    badgeBorder: '#e2e8f0',
    dotColor: '#94a3b8',
    icon: <XCircle size={11} strokeWidth={2.5} />,
  },
  AGGLUTINATED: {
    label: 'Aglutinada',
    badgeBg: '#f5f3ff',
    badgeText: '#7c3aed',
    badgeBorder: '#ddd6fe',
    dotColor: '#8b5cf6',
    icon: <Receipt size={11} strokeWidth={2.5} />,
  },
  RENEGOTIATED: {
    label: 'Renegociada',
    badgeBg: '#fffbeb',
    badgeText: '#d97706',
    badgeBorder: '#fde68a',
    dotColor: '#f59e0b',
    icon: <Percent size={11} strokeWidth={2.5} />,
  },
}

function formatDateDisplay(dateStr: string | null): string {
  if (!dateStr) return '—'
  try {
    const [year, month, day] = dateStr.split('T')[0].split('-')
    if (year && month && day) {
      return `${day}/${month}/${year}`
    }
    return new Date(dateStr + 'T12:00:00').toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return dateStr
  }
}

function getCompetenceLabel(competenceStr: string): string {
  if (!competenceStr) return ''
  try {
    const parts = competenceStr.split('-')
    if (parts.length >= 2) {
      const monthNames = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ']
      const monthIndex = parseInt(parts[1], 10) - 1
      if (monthIndex >= 0 && monthIndex < 12) {
        return `${monthNames[monthIndex]} ${parts[0]}`
      }
    }
    return competenceStr
  } catch {
    return competenceStr
  }
}

const BRASILIA_DAY_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

let _cachedTodayDayStr = ''
let _cachedTodayDayAt = 0

function getTodayDateStrBrasilia(): string {
  const nowMs = Date.now()
  if (_cachedTodayDayStr && nowMs - _cachedTodayDayAt < 10000) {
    return _cachedTodayDayStr
  }
  try {
    _cachedTodayDayStr = BRASILIA_DAY_FORMATTER.format(new Date(nowMs))
  } catch {
    const d = new Date(nowMs)
    _cachedTodayDayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  _cachedTodayDayAt = nowMs
  return _cachedTodayDayStr
}

function checkIsOverdue(parcela: Parcela): boolean {
  if (parcela.status === 'PAID' || parcela.status === 'CANCELED' || parcela.status === 'AGGLUTINATED' || parcela.status === 'RENEGOTIATED') return false
  if (parcela.status === 'OVERDUE') return true
  if (parcela.status === 'OPEN' && parcela.vencimento) {
    const rawDate = parcela.vencimento.split('T')[0].trim()
    if (!rawDate) return false
    const today = getTodayDateStrBrasilia()
    return rawDate < today
  }
  return false
}

function checkIsDueToday(parcela: Parcela): boolean {
  if (parcela.status === 'PAID' || parcela.status === 'CANCELED' || parcela.status === 'AGGLUTINATED' || parcela.status === 'RENEGOTIATED') return false
  if (parcela.isDueToday) return true
  if (parcela.status === 'OPEN' && parcela.vencimento) {
    const rawDate = parcela.vencimento.split('T')[0].trim()
    const today = getTodayDateStrBrasilia()
    return rawDate === today
  }
  return false
}

const DUE_TODAY_THEME = {
  label: 'Vence Hoje',
  badgeBg: '#fffbeb',
  badgeText: '#b45309',
  badgeBorder: '#fde68a',
  dotColor: '#f59e0b',
  icon: <Clock size={11} strokeWidth={2.5} />,
}

// ─── Skeleton Loader Responsivo ──────────────────────────────────────────────

function FinancialSkeletonLoader() {
  return (
    <div data-page-loading="true" style={{ display: 'flex', flexDirection: 'column', gap: 16, animation: 'pulse 1.5s infinite ease-in-out' }}>
      <div style={{ height: 140, background: '#ffffff', borderRadius: 24, border: '1.5px solid #edf2f7', padding: 20 }} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div style={{ height: 80, background: '#ffffff', borderRadius: 20, border: '1.5px solid #edf2f7' }} />
        <div style={{ height: 80, background: '#ffffff', borderRadius: 20, border: '1.5px solid #edf2f7' }} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
        {[1, 2, 3].map((i) => (
          <div key={i} style={{ height: 110, background: '#ffffff', borderRadius: 20, border: '1.5px solid #edf2f7' }} />
        ))}
      </div>
    </div>
  )
}

// ─── Card de Parcela com Badge do Aluno Bem Visível ──────────────────────────

const MobileInvoiceCard = React.memo(function MobileInvoiceCard({
  parcela,
  onOpenPix,
}: {
  parcela: Parcela
  onOpenPix: (p: Parcela) => void
}) {
  const [isExpanded, setIsExpanded] = useState(false)
  const isVencida = checkIsOverdue(parcela)
  const isDueToday = !isVencida && checkIsDueToday(parcela)
  const effectiveTheme = isVencida
    ? STATUS_THEMES.OVERDUE
    : isDueToday
    ? DUE_TODAY_THEME
    : (STATUS_THEMES[parcela.status] || STATUS_THEMES.OPEN)
  const canPay = (parcela.status === 'OPEN' || isVencida || isDueToday) && parcela.valorEfetivo > 0

  const competenceFormatted = getCompetenceLabel(parcela.competencia)

  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: 22,
        border: `1.5px solid ${isVencida ? '#fecaca' : isDueToday ? '#fde68a' : isExpanded ? '#cbd5e1' : '#edf2f7'}`,
        boxShadow: isExpanded
          ? '0 10px 22px -4px rgba(0, 0, 0, 0.06)'
          : '0 2px 8px -2px rgba(0, 0, 0, 0.03)',
        overflow: 'hidden',
        transition: 'border-color 0.2s ease',
      }}
    >
      {/* Cabeçalho do Card */}
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        style={{
          padding: '16px 18px',
          cursor: 'pointer',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        {/* Linha 1: Badges de Competência, Status e Valor */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {/* Tag Mês */}
            <span
              style={{
                fontSize: 11,
                fontWeight: 900,
                color: parcela.status === 'PAID' ? '#059669' : isVencida ? '#dc2626' : isDueToday ? '#b45309' : '#0284c7',
                background: parcela.status === 'PAID' ? '#ecfdf5' : isVencida ? '#fef2f2' : isDueToday ? '#fffbeb' : '#f0f9ff',
                border: `1px solid ${parcela.status === 'PAID' ? '#a7f3d0' : isVencida ? '#fecaca' : isDueToday ? '#fde68a' : '#bae6fd'}`,
                padding: '3px 9px',
                borderRadius: 8,
                letterSpacing: 0.4,
                textTransform: 'uppercase',
              }}
            >
              {competenceFormatted || parcela.anoReferencia}
            </span>

            {/* Status Badge */}
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 9px',
                borderRadius: 100,
                background: effectiveTheme.badgeBg,
                border: `1px solid ${effectiveTheme.badgeBorder}`,
                color: effectiveTheme.badgeText,
                fontSize: 11,
                fontWeight: 800,
              }}
            >
              {effectiveTheme.icon}
              {isVencida ? 'Vencida' : effectiveTheme.label}
            </span>
          </div>

          {/* Valor da Fatura */}
          <div
            style={{
              fontSize: 18,
              fontWeight: 900,
              color: parcela.status === 'PAID' ? '#059669' : isVencida ? '#dc2626' : isDueToday ? '#b45309' : '#0f172a',
              letterSpacing: '-0.02em',
              textAlign: 'right',
            }}
          >
            {parcela.status === 'PAID' ? parcela.valorPagoFormatado : parcela.valorFormatado}
          </div>
        </div>

        {/* Linha 2: BADGE DO ALUNO BEM VISÍVEL */}
        {parcela.aluno && (
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 11px',
                borderRadius: 10,
                background: 'linear-gradient(135deg, #eef2ff 0%, #e0e7ff 100%)',
                border: '1px solid #c7d2fe',
                color: '#3730a3',
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: -0.1,
                boxShadow: '0 1px 3px rgba(79, 70, 229, 0.08)',
              }}
            >
              <GraduationCap size={14} color="#4f46e5" strokeWidth={2.5} />
              <span>{parcela.aluno}</span>
            </div>
          </div>
        )}

        {/* Linha 3: Descrição e Vencimento */}
        <div>
          <div
            style={{
              fontSize: 14,
              fontWeight: 800,
              color: '#0f172a',
              lineHeight: 1.35,
              letterSpacing: '-0.01em',
            }}
          >
            {parcela.descricao}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginTop: 4,
              fontSize: 11.5,
              color: '#64748b',
              fontWeight: 500,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <CalendarDays size={12} color="#94a3b8" />
              {parcela.status === 'PAID' ? (
                <span>
                  Liquidada em <strong style={{ color: '#059669' }}>{formatDateDisplay(parcela.dataPagamento)}</strong>
                </span>
              ) : isDueToday ? (
                <span>
                  Vence <strong style={{ color: '#b45309' }}>hoje ({formatDateDisplay(parcela.vencimento)})</strong>
                </span>
              ) : (
                <span>
                  Vence em <strong style={{ color: isVencida ? '#dc2626' : '#1e293b' }}>{formatDateDisplay(parcela.vencimento)}</strong>
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#4f46e5', fontWeight: 700, fontSize: 11.5 }}>
              <span>{isExpanded ? 'Ocultar' : 'Detalhes'}</span>
              {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </div>
          </div>
        </div>
      </div>

      {/* Botão Pagar com Pix Rápido Direto no Card se A Vencer */}
      {canPay && (
        <div style={{ padding: '0 16px 16px' }}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onOpenPix(parcela)
            }}
            style={{
              width: '100%',
              padding: '12px 16px',
              borderRadius: 14,
              border: 'none',
              background: 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)',
              color: '#ffffff',
              fontSize: 13.5,
              fontWeight: 800,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              boxShadow: '0 3px 10px rgba(2, 132, 199, 0.25)',
              letterSpacing: '-0.01em',
            }}
          >
            <Smartphone size={15} />
            Pagar ({parcela.valorFormatado})
          </button>
        </div>
      )}

      {/* Detalhes Expandidos (Acordeão) */}
      {isExpanded && (
        <div style={{ animation: 'adFadeIn 0.15s ease' }}>
          <div
            style={{
              padding: '14px 18px 18px',
              borderTop: '1px solid #f1f5f9',
              background: '#f8fafc',
              fontSize: 12,
            }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 14px', marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 10, color: '#64748b', fontWeight: 800, textTransform: 'uppercase' }}>Valor Base</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#334155', marginTop: 1 }}>{parcela.valorBaseFormatado}</div>
              </div>

              {parcela.descontos?.length > 0 && (
                <div>
                  <div style={{ fontSize: 10, color: '#059669', fontWeight: 800, textTransform: 'uppercase' }}>Desconto</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#059669', marginTop: 1 }}>
                    −{parcela.descontos[0]?.valor}
                  </div>
                </div>
              )}

              {parcela.multa > 0 && (
                <div>
                  <div style={{ fontSize: 10, color: '#dc2626', fontWeight: 800, textTransform: 'uppercase' }}>Multa</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#dc2626', marginTop: 1 }}>+{parcela.multaFormatado}</div>
                </div>
              )}

              {parcela.juros > 0 && (
                <div>
                  <div style={{ fontSize: 10, color: '#dc2626', fontWeight: 800, textTransform: 'uppercase' }}>Juros</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#dc2626', marginTop: 1 }}>+{parcela.jurosFormatado}</div>
                </div>
              )}

              <div>
                <div style={{ fontSize: 10, color: '#64748b', fontWeight: 800, textTransform: 'uppercase' }}>Aluno(a)</div>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: '#3730a3', marginTop: 1 }}>{parcela.aluno || '—'}</div>
              </div>

              <div>
                <div style={{ fontSize: 10, color: '#64748b', fontWeight: 800, textTransform: 'uppercase' }}>Identificador</div>
                <div style={{ fontSize: 11, fontFamily: 'monospace', color: '#64748b', marginTop: 1 }}>{parcela.id.slice(0, 10)}...</div>
              </div>
            </div>

            {/* Botão Boleto se houver */}
            {parcela.receivables?.[0]?.bank_slip_url && (
              <a
                href={parcela.receivables[0].bank_slip_url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 12,
                  border: '1.5px solid #e2e8f0',
                  background: '#ffffff',
                  color: '#334155',
                  fontSize: 13,
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                <ExternalLink size={14} color="#64748b" />
                Abrir Boleto Bancário em PDF
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  )
})

// ─── Componente de Acesso Restrito (Ultra Moderno) ───────────────────────────

interface RestrictedFinancialAccessViewProps {
  currentStudent: any
  userAccessRole: { isFin: boolean; isPed: boolean; parentesco: string }
  adConfig: any
  studentRef: string
  router: any
}

function RestrictedFinancialAccessView({
  currentStudent,
  userAccessRole,
  adConfig,
  studentRef,
  router,
}: RestrictedFinancialAccessViewProps) {
  const respFinanceiroNome = useMemo(() => {
    if (!currentStudent) return 'Cadastrado no contrato'
    const list = currentStudent.responsaveis || []
    const found = list.find((r: any) => r.resp_financeiro === true)
    if (found?.nome) return found.nome
    if (currentStudent.responsavel_financeiro) return currentStudent.responsavel_financeiro
    return 'Cadastrado no contrato escolar'
  }, [currentStudent])

  const handleContactSecretary = useCallback(() => {
    triggerHaptic('impactMedium')
    const list = (adConfig?.contatosWhatsapp || []).filter((c: any) => c.ativo)
    const contact =
      list.find((c: any) => c.setor?.toLowerCase().includes('finan') || c.nome?.toLowerCase().includes('finan')) ||
      list.find((c: any) => c.setor?.toLowerCase().includes('secr') || c.nome?.toLowerCase().includes('secr')) ||
      list[0]

    if (contact?.telefone) {
      const msg = `Olá! Estou na Agenda Digital do(a) aluno(a) ${currentStudent?.nome || ''} e gostaria de informações sobre o setor financeiro.`
      window.open(getWhatsAppShareUrl(contact.telefone, msg), '_blank')
    } else {
      router.push(`/agenda-digital/${studentRef}/comunicados`)
    }
  }, [adConfig?.contatosWhatsapp, currentStudent?.nome, router, studentRef])

  return (
    <div
      style={{
        maxWidth: 780,
        margin: '0 auto',
        padding: '10px 14px 120px',
        fontFamily: 'Outfit, Inter, system-ui, sans-serif',
      }}
    >
      {/* ── HEADER CARD UNIFICADO ── */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: 22,
          border: '1.5px solid #edf2f7',
          padding: '16px 18px',
          marginBottom: 16,
          boxShadow: '0 4px 18px rgba(0, 0, 0, 0.03)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 6px 14px rgba(79, 70, 229, 0.22)',
              color: '#ffffff',
              flexShrink: 0,
            }}
          >
            <Wallet size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h1
                style={{
                  margin: 0,
                  fontSize: 20,
                  fontWeight: 900,
                  color: '#0f172a',
                  letterSpacing: '-0.02em',
                  lineHeight: 1.2,
                }}
              >
                Financeiro
              </h1>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  padding: '2px 8px',
                  borderRadius: 20,
                  background: 'rgba(79, 70, 229, 0.08)',
                  color: '#4338ca',
                  letterSpacing: '0.02em',
                }}
              >
                Agenda Digital
              </span>
            </div>
            <p
              style={{
                margin: '3px 0 0',
                fontSize: 12,
                color: '#64748b',
                fontWeight: 500,
              }}
            >
              Faturas, boletos e pagamentos via Pix
            </p>
          </div>
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 12px',
            borderRadius: 12,
            background: '#fef2f2',
            border: '1px solid #fee2e2',
            color: '#dc2626',
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          <Lock size={13} strokeWidth={2.5} />
          <span>Acesso Restrito</span>
        </div>
      </div>

      {/* ── CARD ULTRA MODERNO DE RESTRIÇÃO DE ACESSO ── */}
      <div
        style={{
          background: 'linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)',
          borderRadius: 28,
          border: '1.5px solid #e2e8f0',
          padding: '36px 22px',
          boxShadow: '0 20px 45px -15px rgba(15, 23, 42, 0.08), 0 0 0 1px rgba(255, 255, 255, 0.9) inset',
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: 20,
          animation: 'adFadeIn 0.2s ease',
        }}
      >
        {/* Glow de fundo estético */}
        <div
          style={{
            position: 'absolute',
            top: -70,
            left: '50%',
            transform: 'translateX(-50%)',
            width: 320,
            height: 200,
            background: 'radial-gradient(circle, rgba(99, 102, 241, 0.14) 0%, rgba(139, 92, 246, 0.04) 50%, transparent 80%)',
            pointerEvents: 'none',
            zIndex: 0,
          }}
        />

        {/* Emblema Central em Camadas */}
        <div style={{ position: 'relative', zIndex: 1, marginTop: 4 }}>
          <div
            style={{
              width: 90,
              height: 90,
              borderRadius: '50%',
              background: 'rgba(99, 102, 241, 0.08)',
              border: '1px solid rgba(99, 102, 241, 0.18)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 8px 24px rgba(99, 102, 241, 0.12)',
            }}
          >
            <div
              style={{
                width: 66,
                height: 66,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #4f46e5 0%, #3730a3 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
                boxShadow: '0 10px 20px rgba(79, 70, 229, 0.35)',
              }}
            >
              <ShieldCheck size={34} strokeWidth={2.2} />
            </div>
          </div>
          <div
            style={{
              position: 'absolute',
              bottom: 0,
              right: 0,
              width: 28,
              height: 28,
              borderRadius: '50%',
              background: '#10b981',
              border: '3px solid #ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              boxShadow: '0 2px 6px rgba(16, 185, 129, 0.3)',
            }}
          >
            <Lock size={13} strokeWidth={2.6} />
          </div>
        </div>

        {/* Tag Pill LGPD */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 14px',
            borderRadius: 30,
            background: 'rgba(79, 70, 229, 0.07)',
            border: '1px solid rgba(79, 70, 229, 0.2)',
            color: '#4338ca',
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: '0.03em',
            zIndex: 1,
          }}
        >
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: '#4f46e5',
              display: 'inline-block',
            }}
          />
          ACESSO RESTRITO • PRIVACIDADE & LGPD
        </div>

        {/* Textos Principais */}
        <div style={{ maxWidth: 580, zIndex: 1 }}>
          <h2
            style={{
              margin: '0 0 10px',
              fontSize: 22,
              fontWeight: 900,
              color: '#0f172a',
              letterSpacing: '-0.02em',
              lineHeight: 1.25,
            }}
          >
            Dados Financeiros Protegidos
          </h2>
          <p
            style={{
              margin: 0,
              fontSize: 14,
              color: '#64748b',
              lineHeight: 1.6,
            }}
          >
            Por diretrizes de segurança da instituição e em conformidade com a{' '}
            <strong style={{ color: '#334155' }}>Lei Geral de Proteção de Dados (LGPD)</strong>, as informações de
            mensalidades, contratos, faturas a vencer, boletos e pagamentos via Pix são restritas exclusivamente ao{' '}
            <strong style={{ color: '#4f46e5' }}>responsável financeiro</strong> cadastrado no contrato do aluno.
          </p>
        </div>

        {/* Grid com Informações de Contexto dos Perfis */}
        <div
          style={{
            width: '100%',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: 12,
            marginTop: 4,
            zIndex: 1,
            textAlign: 'left',
          }}
        >
          {/* Card 1: Aluno Vinculado */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 18,
              padding: '16px',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.02)',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  background: '#e0e7ff',
                  color: '#4f46e5',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <GraduationCap size={15} />
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: '#94a3b8',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                Aluno(a)
              </span>
            </div>
            <div
              style={{
                fontSize: 14,
                fontWeight: 800,
                color: '#1e293b',
                marginTop: 4,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
              title={currentStudent?.nome}
            >
              {currentStudent?.nome || 'Aluno Selecionado'}
            </div>
            <div style={{ fontSize: 12, color: '#64748b' }}>
              Turma {currentStudent?.turma_nome || currentStudent?.turma || 'S/T'}
            </div>
          </div>

          {/* Card 2: Seu Perfil Atual */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 18,
              padding: '16px',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.02)',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  background: '#dbeafe',
                  color: '#2563eb',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <User size={15} />
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: '#94a3b8',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                Seu Perfil Atual
              </span>
            </div>
            <div
              style={{
                fontSize: 14,
                fontWeight: 800,
                color: '#1e293b',
                marginTop: 4,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {userAccessRole?.parentesco || 'Responsável'}
            </div>
            <div>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  padding: '3px 8px',
                  borderRadius: 6,
                  background: '#f1f5f9',
                  color: '#475569',
                  border: '1px solid #e2e8f0',
                  display: 'inline-block',
                }}
              >
                Acesso Pedagógico
              </span>
            </div>
          </div>

          {/* Card 3: Responsável Financeiro Cadastrado */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 18,
              padding: '16px',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.02)',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  background: '#dcfce7',
                  color: '#16a34a',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Wallet size={15} />
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: '#94a3b8',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                Resp. Financeiro
              </span>
            </div>
            <div
              style={{
                fontSize: 14,
                fontWeight: 800,
                color: '#1e293b',
                marginTop: 4,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
              title={respFinanceiroNome}
            >
              {respFinanceiroNome}
            </div>
            <div>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  padding: '3px 8px',
                  borderRadius: 6,
                  background: '#ecfdf5',
                  color: '#047857',
                  border: '1px solid #a7f3d0',
                  display: 'inline-block',
                }}
              >
                Titular do Contrato
              </span>
            </div>
          </div>
        </div>

        {/* Box de Orientações Práticas */}
        <div
          style={{
            width: '100%',
            background: '#f8fafc',
            borderRadius: 20,
            border: '1px solid #e2e8f0',
            padding: '18px 20px',
            textAlign: 'left',
            zIndex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div
            style={{
              fontSize: 13,
              fontWeight: 800,
              color: '#334155',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <HelpCircle size={16} style={{ color: '#4f46e5' }} /> Orientações e Dúvidas Frequentes
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <div
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: '#4f46e5',
                marginTop: 7,
                flexShrink: 0,
              }}
            />
            <p style={{ margin: 0, fontSize: 13, color: '#475569', lineHeight: 1.55 }}>
              <strong style={{ color: '#1e293b' }}>Deseja acessar as faturas e Pix?</strong> O(a) responsável
              financeiro cadastrado ({respFinanceiroNome}) pode autorizar você a visualizar esta área financeira a
              qualquer momento pelo aplicativo dele(a), acessando <strong>Meu Perfil &gt; Responsáveis &amp; Autorizações</strong> e ativando a sua permissão.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <div
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: '#10b981',
                marginTop: 7,
                flexShrink: 0,
              }}
            />
            <p style={{ margin: 0, fontSize: 13, color: '#475569', lineHeight: 1.55 }}>
              <strong style={{ color: '#1e293b' }}>Deseja assumir a titularidade do contrato?</strong> Caso você precise
              alterar o titular pagador do contrato ou dados para faturamento, solicite a
              atualização diretamente junto à secretaria escolar.
            </p>
          </div>
        </div>

        {/* Botões de Ação */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            flexWrap: 'wrap',
            width: '100%',
            zIndex: 1,
            marginTop: 4,
          }}
        >
          <button
            type="button"
            onClick={handleContactSecretary}
            style={{
              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
              color: '#ffffff',
              border: 'none',
              borderRadius: 14,
              padding: '12px 22px',
              fontSize: 13,
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              cursor: 'pointer',
              boxShadow: '0 6px 16px rgba(16, 185, 129, 0.25)',
              transition: 'all 0.2s',
            }}
          >
            <MessageCircle size={16} /> Falar com a Secretaria
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection')
              router.push(`/agenda-digital/${studentRef}/comunicados`)
            }}
            style={{
              background: '#ffffff',
              color: '#475569',
              border: '1.5px solid #cbd5e1',
              borderRadius: 14,
              padding: '12px 20px',
              fontSize: 13,
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              cursor: 'pointer',
              boxShadow: '0 2px 6px rgba(0, 0, 0, 0.02)',
              transition: 'all 0.2s',
            }}
          >
            <ArrowLeft size={16} /> Voltar para Comunicados
          </button>
        </div>

        {/* Rodapé de Segurança e LGPD */}
        <div
          style={{
            fontSize: 11,
            color: '#94a3b8',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            zIndex: 1,
            marginTop: 4,
          }}
        >
          <ShieldCheck size={14} style={{ color: '#10b981' }} />
          <span>Ambiente protegido com criptografia de ponta a ponta • LGPD (Lei nº 13.709/2018)</span>
        </div>
      </div>
    </div>
  )
}

// ─── Componente Principal ────────────────────────────────────────────────────

export default function ADFinanceiroPage() {
  const { adConfig } = useAgendaDigital()
  const { aluno: currentStudent, meusAlunos, userAccessRole, isLoadingProfile } = useSelectedStudent()
  const { cfgCalendarioLetivo = [], turmas = [] } = useData() as any
  const router = useRouter()
  const params = useParams() as { slug?: string }
  const studentRef = currentStudent?.id ? String(currentStudent.id) : (params?.slug || '')

  const { anoVigente, anosDisponiveis } = useMemo(() => {
    const extraStudentYears: unknown[] = []
    if (currentStudent) {
      extraStudentYears.push((currentStudent as any).anoLetivo, (currentStudent as any).dados?.anoLetivo)
      const hist = (currentStudent as any).historicoTurmas || (currentStudent as any).dados?.historicoTurmas || []
      if (Array.isArray(hist)) {
        for (const h of hist) extraStudentYears.push(h?.anoLetivo, h?.ano)
      }
      const histMat = (currentStudent as any).historicoMatriculas || (currentStudent as any).dados?.historicoMatriculas || []
      if (Array.isArray(histMat)) {
        for (const m of histMat) extraStudentYears.push(m?.ano, m?.anoLetivo)
      }
    }
    return resolveSystemSchoolYears({
      cfgCalendarioLetivo,
      turmas,
      extraYears: extraStudentYears,
      fallbackYears: ['2026', '2025', '2024'],
    })
  }, [cfgCalendarioLetivo, turmas, currentStudent])

  const cacheByYearRef = useRef<Record<string, IsaacData>>({})
  const abortControllerRef = useRef<AbortController | null>(null)

  const [data, setData] = useState<IsaacData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)

  const [activeTab, setActiveTab] = useState<TabKey>('emAberto')
  const [selectedAno, setSelectedAno] = useState<AnoFilter>(anoVigente)
  const hasUserSelectedAnoRef = useRef(false)
  const [selectedStudentFilter, setSelectedStudentFilter] = useState<string>('todos')
  const [irpfModalOpen, setIrpfModalOpen] = useState(false)
  const [isYearDropdownOpen, setIsYearDropdownOpen] = useState(false)
  const yearDropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!hasUserSelectedAnoRef.current && anoVigente && selectedAno !== anoVigente) {
      setSelectedAno(anoVigente)
    }
  }, [anoVigente, selectedAno])

  const [pixModal, setPixModal] = useState<{
    isOpen: boolean
    parcela: Parcela | null
    pixCode: string | null
    boletoUrl: string | null
    checkoutUrl: string | null
    isLoading: boolean
    error: string | null
  }>({
    isOpen: false,
    parcela: null,
    pixCode: null,
    boletoUrl: null,
    checkoutUrl: null,
    isLoading: false,
    error: null,
  })

  // ── Fetch Dados ────────────────────────────────────────────────────────────
  const fetchFinanceiro = useCallback(async (ano: AnoFilter, force = false) => {
    const cacheKey = `${studentRef || 'all'}_${ano}`
    // 1. Se já está no cache local do browser e não forçou refresh, exibe imediatamente (0ms)
    const cached = cacheByYearRef.current[cacheKey]
    if (!force && cached) {
      setData(cached)
      setLoading(false)
      setError(null)
      setNotFound(false)
      return
    }

    // Cancela requisição anterior em voo para evitar sobreposição
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
    }
    const controller = new AbortController()
    abortControllerRef.current = controller

    setLoading(true)
    setError(null)
    setNotFound(false)

    try {
      const alunoQuery = studentRef ? `&alunoId=${encodeURIComponent(studentRef)}` : ''
      const forceQuery = force ? '&refresh=true' : ''
      const requestUrl = `/api/isaac/parcelas?ano=${ano}${alunoQuery}${forceQuery}`

      let res = await apiFetch(requestUrl, {
        signal: controller.signal,
      })
      let json = await parseJsonResponseSafely(res)

      // Se recebeu resposta não-JSON ou erro transitório de gateway no primeiro acesso (cold cache), tenta mais 1 vez
      if ((!json || [502, 503, 504].includes(res.status)) && !controller.signal.aborted) {
        await new Promise((r) => setTimeout(r, 800))
        if (!controller.signal.aborted) {
          res = await apiFetch(requestUrl, {
            signal: controller.signal,
          })
          json = await parseJsonResponseSafely(res)
        }
      }

      if (res.status === 404 && json?.notFound) {
        setNotFound(true)
        setData(null)
        return
      }

      if (!res.ok) {
        if ([502, 503, 504].includes(res.status)) {
          throw new Error('O servidor demorou para responder ao consultar as faturas. Toque em Tentar Novamente.')
        }
        throw new Error(json?.error || 'Não foi possível carregar as informações financeiras.')
      }

      if (!json || typeof json !== 'object') {
        throw new Error('Não foi possível ler os dados financeiros no momento. Toque em Tentar Novamente.')
      }

      cacheByYearRef.current[cacheKey] = json
      setData(json)
    } catch (err: any) {
      if (err?.name !== 'AbortError' && !controller.signal.aborted) {
        const msg = typeof err?.message === 'string' ? err.message : ''
        setError(
          !msg || /expected pattern/i.test(msg)
            ? 'Não foi possível carregar as informações financeiras. Toque em Tentar Novamente.'
            : msg
        )
      }
    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false)
      }
    }
  }, [studentRef])

  const hasLoadedStudent = Boolean(currentStudent?.id)

  useEffect(() => {
    if (isLoadingProfile && !hasLoadedStudent) {
      return
    }
    if (!userAccessRole?.isFin) {
      setLoading(false)
      return
    }

    fetchFinanceiro(selectedAno)
    const handlePullRefresh = () => {
      fetchFinanceiro(selectedAno, true)
    }
    window.addEventListener('ad:pull-to-refresh', handlePullRefresh)
    return () => {
      window.removeEventListener('ad:pull-to-refresh', handlePullRefresh)
      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
      }
    }
  }, [fetchFinanceiro, selectedAno, userAccessRole?.isFin, isLoadingProfile, hasLoadedStudent])

  // Fecha dropdown do ano ao clicar fora
  useEffect(() => {
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      if (yearDropdownRef.current && !yearDropdownRef.current.contains(event.target as Node)) {
        setIsYearDropdownOpen(false)
      }
    }
    if (isYearDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside)
      document.addEventListener('touchstart', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('touchstart', handleClickOutside)
    }
  }, [isYearDropdownOpen])

  // Lista única de alunos e contagens pré-computadas em passagem única O(N)
  const { uniqueStudents, studentInvoiceCounts } = useMemo(() => {
    const byStudent = new Map<string, number>()
    let total = 0
    if (data?.parcelas) {
      for (const p of data.parcelas) {
        const isActive = p.status !== 'CANCELED' || p.valorPago > 0
        if (isActive) total++
        if (p.aluno) {
          if (!byStudent.has(p.aluno)) byStudent.set(p.aluno, 0)
          if (isActive) byStudent.set(p.aluno, (byStudent.get(p.aluno) || 0) + 1)
        }
      }
    }
    return {
      uniqueStudents: Array.from(byStudent.keys()),
      studentInvoiceCounts: { total, byStudent },
    }
  }, [data])

  // Lista estruturada de alunos para a Declaração de IRPF (computada apenas quando modal abre)
  const alunosOptions = useMemo(() => {
    if (!irpfModalOpen) return []
    const map = new Map<string, { id?: string; nome: string; turma?: string }>()

    // 1. Inclui todos os alunos vinculados ao responsável (da sessão/família)
    if (meusAlunos && Array.isArray(meusAlunos)) {
      for (const a of meusAlunos) {
        if (!a?.nome) continue
        const key = a.nome.trim().toLowerCase()
        map.set(key, {
          id: a.id ? String(a.id) : undefined,
          nome: a.nome,
          turma: a.turma_nome || a.turmaNome || a.turma || '',
        })
      }
    }

    // 2. Inclui o aluno ativo na sessão se disponível
    if (currentStudent?.nome) {
      const key = currentStudent.nome.trim().toLowerCase()
      if (!map.has(key)) {
        map.set(key, {
          id: currentStudent.id ? String(currentStudent.id) : undefined,
          nome: currentStudent.nome,
          turma: currentStudent.turma_nome || currentStudent.turma || '',
        })
      }
    }

    // 3. Inclui os alunos retornados pelas faturas do Isaac
    if (data?.parcelas) {
      for (const p of data.parcelas) {
        if (!p.aluno) continue
        const key = p.aluno.trim().toLowerCase()
        if (!map.has(key)) {
          map.set(key, {
            id: p.alunoId,
            nome: p.aluno,
            turma: p.descricao?.split('-')?.[1]?.trim() || '',
          })
        }
      }
    }

    return Array.from(map.values())
  }, [irpfModalOpen, data, currentStudent, meusAlunos])

  // ── Filtro de Faturas ──────────────────────────────────────────────────────
  const filteredList = useMemo(() => {
    if (!data?.parcelas) return []

    let items = data.parcelas

    // Filtro por Tab
    if (activeTab === 'emAberto') {
      items = items.filter((p) => p.status === 'OPEN' || p.status === 'OVERDUE' || checkIsOverdue(p))
    } else if (activeTab === 'pagas') {
      items = items.filter((p) => p.status === 'PAID')
    } else {
      items = items.filter((p) => p.status !== 'CANCELED' || p.valorPago > 0)
    }

    // Filtro por Aluno Específico
    if (selectedStudentFilter !== 'todos') {
      items = items.filter((p) => p.aluno === selectedStudentFilter)
    }

    // Deduplicação defensiva por ID
    const seen = new Set<string>()
    return items.filter((p) => {
      if (!p.id || seen.has(p.id)) return false
      seen.add(p.id)
      return true
    })
  }, [data, activeTab, selectedStudentFilter])

  // ── Abertura do Modal Pix ──────────────────────────────────────────────────
  const handleTriggerPix = useCallback((parcela: Parcela) => {
    const receivable = parcela.receivables?.[0]
    setPixModal({
      isOpen: true,
      parcela,
      pixCode: receivable?.pix_qr_code || null,
      boletoUrl: receivable?.bank_slip_url || null,
      checkoutUrl: receivable?.checkout_url || null,
      isLoading: false,
      error: receivable?.pix_qr_code || receivable?.checkout_url
        ? null
        : 'Código Pix em processamento ou não disponível para esta modalidade. Você também pode acessar o portal isaac ou consultar a secretaria da escola.',
    })
  }, [])

  // ── Permissão Geral da Instituição ──────────────────────────────────────────
  if (adConfig?.permissoes?.visualizarFinanceiro === false) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh', padding: 24 }}>
        <EmptyStateCard
          title="Acesso Financeiro Restrito"
          description="A visualização do painel financeiro está temporariamente suspensa para a sua conta pela instituição."
          icon={<CircleAlert size={48} style={{ color: '#ef4444', opacity: 0.8 }} />}
        />
      </div>
    )
  }

  // ── Carregamento do Perfil do Aluno e Vínculos ──────────────────────────────
  if (isLoadingProfile || (!currentStudent && !notFound)) {
    return (
      <div
        style={{
          maxWidth: 780,
          margin: '0 auto',
          padding: '40px 14px 120px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '45vh',
          gap: 16,
          fontFamily: 'Outfit, Inter, system-ui, sans-serif',
        }}
      >
        <style>{`
          @keyframes spin {
            to { transform: rotate(360deg); }
          }
        `}</style>
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: '50%',
            border: '3px solid #e2e8f0',
            borderTopColor: '#4f46e5',
            animation: 'spin 0.8s linear infinite',
          }}
        />
        <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: '#64748b' }}>
          Carregando informações financeiras...
        </p>
      </div>
    )
  }

  // ── Acesso Restrito: Usuário Não é Responsável Financeiro ───────────────────
  if (userAccessRole && !userAccessRole.isFin) {
    return (
      <RestrictedFinancialAccessView
        currentStudent={currentStudent}
        userAccessRole={userAccessRole}
        adConfig={adConfig}
        studentRef={studentRef}
        router={router}
      />
    )
  }

  const ANOS: AnoFilter[] = anosDisponiveis

  return (
    <div
      style={{
        maxWidth: 780,
        margin: '0 auto',
        padding: '10px 14px 120px',
        fontFamily: 'Outfit, Inter, system-ui, sans-serif',
      }}
    >
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.45; }
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        @media (max-width: 480px) {
          .hide-on-mobile { display: none !important; }
        }
      `}</style>

      {/* ── HEADER CARD UNIFICADO & ULTRA MODERNO ─────────────────────────────── */}
      <div
        className="no-print"
        style={{
          background: 'linear-gradient(180deg, rgba(255, 255, 255, 0.98) 0%, rgba(248, 250, 252, 0.96) 100%)',
          borderRadius: 22,
          border: '1.5px solid rgba(226, 232, 240, 0.85)',
          padding: '16px',
          marginBottom: 16,
          boxShadow: '0 10px 24px -6px rgba(15, 23, 42, 0.06), 0 4px 10px rgba(0, 0, 0, 0.02)',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          position: 'relative',
        }}
      >
        {/* Linha 1: Título / Identidade + Ação IRPF */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          {/* Lado Esquerdo: Ícone + Título + Tag isaac */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 12px rgba(79, 70, 229, 0.22)',
                color: '#ffffff',
                flexShrink: 0,
              }}
            >
              <Wallet size={20} />
            </div>

            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'nowrap' }}>
                <h1
                  style={{
                    margin: 0,
                    fontSize: 18,
                    fontWeight: 900,
                    color: '#0f172a',
                    fontFamily: 'Outfit, sans-serif',
                    letterSpacing: '-0.02em',
                    lineHeight: 1.2,
                    whiteSpace: 'nowrap',
                  }}
                >
                  Financeiro
                </h1>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    color: '#4f46e5',
                    background: '#eef2ff',
                    border: '1px solid #c7d2fe',
                    padding: '1px 6px',
                    borderRadius: 6,
                    letterSpacing: 0.2,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  isaac
                </span>
              </div>
              <p
                style={{
                  margin: '2px 0 0',
                  fontSize: 11.5,
                  color: '#64748b',
                  fontWeight: 500,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                Gestão de faturas e mensalidades escolares
              </p>
            </div>
          </div>

          {/* Lado Direito: Botão Declaração IRPF */}
          <button
            type="button"
            onClick={() => setIrpfModalOpen(true)}
            title="Gerar Declaração Anual de IRPF / Quitação de Débitos"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              height: 36,
              padding: '0 10px',
              borderRadius: 11,
              border: '1.5px solid #c7d2fe',
              background: 'linear-gradient(135deg, #eef2ff 0%, #e0e7ff 100%)',
              color: '#4338ca',
              fontWeight: 800,
              fontSize: 11.5,
              cursor: 'pointer',
              boxShadow: '0 2px 6px rgba(79, 70, 229, 0.1)',
              transition: 'transform 0.15s ease',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <FileText size={14} color="#4f46e5" strokeWidth={2.4} />
            <span><span className="hide-on-mobile">Declaração </span>IRPF</span>
            <span
              style={{
                fontSize: 9,
                fontWeight: 900,
                background: '#4f46e5',
                color: '#ffffff',
                padding: '1px 5px',
                borderRadius: 4,
                letterSpacing: 0.3,
              }}
            >
              PDF
            </span>
          </button>
        </div>

        {/* Linha 2: Seletor de Ano (Full Width) + Botão Atualizar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* Seletor de Ano */}
          <div ref={yearDropdownRef} style={{ position: 'relative', flex: 1, minWidth: 0 }}>
            <div
              onClick={() => setIsYearDropdownOpen((prev) => !prev)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setIsYearDropdownOpen((prev) => !prev)
                }
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                height: 44,
                padding: '0 12px',
                borderRadius: 14,
                border: isYearDropdownOpen ? '1.5px solid #4f46e5' : '1.5px solid #e2e8f0',
                background: '#ffffff',
                cursor: 'pointer',
                boxShadow: isYearDropdownOpen
                  ? '0 4px 14px rgba(79, 70, 229, 0.15)'
                  : '0 2px 6px rgba(15, 23, 42, 0.03)',
                transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                userSelect: 'none',
                boxSizing: 'border-box',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    background: 'linear-gradient(135deg, #e0e7ff 0%, #c7d2fe 100%)',
                    color: '#4338ca',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <CalendarDays size={14} strokeWidth={2.3} />
                </div>

                <span style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', whiteSpace: 'nowrap' }}>
                  Ano {selectedAno}
                </span>

                {selectedAno === anoVigente && (
                  <span
                    style={{
                      fontSize: 9.5,
                      fontWeight: 800,
                      color: '#059669',
                      background: '#ecfdf5',
                      border: '1px solid #a7f3d0',
                      padding: '1px 6px',
                      borderRadius: 6,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    Vigente
                  </span>
                )}
              </div>

              <ChevronDown
                size={15}
                color={isYearDropdownOpen ? '#4f46e5' : '#94a3b8'}
                strokeWidth={2.5}
                style={{
                  transform: isYearDropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                  flexShrink: 0,
                }}
              />
            </div>

            {/* Menu Suspenso da Lista Ultra Moderna */}
            {isYearDropdownOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  right: 0,
                  marginTop: 6,
                  background: '#ffffff',
                  border: '1.5px solid #e2e8f0',
                  borderRadius: 14,
                  padding: 6,
                  boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.12), 0 4px 10px rgba(0, 0, 0, 0.04)',
                  zIndex: 60,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  maxHeight: 280,
                  overflowY: 'auto',
                  animation: 'adFadeIn 0.12s ease',
                }}
              >
                {ANOS.map((ano) => {
                  const isSelected = selectedAno === ano
                  const isCurrent = ano === anoVigente

                  return (
                    <div
                      key={ano}
                      onClick={() => {
                        hasUserSelectedAnoRef.current = true
                        setSelectedAno(ano)
                        setIsYearDropdownOpen(false)
                      }}
                      style={{
                        padding: '8px 12px',
                        borderRadius: 10,
                        border: isSelected ? '1.5px solid #c7d2fe' : '1.5px solid transparent',
                        background: isSelected ? '#f5f3ff' : '#ffffff',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        transition: 'background-color 0.15s ease',
                      }}
                      onMouseEnter={(e) => {
                        if (!isSelected) e.currentTarget.style.background = '#f8fafc'
                      }}
                      onMouseLeave={(e) => {
                        if (!isSelected) e.currentTarget.style.background = '#ffffff'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 8,
                            background: isSelected ? '#4f46e5' : '#f1f5f9',
                            color: isSelected ? '#ffffff' : '#475569',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 11,
                            fontWeight: 800,
                          }}
                        >
                          {ano.slice(-2)}
                        </div>

                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span
                              style={{
                                fontSize: 13,
                                fontWeight: 800,
                                color: isSelected ? '#4338ca' : '#0f172a',
                              }}
                            >
                              Ano Letivo {ano}
                            </span>
                            {isCurrent && (
                              <span
                                style={{
                                  fontSize: 9.5,
                                  fontWeight: 800,
                                  color: '#059669',
                                  background: '#ecfdf5',
                                  border: '1px solid #a7f3d0',
                                  padding: '1px 5px',
                                  borderRadius: 5,
                                }}
                              >
                                Vigente
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {isSelected && <CheckCircle2 size={16} color="#4f46e5" />}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Botão Atualizar */}
          <button
            onClick={() => fetchFinanceiro(selectedAno, true)}
            disabled={loading}
            title="Atualizar dados em tempo real"
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              background: '#ffffff',
              border: '1.5px solid #e2e8f0',
              color: '#475569',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: loading ? 'not-allowed' : 'pointer',
              boxShadow: '0 2px 6px rgba(15, 23, 42, 0.03)',
              transition: 'all 0.2s',
              flexShrink: 0,
              boxSizing: 'border-box',
            }}
          >
            <RefreshCw size={15} style={{ animation: loading ? 'spin 0.8s linear infinite' : 'none' }} />
          </button>
        </div>

        {/* Linha 3: Status de Saúde Financeira */}
        {!loading && data && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '9px 12px',
              borderRadius: 12,
              background: data.summary.isAdimplente ? '#f0fdf4' : '#fef2f2',
              border: `1.5px solid ${data.summary.isAdimplente ? '#bbf7d0' : '#fecaca'}`,
              gap: 8,
              flexWrap: 'nowrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, overflow: 'hidden' }}>
              <div
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  background: data.summary.isAdimplente ? '#10b981' : '#ef4444',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#ffffff',
                  flexShrink: 0,
                  boxShadow: `0 2px 6px ${data.summary.isAdimplente ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.25)'}`,
                }}
              >
                {data.summary.isAdimplente ? (
                  <CheckCircle2 size={13} strokeWidth={3} />
                ) : (
                  <AlertTriangle size={13} strokeWidth={3} />
                )}
              </div>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: data.summary.isAdimplente ? '#15803d' : '#b91c1c',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {data.summary.isAdimplente
                  ? `Situação Regularizada em ${selectedAno}`
                  : `Atenção: ${data.summary.quantidadeVencidas} fatura(s) vencida(s)`}
              </span>
            </div>

            <span
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                color: data.summary.isAdimplente ? '#15803d' : '#b91c1c',
                background: '#ffffff',
                padding: '2.5px 8px',
                borderRadius: 100,
                border: `1px solid ${data.summary.isAdimplente ? '#bbf7d0' : '#fecaca'}`,
                whiteSpace: 'nowrap',
                flexShrink: 0,
                boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
              }}
            >
              {data.summary.isAdimplente ? '✓ Contas em Dia' : '! Pendências'}
            </span>
          </div>
        )}
      </div>

      {/* ── Loading Skeleton ─────────────────────────────────────────────────── */}
      {loading && <FinancialSkeletonLoader />}

      {/* ── Error Screen ─────────────────────────────────────────────────────── */}
      {!loading && error && (
        <div
          style={{
            background: '#ffffff',
            border: '1.5px solid #fecaca',
            borderRadius: 20,
            padding: '24px 18px',
            textAlign: 'center',
            boxShadow: '0 6px 16px rgba(220, 38, 38, 0.05)',
          }}
        >
          <AlertCircle size={28} color="#dc2626" style={{ margin: '0 auto 10px' }} />
          <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a', marginBottom: 4 }}>
            Erro ao Carregar Faturas
          </div>
          <div style={{ fontSize: 12.5, color: '#64748b', marginBottom: 16, lineHeight: 1.4 }}>
            {error}
          </div>
          <button
            onClick={() => fetchFinanceiro(selectedAno)}
            style={{
              padding: '10px 20px',
              borderRadius: 12,
              border: 'none',
              background: '#4f46e5',
              color: '#ffffff',
              fontSize: 13,
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <RefreshCw size={13} /> Tentar Novamente
          </button>
        </div>
      )}

      {/* ── Not Found ────────────────────────────────────────────────────────── */}
      {!loading && notFound && (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '45vh', padding: 16 }}>
          <EmptyStateCard
            title="Vínculo Financeiro Não Encontrado"
            description="Não encontramos o responsável financeiro vinculado à sua conta. Solicite a atualização na secretaria da escola."
            icon={<Wallet size={40} style={{ color: '#4f46e5', opacity: 0.7 }} />}
          />
        </div>
      )}

      {/* ── Conteúdo Carregado ───────────────────────────────────────────────── */}
      {!loading && !error && !notFound && data && (
        <div style={{ animation: 'adFadeIn 0.2s ease' }}>

          {/* ── CARD DE DÉBITO TOTAL EM ATRASO (Renderizado APENAS quando houver pendências) ── */}
          {Boolean((data.summary.quantidadeVencidas ?? 0) > 0 || (data.summary.totalVencido ?? 0) > 0) && (
            <div
              style={{
                background: 'linear-gradient(145deg, #1e1b4b 0%, #450a0a 100%)',
                borderRadius: 22,
                padding: '18px',
                marginBottom: 14,
                boxShadow: '0 10px 24px -4px rgba(220, 38, 38, 0.22)',
                color: '#ffffff',
                position: 'relative',
                overflow: 'hidden',
                border: '1.5px solid rgba(248, 113, 113, 0.3)',
              }}
            >
              {/* Efeito Glow Vermelho */}
              <div
                style={{
                  position: 'absolute',
                  top: -40,
                  right: -40,
                  width: 140,
                  height: 140,
                  borderRadius: '50%',
                  background: 'radial-gradient(circle, rgba(239, 68, 68, 0.35) 0%, transparent 70%)',
                  pointerEvents: 'none',
                }}
              />

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: '#ef4444',
                      boxShadow: '0 0 8px #ef4444',
                    }}
                  />
                  <span style={{ fontSize: 11, fontWeight: 900, textTransform: 'uppercase', color: '#fca5a5', letterSpacing: 0.6 }}>
                    Débito Total em Atraso
                  </span>
                </div>

                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    background: 'rgba(239, 68, 68, 0.2)',
                    border: '1px solid rgba(239, 68, 68, 0.4)',
                    color: '#fca5a5',
                    padding: '3px 9px',
                    borderRadius: 8,
                  }}
                >
                  {data.summary.quantidadeVencidas} Fatura(s) Vencida(s)
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                <div style={{ fontSize: 26, fontWeight: 900, color: '#ffffff', letterSpacing: '-0.03em' }}>
                  {data.summary.totalVencidoFormatado || `R$ ${((data.summary.totalVencido || 0) / 100).toFixed(2).replace('.', ',')}`}
                </div>
                <div style={{ fontSize: 11.5, color: '#fca5a5', fontWeight: 700 }}>
                  Exercício {selectedAno}
                </div>
              </div>

              <div style={{ fontSize: 12, color: '#fecaca', fontWeight: 500, marginBottom: 14, lineHeight: 1.4 }}>
                Existem parcelas com vencimento expirado. Regularize suas pendências para evitar encargos adicionais.
              </div>

              {/* Botão de Ação Rápida -> Redireciona diretamente para o Portal Isaac */}
              <a
                href="https://meu.olaisaac.io/auth"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  width: '100%',
                  padding: '13px 16px',
                  borderRadius: 14,
                  border: 'none',
                  background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                  color: '#ffffff',
                  fontSize: 14,
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  boxShadow: '0 4px 14px rgba(220, 38, 38, 0.4)',
                  textDecoration: 'none',
                }}
              >
                <ExternalLink size={16} />
                Regularizar Débito
              </a>
            </div>
          )}

          {/* ── Sub-Métricas: A Vencer e Total Liquidado (2 Colunas Compactas) ── */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 10,
              marginBottom: 16,
            }}
          >
            {/* A Vencer */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: 18,
                border: '1.5px solid #edf2f7',
                padding: '12px 14px',
                boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: '#64748b', letterSpacing: 0.4 }}>
                  A Vencer
                </span>
                <Clock size={13} color="#d97706" />
              </div>
              <div style={{ fontSize: 17, fontWeight: 900, color: '#0f172a', letterSpacing: '-0.02em' }}>
                {data.summary.totalEmAbertoFormatado}
              </div>
              <div style={{ fontSize: 10.5, color: '#64748b', fontWeight: 600, marginTop: 2 }}>
                {data.summary.quantidadeEmAberto} a vencer
              </div>
            </div>

            {/* Total Liquidado */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: 18,
                border: '1.5px solid #edf2f7',
                padding: '12px 14px',
                boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: '#64748b', letterSpacing: 0.4 }}>
                  Total Pago
                </span>
                <FileCheck2 size={13} color="#059669" />
              </div>
              <div style={{ fontSize: 17, fontWeight: 900, color: '#059669', letterSpacing: '-0.02em' }}>
                {data.summary.totalPagoFormatado}
              </div>
              <div style={{ fontSize: 10.5, color: '#64748b', fontWeight: 600, marginTop: 2 }}>
                {data.summary.quantidadePagas} quitada(s)
              </div>
            </div>
          </div>

          {/* ── Toolbar: Tabs de Status + Seletor de Alunos Moderno ────────────── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
            {/* Tabs de Status: A Vencer / Pagas / Todas */}
            <div
              style={{
                display: 'flex',
                background: '#f1f5f9',
                padding: 3,
                borderRadius: 14,
                border: '1px solid #e2e8f0',
                gap: 2,
              }}
            >
              {[
                { key: 'emAberto' as TabKey, label: 'A Vencer', count: data.summary.quantidadeEmAberto },
                { key: 'pagas' as TabKey, label: 'Pagas', count: data.summary.quantidadePagas },
                {
                  key: 'todas' as TabKey,
                  label: 'Todas',
                  count: studentInvoiceCounts.total,
                },
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  style={{
                    flex: 1,
                    padding: '7px 4px',
                    borderRadius: 11,
                    border: 'none',
                    background: activeTab === tab.key ? '#ffffff' : 'transparent',
                    color: activeTab === tab.key ? '#0f172a' : '#64748b',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                    boxShadow: activeTab === tab.key ? '0 1px 4px rgba(0,0,0,0.06)' : 'none',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <span>{tab.label}</span>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      background: activeTab === tab.key ? '#e0e7ff' : '#e2e8f0',
                      color: activeTab === tab.key ? '#4f46e5' : '#64748b',
                      padding: '1px 5px',
                      borderRadius: 100,
                    }}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            {/* ── SELETOR DE ALUNOS ULTRA MODERNO (Exibido quando houver mais de 1 aluno) ── */}
            {uniqueStudents.length > 1 && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  overflowX: 'auto',
                  padding: '4px 2px',
                  scrollbarWidth: 'none',
                  WebkitOverflowScrolling: 'touch',
                }}
              >
                {/* Botão: Todos os Filhos */}
                <button
                  type="button"
                  onClick={() => setSelectedStudentFilter('todos')}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 14,
                    border: selectedStudentFilter === 'todos' ? '1.5px solid #4f46e5' : '1.5px solid #e2e8f0',
                    background: selectedStudentFilter === 'todos' ? 'linear-gradient(135deg, #4f46e5 0%, #4338ca 100%)' : '#ffffff',
                    color: selectedStudentFilter === 'todos' ? '#ffffff' : '#334155',
                    fontSize: 12.5,
                    fontWeight: 800,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    boxShadow: selectedStudentFilter === 'todos' ? '0 4px 12px rgba(79, 70, 229, 0.25)' : '0 1px 3px rgba(0,0,0,0.02)',
                    transition: 'background 0.15s ease, color 0.15s ease, border-color 0.15s ease',
                  }}
                >
                  <Users size={14} color={selectedStudentFilter === 'todos' ? '#ffffff' : '#64748b'} />
                  <span>Todos os Alunos</span>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 800,
                      background: selectedStudentFilter === 'todos' ? 'rgba(255, 255, 255, 0.25)' : '#f1f5f9',
                      color: selectedStudentFilter === 'todos' ? '#ffffff' : '#64748b',
                      padding: '1px 6px',
                      borderRadius: 100,
                    }}
                  >
                    {studentInvoiceCounts.total}
                  </span>
                </button>

                {/* Botões Individuais de cada Aluno */}
                {uniqueStudents.map((stName) => {
                  const isSelected = selectedStudentFilter === stName
                  const studentInvoiceCount = studentInvoiceCounts.byStudent.get(stName) || 0
                  const initials = stName
                    .split(' ')
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((n) => n[0])
                    .join('')
                    .toUpperCase()

                  return (
                    <button
                      type="button"
                      key={stName}
                      onClick={() => setSelectedStudentFilter(stName)}
                      style={{
                        padding: '6px 14px 6px 8px',
                        borderRadius: 14,
                        border: isSelected ? '1.5px solid #4f46e5' : '1.5px solid #e2e8f0',
                        background: isSelected ? 'linear-gradient(135deg, #4f46e5 0%, #4338ca 100%)' : '#ffffff',
                        color: isSelected ? '#ffffff' : '#334155',
                        fontSize: 12.5,
                        fontWeight: 800,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        boxShadow: isSelected ? '0 4px 12px rgba(79, 70, 229, 0.25)' : '0 1px 3px rgba(0,0,0,0.02)',
                        transition: 'background 0.15s ease, color 0.15s ease, border-color 0.15s ease',
                      }}
                    >
                      {/* Avatar com Iniciais */}
                      <span
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 8,
                          background: isSelected ? 'rgba(255, 255, 255, 0.25)' : '#e0e7ff',
                          color: isSelected ? '#ffffff' : '#4f46e5',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 10,
                          fontWeight: 900,
                        }}
                      >
                        {initials}
                      </span>
                      <span>{stName}</span>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          background: isSelected ? 'rgba(255, 255, 255, 0.25)' : '#f1f5f9',
                          color: isSelected ? '#ffffff' : '#64748b',
                          padding: '1px 6px',
                          borderRadius: 100,
                        }}
                      >
                        {studentInvoiceCount}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* ── Lista de Faturas (Cards com Badge do Aluno) ──────────────────── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filteredList.length === 0 ? (
              <div
                style={{
                  background: '#ffffff',
                  border: '1.5px dashed #cbd5e1',
                  borderRadius: 20,
                  padding: '36px 18px',
                  textAlign: 'center',
                  animation: 'adFadeIn 0.15s ease',
                }}
              >
                <Receipt size={32} color="#94a3b8" style={{ margin: '0 auto 8px', opacity: 0.6 }} />
                <div style={{ fontSize: 14.5, fontWeight: 800, color: '#334155', marginBottom: 4 }}>
                  Nenhuma fatura encontrada
                </div>
                <div style={{ fontSize: 12, color: '#64748b' }}>
                  {selectedStudentFilter !== 'todos'
                    ? `Nenhuma fatura encontrada para ${selectedStudentFilter}.`
                    : activeTab === 'emAberto'
                    ? `Não existem faturas a vencer para ${selectedAno}.`
                    : `Nenhum registro para esta seleção em ${selectedAno}.`}
                </div>
              </div>
            ) : (
              filteredList.map((parcela) => (
                <MobileInvoiceCard
                  key={parcela.id}
                  parcela={parcela}
                  onOpenPix={handleTriggerPix}
                />
              ))
            )}
          </div>

          {/* Rodapé de Confiança */}
          <div
            style={{
              marginTop: 20,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '10px 14px',
              fontSize: 11.5,
              color: '#64748b',
              fontWeight: 600,
            }}
          >
            <ShieldCheck size={14} color="#10b981" />
            <span>Dados financeiros integrados com a plataforma isaac.</span>
          </div>
        </div>
      )}

      {/* ── Modal de Pagamento Pix ───────────────────────────────────────────── */}
      {pixModal.parcela && (
        <PixBottomSheet
          isOpen={pixModal.isOpen}
          onClose={() => setPixModal((prev) => ({ ...prev, isOpen: false }))}
          pixCode={pixModal.pixCode}
          boletoUrl={pixModal.boletoUrl}
          checkoutUrl={pixModal.checkoutUrl}
          valor={
            pixModal.parcela.status === 'PAID'
               ? pixModal.parcela.valorPagoFormatado
              : pixModal.parcela.valorFormatado
          }
          descricao={pixModal.parcela.descricao}
          vencimento={pixModal.parcela.vencimento}
          aluno={pixModal.parcela.aluno}
          isLoading={pixModal.isLoading}
          error={pixModal.error}
        />
      )}

      {/* ── Modal de Declaração de IRPF ─────────────────────────────────────── */}
      {irpfModalOpen && (
        <DeclaracaoIrpfModal
          isOpen={irpfModalOpen}
          onClose={() => setIrpfModalOpen(false)}
          alunos={alunosOptions}
          currentAno={selectedAno}
          anoVigente={anoVigente}
          availableYears={ANOS}
          responsavelId={data?.guardianId}
        />
      )}
    </div>
  )
}

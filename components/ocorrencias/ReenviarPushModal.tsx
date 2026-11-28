'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  Info,
  Loader2,
  Mail,
  Send,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { gerarHtmlAvisoOcorrenciaEmail } from '@/lib/utils/ocorrenciaEmailTemplate'

export type OcorrenciaResendAudience = 'familia' | 'colaboradores' | 'ambos'
export type OcorrenciaDeliveryChannel = 'push' | 'push_and_email_fallback' | 'email'

interface GuardianDiagnostic {
  id: string
  nome: string
  parentesco: string
  email: string | null
  hasValidEmail: boolean
  respPedagogico: boolean
  respFinanceiro: boolean
  hasActiveDevice: boolean
  deviceCount: number
  devices: Array<{ id: string; type: string }>
}

interface ColabDiagnostic {
  id: string
  nome: string
  cargo: string
  hasActiveDevice: boolean
  devices: string[]
}

interface DiagnosticResponse {
  ok: boolean
  ocorrencia: {
    id: string
    alunoId: string
    alunoNome: string
    friendlyAlunoNome: string
    alunoAtivo?: boolean
    alunoStatus?: string
    turmaNome: string
    data: string
    ciencia_responsavel: boolean
    responsavel: string
  }
  family: {
    guardians: GuardianDiagnostic[]
    totalGuardians: number
    activeDeviceGuardians: number
    totalActiveDevices: number
    emailFallbackEligibleCount: number
    guardiansWithEmailCount: number
    hasTargets: boolean
  }
  colaboradores: {
    enabled: boolean
    totalSelected: number
    activeDevicesUsers: number
    totalActiveDevices: number
    users: ColabDiagnostic[]
  }
  globalConfig: {
    pushOcorrenciasEnabled: boolean
    emailConfigured: boolean
    paused: boolean
    pauseReason: string | null
    isStudentExemptFromPause: boolean
  }
  push_historico: any[]
  cooldownSeconds: Record<OcorrenciaResendAudience, number>
}

interface ReenviarPushModalProps {
  isOpen: boolean
  ocorrencia: any | null
  currentUserName?: string
  onClose: () => void
  onSuccess?: (updatedHistorico: any[], responseData: any) => void
}

const QUICK_SUGGESTIONS = [
  'Por favor, acesse a Agenda Digital para confirmar ciência.',
  'Solicitamos atenção e confirmação de leitura pela família.',
  'Coordenação à disposição para alinhamento sobre este registro.',
]

function formatDateTimeBR(iso?: string | null): string {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    })
  } catch {
    return String(iso)
  }
}

function formatDateBR(dateStr?: string): string {
  if (!dateStr) return ''
  const trimmed = String(dateStr).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-')
    return `${d}/${m}/${y}`
  }
  return trimmed
}

export default function ReenviarPushModal({
  isOpen,
  ocorrencia,
  onClose,
  onSuccess,
}: ReenviarPushModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideRef = useRef(false)
  const titleId = useId()

  const [audience, setAudience] = useState<OcorrenciaResendAudience>('familia')
  const [deliveryChannel, setDeliveryChannel] = useState<OcorrenciaDeliveryChannel>('push')
  const [showEmailPreview, setShowEmailPreview] = useState(false)
  const [customMessage, setCustomMessage] = useState('')
  const [selectedGuardianIds, setSelectedGuardianIds] = useState<string[]>([])
  const [isLoadingDiag, setIsLoadingDiag] = useState(false)
  const [diag, setDiag] = useState<DiagnosticResponse | null>(null)
  const [diagError, setDiagError] = useState<string | null>(null)
  const [isSending, setIsSending] = useState(false)
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error'
    text: string
  } | null>(null)
  const [cooldowns, setCooldowns] = useState<Record<OcorrenciaResendAudience, number>>({
    familia: 0,
    colaboradores: 0,
    ambos: 0,
  })

  const ocorrenciaId = ocorrencia?.id ? String(ocorrencia.id) : ''

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (isOpen && ocorrenciaId) {
      if (!dialog.open) {
        try {
          dialog.showModal()
        } catch {
          // ignore
        }
      }
    } else if (dialog.open) {
      dialog.close()
    }
  }, [isOpen, ocorrenciaId])

  useEffect(() => {
    if (!isOpen || !ocorrenciaId) {
      setFeedback(null)
      setDiagError(null)
      setShowEmailPreview(false)
      return
    }

    let cancelled = false
    setAudience('familia')
    setDeliveryChannel('push')
    setShowEmailPreview(false)
    setCustomMessage('')
    setFeedback(null)
    setDiagError(null)
    setDiag(null)
    setSelectedGuardianIds([])
    setIsLoadingDiag(true)

    apiFetch(`/api/ocorrencias/reenviar-push?id=${encodeURIComponent(ocorrenciaId)}`, {
      cache: 'no-store',
    })
      .then(async res => {
        const json = await res.json().catch(() => ({}))
        if (!res.ok) {
          throw new Error(json?.error || 'Não foi possível carregar os destinatários.')
        }
        return json as DiagnosticResponse
      })
      .then(data => {
        if (cancelled) return
        setDiag(data)
        const allGuardianIds = (data.family?.guardians || []).map(g => g.id)
        setSelectedGuardianIds(allGuardianIds)

        // Sugere automaticamente fallback por e-mail se houver responsáveis sem aparelho push ativo
        if (
          data.family?.emailFallbackEligibleCount > 0 &&
          data.globalConfig?.emailConfigured
        ) {
          setDeliveryChannel(
            data.family.activeDeviceGuardians === 0 ? 'email' : 'push_and_email_fallback'
          )
        } else {
          setDeliveryChannel('push')
        }

        if (data.cooldownSeconds) {
          setCooldowns({
            familia: Number(data.cooldownSeconds.familia || 0),
            colaboradores: Number(data.cooldownSeconds.colaboradores || 0),
            ambos: Number(data.cooldownSeconds.ambos || 0),
          })
        }
      })
      .catch(err => {
        if (cancelled) return
        setDiagError(err?.message || 'Erro ao consultar dispositivos e destinatários.')
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDiag(false)
      })

    return () => {
      cancelled = true
    }
  }, [isOpen, ocorrenciaId])

  useEffect(() => {
    const hasActiveCooldown =
      cooldowns.familia > 0 || cooldowns.colaboradores > 0 || cooldowns.ambos > 0
    if (!isOpen || !hasActiveCooldown) return

    const timer = setInterval(() => {
      setCooldowns(prev => ({
        familia: Math.max(0, prev.familia - 1),
        colaboradores: Math.max(0, prev.colaboradores - 1),
        ambos: Math.max(0, prev.ambos - 1),
      }))
    }, 1000)

    return () => clearInterval(timer)
  }, [isOpen, cooldowns.familia, cooldowns.colaboradores, cooldowns.ambos])

  const friendlyAlunoName = useMemo(() => {
    if (diag?.ocorrencia?.friendlyAlunoNome) return diag.ocorrencia.friendlyAlunoNome
    const raw = String(ocorrencia?.alunoNome || '').trim()
    if (!raw) return 'o aluno'
    const parts = raw.split(/\s+/)
    return parts.slice(0, 2).join(' ')
  }, [diag?.ocorrencia?.friendlyAlunoNome, ocorrencia?.alunoNome])

  const turmaLabel =
    diag?.ocorrencia?.turmaNome || ocorrencia?.turmaNome || ocorrencia?.turma || ''
  const isConfirmed = Boolean(
    diag?.ocorrencia?.ciencia_responsavel ?? ocorrencia?.ciencia_responsavel
  )

  const guardians = diag?.family?.guardians || []
  const selectedGuardiansList = useMemo(
    () => guardians.filter(g => selectedGuardianIds.includes(g.id)),
    [guardians, selectedGuardianIds]
  )
  const selectedWithoutDeviceWithEmail = useMemo(
    () => selectedGuardiansList.filter(g => !g.hasActiveDevice && g.hasValidEmail),
    [selectedGuardiansList]
  )

  const previewContent = useMemo(() => {
    const trimmedCustom = customMessage.trim()
    if (audience === 'colaboradores') {
      return {
        title: '🔔 Lembrete: Ocorrência Escolar',
        body: trimmedCustom
          ? `${friendlyAlunoName}: ${trimmedCustom}`
          : `Lembrete: há uma ocorrência de ${friendlyAlunoName}${turmaLabel ? ` (${turmaLabel})` : ''} para acompanhamento. Toque para visualizar.`,
        routeHint: 'Ao tocar, abre o registro diretamente no painel escolar',
      }
    }

    return {
      title: isConfirmed
        ? '🔔 Reenvio: Aviso de Ocorrência'
        : '🔔 Lembrete: Ocorrência Aguardando Ciência',
      body: trimmedCustom
        ? `${friendlyAlunoName}: ${trimmedCustom}`
        : isConfirmed
          ? `Lembrete: confira o registro de ocorrência de ${friendlyAlunoName} na Agenda Digital. Toque para conferir.`
          : `Lembrete: há uma ocorrência de ${friendlyAlunoName} aguardando sua ciência. Toque para conferir.`,
      routeHint:
        audience === 'ambos'
          ? 'Responsáveis abrem na Agenda Digital • Equipe abre no painel escolar'
          : 'Ao tocar, abre esta ocorrência na Agenda Digital da família',
    }
  }, [audience, customMessage, friendlyAlunoName, isConfirmed, turmaLabel])

  const emailPreviewHtml = useMemo(() => {
    const firstFallback = selectedWithoutDeviceWithEmail[0] || selectedGuardiansList[0]
    const cleanAlunoId = diag?.ocorrencia?.alunoId || ocorrencia?.alunoId || ocorrencia?.aluno_id || '0'
    return gerarHtmlAvisoOcorrenciaEmail({
      nomeDestinatario: firstFallback?.nome || 'Responsável',
      alunoNome: diag?.ocorrencia?.alunoNome || ocorrencia?.alunoNome || friendlyAlunoName,
      turmaNome: turmaLabel || undefined,
      pendingCount: 1,
      latestData: diag?.ocorrencia?.data || ocorrencia?.data || '',
      ocorrenciaUrl: `https://impacto-edu.net/agenda-digital/${encodeURIComponent(String(cleanAlunoId))}/ocorrencias?id=${encodeURIComponent(ocorrenciaId)}`,
      customMessage: customMessage.trim() || undefined,
    })
  }, [
    selectedWithoutDeviceWithEmail,
    selectedGuardiansList,
    diag?.ocorrencia,
    ocorrencia,
    friendlyAlunoName,
    turmaLabel,
    ocorrenciaId,
    customMessage,
  ])

  const localHistorico: any[] = useMemo(() => {
    if (Array.isArray(diag?.push_historico)) return diag.push_historico
    if (Array.isArray(ocorrencia?.push_historico)) return ocorrencia.push_historico
    if (Array.isArray(ocorrencia?.dados?.push_historico)) return ocorrencia.dados.push_historico
    return []
  }, [diag?.push_historico, ocorrencia?.push_historico, ocorrencia?.dados?.push_historico])

  const activeCooldown = cooldowns[audience] || 0
  const hasMultipleGuardians = guardians.length > 1
  const isFamilyChannel = audience === 'familia' || audience === 'ambos'

  const isFamilyAudienceMissingTargets =
    diag !== null &&
    isFamilyChannel &&
    (!diag.family.hasTargets ||
      (guardians.length > 0 && selectedGuardianIds.length === 0))

  const isEmailOnlyMissingCandidates =
    diag !== null &&
    audience === 'familia' &&
    deliveryChannel === 'email' &&
    selectedWithoutDeviceWithEmail.length === 0

  const isColabAudienceMissingTargets =
    diag !== null &&
    audience === 'colaboradores' &&
    (!diag.colaboradores.enabled || diag.colaboradores.totalSelected === 0)

  const isBlockedByGlobalPause =
    diag?.globalConfig?.paused &&
    !diag?.globalConfig?.isStudentExemptFromPause &&
    audience === 'familia' &&
    deliveryChannel === 'push'

  const isDisabledByGlobalConfig =
    diag?.globalConfig?.pushOcorrenciasEnabled === false && deliveryChannel !== 'email'

  const isInactiveStudent = diag !== null && diag.ocorrencia?.alunoAtivo === false

  const canSubmit =
    !isSending &&
    !isLoadingDiag &&
    !isInactiveStudent &&
    activeCooldown === 0 &&
    !isFamilyAudienceMissingTargets &&
    !isEmailOnlyMissingCandidates &&
    !isColabAudienceMissingTargets &&
    !isDisabledByGlobalConfig

  const toggleGuardian = (gId: string) => {
    setSelectedGuardianIds(prev =>
      prev.includes(gId) ? prev.filter(id => id !== gId) : [...prev, gId]
    )
  }

  const handleClose = () => {
    if (isSending) return
    onClose()
  }

  const handleSend = async () => {
    if (!ocorrenciaId || !canSubmit) return

    setIsSending(true)
    setFeedback(null)

    try {
      const sendGuardianIds =
        isFamilyChannel &&
        guardians.length > 0 &&
        selectedGuardianIds.length < guardians.length
          ? selectedGuardianIds
          : undefined

      const res = await apiFetch('/api/ocorrencias/reenviar-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        skipRetry: true,
        body: JSON.stringify({
          id: ocorrenciaId,
          audience,
          deliveryChannel: isFamilyChannel ? deliveryChannel : 'push',
          emailOnlyWithoutDevice: true,
          customMessage: customMessage.trim() || undefined,
          selectedResponsavelIds: sendGuardianIds,
        }),
      })

      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        if (typeof data?.cooldownRemaining === 'number' && data.cooldownRemaining > 0) {
          setCooldowns(prev => ({ ...prev, [audience]: data.cooldownRemaining }))
        }
        const errMsg = data?.error || 'Não foi possível concluir o reenvio.'
        setFeedback({ type: 'error', text: errMsg })
        toast.error(errMsg)
        return
      }

      const nextHist = Array.isArray(data?.push_historico) ? data.push_historico : localHistorico
      setDiag(prev => (prev ? { ...prev, push_historico: nextHist } : prev))
      setCooldowns(prev => ({ ...prev, [audience]: 20 }))

      if (data?.noSubscribers) {
        setFeedback({ type: 'warning', text: data.message })
        toast.warning(data.message)
      } else {
        setFeedback({ type: 'success', text: data.message })
        toast.success(data.message)
      }

      onSuccess?.(nextHist, data)
    } catch (err: any) {
      const errMsg = err?.message || 'Erro de comunicação ao reenviar notificação.'
      setFeedback({ type: 'error', text: errMsg })
      toast.error(errMsg)
    } finally {
      setIsSending(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as any)}
      onClick={e => e.stopPropagation()}
      onPointerDown={e => {
        e.stopPropagation()
        if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) return
        const dialog = dialogRef.current
        if (!dialog) return
        const r = dialog.getBoundingClientRect()
        pressedOutsideRef.current =
          e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
      }}
      onPointerUp={e => {
        e.stopPropagation()
        if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) return
        const dialog = dialogRef.current
        if (!dialog) {
          pressedOutsideRef.current = false
          return
        }
        const r = dialog.getBoundingClientRect()
        const releasedOutside =
          e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
        if (pressedOutsideRef.current && releasedOutside) {
          handleClose()
        }
        pressedOutsideRef.current = false
      }}
      onCancel={e => {
        e.preventDefault()
        handleClose()
      }}
      onClose={() => {
        if (!isSending) onClose()
      }}
      style={{
        margin: 'auto',
        padding: 0,
        border: 'none',
        borderRadius: 22,
        width: 'min(95vw, 590px)',
        height: 'min(90dvh, 820px)',
        maxHeight: '90dvh',
        background: '#ffffff',
        boxShadow: '0 30px 70px -12px rgba(15, 23, 42, 0.35)',
        overflow: 'hidden',
        display: isOpen && ocorrenciaId ? 'flex' : 'none',
        flexDirection: 'column',
      }}
    >
      {isOpen && ocorrenciaId && (
        <>
          {/* Header */}
          <div
            style={{
              padding: '18px 22px',
              background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 13,
                  background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  boxShadow: '0 6px 16px rgba(245, 158, 11, 0.35)',
                }}
              >
                <BellRing size={20} color="#ffffff" />
              </div>
              <div style={{ minWidth: 0 }}>
                <h2
                  id={titleId}
                  style={{
                    margin: 0,
                    fontSize: 17,
                    fontWeight: 800,
                    fontFamily: 'Outfit, sans-serif',
                    color: '#ffffff',
                  }}
                >
                  Reenviar Notificação Push / E-mail
                </h2>
                <p
                  style={{
                    margin: '2px 0 0',
                    fontSize: 12,
                    color: 'rgba(255,255,255,0.82)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {diag?.ocorrencia?.alunoNome || ocorrencia?.alunoNome || 'Aluno'}
                  {turmaLabel ? ` • ${turmaLabel}` : ''}
                  {ocorrencia?.data ? ` • ${formatDateBR(ocorrencia.data)}` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={isSending}
              onClick={handleClose}
              aria-label="Fechar janela de reenvio"
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.18)',
                background: 'rgba(255,255,255,0.1)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: isSending ? 'not-allowed' : 'pointer',
                flexShrink: 0,
              }}
            >
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <div
            style={{
              padding: '18px 22px 22px 22px',
              overflowY: 'auto',
              overscrollBehavior: 'contain',
              flex: '1 1 0%',
              minHeight: 0,
              display: 'block',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {diagError && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{diagError}</span>
              </div>
            )}

            {isInactiveStudent && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  fontSize: 12,
                  fontWeight: 700,
                  lineHeight: 1.4,
                }}
              >
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  Aluno inativo ({diag?.ocorrencia?.alunoStatus || 'inativo'}): notificações push e
                  e-mails de ocorrências são enviados apenas para alunos ativos.
                </span>
              </div>
            )}

            {isConfirmed && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: '#ecfdf5',
                  border: '1px solid #a7f3d0',
                  color: '#065f46',
                  fontSize: 12,
                  fontWeight: 600,
                  lineHeight: 1.4,
                }}
              >
                <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1, color: '#059669' }} />
                <span>
                  A família já confirmou ciência desta ocorrência. Você ainda pode reenviar como
                  lembrete caso precise reforçar o contato.
                </span>
              </div>
            )}

            {isDisabledByGlobalConfig && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  fontSize: 12,
                  fontWeight: 600,
                  lineHeight: 1.4,
                }}
              >
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  As notificações push para ocorrências estão desativadas nas configurações da
                  Agenda Digital (você ainda pode enviar por E-mail).
                </span>
              </div>
            )}

            {diag?.globalConfig?.paused && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: diag.globalConfig.isStudentExemptFromPause ? '#eff6ff' : '#fffbeb',
                  border: diag.globalConfig.isStudentExemptFromPause
                    ? '1px solid #bfdbfe'
                    : '1px solid #fde68a',
                  color: diag.globalConfig.isStudentExemptFromPause ? '#1e40af' : '#92400e',
                  fontSize: 12,
                  fontWeight: 600,
                  lineHeight: 1.4,
                }}
              >
                <Info size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  {diag.globalConfig.isStudentExemptFromPause
                    ? 'O modo Pausa Global está ativo, mas este aluno está na lista de exceções e receberá o push normalmente.'
                    : `Modo Pausa Global de Notificações ativo${diag.globalConfig.pauseReason ? ` (${diag.globalConfig.pauseReason})` : ''}. Envios push serão silenciados (o envio por e-mail continua disponível).`}
                </span>
              </div>
            )}

            {/* Público-alvo */}
            <fieldset
              style={{
                border: 'none',
                margin: 0,
                padding: 0,
                minInlineSize: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <legend
                  style={{
                    padding: 0,
                    fontSize: 11.5,
                    fontWeight: 800,
                    color: '#334155',
                    textTransform: 'uppercase',
                    letterSpacing: 0.5,
                  }}
                >
                  Quem deve receber?
                </legend>
                {isLoadingDiag && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 11,
                      fontWeight: 600,
                      color: '#64748b',
                    }}
                  >
                    <Loader2 size={12} className="animate-spin" />
                    Verificando aparelhos...
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[
                  {
                    id: 'familia' as const,
                    title: 'Responsáveis do Aluno',
                    subtitle: diag
                      ? diag.family.totalGuardians === 0
                        ? 'Nenhum responsável vinculado encontrado no cadastro'
                        : `${diag.family.totalGuardians} responsável(is) • ${diag.family.totalActiveDevices} aparelho(s) ativo(s) • ${diag.family.emailFallbackEligibleCount} sem celular c/ e-mail`
                      : 'Reenvia o aviso de ocorrência para a família na Agenda Digital',
                    icon: <Smartphone size={16} />,
                    badge: diag
                      ? diag.family.activeDeviceGuardians > 0
                        ? { text: 'Push ativo', bg: '#dcfce7', color: '#166534' }
                        : diag.family.emailFallbackEligibleCount > 0
                          ? { text: 'Sem celular • E-mail', bg: '#e0e7ff', color: '#3730a3' }
                          : { text: 'Sem aparelho', bg: '#fef3c7', color: '#92400e' }
                      : null,
                  },
                  {
                    id: 'colaboradores' as const,
                    title: 'Equipe Escolar Configurada',
                    subtitle: diag
                      ? !diag.colaboradores.enabled
                        ? 'Push de ocorrências para equipe está pausado em Configurações'
                        : `${diag.colaboradores.totalSelected} colaborador(es) • ${diag.colaboradores.totalActiveDevices} aparelho(s) + alerta online`
                      : 'Notifica os colaboradores selecionados na aba Configurações',
                    icon: <Users size={16} />,
                    badge: diag
                      ? diag.colaboradores.enabled && diag.colaboradores.totalSelected > 0
                        ? { text: `${diag.colaboradores.totalSelected} sel.`, bg: '#eff6ff', color: '#1d4ed8' }
                        : { text: 'Inativo', bg: '#f1f5f9', color: '#64748b' }
                      : null,
                  },
                  {
                    id: 'ambos' as const,
                    title: 'Família e Equipe Escolar',
                    subtitle: 'Dispara simultaneamente para os responsáveis e para a equipe configurada',
                    icon: <ShieldCheck size={16} />,
                    badge: null,
                  },
                ].map(opt => {
                  const selected = audience === opt.id
                  return (
                    <label
                      key={opt.id}
                      style={{
                        position: 'relative',
                        padding: '10px 13px',
                        borderRadius: 14,
                        border: selected ? '2px solid #2563eb' : '1px solid #e2e8f0',
                        background: selected ? '#eff6ff' : '#ffffff',
                        cursor: isSending ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <input
                        type="radio"
                        name="oc-resend-audience"
                        value={opt.id}
                        checked={selected}
                        disabled={isSending}
                        onChange={() => {
                          setFeedback(null)
                          setAudience(opt.id)
                        }}
                        style={{ position: 'absolute', opacity: 0, width: 1, height: 1, pointerEvents: 'none' }}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 10,
                            background: selected ? '#2563eb' : '#f1f5f9',
                            color: selected ? '#ffffff' : '#475569',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {opt.icon}
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>
                              {opt.title}
                            </span>
                            {opt.badge && (
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 800,
                                  padding: '2px 7px',
                                  borderRadius: 999,
                                  background: opt.badge.bg,
                                  color: opt.badge.color,
                                }}
                              >
                                {opt.badge.text}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2, lineHeight: 1.35 }}>
                            {opt.subtitle}
                          </div>
                        </div>
                      </div>
                      <div
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          border: selected ? '5px solid #2563eb' : '2px solid #cbd5e1',
                          background: '#ffffff',
                          flexShrink: 0,
                        }}
                      />
                    </label>
                  )
                })}
              </div>
            </fieldset>

            {/* Canal de Entrega (Push / Fallback E-mail / Apenas E-mail) */}
            {isFamilyChannel && (
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 13,
                  padding: '11px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                    Canal de Envio (Família)
                  </span>
                  {selectedWithoutDeviceWithEmail.length > 0 && (
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#4338ca' }}>
                      {selectedWithoutDeviceWithEmail.length} sem celular c/ e-mail
                    </span>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
                  {[
                    {
                      id: 'push' as const,
                      label: 'Apenas Push',
                      sub: 'Celular / Web',
                    },
                    {
                      id: 'push_and_email_fallback' as const,
                      label: 'Push + E-mail',
                      sub: 'E-mail p/ sem celular',
                    },
                    {
                      id: 'email' as const,
                      label: 'Apenas E-mail',
                      sub: 'P/ sem celular ativo',
                    },
                  ].map(ch => {
                    const active = deliveryChannel === ch.id
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        disabled={isSending}
                        onClick={() => {
                          setFeedback(null)
                          setDeliveryChannel(ch.id)
                        }}
                        style={{
                          padding: '8px 9px',
                          borderRadius: 10,
                          border: active ? '2px solid #4f46e5' : '1px solid #cbd5e1',
                          background: active ? '#eef2ff' : '#ffffff',
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontSize: 11.5, fontWeight: 800, color: active ? '#3730a3' : '#0f172a' }}>
                          {ch.label}
                        </div>
                        <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 1 }}>{ch.sub}</div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Responsáveis vinculados */}
            {isFamilyChannel && guardians.length > 0 && (
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 13,
                  padding: '10px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 7,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 11,
                    fontWeight: 800,
                    color: '#475569',
                    textTransform: 'uppercase',
                    letterSpacing: 0.4,
                  }}
                >
                  <span>Responsáveis Vinculados ({guardians.length})</span>
                  {hasMultipleGuardians && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedGuardianIds(
                          selectedGuardianIds.length === guardians.length
                            ? []
                            : guardians.map(g => g.id)
                        )
                      }
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#2563eb',
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      {selectedGuardianIds.length === guardians.length
                        ? 'Desmarcar todos'
                        : 'Selecionar todos'}
                    </button>
                  )}
                </div>

                {guardians.map(g => {
                  const checked = selectedGuardianIds.includes(g.id)
                  const devTypes = Array.from(new Set(g.devices.map(d => d.type))).join(', ')
                  return (
                    <label
                      key={g.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '7px 9px',
                        borderRadius: 10,
                        background: '#ffffff',
                        border: checked ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
                        cursor: hasMultipleGuardians ? 'pointer' : 'default',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        {hasMultipleGuardians && (
                          <span
                            onClick={e => {
                              e.preventDefault()
                              toggleGuardian(g.id)
                            }}
                            style={{
                              width: 17,
                              height: 17,
                              borderRadius: 5,
                              border: checked ? 'none' : '1.5px solid #cbd5e1',
                              background: checked ? '#2563eb' : '#ffffff',
                              color: '#ffffff',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                              cursor: 'pointer',
                            }}
                          >
                            {checked && <Check size={12} strokeWidth={3} />}
                          </span>
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: 12.5,
                              fontWeight: 700,
                              color: '#0f172a',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {g.nome}
                          </div>
                          <div style={{ fontSize: 11, color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {g.parentesco || 'Responsável'}
                            {g.email ? ` • ${g.email}` : ' • Sem e-mail'}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: g.hasActiveDevice ? '#ecfdf5' : '#fffbeb',
                            color: g.hasActiveDevice ? '#059669' : '#b45309',
                            border: `1px solid ${g.hasActiveDevice ? '#a7f3d0' : '#fde68a'}`,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {g.hasActiveDevice
                            ? `${g.deviceCount} ativo${devTypes ? ` (${devTypes})` : ''}`
                            : g.hasValidEmail
                              ? 'Sem celular • E-mail OK'
                              : 'Sem aparelho'}
                        </span>
                      </div>
                    </label>
                  )
                })}
              </div>
            )}

            {/* Mensagem personalizada opcional */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label
                  htmlFor="oc-resend-custom-msg"
                  style={{
                    fontSize: 11.5,
                    fontWeight: 800,
                    color: '#334155',
                    textTransform: 'uppercase',
                    letterSpacing: 0.5,
                  }}
                >
                  Mensagem personalizada (opcional)
                </label>
                <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>
                  {customMessage.length}/160
                </span>
              </div>
              <input
                id="oc-resend-custom-msg"
                type="text"
                maxLength={160}
                disabled={isSending}
                value={customMessage}
                onChange={e => setCustomMessage(e.target.value)}
                placeholder="Ex: Por favor, acesse a Agenda Digital para confirmar ciência."
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 11,
                  border: '1px solid #cbd5e1',
                  fontSize: 13,
                  color: '#0f172a',
                  background: '#ffffff',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {QUICK_SUGGESTIONS.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={isSending}
                    onClick={() => setCustomMessage(s)}
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '4px 9px',
                      borderRadius: 999,
                      border: '1px solid #e2e8f0',
                      background: customMessage === s ? '#eff6ff' : '#f8fafc',
                      color: customMessage === s ? '#1d4ed8' : '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    + {s.slice(0, 38)}…
                  </button>
                ))}
              </div>
              <span style={{ fontSize: 11, color: '#64748b' }}>
                LGPD: evite inserir detalhes sensíveis do relato na prévia da notificação ou e-mail.
              </span>
            </div>

            {/* Prévia no celular */}
            {(!isFamilyChannel || deliveryChannel !== 'email') && (
              <div
                style={{
                  background: '#0f172a',
                  color: '#f8fafc',
                  borderRadius: 15,
                  padding: '12px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  border: '1px solid rgba(255,255,255,0.08)',
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: 0.6,
                    color: '#93c5fd',
                    textTransform: 'uppercase',
                  }}
                >
                  Prévia no celular • {previewContent.routeHint}
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: '#ffffff', lineHeight: 1.3 }}>
                  {previewContent.title}
                </div>
                <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.4 }}>
                  {previewContent.body}
                </div>
              </div>
            )}

            {/* Prévia interativa do E-mail Moderno */}
            {isFamilyChannel && deliveryChannel !== 'push' && (
              <div
                style={{
                  border: '1px solid #c7d2fe',
                  borderRadius: 14,
                  background: '#eef2ff',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowEmailPreview(v => !v)}
                  style={{
                    width: '100%',
                    padding: '10px 13px',
                    border: 'none',
                    background: 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    color: '#312e81',
                    fontSize: 12,
                    fontWeight: 800,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <Mail size={15} />
                    Prévia do E-mail Moderno (para responsáveis sem celular ativo)
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5 }}>
                    <Eye size={13} />
                    {showEmailPreview ? 'Ocultar' : 'Visualizar'}
                  </span>
                </button>
                {showEmailPreview && (
                  <div style={{ borderTop: '1px solid #c7d2fe', background: '#ffffff' }}>
                    <iframe
                      title="Prévia do E-mail de Ocorrência"
                      srcDoc={emailPreviewHtml}
                      sandbox=""
                      style={{ width: '100%', height: 340, border: 'none', display: 'block' }}
                    />
                  </div>
                )}
              </div>
            )}

            {feedback && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '11px 13px',
                  borderRadius: 12,
                  fontSize: 12.5,
                  fontWeight: 600,
                  lineHeight: 1.4,
                  background:
                    feedback.type === 'success'
                      ? '#f0fdf4'
                      : feedback.type === 'warning'
                        ? '#fffbeb'
                        : '#fef2f2',
                  border:
                    feedback.type === 'success'
                      ? '1px solid #bbf7d0'
                      : feedback.type === 'warning'
                        ? '1px solid #fde68a'
                        : '1px solid #fecaca',
                  color:
                    feedback.type === 'success'
                      ? '#166534'
                      : feedback.type === 'warning'
                        ? '#92400e'
                        : '#b91c1c',
                }}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                ) : (
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            {localHistorico.length > 0 && (
              <div
                style={{
                  padding: '11px 13px',
                  borderRadius: 13,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 7,
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    color: '#475569',
                    textTransform: 'uppercase',
                    letterSpacing: 0.4,
                  }}
                >
                  Histórico de Reenvios ({localHistorico.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 120, overflowY: 'auto' }}>
                  {localHistorico.slice(0, 5).map((h: any, idx: number) => (
                    <div
                      key={h.id || idx}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 11.5,
                        color: '#475569',
                        paddingBottom: idx < Math.min(localHistorico.length, 5) - 1 ? 6 : 0,
                        borderBottom:
                          idx < Math.min(localHistorico.length, 5) - 1
                            ? '1px dashed #e2e8f0'
                            : 'none',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, minWidth: 0 }}>
                        <Clock size={12} style={{ color: '#2563eb', marginTop: 2, flexShrink: 0 }} />
                        <div style={{ minWidth: 0 }}>
                          <div>
                            <strong style={{ color: '#0f172a' }}>{h.audienceLabel || h.audience}</strong>
                            {' • '}
                            {h.sentByName || 'Equipe'} em {formatDateTimeBR(h.sentAt)}
                          </div>
                          {h.customMessage && (
                            <div style={{ color: '#64748b', fontStyle: 'italic', marginTop: 1 }}>
                              &ldquo;{h.customMessage}&rdquo;
                            </div>
                          )}
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: 999,
                          background: h.status === 'sent' ? '#dcfce7' : '#fef3c7',
                          color: h.status === 'sent' ? '#166534' : '#92400e',
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        {h.status === 'sent' ? 'Enviado' : 'Sem aparelho'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            </div>
          </div>

          {/* Footer */}
          <div
            style={{
              padding: '14px 22px',
              borderTop: '1px solid #e2e8f0',
              background: '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              disabled={isSending}
              onClick={handleClose}
              style={{
                height: 40,
                padding: '0 16px',
                borderRadius: 11,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                fontSize: 13,
                fontWeight: 700,
                cursor: isSending ? 'not-allowed' : 'pointer',
              }}
            >
              Fechar
            </button>

            <button
              type="button"
              disabled={!canSubmit}
              onClick={handleSend}
              style={{
                height: 40,
                padding: '0 18px',
                borderRadius: 11,
                border: 'none',
                background: !canSubmit
                  ? '#cbd5e1'
                  : isFamilyChannel && deliveryChannel === 'email'
                    ? 'linear-gradient(135deg, #4f46e5, #6366f1)'
                    : isBlockedByGlobalPause
                      ? 'linear-gradient(135deg, #f59e0b, #d97706)'
                      : 'linear-gradient(135deg, #1d4ed8, #2563eb)',
                color: '#ffffff',
                fontSize: 13,
                fontWeight: 800,
                cursor: !canSubmit ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                boxShadow: canSubmit ? '0 6px 16px rgba(37, 99, 235, 0.28)' : 'none',
              }}
            >
              {isSending ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Enviando...</span>
                </>
              ) : activeCooldown > 0 ? (
                <>
                  <Clock size={15} />
                  <span>Aguarde {activeCooldown}s</span>
                </>
              ) : isFamilyChannel && deliveryChannel === 'email' ? (
                <>
                  <Mail size={15} />
                  <span>Enviar E-mail Agora</span>
                </>
              ) : isFamilyChannel && deliveryChannel === 'push_and_email_fallback' && selectedWithoutDeviceWithEmail.length > 0 ? (
                <>
                  <Send size={15} />
                  <span>Enviar Push + E-mail</span>
                </>
              ) : (
                <>
                  <Send size={15} />
                  <span>Reenviar Push Agora</span>
                </>
              )}
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}

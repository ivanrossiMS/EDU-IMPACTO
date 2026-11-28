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
  Search,
  Send,
  Smartphone,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { gerarHtmlAvisoOcorrenciaEmail } from '@/lib/utils/ocorrenciaEmailTemplate'

type BulkChannelMode = 'push_and_email_fallback' | 'email_sem_celular' | 'push'
type StudentDeviceFilter = 'todos' | 'com_push' | 'sem_push' | 'sem_push_com_email'

interface PendingGuardianItem {
  id: string
  nome: string
  email: string | null
  hasValidEmail: boolean
  hasActiveDevice: boolean
}

interface PendingStudentItem {
  alunoId: string
  alunoNome: string
  friendlyAlunoNome: string
  turmaNome: string
  ano: string
  pendingCount: number
  latestOcId: string
  latestData: string
  guardiansCount: number
  guardianNames: string[]
  guardians: PendingGuardianItem[]
  hasTargets: boolean
  hasActivePushDevice: boolean
  emailFallbackCount: number
}

interface BulkDiagnosticResponse {
  ok: boolean
  availableTurmas: string[]
  summary: {
    totalStudents: number
    totalPendingOccurrences: number
    studentsWithGuardians: number
    studentsWithoutGuardians: number
    studentsWithActivePush: number
    studentsWithoutActivePush: number
    studentsWithoutPushWithEmail: number
    studentsWithAnyGuardianWithoutPushEmail?: number
    studentsWithoutPushNoEmail: number
    inactiveStudentsExcluded?: number
  }
  students: PendingStudentItem[]
  globalConfig: {
    pushOcorrenciasEnabled: boolean
    emailConfigured: boolean
    oneSignalConfigured: boolean
    paused: boolean
    pauseReason: string | null
    exemptStudentsCount: number
  }
  cooldownRemaining: number
}

interface ReenviarPushLoteModalProps {
  isOpen: boolean
  initialAno?: string
  initialTurma?: string
  onClose: () => void
  onSuccess?: (result: any) => void
}

const QUICK_SUGGESTIONS = [
  'Por favor, acesse a Agenda Digital para confirmar ciência.',
  'Solicitamos atenção e confirmação de leitura pela família.',
]

const EMAIL_CHUNK_SIZE = 12

export default function ReenviarPushLoteModal({
  isOpen,
  initialAno = 'todos',
  initialTurma = 'todas',
  onClose,
  onSuccess,
}: ReenviarPushLoteModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideRef = useRef(false)
  const titleId = useId()

  const [channelMode, setChannelMode] = useState<BulkChannelMode>('push_and_email_fallback')
  const [deviceFilter, setDeviceFilter] = useState<StudentDeviceFilter>('todos')
  const [turmaFilter, setTurmaFilter] = useState<string>(initialTurma || 'todas')
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [customMessage, setCustomMessage] = useState('')
  const [showEmailPreview, setShowEmailPreview] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [diag, setDiag] = useState<BulkDiagnosticResponse | null>(null)
  const [diagError, setDiagError] = useState<string | null>(null)
  const [isSending, setIsSending] = useState(false)
  const [progressText, setProgressText] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error'
    text: string
  } | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (isOpen) {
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
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) {
      setFeedback(null)
      setDiagError(null)
      setProgressText(null)
      setShowEmailPreview(false)
      return
    }
    setTurmaFilter(initialTurma || 'todas')
    setDeviceFilter('todos')
    setSearchTerm('')
    setCustomMessage('')
    setFeedback(null)
    setProgressText(null)
    setShowEmailPreview(false)
  }, [isOpen, initialTurma])

  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    setIsLoading(true)
    setDiagError(null)

    const qs = new URLSearchParams({
      ano: initialAno || 'todos',
      turma: turmaFilter || 'todas',
    })

    apiFetch(`/api/ocorrencias/reenviar-push-lote?${qs.toString()}`, {
      cache: 'no-store',
    })
      .then(async res => {
        const json = await res.json().catch(() => ({}))
        if (!res.ok) {
          throw new Error(json?.error || 'Não foi possível carregar alunos pendentes.')
        }
        return json as BulkDiagnosticResponse
      })
      .then(data => {
        if (cancelled) return
        setDiag(data)
        setSelectedIds((data.students || []).filter(s => s.hasTargets).map(s => s.alunoId))
        setCooldown(Number(data.cooldownRemaining || 0))
        const anyEmailFallback =
          (data.summary?.studentsWithAnyGuardianWithoutPushEmail ??
            data.summary?.studentsWithoutPushWithEmail ??
            0) > 0
        if (anyEmailFallback && data.globalConfig?.emailConfigured) {
          setChannelMode('push_and_email_fallback')
        } else {
          setChannelMode('push')
        }
      })
      .catch(err => {
        if (cancelled) return
        setDiagError(err?.message || 'Erro ao carregar lista de alunos pendentes.')
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [isOpen, initialAno, turmaFilter])

  useEffect(() => {
    if (!isOpen || cooldown <= 0) return
    const timer = setInterval(() => {
      setCooldown(prev => Math.max(0, prev - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [isOpen, cooldown])

  const students = diag?.students || []

  const totalEmailFallbackStudents = useMemo(
    () =>
      diag?.summary?.studentsWithAnyGuardianWithoutPushEmail ??
      students.filter(s => s.emailFallbackCount > 0).length,
    [diag?.summary?.studentsWithAnyGuardianWithoutPushEmail, students]
  )

  const filteredStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return students.filter(s => {
      if (deviceFilter === 'com_push' && !s.hasActivePushDevice) return false
      if (deviceFilter === 'sem_push' && s.hasActivePushDevice) return false
      if (deviceFilter === 'sem_push_com_email' && s.emailFallbackCount === 0) {
        return false
      }
      if (!q) return true
      return (
        s.alunoNome.toLowerCase().includes(q) ||
        s.turmaNome.toLowerCase().includes(q) ||
        s.guardianNames.some(g => g.toLowerCase().includes(q)) ||
        s.guardians.some(g => (g.email || '').toLowerCase().includes(q))
      )
    })
  }, [students, searchTerm, deviceFilter])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const selectedSummary = useMemo(() => {
    let occurrencesCount = 0
    let eligiblePushCount = 0
    let eligibleEmailFallbackCount = 0
    for (const s of students) {
      if (selectedSet.has(s.alunoId)) {
        occurrencesCount += s.pendingCount
        if (s.hasTargets) eligiblePushCount++
        if (s.emailFallbackCount > 0) eligibleEmailFallbackCount++
      }
    }
    return {
      studentsCount: selectedIds.length,
      eligiblePushCount,
      eligibleEmailFallbackCount,
      occurrencesCount,
    }
  }, [students, selectedSet, selectedIds.length])

  const previewExample = useMemo(() => {
    const sample =
      students.find(s => selectedSet.has(s.alunoId)) || students[0] || null
    const sampleName = sample?.friendlyAlunoNome || 'João Guilherme'
    const sampleCount = sample?.pendingCount || 1
    const trimmedCustom = customMessage.trim()

    return {
      sample,
      title:
        sampleCount > 1
          ? '🔔 Lembrete: Ocorrências Aguardando Ciência'
          : '🔔 Lembrete: Ocorrência Aguardando Ciência',
      body: trimmedCustom
        ? `${sampleName}: ${trimmedCustom}`
        : sampleCount > 1
          ? `Lembrete: há ${sampleCount} ocorrências de ${sampleName} aguardando sua ciência. Toque para conferir.`
          : `Lembrete: há uma ocorrência de ${sampleName} aguardando sua ciência. Toque para conferir.`,
    }
  }, [students, selectedSet, customMessage])

  const emailPreviewHtml = useMemo(() => {
    const sample =
      students.find(s => selectedSet.has(s.alunoId) && s.emailFallbackCount > 0) ||
      students.find(s => selectedSet.has(s.alunoId)) ||
      students[0] ||
      null
    const sampleGuardian =
      sample?.guardians?.find(g => !g.hasActiveDevice && g.hasValidEmail) ||
      sample?.guardians?.[0]
    const cleanAlunoId = sample?.alunoId || '0'
    const latestOcId = sample?.latestOcId || ''

    return gerarHtmlAvisoOcorrenciaEmail({
      nomeDestinatario: sampleGuardian?.nome || sample?.guardianNames?.[0] || 'Responsável',
      alunoNome: sample?.alunoNome || 'Estudante Exemplo',
      turmaNome: sample?.turmaNome || undefined,
      pendingCount: sample?.pendingCount || 1,
      latestData: sample?.latestData || undefined,
      ocorrenciaUrl: `https://impacto-edu.net/agenda-digital/${encodeURIComponent(cleanAlunoId)}/ocorrencias${latestOcId ? `?id=${encodeURIComponent(latestOcId)}` : ''}`,
      customMessage: customMessage.trim() || undefined,
    })
  }, [students, selectedSet, customMessage])

  const isDisabledByConfig =
    diag?.globalConfig?.pushOcorrenciasEnabled === false && channelMode !== 'email_sem_celular'
  const isEmailOnlyNoEligible =
    channelMode === 'email_sem_celular' && selectedSummary.eligibleEmailFallbackCount === 0
  const isPushMissingEligible =
    channelMode !== 'email_sem_celular' && selectedSummary.eligiblePushCount === 0

  const canSubmit =
    !isLoading &&
    !isSending &&
    (channelMode === 'email_sem_celular' || cooldown === 0) &&
    !isDisabledByConfig &&
    !isEmailOnlyNoEligible &&
    !isPushMissingEligible

  const toggleStudent = (alunoId: string) => {
    setSelectedIds(prev =>
      prev.includes(alunoId) ? prev.filter(id => id !== alunoId) : [...prev, alunoId]
    )
  }

  const toggleAllFiltered = () => {
    const targetPool = filteredStudents
      .filter(s => (channelMode === 'email_sem_celular' ? s.emailFallbackCount > 0 : s.hasTargets))
      .map(s => s.alunoId)
    const allChecked = targetPool.length > 0 && targetPool.every(id => selectedSet.has(id))
    if (allChecked) {
      const removeSet = new Set(targetPool)
      setSelectedIds(prev => prev.filter(id => !removeSet.has(id)))
    } else {
      setSelectedIds(prev => Array.from(new Set([...prev, ...targetPool])))
    }
  }

  const handleClose = () => {
    if (isSending) return
    onClose()
  }

  const runEmailChunks = async (
    targetAlunoIds: string[],
    confirmedNoSubscribers: boolean
  ): Promise<{
    sentStudentsTotal: number
    sentEmailsTotal: number
    failedEmailsTotal: number
    rateLimited: boolean
    sentAlunoIds: string[]
    error?: string
  }> => {
    let sentStudentsTotal = 0
    let sentEmailsTotal = 0
    let failedEmailsTotal = 0
    let rateLimited = false
    const sentAlunoIds: string[] = []

    for (let i = 0; i < targetAlunoIds.length; i += EMAIL_CHUNK_SIZE) {
      const chunkIds = targetAlunoIds.slice(i, i + EMAIL_CHUNK_SIZE)
      const doneCount = Math.min(i + chunkIds.length, targetAlunoIds.length)
      setProgressText(`Enviando e-mails modernos: ${doneCount} de ${targetAlunoIds.length} aluno(s)...`)

      const res = await apiFetch('/api/ocorrencias/reenviar-push-lote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        skipRetry: true,
        body: JSON.stringify({
          ano: initialAno || 'todos',
          turma: turmaFilter || 'todas',
          channel: 'email_sem_celular',
          confirmedNoSubscribers,
          alunoIds: chunkIds,
          customMessage: customMessage.trim() || undefined,
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        return {
          sentStudentsTotal,
          sentEmailsTotal,
          failedEmailsTotal,
          rateLimited,
          sentAlunoIds,
          error: data?.error || 'Erro ao disparar lote de e-mails.',
        }
      }

      sentStudentsTotal += Number(data.sentStudents || 0)
      sentEmailsTotal += Number(data.sentEmailsCount || 0)
      failedEmailsTotal += Number(data.failedEmailsCount || 0)
      if (Array.isArray(data.sentAlunoIds)) {
        sentAlunoIds.push(...data.sentAlunoIds)
      }
      if (data.rateLimited) {
        rateLimited = true
        break
      }
    }

    return {
      sentStudentsTotal,
      sentEmailsTotal,
      failedEmailsTotal,
      rateLimited,
      sentAlunoIds,
    }
  }

  const handleSend = async () => {
    if (!canSubmit) return
    setIsSending(true)
    setFeedback(null)
    setProgressText(null)

    try {
      const allEligiblePushIds = students.filter(s => s.hasTargets).map(s => s.alunoId)

      if (channelMode === 'email_sem_celular') {
        const emailTargetIds = students
          .filter(s => selectedSet.has(s.alunoId) && s.emailFallbackCount > 0)
          .map(s => s.alunoId)

        if (emailTargetIds.length === 0) {
          const msg = 'Nenhum aluno selecionado possui responsável sem celular ativo com e-mail válido.'
          setFeedback({ type: 'error', text: msg })
          toast.error(msg)
          return
        }

        const emailRes = await runEmailChunks(emailTargetIds, false)
        if (emailRes.error && emailRes.sentEmailsTotal === 0) {
          setFeedback({ type: 'error', text: emailRes.error })
          toast.error(emailRes.error)
          return
        }

        if (emailRes.rateLimited) {
          const sentSet = new Set(emailRes.sentAlunoIds)
          setSelectedIds(prev => prev.filter(id => !sentSet.has(id)))
          const msg = `${emailRes.sentEmailsTotal} e-mail(s) enviado(s) para ${emailRes.sentStudentsTotal} aluno(s). O servidor SMTP pediu pausa temporária — os já enviados foram desmarcados para você retomar em instantes.`
          setFeedback({ type: 'warning', text: msg })
          toast.warning(msg)
        } else {
          const msg = `E-mail moderno enviado para ${emailRes.sentEmailsTotal} responsável(is) de ${emailRes.sentStudentsTotal} aluno(s) sem celular ativo!`
          setFeedback({ type: 'success', text: msg })
          toast.success(msg)
        }

        onSuccess?.(emailRes)
        return
      }

      setProgressText('Disparando notificações Push via OneSignal...')
      const sendExplicitIds =
        selectedIds.length < allEligiblePushIds.length ? selectedIds : undefined

      const res = await apiFetch('/api/ocorrencias/reenviar-push-lote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        skipRetry: true,
        body: JSON.stringify({
          ano: initialAno || 'todos',
          turma: turmaFilter || 'todas',
          channel: 'push',
          alunoIds: sendExplicitIds,
          customMessage: customMessage.trim() || undefined,
        }),
      })

      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        if (typeof data?.cooldownRemaining === 'number' && data.cooldownRemaining > 0) {
          setCooldown(data.cooldownRemaining)
        }
        const errMsg = data?.error || 'Não foi possível disparar o reenvio em lote.'
        setFeedback({ type: 'error', text: errMsg })
        toast.error(errMsg)
        return
      }

      setCooldown(Number(data?.cooldownRemaining || 30))

      let finalMessage = data.message || 'Notificações processadas.'
      let finalType: 'success' | 'warning' = data?.noSubscribers ? 'warning' : 'success'

      if (channelMode === 'push_and_email_fallback') {
        const pushNoSubIds: string[] = Array.isArray(data?.noSubscriberAlunoIds)
          ? data.noSubscriberAlunoIds
          : []
        const selectedFallbackIds = students
          .filter(
            s =>
              selectedSet.has(s.alunoId) &&
              (s.emailFallbackCount > 0 ||
                (pushNoSubIds.includes(s.alunoId) && s.guardians.some(g => g.hasValidEmail)))
          )
          .map(s => s.alunoId)

        if (selectedFallbackIds.length > 0) {
          const emailRes = await runEmailChunks(selectedFallbackIds, true)
          if (emailRes.sentEmailsTotal > 0) {
            finalType = emailRes.rateLimited ? 'warning' : 'success'
            finalMessage = `Push enviado para ${data.sentStudents || 0} aluno(s) • E-mail moderno enviado para ${emailRes.sentEmailsTotal} responsável(is) de ${emailRes.sentStudentsTotal} aluno(s) sem celular ativo!`
            if (emailRes.rateLimited) {
              finalMessage += ' (SMTP pediu pausa temporária para os restantes.)'
            }
          } else if (emailRes.error) {
            finalType = 'warning'
            finalMessage = `${data.message} • Aviso no fallback de e-mail: ${emailRes.error}`
          }
        }
      }

      setFeedback({ type: finalType, text: finalMessage })
      if (finalType === 'warning') toast.warning(finalMessage)
      else toast.success(finalMessage)

      onSuccess?.(data)
    } catch (err: any) {
      const errMsg = err?.message || 'Erro de comunicação ao enviar notificações.'
      setFeedback({ type: 'error', text: errMsg })
      toast.error(errMsg)
    } finally {
      setProgressText(null)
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
        width: 'min(95vw, 720px)',
        height: 'min(90dvh, 840px)',
        maxHeight: '90dvh',
        background: '#ffffff',
        boxShadow: '0 30px 70px -12px rgba(15, 23, 42, 0.35)',
        overflow: 'hidden',
        display: isOpen ? 'flex' : 'none',
        flexDirection: 'column',
      }}
    >
      {isOpen && (
        <>
          {/* Header Fixo */}
          <div
            style={{
              padding: '16px 22px',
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
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  boxShadow: '0 6px 16px rgba(245, 158, 11, 0.35)',
                }}
              >
                <BellRing size={19} color="#ffffff" />
              </div>
              <div style={{ minWidth: 0 }}>
                <h2
                  id={titleId}
                  style={{
                    margin: 0,
                    fontSize: 16.5,
                    fontWeight: 800,
                    fontFamily: 'Outfit, sans-serif',
                    color: '#ffffff',
                  }}
                >
                  Reenviar Notificação — Alunos Sem Ciência
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'rgba(255,255,255,0.82)' }}>
                  Somente alunos ativos • Push no app e E-mail moderno automático para responsáveis sem celular ativo
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={isSending}
              onClick={handleClose}
              aria-label="Fechar"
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

          {/* Corpo Rolável (display: block evita esmagar filhos e garante rolagem suave até o fim) */}
          <div
            style={{
              padding: '16px 22px 22px 22px',
              overflowY: 'auto',
              overscrollBehavior: 'contain',
              flex: '1 1 0%',
              minHeight: 0,
              display: 'block',
            }}
          >
            {diagError && (
              <div
                style={{
                  marginBottom: 13,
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

            {isDisabledByConfig && (
              <div
                style={{
                  marginBottom: 13,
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
                <span>
                  O Push de ocorrências está desativado nas configurações. Você pode usar a opção &ldquo;Apenas E-mail&rdquo;.
                </span>
              </div>
            )}

            {diag?.globalConfig?.paused && channelMode !== 'email_sem_celular' && (
              <div
                style={{
                  marginBottom: 13,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  color: '#92400e',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                <Info size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  Modo Pausa Global ativo{diag.globalConfig.pauseReason ? ` (${diag.globalConfig.pauseReason})` : ''}.{' '}
                  Envios Push serão silenciados (os e-mails para sem celular continuam disponíveis).
                </span>
              </div>
            )}

            {(diag?.summary?.inactiveStudentsExcluded ?? 0) > 0 && (
              <div
                style={{
                  marginBottom: 13,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 12px',
                  borderRadius: 11,
                  background: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  color: '#334155',
                  fontSize: 11.5,
                  fontWeight: 600,
                }}
              >
                <Info size={14} color="#475569" style={{ flexShrink: 0 }} />
                <span>
                  Filtro automático de matrícula: <strong>{diag?.summary?.inactiveStudentsExcluded}</strong>{' '}
                  aluno(s) inativo(s)/transferido(s) com ocorrência pendente não receberão push nem e-mail.
                </span>
              </div>
            )}

            {/* Seletor de Canal de Envio */}
            <div style={{ marginBottom: 13 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 7 }}>
                Canal de Notificação
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                {[
                  {
                    id: 'push_and_email_fallback' as const,
                    title: 'Push + E-mail',
                    desc: 'Envia Push e manda E-mail p/ quem não tem celular ativo',
                    icon: <BellRing size={14} />,
                    badge:
                      diag && totalEmailFallbackStudents > 0
                        ? `${totalEmailFallbackStudents} p/ e-mail`
                        : null,
                  },
                  {
                    id: 'email_sem_celular' as const,
                    title: 'Apenas E-mail',
                    desc: 'Envia somente p/ responsáveis sem celular ativo',
                    icon: <Mail size={14} />,
                    badge: diag ? `${totalEmailFallbackStudents} elegíveis` : null,
                  },
                  {
                    id: 'push' as const,
                    title: 'Apenas Push',
                    desc: 'Notifica apenas aparelhos inscritos no app',
                    icon: <Smartphone size={14} />,
                    badge: diag ? `${diag.summary.studentsWithActivePush} ativos` : null,
                  },
                ].map(ch => {
                  const selected = channelMode === ch.id
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      disabled={isSending}
                      onClick={() => {
                        setFeedback(null)
                        setChannelMode(ch.id)
                      }}
                      style={{
                        padding: '10px 11px',
                        borderRadius: 13,
                        border: selected ? '2px solid #2563eb' : '1px solid #e2e8f0',
                        background: selected ? '#eff6ff' : '#ffffff',
                        textAlign: 'left',
                        cursor: isSending ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 5,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 800, color: selected ? '#1d4ed8' : '#0f172a', whiteSpace: 'nowrap' }}>
                        {ch.icon}
                        <span>{ch.title}</span>
                      </div>
                      {ch.badge && (
                        <div>
                          <span
                            style={{
                              display: 'inline-block',
                              fontSize: 10,
                              fontWeight: 800,
                              padding: '2px 7px',
                              borderRadius: 999,
                              background: selected ? '#dbeafe' : '#f1f5f9',
                              color: selected ? '#1e40af' : '#475569',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {ch.badge}
                          </span>
                        </div>
                      )}
                      <div style={{ fontSize: 11, color: '#64748b', lineHeight: 1.35 }}>{ch.desc}</div>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Filtros de Turma e Busca */}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 13 }}>
              <select
                value={turmaFilter}
                disabled={isLoading || isSending}
                onChange={e => setTurmaFilter(e.target.value)}
                aria-label="Filtrar por turma"
                style={{
                  height: 38,
                  padding: '0 12px',
                  borderRadius: 10,
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: '#0f172a',
                  minWidth: 180,
                }}
              >
                <option value="todas">Todas as turmas</option>
                {(diag?.availableTurmas || []).map(t => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <div style={{ position: 'relative', flex: '1 1 200px' }}>
                <Search
                  size={15}
                  style={{
                    position: 'absolute',
                    left: 11,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: '#94a3b8',
                    pointerEvents: 'none',
                  }}
                />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  placeholder="Filtrar aluno, turma, responsável ou e-mail..."
                  style={{
                    width: '100%',
                    height: 38,
                    padding: '0 12px 0 34px',
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    fontSize: 12.5,
                    color: '#0f172a',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>

            {/* KPIs do lote */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: 8,
                marginBottom: 11,
              }}
            >
              <div style={{ padding: '8px 10px', borderRadius: 12, background: '#eff6ff', border: '1px solid #bfdbfe' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#1d4ed8', textTransform: 'uppercase' }}>
                  Selecionados
                </div>
                <div style={{ fontSize: 17, fontWeight: 900, color: '#0f172a', fontFamily: 'Outfit, sans-serif' }}>
                  {selectedSummary.studentsCount}
                  <span style={{ fontSize: 11, fontWeight: 600, color: '#64748b' }}> / {students.length}</span>
                </div>
              </div>

              <div style={{ padding: '8px 10px', borderRadius: 12, background: '#fffbeb', border: '1px solid #fde68a' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#b45309', textTransform: 'uppercase' }}>
                  Ocorrências
                </div>
                <div style={{ fontSize: 17, fontWeight: 900, color: '#0f172a', fontFamily: 'Outfit, sans-serif' }}>
                  {selectedSummary.occurrencesCount}
                </div>
              </div>

              <div style={{ padding: '8px 10px', borderRadius: 12, background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#047857', textTransform: 'uppercase' }}>
                  Com Push Ativo
                </div>
                <div style={{ fontSize: 17, fontWeight: 900, color: '#0f172a', fontFamily: 'Outfit, sans-serif' }}>
                  {diag?.summary?.studentsWithActivePush ?? 0}
                </div>
              </div>

              <div style={{ padding: '8px 10px', borderRadius: 12, background: '#eef2ff', border: '1px solid #c7d2fe' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#3730a3', textTransform: 'uppercase' }}>
                  Resp. s/ Celular (E-mail)
                </div>
                <div style={{ fontSize: 17, fontWeight: 900, color: '#0f172a', fontFamily: 'Outfit, sans-serif' }}>
                  {selectedSummary.eligibleEmailFallbackCount}
                </div>
              </div>
            </div>

            {/* Pílulas de filtro rápido por status de aparelho */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 13 }}>
              {[
                { id: 'todos' as const, label: `Todos (${students.length})` },
                { id: 'com_push' as const, label: `Com Push ativo (${diag?.summary?.studentsWithActivePush ?? 0})` },
                { id: 'sem_push' as const, label: `Sem nenhum Push (${diag?.summary?.studentsWithoutActivePush ?? 0})` },
                { id: 'sem_push_com_email' as const, label: `Com resp. s/ celular c/ e-mail (${totalEmailFallbackStudents})` },
              ].map(pill => {
                const active = deviceFilter === pill.id
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setDeviceFilter(pill.id)}
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '4px 10px',
                      borderRadius: 999,
                      border: active ? '1px solid #2563eb' : '1px solid #e2e8f0',
                      background: active ? '#eff6ff' : '#f8fafc',
                      color: active ? '#1d4ed8' : '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    {pill.label}
                  </button>
                )
              })}
            </div>

            {/* Lista de alunos pendentes (altura confortável preservada) */}
            <div
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: 14,
                background: '#f8fafc',
                overflow: 'hidden',
                marginBottom: 14,
              }}
            >
              <div
                style={{
                  padding: '9px 12px',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: '#ffffff',
                }}
              >
                <span style={{ fontSize: 11.5, fontWeight: 800, color: '#334155', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Users size={14} color="#2563eb" />
                  Alunos aguardando ciência ({filteredStudents.length})
                </span>
                <button
                  type="button"
                  disabled={isLoading || isSending || filteredStudents.length === 0}
                  onClick={toggleAllFiltered}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#2563eb',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  {filteredStudents.some(s =>
                    (channelMode === 'email_sem_celular' ? s.emailFallbackCount > 0 : s.hasTargets) &&
                    !selectedSet.has(s.alunoId)
                  )
                    ? 'Selecionar todos'
                    : 'Desmarcar visíveis'}
                </button>
              </div>

              <div style={{ maxHeight: 210, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {isLoading ? (
                  <div style={{ padding: '26px 12px', textAlign: 'center', color: '#64748b', fontSize: 12.5, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <Loader2 size={16} className="animate-spin" />
                    Consultando aparelhos ativos e e-mails...
                  </div>
                ) : filteredStudents.length === 0 ? (
                  <div style={{ padding: '26px 12px', textAlign: 'center', color: '#64748b', fontSize: 12.5 }}>
                    Nenhum aluno com ocorrência pendente encontrado neste filtro.
                  </div>
                ) : (
                  filteredStudents.map(st => {
                    const checked = selectedSet.has(st.alunoId)
                    const isEligibleForMode =
                      channelMode === 'email_sem_celular' ? st.emailFallbackCount > 0 : st.hasTargets
                    const firstEmail = st.guardians.find(g => !g.hasActiveDevice && g.hasValidEmail)?.email
                    return (
                      <label
                        key={st.alunoId}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '8px 10px',
                          borderRadius: 10,
                          background: '#ffffff',
                          border: checked ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
                          opacity: isEligibleForMode ? 1 : 0.6,
                          cursor: isEligibleForMode && !isSending ? 'pointer' : 'not-allowed',
                          flexShrink: 0,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flex: 1 }}>
                          <span
                            onClick={e => {
                              e.preventDefault()
                              if (isEligibleForMode && !isSending) toggleStudent(st.alunoId)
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
                            }}
                          >
                            {checked && <Check size={12} strokeWidth={3} />}
                          </span>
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
                              {st.alunoNome}
                            </div>
                            <div style={{ fontSize: 11, color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {st.turmaNome}
                              {st.guardiansCount > 0
                                ? ` • ${st.guardiansCount} resp.${firstEmail ? ` (${firstEmail})` : st.guardianNames[0] ? ` (${st.guardianNames[0]})` : ''}`
                                : ' • Sem responsável vinculado'}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: 999,
                              background: st.hasActivePushDevice
                                ? '#dcfce7'
                                : st.emailFallbackCount > 0
                                  ? '#eef2ff'
                                  : '#fef2f2',
                              color: st.hasActivePushDevice
                                ? '#166534'
                                : st.emailFallbackCount > 0
                                  ? '#3730a3'
                                  : '#b91c1c',
                              border: `1px solid ${
                                st.hasActivePushDevice
                                  ? '#bbf7d0'
                                  : st.emailFallbackCount > 0
                                    ? '#c7d2fe'
                                    : '#fecaca'
                              }`,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {st.hasActivePushDevice
                              ? st.emailFallbackCount > 0
                                ? `Push + ${st.emailFallbackCount} e-mail`
                                : 'Push ativo'
                              : st.emailFallbackCount > 0
                                ? `Sem celular • ${st.emailFallbackCount} e-mail`
                                : 'Sem celular/e-mail'}
                          </span>
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 800,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: '#fffbeb',
                              color: '#b45309',
                              border: '1px solid #fde68a',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {st.pendingCount} pend.
                          </span>
                        </div>
                      </label>
                    )
                  })
                )}
              </div>
            </div>

            {/* Mensagem personalizada opcional */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <label
                  htmlFor="oc-bulk-custom-msg"
                  style={{ fontSize: 11.5, fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: 0.4 }}
                >
                  Mensagem personalizada (opcional)
                </label>
                <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>
                  {customMessage.length}/160
                </span>
              </div>
              <input
                id="oc-bulk-custom-msg"
                type="text"
                maxLength={160}
                disabled={isSending}
                value={customMessage}
                onChange={e => setCustomMessage(e.target.value)}
                placeholder="Ex: Por favor, acesse a Agenda Digital para confirmar ciência."
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: 10,
                  border: '1px solid #cbd5e1',
                  fontSize: 12.5,
                  color: '#0f172a',
                  boxSizing: 'border-box',
                  marginBottom: 7,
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
                      padding: '3px 9px',
                      borderRadius: 999,
                      border: '1px solid #e2e8f0',
                      background: customMessage === s ? '#eff6ff' : '#f8fafc',
                      color: customMessage === s ? '#1d4ed8' : '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    + {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Prévia no celular */}
            {channelMode !== 'email_sem_celular' && (
              <div
                style={{
                  background: '#0f172a',
                  color: '#f8fafc',
                  borderRadius: 14,
                  padding: '11px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  marginBottom: 13,
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: 0.5, color: '#93c5fd', textTransform: 'uppercase' }}>
                  Prévia no celular • Ao tocar, abre as ocorrências do aluno
                </div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#ffffff' }}>{previewExample.title}</div>
                <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.4 }}>{previewExample.body}</div>
              </div>
            )}

            {/* Prévia interativa do E-mail Moderno */}
            {channelMode !== 'push' && (
              <div
                style={{
                  border: '1px solid #c7d2fe',
                  borderRadius: 14,
                  background: '#eef2ff',
                  overflow: 'hidden',
                  marginBottom: 13,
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
                      title="Prévia do E-mail Moderno"
                      srcDoc={emailPreviewHtml}
                      sandbox=""
                      style={{ width: '100%', height: 360, border: 'none', display: 'block' }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Barra de progresso em tempo real */}
            {progressText && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  color: '#1e40af',
                  fontSize: 12.5,
                  fontWeight: 700,
                  marginBottom: 13,
                }}
              >
                <Loader2 size={15} className="animate-spin" style={{ flexShrink: 0 }} />
                <span>{progressText}</span>
              </div>
            )}

            {/* Feedback */}
            {feedback && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '10px 12px',
                  borderRadius: 12,
                  fontSize: 12.5,
                  fontWeight: 600,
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
          </div>

          {/* Footer Fixo */}
          <div
            style={{
              padding: '13px 22px',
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
                  : channelMode === 'email_sem_celular'
                    ? 'linear-gradient(135deg, #4f46e5, #6366f1)'
                    : 'linear-gradient(135deg, #d97706, #f59e0b)',
                color: '#ffffff',
                fontSize: 13,
                fontWeight: 800,
                cursor: !canSubmit ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                boxShadow: canSubmit ? '0 6px 16px rgba(217, 119, 6, 0.28)' : 'none',
              }}
            >
              {isSending ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Processando envio...</span>
                </>
              ) : channelMode !== 'email_sem_celular' && cooldown > 0 ? (
                <>
                  <Clock size={15} />
                  <span>Aguarde {cooldown}s</span>
                </>
              ) : channelMode === 'email_sem_celular' ? (
                <>
                  <Mail size={15} />
                  <span>
                    Enviar E-mail p/ {selectedSummary.eligibleEmailFallbackCount} aluno
                    {selectedSummary.eligibleEmailFallbackCount === 1 ? '' : 's'}
                  </span>
                </>
              ) : channelMode === 'push_and_email_fallback' ? (
                <>
                  <Send size={15} />
                  <span>
                    Enviar Push + E-mail ({selectedSummary.eligiblePushCount} aluno
                    {selectedSummary.eligiblePushCount === 1 ? '' : 's'})
                  </span>
                </>
              ) : (
                <>
                  <Send size={15} />
                  <span>
                    Reenviar Push p/ {selectedSummary.eligiblePushCount} aluno
                    {selectedSummary.eligiblePushCount === 1 ? '' : 's'}
                  </span>
                </>
              )}
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}

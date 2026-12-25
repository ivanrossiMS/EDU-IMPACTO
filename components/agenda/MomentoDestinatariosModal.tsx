'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  X,
  Search,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Users,
  Briefcase,
  ChevronsUpDown,
  BellRing,
  Check,
  Loader2,
  AlertCircle,
  AlertTriangle,
} from 'lucide-react'
import type { ResolvedMomentoGroup, ResolvedMomentoMember } from '@/lib/agenda/momentoRecipients'
import { apiFetch } from '@/lib/api/apiClient'

export interface MomentoModalTheme {
  headerGradient: string
  borderLight: string
  borderMid: string
  border3D: string
  accentColor: string
  accentBg: string
}

const DEFAULT_THEME: MomentoModalTheme = {
  headerGradient: 'linear-gradient(135deg, #4338ca 0%, #6366f1 52%, #8b5cf6 100%)',
  borderLight: '#c7d2fe',
  borderMid: '#a5b4fc',
  border3D: '#4f46e5',
  accentColor: '#4f46e5',
  accentBg: '#eef2ff',
}

interface MomentoDestinatariosModalProps {
  isOpen: boolean
  onClose: () => void
  groups: ResolvedMomentoGroup[]
  theme?: MomentoModalTheme
  momentoId?: string | number
  canResend?: boolean
}

function normSearch(val: string): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function getGroupKey(group: ResolvedMomentoGroup, index: number): string {
  return group.key || `${group.kind || 'turma'}_${group.name}_${index}`
}

function getGroupBadgeMeta(group: ResolvedMomentoGroup) {
  if (group.kind === 'equipe') {
    return { label: 'Equipe', bg: '#fdf2f8', color: '#be185d', border: '#fbcfe8', isColab: true }
  }
  if (group.kind === 'colaboradores') {
    return { label: 'Colaboradores', bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe', isColab: true }
  }
  if (group.kind === 'grupo') {
    return { label: 'Grupo', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0', isColab: false }
  }
  return { label: null, bg: '', color: '', border: '', isColab: false }
}

export function MomentoDestinatariosModal({
  isOpen,
  onClose,
  groups,
  theme = DEFAULT_THEME,
  momentoId,
  canResend = false,
}: MomentoDestinatariosModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const titleId = useId()
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({})

  const [confirmAllOpen, setConfirmAllOpen] = useState(false)
  const [sendingTargetKey, setSendingTargetKey] = useState<string | null>(null)
  const [sentTargetKeys, setSentTargetKeys] = useState<Record<string, 'sent' | 'warning'>>({})
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error'
    text: string
  } | null>(null)

  const allowResend = Boolean(canResend && momentoId)

  // Synchronize native <dialog> top-layer modal state and reset local UI state when opening
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (isOpen) {
      setSearchQuery('')
      setConfirmAllOpen(false)
      setSendingTargetKey(null)
      setSentTargetKeys({})
      setFeedback(null)
      if (groups.length === 1) {
        setExpandedKeys({ [getGroupKey(groups[0], 0)]: true })
      } else {
        setExpandedKeys({})
      }
      if (!dialog.open) {
        try {
          dialog.showModal()
        } catch {
          // Fallback if showModal throws while already open or detached
        }
      }
    } else if (dialog.open) {
      dialog.close()
    }
  }, [isOpen, momentoId])

  // Pointer-coordinates light-dismiss fallback for browsers lacking <dialog closedby="any"> (e.g. Safari)
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || !isOpen) return

    let pressedOutside = false
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e)
    }
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        onClose()
      }
      pressedOutside = false
    }

    dialog.addEventListener('pointerdown', onPointerDown)
    dialog.addEventListener('pointerup', onPointerUp)
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown)
      dialog.removeEventListener('pointerup', onPointerUp)
    }
  }, [isOpen, onClose])

  const normalizedQuery = normSearch(searchQuery)

  const filteredEntries = useMemo(() => {
    return groups
      .map((group, idx) => {
        const key = getGroupKey(group, idx)
        const members: ResolvedMomentoMember[] =
          group.members && group.members.length > 0
            ? group.members
            : group.students.map(name => ({
                name,
                kind: group.kind === 'equipe' || group.kind === 'colaboradores' ? 'colaborador' : 'aluno',
              }))

        if (!normalizedQuery) {
          return { group, key, members, matchedByMember: false }
        }

        const groupNameMatches = normSearch(group.name).includes(normalizedQuery)
        const matchingMembers = members.filter(m => normSearch(m.name).includes(normalizedQuery))

        if (groupNameMatches) {
          return { group, key, members, matchedByMember: false }
        }
        if (matchingMembers.length > 0) {
          return { group, key, members: matchingMembers, matchedByMember: true }
        }
        return null
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
  }, [groups, normalizedQuery])

  const totalMembersCount = useMemo(() => {
    const unique = new Set<string>()
    groups.forEach(g => {
      const list =
        g.members && g.members.length > 0
          ? g.members.map(m => `${m.kind}:${m.id || normSearch(m.name)}`)
          : g.students.map(s => `${g.kind || 'aluno'}:${normSearch(s)}`)
      list.forEach(item => unique.add(item))
    })
    return unique.size
  }, [groups])

  const areAllExpanded =
    filteredEntries.length > 0 && filteredEntries.every(e => !!expandedKeys[e.key])

  const toggleExpandAll = () => {
    if (areAllExpanded) {
      setExpandedKeys({})
    } else {
      const next: Record<string, boolean> = {}
      filteredEntries.forEach(e => {
        next[e.key] = true
      })
      setExpandedKeys(next)
    }
  }

  const toggleGroup = (key: string) => {
    setExpandedKeys(prev => ({ ...prev, [key]: !prev[key] }))
  }

  const triggerResend = async (
    targetKey: string,
    payload: {
      scope: 'all' | 'group' | 'member'
      group?: {
        id?: string
        name: string
        kind?: ResolvedMomentoGroup['kind']
        memberIds?: string[]
        memberKind?: 'aluno' | 'colaborador'
      }
      member?: {
        id: string
        name: string
        kind: 'aluno' | 'colaborador'
      }
    }
  ) => {
    if (!allowResend || !momentoId || sendingTargetKey) return

    setSendingTargetKey(targetKey)
    setFeedback(null)
    if (payload.scope === 'all') {
      setConfirmAllOpen(false)
    }

    try {
      const res = await apiFetch('/api/agenda/momentos/reenviar-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          momentoId: String(momentoId),
          ...payload,
        }),
      })

      const data = await res.json().catch(() => ({}))

      if (!res.ok || data?.ok === false) {
        setFeedback({
          type: 'error',
          text: data?.error || 'Não foi possível reenviar a notificação no momento.',
        })
        return
      }

      if (data?.noSubscribersOnly) {
        setSentTargetKeys(prev => ({ ...prev, [targetKey]: 'warning' }))
        setFeedback({
          type: 'warning',
          text:
            data?.message ||
            'Nenhum destinatário selecionado possui aparelho inscrito para receber push.',
        })
        return
      }

      setSentTargetKeys(prev => ({ ...prev, [targetKey]: 'sent' }))
      setFeedback({
        type: data?.noSubscribersCount > 0 && data?.sent === 0 ? 'warning' : 'success',
        text: data?.message || 'Notificação reenviada com sucesso!',
      })
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Falha de conexão ao tentar reenviar a notificação.',
      })
    } finally {
      setSendingTargetKey(null)
    }
  }

  if (!isOpen) return null

  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `
            dialog.momento-dest-dialog {
              margin: auto;
              padding: 0;
              border: none;
              background: #ffffff;
              border-radius: 22px;
              width: min(calc(100% - 24px), 520px);
              max-width: min(calc(100% - 24px), 520px);
              max-height: min(86dvh, 760px);
              box-shadow: 0 25px 60px -12px rgba(15, 23, 42, 0.35);
              overflow: hidden;
              color: #0f172a;
            }
            dialog.momento-dest-dialog[open] {
              display: flex;
              flex-direction: column;
            }
            dialog.momento-dest-dialog:modal {
              overscroll-behavior: contain;
            }
            dialog.momento-dest-dialog::backdrop {
              background: rgba(15, 23, 42, 0.58);
              backdrop-filter: blur(5px);
              -webkit-backdrop-filter: blur(5px);
              overflow: hidden;
              overscroll-behavior: contain;
            }
            @media (max-width: 480px) {
              .momento-resend-btn-text {
                display: none;
              }
            }
          `,
        }}
      />
      <dialog
        ref={dialogRef}
        className="momento-dest-dialog"
        aria-labelledby={titleId}
        onClose={onClose}
        onCancel={e => {
          e.preventDefault()
          onClose()
        }}
        {...({ closedby: 'any' } as any)}
        style={{
          borderTop: `1.5px solid ${theme.borderLight}`,
          borderLeft: `1.5px solid ${theme.borderLight}`,
          borderRight: `1.5px solid ${theme.borderMid}`,
          borderBottom: `5px solid ${theme.border3D}`,
        }}
      >
        {/* Cabeçalho em Gradiente */}
        <div
          style={{
            background: theme.headerGradient,
            padding: '16px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexShrink: 0,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <h1
              id={titleId}
              style={{
                margin: 0,
                color: '#ffffff',
                fontSize: 16,
                fontWeight: 800,
                lineHeight: 1.25,
              }}
            >
              Grupos / Turmas Selecionados
            </h1>
            <p
              style={{
                margin: '3px 0 0',
                color: 'rgba(255, 255, 255, 0.90)',
                fontSize: 12,
                lineHeight: 1.35,
              }}
            >
              {groups.length}{' '}
              {groups.length === 1 ? 'grupo/turma neste momento' : 'grupos/turmas neste momento'}
              {totalMembersCount > 0
                ? ` • ${totalMembersCount} destinatário${totalMembersCount !== 1 ? 's' : ''}`
                : ''}
              {' • '}Clique para expandir
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de destinatários"
            style={{
              background: 'rgba(255, 255, 255, 0.22)',
              border: '1px solid rgba(255, 255, 255, 0.38)',
              borderRadius: 10,
              padding: 7,
              cursor: 'pointer',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Barra de Reenvio Global ("Para todos") */}
        {allowResend && groups.length > 0 && (
          <div
            style={{
              padding: '10px 18px',
              background: theme.accentBg,
              borderBottom: `1px solid ${theme.borderLight}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 9,
                  background: '#ffffff',
                  border: `1px solid ${theme.borderLight}`,
                  color: theme.accentColor,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <BellRing size={14} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0f172a', lineHeight: 1.2 }}>
                  Reenviar Notificação Push
                </div>
                <div style={{ fontSize: 11, color: '#64748b', lineHeight: 1.25 }}>
                  Para todos, por turma ou por integrante
                </div>
              </div>
            </div>

            {confirmAllOpen ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  disabled={Boolean(sendingTargetKey)}
                  onClick={() => triggerResend('all', { scope: 'all' })}
                  style={{
                    height: 32,
                    padding: '0 12px',
                    borderRadius: 9,
                    border: 'none',
                    background: theme.headerGradient,
                    color: '#ffffff',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: sendingTargetKey ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    fontFamily: 'inherit',
                  }}
                >
                  <Check size={13} />
                  <span>
                    Confirmar ({totalMembersCount > 0 ? totalMembersCount : groups.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAllOpen(false)}
                  style={{
                    height: 32,
                    padding: '0 10px',
                    borderRadius: 9,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={Boolean(sendingTargetKey)}
                onClick={() => {
                  if (totalMembersCount <= 3 && groups.length <= 1) {
                    triggerResend('all', { scope: 'all' })
                  } else {
                    setConfirmAllOpen(true)
                  }
                }}
                style={{
                  height: 32,
                  padding: '0 12px',
                  borderRadius: 9,
                  border: 'none',
                  background:
                    sentTargetKeys.all === 'sent' ? '#059669' : theme.headerGradient,
                  color: '#ffffff',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: sendingTargetKey ? 'not-allowed' : 'pointer',
                  opacity: sendingTargetKey && sendingTargetKey !== 'all' ? 0.65 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  flexShrink: 0,
                  fontFamily: 'inherit',
                  boxShadow: '0 2px 8px rgba(15, 23, 42, 0.12)',
                }}
              >
                {sendingTargetKey === 'all' ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Enviando...</span>
                  </>
                ) : sentTargetKeys.all === 'sent' ? (
                  <>
                    <Check size={13} />
                    <span>Enviado para todos</span>
                  </>
                ) : (
                  <>
                    <BellRing size={13} />
                    <span>Reenviar para todos</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {/* Banner de Feedback em Tempo Real (renderizado dentro do <dialog> top-layer) */}
        {feedback && (
          <div
            role="status"
            aria-live="polite"
            style={{
              margin: '10px 18px 0',
              padding: '9px 12px',
              borderRadius: 10,
              fontSize: 12,
              fontWeight: 600,
              lineHeight: 1.35,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexShrink: 0,
              background:
                feedback.type === 'success'
                  ? '#ecfdf5'
                  : feedback.type === 'warning'
                    ? '#fffbeb'
                    : '#fef2f2',
              color:
                feedback.type === 'success'
                  ? '#065f46'
                  : feedback.type === 'warning'
                    ? '#92400e'
                    : '#991b1b',
              border: `1px solid ${
                feedback.type === 'success'
                  ? '#a7f3d0'
                  : feedback.type === 'warning'
                    ? '#fde68a'
                    : '#fecaca'
              }`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
              {feedback.type === 'success' ? (
                <Check size={15} style={{ flexShrink: 0 }} />
              ) : feedback.type === 'warning' ? (
                <AlertTriangle size={15} style={{ flexShrink: 0 }} />
              ) : (
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Fechar aviso"
              style={{
                background: 'none',
                border: 'none',
                padding: 2,
                cursor: 'pointer',
                color: 'inherit',
                opacity: 0.7,
                display: 'flex',
                flexShrink: 0,
              }}
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* Barra de busca e ações rápidas */}
        {(groups.length > 3 || totalMembersCount > 10) && (
          <div
            style={{
              padding: '12px 18px 8px',
              borderBottom: '1px solid #f1f5f9',
              background: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                position: 'relative',
                flex: 1,
                minWidth: 0,
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <Search
                size={14}
                color="#94a3b8"
                style={{ position: 'absolute', left: 11, pointerEvents: 'none' }}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Buscar turma, grupo ou integrante..."
                aria-label="Buscar turma, grupo ou integrante"
                autoFocus
                style={{
                  width: '100%',
                  height: 36,
                  padding: '0 30px 0 32px',
                  borderRadius: 10,
                  border: '1.5px solid #e2e8f0',
                  background: '#f8fafc',
                  fontSize: 13,
                  color: '#0f172a',
                  outline: 'none',
                  fontFamily: 'inherit',
                  boxSizing: 'border-box',
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpar busca"
                  style={{
                    position: 'absolute',
                    right: 8,
                    background: 'none',
                    border: 'none',
                    padding: 2,
                    cursor: 'pointer',
                    color: '#94a3b8',
                    display: 'flex',
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {filteredEntries.length > 1 && (
              <button
                type="button"
                onClick={toggleExpandAll}
                title={areAllExpanded ? 'Recolher todas as turmas' : 'Expandir todas as turmas'}
                style={{
                  height: 36,
                  padding: '0 10px',
                  borderRadius: 10,
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  color: '#475569',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  flexShrink: 0,
                  fontFamily: 'inherit',
                }}
              >
                <ChevronsUpDown size={13} />
                <span>{areAllExpanded ? 'Recolher' : 'Expandir'}</span>
              </button>
            )}
          </div>
        )}

        {/* Lista Rolável de Grupos / Turmas (flexShrink: 0 em cada card evita colapso em Flex Column) */}
        <div
          style={{
            padding: '14px 18px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            flex: '1 1 auto',
            minHeight: 0,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
          }}
        >
          {filteredEntries.length === 0 ? (
            <div
              style={{
                padding: '28px 16px',
                textAlign: 'center',
                color: '#64748b',
                fontSize: 13,
                background: '#f8fafc',
                borderRadius: 14,
                border: '1px dashed #cbd5e1',
                flexShrink: 0,
              }}
            >
              Nenhum grupo, turma ou integrante encontrado para &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            filteredEntries.map(({ group, key, members, matchedByMember }) => {
              const isExpanded = matchedByMember || !!expandedKeys[key]
              const badgeMeta = getGroupBadgeMeta(group)
              const countUnit = badgeMeta.isColab
                ? members.length === 1
                  ? 'colaborador'
                  : 'colaboradores'
                : members.length === 1
                  ? 'aluno'
                  : 'alunos'

              const groupTargetKey = `group:${key}`
              const isGroupSending = sendingTargetKey === groupTargetKey
              const groupSentState = sentTargetKeys[groupTargetKey]

              return (
                <div
                  key={key}
                  style={{
                    flexShrink: 0,
                    borderRadius: 14,
                    border: isExpanded ? `1.5px solid ${theme.border3D}` : '1px solid #e2e8f0',
                    borderBottom: isExpanded
                      ? `3.5px solid ${theme.border3D}`
                      : '2.5px solid #cbd5e1',
                    background: '#ffffff',
                    overflow: 'hidden',
                    transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                    boxShadow: isExpanded
                      ? '0 6px 16px -4px rgba(15, 23, 42, 0.08)'
                      : '0 2px 4px rgba(15, 23, 42, 0.03)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 10px 8px 0',
                      background: isExpanded ? theme.accentBg : '#f8fafc',
                      transition: 'background 0.15s ease',
                    }}
                  >
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleGroup(key)}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: '4px 6px 4px 14px',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        textAlign: 'left',
                        fontFamily: 'inherit',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            width: 9,
                            height: 9,
                            borderRadius: '50%',
                            background: badgeMeta.isColab ? '#9333ea' : theme.border3D,
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{
                            color: '#0f172a',
                            fontSize: 13.5,
                            fontWeight: 700,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={group.name}
                        >
                          {group.name}
                        </span>
                        {badgeMeta.label && (
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              color: badgeMeta.color,
                              background: badgeMeta.bg,
                              border: `1px solid ${badgeMeta.border}`,
                              padding: '1px 6px',
                              borderRadius: 999,
                              flexShrink: 0,
                            }}
                          >
                            {badgeMeta.label}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: theme.accentColor,
                            background: '#ffffff',
                            border: `1px solid ${theme.borderLight}`,
                            padding: '2px 8px',
                            borderRadius: 999,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {members.length} {countUnit}
                        </span>
                        {isExpanded ? (
                          <ChevronUp size={16} color={theme.accentColor} />
                        ) : (
                          <ChevronDown size={16} color="#64748b" />
                        )}
                      </div>
                    </button>

                    {/* Botão Por Turma / Grupo */}
                    {allowResend && (
                      <button
                        type="button"
                        disabled={members.length === 0 || Boolean(sendingTargetKey)}
                        title={
                          members.length === 0
                            ? 'Sem destinatários neste grupo/turma'
                            : `Reenviar notificação para ${group.name}`
                        }
                        aria-label={`Reenviar notificação para ${group.name}`}
                        onClick={() =>
                          triggerResend(groupTargetKey, {
                            scope: 'group',
                            group: {
                              id: group.id,
                              name: group.name,
                              kind: group.kind,
                              memberIds: members.map(m => m.id).filter(Boolean) as string[],
                              memberKind: badgeMeta.isColab ? 'colaborador' : 'aluno',
                            },
                          })
                        }
                        style={{
                          height: 28,
                          padding: '0 9px',
                          borderRadius: 8,
                          border:
                            groupSentState === 'sent'
                              ? '1px solid #a7f3d0'
                              : groupSentState === 'warning'
                                ? '1px solid #fde68a'
                                : `1px solid ${theme.borderLight}`,
                          background:
                            groupSentState === 'sent'
                              ? '#ecfdf5'
                              : groupSentState === 'warning'
                                ? '#fffbeb'
                                : '#ffffff',
                          color:
                            groupSentState === 'sent'
                              ? '#047857'
                              : groupSentState === 'warning'
                                ? '#b45309'
                                : members.length === 0
                                  ? '#cbd5e1'
                                  : theme.accentColor,
                          fontSize: 11,
                          fontWeight: 700,
                          cursor:
                            members.length === 0 || Boolean(sendingTargetKey)
                              ? 'not-allowed'
                              : 'pointer',
                          opacity:
                            sendingTargetKey && !isGroupSending ? 0.6 : 1,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          flexShrink: 0,
                          fontFamily: 'inherit',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        {isGroupSending ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : groupSentState === 'sent' ? (
                          <Check size={12} />
                        ) : (
                          <BellRing size={12} />
                        )}
                        <span className="momento-resend-btn-text">
                          {isGroupSending
                            ? 'Enviando'
                            : groupSentState === 'sent'
                              ? 'Enviado'
                              : 'Reenviar'}
                        </span>
                      </button>
                    )}
                  </div>

                  {isExpanded && (
                    <div
                      style={{
                        borderTop: '1px solid #e2e8f0',
                        padding: '10px 12px',
                        background: '#ffffff',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        maxHeight: 250,
                        overflowY: 'auto',
                        overscrollBehavior: 'contain',
                      }}
                    >
                      {members.length > 0 ? (
                        members.map((member, mIdx) => {
                          const memberTargetKey = `member:${key}:${member.kind}:${member.id || mIdx}`
                          const isMemberSending = sendingTargetKey === memberTargetKey
                          const memberSentState = sentTargetKeys[memberTargetKey]

                          return (
                            <div
                              key={`${member.kind}_${member.id || mIdx}`}
                              style={{
                                flexShrink: 0,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                padding: '6px 8px 6px 10px',
                                borderRadius: 9,
                                background: '#f8fafc',
                                border: '1px solid #f1f5f9',
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 8,
                                  minWidth: 0,
                                  flex: 1,
                                }}
                              >
                                <div
                                  style={{
                                    width: 22,
                                    height: 22,
                                    borderRadius: '50%',
                                    background:
                                      member.kind === 'colaborador' ? '#f5f3ff' : theme.accentBg,
                                    color:
                                      member.kind === 'colaborador'
                                        ? '#7c3aed'
                                        : theme.accentColor,
                                    fontSize: 10,
                                    fontWeight: 700,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                  }}
                                >
                                  {member.kind === 'colaborador' ? (
                                    <Briefcase size={11} />
                                  ) : (
                                    <GraduationCap size={11} />
                                  )}
                                </div>
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div
                                    style={{
                                      color: '#334155',
                                      fontSize: 12.5,
                                      fontWeight: 500,
                                      lineHeight: 1.3,
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                    }}
                                    title={member.name}
                                  >
                                    {member.name}
                                  </div>
                                  {member.role && (
                                    <div
                                      style={{
                                        fontSize: 10.5,
                                        color: '#64748b',
                                        fontWeight: 500,
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      {member.role}
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Botão Por Aluno / Colaborador */}
                              {allowResend && member.id && (
                                <button
                                  type="button"
                                  disabled={Boolean(sendingTargetKey)}
                                  title={`Reenviar notificação para ${member.name}`}
                                  aria-label={`Reenviar notificação para ${member.name}`}
                                  onClick={() =>
                                    triggerResend(memberTargetKey, {
                                      scope: 'member',
                                      member: {
                                        id: String(member.id),
                                        name: member.name,
                                        kind: member.kind,
                                      },
                                    })
                                  }
                                  style={{
                                    height: 26,
                                    padding: '0 8px',
                                    borderRadius: 7,
                                    border:
                                      memberSentState === 'sent'
                                        ? '1px solid #a7f3d0'
                                        : memberSentState === 'warning'
                                          ? '1px solid #fde68a'
                                          : '1px solid #e2e8f0',
                                    background:
                                      memberSentState === 'sent'
                                        ? '#ecfdf5'
                                        : memberSentState === 'warning'
                                          ? '#fffbeb'
                                          : '#ffffff',
                                    color:
                                      memberSentState === 'sent'
                                        ? '#047857'
                                        : memberSentState === 'warning'
                                          ? '#b45309'
                                          : '#475569',
                                    fontSize: 11,
                                    fontWeight: 600,
                                    cursor: sendingTargetKey ? 'not-allowed' : 'pointer',
                                    opacity: sendingTargetKey && !isMemberSending ? 0.6 : 1,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    flexShrink: 0,
                                    fontFamily: 'inherit',
                                    transition: 'all 0.15s ease',
                                  }}
                                >
                                  {isMemberSending ? (
                                    <Loader2 size={11} className="animate-spin" />
                                  ) : memberSentState === 'sent' ? (
                                    <Check size={11} />
                                  ) : (
                                    <BellRing size={11} />
                                  )}
                                  <span>
                                    {isMemberSending
                                      ? 'Enviando'
                                      : memberSentState === 'sent'
                                        ? 'Enviado'
                                        : memberSentState === 'warning'
                                          ? 'Sem push'
                                          : 'Reenviar'}
                                  </span>
                                </button>
                              )}
                            </div>
                          )
                        })
                      ) : (
                        <div
                          style={{
                            color: '#94a3b8',
                            fontSize: 12,
                            textAlign: 'center',
                            padding: '8px 0',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                          }}
                        >
                          <Users size={13} />
                          <span>
                            {badgeMeta.isColab
                              ? 'Nenhum colaborador listado neste grupo.'
                              : 'Nenhum aluno listado nesta turma.'}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      </dialog>
    </>
  )
}

'use client'

import { useData, newId, Turma } from '@/lib/dataContext'
import { useState, useMemo, useCallback, useEffect, useRef } from 'react'
import { getInitials, isValidStudentPhoto } from '@/lib/utils'
import { useApiQuery } from '@/hooks/useApi'
import { apiFetch } from '@/lib/api/apiClient'
import { useEnsalamento } from '@/lib/useEnsalamento'
import {
  ArrowLeft, Save, Download, CheckCircle, BookOpen, ChevronRight, ChevronDown,
  AlertTriangle, Search, Calendar, BarChart2, Users, Printer, FileText, Check, X, Info,
  Filter, School, TrendingUp, AlertCircle, Shield, Tag, XCircle, MoreHorizontal, Sparkles, RefreshCw, User,
  QrCode, Edit3, Clock, ShieldCheck, Cpu, ScanFace, LogOut, UserCheck, Plus, CheckCircle2, FileSpreadsheet, Loader2,
  Menu, ClipboardList
} from 'lucide-react'
import { CardSkeleton } from '@/components/skeletons/CardSkeleton'
import { TableSkeleton } from '@/components/skeletons/TableSkeleton'
import { PresStatus, getTurmaSchedule, calcularFrequenciaDia, getFirstPresentTempoIndex, isRegistroApenasSaida } from '@/lib/frequenciaEngine'
import { buildSchoolLocalIso } from '@/lib/saidaTimezoneUtils'
import { isAlunoCursandoTurma, isAlunoIntegralIntermediario } from '@/lib/studentTurmaUtils'
import { resolveSystemSchoolYears } from '@/lib/schoolYearUtils'
import { SyncAcessosModal } from '@/components/portaria/SyncAcessosModal'

const EMPTY_ALUNOS_LIST: any[] = []

const S_CONFIG: Record<PresStatus, { bg: string; color: string; label: string; border: string; glow: string }> = {
  P: { bg: '#dcfce7', color: '#15803d', border: '#bbf7d0', label: 'P', glow: 'rgba(34, 197, 94, 0.2)' },
  F: { bg: '#fee2e2', color: '#b91c1c', border: '#fecaca', label: 'F', glow: 'rgba(239, 68, 68, 0.2)' },
  J: { bg: '#fef3c7', color: '#b45309', border: '#fde68a', label: 'J', glow: 'rgba(245, 158, 11, 0.2)' },
  A: { bg: '#e5e7eb', color: '#374151', border: '#d1d5db', label: 'A', glow: 'rgba(107, 114, 128, 0.2)' },
  '-': { bg: 'transparent', color: '#94a3b8', border: '1px dashed #cbd5e1', label: '-', glow: 'none' },
}

export interface OrigemBadgeItem {
  tipo: 'catraca' | 'manual' | 'totem' | 'chamadas' | 'sem_registro'
  label: string
  horario?: string
  responsavel?: string
  dispositivo?: string
  detalhes?: string
}

export interface OrigemFrequenciaCompleta {
  entrada: OrigemBadgeItem | null
  saida: OrigemBadgeItem | null
}

function formatTimeFromIso(isoStr?: string): string | undefined {
  if (!isoStr) return undefined
  let str = String(isoStr).trim()
  if (!str) return undefined
  try {
    if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(str)) {
      const parts = str.split(':')
      return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`
    }
    // As catracas (portaria_eventos.data_hora) gravam o horário local sem milissegundos com "+00:00"
    // (ex: "2026-10-23T06:56:18+00:00"). Já os timestamps reais em UTC do servidor/JS possuem
    // milissegundos ou terminam em "Z" (ex: "2026-10-23T16:07:09.324Z") e devem ser convertidos para America/Campo_Grande.
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\+00(:00)?)?$/.test(str)) {
      const timePart = str.split('T')[1]
      if (timePart && timePart.length >= 5) {
        return timePart.slice(0, 5)
      }
    }
    const d = new Date(str)
    if (!isNaN(d.getTime())) {
      return d.toLocaleTimeString('pt-BR', {
        timeZone: 'America/Campo_Grande',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      })
    }
  } catch {}
  return undefined
}

function getCampoGrandeNowTime(): string {
  return new Date().toLocaleTimeString('pt-BR', {
    timeZone: 'America/Campo_Grande',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function getLocalIsoString(dia: string, hora: string): string {
  return buildSchoolLocalIso(dia, hora)
}

function normalizeSearchText(val: any): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function normalizeAlunoIdKey(id: any): string {
  const s = String(id ?? '').trim()
  return s.replace(/^0+/, '') || s
}

function getOrigemFrequenciaCompleta(
  alunoId: string,
  dataStr: string,
  freqRecord?: any,
  portariaEvents?: any[],
  saidaCalls?: any[],
  horarioEntradaState?: string,
  horarioSaidaState?: string,
  responsavelSaidaState?: string,
  isStatusDash?: boolean,
  isSaidaCleared?: boolean
): OrigemFrequenciaCompleta {
  const targetId = String(alunoId).trim()
  const targetIdKey = normalizeAlunoIdKey(targetId)

  // Evento de portaria (Catraca iDFace) para o aluno nesta data
  const portariaEvEntrada = (portariaEvents || []).find((ev: any) => {
    const evAlunoId = normalizeAlunoIdKey(ev.aluno_id || ev.alunoId || '')
    const evEquipId = normalizeAlunoIdKey(ev.user_id_equipamento || '')
    const matchesAluno = (evAlunoId && evAlunoId === targetIdKey) || (evEquipId && evEquipId === targetIdKey)
    if (!matchesAluno) return false
    if (ev.status && ev.status !== 'sucesso') return false
    const evDateStr = String(ev.data_hora || ev.created_at || ev.data || '').split('T')[0]
    if (evDateStr !== dataStr) return false
    const sentido = String(ev.sentido || ev.tipo || '').toLowerCase()
    return sentido !== 'saida'
  })

  const portariaEvSaida = (portariaEvents || []).find((ev: any) => {
    const evAlunoId = normalizeAlunoIdKey(ev.aluno_id || ev.alunoId || '')
    const evEquipId = normalizeAlunoIdKey(ev.user_id_equipamento || '')
    const matchesAluno = (evAlunoId && evAlunoId === targetIdKey) || (evEquipId && evEquipId === targetIdKey)
    if (!matchesAluno) return false
    if (ev.status && ev.status !== 'sucesso') return false
    const evDateStr = String(ev.data_hora || ev.created_at || ev.data || '').split('T')[0]
    if (evDateStr !== dataStr) return false
    const sentido = String(ev.sentido || ev.tipo || '').toLowerCase()
    return sentido === 'saida'
  })

  let horaCatracaEntrada: string | undefined = undefined
  if (portariaEvEntrada) {
    const rawTime = portariaEvEntrada.data_hora || portariaEvEntrada.created_at || portariaEvEntrada.data
    horaCatracaEntrada = formatTimeFromIso(rawTime) || (rawTime ? String(rawTime).split('T')[1]?.slice(0, 5) : undefined)
  }

  let horaCatracaSaida: string | undefined = undefined
  if (portariaEvSaida) {
    const rawTime = portariaEvSaida.data_hora || portariaEvSaida.created_at || portariaEvSaida.data
    horaCatracaSaida = formatTimeFromIso(rawTime) || (rawTime ? String(rawTime).split('T')[1]?.slice(0, 5) : undefined)
  }

  // --- LOGICA ENTRADA ---
  let entrada: OrigemBadgeItem | null = null

  if (!isStatusDash && freqRecord) {
    const registradoPor = String(freqRecord.registradoPor || freqRecord.dados?.registradoPor || '')
    const origem = String(freqRecord.origem || freqRecord.dados?.origem || '')
    const isSaidaOnlyRecord = isRegistroApenasSaida(freqRecord)

    const isIndefinido = horarioEntradaState === 'indefinido' ||
                         Boolean(freqRecord?.dados?.horarioIndefinido) ||
                         Boolean(freqRecord?.horarioIndefinido)

    const horaEntradaExplicit = isIndefinido ? null : (
      horarioEntradaState ||
      freqRecord.dados?.horaEntrada || 
      (!isSaidaOnlyRecord && freqRecord.presente !== false && (freqRecord.horaRegistro || freqRecord.dados?.horaRegistro) ? (freqRecord.horaRegistro || freqRecord.dados?.horaRegistro) : null) || 
      horaCatracaEntrada
    )

    const isCatraca =
      !isIndefinido &&
      ((origem === 'catraca' && !isSaidaOnlyRecord) ||
      (registradoPor.toLowerCase().includes('catraca') && !isSaidaOnlyRecord) ||
      (registradoPor.toLowerCase().includes('idface') && !isSaidaOnlyRecord) ||
      !!portariaEvEntrada)

    const isTotem = !isIndefinido && !isSaidaOnlyRecord && (origem === 'totem' || registradoPor.toLowerCase().includes('totem'))

    const rawTempos = freqRecord?.tempos || freqRecord?.dados?.tempos
    const temposArray = rawTempos ? Object.values(rawTempos) : []
    const hasPresencaTempos = temposArray.length > 0
      ? temposArray.some(v => v === 'P')
      : Boolean(freqRecord?.presente)

    const hasEntradaExplicit =
      !isSaidaOnlyRecord &&
      hasPresencaTempos &&
      (!!horarioEntradaState ||
        !!freqRecord.dados?.horaEntrada ||
        isIndefinido ||
        (origem === 'manual' && (freqRecord.horaRegistro || freqRecord.presente)))

    if (isCatraca) {
      const entradasArr = Array.isArray(freqRecord?.dados?.entradas) ? freqRecord.dados.entradas : []
      const totalEntr = entradasArr.length || freqRecord?.dados?.totalEntradas || 0
      const temMultiplas = totalEntr > 1
      const ultimaEntr = freqRecord?.dados?.ultimaEntrada

      let horarioDisplay = horaEntradaExplicit || horaCatracaEntrada || undefined
      if (temMultiplas && ultimaEntr && horarioDisplay && !horarioDisplay.includes(ultimaEntr)) {
        horarioDisplay = `${horarioDisplay} (${totalEntr}x)`
      }

      const listaHorarios = entradasArr.map((e: any) => e.hora).filter(Boolean).join(', ')
      const detalhesTexto = temMultiplas 
        ? `Múltiplas entradas iDFace: ${listaHorarios || `${horaEntradaExplicit} e ${ultimaEntr}`}`
        : `Entrada por biometria iDFace (${portariaEvEntrada?.dispositivo_nome || 'Catraca'})`

      entrada = {
        tipo: 'catraca',
        label: temMultiplas ? `iDFace (${totalEntr}x)` : 'iDFace',
        horario: horarioDisplay,
        dispositivo: portariaEvEntrada?.dispositivo_nome || 'iDFace',
        detalhes: detalhesTexto
      }
    } else if (isTotem) {
      entrada = {
        tipo: 'totem',
        label: 'Totem',
        horario: horaEntradaExplicit || undefined,
        detalhes: 'Entrada registrada via Totem'
      }
    } else if (hasEntradaExplicit && (horaEntradaExplicit || isIndefinido)) {
      let quem = freqRecord?.dados?.usuarioNome || freqRecord?.dados?.registradoPor || registradoPor
      if (quem && typeof quem === 'string' && quem.startsWith('Manual (') && quem.endsWith(')')) {
        quem = quem.slice(8, -1)
      }
      const detalhesText = isIndefinido
        ? (quem && quem !== 'Manual' && quem !== 'Manual (Auto)' ? `Presença confirmada por ${quem} (Sem horário)` : 'Presença confirmada (Sem horário)')
        : (quem && quem !== 'Manual' && quem !== 'Manual (Auto)' ? `Entrada lançada por ${quem}` : 'Entrada lançada manualmente')
      entrada = {
        tipo: 'manual',
        label: 'Manual',
        horario: isIndefinido ? undefined : (horaEntradaExplicit || undefined),
        detalhes: detalhesText
      }
    }
  } else if (!isStatusDash && portariaEvEntrada && horarioEntradaState !== 'indefinido') {
    entrada = {
      tipo: 'catraca',
      label: 'iDFace',
      horario: horaCatracaEntrada,
      dispositivo: portariaEvEntrada.dispositivo_nome || 'iDFace',
      detalhes: 'Entrada registrada no equipamento iDFace'
    }
  } else if (!isStatusDash && horarioEntradaState) {
    const isIndef = horarioEntradaState === 'indefinido'
    entrada = {
      tipo: 'manual',
      label: 'Manual',
      horario: isIndef ? undefined : horarioEntradaState,
      detalhes: isIndef ? 'Presença confirmada (Sem horário)' : 'Entrada registrada manualmente'
    }
  }

  // --- LOGICA SAÍDA ---
  let saida: OrigemBadgeItem | null = null

  // 1. Verificar em /chamadas (saidaCalls)
  const chamadaConfirmada = (saidaCalls || []).find((c: any) => {
    const cStudentId = normalizeAlunoIdKey(c.studentId || c.alunoId || c.aluno_id || '')
    if (cStudentId !== targetIdKey) return false
    const cStatus = String(c.status || '').toLowerCase()
    if (cStatus === 'cancelled' || cStatus === 'cancelado' || c.isRevert) return false
    if (cStatus !== 'confirmed' && cStatus !== 'confirmado') return false
    const rawDt = String(c.confirmedAt || c.calledAt || c.created_at || '').trim()
    if (!rawDt) return false
    let cDate = rawDt.split('T')[0]
    try {
      const d = new Date(rawDt)
      if (!isNaN(d.getTime())) {
        cDate = d.toLocaleDateString('en-CA', { timeZone: 'America/Campo_Grande' })
      }
    } catch {}
    return cDate === dataStr
  })

  const rawFreqHorario = freqRecord?.dados?.saidaHorario || freqRecord?.saidaHorario
  const rawFreqResp = freqRecord?.dados?.saidaResponsavel || freqRecord?.saidaResponsavel
  const rawFreqOrigem = freqRecord?.dados?.saidaOrigem || freqRecord?.saidaOrigem

  const freqSaidaHorario = (rawFreqHorario && String(rawFreqHorario) !== 'null') ? rawFreqHorario : null
  const freqSaidaResp = (rawFreqResp && String(rawFreqResp) !== 'null') ? rawFreqResp : null
  const freqSaidaOrigem = (rawFreqOrigem && String(rawFreqOrigem) !== 'null') ? String(rawFreqOrigem).toLowerCase() : null

  const horaSaidaRaw = horarioSaidaState ||
                       (chamadaConfirmada ? (chamadaConfirmada.confirmedAt || chamadaConfirmada.calledAt) : null) ||
                       freqSaidaHorario ||
                       horaCatracaSaida

  const horaSaidaFormatted = formatTimeFromIso(horaSaidaRaw)
  const respSaida = responsavelSaidaState || chamadaConfirmada?.guardianName || chamadaConfirmada?.responsavel || freqSaidaResp

  const effectiveSaidaCleared = isSaidaCleared !== undefined
    ? isSaidaCleared
    : Boolean(freqRecord?.dados?.saidaCancelada || freqRecord?.saidaCancelada)

  if (effectiveSaidaCleared) {
    saida = null
  } else if (horaSaidaFormatted || chamadaConfirmada || portariaEvSaida || (freqRecord && (freqSaidaHorario || freqSaidaResp))) {
    const callSourceNorm = String(chamadaConfirmada?.source || '').toLowerCase()
    const callGuardianIdNorm = String(chamadaConfirmada?.guardianId || '').toLowerCase()
    const respNorm = String(respSaida || '').toLowerCase()

    const isCatracaSaida = !!portariaEvSaida ||
                           freqSaidaOrigem === 'catraca' ||
                           freqSaidaOrigem === 'idface' ||
                           callSourceNorm === 'idface' ||
                           callSourceNorm === 'catraca' ||
                           callGuardianIdNorm === 'catraca-saida' ||
                           respNorm.includes('rua das garças') ||
                           respNorm.includes('catraca')

    const isRfidSaida = !isCatracaSaida && (
                          freqSaidaOrigem === 'rfid' ||
                          callSourceNorm === 'rfid' ||
                          callGuardianIdNorm.startsWith('rfid-')
                        )

    const isPortariaSaida = !isCatracaSaida && !isRfidSaida && (
                              freqSaidaOrigem === 'chamadas' ||
                              freqSaidaOrigem === 'portaria' ||
                              freqSaidaOrigem === 'qrcode' ||
                              (!!chamadaConfirmada &&
                               callGuardianIdNorm !== 'manual-infantil' &&
                               callGuardianIdNorm !== 'frequencia-diario')
                            )

    if (isCatracaSaida) {
      saida = {
        tipo: 'catraca',
        label: 'iDFace',
        horario: horaSaidaFormatted,
        responsavel: respSaida,
        detalhes: `Saída biométrica iDFace${respSaida ? ` (${respSaida})` : ''}`
      }
    } else if (isRfidSaida) {
      saida = {
        tipo: 'chamadas',
        label: 'Cartão RFID',
        horario: horaSaidaFormatted,
        responsavel: respSaida,
        detalhes: `Saída via Cartão RFID na Portaria${respSaida ? ` (Retirado por: ${respSaida})` : ''}`
      }
    } else if (isPortariaSaida) {
      saida = {
        tipo: 'chamadas',
        label: 'Portaria',
        horario: horaSaidaFormatted,
        responsavel: respSaida,
        detalhes: `Saída confirmada na Portaria (/chamadas)${respSaida ? ` (Retirado por: ${respSaida})` : ''}`
      }
    } else {
      saida = {
        tipo: 'manual',
        label: 'Manual',
        horario: horaSaidaFormatted,
        responsavel: respSaida,
        detalhes: `Saída registrada manualmente${respSaida ? ` (Retirado por: ${respSaida})` : ''}`
      }
    }
  }

  return { entrada, saida }
}

function OrigemBadgePair({ infoCompleta, compact = false }: { infoCompleta: OrigemFrequenciaCompleta; compact?: boolean }) {
  if (!infoCompleta) return null
  const { entrada, saida } = infoCompleta
  if (!entrada && !saida) return null

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
      {/* Badge de Entrada */}
      {entrada && (
        <span
          title={entrada.detalhes || `Entrada ${entrada.label}${entrada.horario ? ` às ${entrada.horario}` : ''}`}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: compact ? '2px 6px' : '3px 8px',
            background: entrada.tipo === 'catraca'
              ? 'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)'
              : 'linear-gradient(135deg, #f3e8ff 0%, #e9d5ff 100%)',
            color: entrada.tipo === 'catraca' ? '#0369a1' : '#6b21a8',
            border: `1px solid ${entrada.tipo === 'catraca' ? '#7dd3fc' : '#c084fc'}`,
            borderRadius: '8px',
            fontSize: compact ? '9px' : '11px',
            fontWeight: 800,
            lineHeight: 1,
            boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
            letterSpacing: '0.2px',
            whiteSpace: 'nowrap'
          }}
        >
          {entrada.tipo === 'catraca' ? (
            <ScanFace size={compact ? 11 : 13} style={{ color: '#0284c7' }} />
          ) : (
            <Edit3 size={compact ? 11 : 13} style={{ color: '#7e22ce' }} />
          )}
          <span>Entrada: {entrada.label}</span>
          {entrada.horario && (
            <span style={{ background: entrada.tipo === 'catraca' ? '#0284c7' : '#7e22ce', color: '#fff', padding: '2px 5px', borderRadius: '4px', fontSize: '9px', fontWeight: 900 }}>
              {entrada.horario}h
            </span>
          )}
        </span>
      )}

      {/* Badge de Saída */}
      {saida && (
        <span
          title={saida.detalhes || `Saída ${saida.label}${saida.horario ? ` às ${saida.horario}` : ''}`}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: compact ? '2px 6px' : '3px 8px',
            background: saida.tipo === 'catraca'
              ? 'linear-gradient(135deg, #ecfdf5 0%, #a7f3d0 100%)'
              : 'linear-gradient(135deg, #fdf4ff 0%, #fae8ff 100%)',
            color: saida.tipo === 'catraca' ? '#047857' : '#c026d3',
            border: `1px solid ${saida.tipo === 'catraca' ? '#6ee7b7' : '#f5d0fe'}`,
            borderRadius: '8px',
            fontSize: compact ? '9px' : '11px',
            fontWeight: 800,
            lineHeight: 1,
            boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
            letterSpacing: '0.2px',
            whiteSpace: 'nowrap'
          }}
        >
          <LogOut size={compact ? 11 : 13} style={{ color: saida.tipo === 'catraca' ? '#059669' : '#c026d3' }} />
          <span>Saída: {saida.label}</span>
          {saida.horario && (
            <span style={{ background: saida.tipo === 'catraca' ? '#059669' : '#c026d3', color: '#fff', padding: '2px 5px', borderRadius: '4px', fontSize: '9px', fontWeight: 900 }}>
              {saida.horario}h
            </span>
          )}
        </span>
      )}
    </div>
  )
}

function OrigemBadge({ info, infoCompleta, compact = false }: { info?: any; infoCompleta?: OrigemFrequenciaCompleta; compact?: boolean }) {
  if (infoCompleta) {
    return <OrigemBadgePair infoCompleta={infoCompleta} compact={compact} />
  }
  if (!info || info.tipo === 'sem_registro') return null
  return <OrigemBadgePair infoCompleta={{ entrada: info, saida: null }} compact={compact} />
}

function renderRegrasModal(isOpen: boolean, onClose: () => void) {
  if (!isOpen) return null;
  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: 'rgba(15, 23, 42, 0.55)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: '20px',
      animation: 'fadeIn 0.2s ease-out'
    }}>
      <div style={{
        background: '#fff',
        borderRadius: '24px',
        maxWidth: '650px',
        width: '100%',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.15), 0 0 40px rgba(37, 99, 235, 0.05)',
        border: '1px solid #e2e8f0',
        overflow: 'hidden',
        animation: 'scaleIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
      }}>
        {/* Header do Modal */}
        <div style={{
          padding: '24px 32px',
          borderBottom: '1px solid #f1f5f9',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ background: '#2563eb', color: '#fff', width: '36px', height: '36px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Sparkles size={18} style={{ color: '#fff' }} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontFamily: 'Outfit, sans-serif', fontWeight: 800, fontSize: '18px', color: '#0f172a' }}>
                Regras e Métricas de Frequência
              </h3>
              <p style={{ margin: 0, fontSize: '12px', color: '#64748b', fontWeight: 500 }}>
                Diretrizes oficiais para contabilização de faltas e presença
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              border: 'none',
              background: 'none',
              color: '#64748b',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'background 0.2s'
            }}
            onMouseEnter={e => e.currentTarget.style.background = '#f1f5f9'}
            onMouseLeave={e => e.currentTarget.style.background = 'none'}
          >
            <X size={20} />
          </button>
        </div>

        {/* Conteúdo do Modal */}
        <div style={{ padding: '32px', maxHeight: '70vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
          {/* Sistema Unificado de Lançamento */}
          <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '20px', borderRadius: '16px' }}>
            <h4 style={{ margin: '0 0 10px 0', color: '#16a34a', fontFamily: 'Outfit, sans-serif', fontWeight: 700, fontSize: '15px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ background: '#10b981', color: '#fff', width: '22px', height: '22px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 900 }}>1</span>
              Lançamento Unificado de Frequência (1-Clique)
            </h4>
            <ul style={{ margin: '0 0 16px 0', paddingLeft: '20px', fontSize: '13px', color: '#14532d', lineHeight: '1.6', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <li>
                <strong>Métrica Diária Simplificada:</strong> A frequência é gerenciada por <strong>dia letivo</strong> utilizando o botão único de 1-Clique para todos os segmentos escolares.
              </li>
              <li>
                <strong>Estados de Frequência:</strong>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                  <span style={{ background: '#dcfce7', color: '#15803d', border: '1px solid #bbf7d0', padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 800 }}>PRESENTE (P)</span>
                  <span style={{ background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca', padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 800 }}>FALTOSO (F)</span>
                  <span style={{ background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a', padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 800 }}>JUSTIFICADO (J)</span>
                  <span style={{ background: '#f8fafc', color: '#64748b', border: '1px dashed #cbd5e1', padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 800 }}>DEFINIR FREQUÊNCIA (-)</span>
                </div>
              </li>
              <li>
                <strong>Horário de Entrada:</strong> Quando marcado como <code>PRESENTE</code>, o sistema registra automaticamente o horário de entrada (suportando Biometria iDFace, Totem ou Lançamento Manual) e permite edição manual com clique simples no badge de horário.
              </li>
            </ul>
          </div>

          {/* Sistema de Registro de Saída */}
          <div style={{ background: '#fdf4ff', border: '1px solid #f5d0fe', padding: '20px', borderRadius: '16px' }}>
            <h4 style={{ margin: '0 0 10px 0', color: '#c026d3', fontFamily: 'Outfit, sans-serif', fontWeight: 700, fontSize: '15px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ background: '#c026d3', color: '#fff', width: '22px', height: '22px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 900 }}>2</span>
              Registro de Saída e Retirada de Alunos
            </h4>
            <ul style={{ margin: '0 0 0 0', paddingLeft: '20px', fontSize: '13px', color: '#701a75', lineHeight: '1.6', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <li>
                <strong>Botão Registrar Saída:</strong> Disponível no Diário de Frequência para todos os alunos que estiverem presentes.
              </li>
              <li>
                <strong>Controle de Responsáveis Autorizados:</strong> Abre o modal interativo com verificação em tempo real dos responsáveis autorizados na ficha do aluno (destacando <code>🟢 PERMITIDO</code> e bloqueando restritos <code>🔴 PROIBIDO RETIRAR</code>).
              </li>
              <li>
                <strong>Sincronização em Tempo Real:</strong> A confirmação da saída dispara eventos em tempo real para o módulo de <strong>/chamadas</strong> e para o monitor de portaria/TV da escola.
              </li>
            </ul>
          </div>

          {/* Ausências Justificadas */}
          <div style={{ background: '#fffbeb', border: '1px solid #fde68a', padding: '20px', borderRadius: '16px' }}>
            <h4 style={{ margin: '0 0 10px 0', color: '#d97706', fontFamily: 'Outfit, sans-serif', fontWeight: 700, fontSize: '15px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Shield size={16} />
              Ausências Justificadas (J) e Frequência Total (%)
            </h4>
            <p style={{ margin: 0, fontSize: '13px', color: '#78350f', lineHeight: '1.6' }}>
              Qualquer ausência marcada como <strong>Justificada (J)</strong> é abonada, significando que a falta <strong>não penaliza o percentual (%) da Frequência Total</strong> do aluno. Faltas não justificadas (F) reduzem proporcionalmente a frequência global acumulada.
            </p>
          </div>

        </div>

        {/* Footer do Modal */}
        <div style={{
          padding: '20px 32px',
          borderTop: '1px solid #f1f5f9',
          textAlign: 'right',
          background: '#f8fafc'
        }}>
          <button
            onClick={onClose}
            style={{
              padding: '10px 24px',
              background: '#0f172a',
              color: '#fff',
              border: 'none',
              borderRadius: '10px',
              fontWeight: 700,
              fontSize: '13px',
              cursor: 'pointer',
              transition: 'background 0.2s'
            }}
            onMouseEnter={e => e.currentTarget.style.background = '#1e293b'}
            onMouseLeave={e => e.currentTarget.style.background = '#0f172a'}
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}

function formatHoraCatraca(dataHoraStr: string | null): string | null {
  if (!dataHoraStr) return null;
  const formatted = formatTimeFromIso(dataHoraStr);
  if (formatted) return formatted;
  const s = String(dataHoraStr).trim();
  return s.length >= 5 ? s.slice(0, 5) : null;
}

function getTempoEntrada(horaRegistro: string | null, segment: string, turno: string = 'Matutino'): string | null {
  if (!horaRegistro) return null;
  const parts = horaRegistro.split(':');
  if (parts.length < 2) return null;
  const hours = parseInt(parts[0], 10);
  const minutes = parseInt(parts[1], 10);
  if (isNaN(hours) || isNaN(minutes)) return null;
  const arrivalMinutes = hours * 60 + minutes;
  const firstPresentIndex = getFirstPresentTempoIndex(arrivalMinutes, segment, turno);
  return `${firstPresentIndex + 1}º Tempo`;
}

export interface GuardianInfo {
  id: string
  name: string
  role: string
  permitido: boolean
  motivoProibicao?: string
  diasSemana?: string[]
}

function getStudentGuardians(student: any, globalResponsaveisList?: any[]): GuardianInfo[] {
  if (!student) return []
  const list: GuardianInfo[] = []
  const seen = new Set<string>()

  const addGuardian = (nameVal: any, roleVal: string = 'Responsável', isProibido: boolean = false, motivo: string = '', dias: string[] = []) => {
    if (!nameVal) return
    let nameStr = ''
    if (typeof nameVal === 'string') {
      nameStr = nameVal.trim()
    } else if (typeof nameVal === 'object' && nameVal !== null) {
      nameStr = (nameVal.nome || nameVal.name || nameVal.nomeCompleto || nameVal.nome_completo || '').trim()
    }
    if (!nameStr) return
    const key = nameStr.toLowerCase()
    if (['none', 'nenhum', 'n/a', 'null', 'undefined', '-'].includes(key)) return

    if (!seen.has(key)) {
      seen.add(key)
      list.push({
        id: `g-${seen.size}`,
        name: nameStr,
        role: roleVal,
        permitido: !isProibido,
        motivoProibicao: motivo || (isProibido ? 'Restrição cadastrada' : undefined),
        diasSemana: dias
      })
    }
  }

  // 1. Cruzar com a lista global cadastrada no módulo Responsáveis (/academico/responsaveis)
  if (Array.isArray(globalResponsaveisList) && globalResponsaveisList.length > 0) {
    const studentRefs = [
      student.id,
      student.matricula,
      student.codigo,
      student.dados?.codigo,
      student.dados?.id,
      student.dados?.matricula,
      student.nome
    ].filter(Boolean).map(r => String(r).trim().toLowerCase())

    globalResponsaveisList.forEach((rObj: any) => {
      const name = rObj.nome || rObj.name
      if (!name) return

      const vincs = rObj.alunosVinculados || rObj.aluno_responsavel || rObj.dados?.alunosVinculados || []
      const isLinked = Array.isArray(vincs) && vincs.some((v: any) => {
        const vId = String(typeof v === 'object' ? (v.id || v.aluno_id || v.matricula || v.nome) : v).trim().toLowerCase()
        return studentRefs.includes(vId)
      })

      if (isLinked) {
        const vincInfo = Array.isArray(vincs)
          ? vincs.find((v: any) => typeof v === 'object' && studentRefs.includes(String(v.id || v.aluno_id || v.matricula || v.nome).trim().toLowerCase()))
          : null

        const isPed = vincInfo?.isPedagogico || vincInfo?.resp_pedagogico || rObj.isPedagogico
        const isFin = vincInfo?.isFinanceiro || vincInfo?.resp_financeiro || rObj.isFinanceiro
        const isOut = vincInfo?.isOutro || vincInfo?.resp_outro || rObj.isOutro

        let role = vincInfo?.parentesco || rObj.parentesco || ''
        if (isPed) role = 'Resp. Pedagógico'
        else if (isFin) role = 'Resp. Financeiro'
        else if (isOut) role = (role && role.toLowerCase() !== 'outro' && role.toLowerCase() !== 'outros') ? `Outros (${role})` : 'Outros'
        else if (!role) role = 'Responsável'

        const proibido = rObj.proibido === true || vincInfo?.proibido === true
        const dias = rObj.diasAcesso || rObj.dias_acesso || rObj.diasSemana || []
        addGuardian(name, role, proibido, rObj.observacao || rObj.motivo, dias)
      }
    })
  }

  // 2. Responsáveis cadastrados na estrutura do aluno
  const resps: any[] = []
  const pushArray = (arr: any) => {
    if (Array.isArray(arr)) resps.push(...arr)
  }
  pushArray(student.responsaveis)
  pushArray(student.dados?.responsaveis)
  pushArray(student.responsaveis_lista)
  pushArray(student.outrosResponsaveis)
  pushArray(student.dados?.outrosResponsaveis)
  pushArray(student.responsaveisOutros)
  pushArray(student.dados?.responsaveisOutros)
  pushArray(student._responsaveis)
  pushArray(student.dados?._responsaveis)

  resps.forEach((r: any) => {
    const name = r.nome || r.name || r.nomeCompleto || r.nome_completo
    if (!name) return

    let rawRole = r.parentesco || r.role || r.tipo || ''
    const isPed = r.isPedagogico === true || r.respPedagogico === true || rawRole.toLowerCase().includes('pedag')
    const isFin = r.isFinanceiro === true || r.respFinanceiro === true || rawRole.toLowerCase().includes('finan')
    const isOut = r.isOutro === true || r.resp_outro === true || r.respOutro === true || rawRole.toLowerCase() === 'outro' || rawRole.toLowerCase() === 'outros'

    let finalRole = rawRole
    if (isPed) {
      finalRole = 'Resp. Pedagógico'
    } else if (isFin) {
      finalRole = 'Resp. Financeiro'
    } else if (isOut) {
      finalRole = (rawRole && rawRole.toLowerCase() !== 'outro' && rawRole.toLowerCase() !== 'outros')
        ? `Outros (${rawRole})`
        : 'Outros'
    } else if (!finalRole) {
      finalRole = 'Responsável'
    }

    const proibido = r.proibido === true || r.bloqueado === true || r.status === 'proibido' || r.permitido === false
    const dias = r.diasAcesso || r.diasSemana || r.dias_acesso || []
    addGuardian(name, finalRole, proibido, r.motivo || r.observacao || r.obsProibicao, dias)
  })

  // 3. Autorizados do módulo Saúde & Obs / Portaria
  const saude: any = student.saude || student.dados?.saude || {}
  const autorizados: any[] = []
  pushArray(saude.autorizados)
  pushArray(student.autorizados)
  pushArray(student.dados?.autorizados)
  pushArray(student.autorizadosSaida)
  pushArray(student.dados?.autorizadosSaida)

  autorizados.forEach((aut: any) => {
    const name = aut.nome || aut.name || aut.nomeCompleto
    if (!name) return
    const rawRole = aut.parentesco || aut.role || 'Autorizado'
    const proibido = aut.proibido === true || aut.bloqueado === true || aut.status === 'proibido' || aut.permitido === false
    const dias = aut.diasSemana || aut.diasAcesso || []
    addGuardian(name, rawRole, proibido, aut.obsProibicao || aut.motivo, dias)
  })

  // 4. Campos ERP diretos (Responsável Pedagógico, Financeiro, Outros, Mãe, Pai, Responsável Geral)
  const d = student.dados || {}
  addGuardian(student.responsavelPedagogico || student.responsavel_pedagogico || d.responsavelPedagogico || d.responsavel_pedagogico || d.resp_pedagogico, 'Resp. Pedagógico')
  addGuardian(student.responsavelFinanceiro || student.responsavel_financeiro || d.responsavelFinanceiro || d.responsavel_financeiro || d.resp_financeiro, 'Resp. Financeiro')
  addGuardian(student.responsavelOutro || student.responsavel_outro || d.responsavelOutro || d.responsavel_outro || d.resp_outro, 'Outros')
  addGuardian(d.nome_mae || d.mae || d.nomeMae || d.filiacao?.mae || d.filiacao_mae || student.mae || student.nomeMae, 'Mãe')
  addGuardian(d.nome_pai || d.pai || d.nomePai || d.filiacao?.pai || d.filiacao_pai || student.pai || student.nomePai, 'Pai')
  addGuardian(d.nome_responsavel || d.responsavel || d.nomeResponsavel || d.resp_nome || student.responsavel || student.nomeResponsavel, 'Responsável')

  return list
}

function todayStr() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}

const MESES_ANO = [
  { value: '01', label: 'Janeiro' },
  { value: '02', label: 'Fevereiro' },
  { value: '03', label: 'Março' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Maio' },
  { value: '06', label: 'Junho' },
  { value: '07', label: 'Julho' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Setembro' },
  { value: '10', label: 'Outubro' },
  { value: '11', label: 'Novembro' },
  { value: '12', label: 'Dezembro' }
]
export default function FrequenciaPage() {
  const { turmas: contextTurmas = [], frequencias: contextFreqs = [], setFrequencias, cfgCalendarioLetivo = [], cfgNiveisEnsino = [] } = useData()

  // Buscar turmas diretamente via API com cache regional para máxima robustez e velocidade
  const { data: apiTurmasResp, isLoading: loadingTurmas } = useApiQuery<any>(
    ['turmas-all-frequencia'],
    '/api/turmas?all=true',
    {},
    { noCache: false }
  )

  const turmas = useMemo<Turma[]>(() => {
    const list = Array.isArray(apiTurmasResp?.data)
      ? apiTurmasResp.data
      : (Array.isArray(apiTurmasResp) ? apiTurmasResp : [])
    if (list.length > 0) return list
    if (Array.isArray(contextTurmas) && contextTurmas.length > 0) return contextTurmas
    return []
  }, [apiTurmasResp, contextTurmas])
  
  // ⚡ OTIMIZAÇÃO: Cache inteligente (staleTime 60s) — elimina download repetido de 25MB a cada clique/troca de aba
  const { data: apiResponse, isLoading: loadingAlunos, isFetching: fetchingAlunos } = useApiQuery<{data: any[], meta: any}>(
    ['alunos-core-frequencia'], 
    '/api/alunos', 
    { lightweight: true, all: true, limit: 2000 },
    { staleTime: 90_000, gcTime: 300_000 }
  )
  const alunos = apiResponse?.data || []

  // Lista de responsáveis com cache estendido (raramente sofrem alterações durante a chamada)
  const { data: allResponsaveisResp } = useApiQuery<any>(
    ['all-responsaveis-frequencia'],
    '/api/responsaveis',
    { all: true, limit: 2000 },
    { staleTime: 180_000, gcTime: 600_000 }
  )

  const allResponsaveisList = useMemo(() => {
    if (!allResponsaveisResp) return []
    if (Array.isArray(allResponsaveisResp)) return allResponsaveisResp
    if (Array.isArray(allResponsaveisResp.data)) return allResponsaveisResp.data
    return []
  }, [allResponsaveisResp])

  const { data: allFreqs, isLoading: loadingAllFreqs, isFetching: fetchingAllFreqs, refetch: refetchAllFreqs } = useApiQuery<any[]>(
    ['all-frequencias'],
    '/api/academico/frequencias',
    { limit: 5000 },
    { noCache: true, staleTime: 15_000, gcTime: 180_000, refetchInterval: 30_000 }
  )

  // Eventos de acesso de portaria (Catraca) com cache inteligente
  const { data: portariaEventsResponse, refetch: refetchPortariaEvents } = useApiQuery<any>(
    ['portaria-eventos-relatorio'],
    '/api/portaria/eventos',
    { limit: 1000 },
    { noCache: true, staleTime: 15_000, gcTime: 180_000, refetchInterval: 30_000 }
  )

  // Saídas confirmadas em /chamadas (/api/saida/calls) com cache inteligente
  const { data: saidaCallsResponse, refetch: refetchSaidaCalls } = useApiQuery<any>(
    ['saida-calls-frequencia'],
    '/api/saida/calls',
    { limit: 2000 },
    { staleTime: 30_000, gcTime: 180_000 }
  )

  const saidaCallsList = useMemo(() => {
    if (!saidaCallsResponse) return []
    if (Array.isArray(saidaCallsResponse)) return saidaCallsResponse
    if (Array.isArray(saidaCallsResponse.data)) return saidaCallsResponse.data
    return []
  }, [saidaCallsResponse])

  const isSameDay = useCallback((fData: any, targetDayStr: string): boolean => {
    if (!fData || !targetDayStr) return false
    const s = String(fData)
    if (s.startsWith(targetDayStr)) return true
    if (s.split('T')[0] === targetDayStr) return true
    if (s.slice(0, 10) === targetDayStr) return true
    try {
      const d = new Date(fData)
      if (!isNaN(d.getTime())) {
        const yyyy = d.getFullYear()
        const mm = String(d.getMonth() + 1).padStart(2, '0')
        const dd = String(d.getDate()).padStart(2, '0')
        if (`${yyyy}-${mm}-${dd}` === targetDayStr) return true
      }
    } catch {}
    return false
  }, [])

  const [turmaSel, setTurmaSel] = useState<string|null>(null)
  const [anoLetivoSel, setAnoLetivoSel] = useState<string | null>(null)
  const [showRegrasModal, setShowRegrasModal] = useState(false)
  const [showRelatorioModal, setShowRelatorioModal] = useState(false)
  const [showAcessosModal, setShowAcessosModal] = useState(false)
  const [buscaRelatorio, setBuscaRelatorio] = useState('')
  const [turmasExpandidas, setTurmasExpandidas] = useState<Record<string, boolean>>({})

  // Filtros avançados do modal de relatório (Modos: por_turma | aluno_individual | risco_faltosos)
  const [relatorioModo, setRelatorioModo] = useState<'por_turma' | 'aluno_individual' | 'risco_faltosos'>('por_turma')
  const [relatorioTipoData, setRelatorioTipoData] = useState<'especifica' | 'intervalo'>('intervalo')
  const [relatorioDataInicio, setRelatorioDataInicio] = useState(todayStr())
  const [relatorioDataFim, setRelatorioDataFim] = useState(todayStr())
  const [relatorioAno, setRelatorioAno] = useState('')
  const [relatorioMes, setRelatorioMes] = useState('')
  const [relatorioSegmento, setRelatorioSegmento] = useState('')
  const [relatorioTurno, setRelatorioTurno] = useState('')
  const [relatorioStatus, setRelatorioStatus] = useState('')
  const [relatorioTurmasSel, setRelatorioTurmasSel] = useState<string[]>([])
  const [relatorioTurmaFiltroIndividual, setRelatorioTurmaFiltroIndividual] = useState<string>('')
  const [relatorioAlunoId, setRelatorioAlunoId] = useState<string>('')
  const [buscaAlunoRelatorio, setBuscaAlunoRelatorio] = useState('')
  const [relatorioOrdenacao, setRelatorioOrdenacao] = useState<'nome_asc' | 'nome_desc' | 'turma_asc' | 'frequencia_asc' | 'frequencia_desc' | 'faltas_desc' | 'id_asc'>('nome_asc')
  const [alunosExpandidosRelatorio, setAlunosExpandidosRelatorio] = useState<Record<string, boolean>>({})
  const [relatorioConsultado, setRelatorioConsultado] = useState(false)
  const [relatorioCarregando, setRelatorioCarregando] = useState(false)
  const [turmasMenuOpen, setTurmasMenuOpen] = useState(false)
  const [buscaTurmaMenu, setBuscaTurmaMenu] = useState('')
  const turmasMenuRef = useRef<HTMLDivElement>(null)

  // Fecha menu sanduíche de turmas ao clicar fora
  useEffect(() => {
    const handleClickOutsideTurmasMenu = (event: MouseEvent) => {
      if (turmasMenuRef.current && !turmasMenuRef.current.contains(event.target as Node)) {
        setTurmasMenuOpen(false)
      }
    }
    if (turmasMenuOpen) {
      document.addEventListener('mousedown', handleClickOutsideTurmasMenu)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutsideTurmasMenu)
    }
  }, [turmasMenuOpen])

  const handleBuscarRelatorio = useCallback(() => {
    setRelatorioCarregando(true)
    setTimeout(() => {
      setRelatorioConsultado(true)
      setRelatorioCarregando(false)
    }, 120)
  }, [])

  // Modal Registro Manual
  const [showRegistroManualModal, setShowRegistroManualModal] = useState(false)
  const [registroManualAno, setRegistroManualAno] = useState('')
  const [registroManualData, setRegistroManualData] = useState(todayStr())
  const [registroManualTurno, setRegistroManualTurno] = useState('')
  const [buscaRegistroManual, setBuscaRegistroManual] = useState('')
  const [absencesManual, setAbsencesManual] = useState<Record<string, Record<string, PresStatus>>>({})
  const [salvandoManual, setSalvandoManual] = useState(false)
  const [padraoHorarioIndefinido, setPadraoHorarioIndefinido] = useState(false)
  const [mostrarJaFaltososManual, setMostrarJaFaltososManual] = useState(false)

  // Estados específicos para Educação Infantil (Horários de Entrada, Saída e Responsáveis)
  const [horariosEntrada, setHorariosEntrada] = useState<Record<string, Record<string, string>>>({})
  const [horariosSaida, setHorariosSaida] = useState<Record<string, Record<string, string>>>({})
  const [responsaveisSaida, setResponsaveisSaida] = useState<Record<string, Record<string, string>>>({})
  const [saidasCanceladas, setSaidasCanceladas] = useState<Record<string, Record<string, boolean>>>({})
  const recentlyCancelledRef = useRef<Record<string, number>>({})
  const [studentPhotosMap, setStudentPhotosMap] = useState<Record<string, string>>({})
  const [failedPhotoIds, setFailedPhotoIds] = useState<Record<string, boolean>>({})
  const fetchedPhotoIdsRef = useRef<Set<string>>(new Set())
  const inFlightPhotoIdsRef = useRef<Set<string>>(new Set())
  const isMountedRef = useRef<boolean>(true)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])
  const [photoPreviewModal, setPhotoPreviewModal] = useState<{ nome: string; foto: string; id?: string; turma?: string } | null>(null)
  const [saidaModalData, setSaidaModalData] = useState<{ aluno: any; dia: string } | null>(null)
  const [saidaModalHora, setSaidaModalHora] = useState<string>('')
  const [saidaModalResponsavel, setSaidaModalResponsavel] = useState<string>('')
  const [customResponsavel, setCustomResponsavel] = useState<string>('')
  const [salvandoSaida, setSalvandoSaida] = useState<boolean>(false)
  const [editingEntrada, setEditingEntrada] = useState<{ alunoId: string; dia: string } | null>(null)
  const [confirmCancelSaidaModal, setConfirmCancelSaidaModal] = useState<{ aluno: any; dia: string } | null>(null)

  
  // Filtros home
  const [filtroAno, setFiltroAno] = useState(new Date().getFullYear().toString())
  const [filtroSegmento, setFiltroSegmento] = useState('')
  const [filtroTurno, setFiltroTurno] = useState('')
  const [filtroBusca, setFiltroBusca] = useState('')
  
  const anosDisponiveis = useMemo(() => {
    const anosSet = new Set<string>()

    // 1. Dos calendários letivos configurados
    if (Array.isArray(cfgCalendarioLetivo)) {
      cfgCalendarioLetivo.forEach((c: any) => {
        if (c?.ano) anosSet.add(String(c.ano).trim())
      })
    }

    // 2. Das turmas
    if (Array.isArray(turmas)) {
      turmas.forEach((t: any) => {
        if (t?.ano) anosSet.add(String(t.ano).trim())
        if (t?.anoLetivo) anosSet.add(String(t.anoLetivo).trim())
      })
    }

    // 3. Dos alunos
    if (Array.isArray(alunos)) {
      alunos.forEach((a: any) => {
        if (a?.anoLetivo) anosSet.add(String(a.anoLetivo).trim())
        if (a?.dados?.anoLetivo) anosSet.add(String(a.dados.anoLetivo).trim())
      })
    }

    // 4. Das frequências registradas
    if (Array.isArray(allFreqs)) {
      allFreqs.forEach((f: any) => {
        if (f?.data) {
          const yr = String(f.data).slice(0, 4)
          if (/^\d{4}$/.test(yr)) anosSet.add(yr)
        }
      })
    }

    // 5. Garantir o ano corrente e anos vizinhos como base essencial
    const currentYear = new Date().getFullYear()
    anosSet.add(String(currentYear))
    anosSet.add(String(currentYear - 1))
    anosSet.add(String(currentYear + 1))

    return Array.from(anosSet)
      .filter(a => Boolean(a) && /^\d{4}$/.test(a))
      .sort((a, b) => b.localeCompare(a))
  }, [cfgCalendarioLetivo, turmas, alunos, allFreqs])

  const userChangedFiltroAnoRef = useRef(false)
  const userChangedRelatorioAnoRef = useRef(false)
  const syncedRelatorioAnoRef = useRef(false)

  const { anoVigente: calendarAnoVigente, anosDisponiveis: anosSistemaDisponiveis } = useMemo(() => {
    const freqYears = (Array.isArray(allFreqs) ? allFreqs : [])
      .map((f: any) => String(f?.anoLetivo || f?.dados?.anoLetivo || '').trim() || String(f?.data || '').slice(0, 4))
      .filter((y: string) => /^\d{4}$/.test(y))
    return resolveSystemSchoolYears({ cfgCalendarioLetivo, turmas, extraYears: freqYears, fallbackYears: [] })
  }, [cfgCalendarioLetivo, turmas, allFreqs])

  const doesFreqMatchAno = useCallback((f: any, targetAno: string): boolean => {
    if (!targetAno || targetAno === 'todos') return true
    const explicitAno = String(f?.anoLetivo || f?.ano || f?.dados?.anoLetivo || f?.dados?.ano || '').trim()
    if (/^\d{4}$/.test(explicitAno)) return explicitAno === targetAno
    const dataYr = String(f?.data || '').slice(0, 4)
    if (/^\d{4}$/.test(dataYr)) return dataYr === targetAno
    return true
  }, [])

  const resumoPorAno = useMemo(() => {
    const map: Record<string, { turmasCount: number; registrosCount: number }> = {}
    for (const ano of anosSistemaDisponiveis) {
      map[ano] = { turmasCount: 0, registrosCount: 0 }
    }
    for (const t of turmas) {
      const tAno = String((t as any)?.ano ?? '').trim()
      if (!tAno) continue
      if (!map[tAno]) map[tAno] = { turmasCount: 0, registrosCount: 0 }
      map[tAno].turmasCount += 1
    }
    for (const f of Array.isArray(allFreqs) ? allFreqs : []) {
      if (isRegistroApenasSaida(f)) continue
      const fAno =
        String(f?.anoLetivo || f?.ano || f?.dados?.anoLetivo || f?.dados?.ano || '').trim() ||
        String(f?.data || '').slice(0, 4)
      if (!/^\d{4}$/.test(fAno)) continue
      if (!map[fAno]) map[fAno] = { turmasCount: 0, registrosCount: 0 }
      map[fAno].registrosCount += 1
    }
    return map
  }, [anosSistemaDisponiveis, turmas, allFreqs])

  const handleSelectAnoLetivo = useCallback((nextAno: string) => {
    userChangedFiltroAnoRef.current = true
    setAnoLetivoSel(nextAno)
    setFiltroAno(nextAno)
    setTurmaSel(null)
    if (nextAno !== 'todos' && !userChangedRelatorioAnoRef.current) {
      setRelatorioAno(nextAno)
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const anoParam = (params.get('ano') || '').trim()
    if (anoParam && (anoParam === 'todos' || /^\d{4}$/.test(anoParam))) {
      setAnoLetivoSel(anoParam)
      setFiltroAno(anoParam)
    }
  }, [])

  // Sincronizar ano vigente inicial no modal de relatório
  useEffect(() => {
    const hasCal = Array.isArray(cfgCalendarioLetivo) && cfgCalendarioLetivo.length > 0
    const targetAno = calendarAnoVigente || (anosDisponiveis && anosDisponiveis[0]) || new Date().getFullYear().toString()
    if (hasCal && !syncedRelatorioAnoRef.current && !userChangedRelatorioAnoRef.current) {
      setRelatorioAno(targetAno)
      syncedRelatorioAnoRef.current = true
    } else if (!relatorioAno && targetAno && !userChangedRelatorioAnoRef.current) {
      setRelatorioAno(targetAno)
    }
  }, [cfgCalendarioLetivo, calendarAnoVigente, anosDisponiveis, relatorioAno])

  // Estado chamada
  const [dataSel, setDataSel] = useState(todayStr())
  const [buscaAluno, setBuscaAluno] = useState('')
  const [salvo, setSalvo] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const diasPeriodo = useMemo(() => [dataSel], [dataSel])

  const today = todayStr()
  const freqMinima = 75 // Padrão

  const turmaObj = turmaSel ? turmas.find(t => String(t.id) === String(turmaSel)) : null
  const turmaId = turmaObj?.id ? String(turmaObj.id) : ''
  
  const { getNumeroChamada, ordenarPorChamada, formatarNumero } = useEnsalamento(turmaObj)

  // Registros da turma via API
  const { data: freqTurma, refetch: refetchFreq, isLoading: loadingFreqTurma, isFetching: fetchingFreqTurma } = useApiQuery<any[]>(
    ['frequencias-turma', turmaId],
    `/api/academico/frequencias`,
    { turma_id: turmaId },
    { enabled: !!turmaId, noCache: true }
  )

  // Query dedicada em tempo real para a data ativa (garante 100% dos registros do dia sem depender de cache ou limite de paginação)
  const activeTargetDate = showRegistroManualModal ? (registroManualData || dataSel) : dataSel

  const { data: freqDia, isFetching: fetchingFreqDia, refetch: refetchFreqDia } = useApiQuery<any[]>(
    ['frequencias-dia', activeTargetDate],
    '/api/academico/frequencias',
    { data: activeTargetDate, limit: 2000 },
    { enabled: !!activeTargetDate, noCache: true, staleTime: 5_000, refetchInterval: 20_000 }
  )

  const { data: portariaEventsDiaResp, refetch: refetchPortariaDia } = useApiQuery<any>(
    ['portaria-eventos-dia', activeTargetDate],
    '/api/portaria/eventos',
    { data_inicio: `${activeTargetDate}T00:00:00`, data_fim: `${activeTargetDate}T23:59:59`, limit: 1000 },
    { enabled: !!activeTargetDate, noCache: true, staleTime: 5_000, refetchInterval: 20_000 }
  )

  const portariaEventsList = useMemo(() => {
    const map = new Map<string, any>()
    const addEvents = (resp: any) => {
      const arr = Array.isArray(resp) ? resp : (Array.isArray(resp?.data) ? resp.data : [])
      arr.forEach((ev: any) => {
        if (ev?.id) map.set(String(ev.id), ev)
      })
    }
    addEvents(portariaEventsResponse)
    addEvents(portariaEventsDiaResp)
    return Array.from(map.values())
  }, [portariaEventsResponse, portariaEventsDiaResp])

  // Mesclar registros do Context com allFreqs, freqDia, freqTurma e Eventos de Catraca/Portaria
  const combinedFreqs = useMemo(() => {
    const map = new Map<string, any>()
    const alunoByNormId = new Map<string, any>()
    ;(alunos || []).forEach((a: any) => {
      if (a?.id !== undefined && a?.id !== null) {
        alunoByNormId.set(normalizeAlunoIdKey(a.id), a)
        alunoByNormId.set(String(a.id).trim(), a)
      }
    })

    const upsertFreqSource = (list: any[] | undefined) => {
      ;(list || []).forEach((f: any) => {
        const rawAId = String(f.aluno_id || f.alunoId || f.aluno || '').trim()
        const normKey = normalizeAlunoIdKey(rawAId)
        const studentObj = alunoByNormId.get(normKey) || alunoByNormId.get(rawAId)
        const canonicalAId = studentObj ? String(studentObj.id) : rawAId
        const dt = String(f.data || '').slice(0, 10)
        if (canonicalAId && dt) {
          const rawTempos = f.tempos || f.dados?.tempos
          const tVals = rawTempos && typeof rawTempos === 'object' ? Object.values(rawTempos) : []
          const isAllDash = tVals.length > 0 && tVals.every(v => v === '-')
          if (isAllDash) {
            map.delete(`${canonicalAId}_${dt}`)
          } else {
            const key = `${canonicalAId}_${dt}`
            const recentCancelTs = recentlyCancelledRef.current[key]
            const isRecentCancel = Boolean(recentCancelTs && (Date.now() - recentCancelTs < 15000))
            if (isRecentCancel) {
              map.set(key, {
                ...f,
                aluno_id: canonicalAId,
                saidaCancelada: true,
                saidaHorario: null,
                saidaResponsavel: null,
                saidaOrigem: null,
                dados: {
                  ...(f.dados || {}),
                  saidaCancelada: true,
                  saidaHorario: null,
                  saidaResponsavel: null,
                  saidaOrigem: null,
                  saidas: [],
                  totalSaidas: 0,
                  ultimaSaida: null
                }
              })
            } else {
              map.set(key, { ...f, aluno_id: canonicalAId })
            }
          }
        }
      })
    }

    upsertFreqSource(contextFreqs)
    upsertFreqSource(allFreqs)
    upsertFreqSource(freqDia)
    upsertFreqSource(freqTurma)

    // Sintetizar presença a partir de eventos de ENTRADA da portaria/catraca caso não haja registro explícito de entrada
    ;(portariaEventsList || []).forEach((ev: any) => {
      const sentido = String(ev.sentido || ev.tipo || '').toLowerCase()
      if (ev.status === 'sucesso' && sentido !== 'saida' && (ev.aluno_id || ev.user_id_equipamento)) {
        const rawAId = String(ev.aluno_id || ev.user_id_equipamento).trim()
        const normKey = normalizeAlunoIdKey(rawAId)
        const studentObj = alunoByNormId.get(normKey) || alunoByNormId.get(rawAId)
        const canonicalAId = studentObj ? String(studentObj.id) : rawAId
        const dt = String(ev.data_hora || ev.created_at || '').slice(0, 10)
        const key = `${canonicalAId}_${dt}`
        const existingInMap = map.get(key)
        if (canonicalAId && dt && (!existingInMap || isRegistroApenasSaida(existingInMap))) {
          const tId = studentObj?.turma || studentObj?.dados?.turma || ev.turma_id || existingInMap?.turma_id
          const localTimeStr = ev.data_hora ? (String(ev.data_hora).split('T')[1]?.slice(0, 5) || formatTimeFromIso(ev.data_hora) || 'Catraca') : 'Catraca'
          map.set(key, {
            ...(existingInMap || {}),
            id: existingInMap?.id || `CATRACA-${ev.id}`,
            aluno_id: canonicalAId,
            turma_id: tId,
            data: dt,
            presente: true,
            justificativa: null,
            origem: 'catraca',
            registradoPor: 'Catraca iDFace',
            horaEntrada: localTimeStr,
            horaRegistro: localTimeStr,
            dados: {
              ...(existingInMap?.dados || {}),
              origem: 'catraca',
              registradoPor: 'Catraca iDFace',
              horaEntrada: localTimeStr,
              horaRegistro: localTimeStr
            }
          })
        }
      }
    })

    return Array.from(map.values())
  }, [contextFreqs, allFreqs, freqTurma, freqDia, portariaEventsList, alunos])

  const alunosDaTurma = useMemo(() => {
    if (!turmaSel) return EMPTY_ALUNOS_LIST
    const targetTurma = turmaObj || turmas.find(t => String(t.id) === String(turmaSel) || String(t.codigo) === String(turmaSel) || String(t.nome) === String(turmaSel)) || turmaSel

    const lista = alunos.filter((a: any) => {
      return isAlunoCursandoTurma(a, targetTurma, undefined, turmas)
    })
    const ordenados = ordenarPorChamada(lista)
    return ordenados.map((aluno: any) => {
      const aIdKey = normalizeAlunoIdKey(aluno.id)
      const freqRecord =
        freqTurma?.find(f => normalizeAlunoIdKey(f.aluno_id || f.alunoId) === aIdKey && isSameDay(f.data, dataSel)) ||
        combinedFreqs?.find(f => normalizeAlunoIdKey(f.aluno_id || f.alunoId) === aIdKey && isSameDay(f.data, dataSel))
      const isSaidaOnly = isRegistroApenasSaida(freqRecord)
      return {
        ...aluno,
        horaRegistro: !isSaidaOnly ? (freqRecord?.dados?.horaEntrada || freqRecord?.dados?.horaRegistro || freqRecord?.horaRegistro || null) : null
      }
    })
  }, [alunos, turmaSel, turmaObj, turmas, ordenarPorChamada, freqTurma, combinedFreqs, dataSel, isSameDay])
  
  const alunosFiltrados = useMemo(() => {
    if (!buscaAluno.trim()) return alunosDaTurma
    const q = normalizeSearchText(buscaAluno)
    return alunosDaTurma.filter((a: any) =>
      normalizeSearchText(a.nome).includes(q) ||
      normalizeSearchText(a.id).includes(q) ||
      normalizeSearchText(a.matricula).includes(q)
    )
  }, [alunosDaTurma, buscaAluno])

  const [absences, setAbsences] = useState<Record<string, Record<string, Record<string, PresStatus>>>>({})

  const getStudentPhoto = useCallback((aluno: any): string | null => {
    if (!aluno) return null
    const candidates = [
      aluno.foto,
      aluno.foto_url,
      aluno.imagem1,
      aluno.dados?.foto,
      aluno.dados?.avatarUrl,
      aluno.dados?.fotoUrl,
    ]
    for (const c of candidates) {
      if (isValidStudentPhoto(c)) return String(c).trim()
    }
    const rawId = String(aluno.id || '').trim()
    const normId = normalizeAlunoIdKey(rawId)
    const matId = String(aluno.matricula || '').trim()
    const mapped =
      (rawId && studentPhotosMap[rawId]) ||
      (normId && studentPhotosMap[normId]) ||
      (matId && studentPhotosMap[matId])
    if (isValidStudentPhoto(mapped)) return mapped

    if (Array.isArray(saidaCallsList) && saidaCallsList.length > 0 && rawId) {
      const callWithPhoto = saidaCallsList.find((c: any) =>
        (String(c?.studentId || '').trim() === rawId || normalizeAlunoIdKey(c?.studentId) === normId) &&
        isValidStudentPhoto(c?.studentPhoto)
      )
      if (callWithPhoto?.studentPhoto) return String(callWithPhoto.studentPhoto).trim()
    }
    return null
  }, [studentPhotosMap, saidaCallsList])

  const renderStudentAvatar = (
    aluno: any,
    opts?: {
      size?: number
      borderRadius?: string
      fontSize?: number
      border?: string
      bg?: string
      color?: string
      interactive?: boolean
      turmaLabel?: string
    }
  ) => {
    const size = opts?.size ?? 56
    const borderRadius = opts?.borderRadius ?? '14px'
    const fontSize = opts?.fontSize ?? Math.max(11, Math.round(size * 0.32))
    const interactive = opts?.interactive !== false
    const aIdStr = String(aluno?.id || aluno?.nome || '')
    const photo = !failedPhotoIds[aIdStr] ? getStudentPhoto(aluno) : null

    if (photo) {
      return (
        <div
          onClick={interactive ? (e) => {
            e.stopPropagation()
            setPhotoPreviewModal({
              nome: aluno?.nome || 'Aluno',
              foto: photo,
              id: String(aluno?.id || ''),
              turma: opts?.turmaLabel || aluno?.turmaNome || turmaObj?.nome || aluno?.turma || ''
            })
          } : undefined}
          title={interactive ? `Clique para ampliar a foto de ${aluno?.nome || 'Aluno'}` : (aluno?.nome || 'Aluno')}
          style={{
            width: `${size}px`,
            height: `${size}px`,
            minWidth: `${size}px`,
            borderRadius,
            overflow: 'hidden',
            position: 'relative',
            border: opts?.border || '2px solid #7dd3fc',
            boxShadow: '0 3px 10px rgba(3, 105, 161, 0.16)',
            background: '#f8fafc',
            cursor: interactive ? 'zoom-in' : 'default',
            flexShrink: 0,
            transition: 'transform 0.18s ease, box-shadow 0.18s ease'
          }}
          onMouseEnter={interactive ? (e) => {
            e.currentTarget.style.transform = 'scale(1.06)'
            e.currentTarget.style.boxShadow = '0 6px 16px rgba(3, 105, 161, 0.26)'
          } : undefined}
          onMouseLeave={interactive ? (e) => {
            e.currentTarget.style.transform = 'scale(1)'
            e.currentTarget.style.boxShadow = '0 3px 10px rgba(3, 105, 161, 0.16)'
          } : undefined}
        >
          <img
            src={photo}
            alt={aluno?.nome || 'Aluno'}
            loading="lazy"
            onError={() => setFailedPhotoIds(prev => ({ ...prev, [aIdStr]: true }))}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: 'center top',
              display: 'block'
            }}
          />
        </div>
      )
    }

    return (
      <div
        style={{
          width: `${size}px`,
          height: `${size}px`,
          minWidth: `${size}px`,
          background: opts?.bg || 'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)',
          color: opts?.color || '#0369a1',
          borderRadius,
          border: opts?.border || '1.5px solid #bae6fd',
          boxShadow: '0 2px 8px rgba(3, 105, 161, 0.1)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 800,
          fontSize: `${fontSize}px`,
          flexShrink: 0,
          letterSpacing: '-0.3px'
        }}
      >
        {getInitials(aluno?.nome || 'AL')}
      </div>
    )
  }

  const renderPhotoPreviewModal = () => {
    if (!photoPreviewModal) return null
    return (
      <div
        onClick={() => setPhotoPreviewModal(null)}
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 100000,
          background: 'rgba(15, 23, 42, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          animation: 'fadeIn 0.15s ease-out'
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            background: '#fff',
            borderRadius: '24px',
            padding: '24px',
            maxWidth: '380px',
            width: '100%',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '16px',
            position: 'relative'
          }}
        >
          <button
            type="button"
            onClick={() => setPhotoPreviewModal(null)}
            style={{
              position: 'absolute',
              top: '14px',
              right: '14px',
              background: '#f1f5f9',
              border: 'none',
              borderRadius: '50%',
              width: '32px',
              height: '32px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#475569'
            }}
          >
            <X size={18} />
          </button>
          <div
            style={{
              width: '240px',
              height: '240px',
              borderRadius: '20px',
              overflow: 'hidden',
              border: '3px solid #38bdf8',
              boxShadow: '0 10px 25px rgba(3, 105, 161, 0.2)',
              background: '#f8fafc'
            }}
          >
            <img
              src={photoPreviewModal.foto}
              alt={photoPreviewModal.nome}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: 'center top',
                display: 'block'
              }}
            />
          </div>
          <div style={{ textAlign: 'center' }}>
            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0f172a', fontFamily: 'Outfit, sans-serif' }}>
              {photoPreviewModal.nome}
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b', fontWeight: 600 }}>
              {photoPreviewModal.id ? `Matrícula: #${photoPreviewModal.id}` : ''}
              {photoPreviewModal.id && photoPreviewModal.turma ? ' • ' : ''}
              {photoPreviewModal.turma || ''}
            </p>
          </div>
        </div>
      </div>
    )
  }

  useEffect(() => {
    if (freqTurma) {
      console.log('Frequências carregadas:', freqTurma.length)
      const newAbsences: Record<string, Record<string, Record<string, PresStatus>>> = {}
      const newHorariosEntrada: Record<string, Record<string, string>> = {}
      const newHorariosSaida: Record<string, Record<string, string>> = {}
      const newResponsaveisSaida: Record<string, Record<string, string>> = {}
      const newSaidasCanceladas: Record<string, Record<string, boolean>> = {}

      freqTurma.forEach(f => {
        const aId = String(f.aluno_id || f.alunoId)
        if (!newAbsences[aId]) newAbsences[aId] = {}
        const dia = String(f.data).split('T')[0]
        const isSaidaOnly = isRegistroApenasSaida(f)
        const rawTempos = f.tempos || f.dados?.tempos
        const hasValidTempos = Boolean(
          rawTempos &&
          typeof rawTempos === 'object' &&
          Object.values(rawTempos).some(v => v === 'P' || v === 'F' || v === 'J')
        )
        
        if (hasValidTempos) {
          newAbsences[aId][dia] = { ...rawTempos }
        } else if (!isSaidaOnly) {
          // Mapeia registros de entrada/binários para todos os tempos da turma
          const overallStatus: PresStatus = f.justificativa === 'Justificada' ? 'J' : (f.presente ? 'P' : 'F')
          const schedule = getTurmaSchedule(turmaObj)
          const temposMap: Record<string, PresStatus> = {}
          schedule.tempos.forEach(t => {
            temposMap[t.id] = overallStatus
          })
          newAbsences[aId][dia] = temposMap
        }

        const hEntrada = (!isSaidaOnly && f.presente !== false)
          ? (f.dados?.horaEntrada || f.dados?.horaRegistro || f.horaRegistro)
          : null
        const rawHSaida = f.dados?.saidaHorario || f.saidaHorario
        const rawRSaida = f.dados?.saidaResponsavel || f.saidaResponsavel
        const hSaida = rawHSaida && String(rawHSaida) !== 'null' ? rawHSaida : null
        const rSaida = rawRSaida && String(rawRSaida) !== 'null' ? rawRSaida : null

        const cancelKey = `${aId}_${dia}`
        const isRecentlyCancelled = Boolean(
          recentlyCancelledRef.current[cancelKey] &&
          (Date.now() - recentlyCancelledRef.current[cancelKey] < 15000)
        )
        const isCancelada = isRecentlyCancelled || (!hSaida && Boolean(f.dados?.saidaCancelada || f.saidaCancelada))

        if (isCancelada) {
          if (!newSaidasCanceladas[aId]) newSaidasCanceladas[aId] = {}
          newSaidasCanceladas[aId][dia] = true
        }

        if (hEntrada) {
          if (!newHorariosEntrada[aId]) newHorariosEntrada[aId] = {}
          newHorariosEntrada[aId][dia] = hEntrada
        }
        if (hSaida && !isCancelada) {
          if (!newHorariosSaida[aId]) newHorariosSaida[aId] = {}
          newHorariosSaida[aId][dia] = formatTimeFromIso(hSaida) || hSaida
        }
        if (rSaida && !isCancelada) {
          if (!newResponsaveisSaida[aId]) newResponsaveisSaida[aId] = {}
          newResponsaveisSaida[aId][dia] = rSaida
        }
      })

      // Preservar cancelamentos recentes mesmo que o aluno ainda não possuía linha em freqTurma
      Object.entries(recentlyCancelledRef.current).forEach(([k, ts]) => {
        if (Date.now() - ts < 15000) {
          const [aId, dia] = k.split('_')
          if (aId && dia) {
            if (!newSaidasCanceladas[aId]) newSaidasCanceladas[aId] = {}
            newSaidasCanceladas[aId][dia] = true
            if (newHorariosSaida[aId]) delete newHorariosSaida[aId][dia]
            if (newResponsaveisSaida[aId]) delete newResponsaveisSaida[aId][dia]
          }
        }
      })

      setAbsences(newAbsences)
      setHorariosEntrada(newHorariosEntrada)
      setHorariosSaida(newHorariosSaida)
      setResponsaveisSaida(newResponsaveisSaida)
      setSaidasCanceladas(newSaidasCanceladas)
    }
  }, [freqTurma, turmaObj])

  const getStatus = useCallback((alunoId: string, dia: string, tempoId: string): PresStatus => {
    const studentDay = absences[String(alunoId)]?.[dia]
    if (studentDay && studentDay[tempoId]) {
      return studentDay[tempoId]
    }
    
    // O padrão absoluto para qualquer aluno sem registro é '-'
    return '-'
  }, [absences])

  const setStatus = (alunoId: string, dia: string, tempoId: string, statusNext: PresStatus) => {
    const aId = String(alunoId)
    setAbsences(prev => {
      const studentData = prev[aId] || {}
      const dayData = studentData[dia] || {}
      
      if (statusNext === '-') {
        const updatedDayData = { ...dayData }
        delete updatedDayData[tempoId]
        const remainingTempos = Object.keys(updatedDayData)
        if (remainingTempos.length === 0 || Object.values(updatedDayData).every(v => v === '-')) {
          const updatedStudentData = { ...studentData }
          delete updatedStudentData[dia]
          return {
            ...prev,
            [aId]: updatedStudentData
          }
        }
        return {
          ...prev,
          [aId]: {
            ...studentData,
            [dia]: updatedDayData
          }
        }
      }

      const updatedDayData = {
        ...dayData,
        [tempoId]: statusNext
      }

      return {
        ...prev,
        [aId]: {
          ...studentData,
          [dia]: updatedDayData
        }
      }
    })
  }

  const handleConfirmarSaidaInfantil = async () => {
    if (!saidaModalData) return
    const { aluno, dia } = saidaModalData
    const quemRetirou = (customResponsavel.trim() || saidaModalResponsavel.trim()) || 'Não informado'
    const horaSaida = saidaModalHora || getCampoGrandeNowTime()
    const aId = String(aluno.id)

    setSalvandoSaida(true)
    try {
      delete recentlyCancelledRef.current[`${aId}_${dia}`]
      setSaidasCanceladas(prev => ({
        ...prev,
        [aId]: { ...(prev[aId] || {}), [dia]: false }
      }))

      // 1. Atualiza estado local de saída e responsável
      setHorariosSaida(prev => ({
        ...prev,
        [aId]: { ...(prev[aId] || {}), [dia]: horaSaida }
      }))
      setResponsaveisSaida(prev => ({
        ...prev,
        [aId]: { ...(prev[aId] || {}), [dia]: quemRetirou }
      }))

      // 2. Transmite a saída para a API /api/saida/calls (POST) que atualiza /chamadas e dispara Realtime para o Monitor TV
      const nowIso = new Date().toISOString()
      const confirmedAtIso = getLocalIsoString(dia, horaSaida)
      let currentOperatorName: string | undefined
      try {
        const rawUser = typeof window !== 'undefined' ? localStorage.getItem('edu-current-user') : null
        if (rawUser) {
          const parsedUser = JSON.parse(rawUser)
          currentOperatorName = parsedUser?.nome || parsedUser?.name || parsedUser?.email || undefined
        }
      } catch { /* ignore */ }
      
      await fetch('/api/saida/calls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: `infantil-${aId}-${dia}`,
          studentId: aId,
          studentName: aluno.nome,
          studentClass: aluno.turmaNome || turmaObj?.nome || aluno.turma || '',
          studentPhoto: getStudentPhoto(aluno) || aluno.foto || aluno.imagem1 || null,
          guardianId: 'manual-infantil',
          guardianName: quemRetirou,
          calledAt: nowIso,
          confirmedAt: confirmedAtIso,
          status: 'confirmed',
          source: 'manual',
          operatorId: currentOperatorName,
          authorizedBy: currentOperatorName,
          confirmedBy: currentOperatorName,
        })
      })

      // 3. Salvar o registro de saída na API de frequências sem alterar os tempos nem criar entrada manual fictícia
      const existing = (freqTurma || combinedFreqs)?.find(f => normalizeAlunoIdKey(f.aluno_id || f.alunoId) === normalizeAlunoIdKey(aId) && isSameDay(f.data, dia))
      const safeExistingId = existing?.id && !String(existing.id).startsWith('CATRACA-') ? existing.id : undefined
      const existingEntrada = !isRegistroApenasSaida(existing)
        ? (horariosEntrada[aId]?.[dia] || existing?.dados?.horaEntrada || existing?.horaRegistro || existing?.dados?.horaRegistro || undefined)
        : undefined
      const isIndef = existingEntrada === 'indefinido' || Boolean(existing?.dados?.horarioIndefinido || existing?.horarioIndefinido)

      const recordsToSave = [{
        id: safeExistingId,
        alunoId: aluno.id,
        turmaId: turmaId,
        data: dia,
        anoLetivo: filtroAno,
        presente: existing?.presente ?? true,
        justificativa: existing?.justificativa || '',
        tempos: existing?.tempos || existing?.dados?.tempos || null,
        notifyPush: false,
        registradoPor: existing?.registradoPor || existing?.dados?.registradoPor || currentOperatorName || null,
        origem: existing?.origem || existing?.dados?.origem || null,
        horaRegistro: isIndef ? null : existingEntrada,
        horaEntrada: isIndef ? null : existingEntrada,
        horarioIndefinido: isIndef,
        dados: {
          ...(existing?.dados || {}),
          ...(existingEntrada && !isIndef ? { horaEntrada: existingEntrada, horaRegistro: existingEntrada } : {}),
          horarioIndefinido: isIndef,
          saidaCancelada: false,
          saidaHorario: horaSaida,
          saidaResponsavel: quemRetirou,
          saidaOrigem: 'manual',
          ...(currentOperatorName ? { saidaUsuario: currentOperatorName } : {}),
          anoLetivo: filtroAno
        }
      }]

      await fetch('/api/academico/frequencias', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(recordsToSave)
      })

      if (refetchFreq) refetchFreq()
      if (refetchFreqDia) refetchFreqDia()
      if (refetchAllFreqs) refetchAllFreqs()
      if (refetchSaidaCalls) refetchSaidaCalls()

      setSaidaModalData(null)
      setCustomResponsavel('')
      setSaidaModalResponsavel('')
    } catch (err: any) {
      alert('Erro ao registrar saída: ' + (err.message || 'Erro desconhecido'))
    } finally {
      setSalvandoSaida(false)
    }
  }

  const handleCancelarSaidaInfantil = async (aluno: any, dia: string) => {
    const aId = String(aluno.id)
    recentlyCancelledRef.current[`${aId}_${dia}`] = Date.now()
    
    // 1. Marca explicitamente como cancelada e limpa o estado local de saída
    setSaidasCanceladas(prev => ({
      ...prev,
      [aId]: { ...(prev[aId] || {}), [dia]: true }
    }))
    setHorariosSaida(prev => {
      const copy = { ...prev }
      if (copy[aId]) {
        const dayCopy = { ...copy[aId] }
        delete dayCopy[dia]
        copy[aId] = dayCopy
      }
      return copy
    })
    setResponsaveisSaida(prev => {
      const copy = { ...prev }
      if (copy[aId]) {
        const dayCopy = { ...copy[aId] }
        delete dayCopy[dia]
        copy[aId] = dayCopy
      }
      return copy
    })

    // 2. Persiste a remoção da saída no banco de dados (/api/academico/frequencias) e em /api/saida/calls
    try {
      const existing =
        freqTurma?.find(f => normalizeAlunoIdKey(f.aluno_id || f.alunoId) === normalizeAlunoIdKey(aId) && isSameDay(f.data, dia)) ||
        combinedFreqs?.find(f => normalizeAlunoIdKey(f.aluno_id || f.alunoId) === normalizeAlunoIdKey(aId) && isSameDay(f.data, dia))
      const safeExistingId = existing?.id && !String(existing.id).startsWith('CATRACA-') ? existing.id : undefined
      const existingEntrada = !isRegistroApenasSaida(existing)
        ? (horariosEntrada[aId]?.[dia] || existing?.dados?.horaEntrada || existing?.horaRegistro || existing?.dados?.horaRegistro || undefined)
        : undefined
      const isIndef = existingEntrada === 'indefinido' || Boolean(existing?.dados?.horarioIndefinido || existing?.horarioIndefinido)

      const recordToSave = {
        id: safeExistingId,
        alunoId: aluno.id,
        turmaId: turmaId || existing?.turma_id || aluno.turma,
        data: dia,
        anoLetivo: filtroAno,
        presente: existing?.presente ?? true,
        justificativa: existing?.justificativa || '',
        tempos: existing?.tempos || existing?.dados?.tempos || { '1': 'P', '2': 'P', '3': 'P', '4': 'P' },
        notifyPush: false,
        registradoPor: (!isRegistroApenasSaida(existing) && (existing?.registradoPor || existing?.dados?.registradoPor)) || 'Manual',
        origem: (!isRegistroApenasSaida(existing) && (existing?.origem || existing?.dados?.origem)) || 'manual',
        horaRegistro: isIndef ? null : (existingEntrada || null),
        horaEntrada: isIndef ? null : (existingEntrada || null),
        horarioIndefinido: isIndef,
        dados: {
          ...(existing?.dados || {}),
          ...(existingEntrada && !isIndef ? { horaEntrada: existingEntrada, horaRegistro: existingEntrada } : { horaEntrada: null, horaRegistro: null }),
          horarioIndefinido: isIndef,
          saidaCancelada: true,
          saidaHorario: null,
          saidaResponsavel: null,
          saidaOrigem: null,
          saidas: [],
          totalSaidas: 0,
          ultimaSaida: null,
          anoLetivo: filtroAno
        }
      }

      const nowIso = new Date().toISOString()

      await Promise.all([
        fetch('/api/academico/frequencias', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify([recordToSave])
        }),
        fetch('/api/saida/calls', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: `infantil-${aId}-${dia}`,
            studentId: aId,
            studentName: aluno.nome,
            studentClass: turmaObj?.nome || '',
            guardianId: 'manual-infantil',
            guardianName: 'Saída Cancelada',
            calledAt: nowIso,
            confirmedAt: null,
            status: 'cancelled',
            isRevert: true,
            source: 'manual'
          })
        }).catch(console.error)
      ])

      await fetch('/api/saida/calls', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: `infantil-${aId}-${dia}`,
          studentId: aId,
          date: dia,
          cancelStudentDate: true
        })
      }).catch(console.error)

      await Promise.allSettled([
        refetchFreq ? refetchFreq() : Promise.resolve(),
        refetchFreqDia ? refetchFreqDia() : Promise.resolve(),
        refetchAllFreqs ? refetchAllFreqs() : Promise.resolve(),
        refetchSaidaCalls ? refetchSaidaCalls() : Promise.resolve(),
      ])
    } catch (err: any) {
      console.error('Erro ao salvar cancelamento de saída:', err)
    }
  }

  const handleSave = async () => {
    if (salvando) return
    setSalvando(true)
    const recordsToSave: any[] = []
    const deletePromises: Promise<any>[] = []
    const schedule = getTurmaSchedule(turmaObj)
    
    alunosDaTurma.forEach(a => {
      diasPeriodo.forEach(dia => {
        const studentDay = absences[String(a.id)]?.[dia] || {}
        const tempos: Record<string, PresStatus> = {}
        schedule.tempos.forEach(t => {
          tempos[t.id] = studentDay[t.id] || '-'
        })
        
        const calc = calcularFrequenciaDia(tempos, schedule.segmento)
        const targetIdKey = normalizeAlunoIdKey(a.id)
        const existing =
          freqTurma?.find(f => normalizeAlunoIdKey(f.aluno_id || f.alunoId) === targetIdKey && isSameDay(f.data, dia)) ||
          combinedFreqs?.find(f => normalizeAlunoIdKey(f.aluno_id || f.alunoId) === targetIdKey && isSameDay(f.data, dia))
        const safeExistingId = existing?.id && !String(existing.id).startsWith('CATRACA-') ? existing.id : undefined
        const hasPersistedRecord = Boolean(safeExistingId)
        
        const isAllDash = Object.values(tempos).every(v => v === '-')
        if (isAllDash) {
          if (existing?.id || existing) {
            setHorariosEntrada(prev => {
              const copy = { ...prev }
              if (copy[a.id]) delete copy[a.id][dia]
              return copy
            })
            setHorariosSaida(prev => {
              const copy = { ...prev }
              if (copy[a.id]) delete copy[a.id][dia]
              return copy
            })
            setResponsaveisSaida(prev => {
              const copy = { ...prev }
              if (copy[a.id]) delete copy[a.id][dia]
              return copy
            })
            setAbsences(prev => {
              const copy = { ...prev }
              if (copy[a.id]) delete copy[a.id][dia]
              return copy
            })

            const queryParam = `id=${safeExistingId || ''}&aluno_id=${a.id}&data=${dia}`
            deletePromises.push(fetch(`/api/academico/frequencias?${queryParam}`, { method: 'DELETE' }))
          }
          return
        }

        const portariaEv = (portariaEventsList || []).find((ev: any) => {
          const evAlunoId = normalizeAlunoIdKey(ev.aluno_id || ev.alunoId || '')
          const evEquipId = normalizeAlunoIdKey(ev.user_id_equipamento || '')
          const matchesAluno = (evAlunoId && evAlunoId === targetIdKey) || (evEquipId && evEquipId === targetIdKey)
          if (!matchesAluno) return false
          if (ev.status && ev.status !== 'sucesso') return false
          const sentido = String(ev.sentido || ev.tipo || '').toLowerCase()
          if (sentido === 'saida') return false
          const evDateStr = String(ev.data_hora || ev.created_at || ev.data || '').split('T')[0]
          return evDateStr === dia
        })

        let horaCatraca: string | undefined = undefined
        if (portariaEv) {
          const rawTime = portariaEv.data_hora || portariaEv.created_at || portariaEv.data
          if (rawTime) {
            try {
              const d = new Date(rawTime)
              if (!isNaN(d.getTime())) {
                const h = String(d.getUTCHours()).padStart(2, '0')
                const m = String(d.getUTCMinutes()).padStart(2, '0')
                horaCatraca = `${h}:${m}`
              }
            } catch {}
          }
        }

        const isExistingSaidaOnly = isRegistroApenasSaida(existing)
        const existingRegPor = String(existing?.registradoPor || existing?.dados?.registradoPor || '')
        const existingOrigem = String(existing?.origem || existing?.dados?.origem || '')
        const isCatraca =
          !!portariaEv ||
          (!isExistingSaidaOnly && (
            existingOrigem === 'catraca' ||
            existingRegPor.toLowerCase().includes('catraca') ||
            existingRegPor.toLowerCase().includes('idface')
          ))
        const nowTime = new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Campo_Grande', hour: '2-digit', minute: '2-digit' })
        
        const customEntrada = horariosEntrada[String(a.id)]?.[dia]
        const customSaida = horariosSaida[String(a.id)]?.[dia]
        const customRespSaida = responsaveisSaida[String(a.id)]?.[dia]
        const isSaidaCancelada = Boolean(
          saidasCanceladas[String(a.id)]?.[dia] ||
          (!customSaida && (existing?.dados?.saidaCancelada || existing?.saidaCancelada))
        )

        const isHorarioIndefinido =
          calc.presente &&
          (customEntrada === 'indefinido' || (customEntrada === undefined && Boolean(existing?.dados?.horarioIndefinido || existing?.horarioIndefinido)))
        const existingHoraEntrada = (!isExistingSaidaOnly && existing?.presente !== false)
          ? (existing?.dados?.horaEntrada || existing?.horaRegistro || existing?.dados?.horaRegistro)
          : null
        const finalHoraEntrada = (!calc.presente || isHorarioIndefinido)
          ? null
          : (customEntrada || horaCatraca || existingHoraEntrada || nowTime)

        // Verificar se houve alteração real em relação ao registro existente no banco
        const rawExistingTempos = (existing?.tempos || existing?.dados?.tempos) as Record<string, string> | undefined
        const hasValidExistingTempos = Boolean(
          rawExistingTempos &&
          typeof rawExistingTempos === 'object' &&
          Object.values(rawExistingTempos).some(v => v === 'P' || v === 'F' || v === 'J')
        )
        const effectiveExistingTempos: Record<string, string> = {}
        if (hasPersistedRecord && !isExistingSaidaOnly) {
          if (hasValidExistingTempos && rawExistingTempos) {
            schedule.tempos.forEach(t => {
              effectiveExistingTempos[t.id] = rawExistingTempos[t.id] || '-'
            })
          } else {
            const overallExistingStatus: PresStatus =
              existing?.justificativa === 'Justificada' || String(existing?.justificativa || '').toLowerCase().includes('justifica')
                ? 'J'
                : (existing?.presente ? 'P' : 'F')
            schedule.tempos.forEach(t => {
              effectiveExistingTempos[t.id] = overallExistingStatus
            })
          }
        }

        const calcTempos = calc.temposEfetivos || {}
        const temposKeys = Array.from(new Set([...Object.keys(effectiveExistingTempos), ...Object.keys(calcTempos)]))
        const isTemposDifferent = temposKeys.some(k => (effectiveExistingTempos[k] || '-') !== (calcTempos[k] || '-'))
        const isPresenteDifferent = hasPersistedRecord && !isExistingSaidaOnly ? Boolean(existing.presente) !== Boolean(calc.presente) : true
        const isJustificativaDifferent = hasPersistedRecord && !isExistingSaidaOnly
          ? String(existing?.justificativa || '').trim() !== String(calc.justificativa || '').trim()
          : false

        const existingHorarioIndefinido = Boolean(existing?.dados?.horarioIndefinido || existing?.horarioIndefinido)
        const isEntradaDifferent =
          (existingHoraEntrada || null) !== (finalHoraEntrada || null) ||
          existingHorarioIndefinido !== isHorarioIndefinido

        const effectiveSaidaCancelada = isSaidaCancelada && !customSaida ? true : false
        const existingSaidaCancelada = Boolean(existing?.dados?.saidaCancelada || existing?.saidaCancelada)
        const effectiveSaidaHorario = effectiveSaidaCancelada ? null : (customSaida || existing?.dados?.saidaHorario || null)
        const existingSaidaHorario = existing?.dados?.saidaHorario || existing?.saidaHorario || null
        const effectiveSaidaResp = effectiveSaidaCancelada ? null : (customRespSaida || existing?.dados?.saidaResponsavel || null)
        const existingSaidaResp = existing?.dados?.saidaResponsavel || existing?.saidaResponsavel || null
        const isSaidaDifferent =
          effectiveSaidaCancelada !== existingSaidaCancelada ||
          (formatTimeFromIso(effectiveSaidaHorario) || effectiveSaidaHorario || null) !== (formatTimeFromIso(existingSaidaHorario) || existingSaidaHorario || null) ||
          (effectiveSaidaResp || null) !== (existingSaidaResp || null)

        const hasStatusChanged = !hasPersistedRecord || isExistingSaidaOnly || isPresenteDifferent || isJustificativaDifferent
        const hasAnyModification = hasStatusChanged || isTemposDifferent || isEntradaDifferent || isSaidaDifferent

        // Se o aluno já possui frequência registrada no banco e nada foi alterado para ele, não salvar novamente
        if (!hasAnyModification) {
          return
        }

        recordsToSave.push({
          id: safeExistingId,
          alunoId: a.id,
          turmaId: turmaId,
          data: dia,
          anoLetivo: filtroAno,
          presente: calc.presente,
          justificativa: calc.justificativa,
          tempos: calc.temposEfetivos,
          notifyPush: hasStatusChanged,
          registradoPor: isCatraca && calc.presente && !isHorarioIndefinido ? (!isExistingSaidaOnly && existingRegPor ? existingRegPor : 'Catraca iDFace') : 'Manual',
          origem: isCatraca && calc.presente && !isHorarioIndefinido ? 'catraca' : 'manual',
          horaRegistro: finalHoraEntrada,
          horaEntrada: finalHoraEntrada,
          horarioIndefinido: isHorarioIndefinido,
          dados: {
            ...(existing?.dados || {}),
            horarioIndefinido: isHorarioIndefinido,
            horaEntrada: finalHoraEntrada,
            horaRegistro: finalHoraEntrada,
            saidaCancelada: isSaidaCancelada && !customSaida ? true : false,
            saidaHorario: isSaidaCancelada && !customSaida ? null : (customSaida || existing?.dados?.saidaHorario || null),
            saidaResponsavel: isSaidaCancelada && !customSaida ? null : (customRespSaida || existing?.dados?.saidaResponsavel || null),
            saidaOrigem: isSaidaCancelada && !customSaida ? null : (existing?.dados?.saidaOrigem || null),
            ...(isSaidaCancelada && !customSaida ? { saidas: [], totalSaidas: 0, ultimaSaida: null } : {}),
          }
        })
      })
    })

    try {
      if (deletePromises.length > 0) {
        await Promise.all(deletePromises)
      }

      if (recordsToSave.length > 0) {
        const response = await fetch('/api/academico/frequencias', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(recordsToSave)
        })

        if (!response.ok) {
          const err = await response.json()
          alert('Erro ao salvar: ' + (err.error || response.statusText))
          return
        }
      }

      setSalvo(true)
      if (refetchFreq) refetchFreq()
      if (refetchFreqDia) refetchFreqDia()
      if (refetchAllFreqs) refetchAllFreqs()
      setTimeout(() => {
        setSalvo(false)
      }, 1500)
    } catch (error: any) {
      alert('Erro na requisição: ' + error.message)
    } finally {
      setSalvando(false)
    }
  }

  // Ação de salvar registros manuais do modal global
  const handleSaveManualRegistro = async () => {
    setSalvandoManual(true)
    const recordsToSave: any[] = []
    
    for (const alunoId of Object.keys(absencesManual)) {
      const aluno = alunos.find(a => String(a.id) === String(alunoId))
      if (!aluno) continue
      
      const turmaObj = turmas.find(t => String(t.id) === String(aluno.turma))
      if (!turmaObj) continue

      const schedule = getTurmaSchedule(turmaObj)
      const studentDay = absencesManual[alunoId] || {}
      
      const tempos: Record<string, PresStatus> = {}
      const existingFreq = combinedFreqs?.find(f => normalizeAlunoIdKey(f.aluno_id || f.alunoId) === normalizeAlunoIdKey(aluno.id) && isSameDay(f.data, registroManualData))
      const rawExistingTempos = existingFreq?.tempos || existingFreq?.dados?.tempos

      schedule.tempos.forEach(t => {
        if (studentDay[t.id]) {
           tempos[t.id] = studentDay[t.id]
        } else if (rawExistingTempos && rawExistingTempos[t.id]) {
           tempos[t.id] = rawExistingTempos[t.id] || '-'
        } else {
           tempos[t.id] = '-'
        }
      })
      
      const calc = calcularFrequenciaDia(tempos, schedule.segmento)
      
      const targetIdKey = normalizeAlunoIdKey(aluno.id)
      const portariaEv = (portariaEventsList || []).find((ev: any) => {
        const evAlunoId = normalizeAlunoIdKey(ev.aluno_id || ev.alunoId || '')
        const evEquipId = normalizeAlunoIdKey(ev.user_id_equipamento || '')
        const matchesAluno = (evAlunoId && evAlunoId === targetIdKey) || (evEquipId && evEquipId === targetIdKey)
        if (!matchesAluno) return false
        if (ev.status && ev.status !== 'sucesso') return false
        const sentido = String(ev.sentido || ev.tipo || '').toLowerCase()
        if (sentido === 'saida') return false
        const evDateStr = String(ev.data_hora || ev.created_at || ev.data || '').split('T')[0]
        return evDateStr === registroManualData
      })

      let horaCatraca: string | undefined = undefined
      if (portariaEv) {
        const rawTime = portariaEv.data_hora || portariaEv.created_at || portariaEv.data
        if (rawTime) {
          try {
            const d = new Date(rawTime)
            if (!isNaN(d.getTime())) {
              const h = String(d.getUTCHours()).padStart(2, '0')
              const m = String(d.getUTCMinutes()).padStart(2, '0')
              horaCatraca = `${h}:${m}`
            }
          } catch {}
        }
      }

      const isExistingSaidaOnly = isRegistroApenasSaida(existingFreq)
      const existingRegPor = String(existingFreq?.registradoPor || existingFreq?.dados?.registradoPor || '')
      const existingOrigem = String(existingFreq?.origem || existingFreq?.dados?.origem || '')
      const isCatraca =
        !!portariaEv ||
        (!isExistingSaidaOnly && (
          existingOrigem === 'catraca' ||
          existingRegPor.toLowerCase().includes('catraca') ||
          existingRegPor.toLowerCase().includes('idface')
        ))
      const nowTime = new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Campo_Grande', hour: '2-digit', minute: '2-digit' })

      const manualHora = horariosEntrada[aluno.id]?.[registroManualData]
      const isHorarioIndefinido =
        calc.presente &&
        (manualHora === 'indefinido' || (manualHora === undefined && Boolean(existingFreq?.dados?.horarioIndefinido || existingFreq?.horarioIndefinido)))

      let finalHoraRegistro: string | null = null
      if (calc.presente && !isHorarioIndefinido) {
        if (manualHora && manualHora !== 'indefinido') {
          finalHoraRegistro = manualHora
        } else if (horaCatraca) {
          finalHoraRegistro = horaCatraca
        } else if (!isExistingSaidaOnly && existingFreq?.presente !== false && (existingFreq?.dados?.horaEntrada || existingFreq?.horaRegistro || existingFreq?.dados?.horaRegistro)) {
          finalHoraRegistro = existingFreq?.dados?.horaEntrada || existingFreq?.horaRegistro || existingFreq?.dados?.horaRegistro
        } else {
          finalHoraRegistro = nowTime
        }
      }

      const safeManualId = existingFreq?.id && !String(existingFreq.id).startsWith('CATRACA-') ? existingFreq.id : undefined
      const hasPersistedManual = Boolean(safeManualId) && !isExistingSaidaOnly

      const hasValidExistingManualTempos = Boolean(
        rawExistingTempos &&
        typeof rawExistingTempos === 'object' &&
        Object.values(rawExistingTempos).some(v => v === 'P' || v === 'F' || v === 'J')
      )
      const effectiveExistingManualTempos: Record<string, string> = {}
      if (hasPersistedManual) {
        if (hasValidExistingManualTempos && rawExistingTempos) {
          schedule.tempos.forEach(t => {
            effectiveExistingManualTempos[t.id] = rawExistingTempos[t.id] || '-'
          })
        } else {
          const overallExistingStatus: PresStatus =
            existingFreq?.justificativa === 'Justificada' || String(existingFreq?.justificativa || '').toLowerCase().includes('justifica')
              ? 'J'
              : (existingFreq?.presente ? 'P' : 'F')
          schedule.tempos.forEach(t => {
            effectiveExistingManualTempos[t.id] = overallExistingStatus
          })
        }
      }

      const calcManualTempos = calc.temposEfetivos || {}
      const manualTemposKeys = Array.from(new Set([...Object.keys(effectiveExistingManualTempos), ...Object.keys(calcManualTempos)]))
      const isManualTemposDifferent = manualTemposKeys.some(k => (effectiveExistingManualTempos[k] || '-') !== (calcManualTempos[k] || '-'))
      const isManualPresenteDifferent = hasPersistedManual ? Boolean(existingFreq.presente) !== Boolean(calc.presente) : true
      const isManualJustificativaDifferent = hasPersistedManual
        ? String(existingFreq?.justificativa || '').trim() !== String(calc.justificativa || '').trim()
        : false
      const existingManualHora = (!isExistingSaidaOnly && existingFreq?.presente !== false)
        ? (existingFreq?.dados?.horaEntrada || existingFreq?.horaRegistro || existingFreq?.dados?.horaRegistro || null)
        : null
      const isManualEntradaDifferent =
        (existingManualHora || null) !== (finalHoraRegistro || null) ||
        Boolean(existingFreq?.dados?.horarioIndefinido || existingFreq?.horarioIndefinido) !== isHorarioIndefinido

      const hasManualStatusChanged = !hasPersistedManual || isManualPresenteDifferent || isManualJustificativaDifferent
      const hasAnyManualModification = hasManualStatusChanged || isManualTemposDifferent || isManualEntradaDifferent

      if (!hasAnyManualModification) {
        continue
      }

      recordsToSave.push({
        id: safeManualId,
        alunoId: aluno.id,
        turmaId: turmaObj.id,
        data: registroManualData,
        anoLetivo: turmaObj.ano || filtroAno,
        presente: calc.presente,
        justificativa: calc.justificativa,
        tempos: calc.temposEfetivos,
        notifyPush: hasManualStatusChanged,
        registradoPor: isCatraca && calc.presente && !isHorarioIndefinido ? (!isExistingSaidaOnly && existingRegPor ? existingRegPor : 'Catraca iDFace') : 'Manual',
        origem: isCatraca && calc.presente && !isHorarioIndefinido ? 'catraca' : 'manual',
        horaRegistro: finalHoraRegistro,
        horaEntrada: finalHoraRegistro,
        horarioIndefinido: isHorarioIndefinido,
        dados: {
          ...(existingFreq?.dados || {}),
          horarioIndefinido: isHorarioIndefinido,
          horaEntrada: finalHoraRegistro,
          horaRegistro: finalHoraRegistro,
        }
      })
    }

    if (recordsToSave.length === 0) {
      setSalvandoManual(false)
      setShowRegistroManualModal(false)
      return
    }

    try {
      const response = await fetch('/api/academico/frequencias', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(recordsToSave)
      })

      if (response.ok) {
        if (refetchFreqDia) refetchFreqDia()
        if (refetchAllFreqs) refetchAllFreqs()
        if (turmaSel && refetchFreq) refetchFreq()
        setAbsencesManual({})
        setTimeout(() => {
          setSalvandoManual(false)
          setShowRegistroManualModal(false)
        }, 500)
      } else {
        const err = await response.json()
        alert('Erro ao salvar: ' + (err.error || response.statusText))
        setSalvandoManual(false)
      }
    } catch (error: any) {
      alert('Erro na requisição: ' + error.message)
      setSalvandoManual(false)
    }
  }

  // Calc freq geral do aluno na turma (baseado em tempos)
  const calcFreqGeral = useCallback((alunoId: string) => {
    const datasAtivas = new Set<string>()
    Object.values(absences).forEach(studentDays => {
      Object.keys(studentDays).forEach(dia => datasAtivas.add(dia))
    })

    if (datasAtivas.size === 0) return null

    let totalContabilizado = 0
    let faltasContabilizadas = 0
    const schedule = getTurmaSchedule(turmaObj)
    
    datasAtivas.forEach(dia => {
      let tempos: Record<string, PresStatus> = {}
      schedule.tempos.forEach(t => {
        tempos[t.id] = getStatus(alunoId, dia, t.id)
      })
      
      const calc = calcularFrequenciaDia(tempos, schedule.segmento)
      totalContabilizado += calc.totalTemposContabilizados
      faltasContabilizadas += calc.faltasContabilizadas
    })
    
    const presencas = totalContabilizado - faltasContabilizadas
    return totalContabilizado > 0 ? Math.round((presencas / totalContabilizado) * 100) : 100
  }, [absences, turmaObj, getStatus])

  // Obter lista de alunos ausentes / sem registro no dia (respeitando escopo global ou de turma)
  const getAbsenteesList = useCallback((overrideData?: string) => {
    const targetData = overrideData || dataSel
    const list: any[] = []
    
    // Obter todas as frequências correspondentes à data selecionada (mesclando combinedFreqs com freqDia e freqTurma)
    const freqsNoDia = (combinedFreqs || []).filter(f => isSameDay(f.data, targetData))
    
    // Criar um mapeamento rápido de frequência por aluno (indexado por ID bruto e normalizado)
    const freqMap = new Map<string, any>()
    freqsNoDia.forEach(f => {
      const rawKey = String(f.aluno_id || f.alunoId || '').trim()
      const normKey = normalizeAlunoIdKey(rawKey)
      if (rawKey) freqMap.set(rawKey, f)
      if (normKey) freqMap.set(normKey, f)
    })

    // Mapeamento de eventos de ENTRADA na catraca para a data selecionada
    const portariaEntradaMap = new Map<string, any>()
    ;(portariaEventsList || []).forEach((ev: any) => {
      if (ev?.status !== 'sucesso') return
      const sentido = String(ev.sentido || ev.tipo || '').toLowerCase()
      if (sentido === 'saida') return
      const evDateStr = String(ev.data_hora || ev.created_at || ev.data || '').split('T')[0]
      if (evDateStr !== targetData) return
      const k1 = normalizeAlunoIdKey(ev.aluno_id || ev.alunoId || '')
      const k2 = normalizeAlunoIdKey(ev.user_id_equipamento || '')
      if (k1) portariaEntradaMap.set(k1, ev)
      if (k2) portariaEntradaMap.set(k2, ev)
    })

    // Filtrar alunos baseados na seleção da turma e filtros globais
    const targetAlunos = (turmaSel && !overrideData) 
      ? alunosDaTurma 
      : alunos.filter((aluno: any) => {
          if (overrideData) return true
          const tObj = turmas.find(t => String(t.id) === String(aluno.turma) || t.nome === aluno.turma || t.codigo === aluno.turma)
          if (!tObj) return true
          const matchesSegmento = !filtroSegmento || (tObj as any).dados?.segmento === filtroSegmento
          const term = normalizeSearchText(filtroBusca)
          const matchesBusca = !term ||
            normalizeSearchText(tObj.nome).includes(term) ||
            normalizeSearchText(aluno.nome).includes(term) ||
            normalizeSearchText(aluno.id).includes(term) ||
            (aluno.matricula && normalizeSearchText(aluno.matricula).includes(term))
          return matchesSegmento && matchesBusca
        })

    targetAlunos.forEach((aluno: any) => {
      const tObj = turmas.find(t => String(t.id) === String(aluno.turma) || t.nome === aluno.turma || t.codigo === aluno.turma)
      const turmaNome = tObj?.nome || aluno.turma_nome || aluno.turma || 'Sem Turma'
      const schedule = tObj ? getTurmaSchedule(tObj) : { segmento: aluno.segmento || 'Ensino Fundamental I', tempos: [{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }, { id: '5' }] }
      const normId = normalizeAlunoIdKey(aluno.id)
      const freqRecord = freqMap.get(String(aluno.id).trim()) || freqMap.get(normId)
      const portariaEvEntrada = portariaEntradaMap.get(normId)
      const isSaidaOnly = isRegistroApenasSaida(freqRecord) && !portariaEvEntrada

      const isIntegral = Boolean(
        isAlunoIntegralIntermediario(aluno, turmas) ||
        aluno.isIntegralIntermediario === true ||
        aluno.dados?.isIntegralIntermediario === true ||
        aluno.modalidade === 'INTEGRAL/INTERMEDIÁRIO'
      )
      
      let tempos: Record<string, PresStatus> = {}
      
      if (freqRecord && !isSaidaOnly) {
        // Tem registro válido de entrada/frequência no banco para esse dia
        const rawTempos = freqRecord.tempos || freqRecord.dados?.tempos
        const hasValidTempos = Boolean(
          rawTempos &&
          typeof rawTempos === 'object' &&
          Object.values(rawTempos).some(v => v === 'P' || v === 'F' || v === 'J')
        )
        if (hasValidTempos) {
          const fallbackStatus: PresStatus = freqRecord.presente ? 'P' : '-'
          schedule.tempos.forEach(t => {
            tempos[t.id] = rawTempos[t.id] || fallbackStatus
          })
        } else {
          const overallStatus: PresStatus = freqRecord.justificativa === 'Justificada' ? 'J' : (freqRecord.presente ? 'P' : 'F')
          schedule.tempos.forEach(t => {
            tempos[t.id] = overallStatus
          })
        }
      } else if (portariaEvEntrada) {
        // Passou na catraca de entrada -> Presente em todos os tempos
        schedule.tempos.forEach(t => {
          tempos[t.id] = 'P'
        })
      } else {
        // Não tem registro de entrada/frequência no banco para esse dia (ou apenas saída isolada)
        const defaultStatus: PresStatus = '-'
        schedule.tempos.forEach(t => {
          tempos[t.id] = defaultStatus
        })
      }

      // Agora calcular se há faltas nos tempos efetivos
      const calc = calcularFrequenciaDia(tempos, schedule.segmento)
      
      const temposFaltosos: string[] = []
      const temposSemRegistro: string[] = []
      schedule.tempos.forEach(t => {
        if (calc.temposEfetivos[t.id] === 'F') {
          temposFaltosos.push(t.id)
        }
        if (calc.temposEfetivos[t.id] === '-') {
          temposSemRegistro.push(t.id)
        }
      })

      // Adicionamos à lista se o aluno tiver alguma Falta Efetiva OU se estiver Sem Registro
      if (temposFaltosos.length > 0 || temposSemRegistro.length > 0) {
        const totalTempos = schedule.tempos.length
        const isInfantilOuFundI = schedule.segmento === 'Educação Infantil' || schedule.segmento === 'Ensino Fundamental I'
        
        let faltasStr = ''
        const onlySemRegistro = temposSemRegistro.length > 0 && temposFaltosos.length === 0
        
        if (onlySemRegistro) {
          faltasStr = 'Sem Registro'
        } else {
          const isFaltaTotal = isInfantilOuFundI 
            ? !calc.presente 
            : temposFaltosos.length === totalTempos
          faltasStr = isFaltaTotal ? 'Falta Total' : `Parcial (${temposFaltosos.map(i => `${i}ºT`).join(', ')})`
        }

        const rawTurno = aluno.turno || tObj?.turno || ''
        const normTurno = rawTurno.toLowerCase().includes('matutino') || rawTurno.toLowerCase().includes('manhã')
          ? 'Matutino'
          : (rawTurno.toLowerCase().includes('vespertino') || rawTurno.toLowerCase().includes('tarde') ? 'Vespertino' : 'Matutino')
        const turnoDisplay = isIntegral ? 'Integral/Intermediário' : normTurno

        list.push({
          id: aluno.id,
          matricula: aluno.matricula,
          foto: aluno.foto,
          foto_url: aluno.foto_url,
          dados: aluno.dados,
          nome: aluno.nome,
          turmaId: aluno.turma,
          turmaNome: turmaNome,
          anoLetivo: String(tObj?.ano || aluno.anoLetivo || aluno.dados?.anoLetivo || ''),
          turno: turnoDisplay,
          segmento: schedule.segmento,
          isIntegral: isIntegral,
          responsavel_telefone: aluno.responsavel_telefone || aluno.telefone || '',
          faltasStr: faltasStr,
          onlySemRegistro: onlySemRegistro,
          faltasCount: temposFaltosos.length,
          totalTempos: totalTempos,
          temposFalta: temposFaltosos,
          temposSemRegistro: temposSemRegistro,
          horaRegistro: !isSaidaOnly ? (freqRecord?.dados?.horaEntrada || freqRecord?.dados?.horaRegistro || freqRecord?.horaRegistro || null) : null
        })
      }
    })

    return list
  }, [alunos, turmas, turmaSel, dataSel, filtroSegmento, filtroBusca, combinedFreqs, portariaEventsList, alunosDaTurma, isSameDay])

  // Carregamento sob demanda e resiliente de fotos dos alunos visíveis
  // (Diário da Turma, Registro Manual de Não Identificados, Relatórios, Modais de Saída e Busca)
  useEffect(() => {
    const targetStudents: any[] = []

    if (alunosDaTurma && alunosDaTurma.length > 0) {
      targetStudents.push(...alunosDaTurma)
    }
    if (saidaModalData?.aluno) {
      targetStudents.push(saidaModalData.aluno)
    }
    if (confirmCancelSaidaModal?.aluno) {
      targetStudents.push(confirmCancelSaidaModal.aluno)
    }
    if (showRegistroManualModal && Array.isArray(alunos)) {
      const absenteesNow = getAbsenteesList(registroManualData || dataSel)
      targetStudents.push(...absenteesNow)
      targetStudents.push(...alunos)
    } else if (!turmaSel && Array.isArray(alunos) && alunos.length > 0) {
      // Pré-carrega em background os não identificados da data ativa para abertura instantânea do modal
      const absenteesMain = getAbsenteesList(dataSel)
      targetStudents.push(...absenteesMain.slice(0, 120))
    }
    if (showRelatorioModal && Array.isArray(alunos)) {
      if (relatorioAlunoId) {
        const found = alunos.find((a: any) => String(a.id) === String(relatorioAlunoId))
        if (found) targetStudents.push(found)
      }
      if (relatorioConsultado) {
        targetStudents.push(...alunos)
      }
    }
    if (!turmaSel && filtroBusca.trim().length >= 2 && Array.isArray(alunos)) {
      const q = normalizeSearchText(filtroBusca)
      const matched = alunos.filter((a: any) =>
        normalizeSearchText(a.nome).includes(q) ||
        normalizeSearchText(a.id).includes(q) ||
        normalizeSearchText(a.matricula).includes(q)
      ).slice(0, 60)
      targetStudents.push(...matched)
    }

    const idsToFetch: string[] = []
    for (const s of targetStudents) {
      const sId = String(s?.id || '').trim()
      if (!sId) continue
      if (fetchedPhotoIdsRef.current.has(sId) || inFlightPhotoIdsRef.current.has(sId)) continue
      const directPhoto = s?.foto || s?.foto_url || s?.imagem1 || s?.dados?.foto || s?.dados?.avatarUrl || s?.dados?.fotoUrl
      if (isValidStudentPhoto(directPhoto)) {
        fetchedPhotoIdsRef.current.add(sId)
        continue
      }
      idsToFetch.push(sId)
    }

    const uniqueIds = Array.from(new Set(idsToFetch))
    if (uniqueIds.length === 0) return

    uniqueIds.forEach(id => inFlightPhotoIdsRef.current.add(id))

    const fetchPhotosInBatches = async () => {
      const chunkSize = 45
      for (let i = 0; i < uniqueIds.length; i += chunkSize) {
        const chunk = uniqueIds.slice(i, i + chunkSize)
        if (!isMountedRef.current) {
          chunk.forEach(id => inFlightPhotoIdsRef.current.delete(id))
          continue
        }
        try {
          const res = await apiFetch(`/api/alunos?photosOnly=true&ids=${encodeURIComponent(chunk.join(','))}`)
          if (!res.ok) continue
          const json = await res.json()
          if (json?.photos && typeof json.photos === 'object' && isMountedRef.current) {
            const newPhotos = json.photos as Record<string, string>
            setStudentPhotosMap(prev => ({ ...prev, ...newPhotos }))
            const loadedKeys = Object.keys(newPhotos)
            if (loadedKeys.length > 0) {
              setFailedPhotoIds(prev => {
                let changed = false
                const next = { ...prev }
                for (const k of loadedKeys) {
                  if (next[k]) {
                    delete next[k]
                    changed = true
                  }
                }
                return changed ? next : prev
              })
            }
            chunk.forEach(id => fetchedPhotoIdsRef.current.add(id))
          }
        } catch (err) {
          console.error('Erro ao buscar fotos dos alunos:', err)
        } finally {
          chunk.forEach(id => inFlightPhotoIdsRef.current.delete(id))
        }
      }
    }

    fetchPhotosInBatches()
  }, [
    alunosDaTurma,
    showRegistroManualModal,
    registroManualData,
    dataSel,
    showRelatorioModal,
    relatorioAlunoId,
    relatorioConsultado,
    turmaSel,
    filtroBusca,
    alunos,
    saidaModalData,
    confirmCancelSaidaModal,
    getAbsenteesList,
  ])

  // Ação de Impressão do Relatório de Faltas
  const handlePrintRelatorio = (overrideList?: any[], overrideData?: string) => {
    const list = overrideList || getAbsenteesList()
    const targetData = overrideData || dataSel
    const scopeName = turmaObj ? `Turma ${turmaObj.nome}` : 'Geral (Toda Escola)'
    
    const printWindow = window.open('', '_blank')
    if (!printWindow) return

    const formattedDate = new Date(targetData + 'T00:00:00').toLocaleDateString('pt-BR')
    const rowsHtml = list.map(a => {
      const entryTime = a.horaRegistro 
        ? `Entrada: ${a.horaRegistro} (${getTempoEntrada(a.horaRegistro, a.segmento, a.turno) || ''})` 
        : 'Sem Registro'
      return `
        <tr>
          <td style="font-weight: 600;">${a.nome}</td>
          <td>${a.id}</td>
          <td>${a.turmaNome}</td>
          <td>${a.turno}</td>
          <td style="color: #dc2626; font-weight: 700;">${a.faltasStr}</td>
          <td>${entryTime}</td>
        </tr>
      `
    }).join('')

    printWindow.document.write(`
      <html>
        <head>
          <title>Relatório de Ausências - ${formattedDate}</title>
          <style>
            body { font-family: 'Inter', sans-serif; padding: 40px; color: #0f172a; }
            .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #e2e8f0; padding-bottom: 20px; margin-bottom: 30px; }
            .logo-placeholder { font-weight: 800; font-size: 20px; color: #2563eb; }
            .title { font-size: 24px; font-weight: 800; margin: 0; }
            .meta { font-size: 14px; color: #64748b; margin-top: 4px; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th, td { border: 1px solid #e2e8f0; padding: 12px 16px; text-align: left; font-size: 13px; }
            th { background-color: #f8fafc; font-weight: 700; color: #475569; }
            tr:nth-child(even) { background-color: #f8fafc; }
            .footer { margin-top: 50px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 20px; }
            .signature-row { display: flex; justify-content: space-between; margin-top: 60px; }
            .signature-box { border-top: 1px solid #cbd5e1; width: 200px; text-align: center; padding-top: 8px; font-size: 12px; color: #475569; }
            @media print {
              body { padding: 0; }
              .no-print { display: none; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1 class="title">Relatório de Ausências Diárias</h1>
              <div class="meta">Filtro: ${scopeName} | Data: ${formattedDate}</div>
            </div>
            <div class="logo-placeholder">EDU-IMPACTO App</div>
          </div>
          
          <table>
            <thead>
              <tr>
                <th>Nome do Aluno</th>
                <th>ID</th>
                <th>Turma</th>
                <th>Turno</th>
                <th>Tempos de Falta</th>
                <th>Registro de Acesso</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || '<tr><td colspan="6" style="text-align: center; color: #64748b; padding: 24px;">Nenhuma ausência registrada para este dia.</td></tr>'}
            </tbody>
          </table>

          <div class="signature-row">
            <div class="signature-box">Assinatura do Inspetor</div>
            <div class="signature-box">Assinatura da Direção</div>
          </div>

          <div class="footer">
            Gerado automaticamente em ${new Date().toLocaleString('pt-BR')} pelo ERP EDU-IMPACTO.
          </div>

          <script>
            window.onload = function() {
              window.print();
              setTimeout(function() { window.close(); }, 500);
            }
          </script>
        </body>
      </html>
    `)
    printWindow.document.close()
  }

  // Ação de Impressão da Lista de Registro Manual
  const handlePrintRegistroManual = (list: any[], data: string) => {
    const printWindow = window.open('', '_blank')
    if (!printWindow) return

    const formattedDate = new Date(data + 'T00:00:00').toLocaleDateString('pt-BR')
    
    // Agrupar por turma
    const groupedByTurma = list.reduce((acc: Record<string, any[]>, student) => {
      if (!acc[student.turmaNome]) acc[student.turmaNome] = []
      acc[student.turmaNome].push(student)
      return acc
    }, {})

    let contentHtml = ''

    Object.keys(groupedByTurma).sort().forEach(turmaNome => {
      const turmaStudents = groupedByTurma[turmaNome]
      const tObj = turmas.find(t => t.nome === turmaNome)
      const schedule = tObj ? getTurmaSchedule(tObj) : null
      
      if (!schedule) return

      contentHtml += `
        <div class="turma-section">
          <div class="turma-header">
            <h3>${turmaNome} <span class="badge">${schedule.segmento}</span></h3>
          </div>
          <table>
            <thead>
              <tr>
                <th style="width: 50%;">Aluno</th>
                <th style="width: 15%;">Matrícula</th>
                ${schedule.tempos.map((t:any) => `<th style="text-align: center;">${t.id}º T</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${turmaStudents.map(a => `
                <tr>
                  <td style="font-weight: 600; font-size: 11px;">${a.nome}</td>
                  <td style="color: #64748b; font-size: 9px;">#${a.id}</td>
                  ${schedule.tempos.map(() => `<td style="text-align: center;"><div class="check-box"></div></td>`).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `
    })

    printWindow.document.write(`
      <html>
        <head>
          <title>Lista de Verificação em Sala - ${formattedDate}</title>
          <style>
            body { font-family: 'Outfit', 'Inter', sans-serif; padding: 20px; color: #0f172a; margin: 0; background: #fff; }
            .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px; }
            .logo-placeholder { font-weight: 900; font-size: 16px; color: #2563eb; letter-spacing: -1px; }
            .title { font-size: 18px; font-weight: 900; margin: 0; letter-spacing: -0.5px; }
            .meta { font-size: 11px; color: #64748b; margin-top: 4px; font-weight: 500; }
            
            .turma-section { margin-bottom: 12px; page-break-inside: avoid; }
            .turma-header { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; background: #f8fafc; padding: 6px 10px; border-left: 4px solid #3b82f6; border-radius: 4px; }
            .turma-header h3 { margin: 0; font-size: 13px; font-weight: 800; color: #1e293b; display: flex; align-items: center; gap: 8px; }
            .badge { font-size: 8px; padding: 2px 6px; background: #e2e8f0; color: #475569; border-radius: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; }
            
            table { width: 100%; border-collapse: collapse; }
            th, td { border-bottom: 1px solid #f1f5f9; padding: 4px 8px; text-align: left; }
            th { font-weight: 700; color: #64748b; text-transform: uppercase; font-size: 9px; letter-spacing: 0.5px; background: #fafaf9; }
            tr:nth-child(even) { background-color: #f8fafc; }
            tr:last-child td { border-bottom: none; }
            .check-box { width: 12px; height: 12px; border: 1.5px solid #cbd5e1; border-radius: 2px; display: inline-block; }
            
            .instructions { background: #fef8c4; border: 1px solid #fde047; padding: 10px; border-radius: 6px; margin-bottom: 16px; font-size: 11px; color: #854d0e; display: flex; gap: 10px; align-items: center; }
            .instructions-icon { font-size: 18px; }
            
            .footer { margin-top: 20px; text-align: center; font-size: 9px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 10px; }
            .signature-row { display: flex; justify-content: space-around; margin-top: 30px; }
            .signature-box { border-top: 1px solid #cbd5e1; width: 180px; text-align: center; padding-top: 6px; font-size: 10px; color: #475569; font-weight: 600; }
            
            @media print {
              body { padding: 0; }
              @page { margin: 0.8cm; }
              .instructions { display: none; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1 class="title">Lista de Verificação em Sala</h1>
              <div class="meta">Alunos sem identificação na catraca | Data: <strong>${formattedDate}</strong></div>
            </div>
            <div class="logo-placeholder">EDU-IMPACTO</div>
          </div>
          
          <div class="instructions no-print">
            <div class="instructions-icon">📋</div>
            <div>
              <strong>Instruções de Preenchimento:</strong><br>
              Utilize esta folha para verificar a presença física dos alunos listados em sala de aula.<br>
              Assinale <strong>P</strong> (Presença), <strong>F</strong> (Falta) ou <strong>J</strong> (Justificada) nos quadrados correspondentes a cada tempo de aula.
            </div>
          </div>
          
          ${contentHtml}

          <div class="signature-row">
            <div class="signature-box">Assinatura do Inspetor / Monitor</div>
            <div class="signature-box">Assinatura da Coordenação</div>
          </div>
          
          <div class="footer">
            Gerado pelo sistema EDU-IMPACTO em ${new Date().toLocaleString('pt-BR')}
          </div>
          
          <script>
            window.onload = function() {
              window.print();
              setTimeout(function() { window.close(); }, 500);
            }
          </script>
        </body>
      </html>
    `)
    printWindow.document.close()
  }

  // Ação de Exportar CSV
  const handleExportar = (overrideList?: any[], overrideData?: string) => {
    const list = overrideList || getAbsenteesList()
    const targetData = overrideData || dataSel
    const scopeName = turmaObj ? `Turma ${turmaObj.nome}` : 'Geral (Toda Escola)'
    
    const formattedDate = targetData.replace(/-/g, '')
    const headers = ['Nome', 'ID', 'Turma', 'Turno', 'Tempos com Falta', 'Horário de Entrada', 'Período de Entrada']
    const rows = list.map(a => [
      a.nome,
      a.id,
      a.turmaNome,
      a.turno,
      a.faltasStr,
      a.horaRegistro || 'Sem Registro',
      a.horaRegistro ? (getTempoEntrada(a.horaRegistro, a.segmento, a.turno) || '') : ''
    ])

    let csvContent = '\ufeff' // UTF-8 BOM para Excel em PT-BR
    csvContent += headers.join(';') + '\n'
    rows.forEach(r => {
      csvContent += r.map(val => `"${String(val).replace(/"/g, '""')}"`).join(';') + '\n'
    })

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `ausencias_${scopeName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${formattedDate}.csv`)
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Ação de Enviar WhatsApp Notificação
  const handleSendWhatsApp = (aluno: any) => {
    const formattedDate = new Date(dataSel + 'T00:00:00').toLocaleDateString('pt-BR')
    const msg = `Olá! Informamos que o(a) aluno(a) ${aluno.nome} não compareceu à aula no dia ${formattedDate} (${aluno.faltasStr}). Por favor, justifique a ausência. Equipe de Direção EDU-IMPACTO.`
    const phone = aluno.responsavel_telefone || aluno.telefone || ''
    if (phone) {
      const cleanPhone = phone.replace(/\D/g, '')
      const fullPhone = cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`
      window.open(`https://api.whatsapp.com/send?phone=${fullPhone}&text=${encodeURIComponent(msg)}`, '_blank')
    } else {
      const confirmCopy = window.confirm(`Nenhum telefone cadastrado para o aluno ${aluno.nome}.\n\nDeseja copiar a mensagem de notificação para a área de transferência?\n\n"${msg}"`)
      if (confirmCopy) {
        navigator.clipboard.writeText(msg)
        alert('Mensagem copiada com sucesso!')
      }
    }
  }

  // Helper para gerar intervalo de datas YYYY-MM-DD
  const getDatesInRange = useCallback((startDateStr: string, endDateStr: string): string[] => {
    const dates: string[] = []
    if (!startDateStr || !endDateStr) return [startDateStr || todayStr()]
    let curr = new Date(startDateStr + 'T00:00:00')
    const end = new Date(endDateStr + 'T00:00:00')
    if (isNaN(curr.getTime()) || isNaN(end.getTime())) return [startDateStr]
    if (curr > end) {
      const temp = curr
      curr = end
    }
    while (curr <= end) {
      const yyyy = curr.getFullYear()
      const mm = String(curr.getMonth() + 1).padStart(2, '0')
      const dd = String(curr.getDate()).padStart(2, '0')
      dates.push(`${yyyy}-${mm}-${dd}`)
      curr.setDate(curr.getDate() + 1)
    }
    return dates.length > 0 ? dates : [startDateStr]
  }, [])

  // Helper para obter o dia da semana abreviado em Português
  const getWeekdayName = (dateStr: string) => {
    try {
      const d = new Date(dateStr + 'T00:00:00')
      const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
      return days[d.getDay()] || ''
    } catch {
      return ''
    }
  }

  // Cálculo e agregação de relatórios 100% focado em DIAS (Sem tempos)
  const reportDataFiltered = useMemo(() => {
    if (!relatorioConsultado) return []

    const targetDates = relatorioTipoData === 'intervalo'
      ? getDatesInRange(relatorioDataInicio, relatorioDataFim)
      : [relatorioDataInicio]

    const selTurmasObjs = relatorioTurmasSel.length > 0
      ? turmas.filter(t => relatorioTurmasSel.includes(String(t.id)))
      : []

    // Alunos filtrados por segmento, ano e turno
    let candidateStudents = alunos.filter((aluno: any) => {
      const matchAno = !relatorioAno || relatorioAno === 'todos' || 
        String(aluno.anoLetivo || aluno.dados?.anoLetivo || '') === relatorioAno || 
        turmas.some(t => String(t.ano) === relatorioAno && (String(t.id) === String(aluno.turma) || t.nome === aluno.turma || isAlunoCursandoTurma(aluno, t, relatorioAno, turmas)))
      
      const matchSegmento = !relatorioSegmento || (
        aluno.segmento === relatorioSegmento || 
        aluno.dados?.segmento === relatorioSegmento || 
        turmas.some(t => ((t as any).dados?.segmento === relatorioSegmento || (t as any).segmento === relatorioSegmento) && (String(t.id) === String(aluno.turma) || isAlunoCursandoTurma(aluno, t, undefined, turmas)))
      )
      
      const matchTurno = !relatorioTurno || (
        aluno.turno === relatorioTurno || 
        aluno.dados?.turno === relatorioTurno || 
        (relatorioTurno === 'Integral/Intermediário' && (isAlunoIntegralIntermediario(aluno, turmas) || String(aluno.turno || '').toLowerCase().includes('integral') || String(aluno.turno || '').toLowerCase().includes('intermediario'))) || 
        turmas.some(t => (t.turno === relatorioTurno || (relatorioTurno === 'Integral/Intermediário' && (t.turno === 'Integral' || String(t.turno || '').toLowerCase().includes('integral')))) && (String(t.id) === String(aluno.turma) || isAlunoCursandoTurma(aluno, t, undefined, turmas)))
      )
      
      return matchAno && matchSegmento && matchTurno
    })

    // Filtros por Modo
    if (relatorioModo === 'por_turma' && relatorioTurmasSel.length > 0) {
      candidateStudents = candidateStudents.filter((a: any) => {
        return selTurmasObjs.some(t => isAlunoCursandoTurma(a, t, relatorioAno, turmas))
      })
    } else if (relatorioModo === 'aluno_individual') {
      if (relatorioAlunoId) {
        candidateStudents = candidateStudents.filter((a: any) => String(a.id) === String(relatorioAlunoId))
      } else {
        candidateStudents = candidateStudents.slice(0, 1)
      }
    } else if (relatorioModo === 'risco_faltosos') {
      if (relatorioTurmasSel.length > 0) {
        candidateStudents = candidateStudents.filter((a: any) => {
          return selTurmasObjs.some(t => isAlunoCursandoTurma(a, t, relatorioAno, turmas))
        })
      }
    }

    // Busca rápida por texto
    if (buscaRelatorio) {
      const term = buscaRelatorio.toLowerCase()
      candidateStudents = candidateStudents.filter((a: any) => 
        a.nome.toLowerCase().includes(term) || 
        String(a.id).toLowerCase().includes(term) ||
        String(a.turma_nome || a.turma || '').toLowerCase().includes(term)
      )
    }

    const result: any[] = []

    candidateStudents.forEach((aluno: any) => {
      const targetTurmaForStudent = selTurmasObjs.find(t => isAlunoCursandoTurma(aluno, t, relatorioAno, turmas)) ||
        turmas.find(t => String(t.id) === String(aluno.turma) || t.nome === aluno.turma || t.codigo === aluno.turma) ||
        {
          id: String(aluno.turma || 'default'),
          nome: aluno.turma_nome || aluno.turma || 'Turma não informada',
          serie: aluno.serie || aluno.dados?.serie || '',
          turno: aluno.turno || aluno.dados?.turno || '',
          ano: parseInt(relatorioAno || String(new Date().getFullYear()), 10)
        }
      
      const schedule = getTurmaSchedule(targetTurmaForStudent)
      let diasPresentes = 0
      let diasFaltantes = 0
      let diasJustificados = 0
      let diasComChamada = 0
      let totalSemRegistro = 0

      const dailyBreakdown: any[] = []

      targetDates.forEach(dia => {
        const freqRecord = combinedFreqs.find(f => 
          String(f.aluno_id || f.alunoId) === String(aluno.id) && isSameDay(f.data, dia)
        )

        const dayOfWeek = new Date(dia + 'T00:00:00').getDay()
        const isWeekend = dayOfWeek === 0 || dayOfWeek === 6
        const isRealRecordedDay = !!freqRecord

        let statusDia: 'presente' | 'falta' | 'justificada' | 'sem_registro' = 'sem_registro'
        let statusLabel = 'Sem Registro'

        if (freqRecord) {
          diasComChamada++
          if (freqRecord.justificativa === 'Justificada' || freqRecord.justificativa === 'Sim') {
            statusDia = 'justificada'
            statusLabel = 'Ausência Justificada'
            diasJustificados++
          } else if (freqRecord.presente === false || freqRecord.presenca === false) {
            statusDia = 'falta'
            statusLabel = 'Falta no Dia'
            diasFaltantes++
          } else {
            if (freqRecord.tempos) {
              const vals = Object.values(freqRecord.tempos)
              const temFalta = vals.some(v => v === 'F')
              const temJust = vals.some(v => v === 'J')
              if (temJust && !vals.some(v => v === 'P')) {
                statusDia = 'justificada'
                statusLabel = 'Ausência Justificada'
                diasJustificados++
              } else if (temFalta) {
                statusDia = 'falta'
                statusLabel = 'Falta no Dia'
                diasFaltantes++
              } else {
                statusDia = 'presente'
                statusLabel = 'Presente'
                diasPresentes++
              }
            } else {
              statusDia = 'presente'
              statusLabel = 'Presente'
              diasPresentes++
            }
          }
        } else {
          totalSemRegistro++
          statusLabel = isWeekend ? 'Final de Semana' : 'Sem Registro'
        }

        const [y, m, d] = dia.split('-')
        const dataFormatada = `${d}/${m}/${y}`
        const diaSemana = getWeekdayName(dia)
        
        let rawHora = freqRecord?.dados?.horaRegistro || 
                      freqRecord?.horaRegistro || 
                      freqRecord?.dados?.horaCatraca || 
                      freqRecord?.horaCatraca || 
                      freqRecord?.hora || 
                      freqRecord?.dados?.hora || 
                      null

        if (!rawHora && portariaEventsList.length > 0) {
          const ev = portariaEventsList.find((e: any) => 
            String(e.aluno_id || e.alunoId || e.user_id_equipamento || '') === String(aluno.id) &&
            isSameDay(e.data_hora || e.created_at || e.data, dia)
          )
          if (ev) {
            rawHora = ev.data_hora || ev.created_at || ev.data
          }
        }

        const horaRegistro = formatHoraCatraca(rawHora)

        dailyBreakdown.push({
          data: dia,
          dataFormatada: `${dataFormatada} (${diaSemana})`,
          statusDia,
          statusLabel,
          horaRegistro,
          temRegistro: isRealRecordedDay
        })
      })

      const hasChamadas = diasComChamada > 0
      const totalDiasAvaliados = diasPresentes + diasFaltantes + diasJustificados
      const pctFrequencia = totalDiasAvaliados > 0
        ? Math.round(((diasPresentes + diasJustificados) / totalDiasAvaliados) * 100) 
        : (hasChamadas ? 100 : null)

      const isCritico = pctFrequencia !== null && pctFrequencia < freqMinima
      const hasFaltasInPeriod = diasFaltantes > 0

      const isIntegral = Boolean(
        aluno.isIntegralIntermediario ||
        aluno.dados?.isIntegralIntermediario ||
        aluno.integral_tipo ||
        aluno.modalidade === 'INTEGRAL/INTERMEDIÁRIO' ||
        String(aluno.turno || '').toLowerCase().includes('integral') ||
        String(aluno.turno || '').toLowerCase().includes('intermediario')
      )

      // Filtro de Modo Risco Faltosos
      if (relatorioModo === 'risco_faltosos' && !isCritico && !hasFaltasInPeriod) return

      // Filtro de Status
      if (relatorioStatus === 'faltantes' && !hasFaltasInPeriod) return
      if (relatorioStatus === 'presentes' && hasFaltasInPeriod) return
      if (relatorioStatus === 'justificados' && diasJustificados === 0) return
      if (relatorioStatus === 'criticos' && !isCritico) return
      if (relatorioStatus === 'assiduos' && pctFrequencia !== 100) return

      result.push({
        id: aluno.id,
        nome: aluno.nome,
        turmaId: targetTurmaForStudent.id,
        turmaNome: targetTurmaForStudent.nome,
        anoLetivo: String(targetTurmaForStudent.ano || ''),
        turno: aluno.turno || targetTurmaForStudent.turno || 'N/A',
        segmento: schedule.segmento,
        isIntegral,
        responsavel_telefone: aluno.responsavel_telefone || aluno.telefone || '',
        pctFrequencia,
        hasChamadas,
        diasComChamada,
        diasPresentes,
        diasFaltantes,
        diasJustificados,
        totalDiasAvaliados,
        totalSemRegistro,
        isCritico,
        dailyBreakdown
      })
    })

    // Ordenação dinâmica
    result.sort((a, b) => {
      if (relatorioOrdenacao === 'nome_desc') {
        return b.nome.localeCompare(a.nome, 'pt-BR')
      }
      if (relatorioOrdenacao === 'turma_asc') {
        const compTurma = a.turmaNome.localeCompare(b.turmaNome, 'pt-BR')
        return compTurma !== 0 ? compTurma : a.nome.localeCompare(b.nome, 'pt-BR')
      }
      if (relatorioOrdenacao === 'frequencia_asc') {
        const compFreq = (a.pctFrequencia ?? 999) - (b.pctFrequencia ?? 999)
        return compFreq !== 0 ? compFreq : a.nome.localeCompare(b.nome, 'pt-BR')
      }
      if (relatorioOrdenacao === 'frequencia_desc') {
        const compFreq = (b.pctFrequencia ?? -1) - (a.pctFrequencia ?? -1)
        return compFreq !== 0 ? compFreq : a.nome.localeCompare(b.nome, 'pt-BR')
      }
      if (relatorioOrdenacao === 'faltas_desc') {
        const compFaltas = b.diasFaltantes - a.diasFaltantes
        return compFaltas !== 0 ? compFaltas : a.nome.localeCompare(b.nome, 'pt-BR')
      }
      if (relatorioOrdenacao === 'id_asc') {
        return String(a.id).localeCompare(String(b.id), 'pt-BR', { numeric: true })
      }
      return a.nome.localeCompare(b.nome, 'pt-BR')
    })

    return result
  }, [
    relatorioConsultado, alunos, turmas, combinedFreqs, portariaEventsList, relatorioTipoData, relatorioDataInicio, relatorioDataFim,
    relatorioAno, relatorioSegmento, relatorioTurno, relatorioStatus, relatorioModo,
    relatorioTurmasSel, relatorioAlunoId, buscaRelatorio, relatorioOrdenacao, freqMinima, getDatesInRange, isSameDay
  ])

  // Estatísticas calculadas do relatório ativo (Focado em Dias)
  const reportStats = useMemo(() => {
    if (!relatorioConsultado || reportDataFiltered.length === 0) {
      return { totalAlunos: 0, mediaPresenca: null, totalFaltas: 0, totalJustificadas: 0, totalPresencas: 0, alunosCriticos: 0 }
    }

    const totalAlunos = reportDataFiltered.length
    const alunosComChamada = reportDataFiltered.filter(a => a.hasChamadas)
    const somaPct = alunosComChamada.reduce((acc, a) => acc + (a.pctFrequencia || 0), 0)
    const mediaPresenca = alunosComChamada.length > 0 ? Math.round(somaPct / alunosComChamada.length) : null
    const totalFaltas = reportDataFiltered.reduce((acc, a) => acc + a.diasFaltantes, 0)
    const totalPresencas = reportDataFiltered.reduce((acc, a) => acc + a.diasPresentes, 0)
    const totalJustificadas = reportDataFiltered.reduce((acc, a) => acc + a.diasJustificados, 0)
    const alunosCriticos = reportDataFiltered.filter(a => a.isCritico).length

    return { totalAlunos, mediaPresenca, totalFaltas, totalJustificadas, totalPresencas, alunosCriticos }
  }, [relatorioConsultado, reportDataFiltered])

  // Impressão Avançada (PDF) com histórico de datas completas (Focado em Dias)
  const handlePrintRelatorioAvancado = () => {
    if (!relatorioConsultado) {
      alert('Por favor, clique no botão "Buscar e Carregar" antes de imprimir o relatório.')
      return
    }
    const printWindow = window.open('', '_blank')
    if (!printWindow) return
    const periodoText = relatorioTipoData === 'intervalo'
      ? `Período: ${new Date(relatorioDataInicio + 'T00:00:00').toLocaleDateString('pt-BR')} até ${new Date(relatorioDataFim + 'T00:00:00').toLocaleDateString('pt-BR')}`
      : `Data: ${new Date(relatorioDataInicio + 'T00:00:00').toLocaleDateString('pt-BR')}`

    const tituloModo = relatorioModo === 'aluno_individual'
      ? 'FICHA INDIVIDUAL DE ASSIDUIDADE E FREQUÊNCIA DO ALUNO'
      : relatorioModo === 'risco_faltosos'
      ? 'RELATÓRIO DE ALUNOS COM ALERTA DE RETENÇÃO / FALTAS'
      : 'RELATÓRIO DE FREQUÊNCIA POR TURMA(S)'

    let contentHtml = ''

    if (relatorioModo === 'aluno_individual' && reportDataFiltered.length > 0) {
      const a = reportDataFiltered[0]
      contentHtml = `
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px; margin-bottom: 20px;">
          <div style="font-size: 16px; font-weight: 900; color: #0f172a;">${a.nome} ${a.isIntegral ? '<span style="font-size: 10px; color: #6b21a8; background: #f3e8ff; padding: 2px 6px; border-radius: 4px;">⚡ INTEGRAL</span>' : ''}</div>
          <div style="font-size: 12px; color: #475569; margin-top: 4px;">
            <strong>Matrícula:</strong> #${a.id} &nbsp;|&nbsp;
            <strong>Turma:</strong> ${a.turmaNome} &nbsp;|&nbsp;
            <strong>Segmento:</strong> ${a.segmento} &nbsp;|&nbsp;
            <strong>Turno:</strong> ${a.turno}
          </div>
          <div style="margin-top: 8px; font-size: 12px; font-weight: 800; color: #1e293b; background: #fff; padding: 8px 12px; border-radius: 6px; border: 1px solid #e2e8f0;">
            <strong>Frequência Acumulada:</strong> ${a.pctFrequencia !== null ? `${a.pctFrequencia}%` : 'Sem chamadas no período'} &nbsp;|&nbsp;
            <span style="color: #15803d;">✓ ${a.diasPresentes} Dias Presentes</span> &nbsp;|&nbsp;
            <span style="color: #b91c1c;">✕ ${a.diasFaltantes} Dias com Falta</span> &nbsp;|&nbsp;
            <span style="color: #b45309;">📄 ${a.diasJustificados} Ausências Justificadas</span>
          </div>
        </div>

        <h3 style="font-size: 14px; font-weight: 800; color: #0f172a; margin-top: 24px; text-transform: uppercase;">Histórico Completo por Data no Período:</h3>
        <table>
          <thead>
            <tr>
              <th style="width: 180px;">Data & Dia</th>
              <th>Status no Dia</th>
              <th style="width: 140px; text-align: center;">Horário Registro</th>
            </tr>
          </thead>
          <tbody>
            ${a.dailyBreakdown.map((d: any) => `
              <tr>
                <td style="font-weight: 700;">${d.dataFormatada}</td>
                <td>
                  <span style="font-weight: 800; color: ${
                    d.statusDia === 'falta' ? '#dc2626' :
                    d.statusDia === 'justificada' ? '#b45309' :
                    d.statusDia === 'presente' ? '#16a34a' : '#64748b'
                  };">
                    ${d.statusLabel}
                  </span>
                </td>
                <td style="text-align: center; font-size: 11px; font-weight: 700; color: #475569;">
                  ${d.horaRegistro ? d.horaRegistro : '—'}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `
    } else {
      contentHtml = `
        <table>
          <thead>
            <tr>
              <th>Matrícula</th>
              <th>Nome do Aluno</th>
              <th>Turma</th>
              <th>Frequência</th>
              <th>Dias Presentes</th>
              <th>Dias c/ Falta</th>
              <th>Ausências Justificadas</th>
              <th>Telefone Responsável</th>
            </tr>
          </thead>
          <tbody>
            ${reportDataFiltered.map((a: any) => `
              <tr>
                <td>#${a.id}</td>
                <td style="font-weight: 700;">${a.nome} ${a.isIntegral ? '(Integral)' : ''}</td>
                <td>${a.turmaNome}</td>
                <td style="font-weight: 800; color: ${a.pctFrequencia === null ? '#64748b' : (a.pctFrequencia < 75 ? '#dc2626' : '#16a34a')};">
                  ${a.pctFrequencia !== null ? `${a.pctFrequencia}%` : 'Sem Registro'}
                </td>
                <td style="color: #15803d; font-weight: 700;">${a.diasPresentes}</td>
                <td style="color: ${a.diasFaltantes > 0 ? '#dc2626' : '#64748b'}; font-weight: 700;">${a.diasFaltantes}</td>
                <td style="color: ${a.diasJustificados > 0 ? '#b45309' : '#64748b'}; font-weight: 700;">${a.diasJustificados}</td>
                <td>${a.responsavel_telefone || '—'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${tituloModo}</title>
          <style>
            body { font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; color: #0f172a; padding: 20px; font-size: 12px; }
            .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }
            .title { font-size: 16px; font-weight: 900; margin: 0; text-transform: uppercase; letter-spacing: -0.3px; }
            .meta { font-size: 11px; color: #64748b; margin-top: 4px; }
            .logo { font-size: 16px; font-weight: 900; color: #2563eb; }
            .sublogo { font-size: 10px; font-weight: 700; color: #64748b; }
            
            .stats-bar { display: flex; gap: 12px; margin-bottom: 16px; background: #f8fafc; padding: 10px; border-radius: 8px; border: 1px solid #e2e8f0; }
            .stat-card { flex: 1; text-align: center; }
            .stat-val { font-size: 16px; font-weight: 900; }
            .stat-lbl { font-size: 9px; font-weight: 700; color: #64748b; text-transform: uppercase; }

            table { width: 100%; border-collapse: collapse; margin-top: 10px; }
            th { background: #f1f5f9; padding: 8px 10px; font-size: 10px; font-weight: 800; text-transform: uppercase; color: #475569; border: 1px solid #e2e8f0; text-align: left; }
            td { padding: 8px 10px; border: 1px solid #e2e8f0; font-size: 11px; }

            .signature-row { display: flex; justify-content: space-between; margin-top: 40px; gap: 20px; page-break-inside: avoid; }
            .signature-box { flex: 1; border-top: 1px solid #94a3b8; text-align: center; padding-top: 6px; font-size: 10px; color: #475569; font-weight: 600; }
            .footer { margin-top: 30px; text-align: center; font-size: 9px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 12px; }

            @media print {
              body { padding: 0; }
              @page { margin: 1cm; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1 class="title">${tituloModo}</h1>
              <div class="meta">${periodoText} | Gerado em ${new Date().toLocaleString('pt-BR')}</div>
            </div>
            <div style="text-align: right;">
              <div class="logo">COLÉGIO IMPACTO</div>
              <div class="sublogo">SISTEMA EDU-IMPACTO</div>
            </div>
          </div>

          <div class="stats-bar">
            <div class="stat-card">
              <div class="stat-val">${reportStats.totalAlunos}</div>
              <div class="stat-lbl">Alunos no Escopo</div>
            </div>
            <div class="stat-card">
              <div class="stat-val" style="color: ${reportStats.mediaPresenca === null ? '#64748b' : (reportStats.mediaPresenca < 75 ? '#dc2626' : '#16a34a')};">
                ${reportStats.mediaPresenca !== null ? `${reportStats.mediaPresenca}%` : 'Sem Registros'}
              </div>
              <div class="stat-lbl">Presença Média</div>
            </div>
            <div class="stat-card">
              <div class="stat-val" style="color: #dc2626;">${reportStats.totalFaltas} dias</div>
              <div class="stat-lbl">Total Faltas</div>
            </div>
            <div class="stat-card">
              <div class="stat-val" style="color: #d97706;">${reportStats.totalJustificadas} dias</div>
              <div class="stat-lbl">Justificadas</div>
            </div>
          </div>

          ${contentHtml || '<div style="text-align: center; padding: 24px; color: #64748b;">Nenhum registro encontrado.</div>'}

          <div class="signature-row">
            <div class="signature-box">Responsável do Aluno</div>
            <div class="signature-box">Coordenação Pedagógica</div>
            <div class="signature-box">Direção Geral</div>
          </div>

          <div class="footer">
            Documento emitido digitalmente pelo ERP EDU-IMPACTO.
          </div>

          <script>
            window.onload = function() {
              window.print();
              setTimeout(function() { window.close(); }, 500);
            }
          </script>
        </body>
      </html>
    `)
    printWindow.document.close()
  }

  // Exportação Excel / CSV Avançada com Datas Completas (Sem Tempos)
  const handleExportCSVAvancado = () => {
    if (!relatorioConsultado) {
      alert('Por favor, clique no botão "Buscar e Carregar" antes de exportar o relatório.')
      return
    }
    const headers = ['Matrícula', 'Nome do Aluno', 'Turma', 'Segmento', 'Turno', 'Data', 'Dia da Semana', 'Status no Dia', 'Horário Catraca', 'Dias Presentes', 'Dias com Falta', 'Ausências Justificadas', 'Frequência Acumulada (%)', 'Telefone Responsável']
    
    const rows: any[] = []

    reportDataFiltered.forEach(a => {
      a.dailyBreakdown.forEach((d: any) => {
        rows.push([
          a.id,
          a.nome,
          a.turmaNome,
          a.segmento,
          a.turno,
          d.data,
          getWeekdayName(d.data),
          d.statusLabel,
          d.horaRegistro || 'Sem Registro',
          a.diasPresentes,
          a.diasFaltantes,
          a.diasJustificados,
          a.pctFrequencia !== null ? `${a.pctFrequencia}%` : 'Sem Chamadas',
          a.responsavel_telefone || 'Não informado'
        ])
      })
    })

    let csvContent = '\ufeff' // UTF-8 BOM para Excel em PT-BR
    csvContent += headers.join(';') + '\n'
    rows.forEach(r => {
      csvContent += r.map((val: any) => `"${String(val).replace(/"/g, '""')}"`).join(';') + '\n'
    })

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `relatorio_frequencia_${relatorioModo}_${relatorioDataInicio}.csv`)
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Render do Modal de Relatórios Avançados (Foco 100% em Dias e Assiduidade)
  const renderRelatorioModal = () => {
    if (!showRelatorioModal) return null

    const turmasFiltradas = turmas.filter(t => !relatorioAno || String(t.ano) === relatorioAno)
    const totalTurmas = turmasFiltradas.length
    const todasSelecionadas = totalTurmas > 0 && turmasFiltradas.every(t => relatorioTurmasSel.includes(String(t.id)))
    const nenhumaSelecionada = relatorioTurmasSel.length === 0

    const turmasFiltradasParaMenu = turmasFiltradas.filter(t => {
      if (!buscaTurmaMenu) return true
      const term = buscaTurmaMenu.toLowerCase()
      return (
        t.nome.toLowerCase().includes(term) ||
        String(t.id).includes(term) ||
        (t.turno && t.turno.toLowerCase().includes(term)) ||
        ((t as any).segmento && (t as any).segmento.toLowerCase().includes(term))
      )
    })

    let alunosParaBuscaIndividual = alunos.filter((aluno: any) => {
      const tObj = turmas.find(t => String(t.id) === String(aluno.turma) || t.nome === aluno.turma)
      if (relatorioAno && tObj && String(tObj.ano) !== relatorioAno) return false
      if (relatorioTurmaFiltroIndividual) {
        const isMatchId = String(aluno.turma) === String(relatorioTurmaFiltroIndividual)
        const isMatchNome = tObj && String(tObj.id) === String(relatorioTurmaFiltroIndividual)
        if (!isMatchId && !isMatchNome) return false
      }
      return true
    })

    if (buscaAlunoRelatorio) {
      const term = buscaAlunoRelatorio.toLowerCase()
      alunosParaBuscaIndividual = alunosParaBuscaIndividual.filter((a: any) =>
        a.nome.toLowerCase().includes(term) ||
        String(a.id).toLowerCase().includes(term)
      )
    }

    const alunoSelObj = relatorioAlunoId ? alunos.find((a: any) => String(a.id) === String(relatorioAlunoId)) : null

    return (
      <div style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        background: 'rgba(15, 23, 42, 0.75)', backdropFilter: 'blur(10px)',
        zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
        animation: 'fadeIn 0.2s ease-out'
      }}>
        <div style={{
          background: '#fff', borderRadius: '24px', maxWidth: '1200px', width: '100%', maxHeight: '94vh',
          display: 'flex', flexDirection: 'column', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.35)', overflow: 'hidden',
          border: '1px solid rgba(255,255,255,0.2)'
        }}>
          {/* Header Superior do Modal */}
          <div style={{
            padding: '16px 28px', borderBottom: '1px solid #1e293b', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#fff'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ background: 'rgba(37, 99, 235, 0.25)', color: '#60a5fa', width: '40px', height: '40px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(96, 165, 250, 0.3)' }}>
                <BarChart2 size={22} />
              </div>
              <div>
                <h2 style={{ margin: 0, fontFamily: 'Outfit, sans-serif', fontSize: '19px', fontWeight: 800, color: '#fff', letterSpacing: '-0.3px' }}>
                  Central de Relatórios de Frequência
                </h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '11px', color: '#94a3b8', fontWeight: 500 }}>
                  Visão clara por dias letivos, ausências e alertas de retenção escolar
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                onClick={handlePrintRelatorioAvancado}
                style={{
                  padding: '7px 14px', background: 'rgba(255,255,255,0.1)', color: '#fff', border: '1px solid rgba(255,255,255,0.2)', borderRadius: '8px',
                  fontSize: '11px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', transition: 'all 0.2s'
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.2)'}
                onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.1)'}
              >
                <Printer size={14} />
                <span>Imprimir PDF</span>
              </button>

              <button
                onClick={handleExportCSVAvancado}
                style={{
                  padding: '7px 14px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: '8px',
                  fontSize: '11px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', transition: 'all 0.2s'
                }}
              >
                <FileSpreadsheet size={14} />
                <span>Exportar CSV</span>
              </button>

              <button
                onClick={() => {
                  setShowRelatorioModal(false)
                  setRelatorioConsultado(false)
                  setTurmasMenuOpen(false)
                  setBuscaRelatorio('')
                }}
                style={{ background: 'rgba(255,255,255,0.08)', border: 'none', cursor: 'pointer', padding: '7px', borderRadius: '8px', color: '#cbd5e1', transition: 'all 0.2s' }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.18)'}
                onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Abas dos 3 Modos de Visualização */}
          <div style={{ padding: '10px 28px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              onClick={() => setRelatorioModo('por_turma')}
              style={{
                padding: '8px 16px', borderRadius: '10px', fontSize: '12px', fontWeight: 800, cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: '6px', transition: 'all 0.2s',
                background: relatorioModo === 'por_turma' ? '#2563eb' : '#fff',
                color: relatorioModo === 'por_turma' ? '#fff' : '#64748b',
                boxShadow: relatorioModo === 'por_turma' ? '0 4px 12px rgba(37, 99, 235, 0.25)' : '0 1px 2px rgba(0,0,0,0.04)',
                border: relatorioModo === 'por_turma' ? 'none' : '1px solid #e2e8f0'
              }}
            >
              <BookOpen size={15} />
              <span>Relatório por Turma(s)</span>
            </button>

            <button
              onClick={() => setRelatorioModo('aluno_individual')}
              style={{
                padding: '8px 16px', borderRadius: '10px', fontSize: '12px', fontWeight: 800, cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: '6px', transition: 'all 0.2s',
                background: relatorioModo === 'aluno_individual' ? '#2563eb' : '#fff',
                color: relatorioModo === 'aluno_individual' ? '#fff' : '#64748b',
                boxShadow: relatorioModo === 'aluno_individual' ? '0 4px 12px rgba(37, 99, 235, 0.25)' : '0 1px 2px rgba(0,0,0,0.04)',
                border: relatorioModo === 'aluno_individual' ? 'none' : '1px solid #e2e8f0'
              }}
            >
              <User size={15} />
              <span>Ficha do Aluno</span>
            </button>

            <button
              onClick={() => setRelatorioModo('risco_faltosos')}
              style={{
                padding: '8px 16px', borderRadius: '10px', fontSize: '12px', fontWeight: 800, cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: '6px', transition: 'all 0.2s',
                background: relatorioModo === 'risco_faltosos' ? '#dc2626' : '#fff',
                color: relatorioModo === 'risco_faltosos' ? '#fff' : '#dc2626',
                boxShadow: relatorioModo === 'risco_faltosos' ? '0 4px 12px rgba(220, 38, 38, 0.25)' : '0 1px 2px rgba(0,0,0,0.04)',
                border: relatorioModo === 'risco_faltosos' ? 'none' : '1px solid #fecdd3'
              }}
            >
              <AlertTriangle size={15} />
              <span>⚡ Alertas & Retenção ({reportStats.alunosCriticos})</span>
            </button>
          </div>

          {/* Painel de Filtros Integrado */}
          <div style={{ padding: '14px 28px', borderBottom: '1px solid #f1f5f9', display: 'flex', flexDirection: 'column', gap: '12px', background: '#fff' }}>
            
            {/* Linha 1: Filtros de Data & Atalhos */}
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                <span style={{ fontSize: '9px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Mês</span>
                <select
                  className="form-input"
                  style={{ width: '130px', height: '34px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #cbd5e1', fontSize: '12px', fontWeight: 700, color: '#0f172a' }}
                  value={relatorioMes}
                  onChange={e => {
                    const m = e.target.value
                    setRelatorioMes(m)
                    if (m) {
                      setRelatorioTipoData('intervalo')
                      const yr = relatorioAno || filtroAno || (anosDisponiveis && anosDisponiveis[0]) || new Date().getFullYear().toString()
                      if (!relatorioAno) setRelatorioAno(yr)
                      const lastDay = new Date(parseInt(yr, 10), parseInt(m, 10), 0).getDate()
                      setRelatorioDataInicio(`${yr}-${m}-01`)
                      setRelatorioDataFim(`${yr}-${m}-${String(lastDay).padStart(2, '0')}`)
                    }
                  }}
                >
                  <option value="">Selecione Mês</option>
                  {MESES_ANO.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                <span style={{ fontSize: '9px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Ano</span>
                <select
                  className="form-input"
                  style={{ width: '110px', height: '34px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #cbd5e1', fontSize: '12px', fontWeight: 700, color: '#0f172a' }}
                  value={relatorioAno}
                  onChange={e => {
                    const a = e.target.value
                    userChangedRelatorioAnoRef.current = true
                    setRelatorioAno(a)
                    if (a) {
                      if (relatorioMes) {
                        const lastDay = new Date(parseInt(a, 10), parseInt(relatorioMes, 10), 0).getDate()
                        setRelatorioDataInicio(`${a}-${relatorioMes}-01`)
                        setRelatorioDataFim(`${a}-${relatorioMes}-${String(lastDay).padStart(2, '0')}`)
                      } else if (relatorioDataInicio && relatorioDataFim) {
                        const pIni = relatorioDataInicio.split('-')
                        const pFim = relatorioDataFim.split('-')
                        if (pIni.length === 3 && pFim.length === 3) {
                          setRelatorioDataInicio(`${a}-${pIni[1]}-${pIni[2]}`)
                          setRelatorioDataFim(`${a}-${pFim[1]}-${pFim[2]}`)
                        }
                      }
                    }
                  }}
                >
                  <option value="">Ano (Todos)</option>
                  {anosDisponiveis.map(ano => <option key={ano} value={ano}>{ano}</option>)}
                </select>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                <span style={{ fontSize: '9px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Modo Datas</span>
                <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: '8px', padding: '2px', border: '1px solid #e2e8f0', height: '34px', alignItems: 'center' }}>
                  <button
                    onClick={() => {
                      setRelatorioTipoData('especifica')
                      setRelatorioMes('')
                    }}
                    style={{
                      padding: '4px 10px', fontSize: '11px', fontWeight: 700, borderRadius: '6px', border: 'none', cursor: 'pointer',
                      background: relatorioTipoData === 'especifica' ? '#fff' : 'transparent',
                      color: relatorioTipoData === 'especifica' ? '#0f172a' : '#64748b',
                      boxShadow: relatorioTipoData === 'especifica' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none'
                    }}
                  >
                    Específica
                  </button>
                  <button
                    onClick={() => setRelatorioTipoData('intervalo')}
                    style={{
                      padding: '4px 10px', fontSize: '11px', fontWeight: 700, borderRadius: '6px', border: 'none', cursor: 'pointer',
                      background: relatorioTipoData === 'intervalo' ? '#fff' : 'transparent',
                      color: relatorioTipoData === 'intervalo' ? '#0f172a' : '#64748b',
                      boxShadow: relatorioTipoData === 'intervalo' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none'
                    }}
                  >
                    Intervalo
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                <span style={{ fontSize: '9px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Período</span>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <input
                    type="date"
                    className="form-input"
                    style={{ height: '34px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #cbd5e1', fontSize: '11px', fontWeight: 700, padding: '0 8px' }}
                    value={relatorioDataInicio}
                    onChange={e => {
                      setRelatorioDataInicio(e.target.value)
                      setRelatorioMes('')
                    }}
                  />
                  {relatorioTipoData === 'intervalo' && (
                    <>
                      <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 700 }}>até</span>
                      <input
                        type="date"
                        className="form-input"
                        style={{ height: '34px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #cbd5e1', fontSize: '11px', fontWeight: 700, padding: '0 8px' }}
                        value={relatorioDataFim}
                        onChange={e => {
                          setRelatorioDataFim(e.target.value)
                          setRelatorioMes('')
                        }}
                      />
                    </>
                  )}
                </div>
              </div>

              {/* Atalhos Rápidos de Período */}
              <div style={{ display: 'flex', gap: '6px', alignSelf: 'flex-end', height: '34px', alignItems: 'center' }}>
                <button
                  onClick={() => {
                    const today = todayStr()
                    setRelatorioTipoData('especifica')
                    setRelatorioDataInicio(today)
                    setRelatorioDataFim(today)
                    setRelatorioMes('')
                  }}
                  style={{ fontSize: '11px', fontWeight: 700, padding: '6px 10px', background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1', borderRadius: '8px', cursor: 'pointer' }}
                >
                  Hoje
                </button>
                <button
                  onClick={() => {
                    const now = new Date()
                    const y = now.getFullYear()
                    const m = String(now.getMonth() + 1).padStart(2, '0')
                    const lastDay = new Date(y, now.getMonth() + 1, 0).getDate()
                    setRelatorioTipoData('intervalo')
                    setRelatorioDataInicio(`${y}-${m}-01`)
                    setRelatorioDataFim(`${y}-${m}-${String(lastDay).padStart(2, '0')}`)
                    setRelatorioMes(m)
                  }}
                  style={{ fontSize: '11px', fontWeight: 700, padding: '6px 10px', background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1', borderRadius: '8px', cursor: 'pointer' }}
                >
                  Este Mês
                </button>
                <button
                  onClick={() => {
                    const end = new Date()
                    const start = new Date()
                    start.setDate(end.getDate() - 30)
                    const formatD = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
                    setRelatorioTipoData('intervalo')
                    setRelatorioDataInicio(formatD(start))
                    setRelatorioDataFim(formatD(end))
                    setRelatorioMes('')
                  }}
                  style={{ fontSize: '11px', fontWeight: 700, padding: '6px 10px', background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1', borderRadius: '8px', cursor: 'pointer' }}
                >
                  Últimos 30 dias
                </button>
              </div>

            </div>

            {/* Linha 2: Filtros por Turma (Menu Sanduíche), Segmento, Turno, Status, Ordenação, Busca e Botão Buscar */}
            {relatorioModo !== 'aluno_individual' && (
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                
                {/* Menu Sanduíche de Seleção de Turmas */}
                <div ref={turmasMenuRef} style={{ position: 'relative' }}>
                  <button
                    type="button"
                    onClick={() => setTurmasMenuOpen(prev => !prev)}
                    style={{
                      height: '34px',
                      padding: '0 12px',
                      borderRadius: '8px',
                      background: relatorioTurmasSel.length > 0 ? '#eff6ff' : '#f8fafc',
                      border: relatorioTurmasSel.length > 0 ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                      color: relatorioTurmasSel.length > 0 ? '#1d4ed8' : '#334155',
                      fontSize: '11px',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      cursor: 'pointer',
                      boxShadow: relatorioTurmasSel.length > 0 ? '0 1px 3px rgba(37,99,235,0.12)' : 'none',
                      transition: 'all 0.15s ease'
                    }}
                    title="Clique para abrir o menu sanduíche de seleção de turmas"
                  >
                    <Menu size={16} style={{ color: relatorioTurmasSel.length > 0 ? '#2563eb' : '#64748b' }} />
                    <span>
                      {nenhumaSelecionada
                        ? `Turmas: Todas (${totalTurmas})`
                        : relatorioTurmasSel.length === 1
                        ? `1 Turma Selecionada`
                        : `${relatorioTurmasSel.length} Turmas Selecionadas`}
                    </span>
                    <ChevronDown
                      size={14}
                      style={{
                        color: '#94a3b8',
                        transform: turmasMenuOpen ? 'rotate(180deg)' : 'none',
                        transition: 'transform 0.2s ease'
                      }}
                    />
                  </button>

                  {/* Dropdown Popover do Menu Sanduíche */}
                  {turmasMenuOpen && (
                    <div style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      left: 0,
                      width: '320px',
                      maxHeight: '400px',
                      background: '#fff',
                      borderRadius: '14px',
                      boxShadow: '0 16px 36px -4px rgba(15, 23, 42, 0.25), 0 0 0 1px rgba(0, 0, 0, 0.08)',
                      zIndex: 999999,
                      display: 'flex',
                      flexDirection: 'column',
                      overflow: 'hidden',
                      animation: 'fadeIn 0.15s ease-out'
                    }}>
                      {/* Topo do Menu Sanduíche */}
                      <div style={{
                        padding: '12px 14px',
                        borderBottom: '1px solid #f1f5f9',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background: '#f8fafc'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div style={{ width: '26px', height: '26px', borderRadius: '6px', background: '#e0f2fe', color: '#0369a1', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Menu size={14} />
                          </div>
                          <span style={{ fontSize: '12px', fontWeight: 800, color: '#0f172a' }}>
                            Menu de Turmas
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontSize: '10px', fontWeight: 800, color: '#64748b', background: '#e2e8f0', padding: '2px 6px', borderRadius: '4px' }}>
                            {relatorioTurmasSel.length === 0 ? `Todas (${totalTurmas})` : `${relatorioTurmasSel.length} de ${totalTurmas}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setTurmasMenuOpen(false)}
                            style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '2px', color: '#94a3b8' }}
                          >
                            <X size={16} />
                          </button>
                        </div>
                      </div>

                      {/* Ações Rápidas: Selecionar Todas / Desmarcar */}
                      <div style={{ padding: '8px 14px', borderBottom: '1px solid #f1f5f9', display: 'flex', gap: '8px', background: '#fff' }}>
                        <button
                          type="button"
                          onClick={() => setRelatorioTurmasSel([])}
                          style={{
                            flex: 1,
                            padding: '5px 10px',
                            fontSize: '11px',
                            fontWeight: 700,
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            background: relatorioTurmasSel.length === 0 ? '#2563eb' : '#fff',
                            color: relatorioTurmasSel.length === 0 ? '#fff' : '#475569',
                            cursor: 'pointer',
                            transition: 'all 0.15s'
                          }}
                        >
                          Todas
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (todasSelecionadas) {
                              setRelatorioTurmasSel([])
                            } else {
                              setRelatorioTurmasSel(turmasFiltradas.map(t => String(t.id)))
                            }
                          }}
                          style={{
                            flex: 1,
                            padding: '5px 10px',
                            fontSize: '11px',
                            fontWeight: 700,
                            borderRadius: '6px',
                            border: '1px solid #bae6fd',
                            background: '#e0f2fe',
                            color: '#0369a1',
                            cursor: 'pointer',
                            transition: 'all 0.15s'
                          }}
                        >
                          {todasSelecionadas ? 'Desmarcar' : 'Marcar Todas'}
                        </button>
                      </div>

                      {/* Busca Rápida Dentro do Menu */}
                      <div style={{ padding: '8px 14px', borderBottom: '1px solid #f1f5f9' }}>
                        <div style={{ position: 'relative' }}>
                          <Search size={13} style={{ position: 'absolute', left: '8px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                          <input
                            type="text"
                            placeholder="Filtrar turmas pelo nome..."
                            value={buscaTurmaMenu}
                            onChange={e => setBuscaTurmaMenu(e.target.value)}
                            style={{
                              width: '100%',
                              height: '30px',
                              paddingLeft: '28px',
                              paddingRight: '8px',
                              fontSize: '11px',
                              borderRadius: '6px',
                              border: '1px solid #cbd5e1',
                              background: '#f8fafc',
                              outline: 'none'
                            }}
                          />
                        </div>
                      </div>

                      {/* Lista com Scroll de Turmas */}
                      <div style={{ maxHeight: '200px', overflowY: 'auto', padding: '4px 0' }}>
                        {turmasFiltradasParaMenu.length === 0 ? (
                          <div style={{ padding: '24px 14px', textAlign: 'center', fontSize: '11px', color: '#94a3b8' }}>
                            Nenhuma turma encontrada.
                          </div>
                        ) : (
                          turmasFiltradasParaMenu.map(t => {
                            const isSelected = relatorioTurmasSel.includes(String(t.id))
                            return (
                              <label
                                key={t.id}
                                onClick={(e) => {
                                  e.stopPropagation()
                                }}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '10px',
                                  padding: '7px 14px',
                                  cursor: 'pointer',
                                  background: isSelected ? '#eff6ff' : 'transparent',
                                  borderBottom: '1px solid #f8fafc',
                                  transition: 'background 0.15s'
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => {
                                    const tIdStr = String(t.id)
                                    if (isSelected) {
                                      setRelatorioTurmasSel(prev => prev.filter(id => id !== tIdStr))
                                    } else {
                                      setRelatorioTurmasSel(prev => [...prev, tIdStr])
                                    }
                                  }}
                                  style={{
                                    cursor: 'pointer',
                                    width: '15px',
                                    height: '15px',
                                    accentColor: '#2563eb'
                                  }}
                                />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ fontSize: '11px', fontWeight: 700, color: isSelected ? '#1d4ed8' : '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {t.nome}
                                  </div>
                                  <div style={{ fontSize: '9px', color: '#64748b' }}>
                                    {t.turno || 'Geral'} {t.ano ? `• ${t.ano}` : ''}
                                  </div>
                                </div>
                              </label>
                            )
                          })
                        )}
                      </div>

                      {/* Rodapé do Menu Sanduíche */}
                      <div style={{
                        padding: '8px 14px',
                        borderTop: '1px solid #f1f5f9',
                        background: '#f8fafc',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center'
                      }}>
                        {relatorioTurmasSel.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => setRelatorioTurmasSel([])}
                            style={{ fontSize: '10px', fontWeight: 700, color: '#dc2626', background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}
                          >
                            Limpar Seleção
                          </button>
                        ) : (
                          <span style={{ fontSize: '10px', color: '#64748b' }}>Todas incluídas</span>
                        )}
                        <button
                          type="button"
                          onClick={() => setTurmasMenuOpen(false)}
                          style={{
                            padding: '5px 12px',
                            background: '#2563eb',
                            color: '#fff',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 700,
                            border: 'none',
                            cursor: 'pointer'
                          }}
                        >
                          OK
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <select
                  className="form-input"
                  style={{ width: '140px', height: '34px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #cbd5e1', fontSize: '11px', fontWeight: 600 }}
                  value={relatorioSegmento}
                  onChange={e => setRelatorioSegmento(e.target.value)}
                >
                  <option value="">Todos Segmentos</option>
                  <option value="Educação Infantil">Educação Infantil</option>
                  <option value="Ensino Fundamental I">Ensino Fundamental I</option>
                  <option value="Ensino Fundamental II">Ensino Fundamental II</option>
                  <option value="Ensino Médio">Ensino Médio</option>
                </select>

                <select
                  className="form-input"
                  style={{ width: '130px', height: '34px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #cbd5e1', fontSize: '11px', fontWeight: 600 }}
                  value={relatorioTurno}
                  onChange={e => setRelatorioTurno(e.target.value)}
                >
                  <option value="">Todos Turnos</option>
                  <option value="Matutino">Matutino</option>
                  <option value="Vespertino">Vespertino</option>
                  <option value="Integral/Intermediário">Integral/Intermediário</option>
                </select>

                <select
                  className="form-input"
                  style={{ width: '160px', height: '34px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #cbd5e1', fontSize: '11px', fontWeight: 700, color: '#1e293b' }}
                  value={relatorioStatus}
                  onChange={e => setRelatorioStatus(e.target.value)}
                >
                  <option value="">Todos os Status</option>
                  <option value="criticos">⚠️ Risco Assiduidade (&lt;75%)</option>
                  <option value="assiduos">🌟 Assíduos (100% Presença)</option>
                  <option value="faltantes">❌ Alunos com Faltas</option>
                  <option value="presentes">✅ Apenas Presentes</option>
                  <option value="justificados">📄 Ausências Justificadas</option>
                </select>

                <select
                  className="form-input"
                  style={{ width: '155px', height: '34px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #cbd5e1', fontSize: '11px', fontWeight: 700, color: '#1e293b' }}
                  value={relatorioOrdenacao}
                  onChange={e => setRelatorioOrdenacao(e.target.value as any)}
                >
                  <option value="nome_asc">Ordenar: Nome (A - Z)</option>
                  <option value="nome_desc">Ordenar: Nome (Z - A)</option>
                  <option value="turma_asc">Ordenar: Turma (A - Z)</option>
                  <option value="frequencia_asc">Ordenar: % Frequência (Menor)</option>
                  <option value="frequencia_desc">Ordenar: % Frequência (Maior)</option>
                  <option value="faltas_desc">Ordenar: Mais Faltas</option>
                  <option value="id_asc">Ordenar: Matrícula / ID</option>
                </select>

                <div style={{ position: 'relative', flex: 1, minWidth: '150px' }}>
                  <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                  <input
                    className="form-input"
                    style={{ paddingLeft: '32px', height: '34px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #cbd5e1', fontSize: '11px', width: '100%' }}
                    placeholder="Filtrar por aluno ou turma..."
                    value={buscaRelatorio}
                    onChange={e => setBuscaRelatorio(e.target.value)}
                  />
                </div>

                {/* Botão Buscar e Carregar */}
                <button
                  type="button"
                  onClick={handleBuscarRelatorio}
                  disabled={relatorioCarregando}
                  style={{
                    height: '34px',
                    padding: '0 18px',
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: '0 2px 6px rgba(37, 99, 235, 0.3)',
                    transition: 'all 0.2s',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {relatorioCarregando ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Carregando...</span>
                    </>
                  ) : (
                    <>
                      <Search size={15} />
                      <span>Buscar e Carregar</span>
                    </>
                  )}
                </button>

              </div>
            )}

            {/* Controles do Modo: Ficha do Aluno */}
            {relatorioModo === 'aluno_individual' && (
              <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '12px', padding: '10px 16px', display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', width: '260px' }}>
                  <span style={{ fontSize: '9px', fontWeight: 800, color: '#0369a1', textTransform: 'uppercase', display: 'block', marginBottom: '3px' }}>Buscar por Nome ou Matrícula</span>
                  <div style={{ position: 'relative' }}>
                    <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                    <input
                      className="form-input"
                      style={{ paddingLeft: '32px', height: '34px', borderRadius: '8px', background: '#fff', border: '1px solid #cbd5e1', fontSize: '11px', width: '100%' }}
                      placeholder="Nome ou matrícula..."
                      value={buscaAlunoRelatorio}
                      onChange={e => setBuscaAlunoRelatorio(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ flex: 1, minWidth: '280px' }}>
                  <span style={{ fontSize: '9px', fontWeight: 800, color: '#0369a1', textTransform: 'uppercase', display: 'block', marginBottom: '3px' }}>Selecionar Aluno ({alunosParaBuscaIndividual.length})</span>
                  <select
                    className="form-input"
                    style={{ width: '100%', height: '34px', borderRadius: '8px', background: '#fff', border: '1px solid #7dd3fc', fontSize: '12px', fontWeight: 700, color: '#0f172a' }}
                    value={relatorioAlunoId}
                    onChange={e => setRelatorioAlunoId(e.target.value)}
                  >
                    <option value="">-- Selecione o Aluno para a Ficha --</option>
                    {alunosParaBuscaIndividual.slice(0, 300).map((a: any) => (
                      <option key={a.id} value={a.id}>
                        {a.nome} (Matrícula: #{a.id} - Turma: {a.turma_nome || a.turma})
                      </option>
                    ))}
                  </select>
                </div>

                {alunoSelObj && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', background: '#fff', padding: '4px 12px', borderRadius: '8px', border: '1px solid #7dd3fc', alignSelf: 'flex-end', height: '38px' }}>
                    {renderStudentAvatar(alunoSelObj, { size: 30, borderRadius: '50%', fontSize: 11, bg: '#2563eb', color: '#fff', border: '1.5px solid #93c5fd' })}
                    <div>
                      <div style={{ fontSize: '12px', fontWeight: 800, color: '#0369a1', lineHeight: '1.2' }}>{alunoSelObj.nome}</div>
                      <div style={{ fontSize: '10px', color: '#64748b', lineHeight: '1' }}>#{alunoSelObj.id} • {alunoSelObj.turma_nome || alunoSelObj.turma}</div>
                    </div>
                  </div>
                )}

                {/* Botão Buscar e Carregar para Ficha do Aluno */}
                <button
                  type="button"
                  onClick={handleBuscarRelatorio}
                  disabled={relatorioCarregando}
                  style={{
                    height: '34px',
                    padding: '0 18px',
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: '0 2px 6px rgba(37, 99, 235, 0.3)',
                    alignSelf: 'flex-end',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {relatorioCarregando ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Carregando...</span>
                    </>
                  ) : (
                    <>
                      <Search size={15} />
                      <span>Buscar e Carregar</span>
                    </>
                  )}
                </button>
              </div>
            )}

          </div>

          {/* Conteúdo Principal do Relatório */}
          <div style={{ padding: '20px 28px', overflowY: 'auto', flex: 1, background: '#f8fafc' }}>
            {!relatorioConsultado ? (
              <div style={{
                textAlign: 'center',
                padding: '48px 24px',
                background: '#fff',
                borderRadius: '20px',
                border: '2px dashed #cbd5e1',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '24px auto',
                maxWidth: '560px',
                boxShadow: '0 4px 16px rgba(0,0,0,0.02)'
              }}>
                <div style={{
                  width: '60px',
                  height: '60px',
                  borderRadius: '18px',
                  background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
                  color: '#2563eb',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '16px',
                  boxShadow: '0 4px 12px rgba(37, 99, 235, 0.15)'
                }}>
                  <Search size={28} />
                </div>
                <h3 style={{ margin: '0 0 8px 0', fontSize: '18px', fontWeight: 800, color: '#0f172a', fontFamily: 'Outfit, sans-serif' }}>
                  Pronto para Gerar Relatório
                </h3>
                <p style={{ margin: '0 0 20px 0', fontSize: '13px', color: '#64748b', lineHeight: '1.5', maxWidth: '420px' }}>
                  Configure os filtros acima (Mês, Ano, Período e Turmas no menu sanduíche ☰) e clique no botão abaixo para processar os registros.
                </p>
                <button
                  type="button"
                  onClick={handleBuscarRelatorio}
                  disabled={relatorioCarregando}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '11px 24px',
                    borderRadius: '10px',
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                    color: '#fff',
                    fontSize: '13px',
                    fontWeight: 800,
                    border: 'none',
                    cursor: 'pointer',
                    boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)',
                    transition: 'all 0.2s'
                  }}
                >
                  {relatorioCarregando ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Processando dados...</span>
                    </>
                  ) : (
                    <>
                      <Search size={16} />
                      <span>Buscar e Carregar Relatório</span>
                    </>
                  )}
                </button>
              </div>
            ) : relatorioCarregando ? (
              <div style={{ textAlign: 'center', padding: '80px 20px' }}>
                <Loader2 size={40} className="animate-spin" style={{ color: '#2563eb', margin: '0 auto 16px' }} />
                <div style={{ fontSize: '16px', fontWeight: 800, color: '#0f172a' }}>Processando registros de frequência...</div>
                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>Cruzando presenças, catracas e alertas</div>
              </div>
            ) : (
              <>
                {/* Cards de KPIs em Linha (Resumo do Escopo) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px', marginBottom: '18px' }}>
              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
                <div style={{ background: '#e0f2fe', color: '#0369a1', width: '38px', height: '38px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Users size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '10px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Alunos no Escopo</div>
                  <div style={{ fontSize: '18px', fontWeight: 900, color: '#0f172a', fontFamily: 'Outfit, sans-serif' }}>{reportStats.totalAlunos}</div>
                </div>
              </div>

              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
                <div style={{ background: '#dcfce7', color: '#15803d', width: '38px', height: '38px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <CheckCircle size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '10px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Frequência Média</div>
                  <div style={{ fontSize: '18px', fontWeight: 900, fontFamily: 'Outfit, sans-serif', color: reportStats.mediaPresenca === null ? '#64748b' : (reportStats.mediaPresenca < 75 ? '#dc2626' : '#16a34a') }}>
                    {reportStats.mediaPresenca !== null ? `${reportStats.mediaPresenca}%` : 'Sem registros'}
                  </div>
                </div>
              </div>

              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
                <div style={{ background: '#dcfce7', color: '#15803d', width: '38px', height: '38px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Check size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '10px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Dias Presentes</div>
                  <div style={{ fontSize: '18px', fontWeight: 900, color: '#15803d', fontFamily: 'Outfit, sans-serif' }}>
                    {reportStats.totalPresencas} <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b' }}>dias</span>
                  </div>
                </div>
              </div>

              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
                <div style={{ background: '#fee2e2', color: '#b91c1c', width: '38px', height: '38px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <XCircle size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '10px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Dias de Falta</div>
                  <div style={{ fontSize: '18px', fontWeight: 900, color: '#b91c1c', fontFamily: 'Outfit, sans-serif' }}>
                    {reportStats.totalFaltas} <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b' }}>dias</span>
                  </div>
                </div>
              </div>

              <div style={{ background: reportStats.alunosCriticos > 0 ? '#fff1f2' : '#fff', border: reportStats.alunosCriticos > 0 ? '1px solid #fecdd3' : '1px solid #e2e8f0', borderRadius: '14px', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
                <div style={{ background: reportStats.alunosCriticos > 0 ? '#f43f5e' : '#f1f5f9', color: reportStats.alunosCriticos > 0 ? '#fff' : '#64748b', width: '38px', height: '38px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <AlertTriangle size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '10px', fontWeight: 800, color: reportStats.alunosCriticos > 0 ? '#e11d48' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Risco Retenção (&lt;75%)</div>
                  <div style={{ fontSize: '18px', fontWeight: 900, color: reportStats.alunosCriticos > 0 ? '#e11d48' : '#0f172a', fontFamily: 'Outfit, sans-serif' }}>
                    {reportStats.alunosCriticos} {reportStats.alunosCriticos === 1 ? 'aluno' : 'alunos'}
                  </div>
                </div>
              </div>
            </div>

            {reportDataFiltered.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '56px 0', background: '#fff', borderRadius: '16px', border: '1px solid #e2e8f0' }}>
                <Users size={52} style={{ color: '#cbd5e1', marginBottom: '14px' }} />
                <h4 style={{ margin: 0, fontWeight: 800, fontSize: '16px', color: '#1e293b' }}>Nenhum registro encontrado</h4>
                <p style={{ margin: '6px 0 0 0', fontSize: '13px', color: '#64748b' }}>Selecione um aluno ou ajuste o período/turmas para visualizar o histórico de assiduidade.</p>
              </div>
            ) : relatorioModo === 'aluno_individual' ? (
              // VISÃO FICHA INDIVIDUAL DO ALUNO (100% FOCADA EM DIAS)
              <div>
                {reportDataFiltered.map((a: any) => (
                  <div key={a.id} style={{ borderRadius: '18px', border: '1px solid #e2e8f0', overflow: 'hidden', background: '#fff', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
                    {/* Header com Dados do Aluno */}
                    <div style={{ padding: '18px 24px', background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        {renderStudentAvatar(a, {
                          size: 64,
                          borderRadius: '16px',
                          fontSize: 20,
                          bg: a.pctFrequencia === null ? '#f1f5f9' : (a.isCritico ? '#fee2e2' : '#dcfce7'),
                          color: a.pctFrequencia === null ? '#64748b' : (a.isCritico ? '#dc2626' : '#15803d'),
                          border: a.isCritico ? '2px solid #fca5a5' : '2px solid #86efac',
                          turmaLabel: a.turmaNome
                        })}
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '17px', fontWeight: 800, color: '#0f172a', fontFamily: 'Outfit, sans-serif' }}>{a.nome}</span>
                            {a.isIntegral && (
                              <span style={{ fontSize: '10px', fontWeight: 800, background: '#f3e8ff', color: '#6b21a8', border: '1px solid #e9d5ff', padding: '2px 8px', borderRadius: '6px' }}>
                                ⚡ TURNO INTEGRAL
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '12px', color: '#64748b', marginTop: '3px' }}>
                            Matrícula: <strong>#{a.id}</strong> • Turma: <strong>{a.turmaNome}</strong> ({a.segmento} - {a.turno})
                          </div>
                          
                          {/* Metricas em Badges */}
                          <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                            <span style={{ fontSize: '11px', fontWeight: 800, background: '#dcfce7', color: '#15803d', padding: '3px 10px', borderRadius: '6px', border: '1px solid #bbf7d0' }}>
                              ✓ {a.diasPresentes} dias presentes
                            </span>
                            <span style={{ fontSize: '11px', fontWeight: 800, background: a.diasFaltantes > 0 ? '#fee2e2' : '#f1f5f9', color: a.diasFaltantes > 0 ? '#b91c1c' : '#64748b', padding: '3px 10px', borderRadius: '6px', border: a.diasFaltantes > 0 ? '1px solid #fecaca' : '1px solid #e2e8f0' }}>
                              ✕ {a.diasFaltantes} dias de falta
                            </span>
                            <span style={{ fontSize: '11px', fontWeight: 800, background: a.diasJustificados > 0 ? '#fef3c7' : '#f1f5f9', color: a.diasJustificados > 0 ? '#b45309' : '#64748b', padding: '3px 10px', borderRadius: '6px', border: a.diasJustificados > 0 ? '1px solid #fde68a' : '1px solid #e2e8f0' }}>
                              📄 {a.diasJustificados} justificadas
                            </span>
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Frequência Acumulada</div>
                          {a.pctFrequencia !== null ? (
                            <div style={{ fontSize: '24px', fontWeight: 900, color: a.pctFrequencia < 75 ? '#dc2626' : '#16a34a', fontFamily: 'Outfit, sans-serif' }}>
                              {a.pctFrequencia}%
                            </div>
                          ) : (
                            <div style={{ fontSize: '11px', fontWeight: 800, color: '#64748b', background: '#f1f5f9', padding: '4px 10px', borderRadius: '6px', marginTop: '2px' }}>
                              Sem registro
                            </div>
                          )}
                        </div>
                        <button
                          onClick={() => handleSendWhatsApp(a)}
                          style={{ padding: '10px 16px', background: '#22c55e', color: '#fff', border: 'none', borderRadius: '10px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', boxShadow: '0 2px 6px rgba(34, 197, 94, 0.3)' }}
                        >
                          WhatsApp
                        </button>
                      </div>
                    </div>

                    {/* Timeline de Datas do Aluno */}
                    <div style={{ padding: '16px 24px' }}>
                      <h5 style={{ margin: '0 0 14px 0', fontSize: '12px', fontWeight: 800, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        Histórico por Dia Letivo no Período ({a.dailyBreakdown.length} dias):
                      </h5>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {a.dailyBreakdown.map((d: any) => {
                          const dFreqRecord = combinedFreqs?.find(f => String(f.aluno_id || f.alunoId) === String(a.id) && isSameDay(f.data, d.data))
                          const dOrigem = getOrigemFrequenciaCompleta(a.id, d.data, dFreqRecord, portariaEventsList, saidaCallsList)

                          return (
                            <div key={d.data} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', flexWrap: 'wrap', gap: '10px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                <div style={{
                                  width: '10px', height: '10px', borderRadius: '50%',
                                  background: d.statusDia === 'falta' ? '#ef4444' : (d.statusDia === 'justificada' ? '#f59e0b' : (d.statusDia === 'presente' ? '#22c55e' : '#cbd5e1'))
                                }} />
                                <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>{d.dataFormatada}</span>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                <span style={{
                                  padding: '4px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 800,
                                  background: d.statusDia === 'falta' ? '#fee2e2' : (d.statusDia === 'justificada' ? '#fef3c7' : (d.statusDia === 'presente' ? '#dcfce7' : '#f1f5f9')),
                                  color: d.statusDia === 'falta' ? '#b91c1c' : (d.statusDia === 'justificada' ? '#b45309' : (d.statusDia === 'presente' ? '#15803d' : '#64748b'))
                                }}>
                                  {d.statusLabel}
                                </span>

                                <OrigemBadgePair infoCompleta={dOrigem} />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : relatorioModo === 'risco_faltosos' ? (
              // VISÃO ALERTA DE RISCO & FALTOSOS
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', borderRadius: '12px', padding: '12px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <AlertTriangle size={20} style={{ color: '#e11d48' }} />
                    <span style={{ fontSize: '13px', fontWeight: 800, color: '#be123c' }}>
                      Alunos com frequência abaixo do limite mínimo de 75% ou com faltas no período ({reportDataFiltered.length})
                    </span>
                  </div>
                </div>

                {reportDataFiltered.map((a: any) => (
                  <div key={a.id} style={{ borderRadius: '14px', border: a.isCritico ? '1px solid #fecdd3' : '1px solid #e2e8f0', background: a.isCritico ? '#fff5f5' : '#fff', padding: '14px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                      {renderStudentAvatar(a, {
                        size: 50,
                        borderRadius: '14px',
                        fontSize: 16,
                        bg: a.isCritico ? '#fee2e2' : '#fef3c7',
                        color: a.isCritico ? '#dc2626' : '#b45309',
                        border: a.isCritico ? '2px solid #fca5a5' : '2px solid #fde68a',
                        turmaLabel: a.turmaNome
                      })}
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a' }}>{a.nome}</span>
                          {a.isIntegral && (
                            <span style={{ fontSize: '9px', fontWeight: 800, background: '#f3e8ff', color: '#6b21a8', border: '1px solid #e9d5ff', padding: '1px 6px', borderRadius: '4px' }}>
                              ⚡ INTEGRAL
                            </span>
                          )}
                          {a.isCritico && (
                            <span style={{ fontSize: '10px', fontWeight: 800, background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca', padding: '1px 6px', borderRadius: '4px' }}>
                              ⚠️ RETENÇÃO
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                          Matrícula: #{a.id} • Turma: <strong>{a.turmaNome}</strong> ({a.turno})
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                      <div style={{ textAlign: 'center' }}>
                        <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 800, textTransform: 'uppercase' }}>Frequência</span>
                        <div style={{ fontSize: '18px', fontWeight: 900, color: a.isCritico ? '#dc2626' : '#15803d' }}>
                          {a.pctFrequencia !== null ? `${a.pctFrequencia}%` : '—'}
                        </div>
                      </div>

                      <div style={{ textAlign: 'center' }}>
                        <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 800, textTransform: 'uppercase' }}>Faltas</span>
                        <div style={{ fontSize: '16px', fontWeight: 900, color: '#b91c1c' }}>
                          {a.diasFaltantes}d
                        </div>
                      </div>

                      <button
                        onClick={() => handleSendWhatsApp(a)}
                        style={{ padding: '8px 14px', background: '#22c55e', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '11px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                      >
                        Notificar Pai (WhatsApp)
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              // VISÃO POR TURMA(S) COM ACCORDEÃO DE DATAS
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 0' }}>
                  <span style={{ fontSize: '12px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    Alunos Encontrados ({reportDataFiltered.length})
                  </span>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      onClick={() => {
                        const allExp: Record<string, boolean> = {}
                        reportDataFiltered.forEach(a => allExp[a.id] = true)
                        setAlunosExpandidosRelatorio(allExp)
                      }}
                      style={{ fontSize: '11px', fontWeight: 700, padding: '4px 10px', background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd', borderRadius: '6px', cursor: 'pointer' }}
                    >
                      Expandir Todas as Datas
                    </button>
                    <button
                      onClick={() => setAlunosExpandidosRelatorio({})}
                      style={{ fontSize: '11px', fontWeight: 700, padding: '4px 10px', background: '#f1f5f9', color: '#64748b', border: '1px solid #cbd5e1', borderRadius: '6px', cursor: 'pointer' }}
                    >
                      Recolher Todas
                    </button>
                  </div>
                </div>

                {reportDataFiltered.map((a: any) => {
                  const isExpanded = !!alunosExpandidosRelatorio[a.id]
                  return (
                    <div key={a.id} style={{ borderRadius: '14px', border: '1px solid #e2e8f0', overflow: 'hidden', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.02)' }}>
                      {/* Linha Resumo do Aluno */}
                      <div
                        onClick={() => setAlunosExpandidosRelatorio(prev => ({ ...prev, [a.id]: !prev[a.id] }))}
                        style={{ padding: '14px 20px', background: isExpanded ? '#f8fafc' : '#fff', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px', transition: 'background 0.2s' }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: 1, minWidth: '240px' }}>
                          {renderStudentAvatar(a, {
                            size: 48,
                            borderRadius: '13px',
                            fontSize: 15,
                            bg: a.isCritico ? '#fee2e2' : '#e0f2fe',
                            color: a.isCritico ? '#dc2626' : '#0284c7',
                            border: a.isCritico ? '2px solid #fca5a5' : '2px solid #7dd3fc',
                            turmaLabel: a.turmaNome
                          })}
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>{a.nome}</span>
                              {a.isIntegral && (
                                <span style={{ fontSize: '9px', fontWeight: 800, background: '#f3e8ff', color: '#6b21a8', border: '1px solid #e9d5ff', padding: '1px 6px', borderRadius: '4px' }}>
                                  ⚡ INTEGRAL
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                              Matrícula: #{a.id} • Turma: <strong>{a.turmaNome}</strong> ({a.turno})
                            </div>

                            {/* Barra de Progresso Visual de Presença */}
                            {a.pctFrequencia !== null && (
                              <div style={{ width: '160px', height: '5px', background: '#e2e8f0', borderRadius: '3px', marginTop: '6px', overflow: 'hidden' }}>
                                <div style={{ width: `${a.pctFrequencia}%`, height: '100%', background: a.pctFrequencia < 75 ? '#ef4444' : '#22c55e', borderRadius: '3px' }} />
                              </div>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                          <div style={{ textAlign: 'center' }}>
                            <span style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase', display: 'block' }}>Frequência</span>
                            {a.pctFrequencia !== null ? (
                              <span style={{
                                padding: '2px 8px', borderRadius: '6px', fontSize: '12px', fontWeight: 800,
                                background: a.pctFrequencia < 75 ? '#fee2e2' : '#dcfce7',
                                color: a.pctFrequencia < 75 ? '#b91c1c' : '#15803d'
                              }}>
                                {a.pctFrequencia}%
                              </span>
                            ) : (
                              <span style={{ padding: '2px 6px', borderRadius: '6px', fontSize: '10px', fontWeight: 700, background: '#f1f5f9', color: '#64748b' }}>
                                Sem Reg.
                              </span>
                            )}
                          </div>

                          <div style={{ textAlign: 'center' }}>
                            <span style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase', display: 'block' }}>Presenças</span>
                            <span style={{ fontSize: '12px', fontWeight: 800, color: '#15803d' }}>
                              {a.diasPresentes}d
                            </span>
                          </div>

                          <div style={{ textAlign: 'center' }}>
                            <span style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase', display: 'block' }}>Faltas</span>
                            <span style={{ fontSize: '12px', fontWeight: 800, color: a.diasFaltantes > 0 ? '#dc2626' : '#64748b' }}>
                              {a.diasFaltantes}d
                            </span>
                          </div>

                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              setAlunosExpandidosRelatorio(prev => ({ ...prev, [a.id]: !prev[a.id] }))
                            }}
                            style={{ padding: '6px 12px', background: isExpanded ? '#2563eb' : '#f1f5f9', color: isExpanded ? '#fff' : '#3b82f6', border: 'none', borderRadius: '8px', fontSize: '11px', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                          >
                            <span>{isExpanded ? 'Ocultar Datas' : `Ver Datas (${a.dailyBreakdown.length})`}</span>
                            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </button>
                        </div>
                      </div>

                      {/* Conteúdo Expandido: Linhas de Datas sem Tempos */}
                      {isExpanded && (
                        <div style={{ padding: '14px 20px 18px 20px', borderTop: '1px solid #f1f5f9', background: '#fafafa' }}>
                          <h5 style={{ margin: '0 0 10px 0', fontSize: '11px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                            Histórico por Dia Letivo:
                          </h5>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            {a.dailyBreakdown.map((d: any) => {
                              const dFreqRecord = combinedFreqs?.find(f => String(f.aluno_id || f.alunoId) === String(a.id) && isSameDay(f.data, d.data))
                              const dOrigem = getOrigemFrequenciaCompleta(a.id, d.data, dFreqRecord, portariaEventsList, saidaCallsList)

                              return (
                                <div key={d.data} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <div style={{
                                      width: '8px', height: '8px', borderRadius: '50%',
                                      background: d.statusDia === 'falta' ? '#ef4444' : (d.statusDia === 'justificada' ? '#f59e0b' : (d.statusDia === 'presente' ? '#22c55e' : '#cbd5e1'))
                                    }} />
                                    <span style={{ fontSize: '12px', fontWeight: 700, color: '#0f172a' }}>{d.dataFormatada}</span>
                                  </div>

                                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                                    <span style={{
                                      padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 800,
                                      background: d.statusDia === 'falta' ? '#fee2e2' : (d.statusDia === 'justificada' ? '#fef3c7' : (d.statusDia === 'presente' ? '#dcfce7' : '#f1f5f9')),
                                      color: d.statusDia === 'falta' ? '#b91c1c' : (d.statusDia === 'justificada' ? '#b45309' : (d.statusDia === 'presente' ? '#15803d' : '#64748b'))
                                    }}>
                                      {d.statusLabel}
                                    </span>

                                    <OrigemBadgePair infoCompleta={dOrigem} />
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
              </>
            )}
          </div>

          {/* Footer do Modal com Botões de Ação */}
          <div style={{
            padding: '16px 28px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#fff'
          }}>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                onClick={handlePrintRelatorioAvancado}
                style={{
                  padding: '10px 20px', background: '#f8fafc', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '10px',
                  fontWeight: 700, fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.05)', transition: 'all 0.2s'
                }}
              >
                <Printer size={16} />
                <span>Imprimir / PDF</span>
              </button>

              <button
                onClick={handleExportCSVAvancado}
                style={{
                  padding: '10px 20px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: '10px',
                  fontWeight: 700, fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px',
                  boxShadow: '0 2px 6px rgba(22, 163, 74, 0.25)', transition: 'all 0.2s'
                }}
              >
                <FileSpreadsheet size={16} />
                <span>Exportar CSV</span>
              </button>
            </div>

            <button
              onClick={() => {
                setShowRelatorioModal(false)
                setRelatorioConsultado(false)
                setTurmasMenuOpen(false)
                setBuscaRelatorio('')
              }}
              style={{
                padding: '10px 24px', background: '#0f172a', color: '#fff', border: 'none', borderRadius: '10px',
                fontWeight: 700, fontSize: '13px', cursor: 'pointer', transition: 'all 0.2s'
              }}
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Render do Modal de Confirmação de Saída (Educação Infantil)
  const renderSaidaModal = () => {
    if (!saidaModalData) return null
    const { aluno, dia } = saidaModalData
    const guardias = getStudentGuardians(aluno, allResponsaveisList)
    const isSaiuSozinho = saidaModalResponsavel === 'Saiu Sozinho'

    return (
      <div style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)',
        zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
        animation: 'fadeIn 0.2s ease-out'
      }}>
        <div style={{
          background: '#fff', borderRadius: '24px', maxWidth: '580px', width: '100%',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)', border: '1px solid #e2e8f0', overflow: 'hidden'
        }}>
          {/* Header */}
          <div style={{
            padding: '20px 24px', borderBottom: '1px solid #f1f5f9',
            background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#fff',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              {renderStudentAvatar(aluno, { size: 48, borderRadius: '14px', fontSize: 16, border: '2px solid rgba(192, 38, 211, 0.5)', turmaLabel: turmaObj?.nome })}
              <div>
                <h3 style={{ margin: 0, fontFamily: 'Outfit, sans-serif', fontSize: '18px', fontWeight: 900, color: '#fff' }}>
                  Confirmar Saída do Aluno
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '13px', color: '#e2e8f0', fontWeight: 600 }}>
                  {aluno.nome} {turmaObj?.nome ? `(${turmaObj.nome})` : ''}
                </p>
              </div>
            </div>
            <button
              onClick={() => setSaidaModalData(null)}
              style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', padding: '6px', borderRadius: '8px', cursor: 'pointer' }}
            >
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            
            {/* Horário de Saída */}
            <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', marginBottom: '6px' }}>
                Horário de Saída:
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Clock size={18} style={{ color: '#c026d3' }} />
                <input
                  type="time"
                  value={saidaModalHora}
                  onChange={e => setSaidaModalHora(e.target.value)}
                  style={{
                    padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1',
                    fontSize: '16px', fontWeight: 900, color: '#0f172a', background: '#fff', width: '130px'
                  }}
                />
                <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 500 }}>
                  (Sincronizado em tempo real com /chamadas)
                </span>
              </div>
            </div>

            {/* Quem Retirou (Responsáveis + Status de Permissão) */}
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', marginBottom: '10px', letterSpacing: '0.5px' }}>
                Com quem o aluno saiu? (Selecione o Responsável Autorizado):
              </label>

              {/* Lista de Responsáveis Cadastrados com Status de Permissão */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '10px', marginBottom: '16px' }}>
                {guardias.length === 0 && (
                  <div style={{ gridColumn: '1 / -1', padding: '10px 14px', borderRadius: '10px', background: '#f1f5f9', border: '1px solid #e2e8f0', color: '#64748b', fontSize: '11px', fontWeight: 600 }}>
                    ℹ️ Nenhum responsável cadastrado na ficha do aluno. Selecione "Saiu Sozinho" ou digite o nome no campo abaixo:
                  </div>
                )}
                {guardias.map((g, idx) => {
                  const fullLabel = `${g.name} (${g.role})`
                  const isSel = (saidaModalResponsavel === fullLabel || saidaModalResponsavel === g.name) && !customResponsavel

                  if (!g.permitido) {
                    // RESPONSÁVEL BLOQUEADO / PROIBIDO DE RETIRAR
                    return (
                      <div
                        key={idx}
                        onClick={() => alert(`⚠️ ATENÇÃO: ${g.name} NÃO POSSUI PERMISSÃO PARA RETIRAR ${aluno.nome.toUpperCase()}.\n\nMotivo: ${g.motivoProibicao || 'Restrição legal/cadastral'}.`)}
                        style={{
                          padding: '12px 14px', borderRadius: '14px', border: '2px solid #fecaca',
                          background: '#fef2f2', cursor: 'not-allowed', opacity: 0.9,
                          display: 'flex', flexDirection: 'column', gap: '4px', transition: 'all 0.15s'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: '13px', fontWeight: 800, color: '#991b1b' }}>{g.name}</span>
                          <span style={{ fontSize: '10px', fontWeight: 900, background: '#fee2e2', color: '#b91c1c', padding: '2px 8px', borderRadius: '100px', border: '1px solid #fca5a5' }}>
                            🔴 PROIBIDO RETIRAR
                          </span>
                        </div>
                        <span style={{ fontSize: '11px', color: '#991b1b', fontWeight: 600 }}>
                          Parentesco: <strong>{g.role}</strong>
                        </span>
                      </div>
                    )
                  }

                  // RESPONSÁVEL PERMITIDO / AUTORIZADO
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSaidaModalResponsavel(fullLabel)
                        setCustomResponsavel('')
                      }}
                      style={{
                        padding: '12px 14px', borderRadius: '14px', textAlign: 'left',
                        cursor: 'pointer', border: isSel ? '2px solid #c026d3' : '1px solid #e2e8f0',
                        background: isSel ? 'linear-gradient(135deg, #fdf4ff 0%, #fae8ff 100%)' : '#fff',
                        color: isSel ? '#c026d3' : '#0f172a',
                        boxShadow: isSel ? '0 4px 12px rgba(192, 38, 211, 0.2)' : '0 1px 3px rgba(0,0,0,0.04)',
                        transition: 'all 0.15s', display: 'flex', flexDirection: 'column', gap: '4px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <UserCheck size={16} style={{ color: isSel ? '#c026d3' : '#16a34a' }} />
                          <span style={{ fontSize: '13px', fontWeight: 800 }}>{g.name}</span>
                        </div>
                        <span style={{ fontSize: '10px', fontWeight: 800, background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: '100px', border: '1px solid #bbf7d0' }}>
                          🟢 PERMITIDO
                        </span>
                      </div>
                      <span style={{ fontSize: '11px', color: isSel ? '#9333ea' : '#64748b', fontWeight: 600 }}>
                        Parentesco: <strong>{g.role}</strong>
                      </span>
                    </button>
                  )
                })}

                {/* Opção Saiu Sozinho */}
                <button
                  type="button"
                  onClick={() => {
                    const autorizado = Boolean(
                      (aluno as any)?.autorizadoSairSozinho ||
                      (aluno as any)?.dados?.autorizadoSairSozinho ||
                      (aluno as any)?.sairSozinho
                    )
                    if (!autorizado) {
                      const ok = window.confirm(
                        `ATENÇÃO: O(a) aluno(a) ${aluno?.nome || ''} NÃO possui autorização cadastrada para sair desacompanhado(a).\n\nDeseja realmente registrar a saída como "Saiu Sozinho"?`
                      )
                      if (!ok) return
                    }
                    setSaidaModalResponsavel('Saiu Sozinho')
                    setCustomResponsavel('')
                  }}
                  style={{
                    padding: '12px 14px', borderRadius: '14px', textAlign: 'left',
                    cursor: 'pointer', border: isSaiuSozinho ? '2px solid #10b981' : '1px dashed #cbd5e1',
                    background: isSaiuSozinho ? '#dcfce7' : '#f8fafc',
                    color: isSaiuSozinho ? '#15803d' : '#475569',
                    transition: 'all 0.15s', display: 'flex', flexDirection: 'column', gap: '4px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '13px', fontWeight: 800 }}>🚶‍♂️ Saiu Sozinho</span>
                    <span style={{ fontSize: '10px', fontWeight: 800, background: '#e2e8f0', color: '#475569', padding: '2px 6px', borderRadius: '100px' }}>
                      Sem Acompanhante
                    </span>
                  </div>
                  <span style={{ fontSize: '11px', color: '#64748b' }}>Autorização individual</span>
                </button>
              </div>

              {/* Input para Digitar Novo Responsável */}
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  placeholder="Ou digite o nome de outro responsável/acompanhante..."
                  value={customResponsavel}
                  onChange={e => {
                    setCustomResponsavel(e.target.value)
                    if (e.target.value) setSaidaModalResponsavel('')
                  }}
                  style={{
                    width: '100%', padding: '12px 14px', borderRadius: '12px',
                    border: customResponsavel ? '2px solid #c026d3' : '1px solid #cbd5e1',
                    fontSize: '13px', fontWeight: 600, background: customResponsavel ? '#fdf4ff' : '#fff'
                  }}
                />
              </div>
            </div>

          </div>

          {/* Footer */}
          <div style={{
            padding: '16px 24px', borderTop: '1px solid #f1f5f9', background: '#f8fafc',
            display: 'flex', justifyContent: 'flex-end', gap: '12px'
          }}>
            <button
              type="button"
              onClick={() => setSaidaModalData(null)}
              style={{ padding: '10px 18px', borderRadius: '10px', background: '#fff', border: '1px solid #cbd5e1', color: '#475569', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={salvandoSaida}
              onClick={handleConfirmarSaidaInfantil}
              style={{
                padding: '10px 24px', borderRadius: '10px',
                background: 'linear-gradient(135deg, #c026d3 0%, #9333ea 100%)',
                color: '#fff', border: 'none', fontWeight: 800, fontSize: '13px', cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(192, 38, 211, 0.3)', display: 'flex', alignItems: 'center', gap: '8px'
              }}
            >
              <CheckCircle2 size={16} />
              <span>{salvandoSaida ? 'Confirmando...' : 'Confirmar Saída no Sistema'}</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Modal Modal de Confirmação de Cancelamento de Saída
  const renderConfirmCancelSaidaModal = () => {
    if (!confirmCancelSaidaModal) return null
    const { aluno, dia } = confirmCancelSaidaModal

    return (
      <div style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 99999,
        background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px',
        animation: 'fadeIn 0.15s ease-out'
      }}>
        <div style={{
          background: '#fff', borderRadius: '24px', width: '100%', maxWidth: '440px',
          boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)', overflow: 'hidden', border: '1px solid #e2e8f0'
        }}>
          <div style={{ padding: '28px 28px 20px 28px', display: 'flex', alignItems: 'flex-start', gap: '16px' }}>
            {renderStudentAvatar(aluno, { size: 52, borderRadius: '14px', fontSize: 17, border: '2px solid #fca5a5', bg: '#fee2e2', color: '#dc2626', turmaLabel: turmaObj?.nome })}
            <div>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0f172a', fontFamily: 'Outfit, sans-serif' }}>
                Cancelar Registro de Saída
              </h3>
              <p style={{ margin: '8px 0 0 0', fontSize: '13px', color: '#64748b', lineHeight: 1.5 }}>
                Deseja cancelar o registro de saída de <strong style={{ color: '#0f172a' }}>{aluno?.nome}</strong>?
                O horário e o responsável cadastrados serão removidos.
              </p>
            </div>
          </div>

          <div style={{
            padding: '16px 24px 20px 24px', background: '#f8fafc',
            borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'flex-end', gap: '12px'
          }}>
            <button
              type="button"
              onClick={() => setConfirmCancelSaidaModal(null)}
              style={{
                padding: '10px 18px', background: '#fff', color: '#475569',
                border: '1px solid #cbd5e1', borderRadius: '12px',
                fontWeight: 700, fontSize: '13px', cursor: 'pointer', transition: 'all 0.15s'
              }}
              onMouseEnter={e => e.currentTarget.style.background = '#f1f5f9'}
              onMouseLeave={e => e.currentTarget.style.background = '#fff'}
            >
              Manter Registro
            </button>
            <button
              type="button"
              onClick={() => {
                handleCancelarSaidaInfantil(aluno, dia)
                setConfirmCancelSaidaModal(null)
              }}
              style={{
                padding: '10px 20px', background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                color: '#fff', border: 'none', borderRadius: '12px',
                fontWeight: 800, fontSize: '13px', cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(220, 38, 38, 0.25)', transition: 'all 0.15s'
              }}
              onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-1px)'}
              onMouseLeave={e => e.currentTarget.style.transform = 'none'}
            >
              Sim, Cancelar Saída
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Render do Modal de Registro Manual de Não Identificados
  const renderRegistroManualModal = () => {
    if (!showRegistroManualModal) return null

    const allAbsentees = getAbsenteesList(registroManualData)
    const qManual = normalizeSearchText(buscaRegistroManual)

    // Filtro base (busca, ano, turno)
    const baseFilteredAbsentees = allAbsentees.filter(a => {
      const matchBusca = !qManual ||
                         normalizeSearchText(a.nome).includes(qManual) ||
                         normalizeSearchText(a.id).includes(qManual) ||
                         normalizeSearchText(a.turmaNome).includes(qManual)
      
      const matchAno = !registroManualAno || a.anoLetivo === registroManualAno
      const matchTurno = !registroManualTurno || 
        (registroManualTurno === 'Integral/Intermediário' ? (a.isIntegral || a.turno === 'Integral/Intermediário') : (!a.isIntegral && a.turno === registroManualTurno))
      
      return matchBusca && matchAno && matchTurno
    })

    const totalJaFaltosos = baseFilteredAbsentees.filter(a => !a.onlySemRegistro).length

    // Por padrão exibe apenas alunos pendentes ("Sem Registro") ou em edição na sessão atual,
    // permitindo alternar para visualizar também os alunos já lançados como Faltosos
    const filteredAbsentees = baseFilteredAbsentees.filter(a =>
      a.onlySemRegistro || Boolean(absencesManual[a.id]) || mostrarJaFaltososManual
    )

    // Agrupar por turma
    const groupedByTurma = filteredAbsentees.reduce((acc: Record<string, any[]>, student) => {
      if (!acc[student.turmaNome]) acc[student.turmaNome] = []
      acc[student.turmaNome].push(student)
      return acc
    }, {})

    // Ordenar turmas alfabeticamente
    const sortedTurmas = Object.keys(groupedByTurma).sort()

    return (
      <div style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)',
        zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px',
        animation: 'fadeIn 0.2s ease-out'
      }}>
        <div style={{
          background: '#fff', borderRadius: '24px', width: '100%', maxWidth: '940px', maxHeight: '90vh',
          display: 'flex', flexDirection: 'column', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)', border: '1px solid #e2e8f0', overflow: 'hidden'
        }}>
          {/* Header do Modal */}
          <div style={{
            padding: '24px 32px', borderBottom: '1px solid #f1f5f9',
            background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#fff',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <div style={{ background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)', color: '#fff', width: '48px', height: '48px', borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 12px rgba(245, 158, 11, 0.3)' }}>
                <Users size={24} />
              </div>
              <div>
                <h2 style={{ margin: 0, fontFamily: 'Outfit, sans-serif', fontSize: '22px', fontWeight: 900, color: '#fff', letterSpacing: '-0.5px' }}>
                  Registrar Não Identificados
                </h2>
                <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#cbd5e1', fontWeight: 500 }}>
                  Lançamento manual de frequência para alunos sem biometria
                </p>
              </div>
            </div>
            <button
              onClick={() => setShowRegistroManualModal(false)}
              style={{ background: 'rgba(255,255,255,0.1)', border: 'none', cursor: 'pointer', padding: '8px', borderRadius: '10px', color: '#fff', transition: 'all 0.2s' }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.2)'}
              onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.1)'}
            >
              <X size={20} />
            </button>
          </div>

          {/* Barra de Filtros Interna */}
          <div style={{ padding: '14px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', width: '100%', background: '#f8fafc' }}>
            <select
              className="form-input"
              style={{ width: '110px', height: '38px', borderRadius: '10px', background: '#fff', border: '1px solid #cbd5e1', fontSize: '13px', fontWeight: 600, padding: '0 10px', color: '#0f172a' }}
              value={registroManualAno}
              onChange={e => setRegistroManualAno(e.target.value)}
            >
              <option value="">Anos</option>
              {anosDisponiveis.map(ano => <option key={ano} value={ano}>{ano}</option>)}
            </select>

            <input
              type="date"
              className="form-input"
              style={{ width: '140px', height: '38px', borderRadius: '10px', background: '#fff', border: '1px solid #cbd5e1', fontSize: '13px', fontWeight: 600, padding: '0 10px', color: '#0f172a' }}
              value={registroManualData}
              onChange={e => {
                setRegistroManualData(e.target.value)
                setAbsencesManual({})
              }}
            />

            <select
              className="form-input"
              style={{ width: '175px', height: '38px', borderRadius: '10px', background: '#fff', border: '1px solid #cbd5e1', fontSize: '13px', fontWeight: 600, padding: '0 10px', color: '#0f172a' }}
              value={registroManualTurno}
              onChange={e => setRegistroManualTurno(e.target.value)}
            >
              <option value="">Turnos</option>
              <option value="Matutino">Matutino</option>
              <option value="Vespertino">Vespertino</option>
              <option value="Integral/Intermediário">Integral/Intermediário</option>
            </select>

            <div style={{ position: 'relative', flex: 1, minWidth: '200px' }}>
              <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
              <input
                className="form-input"
                style={{ paddingLeft: '36px', height: '38px', borderRadius: '10px', background: '#fff', border: '1px solid #cbd5e1', fontSize: '13px', fontWeight: 600, width: '100%', color: '#0f172a' }}
                placeholder="Buscar aluno, ID ou turma..."
                value={buscaRegistroManual}
                onChange={e => setBuscaRegistroManual(e.target.value)}
              />
            </div>
            
            <button
              type="button"
              onClick={() => setPadraoHorarioIndefinido(p => !p)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                height: '38px',
                padding: '0 12px',
                borderRadius: '10px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                border: padraoHorarioIndefinido ? '1.5px solid #16a34a' : '1px solid #cbd5e1',
                background: padraoHorarioIndefinido ? '#dcfce7' : '#fff',
                color: padraoHorarioIndefinido ? '#15803d' : '#475569',
                boxShadow: padraoHorarioIndefinido ? '0 1px 3px rgba(22, 163, 74, 0.15)' : 'none',
                transition: 'all 0.2s',
                whiteSpace: 'nowrap'
              }}
              title="Ativar para definir presenças sem registrar horário de entrada"
            >
              <Clock size={15} style={{ color: padraoHorarioIndefinido ? '#16a34a' : '#64748b' }} />
              <span>Horário Indefinido</span>
              {padraoHorarioIndefinido && <CheckCircle size={14} style={{ color: '#16a34a' }} />}
            </button>

            {totalJaFaltosos > 0 && (
              <button
                type="button"
                onClick={() => setMostrarJaFaltososManual(p => !p)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  height: '38px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: mostrarJaFaltososManual ? '1.5px solid #dc2626' : '1px solid #cbd5e1',
                  background: mostrarJaFaltososManual ? '#fee2e2' : '#fff',
                  color: mostrarJaFaltososManual ? '#b91c1c' : '#475569',
                  transition: 'all 0.2s',
                  whiteSpace: 'nowrap'
                }}
                title="Exibir ou ocultar alunos que já tiveram falta lançada manualmente nesta data"
              >
                <XCircle size={15} style={{ color: mostrarJaFaltososManual ? '#dc2626' : '#64748b' }} />
                <span>{mostrarJaFaltososManual ? `Ocultar Faltosos (${totalJaFaltosos})` : `Ver Faltosos (${totalJaFaltosos})`}</span>
              </button>
            )}

            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 700, padding: '6px 12px', background: '#e2e8f0', borderRadius: '20px' }}>
              Exibindo {filteredAbsentees.length} alunos
            </span>
          </div>

          {/* Lista de Alunos em Cards Ultra Modernos */}
          <div style={{ padding: '24px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '24px', background: '#fff' }}>
            {filteredAbsentees.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '60px 0', color: '#64748b' }}>
                <Users size={56} style={{ color: '#cbd5e1', marginBottom: '16px' }} />
                <h3 style={{ margin: '0 0 4px', fontWeight: 800, fontSize: '18px', color: '#334155' }}>Nenhum aluno pendente nesta data</h3>
                <p style={{ margin: 0, fontSize: '13px', color: '#94a3b8' }}>Todos os alunos possuem registro ou a busca não retornou resultados.</p>
              </div>
            ) : (
              sortedTurmas.map(turmaNome => {
                const turmaStudents = groupedByTurma[turmaNome]
                const tObj = turmas.find(t => t.nome === turmaNome)
                const schedule = tObj ? getTurmaSchedule(tObj) : null

                if (!schedule) return null

                return (
                  <div key={turmaNome} style={{ background: '#f8fafc', borderRadius: '18px', border: '1px solid #e2e8f0', padding: '18px', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
                    {/* Header da Turma com Ações Rápidas */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid #e2e8f0', flexWrap: 'wrap', gap: '10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ fontSize: '15px', fontWeight: 900, color: '#0f172a', fontFamily: 'Outfit, sans-serif' }}>{turmaNome}</span>
                        <span style={{ fontSize: '11px', fontWeight: 800, padding: '3px 10px', background: '#2563eb', color: '#fff', borderRadius: '20px', textTransform: 'uppercase' }}>
                          {schedule.segmento}
                        </span>
                        <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>({turmaStudents.length} alunos)</span>
                      </div>

                      {/* Botões de Ação em Lote por Turma */}
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setAbsencesManual(prev => {
                              const copy = { ...prev }
                              turmaStudents.forEach(aluno => {
                                const newStudentTempos: Record<string, PresStatus> = {}
                                schedule.tempos.forEach((t: any) => { newStudentTempos[t.id] = 'P' })
                                copy[aluno.id] = newStudentTempos
                                if (!horariosEntrada[aluno.id]?.[registroManualData]) {
                                  const nowT = getCampoGrandeNowTime()
                                  setHorariosEntrada(p => ({
                                    ...p,
                                    [aluno.id]: { ...(p[aluno.id] || {}), [registroManualData]: padraoHorarioIndefinido ? 'indefinido' : nowT }
                                  }))
                                }
                              })
                              return copy
                            })
                          }}
                          style={{ padding: '5px 12px', fontSize: '11px', fontWeight: 800, background: '#dcfce7', color: '#15803d', border: '1px solid #bbf7d0', borderRadius: '8px', cursor: 'pointer', transition: 'all 0.15s' }}
                          onMouseEnter={e => e.currentTarget.style.background = '#bbf7d0'}
                          onMouseLeave={e => e.currentTarget.style.background = '#dcfce7'}
                        >
                          + Presença Geral (Turma)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAbsencesManual(prev => {
                              const copy = { ...prev }
                              turmaStudents.forEach(aluno => {
                                const newStudentTempos: Record<string, PresStatus> = {}
                                schedule.tempos.forEach((t: any) => { newStudentTempos[t.id] = 'P' })
                                copy[aluno.id] = newStudentTempos
                                setHorariosEntrada(p => ({
                                  ...p,
                                  [aluno.id]: { ...(p[aluno.id] || {}), [registroManualData]: 'indefinido' }
                                }))
                              })
                              return copy
                            })
                          }}
                          style={{ padding: '5px 12px', fontSize: '11px', fontWeight: 800, background: '#f0fdf4', color: '#15803d', border: '1px solid #86efac', borderRadius: '8px', cursor: 'pointer', transition: 'all 0.15s' }}
                          onMouseEnter={e => e.currentTarget.style.background = '#dcfce7'}
                          onMouseLeave={e => e.currentTarget.style.background = '#f0fdf4'}
                          title="Marca presença para todos da turma sem horário específico"
                        >
                          + Presença (Horário Indefinido)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAbsencesManual(prev => {
                              const copy = { ...prev }
                              turmaStudents.forEach(aluno => {
                                const newStudentTempos: Record<string, PresStatus> = {}
                                schedule.tempos.forEach((t: any) => { newStudentTempos[t.id] = 'F' })
                                copy[aluno.id] = newStudentTempos
                              })
                              return copy
                            })
                          }}
                          style={{ padding: '5px 12px', fontSize: '11px', fontWeight: 800, background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca', borderRadius: '8px', cursor: 'pointer', transition: 'all 0.15s' }}
                          onMouseEnter={e => e.currentTarget.style.background = '#fecaca'}
                          onMouseLeave={e => e.currentTarget.style.background = '#fee2e2'}
                        >
                          + Falta Geral (Turma)
                        </button>
                      </div>
                    </div>

                    {/* Cards de Alunos da Turma */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {turmaStudents.map(aluno => {
                        const existingFreq = combinedFreqs?.find(f => normalizeAlunoIdKey(f.aluno_id || f.alunoId) === normalizeAlunoIdKey(aluno.id) && isSameDay(f.data, registroManualData))
                        const isExistingSaidaOnly = isRegistroApenasSaida(existingFreq)
                        const rawExistingTempos = existingFreq?.tempos || existingFreq?.dados?.tempos
                        const infoOrigem = getOrigemFrequenciaCompleta(aluno.id, registroManualData, existingFreq, portariaEventsList, saidaCallsList)
                        
                        let currentStatus: PresStatus = '-'
                        if (absencesManual[aluno.id] && absencesManual[aluno.id]['1']) {
                          currentStatus = absencesManual[aluno.id]['1']
                        } else if (!isExistingSaidaOnly && rawExistingTempos && rawExistingTempos['1']) {
                          currentStatus = rawExistingTempos['1'] || '-'
                        } else if (!isExistingSaidaOnly && existingFreq && existingFreq.presente !== undefined) {
                          currentStatus = existingFreq.justificativa === 'Justificada' ? 'J' : (existingFreq.presente ? 'P' : 'F')
                        } else if (infoOrigem.entrada) {
                          currentStatus = 'P' // Aluno com entrada iDFace/Catraca é padrão PRESENTE
                        }

                        const rawEntrada = horariosEntrada[aluno.id]?.[registroManualData]
                        const isIndefinido = rawEntrada === 'indefinido' || (rawEntrada === undefined && Boolean(existingFreq?.dados?.horarioIndefinido || existingFreq?.horarioIndefinido))
                        const currentEntrada = isIndefinido ? '' : (rawEntrada || (infoOrigem.entrada?.horario ? infoOrigem.entrada.horario : ''))
                        const isEditingThisEntrada = editingEntrada?.alunoId === aluno.id && editingEntrada?.dia === registroManualData
                        const hSaida = horariosSaida[aluno.id]?.[registroManualData] || infoOrigem.saida?.horario
                        const rSaida = responsaveisSaida[aluno.id]?.[registroManualData] || infoOrigem.saida?.responsavel

                        return (
                          <div key={aluno.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', gap: '16px', boxShadow: '0 1px 2px rgba(0,0,0,0.02)' }}>
                            {/* Dados do Aluno */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: '1', minWidth: '220px' }}>
                              {renderStudentAvatar(aluno, { size: 54, borderRadius: '14px', fontSize: 17, turmaLabel: turmaNome })}
                              <div>
                                <div style={{ fontWeight: 700, fontSize: '15px', color: '#0f172a' }}>{aluno.nome}</div>
                                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px', marginBottom: '4px' }}>
                                  Matrícula: <strong style={{ color: '#0f172a' }}>#{aluno.id}</strong>
                                </div>
                                <OrigemBadgePair infoCompleta={infoOrigem} compact />
                              </div>
                            </div>
                            
                            {/* Controle 1-Clique de Frequência / Entrada */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextStatus: PresStatus = currentStatus === '-' ? 'P' : (currentStatus === 'P' ? 'F' : (currentStatus === 'F' ? 'J' : '-'))
                                    
                                    setAbsencesManual(prev => {
                                      const newStudentTempos: Record<string, PresStatus> = {}
                                      schedule.tempos.forEach((t: any) => { newStudentTempos[t.id] = nextStatus })
                                      return {
                                        ...prev,
                                        [aluno.id]: newStudentTempos
                                      }
                                    })

                                    if (nextStatus === 'P' && !horariosEntrada[aluno.id]?.[registroManualData]) {
                                      const nowT = getCampoGrandeNowTime()
                                      setHorariosEntrada(prev => ({
                                        ...prev,
                                        [aluno.id]: { ...(prev[aluno.id] || {}), [registroManualData]: padraoHorarioIndefinido ? 'indefinido' : (infoOrigem.entrada?.horario || nowT) }
                                      }))
                                    }
                                  }}
                                  style={{
                                    padding: '8px 18px', borderRadius: '10px', fontWeight: 900, fontSize: '13px', cursor: 'pointer',
                                    border: currentStatus === 'P' ? '1px solid #bbf7d0' : (currentStatus === 'F' ? '1px solid #fecaca' : (currentStatus === 'J' ? '1px solid #fde68a' : '1px dashed #cbd5e1')),
                                    background: currentStatus === 'P' ? 'linear-gradient(135deg, #dcfce7 0%, #bbf7d0 100%)' : (currentStatus === 'F' ? 'linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)' : (currentStatus === 'J' ? 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)' : '#f8fafc')),
                                    color: currentStatus === 'P' ? '#15803d' : (currentStatus === 'F' ? '#b91c1c' : (currentStatus === 'J' ? '#b45309' : '#64748b')),
                                    boxShadow: currentStatus === 'P' ? '0 2px 8px rgba(34, 197, 94, 0.2)' : 'none',
                                    transition: 'all 0.2s', display: 'inline-flex', alignItems: 'center', gap: '6px'
                                  }}
                                >
                                  {currentStatus === 'P' && <CheckCircle size={16} />}
                                  {currentStatus === 'F' && <XCircle size={16} />}
                                  {currentStatus === 'J' && <AlertTriangle size={16} />}
                                  <span>
                                    {currentStatus === 'P' ? 'PRESENTE' : (currentStatus === 'F' ? 'FALTOSO' : (currentStatus === 'J' ? 'JUSTIFICADO' : 'DEFINIR FREQUÊNCIA'))}
                                  </span>
                                </button>

                                {currentStatus === 'P' && (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                    {isIndefinido ? (
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                        <span
                                          style={{
                                            fontSize: '11px', fontWeight: 800, color: '#15803d',
                                            background: '#dcfce7', padding: '3px 8px', borderRadius: '6px', border: '1px solid #86efac',
                                            display: 'inline-flex', alignItems: 'center', gap: '4px'
                                          }}
                                          title="Presença registrada sem marcação de horário"
                                        >
                                          <CheckCircle size={12} />
                                          <span>Horário Indefinido</span>
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const nowT = getCampoGrandeNowTime()
                                            setHorariosEntrada(prev => ({
                                              ...prev,
                                              [aluno.id]: { ...(prev[aluno.id] || {}), [registroManualData]: nowT }
                                            }))
                                            setEditingEntrada({ alunoId: aluno.id, dia: registroManualData })
                                          }}
                                          style={{
                                            background: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px',
                                            padding: '3px 7px', fontSize: '10px', fontWeight: 700, color: '#475569',
                                            cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px'
                                          }}
                                          title="Definir horário específico para este aluno"
                                        >
                                          <Clock size={10} />
                                          Inserir Horário
                                        </button>
                                      </div>
                                    ) : (
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                        {isEditingThisEntrada ? (
                                          <input
                                            type="time"
                                            autoFocus
                                            value={currentEntrada || '07:30'}
                                            onBlur={() => setEditingEntrada(null)}
                                            onChange={e => {
                                              const v = e.target.value
                                              setHorariosEntrada(prev => ({
                                                ...prev,
                                                [aluno.id]: { ...(prev[aluno.id] || {}), [registroManualData]: v }
                                              }))
                                            }}
                                            style={{ padding: '2px 6px', borderRadius: '6px', border: '1px solid #2563eb', fontSize: '11px', fontWeight: 800, width: '90px' }}
                                          />
                                        ) : (
                                          <span
                                            onClick={() => setEditingEntrada({ alunoId: aluno.id, dia: registroManualData })}
                                            title="Clique para editar o horário de entrada"
                                            style={{
                                              cursor: 'pointer', fontSize: '11px', fontWeight: 800, color: '#0369a1',
                                              background: '#e0f2fe', padding: '2px 8px', borderRadius: '6px', border: '1px solid #7dd3fc',
                                              display: 'inline-flex', alignItems: 'center', gap: '4px'
                                            }}
                                          >
                                            <Clock size={12} />
                                            <span>Entrou: {currentEntrada || '07:30'}h</span>
                                            <Edit3 size={10} style={{ opacity: 0.7 }} />
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setHorariosEntrada(prev => ({
                                              ...prev,
                                              [aluno.id]: { ...(prev[aluno.id] || {}), [registroManualData]: 'indefinido' }
                                            }))
                                            setEditingEntrada(null)
                                          }}
                                          style={{
                                            background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px',
                                            padding: '3px 7px', fontSize: '10px', fontWeight: 700, color: '#64748b',
                                            cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px',
                                            transition: 'all 0.15s'
                                          }}
                                          onMouseEnter={e => { e.currentTarget.style.background = '#e2e8f0'; e.currentTarget.style.color = '#0f172a' }}
                                          onMouseLeave={e => { e.currentTarget.style.background = '#f8fafc'; e.currentTarget.style.color = '#64748b' }}
                                          title="Deixar sem horário de entrada (apenas presença marcada)"
                                        >
                                          <Clock size={10} />
                                          Horário Indefinido
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* Footer do Modal */}
          <div style={{
            padding: '20px 32px', borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', flexWrap: 'wrap', gap: '12px'
          }}>
            <button
              onClick={() => handlePrintRegistroManual(filteredAbsentees, registroManualData)}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '11px 22px', background: '#fff', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '12px', fontWeight: 700, fontSize: '13px', cursor: 'pointer', boxShadow: '0 1px 2px rgba(0,0,0,0.05)', transition: 'all 0.2s' }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = '#94a3b8'; e.currentTarget.style.background = '#f1f5f9'; }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = '#cbd5e1'; e.currentTarget.style.background = '#fff'; }}
            >
              <Printer size={16} />
              Imprimir Ficha
            </button>

            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <button
                onClick={() => setShowRegistroManualModal(false)}
                style={{ padding: '11px 24px', background: '#fff', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '12px', fontWeight: 700, fontSize: '13px', cursor: 'pointer', transition: 'all 0.2s' }}
                onMouseEnter={e => e.currentTarget.style.background = '#f1f5f9'}
                onMouseLeave={e => e.currentTarget.style.background = '#fff'}
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveManualRegistro}
                disabled={salvandoManual}
                style={{
                  padding: '11px 28px', background: salvandoManual ? '#93c5fd' : 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                  color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 800, fontSize: '13px',
                  cursor: salvandoManual ? 'not-allowed' : 'pointer', boxShadow: '0 4px 14px rgba(37, 99, 235, 0.3)',
                  display: 'flex', alignItems: 'center', gap: '8px', transition: 'transform 0.2s'
                }}
                onMouseEnter={e => { if (!salvandoManual) e.currentTarget.style.transform = 'translateY(-1px)' }}
                onMouseLeave={e => { if (!salvandoManual) e.currentTarget.style.transform = 'none' }}
              >
                {salvandoManual ? <Loader2 size={16} className="animate-spin" style={{ animation: 'spin 1s linear infinite' }} /> : <Save size={16} />}
                <span>{salvandoManual ? 'Salvando Registros...' : 'Salvar Registros'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Estatísticas para a visão de Diretor (escopadas pelo ano letivo selecionado)
  const statsGlobal = useMemo(() => {
    const turmasDoAno = filtroAno === 'todos'
      ? turmas
      : turmas.filter(t => String(t.ano || '').trim() === filtroAno)
    const turmasDoAnoIds = new Set(turmasDoAno.map(t => String(t.id)))
    const totalTurmas = turmasDoAno.length
    const freqs = (combinedFreqs || []).filter(
      f => !isRegistroApenasSaida(f) && (filtroAno === 'todos' || doesFreqMatchAno(f, filtroAno))
    )
    const dataSelMatchAno = filtroAno === 'todos' || String(dataSel || '').slice(0, 4) === filtroAno
    
    const turmasComChamadaHoje = turmasDoAno.filter(t => {
      const alunosDaEstaTurma = alunos.filter((a: any) => isAlunoCursandoTurma(a, t, t.ano, turmas))
      const alunosIdsDaTurma = new Set(alunosDaEstaTurma.map((a: any) => normalizeAlunoIdKey(a.id)))

      const temDirect = freqs.some(f => String(f.turma_id) === String(t.id) && isSameDay(f.data, dataSel))
      const temAlunosFreq = freqs.some(f => alunosIdsDaTurma.has(normalizeAlunoIdKey(f.aluno_id || f.alunoId)) && isSameDay(f.data, dataSel))
      const temCatraca = dataSelMatchAno && (portariaEventsList || []).some((ev: any) =>
        ev.status === 'sucesso' &&
        String(ev.sentido || ev.tipo || '').toLowerCase() !== 'saida' &&
        (alunosIdsDaTurma.has(normalizeAlunoIdKey(ev.aluno_id)) || alunosIdsDaTurma.has(normalizeAlunoIdKey(ev.user_id_equipamento))) &&
        isSameDay(ev.data_hora || ev.created_at || ev.data, dataSel)
      )
      const temManual = dataSelMatchAno && alunosDaEstaTurma.some((a: any) => !!horariosEntrada[a.id]?.[dataSel])

      return temDirect || temAlunosFreq || temCatraca || temManual
    }).length
    
    let somaPresenca = 0
    let totalAulas = 0
    
    const grouped = freqs.reduce((acc: any, f) => {
      if (f.turma_id && !turmasDoAnoIds.has(String(f.turma_id))) return acc
      const key = `${String(f.data).slice(0, 10)}___${f.turma_id}`
      if (!acc[key]) acc[key] = []
      acc[key].push(f)
      return acc
    }, {})
    
    Object.entries(grouped).forEach(([key, regs]: [string, any]) => {
      const turmaIdStr = key.split('___')[1]
      const tObj = turmasDoAno.find(t => String(t.id) === turmaIdStr)
      if (!tObj) return
      
      const schedule = getTurmaSchedule(tObj)
      let totalContabilizadoTurmaVal = 0
      let faltasContabilizadasTurma = 0
      
      regs.forEach((r: any) => {
        let tempos: Record<string, PresStatus> = {}
        const rawTempos = r.tempos || r.dados?.tempos
        if (rawTempos && typeof rawTempos === 'object' && Object.keys(rawTempos).length > 0) {
          tempos = { ...rawTempos }
        } else {
          const overallStatus: PresStatus = r.justificativa === 'Justificada' ? 'J' : (r.presente ? 'P' : 'F')
          schedule.tempos.forEach(t => {
            tempos[t.id] = overallStatus
          })
        }
        
        const calc = calcularFrequenciaDia(tempos, schedule.segmento)
        totalContabilizadoTurmaVal += calc.totalTemposContabilizados
        faltasContabilizadasTurma += calc.faltasContabilizadas
      })
      
      if (totalContabilizadoTurmaVal > 0) {
        const presencasTurma = totalContabilizadoTurmaVal - faltasContabilizadasTurma
        somaPresenca += (presencasTurma / totalContabilizadoTurmaVal)
        totalAulas++
      }
    })
    
    const mediaPresenca = totalAulas > 0 ? Math.round((somaPresenca / totalAulas) * 100) : 100

    const alunosEmRisco = alunos.filter(a => {
      const tObj = turmasDoAno.find(t => isAlunoCursandoTurma(a, t, t.ano, turmas))
      if (!tObj) return false
      const regs = freqs.filter(f => String(f.turma_id) === String(tObj.id) && normalizeAlunoIdKey(f.aluno_id || f.alunoId) === normalizeAlunoIdKey(a.id))
      if (!regs.length) return false
      
      const schedule = getTurmaSchedule(tObj)
      let totalContabilizadoT = 0
      let faltasContabilizadasT = 0
      
      regs.forEach((r: any) => {
        let tempos: Record<string, PresStatus> = {}
        const rawTempos = r.tempos || r.dados?.tempos
        if (rawTempos && typeof rawTempos === 'object' && Object.keys(rawTempos).length > 0) {
          tempos = { ...rawTempos }
        } else {
          const overallStatus: PresStatus = r.justificativa === 'Justificada' ? 'J' : (r.presente ? 'P' : 'F')
          schedule.tempos.forEach(t => {
            tempos[t.id] = overallStatus
          })
        }
        
        const calc = calcularFrequenciaDia(tempos, schedule.segmento)
        totalContabilizadoT += calc.totalTemposContabilizados
        faltasContabilizadasT += calc.faltasContabilizadas
      })
      
      const presT = totalContabilizadoT - faltasContabilizadasT
      return totalContabilizadoT > 0 ? (Math.round((presT / totalContabilizadoT) * 100) < freqMinima) : false
    }).length

    return { totalTurmas, turmasComChamadaHoje, mediaPresenca, alunosEmRisco }
  }, [turmas, filtroAno, doesFreqMatchAno, combinedFreqs, portariaEventsList, horariosEntrada, alunos, dataSel, isSameDay])

  // ── VISTA 0: Seleção do Ano Letivo ─────────────────────────────────────────
  if (anoLetivoSel === null) {
    const waitingInitialYears =
      loadingTurmas &&
      loadingAllFreqs &&
      (!Array.isArray(cfgCalendarioLetivo) || cfgCalendarioLetivo.length === 0) &&
      anosSistemaDisponiveis.length <= 1

    return (
      <div className="freq-page-wrap" style={{ padding: '24px 28px 48px', background: 'linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%)', minHeight: '100vh', fontFamily: 'Inter, sans-serif' }}>
        <style>{`
          .freq-ano-card {
            position: relative;
            background: #ffffff;
            border: 1.5px solid #e2e8f0;
            border-radius: 20px;
            padding: 26px 34px;
            cursor: pointer;
            transition: transform 160ms ease-out, border-color 160ms ease-out, box-shadow 160ms ease-out;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 8px;
            min-width: 210px;
            box-shadow: 0 4px 14px -4px rgba(15, 23, 42, 0.06);
          }
          .freq-ano-card[data-vigente="true"] {
            border-color: #2563eb;
            border-width: 2px;
          }
          .freq-ano-card:hover {
            transform: translateY(-4px);
            border-color: #2563eb;
            box-shadow: 0 16px 28px -8px rgba(37, 99, 235, 0.2);
          }
          .freq-ano-card:active {
            transform: translateY(-1px) scale(0.98);
          }
          .freq-ano-card:focus-visible,
          .freq-ano-secondary-btn:focus-visible {
            outline: 3px solid #2563eb;
            outline-offset: 3px;
          }
          .freq-ano-secondary-btn {
            transition: background-color 150ms ease-out, border-color 150ms ease-out, transform 150ms ease-out;
          }
          .freq-ano-secondary-btn:hover {
            background: #f8fafc !important;
            border-color: #94a3b8 !important;
          }
          .freq-ano-secondary-btn:active {
            transform: scale(0.98);
          }
          @media (prefers-reduced-motion: reduce) {
            .freq-ano-card,
            .freq-ano-secondary-btn {
              transition: none;
            }
            .freq-ano-card:hover,
            .freq-ano-card:active,
            .freq-ano-secondary-btn:active {
              transform: none;
            }
          }
        `}</style>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '72vh',
            textAlign: 'center',
          }}
        >
          <div
            aria-hidden="true"
            style={{
              width: 82,
              height: 82,
              borderRadius: 24,
              background: 'linear-gradient(135deg, #0f172a 0%, #1e40af 100%)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 22,
              boxShadow: '0 14px 34px rgba(30, 64, 175, 0.28)',
            }}
          >
            <ClipboardList size={40} />
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 12px',
              borderRadius: 999,
              background: 'rgba(37, 99, 235, 0.08)',
              border: '1px solid rgba(37, 99, 235, 0.16)',
              marginBottom: 12,
            }}
          >
            <Sparkles size={13} style={{ color: '#2563eb' }} aria-hidden="true" />
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: '#2563eb',
                textTransform: 'uppercase',
                letterSpacing: '0.8px',
              }}
            >
              Dashboard de Gestão
            </span>
          </div>

          <h1
            style={{
              fontSize: 32,
              fontWeight: 900,
              margin: '0 0 8px 0',
              fontFamily: 'Outfit, sans-serif',
              color: '#0f172a',
              letterSpacing: '-0.6px',
            }}
          >
            Frequência Escolar
          </h1>
          <p
            style={{
              color: '#64748b',
              margin: '0 0 34px 0',
              fontSize: 15.5,
              maxWidth: 560,
              lineHeight: 1.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <span>Selecione o ano letivo para entrar com as turmas, chamadas e indicadores já filtrados.</span>
            {(fetchingAllFreqs || fetchingAlunos || loadingTurmas) && (
              <span style={{ fontSize: 13, color: '#2563eb', fontWeight: 700 }}>• Atualizando...</span>
            )}
          </p>

          <div
            style={{
              display: 'flex',
              gap: 18,
              flexWrap: 'wrap',
              justifyContent: 'center',
              maxWidth: 900,
              marginBottom: 28,
            }}
          >
            {waitingInitialYears ? (
              <CardSkeleton count={3} />
            ) : (
              anosSistemaDisponiveis.map(ano => {
                const stats = resumoPorAno[ano] || { turmasCount: 0, registrosCount: 0 }
                const isVigente = String(ano) === String(calendarAnoVigente)
                return (
                  <button
                    key={ano}
                    type="button"
                    className="freq-ano-card"
                    data-vigente={isVigente ? 'true' : 'false'}
                    onClick={() => handleSelectAnoLetivo(ano)}
                  >
                    {isVigente && (
                      <span
                        style={{
                          position: 'absolute',
                          top: -11,
                          background: '#2563eb',
                          color: '#ffffff',
                          fontSize: 10,
                          fontWeight: 800,
                          padding: '3px 11px',
                          borderRadius: 999,
                          letterSpacing: '0.05em',
                          textTransform: 'uppercase',
                        }}
                      >
                        Vigente
                      </span>
                    )}
                    <div
                      style={{
                        fontSize: 38,
                        fontWeight: 900,
                        color: '#1e40af',
                        fontFamily: 'Outfit, sans-serif',
                        lineHeight: 1.1,
                      }}
                    >
                      {ano}
                    </div>
                    <div style={{ fontSize: 13, color: '#64748b', fontWeight: 600 }}>
                      {stats.turmasCount} {stats.turmasCount === 1 ? 'turma' : 'turmas'}
                    </div>
                    <span
                      style={{
                        marginTop: 4,
                        fontSize: 12,
                        fontWeight: 700,
                        padding: '3px 10px',
                        borderRadius: 999,
                        background: stats.registrosCount > 0 ? '#eff6ff' : '#f1f5f9',
                        color: stats.registrosCount > 0 ? '#1d4ed8' : '#64748b',
                      }}
                    >
                      {stats.registrosCount} {stats.registrosCount === 1 ? 'registro' : 'registros'}
                    </span>
                  </button>
                )
              })
            )}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className="freq-ano-secondary-btn"
              onClick={() => handleSelectAnoLetivo('todos')}
              style={{
                padding: '10px 18px',
                borderRadius: 12,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              <Calendar size={15} color="#2563eb" aria-hidden="true" />
              Ver Todos os Anos ({turmas.length} turmas)
            </button>
            <button
              type="button"
              className="freq-ano-secondary-btn"
              onClick={() => setShowRegrasModal(true)}
              style={{
                padding: '10px 18px',
                borderRadius: 12,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              <Info size={15} color="#475569" aria-hidden="true" />
              Regras de Cálculo
            </button>
          </div>
        </div>
        {renderRegrasModal(showRegrasModal, () => setShowRegrasModal(false))}
      </div>
    )
  }

  // ── HOME (VISÃO DE DIRETOR) ───────────────────────────────────────────────
  if (!turmaSel) {
    const turmasFiltradas = turmas.filter(t => {
      const matchesAno = filtroAno === 'todos' || t.ano.toString() === filtroAno
      const matchesSegmento = !filtroSegmento || (t as any).dados?.segmento === filtroSegmento
      const matchesTurno = !filtroTurno || t.turno === filtroTurno || (filtroTurno === 'Integral/Intermediário' && (t.turno === 'Integral' || String(t.turno || '').toLowerCase().includes('integral') || String(t.turno || '').toLowerCase().includes('intermediario')))
      
      let matchesBusca = true
      if (filtroBusca.trim()) {
        const term = normalizeSearchText(filtroBusca)
        const matchesTurmaNome = normalizeSearchText(t.nome).includes(term) || (t.codigo && normalizeSearchText(t.codigo).includes(term)) || (t.serie && normalizeSearchText(t.serie).includes(term))
        const matchesAluno = (alunos || []).some((a: any) =>
          isAlunoCursandoTurma(a, t, undefined, turmas) && (
            normalizeSearchText(a.nome).includes(term) ||
            normalizeSearchText(a.id).includes(term) ||
            (a.matricula && normalizeSearchText(a.matricula).includes(term)) ||
            (a.codigo && normalizeSearchText(a.codigo).includes(term))
          )
        )
        matchesBusca = matchesTurmaNome || matchesAluno
      }

      return matchesAno && matchesSegmento && matchesTurno && matchesBusca
    })

    return (
      <div className="freq-page-wrap" style={{ padding: '20px 24px', background: '#f8fafc', minHeight: '100vh', fontFamily: 'Inter, sans-serif' }}>
        <style dangerouslySetInnerHTML={{ __html: `
          @media (max-width: 900px) {
            .freq-page-wrap {
              padding: 14px 12px !important;
            }
            .freq-header-container {
              flex-direction: column !important;
              align-items: stretch !important;
              gap: 16px !important;
              margin-bottom: 20px !important;
            }
            .freq-header-actions {
              display: grid !important;
              grid-template-columns: repeat(2, 1fr) !important;
              gap: 8px !important;
              width: 100% !important;
            }
            .freq-header-actions button {
              width: 100% !important;
              justify-content: center !important;
              padding: 0 10px !important;
              font-size: 12px !important;
              height: 40px !important;
              white-space: nowrap !important;
              text-overflow: ellipsis !important;
              overflow: hidden !important;
            }
            .freq-metrics-grid {
              grid-template-columns: repeat(2, 1fr) !important;
              gap: 10px !important;
              margin-bottom: 20px !important;
            }
            .freq-metric-card {
              padding: 12px 14px !important;
              border-radius: 14px !important;
            }
            .freq-metric-card h3 {
              font-size: 20px !important;
            }
            .freq-filter-bar {
              padding: 14px !important;
              flex-direction: column !important;
              align-items: stretch !important;
              gap: 12px !important;
              margin-bottom: 16px !important;
            }
            .freq-filter-inputs {
              display: grid !important;
              grid-template-columns: repeat(2, 1fr) !important;
              width: 100% !important;
              gap: 8px !important;
              flex-wrap: wrap !important;
            }
            .freq-search-wrapper {
              grid-column: 1 / -1 !important;
              max-width: 100% !important;
              width: 100% !important;
            }
            .freq-filter-item {
              width: 100% !important;
            }
            .freq-filter-item select, .freq-filter-item input {
              width: 100% !important;
              font-size: 13px !important;
            }
            .freq-filter-counter {
              width: 100% !important;
              justify-content: flex-end !important;
            }
            .freq-table-box {
              padding: 14px !important;
              border-radius: 14px !important;
            }
            .freq-table-scroll {
              overflow-x: auto !important;
              -webkit-overflow-scrolling: touch !important;
            }
            .freq-detail-header {
              flex-direction: column !important;
              align-items: stretch !important;
              gap: 16px !important;
              margin-bottom: 20px !important;
            }
            .freq-detail-actions-group {
              flex-direction: row !important;
              justify-content: space-between !important;
              align-items: center !important;
              width: 100% !important;
              gap: 12px !important;
            }
            .freq-detail-save-btn {
              flex: 1 !important;
              justify-content: center !important;
            }
            .freq-detail-toolbar {
              padding: 14px !important;
              flex-direction: column !important;
              align-items: stretch !important;
              gap: 12px !important;
            }
            .freq-detail-inputs {
              flex-direction: column !important;
              width: 100% !important;
              gap: 10px !important;
            }
            .freq-detail-inputs > div {
              width: 100% !important;
            }
            .freq-detail-legend {
              flex-wrap: wrap !important;
              gap: 6px 12px !important;
              padding: 8px 12px !important;
            }
          }
          @media (max-width: 480px) {
            .freq-header-actions {
              grid-template-columns: repeat(2, 1fr) !important;
            }
            .freq-filter-inputs {
              grid-template-columns: 1fr 1fr !important;
            }
            .freq-detail-actions-group {
              flex-direction: column !important;
              align-items: stretch !important;
            }
          }
        `}} />

        {/* Header Ultra Moderno */}
        <div className="freq-header-container" style={{ marginBottom: '32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
            <button
              type="button"
              onClick={() => setAnoLetivoSel(null)}
              aria-label="Voltar para seleção de ano letivo"
              title="Trocar ano letivo"
              style={{
                marginTop: '4px',
                width: '40px',
                height: '40px',
                borderRadius: '12px',
                border: '1px solid #e2e8f0',
                background: '#ffffff',
                color: '#475569',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
                boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)',
              }}
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                <Sparkles size={20} style={{ color: '#2563eb' }} />
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#2563eb', textTransform: 'uppercase', letterSpacing: '1px' }}>Dashboard de Gestão</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <h1 style={{ fontFamily: 'Outfit,sans-serif', fontWeight: 900, fontSize: 32, color: '#0f172a', margin: 0, letterSpacing: '-0.5px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  Frequência Escolar
                  {(fetchingAllFreqs || fetchingAlunos) && (
                    <span style={{ fontSize: '14px', color: '#3b82f6', fontWeight: 600 }}>• Atualizando...</span>
                  )}
                </h1>
                <button
                  type="button"
                  onClick={() => setAnoLetivoSel(null)}
                  title="Clique para trocar o ano letivo"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '4px 12px',
                    borderRadius: '10px',
                    background: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    fontSize: '13px',
                    fontWeight: 800,
                    color: '#1d4ed8',
                    cursor: 'pointer',
                  }}
                >
                  <Calendar size={14} />
                  {filtroAno === 'todos' ? 'Todos os Anos Letivos' : `Ano Letivo ${filtroAno}`}
                </button>
              </div>
              <p style={{ fontSize: 14, color: '#64748b', margin: '4px 0 0 0' }}>Monitore a assiduidade e identifique riscos de evasão em tempo real.</p>
            </div>
          </div>
          
          <div className="freq-header-actions" style={{ display: 'flex', gap: '12px' }}>
            <button
              onClick={() => {
                if (!relatorioAno) {
                  const targetAno = calendarAnoVigente ||
                    (filtroAno && filtroAno !== 'todos' ? filtroAno : '') ||
                    (anosDisponiveis && anosDisponiveis[0]) ||
                    new Date().getFullYear().toString()
                  setRelatorioAno(targetAno)
                }
                setRelatorioConsultado(false)
                setRelatorioCarregando(false)
                setTurmasMenuOpen(false)
                setBuscaTurmaMenu('')
                setShowRelatorioModal(true)
              }}
              style={{
                height: '42px',
                padding: '0 18px',
                background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                color: '#fff',
                border: 'none',
                borderRadius: '10px',
                fontSize: '14px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)',
                transition: 'all 0.2s'
              }}
              onMouseEnter={e => {
                e.currentTarget.style.transform = 'translateY(-1px)'
                e.currentTarget.style.boxShadow = '0 6px 16px rgba(37, 99, 235, 0.35)'
              }}
              onMouseLeave={e => {
                e.currentTarget.style.transform = 'none'
                e.currentTarget.style.boxShadow = '0 4px 12px rgba(37, 99, 235, 0.25)'
              }}
            >
              <FileText size={18} />
              <span>Relatórios</span>
            </button>
            <button
              onClick={() => setShowAcessosModal(true)}
              style={{
                height: '42px',
                padding: '0 16px',
                background: 'rgba(6, 182, 212, 0.08)',
                color: '#0891b2',
                border: '1px dashed #06b6d4',
                borderRadius: '10px',
                fontSize: '14px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                transition: 'all 0.2s'
              }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(6, 182, 212, 0.15)'}
              onMouseLeave={e => e.currentTarget.style.background = 'rgba(6, 182, 212, 0.08)'}
            >
              <RefreshCw size={16} />
              <span>Sincronizar Frequência</span>
            </button>
            <button
              onClick={() => setShowRegrasModal(true)}
              style={{
                height: '42px',
                padding: '0 16px',
                background: 'rgba(37, 99, 235, 0.08)',
                color: '#2563eb',
                border: '1px dashed #2563eb',
                borderRadius: '10px',
                fontSize: '14px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                transition: 'all 0.2s'
              }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(37, 99, 235, 0.15)'}
              onMouseLeave={e => e.currentTarget.style.background = 'rgba(37, 99, 235, 0.08)'}
            >
              <Info size={16} />
              <span>Regras de Cálculo</span>
            </button>

            <button 
              onClick={() => {
                setRegistroManualAno(filtroAno && filtroAno !== 'todos' ? filtroAno : '')
                setRegistroManualData(dataSel)
                setRegistroManualTurno(filtroTurno || '')
                setBuscaRegistroManual(filtroBusca.trim())
                setMostrarJaFaltososManual(false)
                setAbsencesManual({})
                if (refetchFreqDia) refetchFreqDia()
                if (refetchPortariaDia) refetchPortariaDia()
                if (refetchAllFreqs) refetchAllFreqs()
                setShowRegistroManualModal(true)
              }}
              style={{ height: '42px', padding: '0 20px', background: '#f59e0b', color: '#fff', border: 'none', borderRadius: '10px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 6px -1px rgba(245, 158, 11, 0.2)' }}
            >
              <Users size={16} />
              <span>Registrar Não Identificados</span>
            </button>
          </div>
        </div>

        {/* Cards de Métricas Premium */}
        <div className="freq-metrics-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px', marginBottom: '28px' }}>
          {/* Card 1 */}
          <div className="freq-metric-card" style={{ 
            background: 'linear-gradient(135deg, #fff, rgba(37, 99, 235, 0.02))', 
            padding: '16px 20px', 
            borderRadius: '20px', 
            border: '1px solid #e2e8f0', 
            boxShadow: '0 4px 20px -2px rgba(0,0,0,0.02)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            position: 'relative',
            overflow: 'hidden',
            transition: 'transform 0.2s, box-shadow 0.2s',
            cursor: 'pointer'
          }}
            onMouseEnter={e => {
              e.currentTarget.style.transform = 'translateY(-2px)'
              e.currentTarget.style.boxShadow = '0 10px 25px -5px rgba(37, 99, 235, 0.06)'
            }}
            onMouseLeave={e => {
              e.currentTarget.style.transform = 'none'
              e.currentTarget.style.boxShadow = '0 4px 20px -2px rgba(0,0,0,0.02)'
            }}
          >
            <div>
              <p style={{ fontSize: '11px', color: '#64748b', margin: 0, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total de Turmas</p>
              <h3 style={{ fontSize: '24px', fontWeight: 900, color: '#0f172a', margin: '4px 0 0 0', fontFamily: 'Outfit,sans-serif', letterSpacing: '-0.02em', lineHeight: 1 }}>{statsGlobal.totalTurmas}</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px', flexShrink: 0 }}>
              <div style={{ background: 'rgba(37, 99, 235, 0.08)', color: '#2563eb', width: '38px', height: '38px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <School size={20} />
              </div>
              <span style={{ fontSize: '9px', fontWeight: 800, color: '#10b981', background: 'rgba(16, 185, 129, 0.08)', padding: '2px 6px', borderRadius: '100px', textTransform: 'uppercase' }}>Ativo</span>
            </div>
          </div>

          {/* Card 2 */}
          <div className="freq-metric-card" style={{ 
            background: 'linear-gradient(135deg, #fff, rgba(16, 185, 129, 0.02))', 
            padding: '16px 20px', 
            borderRadius: '20px', 
            border: '1px solid #e2e8f0', 
            boxShadow: '0 4px 20px -2px rgba(0,0,0,0.02)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            position: 'relative',
            overflow: 'hidden',
            transition: 'transform 0.2s, box-shadow 0.2s',
            cursor: 'pointer'
          }}
            onMouseEnter={e => {
              e.currentTarget.style.transform = 'translateY(-2px)'
              e.currentTarget.style.boxShadow = '0 10px 25px -5px rgba(16, 185, 129, 0.06)'
            }}
            onMouseLeave={e => {
              e.currentTarget.style.transform = 'none'
              e.currentTarget.style.boxShadow = '0 4px 20px -2px rgba(0,0,0,0.02)'
            }}
          >
            <div>
              <p style={{ fontSize: '11px', color: '#64748b', margin: 0, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Presença Média</p>
              <h3 style={{ fontSize: '24px', fontWeight: 900, color: '#10b981', margin: '4px 0 0 0', fontFamily: 'Outfit,sans-serif', letterSpacing: '-0.02em', lineHeight: 1 }}>{statsGlobal.mediaPresenca}%</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px', flexShrink: 0 }}>
              <div style={{ background: 'rgba(16, 185, 129, 0.08)', color: '#10b981', width: '38px', height: '38px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <TrendingUp size={20} />
              </div>
              <span style={{ fontSize: '9px', fontWeight: 800, color: '#10b981', background: 'rgba(16, 185, 129, 0.08)', padding: '2px 6px', borderRadius: '100px', textTransform: 'uppercase' }}>Excelente</span>
            </div>
          </div>

          {/* Card 3 */}
          <div className="freq-metric-card" style={{ 
            background: 'linear-gradient(135deg, #fff, rgba(245, 158, 11, 0.02))', 
            padding: '16px 20px', 
            borderRadius: '20px', 
            border: '1px solid #e2e8f0', 
            boxShadow: '0 4px 20px -2px rgba(0,0,0,0.02)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            position: 'relative',
            overflow: 'hidden',
            transition: 'transform 0.2s, box-shadow 0.2s',
            cursor: 'pointer'
          }}
            onMouseEnter={e => {
              e.currentTarget.style.transform = 'translateY(-2px)'
              e.currentTarget.style.boxShadow = '0 10px 25px -5px rgba(245, 158, 11, 0.06)'
            }}
            onMouseLeave={e => {
              e.currentTarget.style.transform = 'none'
              e.currentTarget.style.boxShadow = '0 4px 20px -2px rgba(0,0,0,0.02)'
            }}
          >
            <div>
              <p style={{ fontSize: '11px', color: '#64748b', margin: 0, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Chamadas Feitas</p>
              <h3 style={{ fontSize: '24px', fontWeight: 900, color: '#f59e0b', margin: '4px 0 0 0', fontFamily: 'Outfit,sans-serif', letterSpacing: '-0.02em', lineHeight: 1 }}>
                {statsGlobal.turmasComChamadaHoje}
                <span style={{ fontSize: '14px', color: '#94a3b8', fontWeight: 700 }}>/{statsGlobal.totalTurmas}</span>
              </h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px', flexShrink: 0 }}>
              <div style={{ background: 'rgba(245, 158, 11, 0.08)', color: '#f59e0b', width: '38px', height: '38px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Calendar size={20} />
              </div>
              <span style={{ fontSize: '9px', fontWeight: 800, color: '#f59e0b', background: 'rgba(245, 158, 11, 0.08)', padding: '2px 6px', borderRadius: '100px', textTransform: 'uppercase' }}>Hoje</span>
            </div>
          </div>

          {/* Card 4 */}
          <div className="freq-metric-card" style={{ 
            background: 'linear-gradient(135deg, #fff, rgba(239, 68, 68, 0.02))', 
            padding: '16px 20px', 
            borderRadius: '20px', 
            border: '1px solid #e2e8f0', 
            boxShadow: '0 4px 20px -2px rgba(0,0,0,0.02)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            position: 'relative',
            overflow: 'hidden',
            transition: 'transform 0.2s, box-shadow 0.2s',
            cursor: 'pointer'
          }}
            onMouseEnter={e => {
              e.currentTarget.style.transform = 'translateY(-2px)'
              e.currentTarget.style.boxShadow = '0 10px 25px -5px rgba(239, 68, 68, 0.06)'
            }}
            onMouseLeave={e => {
              e.currentTarget.style.transform = 'none'
              e.currentTarget.style.boxShadow = '0 4px 20px -2px rgba(0,0,0,0.02)'
            }}
          >
            <div>
              <p style={{ fontSize: '11px', color: '#64748b', margin: 0, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Alunos Críticos</p>
              <h3 style={{ fontSize: '24px', fontWeight: 900, color: '#ef4444', margin: '4px 0 0 0', fontFamily: 'Outfit,sans-serif', letterSpacing: '-0.02em', lineHeight: 1 }}>{statsGlobal.alunosEmRisco}</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px', flexShrink: 0 }}>
              <div style={{ background: 'rgba(239, 68, 68, 0.08)', color: '#ef4444', width: '38px', height: '38px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <AlertTriangle size={20} />
              </div>
              <span style={{ fontSize: '9px', fontWeight: 800, color: '#ef4444', background: 'rgba(239, 68, 68, 0.08)', padding: '2px 6px', borderRadius: '100px', textTransform: 'uppercase' }}>Atenção</span>
            </div>
          </div>
        </div>

        {/* Barra de Ações e Filtros */}
        <div className="freq-filter-bar" style={{ background: '#fff', padding: '20px', borderRadius: '16px', border: '1px solid #e2e8f0', marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          <div className="freq-filter-inputs" style={{ display: 'flex', gap: '12px', flex: 1, flexWrap: 'wrap' }}>
            <div className="freq-search-wrapper" style={{ position: 'relative', flex: 1, maxWidth: '400px', minWidth: '200px' }}>
              <Search size={18} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
              <input 
                className="form-input" 
                style={{ paddingLeft: '42px', height: '44px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', width: '100%' }} 
                placeholder="Pesquisar por turma ou aluno..." 
                value={filtroBusca} 
                onChange={e => setFiltroBusca(e.target.value)} 
              />
            </div>
            
            <div className="freq-filter-item" style={{ width: '160px' }}>
              <select
                className="form-input"
                style={{ height: '44px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', width: '100%' }}
                value={filtroAno}
                onChange={e => {
                  handleSelectAnoLetivo(e.target.value)
                }}
              >
                <option value="todos">Anos Letivos</option>
                {anosDisponiveis.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>

             <div className="freq-filter-item" style={{ width: '200px' }}>
               <select className="form-input" style={{ height: '44px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', width: '100%' }} value={filtroSegmento} onChange={e => setFiltroSegmento(e.target.value)}>
                 <option value="">Todos Segmentos</option>
                 {cfgNiveisEnsino?.map((n: any) => (
                   <option key={n.id} value={n.nome}>{n.nome}</option>
                 ))}
               </select>
             </div>

             <div className="freq-filter-item" style={{ width: '190px' }}>
               <select className="form-input" style={{ height: '44px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', width: '100%' }} value={filtroTurno} onChange={e => setFiltroTurno(e.target.value)}>
                 <option value="">Todos os Turnos</option>
                 <option value="Matutino">Matutino</option>
                 <option value="Vespertino">Vespertino</option>
                 <option value="Integral/Intermediário">Integral/Intermediário</option>
               </select>
             </div>

             <div className="freq-filter-item" style={{ width: '160px' }}>
               <input 
                 type="date"
                 className="form-input" 
                 style={{ height: '44px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', fontWeight: 600, fontSize: '13px', width: '100%' }} 
                 value={dataSel} 
                 onChange={e => setDataSel(e.target.value)} 
               />
             </div>
           </div>

          <div className="freq-filter-counter" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '13px', color: '#64748b', fontWeight: 500 }}>Filtrando: </span>
            <span style={{ fontSize: '13px', color: '#0f172a', fontWeight: 700 }}>{turmasFiltradas.length} turmas</span>
          </div>
        </div>

        {/* Grid de Turmas Ultra Moderno */}
        <div className="freq-table-box" style={{ background: '#fff', padding: '24px', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.02), 0 4px 6px -2px rgba(0,0,0,0.03)', overflow: 'hidden' }}>
          <div className="freq-table-scroll" style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0 8px' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '12px 16px', fontSize: '12px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Turma</th>
                  <th style={{ textAlign: 'left', padding: '12px', fontSize: '12px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Segmento</th>
                  <th style={{ textAlign: 'center', padding: '12px', fontSize: '12px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Alunos</th>
                  <th style={{ textAlign: 'center', padding: '12px', fontSize: '12px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Frequência</th>
                  <th style={{ textAlign: 'center', padding: '12px', fontSize: '12px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Status na Data</th>
                  <th style={{ textAlign: 'center', padding: '12px', fontSize: '12px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Ação</th>
                </tr>
              </thead>
              <tbody>
                {loadingAllFreqs || loadingAlunos ? (
                  <TableSkeleton rows={5} cols={6} />
                ) : (
                   turmasFiltradas.map(turma => {
                    const turmaAnoStr = String(turma.ano || '').trim()
                    const alunosDaEstaTurma = alunos.filter((a: any) => isAlunoCursandoTurma(a, turma, turma.ano, turmas))
                    const totalAlunosTurma = alunosDaEstaTurma.length
                    const alunosIdsDaTurma = new Set(alunosDaEstaTurma.map((a: any) => normalizeAlunoIdKey(a.id)))

                    const searchTerm = normalizeSearchText(filtroBusca)
                    const alunosMatchBusca = searchTerm ? alunosDaEstaTurma.filter((a: any) => 
                      normalizeSearchText(a.nome).includes(searchTerm) ||
                      normalizeSearchText(a.id).includes(searchTerm) ||
                      (a.matricula && normalizeSearchText(a.matricula).includes(searchTerm)) ||
                      (a.codigo && normalizeSearchText(a.codigo).includes(searchTerm))
                    ) : []

                    const freqs = (combinedFreqs || []).filter(f => !isRegistroApenasSaida(f))
                    const regs = freqs.filter(f =>
                      (!turmaAnoStr || doesFreqMatchAno(f, turmaAnoStr)) &&
                      (String(f.turma_id) === String(turma.id) || alunosIdsDaTurma.has(normalizeAlunoIdKey(f.aluno_id || f.alunoId)))
                    )

                    const temHojeDirect = regs.some(f => isSameDay(f.data, dataSel))
                    const dataSelMatchesTurmaAno = !turmaAnoStr || String(dataSel || '').slice(0, 4) === turmaAnoStr
                    const temHojeCatraca = dataSelMatchesTurmaAno && (portariaEventsList || []).some((ev: any) => 
                      ev.status === 'sucesso' && 
                      String(ev.sentido || ev.tipo || '').toLowerCase() !== 'saida' &&
                      (alunosIdsDaTurma.has(normalizeAlunoIdKey(ev.aluno_id)) || alunosIdsDaTurma.has(normalizeAlunoIdKey(ev.user_id_equipamento))) && 
                      isSameDay(ev.data_hora || ev.created_at || ev.data, dataSel)
                    )
                    const temHojeManual = dataSelMatchesTurmaAno && alunosDaEstaTurma.some((a: any) => !!horariosEntrada[a.id]?.[dataSel])

                    const temHoje = temHojeDirect || temHojeCatraca || temHojeManual
                    
                    const schedule = getTurmaSchedule(turma)
                    let totalContabilizadoTurma = 0
                    let faltasContabilizadasTurma = 0
                    
                    regs.forEach((r: any) => {
                      let tempos: Record<string, any> = {}
                      const rawTempos = r.tempos || r.dados?.tempos
                      if (rawTempos && typeof rawTempos === 'object' && Object.keys(rawTempos).length > 0) {
                        tempos = { ...rawTempos }
                      } else {
                        const overallStatus = r.justificativa === 'Justificada' ? 'J' : (r.presente ? 'P' : 'F')
                        schedule.tempos.forEach((t: any) => {
                          tempos[t.id] = overallStatus
                        })
                      }
                      
                      const calc = calcularFrequenciaDia(tempos, schedule.segmento)
                      totalContabilizadoTurma += calc.totalTemposContabilizados
                      faltasContabilizadasTurma += calc.faltasContabilizadas
                    })
                    
                    const presencasTurma = totalContabilizadoTurma - faltasContabilizadasTurma
                    const pctPresenca = totalContabilizadoTurma > 0 ? Math.round((presencasTurma / totalContabilizadoTurma) * 100) : 100
                    const isLow = pctPresenca < freqMinima

                  return (
                    <tr key={turma.id} style={{ background: '#fff', transition: 'all 0.2s' }} onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'} onMouseLeave={e => e.currentTarget.style.background = '#fff'}>
                      <td style={{ padding: '16px', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9', borderLeft: '1px solid #f1f5f9', borderTopLeftRadius: '10px', borderBottomLeftRadius: '10px' }}>
                        <div>
                          <p style={{ fontSize: '14px', fontWeight: 600, color: '#0f172a', margin: 0 }}>{turma.nome}</p>
                          <p style={{ fontSize: '12px', color: '#64748b', margin: 0 }}>{turma.serie} • {turma.turno}</p>
                          {alunosMatchBusca.length > 0 && (
                            <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '11px', background: '#dbeafe', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '3px 9px', borderRadius: '8px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                {renderStudentAvatar(alunosMatchBusca[0], { size: 24, borderRadius: '50%', fontSize: 9, border: '1.5px solid #93c5fd', turmaLabel: turma.nome })}
                                {alunosMatchBusca.length === 1
                                  ? `Aluno: ${alunosMatchBusca[0].nome}`
                                  : `Alunos (${alunosMatchBusca.length}): ${alunosMatchBusca.map((a: any) => a.nome).slice(0, 2).join(', ')}${alunosMatchBusca.length > 2 ? '...' : ''}`}
                              </span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '12px', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9' }}>
                        <span style={{ fontSize: '13px', color: '#0f172a' }}>{(turma as any).dados?.segmento || '--'}</span>
                      </td>
                      <td style={{ padding: '12px', textAlign: 'center', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9' }}>
                        <span style={{ fontSize: '13px', color: '#0f172a', fontWeight: 600 }}>{totalAlunosTurma}</span>
                      </td>
                      <td style={{ padding: '12px', textAlign: 'center', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'center' }}>
                          <span style={{ 
                            fontSize: '13px', 
                            fontWeight: 700, 
                            color: isLow ? '#ef4444' : '#10b981',
                            background: isLow ? '#fee2e2' : '#dcfce7',
                            padding: '4px 8px',
                            borderRadius: '6px'
                          }}>
                            {pctPresenca}%
                          </span>
                          <div style={{ width: '60px', height: '6px', background: '#f1f5f9', borderRadius: '3px', overflow: 'hidden' }}>
                            <div style={{ width: `${pctPresenca}%`, height: '100%', background: isLow ? '#ef4444' : '#10b981', borderRadius: '3px' }} />
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: '12px', textAlign: 'center', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9' }}>
                        {temHoje ? (
                          <span style={{ padding: '4px 10px', background: '#dcfce7', color: '#15803d', borderRadius: '20px', fontSize: '11px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <Check size={12} strokeWidth={3} /> Realizada
                          </span>
                        ) : (
                          <span style={{ padding: '4px 10px', background: '#fef3c7', color: '#b45309', borderRadius: '20px', fontSize: '11px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <AlertCircle size={12} strokeWidth={3} /> Pendente
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '12px', textAlign: 'center', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9', borderRight: '1px solid #f1f5f9', borderTopRightRadius: '10px', borderBottomRightRadius: '10px' }}>
                        <button 
                          onClick={() => setTurmaSel(turma.id)}
                          style={{ background: 'transparent', border: 'none', color: '#2563eb', fontWeight: 700, fontSize: '13px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                          Abrir <ChevronRight size={16} />
                        </button>
                      </td>
                    </tr>
                  )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        {renderRegrasModal(showRegrasModal, () => setShowRegrasModal(false))}
        {renderRelatorioModal()}
        {renderRegistroManualModal()}
        {renderSaidaModal()}
        {renderPhotoPreviewModal()}
        <SyncAcessosModal 
          isOpen={showAcessosModal} 
          onClose={() => setShowAcessosModal(false)}
          initialStartDate={today}
          initialEndDate={today}
          onSuccess={() => {
            if (refetchFreqDia) refetchFreqDia()
            if (refetchPortariaDia) refetchPortariaDia()
            if (refetchPortariaEvents) refetchPortariaEvents()
            if (refetchAllFreqs) refetchAllFreqs()
            if (refetchSaidaCalls) refetchSaidaCalls()
          }}
        />
      </div>
    )
  }

  // ── VISTA INTERNA (LANÇAMENTO DE FALTAS) ──────────────────────────────────
  const schedule = getTurmaSchedule(turmaObj)
  const isInfantil = schedule.segmento === 'Educação Infantil' || ((turmaObj as any)?.dados?.segmento === 'Educação Infantil') || (turmaObj?.nome || '').toLowerCase().includes('infantil') || (turmaObj?.nome || '').toLowerCase().includes('maternal') || (turmaObj?.nome || '').toLowerCase().includes('jardim') || (turmaObj?.nome || '').toLowerCase().includes('pré')
  
  const datasAtivasDaTurma = new Set<string>()
  Object.values(absences).forEach(studentDays => {
    Object.keys(studentDays).forEach(dia => datasAtivasDaTurma.add(dia))
  })

  // Calcular número de faltas individuais no dia selecionado e alunos com pelo menos uma falta
  let totalFaltasDia = 0
  let alunosComFalta = 0
  alunosDaTurma.forEach(a => {
    let studentHasFalta = false
    schedule.tempos.forEach(t => {
      const status = getStatus(a.id, dataSel, t.id)
      if (status === 'F') {
        totalFaltasDia++
        studentHasFalta = true
      }
    })
    if (studentHasFalta) alunosComFalta++
  })

  return (
    <div className="freq-page-wrap" style={{ padding: '20px 24px', background: '#f8fafc', minHeight: '100vh', fontFamily: 'Inter, sans-serif' }}>

      {/* Header Ultra Moderno */}
      <div className="freq-detail-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <button 
            onClick={() => {
              setTurmaSel(null)
              if (refetchFreqDia) refetchFreqDia()
              if (refetchPortariaDia) refetchPortariaDia()
              if (refetchAllFreqs) refetchAllFreqs()
            }} 
            style={{ border: '1px solid #e2e8f0', background: '#fff', width: '44px', height: '44px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#0f172a', boxShadow: '0 1px 2px rgba(0,0,0,0.05)', transition: 'all 0.2s', flexShrink: 0 }}
            onMouseEnter={e => { e.currentTarget.style.background = '#f8fafc'; e.currentTarget.style.borderColor = '#cbd5e1'; }}
            onMouseLeave={e => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.borderColor = '#e2e8f0'; }}
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
              <span style={{ padding: '4px 8px', background: '#e0f2fe', color: '#0369a1', borderRadius: '6px', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase' }}>Gestão de Classe</span>
              <span style={{ padding: '4px 8px', background: '#2563eb', color: '#fff', borderRadius: '6px', fontSize: '11px', fontWeight: 700 }}>Diário de Frequência</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
              <h1 style={{ fontFamily: 'Outfit,sans-serif', fontWeight: 900, fontSize: 32, color: '#0f172a', margin: 0, letterSpacing: '-0.5px' }}>
                {turmaObj?.nome || turmaSel}
              </h1>
              <button
                onClick={() => setShowRegrasModal(true)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'rgba(37, 99, 235, 0.08)',
                  color: '#2563eb',
                  border: '1px dashed #2563eb',
                  borderRadius: '8px',
                  padding: '6px 12px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  alignSelf: 'center'
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(37, 99, 235, 0.15)'}
                onMouseLeave={e => e.currentTarget.style.background = 'rgba(37, 99, 235, 0.08)'}
              >
                <Info size={14} />
                Regras de Cálculo
              </button>
            </div>
            <p style={{ fontSize: 13, color: '#64748b', margin: '4px 0 0 0', fontWeight: 500 }}>
              Segmento: <strong style={{ color: '#2563eb' }}>{schedule.segmento}</strong>{turmaObj?.turno ? ` • Turno: ${turmaObj.turno}` : ''}. Lançamento de Frequência 1-Clique com registro de Entrada & Saída do Aluno.
            </p>
          </div>
        </div>

        <div className="freq-detail-actions-group" style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
          <div style={{ textAlign: 'right' }}>
            <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Faltas no Dia</span>
            <p style={{ fontSize: '24px', fontWeight: 900, color: '#ef4444', margin: 0, fontFamily: 'Outfit,sans-serif' }}>
              {totalFaltasDia} <span style={{ fontSize: '14px', color: '#94a3b8', fontWeight: 700 }}>({alunosComFalta} {alunosComFalta === 1 ? 'aluno' : 'alunos'})</span>
            </p>
          </div>
          
          <div style={{ display: 'flex', gap: '12px' }}>
            <button 
              className="freq-detail-save-btn"
              onClick={handleSave}
              disabled={salvando}
              style={{
                height: '44px',
                padding: '0 24px',
                background: salvo 
                  ? '#16a34a' 
                  : salvando 
                    ? '#93c5fd' 
                    : 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                color: '#fff',
                border: 'none',
                borderRadius: '10px',
                fontWeight: 700,
                fontSize: '14px',
                cursor: salvando ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: salvo ? '0 4px 6px -1px rgba(22, 163, 74, 0.2)' : '0 4px 6px -1px rgba(37, 99, 235, 0.2)',
                transition: 'all 0.2s ease',
                opacity: salvando ? 0.85 : 1
              }}
              onMouseEnter={e => { if (!salvando) e.currentTarget.style.transform = 'translateY(-2px)' }}
              onMouseLeave={e => { if (!salvando) e.currentTarget.style.transform = 'none' }}
            >
              {salvando ? (
                <Loader2 size={18} className="animate-spin" style={{ animation: 'spin 1s linear infinite' }} />
              ) : salvo ? (
                <CheckCircle size={18} />
              ) : (
                <Save size={18} />
              )}
              {salvando ? 'Salvando Registros...' : salvo ? 'Salvo com Sucesso!' : 'Salvar Registros'}
            </button>
          </div>
        </div>
      </div>

      {/* Toolbar Premium */}
      <div className="freq-detail-toolbar" style={{ background: '#fff', padding: '20px', borderRadius: '16px', border: '1px solid #e2e8f0', marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div className="freq-detail-inputs" style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          {/* Calendário */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#f8fafc', padding: '10px 14px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
            <Calendar size={18} style={{ color: '#64748b' }} />
            <input 
              className="form-input" 
              style={{ background: 'transparent', border: 'none', padding: 0, height: 'auto', fontWeight: 700, fontSize: '14px', color: '#0f172a', outline: 'none' }} 
              type="date" 
              value={dataSel} 
              onChange={e => setDataSel(e.target.value)} 
            />
          </div>

          {/* Busca Aluno */}
          <div style={{ position: 'relative', width: '250px' }}>
            <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
            <input 
              className="form-input" 
              style={{ paddingLeft: '40px', height: '42px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', width: '100%' }} 
              placeholder="Buscar aluno..." 
              value={buscaAluno} 
              onChange={e => setBuscaAluno(e.target.value)} 
            />
          </div>
        </div>

        {/* Legenda Premium */}
        <div className="freq-detail-legend" style={{ display: 'flex', gap: '16px', alignItems: 'center', background: '#f8fafc', padding: '10px 16px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Legenda:</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: '12px', height: '12px', background: '#10b981', borderRadius: '3px' }}></span>
            <span style={{ fontSize: '12px', color: '#0f172a', fontWeight: 600 }}>Presença (P)</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: '12px', height: '12px', background: '#ef4444', borderRadius: '3px' }}></span>
            <span style={{ fontSize: '12px', color: '#0f172a', fontWeight: 600 }}>Falta (F)</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: '12px', height: '12px', background: '#f59e0b', borderRadius: '3px' }}></span>
            <span style={{ fontSize: '12px', color: '#0f172a', fontWeight: 600 }}>Justificada (J)</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginLeft: '8px', borderLeft: '1px solid #cbd5e1', paddingLeft: '12px' }}>
            <span style={{ width: '12px', height: '12px', background: 'transparent', border: '1px dashed #cbd5e1', borderRadius: '3px' }}></span>
            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>Sem registro (-)</span>
          </div>
        </div>
      </div>

      {/* Tabela de Grade Ultra Moderna */}
      <div className="freq-table-box" style={{ background: '#fff', padding: '16px', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.02), 0 4px 6px -2px rgba(0,0,0,0.03)', overflow: 'hidden' }}>
        <div className="freq-table-scroll" style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0 6px', tableLayout: 'auto' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '10px 12px', fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Aluno</th>
                <th style={{ textAlign: 'center', padding: '10px 6px', fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', width: '90px' }}>Freq. Total</th>
                <th style={{ textAlign: 'center', padding: '10px 4px', fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', width: '60px' }}>Faltas</th>
                <th style={{ textAlign: 'center', padding: '10px 4px', fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', width: '80px' }}>Justificadas</th>
                <th style={{ textAlign: 'center', padding: '10px 6px', fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', minWidth: '185px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                    <span>Entrada / Presença (1-Clique)</span>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button
                        type="button"
                        onClick={() => {
                          alunosFiltrados.forEach(aluno => {
                            diasPeriodo.forEach(dia => {
                              const newDayTempos: Record<string, PresStatus> = {}
                              schedule.tempos.forEach(t => { newDayTempos[t.id] = 'P' })
                              let newEntrada = horariosEntrada[aluno.id]?.[dia]
                              if (!newEntrada) {
                                const nowT = getCampoGrandeNowTime()
                                newEntrada = nowT
                                setHorariosEntrada(prev => ({
                                  ...prev,
                                  [aluno.id]: { ...(prev[aluno.id] || {}), [dia]: newEntrada! }
                                }))
                              }
                              schedule.tempos.forEach(t => setStatus(aluno.id, dia, t.id, 'P'))
                            })
                          })
                        }}
                        style={{ padding: '3px 6px', fontSize: '9px', fontWeight: 700, background: '#10b981', color: '#fff', border: 'none', borderRadius: '5px', cursor: 'pointer', transition: 'all 0.2s' }}
                        onMouseEnter={e => e.currentTarget.style.background = '#059669'}
                        onMouseLeave={e => e.currentTarget.style.background = '#10b981'}
                      >
                        Presença Geral (Turma)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          alunosFiltrados.forEach(aluno => {
                            diasPeriodo.forEach(dia => {
                              const newDayTempos: Record<string, PresStatus> = {}
                              schedule.tempos.forEach(t => { newDayTempos[t.id] = 'F' })
                              schedule.tempos.forEach(t => setStatus(aluno.id, dia, t.id, 'F'))
                            })
                          })
                        }}
                        style={{ padding: '3px 6px', fontSize: '9px', fontWeight: 700, background: '#ef4444', color: '#fff', border: 'none', borderRadius: '5px', cursor: 'pointer', transition: 'all 0.2s' }}
                        onMouseEnter={e => e.currentTarget.style.background = '#dc2626'}
                        onMouseLeave={e => e.currentTarget.style.background = '#ef4444'}
                      >
                        Falta Geral (Turma)
                      </button>
                    </div>
                  </div>
                </th>
                <th style={{ textAlign: 'center', padding: '10px 6px', fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', minWidth: '165px' }}>
                  Saída do Aluno & Retirada
                </th>
              </tr>
            </thead>
            <tbody>
              {loadingFreqTurma ? (
                <TableSkeleton rows={5} cols={6} />
              ) : alunosFiltrados.map((aluno: any) => {
                const freqGeral = calcFreqGeral(aluno.id)
                const isLow = freqGeral !== null && freqGeral < freqMinima
                
                // Calcular faltas e justificativas a nível de tempos usando os dias ativos
                let totalFaltas = 0
                let totalJustificadas = 0
                datasAtivasDaTurma.forEach(dia => {
                  let tempos: Record<string, PresStatus> = {}
                  schedule.tempos.forEach(t => {
                    tempos[t.id] = getStatus(aluno.id, dia, t.id)
                  })
                  
                  const calc = calcularFrequenciaDia(tempos, schedule.segmento)
                  totalFaltas += calc.faltasContabilizadas
                  totalJustificadas += calc.justificadasContabilizadas
                })

                const freqRecordDia = combinedFreqs?.find(f => normalizeAlunoIdKey(f.aluno_id || f.alunoId) === normalizeAlunoIdKey(aluno.id) && isSameDay(f.data, dataSel))
                const status1 = getStatus(aluno.id, dataSel, '1')
                const isStatusDash = status1 === '-'
                const isSaidaCleared = Boolean(
                  saidasCanceladas[aluno.id]?.[dataSel] ||
                  (!horariosSaida[aluno.id]?.[dataSel] && (freqRecordDia?.dados?.saidaCancelada || freqRecordDia?.saidaCancelada))
                )

                const origemInfoCompleta = getOrigemFrequenciaCompleta(
                  aluno.id,
                  dataSel,
                  freqRecordDia,
                  portariaEventsList,
                  saidaCallsList,
                  horariosEntrada[aluno.id]?.[dataSel],
                  isSaidaCleared ? undefined : horariosSaida[aluno.id]?.[dataSel],
                  isSaidaCleared ? undefined : responsaveisSaida[aluno.id]?.[dataSel],
                  isStatusDash,
                  isSaidaCleared
                )

                return (
                  <tr key={aluno.id} style={{ background: '#fff', transition: 'all 0.2s' }}>
                    {/* Nome e Foto do Aluno */}
                    <td style={{ padding: '12px 14px', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9', borderLeft: '1px solid #f1f5f9', borderTopLeftRadius: '12px', borderBottomLeftRadius: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                        {renderStudentAvatar(aluno, { size: 56, borderRadius: '14px', fontSize: 18, turmaLabel: turmaObj?.nome })}
                        <div>
                          <p style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a', margin: 0, lineHeight: '1.25' }}>{aluno.nome}</p>
                          <p style={{ fontSize: '11.5px', color: '#64748b', margin: '3px 0 4px 0', fontWeight: 500 }}>ID: {aluno.id} • {turmaObj?.nome} ({turmaObj?.turno})</p>
                          <div style={{ marginTop: '2px' }}>
                            <OrigemBadgePair infoCompleta={origemInfoCompleta} compact />
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Freq. Total */}
                    <td style={{ padding: '10px 6px', textAlign: 'center', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9' }}>
                      {freqGeral !== null ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center' }}>
                          <span style={{ 
                            fontSize: '12px', 
                            fontWeight: 700, 
                            color: isLow ? '#ef4444' : '#10b981',
                            background: isLow ? '#fee2e2' : '#dcfce7',
                            padding: '2px 5px',
                            borderRadius: '4px'
                          }}>
                            {freqGeral}%
                          </span>
                          <div style={{ width: '40px', height: '5px', background: '#f1f5f9', borderRadius: '3px', overflow: 'hidden' }}>
                            <div style={{ width: `${freqGeral}%`, height: '100%', background: isLow ? '#ef4444' : '#10b981', borderRadius: '3px' }} />
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: '11px' }}>--</span>
                      )}
                    </td>

                    {/* Faltas */}
                    <td style={{ padding: '10px 4px', textAlign: 'center', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ fontSize: '12px', color: totalFaltas > 5 ? '#ef4444' : '#0f172a', fontWeight: 600 }}>{totalFaltas}</span>
                    </td>

                    {/* Justificadas */}
                    <td style={{ padding: '10px 4px', textAlign: 'center', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>{totalJustificadas}</span>
                    </td>

                    {/* Entrada / Frequência (Botão Único 1-Clique) */}
                    <td style={{ padding: '10px 6px', textAlign: 'center', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9' }}>
                      {diasPeriodo.map(dia => {
                        const status1 = getStatus(aluno.id, dia, '1')
                        const rawEntrada = horariosEntrada[aluno.id]?.[dia]
                        const isIndefinido = rawEntrada === 'indefinido' || (rawEntrada === undefined && Boolean(freqRecordDia?.dados?.horarioIndefinido || freqRecordDia?.horarioIndefinido))
                        const currentEntrada = isIndefinido ? '' : (rawEntrada || (origemInfoCompleta.entrada?.horario ? origemInfoCompleta.entrada.horario : ''))
                        const isEditingThisEntrada = editingEntrada?.alunoId === aluno.id && editingEntrada?.dia === dia

                        return (
                          <div key={dia} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                            <button
                              type="button"
                              onClick={() => {
                                const nextStatus: PresStatus = status1 === '-' ? 'P' : (status1 === 'P' ? 'F' : (status1 === 'F' ? 'J' : '-'))
                                const newDayTempos: Record<string, PresStatus> = {}
                                schedule.tempos.forEach(t => { newDayTempos[t.id] = nextStatus })

                                let newEntrada = horariosEntrada[aluno.id]?.[dia]
                                if (nextStatus === 'P' && !newEntrada) {
                                  const nowT = getCampoGrandeNowTime()
                                  newEntrada = padraoHorarioIndefinido ? 'indefinido' : (origemInfoCompleta.entrada?.horario || nowT)
                                  setHorariosEntrada(prev => ({
                                    ...prev,
                                    [aluno.id]: { ...(prev[aluno.id] || {}), [dia]: newEntrada! }
                                  }))
                                }

                                if (nextStatus === '-') {
                                  setHorariosEntrada(prev => {
                                    const copy = { ...prev }
                                    if (copy[aluno.id]) delete copy[aluno.id][dia]
                                    return copy
                                  })
                                  setHorariosSaida(prev => {
                                    const copy = { ...prev }
                                    if (copy[aluno.id]) delete copy[aluno.id][dia]
                                    return copy
                                  })
                                  setResponsaveisSaida(prev => {
                                    const copy = { ...prev }
                                    if (copy[aluno.id]) delete copy[aluno.id][dia]
                                    return copy
                                  })
                                  setAbsences(prev => {
                                    const copy = { ...prev }
                                    if (copy[aluno.id]) delete copy[aluno.id][dia]
                                    return copy
                                  })
                                } else {
                                  schedule.tempos.forEach(t => setStatus(aluno.id, dia, t.id, nextStatus))
                                }
                              }}
                              style={{
                                padding: '6px 12px', borderRadius: '8px', fontWeight: 800, fontSize: '12px', cursor: 'pointer',
                                border: status1 === 'P' ? '1px solid #bbf7d0' : (status1 === 'F' ? '1px solid #fecaca' : (status1 === 'J' ? '1px solid #fde68a' : '1px dashed #cbd5e1')),
                                background: status1 === 'P' ? 'linear-gradient(135deg, #dcfce7 0%, #bbf7d0 100%)' : (status1 === 'F' ? 'linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)' : (status1 === 'J' ? 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)' : '#f8fafc')),
                                color: status1 === 'P' ? '#15803d' : (status1 === 'F' ? '#b91c1c' : (status1 === 'J' ? '#b45309' : '#64748b')),
                                boxShadow: status1 === 'P' ? '0 2px 6px rgba(34, 197, 94, 0.15)' : 'none',
                                transition: 'all 0.2s', display: 'inline-flex', alignItems: 'center', gap: '5px'
                              }}
                            >
                              {status1 === 'P' && <CheckCircle size={14} />}
                              {status1 === 'F' && <XCircle size={14} />}
                              {status1 === 'J' && <AlertTriangle size={14} />}
                              <span>
                                {status1 === 'P' ? 'PRESENTE' : (status1 === 'F' ? 'FALTOSO' : (status1 === 'J' ? 'JUSTIFICADO' : 'DEFINIR FREQUÊNCIA'))}
                              </span>
                            </button>

                            {status1 === 'P' && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', justifyContent: 'center' }}>
                                {isIndefinido ? (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                                    <span
                                      style={{
                                        fontSize: '9px', fontWeight: 800, color: '#15803d',
                                        background: '#dcfce7', padding: '2px 5px', borderRadius: '4px', border: '1px solid #86efac',
                                        display: 'inline-flex', alignItems: 'center', gap: '2px'
                                      }}
                                      title="Presença registrada sem horário específico"
                                    >
                                      <CheckCircle size={10} />
                                      <span>Indefinido</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nowT = getCampoGrandeNowTime()
                                        setHorariosEntrada(prev => ({
                                          ...prev,
                                          [aluno.id]: { ...(prev[aluno.id] || {}), [dia]: nowT }
                                        }))
                                        setEditingEntrada({ alunoId: aluno.id, dia })
                                      }}
                                      style={{
                                        background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px',
                                        padding: '2px 4px', fontSize: '9px', fontWeight: 700, color: '#475569',
                                        cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '2px'
                                      }}
                                      title="Definir horário de entrada"
                                    >
                                      <Clock size={9} />
                                      Horário
                                    </button>
                                  </div>
                                ) : (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                                    {isEditingThisEntrada ? (
                                      <input
                                        type="time"
                                        autoFocus
                                        value={currentEntrada || '07:30'}
                                        onBlur={() => setEditingEntrada(null)}
                                        onChange={e => {
                                          const v = e.target.value
                                          setHorariosEntrada(prev => ({
                                            ...prev,
                                            [aluno.id]: { ...(prev[aluno.id] || {}), [dia]: v }
                                          }))
                                        }}
                                        style={{ padding: '2px 6px', borderRadius: '6px', border: '1px solid #2563eb', fontSize: '11px', fontWeight: 800, width: '90px' }}
                                      />
                                    ) : (
                                      <span
                                        onClick={() => setEditingEntrada({ alunoId: aluno.id, dia })}
                                        title="Clique para editar o horário de entrada"
                                        style={{
                                          cursor: 'pointer', fontSize: '10px', fontWeight: 800, color: '#0369a1',
                                          background: '#e0f2fe', padding: '2px 6px', borderRadius: '5px', border: '1px solid #7dd3fc',
                                          display: 'inline-flex', alignItems: 'center', gap: '3px'
                                        }}
                                      >
                                        <Clock size={11} />
                                        <span>Entrou: {currentEntrada || '07:30'}h</span>
                                        <Edit3 size={9} style={{ opacity: 0.7 }} />
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setHorariosEntrada(prev => ({
                                          ...prev,
                                          [aluno.id]: { ...(prev[aluno.id] || {}), [dia]: 'indefinido' }
                                        }))
                                        setEditingEntrada(null)
                                      }}
                                      style={{
                                        background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '4px',
                                        padding: '2px 4px', fontSize: '9px', fontWeight: 700, color: '#64748b',
                                        cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '2px'
                                      }}
                                      title="Deixar sem horário de entrada"
                                    >
                                      <Clock size={9} />
                                      Indefinido
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </td>

                    {/* Saída do Aluno & Retirada (/chamadas) */}
                    <td style={{ padding: '10px 6px', textAlign: 'center', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9', borderRight: '1px solid #f1f5f9', borderTopRightRadius: '10px', borderBottomRightRadius: '10px' }}>
                      {diasPeriodo.map(dia => {
                        const status1 = getStatus(aluno.id, dia, '1')
                        const isDiaSaidaCleared = Boolean(
                          saidasCanceladas[aluno.id]?.[dia] ||
                          (!horariosSaida[aluno.id]?.[dia] && (freqRecordDia?.dados?.saidaCancelada || freqRecordDia?.saidaCancelada))
                        )
                        const hSaida = isDiaSaidaCleared ? undefined : (horariosSaida[aluno.id]?.[dia] || origemInfoCompleta.saida?.horario)
                        const rSaida = isDiaSaidaCleared ? undefined : (responsaveisSaida[aluno.id]?.[dia] || origemInfoCompleta.saida?.responsavel)

                        if (hSaida && rSaida) {
                          return (
                            <div key={dia} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}>
                              <span style={{
                                background: 'linear-gradient(135deg, #fdf4ff 0%, #fae8ff 100%)',
                                color: '#c026d3', border: '1px solid #f5d0fe', borderRadius: '8px',
                                padding: '4px 8px', fontSize: '10px', fontWeight: 800,
                                display: 'inline-flex', alignItems: 'center', gap: '4px',
                                boxShadow: '0 1px 4px rgba(192, 38, 211, 0.1)'
                              }}>
                                <CheckCircle2 size={12} style={{ color: '#c026d3' }} />
                                <span>Saiu às {hSaida}h</span>
                              </span>
                              <span style={{ fontSize: '10px', color: '#475569', fontWeight: 700 }}>
                                Retirado por: <strong style={{ color: '#0f172a' }}>{rSaida}</strong>
                              </span>

                              <div style={{ display: 'flex', gap: '4px', marginTop: '2px' }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSaidaModalHora(hSaida)
                                    setSaidaModalResponsavel(rSaida)
                                    setSaidaModalData({ aluno, dia })
                                  }}
                                  style={{ fontSize: '9px', fontWeight: 800, background: '#f1f5f9', color: '#2563eb', border: '1px solid #cbd5e1', borderRadius: '5px', padding: '2px 5px', cursor: 'pointer' }}
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmCancelSaidaModal({ aluno, dia })
                                  }}
                                  style={{ fontSize: '9px', fontWeight: 800, background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca', borderRadius: '5px', padding: '2px 5px', cursor: 'pointer' }}
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          )
                        }

                        if (status1 !== 'P') {
                          return <span key={dia} style={{ color: '#cbd5e1', fontSize: '11px' }}>—</span>
                        }

                        return (
                          <div key={dia} style={{ display: 'flex', justifyContent: 'center' }}>
                            <button
                              type="button"
                              onClick={() => {
                                const nowT = getCampoGrandeNowTime()
                                setSaidaModalHora(nowT)
                                const guardias = getStudentGuardians(aluno, allResponsaveisList)
                                setSaidaModalResponsavel(guardias.length > 0 ? `${guardias[0].name} (${guardias[0].role})` : '')
                                setCustomResponsavel('')
                                setSaidaModalData({ aluno, dia })
                              }}
                              style={{
                                padding: '6px 12px', borderRadius: '8px', fontWeight: 800, fontSize: '11px',
                                background: 'linear-gradient(135deg, #a855f7 0%, #9333ea 100%)', color: '#fff',
                                border: 'none', cursor: 'pointer', boxShadow: '0 2px 8px rgba(147, 51, 234, 0.2)',
                                display: 'inline-flex', alignItems: 'center', gap: '5px', transition: 'all 0.15s'
                              }}
                              onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-1px)'}
                              onMouseLeave={e => e.currentTarget.style.transform = 'none'}
                            >
                              <LogOut size={13} />
                              <span>Registrar Saída</span>
                            </button>
                          </div>
                        )
                      })}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
      {renderRegrasModal(showRegrasModal, () => setShowRegrasModal(false))}
      {renderRelatorioModal()}
      {renderRegistroManualModal()}
      {renderSaidaModal()}
      {renderConfirmCancelSaidaModal()}
      {renderPhotoPreviewModal()}
      <SyncAcessosModal 
        isOpen={showAcessosModal} 
        onClose={() => setShowAcessosModal(false)}
        initialStartDate={today}
        initialEndDate={today}
        onSuccess={() => {
          if (refetchFreqDia) refetchFreqDia()
          if (refetchPortariaDia) refetchPortariaDia()
          if (refetchPortariaEvents) refetchPortariaEvents()
          if (refetchAllFreqs) refetchAllFreqs()
          if (turmaSel && refetchFreq) refetchFreq()
          if (refetchSaidaCalls) refetchSaidaCalls()
        }}
      />
    </div>
  )
}


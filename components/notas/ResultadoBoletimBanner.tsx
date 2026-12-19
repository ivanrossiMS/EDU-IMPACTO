'use client'

import React from 'react'
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  FileCheck2,
  RotateCcw,
  XCircle,
} from 'lucide-react'
import {
  resolveResultadoBoletim,
  type ResultadoBoletimInfo,
  type ResultadoBoletimStatus,
} from '@/lib/notasEngine'

function ResultadoStatusIcon({
  status,
  size = 16,
}: {
  status: ResultadoBoletimStatus
  size?: number
}) {
  switch (status) {
    case 'aprovado':
    case 'aprovado_exame':
      return <Award size={size} />
    case 'aprovado_pp':
    case 'aprovado_conselho':
      return <CheckCircle2 size={size} />
    case 'recuperacao':
      return <RotateCcw size={size} />
    case 'exame':
      return <Clock size={size} />
    case 'reprovado':
      return <XCircle size={size} />
    case 'em_curso':
      return <FileCheck2 size={size} />
    default:
      return <AlertTriangle size={size} />
  }
}

export interface ResultadoBoletimPillProps {
  resultado: any
  compact?: boolean
  inverted?: boolean
  showPrefix?: boolean
  hasExameFinal?: boolean
}

/**
 * Pill compacto para exibir o "Resultado" oficial em cards de alunos, listas de validação e cabeçalhos.
 */
export function ResultadoBoletimPill({
  resultado,
  compact = false,
  inverted = false,
  showPrefix = true,
  hasExameFinal,
}: ResultadoBoletimPillProps) {
  const info = resolveResultadoBoletim(
    resultado,
    hasExameFinal !== undefined ? { hasExameFinal } : undefined
  )
  if (!info) return null

  if (inverted) {
    return (
      <span
        title={info.hint ? `${info.label} (${info.hint})` : info.label}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: compact ? '4px 10px' : '6px 12px',
          borderRadius: 999,
          background: 'rgba(255, 255, 255, 0.16)',
          border: '1px solid rgba(255, 255, 255, 0.3)',
          backdropFilter: 'blur(6px)',
          color: '#ffffff',
          fontSize: compact ? 11 : 12,
          fontWeight: 800,
          lineHeight: 1.2,
          whiteSpace: 'nowrap',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 7,
            height: 7,
            borderRadius: '50%',
            background: '#ffffff',
            boxShadow: `0 0 0 2px ${info.dotColor}`,
            flexShrink: 0,
          }}
        />
        {showPrefix && (
          <span style={{ opacity: 0.85, fontWeight: 600 }}>Resultado:</span>
        )}
        <span>{info.label}</span>
      </span>
    )
  }

  return (
    <span
      className="resultado-boletim-pill"
      title={info.hint ? `${info.label} • ${info.hint}` : info.label}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: compact ? '2px 8px' : '4px 10px',
        borderRadius: 999,
        background: info.pillBg,
        border: `1px solid ${info.borderColor}`,
        color: info.pillText,
        fontSize: compact ? 10.5 : 11.5,
        fontWeight: 800,
        lineHeight: 1.25,
        whiteSpace: 'nowrap',
        maxWidth: '100%',
      }}
    >
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: info.accentColor,
          flexShrink: 0,
        }}
      >
        <ResultadoStatusIcon status={info.status} size={compact ? 11.5 : 13} />
      </span>
      <span
        style={{
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {showPrefix ? `Resultado: ${info.label}` : info.label}
      </span>
    </span>
  )
}

export interface ResultadoBoletimBannerProps {
  resultado: any
  eyebrow?: string
  rightSlot?: React.ReactNode
  dense?: boolean
  hasExameFinal?: boolean
}

/**
 * Banner moderno e organizado para destacar o "Resultado" oficial no Boletim de Média Anual.
 */
export function ResultadoBoletimBanner({
  resultado,
  eyebrow = 'Resultado Oficial',
  rightSlot,
  dense = false,
  hasExameFinal,
}: ResultadoBoletimBannerProps) {
  const info: ResultadoBoletimInfo | null = resolveResultadoBoletim(
    resultado,
    hasExameFinal !== undefined ? { hasExameFinal } : undefined
  )
  if (!info) return null

  return (
    <div
      className="resultado-oficial-banner"
      role="status"
      aria-label={`${eyebrow}: ${info.label}`}
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: rightSlot ? 'wrap' : 'nowrap',
        gap: dense ? 8 : 12,
        padding: dense ? '9px 12px' : '11px 14px',
        borderRadius: dense ? 13 : 15,
        background: info.bgGradient,
        border: `1.5px solid ${info.borderColor}`,
        boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
        overflow: 'hidden',
      }}
    >
      {/* Barra lateral de acento semântico */}
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: 4,
          background: info.dotColor,
        }}
      />

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: dense ? 8 : 11,
          minWidth: 0,
          flex: rightSlot ? '1 1 180px' : '1 1 0%',
          paddingLeft: 4,
        }}
      >
        <div
          className="resultado-oficial-icon"
          style={{
            width: dense ? 30 : 34,
            height: dense ? 30 : 34,
            borderRadius: dense ? 9 : 10,
            background: '#ffffff',
            border: `1px solid ${info.borderColor}`,
            color: info.accentColor,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            boxShadow: '0 2px 6px rgba(15, 23, 42, 0.05)',
          }}
        >
          <ResultadoStatusIcon status={info.status} size={dense ? 16 : 18} />
        </div>

        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            className="resultado-oficial-eyebrow"
            style={{
              fontSize: 9.5,
              fontWeight: 800,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              color: '#64748b',
              lineHeight: 1.15,
            }}
          >
            {eyebrow}
          </div>
          <div
            className="resultado-oficial-value"
            style={{
              fontSize: dense ? 14 : 15.5,
              fontWeight: 900,
              fontFamily: 'Outfit, sans-serif',
              color: info.accentColor,
              lineHeight: 1.2,
              marginTop: 1,
              wordBreak: 'break-word',
            }}
          >
            {info.label}
          </div>
        </div>
      </div>

      {(info.hint || rightSlot) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            flexShrink: 0,
          }}
        >
          {info.hint && (
            <span
              className="resultado-oficial-hint"
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                color: info.pillText,
                background: '#ffffff',
                border: `1px solid ${info.borderColor}`,
                padding: '3px 9px',
                borderRadius: 999,
                whiteSpace: 'nowrap',
              }}
            >
              {info.hint}
            </span>
          )}
          {rightSlot}
        </div>
      )}
    </div>
  )
}

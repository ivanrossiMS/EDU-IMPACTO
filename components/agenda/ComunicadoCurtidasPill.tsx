'use client'

import React from 'react'
import { Heart } from 'lucide-react'
import { getComunicadoCurtidasCount, hasViewerLikedComunicado } from '@/lib/comunicadosCurtidasUtils'

interface ComunicadoCurtidasPillProps {
  comunicado: any
  candidateIds: Array<string | null | undefined>
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void
  title?: string
}

export function ComunicadoCurtidasPill({
  comunicado,
  candidateIds,
  onClick,
  title,
}: ComunicadoCurtidasPillProps) {
  const curtidasCount = getComunicadoCurtidasCount(comunicado)
  const likedByMe = hasViewerLikedComunicado(comunicado, candidateIds)

  const resolvedTitle =
    title ||
    (onClick
      ? `Ver quem curtiu (${curtidasCount}) em Destinatários & Leituras`
      : curtidasCount === 0
        ? 'Nenhuma curtida ainda'
        : `${curtidasCount} ${curtidasCount === 1 ? 'curtida' : 'curtidas'}`)

  const sharedStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3.5,
    height: 18,
    padding: '0 6.5px',
    borderRadius: 9999,
    background: likedByMe
      ? 'linear-gradient(135deg, rgba(255, 241, 242, 0.96), rgba(254, 226, 226, 0.92))'
      : curtidasCount > 0
        ? 'rgba(255, 241, 242, 0.78)'
        : 'rgba(248, 250, 252, 0.88)',
    border: likedByMe
      ? '1px solid rgba(244, 63, 94, 0.34)'
      : curtidasCount > 0
        ? '1px solid rgba(244, 63, 94, 0.22)'
        : '1px solid rgba(226, 232, 240, 0.9)',
    boxShadow: likedByMe ? '0 1px 4px rgba(244, 63, 94, 0.14)' : 'none',
    lineHeight: 1,
    transition: 'transform 0.15s ease, box-shadow 0.2s ease, border-color 0.2s ease, background 0.2s ease',
  }

  const content = (
    <>
      <Heart
        size={10}
        strokeWidth={2.2}
        style={{
          fill: likedByMe ? '#f43f5e' : curtidasCount > 0 ? '#fb7185' : 'none',
          color: likedByMe ? '#e11d48' : curtidasCount > 0 ? '#f43f5e' : '#94a3b8',
          flexShrink: 0,
        }}
      />
      <span
        style={{
          fontSize: 10,
          fontWeight: curtidasCount > 0 ? 700 : 600,
          fontVariantNumeric: 'tabular-nums',
          color: likedByMe ? '#be123c' : curtidasCount > 0 ? '#e11d48' : '#94a3b8',
          lineHeight: 1,
        }}
      >
        {curtidasCount}
      </span>
    </>
  )

  if (onClick) {
    return (
      <button
        type="button"
        title={resolvedTitle}
        aria-label={resolvedTitle}
        onClick={(e) => {
          e.stopPropagation()
          onClick(e)
        }}
        style={{
          ...sharedStyle,
          cursor: 'pointer',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = 'scale(1.06)'
          e.currentTarget.style.borderColor = 'rgba(244, 63, 94, 0.42)'
          e.currentTarget.style.boxShadow = '0 2px 6px rgba(244, 63, 94, 0.18)'
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = 'scale(1)'
          e.currentTarget.style.borderColor = likedByMe
            ? 'rgba(244, 63, 94, 0.34)'
            : curtidasCount > 0
              ? 'rgba(244, 63, 94, 0.22)'
              : 'rgba(226, 232, 240, 0.9)'
          e.currentTarget.style.boxShadow = likedByMe ? '0 1px 4px rgba(244, 63, 94, 0.14)' : 'none'
        }}
      >
        {content}
      </button>
    )
  }

  return (
    <div title={resolvedTitle} style={sharedStyle}>
      {content}
    </div>
  )
}

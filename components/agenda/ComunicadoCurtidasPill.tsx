'use client'

import { Heart } from 'lucide-react'
import { getComunicadoCurtidasCount, hasViewerLikedComunicado } from '@/lib/comunicadosCurtidasUtils'

interface ComunicadoCurtidasPillProps {
  comunicado: any
  candidateIds: Array<string | null | undefined>
}

export function ComunicadoCurtidasPill({ comunicado, candidateIds }: ComunicadoCurtidasPillProps) {
  const curtidasCount = getComunicadoCurtidasCount(comunicado)
  const likedByMe = hasViewerLikedComunicado(comunicado, candidateIds)

  return (
    <div
      title={
        curtidasCount === 0
          ? 'Nenhuma curtida ainda'
          : `${curtidasCount} ${curtidasCount === 1 ? 'curtida' : 'curtidas'}`
      }
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 3.5,
        height: 17,
        padding: '0 6px',
        borderRadius: 9999,
        background: likedByMe
          ? 'linear-gradient(135deg, rgba(255, 241, 242, 0.96), rgba(254, 226, 226, 0.92))'
          : curtidasCount > 0
            ? 'rgba(255, 241, 242, 0.72)'
            : 'rgba(248, 250, 252, 0.85)',
        border: likedByMe
          ? '1px solid rgba(244, 63, 94, 0.3)'
          : curtidasCount > 0
            ? '1px solid rgba(244, 63, 94, 0.18)'
            : '1px solid rgba(226, 232, 240, 0.85)',
        boxShadow: likedByMe ? '0 1px 4px rgba(244, 63, 94, 0.14)' : 'none',
        lineHeight: 1,
        transition: 'all 0.2s ease',
      }}
    >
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
    </div>
  )
}

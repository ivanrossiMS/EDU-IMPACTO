'use client'

import React, { Suspense } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { DuelHistoryDetailView } from '@/components/impacto-play/history/DuelHistoryDetailView'
import { RoomHistoryDetailView } from '@/components/impacto-play/RoomHistoryDetailView'

function HistoricoRoomDetailInner() {
  const { roomId } = useParams<{ roomId: string }>()
  const searchParams = useSearchParams()
  const alunoId = searchParams?.get('alunoId') || ''
  const from = searchParams?.get('from') || 'historico'
  const kind = searchParams?.get('kind') || 'room'

  const qAluno = alunoId ? `alunoId=${encodeURIComponent(alunoId)}` : ''

  let backHref = `/impacto-play/historico${qAluno ? `?${qAluno}` : ''}`
  let backLabel = 'Voltar ao Histórico'

  if (from === 'professor') {
    backHref = '/impacto-play/historico'
    backLabel = 'Voltar ao Histórico'
  } else if (from === 'arena') {
    backHref = `/impacto-play/arena?tab=historico${qAluno ? `&${qAluno}` : ''}`
    backLabel = 'Voltar à Arena'
  }

  if (kind === 'duel') {
    return (
      <DuelHistoryDetailView
        duelId={roomId}
        alunoId={alunoId}
        backHref={backHref}
        backLabel={backLabel}
      />
    )
  }

  return (
    <RoomHistoryDetailView
      roomId={roomId}
      alunoId={alunoId}
      backHref={backHref}
      backLabel={backLabel}
    />
  )
}

export default function ImpactoPlayRoomHistoryDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[60vh]">
          <Loader2 className="animate-spin text-violet-400" size={36} />
        </div>
      }
    >
      <HistoricoRoomDetailInner />
    </Suspense>
  )
}

'use client'

import React, { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { UnifiedHistoryPanel } from '@/components/impacto-play/history/UnifiedHistoryPanel'

function HistoricoSalasInner() {
  const searchParams = useSearchParams()
  const { alunoId: ctxAlunoId } = usePlayContextParams()
  const alunoId = searchParams?.get('alunoId') || ctxAlunoId || ''

  return <UnifiedHistoryPanel alunoId={alunoId} />
}

export default function ImpactoPlayHistoricoPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[60vh]">
          <Loader2 className="animate-spin text-violet-400" size={36} />
        </div>
      }
    >
      <HistoricoSalasInner />
    </Suspense>
  )
}

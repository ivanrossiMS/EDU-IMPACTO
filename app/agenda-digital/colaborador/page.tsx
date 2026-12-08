'use client'

import { Suspense, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { LoadingGlass } from '@/components/LoadingGlass'
import { useEquipeMenuPermissions } from '@/lib/agenda/useEquipeMenuPermissions'

function ColaboradorRootRedirect() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { permissionsReady, firstAllowedColaboradorPage } = useEquipeMenuPermissions()

  useEffect(() => {
    if (!permissionsReady) return
    const qp = searchParams?.toString() || ''
    const baseHref = firstAllowedColaboradorPage?.href || '/agenda-digital/colaborador/comunicados'
    router.replace(qp ? `${baseHref}?${qp}` : baseHref)
  }, [permissionsReady, firstAllowedColaboradorPage, router, searchParams])

  return <LoadingGlass />
}

export default function ColaboradorRootPage() {
  return (
    <Suspense fallback={<LoadingGlass />}>
      <ColaboradorRootRedirect />
    </Suspense>
  )
}

import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import {
  queryClassVacancies,
  querySchedulesAndModalities,
  queryTuitionAndDiscounts,
} from '@/lib/server/atendimento-ia/impactoDataBridge'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { searchParams } = new URL(request.url)
  const ano = searchParams.get('ano') || '2027'
  const serie = searchParams.get('serie') || ''
  const turno = searchParams.get('turno') || ''

  const supabase = getAdminClient()

  const [valores, vagas, horarios, { data: staffUsers }] = await Promise.all([
    queryTuitionAndDiscounts({ anoLetivo: ano, serieOuSegmento: serie, incluirConvenios: true }),
    queryClassVacancies({ anoLetivo: ano, serieOuSegmento: serie, turno }),
    querySchedulesAndModalities(),
    supabase
      .from('system_users')
      .select('id, nome, cargo, perfil, status')
      .neq('status', 'inativo')
      .order('nome')
      .limit(100),
  ])

  return NextResponse.json({
    valores,
    vagas,
    horarios,
    staffUsers: (staffUsers || []).filter(
      (u: any) => !['aluno', 'responsável', 'responsavel', 'família', 'familia'].includes(String(u.perfil || '').toLowerCase())
    ),
  })
}

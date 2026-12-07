import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { canViewAiCosts, classifyStaffTier } from '@/lib/materiais-adaptados/permissions'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { dbUser, perfil, cargo, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  try {
    const tier = classifyStaffTier(perfil, cargo)
    const supabaseAdmin = getAdminClient()

    let query = supabaseAdmin
      .from('materiais_adaptados_ia_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)

    if (!canViewAiCosts(tier)) {
      query = query.eq('usuario_id', dbUser.id)
    }

    const { data, error } = await query
    if (error) throw error

    const logs = data || []
    const totalTokensIn = logs.reduce((acc, l) => acc + (Number(l.tokens_entrada) || 0), 0)
    const totalTokensOut = logs.reduce((acc, l) => acc + (Number(l.tokens_saida) || 0), 0)
    const totalCostUsd = logs.reduce((acc, l) => acc + (Number(l.custo_estimado_usd) || 0), 0)

    return NextResponse.json({
      data: logs,
      resumo: {
        totalGeracoes: logs.length,
        totalTokensIn,
        totalTokensOut,
        totalCostUsd: canViewAiCosts(tier) ? Number(totalCostUsd.toFixed(4)) : null,
        canViewCosts: canViewAiCosts(tier),
      },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao consultar histórico de IA' }, { status: 500 })
  }
}

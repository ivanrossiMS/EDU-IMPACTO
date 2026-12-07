import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { canReviewOrApprove, classifyStaffTier } from '@/lib/materiais-adaptados/permissions'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  try {
    const supabaseAdmin = getAdminClient()
    const { data, error } = await supabaseAdmin
      .from('materiais_adaptados_modelos')
      .select('*')
      .or(`institucional.eq.true,criado_por.eq.${dbUser.id}`)
      .order('created_at', { ascending: false })

    if (error) throw error
    return NextResponse.json({ data: data || [] })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao buscar modelos' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { dbUser, perfil, cargo, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  try {
    const body = await request.json()
    const tier = classifyStaffTier(perfil, cargo)
    const supabaseAdmin = getAdminClient()

    const institucional = Boolean(body.institucional) && canReviewOrApprove(tier)

    const { data, error } = await supabaseAdmin
      .from('materiais_adaptados_modelos')
      .insert({
        titulo: String(body.titulo || 'Modelo Pedagógico').trim(),
        descricao: String(body.descricao || ''),
        categoria: String(body.categoria || 'geral'),
        segmento: String(body.segmento || ''),
        serie: String(body.serie || ''),
        nivel_adaptacao: body.nivel_adaptacao || 'nivel_1_leve',
        tipo_material: body.tipo_material || 'atividade_individual',
        config_visual: body.config_visual || {},
        estrutura_base: body.estrutura_base || {},
        institucional,
        criado_por: dbUser.id,
        criado_por_nome: dbUser.nome || '',
      })
      .select()
      .single()

    if (error) throw error
    return NextResponse.json({ data })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao criar modelo' }, { status: 500 })
  }
}

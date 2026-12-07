import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { classifyStaffTier } from '@/lib/materiais-adaptados/permissions'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { dbUser, perfil, cargo, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  try {
    const url = new URL(request.url)
    const idAluno = url.searchParams.get('idAluno') || ''
    const tier = classifyStaffTier(perfil, cargo)
    const supabaseAdmin = getAdminClient()

    let query = supabaseAdmin
      .from('materiais_adaptados_perfis')
      .select('*')
      .order('updated_at', { ascending: false })

    if (idAluno) query = query.eq('id_aluno', idAluno)
    if (tier === 'professor') {
      query = query.eq('criado_por', dbUser.id)
    }

    const { data, error } = await query.limit(50)
    if (error) throw error

    return NextResponse.json({ data: data || [] })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao buscar perfis' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  try {
    const body = await request.json()
    const supabaseAdmin = getAdminClient()

    const payload = {
      id_aluno: body.id_aluno || null,
      condicoes: Array.isArray(body.condicoes) ? body.condicoes : [],
      nivel_aprendizagem: body.nivel_aprendizagem || 'em_desenvolvimento',
      capacidade_leitura: body.capacidade_leitura || 'adequada',
      capacidade_escrita: body.capacidade_escrita || 'adequada',
      capacidade_interpretacao: body.capacidade_interpretacao || 'adequada',
      raciocinio_matematico: body.raciocinio_matematico || 'adequado',
      coordenacao_motora: body.coordenacao_motora || 'adequada',
      nivel_autonomia: body.nivel_autonomia || 'parcial',
      interesses: body.interesses || '',
      dificuldades_especificas: body.dificuldades_especificas || '',
      recomendacoes_pedagogicas: body.recomendacoes_pedagogicas || '',
      observacoes_adicionais: body.observacoes_adicionais || '',
      pei_referencia: body.pei_referencia || null,
      criado_por: dbUser.id,
      atualizado_por: dbUser.id,
    }

    const { data, error } = await supabaseAdmin
      .from('materiais_adaptados_perfis')
      .insert(payload)
      .select()
      .single()

    if (error) throw error
    return NextResponse.json({ data })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao salvar perfil pedagógico' }, { status: 500 })
  }
}

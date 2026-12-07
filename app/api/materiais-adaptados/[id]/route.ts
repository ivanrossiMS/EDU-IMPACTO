import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { classifyStaffTier } from '@/lib/materiais-adaptados/permissions'

export const dynamic = 'force-dynamic'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { dbUser, perfil, cargo, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  try {
    const tier = classifyStaffTier(perfil, cargo)
    const supabaseAdmin = getAdminClient()

    const { data: material, error } = await supabaseAdmin
      .from('materiais_adaptados')
      .select('*')
      .eq('id', id)
      .single()

    if (error || !material) {
      return NextResponse.json({ error: 'Material não encontrado.' }, { status: 404 })
    }

    // Isolamento de dados por permissão
    if (
      tier === 'professor' &&
      material.id_professor !== dbUser.id &&
      !(material.status === 'aprovado' && (material.compartilhado_biblioteca || material.eh_anonimizado))
    ) {
      return NextResponse.json(
        { error: 'Acesso restrito a profissionais autorizados para este material.' },
        { status: 403 }
      )
    }

    const [{ data: gabarito }, { data: versoes }, { data: aprovacoes }] = await Promise.all([
      supabaseAdmin
        .from('materiais_adaptados_gabaritos')
        .select('*')
        .eq('id_material', id)
        .maybeSingle(),
      supabaseAdmin
        .from('materiais_adaptados_versoes')
        .select('id, versao, resumo_alteracao, alterado_por_nome, created_at')
        .eq('id_material', id)
        .order('versao', { ascending: false })
        .limit(20),
      supabaseAdmin
        .from('materiais_adaptados_aprovacoes')
        .select('*')
        .eq('id_material', id)
        .order('created_at', { ascending: false })
        .limit(20),
    ])

    await supabaseAdmin.from('materiais_adaptados_historico_acessos').insert({
      id_material: id,
      id_perfil: material.id_perfil_pedagogico,
      usuario_id: dbUser.id,
      usuario_nome: dbUser.nome || '',
      acao: 'visualizar_material',
    })

    const gabaritoFormatted = gabarito
      ? {
          respostasCompletas: gabarito.respostas_completas || [],
          objetivosPorAtividade: gabarito.objetivos_por_atividade || [],
          habilidadesTrabalhadas: gabarito.habilidades_trabalhadas || [],
          orientacoesAplicacao: gabarito.orientacoes_aplicacao || '',
          sugestoesMediacao: gabarito.sugestoes_mediacao || '',
          criteriosAvaliacao: gabarito.criterios_avaliacao || '',
          recursosComplementares: gabarito.recursos_complementares || '',
          acompanhamentoEvolucao: gabarito.acompanhamento_evolucao || '',
        }
      : null

    return NextResponse.json({
      data: {
        ...material,
        gabarito: gabaritoFormatted,
        versoes: versoes || [],
        aprovacoes: aprovacoes || [],
      },
    })
  } catch (err: any) {
    console.error('[API materiais-adaptados/[id] GET]', err)
    return NextResponse.json({ error: err.message || 'Erro interno' }, { status: 500 })
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { dbUser, perfil, cargo, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  try {
    const body = await request.json()
    const tier = classifyStaffTier(perfil, cargo)
    const supabaseAdmin = getAdminClient()

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from('materiais_adaptados')
      .select('id, id_professor, versao_atual, favorito_por, status')
      .eq('id', id)
      .single()

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Material não encontrado.' }, { status: 404 })
    }

    // Favoritar é permitido para quem tem acesso de leitura
    if (body.toggleFavorito) {
      const currentFavs: string[] = Array.isArray(existing.favorito_por) ? existing.favorito_por : []
      const nextFavs = currentFavs.includes(dbUser.id)
        ? currentFavs.filter(uid => uid !== dbUser.id)
        : [...currentFavs, dbUser.id]

      const { data: updatedFav, error: favErr } = await supabaseAdmin
        .from('materiais_adaptados')
        .update({ favorito_por: nextFavs })
        .eq('id', id)
        .select('id, favorito_por')
        .single()

      if (favErr) throw favErr
      return NextResponse.json({ data: updatedFav })
    }

    if (tier === 'professor' && existing.id_professor !== dbUser.id) {
      return NextResponse.json({ error: 'Sem permissão para editar este material.' }, { status: 403 })
    }

    const updatePayload: Record<string, any> = {}
    const allowedFields = [
      'titulo',
      'subtitulo',
      'conteudo',
      'config_visual',
      'conteudo_estruturado',
      'compartilhado_biblioteca',
      'eh_modelo',
      'eh_anonimizado',
    ]
    for (const f of allowedFields) {
      if (body[f] !== undefined) updatePayload[f] = body[f]
    }

    const createVersion = Boolean(body.criarVersao)
    if (createVersion) {
      updatePayload.versao_atual = (existing.versao_atual || 1) + 1
    }

    const { data: updated, error: updErr } = await supabaseAdmin
      .from('materiais_adaptados')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single()

    if (updErr) throw updErr

    if (body.gabarito) {
      await supabaseAdmin.from('materiais_adaptados_gabaritos').upsert({
        id_material: id,
        respostas_completas: body.gabarito.respostasCompletas || [],
        objetivos_por_atividade: body.gabarito.objetivosPorAtividade || [],
        habilidades_trabalhadas: body.gabarito.habilidadesTrabalhadas || [],
        orientacoes_aplicacao: body.gabarito.orientacoesAplicacao || '',
        sugestoes_mediacao: body.gabarito.sugestoesMediacao || '',
        criterios_avaliacao: body.gabarito.criteriosAvaliacao || '',
        recursos_complementares: body.gabarito.recursosComplementares || '',
        acompanhamento_evolucao: body.gabarito.acompanhamentoEvolucao || '',
      })
    }

    if (createVersion) {
      await supabaseAdmin.from('materiais_adaptados_versoes').insert({
        id_material: id,
        versao: updated.versao_atual,
        snapshot: {
          config_visual: updated.config_visual,
          conteudo_estruturado: updated.conteudo_estruturado,
        },
        resumo_alteracao: body.resumoAlteracao || 'Edição manual no editor visual',
        alterado_por: dbUser.id,
        alterado_por_nome: dbUser.nome || '',
      })
    }

    return NextResponse.json({ data: updated })
  } catch (err: any) {
    console.error('[API materiais-adaptados/[id] PATCH]', err)
    return NextResponse.json({ error: err.message || 'Erro ao atualizar material' }, { status: 500 })
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { dbUser, perfil, cargo, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  try {
    const tier = classifyStaffTier(perfil, cargo)
    const supabaseAdmin = getAdminClient()

    const { data: existing } = await supabaseAdmin
      .from('materiais_adaptados')
      .select('id, id_professor')
      .eq('id', id)
      .single()

    if (!existing) {
      return NextResponse.json({ error: 'Material não encontrado.' }, { status: 404 })
    }

    if (tier === 'professor' && existing.id_professor !== dbUser.id) {
      return NextResponse.json({ error: 'Sem permissão para excluir este material.' }, { status: 403 })
    }

    const { error } = await supabaseAdmin.from('materiais_adaptados').delete().eq('id', id)
    if (error) throw error

    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error('[API materiais-adaptados/[id] DELETE]', err)
    return NextResponse.json({ error: err.message || 'Erro ao excluir material' }, { status: 500 })
  }
}

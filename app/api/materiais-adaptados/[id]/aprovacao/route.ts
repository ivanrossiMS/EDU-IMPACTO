import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { canReviewOrApprove, classifyStaffTier } from '@/lib/materiais-adaptados/permissions'
import { StatusMaterial } from '@/types/materiais-adaptados'

export const dynamic = 'force-dynamic'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { dbUser, perfil, cargo, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  try {
    const { novoStatus, comentario, compartilharBiblioteca, anonimizar } = await request.json()
    const tier = classifyStaffTier(perfil, cargo)
    const supabaseAdmin = getAdminClient()

    const { data: material, error: fetchErr } = await supabaseAdmin
      .from('materiais_adaptados')
      .select('*')
      .eq('id', id)
      .single()

    if (fetchErr || !material) {
      return NextResponse.json({ error: 'Material não encontrado.' }, { status: 404 })
    }

    const validStatuses: StatusMaterial[] = [
      'rascunho',
      'aguardando_revisao',
      'correcao_solicitada',
      'aprovado',
      'arquivado',
    ]
    if (!validStatuses.includes(novoStatus)) {
      return NextResponse.json({ error: 'Status inválido.' }, { status: 400 })
    }

    // Professores só podem enviar o próprio material para revisão ou voltar para rascunho
    if (tier === 'professor') {
      if (material.id_professor !== dbUser.id) {
        return NextResponse.json({ error: 'Sem permissão para alterar este material.' }, { status: 403 })
      }
      if (!['aguardando_revisao', 'rascunho'].includes(novoStatus)) {
        return NextResponse.json(
          { error: 'Apenas Coordenadores ou Direção podem aprovar ou solicitar correção.' },
          { status: 403 }
        )
      }
    } else if (!canReviewOrApprove(tier)) {
      return NextResponse.json({ error: 'Permissão insuficiente.' }, { status: 403 })
    }

    const updateData: Record<string, any> = {
      status: novoStatus,
      parecer_revisao: comentario || material.parecer_revisao || '',
    }

    if (novoStatus === 'aprovado') {
      updateData.coordenador_revisor_id = dbUser.id
      updateData.aprovado_em = new Date().toISOString()
      if (compartilharBiblioteca !== undefined) {
        updateData.compartilhado_biblioteca = Boolean(compartilharBiblioteca)
      }
      if (anonimizar) {
        updateData.eh_anonimizado = true
        updateData.id_aluno = null
        updateData.aluno_nome_cache = null
      }
    }

    const { data: updated, error: updErr } = await supabaseAdmin
      .from('materiais_adaptados')
      .update(updateData)
      .eq('id', id)
      .select()
      .single()

    if (updErr) throw updErr

    await Promise.all([
      supabaseAdmin.from('materiais_adaptados_aprovacoes').insert({
        id_material: id,
        status_anterior: material.status,
        status_novo: novoStatus,
        comentario: comentario || '',
        revisor_id: dbUser.id,
        revisor_nome: dbUser.nome || '',
      }),
      supabaseAdmin.from('materiais_adaptados_historico_acessos').insert({
        id_material: id,
        usuario_id: dbUser.id,
        usuario_nome: dbUser.nome || '',
        acao: `status_${novoStatus}`,
        detalhes: { status_anterior: material.status, comentario },
      }),
    ])

    return NextResponse.json({ data: updated })
  } catch (err: any) {
    console.error('[API materiais-adaptados/[id]/aprovacao POST]', err)
    return NextResponse.json({ error: err.message || 'Erro ao atualizar status' }, { status: 500 })
  }
}

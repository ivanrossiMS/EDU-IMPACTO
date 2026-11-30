import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { supabaseServer as supabase } from '@/lib/supabaseServer'

export const dynamic = 'force-dynamic'

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { id } = await context.params
  const updates = await request.json()

  const { data: existing } = await supabase
    .from('lancamentos_nota')
    .select('id, turma_id, disciplina, bimestre, notas, criado_por')
    .eq('id', id)
    .maybeSingle()

  if (!existing) {
    return NextResponse.json({ error: 'Lançamento não encontrado' }, { status: 404 })
  }

  const payload: Record<string, any> = {
    turma_id: updates.turma_id ?? updates.turmaId ?? existing.turma_id,
    disciplina: updates.disciplina ?? existing.disciplina,
    bimestre: updates.bimestre !== undefined ? updates.bimestre : existing.bimestre,
    notas: updates.notas !== undefined ? updates.notas : existing.notas,
    criado_por: updates.criado_por ?? updates.criadoPor ?? existing.criado_por,
  }

  const { data, error } = await supabase
    .from('lancamentos_nota')
    .update(payload)
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json(data)
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { id } = await context.params
  const { error } = await supabase.from('lancamentos_nota').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true, id })
}

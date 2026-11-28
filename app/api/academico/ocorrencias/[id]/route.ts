import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { supabaseServer as supabase } from '@/lib/supabaseServer'
import { normalizeOcorrenciaRecord, parseOcorrenciaDados } from '@/lib/utils/ocorrenciaAnexo'

export const dynamic = 'force-dynamic'

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { id } = await context.params
  const updates = await request.json()

  const { data: existing } = await supabase
    .from('ocorrencias')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (!existing) {
    return NextResponse.json({ error: 'Ocorrência não encontrada' }, { status: 404 })
  }

  const {
    dados: _ignoredDados,
    created_at: _ignoredCreatedAt,
    createdAt: _ignoredCreatedAtCamel,
    ...cleanUpdates
  } = updates || {}

  const existingDados = parseOcorrenciaDados(existing.dados)
  const dados = { ...existingDados, ...cleanUpdates }
  const payload: Record<string, any> = {
    dados,
    aluno_id: cleanUpdates.aluno_id ?? cleanUpdates.alunoId ?? existing.aluno_id,
    turma_id: cleanUpdates.turma_id ?? cleanUpdates.turma ?? existing.turma_id,
    data: cleanUpdates.data ?? existing.data,
    tipo: cleanUpdates.tipo ?? existing.tipo,
    descricao: cleanUpdates.descricao ?? existing.descricao,
    gravidade: cleanUpdates.gravidade ?? existing.gravidade,
    responsavel: cleanUpdates.responsavel ?? existing.responsavel,
  }

  const { data, error } = await supabase
    .from('ocorrencias')
    .update(payload)
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json(normalizeOcorrenciaRecord(data))
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { id } = await context.params
  const { error } = await supabase.from('ocorrencias').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true, id })
}

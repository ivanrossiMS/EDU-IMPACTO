import { NextResponse } from 'next/server'
import { requireStaff, clearAuthGuardCache } from '@/lib/server/authGuard'
import { supabaseServer as supabase } from '@/lib/supabaseServer'
import {
  invalidateAlunosCache,
  invalidateTurmasCache,
  invalidateGruposCache,
} from '@/lib/server/turmasGruposCache'

export const dynamic = 'force-dynamic'

const IN_CHUNK = 150

async function chunkedDeleteIn(table: string, column: string, ids: string[]) {
  const cleanIds = ids.map(String).filter(Boolean)
  for (let i = 0; i < cleanIds.length; i += IN_CHUNK) {
    await supabase.from(table).delete().in(column, cleanIds.slice(i, i + IN_CHUNK))
  }
}

export async function POST(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { batchId } = await request.json()

    if (!batchId) {
      return NextResponse.json({ error: 'batchId é obrigatório' }, { status: 400 })
    }

    // 1. Buscar metadados do lote na tabela configuracoes
    const { data: configData, error: configError } = await supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', `import_batch_${batchId}`)
      .maybeSingle()

    if (configError || !configData) {
      return NextResponse.json({ error: 'Lote de importação não encontrado ou expirado' }, { status: 404 })
    }

    const batch = configData.valor as {
      id: string
      status: string
      alunoIdsCriados: string[]
      alunoIdsAtualizados: string[]
      respIdsCriados: string[]
      vinculoIdsCriados: string[]
      alunosInativados: string[]
      saudacaoIdsCriados?: string[]
      previousSnapshots?: Record<string, any>
      previousRespSnapshots?: Record<string, any>
      previousLinkSnapshots?: Record<string, any>
    }

    if (batch.status === 'revertido') {
      return NextResponse.json({ error: 'Este lote já foi revertido anteriormente' }, { status: 400 })
    }

    let revertedAlunos = 0
    let revertedResps = 0
    let revertedInativados = 0

    // 2. Remover vínculos de responsáveis criados neste lote
    if (batch.vinculoIdsCriados && batch.vinculoIdsCriados.length > 0) {
      await chunkedDeleteIn('aluno_responsavel', 'id', batch.vinculoIdsCriados)
    }

    // 2.1 Remover comunicados de saudação gerados neste lote
    if (batch.saudacaoIdsCriados && batch.saudacaoIdsCriados.length > 0) {
      await chunkedDeleteIn('comunicados', 'id', batch.saudacaoIdsCriados)
    }

    // 3. Remover alunos inseridos como novos neste lote (e quaisquer vínculos restantes deles)
    if (batch.alunoIdsCriados && batch.alunoIdsCriados.length > 0) {
      const createdIds = batch.alunoIdsCriados.map(String).filter(Boolean)
      await chunkedDeleteIn('aluno_responsavel', 'aluno_id', createdIds)
      for (let i = 0; i < createdIds.length; i += IN_CHUNK) {
        const slice = createdIds.slice(i, i + IN_CHUNK)
        const { error: delAlunosError } = await supabase.from('alunos').delete().in('id', slice)
        if (!delAlunosError) {
          revertedAlunos += slice.length
        }
      }
    }

    // 4. Reativar alunos que haviam sido inativados pelo checkbox "inativar ausentes"
    if (batch.alunosInativados && batch.alunosInativados.length > 0) {
      const inactIds = batch.alunosInativados.map(String).filter(Boolean)
      for (let i = 0; i < inactIds.length; i += IN_CHUNK) {
        const slice = inactIds.slice(i, i + IN_CHUNK)
        const { error: reactivateError } = await supabase
          .from('alunos')
          .update({ status: 'matriculado', updated_at: new Date().toISOString() })
          .in('id', slice)

        if (!reactivateError) {
          revertedInativados += slice.length
        }
      }
    }

    // 5. Restaurar dados anteriores completos dos alunos atualizados
    if (batch.previousSnapshots) {
      for (const [alunoId, snapshot] of Object.entries(batch.previousSnapshots)) {
        if (!snapshot || typeof snapshot !== 'object') continue
        await supabase
          .from('alunos')
          .update({ ...snapshot, updated_at: new Date().toISOString() })
          .eq('id', String(alunoId))
      }
    }

    // 5.1 Restaurar dados anteriores dos responsáveis atualizados (ex: proibido, dias_acesso)
    if (batch.previousRespSnapshots) {
      for (const [respId, respSnap] of Object.entries(batch.previousRespSnapshots)) {
        if (!respSnap || typeof respSnap !== 'object') continue
        await supabase
          .from('responsaveis')
          .update({ ...respSnap, updated_at: new Date().toISOString() })
          .eq('id', String(respId))
      }
    }

    // 5.2 Restaurar vínculos anteriores atualizados em aluno_responsavel
    if (batch.previousLinkSnapshots) {
      for (const linkSnap of Object.values(batch.previousLinkSnapshots)) {
        if (!linkSnap || typeof linkSnap !== 'object' || !linkSnap.aluno_id || !linkSnap.responsavel_id) continue
        const { aluno_id, responsavel_id, ...fieldsToRestore } = linkSnap
        await supabase
          .from('aluno_responsavel')
          .update({ ...fieldsToRestore, updated_at: new Date().toISOString() })
          .eq('aluno_id', String(aluno_id))
          .eq('responsavel_id', String(responsavel_id))
      }
    }

    // 6. Remover responsáveis criados que não tenham outros vínculos restantes
    if (batch.respIdsCriados && batch.respIdsCriados.length > 0) {
      for (const rawRespId of batch.respIdsCriados) {
        const respId = String(rawRespId)
        const { count } = await supabase
          .from('aluno_responsavel')
          .select('id', { count: 'exact', head: true })
          .eq('responsavel_id', respId)

        if (count === 0) {
          const { error: delRespErr } = await supabase.from('responsaveis').delete().eq('id', respId)
          if (!delRespErr) revertedResps++
        }
      }
    }

    // 7. Atualizar status do lote para 'revertido'
    batch.status = 'revertido'
    await supabase
      .from('configuracoes')
      .update({ valor: batch, updated_at: new Date().toISOString() })
      .eq('chave', `import_batch_${batchId}`)

    // 8. Atualizar índice de lotes
    const { data: indexConfig } = await supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'import_batches_list')
      .maybeSingle()

    if (indexConfig?.valor && Array.isArray(indexConfig.valor)) {
      const updatedList = indexConfig.valor.map((item: any) =>
        item.id === batchId ? { ...item, status: 'revertido' } : item
      )
      await supabase
        .from('configuracoes')
        .update({ valor: updatedList, updated_at: new Date().toISOString() })
        .eq('chave', 'import_batches_list')
    }

    invalidateAlunosCache()
    invalidateTurmasCache()
    invalidateGruposCache()
    clearAuthGuardCache()

    return NextResponse.json({
      success: true,
      message: `Lote ${batchId} revertido com sucesso!`,
      details: {
        alunosRemovidos: revertedAlunos,
        alunosReativados: revertedInativados,
        responsaveisRemovidos: revertedResps,
      },
    })
  } catch (e: any) {
    console.error('[POST /api/importacao/rollback]', e)
    return NextResponse.json({ error: e.message || 'Erro ao reverter importação' }, { status: 500 })
  }
}

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { data } = await supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'import_batches_list')
      .maybeSingle()

    const list = Array.isArray(data?.valor) ? data.valor : []
    return NextResponse.json({ batches: list })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

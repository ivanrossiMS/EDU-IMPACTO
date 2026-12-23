import { supabaseServer } from '@/lib/supabaseServer'
import {
  getCachedActiveAlunos,
  invalidateGruposCache,
  invalidateTurmasCache,
} from '@/lib/server/turmasGruposCache'
import { compareTurmasBySerie } from '@/lib/studentTurmaUtils'
import {
  buildSyncedRowForTurma,
  computeReconciledAgendaGrupos,
  getSyncTurmaIdFromGroupRow,
  isEquipeGroupRow,
} from '@/lib/turmaGrupoSyncPlanner'

/**
 * Sincroniza automaticamente uma ou mais turmas recém-criadas/atualizadas/importadas
 * da Gestão Escolar (`turmas`) para a Agenda Digital (`agenda_grupos`).
 */
export async function syncTurmasToAgendaGrupos(turmasToSync: any[]): Promise<void> {
  if (!Array.isArray(turmasToSync) || turmasToSync.length === 0) return

  try {
    const [allTurmasRes, allGruposRes, activeAlunos] = await Promise.all([
      supabaseServer.from('turmas').select('id, codigo, nome, ano, turno, serie, dados'),
      supabaseServer.from('agenda_grupos').select('id, dados'),
      getCachedActiveAlunos(),
    ])

    if (allTurmasRes.error || allGruposRes.error) {
      console.error('[syncTurmasToAgendaGrupos] Erro ao consultar dados:', allTurmasRes.error || allGruposRes.error)
      return
    }

    const allTurmas = allTurmasRes.data || []
    const existingRows = allGruposRes.data || []
    const rowsToUpsert: { id: string; dados: Record<string, any> }[] = []

    for (const rawT of turmasToSync) {
      if (!rawT || !rawT.id) continue
      const freshTurma = allTurmas.find((t: any) => String(t.id) === String(rawT.id)) || rawT
      const { row } = buildSyncedRowForTurma(freshTurma, existingRows, activeAlunos, allTurmas)
      rowsToUpsert.push(row)
      const idx = existingRows.findIndex((r: any) => String(r.id) === row.id)
      if (idx >= 0) existingRows[idx] = row
      else existingRows.push(row)
    }

    if (rowsToUpsert.length > 0) {
      const { error } = await supabaseServer.from('agenda_grupos').upsert(rowsToUpsert, { onConflict: 'id' })
      if (error) {
        console.error('[syncTurmasToAgendaGrupos] Erro no upsert:', error)
      }
    }

    invalidateTurmasCache()
    invalidateGruposCache()
  } catch (err) {
    console.error('[syncTurmasToAgendaGrupos] Erro inesperado:', err)
  }
}

/**
 * Remove automaticamente de `agenda_grupos` o grupo sincronizado de uma turma excluída na Gestão Escolar.
 */
export async function removeTurmaFromAgendaGrupos(turmaId: string): Promise<void> {
  const cleanId = String(turmaId || '').replace(/^sync-/, '').trim()
  if (!cleanId) return

  try {
    const { data: grupos, error } = await supabaseServer
      .from('agenda_grupos')
      .select('id, dados')

    if (error) {
      console.error('[removeTurmaFromAgendaGrupos] Erro ao consultar grupos:', error)
      return
    }

    const idsToDelete = (grupos || [])
      .filter((row: any) => {
        if (isEquipeGroupRow(row)) return false
        const syncTurmaId = getSyncTurmaIdFromGroupRow(row)
        return syncTurmaId === cleanId || String(row.id) === cleanId || String(row.id) === `sync-${cleanId}`
      })
      .map((row: any) => String(row.id))

    if (idsToDelete.length > 0) {
      const { error: delError } = await supabaseServer
        .from('agenda_grupos')
        .delete()
        .in('id', idsToDelete)
      if (delError) {
        console.error('[removeTurmaFromAgendaGrupos] Erro ao excluir grupos:', delError)
      }
    }

    invalidateTurmasCache()
    invalidateGruposCache()
  } catch (err) {
    console.error('[removeTurmaFromAgendaGrupos] Erro inesperado:', err)
  }
}

/**
 * Reconcilia completamente `agenda_grupos` com todas as turmas da Gestão Escolar (`turmas`):
 * - Cria grupos faltantes (separados por ID/ano, sem colisão entre anos)
 * - Atualiza nome, ano e alunosIds de grupos sincronizados preservando colaboradores/equipes/cor
 * - Remove grupos sincronizados órfãos cujas turmas foram excluídas na Gestão Escolar
 */
export async function reconcileAllTurmasToAgendaGrupos(options?: {
  ano?: string | number | null
  pruneOrphans?: boolean
}): Promise<{
  grupos: any[]
  syncedCount: number
  createdCount: number
  updatedCount: number
  removedOrphansCount: number
}> {
  const [allTurmasRes, allGruposRes, activeAlunos] = await Promise.all([
    supabaseServer.from('turmas').select('id, codigo, nome, ano, turno, serie, dados'),
    supabaseServer.from('agenda_grupos').select('id, dados'),
    getCachedActiveAlunos(),
  ])

  if (allTurmasRes.error) throw new Error(allTurmasRes.error.message)
  if (allGruposRes.error) throw new Error(allGruposRes.error.message)

  const allTurmas = allTurmasRes.data || []
  const existingRows = [...(allGruposRes.data || [])]

  const plan = computeReconciledAgendaGrupos({
    allTurmas,
    existingRows,
    activeAlunos,
    ano: options?.ano,
    pruneOrphans: options?.pruneOrphans,
  })

  if (allTurmas.length === 0) {
    const currentGrupos = plan.finalRows
      .map((r: any) => ({ id: r.id, ...(r.dados || {}) }))
      .sort(compareTurmasBySerie)
    return { grupos: currentGrupos, syncedCount: 0, createdCount: 0, updatedCount: 0, removedOrphansCount: 0 }
  }

  if (plan.idsToDelete.length > 0) {
    const { error: delError } = await supabaseServer
      .from('agenda_grupos')
      .delete()
      .in('id', plan.idsToDelete)
    if (delError) throw new Error(delError.message)
  }

  if (plan.rowsToUpsert.length > 0) {
    const { error: upsertError } = await supabaseServer
      .from('agenda_grupos')
      .upsert(plan.rowsToUpsert, { onConflict: 'id' })
    if (upsertError) throw new Error(upsertError.message)
  }

  invalidateTurmasCache()
  invalidateGruposCache()

  const { data: finalRows, error: finalErr } = await supabaseServer
    .from('agenda_grupos')
    .select('id, dados')
  if (finalErr) throw new Error(finalErr.message)

  const grupos = (finalRows || [])
    .map((r: any) => ({ id: r.id, ...(r.dados || {}) }))
    .sort(compareTurmasBySerie)

  return {
    grupos,
    syncedCount: plan.syncedCount,
    createdCount: plan.createdCount,
    updatedCount: plan.updatedCount,
    removedOrphansCount: plan.removedOrphansCount,
  }
}

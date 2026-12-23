import { isAlunoCursandoTurma, normalizeTurmaText } from './studentTurmaUtils'

const DEFAULT_COLORS = [
  '#4f46e5', '#7c3aed', '#ec4899', '#f43f5e', '#f97316',
  '#eab308', '#10b981', '#06b6d4', '#3b82f6', '#64748b',
]

export function isEquipeGroupRow(row: any): boolean {
  const dados = row?.dados || row || {}
  return Boolean(
    dados.isEquipeEscolar ||
    String(dados.ano || '').trim().toLowerCase() === 'equipe escolar'
  )
}

export function getSyncTurmaIdFromGroupRow(row: any): string {
  const dados = row?.dados || row || {}
  const syncRaw = dados.syncId || (String(row?.id || '').startsWith('sync-') ? String(row.id) : '')
  if (!syncRaw) return ''
  return String(syncRaw).replace(/^sync-/, '').trim()
}

function pickColorForTurma(turmaId: string): string {
  let hash = 0
  for (let i = 0; i < turmaId.length; i++) {
    hash = ((hash << 5) - hash) + turmaId.charCodeAt(i)
    hash |= 0
  }
  return DEFAULT_COLORS[Math.abs(hash) % DEFAULT_COLORS.length]
}

export function buildSyncedRowForTurma(
  turma: any,
  existingRows: any[],
  activeAlunos: any[],
  allTurmas: any[]
): { row: { id: string; dados: Record<string, any> }; isNew: boolean; replacedDuplicateIds: string[] } {
  const tId = String(turma.id).trim()
  const syncKey = `sync-${tId}`
  const tAnoStr = turma.ano !== undefined && turma.ano !== null ? String(turma.ano).trim() : ''
  const tNome = String(turma.nome || turma.dados?.nome || '').trim()
  const tNomeNorm = normalizeTurmaText(tNome)

  // 1. Prioridade absoluta: grupos já vinculados a esta turma via syncId / id
  const exactMatches = existingRows.filter(row => {
    if (!row || isEquipeGroupRow(row)) return false
    const gSync = String(row.dados?.syncId || '').trim()
    const gId = String(row.id || '').trim()
    return gSync === syncKey || gId === syncKey || gId === tId
  })

  // Se houver duplicatas antigas para o mesmo syncId, manter a que possui mais vínculos de colaboradores
  exactMatches.sort((a, b) => {
    const aScore = (Array.isArray(a.dados?.colaboradoresIds) ? a.dados.colaboradoresIds.length : 0) + (Array.isArray(a.dados?.equipesIds) ? a.dados.equipesIds.length : 0)
    const bScore = (Array.isArray(b.dados?.colaboradoresIds) ? b.dados.colaboradoresIds.length : 0) + (Array.isArray(b.dados?.equipesIds) ? b.dados.equipesIds.length : 0)
    return bScore - aScore
  })

  let existing = exactMatches[0] || null
  const replacedDuplicateIds = exactMatches.slice(1).map(r => String(r.id))

  // 2. Fallback apenas para grupos manuais sem syncId e do mesmo ano letivo (ou ambos sem ano)
  if (!existing && tNomeNorm) {
    existing = existingRows.find(row => {
      if (!row || isEquipeGroupRow(row)) return false
      if (getSyncTurmaIdFromGroupRow(row)) return false
      const gAnoStr = String(row.dados?.ano ?? '').trim()
      if (tAnoStr && gAnoStr !== tAnoStr) return false
      return normalizeTurmaText(row.dados?.nome) === tNomeNorm
    }) || null
  }

  const prevDados = existing?.dados || {}
  const alunosIds = (activeAlunos || [])
    .filter(a => isAlunoCursandoTurma(a, turma, turma.ano, allTurmas))
    .map(a => String(a.id))

  const row = {
    id: existing?.id ? String(existing.id) : globalThis.crypto.randomUUID(),
    dados: {
      ...prevDados,
      syncId: syncKey,
      nome: tNome,
      cor: prevDados.cor || pickColorForTurma(tId),
      alunosIds,
      colaboradoresIds: Array.isArray(prevDados.colaboradoresIds) ? prevDados.colaboradoresIds : [],
      equipesIds: Array.isArray(prevDados.equipesIds) ? prevDados.equipesIds : [],
      ano: tAnoStr,
      isGlobalAccess: Boolean(prevDados.isGlobalAccess),
      isEquipeEscolar: Boolean(prevDados.isEquipeEscolar),
    },
  }

  return { row, isNew: !existing, replacedDuplicateIds }
}

export interface ReconcileGruposResult {
  rowsToUpsert: { id: string; dados: Record<string, any> }[]
  idsToDelete: string[]
  finalRows: { id: string; dados: Record<string, any> }[]
  syncedCount: number
  createdCount: number
  updatedCount: number
  removedOrphansCount: number
}

/**
 * Pure reconciliation planner between ERP `turmas` and `agenda_grupos` rows.
 * Used by server reconciliation and unit tests.
 */
export function computeReconciledAgendaGrupos(params: {
  allTurmas: any[]
  existingRows: any[]
  activeAlunos: any[]
  ano?: string | number | null
  pruneOrphans?: boolean
}): ReconcileGruposResult {
  const { allTurmas, activeAlunos } = params
  const existingRows = [...(params.existingRows || [])]
  const anoFiltro = params.ano !== undefined && params.ano !== null && String(params.ano).trim() !== '' && String(params.ano).trim() !== 'Equipe Escolar'
    ? String(params.ano).trim()
    : ''
  const pruneOrphans = params.pruneOrphans ?? true

  if (!Array.isArray(allTurmas) || allTurmas.length === 0) {
    return {
      rowsToUpsert: [],
      idsToDelete: [],
      finalRows: existingRows,
      syncedCount: 0,
      createdCount: 0,
      updatedCount: 0,
      removedOrphansCount: 0,
    }
  }

  const allTurmaIds = new Set(allTurmas.map((t: any) => String(t.id).trim()))
  const turmasToSync = anoFiltro
    ? allTurmas.filter((t: any) => String(t.ano || '').trim() === anoFiltro)
    : allTurmas

  const rowsToUpsert: { id: string; dados: Record<string, any> }[] = []
  const duplicateIdsToDelete = new Set<string>()
  let createdCount = 0
  let updatedCount = 0

  for (const t of turmasToSync) {
    const { row, isNew, replacedDuplicateIds } = buildSyncedRowForTurma(t, existingRows, activeAlunos, allTurmas)
    rowsToUpsert.push(row)
    replacedDuplicateIds.forEach(id => duplicateIdsToDelete.add(id))
    if (isNew) {
      createdCount++
      existingRows.push(row)
    } else {
      updatedCount++
      const idx = existingRows.findIndex((r: any) => String(r.id) === row.id)
      if (idx >= 0) existingRows[idx] = row
    }
  }

  const orphanIdsToDelete: string[] = []
  if (pruneOrphans) {
    for (const row of existingRows) {
      if (!row || isEquipeGroupRow(row)) continue
      const syncTurmaId = getSyncTurmaIdFromGroupRow(row)
      if (!syncTurmaId) continue // Grupo manual: nunca remover automaticamente
      if (allTurmaIds.has(syncTurmaId)) continue
      const rowAno = String(row.dados?.ano || '').trim()
      if (anoFiltro && rowAno && rowAno !== anoFiltro) continue
      orphanIdsToDelete.push(String(row.id))
    }
  }

  const idsToDelete = Array.from(new Set([...orphanIdsToDelete, ...Array.from(duplicateIdsToDelete)]))
  const deleteSet = new Set(idsToDelete)
  const finalRows = existingRows.filter(r => r && !deleteSet.has(String(r.id)))

  return {
    rowsToUpsert,
    idsToDelete,
    finalRows,
    syncedCount: rowsToUpsert.length,
    createdCount,
    updatedCount,
    removedOrphansCount: orphanIdsToDelete.length,
  }
}

export interface CopyCollaboratorsResult {
  updatedGrupos: any[]
  copiedLinksCount: number
  updatedGroupsCount: number
  matchedTurmasCount: number
  unmatchedSourceTurmas: string[]
}

/**
 * Copia vínculos de colaboradores (`colaboradoresIds`) das turmas de um ano letivo de origem
 * para as turmas correspondentes (por nome normalizado) de um ano letivo de destino.
 * Nunca altera grupos de outros anos nem grupos de Equipe Escolar.
 */
export function copyCollaboratorsBetweenYears(params: {
  grupos: any[]
  sourceAno: string
  targetAno: string
  mode?: 'merge' | 'replace'
  collaboratorIds?: string[]
}): CopyCollaboratorsResult {
  const { grupos, sourceAno, targetAno, mode = 'merge', collaboratorIds } = params
  const srcAnoStr = String(sourceAno || '').trim()
  const dstAnoStr = String(targetAno || '').trim()

  if (!Array.isArray(grupos) || !srcAnoStr || !dstAnoStr || srcAnoStr === dstAnoStr) {
    return {
      updatedGrupos: grupos || [],
      copiedLinksCount: 0,
      updatedGroupsCount: 0,
      matchedTurmasCount: 0,
      unmatchedSourceTurmas: [],
    }
  }

  const filterColabSet = Array.isArray(collaboratorIds) && collaboratorIds.length > 0
    ? new Set(collaboratorIds.map(String))
    : null

  const isAcademicGroupOfYear = (g: any, ano: string) => {
    if (!g) return false
    const isEq = Boolean(g.isEquipeEscolar || g.dados?.isEquipeEscolar || String(g.ano ?? g.dados?.ano ?? '').trim().toLowerCase() === 'equipe escolar')
    if (isEq) return false
    return String(g.ano ?? g.dados?.ano ?? '').trim() === ano
  }

  const sourceGroups = grupos.filter(g => isAcademicGroupOfYear(g, srcAnoStr))
  const targetByName = new Map<string, any>()
  grupos.forEach(g => {
    if (!isAcademicGroupOfYear(g, dstAnoStr)) return
    const key = normalizeTurmaText(g.nome ?? g.dados?.nome)
    if (key && !targetByName.has(key)) {
      targetByName.set(key, g)
    }
  })

  const desiredTargetColabsById = new Map<string, string[]>()
  if (mode === 'replace') {
    grupos.forEach(g => {
      if (!isAcademicGroupOfYear(g, dstAnoStr)) return
      const current = Array.isArray(g.colaboradoresIds) ? g.colaboradoresIds.map(String) : []
      if (filterColabSet) {
        desiredTargetColabsById.set(String(g.id), current.filter((cid: string) => !filterColabSet.has(cid)))
      } else {
        desiredTargetColabsById.set(String(g.id), [])
      }
    })
  }

  let copiedLinksCount = 0
  let matchedTurmasCount = 0
  const unmatchedSourceTurmas: string[] = []
  const touchedGroupIds = new Set<string>()

  for (const src of sourceGroups) {
    const rawColabs: string[] = Array.isArray(src.colaboradoresIds) ? src.colaboradoresIds.map(String) : []
    const colabsToCopy = filterColabSet ? rawColabs.filter(cid => filterColabSet.has(cid)) : rawColabs
    if (colabsToCopy.length === 0) continue

    const key = normalizeTurmaText(src.nome ?? src.dados?.nome)
    const target = key ? targetByName.get(key) : null
    if (!target) {
      if (src.nome) unmatchedSourceTurmas.push(String(src.nome))
      continue
    }

    matchedTurmasCount++
    const targetId = String(target.id)
    const baseColabs = desiredTargetColabsById.has(targetId)
      ? desiredTargetColabsById.get(targetId)!
      : (Array.isArray(target.colaboradoresIds) ? target.colaboradoresIds.map(String) : [])

    const mergedSet = new Set<string>(baseColabs)
    let addedHere = 0
    for (const cid of colabsToCopy) {
      if (!mergedSet.has(cid)) {
        mergedSet.add(cid)
        addedHere++
      }
    }
    desiredTargetColabsById.set(targetId, Array.from(mergedSet))
    copiedLinksCount += mode === 'replace' ? colabsToCopy.length : addedHere
    touchedGroupIds.add(targetId)
  }

  let updatedGroupsCount = 0
  const updatedGrupos = grupos.map(g => {
    const gId = String(g.id)
    if (!desiredTargetColabsById.has(gId)) return g
    const nextColabs = desiredTargetColabsById.get(gId)!
    const prevColabs = Array.isArray(g.colaboradoresIds) ? g.colaboradoresIds.map(String) : []
    if (JSON.stringify(prevColabs) !== JSON.stringify(nextColabs) || touchedGroupIds.has(gId)) {
      if (JSON.stringify(prevColabs) !== JSON.stringify(nextColabs)) updatedGroupsCount++
      return { ...g, colaboradoresIds: nextColabs }
    }
    return g
  })

  return {
    updatedGrupos,
    copiedLinksCount,
    updatedGroupsCount,
    matchedTurmasCount,
    unmatchedSourceTurmas,
  }
}

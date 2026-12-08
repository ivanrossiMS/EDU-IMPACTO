export interface ComunicadoCurtida {
  user_id: string
  user_name: string
  user_type?: 'responsavel' | 'aluno' | 'colaborador' | 'admin'
  aluno_id?: string | null
  created_at: string
}

export function normalizeCurtidasList(raw: unknown): ComunicadoCurtida[] {
  if (!Array.isArray(raw)) return []
  const byUser = new Map<string, ComunicadoCurtida>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const obj = item as Record<string, any>
    const uid = String(obj.user_id || '').trim()
    if (!uid) continue
    byUser.set(uid, {
      user_id: uid,
      user_name: String(obj.user_name || 'Usuário').trim() || 'Usuário',
      user_type: obj.user_type || undefined,
      aluno_id: obj.aluno_id ? String(obj.aluno_id) : null,
      created_at: String(obj.created_at || new Date().toISOString()),
    })
  }
  return Array.from(byUser.values())
}

export function mergeCurtidasLists(...lists: unknown[]): ComunicadoCurtida[] {
  const byUser = new Map<string, ComunicadoCurtida>()
  for (const rawList of lists) {
    for (const entry of normalizeCurtidasList(rawList)) {
      const existing = byUser.get(entry.user_id)
      if (!existing || entry.created_at > existing.created_at) {
        byUser.set(entry.user_id, entry)
      }
    }
  }
  return Array.from(byUser.values())
}

export function buildCandidateViewerIds(rawIds: Iterable<string | null | undefined>): Set<string> {
  const idSet = new Set<string>()
  for (const id of rawIds) {
    const trimmed = String(id || '').trim()
    if (!trimmed) continue
    idSet.add(trimmed.toLowerCase())
    const clean = trimmed.replace(/^(a_|f_|_ALU|_)/i, '').trim().toLowerCase()
    if (clean) idSet.add(clean)
  }
  return idSet
}

export function isCurtidaFromViewer(entry: ComunicadoCurtida, candidateIdSet: Set<string>): boolean {
  if (!entry?.user_id || candidateIdSet.size === 0) return false
  const cid = entry.user_id.trim().toLowerCase()
  const cleanCid = cid.replace(/^(a_|f_|_ALU|_)/i, '').trim()
  return candidateIdSet.has(cid) || (Boolean(cleanCid) && candidateIdSet.has(cleanCid))
}

export function getComunicadoCurtidasCount(comunicado: any): number {
  if (!comunicado || typeof comunicado !== 'object') return 0
  const directList = Array.isArray(comunicado.curtidas)
    ? comunicado.curtidas
    : (Array.isArray(comunicado.dados?.curtidas) ? comunicado.dados.curtidas : null)
  const listLen = directList ? normalizeCurtidasList(directList).length : 0
  const explicitCount = typeof comunicado.curtidas_count === 'number'
    ? comunicado.curtidas_count
    : (typeof comunicado.dados?.curtidas_count === 'number' ? comunicado.dados.curtidas_count : null)
  if (explicitCount !== null) {
    return Math.max(explicitCount, listLen)
  }
  return listLen
}

export function hasViewerLikedComunicado(comunicado: any, rawCandidateIds: Iterable<string | null | undefined>): boolean {
  if (!comunicado || typeof comunicado !== 'object') return false
  if (typeof comunicado.curtido_por_mim === 'boolean') {
    return comunicado.curtido_por_mim
  }
  const idSet = buildCandidateViewerIds(rawCandidateIds)
  if (idSet.size === 0) return false
  const list = normalizeCurtidasList(comunicado.curtidas ?? comunicado.dados?.curtidas)
  return list.some(entry => isCurtidaFromViewer(entry, idSet))
}

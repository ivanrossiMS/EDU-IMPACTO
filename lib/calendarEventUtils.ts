export const EVENTO_DESCRICAO_MAX_LENGTH = 1000

/**
 * Normalizes a calendar event row received from Supabase Realtime or API payloads
 * so nested `dados` properties and snake_case columns are consistently exposed.
 */
export function normalizeCalendarEvent<T extends Record<string, any>>(row: T): T {
  if (!row || typeof row !== 'object') return row
  const rawDados = row.dados && typeof row.dados === 'object' ? { ...row.dados } : {}
  delete rawDados.dados

  return {
    ...rawDados,
    ...row,
    dados: rawDados,
    descricao: row.descricao ?? rawDados.descricao ?? '',
    horaInicio: row.horaInicio ?? row.hora_inicio ?? rawDados.horaInicio ?? rawDados.hora_inicio ?? '',
    horaFim: row.horaFim ?? row.hora_fim ?? rawDados.horaFim ?? rawDados.hora_fim ?? '',
    criadoPor: row.criadoPor ?? row.criado_por ?? rawDados.criadoPor ?? rawDados.criado_por ?? '',
  } as T
}

/**
 * Sanitizes an optional event description before persistence.
 */
export function sanitizeEventDescription(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, EVENTO_DESCRICAO_MAX_LENGTH)
}

export function normalizeVisibilityText(val: unknown): string {
  return String(val ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export interface ExclusiveEventUserTarget {
  nome: string
  id: string
  email: string
}

/**
 * Returns the exclusive target user if the event was restricted to a single user
 * ("Usuário do sistema"), or null if the event uses group/class/institution visibility.
 */
export function getEventExclusiveUser(ev: any): ExclusiveEventUserTarget | null {
  if (!ev || typeof ev !== 'object') return null
  const dados = ev.dados && typeof ev.dados === 'object' ? ev.dados : {}
  const rawNome = String(ev.visibilidadeUsuario ?? dados.visibilidadeUsuario ?? '').trim()
  const rawId = String(ev.visibilidadeUsuarioId ?? dados.visibilidadeUsuarioId ?? '').trim()
  const rawEmail = String(ev.visibilidadeUsuarioEmail ?? dados.visibilidadeUsuarioEmail ?? '').trim().toLowerCase()

  const nomeNorm = normalizeVisibilityText(rawNome)
  const hasValidNome = Boolean(nomeNorm && nomeNorm !== 'todos')
  if (!hasValidNome && !rawId && !rawEmail) return null

  return {
    nome: hasValidNome ? rawNome : '',
    id: rawId,
    email: rawEmail,
  }
}

/**
 * Strictly checks if `user` matches an event's exclusive target user.
 * Prefers exact ID / email matching and falls back to exact normalized full-name equality
 * (never substring `.includes()` matching, which leaks events across users with similar names).
 */
export function matchesExclusiveUser(ev: any, user: any): boolean {
  const target = getEventExclusiveUser(ev)
  if (!target || !user || typeof user !== 'object') return false

  const userIds = new Set(
    [
      user.id,
      user.auth_id,
      user.authId,
      user.uid_legacy,
      user.dados?.auth_id,
      user.dados?.user_id,
      user.dados?.colaborador_id,
    ]
      .filter(Boolean)
      .map((v) => String(v).trim())
  )

  if (target.id && userIds.has(target.id)) {
    return true
  }

  const userEmail = String(user.email || '').trim().toLowerCase()
  if (target.email && userEmail && target.email === userEmail) {
    return true
  }

  const targetNomeNorm = normalizeVisibilityText(target.nome)
  const userNomeNorm = normalizeVisibilityText(user.nome)
  if (targetNomeNorm && userNomeNorm && targetNomeNorm === userNomeNorm) {
    // If target has an explicit ID and user also has IDs that don't match, still avoid cross-matching homonyms
    if (target.id && userIds.size > 0) {
      return false
    }
    return true
  }

  return false
}

/**
 * Checks whether `user` is allowed to see `ev` considering exclusive-user restrictions.
 * Non-exclusive events always return `true`.
 */
export function canUserViewExclusiveEvent(
  ev: any,
  user: any,
  options?: { allowCreator?: boolean }
): boolean {
  const target = getEventExclusiveUser(ev)
  if (!target) return true
  if (matchesExclusiveUser(ev, user)) return true

  if (options?.allowCreator && user && typeof user === 'object') {
    const dados = ev.dados && typeof ev.dados === 'object' ? ev.dados : {}
    const creatorId = String(ev.usuarioId ?? dados.usuarioId ?? '').trim()
    const userIds = [user.id, user.auth_id, user.authId, user.dados?.auth_id].filter(Boolean).map(String)
    if (creatorId && userIds.includes(creatorId)) return true

    const creatorNomeNorm = normalizeVisibilityText(ev.criadoPor ?? ev.criado_por ?? dados.usuarioNome)
    const userNomeNorm = normalizeVisibilityText(user.nome)
    if (creatorNomeNorm && userNomeNorm && creatorNomeNorm === userNomeNorm) return true
  }

  return false
}

/**
 * Generates a short deterministic alphanumeric key for a list of event IDs,
 * keeping OneSignal collapse IDs and push log item_ids compact and collision-free.
 */
export function hashEventIdsKey(eventIds: Array<string | number>): string {
  const normalized = Array.from(new Set((eventIds || []).map((id) => String(id).trim()).filter(Boolean))).sort()
  if (normalized.length === 0) return 'empty'
  if (normalized.length === 1) {
    const cleanSingle = normalized[0].replace(/[^a-zA-Z0-9_-]/g, '')
    if (cleanSingle.length > 0 && cleanSingle.length <= 24) return cleanSingle
  }
  const input = normalized.join('|')
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `${normalized.length}x${(hash >>> 0).toString(36)}`
}

/**
 * Groups collaborator target IDs by the exact set of events they should receive,
 * so different groups/classes on the same day never block or leak titles into each other.
 */
export function groupColabEventsByEventSet<T extends { id?: any }>(
  entries: Array<{ event: T; colabIds: string[] }>
): Array<{ groupKey: string; colabIds: string[]; events: T[] }> {
  const colabToEvents = new Map<string, Map<string, T>>()

  for (const { event, colabIds } of entries) {
    if (!event || !Array.isArray(colabIds) || colabIds.length === 0) continue
    const evId = String(event.id || '')
    if (!evId) continue
    for (const rawId of colabIds) {
      const cId = String(rawId || '').trim()
      if (!cId) continue
      let evMap = colabToEvents.get(cId)
      if (!evMap) {
        evMap = new Map<string, T>()
        colabToEvents.set(cId, evMap)
      }
      if (!evMap.has(evId)) evMap.set(evId, event)
    }
  }

  const buckets = new Map<string, { groupKey: string; colabIds: Set<string>; events: T[] }>()
  for (const [cId, evMap] of colabToEvents.entries()) {
    const events = Array.from(evMap.values())
    const groupKey = hashEventIdsKey(events.map((e) => String(e.id || '')))
    let bucket = buckets.get(groupKey)
    if (!bucket) {
      bucket = { groupKey, colabIds: new Set<string>(), events }
      buckets.set(groupKey, bucket)
    }
    bucket.colabIds.add(cId)
  }

  return Array.from(buckets.values()).map((b) => ({
    groupKey: b.groupKey,
    colabIds: Array.from(b.colabIds),
    events: b.events,
  }))
}

export type MomentoResendScope = 'all' | 'group' | 'member'

export const MOMENTO_RESEND_COOLDOWN_MS = 15_000

const MANAGEMENT_ROLES = [
  'administrador',
  'administrador master',
  'admin',
  'master',
  'gestor',
  'diretor',
  'diretora',
  'diretor geral',
  'diretora geral',
  'direção',
  'direcao',
  'coordenador',
  'coordenadora',
  'coordenação',
  'coordenacao',
  'coordenador(a) pedagógico(a)',
]

export function isManagementStaffRole(perfil?: any, cargo?: any): boolean {
  const lowerPerfil = String(perfil || '').toLowerCase().trim()
  const lowerCargo = String(cargo || '').toLowerCase().trim()
  return MANAGEMENT_ROLES.some(r => lowerPerfil.includes(r) || lowerCargo.includes(r))
}

export function canStaffManageMomentoResend(params: {
  user?: any
  dbUser?: any
  perfil?: any
  cargo?: any
  momentoDados?: any
}): boolean {
  const { user, dbUser, perfil, cargo, momentoDados } = params
  if (
    isManagementStaffRole(
      perfil || dbUser?.perfil || user?.perfil || user?.user_metadata?.perfil,
      cargo || dbUser?.cargo || user?.cargo || user?.user_metadata?.cargo
    )
  ) {
    return true
  }

  const myCandidateIds = new Set<string>(
    [
      user?.id ? String(user.id) : null,
      user?.auth_id ? String(user.auth_id) : null,
      user?.uid_legacy ? String(user.uid_legacy) : null,
      user?.colaborador_id ? String(user.colaborador_id) : null,
      user?.system_user_id ? String(user.system_user_id) : null,
      dbUser?.id ? String(dbUser.id) : null,
      dbUser?.auth_id ? String(dbUser.auth_id) : null,
      user?.user_metadata?.colaborador_id ? String(user.user_metadata.colaborador_id) : null,
      user?.user_metadata?.system_user_id ? String(user.user_metadata.system_user_id) : null,
      dbUser?.dados?.colaborador_id ? String(dbUser.dados.colaborador_id) : null,
    ].filter(Boolean) as string[]
  )

  const myNames = new Set<string>(
    [dbUser?.nome, user?.user_metadata?.nome, user?.nome]
      .filter(Boolean)
      .map((n: any) => String(n).trim().toLowerCase())
  )

  const momAuthorId = momentoDados?.authorId || momentoDados?.criadoPorId
  const momAuthorName = momentoDados?.author || momentoDados?.autor

  if (momAuthorId && myCandidateIds.has(String(momAuthorId))) return true
  if (momAuthorName && myNames.has(String(momAuthorName).trim().toLowerCase())) return true
  return false
}

export function stripDisambiguationYearSuffix(name: string): string {
  return String(name || '').replace(/\s+\(\d{4}\)$/, '').trim()
}

export function buildMomentoResendScopeKey(payload: {
  scope: MomentoResendScope
  groupId?: string
  groupName?: string
  memberKind?: 'aluno' | 'colaborador'
  memberId?: string
}): string {
  if (payload.scope === 'all') return 'all'
  if (payload.scope === 'group') {
    const idOrName = String(payload.groupId || payload.groupName || '').trim().toLowerCase()
    return `group:${idOrName}`
  }
  const mId = String(payload.memberId || '').trim().toLowerCase()
  return `member:${payload.memberKind || 'aluno'}:${mId}`
}

export function computeMomentoResendCooldownSeconds(
  history: any[],
  scopeKey: string,
  nowMs = Date.now()
): number {
  if (!Array.isArray(history) || !scopeKey) return 0
  const lastMatch = history.find(h => h?.scopeKey === scopeKey)
  if (!lastMatch?.sentAt) return 0
  const sentAtMs = new Date(lastMatch.sentAt).getTime()
  if (isNaN(sentAtMs)) return 0
  const elapsed = nowMs - sentAtMs
  if (elapsed < 0 || elapsed >= MOMENTO_RESEND_COOLDOWN_MS) return 0
  return Math.ceil((MOMENTO_RESEND_COOLDOWN_MS - elapsed) / 1000)
}

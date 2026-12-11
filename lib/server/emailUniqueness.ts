export type EmailConflictEntityType =
  | 'aluno'
  | 'responsavel'
  | 'colaborador'
  | 'mantenedor'
  | 'auth'

export interface EmailConflictExclude {
  alunoId?: string | null
  responsavelId?: string | null
  systemUserId?: string | null
  funcionarioId?: string | null
  mantenedorId?: string | null
  authUserId?: string | null
}

export interface EmailConflictResult {
  conflict: boolean
  entityType?: EmailConflictEntityType
  entityId?: string
  entityName?: string
  message?: string
}

export interface EmailConflictDeps {
  adminClient?: any
  findAuthByEmail?: (email: string) => Promise<any>
}

export function normalizeEmail(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().toLowerCase()
}

export function isValidRealEmail(email: string): boolean {
  const clean = normalizeEmail(email)
  return Boolean(
    clean &&
      /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean) &&
      !clean.endsWith('@impactoedu.local')
  )
}

export function extractStudentEmail(student: any): string {
  if (!student || typeof student !== 'object') return ''
  const candidates = [
    student.email,
    student.dados?.email,
    student.dados?.emailAluno,
    student.dados?.email_aluno,
  ]
  for (const c of candidates) {
    const norm = normalizeEmail(c)
    if (norm) return norm
  }
  return ''
}

export function extractResponsavelEmail(resp: any): string {
  if (!resp || typeof resp !== 'object') return ''
  const candidates = [resp.email, resp.dados?.email]
  for (const c of candidates) {
    const norm = normalizeEmail(c)
    if (norm) return norm
  }
  return ''
}

function rowMatchesExactEmail(cleanEmail: string, candidates: unknown[]): boolean {
  return candidates.some((c) => normalizeEmail(c) === cleanEmail)
}

function sameId(a: unknown, b: unknown): boolean {
  const sa = String(a ?? '').trim()
  const sb = String(b ?? '').trim()
  return Boolean(sa && sb && sa === sb)
}

/**
 * Verifica se o e-mail informado já está vinculado a qualquer aluno, responsável,
 * colaborador (system_users/funcionarios), mantenedor ou conta do Supabase Auth.
 */
export async function findEmailConflict(
  rawEmail: string,
  exclude: EmailConflictExclude = {},
  deps: EmailConflictDeps = {}
): Promise<EmailConflictResult> {
  const cleanEmail = normalizeEmail(rawEmail)
  if (!cleanEmail) return { conflict: false }

  const needsAdminMod = !deps.adminClient || !deps.findAuthByEmail
  const adminMod = needsAdminMod ? await import('./supabaseAdminSingleton') : null
  const admin = deps.adminClient ?? adminMod!.getAdminClient()
  const lookupAuth = deps.findAuthByEmail ?? adminMod!.findAuthUserByEmail
  const safeFilter = cleanEmail.replace(/["\\]/g, '')

  const [alunosRes, respsRes, sysUsersRes, funcsRes, mantRes] = await Promise.all([
    admin
      .from('alunos')
      .select('id, nome, email, dados')
      .or(
        `email.ilike."${safeFilter}",dados->>email.ilike."${safeFilter}",dados->>emailAluno.ilike."${safeFilter}",dados->>email_aluno.ilike."${safeFilter}"`
      )
      .limit(10)
      .then((r: any) => r, () => ({ data: [] })),
    admin
      .from('responsaveis')
      .select('id, nome, email, auth_id, dados')
      .or(`email.ilike."${safeFilter}",dados->>email.ilike."${safeFilter}"`)
      .limit(10)
      .then((r: any) => r, () => ({ data: [] })),
    admin
      .from('system_users')
      .select('id, auth_id, nome, email, dados')
      .or(`email.ilike."${safeFilter}",dados->>email.ilike."${safeFilter}"`)
      .limit(10)
      .then((r: any) => r, () => ({ data: [] })),
    admin
      .from('funcionarios')
      .select('id, nome, email, dados')
      .or(`email.ilike."${safeFilter}",dados->>email.ilike."${safeFilter}"`)
      .limit(10)
      .then((r: any) => r, () => ({ data: [] })),
    admin
      .from('mantenedores')
      .select('id, nome, email')
      .ilike('email', safeFilter)
      .limit(10)
      .then((r: any) => r, () => ({ data: [] })),
  ])

  for (const row of alunosRes?.data || []) {
    if (sameId(row?.id, exclude.alunoId)) continue
    if (
      rowMatchesExactEmail(cleanEmail, [
        row?.email,
        row?.dados?.email,
        row?.dados?.emailAluno,
        row?.dados?.email_aluno,
      ])
    ) {
      return {
        conflict: true,
        entityType: 'aluno',
        entityId: String(row.id),
        entityName: row.nome || undefined,
        message:
          'Este e-mail já está vinculado a outro aluno cadastrado. Informe um novo e-mail.',
      }
    }
  }

  for (const row of respsRes?.data || []) {
    if (sameId(row?.id, exclude.responsavelId)) continue
    if (rowMatchesExactEmail(cleanEmail, [row?.email, row?.dados?.email])) {
      return {
        conflict: true,
        entityType: 'responsavel',
        entityId: String(row.id),
        entityName: row.nome || undefined,
        message:
          'Este e-mail já está vinculado a um responsável cadastrado. Informe um novo e-mail.',
      }
    }
  }

  for (const row of sysUsersRes?.data || []) {
    if (
      sameId(row?.id, exclude.systemUserId) ||
      (exclude.authUserId && sameId(row?.auth_id, exclude.authUserId))
    ) {
      continue
    }
    if (rowMatchesExactEmail(cleanEmail, [row?.email, row?.dados?.email])) {
      return {
        conflict: true,
        entityType: 'colaborador',
        entityId: String(row.id),
        entityName: row.nome || undefined,
        message:
          'Este e-mail já está vinculado a um colaborador cadastrado. Informe um novo e-mail.',
      }
    }
  }

  for (const row of funcsRes?.data || []) {
    if (sameId(row?.id, exclude.funcionarioId)) continue
    if (rowMatchesExactEmail(cleanEmail, [row?.email, row?.dados?.email])) {
      return {
        conflict: true,
        entityType: 'colaborador',
        entityId: String(row.id),
        entityName: row.nome || undefined,
        message:
          'Este e-mail já está vinculado a um colaborador cadastrado. Informe um novo e-mail.',
      }
    }
  }

  for (const row of mantRes?.data || []) {
    if (sameId(row?.id, exclude.mantenedorId)) continue
    if (rowMatchesExactEmail(cleanEmail, [row?.email])) {
      return {
        conflict: true,
        entityType: 'mantenedor',
        entityId: String(row.id),
        entityName: row.nome || undefined,
        message:
          'Este e-mail já está vinculado a um mantenedor cadastrado. Informe um novo e-mail.',
      }
    }
  }

  let authUser: any = await lookupAuth(cleanEmail).catch(() => null)
  if (authUser && admin?.auth?.admin?.getUserById) {
    try {
      const { data: liveData } = await admin.auth.admin.getUserById(authUser.id)
      const liveUser = liveData?.user
      if (!liveUser || normalizeEmail(liveUser.email) !== cleanEmail) {
        authUser = null
      } else {
        authUser = liveUser
      }
    } catch {
      // Se falhar a confirmação ao vivo por erro transitório, mantém o resultado do lookup
    }
  }

  if (authUser) {
    const isExcludedAuth =
      sameId(authUser.id, exclude.authUserId) ||
      (Boolean(exclude.alunoId) &&
        sameId(
          authUser.user_metadata?.aluno_id || authUser.app_metadata?.aluno_id,
          exclude.alunoId
        ) &&
        !authUser.user_metadata?.responsavel_id &&
        !authUser.user_metadata?.colaborador_id &&
        !authUser.user_metadata?.system_user_id) ||
      (Boolean(exclude.responsavelId) &&
        sameId(
          authUser.user_metadata?.responsavel_id ||
            authUser.app_metadata?.responsavel_id,
          exclude.responsavelId
        ) &&
        !authUser.user_metadata?.aluno_id &&
        !authUser.user_metadata?.colaborador_id &&
        !authUser.user_metadata?.system_user_id) ||
      (Boolean(exclude.systemUserId) &&
        sameId(
          authUser.user_metadata?.system_user_id ||
            authUser.user_metadata?.colaborador_id ||
            authUser.app_metadata?.system_user_id,
          exclude.systemUserId
        ))

    if (!isExcludedAuth) {
      return {
        conflict: true,
        entityType: 'auth',
        entityId: String(authUser.id),
        message:
          'Este e-mail já está vinculado a uma conta de acesso no sistema. Informe um novo e-mail.',
      }
    }
  }

  return { conflict: false }
}

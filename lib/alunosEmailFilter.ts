export type EmailFilterValue = 'todos' | 'com_email' | 'sem_email'

const INVALID_EMAIL_PLACEHOLDERS = new Set([
  'null',
  'undefined',
  'n/a',
  'na',
  'nenhum',
  'none',
  '-',
  'sem email',
  'sem e-mail',
])

/**
 * Checks whether a raw email field contains a non-empty, non-placeholder address.
 */
export function hasValidEmail(val: unknown): boolean {
  if (typeof val !== 'string') return false
  const trimmed = val.trim()
  if (!trimmed) return false
  return !INVALID_EMAIL_PLACEHOLDERS.has(trimmed.toLowerCase())
}

/**
 * Normalizes query parameter values for email presence filters.
 */
export function normalizeEmailFilter(val: string | null | undefined): EmailFilterValue {
  if (val === 'com_email' || val === 'sem_email') return val
  return 'todos'
}

/**
 * Returns true when a student row has an email in any supported column or JSONB field.
 */
export function hasStudentEmail(row: any): boolean {
  if (!row) return false
  const d = row.dados || {}
  return [
    row.email,
    row.dados_email,
    row.dados_email_aluno,
    row.dados_email_aluno_snake,
    d.email,
    d.emailAluno,
    d.email_aluno,
  ].some(hasValidEmail)
}

/**
 * Collects all normalized identifiers that can match `aluno_responsavel.aluno_id`.
 */
export function getStudentRefKeys(row: any): string[] {
  if (!row) return []
  const d = row.dados || {}
  return Array.from(
    new Set(
      [
        row.id,
        row.matricula,
        row.codigo,
        row.dados_codigo,
        row.dados_id,
        row.dados_matricula,
        d.codigo,
        d.id,
        d.matricula,
        row.matricula ? String(row.matricula) : null,
        row.codigo ? String(row.codigo) : null,
        d.codigo ? String(d.codigo) : null,
      ]
        .filter(Boolean)
        .map((v) => String(v).trim())
    )
  )
}

export interface LinkedResponsavelEmailInfo {
  id?: any
  nome?: any
  email?: any
  dados_email?: any
  dados?: { email?: any } | null
}

/**
 * Returns true when at least one guardian associated with the student has a valid email.
 * Linked rows in `responsaveis` take precedence over legacy embedded/direct JSON fields.
 */
export function hasGuardianEmail(
  row: any,
  linkedResponsaveisForStudent: LinkedResponsavelEmailInfo[] = []
): boolean {
  const validLinked = (linkedResponsaveisForStudent || []).filter(
    (r) => r && (r.id || (typeof r.nome === 'string' && r.nome.trim() !== ''))
  )

  if (validLinked.length > 0) {
    return validLinked.some(
      (r) =>
        hasValidEmail(r.email) ||
        hasValidEmail(r.dados_email) ||
        hasValidEmail(r.dados?.email)
    )
  }

  const d = row?.dados || {}
  const jsonResps = [
    ...(Array.isArray(row?.responsaveis) ? row.responsaveis : []),
    ...(Array.isArray(row?.dados_responsaveis) ? row.dados_responsaveis : []),
    ...(Array.isArray(d.responsaveis) ? d.responsaveis : []),
    ...(Array.isArray(row?.outrosResponsaveis) ? row.outrosResponsaveis : []),
    ...(Array.isArray(row?.dados_outros_responsaveis) ? row.dados_outros_responsaveis : []),
    ...(Array.isArray(d.outrosResponsaveis) ? d.outrosResponsaveis : []),
    ...(Array.isArray(row?.responsaveisOutros) ? row.responsaveisOutros : []),
    ...(Array.isArray(row?.dados_responsaveis_outros) ? row.dados_responsaveis_outros : []),
    ...(Array.isArray(d.responsaveisOutros) ? d.responsaveisOutros : []),
  ]

  if (
    jsonResps.some(
      (j: any) =>
        j &&
        typeof j === 'object' &&
        (hasValidEmail(j.email) || hasValidEmail(j.dados?.email))
    )
  ) {
    return true
  }

  return [
    row?.email_responsavel,
    row?.dados_email_resp,
    row?.dados_email_resp_snake,
    row?.dados_email_resp_fin,
    row?.dados_email_resp_fin_snake,
    row?.dados_email_resp_ped,
    row?.dados_email_resp_ped_snake,
    d.emailResponsavel,
    d.email_responsavel,
    d.emailResponsavelFinanceiro,
    d.email_responsavel_financeiro,
    d.emailResponsavelPedagogico,
    d.email_responsavel_pedagogico,
  ].some(hasValidEmail)
}

/**
 * Evaluates both student-email and guardian-email filter criteria for a student row.
 */
export function matchesEmailFilters(
  row: any,
  linkedResponsaveisForStudent: LinkedResponsavelEmailInfo[],
  emailAluno: EmailFilterValue,
  emailResponsavel: EmailFilterValue
): boolean {
  if (emailAluno !== 'todos') {
    const alunoHasEmail = hasStudentEmail(row)
    if (emailAluno === 'com_email' && !alunoHasEmail) return false
    if (emailAluno === 'sem_email' && alunoHasEmail) return false
  }

  if (emailResponsavel !== 'todos') {
    const respHasEmail = hasGuardianEmail(row, linkedResponsaveisForStudent)
    if (emailResponsavel === 'com_email' && !respHasEmail) return false
    if (emailResponsavel === 'sem_email' && respHasEmail) return false
  }

  return true
}

export const INACTIVE_STUDENT_STATUSES = new Set([
  'inativo',
  'transferido',
  'cancelado',
  'evadido',
  'trancado',
  'desistente',
])

export function isStudentEligibleForSaudacao(status: unknown): boolean {
  const norm = String(status || '').trim().toLowerCase()
  if (!norm) return true
  return !INACTIVE_STUDENT_STATUSES.has(norm)
}

export function cleanSaudacaoStudentId(rawId: unknown): string {
  return String(rawId || '')
    .trim()
    .replace(/^(a_|_ALU)/i, '')
    .trim()
}

export function formatResponsaveisLabel(names: string[]): string {
  const clean = Array.from(
    new Set(
      (names || [])
        .map(n => String(n || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
    )
  )
  if (clean.length === 0) return 'Família'
  if (clean.length === 1) return clean[0]
  if (clean.length === 2) return `${clean[0]} e ${clean[1]}`
  return `${clean.slice(0, -1).join(', ')} e ${clean[clean.length - 1]}`
}

export function applySaudacaoTemplateVars(
  template: string,
  vars: {
    nomeAluno?: string | null
    nomeResponsavel?: string | null
    turma?: string | null
    anoLetivo?: string | null
  }
): string {
  const nomeAlunoStr = String(vars.nomeAluno || '').trim() || 'Aluno(a)'
  const nomeRespStr = String(vars.nomeResponsavel || '').trim() || 'Família'
  const turmaStr = String(vars.turma || '').trim() || 'sua turma'
  const anoStr = String(vars.anoLetivo || '').trim() || new Date().getFullYear().toString()

  return String(template || '')
    .replace(/{nome_aluno}/g, nomeAlunoStr)
    .replace(/{nome_responsavel}/g, nomeRespStr)
    .replace(/{turma}/g, turmaStr)
    .replace(/{ano_letivo}/g, anoStr)
}

export function extractAlunosIdsWithSaudacaoFromRows(
  rows: Array<{ alunosIds?: any; dados?: any }>
): Set<string> {
  const greeted = new Set<string>()
  for (const row of rows || []) {
    const rawList = row?.alunosIds ?? row?.dados?.alunosIds
    let parsed: any[] = []
    if (Array.isArray(rawList)) {
      parsed = rawList
    } else if (typeof rawList === 'string' && rawList.trim()) {
      try {
        const json = JSON.parse(rawList)
        if (Array.isArray(json)) parsed = json
      } catch {
        parsed = [rawList]
      }
    }
    for (const id of parsed) {
      const clean = cleanSaudacaoStudentId(id)
      if (clean) greeted.add(clean)
    }
  }
  return greeted
}

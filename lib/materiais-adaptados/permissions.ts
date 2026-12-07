export type RoleTier = 'admin' | 'coordenador' | 'professor'

export function classifyStaffTier(perfil?: string, cargo?: string): RoleTier {
  const p = String(perfil || '').toLowerCase()
  const c = String(cargo || '').toLowerCase()

  if (
    p.includes('admin') ||
    p.includes('master') ||
    p.includes('diret') ||
    p.includes('gestor') ||
    c.includes('admin') ||
    c.includes('diret')
  ) {
    return 'admin'
  }

  if (
    p.includes('coord') ||
    p.includes('orient') ||
    p.includes('psicoped') ||
    p.includes('supervis') ||
    c.includes('coord') ||
    c.includes('psicoped')
  ) {
    return 'coordenador'
  }

  return 'professor'
}

export function canReviewOrApprove(tier: RoleTier): boolean {
  return tier === 'admin' || tier === 'coordenador'
}

export function canViewAiCosts(tier: RoleTier): boolean {
  return tier === 'admin'
}

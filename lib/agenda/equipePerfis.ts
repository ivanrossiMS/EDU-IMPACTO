export type ColaboradorPageKey =
  | 'comunicados'
  | 'momentos'
  | 'calendario'
  | 'frequencia'
  | 'notas'
  | 'ocorrencias'
  | 'perfil'

export type AdminPageKey =
  | 'admin:dashboard'
  | 'admin:turmas'
  | 'admin:pessoas'
  | 'admin:espelhar'
  | 'admin:chat'
  | 'admin:comunicados'
  | 'admin:autorizacoes'
  | 'admin:momentos'
  | 'admin:calendario'
  | 'admin:relatorios'
  | 'admin:cobrancas'
  | 'admin:push-teste'
  | 'admin:ajustes'

export type EquipePageKey = ColaboradorPageKey | AdminPageKey

export interface EquipePerfilConfig {
  paginas: Partial<Record<EquipePageKey, boolean>>
  updatedAt?: string
}

export type PerfisEquipesMap = Record<string, EquipePerfilConfig>

export interface EquipePageDefinition<K extends EquipePageKey = EquipePageKey> {
  key: K
  id: string
  label: string
  shortLabel: string
  href: string
  description: string
  group: 'colaborador' | 'admin'
  defaultVisible: boolean
}

export const COLABORADOR_PAGES: EquipePageDefinition<ColaboradorPageKey>[] = [
  {
    key: 'comunicados',
    id: 'comunicados',
    label: 'Comunicados',
    shortLabel: 'Comunicados',
    href: '/agenda-digital/colaborador/comunicados',
    description: 'Envio, leitura e acompanhamento de comunicados escolares.',
    group: 'colaborador',
    defaultVisible: true,
  },
  {
    key: 'momentos',
    id: 'momentos',
    label: 'Galeria (Momentos)',
    shortLabel: 'Galeria',
    href: '/agenda-digital/colaborador/momentos',
    description: 'Publicação e visualização de fotos e vídeos das turmas.',
    group: 'colaborador',
    defaultVisible: true,
  },
  {
    key: 'calendario',
    id: 'calendario',
    label: 'Calendário',
    shortLabel: 'Calendário',
    href: '/agenda-digital/colaborador/calendario',
    description: 'Eventos, provas, feriados, reuniões e compromissos.',
    group: 'colaborador',
    defaultVisible: true,
  },
  {
    key: 'frequencia',
    id: 'frequencia',
    label: 'Frequência',
    shortLabel: 'Frequência',
    href: '/agenda-digital/colaborador/frequencia',
    description: 'Chamada, histórico de presenças, faltas e atestados.',
    group: 'colaborador',
    defaultVisible: true,
  },
  {
    key: 'notas',
    id: 'notas',
    label: 'Notas',
    shortLabel: 'Notas',
    href: '/agenda-digital/colaborador/notas',
    description: 'Consulta e acompanhamento de boletins e avaliações.',
    group: 'colaborador',
    defaultVisible: true,
  },
  {
    key: 'ocorrencias',
    id: 'ocorrencias',
    label: 'Ocorrências',
    shortLabel: 'Ocorrências',
    href: '/agenda-digital/colaborador/ocorrencias',
    description: 'Registros disciplinares e acompanhamentos pedagógicos.',
    group: 'colaborador',
    defaultVisible: true,
  },
  {
    key: 'perfil',
    id: 'perfil',
    label: 'Meu Perfil',
    shortLabel: 'Perfil',
    href: '/agenda-digital/colaborador/perfil',
    description: 'Dados pessoais, avatar e preferências da conta.',
    group: 'colaborador',
    defaultVisible: true,
  },
]

export const ADMIN_PAGES: EquipePageDefinition<AdminPageKey>[] = [
  {
    key: 'admin:dashboard',
    id: 'dashboard',
    label: 'Dashboard',
    shortLabel: 'Início',
    href: '/agenda-digital/admin',
    description: 'Painel executivo e indicadores em tempo real.',
    group: 'admin',
    defaultVisible: false,
  },
  {
    key: 'admin:turmas',
    id: 'turmas',
    label: 'Turmas & Equipes',
    shortLabel: 'Turmas',
    href: '/agenda-digital/admin/turmas',
    description: 'Gestão de grupos digitais, turmas e equipes escolares.',
    group: 'admin',
    defaultVisible: false,
  },
  {
    key: 'admin:pessoas',
    id: 'pessoas',
    label: 'Usuários & Famílias',
    shortLabel: 'Usuários',
    href: '/agenda-digital/admin/pessoas',
    description: 'Gestão de acessos, responsáveis e engajamento.',
    group: 'admin',
    defaultVisible: false,
  },
  {
    key: 'admin:espelhar',
    id: 'espelhar',
    label: 'Espelhar Agenda',
    shortLabel: 'Espelhar',
    href: '/agenda-digital/admin/espelhar',
    description: 'Simular em tempo real a visão de alunos ou colaboradores.',
    group: 'admin',
    defaultVisible: false,
  },
  {
    key: 'admin:chat',
    id: 'chat',
    label: 'Chat & Moderação',
    shortLabel: 'Chat',
    href: '/agenda-digital/admin/chat',
    description: 'Auditoria e atendimento nos canais de conversa.',
    group: 'admin',
    defaultVisible: false,
  },
  {
    key: 'admin:comunicados',
    id: 'comunicados',
    label: 'Comunicados (Admin)',
    shortLabel: 'Comunicados',
    href: '/agenda-digital/admin/comunicados',
    description: 'Gestão global, métricas de leitura e agendamentos.',
    group: 'admin',
    defaultVisible: false,
  },
  {
    key: 'admin:autorizacoes',
    id: 'autorizacoes',
    label: 'Autorizações',
    shortLabel: 'Autorizações',
    href: '/agenda-digital/admin/autorizacoes',
    description: 'Saída de alunos, comunicados, troca de fotos e financeiro.',
    group: 'admin',
    defaultVisible: false,
  },
  {
    key: 'admin:momentos',
    id: 'momentos',
    label: 'Galeria (Admin)',
    shortLabel: 'Galeria',
    href: '/agenda-digital/admin/momentos',
    description: 'Moderação e publicação global de fotos e vídeos.',
    group: 'admin',
    defaultVisible: false,
  },
  {
    key: 'admin:calendario',
    id: 'calendario',
    label: 'Calendário (Admin)',
    shortLabel: 'Agenda',
    href: '/agenda-digital/admin/calendario',
    description: 'Gestão institucional de eventos, provas e feriados.',
    group: 'admin',
    defaultVisible: false,
  },
  {
    key: 'admin:relatorios',
    id: 'relatorios',
    label: 'Relatórios/Formulários',
    shortLabel: 'Relatórios',
    href: '/agenda-digital/admin/relatorios',
    description: 'Templates dinâmicos, pareceres e coletas de dados.',
    group: 'admin',
    defaultVisible: false,
  },
  {
    key: 'admin:cobrancas',
    id: 'cobrancas',
    label: 'Cobranças',
    shortLabel: 'Cobranças',
    href: '/agenda-digital/admin/cobrancas',
    description: 'Acompanhamento de cobranças digitais e títulos.',
    group: 'admin',
    defaultVisible: false,
  },
  {
    key: 'admin:push-teste',
    id: 'push-teste',
    label: 'Testar Notificações',
    shortLabel: 'Testar Push',
    href: '/agenda-digital/admin/push-teste',
    description: 'Diagnóstico e disparo de teste de notificações push.',
    group: 'admin',
    defaultVisible: false,
  },
  {
    key: 'admin:ajustes',
    id: 'ajustes',
    label: 'Ajustes',
    shortLabel: 'Ajustes',
    href: '/agenda-digital/admin/ajustes',
    description: 'Personalização visual, permissões, perfis e automações.',
    group: 'admin',
    defaultVisible: false,
  },
]

export const ADMIN_ROLES_SET = new Set([
  'Direção',
  'Administrador',
  'Diretor Geral',
  'Administrador Master',
])

export const SUPER_ADMIN_ROLES_SET = new Set([
  'Diretor Geral',
  'Administrador Master',
])

export interface EquipeEscolarItem {
  id: string
  nome: string
  cor: string
  icone?: string
  descricao?: string
  membrosIds: string[]
}

export function normalizeStr(str: unknown): string {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function parseIdArray(raw: unknown): string[] {
  if (!raw) return []
  let arr = raw
  if (typeof arr === 'string') {
    try {
      arr = JSON.parse(arr)
    } catch {
      arr = [arr]
    }
  }
  if (!Array.isArray(arr)) return []
  const result: string[] = []
  for (const item of arr) {
    if (!item) continue
    if (typeof item === 'object') {
      const id = String((item as any).id || (item as any).usuarioId || (item as any).colaborador_id || '').trim()
      if (id) result.push(id)
    } else {
      const id = String(item).trim()
      if (id) result.push(id)
    }
  }
  return Array.from(new Set(result))
}

export function isEquipeEscolarGrupo(g: any): boolean {
  if (!g || typeof g !== 'object') return false
  const dados = g.dados && typeof g.dados === 'object' ? g.dados : {}
  const syncId = String(g.syncId || dados.syncId || '').trim()
  const rawId = String(g.id || '').trim()
  const ano = normalizeStr(g.ano ?? dados.ano)
  const isFlagged =
    g.isEquipeEscolar === true ||
    g.isEquipeEscolar === 'true' ||
    g.isEquipeEscolar === 1 ||
    dados.isEquipeEscolar === true ||
    dados.isEquipeEscolar === 'true' ||
    dados.isEquipeEscolar === 1 ||
    ano === 'equipe escolar'

  if (!isFlagged) return false
  if ((syncId.startsWith('sync-') || rawId.startsWith('sync-')) && g.isEquipeEscolar !== true && dados.isEquipeEscolar !== true) {
    return false
  }
  return true
}

export function extractEquipesEscolares(chatGroups: any[] = [], equipes: any[] = []): EquipeEscolarItem[] {
  const byId = new Map<string, EquipeEscolarItem>()
  const seenNames = new Map<string, string>()

  const upsertTeam = (raw: any) => {
    if (!raw || typeof raw !== 'object') return
    const dados = raw.dados && typeof raw.dados === 'object' ? raw.dados : {}
    const id = String(raw.id || '').trim()
    const nome = String(raw.nome || dados.nome || '').trim()
    if (!id || !nome) return

    const membros = Array.from(
      new Set([
        ...parseIdArray(raw.colaboradoresIds),
        ...parseIdArray(raw.membrosIds),
        ...parseIdArray(raw.funcionariosIds),
        ...parseIdArray(dados.colaboradoresIds),
        ...parseIdArray(dados.membrosIds),
        ...parseIdArray(dados.funcionariosIds),
      ])
    )

    const normName = normalizeStr(nome)
    const existingIdForName = seenNames.get(normName)
    const targetId = byId.has(id) ? id : existingIdForName || id

    const existing = byId.get(targetId)
    if (existing) {
      existing.membrosIds = Array.from(new Set([...existing.membrosIds, ...membros]))
      if (!existing.cor || existing.cor === '#4f46e5') {
        existing.cor = String(raw.cor || dados.cor || existing.cor || '#4f46e5')
      }
      if (!existing.icone) {
        existing.icone = String(raw.icone || dados.icone || '') || undefined
      }
      if (!existing.descricao) {
        existing.descricao = String(raw.descricao || dados.descricao || '') || undefined
      }
      return
    }

    seenNames.set(normName, targetId)
    byId.set(targetId, {
      id: targetId,
      nome,
      cor: String(raw.cor || dados.cor || '#4f46e5'),
      icone: String(raw.icone || dados.icone || '') || undefined,
      descricao: String(raw.descricao || dados.descricao || '') || undefined,
      membrosIds: membros,
    })
  }

  for (const g of chatGroups || []) {
    if (isEquipeEscolarGrupo(g)) {
      upsertTeam(g)
    }
  }
  for (const eq of equipes || []) {
    upsertTeam(eq)
  }

  return Array.from(byId.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

export function resolveCandidateColabIds(
  user: any,
  colaboradores: any[] = [],
  options?: { isMirrorMode?: boolean; espelharColabId?: string | null; mirroredColab?: any }
): string[] {
  const ids = new Set<string>()
  const addId = (val: unknown) => {
    if (!val) return
    const s = String(val).trim().toLowerCase()
    if (!s) return
    ids.add(s)
    const clean = s.replace(/^f_?/, '')
    if (clean) {
      ids.add(clean)
      ids.add(`f_${clean}`)
    }
  }

  const isMirror = Boolean(options?.isMirrorMode)
  if (isMirror) {
    addId(options?.espelharColabId)
    addId(user?.id)
    addId(user?.auth_id)
    addId(user?.uid_legacy)
    const mc = options?.mirroredColab
    if (mc) {
      addId(mc.id)
      addId(mc.dados?.id)
      addId(mc.auth_id)
      addId(mc.dados?.auth_id)
      addId(mc.uid_legacy)
      addId(mc.dados?.uid_legacy)
      addId(mc.colaborador_id)
      addId(mc.usuarioId)
    }
    return Array.from(ids)
  }

  addId(user?.id)
  addId(user?.uid_legacy)
  addId(user?.auth_id)
  addId(user?.colaborador_id)
  addId(user?.system_user_id)
  addId(user?.usuarioId)
  addId(user?.dados?.id)
  addId(user?.dados?.auth_id)
  addId(user?.dados?.uid_legacy)

  const curEmail = String(user?.email || user?.dados?.email || '').trim().toLowerCase()
  const curCpf = String(user?.cpf || user?.dados?.cpf || '').replace(/\D/g, '')
  const curNome = normalizeStr(user?.nome || user?.dados?.nome || '')

  for (const c of colaboradores || []) {
    if (!c) continue
    const cEmail = String(c.email || c.dados?.email || '').trim().toLowerCase()
    const cCpf = String(c.cpf || c.dados?.cpf || '').replace(/\D/g, '')
    const cNome = normalizeStr(c.nome || c.dados?.nome || '')
    const cId = String(c.id || c.dados?.id || '').trim().toLowerCase()
    const cLegacy = String(c.uid_legacy || c.dados?.uid_legacy || '').trim().toLowerCase()
    const cAuthId = String(c.auth_id || c.dados?.auth_id || '').trim().toLowerCase()
    const userIdLower = String(user?.id || '').trim().toLowerCase()

    const match = Boolean(
      (curEmail && cEmail && curEmail === cEmail) ||
      (curCpf && cCpf && curCpf === cCpf) ||
      (userIdLower && (cId === userIdLower || cLegacy === userIdLower || cAuthId === userIdLower)) ||
      (curNome && cNome && curNome === cNome)
    )

    if (match) {
      addId(c.id)
      addId(c.dados?.id)
      addId(c.uid_legacy)
      addId(c.dados?.uid_legacy)
      addId(c.auth_id)
      addId(c.dados?.auth_id)
      addId(c.colaborador_id || c.dados?.colaborador_id)
      addId(c.usuarioId || c.dados?.usuarioId)
      addId(c.system_user_id || c.dados?.system_user_id)
    }
  }

  return Array.from(ids)
}

export function resolveUserEquipes(
  equipesEscolares: EquipeEscolarItem[],
  candidateColabIds: string[],
  userName?: string
): EquipeEscolarItem[] {
  if (!equipesEscolares.length) return []
  const idSet = new Set(candidateColabIds.map(s => s.trim().toLowerCase()))
  const normName = normalizeStr(userName)

  return equipesEscolares.filter(eq =>
    eq.membrosIds.some(rawId => {
      const s = String(rawId || '').trim().toLowerCase()
      const clean = s.replace(/^f_?/, '')
      if (idSet.has(s) || (clean && idSet.has(clean))) return true
      if (normName && normalizeStr(rawId) === normName) return true
      return false
    })
  )
}

export function isEquipePageVisible(
  equipeId: string,
  pageKey: EquipePageKey,
  perfisEquipes?: PerfisEquipesMap
): boolean {
  const defaultVisible = pageKey.startsWith('admin:') ? false : true
  const rawVal = perfisEquipes?.[equipeId]?.paginas?.[pageKey]
  if (typeof rawVal === 'boolean') return rawVal
  return defaultVisible
}

export interface EquipeMenuAccessResult {
  isRoleAdmin: boolean
  isSuperAdmin: boolean
  userEquipes: EquipeEscolarItem[]
  visibleColaboradorKeys: ColaboradorPageKey[]
  visibleAdminKeys: AdminPageKey[]
  hasAnyAdminPageAccess: boolean
  canAccessColaboradorPage: (key: ColaboradorPageKey) => boolean
  canAccessAdminPage: (key: AdminPageKey) => boolean
  firstAllowedColaboradorPage: EquipePageDefinition<ColaboradorPageKey> | null
  firstAllowedAdminPage: EquipePageDefinition<AdminPageKey> | null
}

export function resolveEquipeMenuAccess(params: {
  user: any
  equipesEscolares: EquipeEscolarItem[]
  colaboradores?: any[]
  perfisEquipes?: PerfisEquipesMap
  isMirrorMode?: boolean
  espelharColabId?: string | null
  mirroredColab?: any
}): EquipeMenuAccessResult {
  const {
    user,
    equipesEscolares,
    colaboradores = [],
    perfisEquipes = {},
    isMirrorMode = false,
    espelharColabId = null,
    mirroredColab = null,
  } = params

  const perfil = String(user?.perfil || '').trim()
  const cargo = String(user?.cargo || '').trim()

  const isRoleAdmin = !isMirrorMode && (ADMIN_ROLES_SET.has(perfil) || ADMIN_ROLES_SET.has(cargo))
  const isSuperAdmin = !isMirrorMode && (SUPER_ADMIN_ROLES_SET.has(perfil) || SUPER_ADMIN_ROLES_SET.has(cargo))

  const candidateIds = user
    ? resolveCandidateColabIds(user, colaboradores, { isMirrorMode, espelharColabId, mirroredColab })
    : []

  const userEquipes = user
    ? resolveUserEquipes(equipesEscolares, candidateIds, user?.nome)
    : []

  const canAccessColaboradorPage = (key: ColaboradorPageKey): boolean => {
    if (isRoleAdmin) return true
    if (userEquipes.length === 0) return true
    return userEquipes.some(eq => isEquipePageVisible(eq.id, key, perfisEquipes))
  }

  const canAccessAdminPage = (key: AdminPageKey): boolean => {
    if (isRoleAdmin) return true
    if (userEquipes.length === 0) return false
    return userEquipes.some(eq => isEquipePageVisible(eq.id, key, perfisEquipes))
  }

  const visibleColaboradorKeys = COLABORADOR_PAGES
    .filter(p => canAccessColaboradorPage(p.key))
    .map(p => p.key)

  const visibleAdminKeys = ADMIN_PAGES
    .filter(p => canAccessAdminPage(p.key))
    .map(p => p.key)

  const firstAllowedColaboradorPage =
    COLABORADOR_PAGES.find(p => canAccessColaboradorPage(p.key)) || null

  const firstAllowedAdminPage =
    ADMIN_PAGES.find(p => canAccessAdminPage(p.key)) || null

  return {
    isRoleAdmin,
    isSuperAdmin,
    userEquipes,
    visibleColaboradorKeys,
    visibleAdminKeys,
    hasAnyAdminPageAccess: visibleAdminKeys.length > 0,
    canAccessColaboradorPage,
    canAccessAdminPage,
    firstAllowedColaboradorPage,
    firstAllowedAdminPage,
  }
}

export function getColaboradorPageKeyFromPath(pathname?: string | null): ColaboradorPageKey | null {
  if (!pathname) return null
  const p = pathname.toLowerCase()
  if (p.startsWith('/agenda-digital/colaborador/comunicados')) return 'comunicados'
  if (p.startsWith('/agenda-digital/colaborador/momentos')) return 'momentos'
  if (p.startsWith('/agenda-digital/colaborador/calendario')) return 'calendario'
  if (p.startsWith('/agenda-digital/colaborador/frequencia')) return 'frequencia'
  if (p.startsWith('/agenda-digital/colaborador/notas')) return 'notas'
  if (p.startsWith('/agenda-digital/colaborador/ocorrencias')) return 'ocorrencias'
  if (p.startsWith('/agenda-digital/colaborador/perfil')) return 'perfil'
  return null
}

export function getAdminPageKeyFromPath(pathname?: string | null): AdminPageKey | null {
  if (!pathname) return null
  const p = pathname.replace(/\/+$/, '').toLowerCase()
  if (p === '/agenda-digital/admin') return 'admin:dashboard'
  if (p.startsWith('/agenda-digital/admin/turmas')) return 'admin:turmas'
  if (p.startsWith('/agenda-digital/admin/pessoas')) return 'admin:pessoas'
  if (p.startsWith('/agenda-digital/admin/espelhar')) return 'admin:espelhar'
  if (p.startsWith('/agenda-digital/admin/chat')) return 'admin:chat'
  if (p.startsWith('/agenda-digital/admin/comunicados')) return 'admin:comunicados'
  if (p.startsWith('/agenda-digital/admin/autorizacoes')) return 'admin:autorizacoes'
  if (p.startsWith('/agenda-digital/admin/momentos')) return 'admin:momentos'
  if (p.startsWith('/agenda-digital/admin/calendario')) return 'admin:calendario'
  if (p.startsWith('/agenda-digital/admin/relatorios')) return 'admin:relatorios'
  if (p.startsWith('/agenda-digital/admin/cobrancas')) return 'admin:cobrancas'
  if (p.startsWith('/agenda-digital/admin/push-teste')) return 'admin:push-teste'
  if (p.startsWith('/agenda-digital/admin/ajustes')) return 'admin:ajustes'
  return null
}

export function getSidebarMenuPageKey(id: string): AdminPageKey | null {
  switch (id) {
    case 'dashboard': return 'admin:dashboard'
    case 'turmas': return 'admin:turmas'
    case 'pessoas': return 'admin:pessoas'
    case 'espelhar': return 'admin:espelhar'
    case 'chat': return 'admin:chat'
    case 'comunicados': return 'admin:comunicados'
    case 'autorizacoes': return 'admin:autorizacoes'
    case 'momentos': return 'admin:momentos'
    case 'calendario': return 'admin:calendario'
    case 'relatorios': return 'admin:relatorios'
    case 'cobrancas': return 'admin:cobrancas'
    case 'push-teste': return 'admin:push-teste'
    case 'ajustes': return 'admin:ajustes'
    default: return null
  }
}

export function getColaboradorSidebarPageKey(idOrLabel: string): ColaboradorPageKey | null {
  const norm = normalizeStr(idOrLabel)
  if (norm === 'comunicados') return 'comunicados'
  if (norm === 'momentos' || norm === 'galeria') return 'momentos'
  if (norm === 'calendario' || norm === 'agenda') return 'calendario'
  if (norm === 'frequencia') return 'frequencia'
  if (norm === 'notas') return 'notas'
  if (norm === 'ocorrencias') return 'ocorrencias'
  if (norm === 'perfil' || norm === 'meu perfil') return 'perfil'
  return null
}

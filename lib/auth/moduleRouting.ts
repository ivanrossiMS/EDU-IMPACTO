import { DEFAULT_PERFIS, Perfil } from '../dataContext'

export interface UserModuleAccess {
  hasGestaoEscolar: boolean
  hasAgendaDigital: boolean
  hasGestaoPessoas: boolean
  hasSimulados: boolean
  hasProvasOnline: boolean
  hasImpactoPlay: boolean
  hasCredImpacto: boolean
  totalModules: number
  onlyAgendaDigital: boolean
  availableModules: ('gestao-escolar' | 'agenda-digital' | 'gestao-pessoas' | 'simulados' | 'provas-online' | 'impacto-play' | 'credimpacto')[]
}

const NORMALIZE = (s?: string) =>
  (s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/**
 * Verifica se o usuário pertence ao perfil de Família, Responsável ou Aluno.
 * Esses usuários têm acesso exclusivamente à Agenda Digital por design do sistema.
 */
export function isFamilyOrStudent(user?: { perfil?: string; cargo?: string } | null): boolean {
  if (!user) return false
  const p = NORMALIZE(user.perfil)
  const c = NORMALIZE(user.cargo)

  return (
    p === 'familia' ||
    p === 'responsavel' ||
    p === 'aluno' ||
    c === 'responsavel' ||
    c === 'aluno'
  )
}

/**
 * Verifica se a sessão autenticada pertence estritamente a um perfil de Aluno
 * (nunca a um colaborador/administrador nem a um responsável).
 */
export function isStandaloneStudentSession(user?: {
  perfil?: string
  cargo?: string
  userType?: string
  aluno_id?: string
  responsavel_id?: string
  colaborador_id?: string
  system_user_id?: string
} | null): boolean {
  if (!user) return false
  if (user.colaborador_id || user.system_user_id || user.responsavel_id) return false
  const p = NORMALIZE(user.perfil)
  const c = NORMALIZE(user.cargo)
  if (p === 'aluno' || c === 'aluno' || user.userType === 'aluno') return true
  if (p === 'responsavel' || c === 'responsavel' || p === 'familia') return false
  if (!isFamilyOrStudent(user) && (p || c)) return false
  return Boolean(user.aluno_id)
}

/**
 * Retorna o destino exato dentro da Agenda Digital de acordo com o papel do usuário.
 */
export function getAgendaDigitalDestination(user: any): string {
  if (!user) return '/agenda-digital'

  const perfil = user.perfil || ''
  const cargo = user.cargo || ''

  if (cargo === 'Aluno' && user.aluno_id) {
    return `/agenda-digital/${user.aluno_id}/comunicados`
  }

  if (perfil === 'Família' || perfil === 'Responsável' || cargo === 'Responsável') {
    return '/agenda-digital/selecionar-aluno'
  }

  const isAdmin = [
    'Direção',
    'Administrador',
    'Diretor Geral',
    'Administrador Master'
  ].includes(perfil) || [
    'Direção',
    'Administrador',
    'Diretor Geral',
    'Administrador Master'
  ].includes(cargo)

  if (isAdmin) {
    if (
      perfil === 'Diretor Geral' ||
      cargo === 'Administrador Master' ||
      perfil === 'Administrador' ||
      user.hasDualRole ||
      user.responsavel_id
    ) {
      return '/agenda-digital/selecionar-perfil-admin'
    }
    return '/agenda-digital/admin'
  }

  // Colaboradores com papel duplo (filhos vinculados):
  if (user.hasDualRole || user.responsavel_id) {
    return '/agenda-digital/selecionar-aluno'
  }

  // Colaborador regular (Professor, Secretária, etc.):
  return '/agenda-digital/colaborador/comunicados'
}

/**
 * Calcula os módulos aos quais o usuário tem acesso a partir do seu perfil.
 */
export function getUserModuleAccess(user: any, perfilObj?: any): UserModuleAccess {
  if (!user) {
    return {
      hasGestaoEscolar: false,
      hasAgendaDigital: false,
      hasGestaoPessoas: false,
      hasSimulados: false,
      hasProvasOnline: false,
      hasImpactoPlay: false,
      hasCredImpacto: false,
      totalModules: 0,
      onlyAgendaDigital: false,
      availableModules: []
    }
  }

  const p = NORMALIZE(user.perfil)
  const c = NORMALIZE(user.cargo)
  const isStudent = p === 'aluno' || c === 'aluno'
  const isFamily = p === 'familia' || p === 'responsavel' || c === 'responsavel'

  // Família / Responsável acessam via Agenda Digital (inclui visão de acompanhamento do Impacto Play dentro da Agenda)
  if (isFamily) {
    return {
      hasGestaoEscolar: false,
      hasAgendaDigital: true,
      hasGestaoPessoas: false,
      hasSimulados: false,
      hasProvasOnline: false,
      hasImpactoPlay: true,
      hasCredImpacto: false,
      totalModules: 1,
      onlyAgendaDigital: true,
      availableModules: ['agenda-digital']
    }
  }

  // Alunos entram direto na Agenda Digital (sem tela de Trocar Módulo) e acessam Provas Online / Impacto Play pela sidebar
  if (isStudent) {
    return {
      hasGestaoEscolar: false,
      hasAgendaDigital: true,
      hasGestaoPessoas: false,
      hasSimulados: false,
      hasProvasOnline: true,
      hasImpactoPlay: true,
      hasCredImpacto: false,
      totalModules: 1,
      onlyAgendaDigital: true,
      availableModules: ['agenda-digital', 'provas-online', 'impacto-play']
    }
  }

  // Para colaboradores / administradores:
  // Se tivermos perfilObj (configuração salva no Supabase):
  if (perfilObj) {
    const hasGestaoEscolar = !perfilObj.bloqueadoGestaoEscolar
    const hasAgendaDigital = !perfilObj.bloqueadoAgendaDigital
    const hasGestaoPessoas = !perfilObj.bloqueadoGestaoPessoas
    const hasSimulados = !perfilObj.bloqueadoSimulados
    const hasProvasOnline = !perfilObj.bloqueadoProvasOnline
    const hasImpactoPlay = !perfilObj.bloqueadoImpactoPlay
    const hasCredImpacto = !perfilObj.bloqueadoCredImpacto

    const availableModules: ('gestao-escolar' | 'agenda-digital' | 'gestao-pessoas' | 'simulados' | 'provas-online' | 'impacto-play' | 'credimpacto')[] = []
    if (hasGestaoEscolar) availableModules.push('gestao-escolar')
    if (hasAgendaDigital) availableModules.push('agenda-digital')
    if (hasGestaoPessoas) availableModules.push('gestao-pessoas')
    if (hasSimulados) availableModules.push('simulados')
    if (hasProvasOnline) availableModules.push('provas-online')
    if (hasImpactoPlay) availableModules.push('impacto-play')
    if (hasCredImpacto) availableModules.push('credimpacto')

    const totalModules = availableModules.length
    const onlyAgendaDigital = hasAgendaDigital && totalModules === 1

    return {
      hasGestaoEscolar,
      hasAgendaDigital,
      hasGestaoPessoas,
      hasSimulados,
      hasProvasOnline,
      hasImpactoPlay,
      hasCredImpacto,
      totalModules,
      onlyAgendaDigital,
      availableModules
    }
  }

  // Fallback seguro usando perfis padrão conhecidos
  const userPerfilName = user.perfil || user.cargo || ''
  const clean = (s: string) => (s || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim()
  const defaultFound = DEFAULT_PERFIS.find(p => p.nome === userPerfilName || clean(p.nome) === clean(userPerfilName))

  const hasGestaoEscolar = defaultFound ? !defaultFound.bloqueadoGestaoEscolar : true
  const hasAgendaDigital = defaultFound ? !defaultFound.bloqueadoAgendaDigital : true
  const hasGestaoPessoas = defaultFound ? !defaultFound.bloqueadoGestaoPessoas : true
  const hasSimulados = defaultFound ? !defaultFound.bloqueadoSimulados : true
  const hasProvasOnline = defaultFound ? !defaultFound.bloqueadoProvasOnline : true
  const hasImpactoPlay = defaultFound ? !defaultFound.bloqueadoImpactoPlay : true
  const hasCredImpacto = defaultFound ? !defaultFound.bloqueadoCredImpacto : true

  const availableModules: ('gestao-escolar' | 'agenda-digital' | 'gestao-pessoas' | 'simulados' | 'provas-online' | 'impacto-play' | 'credimpacto')[] = []
  if (hasGestaoEscolar) availableModules.push('gestao-escolar')
  if (hasAgendaDigital) availableModules.push('agenda-digital')
  if (hasGestaoPessoas) availableModules.push('gestao-pessoas')
  if (hasSimulados) availableModules.push('simulados')
  if (hasProvasOnline) availableModules.push('provas-online')
  if (hasImpactoPlay) availableModules.push('impacto-play')
  if (hasCredImpacto) availableModules.push('credimpacto')

  const totalModules = availableModules.length
  const onlyAgendaDigital = hasAgendaDigital && totalModules === 1

  return {
    hasGestaoEscolar,
    hasAgendaDigital,
    hasGestaoPessoas,
    hasSimulados,
    hasProvasOnline,
    hasImpactoPlay,
    hasCredImpacto,
    totalModules,
    onlyAgendaDigital,
    availableModules
  }
}

/**
 * Determina a rota inicial apropriada para um usuário autenticado.
 * - Família / Responsável / Aluno vão SEMPRE direto para a Agenda Digital (sem seleção de módulo).
 * - Se colaborador tiver APENAS a Agenda Digital: vai direto para a Agenda Digital.
 * - Se tiver APENAS 1 módulo diferente: vai direto para esse módulo.
 * - Se tiver múltiplos módulos: vai para a tela de escolha (/login?step=choose_system).
 */
export function getInitialRouteForUser(user: any, perfilObj?: any): string {
  if (isFamilyOrStudent(user)) {
    return getAgendaDigitalDestination(user)
  }

  const access = getUserModuleAccess(user, perfilObj)

  // 1. Só tem Agenda Digital liberada
  if (access.onlyAgendaDigital) {
    return getAgendaDigitalDestination(user)
  }

  // 2. Só tem 1 módulo liberado (e não é a Agenda Digital)
  if (access.totalModules === 1) {
    if (access.hasGestaoEscolar) return '/dashboard'
    if (access.hasGestaoPessoas) return '/gestao-pessoas'
    if (access.hasSimulados) return '/simulados'
    if (access.hasProvasOnline) return '/provas-online'
    if (access.hasImpactoPlay) return '/impacto-play?origem=modulo'
    if (access.hasCredImpacto) return '/credimpacto'
  }

  // 3. Tem múltiplos módulos (ex.: Gestão Escolar + Agenda Digital)
  // Direciona para a tela de seleção de módulos
  return '/login?step=choose_system'
}

/**
 * Cache local ultrarrápido de perfis para eliminar qualquer latência de rede na abertura
 */
const CACHE_KEY = 'edu-perfis-cache'

export function getCachedPerfis(): Perfil[] | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null
  } catch {
    return null
  }
}

export function setCachedPerfis(perfis: Perfil[]): void {
  if (typeof window === 'undefined') return
  try {
    if (Array.isArray(perfis) && perfis.length > 0) {
      localStorage.setItem(CACHE_KEY, JSON.stringify(perfis))
    }
  } catch {}
}

/**
 * Busca a lista de perfis aproveitando cache local com timeout de segurança.
 */
export async function fetchPerfisWithCache(timeoutMs = 1500): Promise<Perfil[]> {
  const cached = getCachedPerfis()

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetch('/api/configuracoes/perfis', { signal: controller.signal })
    clearTimeout(timer)
    if (res.ok) {
      const data = await res.json()
      if (Array.isArray(data) && data.length > 0) {
        setCachedPerfis(data)
        return data
      }
    }
  } catch (e) {
    clearTimeout(timer)
  }

  return cached || DEFAULT_PERFIS
}

// ─── Controle de Ocultação de Indicadores (KPI Cards) por Perfil ──────────────

export const DASHBOARD_KPI_CARDS_META = [
  { key: 'total_alunos', label: 'Total de Alunos' },
  { key: 'taxa_ocupacao', label: 'Taxa de Ocupação' },
  { key: 'novas_matriculas', label: 'Novas Matrículas' },
  { key: 'ocorrencias', label: 'Ocorrências' },
] as const

export const ALUNOS_KPI_CARDS_META = [
  { key: 'total', label: 'Total de Alunos' },
  { key: 'ativos', label: 'Alunos Ativos' },
  { key: 'inativos', label: 'Alunos Inativos' },
  { key: 'integral', label: 'Integral / Intermediário' },
] as const

export const TURMAS_KPI_CARDS_META = [
  { key: 'total_turmas', label: 'Total de Turmas' },
  { key: 'alunos_matriculados', label: 'Alunos Matriculados' },
  { key: 'integral', label: 'Integral / Intermed.' },
  { key: 'vagas_ocupadas', label: 'Vagas Ocupadas' },
] as const

const normalizePerfilToken = (str?: string) =>
  (str || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '')

export function matchesPerfilName(userRoleOrPerfil?: string, targetPerfilNome?: string): boolean {
  if (!userRoleOrPerfil || !targetPerfilNome) return false
  if (userRoleOrPerfil.trim() === targetPerfilNome.trim()) return true
  const u = normalizePerfilToken(userRoleOrPerfil)
  const p = normalizePerfilToken(targetPerfilNome)
  if (!u || !p) return false
  if (u === p) return true

  if ((u === 'coordenacao' || u === 'coordenador' || u === 'coordenadora') && (p === 'coordenacao' || p === 'coordenador' || p === 'coordenadora')) return true
  if ((u.includes('direc') || u.includes('diretor')) && (p.includes('direc') || p.includes('diretor'))) return true
  if (u.includes('portaria') && p.includes('portaria')) return true
  if ((u === 'secretaria' || u === 'secretario') && (p === 'secretaria' || p === 'secretario')) return true
  if ((u === 'familia' || u === 'responsavel') && (p === 'familia' || p === 'responsavel')) return true

  return false
}

/**
 * Resolve de forma resiliente o objeto `Perfil` correspondente ao usuário logado.
 */
export function resolveUserPerfil(
  perfis: Perfil[] | null | undefined,
  currentUserPerfil?: string,
  currentUser?: { perfil?: string; cargo?: string } | null
): Perfil | undefined {
  const list = Array.isArray(perfis) && perfis.length > 0 ? perfis : DEFAULT_PERFIS
  const candidates = [
    currentUser?.perfil,
    currentUserPerfil,
    currentUser?.cargo,
  ].filter(Boolean) as string[]

  // 1. Prioriza match exato ou normalizado direto
  for (const cand of candidates) {
    const exact = list.find(p => p.nome === cand || normalizePerfilToken(p.nome) === normalizePerfilToken(cand))
    if (exact) return exact
  }

  // 2. Match semântico por alias (Secretaria/Secretária, Coordenação/Coordenador, Portaria, etc.)
  for (const cand of candidates) {
    const semantic = list.find(p => matchesPerfilName(cand, p.nome))
    if (semantic) return semantic
  }

  return undefined
}

/**
 * Verifica se um card superior específico da Dashboard deve ter seus dados ocultados para o perfil.
 */
export function isDashboardCardHidden(perfilObj: Perfil | null | undefined, cardKey: string): boolean {
  if (!perfilObj) return false
  if (perfilObj.bloqueadoKpisDashboard === true) return true
  if (Array.isArray(perfilObj.bloqueadoCardsDashboard) && perfilObj.bloqueadoCardsDashboard.includes(cardKey)) {
    return true
  }
  return false
}

/**
 * Verifica se um card superior específico da página de Alunos deve ter seus dados ocultados para o perfil.
 */
export function isAlunosCardHidden(perfilObj: Perfil | null | undefined, cardKey: string): boolean {
  if (!perfilObj) return false
  if (perfilObj.bloqueadoKpisAlunos === true) return true
  if (Array.isArray(perfilObj.bloqueadoCardsAlunos) && perfilObj.bloqueadoCardsAlunos.includes(cardKey)) {
    return true
  }
  return false
}

/**
 * Verifica se qualquer indicador quantitativo de Alunos está oculto para o perfil
 * (usado também para ocultar a contagem total no rodapé de paginação).
 */
export function isAnyAlunosCardHidden(perfilObj: Perfil | null | undefined): boolean {
  if (!perfilObj) return false
  if (perfilObj.bloqueadoKpisAlunos === true) return true
  if (Array.isArray(perfilObj.bloqueadoCardsAlunos) && perfilObj.bloqueadoCardsAlunos.length > 0) {
    return true
  }
  return false
}

/**
 * Verifica se um card superior específico da página de Turmas deve ter seus dados ocultados para o perfil.
 */
export function isTurmasCardHidden(perfilObj: Perfil | null | undefined, cardKey: string): boolean {
  if (!perfilObj) return false
  if (perfilObj.bloqueadoKpisTurmas === true) return true
  if (Array.isArray(perfilObj.bloqueadoCardsTurmas) && perfilObj.bloqueadoCardsTurmas.includes(cardKey)) {
    return true
  }
  return false
}

/**
 * Verifica se qualquer indicador quantitativo de Turmas está oculto para o perfil.
 */
export function isAnyTurmasCardHidden(perfilObj: Perfil | null | undefined): boolean {
  if (!perfilObj) return false
  if (perfilObj.bloqueadoKpisTurmas === true) return true
  if (Array.isArray(perfilObj.bloqueadoCardsTurmas) && perfilObj.bloqueadoCardsTurmas.length > 0) {
    return true
  }
  return false
}

/**
 * Verifica se a página Plataforma SHAI (dentro do módulo Gestão de Pessoas) está oculta/bloqueada para o perfil.
 */
export function isPlataformaShaiBlocked(perfilObj: Perfil | null | undefined): boolean {
  if (!perfilObj) return false
  if (perfilObj.bloqueadoGestaoPessoas === true) return true
  if (perfilObj.bloqueadoPlataformaShai === true) return true
  return false
}

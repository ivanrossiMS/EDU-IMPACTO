export type PlayPortalAccent =
  | 'violet'
  | 'rose'
  | 'amber'
  | 'fuchsia'
  | 'indigo'
  | 'emerald'
  | 'cyan'
  | 'gold'

export interface PlayPortalMeta {
  subtitle: string
  accent: PlayPortalAccent
  section: 'play' | 'progress' | 'studio' | 'manage'
  badgeKey?: 'openRooms' | 'pendingDuels' | 'claimableMissions'
}

export interface AccentThemeTokens {
  pillBg: string
  pillBorder: string
  pillGlow: string
  railGradient: string
  iconBoxActive: string
  iconTextActive: string
  mobileGlow: string
  cardGradient: string
}

export const ACCENT_TOKENS: Record<PlayPortalAccent, AccentThemeTokens> = {
  violet: {
    pillBg: 'from-violet-500/26 via-purple-500/14 to-fuchsia-500/10',
    pillBorder: 'border-violet-400/45',
    pillGlow: 'shadow-[0_10px_28px_-10px_rgba(139,92,246,0.65)]',
    railGradient: 'from-violet-400 via-fuchsia-400 to-cyan-400',
    iconBoxActive: 'bg-violet-500/25 border-violet-300/45 shadow-[0_0_16px_rgba(139,92,246,0.45)]',
    iconTextActive: 'text-violet-200',
    mobileGlow: 'text-violet-200',
    cardGradient: 'from-violet-600/25 via-purple-600/12 to-slate-900/90',
  },
  rose: {
    pillBg: 'from-rose-500/26 via-pink-500/14 to-orange-500/10',
    pillBorder: 'border-rose-400/45',
    pillGlow: 'shadow-[0_10px_28px_-10px_rgba(244,63,94,0.6)]',
    railGradient: 'from-rose-400 via-pink-400 to-amber-300',
    iconBoxActive: 'bg-rose-500/25 border-rose-300/45 shadow-[0_0_16px_rgba(244,63,94,0.45)]',
    iconTextActive: 'text-rose-200',
    mobileGlow: 'text-rose-200',
    cardGradient: 'from-rose-600/25 via-pink-600/12 to-slate-900/90',
  },
  amber: {
    pillBg: 'from-amber-500/26 via-orange-500/14 to-yellow-500/10',
    pillBorder: 'border-amber-400/45',
    pillGlow: 'shadow-[0_10px_28px_-10px_rgba(245,158,11,0.58)]',
    railGradient: 'from-amber-300 via-orange-400 to-yellow-300',
    iconBoxActive: 'bg-amber-500/25 border-amber-300/45 shadow-[0_0_16px_rgba(245,158,11,0.45)]',
    iconTextActive: 'text-amber-200',
    mobileGlow: 'text-amber-200',
    cardGradient: 'from-amber-500/25 via-orange-500/12 to-slate-900/90',
  },
  fuchsia: {
    pillBg: 'from-fuchsia-500/26 via-pink-500/14 to-violet-500/10',
    pillBorder: 'border-fuchsia-400/45',
    pillGlow: 'shadow-[0_10px_28px_-10px_rgba(217,70,239,0.6)]',
    railGradient: 'from-fuchsia-400 via-pink-400 to-violet-400',
    iconBoxActive: 'bg-fuchsia-500/25 border-fuchsia-300/45 shadow-[0_0_16px_rgba(217,70,239,0.45)]',
    iconTextActive: 'text-fuchsia-200',
    mobileGlow: 'text-fuchsia-200',
    cardGradient: 'from-fuchsia-600/25 via-pink-600/12 to-slate-900/90',
  },
  indigo: {
    pillBg: 'from-indigo-500/26 via-blue-500/14 to-cyan-500/10',
    pillBorder: 'border-indigo-400/45',
    pillGlow: 'shadow-[0_10px_28px_-10px_rgba(99,102,241,0.6)]',
    railGradient: 'from-indigo-400 via-sky-400 to-cyan-300',
    iconBoxActive: 'bg-indigo-500/25 border-indigo-300/45 shadow-[0_0_16px_rgba(99,102,241,0.45)]',
    iconTextActive: 'text-indigo-200',
    mobileGlow: 'text-indigo-200',
    cardGradient: 'from-indigo-600/25 via-blue-600/12 to-slate-900/90',
  },
  emerald: {
    pillBg: 'from-emerald-500/26 via-teal-500/14 to-cyan-500/10',
    pillBorder: 'border-emerald-400/45',
    pillGlow: 'shadow-[0_10px_28px_-10px_rgba(16,185,129,0.6)]',
    railGradient: 'from-emerald-300 via-teal-400 to-cyan-400',
    iconBoxActive: 'bg-emerald-500/25 border-emerald-300/45 shadow-[0_0_16px_rgba(16,185,129,0.45)]',
    iconTextActive: 'text-emerald-200',
    mobileGlow: 'text-emerald-200',
    cardGradient: 'from-emerald-600/25 via-teal-600/12 to-slate-900/90',
  },
  cyan: {
    pillBg: 'from-cyan-500/26 via-sky-500/14 to-teal-500/10',
    pillBorder: 'border-cyan-400/45',
    pillGlow: 'shadow-[0_10px_28px_-10px_rgba(6,182,212,0.6)]',
    railGradient: 'from-cyan-300 via-sky-400 to-blue-400',
    iconBoxActive: 'bg-cyan-500/25 border-cyan-300/45 shadow-[0_0_16px_rgba(6,182,212,0.45)]',
    iconTextActive: 'text-cyan-200',
    mobileGlow: 'text-cyan-200',
    cardGradient: 'from-cyan-600/25 via-sky-600/12 to-slate-900/90',
  },
  gold: {
    pillBg: 'from-yellow-500/26 via-amber-500/14 to-orange-500/10',
    pillBorder: 'border-yellow-400/45',
    pillGlow: 'shadow-[0_10px_28px_-10px_rgba(234,179,8,0.6)]',
    railGradient: 'from-yellow-300 via-amber-400 to-orange-400',
    iconBoxActive: 'bg-yellow-500/25 border-yellow-300/45 shadow-[0_0_16px_rgba(234,179,8,0.45)]',
    iconTextActive: 'text-yellow-200',
    mobileGlow: 'text-yellow-200',
    cardGradient: 'from-yellow-500/25 via-amber-500/12 to-slate-900/90',
  },
}

export function getPortalMeta(href: string, opts: { isStaff: boolean; isFamilyReadOnly: boolean }): PlayPortalMeta {
  if (opts.isStaff) {
    switch (href) {
      case '/impacto-play':
        return { subtitle: 'Central de jogos', accent: 'violet', section: 'studio' }
      case '/impacto-play/banco':
        return { subtitle: 'Acervo BNCC & IA', accent: 'cyan', section: 'studio' }
      case '/impacto-play/professor':
        return { subtitle: 'Show ao vivo em sala', accent: 'fuchsia', section: 'studio' }
      case '/impacto-play/arena':
        return { subtitle: 'Assistir via código PIN', accent: 'rose', section: 'studio', badgeKey: 'openRooms' }
      case '/impacto-play/ranking':
        return { subtitle: 'Líderes & turmas', accent: 'gold', section: 'manage' }
      case '/impacto-play/historico':
        return { subtitle: 'Relatórios das partidas', accent: 'indigo', section: 'manage' }
      case '/impacto-play/configuracoes':
        return { subtitle: 'Economia, loja & regras', accent: 'amber', section: 'manage' }
      default:
        return { subtitle: 'Painel', accent: 'violet', section: 'studio' }
    }
  }

  if (opts.isFamilyReadOnly) {
    switch (href) {
      case '/impacto-play':
        return { subtitle: 'Evolução & destaques', accent: 'cyan', section: 'play' }
      case '/impacto-play/ranking':
        return { subtitle: 'Posição na escola', accent: 'gold', section: 'progress' }
      case '/impacto-play/duelos':
        return { subtitle: 'Desafios recentes', accent: 'fuchsia', section: 'play', badgeKey: 'pendingDuels' }
      case '/impacto-play/historico':
        return { subtitle: 'Salas & desempenho', accent: 'indigo', section: 'progress' }
      case '/impacto-play/missoes':
        return { subtitle: 'Metas & conquistas', accent: 'emerald', section: 'progress', badgeKey: 'claimableMissions' }
      case '/impacto-play/geo':
        return { subtitle: 'Passaporte & evolução', accent: 'cyan', section: 'progress' }
      default:
        return { subtitle: 'Acompanhamento', accent: 'cyan', section: 'play' }
    }
  }

  switch (href) {
    case '/impacto-play':
      return { subtitle: 'Escolha seu jogo', accent: 'violet', section: 'play' }
    case '/impacto-play/quiz':
      return { subtitle: 'Início do Quiz', accent: 'violet', section: 'play' }
    case '/impacto-play/arena':
      return { subtitle: 'Salas em tempo real', accent: 'rose', section: 'play', badgeKey: 'openRooms' }
    case '/impacto-play/solo':
      return { subtitle: 'Treino relâmpago', accent: 'amber', section: 'play' }
    case '/impacto-play/duelos':
      return { subtitle: 'Batalhas 1v1 & 2v2', accent: 'fuchsia', section: 'play', badgeKey: 'pendingDuels' }
    case '/impacto-play/historico':
      return { subtitle: 'Replays & estatísticas', accent: 'indigo', section: 'progress' }
    case '/impacto-play/avatar':
      return { subtitle: 'Skins, bordas & loja', accent: 'emerald', section: 'progress' }
    case '/impacto-play/missoes':
      return { subtitle: 'Recompensas & XP', accent: 'cyan', section: 'progress', badgeKey: 'claimableMissions' }
    case '/impacto-play/ranking':
      return { subtitle: 'Pódio & liga escolar', accent: 'gold', section: 'progress' }
    default:
      return { subtitle: 'Portal', accent: 'violet', section: 'play' }
  }
}

export const MOBILE_PRIMARY_HREFS = {
  student: ['/impacto-play', '/impacto-play/avatar', '/impacto-play/missoes', '/impacto-play/ranking'],
  familyReadOnly: ['/impacto-play', '/impacto-play/ranking', '/impacto-play/duelos', '/impacto-play/missoes'],
  staff: ['/impacto-play', '/impacto-play/banco', '/impacto-play/professor', '/impacto-play/arena'],
} as const

export type PlayGameContext = 'quiz' | 'snake' | 'geoguess'

export const PLAY_ACTIVE_GAME_STORAGE_KEY = 'impacto_play_active_game_v1'

function matchesPlayRoute(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

export function isPlayHubRoot(pathname: string | null | undefined): boolean {
  return pathname === '/impacto-play' || pathname === '/impacto-play/'
}

export function getRouteGameContext(pathname: string | null | undefined): PlayGameContext | null {
  if (!pathname) return null
  if (
    matchesPlayRoute(pathname, '/impacto-play/quiz') ||
    matchesPlayRoute(pathname, '/impacto-play/arena') ||
    matchesPlayRoute(pathname, '/impacto-play/solo') ||
    matchesPlayRoute(pathname, '/impacto-play/duelos')
  ) {
    return 'quiz'
  }
  if (matchesPlayRoute(pathname, '/impacto-play/snake')) {
    return 'snake'
  }
  if (matchesPlayRoute(pathname, '/impacto-play/geo') || matchesPlayRoute(pathname, '/impacto-play/geoguess')) {
    return 'geoguess'
  }
  return null
}

export function isSharedPlayRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  return (
    matchesPlayRoute(pathname, '/impacto-play/avatar') ||
    matchesPlayRoute(pathname, '/impacto-play/missoes') ||
    matchesPlayRoute(pathname, '/impacto-play/ranking') ||
    matchesPlayRoute(pathname, '/impacto-play/historico')
  )
}

export function resolveNextStoredGameContext(
  currentStored: PlayGameContext | null,
  pathname: string | null | undefined,
  opts?: { disabled?: boolean }
): PlayGameContext | null {
  if (opts?.disabled || isPlayHubRoot(pathname)) {
    return null
  }
  const routeGame = getRouteGameContext(pathname)
  if (routeGame) {
    return routeGame
  }
  if (isSharedPlayRoute(pathname)) {
    return currentStored
  }
  return null
}

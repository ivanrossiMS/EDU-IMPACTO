export type SnakeGameMode =
  | 'arena_global'
  | 'batalha_turmas'
  | 'sobrevivencia'
  | 'chuva_bonus'
  | 'duelo_1v1'
  | 'equipes'
  | 'contra_tempo'

export function isSnakeTimedMode(mode?: SnakeGameMode | string | null): boolean {
  return mode !== 'sobrevivencia'
}

export type SnakeTeamColor = 'azul' | 'vermelho' | 'verde' | 'ouro'

export interface SnakeTeamMeta {
  id: SnakeTeamColor
  name: string
  emoji: string
  color: string
  secondaryColor: string
  badgeBg: string
  borderClass: string
  preferredSkinId: string
}

export const SNAKE_TEAM_COLORS: SnakeTeamColor[] = ['azul', 'vermelho', 'verde', 'ouro']

export const SNAKE_TEAM_META: Record<SnakeTeamColor, SnakeTeamMeta> = {
  azul: {
    id: 'azul',
    name: 'Time Azul',
    emoji: '🔵',
    color: '#3b82f6',
    secondaryColor: '#22d3ee',
    badgeBg: 'bg-blue-500/20 text-blue-200 border-blue-400/45',
    borderClass: 'border-blue-400/50',
    preferredSkinId: 'cobalt_lightning',
  },
  vermelho: {
    id: 'vermelho',
    name: 'Time Vermelho',
    emoji: '🔴',
    color: '#f43f5e',
    secondaryColor: '#fb7185',
    badgeBg: 'bg-rose-500/20 text-rose-200 border-rose-400/45',
    borderClass: 'border-rose-400/50',
    preferredSkinId: 'ruby_dragon',
  },
  verde: {
    id: 'verde',
    name: 'Time Verde',
    emoji: '🟢',
    color: '#10b981',
    secondaryColor: '#34d399',
    badgeBg: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45',
    borderClass: 'border-emerald-400/50',
    preferredSkinId: 'emerald_prism',
  },
  ouro: {
    id: 'ouro',
    name: 'Time Ouro',
    emoji: '🟡',
    color: '#facc15',
    secondaryColor: '#f59e0b',
    badgeBg: 'bg-amber-500/20 text-amber-200 border-amber-400/45',
    borderClass: 'border-amber-400/50',
    preferredSkinId: 'imperial_crown',
  },
}

export type SnakeCosmeticCategory = 'skin' | 'head' | 'hat' | 'trail'

export type SnakePowerId =
  | 'shield'
  | 'magnet'
  | 'ghost'
  | 'turbo'
  | 'freeze'
  | 'second_chance'
  | 'teleport'
  | 'split'
  | 'hurricane'
  | 'phoenix'
  | 'dominance'
  | 'lightning_dash'
  | 'bomb_trail'
  | 'vampire_bite'
  | 'prism_wall'
  | 'black_hole'
  | 'chrono_field'
  | 'midas_touch'
  | 'stealth_cloak'
  | 'reverse_polarity'

export type SnakeArenaWeatherId =
  | 'normal'
  | 'blackout_neon'
  | 'zero_gravity'
  | 'super_turbo'
  | 'gem_fever'

export interface SnakeArenaWeatherDef {
  id: SnakeArenaWeatherId
  icon: string
  name: string
  description: string
  color: string
  secondaryColor: string
}

export const SNAKE_ARENA_WEATHERS: Record<SnakeArenaWeatherId, SnakeArenaWeatherDef> = {
  normal: {
    id: 'normal',
    icon: '🌌',
    name: 'Espaço Estável',
    description: 'Condições padrão da arena.',
    color: '#38bdf8',
    secondaryColor: '#818cf8',
  },
  blackout_neon: {
    id: 'blackout_neon',
    icon: '🌑',
    name: 'Apagão Neon',
    description: 'Arena escurecida: só cobras, gemas e rastro brilham no escuro!',
    color: '#a855f7',
    secondaryColor: '#22d3ee',
  },
  zero_gravity: {
    id: 'zero_gravity',
    icon: '🪐',
    name: 'Gravidade Zero',
    description: 'Velocidade +18% e curvas espaciais suaves em toda a arena!',
    color: '#38bdf8',
    secondaryColor: '#34d399',
  },
  super_turbo: {
    id: 'super_turbo',
    icon: '⚡',
    name: 'Tempestade Super Turbo',
    description: 'Energia de Turbo ilimitada e sem superaquecimento por 20s!',
    color: '#facc15',
    secondaryColor: '#fb7185',
  },
  gem_fever: {
    id: 'gem_fever',
    icon: '💎',
    name: 'Febre de Gemas',
    description: 'Minas neutralizadas e gemas bônus valem o dobro de massa!',
    color: '#34d399',
    secondaryColor: '#facc15',
  },
}

export type SnakeSkinPattern =
  | 'smooth'
  | 'chevron'
  | 'scales'
  | 'stars'
  | 'stripe'
  | 'circuit'
  | 'prism'
  | 'flame'
  | 'aurora_wave'
  | 'cyber_pulse'
  | 'matrix_rain'
  | 'plasma_core'
  | 'diamond_holo'
  | 'lava_crack'

export type SnakeHeadCharacterId =
  | 'classic'
  | 'capybara'
  | 'cyber_bot'
  | 'dragon'
  | 'axolotl'
  | 'shark'
  | 'alien'
  | 'cat'
  | 'fox'
  | 'panda'
  | 'owl'
  | 'wolf_cyber'
  | 'unicorn'
  | 'mecha_titan'
  | 'phoenix_spirit'
  | 'celestial_guardian'

export type SnakeHatAccessoryId =
  | 'none'
  | 'crown'
  | 'visor'
  | 'capy_ears'
  | 'ninja'
  | 'astronaut'
  | 'halo'
  | 'horns'
  | 'star_glasses'
  | 'party_crown'
  | 'headphones'
  | 'wizard_hat'
  | 'samurai_kabuto'
  | 'orbit_satellites'
  | 'mecha_wings'
  | 'cosmic_crown'

export type SnakeTrailEffectId =
  | 'neon_sparks'
  | 'solar_flames'
  | 'star_dust'
  | 'ice_shards'
  | 'rainbow_prism'
  | 'lightning_arcs'
  | 'heart_pulse'
  | 'sakura_petals'
  | 'emerald_matrix'
  | 'cyber_glitches'
  | 'gold_coins'
  | 'void_vortex'

export interface SnakeModeMeta {
  id: SnakeGameMode
  emoji: string
  name: string
  shortTag: string
  description: string
  rulesSummary: string
  defaultDurationSec: number
  maxPlayers: number
  allowRespawn: boolean
  friendlyFireOff: boolean
  teamBased: boolean
  accentColor: string
}

export const SNAKE_MODES: SnakeModeMeta[] = [
  {
    id: 'arena_global',
    emoji: '🌎',
    name: 'Arena Global',
    shortTag: 'Todos Juntos',
    description: 'Todos os alunos do colégio competem juntos na arena gigante com bots IA adaptativos e ação contínua.',
    rulesSummary: 'Respawn em 2,5s • Coroa ao líder • Eventos de Cometa e Mega Núcleo',
    defaultDurationSec: 240,
    maxPlayers: 24,
    allowRespawn: true,
    friendlyFireOff: false,
    teamBased: false,
    accentColor: '#22d3ee',
  },
  {
    id: 'batalha_turmas',
    emoji: '🏫',
    name: 'Batalha de Turmas',
    shortTag: 'Turma vs Turma',
    description: 'Turmas competem pela maior pontuação coletiva e abates! Colegas da mesma sala atravessam uns aos outros.',
    rulesSummary: 'Sem fogo amigo na turma • Soma coletiva de massa e abates',
    defaultDurationSec: 240,
    maxPlayers: 30,
    allowRespawn: true,
    friendlyFireOff: true,
    teamBased: true,
    accentColor: '#a78bfa',
  },
  {
    id: 'sobrevivencia',
    emoji: '👑',
    name: 'Sobrevivência',
    shortTag: 'Battle Royale',
    description: 'Última cobrinha sobrevivente vence! Uma tempestade elétrica fecha progressivamente as bordas da arena, sem limite de tempo.',
    rulesSummary: 'Sem tempo limite • Sem respawn • Zona fecha a cada 25s • Espectador ao cair',
    defaultDurationSec: 0,
    maxPlayers: 18,
    allowRespawn: false,
    friendlyFireOff: false,
    teamBased: false,
    accentColor: '#f59e0b',
  },
  {
    id: 'chuva_bonus',
    emoji: '💎',
    name: 'Chuva de Bônus',
    shortTag: 'Crescimento 3×',
    description: 'Arena turbinada com 3× mais Gemas Mega, Caixas Surpresa, Mega Núcleos e Poderes para ficar gigante rápido!',
    rulesSummary: '3× Gemas e Poderes • Crescimento acelerado em largura e comprimento',
    defaultDurationSec: 180,
    maxPlayers: 20,
    allowRespawn: true,
    friendlyFireOff: false,
    teamBased: false,
    accentColor: '#34d399',
  },
  {
    id: 'duelo_1v1',
    emoji: '⚔️',
    name: 'Duelo 1x1',
    shortTag: 'PvP Direto',
    description: 'Dois jogadores disputam diretamente pelo domínio da arena em confronto rápido de reflexos e poderes.',
    rulesSummary: '2 jogadores • Arena tática • Vence quem tiver mais massa/abates',
    defaultDurationSec: 150,
    maxPlayers: 2,
    allowRespawn: true,
    friendlyFireOff: false,
    teamBased: false,
    accentColor: '#f43f5e',
  },
  {
    id: 'equipes',
    emoji: '👥',
    name: 'Equipes',
    shortTag: '4 Cores',
    description: 'Times identificados por cores (Azul, Vermelho, Verde e Ouro) cooperam para cercar adversários.',
    rulesSummary: 'Aliados atravessam uns aos outros • Placar coletivo por cor',
    defaultDurationSec: 210,
    maxPlayers: 24,
    allowRespawn: true,
    friendlyFireOff: true,
    teamBased: true,
    accentColor: '#3b82f6',
  },
  {
    id: 'contra_tempo',
    emoji: '⏱️',
    name: 'Contra o Tempo',
    shortTag: '2m30s Sprint',
    description: 'Maior pontuação e massa dentro do tempo limite! Nos últimos 30s ativa Frenesi 2× na arena inteira.',
    rulesSummary: 'Respawn 1,5s mantendo 35% da massa • Frenesi 2× nos últimos 30s',
    defaultDurationSec: 150,
    maxPlayers: 20,
    allowRespawn: true,
    friendlyFireOff: false,
    teamBased: false,
    accentColor: '#ec4899',
  },
]

export interface SnakePowerDef {
  id: SnakePowerId
  icon: string
  name: string
  shortName: string
  description: string
  durationMs: number
  color: string
  secondaryColor: string
  isPassiveTrigger?: boolean
}

export const SNAKE_POWER_DURATION_MS = 10_000
export const SNAKE_POWER_BANNER_MS = 4_500

export const SNAKE_POWERS: Record<SnakePowerId, SnakePowerDef> = {
  shield: {
    id: 'shield',
    icon: '🛡️',
    name: 'Escudo Quantum',
    shortName: 'Escudo',
    description: 'Protege contra 1 colisão letal, destrói minas por bônus e repele inimigos por 10s.',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#22d3ee',
    secondaryColor: '#3b82f6',
  },
  magnet: {
    id: 'magnet',
    icon: '🧲',
    name: 'Magnetismo',
    shortName: 'Magnetismo',
    description: 'Atrai orbes, espólio e gemas bônus em espiral para a sua boca por 10s.',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#a78bfa',
    secondaryColor: '#e879f9',
  },
  ghost: {
    id: 'ghost',
    icon: '👻',
    name: 'Forma Fantasma',
    shortName: 'Fantasma',
    description: 'Fica etéreo e atravessa o corpo dos adversários sem colidir por 10s.',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#818cf8',
    secondaryColor: '#34d399',
  },
  turbo: {
    id: 'turbo',
    icon: '🚀',
    name: 'Hiper Turbo',
    shortName: 'Turbo',
    description: 'Velocidade sônica contínua sem gastar energia nem cooldown por 10s.',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#38bdf8',
    secondaryColor: '#f472b6',
  },
  freeze: {
    id: 'freeze',
    icon: '🧊',
    name: 'Zero Absoluto',
    shortName: 'Congelar',
    description: 'Onda glacial congela e reduz em 50% a velocidade de adversários próximos por 10s.',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#7dd3fc',
    secondaryColor: '#0ea5e9',
  },
  second_chance: {
    id: 'second_chance',
    icon: '❤️',
    name: 'Segunda Chance',
    shortName: '2ª Chance',
    description: 'Armado por 10s: se sofrer eliminação, ressuscita em área segura com 75% do tamanho!',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#fb7185',
    secondaryColor: '#f43f5e',
    isPassiveTrigger: true,
  },
  teleport: {
    id: 'teleport',
    icon: '🌀',
    name: 'Teletransporte',
    shortName: 'Teleporte',
    description: 'Dobra espacial instantânea para o setor mais seguro da arena com 2s de invencibilidade ao usar!',
    durationMs: 2_000,
    color: '#e879f9',
    secondaryColor: '#22d3ee',
  },
  split: {
    id: 'split',
    icon: '🐍',
    name: 'Divisão Holográfica',
    shortName: 'Divisão',
    description: 'Cria uma cópia holográfica tática que desliza em flanco para confundir adversários por 10s.',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#34d399',
    secondaryColor: '#22d3ee',
  },
  hurricane: {
    id: 'hurricane',
    icon: '🌪️',
    name: 'Furacão Cósmico',
    shortName: 'Furacão',
    description: 'Ciclone intenso que repele e arremessa todos os inimigos para fora do seu raio por 10s.',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#60a5fa',
    secondaryColor: '#a78bfa',
  },
  phoenix: {
    id: 'phoenix',
    icon: '🔥',
    name: 'Asas da Fênix',
    shortName: 'Fênix',
    description: 'Chamas da Fênix por 10s: ao cair, renasce mantendo 65% do tamanho com explosão de fogo!',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#fb923c',
    secondaryColor: '#facc15',
    isPassiveTrigger: true,
  },
  dominance: {
    id: 'dominance',
    icon: '👑',
    name: 'Dominância Real',
    shortName: 'Dominância',
    description: 'Invencibilidade, magnetismo e crescimento automático contínuo em largura e comprimento por 10s!',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#facc15',
    secondaryColor: '#f97316',
  },
  lightning_dash: {
    id: 'lightning_dash',
    icon: '⚡',
    name: 'Chicote Elétrico',
    shortName: 'Chicote',
    description: 'Dispara surtos elétricos frontais a cada 2s que deixam rastro energizado e eletrocutam rivais por 10s.',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#38bdf8',
    secondaryColor: '#fde047',
  },
  bomb_trail: {
    id: 'bomb_trail',
    icon: '💣',
    name: 'Rastro Explosivo',
    shortName: 'Bombas',
    description: 'Solta micro-bombas magnéticas pela cauda que detonam perseguidores e geram espólio por 10s.',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#fb7185',
    secondaryColor: '#f97316',
  },
  vampire_bite: {
    id: 'vampire_bite',
    icon: '🧛',
    name: 'Sifão Vampírico',
    shortName: 'Vampiro',
    description: 'Emite feixes carmesim que drenam massa continuamente de adversários próximos por 10s!',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#e11d48',
    secondaryColor: '#c084fc',
  },
  prism_wall: {
    id: 'prism_wall',
    icon: '💎',
    name: 'Barreira Prisma',
    shortName: 'Barreira',
    description: 'Cristaliza seu rastro em muralha sólida luminosa por 3,5s para cercar e prender rivais!',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#2dd4bf',
    secondaryColor: '#38bdf8',
  },
  black_hole: {
    id: 'black_hole',
    icon: '🕳️',
    name: 'Buraco Negro',
    shortName: 'Buraco Negro',
    description: 'Gera um vórtice gravitacional que suga orbes, gemas e puxa os pontos do corpo dos oponentes por 10s!',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#a855f7',
    secondaryColor: '#6366f1',
  },
  chrono_field: {
    id: 'chrono_field',
    icon: '⏳',
    name: 'Bolha Temporal',
    shortName: 'Temporal',
    description: 'Desacelera adversários dentro do campo temporal em 55% enquanto aumenta sua agilidade por 10s.',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#22d3ee',
    secondaryColor: '#a78bfa',
  },
  midas_touch: {
    id: 'midas_touch',
    icon: '✨',
    name: 'Toque de Midas',
    shortName: 'Midas',
    description: 'Alquimia 24K por 10s: vira Ouro puro, converte orbes em Ouro (2,5× pts + Turbo) e abates geram chuva de moedas!',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#facc15',
    secondaryColor: '#f59e0b',
  },
  stealth_cloak: {
    id: 'stealth_cloak',
    icon: '🦎',
    name: 'Camaleão Ninja',
    shortName: 'Camaleão',
    description: 'Fica 88% translúcido, some do minimapa e ganha +15% de velocidade para emboscadas por 10s!',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#10b981',
    secondaryColor: '#64748b',
  },
  reverse_polarity: {
    id: 'reverse_polarity',
    icon: '🧲',
    name: 'Polaridade Reversa',
    shortName: 'Polaridade',
    description: 'Repele alimentos e gemas próximos dos adversários, dificultando sua coleta por 10s!',
    durationMs: SNAKE_POWER_DURATION_MS,
    color: '#fb7185',
    secondaryColor: '#38bdf8',
  },
}

export const ALL_SNAKE_POWER_IDS = Object.keys(SNAKE_POWERS) as SnakePowerId[]

export type SnakeSkillComboId =
  | 'double_impact'
  | 'king_slayer'
  | 'perfect_dodge'
  | 'portal_master'
  | 'big_brain'
  | 'team_legend'
  | 'titan_hunter'

export interface SnakeSkillComboDef {
  id: SnakeSkillComboId
  icon: string
  name: string
  description: string
  bonusScore: number
  color: string
  secondaryColor: string
}

export const SNAKE_SKILL_COMBOS: Record<SnakeSkillComboId, SnakeSkillComboDef> = {
  double_impact: {
    id: 'double_impact',
    icon: '💥',
    name: 'Double Impact',
    description: 'Duas eliminações consecutivas',
    bonusScore: 150,
    color: '#fb923c',
    secondaryColor: '#facc15',
  },
  king_slayer: {
    id: 'king_slayer',
    icon: '👑',
    name: 'King Slayer',
    description: 'Eliminar o líder da arena',
    bonusScore: 260,
    color: '#facc15',
    secondaryColor: '#f97316',
  },
  perfect_dodge: {
    id: 'perfect_dodge',
    icon: '🦋',
    name: 'Perfect Dodge',
    description: 'Executar uma esquiva perfeita',
    bonusScore: 110,
    color: '#22d3ee',
    secondaryColor: '#34d399',
  },
  portal_master: {
    id: 'portal_master',
    icon: '🌀',
    name: 'Portal Master',
    description: 'Realizar uma manobra usando portais',
    bonusScore: 140,
    color: '#e879f9',
    secondaryColor: '#38bdf8',
  },
  big_brain: {
    id: 'big_brain',
    icon: '🧠',
    name: 'Big Brain',
    description: 'Derrotar uma cobra maior utilizando estratégia',
    bonusScore: 220,
    color: '#a78bfa',
    secondaryColor: '#38bdf8',
  },
  team_legend: {
    id: 'team_legend',
    icon: '🤝',
    name: 'Team Legend',
    description: 'Salvar um companheiro de equipe',
    bonusScore: 200,
    color: '#34d399',
    secondaryColor: '#22d3ee',
  },
  titan_hunter: {
    id: 'titan_hunter',
    icon: '🐉',
    name: 'Titan Hunter',
    description: 'Participar da derrota de um chefão',
    bonusScore: 250,
    color: '#f59e0b',
    secondaryColor: '#ef4444',
  },
}

export const ALL_SNAKE_SKILL_COMBO_IDS = Object.keys(SNAKE_SKILL_COMBOS) as SnakeSkillComboId[]

export interface SnakeSkinDef {
  id: string
  name: string
  rarity: 'common' | 'rare' | 'epic' | 'legendary'
  priceCoins: number
  isFree?: boolean
  c1: string
  c2: string
  c3: string
  hi: string
  rim: string
  pattern: SnakeSkinPattern
}

export const SNAKE_SKINS: SnakeSkinDef[] = [
  { id: 'aurora_cyber', name: 'Aurora Cyber', rarity: 'common', priceCoins: 0, isFree: true, c1: '#22d3ee', c2: '#6366f1', c3: '#ec4899', hi: '#ecfeff', rim: '#1e1b4b', pattern: 'chevron' },
  { id: 'pearl_lunar', name: 'Pérola Iridescente', rarity: 'common', priceCoins: 0, isFree: true, c1: '#f8fafc', c2: '#cbd5e1', c3: '#93c5fd', hi: '#ffffff', rim: '#475569', pattern: 'smooth' },
  { id: 'emerald_prism', name: 'Esmeralda Prisma', rarity: 'common', priceCoins: 90, c1: '#34d399', c2: '#0d9488', c3: '#a7f3d0', hi: '#ecfdf5', rim: '#064e3b', pattern: 'scales' },
  { id: 'coral_reef', name: 'Recife Coral', rarity: 'common', priceCoins: 110, c1: '#fb7185', c2: '#14b8a6', c3: '#fef08a', hi: '#fff1f2', rim: '#134e4a', pattern: 'scales' },
  { id: 'mint_cyber', name: 'Menta Elétrica', rarity: 'common', priceCoins: 120, c1: '#5eead4', c2: '#0284c7', c3: '#f0fdfa', hi: '#ffffff', rim: '#082f49', pattern: 'stripe' },
  { id: 'cobalt_lightning', name: 'Relâmpago Cobalto', rarity: 'rare', priceCoins: 140, c1: '#38bdf8', c2: '#1d4ed8', c3: '#fde047', hi: '#e0f2fe', rim: '#172554', pattern: 'circuit' },
  { id: 'capy_gold', name: 'Capy Caramelo', rarity: 'rare', priceCoins: 160, c1: '#f59e0b', c2: '#b45309', c3: '#fde68a', hi: '#fffbeb', rim: '#451a03', pattern: 'stripe' },
  { id: 'toxic_viper', name: 'Víbora Tóxica', rarity: 'rare', priceCoins: 175, c1: '#a3e635', c2: '#15803d', c3: '#fef08a', hi: '#f7fee7', rim: '#052e16', pattern: 'scales' },
  { id: 'arctic_frost', name: 'Cristal Ártico', rarity: 'rare', priceCoins: 190, c1: '#bae6fd', c2: '#0284c7', c3: '#ffffff', hi: '#f0f9ff', rim: '#0c4a6e', pattern: 'chevron' },
  { id: 'ocean_biolum', name: 'Abismo Biolum', rarity: 'rare', priceCoins: 210, c1: '#06b6d4', c2: '#1e3a8a', c3: '#67e8f9', hi: '#cffafe', rim: '#082f49', pattern: 'aurora_wave' },
  { id: 'sakura_drift', name: 'Sakura Imperial', rarity: 'rare', priceCoins: 220, c1: '#f9a8d4', c2: '#db2777', c3: '#fff1f2', hi: '#fdf2f8', rim: '#500724', pattern: 'stars' },
  { id: 'synthwave_80', name: 'Synthwave Neon', rarity: 'epic', priceCoins: 260, c1: '#f472b6', c2: '#7c3aed', c3: '#22d3ee', hi: '#fdf2f8', rim: '#3b0764', pattern: 'circuit' },
  { id: 'ruby_dragon', name: 'Dragão Rubi', rarity: 'epic', priceCoins: 290, c1: '#fb7185', c2: '#be123c', c3: '#fbbf24', hi: '#fff1f2', rim: '#4c0519', pattern: 'scales' },
  { id: 'cyber_samurai', name: 'Samurai Neon', rarity: 'epic', priceCoins: 310, c1: '#f43f5e', c2: '#0f172a', c3: '#22d3ee', hi: '#ffe4e6', rim: '#020617', pattern: 'cyber_pulse' },
  { id: 'solar_phoenix', name: 'Fênix Solar', rarity: 'epic', priceCoins: 320, c1: '#fb923c', c2: '#e11d48', c3: '#facc15', hi: '#fef3c7', rim: '#7f1d1d', pattern: 'flame' },
  { id: 'galaxy_nebula', name: 'Galáxia Estelar', rarity: 'epic', priceCoins: 340, c1: '#a855f7', c2: '#2563eb', c3: '#38bdf8', hi: '#f3e8ff', rim: '#1e1b4b', pattern: 'stars' },
  { id: 'matrix_code', name: 'Código Matrix', rarity: 'epic', priceCoins: 350, c1: '#22c55e', c2: '#052e16', c3: '#86efac', hi: '#dcfce7', rim: '#022c22', pattern: 'matrix_rain' },
  { id: 'volcanic_magma', name: 'Magma Vulcânico', rarity: 'epic', priceCoins: 370, c1: '#451a03', c2: '#1c1917', c3: '#fb923c', hi: '#fde047', rim: '#0c0a09', pattern: 'lava_crack' },
  { id: 'obsidian_void', name: 'Sombra Obsidian', rarity: 'legendary', priceCoins: 460, c1: '#334155', c2: '#0f172a', c3: '#a855f7', hi: '#94a3b8', rim: '#020617', pattern: 'circuit' },
  { id: 'diamond_crystal', name: 'Cristal Diamante', rarity: 'legendary', priceCoins: 520, c1: '#e0f2fe', c2: '#38bdf8', c3: '#f0abfc', hi: '#ffffff', rim: '#0369a1', pattern: 'diamond_holo' },
  { id: 'rainbow_prism', name: 'Prisma Arco-Íris', rarity: 'legendary', priceCoins: 540, c1: '#f43f5e', c2: '#22d3ee', c3: '#facc15', hi: '#ffffff', rim: '#312e81', pattern: 'prism' },
  { id: 'cosmic_supernova', name: 'Supernova Cósmica', rarity: 'legendary', priceCoins: 590, c1: '#8b5cf6', c2: '#1e1b4b', c3: '#facc15', hi: '#fef08a', rim: '#090d20', pattern: 'plasma_core' },
  { id: 'imperial_crown', name: 'Ouro Imperial', rarity: 'legendary', priceCoins: 640, c1: '#fde047', c2: '#d97706', c3: '#ffffff', hi: '#fefce8', rim: '#78350f', pattern: 'chevron' },
  { id: 'quantum_celestial', name: 'Entidade Quântica', rarity: 'legendary', priceCoins: 680, c1: '#f8fafc', c2: '#6366f1', c3: '#22d3ee', hi: '#ffffff', rim: '#1e1b4b', pattern: 'aurora_wave' },
]

export interface SnakeHeadDef {
  id: SnakeHeadCharacterId
  name: string
  emoji: string
  rarity: 'common' | 'rare' | 'epic' | 'legendary'
  priceCoins: number
  isFree?: boolean
  desc: string
}

export const SNAKE_HEADS: SnakeHeadDef[] = [
  { id: 'classic', name: 'Olhos Clássicos', emoji: '👀', rarity: 'common', priceCoins: 0, isFree: true, desc: 'Expressivos e dinâmicos com piscar e rastreio de alvos.' },
  { id: 'capybara', name: 'Capivara Piloto', emoji: '🦫', rarity: 'common', priceCoins: 0, isFree: true, desc: 'A mascote do Impacto Play pilotando sua serpente!' },
  { id: 'cat', name: 'Gato Ninja Neon', emoji: '🐱', rarity: 'rare', priceCoins: 140, desc: 'Bigodes luminosos, orelhas felinas e olhar ágil.' },
  { id: 'fox', name: 'Raposa Kitsune', emoji: '🦊', rarity: 'rare', priceCoins: 160, desc: 'Orelhas pontudas místicas, marcas carmesim e brilho astuto.' },
  { id: 'axolotl', name: 'Axolote Cósmico', emoji: '🦎', rarity: 'rare', priceCoins: 170, desc: 'Brânquias luminosas vibrantes e sorriso simpático.' },
  { id: 'panda', name: 'Panda Zen', emoji: '🐼', rarity: 'rare', priceCoins: 185, desc: 'Orelhas fofas, olhar tranquilo e bochechas coradas.' },
  { id: 'shark', name: 'Tubarão Cyber', emoji: '🦈', rarity: 'epic', priceCoins: 240, desc: 'Barbatana lateral e dentes serrilhados futuristas.' },
  { id: 'cyber_bot', name: 'Android LED', emoji: '🤖', rarity: 'epic', priceCoins: 260, desc: 'Visor digital reativo que muda de expressão no Turbo.' },
  { id: 'owl', name: 'Coruja Cósmica', emoji: '🦉', rarity: 'epic', priceCoins: 275, desc: 'Penachos dourados e grandes olhos estelares de vigia.' },
  { id: 'wolf_cyber', name: 'Lobo Alfa Cyber', emoji: '🐺', rarity: 'epic', priceCoins: 300, desc: 'Blindagem tática, orelhas afiadas e olhos neon ferozes.' },
  { id: 'unicorn', name: 'Unicórnio Prisma', emoji: '🦄', rarity: 'epic', priceCoins: 330, desc: 'Chifre espiral dourado com crina arco-íris animada.' },
  { id: 'alien', name: 'Alienígena 3-Olhos', emoji: '👽', rarity: 'legendary', priceCoins: 380, desc: 'Três olhos rastreadores e antenas de radar.' },
  { id: 'mecha_titan', name: 'Titã Mecha', emoji: '🦾', rarity: 'legendary', priceCoins: 420, desc: 'Capacete robótico de combate com núcleo de energia pulsante.' },
  { id: 'phoenix_spirit', name: 'Espírito Fênix', emoji: '🔥', rarity: 'legendary', priceCoins: 460, desc: 'Crista flamejante animada e olhar incandescente.' },
  { id: 'dragon', name: 'Dragão Ancestral', emoji: '🐲', rarity: 'legendary', priceCoins: 480, desc: 'Chifres esculpidos, focinho feroz e faíscas nas narinas.' },
  { id: 'celestial_guardian', name: 'Guardião Estelar', emoji: '🌌', rarity: 'legendary', priceCoins: 540, desc: 'Máscara dourada arcana com runas brilhantes em órbita.' },
]

export interface SnakeHatDef {
  id: SnakeHatAccessoryId
  name: string
  emoji: string
  rarity: 'common' | 'rare' | 'epic' | 'legendary'
  priceCoins: number
  isFree?: boolean
}

export const SNAKE_HATS: SnakeHatDef[] = [
  { id: 'none', name: 'Sem Acessório', emoji: '✨', rarity: 'common', priceCoins: 0, isFree: true },
  { id: 'capy_ears', name: 'Orelhas Capy', emoji: '🦫', rarity: 'common', priceCoins: 75 },
  { id: 'star_glasses', name: 'Óculos Estrela', emoji: '🤩', rarity: 'common', priceCoins: 95 },
  { id: 'visor', name: 'Visor Cyber', emoji: '🕶️', rarity: 'rare', priceCoins: 130 },
  { id: 'party_crown', name: 'Chapéu Festa Neon', emoji: '🥳', rarity: 'rare', priceCoins: 145 },
  { id: 'ninja', name: 'Bandana Ninja', emoji: '🥷', rarity: 'rare', priceCoins: 150 },
  { id: 'headphones', name: 'Headset Gamer RGB', emoji: '🎧', rarity: 'rare', priceCoins: 175 },
  { id: 'astronaut', name: 'Capacete Espacial', emoji: '👩‍🚀', rarity: 'epic', priceCoins: 250 },
  { id: 'wizard_hat', name: 'Chapéu Arcano', emoji: '🧙', rarity: 'epic', priceCoins: 260 },
  { id: 'horns', name: 'Chifres Oníricos', emoji: '😈', rarity: 'epic', priceCoins: 270 },
  { id: 'samurai_kabuto', name: 'Elmo Kabuto', emoji: '⛩️', rarity: 'epic', priceCoins: 295 },
  { id: 'halo', name: 'Auréola Estelar', emoji: '😇', rarity: 'legendary', priceCoins: 390 },
  { id: 'orbit_satellites', name: 'Anéis & Satélites', emoji: '🪐', rarity: 'legendary', priceCoins: 410 },
  { id: 'crown', name: 'Coroa Real', emoji: '👑', rarity: 'legendary', priceCoins: 450 },
  { id: 'mecha_wings', name: 'Asas Cyber Neon', emoji: '🪽', rarity: 'legendary', priceCoins: 480 },
  { id: 'cosmic_crown', name: 'Coroa Celestial', emoji: '✨', rarity: 'legendary', priceCoins: 560 },
]

export interface SnakeTrailDef {
  id: SnakeTrailEffectId
  name: string
  emoji: string
  rarity: 'common' | 'rare' | 'epic' | 'legendary'
  priceCoins: number
  isFree?: boolean
  colors: string[]
}

export const SNAKE_TRAILS: SnakeTrailDef[] = [
  { id: 'neon_sparks', name: 'Faíscas Neon', emoji: '✨', rarity: 'common', priceCoins: 0, isFree: true, colors: ['#22d3ee', '#38bdf8'] },
  { id: 'ice_shards', name: 'Cristais de Gelo', emoji: '❄️', rarity: 'rare', priceCoins: 120, colors: ['#bae6fd', '#e0f2fe'] },
  { id: 'heart_pulse', name: 'Corações Neon', emoji: '💖', rarity: 'rare', priceCoins: 155, colors: ['#fb7185', '#f472b6', '#fbcfe8'] },
  { id: 'star_dust', name: 'Poeira Estelar', emoji: '🌟', rarity: 'rare', priceCoins: 160, colors: ['#fde047', '#a78bfa'] },
  { id: 'sakura_petals', name: 'Pétalas de Sakura', emoji: '🌸', rarity: 'rare', priceCoins: 180, colors: ['#f9a8d4', '#f472b6', '#fff1f2'] },
  { id: 'emerald_matrix', name: 'Chuva Matrix', emoji: '🟩', rarity: 'epic', priceCoins: 240, colors: ['#4ade80', '#10b981', '#bbf7d0'] },
  { id: 'solar_flames', name: 'Chamas Solares', emoji: '🔥', rarity: 'epic', priceCoins: 250, colors: ['#fb923c', '#f43f5e', '#facc15'] },
  { id: 'cyber_glitches', name: 'Glitch Quântico', emoji: '👾', rarity: 'epic', priceCoins: 280, colors: ['#22d3ee', '#f43f5e', '#a855f7'] },
  { id: 'lightning_arcs', name: 'Arcos Elétricos', emoji: '⚡', rarity: 'epic', priceCoins: 290, colors: ['#38bdf8', '#fde047', '#ffffff'] },
  { id: 'gold_coins', name: 'Chuva de Ouro', emoji: '🪙', rarity: 'legendary', priceCoins: 390, colors: ['#fbbf24', '#fef08a', '#f59e0b'] },
  { id: 'rainbow_prism', name: 'Prisma Arco-Íris', emoji: '🌈', rarity: 'legendary', priceCoins: 420, colors: ['#f43f5e', '#fb923c', '#facc15', '#34d399', '#38bdf8', '#a855f7'] },
  { id: 'void_vortex', name: 'Vórtice Cósmico', emoji: '🌀', rarity: 'legendary', priceCoins: 470, colors: ['#c084fc', '#6366f1', '#22d3ee'] },
]

export interface SnakeCosmeticsSelection {
  skinId: string
  headId: SnakeHeadCharacterId
  hatId: SnakeHatAccessoryId
  trailId: SnakeTrailEffectId
}

export const DEFAULT_SNAKE_COSMETICS: SnakeCosmeticsSelection = {
  skinId: 'aurora_cyber',
  headId: 'classic',
  hatId: 'none',
  trailId: 'neon_sparks',
}

export interface SnakeLobbyPlayer {
  playerId: string
  displayName: string
  level: number
  turma?: string
  avatarUrl?: string
  backgroundUrl?: string | null
  borderUrl?: string | null
  team?: SnakeTeamColor | null
  ready?: boolean
  isHost?: boolean
  joinedAt: number
}

export interface SnakeLobbyState {
  roomId: string
  mode: SnakeGameMode
  activeTeams: SnakeTeamColor[]
  teamsLocked: boolean
  players: SnakeLobbyPlayer[]
  updatedAt: number
}

export type SnakeBotDifficulty = 'easy' | 'medium' | 'hard'

export const DEFAULT_SNAKE_BOT_DIFFICULTY: SnakeBotDifficulty = 'easy'

export interface SnakeBotDifficultyDef {
  id: SnakeBotDifficulty
  label: string
  emoji: string
  color: string
  description: string
}

export const SNAKE_BOT_DIFFICULTIES: Record<SnakeBotDifficulty, SnakeBotDifficultyDef> = {
  easy: {
    id: 'easy',
    label: 'Fácil',
    emoji: '🟢',
    color: '#34d399',
    description: 'Bots mais calmos, curvas abertas e reação suave — ideal para aprender ou jogar tranquilo.',
  },
  medium: {
    id: 'medium',
    label: 'Médio',
    emoji: '🟡',
    color: '#fbbf24',
    description: 'Equilibrado e divertido — desafio justo com espaço para boas manobras e cortes.',
  },
  hard: {
    id: 'hard',
    label: 'Difícil',
    emoji: '🔴',
    color: '#fb7185',
    description: 'Reflexos rápidos, uso tático de turbo e caçada ativa na arena.',
  },
}

export function normalizeSnakeBotDifficulty(raw?: unknown): SnakeBotDifficulty {
  const val = String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
  if (val === 'easy' || val === 'facil') return 'easy'
  if (val === 'medium' || val === 'medio') return 'medium'
  if (val === 'hard' || val === 'dificil') return 'hard'
  return DEFAULT_SNAKE_BOT_DIFFICULTY
}

export interface SnakeMovementSpeedConfig {
  normalSpeedPct: number
  turboSpeedPct: number
  boostPadSpeedPct: number
  turnRatePct: number
  turboDrainPct: number
}

export interface SnakeRoomConfig {
  startingMass: 160 | 320 | 550
  botCount: number
  botDifficulty?: SnakeBotDifficulty
  bonusDensity: 'normal' | 'frenzy'
  powersEnabled: boolean
  minesEnabled: boolean
  allowedPowers: SnakePowerId[]
  movementSpeeds?: Partial<SnakeMovementSpeedConfig>
  allowedTurmas?: string[]
  invitedPlayerId?: string | null
  invitedPlayerName?: string | null
  activeTeams?: SnakeTeamColor[]
  teamsLocked?: boolean
  teamAssignments?: Record<string, SnakeTeamColor>
}

export interface SnakeTeamStanding {
  id: string
  label: string
  color: string
  score: number
  kills: number
  isMyTeam?: boolean
}

export interface SnakeMatchResultSummary {
  roomId?: string
  mode: SnakeGameMode
  finalScore: number
  maxMass: number
  maxWidthScale: number
  eliminations: number
  regicides: number
  deaths: number
  bonusGemsEaten: number
  megaCoresEaten: number
  mysteryBoxesOpened: number
  powersUsedCount: number
  powersUsed: SnakePowerId[]
  butterfliesCaught?: number
  cosmicKeysCollected?: number
  chambersOpened?: number
  ufosIntercepted?: number
  trainGemsEaten?: number
  comboMasterCounts?: Partial<Record<SnakeSkillComboId, number>>
  comboMasterTotal?: number
  comboMasterBonusScore?: number
  durationSeconds: number
  finalRank: number
  totalParticipants?: number
  teamRank?: number
  totalTeams?: number
  isWinner: boolean
  isDraw?: boolean
  earlyExit?: boolean
}

export type SnakeConcreteMusicTrackId =
  | 'neon_bounce'
  | 'turbo_hyperdrive'
  | 'cosmic_groove'
  | 'carnaval_arcade'
  | 'pixel_cobra'
  | 'boss_colosso'

export type SnakeMusicTrackId = SnakeConcreteMusicTrackId | 'aleatorio'

export const DEFAULT_SNAKE_MUSIC_TRACK_ID: SnakeConcreteMusicTrackId = 'neon_bounce'

export const CONCRETE_SNAKE_MUSIC_TRACK_IDS: SnakeConcreteMusicTrackId[] = [
  'neon_bounce',
  'turbo_hyperdrive',
  'cosmic_groove',
  'carnaval_arcade',
  'pixel_cobra',
  'boss_colosso',
]

export const ALL_SNAKE_MUSIC_TRACK_IDS: SnakeMusicTrackId[] = [
  ...CONCRETE_SNAKE_MUSIC_TRACK_IDS,
  'aleatorio',
]

export interface SnakeMusicTrackOption {
  id: SnakeMusicTrackId
  label: string
  shortLabel: string
  emoji: string
  style: string
  bpmLabel: string
  mood: string
  description: string
  recommended?: boolean
  previewable: boolean
}

export const SNAKE_MUSIC_TRACK_OPTIONS: SnakeMusicTrackOption[] = [
  {
    id: 'neon_bounce',
    label: 'Neon Bounce',
    shortLabel: 'Neon Funk',
    emoji: '⚡',
    style: 'Arcade Funk',
    bpmLabel: '124 BPM',
    mood: 'Contagiante',
    description:
      'Grooves saltitantes de baixo funk, marimba neon e batida viciante feita sob medida para a arena.',
    recommended: true,
    previewable: true,
  },
  {
    id: 'turbo_hyperdrive',
    label: 'Turbo Hyperdrive',
    shortLabel: 'Hyperdrive',
    emoji: '🚀',
    style: 'Synthwave',
    bpmLabel: '132 BPM',
    mood: 'Adrenalina',
    description:
      'Sintetizadores futuristas, baixo pulsante em oitavas e arpejos elétricos para perseguições em alta velocidade.',
    previewable: true,
  },
  {
    id: 'cosmic_groove',
    label: 'Cosmic Groove',
    shortLabel: 'Cosmic',
    emoji: '🪐',
    style: 'Future Bass',
    bpmLabel: '116 BPM',
    mood: 'Futurista & Leve',
    description:
      'Acordes espaciais suaves, kalimba cristalina com eco estéreo e balanço envolvente que não cansa os ouvidos.',
    previewable: true,
  },
  {
    id: 'carnaval_arcade',
    label: 'Festa na Arena',
    shortLabel: 'Festa',
    emoji: '🎉',
    style: 'Samba-Electro',
    bpmLabel: '128 BPM',
    mood: 'Super Divertida',
    description:
      'Mistura alegre de percussão brasileira sincopada, marimba vibrante e clima de gincana escolar.',
    previewable: true,
  },
  {
    id: 'pixel_cobra',
    label: 'Pixel Cobra 16-Bit',
    shortLabel: '16-Bit',
    emoji: '🕹️',
    style: 'Chiptune Pop',
    bpmLabel: '138 BPM',
    mood: 'Retrô Gamer',
    description:
      'Energia clássica de videogame 16-bit com linha de baixo rápida, melodias empolgantes e arpejos brilhantes.',
    previewable: true,
  },
  {
    id: 'boss_colosso',
    label: 'Arena dos Titãs',
    shortLabel: 'Titãs',
    emoji: '🔥',
    style: 'Electro Épico',
    bpmLabel: '126 BPM',
    mood: 'Competitiva',
    description:
      'Trilha de campeonato com metais sintéticos heroicos e batida de estádio para batalhas de turmas e duelos.',
    previewable: true,
  },
  {
    id: 'aleatorio',
    label: 'Rotação Aleatória',
    shortLabel: 'Aleatória',
    emoji: '🎲',
    style: 'Variada',
    bpmLabel: '6 Trilhas',
    mood: 'Surpresa',
    description:
      'Sorteia automaticamente uma das 6 trilhas musicais a cada partida para renovar a experiência.',
    previewable: false,
  },
]

export function normalizeSnakeMusicTrackId(raw: unknown): SnakeMusicTrackId {
  const val = String(raw ?? '').trim() as SnakeMusicTrackId
  return ALL_SNAKE_MUSIC_TRACK_IDS.includes(val) ? val : DEFAULT_SNAKE_MUSIC_TRACK_ID
}

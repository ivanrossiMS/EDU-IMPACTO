export type GeoContinent =
  | 'América do Sul'
  | 'América do Norte'
  | 'América Central'
  | 'Europa'
  | 'África'
  | 'Ásia'
  | 'Oceania'
  | 'Antártida'

export type GeoSegment = 'ef1' | 'ef2' | 'em'
export type GeoDifficulty = 'easy' | 'medium' | 'hard'

export type GeoModeId =
  | 'explorador_mundial'
  | 'brasil_explorer'
  | 'duelo_geografico'
  | 'world_battle'
  | 'sobrevivencia'
  | 'corrida_global'
  // Natureza (13)
  | 'praias_paradisiacas'
  | 'ilhas_mundo'
  | 'vulcoes'
  | 'montanhas_famosas'
  | 'cachoeiras'
  | 'desertos'
  | 'lagos_rios'
  | 'florestas_tropicais'
  | 'cavernas'
  | 'parques_nacionais'
  | 'geleiras'
  | 'dunas'
  | 'maravilhas_naturais'
  // Arquitetura (13)
  | 'torres_famosas'
  | 'pontes_famosas'
  | 'arranha_ceus'
  | 'monumentos_historicos'
  | 'castelos'
  | 'palacios'
  | 'catedrais_igrejas'
  | 'templos_religiosos'
  | 'pracas_famosas'
  | 'museus'
  | 'piramides'
  | 'patrimonios_unesco'
  | 'maravilhas_mundo'
  // Esportes (7)
  | 'estadios_futebol'
  | 'estadios_olimpicos'
  | 'autodromos_f1'
  | 'arenas_esportivas'
  | 'quadras_tenis'
  | 'estadios_copa'
  | 'centros_esportivos'
  // Cultura & Lazer (12)
  | 'shoppings'
  | 'parques_diversoes'
  | 'parques_aquaticos'
  | 'cenarios_filmes'
  | 'locais_historicos'
  | 'universidades_famosas'
  | 'zoologicos'
  | 'aquarios'
  | 'teatros'
  | 'restaurantes_iconicos'
  | 'mercados_tradicionais'
  | 'acontecimentos_historicos'
  // Escolar & Diário
  | 'expedicao_cooperativa'
  | 'interclasses'
  | 'desafio_diario'

export type GeoChallengeCategory = 'natureza' | 'arquitetura' | 'esportes' | 'cultura_lazer'

export type GeoScopeType = 'world' | 'continent' | 'brazil_region' | 'country' | 'challenge'

export interface GeoScopeSelection {
  type: GeoScopeType
  value: string
  label: string
  countryCode?: string
}

export type GeoSoloMedalTier = 'none' | 'bronze' | 'silver' | 'gold' | 'platinum'

export interface GeoSoloMedalRecord {
  scopeKey: string
  scopeType: GeoScopeType
  scopeLabel: string
  countryCode?: string
  bestScore: number
  maxPossibleScore: number
  bestPct: number
  medal: GeoSoloMedalTier
  attempts: number
  achievedAt: string
}

export type GeoTeamFormat = '1v1' | '2v2' | '3v3' | '4v4' | '5v5' | '6v6' | 'ffa'

export function roomUsesTeams(mode: GeoModeId | string, teamFormat?: GeoTeamFormat | null): boolean {
  if (mode === 'duelo_geografico' || mode === 'sobrevivencia' || mode === 'corrida_global') {
    return false
  }
  if (mode === 'expedicao_cooperativa' || mode === 'interclasses') {
    return teamFormat !== 'ffa' && teamFormat !== '1v1'
  }
  const modeDef = GEOGUESS_MODES.find(m => m.id === mode)
  return Boolean(modeDef?.supportsTeams && teamFormat !== 'ffa' && teamFormat !== '1v1')
}

export type GeoPowerId =
  | 'radar_continental'
  | 'bussola_magica'
  | 'raio_geografico'
  | 'tempo_extra'
  | 'detector_clima'
  | 'passaporte_secreto'
  | 'visao_historica'
  | 'palpite_duplo'
  | 'dna_geografico'
  | 'distancia_fantasma'
  | 'detetive_transito'
  | 'rastreador_solar'

export const NEW_GEOGUESS_POWER_IDS: GeoPowerId[] = [
  'dna_geografico',
  'distancia_fantasma',
  'detetive_transito',
  'rastreador_solar',
]

export const NEW_GEOGUESS_POWER_IDS_V3: GeoPowerId[] = [
  'rastreador_solar',
]

export type GeoEventId =
  | 'misterio_noturno'
  | 'sem_fronteiras'
  | 'mapa_silencioso'
  | 'destino_relampago'
  | 'pontos_dobrados'
  | 'imagem_fragmentada'
  | 'nevoa_misteriosa'
  | 'mundo_sem_cores'
  | 'expedicao_continental'
  | 'planeta_em_chamas'
  | 'sinal_intermitente'
  | 'chefao_geografico'

export const NEW_GEOGUESS_EVENT_IDS: GeoEventId[] = [
  'nevoa_misteriosa',
  'mundo_sem_cores',
  'expedicao_continental',
  'planeta_em_chamas',
  'sinal_intermitente',
  'chefao_geografico',
]

export type GeoMomentId =
  | 'PERFECT_GUESS'
  | 'COUNTRY_MASTER'
  | 'CITY_MASTER'
  | 'CONTINENT_COMBO'
  | 'WORLD_EXPLORER'
  | 'INCREDIBLE_GUESS'
  | 'LEGENDARY_DISCOVERY'
  | 'EPIC_COMEBACK'
  | 'GLOBAL_DOMINATION'

export type GeoRarity = 'common' | 'rare' | 'epic' | 'legendary'

export type GeoCategoryTag =
  // Tags base preservadas
  | 'monumento'
  | 'capital'
  | 'natureza'
  | 'cultura'
  | 'urbano'
  | 'aerea'
  | 'noturno'
  | 'polar'
  | 'tropical'
  | 'ilha'
  | 'extremo'
  | 'historico'
  | 'brasil'
  | 'praia'
  | 'montanha'
  | 'deserto'
  | 'floresta'
  // 45 tags dedicadas dos Desafios Temáticos
  | 'praias_paradisiacas'
  | 'ilhas_mundo'
  | 'vulcoes'
  | 'montanhas_famosas'
  | 'cachoeiras'
  | 'desertos'
  | 'lagos_rios'
  | 'florestas_tropicais'
  | 'cavernas'
  | 'parques_nacionais'
  | 'geleiras'
  | 'dunas'
  | 'maravilhas_naturais'
  | 'torres_famosas'
  | 'pontes_famosas'
  | 'arranha_ceus'
  | 'monumentos_historicos'
  | 'castelos'
  | 'palacios'
  | 'catedrais_igrejas'
  | 'templos_religiosos'
  | 'pracas_famosas'
  | 'museus'
  | 'piramides'
  | 'patrimonios_unesco'
  | 'maravilhas_mundo'
  | 'estadios_futebol'
  | 'estadios_olimpicos'
  | 'autodromos_f1'
  | 'arenas_esportivas'
  | 'quadras_tenis'
  | 'estadios_copa'
  | 'centros_esportivos'
  | 'shoppings'
  | 'parques_diversoes'
  | 'parques_aquaticos'
  | 'cenarios_filmes'
  | 'locais_historicos'
  | 'universidades_famosas'
  | 'zoologicos'
  | 'aquarios'
  | 'teatros'
  | 'restaurantes_iconicos'
  | 'mercados_tradicionais'
  | 'acontecimentos_historicos'

export type GeoDiscipline =
  | 'geografia'
  | 'historia'
  | 'ciencias'
  | 'ingles'
  | 'cultura'
  | 'meio_ambiente'
  | 'geopolitica'
  | 'biomas'
  | 'cartografia'

export type GeoMapProvider = 'openfreemap' | 'carto_voyager' | 'osm_raster'

export type GeoStreetViewProvider =
  | 'auto_free'
  | 'panoramax_only'
  | 'mapillary_preferred'
  | 'google_capped'

export type GeoImageQuality = 'eco' | 'balanced' | 'ultra'

export interface GeoImageQualityOption {
  id: GeoImageQuality
  label: string
  shortLabel: string
  badge: string
  resolution: string
  description: string
  recommended?: boolean
}

export const GEO_IMAGE_QUALITY_OPTIONS: GeoImageQualityOption[] = [
  {
    id: 'eco',
    label: 'Econômica (SD 2K)',
    shortLabel: 'SD',
    badge: '~200 KB • Rápida',
    resolution: '2048×1024',
    description:
      'Carrega apenas a versão leve. Ideal para Wi-Fi escolar sobrecarregado, dados móveis ou tablets antigos.',
  },
  {
    id: 'balanced',
    label: 'Alta Progressiva (SD → HD)',
    shortLabel: 'HD',
    badge: 'Rápida + Nítida',
    resolution: '2K → 5.7K+',
    description:
      'Abre a rodada na hora em 2K (sem travar o relógio) e troca em segundo plano para a imagem HD original sem piscar.',
    recommended: true,
  },
  {
    id: 'ultra',
    label: 'Ultra HD Nativa (5.7K–8K)',
    shortLabel: 'Ultra',
    badge: 'Máx. Nitidez • 3–8 MB',
    resolution: 'Até 8192px',
    description:
      'Baixa direto a fotografia original em altíssima definição (com fallback automático para SD se falhar). Recomendado para fibra e telas grandes.',
  },
]

export type GeoConcreteMusicTrackId =
  | 'horizonte_classico'
  | 'expedicao_lofi'
  | 'atlas_eletronico'
  | 'brisa_tropical'
  | 'trilha_epica'
  | 'pixel_explorer'

export type GeoMusicTrackId = GeoConcreteMusicTrackId | 'aleatorio' | 'silencio'

export const DEFAULT_GEO_MUSIC_TRACK_ID: GeoMusicTrackId = 'horizonte_classico'

export const CONCRETE_GEO_MUSIC_TRACK_IDS: GeoConcreteMusicTrackId[] = [
  'horizonte_classico',
  'expedicao_lofi',
  'atlas_eletronico',
  'brisa_tropical',
  'trilha_epica',
  'pixel_explorer',
]

export const ALL_GEO_MUSIC_TRACK_IDS: GeoMusicTrackId[] = [
  ...CONCRETE_GEO_MUSIC_TRACK_IDS,
  'aleatorio',
  'silencio',
]

export interface GeoMusicTrackOption {
  id: GeoMusicTrackId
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

export const GEO_MUSIC_TRACK_OPTIONS: GeoMusicTrackOption[] = [
  {
    id: 'horizonte_classico',
    label: 'Horizonte Clássico',
    shortLabel: 'Clássico',
    emoji: '🧭',
    style: 'Aventura',
    bpmLabel: '130 BPM',
    mood: 'Equilibrada',
    description:
      'Trilha original do Impacto - Geo com arpejos suaves e acordes cinematográficos.',
    recommended: true,
    previewable: true,
  },
  {
    id: 'expedicao_lofi',
    label: 'Expedição Lo-Fi',
    shortLabel: 'Lo-Fi',
    emoji: '🎧',
    style: 'Lo-Fi Foco',
    bpmLabel: '84 BPM',
    mood: 'Calma & Foco',
    description:
      'Piano elétrico quente com graves macios e ritmo tranquilo, ideal para concentração em sala de aula.',
    previewable: true,
  },
  {
    id: 'atlas_eletronico',
    label: 'Atlas Eletrônico',
    shortLabel: 'Synthwave',
    emoji: '⚡',
    style: 'Synthwave',
    bpmLabel: '118 BPM',
    mood: 'Energética',
    description:
      'Sintetizadores retrô-futuristas, baixo pulsante e arpejos vibrantes para disputas eletrizantes.',
    previewable: true,
  },
  {
    id: 'brisa_tropical',
    label: 'Brisa Tropical',
    shortLabel: 'Tropical',
    emoji: '🌴',
    style: 'Bossa & Marimba',
    bpmLabel: '108 BPM',
    mood: 'Alegre',
    description:
      'Balanço brasileiro leve com marimba de madeira, harmonia ensolarada e percussão delicada.',
    previewable: true,
  },
  {
    id: 'trilha_epica',
    label: 'Trilha Épica',
    shortLabel: 'Épica',
    emoji: '🏔️',
    style: 'Orquestral',
    bpmLabel: '100 BPM',
    mood: 'Cinematográfica',
    description:
      'Cordas quentes, metais heroicos e pulsação de tímpano para grandes expedições pelo planeta.',
    previewable: true,
  },
  {
    id: 'pixel_explorer',
    label: 'Pixel Explorer',
    shortLabel: 'Pixel',
    emoji: '🕹️',
    style: 'Chiptune Retrô',
    bpmLabel: '136 BPM',
    mood: 'Divertida',
    description:
      'Melodia arcade nostálgica e animada em estilo 8/16-bit perfeita para explorar o mapa.',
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
  {
    id: 'silencio',
    label: 'Sem Música',
    shortLabel: 'Silêncio',
    emoji: '🔇',
    style: 'Silencioso',
    bpmLabel: 'Só Efeitos',
    mood: 'Sem Trilha',
    description:
      'Desativa a música de fundo no Impacto - Geo para todos os alunos, mantendo os efeitos sonoros.',
    previewable: false,
  },
]

export function normalizeGeoMusicTrackId(raw: unknown): GeoMusicTrackId {
  const val = String(raw ?? '').trim() as GeoMusicTrackId
  return ALL_GEO_MUSIC_TRACK_IDS.includes(val) ? val : DEFAULT_GEO_MUSIC_TRACK_ID
}

export type GeoSourceProvider =
  | 'curated'
  | 'panoramax'
  | 'mapillary'
  | 'google_sv'
  | 'wikimedia_geo'

export interface GeoModeDefinition {
  id: GeoModeId
  name: string
  shortName: string
  emoji: string
  description: string
  group: 'aventura' | 'competitivo' | 'tematico' | 'escolar'
  color: string
  gradient: string
  badge: string
  defaultRounds: number
  defaultDurationSec: number
  mapScope: 'world' | 'brazil'
  supportsTeams?: boolean
  isElimination?: boolean
  isTimeAttack?: boolean
  isDaily?: boolean
  isCooperative?: boolean
  isInterclasses?: boolean
  isMultiplayer?: boolean
  requiredCategory?: GeoCategoryTag
  requiredDifficulty?: GeoDifficulty
  forcedEventId?: GeoEventId
  challengeCategory?: GeoChallengeCategory
  challengeDifficulty?: GeoDifficulty
  useCuratedOnly?: boolean
  isNew?: boolean
  mechanicsHighlight?: string
  isHistoricalMode?: boolean
  isMysteryZoom?: boolean
  isAerialMode?: boolean
  searchKeywords?: string[]
}

export const GEOGUESS_MODES: GeoModeDefinition[] = [
  {
    id: 'explorador_mundial',
    name: 'Explorador Mundial',
    shortName: 'Mundial',
    emoji: '🌍',
    description: 'Descubra lugares reais de qualquer continente através de pistas visuais.',
    group: 'aventura',
    color: '#06b6d4',
    gradient: 'from-cyan-500/25 via-sky-900/40 to-slate-950',
    badge: 'Clássico',
    defaultRounds: 5,
    defaultDurationSec: 60,
    mapScope: 'world',
  },
  {
    id: 'brasil_explorer',
    name: 'Mapa do Brasil',
    shortName: 'Brasil',
    emoji: '🇧🇷',
    description: 'Viaje pelas 5 regiões descobrindo cidades, estados, monumentos e biomas brasileiros.',
    group: 'aventura',
    color: '#10b981',
    gradient: 'from-emerald-500/25 via-green-900/40 to-slate-950',
    badge: '5 Regiões',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'brazil',
    requiredCategory: 'brasil',
  },
  {
    id: 'desafio_diario',
    name: 'Desafio Diário',
    shortName: 'Diário',
    emoji: '📅',
    description: '5 novos destinos iguais para toda a escola hoje — sem penalidades por ausência!',
    group: 'aventura',
    color: '#f59e0b',
    gradient: 'from-amber-500/25 via-orange-900/35 to-slate-950',
    badge: 'Diário',
    defaultRounds: 5,
    defaultDurationSec: 60,
    mapScope: 'world',
    isDaily: true,
  },
  {
    id: 'duelo_geografico',
    name: 'Duelo Geográfico',
    shortName: 'Duelo 1×1',
    emoji: '⚔️',
    description: 'Batalha direta 1×1 com tempo por palpite, lobby e entrada com ou sem PIN.',
    group: 'competitivo',
    color: '#f43f5e',
    gradient: 'from-rose-500/25 via-pink-950/40 to-slate-950',
    badge: '1×1',
    defaultRounds: 5,
    defaultDurationSec: 45,
    mapScope: 'world',
    isMultiplayer: true,
  },
  {
    id: 'world_battle',
    name: 'Sala Pública X×X',
    shortName: 'Sala X×X',
    emoji: '🌐',
    description: 'Escolha o formato X×X (2×2 a 6×6 ou FFA) com lobby e entrada com ou sem PIN.',
    group: 'competitivo',
    color: '#8b5cf6',
    gradient: 'from-violet-500/25 via-purple-950/40 to-slate-950',
    badge: 'X×X',
    defaultRounds: 6,
    defaultDurationSec: 45,
    mapScope: 'world',
    supportsTeams: true,
    isMultiplayer: true,
  },
  {
    id: 'sobrevivencia',
    name: 'Sobrevivência',
    shortName: 'Sobreviver',
    emoji: '🔥',
    description: 'Sala aberta exclusiva para humanos com rodadas ilimitadas de eliminação até restar 1 campeão!',
    group: 'competitivo',
    color: '#ef4444',
    gradient: 'from-red-500/25 via-orange-950/40 to-slate-950',
    badge: 'Ilimitado',
    defaultRounds: 6,
    defaultDurationSec: 40,
    mapScope: 'world',
    isElimination: true,
    isMultiplayer: true,
  },
  {
    id: 'corrida_global',
    name: 'Corrida Global',
    shortName: 'Corrida',
    emoji: '⏱️',
    description: 'Corrida contra o relógio exclusiva para humanos: avance rodadas sem parar e veja o resultado completo ao fim do tempo!',
    group: 'competitivo',
    color: '#38bdf8',
    gradient: 'from-sky-500/25 via-blue-950/40 to-slate-950',
    badge: 'Tempo Total',
    defaultRounds: 12,
    defaultDurationSec: 180,
    mapScope: 'world',
    isTimeAttack: true,
    isMultiplayer: true,
  },
  // ── NATUREZA (13) ────────────────────────────────────────────────────────
  {
    id: 'praias_paradisiacas',
    name: 'Praias Paradisíacas',
    shortName: 'Praias',
    emoji: '🏖️',
    description: 'Baías cristalinas, enseadas icônicas, recifes e litorais famosos ao redor do planeta.',
    group: 'tematico',
    color: '#06b6d4',
    gradient: 'from-cyan-400/25 via-teal-950/40 to-slate-950',
    badge: 'Litoral',
    defaultRounds: 5,
    defaultDurationSec: 50,
    mapScope: 'world',
    requiredCategory: 'praias_paradisiacas',
    challengeCategory: 'natureza',
    challengeDifficulty: 'easy',
    useCuratedOnly: true,
    mechanicsHighlight: 'Praias paradisíacas, baías turquesa e falésias costeiras dos cinco oceanos',
    searchKeywords: ['praia', 'praias', 'mar', 'litoral', 'costa', 'baia', 'oceano', 'paraiso'],
  },
  {
    id: 'ilhas_mundo',
    name: 'Ilhas do Mundo',
    shortName: 'Ilhas',
    emoji: '🏝️',
    description: 'Arquipélagos vulcânicos, atóis tropicais e ilhas lendárias isoladas nos oceanos.',
    group: 'tematico',
    color: '#14b8a6',
    gradient: 'from-teal-500/25 via-cyan-950/40 to-slate-950',
    badge: 'Ilhas',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'ilhas_mundo',
    challengeCategory: 'natureza',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Arquipélagos, ilhas vulcânicas, atóis e santuários oceânicos',
    searchKeywords: ['ilha', 'ilhas', 'arquipelago', 'atol', 'oceano', 'caribe', 'pacifico'],
  },
  {
    id: 'vulcoes',
    name: 'Vulcões',
    shortName: 'Vulcões',
    emoji: '🌋',
    description: 'Cones majestosos, caldeiras ativas e paisagens geotérmicas do Círculo de Fogo e além.',
    group: 'tematico',
    color: '#ef4444',
    gradient: 'from-red-500/25 via-orange-950/45 to-slate-950',
    badge: 'Geologia',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'vulcoes',
    challengeCategory: 'natureza',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Vulcões icônicos ativos e adormecidos em todos os continentes',
    searchKeywords: ['vulcao', 'vulcoes', 'lava', 'cratera', 'caldeira', 'erupcao', 'geologia'],
  },
  {
    id: 'montanhas_famosas',
    name: 'Montanhas Famosas',
    shortName: 'Montanhas',
    emoji: '⛰️',
    description: 'Picos nevados, cordilheiras históricas e formações rochosas lendárias do planeta.',
    group: 'tematico',
    color: '#64748b',
    gradient: 'from-slate-400/25 via-indigo-950/45 to-slate-950',
    badge: 'Relevo',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'montanhas_famosas',
    challengeCategory: 'natureza',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Alpes, Andes, Himalaia, Rochosas e os picos mais célebres da Terra',
    searchKeywords: ['montanha', 'montanhas', 'pico', 'cume', 'cordilheira', 'alpes', 'andes', 'himalaia'],
  },
  {
    id: 'cachoeiras',
    name: 'Cachoeiras',
    shortName: 'Cachoeiras',
    emoji: '💧',
    description: 'Cataratas gigantescas, quedas vertiginosas e cascatas escondidas em cânions e selvas.',
    group: 'tematico',
    color: '#38bdf8',
    gradient: 'from-sky-400/25 via-blue-950/40 to-slate-950',
    badge: 'Quedas',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'cachoeiras',
    challengeCategory: 'natureza',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'As cataratas e quedas d’água mais impressionantes do mundo',
    searchKeywords: ['cachoeira', 'cachoeiras', 'cataratas', 'queda', 'agua', 'cascata', 'salto'],
  },
  {
    id: 'desertos',
    name: 'Desertos',
    shortName: 'Desertos',
    emoji: '🏜️',
    description: 'Regiões áridas extremas, cânions, oásis, salares e planaltos secos pelos cinco continentes.',
    group: 'tematico',
    color: '#f97316',
    gradient: 'from-orange-500/25 via-amber-950/40 to-slate-950',
    badge: 'Árido',
    defaultRounds: 5,
    defaultDurationSec: 60,
    mapScope: 'world',
    requiredCategory: 'desertos',
    challengeCategory: 'natureza',
    challengeDifficulty: 'hard',
    useCuratedOnly: true,
    mechanicsHighlight: 'Saara, Atacama, Namibe, Wadi Rum, Gobi e desertos extremos',
    searchKeywords: ['deserto', 'desertos', 'arido', 'saara', 'atacama', 'oasis', 'salar', 'canyon'],
  },
  {
    id: 'lagos_rios',
    name: 'Lagos e Rios',
    shortName: 'Lagos & Rios',
    emoji: '🏞️',
    description: 'Grandes rios navegáveis, lagos alpinos, deltas, cânions fluviais e espelhos d’água icônicos.',
    group: 'tematico',
    color: '#0ea5e9',
    gradient: 'from-sky-500/25 via-teal-950/40 to-slate-950',
    badge: 'Hidrografia',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'lagos_rios',
    challengeCategory: 'natureza',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Lagos alpinos, rios históricos, deltas e bacias hidrográficas famosas',
    searchKeywords: ['lago', 'lagos', 'rio', 'rios', 'hidrografia', 'lagoa', 'agua', 'delta'],
  },
  {
    id: 'florestas_tropicais',
    name: 'Florestas Tropicais',
    shortName: 'Florestas',
    emoji: '🌴',
    description: 'Selvas equatoriais, florestas nubladas e santuários de biodiversidade exuberante.',
    group: 'tematico',
    color: '#16a34a',
    gradient: 'from-emerald-500/25 via-green-950/45 to-slate-950',
    badge: 'Biodiversidade',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'florestas_tropicais',
    challengeCategory: 'natureza',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Amazônia, Mata Atlântica, Bornéu, Congo e florestas tropicais preservadas',
    searchKeywords: ['floresta', 'florestas', 'tropical', 'tropicais', 'selva', 'amazonia', 'mata', 'verde'],
  },
  {
    id: 'cavernas',
    name: 'Cavernas',
    shortName: 'Cavernas',
    emoji: '🦇',
    description: 'Grutas calcárias, cavernas luminosas, cenotes e formações subterrâneas fascinantes.',
    group: 'tematico',
    color: '#78716c',
    gradient: 'from-stone-500/25 via-slate-900/50 to-slate-950',
    badge: 'Subterrâneo',
    defaultRounds: 5,
    defaultDurationSec: 60,
    mapScope: 'world',
    requiredCategory: 'cavernas',
    challengeCategory: 'natureza',
    challengeDifficulty: 'hard',
    useCuratedOnly: true,
    mechanicsHighlight: 'Grutas, cavernas marinhas, cenotes e salões subterrâneos naturais',
    searchKeywords: ['caverna', 'cavernas', 'gruta', 'grutas', 'cenote', 'subterraneo', 'estalactite'],
  },
  {
    id: 'parques_nacionais',
    name: 'Parques Nacionais',
    shortName: 'Parques',
    emoji: '🌲',
    description: 'Grandes reservas ecológicas protegidas com paisagens, cânions e fauna preservada.',
    group: 'tematico',
    color: '#22c55e',
    gradient: 'from-green-500/25 via-emerald-950/40 to-slate-950',
    badge: 'Reservas',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'parques_nacionais',
    challengeCategory: 'natureza',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Parques nacionais e reservas naturais emblemáticas ao redor do globo',
    searchKeywords: ['parque', 'parques', 'nacional', 'nacionais', 'reserva', 'natureza', 'ecoturismo'],
  },
  {
    id: 'geleiras',
    name: 'Geleiras',
    shortName: 'Geleiras',
    emoji: '🧊',
    description: 'Glaciares colossais, campos de gelo eterno, icebergs e fiordes congelados.',
    group: 'tematico',
    color: '#7dd3fc',
    gradient: 'from-sky-300/25 via-cyan-950/45 to-slate-950',
    badge: 'Glacial',
    defaultRounds: 5,
    defaultDurationSec: 60,
    mapScope: 'world',
    requiredCategory: 'geleiras',
    challengeCategory: 'natureza',
    challengeDifficulty: 'hard',
    useCuratedOnly: true,
    mechanicsHighlight: 'Perito Moreno, Vatnajökull, Ilulissat e geleiras polares e alpinas',
    searchKeywords: ['geleira', 'geleiras', 'glaciar', 'gelo', 'iceberg', 'polar', 'neve', 'fiorde'],
  },
  {
    id: 'dunas',
    name: 'Dunas',
    shortName: 'Dunas',
    emoji: '🌬️',
    description: 'Mares de areia esculpidos pelo vento, dunas costeiras gigantes e lagoas entre areias.',
    group: 'tematico',
    color: '#f59e0b',
    gradient: 'from-amber-400/25 via-orange-950/40 to-slate-950',
    badge: 'Areia',
    defaultRounds: 5,
    defaultDurationSec: 60,
    mapScope: 'world',
    requiredCategory: 'dunas',
    challengeCategory: 'natureza',
    challengeDifficulty: 'hard',
    useCuratedOnly: true,
    mechanicsHighlight: 'Lençóis Maranhenses, Sossusvlei, Pilat, Huacachina e grandes campos de dunas',
    searchKeywords: ['duna', 'dunas', 'areia', 'lencois', 'deserto', 'vento', 'costeira'],
  },
  {
    id: 'maravilhas_naturais',
    name: 'Maravilhas Naturais',
    shortName: 'Marav. Naturais',
    emoji: '🌈',
    description: 'As paisagens geológicas e biológicas mais extraordinárias esculpidas pela natureza.',
    group: 'tematico',
    color: '#10b981',
    gradient: 'from-emerald-400/25 via-teal-950/40 to-slate-950',
    badge: 'Icônico',
    defaultRounds: 5,
    defaultDurationSec: 50,
    mapScope: 'world',
    requiredCategory: 'maravilhas_naturais',
    challengeCategory: 'natureza',
    challengeDifficulty: 'easy',
    useCuratedOnly: true,
    mechanicsHighlight: 'Grand Canyon, Baía de Ha Long, Grande Barreira de Coral e maravilhas da Terra',
    searchKeywords: ['maravilha', 'maravilhas', 'natural', 'naturais', 'natureza', 'canyon', 'coral'],
  },

  // ── ARQUITETURA (13) ─────────────────────────────────────────────────────
  {
    id: 'torres_famosas',
    name: 'Torres Famosas',
    shortName: 'Torres',
    emoji: '🗼',
    description: 'Torres de observação, telecomunicação, sinos e monumentos verticais inconfundíveis.',
    group: 'tematico',
    color: '#f43f5e',
    gradient: 'from-rose-500/25 via-slate-900/45 to-slate-950',
    badge: 'Altura',
    defaultRounds: 5,
    defaultDurationSec: 50,
    mapScope: 'world',
    requiredCategory: 'torres_famosas',
    challengeCategory: 'arquitetura',
    challengeDifficulty: 'easy',
    useCuratedOnly: true,
    mechanicsHighlight: 'Eiffel, Pisa, CN Tower, Tokyo Skytree, Belém e torres icônicas globais',
    searchKeywords: ['torre', 'torres', 'tower', 'mirante', 'eiffel', 'pisa', 'sino', 'observatorio'],
  },
  {
    id: 'pontes_famosas',
    name: 'Pontes Famosas',
    shortName: 'Pontes',
    emoji: '🌉',
    description: 'Pontes pênseis, arcos históricos, viadutos e travessias monumentais sobre rios e mares.',
    group: 'tematico',
    color: '#fb7185',
    gradient: 'from-rose-400/25 via-indigo-950/40 to-slate-950',
    badge: 'Engenharia',
    defaultRounds: 5,
    defaultDurationSec: 50,
    mapScope: 'world',
    requiredCategory: 'pontes_famosas',
    challengeCategory: 'arquitetura',
    challengeDifficulty: 'easy',
    useCuratedOnly: true,
    mechanicsHighlight: 'Golden Gate, Brooklyn, Tower Bridge, Rialto, Hercílio Luz e obras de engenharia',
    searchKeywords: ['ponte', 'pontes', 'bridge', 'viaduto', 'pensil', 'travessia', 'engenharia'],
  },
  {
    id: 'arranha_ceus',
    name: 'Arranha-céus & Maiores Prédios',
    shortName: 'Arranha-céus',
    emoji: '🏙️',
    description: 'Os maiores prédios da Terra, supertorres futuristas e skylines que tocam as nuvens.',
    group: 'tematico',
    color: '#6366f1',
    gradient: 'from-indigo-500/25 via-slate-900/50 to-slate-950',
    badge: 'Maiores Prédios',
    defaultRounds: 5,
    defaultDurationSec: 50,
    mapScope: 'world',
    requiredCategory: 'arranha_ceus',
    challengeCategory: 'arquitetura',
    challengeDifficulty: 'easy',
    useCuratedOnly: true,
    mechanicsHighlight: 'Burj Khalifa, Merdeka 118, Shanghai Tower, Taipei 101, Empire State e maiores prédios',
    searchKeywords: ['arranha-ceu', 'arranha ceu', 'predio', 'predios', 'maior', 'maiores predios', 'edificio', 'torre', 'skyline'],
  },
  {
    id: 'monumentos_historicos',
    name: 'Monumentos Históricos',
    shortName: 'Monumentos',
    emoji: '🗿',
    description: 'Estátuas, arcos triunfais, memorialistas e obras que contam séculos da humanidade.',
    group: 'tematico',
    color: '#eab308',
    gradient: 'from-yellow-500/25 via-amber-950/35 to-slate-950',
    badge: 'Patrimônio',
    defaultRounds: 5,
    defaultDurationSec: 50,
    mapScope: 'world',
    requiredCategory: 'monumentos_historicos',
    challengeCategory: 'arquitetura',
    challengeDifficulty: 'easy',
    useCuratedOnly: true,
    mechanicsHighlight: 'Cristo Redentor, Estátua da Liberdade, Arco do Triunfo, Moais e grandes monumentos',
    searchKeywords: ['monumento', 'monumentos', 'estatua', 'memorial', 'arco', 'obelisco', 'historico'],
  },
  {
    id: 'castelos',
    name: 'Castelos',
    shortName: 'Castelos',
    emoji: '🏰',
    description: 'Fortalezas medievais, muralhas no alto de penhascos e castelos de contos de fadas.',
    group: 'tematico',
    color: '#a855f7',
    gradient: 'from-purple-500/25 via-slate-900/50 to-slate-950',
    badge: 'Medieval',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'castelos',
    challengeCategory: 'arquitetura',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Neuschwanstein, Edimburgo, Himeji, Pena, Chambord e fortalezas lendárias',
    searchKeywords: ['castelo', 'castelos', 'fortaleza', 'forte', 'medieval', 'muralha', 'cidadela'],
  },
  {
    id: 'palacios',
    name: 'Palácios',
    shortName: 'Palácios',
    emoji: '👑',
    description: 'Residências reais, cortes imperiais e palácios suntuosos cercados por jardins.',
    group: 'tematico',
    color: '#d97706',
    gradient: 'from-amber-500/25 via-stone-900/50 to-slate-950',
    badge: 'Realeza',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'palacios',
    challengeCategory: 'arquitetura',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Versalhes, Buckingham, Cidade Proibida, Topkapı, Schönbrunn e palácios reais',
    searchKeywords: ['palacio', 'palacios', 'real', 'imperio', 'imperial', 'rei', 'rainha', 'versalhes'],
  },
  {
    id: 'catedrais_igrejas',
    name: 'Catedrais e Igrejas',
    shortName: 'Catedrais',
    emoji: '⛪',
    description: 'Obras góticas, barrocas e modernistas com vitrais, cúpulas e campanários célebres.',
    group: 'tematico',
    color: '#c084fc',
    gradient: 'from-violet-400/25 via-slate-900/50 to-slate-950',
    badge: 'Sacro',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'catedrais_igrejas',
    challengeCategory: 'arquitetura',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Notre-Dame, Sagrada Família, Basílica de São Pedro, Duomo e igrejas históricas',
    searchKeywords: ['catedral', 'catedrais', 'igreja', 'igrejas', 'basilica', 'capela', 'gotico', 'barroco'],
  },
  {
    id: 'templos_religiosos',
    name: 'Templos Religiosos',
    shortName: 'Templos',
    emoji: '🕌',
    description: 'Mesquitas, santuários, pagodes, sinagogas e complexos sagrados de diversas culturas.',
    group: 'tematico',
    color: '#f59e0b',
    gradient: 'from-amber-600/25 via-orange-950/45 to-slate-950',
    badge: 'Tradições',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'templos_religiosos',
    challengeCategory: 'arquitetura',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Angkor Wat, Partenon, Mesquita Azul, Fushimi Inari, Borobudur e santuários globais',
    searchKeywords: ['templo', 'templos', 'mesquita', 'pagode', 'santuario', 'religiao', 'espiritual', 'mosteiro'],
  },
  {
    id: 'pracas_famosas',
    name: 'Praças Famosas',
    shortName: 'Praças',
    emoji: '⛲',
    description: 'Corações urbanos onde história, cultura, fontes monumentais e multidões se encontram.',
    group: 'tematico',
    color: '#818cf8',
    gradient: 'from-indigo-400/25 via-slate-900/50 to-slate-950',
    badge: 'Urbanismo',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'pracas_famosas',
    challengeCategory: 'arquitetura',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Times Square, Praça Vermelha, São Marcos, Grand Place, Zócalo e largos icônicos',
    searchKeywords: ['praca', 'pracas', 'plaza', 'piazza', 'square', 'fonte', 'centro', 'largo'],
  },
  {
    id: 'museus',
    name: 'Museus',
    shortName: 'Museus',
    emoji: '🖼️',
    description: 'Templos da arte, ciência e história reconhecidos também pela sua arquitetura marcante.',
    group: 'tematico',
    color: '#ec4899',
    gradient: 'from-pink-500/25 via-fuchsia-950/40 to-slate-950',
    badge: 'Arte & Ciência',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'museus',
    challengeCategory: 'arquitetura',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Louvre, MASP, British Museum, Prado, Met, Guggenheim e grandes acervos mundiais',
    searchKeywords: ['museu', 'museus', 'arte', 'galeria', 'ciencia', 'exposicao', 'louvre', 'masp'],
  },
  {
    id: 'piramides',
    name: 'Pirâmides',
    shortName: 'Pirâmides',
    emoji: '🔺',
    description: 'Obras monumentais erguidas no Egito, México, Guatemala, Sudão e outras civilizações.',
    group: 'tematico',
    color: '#ca8a04',
    gradient: 'from-yellow-600/25 via-amber-950/45 to-slate-950',
    badge: 'Antiguidade',
    defaultRounds: 5,
    defaultDurationSec: 60,
    mapScope: 'world',
    requiredCategory: 'piramides',
    challengeCategory: 'arquitetura',
    challengeDifficulty: 'hard',
    useCuratedOnly: true,
    mechanicsHighlight: 'Gizé, Saqqara, Teotihuacan, Chichén Itzá, Tikal, Méroe e pirâmides antigas',
    searchKeywords: ['piramide', 'piramides', 'egito', 'gize', 'maia', 'asteca', 'farao', 'antigo'],
  },
  {
    id: 'patrimonios_unesco',
    name: 'Patrimônios da UNESCO',
    shortName: 'UNESCO',
    emoji: '🌐',
    description: 'Sítios culturais e naturais tombados como herança de valor excepcional para a humanidade.',
    group: 'tematico',
    color: '#0284c7',
    gradient: 'from-sky-600/25 via-blue-950/45 to-slate-950',
    badge: 'Mundial',
    defaultRounds: 5,
    defaultDurationSec: 50,
    mapScope: 'world',
    requiredCategory: 'patrimonios_unesco',
    challengeCategory: 'arquitetura',
    challengeDifficulty: 'easy',
    useCuratedOnly: true,
    mechanicsHighlight: 'Monumentos, cidades históricas e reservas reconhecidos oficialmente pela UNESCO',
    searchKeywords: ['unesco', 'patrimonio', 'patrimonios', 'humanidade', 'tombado', 'mundial'],
  },
  {
    id: 'maravilhas_mundo',
    name: 'Maravilhas do Mundo (Antigas e Novas)',
    shortName: 'Maravilhas',
    emoji: '✨',
    description: 'As 7 Maravilhas do Mundo Antigo e as 7 Maravilhas do Mundo Moderno em um só desafio!',
    group: 'tematico',
    color: '#facc15',
    gradient: 'from-yellow-400/25 via-amber-900/45 to-slate-950',
    badge: '7 + 7',
    defaultRounds: 5,
    defaultDurationSec: 50,
    mapScope: 'world',
    requiredCategory: 'maravilhas_mundo',
    challengeCategory: 'arquitetura',
    challengeDifficulty: 'easy',
    useCuratedOnly: true,
    mechanicsHighlight: 'Acervo exato com as 14 maravilhas: os 7 sítios antigos e as 7 novas maravilhas',
    searchKeywords: ['maravilha', 'maravilhas', 'sete maravilhas', '7 maravilhas', 'antiga', 'antigas', 'nova', 'novas', 'moderno'],
  },

  // ── ESPORTES (7) ─────────────────────────────────────────────────────────
  {
    id: 'estadios_futebol',
    name: 'Estádios de Futebol',
    shortName: 'Estádios',
    emoji: '⚽',
    description: 'Templos do futebol mundial onde clássicos, finais e grandes torcidas fazem história.',
    group: 'tematico',
    color: '#22c55e',
    gradient: 'from-emerald-500/25 via-green-950/45 to-slate-950',
    badge: 'Futebol',
    defaultRounds: 5,
    defaultDurationSec: 50,
    mapScope: 'world',
    requiredCategory: 'estadios_futebol',
    challengeCategory: 'esportes',
    challengeDifficulty: 'easy',
    useCuratedOnly: true,
    mechanicsHighlight: 'Maracanã, Camp Nou, Bernabéu, Wembley, San Siro, La Bombonera e mais',
    searchKeywords: ['estadio', 'estadios', 'futebol', 'gramado', 'campo', 'torcida', 'gol', 'arena'],
  },
  {
    id: 'estadios_olimpicos',
    name: 'Estádios Olímpicos',
    shortName: 'Olímpicos',
    emoji: '🏅',
    description: 'Os grandes palcos que receberam cerimônias de abertura e finais dos Jogos Olímpicos.',
    group: 'tematico',
    color: '#f59e0b',
    gradient: 'from-amber-400/25 via-sky-950/40 to-slate-950',
    badge: 'Olimpíadas',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'estadios_olimpicos',
    challengeCategory: 'esportes',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Ninho de Pássaro, Atenas, Londres, Tóquio, Berlim, Munique e sedes olímpicas',
    searchKeywords: ['olimpico', 'olimpicos', 'olimpiada', 'olimpiadas', 'estadio', 'jogos', 'atletismo'],
  },
  {
    id: 'autodromos_f1',
    name: 'Autódromos de Fórmula 1',
    shortName: 'Fórmula 1',
    emoji: '🏎️',
    description: 'Pistas lendárias, curvas célebres e circuitos urbanos que recebem o Grande Prêmio de F1.',
    group: 'tematico',
    color: '#ef4444',
    gradient: 'from-red-500/25 via-zinc-900/50 to-slate-950',
    badge: 'F1',
    defaultRounds: 5,
    defaultDurationSec: 60,
    mapScope: 'world',
    requiredCategory: 'autodromos_f1',
    challengeCategory: 'esportes',
    challengeDifficulty: 'hard',
    useCuratedOnly: true,
    mechanicsHighlight: 'Interlagos, Monza, Mônaco, Silverstone, Spa, Suzuka e circuitos reais de F1',
    searchKeywords: ['f1', 'formula 1', 'formula um', 'autodromo', 'autodromos', 'corrida', 'circuito', 'pista', 'gp'],
  },
  {
    id: 'arenas_esportivas',
    name: 'Arenas Esportivas',
    shortName: 'Arenas',
    emoji: '🏟️',
    description: 'Ginásios icônicos e arenas multiuso do basquete, vôlei, hóquei e grandes espetáculos.',
    group: 'tematico',
    color: '#8b5cf6',
    gradient: 'from-violet-500/25 via-slate-900/50 to-slate-950',
    badge: 'Indoor',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'arenas_esportivas',
    challengeCategory: 'esportes',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Madison Square Garden, O2 Arena, Ibirapuera, Chase Center e arenas mundiais',
    searchKeywords: ['arena', 'arenas', 'ginasio', 'basquete', 'nba', 'volei', 'esportes', 'estadio'],
  },
  {
    id: 'quadras_tenis',
    name: 'Quadras de Tênis Famosas',
    shortName: 'Tênis',
    emoji: '🎾',
    description: 'Gramado, saibro e quadra dura dos Grand Slams e torneios Masters pelo planeta.',
    group: 'tematico',
    color: '#84cc16',
    gradient: 'from-lime-500/25 via-emerald-950/45 to-slate-950',
    badge: 'Grand Slam',
    defaultRounds: 5,
    defaultDurationSec: 60,
    mapScope: 'world',
    requiredCategory: 'quadras_tenis',
    challengeCategory: 'esportes',
    challengeDifficulty: 'hard',
    useCuratedOnly: true,
    mechanicsHighlight: 'Wimbledon, Roland Garros, Arthur Ashe, Rod Laver, Foro Italico e mais',
    searchKeywords: ['tenis', 'quadra', 'quadras', 'wimbledon', 'roland garros', 'grand slam', 'saibro', 'raquete'],
  },
  {
    id: 'estadios_copa',
    name: 'Estádios de Copa do Mundo',
    shortName: 'Copa do Mundo',
    emoji: '🏆',
    description: 'Palcos inesquecíveis de finais e partidas históricas da Copa do Mundo da FIFA.',
    group: 'tematico',
    color: '#eab308',
    gradient: 'from-yellow-500/25 via-emerald-950/40 to-slate-950',
    badge: 'Mundial FIFA',
    defaultRounds: 5,
    defaultDurationSec: 50,
    mapScope: 'world',
    requiredCategory: 'estadios_copa',
    challengeCategory: 'esportes',
    challengeDifficulty: 'easy',
    useCuratedOnly: true,
    mechanicsHighlight: 'Maracanã, Azteca, Centenario, Lusail, Soccer City, Luzhniki e finais de Copa',
    searchKeywords: ['copa', 'copa do mundo', 'fifa', 'mundial', 'estadio', 'estadios', 'selecao', 'futebol'],
  },
  {
    id: 'centros_esportivos',
    name: 'Centros Esportivos',
    shortName: 'Centros Esp.',
    emoji: '🏃',
    description: 'Complexos olímpicos, academias nacionais e cidades esportivas de alto rendimento.',
    group: 'tematico',
    color: '#06b6d4',
    gradient: 'from-cyan-500/25 via-indigo-950/45 to-slate-950',
    badge: 'Complexos',
    defaultRounds: 5,
    defaultDurationSec: 60,
    mapScope: 'world',
    requiredCategory: 'centros_esportivos',
    challengeCategory: 'esportes',
    challengeDifficulty: 'hard',
    useCuratedOnly: true,
    mechanicsHighlight: 'Parques olímpicos, centros paralímpicos e complexos de treinamento famosos',
    searchKeywords: ['centro', 'centros', 'esportivo', 'esportivos', 'complexo', 'parque olimpico', 'treino', 'ct'],
  },

  // ── CULTURA & LAZER (12) ─────────────────────────────────────────────────
  {
    id: 'shoppings',
    name: 'Shoppings',
    shortName: 'Shoppings',
    emoji: '🛍️',
    description: 'Galerias históricas, centros comerciais gigantes e arquiteturas icônicas de compras.',
    group: 'tematico',
    color: '#f472b6',
    gradient: 'from-pink-400/25 via-purple-950/40 to-slate-950',
    badge: 'Galerias',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'shoppings',
    challengeCategory: 'cultura_lazer',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Dubai Mall, Galleria Vittorio Emanuele, GUM, Galeries Lafayette, Iguatemi e mais',
    searchKeywords: ['shopping', 'shoppings', 'mall', 'galeria', 'lojas', 'compras', 'centro comercial'],
  },
  {
    id: 'parques_diversoes',
    name: 'Parques de Diversões',
    shortName: 'Diversões',
    emoji: '🎢',
    description: 'Montanhas-russas, castelos encantados e parques temáticos mais visitados do mundo.',
    group: 'tematico',
    color: '#fb7185',
    gradient: 'from-rose-400/25 via-amber-950/35 to-slate-950',
    badge: 'Temáticos',
    defaultRounds: 5,
    defaultDurationSec: 50,
    mapScope: 'world',
    requiredCategory: 'parques_diversoes',
    challengeCategory: 'cultura_lazer',
    challengeDifficulty: 'easy',
    useCuratedOnly: true,
    mechanicsHighlight: 'Magic Kingdom, DisneySea, Universal, Beto Carrero, Europa-Park e Tivoli',
    searchKeywords: ['parque', 'parques', 'diversao', 'diversoes', 'disney', 'universal', 'montanha russa', 'tematico'],
  },
  {
    id: 'parques_aquaticos',
    name: 'Parques Aquáticos',
    shortName: 'Aquáticos',
    emoji: '💦',
    description: 'Toboáguas radicais, piscinas de ondas e complexos termais famosos no Brasil e no mundo.',
    group: 'tematico',
    color: '#22d3ee',
    gradient: 'from-cyan-400/25 via-blue-950/40 to-slate-950',
    badge: 'Água',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'parques_aquaticos',
    challengeCategory: 'cultura_lazer',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Beach Park, Thermas dos Laranjais, Hot Park, Aquaventure, Siam Park e Volcano Bay',
    searchKeywords: ['aquatico', 'aquaticos', 'parque aquatico', 'toboagua', 'piscina', 'termas', 'agua'],
  },
  {
    id: 'cenarios_filmes',
    name: 'Cenários de Filmes',
    shortName: 'Cinema',
    emoji: '🎬',
    description: 'Locações reais que deram vida a grandes sagas, clássicos e séries do cinema mundial.',
    group: 'tematico',
    color: '#a855f7',
    gradient: 'from-purple-500/25 via-fuchsia-950/40 to-slate-950',
    badge: 'Locações',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'cenarios_filmes',
    challengeCategory: 'cultura_lazer',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Hobbiton, Dubrovnik, Wadi Rum, Glenfinnan, Aït Benhaddou e locações reais',
    searchKeywords: ['filme', 'filmes', 'cenario', 'cenarios', 'cinema', 'serie', 'locacao', 'hollywood'],
  },
  {
    id: 'locais_historicos',
    name: 'Locais Históricos',
    shortName: 'História',
    emoji: '🏺',
    description: 'Cidades antigas, ruínas preservadas e bairros que atravessaram milênios de história.',
    group: 'tematico',
    color: '#d97706',
    gradient: 'from-amber-600/25 via-stone-900/50 to-slate-950',
    badge: 'Memória',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'locais_historicos',
    challengeCategory: 'cultura_lazer',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Pompeia, Acrópole, Ouro Preto, Pelourinho, Stonehenge, Petra e sítios clássicos',
    searchKeywords: ['local', 'locais', 'historico', 'historicos', 'historia', 'ruinas', 'antigo', 'colonial'],
  },
  {
    id: 'universidades_famosas',
    name: 'Universidades Famosas',
    shortName: 'Universidades',
    emoji: '🎓',
    description: 'Campi seculares, bibliotecas icônicas e polos mundiais da ciência e do conhecimento.',
    group: 'tematico',
    color: '#3b82f6',
    gradient: 'from-blue-500/25 via-indigo-950/45 to-slate-950',
    badge: 'Educação',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'universidades_famosas',
    challengeCategory: 'cultura_lazer',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Oxford, Cambridge, Harvard, MIT, Coimbra, Bolonha, USP, Sorbonne e mais',
    searchKeywords: ['universidade', 'universidades', 'faculdade', 'campus', 'oxford', 'harvard', 'usp', 'educacao'],
  },
  {
    id: 'zoologicos',
    name: 'Zoológicos',
    shortName: 'Zoológicos',
    emoji: '🦁',
    description: 'Grandes parques de fauna e centros de conservação animal espalhados pelo planeta.',
    group: 'tematico',
    color: '#16a34a',
    gradient: 'from-green-600/25 via-amber-950/35 to-slate-950',
    badge: 'Fauna',
    defaultRounds: 5,
    defaultDurationSec: 60,
    mapScope: 'world',
    requiredCategory: 'zoologicos',
    challengeCategory: 'cultura_lazer',
    challengeDifficulty: 'hard',
    useCuratedOnly: true,
    mechanicsHighlight: 'San Diego Zoo, Schönbrunn, Londres, Singapura, Taronga, Zoo SP e Parque das Aves',
    searchKeywords: ['zoologico', 'zoologicos', 'zoo', 'animais', 'fauna', 'conservacao', 'safari'],
  },
  {
    id: 'aquarios',
    name: 'Aquários',
    shortName: 'Aquários',
    emoji: '🐠',
    description: 'Oceanários monumentais e tanques gigantes dedicados à vida aquática doce e marinha.',
    group: 'tematico',
    color: '#0ea5e9',
    gradient: 'from-sky-500/25 via-cyan-950/45 to-slate-950',
    badge: 'Oceanos',
    defaultRounds: 5,
    defaultDurationSec: 60,
    mapScope: 'world',
    requiredCategory: 'aquarios',
    challengeCategory: 'cultura_lazer',
    challengeDifficulty: 'hard',
    useCuratedOnly: true,
    mechanicsHighlight: 'Bioparque Pantanal, Oceanário de Lisboa, Georgia, Churaumi, AquaRio e mais',
    searchKeywords: ['aquario', 'aquarios', 'oceanario', 'peixe', 'marinho', 'tubarao', 'oceano'],
  },
  {
    id: 'teatros',
    name: 'Teatros',
    shortName: 'Teatros',
    emoji: '🎭',
    description: 'Casas de ópera, anfiteatros antigos e salas de concerto de acústica lendária.',
    group: 'tematico',
    color: '#e11d48',
    gradient: 'from-rose-600/25 via-amber-950/35 to-slate-950',
    badge: 'Artes Cênicas',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'teatros',
    challengeCategory: 'cultura_lazer',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Sydney Opera House, Amazonas, Colón, La Scala, Palais Garnier e Epidauro',
    searchKeywords: ['teatro', 'teatros', 'opera', 'palco', 'concerto', 'show', 'musica', 'anfiteatro'],
  },
  {
    id: 'restaurantes_iconicos',
    name: 'Restaurantes Icônicos',
    shortName: 'Restaurantes',
    emoji: '🍽️',
    description: 'Cafés literários centenários, confeitarias históricas e salões gastronômicos lendários.',
    group: 'tematico',
    color: '#f97316',
    gradient: 'from-orange-500/25 via-stone-900/50 to-slate-950',
    badge: 'Gastronomia',
    defaultRounds: 5,
    defaultDurationSec: 60,
    mapScope: 'world',
    requiredCategory: 'restaurantes_iconicos',
    challengeCategory: 'cultura_lazer',
    challengeDifficulty: 'hard',
    useCuratedOnly: true,
    mechanicsHighlight: 'Confeitaria Colombo, Café Tortoni, Botín, Café de Flore, Florian e salões históricos',
    searchKeywords: ['restaurante', 'restaurantes', 'cafe', 'confeitaria', 'gastronomia', 'comida', 'culinaria'],
  },
  {
    id: 'mercados_tradicionais',
    name: 'Mercados Tradicionais',
    shortName: 'Mercados',
    emoji: '🧺',
    description: 'Bazares cobertos, feiras centenárias e mercados de especiarias cheios de cores e aromas.',
    group: 'tematico',
    color: '#eab308',
    gradient: 'from-amber-500/25 via-orange-950/40 to-slate-950',
    badge: 'Tradição',
    defaultRounds: 5,
    defaultDurationSec: 55,
    mapScope: 'world',
    requiredCategory: 'mercados_tradicionais',
    challengeCategory: 'cultura_lazer',
    challengeDifficulty: 'medium',
    useCuratedOnly: true,
    mechanicsHighlight: 'Ver-o-Peso, Mercadão SP, Grand Bazaar, Boqueria, Pike Place e Khan el-Khalili',
    searchKeywords: ['mercado', 'mercados', 'feira', 'bazar', 'especiarias', 'tradicional', 'tradicionais'],
  },
  {
    id: 'acontecimentos_historicos',
    name: 'Grandes Acontecimentos Históricos',
    shortName: 'Acontecimentos',
    emoji: '📜',
    description: 'Lugares onde a história mundial mudou de rumo — independências, tratados e ciência.',
    group: 'tematico',
    color: '#b45309',
    gradient: 'from-amber-700/25 via-slate-900/50 to-slate-950',
    badge: 'Fatos Históricos',
    defaultRounds: 5,
    defaultDurationSec: 60,
    mapScope: 'world',
    requiredCategory: 'acontecimentos_historicos',
    challengeCategory: 'cultura_lazer',
    challengeDifficulty: 'hard',
    useCuratedOnly: true,
    mechanicsHighlight: 'Ipiranga, Muro de Berlim, Hiroshima, Normandia, Cabo Canaveral e Robben Island',
    searchKeywords: ['acontecimento', 'acontecimentos', 'evento', 'guerra', 'independencia', 'tratado', 'historia', 'historico'],
  },
  {
    id: 'expedicao_cooperativa',
    name: 'Expedição Cooperativa',
    shortName: 'Equipes',
    emoji: '🤝',
    description: 'Discuta pistas em equipe no chat rápido e marque um palpite coletivo no mapa.',
    group: 'escolar',
    color: '#14b8a6',
    gradient: 'from-teal-500/25 via-emerald-950/40 to-slate-950',
    badge: 'Cooperativo',
    defaultRounds: 5,
    defaultDurationSec: 75,
    mapScope: 'world',
    supportsTeams: true,
    isCooperative: true,
    isMultiplayer: true,
  },
  {
    id: 'interclasses',
    name: 'Interclasses',
    shortName: 'Interclasses',
    emoji: '🏆',
    description: 'Campeonatos oficiais entre turmas e segmentos do Colégio Impacto!',
    group: 'escolar',
    color: '#facc15',
    gradient: 'from-yellow-500/25 via-indigo-950/45 to-slate-950',
    badge: 'Torneio',
    defaultRounds: 6,
    defaultDurationSec: 50,
    mapScope: 'world',
    supportsTeams: true,
    isInterclasses: true,
    isMultiplayer: true,
  },
]

export const ALL_GEOGUESS_MODE_IDS: GeoModeId[] = GEOGUESS_MODES.map(m => m.id)

export const ALL_GEOGUESS_CHALLENGE_MODE_IDS: GeoModeId[] = GEOGUESS_MODES
  .filter(m => m.group === 'tematico')
  .map(m => m.id)

export const NEW_GEOGUESS_CHALLENGE_MODE_IDS: GeoModeId[] = ALL_GEOGUESS_CHALLENGE_MODE_IDS

export interface GeoPowerDefinition {
  id: GeoPowerId
  name: string
  shortName: string
  emoji: string
  type: 'active' | 'passive'
  rarity: GeoRarity
  energyCost: number
  maxPerMatch: number
  color: string
  glow: string
  description: string
  competitiveBalanceNote: string
}

export const GEOGUESS_POWERS: Record<GeoPowerId, GeoPowerDefinition> = {
  radar_continental: {
    id: 'radar_continental',
    name: 'Radar Continental',
    shortName: 'Radar',
    emoji: '📡',
    type: 'active',
    rarity: 'common',
    energyCost: 2,
    maxPerMatch: 2,
    color: '#22d3ee',
    glow: 'rgba(34,211,238,0.45)',
    description: 'Revela o continente correto e destaca a região no mapa.',
    competitiveBalanceNote: 'Não revela o país nem coordenadas.',
  },
  bussola_magica: {
    id: 'bussola_magica',
    name: 'Bússola Mágica',
    shortName: 'Bússola',
    emoji: '🧭',
    type: 'active',
    rarity: 'rare',
    energyCost: 2,
    maxPerMatch: 2,
    color: '#38bdf8',
    glow: 'rgba(56,189,248,0.48)',
    description: 'Mostra a direção aproximada do destino em relação ao seu pin.',
    competitiveBalanceNote: 'Exige já ter posicionado um palpite provisório.',
  },
  raio_geografico: {
    id: 'raio_geografico',
    name: 'Raio Geográfico',
    shortName: 'Raio',
    emoji: '⭕',
    type: 'active',
    rarity: 'epic',
    energyCost: 3,
    maxPerMatch: 1,
    color: '#f59e0b',
    glow: 'rgba(245,158,11,0.52)',
    description: 'Delimita uma área aproximada (raio 1.200 km) que contém o destino.',
    competitiveBalanceNote: 'Centro deslocado aleatoriamente para preservar desafio.',
  },
  tempo_extra: {
    id: 'tempo_extra',
    name: 'Tempo Extra',
    shortName: '+15s',
    emoji: '⏳',
    type: 'active',
    rarity: 'common',
    energyCost: 1,
    maxPerMatch: 2,
    color: '#60a5fa',
    glow: 'rgba(96,165,250,0.45)',
    description: 'Concede +15 segundos adicionais na rodada atual.',
    competitiveBalanceNote: 'Em modos sincronizados vale apenas para seu envio.',
  },
  detector_clima: {
    id: 'detector_clima',
    name: 'Detector de Clima',
    shortName: 'Clima',
    emoji: '🌡️',
    type: 'active',
    rarity: 'common',
    energyCost: 1,
    maxPerMatch: 3,
    color: '#2dd4bf',
    glow: 'rgba(45,212,191,0.45)',
    description: 'Revela o clima predominante e o bioma da região.',
    competitiveBalanceNote: 'Excelente pista para Ciências e Geografia física.',
  },
  passaporte_secreto: {
    id: 'passaporte_secreto',
    name: 'Passaporte Secreto',
    shortName: 'Cultura',
    emoji: '🛂',
    type: 'active',
    rarity: 'rare',
    energyCost: 2,
    maxPerMatch: 2,
    color: '#e879f9',
    glow: 'rgba(232,121,249,0.48)',
    description: 'Apresenta uma pista cultural marcante do destino.',
    competitiveBalanceNote: 'Reduz ambiguidades sem citar o nome da cidade.',
  },
  visao_historica: {
    id: 'visao_historica',
    name: 'Visão Histórica',
    shortName: 'História',
    emoji: '📜',
    type: 'active',
    rarity: 'rare',
    energyCost: 2,
    maxPerMatch: 2,
    color: '#fbbf24',
    glow: 'rgba(251,191,36,0.48)',
    description: 'Revela um fato histórico relevante sobre o lugar.',
    competitiveBalanceNote: 'Conecta História e Geografia na dedução.',
  },
  palpite_duplo: {
    id: 'palpite_duplo',
    name: 'Palpite Duplo',
    shortName: '2 Pins',
    emoji: '📍',
    type: 'passive',
    rarity: 'epic',
    energyCost: 3,
    maxPerMatch: 1,
    color: '#c084fc',
    glow: 'rgba(192,132,252,0.56)',
    description: 'Permite marcar 2 localizações no mapa — vale a mais próxima!',
    competitiveBalanceNote: 'Pontuação da melhor distância com 92% em equilíbrio competitivo.',
  },
  dna_geografico: {
    id: 'dna_geografico',
    name: 'DNA Geográfico',
    shortName: 'DNA Geo',
    emoji: '🧬',
    type: 'active',
    rarity: 'rare',
    energyCost: 2,
    maxPerMatch: 2,
    color: '#10b981',
    glow: 'rgba(16,185,129,0.52)',
    description: 'Revela relevo, densidade populacional, tipo de vegetação, idioma e moeda do local.',
    competitiveBalanceNote: 'Perfil completo do ambiente sem revelar país ou cidade.',
  },
  distancia_fantasma: {
    id: 'distancia_fantasma',
    name: 'Distância Fantasma',
    shortName: 'Distância',
    emoji: '👻',
    type: 'active',
    rarity: 'rare',
    energyCost: 2,
    maxPerMatch: 2,
    color: '#a78bfa',
    glow: 'rgba(167,139,250,0.55)',
    description: 'Após posicionar um pin provisório, informa uma faixa aproximada da distância até o destino, sem indicar a direção.',
    competitiveBalanceNote: 'Exige já ter posicionado um pin provisório; nunca indica direção.',
  },
  detetive_transito: {
    id: 'detetive_transito',
    name: 'Detetive de Trânsito',
    shortName: 'Trânsito',
    emoji: '🚦',
    type: 'active',
    rarity: 'common',
    energyCost: 1,
    maxPerMatch: 3,
    color: '#facc15',
    glow: 'rgba(250,204,21,0.48)',
    description: 'Revela o lado da via em que os veículos circulam e uma característica das placas de trânsito.',
    competitiveBalanceNote: 'Pista clássica de detetive de trânsito para filtrar regiões.',
  },
  rastreador_solar: {
    id: 'rastreador_solar',
    name: 'Rastreador Solar',
    shortName: 'Sol',
    emoji: '☀️',
    type: 'active',
    rarity: 'common',
    energyCost: 1,
    maxPerMatch: 3,
    color: '#fbbf24',
    glow: 'rgba(251,191,36,0.58)',
    description: 'Revela a posição do Sol no céu (direção predominante, altura aproximada e sombra) e marca o Sol na bússola!',
    competitiveBalanceNote: 'Indica inclinação solar e posição no céu sem revelar latitude exata ou país.',
  },
}

export const ALL_GEOGUESS_POWER_IDS: GeoPowerId[] = Object.keys(GEOGUESS_POWERS) as GeoPowerId[]

export interface GeoEventDefinition {
  id: GeoEventId
  name: string
  emoji: string
  tagline: string
  description: string
  color: string
  badgeClass: string
  isMapModifier?: boolean
  isVisualModifier?: boolean
  isPoolFilter?: boolean
  scoreMultiplier?: number
  timeOverrideSec?: number
}

export const GEOGUESS_EVENTS: Record<GeoEventId, GeoEventDefinition> = {
  misterio_noturno: {
    id: 'misterio_noturno',
    name: 'Mistério Noturno',
    emoji: '🌙',
    tagline: 'Tela mergulhada na escuridão noturna',
    description: 'Filtro noturno tela toda deixa o cenário bem escuro — investigue luzes, contornos e silhuetas!',
    color: '#818cf8',
    badgeClass: 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200',
    isVisualModifier: true,
  },
  sem_fronteiras: {
    id: 'sem_fronteiras',
    name: 'Sem Fronteiras',
    emoji: '🗺️',
    tagline: 'O planeta sem linhas políticas',
    description: 'Divisões de países e estados desaparecem temporariamente no mapa!',
    color: '#22d3ee',
    badgeClass: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200',
    isMapModifier: true,
  },
  mapa_silencioso: {
    id: 'mapa_silencioso',
    name: 'Mapa Silencioso',
    emoji: '🤫',
    tagline: 'Apenas sua memória geográfica',
    description: 'Todos os nomes de cidades e países ficam ocultos no mapa!',
    color: '#94a3b8',
    badgeClass: 'bg-slate-500/25 border-slate-400/50 text-slate-200',
    isMapModifier: true,
  },
  destino_relampago: {
    id: 'destino_relampago',
    name: 'Destino Relâmpago',
    emoji: '⚡',
    tagline: 'Decisão em ritmo turbo!',
    description: 'Tempo reduzido para 20 segundos nesta rodada — confie no instinto!',
    color: '#facc15',
    badgeClass: 'bg-yellow-500/20 border-yellow-400/50 text-yellow-200',
    timeOverrideSec: 20,
  },
  pontos_dobrados: {
    id: 'pontos_dobrados',
    name: 'Pontos Dobrados',
    emoji: '✨',
    tagline: 'Pontuação 2× igual para todos!',
    description: 'Rodada decisiva com todos os pontos multiplicados por 2!',
    color: '#f59e0b',
    badgeClass: 'bg-amber-500/25 border-amber-400/60 text-amber-100',
    scoreMultiplier: 2,
  },
  imagem_fragmentada: {
    id: 'imagem_fragmentada',
    name: 'Imagem Fragmentada',
    emoji: '🧩',
    tagline: 'Peças reveladas progressivamente',
    description: 'Os blocos da fotografia vão sendo descobertos conforme o tempo passa!',
    color: '#fb923c',
    badgeClass: 'bg-orange-500/20 border-orange-400/50 text-orange-200',
    isVisualModifier: true,
  },
  nevoa_misteriosa: {
    id: 'nevoa_misteriosa',
    name: 'Névoa Misteriosa',
    emoji: '🌫️',
    tagline: 'Neblina densa se dissipando!',
    description: 'Uma neblina ocupa parte da imagem durante os primeiros segundos e desaparece gradualmente, seguindo o mesmo ritmo para todos.',
    color: '#94a3b8',
    badgeClass: 'bg-slate-400/20 border-slate-300/50 text-slate-100',
    isVisualModifier: true,
  },
  mundo_sem_cores: {
    id: 'mundo_sem_cores',
    name: 'Mundo Sem Cores',
    emoji: '🎞️',
    tagline: 'Cinema clássico em preto e branco!',
    description: 'A fotografia começa em preto e branco. Analise formas, arquitetura e relevo — as cores retornam na metade da rodada!',
    color: '#e2e8f0',
    badgeClass: 'bg-zinc-500/25 border-zinc-300/55 text-zinc-100',
    isVisualModifier: true,
  },
  expedicao_continental: {
    id: 'expedicao_continental',
    name: 'Expedição Continental',
    emoji: '🧩',
    tagline: 'Continente revelado — precisão máxima!',
    description: 'Todos já sabem o continente correto, mas precisam alcançar maior precisão dentro dele!',
    color: '#34d399',
    badgeClass: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-100',
    isMapModifier: true,
  },
  planeta_em_chamas: {
    id: 'planeta_em_chamas',
    name: 'Planeta em Chamas',
    emoji: '🏜️',
    tagline: 'Chamas translúcidas em toda a tela!',
    description: 'Chamas intensas e translúcidas cobrem toda a tela durante toda a rodada — observe o cenário por entre o fogo!',
    color: '#f97316',
    badgeClass: 'bg-orange-600/25 border-orange-400/60 text-orange-100',
    isVisualModifier: true,
  },
  sinal_intermitente: {
    id: 'sinal_intermitente',
    name: 'Sinal Intermitente',
    emoji: '📡',
    tagline: 'Transmissões aos 10, 20 e 30s!',
    description: 'Aos 10, 20 e 30 segundos, novas pistas geográficas são transmitidas simultaneamente para todos os jogadores.',
    color: '#38bdf8',
    badgeClass: 'bg-sky-500/20 border-sky-400/55 text-sky-100',
    isVisualModifier: true,
  },
  chefao_geografico: {
    id: 'chefao_geografico',
    name: 'Chefão Geográfico',
    emoji: '👑',
    tagline: 'Desafio supremo com pistas progressivas!',
    description: 'Um destino desafiador apresentado com introdução cinematográfica e pistas progressivas. Todos disputam quem chega mais perto!',
    color: '#fbbf24',
    badgeClass: 'bg-amber-500/25 border-yellow-300/65 text-yellow-100',
    isVisualModifier: true,
  },
}

export const ALL_GEOGUESS_EVENT_IDS: GeoEventId[] = Object.keys(GEOGUESS_EVENTS) as GeoEventId[]

export interface GeoMomentDefinition {
  id: GeoMomentId
  label: string
  subtitle: string
  emoji: string
  color: string
  gradient: string
  glow: string
}

export const GEOGUESS_MOMENTS: Record<GeoMomentId, GeoMomentDefinition> = {
  PERFECT_GUESS: {
    id: 'PERFECT_GUESS',
    label: 'PERFECT GUESS',
    subtitle: 'Precisão extraordinária!',
    emoji: '🎯',
    color: '#facc15',
    gradient: 'from-amber-400 via-yellow-300 to-orange-400',
    glow: 'rgba(250,204,21,0.65)',
  },
  CITY_MASTER: {
    id: 'CITY_MASTER',
    label: 'CITY MASTER',
    subtitle: 'Cidade acertada em cheio!',
    emoji: '🏙️',
    color: '#22d3ee',
    gradient: 'from-cyan-300 via-sky-400 to-indigo-400',
    glow: 'rgba(34,211,238,0.6)',
  },
  COUNTRY_MASTER: {
    id: 'COUNTRY_MASTER',
    label: 'COUNTRY MASTER',
    subtitle: 'País correto!',
    emoji: '🏳️',
    color: '#34d399',
    gradient: 'from-emerald-300 via-teal-400 to-cyan-400',
    glow: 'rgba(52,211,153,0.55)',
  },
  CONTINENT_COMBO: {
    id: 'CONTINENT_COMBO',
    label: 'CONTINENT COMBO',
    subtitle: 'Sequência imbatível de continentes!',
    emoji: '🔥',
    color: '#fb923c',
    gradient: 'from-orange-400 via-amber-400 to-rose-400',
    glow: 'rgba(251,146,60,0.6)',
  },
  WORLD_EXPLORER: {
    id: 'WORLD_EXPLORER',
    label: 'WORLD EXPLORER',
    subtitle: 'Novo país carimbado no passaporte!',
    emoji: '🛂',
    color: '#38bdf8',
    gradient: 'from-sky-300 via-cyan-300 to-emerald-300',
    glow: 'rgba(56,189,248,0.55)',
  },
  INCREDIBLE_GUESS: {
    id: 'INCREDIBLE_GUESS',
    label: 'INCREDIBLE GUESS',
    subtitle: 'Palpite impressionante!',
    emoji: '⚡',
    color: '#c084fc',
    gradient: 'from-violet-300 via-fuchsia-400 to-pink-400',
    glow: 'rgba(192,132,252,0.6)',
  },
  LEGENDARY_DISCOVERY: {
    id: 'LEGENDARY_DISCOVERY',
    label: 'LEGENDARY DISCOVERY',
    subtitle: 'Acertou um destino extremo!',
    emoji: '🌟',
    color: '#fde047',
    gradient: 'from-yellow-200 via-amber-400 to-fuchsia-400',
    glow: 'rgba(253,224,71,0.7)',
  },
  EPIC_COMEBACK: {
    id: 'EPIC_COMEBACK',
    label: 'EPIC COMEBACK',
    subtitle: 'Virada cinematográfica no placar!',
    emoji: '🚀',
    color: '#fb7185',
    gradient: 'from-rose-400 via-pink-400 to-amber-300',
    glow: 'rgba(251,113,133,0.6)',
  },
  GLOBAL_DOMINATION: {
    id: 'GLOBAL_DOMINATION',
    label: 'GLOBAL DOMINATION',
    subtitle: 'Domínio absoluto da expedição!',
    emoji: '👑',
    color: '#facc15',
    gradient: 'from-yellow-300 via-amber-400 to-cyan-300',
    glow: 'rgba(250,204,21,0.72)',
  },
}

export type GeoRankEra = 'iniciacao' | 'exploracao' | 'maestria' | 'lenda'
export type GeoRankMedalRequirement = 'bronze' | 'silver' | 'gold' | 'platinum'
export type GeoCareerDifficultyPreset = 'padrao' | 'dificil' | 'extremo' | 'lendario' | 'personalizado'

export interface GeoCareerProgressionConfig {
  preset: GeoCareerDifficultyPreset
  xpScalePct: number
  geoXpGainAdjustPct: number
  requireMilestones: boolean
  milestoneScalePct: number
  rankUpRewardsEnabled: boolean
  customRankMinXp: Record<string, number>
}

export const GEO_CAREER_ERA_META: Record<
  GeoRankEra,
  { id: GeoRankEra; label: string; emoji: string; badgeClass: string; color: string }
> = {
  iniciacao: {
    id: 'iniciacao',
    label: 'Iniciação',
    emoji: '🌱',
    badgeClass: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200',
    color: '#34d399',
  },
  exploracao: {
    id: 'exploracao',
    label: 'Exploração',
    emoji: '🧭',
    badgeClass: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200',
    color: '#22d3ee',
  },
  maestria: {
    id: 'maestria',
    label: 'Maestria',
    emoji: '🏆',
    badgeClass: 'bg-amber-500/15 border-amber-400/35 text-amber-200',
    color: '#facc15',
  },
  lenda: {
    id: 'lenda',
    label: 'Lenda',
    emoji: '👑',
    badgeClass: 'bg-fuchsia-500/18 border-fuchsia-400/40 text-fuchsia-200',
    color: '#e879f9',
  },
}

export const GEO_CAREER_PRESETS: Record<
  Exclude<GeoCareerDifficultyPreset, 'personalizado'>,
  {
    id: Exclude<GeoCareerDifficultyPreset, 'personalizado'>
    label: string
    emoji: string
    description: string
    xpScalePct: number
    geoXpGainAdjustPct: number
    requireMilestones: boolean
    milestoneScalePct: number
  }
> = {
  padrao: {
    id: 'padrao',
    label: 'Padrão',
    emoji: '🌱',
    description: 'Progressão equilibrada e acessível para quem está começando.',
    xpScalePct: -40,
    geoXpGainAdjustPct: 0,
    requireMilestones: true,
    milestoneScalePct: -35,
  },
  dificil: {
    id: 'dificil',
    label: 'Difícil',
    emoji: '🔥',
    description: 'Exige constância real, domínio de países, continentes e medalhas.',
    xpScalePct: 0,
    geoXpGainAdjustPct: 0,
    requireMilestones: true,
    milestoneScalePct: 0,
  },
  extremo: {
    id: 'extremo',
    label: 'Extremo',
    emoji: '💀',
    description: 'Metas +50%, menos Geo XP por partida e requisitos elevados.',
    xpScalePct: 50,
    geoXpGainAdjustPct: -20,
    requireMilestones: true,
    milestoneScalePct: 30,
  },
  lendario: {
    id: 'lendario',
    label: 'Lendário',
    emoji: '👑',
    description: 'Jornada de longo prazo para verdadeiros mestres da Geografia.',
    xpScalePct: 120,
    geoXpGainAdjustPct: -35,
    requireMilestones: true,
    milestoneScalePct: 60,
  },
}

export const DEFAULT_GEO_CAREER_CONFIG: GeoCareerProgressionConfig = {
  preset: 'dificil',
  xpScalePct: 0,
  geoXpGainAdjustPct: 0,
  requireMilestones: true,
  milestoneScalePct: 0,
  rankUpRewardsEnabled: true,
  customRankMinXp: {},
}

function clampGeoCareerInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

export function normalizeGeoCareerConfig(raw: unknown): GeoCareerProgressionConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const presetRaw = String(src.preset || DEFAULT_GEO_CAREER_CONFIG.preset)
  const preset: GeoCareerDifficultyPreset =
    presetRaw === 'padrao' ||
    presetRaw === 'dificil' ||
    presetRaw === 'extremo' ||
    presetRaw === 'lendario' ||
    presetRaw === 'personalizado'
      ? presetRaw
      : DEFAULT_GEO_CAREER_CONFIG.preset

  const customRankMinXp: Record<string, number> = {}
  if (src.customRankMinXp && typeof src.customRankMinXp === 'object') {
    for (const [k, v] of Object.entries(src.customRankMinXp as Record<string, unknown>)) {
      const lvl = Number(k)
      const xpVal = Number(v)
      if (Number.isInteger(lvl) && lvl >= 2 && lvl <= 12 && Number.isFinite(xpVal) && xpVal > 0) {
        customRankMinXp[String(lvl)] = clampGeoCareerInt(xpVal, 50, 2_000_000, 1000)
      }
    }
  }

  return {
    preset,
    xpScalePct: clampGeoCareerInt(src.xpScalePct, -50, 300, DEFAULT_GEO_CAREER_CONFIG.xpScalePct),
    geoXpGainAdjustPct: clampGeoCareerInt(
      src.geoXpGainAdjustPct,
      -80,
      200,
      DEFAULT_GEO_CAREER_CONFIG.geoXpGainAdjustPct
    ),
    requireMilestones:
      typeof src.requireMilestones === 'boolean'
        ? src.requireMilestones
        : DEFAULT_GEO_CAREER_CONFIG.requireMilestones,
    milestoneScalePct: clampGeoCareerInt(
      src.milestoneScalePct,
      -50,
      200,
      DEFAULT_GEO_CAREER_CONFIG.milestoneScalePct
    ),
    rankUpRewardsEnabled:
      typeof src.rankUpRewardsEnabled === 'boolean'
        ? src.rankUpRewardsEnabled
        : DEFAULT_GEO_CAREER_CONFIG.rankUpRewardsEnabled,
    customRankMinXp,
  }
}

export interface GeoRankInfo {
  level: number
  era: GeoRankEra
  title: string
  emoji: string
  minXp: number
  maxXp: number
  color: string
  gradient: string
  minCountries?: number
  minContinents?: number
  minPerfectGuesses?: number
  minMedals?: { tier: GeoRankMedalRequirement; count: number }
  rewardXp: number
  rewardCoins: number
}

export interface GeoRankRequirementCheck {
  key: 'countries' | 'continents' | 'perfects' | 'medals'
  label: string
  current: number
  required: number
  met: boolean
  emoji: string
  tier?: GeoRankMedalRequirement
}

export const GEOGUESS_RANKS: GeoRankInfo[] = [
  {
    level: 1,
    era: 'iniciacao',
    title: 'Viajante Iniciante',
    emoji: '🎒',
    minXp: 0,
    maxXp: 1199,
    color: '#94a3b8',
    gradient: 'from-slate-500 to-slate-700',
    rewardXp: 0,
    rewardCoins: 0,
  },
  {
    level: 2,
    era: 'iniciacao',
    title: 'Mochileiro',
    emoji: '🥾',
    minXp: 1200,
    maxXp: 3499,
    color: '#34d399',
    gradient: 'from-emerald-500 to-teal-700',
    minCountries: 4,
    rewardXp: 80,
    rewardCoins: 35,
  },
  {
    level: 3,
    era: 'iniciacao',
    title: 'Aventureiro',
    emoji: '🏕️',
    minXp: 3500,
    maxXp: 7499,
    color: '#22d3ee',
    gradient: 'from-cyan-500 to-sky-700',
    minCountries: 10,
    minMedals: { tier: 'bronze', count: 1 },
    rewardXp: 140,
    rewardCoins: 60,
  },
  {
    level: 4,
    era: 'exploracao',
    title: 'Explorador Continental',
    emoji: '🧭',
    minXp: 7500,
    maxXp: 13999,
    color: '#60a5fa',
    gradient: 'from-blue-500 to-indigo-700',
    minCountries: 18,
    minContinents: 1,
    minPerfectGuesses: 2,
    rewardXp: 220,
    rewardCoins: 95,
  },
  {
    level: 5,
    era: 'exploracao',
    title: 'Navegador Global',
    emoji: '⛵',
    minXp: 14000,
    maxXp: 23499,
    color: '#818cf8',
    gradient: 'from-indigo-500 to-violet-700',
    minCountries: 28,
    minContinents: 2,
    minPerfectGuesses: 5,
    minMedals: { tier: 'silver', count: 3 },
    rewardXp: 320,
    rewardCoins: 140,
  },
  {
    level: 6,
    era: 'exploracao',
    title: 'Mestre dos Mapas',
    emoji: '🗺️',
    minXp: 23500,
    maxXp: 35999,
    color: '#c084fc',
    gradient: 'from-purple-500 to-fuchsia-700',
    minCountries: 38,
    minContinents: 3,
    minPerfectGuesses: 10,
    minMedals: { tier: 'gold', count: 3 },
    rewardXp: 450,
    rewardCoins: 195,
  },
  {
    level: 7,
    era: 'maestria',
    title: 'Embaixador Mundial',
    emoji: '🌐',
    minXp: 36000,
    maxXp: 51999,
    color: '#fb923c',
    gradient: 'from-orange-500 to-amber-700',
    minCountries: 50,
    minContinents: 4,
    minPerfectGuesses: 18,
    minMedals: { tier: 'gold', count: 6 },
    rewardXp: 600,
    rewardCoins: 260,
  },
  {
    level: 8,
    era: 'maestria',
    title: 'Explorador Lendário',
    emoji: '🏆',
    minXp: 52000,
    maxXp: 71999,
    color: '#facc15',
    gradient: 'from-yellow-400 to-orange-600',
    minCountries: 62,
    minContinents: 5,
    minPerfectGuesses: 28,
    minMedals: { tier: 'platinum', count: 3 },
    rewardXp: 800,
    rewardCoins: 350,
  },
  {
    level: 9,
    era: 'maestria',
    title: 'Guardião do Planeta',
    emoji: '🌍',
    minXp: 72000,
    maxXp: 95999,
    color: '#fde047',
    gradient: 'from-cyan-400 via-violet-500 to-amber-400',
    minCountries: 75,
    minContinents: 6,
    minPerfectGuesses: 40,
    minMedals: { tier: 'platinum', count: 6 },
    rewardXp: 1050,
    rewardCoins: 460,
  },
  {
    level: 10,
    era: 'lenda',
    title: 'Cartógrafo Celestial',
    emoji: '🛰️',
    minXp: 96000,
    maxXp: 124999,
    color: '#38bdf8',
    gradient: 'from-sky-400 via-cyan-300 to-fuchsia-400',
    minCountries: 88,
    minContinents: 6,
    minPerfectGuesses: 55,
    minMedals: { tier: 'platinum', count: 10 },
    rewardXp: 1350,
    rewardCoins: 600,
  },
  {
    level: 11,
    era: 'lenda',
    title: 'Soberano dos Meridianos',
    emoji: '🌌',
    minXp: 125000,
    maxXp: 159999,
    color: '#e879f9',
    gradient: 'from-fuchsia-400 via-indigo-400 to-amber-300',
    minCountries: 100,
    minContinents: 7,
    minPerfectGuesses: 75,
    minMedals: { tier: 'platinum', count: 14 },
    rewardXp: 1700,
    rewardCoins: 750,
  },
  {
    level: 12,
    era: 'lenda',
    title: 'Oráculo da Terra',
    emoji: '👑',
    minXp: 160000,
    maxXp: Infinity,
    color: '#fde047',
    gradient: 'from-amber-200 via-yellow-400 to-fuchsia-500',
    minCountries: 115,
    minContinents: 7,
    minPerfectGuesses: 100,
    minMedals: { tier: 'platinum', count: 20 },
    rewardXp: 2500,
    rewardCoins: 1100,
  },
]

const MEDAL_TIER_LABEL_PT: Record<GeoRankMedalRequirement, string> = {
  bronze: 'Bronze+',
  silver: 'Prata+',
  gold: 'Ouro+',
  platinum: 'Platina',
}

const MEDAL_TIER_EMOJI: Record<GeoRankMedalRequirement, string> = {
  bronze: '🥉',
  silver: '🥈',
  gold: '🥇',
  platinum: '💎',
}

function roundToNiceStep(value: number): number {
  if (value <= 500) return Math.max(50, Math.round(value / 50) * 50)
  if (value <= 5000) return Math.round(value / 100) * 100
  if (value <= 25000) return Math.round(value / 500) * 500
  return Math.round(value / 1000) * 1000
}

export function getEffectiveGeoRanks(
  careerConfig?: Partial<GeoCareerProgressionConfig> | null
): GeoRankInfo[] {
  const cfg = normalizeGeoCareerConfig(careerConfig)
  const xpFactor = Math.max(0.5, (100 + cfg.xpScalePct) / 100)
  const msFactor = Math.max(0.5, (100 + cfg.milestoneScalePct) / 100)

  const ranks: GeoRankInfo[] = []
  let prevMinXp = 0

  for (let i = 0; i < GEOGUESS_RANKS.length; i++) {
    const base = GEOGUESS_RANKS[i]
    let minXp = 0
    if (base.level > 1) {
      const override = cfg.customRankMinXp[String(base.level)]
      if (typeof override === 'number' && Number.isFinite(override) && override > 0) {
        minXp = Math.max(prevMinXp + 100, Math.round(override))
      } else {
        minXp = Math.max(prevMinXp + 100, roundToNiceStep(base.minXp * xpFactor))
      }
    }
    prevMinXp = minXp

    const minCountries =
      base.minCountries && base.minCountries > 0
        ? Math.min(125, Math.max(1, Math.round(base.minCountries * msFactor)))
        : undefined
    const minContinents =
      base.minContinents && base.minContinents > 0
        ? Math.min(7, Math.max(1, Math.round(base.minContinents * msFactor)))
        : undefined
    const minPerfectGuesses =
      base.minPerfectGuesses && base.minPerfectGuesses > 0
        ? Math.max(1, Math.round(base.minPerfectGuesses * msFactor))
        : undefined
    const minMedals = base.minMedals
      ? {
          tier: base.minMedals.tier,
          count: Math.max(1, Math.round(base.minMedals.count * msFactor)),
        }
      : undefined

    ranks.push({
      ...base,
      minXp,
      maxXp: Infinity,
      minCountries,
      minContinents,
      minPerfectGuesses,
      minMedals,
    })
  }

  for (let i = 0; i < ranks.length - 1; i++) {
    ranks[i].maxXp = Math.max(ranks[i].minXp, ranks[i + 1].minXp - 1)
  }
  ranks[ranks.length - 1].maxXp = Infinity
  return ranks
}

function getPassportMedalCounts(passport?: GeoPassportData | null) {
  const counts = { bronze: 0, silver: 0, gold: 0, platinum: 0, bronzePlus: 0, silverPlus: 0, goldPlus: 0 }
  const medals = passport?.soloMedals || {}
  for (const rec of Object.values(medals)) {
    const tier = rec?.medal
    if (tier === 'platinum') counts.platinum += 1
    else if (tier === 'gold') counts.gold += 1
    else if (tier === 'silver') counts.silver += 1
    else if (tier === 'bronze') counts.bronze += 1
  }
  counts.goldPlus = counts.gold + counts.platinum
  counts.silverPlus = counts.silver + counts.goldPlus
  counts.bronzePlus = counts.bronze + counts.silverPlus
  return counts
}

function buildRankRequirementChecks(
  rank: GeoRankInfo,
  stats: {
    countries: number
    continents: number
    perfectGuesses: number
    medalCounts: ReturnType<typeof getPassportMedalCounts>
  }
): GeoRankRequirementCheck[] {
  const checks: GeoRankRequirementCheck[] = []
  if (rank.minCountries && rank.minCountries > 0) {
    checks.push({
      key: 'countries',
      label: `${rank.minCountries} países`,
      current: stats.countries,
      required: rank.minCountries,
      met: stats.countries >= rank.minCountries,
      emoji: '🛂',
    })
  }
  if (rank.minContinents && rank.minContinents > 0) {
    checks.push({
      key: 'continents',
      label: `${rank.minContinents} ${rank.minContinents === 1 ? 'continente' : 'continentes'}`,
      current: stats.continents,
      required: rank.minContinents,
      met: stats.continents >= rank.minContinents,
      emoji: '🌍',
    })
  }
  if (rank.minPerfectGuesses && rank.minPerfectGuesses > 0) {
    checks.push({
      key: 'perfects',
      label: `${rank.minPerfectGuesses} Perfects`,
      current: stats.perfectGuesses,
      required: rank.minPerfectGuesses,
      met: stats.perfectGuesses >= rank.minPerfectGuesses,
      emoji: '🎯',
    })
  }
  if (rank.minMedals && rank.minMedals.count > 0) {
    const currentMedalCount =
      rank.minMedals.tier === 'platinum'
        ? stats.medalCounts.platinum
        : rank.minMedals.tier === 'gold'
          ? stats.medalCounts.goldPlus
          : rank.minMedals.tier === 'silver'
            ? stats.medalCounts.silverPlus
            : stats.medalCounts.bronzePlus
    checks.push({
      key: 'medals',
      label: `${rank.minMedals.count} medalha${rank.minMedals.count === 1 ? '' : 's'} ${MEDAL_TIER_LABEL_PT[rank.minMedals.tier]}`,
      current: currentMedalCount,
      required: rank.minMedals.count,
      met: currentMedalCount >= rank.minMedals.count,
      emoji: MEDAL_TIER_EMOJI[rank.minMedals.tier],
      tier: rank.minMedals.tier,
    })
  }
  return checks
}

export function getGeoRankByXp(
  geoXp: number,
  careerConfig?: Partial<GeoCareerProgressionConfig> | null
) {
  const ranks = getEffectiveGeoRanks(careerConfig)
  const safeXp = Math.max(0, Math.round(Number(geoXp || 0)))
  let current = ranks[0]
  for (let i = ranks.length - 1; i >= 0; i--) {
    if (safeXp >= ranks[i].minXp) {
      current = ranks[i]
      break
    }
  }
  const idx = ranks.indexOf(current)
  const next = ranks[idx + 1] ?? null
  const range = current.maxXp === Infinity ? 1000 : Math.max(1, current.maxXp - current.minXp + 1)
  const inLevel = Math.max(0, safeXp - current.minXp)
  const pct = current.maxXp === Infinity ? 100 : Math.min(100, Math.round((inLevel / range) * 100))
  return {
    rank: current,
    nextRank: next,
    xpInRank: inLevel,
    xpNeeded: next ? Math.max(0, next.minXp - safeXp) : 0,
    progressPct: pct,
    xpProgressPct: pct,
  }
}

export function evaluateGeoCareerProgress(
  passport: GeoPassportData,
  careerConfig?: Partial<GeoCareerProgressionConfig> | null
) {
  const cfg = normalizeGeoCareerConfig(careerConfig)
  const ranks = getEffectiveGeoRanks(cfg)
  const safeXp = Math.max(0, Math.round(Number(passport?.geoXp || 0)))
  const countries = Array.isArray(passport?.discoveredCountries) ? passport.discoveredCountries.length : 0
  const continents = Array.isArray(passport?.completedContinents)
    ? passport.completedContinents.filter(c => c !== 'Antártida').length
    : 0
  const perfectGuesses = Math.max(0, Number(passport?.stats?.perfectGuesses || 0))
  const medalCounts = getPassportMedalCounts(passport)
  const claimedSet = new Set(
    Array.isArray(passport?.stats?.claimedRankBonuses) ? passport.stats.claimedRankBonuses : []
  )
  const statsSnapshot = { geoXp: safeXp, countries, continents, perfectGuesses, medalCounts }

  let achievedIdx = 0
  for (let i = 1; i < ranks.length; i++) {
    const r = ranks[i]
    const xpMet = safeXp >= r.minXp
    const reqs = buildRankRequirementChecks(r, statsSnapshot)
    const milestonesMet = !cfg.requireMilestones || reqs.every(c => c.met)
    if (xpMet && milestonesMet) {
      achievedIdx = i
    } else {
      break
    }
  }

  const current = ranks[achievedIdx]
  const next = ranks[achievedIdx + 1] ?? null
  const range = next ? Math.max(1, next.minXp - current.minXp) : 1
  const xpInRank = Math.max(0, safeXp - current.minXp)
  const xpProgressPct = next ? Math.min(100, Math.round((xpInRank / range) * 100)) : 100
  const xpNeeded = next ? Math.max(0, next.minXp - safeXp) : 0

  const nextRequirements = next ? buildRankRequirementChecks(next, statsSnapshot) : []
  const missingNextRequirements = cfg.requireMilestones
    ? nextRequirements.filter(c => !c.met)
    : []
  const blockedByMilestones = Boolean(next && safeXp >= next.minXp && missingNextRequirements.length > 0)

  let progressPct = xpProgressPct
  if (next && cfg.requireMilestones && nextRequirements.length > 0) {
    const milestoneAvg =
      nextRequirements.reduce((acc, c) => acc + Math.min(1, c.current / Math.max(1, c.required)), 0) /
      nextRequirements.length
    progressPct = Math.min(
      blockedByMilestones ? 99 : 100,
      Math.round((xpProgressPct / 100) * 60 + milestoneAvg * 40)
    )
  }

  const detailedRanks = ranks.map((r, idx) => {
    const reqs = buildRankRequirementChecks(r, statsSnapshot)
    const xpMet = safeXp >= r.minXp
    const milestonesMet = !cfg.requireMilestones || reqs.every(c => c.met)
    const status: 'unlocked' | 'current' | 'next' | 'locked' =
      idx < achievedIdx
        ? 'unlocked'
        : idx === achievedIdx
          ? 'current'
          : idx === achievedIdx + 1
            ? 'next'
            : 'locked'
    return {
      ...r,
      status,
      unlocked: idx <= achievedIdx,
      xpMet,
      milestonesMet,
      requirements: reqs,
      bonusClaimed: claimedSet.has(r.level),
    }
  })

  return {
    rank: current,
    nextRank: next,
    xpInRank,
    xpNeeded,
    xpProgressPct,
    progressPct,
    blockedByMilestones,
    nextRequirements,
    missingNextRequirements,
    careerConfig: cfg,
    ranks: detailedRanks,
    statsSnapshot,
  }
}

export interface GeoDestination {
  id: string
  name: string
  city: string
  stateRegion?: string
  country: string
  countryCode: string
  continent: GeoContinent
  lat: number
  lng: number
  difficulty: GeoDifficulty
  segments: GeoSegment[]
  categories: GeoCategoryTag[]
  disciplines: GeoDiscipline[]
  biome: string
  climate: string
  languageName: string
  currencyName: string
  curiosity: string
  culturalFact: string
  historicalFact: string
  environmentalFact: string
  signClueOriginal: string
  signClueTranslated: string
  imageUrl: string
  imageHdUrl?: string | null
  tileTemplate?: string | null
  tileCols?: number | null
  tileRows?: number | null
  imageSecondaryUrl?: string | null
  imageHistoricalUrl?: string | null
  imageHistoricalYear?: number | null
  imageAttribution: string
  imageLicense: string
  imageSourceUrl: string
  approvalStatus?: 'approved' | 'pending_ai' | 'rejected'
  isActive?: boolean
  createdBy?: string
  timesPlayed?: number
  avgErrorKm?: number
  isPanorama360?: boolean
  headingDeg?: number | null
  sourceProvider?: GeoSourceProvider
  streetPrevUrl?: string | null
  streetNextUrl?: string | null
  panoramaxItemUrl?: string | null
  infiniteZoneId?: string | null
  panoramaxCollectionId?: string | null
}

export interface GeoStreetGraphEdge {
  to: string // opaque nodeId ("n0", "n1", ...)
  bearingDeg: number // 0..359 world compass bearing from this node to neighbor
  distanceM: number // meters between nodes
  kind: 'forward' | 'backward' | 'turn'
}

export interface GeoStreetGraphNodeClient {
  id: string
  mediaToken: string
  hasHd: boolean
  tileGrid?: { cols: number; rows: number } | null
  headingDeg: number
  neighbors: GeoStreetGraphEdge[]
  canExpand?: boolean
}

export interface GeoStreetGraphClient {
  rootNodeId: string
  nodes: Record<string, GeoStreetGraphNodeClient>
}

export interface GeoStreetGraphNodeServer {
  id: string
  stacId?: string
  collectionId?: string
  lat: number
  lng: number
  imageUrl: string
  imageHdUrl?: string | null
  tileTemplate?: string | null
  tileCols?: number | null
  tileRows?: number | null
  headingDeg: number
  neighbors: GeoStreetGraphEdge[]
  canExpand?: boolean
  prevUrl?: string | null
  nextUrl?: string | null
}

export interface GeoStreetGraphStore {
  rootNodeId: string
  nodes: Record<string, GeoStreetGraphNodeServer>
  expandedNodes: string[]
  provider: 'panoramax' | 'mapillary'
}

/**
 * Representação sanitizada enviada ao cliente ANTES da revelação.
 * Nunca inclui lat, lng, nome do lugar, país, cidade ou URL crua!
 */
export interface GeoDestinationClient {
  roundIndex: number
  mediaToken: string
  hasHdImage?: boolean
  tileGrid?: { cols: number; rows: number } | null
  hasSecondaryImage: boolean
  hasHistoricalImage: boolean
  historicalYear: number | null
  difficulty: GeoDifficulty
  eventId: GeoEventId | null
  mapScope: 'world' | 'brazil'
  isMysteryZoom: boolean
  isHistoricalMode: boolean
  isAerialMode: boolean
  isPanorama360?: boolean
  headingDeg?: number | null
  sourceProvider?: GeoSourceProvider
  hasPrevStep?: boolean
  hasNextStep?: boolean
  stepIndex?: number
  maxSteps?: number
  allowStreetWalk?: boolean
  scopeBounds?: [[number, number], [number, number]] | null
  scopeLabel?: string | null
  eventContinent?: GeoContinent | null
  eventContinentBounds?: [[number, number], [number, number]] | null
  eventTimedClues?: Array<{ atSec: number; phaseLabel: string; emoji: string; text: string }> | null
}

export interface GeoPowerResultPayload {
  powerId: GeoPowerId
  message: string
  continent?: GeoContinent
  continentBounds?: [[number, number], [number, number]]
  compassBearingDeg?: number
  compassDirectionPt?: string
  hintCircle?: { centerLat: number; centerLng: number; radiusKm: number; tier: 'raio' | 'gps' }
  climateClue?: { climate: string; biome: string }
  culturalClue?: string
  historicalClue?: string
  extraSeconds?: number
  enableDoubleGuess?: boolean
  dnaClue?: {
    relief: string
    populationDensity: string
    vegetation: string
    language: string
    currency: string
  }
  ghostDistance?: {
    minKm: number
    maxKm: number | null
    label: string
    tier: 'ultra_hot' | 'hot' | 'warm' | 'medium' | 'cool' | 'cold' | 'far' | 'abyss'
    originLat: number
    originLng: number
  }
  trafficClue?: {
    drivingSide: 'left' | 'right'
    drivingSideLabel: string
    signFeature: string
  }
  solarClue?: {
    dominantDirection: string
    dominantAzimuthDeg: number
    shadowDirection: string
    skyArcMode: 'north' | 'south' | 'zenith'
    elevationBand: string
    elevationNorm: number
    thermalZone: string
    livePhaseLabel: string
    livePhaseEmoji: string
    liveDirectionPt: string
    liveAzimuthDeg: number | null
    isNightNow: boolean
    detectiveTip: string
  }
}

export interface GeoRoundParticipantReveal {
  playerId: string
  playerName: string
  turma?: string
  isBot?: boolean
  team?: string | null
  lat: number | null
  lng: number | null
  secondLat?: number | null
  secondLng?: number | null
  distanceKm: number
  roundScore: number
  totalScore: number
  hitCountry: boolean
  hitCity: boolean
  moments: GeoMomentId[]
  shieldUsed?: boolean
  timedOut?: boolean
  eliminated?: boolean
  avatarUrl?: string
  markerId?: string
  effectId?: string
}

export interface GeoMatchRoundSummary {
  roundIndex: number
  destinationId: string
  destinationName: string
  city: string
  country: string
  countryCode: string
  targetLat: number
  targetLng: number
  guessLat: number | null
  guessLng: number | null
  distanceKm: number
  roundScore: number
  maxScore: number
  timedOut?: boolean
  eventId?: GeoEventId | null
}

export interface GeoSurvivalRoundLog {
  roundIndex: number
  destinationName: string
  city: string
  country: string
  countryCode: string
  eliminatedPlayerId: string | null
  eliminatedPlayerName: string | null
  eliminatedIsBot: boolean
  eliminatedDistanceKm: number | null
  eliminatedScore: number | null
  roundWinnerPlayerId: string | null
  roundWinnerPlayerName: string | null
  roundWinnerIsBot: boolean
  roundWinnerDistanceKm: number | null
  roundWinnerScore: number | null
  aliveAfterCount: number
  playedByViewer: boolean
}

export interface GeoRoundReveal {
  roundIndex: number
  destination: {
    id: string
    name: string
    city: string
    stateRegion?: string
    country: string
    countryCode: string
    continent: GeoContinent
    lat: number
    lng: number
    biome: string
    climate: string
    languageName: string
    currencyName: string
    curiosity: string
    culturalFact: string
    historicalFact: string
    environmentalFact: string
    disciplines: GeoDiscipline[]
    imageAttribution: string
    imageLicense: string
    imageSourceUrl: string
    hasHistoricalImage: boolean
    historicalYear?: number | null
    mediaToken: string
  }
  eventId: GeoEventId | null
  participants: GeoRoundParticipantReveal[]
  myMoments: GeoMomentId[]
  newCountryStamped: boolean
  continentCompleted: GeoContinent | null
}

export interface GeoCosmeticsSelection {
  backpackId: string
  hatId: string
  frameId: string
  markerId: string
  effectId: string
  titleId: string
}

export const DEFAULT_GEO_COSMETICS: GeoCosmeticsSelection = {
  backpackId: 'pack_classic',
  hatId: 'hat_none',
  frameId: 'frame_classic',
  markerId: 'marker_pin_cyan',
  effectId: 'effect_pulse',
  titleId: 'title_auto',
}

export type GeoCosmeticCategory = 'backpack' | 'hat' | 'frame' | 'marker' | 'effect' | 'title'

export interface GeoExplorerCosmeticItem {
  id: string
  category: GeoCosmeticCategory
  name: string
  emoji: string
  description: string
  rarity: GeoRarity
  basePriceCoins: number
  priceCoins: number
  isFree: boolean
  accentColor: string
}

export interface GeoPassportCountry {
  code: string
  name: string
  continent: GeoContinent
  firstVisitedAt: string
  visits: number
  bestErrorKm: number
}

export interface GeoPassportMonument {
  id: string
  name: string
  country: string
  countryCode: string
  continent: GeoContinent
  discoveredAt: string
  bestErrorKm: number
  curiosity: string
}

export interface GeoPassportData {
  geoXp: number
  discoveredDestinations: string[]
  discoveredCountries: GeoPassportCountry[]
  discoveredMonuments: GeoPassportMonument[]
  completedContinents: GeoContinent[]
  soloMedals?: Record<string, GeoSoloMedalRecord>
  stats: {
    matchesPlayed: number
    wins: number
    perfectGuesses: number
    countriesHit: number
    citiesHit: number
    avgErrorKm: number
    bestErrorKm: number | null
    bestScore: number
    continentComboBest: number
    dailyStreak: number
    lastDailyKey: string | null
    recentDestinationIds?: string[]
    recentInfiniteZones?: string[]
    recentInfiniteUrls?: string[]
    recentInfiniteCollections?: string[]
    recentCountryCodes?: string[]
    claimedRankBonuses?: number[]
    challengeMatchesPlayed?: number
    hardcoreMatchesPlayed?: number
  }
}

export interface GeoRematchRoomInfo {
  roomId: string
  code: string
  createdByPlayerId: string
  createdByName: string
  waitingCount: number
  waitingNames: string[]
  isFull: boolean
}

export interface GeoRoomConfig {
  mode: GeoModeId
  segment: 'all' | GeoSegment
  allowedContinents?: GeoContinent[]
  selectedDestinationIds?: string[]
  allowedTurmas?: string[]
  invitedPlayerId?: string | null
  invitedPlayerName?: string | null
  rematchRoomId?: string | null
  rematchCode?: string | null
  rematchGeneration?: number
  rematchCreatedByPlayerId?: string | null
  rematchCreatedByName?: string | null
  rematchCreatedAt?: string | null
  rematchSourceRoomId?: string | null
  rematchCount?: number
  rematchParticipantIds?: string[]
  rematchPreviousTeams?: Record<string, 'Equipe Azul' | 'Equipe Âmbar'>
  powersEnabled?: boolean
  allowedPowers?: GeoPowerId[]
  powerEffects?: {
    startingEnergy: number
    energyPerRound: number
    maxEnergy: number
    extraTimeSeconds: number
    geoRadiusKm: number
    doubleGuessKeepPct: number
  }
  eventsEnabled?: boolean
  allowedEvents?: GeoEventId[]
  eventEffects?: {
    eventChancePct: number
    finalRoundDoublePointsChancePct: number
    doublePointsMultiplier: number
    lightningDurationSec: number
    fragmentedInitialBlocks: number
  }
  botCount?: number
  botDifficulty?: GeoDifficulty
  difficulty?: GeoDifficulty
  dailyDateKey?: string | null
  teacherThemeLabel?: string | null
  isLobbyRoom?: boolean
  lastActivityAt?: string | null
  hostLastSeenAt?: string | null
  hostAwaySince?: string | null
  closedReason?: string | null
  useInfiniteEngine?: boolean
  allowStreetWalk?: boolean
  geoScope?: GeoScopeSelection | null
  teamFormat?: GeoTeamFormat | null
  teamSize?: number | null
  openHumanCapacity?: boolean
  unlimitedRounds?: boolean
  totalTimeSec?: number | null
  raceEndsAt?: string | null
  raceClockStartedAt?: string | null
  racePausedTotalMs?: number
  racePauseStartedAt?: string | null
  roundSync?: GeoRoundSyncState | null
  nextRoundReady?: GeoNextRoundReadyState | null
  stateRev?: number
  botsSimulatedToEnd?: boolean
  survivalBotAutoplay?: boolean
  survivalNextBotRoundAt?: string | null
  noRoundTimer?: boolean
  dynamicDestinations?: Record<string, GeoDestination>
  streetGraphs?: Record<string, GeoStreetGraphStore>
  stepStates?: Record<
    string,
    {
      currentImageUrl: string
      currentImageHdUrl?: string | null
      currentTileTemplate?: string | null
      currentTileCols?: number | null
      currentTileRows?: number | null
      prevUrl: string | null
      nextUrl: string | null
      isPanorama360: boolean
      headingDeg: number | null
      stepCount: number
    }
  >
}

export interface GeoRoundSyncState {
  roundIndex: number
  readyPlayerIds: string[]
  expectedPlayerIds: string[]
  barrierOpenedAt: string
  countdownStartAt: string | null
  goAt: string | null
}

export interface GeoNextRoundReadyState {
  roundIndex: number
  readyPlayerIds: string[]
  openedAt: string
}

export interface GeoTournament {
  id: string
  title: string
  description: string
  mode: GeoModeId
  segment: 'all' | GeoSegment
  turmas: string[]
  status: 'scheduled' | 'active' | 'finished'
  rewardXp: number
  rewardCoins: number
  rewardTitle: string
  startsAt: string | null
  endsAt: string | null
  standings: Array<{ name: string; turma: string; points: number; matches: number; avgErrorKm: number }>
  createdBy: string
  createdAt: string
}

export const CONTINENT_BOUNDS: Record<GeoContinent, [[number, number], [number, number]]> = {
  'América do Sul': [[-84, -57], [-32, 14]],
  'América do Norte': [[-168, 15], [-52, 74]],
  'América Central': [[-93, 7], [-59, 28]],
  Europa: [[-25, 34], [45, 72]],
  África: [[-20, -36], [53, 38]],
  Ásia: [[26, -11], [150, 72]],
  Oceania: [[110, -48], [180, 0]],
  Antártida: [[-180, -85], [180, -60]],
}

export const ALL_GEO_CONTINENTS: GeoContinent[] = [
  'América do Sul',
  'América do Norte',
  'América Central',
  'Europa',
  'África',
  'Ásia',
  'Oceania',
  'Antártida',
]

export const CONTINENT_META: Record<GeoContinent, { emoji: string; color: string; short: string }> = {
  'América do Sul': { emoji: '🌎', color: '#10b981', short: 'Am. Sul' },
  'América do Norte': { emoji: '🗽', color: '#3b82f6', short: 'Am. Norte' },
  'América Central': { emoji: '🏝️', color: '#14b8a6', short: 'Am. Central' },
  Europa: { emoji: '🏰', color: '#8b5cf6', short: 'Europa' },
  África: { emoji: '🦁', color: '#f59e0b', short: 'África' },
  Ásia: { emoji: '🏯', color: '#f43f5e', short: 'Ásia' },
  Oceania: { emoji: '🦘', color: '#06b6d4', short: 'Oceania' },
  Antártida: { emoji: '🧊', color: '#7dd3fc', short: 'Antártida' },
}

export function countryCodeToFlagEmoji(code?: string | null): string {
  const clean = String(code || '').trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(clean)) return '🌐'
  return String.fromCodePoint(...[...clean].map(c => 127397 + c.charCodeAt(0)))
}

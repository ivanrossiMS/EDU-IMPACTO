import { applyShopPriceMultiplier } from '@/lib/impacto-play/playConfig'
import {
  DEFAULT_SNAKE_COSMETICS,
  SNAKE_HATS,
  SNAKE_HEADS,
  SNAKE_SKINS,
  SNAKE_TRAILS,
  type SnakeCosmeticCategory,
  type SnakeCosmeticsSelection,
  type SnakeHatDef,
  type SnakeHeadDef,
  type SnakeSkinDef,
  type SnakeSkinPattern,
  type SnakeTrailDef,
} from './types'

export type SnakeRarity = 'common' | 'rare' | 'epic' | 'legendary'

export interface SnakeCatalogItem {
  key: string // `${category}:${id}`
  id: string
  category: SnakeCosmeticCategory
  name: string
  description: string
  rarity: SnakeRarity
  basePriceCoins: number
  priceCoins: number
  isFree: boolean
  emoji?: string
  colors?: string[]
  skinDef?: SnakeSkinDef
  headDef?: SnakeHeadDef
  hatDef?: SnakeHatDef
  trailDef?: SnakeTrailDef
}

export const SNAKE_RARITY_META: Record<
  SnakeRarity,
  {
    id: SnakeRarity
    label: string
    symbol: string
    rank: number
    pillClass: string
    cardBorderClass: string
    spotlightBg: string
    auraHex: string
    secondaryHex: string
  }
> = {
  common: {
    id: 'common',
    label: 'Comum',
    symbol: '●',
    rank: 0,
    pillClass: 'bg-slate-800/95 border-slate-400/35 text-slate-200',
    cardBorderClass: 'border-white/14 hover:border-slate-300/40',
    spotlightBg:
      'radial-gradient(circle at 50% 45%, rgba(148,163,184,0.22) 0%, rgba(15,23,42,0.88) 72%)',
    auraHex: '#94a3b8',
    secondaryHex: '#64748b',
  },
  rare: {
    id: 'rare',
    label: 'Raro',
    symbol: '◆',
    rank: 1,
    pillClass: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200',
    cardBorderClass:
      'border-cyan-400/28 hover:border-cyan-300/65 hover:shadow-[0_14px_34px_-12px_rgba(34,211,238,0.35)]',
    spotlightBg:
      'radial-gradient(circle at 50% 45%, rgba(34,211,238,0.28) 0%, rgba(12,24,48,0.92) 72%)',
    auraHex: '#22d3ee',
    secondaryHex: '#3b82f6',
  },
  epic: {
    id: 'epic',
    label: 'Épico',
    symbol: '★',
    rank: 2,
    pillClass: 'bg-fuchsia-500/22 border-fuchsia-400/55 text-fuchsia-200',
    cardBorderClass:
      'border-fuchsia-400/32 hover:border-fuchsia-300/70 hover:shadow-[0_14px_36px_-12px_rgba(217,70,239,0.4)]',
    spotlightBg:
      'radial-gradient(circle at 50% 45%, rgba(192,132,252,0.32) 0%, rgba(28,16,52,0.94) 72%)',
    auraHex: '#e879f9',
    secondaryHex: '#8b5cf6',
  },
  legendary: {
    id: 'legendary',
    label: 'Lendário',
    symbol: '👑',
    rank: 3,
    pillClass:
      'bg-amber-500/25 border-amber-300/65 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.25)]',
    cardBorderClass:
      'border-amber-400/45 hover:border-amber-300/85 hover:shadow-[0_18px_42px_-12px_rgba(251,191,36,0.45)]',
    spotlightBg:
      'radial-gradient(circle at 50% 45%, rgba(251,191,36,0.34) 0%, rgba(42,24,10,0.92) 72%)',
    auraHex: '#fbbf24',
    secondaryHex: '#f97316',
  },
}

export const SNAKE_COSMETIC_TABS: Array<{
  id: 'all' | SnakeCosmeticCategory
  label: string
  emoji: string
  sectionTitle: string
}> = [
  { id: 'all', label: 'Todos', emoji: '✨', sectionTitle: 'Catálogo Completo' },
  { id: 'skin', label: 'Skins', emoji: '🎨', sectionTitle: 'Skins & Padrões 3D' },
  { id: 'head', label: 'Cabeças', emoji: '🐍', sectionTitle: 'Cabeças & Personagens' },
  { id: 'hat', label: 'Acessórios', emoji: '👑', sectionTitle: 'Chapéus & Acessórios' },
  { id: 'trail', label: 'Rastros', emoji: '🌠', sectionTitle: 'Rastros Turbo' },
]

export const SNAKE_RARITY_FILTER_OPTIONS: Array<{
  id: 'all' | SnakeRarity
  label: string
  dotClass: string
}> = [
  { id: 'all', label: 'Todas', dotClass: 'bg-white/60' },
  { id: 'common', label: 'Comum', dotClass: 'bg-slate-400' },
  { id: 'rare', label: 'Raro', dotClass: 'bg-cyan-400' },
  { id: 'epic', label: 'Épico', dotClass: 'bg-fuchsia-400' },
  { id: 'legendary', label: 'Lendário', dotClass: 'bg-amber-400' },
]

const PATTERN_LABELS: Record<SnakeSkinPattern, string> = {
  smooth: 'Pérola Lisa',
  chevron: 'Ondas Neon',
  scales: 'Escamas 3D',
  stars: 'Estelar',
  stripe: 'Listras',
  circuit: 'Circuito Cyber',
  prism: 'Prisma Dinâmico',
  flame: 'Chamas Vivas',
  aurora_wave: 'Aurora Viva',
  cyber_pulse: 'Pulso Cyber',
  matrix_rain: 'Matrix Digital',
  plasma_core: 'Núcleo Plasma',
  diamond_holo: 'Diamante Holo',
  lava_crack: 'Magma Vivo',
}

const SKIN_DESCRIPTIONS: Record<string, string> = {
  aurora_cyber: 'Gradiente ciano, índigo e magenta com ondas neon holográficas.',
  pearl_lunar: 'Acabamento branco perolado com reflexo lunar iridescente.',
  emerald_prism: 'Escamas esmeraldas lapidadas com brilho verde-turquesa.',
  coral_reef: 'Escamas tropicais coral e turquesa com reflexo dourado.',
  mint_cyber: 'Listras verde-menta elétrico sobre corpo azul-marinho.',
  cobalt_lightning: 'Circuitos elétricos cobalto com descargas douradas.',
  capy_gold: 'Listras douradas caramelo inspiradas na mascote Capivara.',
  toxic_viper: 'Escamas venenosas verde-ácido com reflexos fluorescentes.',
  arctic_frost: 'Cristalização glacial azul-gelo com ondas árticas puras.',
  ocean_biolum: 'Ondas bioluminescentes ciano pulsando no azul abissal.',
  sakura_drift: 'Pétalas e estrelas brancas brilhando sobre rosa cerejeira.',
  synthwave_80: 'Grade retrô-futurista rosa neon, roxo e ciano vibrante.',
  ruby_dragon: 'Escamas carmesim blindadas com brilho de ouro derretido.',
  cyber_samurai: 'Armadura escura com anéis de pulso cibernético ciano.',
  solar_phoenix: 'Chamas solares em movimento com núcleo incandescente.',
  galaxy_nebula: 'Poeira cósmica violeta e azul pontilhada por estrelas brilhantes.',
  matrix_code: 'Chuva contínua de bits verde-esmeralda sobre núcleo escuro.',
  volcanic_magma: 'Basalto negro rachado com veios de lava incandescente pulsante.',
  obsidian_void: 'Armadura sombria de obsidiana com circuitos arcanos violeta.',
  diamond_crystal: 'Facetas de diamante azul-celeste girando com reflexo prismático.',
  rainbow_prism: 'Espectro arco-íris animado que pulsa em cada segmento.',
  cosmic_supernova: 'Núcleos de plasma estelar com elétrons dourados em órbita.',
  imperial_crown: 'Ouro maciço imperial reservado aos campeões da arena.',
  quantum_celestial: 'Fluxo quântico contínuo de aurora branca, índigo e ciano.',
}

const HAT_DESCRIPTIONS: Record<string, string> = {
  none: 'Visual limpo e aerodinâmico destacando sua cabeça favorita.',
  capy_ears: 'Orelhinhas fofas da Capivara para entrar no estilo mascote!',
  star_glasses: 'Óculos em formato de estrela dourada com contorno luminoso.',
  visor: 'Óculos visor holográfico translúcido de piloto cibernético.',
  party_crown: 'Chapéu festivo neon com pompom ciano flutuando no topo.',
  ninja: 'Bandana vermelha clássica com fitas esvoaçantes animadas.',
  headphones: 'Headset gamer com anéis luminosos em ciclo RGB dinâmico.',
  astronaut: 'Capacete espacial pressurizado com reflexo vítreo orbital.',
  wizard_hat: 'Chapéu arcano roxo-dourado com estrela mágica na ponta.',
  horns: 'Chifres rubis luminosos com silhueta imponente na arena.',
  samurai_kabuto: 'Elmo samurai tradicional com crista dourada Kuwagata.',
  halo: 'Auréola dourada flutuante com brilho celestial constante.',
  orbit_satellites: 'Anel espacial e três mini-satélites girando sem parar.',
  crown: 'Coroa real reluzente para impor respeito antes mesmo do jogo.',
  mecha_wings: 'Asas cibernéticas duplas que batem mais rápido no Turbo!',
  cosmic_crown: 'Coroa prismática flutuante com gema de energia celestial.',
}

const TRAIL_DESCRIPTIONS: Record<string, string> = {
  neon_sparks: 'Faíscas elétricas ciano que cintilam atrás da cauda no Turbo.',
  ice_shards: 'Cristais facetados de gelo flutuando pelo caminho.',
  heart_pulse: 'Corações neon rosa e rubi pulsando atrás da sua serpente.',
  star_dust: 'Estrelas cintilantes douradas e violetas em rastro galáctico.',
  sakura_petals: 'Pétalas suaves de cerejeira dançando atrás da cauda.',
  emerald_matrix: 'Fragmentos digitais Matrix verde-esmeralda em alta velocidade.',
  solar_flames: 'Labaredas solares incandescentes em alta velocidade.',
  cyber_glitches: 'Glitches holográficos ciano, roxo e magenta de dobra espacial.',
  lightning_arcs: 'Raios brancos e azuis crepitando a cada arrancada.',
  gold_coins: 'Chuva de moedas douradas reluzentes durante o Turbo.',
  rainbow_prism: 'Rastro multicolorido contínuo com estrelas e prismas.',
  void_vortex: 'Anéis cósmicos violeta e ciano girando em vórtice.',
}

export function getPatternLabel(pattern: SnakeSkinPattern): string {
  return PATTERN_LABELS[pattern] || pattern
}

export function normalizeSnakeRarity(r?: string): SnakeRarity {
  if (r === 'rare' || r === 'epic' || r === 'legendary') return r
  return 'common'
}

export function buildSnakeCatalog(shopPriceAdjustPct = 0): SnakeCatalogItem[] {
  const resolvePrice = (rawPrice: unknown, isFreeFlag?: boolean) => {
    const base = Math.max(0, Number(rawPrice || 0))
    const free = Boolean(isFreeFlag || base <= 0)
    return {
      isFree: free,
      basePriceCoins: free ? 0 : base,
      priceCoins: free ? 0 : applyShopPriceMultiplier(base, shopPriceAdjustPct),
    }
  }

  const skins: SnakeCatalogItem[] = SNAKE_SKINS.map(s => {
    const pricing = resolvePrice(s.priceCoins, s.isFree)
    return {
      key: `skin:${s.id}`,
      id: s.id,
      category: 'skin',
      name: s.name,
      description: SKIN_DESCRIPTIONS[s.id] || `Padrão ${getPatternLabel(s.pattern)} para o corpo da sua cobra.`,
      rarity: normalizeSnakeRarity(s.rarity),
      ...pricing,
      colors: [s.c1, s.c2, s.c3],
      skinDef: s,
    }
  })

  const heads: SnakeCatalogItem[] = SNAKE_HEADS.map(h => {
    const pricing = resolvePrice(h.priceCoins, h.isFree)
    return {
      key: `head:${h.id}`,
      id: h.id,
      category: 'head',
      name: h.name,
      description: h.desc,
      rarity: normalizeSnakeRarity(h.rarity),
      ...pricing,
      emoji: h.emoji,
      headDef: h,
    }
  })

  const hats: SnakeCatalogItem[] = SNAKE_HATS.map(h => {
    const pricing = resolvePrice(h.priceCoins, h.isFree)
    return {
      key: `hat:${h.id}`,
      id: h.id,
      category: 'hat',
      name: h.name,
      description: HAT_DESCRIPTIONS[h.id] || 'Acessório exclusivo exibido na cabeça da sua cobra.',
      rarity: normalizeSnakeRarity(h.rarity),
      ...pricing,
      emoji: h.emoji,
      hatDef: h,
    }
  })

  const trails: SnakeCatalogItem[] = SNAKE_TRAILS.map(t => {
    const pricing = resolvePrice(t.priceCoins, t.isFree)
    return {
      key: `trail:${t.id}`,
      id: t.id,
      category: 'trail',
      name: t.name,
      description: TRAIL_DESCRIPTIONS[t.id] || 'Efeito especial de partículas durante o Turbo na arena.',
      rarity: normalizeSnakeRarity(t.rarity),
      ...pricing,
      emoji: t.emoji,
      colors: t.colors,
      trailDef: t,
    }
  })

  return [...skins, ...heads, ...hats, ...trails]
}

export function getHighestSnakeRarity(
  items: Array<Pick<SnakeCatalogItem, 'rarity'> | undefined | null>
): SnakeRarity {
  let best: SnakeRarity = 'common'
  for (const item of items) {
    if (!item) continue
    const r = normalizeSnakeRarity(item.rarity)
    if (SNAKE_RARITY_META[r].rank > SNAKE_RARITY_META[best].rank) {
      best = r
    }
  }
  return best
}

export interface SnakeComboPlan {
  hasChanges: boolean
  changedCategories: SnakeCosmeticCategory[]
  selectedItems: SnakeCatalogItem[]
  paidItems: SnakeCatalogItem[]
  totalCost: number
  payloadItems: Array<{ category: SnakeCosmeticCategory; itemId: string }>
}

export function buildSnakeComboPlan(params: {
  catalog: SnakeCatalogItem[]
  unlockedSet: Set<string>
  equipped: SnakeCosmeticsSelection
  draft: SnakeCosmeticsSelection
}): SnakeComboPlan {
  const { catalog, unlockedSet, equipped, draft } = params
  const byKey = new Map(catalog.map(it => [it.key, it]))

  const changedCategories: SnakeCosmeticCategory[] = []
  if (draft.skinId !== equipped.skinId) changedCategories.push('skin')
  if (draft.headId !== equipped.headId) changedCategories.push('head')
  if (draft.hatId !== equipped.hatId) changedCategories.push('hat')
  if (draft.trailId !== equipped.trailId) changedCategories.push('trail')

  const selectedItems: SnakeCatalogItem[] = []
  const payloadItems: Array<{ category: SnakeCosmeticCategory; itemId: string }> = []

  const pairs: Array<[SnakeCosmeticCategory, string]> = [
    ['skin', draft.skinId],
    ['head', draft.headId],
    ['hat', draft.hatId],
    ['trail', draft.trailId],
  ]

  for (const [cat, id] of pairs) {
    const item = byKey.get(`${cat}:${id}`)
    if (item) selectedItems.push(item)
    if (changedCategories.includes(cat)) {
      payloadItems.push({ category: cat, itemId: id })
    }
  }

  const paidItems = selectedItems.filter(
    item =>
      changedCategories.includes(item.category) &&
      !item.isFree &&
      item.priceCoins > 0 &&
      !unlockedSet.has(item.id)
  )

  const totalCost = paidItems.reduce((sum, it) => sum + it.priceCoins, 0)

  return {
    hasChanges: changedCategories.length > 0,
    changedCategories,
    selectedItems,
    paidItems,
    totalCost,
    payloadItems,
  }
}

export function pickRandomOwnedSnakeLook(params: {
  catalog: SnakeCatalogItem[]
  unlockedSet: Set<string>
  currentDraft: SnakeCosmeticsSelection
}): SnakeCosmeticsSelection {
  const { catalog, unlockedSet, currentDraft } = params
  const isOwned = (item: SnakeCatalogItem) => item.isFree || unlockedSet.has(item.id)

  const pickOne = <T extends string>(cat: SnakeCosmeticCategory, currentId: T, fallback: T): T => {
    const pool = catalog.filter(it => it.category === cat && isOwned(it))
    if (pool.length === 0) return fallback
    if (pool.length === 1) return pool[0].id as T
    const filtered = pool.filter(it => it.id !== currentId)
    const source = filtered.length > 0 ? filtered : pool
    return source[Math.floor(Math.random() * source.length)].id as T
  }

  return {
    skinId: pickOne('skin', currentDraft.skinId, DEFAULT_SNAKE_COSMETICS.skinId),
    headId: pickOne('head', currentDraft.headId, DEFAULT_SNAKE_COSMETICS.headId),
    hatId: pickOne('hat', currentDraft.hatId, DEFAULT_SNAKE_COSMETICS.hatId),
    trailId: pickOne('trail', currentDraft.trailId, DEFAULT_SNAKE_COSMETICS.trailId),
  }
}

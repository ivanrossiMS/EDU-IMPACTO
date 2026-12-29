import type { PassivePowerId } from './passivePowers'
import { DEFAULT_EQUIPPED_STICKERS } from './playConfig'

export type AvatarItemType = 'avatar' | 'background' | 'border' | 'sticker'
export type AvatarRarity = 'common' | 'rare' | 'epic' | 'legendary'
export type StageVibeId = 'cosmic' | 'neon' | 'golden' | 'emerald'

export interface AvatarCatalogItem {
  id: string
  name: string
  description: string
  type: AvatarItemType
  rarity: AvatarRarity
  asset_url: string
  price_coins: number
  base_price_coins?: number
  is_free: boolean
  is_featured: boolean
  is_active?: boolean
  sort_order: number
}

export interface AvatarProfile {
  player_id: string
  display_name: string
  turma?: string
  serie?: string
  level: number
  xp: number
  coins: number
  streak?: number
  duel_wins: number
  snake_wins?: number
  total_wins?: number
  selected_avatar_url: string
  selected_background_url?: string | null
  selected_border_url?: string | null
  equipped_sticker_urls?: string[]
  equipped_passive_powers?: PassivePowerId[]
}

export interface AvatarStageDraft {
  avatarUrl: string
  backgroundUrl: string | null
  borderUrl: string | null
  stickerUrls: string[]
}

export const RARITY_META: Record<
  AvatarRarity,
  {
    id: AvatarRarity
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
    spotlightBg: 'radial-gradient(circle at 50% 45%, rgba(148,163,184,0.22) 0%, rgba(15,23,42,0.85) 72%)',
    auraHex: '#94a3b8',
    secondaryHex: '#64748b',
  },
  rare: {
    id: 'rare',
    label: 'Raro',
    symbol: '◆',
    rank: 1,
    pillClass: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200',
    cardBorderClass: 'border-cyan-400/28 hover:border-cyan-300/65 hover:shadow-[0_14px_34px_-12px_rgba(34,211,238,0.35)]',
    spotlightBg: 'radial-gradient(circle at 50% 45%, rgba(34,211,238,0.28) 0%, rgba(12,24,48,0.9) 72%)',
    auraHex: '#22d3ee',
    secondaryHex: '#3b82f6',
  },
  epic: {
    id: 'epic',
    label: 'Épico',
    symbol: '★',
    rank: 2,
    pillClass: 'bg-fuchsia-500/22 border-fuchsia-400/55 text-fuchsia-200',
    cardBorderClass: 'border-fuchsia-400/32 hover:border-fuchsia-300/70 hover:shadow-[0_14px_36px_-12px_rgba(217,70,239,0.4)]',
    spotlightBg: 'radial-gradient(circle at 50% 45%, rgba(192,132,252,0.32) 0%, rgba(28,16,52,0.92) 72%)',
    auraHex: '#e879f9',
    secondaryHex: '#8b5cf6',
  },
  legendary: {
    id: 'legendary',
    label: 'Lendário',
    symbol: '👑',
    rank: 3,
    pillClass: 'bg-amber-500/25 border-amber-300/65 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.25)]',
    cardBorderClass: 'border-amber-400/45 hover:border-amber-300/85 hover:shadow-[0_18px_42px_-12px_rgba(251,191,36,0.45)]',
    spotlightBg: 'radial-gradient(circle at 50% 45%, rgba(251,191,36,0.34) 0%, rgba(42,24,10,0.9) 72%)',
    auraHex: '#fbbf24',
    secondaryHex: '#f97316',
  },
}

export const CATEGORY_TABS: Array<{
  id: 'all' | AvatarItemType | 'passive'
  label: string
  emoji: string
  sectionTitle: string
}> = [
  { id: 'all', label: 'Todos', emoji: '✨', sectionTitle: 'Catálogo Completo' },
  { id: 'avatar', label: 'Capivara', emoji: '🐾', sectionTitle: 'Capivaras 3D' },
  { id: 'passive', label: 'Poderes', emoji: '⚡', sectionTitle: 'Poderes Passivos Lendários' },
  { id: 'background', label: 'Fundos', emoji: '🌌', sectionTitle: 'Fundos de Arena' },
  { id: 'border', label: 'Bordas', emoji: '🖼️', sectionTitle: 'Molduras & Bordas' },
  { id: 'sticker', label: 'Adesivos', emoji: '🌟', sectionTitle: 'Adesivos & Stickers' },
]

export const STAGE_VIBES: Array<{
  id: StageVibeId
  label: string
  dotClass: string
  backdropStyle: string
}> = [
  {
    id: 'cosmic',
    label: 'Cósmico',
    dotClass: 'bg-violet-400',
    backdropStyle:
      'radial-gradient(circle at 50% 35%, rgba(139,92,246,0.32) 0%, rgba(30,27,75,0.45) 45%, rgba(6,9,24,0.95) 85%)',
  },
  {
    id: 'neon',
    label: 'Neon',
    dotClass: 'bg-cyan-400',
    backdropStyle:
      'radial-gradient(circle at 50% 35%, rgba(34,211,238,0.28) 0%, rgba(15,23,42,0.55) 48%, rgba(6,9,24,0.95) 85%)',
  },
  {
    id: 'golden',
    label: 'Campeão',
    dotClass: 'bg-amber-400',
    backdropStyle:
      'radial-gradient(circle at 50% 35%, rgba(251,191,36,0.28) 0%, rgba(69,26,3,0.45) 48%, rgba(6,9,24,0.95) 85%)',
  },
  {
    id: 'emerald',
    label: 'Arena',
    dotClass: 'bg-emerald-400',
    backdropStyle:
      'radial-gradient(circle at 50% 35%, rgba(16,185,129,0.28) 0%, rgba(6,78,59,0.42) 48%, rgba(6,9,24,0.95) 85%)',
  },
]

export function bustLocalAsset(url?: string | null): string {
  if (!url) return ''
  return url.startsWith('/play/avatars/') && url.endsWith('.png') && !url.includes('?') ? `${url}?v=2` : url
}

export function normalizeRarity(r?: string): AvatarRarity {
  if (r === 'rare' || r === 'epic' || r === 'legendary') return r
  return 'common'
}

export function getHighestRarity(items: Array<AvatarCatalogItem | undefined | null>): AvatarRarity {
  let best: AvatarRarity = 'common'
  for (const item of items) {
    if (!item) continue
    const r = normalizeRarity(item.rarity)
    if (RARITY_META[r].rank > RARITY_META[best].rank) {
      best = r
    }
  }
  return best
}

export function createDraftFromProfile(
  profile: AvatarProfile,
  maxStickers = DEFAULT_EQUIPPED_STICKERS
): AvatarStageDraft {
  const safeMax = Math.max(0, Math.round(maxStickers))
  return {
    avatarUrl: profile.selected_avatar_url || '/play/avatars/default-impacto.png',
    backgroundUrl: profile.selected_background_url || null,
    borderUrl: profile.selected_border_url || null,
    stickerUrls:
      safeMax > 0 && Array.isArray(profile.equipped_sticker_urls)
        ? [...profile.equipped_sticker_urls].slice(-safeMax)
        : [],
  }
}

export interface ComboPlan {
  hasChanges: boolean
  selectedItems: AvatarCatalogItem[]
  paidItems: AvatarCatalogItem[]
  totalCost: number
  itemIds: string[]
  clearBackground: boolean
  clearBorder: boolean
  clearStickers: boolean
}

export function buildComboPlan(params: {
  catalog: AvatarCatalogItem[]
  ownedIds: string[]
  profile: AvatarProfile
  draft: AvatarStageDraft
  maxStickers?: number
}): ComboPlan {
  const { catalog, ownedIds, profile, draft, maxStickers = DEFAULT_EQUIPPED_STICKERS } = params
  const safeMax = Math.max(0, Math.round(maxStickers))
  const ownedSet = new Set(ownedIds)
  const byUrl = new Map<string, AvatarCatalogItem>()
  for (const item of catalog) {
    byUrl.set(item.asset_url, item)
  }

  const equippedStickers =
    safeMax > 0 && Array.isArray(profile.equipped_sticker_urls)
      ? profile.equipped_sticker_urls.slice(-safeMax)
      : []

  const avatarChanged = draft.avatarUrl !== (profile.selected_avatar_url || '/play/avatars/default-impacto.png')
  const bgChanged = (draft.backgroundUrl || null) !== (profile.selected_background_url || null)
  const borderChanged = (draft.borderUrl || null) !== (profile.selected_border_url || null)
  const stickersChanged =
    draft.stickerUrls.length !== equippedStickers.length ||
    draft.stickerUrls.some((u, i) => u !== equippedStickers[i])

  const hasChanges = avatarChanged || bgChanged || borderChanged || stickersChanged

  const selectedItems: AvatarCatalogItem[] = []
  const avItem = byUrl.get(draft.avatarUrl)
  if (avItem) selectedItems.push(avItem)

  const bgItem = draft.backgroundUrl ? byUrl.get(draft.backgroundUrl) : undefined
  if (bgItem) selectedItems.push(bgItem)

  const borderItem = draft.borderUrl ? byUrl.get(draft.borderUrl) : undefined
  if (borderItem) selectedItems.push(borderItem)

  for (const sUrl of draft.stickerUrls) {
    const stItem = byUrl.get(sUrl)
    if (stItem) selectedItems.push(stItem)
  }

  const paidItems = selectedItems.filter(
    it => !it.is_free && !ownedSet.has(it.id) && Number(it.price_coins || 0) > 0
  )
  const totalCost = paidItems.reduce((sum, it) => sum + Number(it.price_coins || 0), 0)

  return {
    hasChanges,
    selectedItems,
    paidItems,
    totalCost,
    itemIds: selectedItems.map(i => i.id),
    clearBackground: !draft.backgroundUrl,
    clearBorder: !draft.borderUrl,
    clearStickers: draft.stickerUrls.length === 0,
  }
}

export function pickRandomOwnedLook(params: {
  catalog: AvatarCatalogItem[]
  ownedIds: string[]
  currentDraft: AvatarStageDraft
  maxStickers?: number
}): AvatarStageDraft {
  const { catalog, ownedIds, currentDraft, maxStickers = DEFAULT_EQUIPPED_STICKERS } = params
  const safeMax = Math.max(0, Math.round(maxStickers))
  const ownedSet = new Set(ownedIds)
  const ownedItems = catalog.filter(it => it.is_free || ownedSet.has(it.id))

  const avatars = ownedItems.filter(it => it.type === 'avatar')
  const backgrounds = ownedItems.filter(it => it.type === 'background')
  const borders = ownedItems.filter(it => it.type === 'border')
  const stickers = ownedItems.filter(it => it.type === 'sticker')

  const pickDifferent = (list: AvatarCatalogItem[], currentUrl: string | null) => {
    if (list.length === 0) return null
    if (list.length === 1) return list[0].asset_url
    const pool = list.filter(i => i.asset_url !== currentUrl)
    const chosen = pool[Math.floor(Math.random() * pool.length)] || list[0]
    return chosen.asset_url
  }

  const stickerCount = safeMax <= 0 ? 0 : Math.min(safeMax, Math.min(3, stickers.length))
  const shuffledStickers = [...stickers].sort(() => Math.random() - 0.5).slice(0, stickerCount)

  return {
    avatarUrl: pickDifferent(avatars, currentDraft.avatarUrl) || currentDraft.avatarUrl,
    backgroundUrl:
      backgrounds.length > 0
        ? pickDifferent(backgrounds, currentDraft.backgroundUrl)
        : currentDraft.backgroundUrl,
    borderUrl: borders.length > 0 ? pickDifferent(borders, currentDraft.borderUrl) : currentDraft.borderUrl,
    stickerUrls: shuffledStickers.map(s => s.asset_url),
  }
}

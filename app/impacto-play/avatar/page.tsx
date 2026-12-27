'use client'

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowUp,
  Eye,
  Filter,
  Loader2,
  Target,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { GUARDIAN_MODE_CHANGE_EVENT, usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { notifyPlayHudRefresh } from '@/lib/impacto-play/hudEvents'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { ShopItemCard } from '@/components/impacto-play/avatar-studio/ShopItemCard'
import { StudioHeroStage } from '@/components/impacto-play/avatar-studio/StudioHeroStage'
import {
  AnimatedWalletPill,
  PurchaseConfirmDialog,
  ShowcaseDialog,
  UnlockCelebrationOverlay,
} from '@/components/impacto-play/avatar-studio/StudioDialogs'
import {
  RewardAchievementCinematic,
  type CelebratedAchievement,
  type RewardCelebrationPayload,
} from '@/components/impacto-play/RewardAchievementCinematic'
import {
  CATEGORY_TABS,
  RARITY_META,
  buildComboPlan,
  createDraftFromProfile,
  normalizeRarity,
  pickRandomOwnedLook,
  type AvatarCatalogItem,
  type AvatarItemType,
  type AvatarProfile,
  type AvatarRarity,
  type AvatarStageDraft,
} from '@/lib/impacto-play/avatarStudioMeta'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

type StoreSortKey = 'rarity_asc' | 'rarity_desc' | 'price_asc' | 'price_desc' | 'sort_order'

const RARITY_FILTER_OPTIONS: Array<{ id: 'all' | AvatarRarity; label: string; dotClass: string }> = [
  { id: 'all', label: 'Todas', dotClass: 'bg-white/60' },
  { id: 'common', label: 'Comum', dotClass: 'bg-slate-400' },
  { id: 'rare', label: 'Raro', dotClass: 'bg-cyan-400' },
  { id: 'epic', label: 'Épico', dotClass: 'bg-fuchsia-400' },
  { id: 'legendary', label: 'Lendário', dotClass: 'bg-amber-400' },
]

function AvatarStoreInner() {
  const searchParams = useSearchParams()
  const reducedMotion = useReducedMotion()
  const { alunoId: ctxAlunoId, withPlayContext } = usePlayContextParams()
  const alunoId = searchParams?.get('alunoId') || ctxAlunoId || ''

  const [profile, setProfile] = useState<AvatarProfile | null>(null)
  const [catalog, setCatalog] = useState<AvatarCatalogItem[]>([])
  const [ownedIds, setOwnedIds] = useState<string[]>([])
  const [isReadOnly, setIsReadOnly] = useState(false)
  const [isMirrorSession, setIsMirrorSession] = useState(false)
  const [shopEnabled, setShopEnabled] = useState(true)
  const [shopPriceAdjustPct, setShopPriceAdjustPct] = useState(0)

  const [category, setCategory] = useState<'all' | AvatarItemType>('all')
  const [rarityFilter, setRarityFilter] = useState<'all' | AvatarRarity>('all')
  const [sortBy, setSortBy] = useState<StoreSortKey>('rarity_asc')

  const [draft, setDraft] = useState<AvatarStageDraft>({
    avatarUrl: '/play/avatars/default-impacto.png',
    backgroundUrl: null,
    borderUrl: null,
    stickerUrls: [],
  })

  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [busyCombo, setBusyCombo] = useState(false)
  const [confirmItems, setConfirmItems] = useState<AvatarCatalogItem[]>([])
  const [confirmComboMode, setConfirmComboMode] = useState(false)
  const [showcaseOpen, setShowcaseOpen] = useState(false)
  const [celebrationState, setCelebrationState] = useState<{
    items: AvatarCatalogItem[]
    newAchievements: number
    achievementDetails?: CelebratedAchievement[]
  }>({ items: [], newAchievements: 0, achievementDetails: [] })
  const [achievementCelebration, setAchievementCelebration] = useState<RewardCelebrationPayload | null>(null)

  const stageTopRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  const load = useCallback(
    async (syncDraft = true) => {
      try {
        const url = withPlayContext('/api/impacto-play/avatar', alunoId)
        const res = await apiFetch(url, { cache: 'no-store' })
        if (!res.ok) throw new Error('Falha ao carregar loja de avatares')
        const json = await res.json()
        setProfile(json.profile)
        setCatalog(json.catalog || [])
        setOwnedIds(json.ownedItemIds || [])
        setIsReadOnly(Boolean(json.isReadOnly))
        setIsMirrorSession(Boolean(json.isMirrorSession))
        setShopEnabled(json.shopEnabled !== false)
        setShopPriceAdjustPct(Number(json.shopPriceAdjustPct || 0))
        if (syncDraft && json.profile) {
          setDraft(createDraftFromProfile(json.profile))
        }
      } catch (err: any) {
        toast.error(err?.message || 'Erro ao carregar estúdio de capivaras.')
      } finally {
        setLoading(false)
      }
    },
    [alunoId, withPlayContext]
  )

  useEffect(() => {
    setLoading(true)
    void load(true)
    if (typeof window === 'undefined') return
    const onGuardianModeChange = () => {
      void load(true)
    }
    window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, onGuardianModeChange)
    return () => window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, onGuardianModeChange)
  }, [load])

  const ownedSet = useMemo(() => {
    const s = new Set<string>(ownedIds)
    for (const item of catalog) {
      if (item.is_free) s.add(item.id)
    }
    return s
  }, [catalog, ownedIds])

  const countByType = useMemo(
    () => ({
      all: catalog.length,
      avatar: catalog.filter(c => c.type === 'avatar').length,
      background: catalog.filter(c => c.type === 'background').length,
      border: catalog.filter(c => c.type === 'border').length,
      sticker: catalog.filter(c => c.type === 'sticker').length,
    }),
    [catalog]
  )

  const ownedByType = useMemo(
    () => ({
      all: catalog.filter(c => ownedSet.has(c.id)).length,
      avatar: catalog.filter(c => c.type === 'avatar' && ownedSet.has(c.id)).length,
      background: catalog.filter(c => c.type === 'background' && ownedSet.has(c.id)).length,
      border: catalog.filter(c => c.type === 'border' && ownedSet.has(c.id)).length,
      sticker: catalog.filter(c => c.type === 'sticker' && ownedSet.has(c.id)).length,
    }),
    [catalog, ownedSet]
  )

  const collectionPct = catalog.length > 0 ? Math.round((ownedByType.all / catalog.length) * 100) : 0

  const filteredCatalog = useMemo(() => {
    const list = catalog.filter(item => {
      if (category !== 'all' && item.type !== category) return false
      if (rarityFilter !== 'all' && normalizeRarity(item.rarity) !== rarityFilter) return false
      return true
    })

    return [...list].sort((a, b) => {
      if (sortBy === 'rarity_asc' || sortBy === 'rarity_desc') {
        const diff = RARITY_META[normalizeRarity(a.rarity)].rank - RARITY_META[normalizeRarity(b.rarity)].rank
        if (diff !== 0) return sortBy === 'rarity_asc' ? diff : -diff
      } else if (sortBy === 'price_asc') {
        const diff = Number(a.price_coins || 0) - Number(b.price_coins || 0)
        if (diff !== 0) return diff
      } else if (sortBy === 'price_desc') {
        const diff = Number(b.price_coins || 0) - Number(a.price_coins || 0)
        if (diff !== 0) return diff
      }
      const orderDiff = Number(a.sort_order || 0) - Number(b.sort_order || 0)
      return orderDiff !== 0 ? orderDiff : a.name.localeCompare(b.name, 'pt-BR')
    })
  }, [catalog, category, rarityFilter, sortBy])

  const comboPlan = useMemo(() => {
    if (!profile) {
      return {
        hasChanges: false,
        selectedItems: [],
        paidItems: [],
        totalCost: 0,
        itemIds: [],
        clearBackground: false,
        clearBorder: false,
        clearStickers: false,
      }
    }
    return buildComboPlan({ catalog, ownedIds, profile, draft })
  }, [catalog, ownedIds, profile, draft])

  const selectCategoryTab = (nextTab: 'all' | AvatarItemType) => {
    playSfx.click()
    setCategory(nextTab)
    tabRefs.current[nextTab]?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = CATEGORY_TABS.findIndex(t => t.id === category)
    if (idx < 0) return
    let nextIdx = idx
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % CATEGORY_TABS.length
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + CATEGORY_TABS.length) % CATEGORY_TABS.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = CATEGORY_TABS.length - 1
    else return

    e.preventDefault()
    const nextTab = CATEGORY_TABS[nextIdx]
    selectCategoryTab(nextTab.id)
    tabRefs.current[nextTab.id]?.focus()
  }

  const handlePreviewItem = (item: AvatarCatalogItem) => {
    playSfx.click()
    setDraft(prev => {
      if (item.type === 'avatar') return { ...prev, avatarUrl: item.asset_url }
      if (item.type === 'background') {
        return {
          ...prev,
          backgroundUrl: prev.backgroundUrl === item.asset_url ? prev.backgroundUrl : item.asset_url,
        }
      }
      if (item.type === 'border') {
        return {
          ...prev,
          borderUrl: prev.borderUrl === item.asset_url ? prev.borderUrl : item.asset_url,
        }
      }
      const exists = prev.stickerUrls.includes(item.asset_url)
      return {
        ...prev,
        stickerUrls: exists
          ? prev.stickerUrls.filter(u => u !== item.asset_url)
          : [...prev.stickerUrls.slice(-2), item.asset_url],
      }
    })
  }

  const handleEquipSingle = async (item: AvatarCatalogItem) => {
    if (isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível alterar o avatar pela conta do aluno.')
      return
    }
    setBusyId(item.id)
    try {
      const res = await apiFetch('/api/impacto-play/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'equip', itemId: item.id }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao equipar item.')
      playSfx.power()
      toast.success(
        item.type === 'sticker'
          ? 'Sticker atualizado na sua Capivara!'
          : `${item.name} equipado na sua Capivara!`
      )
      if (json.profile) {
        setProfile(json.profile)
        setDraft(createDraftFromProfile(json.profile))
      } else {
        await load(true)
      }
      notifyPlayHudRefresh()
      const achDetails: CelebratedAchievement[] = Array.isArray(json.newlyUnlockedAchievementDetails)
        ? json.newlyUnlockedAchievementDetails
        : []
      if (achDetails.length > 0) {
        setAchievementCelebration({ achievements: achDetails })
      } else {
        const achCount = Array.isArray(json.newlyUnlockedAchievements) ? json.newlyUnlockedAchievements.length : 0
        if (achCount > 0) {
          toast.success(`🏆 +${achCount} conquista desbloqueada!`)
        }
      }
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao equipar.')
    } finally {
      setBusyId(null)
    }
  }

  const handleUnequipSingle = async (item: AvatarCatalogItem) => {
    if (item.type === 'avatar') return
    if (isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível alterar o avatar pela conta do aluno.')
      return
    }
    setBusyId(item.id)
    try {
      const res = await apiFetch('/api/impacto-play/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'unequip',
          layerType: item.type,
          itemId: item.id,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao remover item.')
      playSfx.click()
      toast.success(`${item.name} removido do visual.`)
      if (json.profile) {
        setProfile(json.profile)
        setDraft(createDraftFromProfile(json.profile))
      } else {
        await load(true)
      }
      notifyPlayHudRefresh()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao remover.')
    } finally {
      setBusyId(null)
    }
  }

  const handleRequestBuySingle = (item: AvatarCatalogItem) => {
    handlePreviewItem(item)
    if (isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): você pode pré-visualizar itens, mas compras estão bloqueadas.')
      return
    }
    setConfirmComboMode(false)
    setConfirmItems([item])
  }

  const handleConfirmPurchase = async (autoEquip: boolean) => {
    if (confirmItems.length === 0) return
    if (isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): compras estão bloqueadas.')
      return
    }
    if (confirmComboMode) {
      setBusyCombo(true)
      try {
        const res = await apiFetch('/api/impacto-play/avatar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'apply_combo',
            itemIds: comboPlan.itemIds,
            autoBuy: true,
            clearBackground: comboPlan.clearBackground,
            clearBorder: comboPlan.clearBorder,
            clearStickers: comboPlan.clearStickers,
          }),
        })
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao desbloquear visual.')
        playSfx.victory()
        const unlocked = [...confirmItems]
        const achDetails: CelebratedAchievement[] = Array.isArray(json.newlyUnlockedAchievementDetails)
          ? json.newlyUnlockedAchievementDetails
          : []
        const achCount = achDetails.length || (Array.isArray(json.newlyUnlockedAchievements) ? json.newlyUnlockedAchievements.length : 0)
        setConfirmItems([])
        setConfirmComboMode(false)
        await load(true)
        notifyPlayHudRefresh()
        setCelebrationState({ items: unlocked, newAchievements: achCount, achievementDetails: achDetails })
      } catch (err: any) {
        toast.error(err?.message || 'Erro ao comprar combinação.')
      } finally {
        setBusyCombo(false)
      }
      return
    }

    const item = confirmItems[0]
    setBusyId(item.id)
    try {
      const res = await apiFetch('/api/impacto-play/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'buy', itemId: item.id, autoEquip }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao desbloquear item.')
      playSfx.victory()
      const achDetails: CelebratedAchievement[] = Array.isArray(json.newlyUnlockedAchievementDetails)
        ? json.newlyUnlockedAchievementDetails
        : []
      const achCount = achDetails.length || (Array.isArray(json.newlyUnlockedAchievements) ? json.newlyUnlockedAchievements.length : 0)
      setConfirmItems([])
      await load(autoEquip)
      notifyPlayHudRefresh()
      setCelebrationState({ items: [item], newAchievements: achCount, achievementDetails: achDetails })
    } catch (err: any) {
      toast.error(err?.message || 'Erro na compra.')
    } finally {
      setBusyId(null)
    }
  }

  const handleApplyOrUnlockCombo = async () => {
    if (!profile || !comboPlan.hasChanges) return
    if (isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): a pré-visualização funciona, mas salvar alterações está bloqueado.')
      return
    }
    if (comboPlan.paidItems.length > 0) {
      setConfirmComboMode(true)
      setConfirmItems(comboPlan.paidItems)
      return
    }

    setBusyCombo(true)
    try {
      const res = await apiFetch('/api/impacto-play/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'apply_combo',
          itemIds: comboPlan.itemIds,
          autoBuy: false,
          clearBackground: comboPlan.clearBackground,
          clearBorder: comboPlan.clearBorder,
          clearStickers: comboPlan.clearStickers,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao aplicar combinação.')
      playSfx.power()
      toast.success('Visual completo aplicado na sua Capivara! ✨')
      if (json.profile) {
        setProfile(json.profile)
        setDraft(createDraftFromProfile(json.profile))
      } else {
        await load(true)
      }
      notifyPlayHudRefresh()
      const achDetails: CelebratedAchievement[] = Array.isArray(json.newlyUnlockedAchievementDetails)
        ? json.newlyUnlockedAchievementDetails
        : []
      if (achDetails.length > 0) {
        setAchievementCelebration({ achievements: achDetails })
      } else {
        const achCount = Array.isArray(json.newlyUnlockedAchievements) ? json.newlyUnlockedAchievements.length : 0
        if (achCount > 0) {
          toast.success(`🏆 +${achCount} conquista desbloqueada!`)
        }
      }
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar visual.')
    } finally {
      setBusyCombo(false)
    }
  }

  const handleRandomize = () => {
    playSfx.power()
    setDraft(prev => pickRandomOwnedLook({ catalog, ownedIds, currentDraft: prev }))
  }

  const handleResetDraft = () => {
    if (!profile) return
    playSfx.click()
    setDraft(createDraftFromProfile(profile))
  }

  const handleClearLayer = (layer: 'background' | 'border') => {
    playSfx.click()
    setDraft(prev => ({
      ...prev,
      backgroundUrl: layer === 'background' ? null : prev.backgroundUrl,
      borderUrl: layer === 'border' ? null : prev.borderUrl,
    }))
  }

  const handleRemoveSticker = (stickerUrl: string) => {
    playSfx.click()
    setDraft(prev => ({
      ...prev,
      stickerUrls: prev.stickerUrls.filter(u => u !== stickerUrl),
    }))
  }

  const clearFilters = () => {
    playSfx.click()
    setRarityFilter('all')
  }

  const isItemEquipped = (item: AvatarCatalogItem) => {
    if (!profile) return false
    return (
      profile.selected_avatar_url === item.asset_url ||
      profile.selected_background_url === item.asset_url ||
      profile.selected_border_url === item.asset_url ||
      (Array.isArray(profile.equipped_sticker_urls) && profile.equipped_sticker_urls.includes(item.asset_url))
    )
  }

  const isItemPreviewed = (item: AvatarCatalogItem) => {
    if (item.type === 'avatar') return draft.avatarUrl === item.asset_url
    if (item.type === 'background') return draft.backgroundUrl === item.asset_url
    if (item.type === 'border') return draft.borderUrl === item.asset_url
    return draft.stickerUrls.includes(item.asset_url)
  }

  const showGroupedSections = category === 'all' && rarityFilter === 'all'

  const hasActiveFilters = rarityFilter !== 'all'

  if (loading || !profile) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="animate-spin text-amber-400" size={40} />
        <p className="text-sm font-bold text-slate-300">Preparando Estúdio 3D de Capivaras...</p>
      </div>
    )
  }

  const missionsHref = withPlayContext('/impacto-play/missoes', alunoId)

  return (
    <div className="space-y-5 pb-8">
      {/* TOP COMMAND HEADER */}
      <header className="play-card rounded-3xl p-4 sm:p-5 relative overflow-hidden border border-white/15">
        <div
          aria-hidden="true"
          className="absolute -top-24 -right-20 w-64 h-64 rounded-full bg-amber-500/10 blur-3xl pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-24 -left-20 w-64 h-64 rounded-full bg-violet-500/12 blur-3xl pointer-events-none"
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 min-w-0">
            {(isReadOnly || shopPriceAdjustPct !== 0 || !shopEnabled) && (
              <div className="flex flex-wrap items-center gap-2">
                {isReadOnly && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[11px] font-black">
                    <Users size={12} /> Modo Família (Visualização)
                  </span>
                )}
                {shopPriceAdjustPct !== 0 && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-black ${
                      shopPriceAdjustPct < 0
                        ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                        : 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                    }`}
                  >
                    {shopPriceAdjustPct < 0
                      ? `🏷️ Promoção na Loja: ${shopPriceAdjustPct}%`
                      : `🪙 Preços Ajustados: +${shopPriceAdjustPct}%`}
                  </span>
                )}
                {!shopEnabled && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[11px] font-black">
                    Compras pausadas pela escola
                  </span>
                )}
              </div>
            )}

            <h1 className="text-2xl sm:text-3xl font-black text-white play-display leading-tight">
              Estúdio &amp; Loja de <span className="play-text-gradient">Capivaras</span>
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="text-xs sm:text-sm text-slate-300 leading-snug">
                Combine Capivara, fundo, borda e até 3 stickers no palco ao vivo.
              </p>
              <div className="flex items-center gap-2">
                <div className="h-2 w-28 bg-slate-950/90 border border-white/12 rounded-full overflow-hidden">
                  <motion.div
                    initial={reducedMotion ? false : { width: 0 }}
                    animate={{ width: `${Math.max(4, collectionPct)}%` }}
                    transition={{ duration: 0.65, ease: 'easeOut' }}
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-violet-400 to-amber-400"
                  />
                </div>
                <span className="text-[11px] font-black text-slate-200 tabular-nums whitespace-nowrap">
                  {ownedByType.all}/{catalog.length} ({collectionPct}%)
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
            <AnimatedWalletPill coins={profile.coins || 0} />
            {!isReadOnly && (
              <Link
                href={missionsHref}
                onClick={() => playSfx.click()}
                className="px-4 py-3 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 text-xs font-black inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Target size={16} className="text-emerald-300" />
                <span>Missões &amp; Moedas</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* MAIN SPLIT WORKBENCH: LEFT 3D STAGE + RIGHT CURATED CATALOG */}
      <div ref={stageTopRef} className="grid grid-cols-1 xl:grid-cols-[380px_minmax(0,1fr)] gap-6 items-start">
        <StudioHeroStage
          profile={profile}
          catalog={catalog}
          draft={draft}
          comboPlan={comboPlan}
          isReadOnly={isReadOnly}
          busyCombo={busyCombo}
          alunoId={alunoId}
          onRandomize={handleRandomize}
          onResetDraft={handleResetDraft}
          onOpenShowcase={() => {
            playSfx.power()
            setShowcaseOpen(true)
          }}
          onSelectCategoryTab={tab => selectCategoryTab(tab)}
          onClearLayer={handleClearLayer}
          onRemoveSticker={handleRemoveSticker}
          onApplyOrUnlockCombo={handleApplyOrUnlockCombo}
        />

        {/* RIGHT CATALOG COLUMN */}
        <section aria-label="Catálogo do Estúdio de Capivaras" className="min-w-0 space-y-4">
          {/* Category Tabs (WAI-ARIA Tablist, Single Row) */}
          <div
            role="tablist"
            aria-label="Categorias do estúdio de avatares"
            onKeyDown={handleTabKeyDown}
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
          >
            {CATEGORY_TABS.map(tab => {
              const isSelected = category === tab.id
              return (
                <button
                  key={tab.id}
                  ref={el => {
                    tabRefs.current[tab.id] = el
                  }}
                  id={`avatar-tab-${tab.id}`}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => selectCategoryTab(tab.id)}
                  className={cn(
                    'px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap border inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2',
                    isSelected
                      ? 'bg-violet-600 text-white border-violet-400/80 shadow-md shadow-violet-950/50'
                      : 'bg-slate-950/65 text-slate-200 border-white/10 hover:text-white hover:bg-slate-800/80 hover:border-white/20'
                  )}
                >
                  <span aria-hidden="true">{tab.emoji}</span>
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      'px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums',
                      isSelected ? 'bg-white/20 text-white' : 'bg-white/8 text-slate-300'
                    )}
                  >
                    {ownedByType[tab.id]}/{countByType[tab.id]}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Rarity-Only Filter Card */}
          <div className="play-card rounded-2xl px-3.5 py-2.5 border border-white/12 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 inline-flex items-center gap-1 mr-1">
                <Filter size={11} /> Raridade:
              </span>
              {RARITY_FILTER_OPTIONS.map(r => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    setRarityFilter(r.id)
                  }}
                  aria-pressed={rarityFilter === r.id}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-[11px] font-extrabold border inline-flex items-center gap-1.5 cursor-pointer transition-all',
                    rarityFilter === r.id
                      ? 'bg-white/15 border-white/45 text-white shadow-sm'
                      : 'bg-slate-950/65 border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                  )}
                >
                  <span className={cn('w-2 h-2 rounded-full', r.dotClass)} aria-hidden="true" />
                  <span>{r.label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5 ml-auto">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-xs font-bold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                >
                  Limpar filtro ×
                </button>
              )}

              <div>
                <label htmlFor="store-sort-by" className="sr-only">
                  Ordenar itens da loja
                </label>
                <select
                  id="store-sort-by"
                  value={sortBy}
                  onChange={e => {
                    playSfx.click()
                    setSortBy(e.target.value as StoreSortKey)
                  }}
                  className="rounded-xl bg-slate-950/80 border border-white/15 text-slate-200 px-2.5 py-1.5 text-[11px] font-bold cursor-pointer focus:outline-none focus:border-violet-400"
                >
                  <option value="rarity_asc">Raridade: Comum → Lendário</option>
                  <option value="rarity_desc">Raridade: Lendário → Comum</option>
                  <option value="price_asc">Menor preço</option>
                  <option value="price_desc">Maior preço</option>
                  <option value="sort_order">Ordem do catálogo</option>
                </select>
              </div>
            </div>
          </div>

          {/* CATALOG CONTENT */}
          <div role="tabpanel" aria-labelledby={`avatar-tab-${category}`} className="space-y-6">
            {filteredCatalog.length === 0 ? (
              <div className="play-card rounded-3xl p-10 text-center space-y-3 border border-white/12">
                <div className="text-3xl" aria-hidden="true">
                  🔍
                </div>
                <h2 className="text-lg font-black text-white play-display">Nenhum item encontrado</h2>
                <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
                  Tente buscar por outro nome ou limpar os filtros de raridade e coleção.
                </p>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black cursor-pointer"
                >
                  Mostrar Todos os Itens
                </button>
              </div>
            ) : showGroupedSections ? (
              CATEGORY_TABS.filter(t => t.id !== 'all').map(sec => {
                const sectionItems = filteredCatalog.filter(it => it.type === sec.id)
                if (sectionItems.length === 0) return null
                return (
                  <section key={sec.id} className="space-y-3.5">
                    <div className="flex items-center justify-between gap-3 px-1">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xl" aria-hidden="true">
                          {sec.emoji}
                        </span>
                        <h2 className="text-lg sm:text-xl font-black text-white play-display">
                          {sec.sectionTitle}
                        </h2>
                        <span className="px-2.5 py-0.5 rounded-full bg-white/8 border border-white/12 text-[11px] font-black text-slate-200 tabular-nums">
                          {ownedByType[sec.id]}/{sectionItems.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => selectCategoryTab(sec.id)}
                        className="text-xs font-black text-violet-300 hover:text-violet-200 cursor-pointer"
                      >
                        Focar nesta aba →
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                      {sectionItems.map((item, idx) => (
                        <ShopItemCard
                          key={item.id}
                          item={item}
                          index={idx}
                          isOwned={ownedSet.has(item.id)}
                          isEquipped={isItemEquipped(item)}
                          isPreviewed={isItemPreviewed(item)}
                          isReadOnly={isReadOnly}
                          canAfford={(profile.coins || 0) >= Number(item.price_coins || 0)}
                          busy={busyId === item.id}
                          onPreview={handlePreviewItem}
                          onEquip={handleEquipSingle}
                          onUnequip={handleUnequipSingle}
                          onRequestBuy={handleRequestBuySingle}
                        />
                      ))}
                    </div>
                  </section>
                )
              })
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                {filteredCatalog.map((item, idx) => (
                  <ShopItemCard
                    key={item.id}
                    item={item}
                    index={idx}
                    isOwned={ownedSet.has(item.id)}
                    isEquipped={isItemEquipped(item)}
                    isPreviewed={isItemPreviewed(item)}
                    isReadOnly={isReadOnly}
                    canAfford={(profile.coins || 0) >= Number(item.price_coins || 0)}
                    busy={busyId === item.id}
                    onPreview={handlePreviewItem}
                    onEquip={handleEquipSingle}
                    onUnequip={handleUnequipSingle}
                    onRequestBuy={handleRequestBuySingle}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* MOBILE / TABLET FLOATING PREVIEW DOCK WHEN STAGE IS SCROLLED ABOVE */}
      {!isReadOnly && comboPlan.hasChanges && (
        <div
          className="xl:hidden fixed inset-x-3 z-50 pointer-events-none flex justify-center"
          style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 78px)' }}
        >
          <div className="pointer-events-auto max-w-md w-full rounded-2xl bg-slate-950/95 border border-violet-400/55 shadow-[0_14px_40px_rgba(0,0,0,0.8)] backdrop-blur-xl px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <AvatarComposer
                avatarUrl={draft.avatarUrl}
                backgroundUrl={draft.backgroundUrl}
                borderUrl={draft.borderUrl}
                stickerUrls={draft.stickerUrls}
                size="xs"
                animate={false}
              />
              <div className="min-w-0">
                <div className="text-[11px] font-black text-violet-200 flex items-center gap-1">
                  <Eye size={11} /> Prévia no Palco
                </div>
                <div className="text-xs font-bold text-white truncate">
                  {comboPlan.paidItems.length > 0
                    ? `${comboPlan.paidItems.length} item(ns) • ${comboPlan.totalCost} 🪙`
                    : 'Pronto para equipar'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => stageTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                aria-label="Subir até o palco 3D"
                className="p-2 rounded-xl bg-white/10 text-slate-200 cursor-pointer"
              >
                <ArrowUp size={15} />
              </button>
              <button
                type="button"
                disabled={busyCombo}
                onClick={handleApplyOrUnlockCombo}
                className={cn(
                  'px-3 py-2 rounded-xl text-xs font-black cursor-pointer',
                  comboPlan.paidItems.length > 0
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950'
                    : 'bg-gradient-to-r from-violet-600 to-pink-600 text-white'
                )}
              >
                {comboPlan.paidItems.length > 0 ? `Desbloquear ${comboPlan.totalCost} 🪙` : 'Aplicar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NATIVE DIALOGS & UNLOCK CELEBRATION */}
      <PurchaseConfirmDialog
        open={confirmItems.length > 0}
        items={confirmItems}
        previewDraft={draft}
        currentCoins={profile.coins || 0}
        busy={Boolean(busyId) || busyCombo}
        onConfirm={handleConfirmPurchase}
        onClose={() => {
          setConfirmItems([])
          setConfirmComboMode(false)
        }}
      />

      <ShowcaseDialog
        open={showcaseOpen}
        profile={profile}
        draft={draft}
        catalog={catalog}
        ownedCount={ownedByType.all}
        onClose={() => setShowcaseOpen(false)}
      />

      <UnlockCelebrationOverlay
        items={celebrationState.items}
        newAchievementCount={celebrationState.newAchievements}
        onDismiss={() => {
          const pending = celebrationState.achievementDetails || []
          setCelebrationState({ items: [], newAchievements: 0, achievementDetails: [] })
          if (pending.length > 0) {
            setAchievementCelebration({ achievements: pending })
          }
        }}
      />

      <RewardAchievementCinematic
        payload={achievementCelebration}
        onDismiss={() => setAchievementCelebration(null)}
      />
    </div>
  )
}

export default function AvatarStorePage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <Loader2 className="animate-spin text-amber-400" size={36} />
        </div>
      }
    >
      <AvatarStoreInner />
    </Suspense>
  )
}

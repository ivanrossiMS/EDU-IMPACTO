'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowUp, Eye, Filter, Target, Users } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { notifyPlayHudRefresh } from '@/lib/impacto-play/hudEvents'
import { AnimatedWalletPill } from '@/components/impacto-play/avatar-studio/StudioDialogs'
import { SnakeCosmeticCard } from '@/components/impacto-play/snake/SnakeCosmeticCard'
import { SnakeLiveStageCanvas } from '@/components/impacto-play/snake/SnakeCosmeticArtwork'
import { SnakeStudioStage } from '@/components/impacto-play/snake/SnakeStudioStage'
import {
  SnakePurchaseConfirmDialog,
  SnakeShowcaseDialog,
  SnakeUnlockCelebrationCinematic,
  type SnakeUnlockCelebrationPayload,
} from '@/components/impacto-play/snake/SnakeShopDialogs'
import {
  SNAKE_COSMETIC_TABS,
  SNAKE_RARITY_FILTER_OPTIONS,
  SNAKE_RARITY_META,
  buildSnakeCatalog,
  buildSnakeComboPlan,
  pickRandomOwnedSnakeLook,
  type SnakeCatalogItem,
  type SnakeRarity,
} from '@/lib/impacto-play/snake/cosmeticsMeta'
import type { SnakeCosmeticCategory, SnakeCosmeticsSelection } from '@/lib/impacto-play/snake/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface SnakeGarageSectionProps {
  cosmetics: SnakeCosmeticsSelection
  unlockedSet: Set<string>
  requestedCategory?: SnakeCosmeticCategory | null
  coins: number
  displayName: string
  level: number
  duelWins: number
  snakeWins: number
  bestMass: number
  avatarUrl?: string
  isReadOnly: boolean
  shopEnabled?: boolean
  shopPriceAdjustPct?: number
  onCosmeticsUpdated: (next: {
    cosmetics: SnakeCosmeticsSelection
    unlockedCosmetics: string[]
    coins: number
  }) => void
  onGoToMissions: () => void
}

export const SnakeGarageSection: React.FC<SnakeGarageSectionProps> = ({
  cosmetics,
  unlockedSet,
  requestedCategory,
  coins,
  displayName,
  level,
  duelWins,
  snakeWins,
  bestMass,
  avatarUrl,
  isReadOnly,
  shopEnabled = true,
  shopPriceAdjustPct = 0,
  onCosmeticsUpdated,
  onGoToMissions,
}) => {
  const reducedMotion = useReducedMotion()
  const catalog = useMemo(() => buildSnakeCatalog(shopPriceAdjustPct), [shopPriceAdjustPct])

  const [category, setCategory] = useState<'all' | SnakeCosmeticCategory>(requestedCategory || 'all')
  const [rarityFilter, setRarityFilter] = useState<'all' | SnakeRarity>('all')
  const [draft, setDraft] = useState<SnakeCosmeticsSelection>(cosmetics)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [busyCombo, setBusyCombo] = useState(false)
  const [confirmItems, setConfirmItems] = useState<SnakeCatalogItem[]>([])
  const [confirmComboMode, setConfirmComboMode] = useState(false)
  const [showcaseOpen, setShowcaseOpen] = useState(false)
  const [celebrationPayload, setCelebrationPayload] =
    useState<SnakeUnlockCelebrationPayload | null>(null)

  const stageTopRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  // Sync draft when external equipped cosmetics change and no unsaved local diff exists
  const prevCosmeticsRef = useRef(cosmetics)
  useEffect(() => {
    const prev = prevCosmeticsRef.current
    const changedExternally =
      prev.skinId !== cosmetics.skinId ||
      prev.headId !== cosmetics.headId ||
      prev.hatId !== cosmetics.hatId ||
      prev.trailId !== cosmetics.trailId
    if (changedExternally) {
      setDraft(cosmetics)
      prevCosmeticsRef.current = cosmetics
    }
  }, [cosmetics])

  useEffect(() => {
    if (requestedCategory) {
      setCategory(requestedCategory)
    }
  }, [requestedCategory])

  const effectiveUnlockedSet = useMemo(() => {
    const s = new Set<string>(unlockedSet)
    for (const item of catalog) {
      if (item.isFree) s.add(item.id)
    }
    return s
  }, [catalog, unlockedSet])

  const countByCategory = useMemo(
    () => ({
      all: catalog.length,
      skin: catalog.filter(c => c.category === 'skin').length,
      head: catalog.filter(c => c.category === 'head').length,
      hat: catalog.filter(c => c.category === 'hat').length,
      trail: catalog.filter(c => c.category === 'trail').length,
    }),
    [catalog]
  )

  const ownedByCategory = useMemo(
    () => ({
      all: catalog.filter(c => effectiveUnlockedSet.has(c.id)).length,
      skin: catalog.filter(c => c.category === 'skin' && effectiveUnlockedSet.has(c.id)).length,
      head: catalog.filter(c => c.category === 'head' && effectiveUnlockedSet.has(c.id)).length,
      hat: catalog.filter(c => c.category === 'hat' && effectiveUnlockedSet.has(c.id)).length,
      trail: catalog.filter(c => c.category === 'trail' && effectiveUnlockedSet.has(c.id)).length,
    }),
    [catalog, effectiveUnlockedSet]
  )

  const collectionPct =
    countByCategory.all > 0 ? Math.round((ownedByCategory.all / countByCategory.all) * 100) : 0

  const filteredCatalog = useMemo(() => {
    const list = catalog.filter(item => {
      if (category !== 'all' && item.category !== category) return false
      if (rarityFilter !== 'all' && item.rarity !== rarityFilter) return false
      return true
    })
    return [...list].sort((a, b) => {
      const diff = SNAKE_RARITY_META[a.rarity].rank - SNAKE_RARITY_META[b.rarity].rank
      if (diff !== 0) return diff
      return a.priceCoins - b.priceCoins
    })
  }, [catalog, category, rarityFilter])

  const comboPlan = useMemo(
    () =>
      buildSnakeComboPlan({
        catalog,
        unlockedSet: effectiveUnlockedSet,
        equipped: cosmetics,
        draft,
      }),
    [catalog, effectiveUnlockedSet, cosmetics, draft]
  )

  const selectCategoryTab = (nextTab: 'all' | SnakeCosmeticCategory) => {
    playSfx.click()
    setCategory(nextTab)
    tabRefs.current[nextTab]?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'smooth',
    })
  }

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = SNAKE_COSMETIC_TABS.findIndex(t => t.id === category)
    if (idx < 0) return
    let nextIdx = idx
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % SNAKE_COSMETIC_TABS.length
    else if (e.key === 'ArrowLeft')
      nextIdx = (idx - 1 + SNAKE_COSMETIC_TABS.length) % SNAKE_COSMETIC_TABS.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = SNAKE_COSMETIC_TABS.length - 1
    else return

    e.preventDefault()
    const nextTab = SNAKE_COSMETIC_TABS[nextIdx]
    selectCategoryTab(nextTab.id)
    tabRefs.current[nextTab.id]?.focus()
  }

  const isItemEquipped = (item: SnakeCatalogItem) => {
    if (item.category === 'skin') return cosmetics.skinId === item.id
    if (item.category === 'head') return cosmetics.headId === item.id
    if (item.category === 'hat') return cosmetics.hatId === item.id
    return cosmetics.trailId === item.id
  }

  const isItemPreviewed = (item: SnakeCatalogItem) => {
    if (item.category === 'skin') return draft.skinId === item.id
    if (item.category === 'head') return draft.headId === item.id
    if (item.category === 'hat') return draft.hatId === item.id
    return draft.trailId === item.id
  }

  const previewCosmeticsForItems = useMemo(() => {
    const next = { ...draft }
    for (const it of confirmItems) {
      if (it.category === 'skin') next.skinId = it.id
      if (it.category === 'head') next.headId = it.id as any
      if (it.category === 'hat') next.hatId = it.id as any
      if (it.category === 'trail') next.trailId = it.id as any
    }
    return next
  }, [draft, confirmItems])

  const handlePreviewItem = useCallback((item: SnakeCatalogItem) => {
    playSfx.click()
    setDraft(prev => {
      if (item.category === 'skin') return { ...prev, skinId: item.id }
      if (item.category === 'head') return { ...prev, headId: item.id as any }
      if (item.category === 'hat') return { ...prev, hatId: item.id as any }
      return { ...prev, trailId: item.id as any }
    })
  }, [])

  const effectiveUnlockedRef = useRef(effectiveUnlockedSet)
  effectiveUnlockedRef.current = effectiveUnlockedSet
  const cosmeticsRef = useRef(cosmetics)
  cosmeticsRef.current = cosmetics
  const coinsRef = useRef(coins)
  coinsRef.current = coins

  const handleEquipSingle = useCallback(async (item: SnakeCatalogItem) => {
    if (isReadOnly) {
      toast.info('Modo somente leitura: alterações estão bloqueadas.')
      return
    }
    setBusyKey(item.key)
    try {
      const res = await apiFetch('/api/impacto-play/snake/customize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: item.category, itemId: item.id }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(json?.error || 'Não foi possível equipar este item.')
        return
      }
      playSfx.power()
      const nextCosmetics = json.cosmetics || cosmeticsRef.current
      const nextUnlocked = Array.isArray(json.unlockedCosmetics)
        ? json.unlockedCosmetics.map(String)
        : Array.from(effectiveUnlockedRef.current)
      const nextCoins = Number(json.coins ?? coinsRef.current)
      setDraft(nextCosmetics)
      prevCosmeticsRef.current = nextCosmetics
      onCosmeticsUpdated({
        cosmetics: nextCosmetics,
        unlockedCosmetics: nextUnlocked,
        coins: nextCoins,
      })
      notifyPlayHudRefresh()
      toast.success(`${item.name} equipado na sua cobra!`)
    } catch {
      toast.error('Erro de conexão ao equipar item.')
    } finally {
      setBusyKey(null)
    }
  }, [isReadOnly, onCosmeticsUpdated])

  const handleUnequipHat = useCallback(async () => {
    const noneHat = catalog.find(c => c.category === 'hat' && c.id === 'none')
    if (noneHat) await handleEquipSingle(noneHat)
  }, [catalog, handleEquipSingle])

  const handleRequestBuySingle = useCallback((item: SnakeCatalogItem) => {
    handlePreviewItem(item)
    if (isReadOnly) {
      toast.info('Modo somente leitura: você pode pré-visualizar itens, mas compras estão bloqueadas.')
      return
    }
    if (!shopEnabled) {
      toast.info('A loja da Garagem Snake está temporariamente pausada pela escola.')
      return
    }
    setConfirmComboMode(false)
    setConfirmItems([item])
  }, [handlePreviewItem, isReadOnly, shopEnabled])

  const handleConfirmPurchase = async (autoEquip: boolean) => {
    if (confirmItems.length === 0) return
    if (isReadOnly) {
      toast.info('Modo somente leitura: compras estão bloqueadas.')
      return
    }

    if (confirmComboMode) {
      setBusyCombo(true)
      try {
        const res = await apiFetch('/api/impacto-play/snake/customize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'apply_combo',
            items: comboPlan.payloadItems,
            autoBuy: true,
          }),
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) {
          toast.error(json?.error || 'Erro ao desbloquear visual completo.')
          return
        }
        const unlocked = [...confirmItems]
        const nextCosmetics = json.cosmetics || draft
        const nextUnlocked = Array.isArray(json.unlockedCosmetics)
          ? json.unlockedCosmetics.map(String)
          : Array.from(effectiveUnlockedSet)
        const nextCoins = Number(json.coins ?? coins)
        setConfirmItems([])
        setConfirmComboMode(false)
        setDraft(nextCosmetics)
        prevCosmeticsRef.current = nextCosmetics
        onCosmeticsUpdated({
          cosmetics: nextCosmetics,
          unlockedCosmetics: nextUnlocked,
          coins: nextCoins,
        })
        notifyPlayHudRefresh()
        setCelebrationPayload({
          items: unlocked,
          previewCosmetics: nextCosmetics,
          autoEquipped: true,
        })
      } catch {
        toast.error('Erro de conexão ao comprar combinação.')
      } finally {
        setBusyCombo(false)
      }
      return
    }

    const item = confirmItems[0]
    setBusyKey(item.key)
    try {
      const res = await apiFetch('/api/impacto-play/snake/customize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: item.category,
          itemId: item.id,
          autoEquip,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(json?.error || 'Erro ao desbloquear item.')
        return
      }
      const nextCosmetics = json.cosmetics || cosmetics
      const nextUnlocked = Array.isArray(json.unlockedCosmetics)
        ? json.unlockedCosmetics.map(String)
        : Array.from(effectiveUnlockedSet)
      const nextCoins = Number(json.coins ?? coins)
      const showcasePreview = previewCosmeticsForItems
      setConfirmItems([])
      if (autoEquip) {
        setDraft(nextCosmetics)
      }
      prevCosmeticsRef.current = nextCosmetics
      onCosmeticsUpdated({
        cosmetics: nextCosmetics,
        unlockedCosmetics: nextUnlocked,
        coins: nextCoins,
      })
      notifyPlayHudRefresh()
      setCelebrationPayload({
        items: [item],
        previewCosmetics: autoEquip ? nextCosmetics : showcasePreview,
        autoEquipped: autoEquip,
      })
    } catch {
      toast.error('Erro de conexão na compra.')
    } finally {
      setBusyKey(null)
    }
  }

  const handleApplyOrUnlockCombo = async () => {
    if (!comboPlan.hasChanges) return
    if (isReadOnly) {
      toast.info('Modo somente leitura: a pré-visualização funciona, mas salvar alterações está bloqueado.')
      return
    }
    if (comboPlan.paidItems.length > 0) {
      if (!shopEnabled) {
        toast.info('A loja da Garagem Snake está temporariamente pausada pela escola.')
        return
      }
      playSfx.click()
      setConfirmComboMode(true)
      setConfirmItems(comboPlan.paidItems)
      return
    }

    setBusyCombo(true)
    try {
      const res = await apiFetch('/api/impacto-play/snake/customize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'apply_combo',
          items: comboPlan.payloadItems,
          autoBuy: false,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(json?.error || 'Erro ao aplicar combinação.')
        return
      }
      playSfx.power()
      const nextCosmetics = json.cosmetics || draft
      const nextUnlocked = Array.isArray(json.unlockedCosmetics)
        ? json.unlockedCosmetics.map(String)
        : Array.from(effectiveUnlockedSet)
      const nextCoins = Number(json.coins ?? coins)
      setDraft(nextCosmetics)
      prevCosmeticsRef.current = nextCosmetics
      onCosmeticsUpdated({
        cosmetics: nextCosmetics,
        unlockedCosmetics: nextUnlocked,
        coins: nextCoins,
      })
      notifyPlayHudRefresh()
      toast.success('Visual completo aplicado na sua cobra! ✨')
    } catch {
      toast.error('Erro de conexão ao salvar visual.')
    } finally {
      setBusyCombo(false)
    }
  }

  const handleRandomize = () => {
    playSfx.power()
    setDraft(prev =>
      pickRandomOwnedSnakeLook({
        catalog,
        unlockedSet: effectiveUnlockedSet,
        currentDraft: prev,
      })
    )
  }

  const handleResetDraft = () => {
    playSfx.click()
    setDraft(cosmetics)
  }

  const handleClearHat = () => {
    playSfx.click()
    setDraft(prev => ({ ...prev, hatId: 'none' }))
  }

  const showGroupedSections = category === 'all' && rarityFilter === 'all'

  return (
    <div className="space-y-5 pb-6">
      {/* TOP GARAGE COMMAND HEADER (Matching Capybara Store) */}
      <header className="play-card rounded-3xl p-4 sm:p-5 relative overflow-hidden border border-white/15">
        <div
          aria-hidden="true"
          className="absolute -top-24 -right-20 w-72 h-72 rounded-full pointer-events-none"
          style={{ background: 'radial-gradient(circle, rgba(6,182,212,0.16) 0%, transparent 70%)' }}
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-24 -left-20 w-72 h-72 rounded-full pointer-events-none"
          style={{ background: 'radial-gradient(circle, rgba(139,92,246,0.16) 0%, transparent 70%)' }}
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 min-w-0">
            {(isReadOnly || shopPriceAdjustPct !== 0 || !shopEnabled) && (
              <div className="flex flex-wrap items-center gap-2">
                {isReadOnly && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[11px] font-black">
                    <Users size={12} /> Modo Visualização (Compras Pausadas)
                  </span>
                )}
                {shopPriceAdjustPct !== 0 && (
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-black',
                      shopPriceAdjustPct < 0
                        ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                        : 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                    )}
                  >
                    {shopPriceAdjustPct < 0
                      ? `🏷️ Promoção na Garagem: ${shopPriceAdjustPct}%`
                      : `🪙 Preços Ajustados: +${shopPriceAdjustPct}%`}
                  </span>
                )}
                {!shopEnabled && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[11px] font-black">
                    Loja Snake pausada pela escola
                  </span>
                )}
              </div>
            )}

            <h2 className="text-2xl sm:text-3xl font-black text-white play-display leading-tight">
              Garagem &amp; Loja <span className="play-text-gradient">Snake</span>
            </h2>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="text-xs sm:text-sm text-slate-300 leading-snug">
                Combine Skin 3D, Cabeça, Acessório e Rastro Turbo ao vivo no palco.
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
                  {ownedByCategory.all}/{countByCategory.all} ({collectionPct}%)
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
            <AnimatedWalletPill coins={coins} />
            {!isReadOnly && (
              <button
                type="button"
                onClick={() => {
                  playSfx.click()
                  onGoToMissions()
                }}
                className="px-4 py-3 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 text-xs font-black inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Target size={16} className="text-emerald-300" />
                <span>Missões &amp; Moedas</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* MAIN SPLIT WORKBENCH: LEFT LIVE SNAKE STAGE + RIGHT CURATED CATALOG */}
      <div ref={stageTopRef} className="grid grid-cols-1 xl:grid-cols-[350px_minmax(0,1fr)] gap-5 items-start">
        <SnakeStudioStage
          catalog={catalog}
          draft={draft}
          comboPlan={comboPlan}
          avatarUrl={avatarUrl}
          coins={coins}
          duelWins={duelWins}
          snakeWins={snakeWins}
          bestMass={bestMass}
          isReadOnly={isReadOnly}
          busyCombo={busyCombo}
          pausedExternal={confirmItems.length > 0 || showcaseOpen || Boolean(celebrationPayload)}
          onRandomize={handleRandomize}
          onResetDraft={handleResetDraft}
          onOpenShowcase={() => {
            playSfx.power()
            setShowcaseOpen(true)
          }}
          onSelectCategoryTab={tab => selectCategoryTab(tab)}
          onClearHat={handleClearHat}
          onApplyOrUnlockCombo={() => void handleApplyOrUnlockCombo()}
          onGoToMissions={onGoToMissions}
        />

        {/* RIGHT CATALOG COLUMN */}
        <section aria-label="Catálogo da Garagem Snake" className="min-w-0 space-y-4">
          {/* Category Tabs (WAI-ARIA Tablist, Single Row) */}
          <div
            role="tablist"
            aria-label="Categorias da garagem Snake"
            onKeyDown={handleTabKeyDown}
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar play-scroll-fade pb-1"
          >
            {SNAKE_COSMETIC_TABS.map(tab => {
              const isSelected = category === tab.id
              return (
                <button
                  key={tab.id}
                  ref={el => {
                    tabRefs.current[tab.id] = el
                  }}
                  id={`snake-garage-tab-${tab.id}`}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => selectCategoryTab(tab.id)}
                  className={cn(
                    'px-2 sm:px-2.5 py-1.5 rounded-xl text-[11px] font-black whitespace-nowrap border inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-[-2px]',
                    isSelected
                      ? 'bg-cyan-600 text-white border-cyan-400/80 shadow-md shadow-cyan-950/50'
                      : 'bg-slate-950/65 text-slate-200 border-white/10 hover:text-white hover:bg-slate-800/80 hover:border-white/20'
                  )}
                >
                  <span aria-hidden="true">{tab.emoji}</span>
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      'px-1 py-0.5 rounded-full text-[9.5px] font-black tabular-nums leading-none',
                      isSelected ? 'bg-white/20 text-white' : 'bg-white/8 text-slate-300'
                    )}
                  >
                    {ownedByCategory[tab.id]}/{countByCategory[tab.id]}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Rarity Filter Bar (Single Row) */}
          <div
            role="group"
            aria-label="Filtrar por raridade"
            className="play-card rounded-2xl px-2.5 sm:px-3.5 py-2 border border-white/12 flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar play-scroll-fade"
          >
            <span
              className="text-[11px] font-black uppercase tracking-wider text-slate-400 inline-flex items-center gap-1 shrink-0 pr-0.5"
              title="Filtrar por raridade"
            >
              <Filter size={12} aria-hidden="true" />
              <span className="hidden sm:inline">Raridade:</span>
            </span>
            {SNAKE_RARITY_FILTER_OPTIONS.map(r => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  playSfx.click()
                  setRarityFilter(r.id)
                }}
                aria-pressed={rarityFilter === r.id}
                className={cn(
                  'px-2 sm:px-2.5 py-1 rounded-full text-[11px] font-extrabold border inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-[-2px]',
                  rarityFilter === r.id
                    ? 'bg-white/16 border-white/45 text-white shadow-sm'
                    : 'bg-slate-950/65 border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                )}
              >
                <span className={cn('w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0', r.dotClass)} aria-hidden="true" />
                <span>{r.label}</span>
              </button>
            ))}
          </div>

          {/* CATALOG CONTENT */}
          <div role="tabpanel" aria-labelledby={`snake-garage-tab-${category}`} className="space-y-6">
            {filteredCatalog.length === 0 ? (
              <div className="play-card rounded-3xl p-10 text-center space-y-3 border border-white/12">
                <div className="text-3xl" aria-hidden="true">
                  🔍
                </div>
                <h3 className="text-lg font-black text-white play-display">Nenhum item encontrado</h3>
                <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
                  Limpe o filtro de raridade para visualizar todos os itens desta categoria.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    setRarityFilter('all')
                  }}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black cursor-pointer"
                >
                  Mostrar Todos os Itens
                </button>
              </div>
            ) : showGroupedSections ? (
              SNAKE_COSMETIC_TABS.filter(t => t.id !== 'all').map(sec => {
                const sectionItems = filteredCatalog.filter(it => it.category === sec.id)
                if (sectionItems.length === 0) return null
                const secCat = sec.id as SnakeCosmeticCategory
                return (
                  <section key={sec.id} className="space-y-3.5">
                    <div className="flex items-center justify-between gap-3 px-1">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xl" aria-hidden="true">
                          {sec.emoji}
                        </span>
                        <h3 className="text-lg sm:text-xl font-black text-white play-display">
                          {sec.sectionTitle}
                        </h3>
                        <span className="px-2.5 py-0.5 rounded-full bg-white/8 border border-white/12 text-[11px] font-black text-slate-200 tabular-nums">
                          {ownedByCategory[secCat]}/{sectionItems.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => selectCategoryTab(secCat)}
                        className="text-xs font-black text-cyan-300 hover:text-cyan-200 cursor-pointer shrink-0"
                      >
                        Focar nesta aba →
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                      {sectionItems.map((item, idx) => (
                        <SnakeCosmeticCard
                          key={item.key}
                          item={item}
                          index={idx}
                          avatarUrl={avatarUrl}
                          activeSkinId={draft.skinId}
                          isOwned={effectiveUnlockedSet.has(item.id)}
                          isEquipped={isItemEquipped(item)}
                          isPreviewed={isItemPreviewed(item)}
                          isReadOnly={isReadOnly}
                          shopEnabled={shopEnabled}
                          canAfford={coins >= item.priceCoins}
                          busy={busyKey === item.key}
                          onPreview={handlePreviewItem}
                          onEquip={handleEquipSingle}
                          onUnequipHat={handleUnequipHat}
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
                  <SnakeCosmeticCard
                    key={item.key}
                    item={item}
                    index={idx}
                    avatarUrl={avatarUrl}
                    activeSkinId={draft.skinId}
                    isOwned={effectiveUnlockedSet.has(item.id)}
                    isEquipped={isItemEquipped(item)}
                    isPreviewed={isItemPreviewed(item)}
                    isReadOnly={isReadOnly}
                    shopEnabled={shopEnabled}
                    canAfford={coins >= item.priceCoins}
                    busy={busyKey === item.key}
                    onPreview={handlePreviewItem}
                    onEquip={handleEquipSingle}
                    onUnequipHat={handleUnequipHat}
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
          <div className="pointer-events-auto max-w-md w-full rounded-2xl bg-slate-950/95 border border-cyan-400/55 shadow-[0_14px_40px_rgba(0,0,0,0.8)] backdrop-blur-xl px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-12 h-9 rounded-xl border border-white/15 bg-slate-900 overflow-hidden shrink-0">
                <SnakeLiveStageCanvas
                  cosmetics={draft}
                  avatarUrl={avatarUrl}
                  mass={260}
                  paused
                  width={120}
                  height={90}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-black text-cyan-200 flex items-center gap-1">
                  <Eye size={11} /> Prévia no Palco
                </div>
                <div className="text-xs font-bold text-white truncate">
                  {comboPlan.paidItems.length > 0
                    ? `${comboPlan.paidItems.length} ${comboPlan.paidItems.length === 1 ? 'item' : 'itens'} • ${comboPlan.totalCost} 🪙`
                    : 'Pronto para equipar'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => stageTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                aria-label="Subir até o palco ao vivo"
                className="p-2 rounded-xl bg-white/10 text-slate-200 cursor-pointer"
              >
                <ArrowUp size={15} />
              </button>
              <button
                type="button"
                disabled={busyCombo}
                onClick={() => void handleApplyOrUnlockCombo()}
                className={cn(
                  'px-3 py-2 rounded-xl text-xs font-black cursor-pointer',
                  comboPlan.paidItems.length > 0
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950'
                    : 'bg-gradient-to-r from-cyan-500 to-indigo-600 text-white'
                )}
              >
                {comboPlan.paidItems.length > 0 ? `Desbloquear ${comboPlan.totalCost} 🪙` : 'Aplicar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NATIVE DIALOGS & FULLSCREEN CINEMATIC UNLOCK */}
      <SnakePurchaseConfirmDialog
        open={confirmItems.length > 0}
        items={confirmItems}
        previewCosmetics={previewCosmeticsForItems}
        avatarUrl={avatarUrl}
        currentCoins={coins}
        busy={Boolean(busyKey) || busyCombo}
        onConfirm={autoEquip => void handleConfirmPurchase(autoEquip)}
        onClose={() => {
          setConfirmItems([])
          setConfirmComboMode(false)
        }}
      />

      <SnakeShowcaseDialog
        open={showcaseOpen}
        displayName={displayName}
        level={level}
        duelWins={duelWins}
        snakeWins={snakeWins}
        avatarUrl={avatarUrl}
        draft={draft}
        catalog={catalog}
        ownedCount={ownedByCategory.all}
        onClose={() => setShowcaseOpen(false)}
      />

      <SnakeUnlockCelebrationCinematic
        payload={celebrationPayload}
        avatarUrl={avatarUrl}
        onDismiss={() => setCelebrationPayload(null)}
      />
    </div>
  )
}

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
import { notifyPlayHudRefresh, useImpactoPlayRefresh } from '@/lib/impacto-play/hudEvents'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { ShopItemCard } from '@/components/impacto-play/avatar-studio/ShopItemCard'
import {
  PassivePowerShopCard,
  type ShopPassiveItem,
} from '@/components/impacto-play/avatar-studio/PassivePowerShopCard'
import { StudioHeroStage } from '@/components/impacto-play/avatar-studio/StudioHeroStage'
import {
  PassivePowerCinematicOverlay,
  usePassivePowerVfx,
} from '@/components/impacto-play/PassivePowerCinematicOverlay'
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
import type { PassivePowerId } from '@/lib/impacto-play/passivePowers'
import {
  createDefaultPassivePowerEffects,
  normalizePassivePowerEffects,
  type PassivePowerEffectsConfig,
} from '@/lib/impacto-play/powerEffects'
import { DEFAULT_EQUIPPED_STICKERS, DEFAULT_PASSIVE_ANIMATION_MS } from '@/lib/impacto-play/playConfig'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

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
  const [passiveCatalog, setPassiveCatalog] = useState<ShopPassiveItem[]>([])
  const [ownedPassiveIds, setOwnedPassiveIds] = useState<PassivePowerId[]>([])
  const [equippedPassiveIds, setEquippedPassiveIds] = useState<PassivePowerId[]>([])
  const [passivePowersEnabled, setPassivePowersEnabled] = useState(true)
  const [maxActivePassivePowers, setMaxActivePassivePowers] = useState(2)
  const [maxEquippedStickers, setMaxEquippedStickers] = useState(DEFAULT_EQUIPPED_STICKERS)
  const [passiveAnimationDurationMs, setPassiveAnimationDurationMs] = useState(DEFAULT_PASSIVE_ANIMATION_MS)
  const [passivePowerEffects, setPassivePowerEffects] = useState<PassivePowerEffectsConfig>(() =>
    createDefaultPassivePowerEffects()
  )
  const [busyPassiveId, setBusyPassiveId] = useState<PassivePowerId | null>(null)
  const [confirmPassiveItem, setConfirmPassiveItem] = useState<ShopPassiveItem | null>(null)
  const confirmPassiveDialogRef = useRef<HTMLDialogElement>(null)
  const { activePassiveBurst, passiveBurstDurationMs, triggerPassiveVfx } = usePassivePowerVfx(passiveAnimationDurationMs)

  const [isReadOnly, setIsReadOnly] = useState(false)
  const [isMirrorSession, setIsMirrorSession] = useState(false)
  const [shopEnabled, setShopEnabled] = useState(true)
  const [shopPriceAdjustPct, setShopPriceAdjustPct] = useState(0)

  const [category, setCategory] = useState<'all' | AvatarItemType | 'passive'>('all')
  const [rarityFilter, setRarityFilter] = useState<'all' | AvatarRarity>('all')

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
        setPassiveCatalog(json.passiveCatalog || [])
        setOwnedPassiveIds(json.ownedPassiveIds || [])
        setEquippedPassiveIds(json.equippedPassiveIds || [])
        setPassivePowersEnabled(json.passivePowersEnabled !== false)
        setMaxActivePassivePowers(Number(json.maxActivePassivePowers || 2))
        const passiveAnimMs = Number(json.passiveAnimationDurationMs)
        if (Number.isFinite(passiveAnimMs) && passiveAnimMs > 0) {
          setPassiveAnimationDurationMs(passiveAnimMs)
        }
        if (json.passivePowerEffects && typeof json.passivePowerEffects === 'object') {
          setPassivePowerEffects(normalizePassivePowerEffects(json.passivePowerEffects))
        }
        const nextMaxStickers = Number(json.maxEquippedStickers ?? DEFAULT_EQUIPPED_STICKERS)
        const safeMaxStickers = Number.isFinite(nextMaxStickers)
          ? Math.max(0, Math.round(nextMaxStickers))
          : DEFAULT_EQUIPPED_STICKERS
        setMaxEquippedStickers(safeMaxStickers)
        setIsReadOnly(Boolean(json.isReadOnly))
        setIsMirrorSession(Boolean(json.isMirrorSession))
        setShopEnabled(json.shopEnabled !== false)
        setShopPriceAdjustPct(Number(json.shopPriceAdjustPct || 0))
        if (syncDraft && json.profile) {
          setDraft(createDraftFromProfile(json.profile, safeMaxStickers))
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

  useImpactoPlayRefresh(() => {
    void load(true)
  })

  const ownedSet = useMemo(() => {
    const s = new Set<string>(ownedIds)
    for (const item of catalog) {
      if (item.is_free) s.add(item.id)
    }
    return s
  }, [catalog, ownedIds])

  const ownedPassiveSet = useMemo(() => new Set<PassivePowerId>(ownedPassiveIds), [ownedPassiveIds])
  const equippedPassiveSet = useMemo(() => new Set<PassivePowerId>(equippedPassiveIds), [equippedPassiveIds])

  const visibleCategoryTabs = useMemo(
    () => CATEGORY_TABS.filter(t => t.id !== 'passive' || passivePowersEnabled),
    [passivePowersEnabled]
  )

  useEffect(() => {
    if (!passivePowersEnabled && category === 'passive') {
      setCategory('all')
    }
  }, [passivePowersEnabled, category])

  const countByType = useMemo(
    () => ({
      all: catalog.length + (passivePowersEnabled ? passiveCatalog.length : 0),
      passive: passivePowersEnabled ? passiveCatalog.length : 0,
      avatar: catalog.filter(c => c.type === 'avatar').length,
      background: catalog.filter(c => c.type === 'background').length,
      border: catalog.filter(c => c.type === 'border').length,
      sticker: catalog.filter(c => c.type === 'sticker').length,
    }),
    [catalog, passiveCatalog.length, passivePowersEnabled]
  )

  const ownedByType = useMemo(
    () => ({
      all: catalog.filter(c => ownedSet.has(c.id)).length + (passivePowersEnabled ? ownedPassiveIds.length : 0),
      passive: passivePowersEnabled ? ownedPassiveIds.length : 0,
      avatar: catalog.filter(c => c.type === 'avatar' && ownedSet.has(c.id)).length,
      background: catalog.filter(c => c.type === 'background' && ownedSet.has(c.id)).length,
      border: catalog.filter(c => c.type === 'border' && ownedSet.has(c.id)).length,
      sticker: catalog.filter(c => c.type === 'sticker' && ownedSet.has(c.id)).length,
    }),
    [catalog, ownedSet, ownedPassiveIds.length, passivePowersEnabled]
  )

  const collectionPct =
    countByType.all > 0 ? Math.round((ownedByType.all / countByType.all) * 100) : 0

  const filteredCatalog = useMemo(() => {
    if (category === 'passive') return []
    const list = catalog.filter(item => {
      if (category !== 'all' && item.type !== category) return false
      if (rarityFilter !== 'all' && normalizeRarity(item.rarity) !== rarityFilter) return false
      return true
    })

    return [...list].sort((a, b) => {
      const diff = RARITY_META[normalizeRarity(a.rarity)].rank - RARITY_META[normalizeRarity(b.rarity)].rank
      if (diff !== 0) return diff
      const orderDiff = Number(a.sort_order || 0) - Number(b.sort_order || 0)
      return orderDiff !== 0 ? orderDiff : a.name.localeCompare(b.name, 'pt-BR')
    })
  }, [catalog, category, rarityFilter])

  const filteredPassives = useMemo(() => {
    if (!passivePowersEnabled) return []
    if (category !== 'all' && category !== 'passive') return []
    if (rarityFilter !== 'all' && rarityFilter !== 'legendary') return []
    return [...passiveCatalog].sort((a, b) => a.sortOrder - b.sortOrder)
  }, [passiveCatalog, category, rarityFilter, passivePowersEnabled])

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
    return buildComboPlan({ catalog, ownedIds, profile, draft, maxStickers: maxEquippedStickers })
  }, [catalog, ownedIds, profile, draft, maxEquippedStickers])

  const selectCategoryTab = (nextTab: 'all' | AvatarItemType | 'passive') => {
    playSfx.click()
    setCategory(nextTab)
    tabRefs.current[nextTab]?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }

  useEffect(() => {
    const dlg = confirmPassiveDialogRef.current
    if (!dlg) return
    if (confirmPassiveItem && !dlg.open) dlg.showModal()
    else if (!confirmPassiveItem && dlg.open) dlg.close()
  }, [confirmPassiveItem])

  const handleEquipPassive = async (passiveId: PassivePowerId) => {
    if (isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível alterar poderes passivos pela conta do aluno.')
      return
    }
    setBusyPassiveId(passiveId)
    try {
      const res = await apiFetch('/api/impacto-play/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'equip_passive', passiveId }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao ativar poder passivo.')
      setEquippedPassiveIds(json.equippedPassiveIds || [])
      if (json.profile) setProfile(json.profile)
      triggerPassiveVfx(passiveId, { headline: 'PODER ATIVADO NA CAPIVARA!' })
      toast.success('Poder passivo ativado na sua Capivara!')
      notifyPlayHudRefresh()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao ativar poder passivo.')
    } finally {
      setBusyPassiveId(null)
    }
  }

  const handleUnequipPassive = async (passiveId: PassivePowerId) => {
    if (isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): alterações estão bloqueadas.')
      return
    }
    setBusyPassiveId(passiveId)
    try {
      const res = await apiFetch('/api/impacto-play/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unequip_passive', passiveId }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao desativar poder passivo.')
      playSfx.click()
      setEquippedPassiveIds(json.equippedPassiveIds || [])
      if (json.profile) setProfile(json.profile)
      toast.success('Poder passivo removido da Capivara.')
      notifyPlayHudRefresh()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao desativar poder passivo.')
    } finally {
      setBusyPassiveId(null)
    }
  }

  const handleConfirmBuyPassive = async (autoEquip: boolean) => {
    if (!confirmPassiveItem) return
    if (isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): compras estão bloqueadas.')
      return
    }
    const target = confirmPassiveItem
    setBusyPassiveId(target.id)
    try {
      const res = await apiFetch('/api/impacto-play/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'buy_passive', passiveId: target.id, autoEquip }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao desbloquear poder passivo.')
      setConfirmPassiveItem(null)
      setOwnedPassiveIds(json.ownedPassiveIds || [])
      setEquippedPassiveIds(json.equippedPassiveIds || [])
      if (json.profile) setProfile(json.profile)
      triggerPassiveVfx(target.id, {
        headline: autoEquip ? `${target.name.toUpperCase()} DESBLOQUEADO & ATIVO!` : `${target.name.toUpperCase()} DESBLOQUEADO!`,
      })
      toast.success(`${target.emoji} ${target.name} desbloqueado!`)
      notifyPlayHudRefresh()
    } catch (err: any) {
      toast.error(err?.message || 'Erro na compra do poder passivo.')
    } finally {
      setBusyPassiveId(null)
    }
  }

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = visibleCategoryTabs.findIndex(t => t.id === category)
    if (idx < 0) return
    let nextIdx = idx
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % visibleCategoryTabs.length
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + visibleCategoryTabs.length) % visibleCategoryTabs.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = visibleCategoryTabs.length - 1
    else return

    e.preventDefault()
    const nextTab = visibleCategoryTabs[nextIdx]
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
      if (maxEquippedStickers <= 0) {
        toast.info('O uso de stickers na Capivara está desativado pela coordenação.')
        return prev
      }
      const exists = prev.stickerUrls.includes(item.asset_url)
      return {
        ...prev,
        stickerUrls: exists
          ? prev.stickerUrls.filter(u => u !== item.asset_url)
          : maxEquippedStickers === 1
            ? [item.asset_url]
            : [...prev.stickerUrls.slice(-(maxEquippedStickers - 1)), item.asset_url],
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
        setDraft(createDraftFromProfile(json.profile, maxEquippedStickers))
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
        setDraft(createDraftFromProfile(json.profile, maxEquippedStickers))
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
        setDraft(createDraftFromProfile(json.profile, maxEquippedStickers))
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
    setDraft(prev =>
      pickRandomOwnedLook({
        catalog,
        ownedIds,
        currentDraft: prev,
        maxStickers: maxEquippedStickers,
      })
    )
  }

  const handleResetDraft = () => {
    if (!profile) return
    playSfx.click()
    setDraft(createDraftFromProfile(profile, maxEquippedStickers))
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
                {maxEquippedStickers > 0
                  ? `Combine Capivara, fundo, borda e até ${maxEquippedStickers} sticker${maxEquippedStickers === 1 ? '' : 's'} no palco ao vivo.`
                  : 'Combine Capivara, fundo e borda no palco ao vivo.'}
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
                  {ownedByType.all}/{countByType.all} ({collectionPct}%)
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
          equippedPassiveIds={equippedPassiveIds}
          passivePowersEnabled={passivePowersEnabled}
          maxActivePassivePowers={maxActivePassivePowers}
          maxEquippedStickers={maxEquippedStickers}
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
          onUnequipPassive={handleUnequipPassive}
          onApplyOrUnlockCombo={handleApplyOrUnlockCombo}
        />

        {/* RIGHT CATALOG COLUMN */}
        <section aria-label="Catálogo do Estúdio de Capivaras" className="min-w-0 space-y-4">
          {/* Category Tabs (WAI-ARIA Tablist, Single Row) */}
          <div
            role="tablist"
            aria-label="Categorias do estúdio de avatares"
            onKeyDown={handleTabKeyDown}
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar play-scroll-fade pb-1"
          >
            {visibleCategoryTabs.map(tab => {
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
                    'px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap border inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-[-2px]',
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

          {/* Rarity-Only Filter Bar (Single Row) */}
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
                  'px-2 sm:px-2.5 py-1 rounded-full text-[11px] font-extrabold border inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-[-2px]',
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
          <div role="tabpanel" aria-labelledby={`avatar-tab-${category}`} className="space-y-6">
            {category === 'passive' ? (
              <section className="space-y-4">
                <div className="play-card rounded-2xl p-4 border border-amber-400/30 bg-gradient-to-r from-amber-500/12 via-slate-950/90 to-violet-500/12 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-sm font-black text-white flex items-center gap-2">
                      <span>⚡ Poderes Passivos Lendários</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/45 text-amber-200 text-[10px] font-black">
                        {passivePowersEnabled ? `${equippedPassiveIds.length}/${maxActivePassivePowers} ativos` : 'Desativados'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">
                      Compre com moedas ou encontre nas Caixas de Recompensa! Ativos em Solo, Duelos 1v1 e Salas 1v1/2v2 (desativados na Arena Kahoot).
                    </p>
                  </div>
                </div>

                {filteredPassives.length === 0 ? (
                  <div className="play-card rounded-3xl p-8 text-center space-y-2 border border-white/12">
                    <p className="text-sm font-bold text-slate-300">
                      Todos os Poderes Passivos têm raridade Lendária. Limpe o filtro de raridade para vê-los!
                    </p>
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black cursor-pointer"
                    >
                      Mostrar Passivos Lendários
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                    {filteredPassives.map((pItem, idx) => (
                      <PassivePowerShopCard
                        key={pItem.id}
                        item={pItem}
                        index={idx}
                        isOwned={ownedPassiveSet.has(pItem.id)}
                        isEquipped={equippedPassiveSet.has(pItem.id)}
                        isReadOnly={isReadOnly}
                        passivesEnabled={passivePowersEnabled}
                        canAfford={(profile.coins || 0) >= pItem.price_coins}
                        busy={busyPassiveId === pItem.id}
                        onEquip={handleEquipPassive}
                        onUnequip={handleUnequipPassive}
                        onRequestBuy={item => {
                          playSfx.click()
                          setConfirmPassiveItem(item)
                        }}
                        onPreviewAnimation={pid => triggerPassiveVfx(pid)}
                      />
                    ))}
                  </div>
                )}
              </section>
            ) : filteredCatalog.length === 0 && filteredPassives.length === 0 ? (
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
              visibleCategoryTabs.filter(t => t.id !== 'all').map(sec => {
                if (sec.id === 'passive') {
                  if (filteredPassives.length === 0) return null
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
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[11px] font-black text-amber-200 tabular-nums">
                            {ownedByType.passive}/{filteredPassives.length}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => selectCategoryTab('passive')}
                          className="text-xs font-black text-amber-300 hover:text-amber-200 cursor-pointer"
                        >
                          Focar nesta aba →
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                        {filteredPassives.map((pItem, idx) => (
                          <PassivePowerShopCard
                            key={pItem.id}
                            item={pItem}
                            index={idx}
                            isOwned={ownedPassiveSet.has(pItem.id)}
                            isEquipped={equippedPassiveSet.has(pItem.id)}
                            isReadOnly={isReadOnly}
                            passivesEnabled={passivePowersEnabled}
                            canAfford={(profile.coins || 0) >= pItem.price_coins}
                            busy={busyPassiveId === pItem.id}
                            onEquip={handleEquipPassive}
                            onUnequip={handleUnequipPassive}
                            onRequestBuy={item => {
                              playSfx.click()
                              setConfirmPassiveItem(item)
                            }}
                            onPreviewAnimation={pid => triggerPassiveVfx(pid)}
                          />
                        ))}
                      </div>
                    </section>
                  )
                }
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
                passivePowerIds={passivePowersEnabled ? equippedPassiveIds : []}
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
        passivePowerIds={passivePowersEnabled ? equippedPassiveIds : []}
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

      <PassivePowerCinematicOverlay
        burst={activePassiveBurst}
        durationMs={passiveBurstDurationMs}
        passivePowerEffects={passivePowerEffects}
      />

      {/* Passive Power Purchase Confirm Dialog */}
      <dialog
        ref={confirmPassiveDialogRef}
        onClose={() => setConfirmPassiveItem(null)}
        onClick={e => {
          if (e.target === confirmPassiveDialogRef.current) setConfirmPassiveItem(null)
        }}
        className="play-dialog w-full max-w-md"
      >
        {confirmPassiveItem && (
          <div className="play-card rounded-[2rem] p-6 border border-amber-400/45 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-300/60 text-amber-200 text-[10px] font-black uppercase">
                  👑 Poder Passivo Lendário
                </span>
                <h2 className="text-xl font-black text-white play-display mt-1">
                  Desbloquear {confirmPassiveItem.emoji} {confirmPassiveItem.name}?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setConfirmPassiveItem(null)}
                aria-label="Fechar"
                className="p-2 rounded-xl bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                ×
              </button>
            </div>

            <div className="rounded-2xl bg-slate-950/80 border border-white/12 p-4 flex items-center gap-4">
              <div
                className="w-16 h-16 rounded-2xl border-2 border-amber-300/70 flex items-center justify-center text-4xl shrink-0"
                style={{
                  background: `linear-gradient(135deg, ${confirmPassiveItem.color}40, rgba(15,23,42,0.95))`,
                  boxShadow: `0 0 24px ${confirmPassiveItem.glowRgba}`,
                }}
              >
                {confirmPassiveItem.emoji}
              </div>
              <div className="space-y-1">
                <p className="text-xs text-slate-200 font-semibold leading-relaxed">
                  {confirmPassiveItem.description}
                </p>
                <p className="text-[11px] text-cyan-300 font-bold">
                  Ativo em Solo, Duelos 1v1 e Salas 1v1/2v2 (nunca na Arena Kahoot).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-950/80 border border-white/10 p-3 text-center">
              <div>
                <span className="text-[10px] font-black uppercase text-slate-400 block">Saldo</span>
                <span className="text-sm font-black text-white tabular-nums">{profile.coins || 0} 🪙</span>
              </div>
              <div>
                <span className="text-[10px] font-black uppercase text-amber-300 block">Preço</span>
                <span className="text-sm font-black text-amber-300 tabular-nums">-{confirmPassiveItem.price_coins} 🪙</span>
              </div>
              <div>
                <span className="text-[10px] font-black uppercase text-slate-400 block">Restará</span>
                <span
                  className={cn(
                    'text-sm font-black tabular-nums',
                    (profile.coins || 0) >= confirmPassiveItem.price_coins ? 'text-emerald-300' : 'text-rose-400'
                  )}
                >
                  {(profile.coins || 0) >= confirmPassiveItem.price_coins
                    ? `${(profile.coins || 0) - confirmPassiveItem.price_coins} 🪙`
                    : 'Insuficiente'}
                </span>
              </div>
            </div>

            {(profile.coins || 0) < confirmPassiveItem.price_coins ? (
              <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 p-3 text-xs text-rose-200 font-semibold text-center">
                Faltam <strong>{confirmPassiveItem.price_coins - (profile.coins || 0)} moedas</strong>! Você também pode encontrar Poderes Passivos abrindo Caixas de Recompensa!
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={busyPassiveId === confirmPassiveItem.id}
                  onClick={() => void handleConfirmBuyPassive(true)}
                  className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-pink-500 hover:brightness-110 text-white font-black text-xs sm:text-sm cursor-pointer disabled:opacity-50"
                >
                  {busyPassiveId === confirmPassiveItem.id ? 'Comprando...' : 'Desbloquear & Ativar'}
                </button>
                <button
                  type="button"
                  disabled={busyPassiveId === confirmPassiveItem.id}
                  onClick={() => void handleConfirmBuyPassive(false)}
                  className="py-3 px-4 rounded-2xl bg-white/10 hover:bg-white/15 text-slate-200 font-black text-xs cursor-pointer disabled:opacity-50"
                >
                  Só Comprar
                </button>
              </div>
            )}
          </div>
        )}
      </dialog>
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

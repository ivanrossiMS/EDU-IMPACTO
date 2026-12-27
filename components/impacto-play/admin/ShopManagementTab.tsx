'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Coins,
  Copy,
  Eye,
  EyeOff,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import {
  RARITY_META,
  bustLocalAsset,
  normalizeRarity,
  type AvatarItemType,
  type AvatarRarity,
} from '@/lib/impacto-play/avatarStudioMeta'
import {
  applyShopPriceMultiplier,
  formatAdjustmentLabel,
  type PlayAdminAuditEntry,
} from '@/lib/impacto-play/playConfig'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'
import {
  ShopItemFormDialog,
  type AdminShopItem,
  type BuiltinShopAsset,
} from './ShopItemFormDialog'

interface ShopManagementTabProps {
  shopPriceAdjustPct: number
  shopEnabled: boolean
  onAuditUpdate: (logs: PlayAdminAuditEntry[]) => void
  onOpenEconomyTab?: () => void
}

type SortKey = 'sort_order' | 'price_asc' | 'price_desc' | 'name_asc' | 'owned_desc' | 'rarity_asc' | 'rarity_desc'
type StatusFilter = 'all' | 'active' | 'inactive' | 'free' | 'featured'

const TYPE_LABEL: Record<AvatarItemType, { label: string; emoji: string; badgeClass: string }> = {
  avatar: {
    label: 'Capivara',
    emoji: '🐾',
    badgeClass: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200',
  },
  background: {
    label: 'Fundo',
    emoji: '🌌',
    badgeClass: 'bg-violet-500/15 border-violet-400/35 text-violet-200',
  },
  border: {
    label: 'Borda',
    emoji: '🖼️',
    badgeClass: 'bg-amber-500/15 border-amber-400/35 text-amber-200',
  },
  sticker: {
    label: 'Sticker',
    emoji: '🌟',
    badgeClass: 'bg-pink-500/15 border-pink-400/35 text-pink-200',
  },
}

function ItemThumbnail({ item, size = 'md' }: { item: AdminShopItem; size?: 'sm' | 'md' }) {
  const rarity = RARITY_META[normalizeRarity(item.rarity)]
  const src = bustLocalAsset(item.asset_url)
  const dim = size === 'sm' ? 'w-12 h-12 rounded-xl' : 'w-14 h-14 rounded-2xl'

  return (
    <div
      className={cn(
        'relative shrink-0 border border-white/15 flex items-center justify-center overflow-hidden',
        dim,
        item.type === 'background' ? 'p-0' : 'p-1.5'
      )}
      style={{ background: item.type === 'background' ? '#090d20' : rarity.spotlightBg }}
    >
      {item.type === 'border' ? (
        <div className="relative w-full h-full flex items-center justify-center">
          <div className="w-[70%] h-[70%] rounded-lg bg-slate-900/80 border border-white/10" />
          <img src={src} alt="" className="absolute inset-0 w-full h-full object-contain" />
        </div>
      ) : (
        <img
          src={src}
          alt={item.name}
          loading="lazy"
          className={cn(item.type === 'background' ? 'w-full h-full object-cover' : 'max-w-full max-h-full object-contain')}
        />
      )}
    </div>
  )
}

export const ShopManagementTab: React.FC<ShopManagementTabProps> = ({
  shopPriceAdjustPct,
  shopEnabled,
  onAuditUpdate,
  onOpenEconomyTab,
}) => {
  const [items, setItems] = useState<AdminShopItem[]>([])
  const [builtinAssets, setBuiltinAssets] = useState<BuiltinShopAsset[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busyItemId, setBusyItemId] = useState<string | null>(null)

  // Filters & view
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<'all' | AvatarItemType>('all')
  const [rarityFilter, setRarityFilter] = useState<'all' | AvatarRarity>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [sortBy, setSortBy] = useState<SortKey>('rarity_asc')
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table')

  // Inline price drafts keyed by item id
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({})

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkFixedPrice, setBulkFixedPrice] = useState('150')

  // Create / Edit / Duplicate modal
  const [formModal, setFormModal] = useState<{
    open: boolean
    mode: 'create' | 'edit' | 'duplicate'
    item: AdminShopItem | null
  }>({ open: false, mode: 'create', item: null })

  // Delete confirmation modal
  const [deleteTargets, setDeleteTargets] = useState<AdminShopItem[]>([])
  const deleteDialogRef = useRef<HTMLDialogElement>(null)

  // Restore defaults modal
  const [restoreOpen, setRestoreOpen] = useState(false)
  const restoreDialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dlg = deleteDialogRef.current
    if (!dlg) return
    if (deleteTargets.length > 0 && !dlg.open) dlg.showModal()
    else if (deleteTargets.length === 0 && dlg.open) dlg.close()
  }, [deleteTargets])

  useEffect(() => {
    const dlg = restoreDialogRef.current
    if (!dlg) return
    if (restoreOpen && !dlg.open) dlg.showModal()
    else if (!restoreOpen && dlg.open) dlg.close()
  }, [restoreOpen])

  const loadShop = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiFetch('/api/impacto-play/admin/shop', { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Falha ao carregar itens da loja.')
      setItems(json.items || [])
      setBuiltinAssets(json.builtinAssets || [])
      setPriceDrafts({})
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao carregar catálogo da loja.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadShop()
  }, [loadShop])

  const applySnapshot = (json: any) => {
    if (Array.isArray(json.items)) {
      setItems(json.items)
      setPriceDrafts({})
    }
    if (Array.isArray(json.builtinAssets)) {
      setBuiltinAssets(json.builtinAssets)
    }
    if (Array.isArray(json.auditLogs)) {
      onAuditUpdate(json.auditLogs)
    }
  }

  const stats = useMemo(() => {
    const byType = { all: items.length, avatar: 0, background: 0, border: 0, sticker: 0 }
    let active = 0
    let inactive = 0
    let free = 0
    let featured = 0
    let maxOrder = 0

    for (const it of items) {
      byType[it.type] = (byType[it.type] || 0) + 1
      if (it.is_active !== false) active++
      else inactive++
      if (it.is_free || Number(it.price_coins || 0) === 0) free++
      if (it.is_featured) featured++
      if (Number(it.sort_order || 0) > maxOrder) maxOrder = Number(it.sort_order || 0)
    }

    return { byType, active, inactive, free, featured, nextSortOrder: maxOrder + 1 }
  }, [items])

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = items.filter(it => {
      if (categoryFilter !== 'all' && it.type !== categoryFilter) return false
      if (rarityFilter !== 'all' && normalizeRarity(it.rarity) !== rarityFilter) return false
      if (statusFilter === 'active' && it.is_active === false) return false
      if (statusFilter === 'inactive' && it.is_active !== false) return false
      if (statusFilter === 'free' && !it.is_free && Number(it.price_coins || 0) > 0) return false
      if (statusFilter === 'featured' && !it.is_featured) return false
      if (q) {
        const hay = `${it.name} ${it.description || ''} ${it.id} ${it.asset_url}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return Number(a.price_coins || 0) - Number(b.price_coins || 0)
      if (sortBy === 'price_desc') return Number(b.price_coins || 0) - Number(a.price_coins || 0)
      if (sortBy === 'name_asc') return a.name.localeCompare(b.name, 'pt-BR')
      if (sortBy === 'owned_desc') return Number(b.owned_count || 0) - Number(a.owned_count || 0)
      if (sortBy === 'rarity_asc' || sortBy === 'rarity_desc') {
        const diff = RARITY_META[normalizeRarity(a.rarity)].rank - RARITY_META[normalizeRarity(b.rarity)].rank
        if (diff !== 0) return sortBy === 'rarity_asc' ? diff : -diff
      }
      const orderDiff = Number(a.sort_order || 0) - Number(b.sort_order || 0)
      return orderDiff !== 0 ? orderDiff : a.name.localeCompare(b.name, 'pt-BR')
    })
  }, [items, search, categoryFilter, rarityFilter, statusFilter, sortBy])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const allVisibleSelected =
    filteredItems.length > 0 && filteredItems.every(it => selectedSet.has(it.id))

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleIds = new Set(filteredItems.map(i => i.id))
      setSelectedIds(prev => prev.filter(id => !visibleIds.has(id)))
    } else {
      const merged = new Set([...selectedIds, ...filteredItems.map(i => i.id)])
      setSelectedIds(Array.from(merged))
    }
  }

  const toggleSelectOne = (id: string) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
  }

  const handleCreateOrUpdate = async (payload: {
    id?: string
    name: string
    description: string
    type: AvatarItemType
    rarity: AvatarRarity
    asset_url: string
    price_coins: number
    is_free: boolean
    is_featured: boolean
    is_active: boolean
    sort_order: number
  }) => {
    setSaving(true)
    try {
      const isEdit = Boolean(payload.id)
      const res = await apiFetch('/api/impacto-play/admin/shop', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao salvar item.')
      applySnapshot(json)
      playSfx.victory()
      toast.success(isEdit ? `"${payload.name}" atualizado na loja!` : `"${payload.name}" adicionado à loja!`)
      setFormModal({ open: false, mode: 'create', item: null })
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível salvar o item.')
    } finally {
      setSaving(false)
    }
  }

  const handlePatchSingle = async (item: AdminShopItem, patch: Record<string, any>, successMsg: string) => {
    setBusyItemId(item.id)
    try {
      const res = await apiFetch('/api/impacto-play/admin/shop', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, ...patch }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao atualizar item.')
      applySnapshot(json)
      playSfx.click()
      toast.success(successMsg)
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível atualizar.')
    } finally {
      setBusyItemId(null)
    }
  }

  const handleSaveInlinePrice = async (item: AdminShopItem) => {
    const rawStr = priceDrafts[item.id]
    if (rawStr === undefined) return
    const nextPrice = Math.max(0, Math.min(999999, Math.round(Number(rawStr) || 0)))
    const isFree = nextPrice === 0
    await handlePatchSingle(
      item,
      { price_coins: nextPrice, is_free: isFree },
      isFree
        ? `"${item.name}" agora é gratuito!`
        : `Preço de "${item.name}" atualizado para ${nextPrice} moedas.`
    )
  }

  const handleBulkOperation = async (operation: string, extra: Record<string, any> = {}, msg?: string) => {
    if (selectedIds.length === 0) return
    setSaving(true)
    try {
      const res = await apiFetch('/api/impacto-play/admin/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_update',
          ids: selectedIds,
          operation,
          ...extra,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro na ação em lote.')
      applySnapshot(json)
      if (operation === 'delete') setSelectedIds([])
      playSfx.power()
      toast.success(msg || 'Alteração em lote aplicada!')
    } catch (err: any) {
      toast.error(err?.message || 'Falha ao aplicar alteração em lote.')
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (deleteTargets.length === 0) return
    const targets = [...deleteTargets]
    setDeleteTargets([])
    setSaving(true)
    try {
      if (targets.length === 1) {
        const res = await apiFetch(`/api/impacto-play/admin/shop?id=${encodeURIComponent(targets[0].id)}`, {
          method: 'DELETE',
        })
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao excluir item.')
        applySnapshot(json)
        setSelectedIds(prev => prev.filter(id => id !== targets[0].id))
        toast.success(`"${targets[0].name}" excluído da loja.`)
      } else {
        const res = await apiFetch('/api/impacto-play/admin/shop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'bulk_update',
            ids: targets.map(t => t.id),
            operation: 'delete',
          }),
        })
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao excluir itens.')
        applySnapshot(json)
        setSelectedIds([])
        toast.success(`${targets.length} itens excluídos da loja.`)
      }
      playSfx.click()
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível excluir.')
    } finally {
      setSaving(false)
    }
  }

  const handleHideInsteadOfDelete = async () => {
    if (deleteTargets.length === 0) return
    const targets = [...deleteTargets]
    setDeleteTargets([])
    setSaving(true)
    try {
      const res = await apiFetch('/api/impacto-play/admin/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_update',
          ids: targets.map(t => t.id),
          operation: 'set_active',
          is_active: false,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao ocultar itens.')
      applySnapshot(json)
      toast.success(`${targets.length} item(ns) ocultado(s) da loja (inventário dos alunos preservado).`)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao ocultar.')
    } finally {
      setSaving(false)
    }
  }

  const handleRestoreDefaults = async () => {
    setRestoreOpen(false)
    setSaving(true)
    try {
      const res = await apiFetch('/api/impacto-play/admin/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore_defaults' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao restaurar catálogo.')
      applySnapshot(json)
      toast.success(
        json.restoredCount > 0
          ? `${json.restoredCount} item(ns) padrão restaurado(s) na loja!`
          : 'Todos os itens padrão já estão no catálogo.'
      )
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível restaurar padrões.')
    } finally {
      setSaving(false)
    }
  }

  const totalOwnedInDelete = deleteTargets.reduce((sum, it) => sum + Number(it.owned_count || 0), 0)

  return (
    <div className="space-y-5">
      {/* Top Overview & Primary Actions */}
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-5 border border-pink-400/25">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black text-white play-display flex items-center gap-2">
                <ShoppingBag size={19} className="text-pink-300" />
                Catálogo da Loja de Capivaras
              </h2>
              <span
                className={cn(
                  'px-2.5 py-0.5 rounded-full text-[11px] font-black border',
                  shopEnabled
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                    : 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                )}
              >
                {shopEnabled ? '● Loja Aberta para Alunos' : 'Loja Pausada'}
              </span>
              {shopPriceAdjustPct !== 0 && (
                <span
                  className={cn(
                    'px-2.5 py-0.5 rounded-full text-[11px] font-black border',
                    shopPriceAdjustPct < 0
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                      : 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                  )}
                >
                  Ajuste Global: {formatAdjustmentLabel(shopPriceAdjustPct)}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300">
              Insira novos avatares, fundos, bordas e stickers, edite preços em moedas em tempo real, oculte itens ou exclua do catálogo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenEconomyTab && (
              <button
                type="button"
                onClick={onOpenEconomyTab}
                className="px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer transition-colors"
              >
                Ajuste Global (%)
              </button>
            )}
            <button
              type="button"
              onClick={() => setRestoreOpen(true)}
              disabled={saving || loading}
              className="px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
            >
              <RotateCcw size={13} />
              <span>Restaurar Padrões</span>
            </button>
            <button
              type="button"
              onClick={() => void loadShop()}
              disabled={loading}
              aria-label="Recarregar catálogo da loja"
              className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 cursor-pointer transition-colors disabled:opacity-50"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={() => setFormModal({ open: true, mode: 'create', item: null })}
              className="play-power-sheen px-5 py-2.5 rounded-2xl bg-gradient-to-r from-cyan-500 via-violet-600 to-pink-600 hover:brightness-110 text-white text-xs sm:text-sm font-black inline-flex items-center gap-1.5 shadow-lg cursor-pointer"
            >
              <Plus size={16} />
              <span>Novo Item na Loja</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            { id: 'all' as const, label: 'Total no Catálogo', value: stats.byType.all, sub: `${stats.active} ativos • ${stats.inactive} ocultos`, tone: 'border-white/15' },
            { id: 'avatar' as const, label: '🐾 Capivaras', value: stats.byType.avatar, sub: 'Avatares principais', tone: 'border-cyan-400/25' },
            { id: 'background' as const, label: '🌌 Fundos', value: stats.byType.background, sub: 'Cenários de palco', tone: 'border-violet-400/25' },
            { id: 'border' as const, label: '🖼️ Bordas', value: stats.byType.border, sub: 'Molduras de perfil', tone: 'border-amber-400/25' },
            { id: 'sticker' as const, label: '🌟 Stickers', value: stats.byType.sticker, sub: 'Adesivos colecionáveis', tone: 'border-pink-400/25' },
          ].map(card => {
            const active = categoryFilter === card.id
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setCategoryFilter(card.id)}
                className={cn(
                  'play-subcard rounded-2xl p-3 text-left border transition-all cursor-pointer',
                  active ? 'ring-2 ring-cyan-400/55 border-cyan-400/60 bg-cyan-500/10' : card.tone
                )}
              >
                <div className="text-[11px] font-bold text-slate-300 truncate">{card.label}</div>
                <div className="text-xl font-black text-white play-display tabular-nums mt-0.5">{card.value}</div>
                <div className="text-[10px] text-slate-400 truncate">{card.sub}</div>
              </button>
            )
          })}

          <button
            type="button"
            onClick={() => setStatusFilter(prev => (prev === 'free' ? 'all' : 'free'))}
            className={cn(
              'play-subcard rounded-2xl p-3 text-left border transition-all cursor-pointer',
              statusFilter === 'free' ? 'ring-2 ring-emerald-400/55 border-emerald-400/60 bg-emerald-500/10' : 'border-emerald-400/25'
            )}
          >
            <div className="text-[11px] font-bold text-emerald-200 truncate">🎁 Gratuitos / Destaques</div>
            <div className="text-xl font-black text-white play-display tabular-nums mt-0.5">
              {stats.free} <span className="text-xs font-bold text-amber-300">/ {stats.featured}★</span>
            </div>
            <div className="text-[10px] text-slate-400 truncate">Clique p/ filtrar grátis</div>
          </button>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="play-card rounded-3xl p-4 sm:p-5 space-y-4">
        <search>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[210px] max-w-md">
                <label htmlFor="admin-shop-search" className="sr-only">
                  Buscar item na loja
                </label>
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  id="admin-shop-search"
                  type="search"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Buscar por nome, descrição ou ID..."
                  className="w-full rounded-xl pl-9 pr-3 py-2 text-xs font-semibold focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label htmlFor="admin-shop-rarity" className="sr-only">
                  Filtrar por raridade
                </label>
                <select
                  id="admin-shop-rarity"
                  value={rarityFilter}
                  onChange={e => setRarityFilter(e.target.value as 'all' | AvatarRarity)}
                  className="rounded-xl px-3 py-2 text-xs font-bold"
                >
                  <option value="all">Todas raridades</option>
                  <option value="common">● Comum</option>
                  <option value="rare">◆ Raro</option>
                  <option value="epic">★ Épico</option>
                  <option value="legendary">👑 Lendário</option>
                </select>
              </div>

              <div>
                <label htmlFor="admin-shop-status" className="sr-only">
                  Filtrar por status
                </label>
                <select
                  id="admin-shop-status"
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value as StatusFilter)}
                  className="rounded-xl px-3 py-2 text-xs font-bold"
                >
                  <option value="all">Todos os status</option>
                  <option value="active">Somente Ativos</option>
                  <option value="inactive">Somente Ocultos</option>
                  <option value="free">Somente Gratuitos</option>
                  <option value="featured">Somente Destaques</option>
                </select>
              </div>

              <div>
                <label htmlFor="admin-shop-sort" className="sr-only">
                  Ordenar itens
                </label>
                <select
                  id="admin-shop-sort"
                  value={sortBy}
                  onChange={e => setSortBy(e.target.value as SortKey)}
                  className="rounded-xl px-3 py-2 text-xs font-bold"
                >
                  <option value="sort_order">Ordem do catálogo</option>
                  <option value="price_asc">Menor preço</option>
                  <option value="price_desc">Maior preço</option>
                  <option value="name_asc">Nome (A–Z)</option>
                  <option value="owned_desc">Mais adquiridos</option>
                  <option value="rarity_asc">Menor raridade (Comum → Lendário)</option>
                  <option value="rarity_desc">Maior raridade (Lendário → Comum)</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between lg:justify-end gap-2.5 shrink-0">
              <span className="text-xs font-bold text-slate-300 tabular-nums">
                Exibindo <strong className="text-white">{filteredItems.length}</strong> de {items.length}
              </span>

              <div className="inline-flex rounded-xl bg-slate-950/90 border border-white/12 p-1" role="group" aria-label="Modo de visualização">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  aria-pressed={viewMode === 'table'}
                  className={cn(
                    'px-2.5 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1 cursor-pointer transition-colors',
                    viewMode === 'table' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
                  )}
                >
                  <List size={14} />
                  <span>Tabela</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-pressed={viewMode === 'grid'}
                  className={cn(
                    'px-2.5 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1 cursor-pointer transition-colors',
                    viewMode === 'grid' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
                  )}
                >
                  <LayoutGrid size={14} />
                  <span>Cards</span>
                </button>
              </div>
            </div>
          </div>
        </search>

        {/* Bulk Action Bar */}
        {selectedIds.length > 0 && (
          <div className="rounded-2xl bg-violet-950/75 border border-violet-400/45 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="px-2.5 py-1 rounded-lg bg-violet-500 text-white text-xs font-black tabular-nums">
                {selectedIds.length} selecionado(s)
              </span>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-xs font-bold text-slate-300 hover:text-white underline cursor-pointer"
              >
                Limpar seleção
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleBulkOperation('set_active', { is_active: true }, 'Itens selecionados ativados!')}
                className="px-2.5 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-emerald-100 text-[11px] font-black cursor-pointer"
              >
                Ativar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleBulkOperation('set_active', { is_active: false }, 'Itens selecionados ocultados!')}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-200 text-[11px] font-black cursor-pointer"
              >
                Ocultar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleBulkOperation('set_featured', { is_featured: true }, 'Destaques aplicados!')}
                className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-100 text-[11px] font-black cursor-pointer"
              >
                ★ Destacar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleBulkOperation('adjust_price_pct', { pct: -20 }, 'Desconto de 20% aplicado no preço base!')}
                className="px-2.5 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-400/35 text-cyan-100 text-[11px] font-black cursor-pointer"
              >
                -20% Preço
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleBulkOperation('adjust_price_pct', { pct: 20 }, 'Aumento de 20% aplicado no preço base!')}
                className="px-2.5 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-400/35 text-cyan-100 text-[11px] font-black cursor-pointer"
              >
                +20% Preço
              </button>

              <div className="inline-flex items-center gap-1">
                <label htmlFor="bulk-fixed-price" className="sr-only">
                  Preço fixo em lote
                </label>
                <input
                  id="bulk-fixed-price"
                  type="number"
                  min={0}
                  max={999999}
                  value={bulkFixedPrice}
                  onChange={e => setBulkFixedPrice(e.target.value)}
                  className="w-20 rounded-xl px-2.5 py-1 text-xs font-black tabular-nums"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void handleBulkOperation(
                      'set_fixed_price',
                      { price_coins: Math.max(0, Math.round(Number(bulkFixedPrice) || 0)) },
                      'Preço fixo aplicado aos itens selecionados!'
                    )
                  }
                  className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[11px] font-black cursor-pointer"
                >
                  Definir 🪙
                </button>
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={() => setDeleteTargets(items.filter(it => selectedSet.has(it.id)))}
                className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/45 text-rose-100 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 size={12} /> Excluir
              </button>
            </div>
          </div>
        )}

        {/* Content: Loading / Empty / Table / Grid */}
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <Loader2 className="animate-spin text-violet-400" size={32} />
            <span className="text-xs font-bold text-slate-300">Carregando itens da Loja de Capivaras...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="play-subcard rounded-2xl p-10 text-center space-y-3">
            <p className="text-sm font-bold text-slate-200">
              Nenhum item encontrado com os filtros selecionados.
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  setCategoryFilter('all')
                  setRarityFilter('all')
                  setStatusFilter('all')
                }}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-black text-white cursor-pointer"
              >
                Limpar filtros
              </button>
              <button
                type="button"
                onClick={() => setFormModal({ open: true, mode: 'create', item: null })}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-black text-white cursor-pointer"
              >
                + Inserir Novo Item
              </button>
            </div>
          </div>
        ) : viewMode === 'table' ? (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="shop-catalog-table-caption"
            className="overflow-x-auto rounded-2xl border border-white/12 bg-slate-950/45"
          >
            <table className="w-full text-left border-collapse min-w-[820px]">
              <caption id="shop-catalog-table-caption" className="sr-only">
                Catálogo administrativo de itens da Loja de Capivaras
              </caption>
              <thead className="bg-slate-900/95 border-b border-white/12 text-[11px] uppercase tracking-wider text-slate-300">
                <tr>
                  <th scope="col" className="py-3 px-3 w-10">
                    <input
                      type="checkbox"
                      aria-label="Selecionar todos os itens visíveis"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      className="w-4 h-4 accent-cyan-400 cursor-pointer"
                    />
                  </th>
                  <th scope="col" className="py-3 px-3">Item &amp; Descrição</th>
                  <th scope="col" className="py-3 px-3">Categoria</th>
                  <th scope="col" className="py-3 px-3">Raridade</th>
                  <th scope="col" className="py-3 px-3">Preço Base (🪙)</th>
                  <th scope="col" className="py-3 px-3 text-center">Alunos</th>
                  <th scope="col" className="py-3 px-3">Status</th>
                  <th scope="col" className="py-3 px-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8 text-xs">
                {filteredItems.map(item => {
                  const typeMeta = TYPE_LABEL[item.type]
                  const rarityMeta = RARITY_META[normalizeRarity(item.rarity)]
                  const draftVal = priceDrafts[item.id]
                  const currentInputStr = draftVal !== undefined ? draftVal : String(item.is_free ? 0 : item.price_coins)
                  const parsedDraftPrice = Math.max(0, Math.round(Number(currentInputStr) || 0))
                  const liveEffectivePrice =
                    item.is_free || parsedDraftPrice === 0
                      ? 0
                      : applyShopPriceMultiplier(parsedDraftPrice, shopPriceAdjustPct)
                  const isPriceDirty =
                    draftVal !== undefined && Number(draftVal) !== Number(item.is_free ? 0 : item.price_coins)
                  const busy = busyItemId === item.id

                  return (
                    <tr
                      key={item.id}
                      className={cn(
                        'transition-colors hover:bg-white/[0.035]',
                        item.is_active === false && 'opacity-65',
                        selectedSet.has(item.id) && 'bg-violet-500/10'
                      )}
                    >
                      <td className="py-3 px-3 align-middle">
                        <input
                          type="checkbox"
                          aria-label={`Selecionar ${item.name}`}
                          checked={selectedSet.has(item.id)}
                          onChange={() => toggleSelectOne(item.id)}
                          className="w-4 h-4 accent-cyan-400 cursor-pointer"
                        />
                      </td>

                      <th scope="row" className="py-3 px-3 font-normal text-left">
                        <div className="flex items-center gap-3 min-w-[230px]">
                          <ItemThumbnail item={item} size="sm" />
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-black text-white text-sm leading-tight">{item.name}</span>
                              {item.is_featured && (
                                <span className="px-1.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/45 text-amber-200 text-[9px] font-black">
                                  ★ Destaque
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 line-clamp-1 max-w-xs">
                              {item.description || 'Sem descrição'}
                            </p>
                            <div className="text-[10px] text-slate-500 font-mono">
                              #{item.sort_order} • {item.id}
                            </div>
                          </div>
                        </div>
                      </th>

                      <td className="py-3 px-3 align-middle whitespace-nowrap">
                        <span className={cn('inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-black', typeMeta.badgeClass)}>
                          <span>{typeMeta.emoji}</span>
                          <span>{typeMeta.label}</span>
                        </span>
                      </td>

                      <td className="py-3 px-3 align-middle whitespace-nowrap">
                        <span className={cn('inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-black', rarityMeta.pillClass)}>
                          <span>{rarityMeta.symbol}</span>
                          <span>{rarityMeta.label}</span>
                        </span>
                      </td>

                      <td className="py-3 px-3 align-middle whitespace-nowrap">
                        <div className="space-y-1">
                          <div className="inline-flex items-center gap-1.5">
                            <label htmlFor={`price-row-${item.id}`} className="sr-only">
                              Preço base de {item.name}
                            </label>
                            <input
                              id={`price-row-${item.id}`}
                              type="number"
                              min={0}
                              max={999999}
                              value={currentInputStr}
                              onChange={e => setPriceDrafts(prev => ({ ...prev, [item.id]: e.target.value }))}
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  void handleSaveInlinePrice(item)
                                } else if (e.key === 'Escape') {
                                  setPriceDrafts(prev => {
                                    const copy = { ...prev }
                                    delete copy[item.id]
                                    return copy
                                  })
                                }
                              }}
                              className="w-24 rounded-xl px-2.5 py-1.5 text-xs font-black tabular-nums focus:outline-none focus:border-cyan-400"
                            />
                            {isPriceDirty && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleSaveInlinePrice(item)}
                                aria-label={`Salvar novo preço de ${item.name}`}
                                className="w-8 h-8 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center cursor-pointer transition-colors"
                              >
                                {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={14} strokeWidth={3} />}
                              </button>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 tabular-nums">
                            {parsedDraftPrice === 0 ? (
                              <span className="text-cyan-300 font-bold">Item gratuito</span>
                            ) : shopPriceAdjustPct !== 0 ? (
                              <span>
                                Na loja: <strong className="text-amber-200">{liveEffectivePrice} 🪙</strong>
                              </span>
                            ) : (
                              <span>Moedas</span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 align-middle text-center tabular-nums">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-slate-200 text-xs font-bold">
                          <Users size={12} className="text-cyan-300" />
                          {item.owned_count}
                        </span>
                      </td>

                      <td className="py-3 px-3 align-middle whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handlePatchSingle(
                                item,
                                { is_active: item.is_active === false },
                                item.is_active === false ? `"${item.name}" ativado na loja!` : `"${item.name}" ocultado da loja.`
                              )
                            }
                            className={cn(
                              'px-2.5 py-1.5 rounded-xl border text-[11px] font-black inline-flex items-center gap-1 cursor-pointer transition-colors',
                              item.is_active !== false
                                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/25'
                                : 'bg-rose-500/15 border-rose-400/40 text-rose-200 hover:bg-rose-500/25'
                            )}
                          >
                            {item.is_active !== false ? <Eye size={12} /> : <EyeOff size={12} />}
                            <span>{item.is_active !== false ? 'Ativo' : 'Oculto'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            aria-label={item.is_featured ? `Remover destaque de ${item.name}` : `Destacar ${item.name}`}
                            aria-pressed={item.is_featured}
                            onClick={() =>
                              void handlePatchSingle(
                                item,
                                { is_featured: !item.is_featured },
                                !item.is_featured ? `"${item.name}" marcado como destaque!` : `Destaque removido de "${item.name}".`
                              )
                            }
                            className={cn(
                              'w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer transition-colors',
                              item.is_featured
                                ? 'bg-amber-500/25 border-amber-400/55 text-amber-300'
                                : 'bg-white/5 border-white/10 text-slate-400 hover:text-amber-200'
                            )}
                          >
                            <Star size={13} fill={item.is_featured ? 'currentColor' : 'none'} />
                          </button>
                        </div>
                      </td>

                      <td className="py-3 px-3 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setFormModal({ open: true, mode: 'edit', item })}
                            aria-label={`Editar ${item.name}`}
                            className="px-2.5 py-1.5 rounded-xl bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/40 text-violet-100 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Pencil size={12} />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormModal({ open: true, mode: 'duplicate', item })}
                            aria-label={`Duplicar ${item.name}`}
                            className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/15 border border-white/12 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <Copy size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTargets([item])}
                            aria-label={`Excluir ${item.name}`}
                            className="w-8 h-8 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/35 text-rose-200 flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Visual Grid View */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {filteredItems.map(item => {
              const typeMeta = TYPE_LABEL[item.type]
              const rarityMeta = RARITY_META[normalizeRarity(item.rarity)]
              const draftVal = priceDrafts[item.id]
              const currentInputStr = draftVal !== undefined ? draftVal : String(item.is_free ? 0 : item.price_coins)
              const parsedDraftPrice = Math.max(0, Math.round(Number(currentInputStr) || 0))
              const liveEffectivePrice =
                item.is_free || parsedDraftPrice === 0
                  ? 0
                  : applyShopPriceMultiplier(parsedDraftPrice, shopPriceAdjustPct)
              const isPriceDirty =
                draftVal !== undefined && Number(draftVal) !== Number(item.is_free ? 0 : item.price_coins)
              const busy = busyItemId === item.id

              return (
                <article
                  key={item.id}
                  className={cn(
                    'play-card rounded-3xl p-3.5 flex flex-col justify-between gap-3 border transition-all',
                    item.is_active === false ? 'opacity-65 border-white/10' : rarityMeta.cardBorderClass,
                    selectedSet.has(item.id) && 'ring-2 ring-cyan-400/60'
                  )}
                >
                  <div className="space-y-2.5">
                    {/* Artwork */}
                    <div
                      className={cn(
                        'relative aspect-[4/3] w-full rounded-2xl border border-white/10 flex items-center justify-center overflow-hidden',
                        item.type === 'background' ? 'p-0' : 'p-3'
                      )}
                      style={{ background: item.type === 'background' ? '#090d20' : rarityMeta.spotlightBg }}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Selecionar ${item.name}`}
                        checked={selectedSet.has(item.id)}
                        onChange={() => toggleSelectOne(item.id)}
                        className="absolute top-2 left-2 z-10 w-4 h-4 accent-cyan-400 cursor-pointer"
                      />

                      <span
                        className={cn(
                          'absolute top-2 right-2 z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[9px] font-extrabold uppercase',
                          rarityMeta.pillClass
                        )}
                      >
                        <span>{rarityMeta.symbol}</span>
                        <span>{rarityMeta.label}</span>
                      </span>

                      <div className="absolute bottom-2 left-2 z-10 flex items-center gap-1">
                        <span className={cn('px-2 py-0.5 rounded-full border text-[9px] font-black backdrop-blur-sm', typeMeta.badgeClass)}>
                          {typeMeta.emoji} {typeMeta.label}
                        </span>
                        {item.is_active === false && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500/90 text-white text-[9px] font-black">
                            Oculto
                          </span>
                        )}
                      </div>

                      {item.type === 'border' ? (
                        <div className="relative w-24 h-24 flex items-center justify-center">
                          <div className="w-[74%] h-[74%] rounded-2xl bg-slate-900/80 border border-white/10 flex items-center justify-center text-xl opacity-45">
                            🐾
                          </div>
                          <img
                            src={bustLocalAsset(item.asset_url)}
                            alt={item.name}
                            loading="lazy"
                            className="absolute inset-0 w-full h-full object-contain"
                          />
                        </div>
                      ) : (
                        <img
                          src={bustLocalAsset(item.asset_url)}
                          alt={item.name}
                          loading="lazy"
                          className={cn(
                            item.type === 'background'
                              ? 'w-full h-full object-cover'
                              : item.type === 'sticker'
                                ? 'w-20 h-20 object-contain drop-shadow-lg'
                                : 'max-h-full max-w-full object-contain drop-shadow-lg'
                          )}
                        />
                      )}
                    </div>

                    {/* Title & Meta */}
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-black text-white leading-snug">{item.name}</h3>
                        <span className="text-[10px] font-bold text-slate-400 tabular-nums shrink-0">
                          <Users size={11} className="inline mr-0.5 text-cyan-300" />
                          {item.owned_count}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 line-clamp-2 min-h-[2rem]">
                        {item.description || 'Sem descrição'}
                      </p>
                    </div>
                  </div>

                  {/* Quick Inline Price + Actions */}
                  <div className="space-y-2 pt-1 border-t border-white/10">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1 min-w-0">
                        <Coins size={13} className="text-amber-300 shrink-0" />
                        <label htmlFor={`price-card-${item.id}`} className="sr-only">
                          Preço base de {item.name}
                        </label>
                        <input
                          id={`price-card-${item.id}`}
                          type="number"
                          min={0}
                          max={999999}
                          value={currentInputStr}
                          onChange={e => setPriceDrafts(prev => ({ ...prev, [item.id]: e.target.value }))}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              void handleSaveInlinePrice(item)
                            }
                          }}
                          className="w-20 rounded-lg px-2 py-1 text-xs font-black tabular-nums"
                        />
                        {isPriceDirty && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSaveInlinePrice(item)}
                            aria-label={`Salvar preço de ${item.name}`}
                            className="w-7 h-7 rounded-lg bg-emerald-500 text-slate-950 flex items-center justify-center cursor-pointer"
                          >
                            <Check size={13} strokeWidth={3} />
                          </button>
                        )}
                      </div>

                      {shopPriceAdjustPct !== 0 && parsedDraftPrice > 0 && (
                        <span className="text-[10px] font-bold text-amber-200 tabular-nums">
                          Loja: {liveEffectivePrice} 🪙
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFormModal({ open: true, mode: 'edit', item })}
                        className="flex-1 py-1.5 px-2.5 rounded-xl bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/40 text-violet-100 text-[11px] font-black inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Pencil size={12} /> Editar
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handlePatchSingle(
                            item,
                            { is_active: item.is_active === false },
                            item.is_active === false ? `"${item.name}" ativado!` : `"${item.name}" ocultado.`
                          )
                        }
                        aria-label={item.is_active !== false ? `Ocultar ${item.name}` : `Ativar ${item.name}`}
                        className={cn(
                          'w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer',
                          item.is_active !== false
                            ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                            : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                        )}
                      >
                        {item.is_active !== false ? <Eye size={13} /> : <EyeOff size={13} />}
                      </button>

                      <button
                        type="button"
                        onClick={() => setFormModal({ open: true, mode: 'duplicate', item })}
                        aria-label={`Duplicar ${item.name}`}
                        className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/15 border border-white/12 text-slate-200 flex items-center justify-center cursor-pointer"
                      >
                        <Copy size={13} />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteTargets([item])}
                        aria-label={`Excluir ${item.name}`}
                        className="w-8 h-8 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/35 text-rose-200 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      {/* Create / Edit / Duplicate Modal */}
      <ShopItemFormDialog
        open={formModal.open}
        mode={formModal.mode}
        initialItem={formModal.item}
        nextSortOrder={stats.nextSortOrder}
        shopPriceAdjustPct={shopPriceAdjustPct}
        builtinAssets={builtinAssets}
        saving={saving}
        onClose={() => setFormModal({ open: false, mode: 'create', item: null })}
        onSubmit={handleCreateOrUpdate}
      />

      {/* Delete Confirmation Native <dialog> */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-shop-item-title"
        onClose={() => setDeleteTargets([])}
        className="play-dialog w-full"
      >
        {deleteTargets.length > 0 && (
          <div className="play-card rounded-3xl p-6 space-y-4 border border-rose-400/35 max-w-md mx-auto shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/20 border border-rose-400/40 text-rose-300 flex items-center justify-center shrink-0">
                <AlertTriangle size={20} />
              </div>
              <div className="space-y-1">
                <h1 id="delete-shop-item-title" className="text-lg font-black text-white play-display">
                  {deleteTargets.length === 1
                    ? `Excluir "${deleteTargets[0].name}"?`
                    : `Excluir ${deleteTargets.length} itens da loja?`}
                </h1>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {totalOwnedInDelete > 0 ? (
                    <>
                      Atenção: existem <strong className="text-amber-200">{totalOwnedInDelete} desbloqueio(s)</strong> entre os estudantes para{' '}
                      {deleteTargets.length === 1 ? 'este item' : 'estes itens'}. A exclusão permanente remove o item do catálogo e do inventário dos alunos. Se preferir apenas parar de vender, escolha <strong className="text-white">Ocultar da Loja</strong>.
                    </>
                  ) : (
                    'O item será removido permanentemente do catálogo da Loja de Capivaras.'
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                autoFocus
                onClick={() => setDeleteTargets([])}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleHideInsteadOfDelete()}
                className="px-4 py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 text-xs font-black cursor-pointer"
              >
                Ocultar da Loja
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-black text-white cursor-pointer"
              >
                Excluir Permanentemente
              </button>
            </div>
          </div>
        )}
      </dialog>

      {/* Restore Defaults Native <dialog> */}
      <dialog
        ref={restoreDialogRef}
        aria-labelledby="restore-shop-defaults-title"
        onClose={() => setRestoreOpen(false)}
        className="play-dialog w-full"
      >
        <div className="play-card rounded-3xl p-6 space-y-4 border border-white/20 max-w-md mx-auto shadow-2xl">
          <h1 id="restore-shop-defaults-title" className="text-lg font-black text-white play-display">
            Restaurar itens padrão da loja?
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            Qualquer item padrão original que tenha sido excluído será reinserido no catálogo. Os itens personalizados que você criou e os preços já editados serão preservados.
          </p>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setRestoreOpen(false)}
              className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleRestoreDefaults()}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 text-xs font-black text-white cursor-pointer"
            >
              Restaurar Itens Faltantes
            </button>
          </div>
        </div>
      </dialog>
    </div>
  )
}

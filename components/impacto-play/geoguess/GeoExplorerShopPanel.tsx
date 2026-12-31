'use client'

import React, { useRef, useState } from 'react'
import { CheckCircle2, Coins, Loader2, ShoppingBag } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { GEO_COSMETIC_CATEGORY_META } from '@/lib/impacto-play/geoguess/cosmetics'
import type {
  GeoCosmeticCategory,
  GeoCosmeticsSelection,
  GeoExplorerCosmeticItem,
} from '@/lib/impacto-play/geoguess/types'
import { notifyPlayHudRefresh } from '@/lib/impacto-play/hudEvents'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { playSfx } from '@/lib/impacto-play/soundEffects'

interface GeoExplorerShopPanelProps {
  coins: number
  catalog: GeoExplorerCosmeticItem[]
  cosmetics: GeoCosmeticsSelection
  unlockedIds: string[]
  shopEnabled: boolean
  onUpdated: (next: {
    coins: number
    cosmetics: GeoCosmeticsSelection
    unlockedCosmetics: string[]
  }) => void
}

const CAT_ORDER: GeoCosmeticCategory[] = ['backpack', 'hat', 'frame', 'marker', 'effect', 'title']

const FIELD_BY_CAT: Record<GeoCosmeticCategory, keyof GeoCosmeticsSelection> = {
  backpack: 'backpackId',
  hat: 'hatId',
  frame: 'frameId',
  marker: 'markerId',
  effect: 'effectId',
  title: 'titleId',
}

export const GeoExplorerShopPanel: React.FC<GeoExplorerShopPanelProps> = ({
  coins,
  catalog,
  cosmetics,
  unlockedIds,
  shopEnabled,
  onUpdated,
}) => {
  const { withPlayContext } = usePlayContextParams()
  const [cat, setCat] = useState<GeoCosmeticCategory>('backpack')
  const [busyId, setBusyId] = useState<string | null>(null)
  const tabRefs = useRef<Partial<Record<GeoCosmeticCategory, HTMLButtonElement | null>>>({})

  const items = catalog.filter(i => i.category === cat)
  const unlockedSet = new Set(unlockedIds)

  const selectCategoryTab = (nextCat: GeoCosmeticCategory, opts?: { focus?: boolean }) => {
    playSfx.click()
    setCat(nextCat)
    const el = tabRefs.current[nextCat]
    if (el) {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      if (opts?.focus) el.focus()
    }
  }

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % CAT_ORDER.length
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + CAT_ORDER.length) % CAT_ORDER.length
    else if (e.key === 'Home') nextIndex = 0
    else if (e.key === 'End') nextIndex = CAT_ORDER.length - 1
    if (nextIndex === null) return
    e.preventDefault()
    selectCategoryTab(CAT_ORDER[nextIndex], { focus: true })
  }

  const handleSelect = async (item: GeoExplorerCosmeticItem) => {
    setBusyId(item.id)
    try {
      const res = await apiFetch(withPlayContext('/api/impacto-play/geoguess/customize'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: item.id }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao equipar item')
      playSfx.power()
      toast.success(`${item.emoji} ${item.name} equipado!`)
      notifyPlayHudRefresh()
      onUpdated({
        coins: json.coins,
        cosmetics: json.cosmetics,
        unlockedCosmetics: json.unlockedCosmetics,
      })
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao adquirir cosmético.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-5">
      <div className="play-card rounded-3xl p-5 border border-fuchsia-400/30 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-white play-display flex items-center gap-2">
            <ShoppingBag size={19} className="text-fuchsia-300" /> Loja & Equipamento de Explorador
          </h2>
          <p className="text-xs text-slate-300">
            Use as mesmas moedas do Impacto Play para equipar mochilas, chapéus, molduras, pins e títulos!
          </p>
        </div>
        <div className="px-4 py-2 rounded-2xl bg-amber-500/20 border border-amber-400/45 text-amber-200 font-black text-sm flex items-center gap-2 tabular-nums">
          <Coins size={16} /> {coins.toLocaleString('pt-BR')} moedas
        </div>
      </div>

      {/* Category tabs */}
      <div className="rounded-2xl bg-slate-950/80 border border-white/12 p-1.5 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_12px_28px_-16px_rgba(0,0,0,0.8)]">
        <div
          role="tablist"
          aria-label="Categorias da Loja Explorador"
          style={{ scrollSnapType: 'inline proximity' }}
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar play-scroll-fade"
        >
          {CAT_ORDER.map((c, idx) => {
            const meta = GEO_COSMETIC_CATEGORY_META[c]
            const active = cat === c
            const catItems = catalog.filter(i => i.category === c)
            const ownedCount = catItems.filter(i => unlockedSet.has(i.id) || i.isFree).length
            return (
              <button
                key={c}
                ref={el => {
                  tabRefs.current[c] = el
                }}
                id={`geo-shop-tab-${c}`}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                style={{ scrollSnapAlign: 'start' }}
                onClick={() => selectCategoryTab(c)}
                onKeyDown={e => handleTabKeyDown(e, idx)}
                className={`play-arena-tab flex-none md:flex-1 min-w-fit min-h-[40px] px-3 py-2 rounded-xl border text-xs font-black inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-fuchsia-300 focus-visible:outline-offset-[-2px] ${
                  active
                    ? 'bg-fuchsia-500/22 border-fuchsia-400/60 text-white shadow-[0_6px_18px_-10px_rgba(217,70,239,0.55)]'
                    : 'border-transparent bg-transparent text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <span aria-hidden="true">{meta.emoji}</span>
                <span>{meta.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums leading-none ${
                    active ? 'bg-fuchsia-300/25 text-fuchsia-100' : 'bg-white/[0.08] text-slate-400'
                  }`}
                >
                  {ownedCount}/{catItems.length}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div
        role="tabpanel"
        aria-labelledby={`geo-shop-tab-${cat}`}
        className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5"
      >
        {items.map(item => {
          const unlocked = unlockedSet.has(item.id) || item.isFree
          const equipped = cosmetics[FIELD_BY_CAT[item.category]] === item.id
          const busy = busyId === item.id

          return (
            <div
              key={item.id}
              className={`play-card rounded-2xl sm:rounded-3xl p-3 sm:p-4 min-w-0 border flex flex-col justify-between gap-2.5 sm:gap-3 ${
                equipped
                  ? 'border-emerald-400/65 bg-emerald-500/10'
                  : 'border-white/12'
              }`}
            >
              <div className="space-y-1.5 sm:space-y-2">
                <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                  <div
                    className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl flex items-center justify-center text-xl sm:text-2xl border border-white/15 shrink-0"
                    style={{ background: `${item.accentColor}28` }}
                  >
                    {item.emoji}
                  </div>
                  <span className="text-[9px] sm:text-[10px] font-black uppercase px-1.5 sm:px-2 py-0.5 rounded-full bg-white/10 text-slate-200 truncate">
                    {item.rarity}
                  </span>
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-white leading-tight">{item.name}</h3>
                  <p className="text-[10px] sm:text-[11px] text-slate-300 mt-0.5 line-clamp-2 sm:line-clamp-none">{item.description}</p>
                </div>
              </div>

              <button
                type="button"
                disabled={busy || equipped || (!unlocked && (!shopEnabled || coins < item.priceCoins))}
                onClick={() => handleSelect(item)}
                className={`w-full min-h-[42px] sm:min-h-0 py-2.5 rounded-xl sm:rounded-2xl text-[11px] sm:text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed ${
                  equipped
                    ? 'bg-emerald-500/25 border border-emerald-400/50 text-emerald-200'
                    : unlocked
                      ? 'bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-100'
                      : !shopEnabled || coins < item.priceCoins
                        ? 'bg-slate-900 border border-white/10 text-slate-500'
                        : 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 hover:brightness-110'
                }`}
              >
                {busy ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : equipped ? (
                  <>
                    <CheckCircle2 size={14} /> Equipado
                  </>
                ) : unlocked ? (
                  'Equipar'
                ) : (
                  <>
                    <Coins size={13} /> {item.priceCoins} moedas
                  </>
                )}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

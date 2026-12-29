'use client'

import React, { useMemo, useState } from 'react'
import Link from 'next/link'
import { ExternalLink, Filter, Search, ShoppingBag, Sparkles } from 'lucide-react'
import {
  MAX_SHOP_ADJUST_PCT,
  MIN_SHOP_ADJUST_PCT,
  formatAdjustmentLabel,
  type ImpactoPlayConfig,
} from '@/lib/impacto-play/playConfig'
import {
  SNAKE_COSMETIC_TABS,
  SNAKE_RARITY_FILTER_OPTIONS,
  SNAKE_RARITY_META,
  buildSnakeCatalog,
  type SnakeRarity,
} from '@/lib/impacto-play/snake/cosmeticsMeta'
import type { SnakeCosmeticCategory } from '@/lib/impacto-play/snake/types'
import { SnakeCosmeticArtwork } from '@/components/impacto-play/snake/SnakeCosmeticArtwork'
import { PercentageAdjustControl } from './PercentageAdjustControl'
import { cn } from '@/lib/utils'

interface SnakeShopOverviewPanelProps {
  config: ImpactoPlayConfig
  onChange: (updater: (prev: ImpactoPlayConfig) => ImpactoPlayConfig) => void
}

const CATEGORY_META: Record<SnakeCosmeticCategory, { label: string; badgeClass: string }> = {
  skin: { label: 'Skin 3D', badgeClass: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200' },
  head: { label: 'Cabeça', badgeClass: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200' },
  hat: { label: 'Acessório', badgeClass: 'bg-amber-500/15 border-amber-400/35 text-amber-200' },
  trail: { label: 'Rastro Turbo', badgeClass: 'bg-violet-500/15 border-violet-400/35 text-violet-200' },
}

export const SnakeShopOverviewPanel: React.FC<SnakeShopOverviewPanelProps> = ({
  config,
  onChange,
}) => {
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState<'all' | SnakeCosmeticCategory>('all')
  const [rarityFilter, setRarityFilter] = useState<'all' | SnakeRarity>('all')

  const adjustPct = config.rules.snakeShopPriceAdjustPct
  const shopEnabled = config.rules.snakeShopEnabled

  const catalog = useMemo(() => buildSnakeCatalog(adjustPct), [adjustPct])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return catalog.filter(item => {
      if (catFilter !== 'all' && item.category !== catFilter) return false
      if (rarityFilter !== 'all' && item.rarity !== rarityFilter) return false
      if (q) {
        return (
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [catalog, catFilter, rarityFilter, search])

  const stats = useMemo(() => {
    const paid = catalog.filter(c => !c.isFree)
    const free = catalog.length - paid.length
    return {
      total: catalog.length,
      paid: paid.length,
      free,
      skins: catalog.filter(c => c.category === 'skin').length,
      heads: catalog.filter(c => c.category === 'head').length,
      hats: catalog.filter(c => c.category === 'hat').length,
      trails: catalog.filter(c => c.category === 'trail').length,
    }
  }, [catalog])

  return (
    <div className="space-y-6">
      {/* Controls & Pricing */}
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-5 border border-emerald-400/25">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
              <ShoppingBag size={18} className="text-emerald-300" />
              Garagem &amp; Loja do IMPACTO - Snake ({stats.total} Cosméticos)
            </h2>
            <p className="text-xs text-slate-300">
              Controle a liberação de compras e crie promoções (%) específicas para Skins 3D, Cabeças, Acessórios e Rastros Turbo do Snake.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/90 border border-white/15 cursor-pointer">
              <input
                type="checkbox"
                checked={shopEnabled}
                onChange={e =>
                  onChange(prev => ({
                    ...prev,
                    rules: { ...prev.rules, snakeShopEnabled: e.target.checked },
                  }))
                }
                className="w-4 h-4 accent-emerald-400 cursor-pointer"
              />
              <span className="text-xs font-black text-white">
                {shopEnabled ? 'Loja Snake Aberta' : 'Loja Snake Pausada'}
              </span>
            </label>

            <Link
              href="/impacto-play/snake?tab=personalizar"
              className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 text-xs font-black inline-flex items-center gap-1.5 transition-colors"
            >
              <span>Ver no Jogo</span>
              <ExternalLink size={13} />
            </Link>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            { label: 'Total Catálogo', value: stats.total, color: 'text-white' },
            { label: 'Skins 3D', value: stats.skins, color: 'text-cyan-300' },
            { label: 'Cabeças', value: stats.heads, color: 'text-emerald-300' },
            { label: 'Acessórios', value: stats.hats, color: 'text-amber-300' },
            { label: 'Rastros Turbo', value: stats.trails, color: 'text-violet-300' },
            { label: 'Grátis / Pagos', value: `${stats.free} / ${stats.paid}`, color: 'text-pink-300' },
          ].map(k => (
            <div key={k.label} className="play-subcard rounded-2xl p-3 text-center border border-white/10">
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{k.label}</div>
              <div className={`text-base font-black tabular-nums mt-0.5 ${k.color}`}>{k.value}</div>
            </div>
          ))}
        </div>

        <PercentageAdjustControl
          label="Ajuste de Preços da Garagem Snake (%)"
          description={`Aplica desconto ou acréscimo em todos os itens pagos da Garagem Snake em tempo real. Atual: ${formatAdjustmentLabel(adjustPct)}.`}
          value={adjustPct}
          min={MIN_SHOP_ADJUST_PCT}
          max={MAX_SHOP_ADJUST_PCT}
          presets={[-50, -30, -15, 0, 25, 50, 100]}
          accentColor="#34d399"
          onChange={next =>
            onChange(prev => ({
              ...prev,
              rules: { ...prev.rules, snakeShopPriceAdjustPct: next },
            }))
          }
        />
      </section>

      {/* Catalog Inspector */}
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-white play-display flex items-center gap-2">
              <Sparkles size={16} className="text-cyan-300" />
              Catálogo Visual &amp; Simulação de Preços ({filtered.length})
            </h3>
            <p className="text-xs text-slate-400">
              Confira os valores base e finais aplicados aos alunos após o ajuste percentual.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Buscar skin, cabeça, rastro..."
                className="rounded-xl pl-8 pr-3 py-2 text-xs font-semibold w-56"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {SNAKE_COSMETIC_TABS.map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCatFilter(tab.id)}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer transition-colors',
                  catFilter === tab.id
                    ? 'bg-emerald-500/25 border-emerald-400/55 text-white'
                    : 'bg-slate-950/60 border-white/10 text-slate-300 hover:text-white'
                )}
              >
                {tab.emoji} {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Filter size={12} className="text-slate-400 mr-0.5" />
            {SNAKE_RARITY_FILTER_OPTIONS.map(r => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRarityFilter(r.id)}
                className={cn(
                  'px-2.5 py-1 rounded-full text-[11px] font-bold border inline-flex items-center gap-1.5 cursor-pointer transition-colors',
                  rarityFilter === r.id
                    ? 'bg-white/15 border-white/45 text-white'
                    : 'bg-slate-950/60 border-white/10 text-slate-400 hover:text-white'
                )}
              >
                <span className={cn('w-1.5 h-1.5 rounded-full', r.dotClass)} />
                <span>{r.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[540px] overflow-y-auto pr-1">
          {filtered.map(item => {
            const rarity = SNAKE_RARITY_META[item.rarity]
            const catMeta = CATEGORY_META[item.category]
            const changed = !item.isFree && item.basePriceCoins !== item.priceCoins
            return (
              <div
                key={item.key}
                className="play-subcard rounded-2xl p-3 border border-white/10 flex items-center gap-3"
              >
                <div
                  className="w-16 h-12 rounded-xl border border-white/12 flex items-center justify-center overflow-hidden shrink-0"
                  style={{ background: rarity.spotlightBg }}
                >
                  <SnakeCosmeticArtwork item={item} animated={false} />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-black text-white truncate">{item.name}</span>
                    <span className={cn('px-1.5 py-0.5 rounded-full border text-[9px] font-black shrink-0', rarity.pillClass)}>
                      {rarity.label}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={cn('px-2 py-0.5 rounded-md border text-[10px] font-bold', catMeta.badgeClass)}>
                      {catMeta.label}
                    </span>
                    {item.isFree ? (
                      <span className="font-black text-emerald-300">Grátis</span>
                    ) : changed ? (
                      <span className="font-black tabular-nums">
                        <span className="text-slate-400 line-through mr-1">{item.basePriceCoins}</span>
                        <span className={item.priceCoins < item.basePriceCoins ? 'text-emerald-300' : 'text-amber-300'}>
                          {item.priceCoins} 🪙
                        </span>
                      </span>
                    ) : (
                      <span className="font-black text-amber-300 tabular-nums">{item.priceCoins} 🪙</span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}

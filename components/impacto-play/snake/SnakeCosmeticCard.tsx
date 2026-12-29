'use client'

import React, { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, Eye, Lock, ShoppingBag, Sparkles, X } from 'lucide-react'
import {
  SNAKE_RARITY_META,
  getPatternLabel,
  type SnakeCatalogItem,
} from '@/lib/impacto-play/snake/cosmeticsMeta'
import { SnakeCosmeticArtwork } from '@/components/impacto-play/snake/SnakeCosmeticArtwork'
import { cn } from '@/lib/utils'

interface SnakeCosmeticCardProps {
  item: SnakeCatalogItem
  avatarUrl?: string
  activeSkinId?: string
  isOwned: boolean
  isEquipped: boolean
  isPreviewed: boolean
  isReadOnly: boolean
  shopEnabled?: boolean
  canAfford: boolean
  busy: boolean
  index?: number
  onPreview: (item: SnakeCatalogItem) => void
  onEquip: (item: SnakeCatalogItem) => void
  onUnequipHat?: () => void
  onRequestBuy: (item: SnakeCatalogItem) => void
}

export const SnakeCosmeticCard: React.FC<SnakeCosmeticCardProps> = React.memo(({
  item,
  avatarUrl,
  activeSkinId,
  isOwned,
  isEquipped,
  isPreviewed,
  isReadOnly,
  shopEnabled = true,
  canAfford,
  busy,
  index = 0,
  onPreview,
  onEquip,
  onUnequipHat,
  onRequestBuy,
}) => {
  const reducedMotion = useReducedMotion()
  const [isHovered, setIsHovered] = useState(false)
  const rarity = SNAKE_RARITY_META[item.rarity]
  const isRemovableHat = item.category === 'hat' && item.id !== 'none'

  return (
    <motion.article
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: Math.min(index * 0.022, 0.18), ease: 'easeOut' }}
      className={cn(
        'play-shop-card play-card group rounded-2xl sm:rounded-3xl p-2.5 sm:p-3.5 flex flex-col justify-between gap-2 sm:gap-2.5 border transition-all duration-200',
        item.rarity === 'legendary' && 'play-power-sheen',
        isPreviewed
          ? 'border-cyan-400 ring-2 ring-cyan-400/35 shadow-[0_14px_38px_-12px_rgba(34,211,238,0.45)]'
          : isEquipped
            ? 'border-emerald-400/55 shadow-[0_12px_30px_-14px_rgba(16,185,129,0.35)]'
            : rarity.cardBorderClass
      )}
    >
      {/* Visual Preview Spotlight Container */}
      <div
        className="relative aspect-[4/3] w-full rounded-xl sm:rounded-2xl border border-white/10 flex items-center justify-center overflow-hidden p-1.5"
        style={{ background: rarity.spotlightBg }}
      >
        {/* Top Row: Optional Pattern / Trail Swatches (left) + Rarity Pill (right) */}
        <div className="absolute top-1.5 inset-x-1.5 z-10 flex items-center justify-between gap-1 pointer-events-none">
          {item.category === 'skin' && item.skinDef ? (
            <span className="min-w-0 truncate px-1.5 py-[3px] rounded-full bg-slate-950/88 border border-white/12 text-[8.5px] font-extrabold text-slate-200 leading-none">
              {getPatternLabel(item.skinDef.pattern)}
            </span>
          ) : item.category === 'trail' && item.colors ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-[4px] rounded-full bg-slate-950/88 border border-white/12 shrink-0">
              {item.colors.slice(0, 4).map(c => (
                <span
                  key={c}
                  className="w-2 h-2 rounded-full border border-white/30"
                  style={{ backgroundColor: c }}
                />
              ))}
            </span>
          ) : (
            <span />
          )}

          <span
            className={cn(
              'shrink-0 inline-flex items-center gap-1 px-1.5 py-[3px] rounded-full border text-[8.5px] sm:text-[9px] font-extrabold uppercase tracking-wide leading-none',
              rarity.pillClass
            )}
          >
            <span aria-hidden="true" className="text-[8px]">
              {rarity.symbol}
            </span>
            <span>{rarity.label}</span>
          </span>
        </div>

        {/* Bottom-left Status Badge */}
        {(isEquipped || isPreviewed || item.isFree) && (
          <div className="absolute bottom-1.5 left-1.5 z-10 flex items-center gap-1 pointer-events-none">
            {isEquipped ? (
              <span className="inline-flex items-center gap-1 px-2 py-[3px] rounded-full bg-emerald-500/95 text-slate-950 text-[10px] font-black leading-none shadow-md">
                <Check size={10} strokeWidth={3} /> Em uso
              </span>
            ) : isPreviewed ? (
              <span className="inline-flex items-center gap-1 px-2 py-[3px] rounded-full bg-cyan-400/95 text-slate-950 text-[10px] font-black leading-none shadow-md">
                <Eye size={10} /> No palco
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-[3px] rounded-full bg-cyan-400/95 text-slate-950 text-[10px] font-black leading-none shadow-md">
                Grátis
              </span>
            )}
          </div>
        )}

        {/* Authentic Procedural Snake Renderer Preview */}
        <SnakeCosmeticArtwork
          item={item}
          avatarUrl={avatarUrl}
          activeSkinId={activeSkinId}
          animated={isHovered}
        />
      </div>

      {/* Header + Description with Stretched Preview Trigger */}
      <div className="space-y-1 min-w-0">
        <h3 className="text-xs sm:text-sm font-black text-white leading-snug">
          <button
            type="button"
            onClick={() => onPreview(item)}
            className="play-card-preview-trigger text-left w-full rounded-md focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2 cursor-pointer"
          >
            {item.name}
          </button>
        </h3>
        <p className="text-[11px] sm:text-xs text-slate-300 leading-snug line-clamp-2">
          {item.description}
        </p>
      </div>

      {/* Footer Action */}
      <footer>
        {isReadOnly ? (
          <div className="w-full py-2 px-3 rounded-xl bg-white/5 border border-white/10 text-slate-300 text-xs font-bold flex items-center justify-center gap-1.5">
            <Eye size={13} className="text-cyan-300" />
            <span>{isEquipped ? 'Em uso pelo aluno' : 'Toque para prévia'}</span>
          </div>
        ) : isEquipped ? (
          <div className="flex items-center gap-1.5 w-full min-w-0">
            <div className="flex-1 min-w-0 min-h-9 py-1.5 px-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-black flex items-center justify-center gap-1">
              <Check size={13} className="shrink-0" />
              <span className="truncate">Equipado</span>
            </div>
            {isRemovableHat && onUnequipHat && (
              <button
                type="button"
                disabled={busy}
                onClick={onUnequipHat}
                aria-label={`Remover ${item.name}`}
                className="shrink-0 min-h-9 px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/28 border border-rose-400/40 text-rose-200 text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
              >
                <X size={13} className="shrink-0" />
                <span className="hidden sm:inline">Tirar</span>
              </button>
            )}
          </div>
        ) : isOwned ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onEquip(item)}
            className="w-full min-h-9 py-2 px-3 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 border border-cyan-300/35 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-md shadow-cyan-950/50 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50"
          >
            <Sparkles size={13} />
            <span>{busy ? 'Aplicando...' : 'Equipar'}</span>
          </button>
        ) : !shopEnabled ? (
          <div className="w-full min-h-9 py-2 px-3 rounded-xl bg-rose-500/10 border border-rose-400/25 text-rose-200 text-xs font-bold flex items-center justify-center gap-1.5">
            <Lock size={12} className="shrink-0" />
            <span className="truncate">Loja pausada ({item.priceCoins} 🪙)</span>
          </div>
        ) : canAfford ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onRequestBuy(item)}
            className="w-full min-h-9 py-2 px-2.5 rounded-xl bg-gradient-to-r from-amber-500/25 to-orange-500/20 hover:from-amber-500/40 hover:to-orange-500/35 border border-amber-400/55 text-amber-200 text-[11px] sm:text-xs font-black flex items-center justify-center gap-1 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50"
          >
            <ShoppingBag size={12} className="text-amber-300 shrink-0" />
            {busy ? (
              <span>Comprando...</span>
            ) : (
              <>
                <span className="truncate">Comprar</span>
                <span className="shrink-0 tabular-nums">• {item.priceCoins} 🪙</span>
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onRequestBuy(item)}
            className="w-full min-h-9 py-2 px-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800/90 border border-white/15 text-slate-300 text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors"
          >
            <Lock size={11} className="text-amber-400 shrink-0" />
            <span className="shrink-0 tabular-nums">{item.priceCoins} 🪙</span>
            <span className="truncate">• Bloqueado</span>
          </button>
        )}
      </footer>
    </motion.article>
  )
})

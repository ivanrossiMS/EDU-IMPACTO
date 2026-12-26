'use client'

import React from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, Eye, Lock, Plus, ShoppingBag, Sparkles, X } from 'lucide-react'
import {
  RARITY_META,
  bustLocalAsset,
  normalizeRarity,
  type AvatarCatalogItem,
} from '@/lib/impacto-play/avatarStudioMeta'
import { cn } from '@/lib/utils'

interface ShopItemCardProps {
  item: AvatarCatalogItem
  isOwned: boolean
  isEquipped: boolean
  isPreviewed: boolean
  isReadOnly: boolean
  canAfford: boolean
  busy: boolean
  index?: number
  onPreview: (item: AvatarCatalogItem) => void
  onEquip: (item: AvatarCatalogItem) => void
  onUnequip: (item: AvatarCatalogItem) => void
  onRequestBuy: (item: AvatarCatalogItem) => void
}

export const ShopItemCard: React.FC<ShopItemCardProps> = ({
  item,
  isOwned,
  isEquipped,
  isPreviewed,
  isReadOnly,
  canAfford,
  busy,
  index = 0,
  onPreview,
  onEquip,
  onUnequip,
  onRequestBuy,
}) => {
  const reducedMotion = useReducedMotion()
  const rarityKey = normalizeRarity(item.rarity)
  const rarity = RARITY_META[rarityKey]
  const resolvedSrc = bustLocalAsset(item.asset_url)
  const isRemovableLayer = item.type !== 'avatar'

  return (
    <motion.article
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: Math.min(index * 0.025, 0.18), ease: 'easeOut' }}
      className={cn(
        'play-shop-card play-card group rounded-2xl sm:rounded-3xl p-2.5 sm:p-3.5 flex flex-col justify-between gap-2 sm:gap-2.5 border transition-all duration-200',
        rarityKey === 'legendary' && 'play-power-sheen',
        isPreviewed
          ? 'border-violet-400 ring-2 ring-violet-400/35 shadow-[0_14px_38px_-12px_rgba(139,92,246,0.45)]'
          : isEquipped
            ? 'border-emerald-400/55 shadow-[0_12px_30px_-14px_rgba(16,185,129,0.35)]'
            : rarity.cardBorderClass
      )}
    >
      {/* Visual Preview Container */}
      <div
        className={cn(
          'relative aspect-[4/3] w-full rounded-xl sm:rounded-2xl border border-white/10 flex items-center justify-center overflow-hidden',
          item.type === 'background' ? 'p-0' : 'p-3'
        )}
        style={{ background: item.type === 'background' ? '#090d20' : rarity.spotlightBg }}
      >
        {/* Top-right Rarity Pill (compact) */}
        <span
          className={cn(
            'absolute top-1.5 right-1.5 z-10 inline-flex items-center gap-1 px-1.5 py-[3px] rounded-full border text-[8.5px] sm:text-[9px] font-extrabold uppercase tracking-wide leading-none backdrop-blur-sm pointer-events-none',
            rarity.pillClass
          )}
        >
          <span aria-hidden="true" className="text-[8px]">{rarity.symbol}</span>
          <span>{rarity.label}</span>
        </span>

        {/* Bottom-left Status Badge */}
        {(isEquipped || isPreviewed || item.is_free) && (
          <div className="absolute bottom-1.5 left-1.5 z-10 flex items-center gap-1 pointer-events-none">
            {isEquipped ? (
              <span className="inline-flex items-center gap-1 px-2 py-[3px] rounded-full bg-emerald-500/95 text-slate-950 text-[10px] font-black leading-none shadow-md">
                <Check size={10} strokeWidth={3} /> Em uso
              </span>
            ) : isPreviewed ? (
              <span className="inline-flex items-center gap-1 px-2 py-[3px] rounded-full bg-violet-500/95 text-white text-[10px] font-black leading-none shadow-md">
                <Eye size={10} /> No palco
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-[3px] rounded-full bg-cyan-400/95 text-slate-950 text-[10px] font-black leading-none shadow-md">
                Grátis
              </span>
            )}
          </div>
        )}

        {/* Item Artwork by Type */}
        {item.type === 'background' ? (
          <>
            <img
              src={resolvedSrc}
              alt={item.name}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent pointer-events-none"
            />
          </>
        ) : item.type === 'border' ? (
          <div className="relative w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center">
            <div
              aria-hidden="true"
              className="w-[74%] h-[74%] rounded-2xl bg-slate-900/80 border border-white/10 flex items-center justify-center text-2xl opacity-45"
            >
              🐾
            </div>
            <img
              src={resolvedSrc}
              alt={item.name}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 w-full h-full object-contain drop-shadow-[0_8px_16px_rgba(0,0,0,0.65)] transition-transform duration-300 group-hover:scale-105"
            />
          </div>
        ) : (
          <img
            src={resolvedSrc}
            alt={item.name}
            loading="lazy"
            decoding="async"
            className={cn(
              'max-h-full max-w-full object-contain drop-shadow-[0_12px_18px_rgba(0,0,0,0.58)] transition-transform duration-300 motion-safe:group-hover:scale-[1.08] motion-safe:group-hover:-translate-y-1',
              item.type === 'sticker' && 'w-28 h-28 sm:w-32 sm:h-32'
            )}
          />
        )}
      </div>

      {/* Header + Description with Stretched Preview Trigger */}
      <div className="space-y-1 min-w-0">
        <h3 className="text-sm font-black text-white leading-snug">
          <button
            type="button"
            onClick={() => onPreview(item)}
            className="play-card-preview-trigger text-left w-full rounded-md focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2 cursor-pointer"
          >
            {item.name}
          </button>
        </h3>
        <p className="text-xs text-slate-300 leading-snug line-clamp-2">{item.description}</p>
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
            {isRemovableLayer && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onUnequip(item)}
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
            className="w-full min-h-9 py-2 px-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 border border-violet-300/35 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-md shadow-violet-950/50 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50"
          >
            {item.type === 'sticker' ? <Plus size={14} /> : <Sparkles size={13} />}
            <span>{busy ? 'Aplicando...' : item.type === 'sticker' ? 'Colar Sticker' : 'Equipar'}</span>
          </button>
        ) : canAfford ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onRequestBuy(item)}
            className="w-full min-h-9 py-2 px-3 rounded-xl bg-gradient-to-r from-amber-500/25 to-orange-500/20 hover:from-amber-500/40 hover:to-orange-500/35 border border-amber-400/55 text-amber-200 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50"
          >
            <ShoppingBag size={13} className="text-amber-300" />
            <span>
              {busy ? 'Comprando...' : 'Desbloquear • '}
              {!busy && item.base_price_coins && item.base_price_coins > item.price_coins && (
                <span className="line-through opacity-60 mr-1">{item.base_price_coins}</span>
              )}
              {!busy && `${item.price_coins} 🪙`}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onRequestBuy(item)}
            className="w-full min-h-9 py-2 px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800/90 border border-white/15 text-slate-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Lock size={12} className="text-amber-400" />
            <span>
              {item.base_price_coins && item.base_price_coins > item.price_coins && (
                <span className="line-through opacity-60 mr-1">{item.base_price_coins}</span>
              )}
              {item.price_coins} 🪙 • Bloqueado
            </span>
          </button>
        )}
      </footer>
    </motion.article>
  )
}

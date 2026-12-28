'use client'

import React from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, Eye, Lock, Play, ShoppingBag, Sparkles, X } from 'lucide-react'
import type { PassivePowerDefinition, PassivePowerId } from '@/lib/impacto-play/passivePowers'
import { PassiveSignatureEmblem } from '@/components/impacto-play/PassivePowerBadges'
import { cn } from '@/lib/utils'

export interface ShopPassiveItem extends PassivePowerDefinition {
  base_price_coins: number
  price_coins: number
}

interface PassivePowerShopCardProps {
  item: ShopPassiveItem
  index?: number
  isOwned: boolean
  isEquipped: boolean
  isReadOnly: boolean
  passivesEnabled: boolean
  canAfford: boolean
  busy: boolean
  onEquip: (id: PassivePowerId) => void
  onUnequip: (id: PassivePowerId) => void
  onRequestBuy: (item: ShopPassiveItem) => void
  onPreviewAnimation: (id: PassivePowerId) => void
}

export const PassivePowerShopCard: React.FC<PassivePowerShopCardProps> = ({
  item,
  index = 0,
  isOwned,
  isEquipped,
  isReadOnly,
  passivesEnabled,
  canAfford,
  busy,
  onEquip,
  onUnequip,
  onRequestBuy,
  onPreviewAnimation,
}) => {
  const reducedMotion = useReducedMotion()

  return (
    <motion.article
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: Math.min(index * 0.025, 0.18), ease: 'easeOut' }}
      className={cn(
        'play-shop-card play-card play-power-sheen group rounded-2xl sm:rounded-3xl p-3 sm:p-4 flex flex-col justify-between gap-2.5 border transition-all duration-200',
        isEquipped
          ? 'border-emerald-400/75 shadow-[0_14px_38px_-12px_rgba(16,185,129,0.45)]'
          : 'border-amber-400/45 hover:border-amber-300/85 hover:shadow-[0_18px_42px_-12px_rgba(251,191,36,0.42)]'
      )}
    >
      {/* Visual Spotlight Header */}
      <div
        className="relative aspect-[4/3] w-full rounded-xl sm:rounded-2xl border border-white/12 flex flex-col items-center justify-center overflow-hidden p-3"
        style={{
          background: `radial-gradient(circle at 50% 42%, ${item.color}36 0%, rgba(15, 23, 42, 0.94) 74%)`,
        }}
      >
        {/* Top-left Trigger Tag */}
        <span className="absolute top-1.5 left-1.5 z-10 inline-flex items-center gap-1 px-2 py-[3px] rounded-full bg-slate-950/85 border border-white/15 text-[9px] font-extrabold text-cyan-200 backdrop-blur-sm">
          {item.triggerLabel}
        </span>

        {/* Top-right Legendary Pill */}
        <span className="absolute top-1.5 right-1.5 z-10 inline-flex items-center gap-1 px-1.5 py-[3px] rounded-full border bg-amber-500/25 border-amber-300/65 text-amber-200 text-[9px] font-extrabold uppercase tracking-wide leading-none backdrop-blur-sm">
          <span>👑</span>
          <span>Lendário</span>
        </span>

        {/* Emblem */}
        <div className="relative transition-transform duration-300 motion-safe:group-hover:scale-110">
          <PassiveSignatureEmblem passiveId={item.id} size="shop" />
        </div>

        {/* Bottom-left Equipped Status + Bottom-right Preview Animation */}
        <div className="absolute bottom-1.5 left-1.5 right-1.5 z-10 flex items-center justify-between gap-1">
          {isEquipped ? (
            <span className="inline-flex items-center gap-1 px-2 py-[3px] rounded-full bg-emerald-500/95 text-slate-950 text-[10px] font-black leading-none shadow-md">
              <Check size={10} strokeWidth={3} /> Ativo na Capivara
            </span>
          ) : isOwned ? (
            <span className="inline-flex items-center gap-1 px-2 py-[3px] rounded-full bg-violet-500/90 text-white text-[10px] font-black leading-none shadow-md">
              Desbloqueado
            </span>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={() => onPreviewAnimation(item.id)}
            title={`Testar animação em tela cheia de ${item.name}`}
            aria-label={`Testar animação de ${item.name}`}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-slate-950/85 hover:bg-amber-500/25 border border-amber-300/45 text-amber-200 text-[9.5px] font-black cursor-pointer transition-colors"
          >
            <Play size={9} className="fill-current" /> Ver VFX
          </button>
        </div>
      </div>

      {/* Title & Rule */}
      <div className="space-y-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black text-white leading-snug truncate">
            {item.emoji} {item.name}
          </h3>
        </div>
        <p className="text-xs text-slate-300 leading-snug line-clamp-3">{item.description}</p>
      </div>

      {/* Action Footer */}
      <footer>
        {isReadOnly ? (
          <div className="w-full py-2 px-3 rounded-xl bg-white/5 border border-white/10 text-slate-300 text-xs font-bold flex items-center justify-center gap-1.5">
            <Eye size={13} className="text-cyan-300" />
            <span>{isEquipped ? 'Ativo no aluno' : isOwned ? 'Desbloqueado' : 'Bloqueado'}</span>
          </div>
        ) : isEquipped ? (
          <div className="flex items-center gap-1.5 w-full min-w-0">
            <div className="flex-1 min-w-0 min-h-9 py-1.5 px-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-xs font-black flex items-center justify-center gap-1">
              <Check size={13} className="shrink-0" />
              <span className="truncate">Ativo</span>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => onUnequip(item.id)}
              aria-label={`Desativar ${item.name}`}
              className="shrink-0 min-h-9 px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/28 border border-rose-400/40 text-rose-200 text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
            >
              <X size={13} className="shrink-0" />
              <span className="hidden sm:inline">Desativar</span>
            </button>
          </div>
        ) : isOwned ? (
          <button
            type="button"
            disabled={busy || !passivesEnabled}
            onClick={() => onEquip(item.id)}
            className="w-full min-h-9 py-2 px-3 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-pink-500 hover:brightness-110 border border-amber-300/45 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-md cursor-pointer transition-all active:scale-[0.98] disabled:opacity-45"
          >
            <Sparkles size={13} />
            <span>
              {!passivesEnabled
                ? 'Pausado pela escola'
                : busy
                  ? 'Ativando...'
                  : 'Ativar na Capivara'}
            </span>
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
              {busy
                ? 'Comprando...'
                : item.price_coins <= 0
                  ? 'Grátis • Desbloquear'
                  : 'Desbloquear • '}
              {!busy && item.price_coins > 0 && item.base_price_coins > item.price_coins && (
                <span className="line-through opacity-60 mr-1">{item.base_price_coins}</span>
              )}
              {!busy && item.price_coins > 0 && `${item.price_coins} 🪙`}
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
              {item.base_price_coins > item.price_coins && (
                <span className="line-through opacity-60 mr-1">{item.base_price_coins}</span>
              )}
              {item.price_coins} 🪙 • Caixa ou Loja
            </span>
          </button>
        )}
      </footer>
    </motion.article>
  )
}

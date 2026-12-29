'use client'

import React from 'react'
import Link from 'next/link'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Check,
  Dices,
  Eye,
  Lock,
  Maximize2,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { PassiveSignatureEmblem } from '@/components/impacto-play/PassivePowerBadges'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import {
  RARITY_META,
  STAGE_VIBES,
  bustLocalAsset,
  getHighestRarity,
  type AvatarCatalogItem,
  type AvatarProfile,
  type AvatarStageDraft,
  type ComboPlan,
} from '@/lib/impacto-play/avatarStudioMeta'
import { PASSIVE_POWERS_CATALOG, type PassivePowerId } from '@/lib/impacto-play/passivePowers'
import { DEFAULT_EQUIPPED_STICKERS } from '@/lib/impacto-play/playConfig'
import { cn } from '@/lib/utils'

interface StudioHeroStageProps {
  profile: AvatarProfile
  catalog: AvatarCatalogItem[]
  draft: AvatarStageDraft
  comboPlan: ComboPlan
  equippedPassiveIds?: PassivePowerId[]
  passivePowersEnabled?: boolean
  maxActivePassivePowers?: number
  maxEquippedStickers?: number
  isReadOnly: boolean
  busyCombo: boolean
  alunoId?: string
  onRandomize: () => void
  onResetDraft: () => void
  onOpenShowcase: () => void
  onSelectCategoryTab: (tab: 'avatar' | 'background' | 'border' | 'sticker' | 'passive') => void
  onClearLayer: (layer: 'background' | 'border') => void
  onRemoveSticker: (stickerUrl: string) => void
  onUnequipPassive?: (passiveId: PassivePowerId) => void
  onApplyOrUnlockCombo: () => void
}

export const StudioHeroStage: React.FC<StudioHeroStageProps> = ({
  profile,
  catalog,
  draft,
  comboPlan,
  equippedPassiveIds = [],
  passivePowersEnabled = true,
  maxActivePassivePowers = 2,
  maxEquippedStickers = DEFAULT_EQUIPPED_STICKERS,
  isReadOnly,
  busyCombo,
  alunoId,
  onRandomize,
  onResetDraft,
  onOpenShowcase,
  onSelectCategoryTab,
  onClearLayer,
  onRemoveSticker,
  onUnequipPassive,
  onApplyOrUnlockCombo,
}) => {
  const reducedMotion = useReducedMotion()
  const { withPlayContext } = usePlayContextParams()
  const activeVibe = STAGE_VIBES[0]

  const itemByUrl = new Map(catalog.map(c => [c.asset_url, c]))
  const currentAvatarItem = itemByUrl.get(draft.avatarUrl)
  const currentBgItem = draft.backgroundUrl ? itemByUrl.get(draft.backgroundUrl) : undefined
  const currentBorderItem = draft.borderUrl ? itemByUrl.get(draft.borderUrl) : undefined
  const currentStickerItems = draft.stickerUrls.map(url => itemByUrl.get(url))

  const stageRarity = getHighestRarity([
    currentAvatarItem,
    currentBgItem,
    currentBorderItem,
    ...currentStickerItems,
  ])
  const stageRarityMeta = RARITY_META[stageRarity]

  const canAffordCombo = (profile.coins || 0) >= comboPlan.totalCost
  const missingCoins = Math.max(0, comboPlan.totalCost - (profile.coins || 0))
  const soloHref = withPlayContext('/impacto-play/solo', alunoId)

  return (
    <aside className="xl:sticky xl:top-6 space-y-4">
      <div className="play-card rounded-[2rem] p-5 sm:p-6 relative overflow-hidden border border-white/15">
        {/* Stage Ambient Lighting */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none transition-all duration-500"
          style={{ background: activeVibe.backdropStyle }}
        />

        <div className="relative z-10 space-y-5">
          {/* Top Stage Controls & Live Status Pill */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            {comboPlan.hasChanges ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/25 border border-violet-300/50 text-violet-100 text-[10px] font-black uppercase tracking-wider">
                <Eye size={12} /> Prévia ao Vivo
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[10px] font-black uppercase tracking-wider">
                <Check size={12} /> Visual Equipado
              </span>
            )}

            <div className="flex items-center gap-1.5 ml-auto">
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={onRandomize}
                  className="px-3 py-1.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-black text-slate-100 inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
                >
                  <Dices size={14} className="text-cyan-300" />
                  <span>Sortear</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenShowcase}
                aria-label="Abrir Modo Vitrine em tela cheia"
                className="px-3 py-1.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-black text-slate-100 inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
              >
                <Maximize2 size={13} className="text-violet-300" />
                <span>Vitrine</span>
              </button>
            </div>
          </div>

          {/* 3D Avatar Centerpiece + Volumetric Aura + Pedestal */}
          <div className="relative flex flex-col items-center justify-center pt-1 pb-2">
            {!reducedMotion && (
              <div
                aria-hidden="true"
                className="play-spin-slow absolute w-64 h-64 rounded-full opacity-40 blur-md pointer-events-none"
                style={{
                  background: `conic-gradient(from 0deg, transparent, ${stageRarityMeta.auraHex}66, transparent, ${stageRarityMeta.secondaryHex}66, transparent)`,
                }}
              />
            )}

            <div className="relative z-10">
              <AvatarComposer
                avatarUrl={draft.avatarUrl}
                backgroundUrl={draft.backgroundUrl}
                borderUrl={draft.borderUrl}
                stickerUrls={draft.stickerUrls}
                maxStickers={maxEquippedStickers}
                passivePowerIds={passivePowersEnabled ? equippedPassiveIds : []}
                size="2xl"
                isFloating
                interactiveGlow
              />
            </div>

            {/* Glowing Holographic Pedestal Base */}
            <div
              aria-hidden="true"
              className="play-pedestal-pulse mt-3 w-48 h-4 rounded-full blur-sm pointer-events-none"
              style={{
                background: `radial-gradient(ellipse at center, ${stageRarityMeta.auraHex}70 0%, transparent 72%)`,
              }}
            />
          </div>

          {/* Nameplate & Rarity */}
          <div className="text-center space-y-2">
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <span
                className={cn(
                  'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider',
                  stageRarityMeta.pillClass
                )}
              >
                <span>{stageRarityMeta.symbol}</span>
                <span>{stageRarityMeta.label}</span>
              </span>
              <TierBadge wins={profile.total_wins ?? profile.duel_wins ?? 0} size="xs" />
            </div>
            <h2 className="text-xl font-black text-white play-display leading-tight">
              {currentAvatarItem?.name || 'Capy Clássica'}
            </h2>
            <p className="text-xs text-slate-300 leading-snug">
              {currentAvatarItem?.description || 'Passe o mouse ou toque para girar sua Capivara em 3D!'}
            </p>
          </div>

          {/* 4-Layer Studio Inspector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-slate-300 px-0.5">
              <span>Camadas no Palco</span>
              <span>
                {maxEquippedStickers > 0
                  ? `Stickers: ${draft.stickerUrls.length}/${maxEquippedStickers}`
                  : 'Stickers: Pausados'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {/* Slot 1: Capivara */}
              <button
                type="button"
                onClick={() => onSelectCategoryTab('avatar')}
                className="rounded-2xl bg-slate-950/75 hover:bg-slate-900/90 border border-white/12 p-2.5 text-left transition-colors cursor-pointer space-y-1.5"
              >
                <span className="text-[10px] font-extrabold uppercase text-slate-400 block">Capivara</span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <img
                    src={bustLocalAsset(draft.avatarUrl)}
                    alt=""
                    className="w-7 h-7 rounded-lg object-contain bg-slate-900 shrink-0"
                  />
                  <span className="text-[11px] font-bold text-white truncate">
                    {currentAvatarItem?.name.replace(/^Capy\s+/i, '') || 'Padrão'}
                  </span>
                </div>
              </button>

              {/* Slot 2: Fundo */}
              <div className="rounded-2xl bg-slate-950/75 border border-white/12 p-2.5 flex flex-col justify-between gap-1.5 relative">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400">Fundo</span>
                  {draft.backgroundUrl && !isReadOnly && (
                    <button
                      type="button"
                      onClick={() => onClearLayer('background')}
                      aria-label="Remover fundo do palco"
                      className="w-4 h-4 rounded-full bg-white/10 hover:bg-rose-500/40 text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      <X size={10} />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectCategoryTab('background')}
                  className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                >
                  {draft.backgroundUrl ? (
                    <img
                      src={bustLocalAsset(draft.backgroundUrl)}
                      alt=""
                      className="w-7 h-7 rounded-lg object-cover border border-white/15 shrink-0"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded-lg bg-white/5 border border-dashed border-white/20 flex items-center justify-center text-xs shrink-0">
                      🌌
                    </span>
                  )}
                  <span className="text-[11px] font-bold text-white truncate">
                    {currentBgItem?.name || 'Nenhum'}
                  </span>
                </button>
              </div>

              {/* Slot 3: Borda */}
              <div className="rounded-2xl bg-slate-950/75 border border-white/12 p-2.5 flex flex-col justify-between gap-1.5 relative">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400">Borda</span>
                  {draft.borderUrl && !isReadOnly && (
                    <button
                      type="button"
                      onClick={() => onClearLayer('border')}
                      aria-label="Remover borda do palco"
                      className="w-4 h-4 rounded-full bg-white/10 hover:bg-rose-500/40 text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      <X size={10} />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectCategoryTab('border')}
                  className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                >
                  {draft.borderUrl ? (
                    <img
                      src={bustLocalAsset(draft.borderUrl)}
                      alt=""
                      className="w-7 h-7 rounded-lg object-contain bg-slate-900 border border-white/15 shrink-0"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded-lg bg-white/5 border border-dashed border-white/20 flex items-center justify-center text-xs shrink-0">
                      🖼️
                    </span>
                  )}
                  <span className="text-[11px] font-bold text-white truncate">
                    {currentBorderItem?.name.replace(/^(Borda|Moldura)\s+(de\s+)?/i, '') || 'Nenhuma'}
                  </span>
                </button>
              </div>
            </div>

            {/* Active Stickers Strip */}
            <div className="rounded-2xl bg-slate-950/75 border border-white/12 p-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSelectCategoryTab('sticker')}
                className="text-[11px] font-extrabold text-slate-300 hover:text-white cursor-pointer shrink-0"
              >
                {maxEquippedStickers > 0
                  ? `✨ Stickers (${draft.stickerUrls.length}/${maxEquippedStickers})`
                  : '✨ Stickers (Pausados)'}
              </button>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                {maxEquippedStickers <= 0 ? (
                  <span className="text-[11px] text-slate-400 font-semibold">
                    Desativados pela coordenação
                  </span>
                ) : draft.stickerUrls.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => onSelectCategoryTab('sticker')}
                    className="text-[11px] text-slate-400 hover:text-cyan-300 cursor-pointer"
                  >
                    + Escolher adesivos
                  </button>
                ) : (
                  draft.stickerUrls.map(url => {
                    const st = itemByUrl.get(url)
                    return (
                      <span
                        key={url}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-white/8 border border-white/15 text-[11px] font-bold text-white"
                      >
                        <img src={bustLocalAsset(url)} alt="" className="w-4 h-4 object-contain" />
                        <span className="max-w-[72px] truncate hidden sm:inline">{st?.name || 'Sticker'}</span>
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => onRemoveSticker(url)}
                            aria-label={`Remover sticker ${st?.name || ''}`}
                            className="text-slate-300 hover:text-rose-300 cursor-pointer"
                          >
                            <X size={11} />
                          </button>
                        )}
                      </span>
                    )
                  })
                )}
              </div>
            </div>

            {/* Active Legendary Passive Powers Strip */}
            <div className="rounded-2xl bg-gradient-to-br from-amber-950/35 via-slate-950/85 to-slate-950/90 border border-amber-400/30 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectCategoryTab('passive')}
                  className="text-[11px] font-black text-amber-200 hover:text-amber-100 cursor-pointer inline-flex items-center gap-1"
                >
                  <span>⚡ Poderes Passivos ({passivePowersEnabled ? `${equippedPassiveIds.length}/${maxActivePassivePowers}` : 'Pausados'})</span>
                </button>
                <span className="text-[9.5px] font-bold text-slate-400">
                  Off na Arena Kahoot
                </span>
              </div>

              {!passivePowersEnabled ? (
                <div className="text-[11px] text-slate-400 font-semibold">
                  Poderes passivos desativados temporariamente pela coordenação.
                </div>
              ) : (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {equippedPassiveIds.map(pid => {
                    const pDef = PASSIVE_POWERS_CATALOG[pid]
                    if (!pDef) return null
                    return (
                      <span
                        key={pid}
                        title={`${pDef.emoji} ${pDef.name}: ${pDef.description}`}
                        className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-xl bg-amber-500/18 border border-amber-300/50 text-[11px] font-black text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.2)]"
                      >
                        <PassiveSignatureEmblem passiveId={pid} size="micro" />
                        <span>{pDef.name}</span>
                        {!isReadOnly && onUnequipPassive && (
                          <button
                            type="button"
                            onClick={() => onUnequipPassive(pid)}
                            aria-label={`Desativar poder passivo ${pDef.name}`}
                            className="text-amber-200/80 hover:text-rose-300 cursor-pointer ml-0.5"
                          >
                            <X size={11} />
                          </button>
                        )}
                      </span>
                    )
                  })}
                  {equippedPassiveIds.length < maxActivePassivePowers && (
                    <button
                      type="button"
                      onClick={() => onSelectCategoryTab('passive')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/6 hover:bg-amber-500/20 border border-dashed border-amber-300/40 text-[11px] font-bold text-amber-200 cursor-pointer transition-colors"
                    >
                      + Ativar Passivo
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Combo Save / Unlock Action Bar */}
          {!isReadOnly && comboPlan.hasChanges && (
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl bg-gradient-to-br from-violet-950/90 via-slate-950/95 to-indigo-950/90 border border-violet-400/45 p-3.5 space-y-2.5 shadow-lg"
            >
              {comboPlan.paidItems.length > 0 ? (
                <>
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-200">
                      {comboPlan.paidItems.length}{' '}
                      {comboPlan.paidItems.length === 1 ? 'novo item na prévia' : 'novos itens na prévia'}
                    </span>
                    <span className="font-black text-amber-300">{comboPlan.totalCost} 🪙</span>
                  </div>
                  <div className="flex gap-2">
                    {canAffordCombo ? (
                      <button
                        type="button"
                        disabled={busyCombo}
                        onClick={onApplyOrUnlockCombo}
                        className="flex-1 min-h-10 py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-lg cursor-pointer transition-all disabled:opacity-50"
                      >
                        <ShoppingBag size={14} />
                        <span>{busyCombo ? 'Processando...' : `Desbloquear & Equipar (${comboPlan.totalCost} 🪙)`}</span>
                      </button>
                    ) : (
                      <Link
                        href={soloHref}
                        className="flex-1 min-h-10 py-2.5 px-3 rounded-xl bg-slate-800/90 border border-amber-400/35 text-amber-200 font-black text-xs flex items-center justify-center gap-1.5 hover:bg-slate-800"
                      >
                        <Lock size={13} />
                        <span>Faltam {missingCoins} 🪙 • Ganhar jogando</span>
                      </Link>
                    )}
                    <button
                      type="button"
                      disabled={busyCombo}
                      onClick={onResetDraft}
                      aria-label="Desfazer prévia"
                      className="min-h-10 px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw size={13} />
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busyCombo}
                    onClick={onApplyOrUnlockCombo}
                    className="flex-1 min-h-10 py-2.5 px-3 rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-pink-600 hover:brightness-110 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-violet-950/50 cursor-pointer transition-all disabled:opacity-50"
                  >
                    <Sparkles size={14} />
                    <span>{busyCombo ? 'Salvando...' : 'Aplicar Visual na Capivara'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyCombo}
                    onClick={onResetDraft}
                    aria-label="Desfazer prévia"
                    className="min-h-10 px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw size={13} />
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </div>
      </div>
    </aside>
  )
}

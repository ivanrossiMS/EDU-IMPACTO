'use client'

import React, { useId, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Check,
  Dices,
  Eye,
  Flame,
  Lock,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import { SnakeLiveStageCanvas } from '@/components/impacto-play/snake/SnakeCosmeticArtwork'
import {
  SNAKE_RARITY_META,
  getHighestSnakeRarity,
  type SnakeCatalogItem,
  type SnakeComboPlan,
} from '@/lib/impacto-play/snake/cosmeticsMeta'
import { getSnakeWidthScale } from '@/lib/impacto-play/snake/physics'
import type { SnakeCosmeticCategory, SnakeCosmeticsSelection } from '@/lib/impacto-play/snake/types'
import { cn } from '@/lib/utils'

interface SnakeStudioStageProps {
  catalog: SnakeCatalogItem[]
  draft: SnakeCosmeticsSelection
  comboPlan: SnakeComboPlan
  avatarUrl?: string
  coins: number
  duelWins: number
  snakeWins: number
  bestMass: number
  isReadOnly: boolean
  busyCombo: boolean
  pausedExternal?: boolean
  onRandomize: () => void
  onResetDraft: () => void
  onOpenShowcase: () => void
  onSelectCategoryTab: (tab: SnakeCosmeticCategory) => void
  onClearHat: () => void
  onApplyOrUnlockCombo: () => void
  onGoToMissions: () => void
}

export const SnakeStudioStage: React.FC<SnakeStudioStageProps> = ({
  catalog,
  draft,
  comboPlan,
  avatarUrl,
  coins,
  duelWins,
  snakeWins,
  bestMass,
  isReadOnly,
  busyCombo,
  pausedExternal = false,
  onRandomize,
  onResetDraft,
  onOpenShowcase,
  onSelectCategoryTab,
  onClearHat,
  onApplyOrUnlockCombo,
  onGoToMissions,
}) => {
  const reducedMotion = useReducedMotion()
  const massSliderId = useId()
  const [previewMass, setPreviewMass] = useState(340)
  const [turboPreview, setTurboPreview] = useState(false)
  const [paused, setPaused] = useState(false)

  const byKey = new Map(catalog.map(c => [c.key, c]))
  const currentSkin = byKey.get(`skin:${draft.skinId}`)
  const currentHead = byKey.get(`head:${draft.headId}`)
  const currentHat = byKey.get(`hat:${draft.hatId}`)
  const currentTrail = byKey.get(`trail:${draft.trailId}`)

  const stageRarity = getHighestSnakeRarity([currentSkin, currentHead, currentHat, currentTrail])
  const stageRarityMeta = SNAKE_RARITY_META[stageRarity]

  const canAffordCombo = coins >= comboPlan.totalCost
  const missingCoins = Math.max(0, comboPlan.totalCost - coins)

  return (
    <aside className="xl:sticky xl:top-6 space-y-4">
      <div className="play-card rounded-[2rem] p-4 sm:p-6 relative overflow-hidden border border-white/15">
        {/* Stage Ambient Lighting reacting to highest rarity */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none transition-all duration-500"
          style={{
            background: `radial-gradient(circle at 50% 28%, ${stageRarityMeta.auraHex}2e 0%, rgba(15,23,42,0.5) 48%, rgba(6,9,24,0.96) 88%)`,
          }}
        />

        <div className="relative z-10 space-y-4 sm:space-y-5">
          {/* Top Stage Controls & Live Status Pill */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            {comboPlan.hasChanges ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/22 border border-cyan-300/50 text-cyan-100 text-[10px] font-black uppercase tracking-wider">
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

          {/* Live Snake Arena Viewport + Volumetric Aura + Pedestal */}
          <div className="relative flex flex-col items-center">
            {!reducedMotion && !pausedExternal && (
              <div
                aria-hidden="true"
                className="play-spin-slow absolute -top-2 w-60 h-60 rounded-full opacity-35 pointer-events-none"
                style={{
                  background: `conic-gradient(from 0deg, transparent, ${stageRarityMeta.auraHex}66, transparent, ${stageRarityMeta.secondaryHex}55, transparent)`,
                  maskImage: 'radial-gradient(circle, black 35%, transparent 72%)',
                  WebkitMaskImage: 'radial-gradient(circle, black 35%, transparent 72%)',
                }}
              />
            )}

            <div className="relative z-10 w-full rounded-2xl overflow-hidden border border-white/14 bg-slate-950/90 shadow-2xl">
              <SnakeLiveStageCanvas
                cosmetics={draft}
                avatarUrl={avatarUrl}
                mass={previewMass}
                turbo={turboPreview}
                paused={paused || pausedExternal}
                width={540}
                height={240}
                className="w-full h-44 sm:h-48 object-cover"
              />

              {/* Viewport Corner Quick Controls */}
              <div className="absolute bottom-2 inset-x-2 flex items-center justify-between gap-2 pointer-events-none">
                <button
                  type="button"
                  onClick={() => setTurboPreview(prev => !prev)}
                  aria-pressed={turboPreview}
                  className={cn(
                    'pointer-events-auto min-h-[30px] rounded-xl border px-2.5 py-1 text-[10px] font-black inline-flex items-center gap-1 backdrop-blur-md cursor-pointer transition-all',
                    turboPreview
                      ? 'bg-amber-500/30 border-amber-300/70 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.4)]'
                      : 'bg-slate-950/75 hover:bg-slate-900 border-white/15 text-slate-200'
                  )}
                >
                  <Flame size={11} className={turboPreview ? 'text-amber-300' : 'text-cyan-300'} />
                  <span>{turboPreview ? 'Turbo ON' : 'Testar Turbo'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaused(prev => !prev)}
                  aria-label={paused ? 'Reproduzir animação' : 'Pausar animação'}
                  className="pointer-events-auto min-h-[30px] min-w-[30px] rounded-xl bg-slate-950/75 hover:bg-slate-900 border border-white/15 px-2.5 py-1 text-[10px] font-bold text-slate-200 inline-flex items-center gap-1 backdrop-blur-md cursor-pointer transition"
                >
                  {paused ? <Play size={11} /> : <Pause size={11} />}
                  <span className="hidden sm:inline">{paused ? 'Play' : 'Pausar'}</span>
                </button>
              </div>
            </div>

            {/* Glowing Holographic Pedestal Base */}
            <div
              aria-hidden="true"
              className="play-pedestal-pulse mt-2.5 w-44 h-3.5 rounded-full blur-sm pointer-events-none"
              style={{
                background: `radial-gradient(ellipse at center, ${stageRarityMeta.auraHex}75 0%, transparent 72%)`,
              }}
            />

            {/* Size Simulation Slider */}
            <div className="w-full mt-2 flex items-center gap-2.5 px-1">
              <label htmlFor={massSliderId} className="text-[10px] font-black text-slate-300 shrink-0 tabular-nums">
                Tamanho ({getSnakeWidthScale(previewMass).toFixed(1)}×)
              </label>
              <input
                id={massSliderId}
                type="range"
                min={140}
                max={4200}
                step={60}
                value={previewMass}
                onChange={e => setPreviewMass(Number(e.target.value))}
                className="flex-1 accent-cyan-400 cursor-pointer"
              />
              <span className="text-[10px] font-bold text-slate-400 tabular-nums shrink-0">
                Rec: {bestMass.toLocaleString('pt-BR')}
              </span>
            </div>
          </div>

          {/* Nameplate & Rarity */}
          <div className="text-center space-y-1.5">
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
              <TierBadge wins={duelWins + snakeWins} size="xs" />
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white play-display leading-tight">
              {currentSkin?.name || 'Aurora Cyber'}
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-300 leading-snug">
              {currentHead?.emoji} {currentHead?.name}
              {currentHat && currentHat.id !== 'none' ? ` • ${currentHat.emoji} ${currentHat.name}` : ''}
              {currentTrail ? ` • ${currentTrail.emoji} ${currentTrail.name}` : ''}
            </p>
          </div>

          {/* 4-Layer Garagem Inspector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-slate-300 px-0.5">
              <span>Camadas na Arena</span>
              <span className="text-cyan-300/90 text-[10px]">Toque para editar</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {/* Slot 1: Skin */}
              <button
                type="button"
                onClick={() => onSelectCategoryTab('skin')}
                className="rounded-2xl bg-slate-950/75 hover:bg-slate-900/90 border border-white/12 hover:border-cyan-400/40 p-2.5 text-left transition-colors cursor-pointer space-y-1.5"
              >
                <span className="text-[10px] font-extrabold uppercase text-slate-400 block">Skin</span>
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-6 h-6 rounded-lg border border-white/25 shrink-0 shadow-inner"
                    style={{
                      background: currentSkin?.skinDef
                        ? `linear-gradient(135deg, ${currentSkin.skinDef.c1}, ${currentSkin.skinDef.c2}, ${currentSkin.skinDef.c3})`
                        : '#22d3ee',
                    }}
                  />
                  <span className="text-[11px] font-bold text-white truncate">
                    {currentSkin?.name || 'Aurora Cyber'}
                  </span>
                </div>
              </button>

              {/* Slot 2: Cabeça */}
              <button
                type="button"
                onClick={() => onSelectCategoryTab('head')}
                className="rounded-2xl bg-slate-950/75 hover:bg-slate-900/90 border border-white/12 hover:border-cyan-400/40 p-2.5 text-left transition-colors cursor-pointer space-y-1.5"
              >
                <span className="text-[10px] font-extrabold uppercase text-slate-400 block">Cabeça</span>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-white/8 border border-white/15 flex items-center justify-center text-sm shrink-0">
                    {currentHead?.emoji || '👀'}
                  </span>
                  <span className="text-[11px] font-bold text-white truncate">
                    {currentHead?.name || 'Olhos Clássicos'}
                  </span>
                </div>
              </button>

              {/* Slot 3: Acessório */}
              <div className="rounded-2xl bg-slate-950/75 border border-white/12 hover:border-cyan-400/40 p-2.5 flex flex-col justify-between gap-1.5 relative transition-colors">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400">Acessório</span>
                  {draft.hatId !== 'none' && !isReadOnly && (
                    <button
                      type="button"
                      onClick={onClearHat}
                      aria-label="Remover acessório da prévia"
                      className="w-4 h-4 rounded-full bg-white/10 hover:bg-rose-500/40 text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      <X size={10} />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectCategoryTab('hat')}
                  className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                >
                  <span className="w-6 h-6 rounded-lg bg-white/8 border border-white/15 flex items-center justify-center text-sm shrink-0">
                    {currentHat?.emoji || '✨'}
                  </span>
                  <span className="text-[11px] font-bold text-white truncate">
                    {currentHat?.id === 'none' ? 'Nenhum' : currentHat?.name || 'Nenhum'}
                  </span>
                </button>
              </div>

              {/* Slot 4: Rastro */}
              <button
                type="button"
                onClick={() => onSelectCategoryTab('trail')}
                className="rounded-2xl bg-slate-950/75 hover:bg-slate-900/90 border border-white/12 hover:border-cyan-400/40 p-2.5 text-left transition-colors cursor-pointer space-y-1.5"
              >
                <span className="text-[10px] font-extrabold uppercase text-slate-400 block">Rastro Turbo</span>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-white/8 border border-white/15 flex items-center justify-center text-sm shrink-0">
                    {currentTrail?.emoji || '✨'}
                  </span>
                  <span className="text-[11px] font-bold text-white truncate">
                    {currentTrail?.name || 'Faíscas Neon'}
                  </span>
                </div>
              </button>
            </div>
          </div>

          {/* Combo Save / Unlock Action Bar */}
          {!isReadOnly && comboPlan.hasChanges && (
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl bg-gradient-to-br from-cyan-950/90 via-slate-950/95 to-indigo-950/90 border border-cyan-400/45 p-3.5 space-y-2.5 shadow-lg"
            >
              {comboPlan.paidItems.length > 0 ? (
                <>
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-200">
                      {comboPlan.paidItems.length}{' '}
                      {comboPlan.paidItems.length === 1 ? 'novo item na prévia' : 'novos itens na prévia'}
                    </span>
                    <span className="font-black text-amber-300 tabular-nums">{comboPlan.totalCost} 🪙</span>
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
                      <button
                        type="button"
                        onClick={onGoToMissions}
                        className="flex-1 min-h-10 py-2.5 px-3 rounded-xl bg-slate-800/90 border border-amber-400/35 text-amber-200 font-black text-xs flex items-center justify-center gap-1.5 hover:bg-slate-800 cursor-pointer"
                      >
                        <Lock size={13} />
                        <span>Faltam {missingCoins} 🪙 • Ver Missões</span>
                      </button>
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
                    className="flex-1 min-h-10 py-2.5 px-3 rounded-xl bg-gradient-to-r from-cyan-500 via-sky-500 to-indigo-600 hover:brightness-110 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-cyan-950/50 cursor-pointer transition-all disabled:opacity-50"
                  >
                    <Sparkles size={14} />
                    <span>{busyCombo ? 'Salvando...' : 'Aplicar Visual na Cobra'}</span>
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

'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, Coins, Gift, Loader2, PackageOpen, Sparkles, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import {
  CRATE_TIER_META,
  RARITY_META,
  type CrateEvaluationResult,
  type CrateMatchOutcome,
  type CrateRarity,
  type CrateRewardItem,
  type CrateSourceMode,
  type CrateTier,
} from '@/lib/impacto-play/rewardCrate'
import { RewardCrateModal } from '@/components/impacto-play/RewardCrateModal'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { notifyPlayHudRefresh } from '@/lib/impacto-play/hudEvents'

export interface CrateHistoryEntry {
  id: string
  source: CrateSourceMode
  matchId: string
  outcome: CrateMatchOutcome
  tier: CrateTier
  tierMeta: (typeof CRATE_TIER_META)[CrateTier]
  evaluation?: CrateEvaluationResult
  winner: CrateRewardItem
  claimedAt: string
}

interface CrateHistorySummary {
  totalCrates: number
  totalBonusXp: number
  totalBonusCoins: number
  cosmeticsUnlocked: number
  tierCounts: Record<CrateTier, number>
  rarityCounts: Record<CrateRarity, number>
}

interface RewardCratesHistoryViewProps {
  alunoId?: string
  isReadOnly?: boolean
}

type KindFilter = 'all' | 'passive_power' | 'avatar' | 'sticker' | 'background' | 'border' | 'currency'
type RarityFilter = 'all' | CrateRarity
type ModeFilter = 'all' | CrateSourceMode

const KIND_FILTERS: Array<{ id: KindFilter; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'passive_power', label: 'Passivos Lendários' },
  { id: 'avatar', label: 'Capivaras' },
  { id: 'sticker', label: 'Stickers' },
  { id: 'background', label: 'Fundos' },
  { id: 'border', label: 'Molduras' },
  { id: 'currency', label: 'XP & Moedas' },
]

const RARITY_FILTERS: Array<{ id: RarityFilter; label: string; dot?: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'common', label: 'Comum', dot: 'bg-slate-400' },
  { id: 'rare', label: 'Raro', dot: 'bg-sky-400' },
  { id: 'epic', label: 'Épico', dot: 'bg-purple-400' },
  { id: 'legendary', label: 'Lendário', dot: 'bg-amber-400' },
]

const SOURCE_LABELS: Record<CrateSourceMode, { label: string; cls: string }> = {
  solo: { label: 'Treino Solo', cls: 'text-cyan-300 bg-cyan-500/12 border-cyan-400/25' },
  duel: { label: 'Duelo', cls: 'text-rose-300 bg-rose-500/12 border-rose-400/25' },
  arena: { label: 'Arena Ao Vivo', cls: 'text-violet-300 bg-violet-500/15 border-violet-400/30' },
  pirate: { label: 'Tesouro Pirata', cls: 'text-amber-300 bg-amber-500/15 border-amber-400/35' },
}

function formatDateCompact(iso: string): string {
  try {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Sao_Paulo',
    }).format(d)
  } catch {
    return ''
  }
}

export const RewardCratesHistoryView: React.FC<RewardCratesHistoryViewProps> = ({
  alunoId,
  isReadOnly = false,
}) => {
  const reducedMotion = useReducedMotion()
  const [loading, setLoading] = useState(true)
  const [crates, setCrates] = useState<CrateHistoryEntry[]>([])
  const [summary, setSummary] = useState<CrateHistorySummary>({
    totalCrates: 0,
    totalBonusXp: 0,
    totalBonusCoins: 0,
    cosmeticsUnlocked: 0,
    tierCounts: { wood: 0, bronze: 0, silver: 0, gold: 0, diamond: 0 },
    rarityCounts: { common: 0, rare: 0, epic: 0, legendary: 0 },
  })
  const [apiReadOnly, setApiReadOnly] = useState(false)

  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [rarityFilter, setRarityFilter] = useState<RarityFilter>('all')
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all')
  const [equippingId, setEquippingId] = useState<string | null>(null)
  const [equippedIds, setEquippedIds] = useState<Set<string>>(new Set())
  const [replayTarget, setReplayTarget] = useState<{ source: CrateSourceMode; matchId: string } | null>(null)

  const loadCrates = useCallback(async () => {
    setLoading(true)
    try {
      const qs = alunoId ? `?alunoId=${encodeURIComponent(alunoId)}` : ''
      const res = await apiFetch(`/api/impacto-play/reward-crate${qs}`)
      if (!res.ok) throw new Error('Falha ao carregar histórico de caixas.')
      const json = await res.json()
      setCrates(Array.isArray(json.crates) ? json.crates : [])
      if (json.summary) setSummary(json.summary)
      setApiReadOnly(Boolean(json.isReadOnly || json.isMirrorSession))
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao carregar caixas.')
    } finally {
      setLoading(false)
    }
  }, [alunoId])

  useEffect(() => {
    void loadCrates()
  }, [loadCrates])

  const filteredCrates = useMemo(() => {
    return crates.filter(c => {
      if (modeFilter !== 'all' && c.source !== modeFilter) return false
      if (rarityFilter !== 'all' && c.winner.rarity !== rarityFilter) return false
      if (kindFilter === 'currency') {
        if (c.winner.kind !== 'xp' && c.winner.kind !== 'coins') return false
      } else if (kindFilter !== 'all' && c.winner.kind !== kindFilter) {
        return false
      }
      return true
    })
  }, [crates, kindFilter, rarityFilter, modeFilter])

  const effectiveReadOnly = isReadOnly || apiReadOnly

  const handleEquip = async (entry: CrateHistoryEntry) => {
    const isPassive = entry.winner.kind === 'passive_power' && Boolean(entry.winner.passivePowerId)
    const targetKey = isPassive ? entry.winner.passivePowerId : entry.winner.catalogItemId
    if (!targetKey || effectiveReadOnly || equippingId) return
    setEquippingId(targetKey)
    try {
      const res = await apiFetch('/api/impacto-play/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isPassive
            ? { action: 'equip_passive', passiveId: targetKey }
            : { action: 'equip', itemId: targetKey }
        ),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || 'Não foi possível equipar o item.')
      setEquippedIds(prev => new Set(prev).add(targetKey))
      playSfx.rewardClaim()
      notifyPlayHudRefresh()
      toast.success(`${entry.winner.name} ${isPassive ? 'ativado na Capivara!' : 'equipado!'}`)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao equipar item.')
    } finally {
      setEquippingId(null)
    }
  }

  if (loading) {
    return (
      <div className="play-card rounded-3xl p-12 flex flex-col items-center justify-center gap-3 border border-white/10">
        <Loader2 size={32} className="animate-spin text-amber-300" />
        <p className="text-xs font-bold text-slate-300">Carregando suas caixas e recompensas...</p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Replay Modal */}
      {replayTarget && !effectiveReadOnly && (
        <RewardCrateModal
          open={Boolean(replayTarget)}
          source={replayTarget.source}
          matchId={replayTarget.matchId}
          onClose={() => setReplayTarget(null)}
        />
      )}

      {/* 4 Compact Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <div className="play-card rounded-2xl p-3.5 border border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0">
            <PackageOpen size={20} />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Caixas Abertas</div>
            <div className="text-xl font-black text-white tabular-nums">{summary.totalCrates}</div>
          </div>
        </div>

        <div className="play-card rounded-2xl p-3.5 border border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-400/35 flex items-center justify-center text-violet-300 shrink-0">
            <Sparkles size={20} />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Itens Ganhos</div>
            <div className="text-xl font-black text-violet-200 tabular-nums">{summary.cosmeticsUnlocked}</div>
          </div>
        </div>

        <div className="play-card rounded-2xl p-3.5 border border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center text-cyan-300 shrink-0">
            <Zap size={20} />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">XP em Caixas</div>
            <div className="text-xl font-black text-cyan-200 tabular-nums">+{summary.totalBonusXp}</div>
          </div>
        </div>

        <div className="play-card rounded-2xl p-3.5 border border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-yellow-500/15 border border-yellow-400/35 flex items-center justify-center text-yellow-300 shrink-0">
            <Coins size={20} />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Moedas em Caixas</div>
            <div className="text-xl font-black text-yellow-200 tabular-nums">+{summary.totalBonusCoins}</div>
          </div>
        </div>
      </div>

      {/* Clean Filter Bar */}
      {crates.length > 0 && (
        <div className="play-card rounded-2xl p-3 border border-white/12 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Tipo */}
          <div className="flex flex-wrap items-center gap-1.5">
            {KIND_FILTERS.map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  playSfx.click()
                  setKindFilter(f.id)
                }}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold transition-colors cursor-pointer ${
                  kindFilter === f.id
                    ? 'bg-violet-500/30 border border-violet-400/60 text-white'
                    : 'bg-white/5 border border-white/8 text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Raridade */}
            <div className="flex flex-wrap items-center gap-1 bg-slate-950/60 p-1 rounded-xl border border-white/10">
              {RARITY_FILTERS.map(rf => (
                <button
                  key={rf.id}
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    setRarityFilter(rf.id)
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    rarityFilter === rf.id
                      ? 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {rf.dot && <span className={`w-1.5 h-1.5 rounded-full ${rf.dot}`} />}
                  {rf.label}
                </button>
              ))}
            </div>

            {/* Modo */}
            <select
              aria-label="Filtrar por modo"
              value={modeFilter}
              onChange={e => setModeFilter(e.target.value as ModeFilter)}
              className="rounded-xl px-3 py-1.5 text-[11px] font-bold bg-slate-950/80 border border-white/15 text-slate-200"
            >
              <option value="all">Todos os Modos</option>
              <option value="arena">Arena Ao Vivo</option>
              <option value="duel">Duelos</option>
              <option value="solo">Treino Solo</option>
              <option value="pirate">Tesouro Pirata</option>
            </select>
          </div>
        </div>
      )}

      {/* Empty State */}
      {crates.length === 0 ? (
        <div className="play-card rounded-3xl p-10 text-center space-y-4 border border-white/12">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-3xl">
            🎁
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-lg font-black text-white play-display">Nenhuma caixa aberta ainda</h3>
            <p className="text-xs sm:text-sm text-slate-300">
              Conclua partidas no Treino Solo, Duelos ou Arena Ao Vivo para girar a roleta e colecionar Capivaras, Stickers, Fundos, Molduras, XP e Moedas!
            </p>
          </div>
          {!effectiveReadOnly && (
            <Link
              href="/impacto-play/duelos"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-xs font-black shadow-lg hover:brightness-110 transition-all"
            >
              <Gift size={15} /> Ir para Duelos
            </Link>
          )}
        </div>
      ) : filteredCrates.length === 0 ? (
        <div className="play-card rounded-3xl p-8 text-center space-y-2 border border-white/10">
          <p className="text-sm font-bold text-slate-300">Nenhuma recompensa encontrada com esses filtros.</p>
          <button
            type="button"
            onClick={() => {
              setKindFilter('all')
              setRarityFilter('all')
              setModeFilter('all')
            }}
            className="text-xs font-black text-cyan-300 hover:underline cursor-pointer"
          >
            Limpar filtros
          </button>
        </div>
      ) : (
        /* Organized Reward Cards Grid */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredCrates.map((entry, idx) => {
            const rMeta = RARITY_META[entry.winner.rarity] || RARITY_META.common
            const tMeta = CRATE_TIER_META[entry.tier] || CRATE_TIER_META.wood
            const sMeta = SOURCE_LABELS[entry.source] || SOURCE_LABELS.duel
            const isCosmetic = Boolean(
              (['avatar', 'sticker', 'background', 'border'].includes(entry.winner.kind) &&
                entry.winner.catalogItemId) ||
                (entry.winner.kind === 'passive_power' && entry.winner.passivePowerId)
            )
            const equipKey = entry.winner.passivePowerId || entry.winner.catalogItemId || ''
            const isEquipped = Boolean(equipKey && equippedIds.has(equipKey))

            return (
              <motion.article
                key={entry.id}
                initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: Math.min(idx * 0.025, 0.25) }}
                className="play-card rounded-2xl p-4 border border-white/12 hover:border-white/25 transition-all flex flex-col justify-between gap-3.5 relative overflow-hidden"
              >
                {/* Subtle Rarity Top Accent */}
                <div
                  className="absolute inset-x-0 top-0 h-0.5 opacity-85"
                  style={{ backgroundColor: rMeta.colorHex }}
                />

                {/* Top Badges */}
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${rMeta.borderClass} bg-white/5 ${rMeta.textClass}`}
                  >
                    {rMeta.label}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-950/70 border border-white/10 text-slate-300">
                    {tMeta.emoji} {tMeta.label}
                  </span>
                </div>

                {/* Reward Showcase */}
                <div className="flex items-center gap-3.5">
                  <div
                    className={`w-16 h-16 rounded-2xl bg-gradient-to-b ${rMeta.bgClass} border ${rMeta.borderClass} flex items-center justify-center shrink-0 overflow-hidden p-1.5`}
                  >
                    {entry.winner.kind === 'xp' ? (
                      <Zap size={28} className="text-cyan-300" />
                    ) : entry.winner.kind === 'coins' ? (
                      <Coins size={28} className="text-amber-300" />
                    ) : entry.winner.kind === 'passive_power' ? (
                      <span className="text-3xl leading-none drop-shadow">{entry.winner.passiveEmoji || '✨'}</span>
                    ) : entry.winner.assetUrl ? (
                      <img
                        src={entry.winner.assetUrl}
                        alt={entry.winner.name}
                        className={`w-full h-full ${
                          entry.winner.kind === 'background' ? 'object-cover rounded-xl' : 'object-contain'
                        }`}
                      />
                    ) : (
                      <Gift size={26} className="text-violet-300" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-black text-white leading-snug line-clamp-2">
                      {entry.winner.name}
                    </h3>
                    <p className="text-[11px] text-slate-400 font-semibold mt-0.5 truncate">
                      {entry.winner.subtitle}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${sMeta.cls}`}>
                        {sMeta.label}
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium tabular-nums">
                        {formatDateCompact(entry.claimedAt)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Clean Actions */}
                {!effectiveReadOnly && (
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/8">
                    {isCosmetic && (
                      <button
                        type="button"
                        disabled={equippingId === equipKey || isEquipped}
                        onClick={() => void handleEquip(entry)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-black inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                          isEquipped
                            ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200'
                            : 'bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-cyan-200'
                        }`}
                      >
                        {equippingId === equipKey ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : isEquipped ? (
                          <Check size={12} />
                        ) : (
                          <Sparkles size={12} />
                        )}
                        {isEquipped ? 'Equipado' : 'Equipar'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        playSfx.click()
                        setReplayTarget({ source: entry.source, matchId: entry.matchId })
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Gift size={12} className="text-amber-300" /> Detalhes
                    </button>
                  </div>
                )}
              </motion.article>
            )
          })}
        </div>
      )}
    </div>
  )
}

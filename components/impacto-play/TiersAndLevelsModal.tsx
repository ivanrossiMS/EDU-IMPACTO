'use client'

import React, { useEffect, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { CheckCircle2, ChevronRight, Flame, Lock, Sparkles, Swords, Target, Trophy, X, Zap } from 'lucide-react'
import { PLAY_TIERS, getTierByWins } from '@/lib/impacto-play/types'
import { MAX_LEVEL, PLAY_REWARDS, getLevelProgress, getXPForLevel } from '@/lib/impacto-play/rewards'
import { TierBadge } from './TierBadge'

interface TiersRewardsInfo {
  soloCompleteXp?: number
  soloPerCorrectXp?: number
  soloPerfectBonusXp?: number
  soloDailyLimit?: number
  duelWinBaseXp?: number
  duelPerCorrectXp?: number
  duelDrawBaseXp?: number
  duelLoseBaseXp?: number
  streakMinXp?: number
  streakMaxXp?: number
}

interface TiersAndLevelsModalProps {
  open: boolean
  wins: number
  xp: number
  level?: number
  streak?: number
  rewardsInfo?: TiersRewardsInfo | null
  onClose: () => void
}

const LEVEL_MILESTONES = [1, 2, 5, 10, 15, 20, 30, 50, 75, MAX_LEVEL]

export const TiersAndLevelsModal: React.FC<TiersAndLevelsModalProps> = ({
  open,
  wins,
  xp,
  level,
  streak = 0,
  rewardsInfo,
  onClose,
}) => {
  const soloCompleteXp = rewardsInfo?.soloCompleteXp ?? PLAY_REWARDS.SOLO_COMPLETE_XP
  const soloPerCorrectXp = rewardsInfo?.soloPerCorrectXp ?? PLAY_REWARDS.SOLO_XP_PER_CORRECT
  const soloPerfectBonusXp = rewardsInfo?.soloPerfectBonusXp ?? PLAY_REWARDS.SOLO_PERFECT_BONUS_XP
  const soloDailyLimit = rewardsInfo?.soloDailyLimit ?? PLAY_REWARDS.SOLO_DAILY_LIMIT
  const duelWinBaseXp = rewardsInfo?.duelWinBaseXp ?? 156
  const duelPerCorrectXp = rewardsInfo?.duelPerCorrectXp ?? 35
  const duelDrawBaseXp = rewardsInfo?.duelDrawBaseXp ?? 88
  const duelLoseBaseXp = rewardsInfo?.duelLoseBaseXp ?? 49
  const streakMinXp = rewardsInfo?.streakMinXp ?? 20
  const streakMaxXp = rewardsInfo?.streakMaxXp ?? 360
  const reducedMotion = useReducedMotion()
  const [activeTab, setActiveTab] = useState<'tiers' | 'levels'>('tiers')

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, open])

  const { tier: currentTier, nextTier, progressPercent, winsToNextTier } = getTierByWins(wins)
  const levelProgress = getLevelProgress(xp)
  const effectiveLevel = Math.max(level || 1, levelProgress.level)

  const dynamicLevels = Array.from(
    new Set([
      ...LEVEL_MILESTONES,
      ...(effectiveLevel < MAX_LEVEL ? [effectiveLevel, effectiveLevel + 1] : [MAX_LEVEL]),
    ])
  ).sort((a, b) => a - b)

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tiers-levels-modal-title"
          onClick={onClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
        >
          <motion.div
            onClick={e => e.stopPropagation()}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="play-card rounded-[2rem] max-w-3xl w-full p-5 sm:p-7 space-y-5 border border-white/15 shadow-[0_0_80px_rgba(139,92,246,0.28)] max-h-[90vh] overflow-y-auto no-scrollbar relative"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-[11px] font-black uppercase tracking-[0.22em] text-amber-300 flex items-center gap-1.5">
                  <Trophy size={13} /> Sistema de Progressão
                </span>
                <h2 id="tiers-levels-modal-title" className="text-xl sm:text-2xl font-black text-white play-display mt-1">
                  Tiers, Níveis & Requisitos
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Veja todas as medalhas competitivas e o quanto de experiência falta para evoluir.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar janela de níveis"
                className="p-2 rounded-xl bg-slate-900/90 border border-white/15 text-slate-300 hover:text-white cursor-pointer transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Current Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="play-subcard rounded-2xl p-4 border border-amber-400/25 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <TierBadge wins={wins} size="md" />
                  <span className="text-xs font-black text-amber-200 tabular-nums">{wins} vitórias</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-950/90 border border-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-rose-500 transition-all"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <div className="text-[11px] font-semibold text-slate-300">
                  {nextTier
                    ? `Faltam ${winsToNextTier} ${winsToNextTier === 1 ? 'vitória' : 'vitórias'} para ${nextTier.emoji} ${nextTier.name}`
                    : 'Você atingiu o Tier máximo da Arena!'}
                </div>
              </div>

              <div className="play-subcard rounded-2xl p-4 border border-cyan-400/25 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 text-xs font-black">
                    <Sparkles size={13} /> Nível {effectiveLevel}
                  </span>
                  <span className="text-xs font-black text-cyan-200 tabular-nums">
                    {xp.toLocaleString('pt-BR')} XP total
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-950/90 border border-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-500 transition-all"
                    style={{ width: `${levelProgress.percentage}%` }}
                  />
                </div>
                <div className="text-[11px] font-semibold text-slate-300">
                  {effectiveLevel >= MAX_LEVEL
                    ? `Nível máximo (${MAX_LEVEL}) alcançado!`
                    : `Faltam ${Math.max(0, levelProgress.xpNextLevel - levelProgress.xpInLevel).toLocaleString('pt-BR')} XP para o Nív. ${effectiveLevel + 1}`}
                </div>
              </div>
            </div>

            {/* Switcher Tabs */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-950/80 border border-white/10">
              <button
                type="button"
                onClick={() => setActiveTab('tiers')}
                className={`py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  activeTab === 'tiers'
                    ? 'bg-gradient-to-r from-amber-500/30 to-rose-500/30 border border-amber-400/50 text-white shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Trophy size={14} className="text-amber-300" />
                <span>Tiers & Medalhas ({PLAY_TIERS.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('levels')}
                className={`py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  activeTab === 'levels'
                    ? 'bg-gradient-to-r from-cyan-500/30 to-violet-500/30 border border-cyan-400/50 text-white shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Zap size={14} className="text-cyan-300" />
                <span>Níveis de XP (1–{MAX_LEVEL})</span>
              </button>
            </div>

            {/* TAB 1: TIERS */}
            {activeTab === 'tiers' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PLAY_TIERS.map(t => {
                    const isCurrent = t.id === currentTier.id
                    const isUnlocked = wins >= t.minWins
                    const rangeLabel =
                      t.maxWins === Infinity ? `${t.minWins}+ vitórias` : `${t.minWins} a ${t.maxWins} vitórias`
                    const missing = Math.max(0, t.minWins - wins)

                    return (
                      <div
                        key={t.id}
                        className={`rounded-2xl p-3.5 border flex items-center justify-between gap-3 transition-all ${
                          isCurrent
                            ? `border-2 ${t.border} shadow-lg`
                            : isUnlocked
                              ? 'play-subcard border-emerald-400/30 bg-emerald-500/5'
                              : 'bg-slate-950/55 border-white/10 opacity-85'
                        }`}
                        style={isCurrent ? { background: t.bg, boxShadow: `0 0 24px ${t.glow}` } : undefined}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-2xl bg-slate-950/80 border border-white/15 flex items-center justify-center text-2xl shrink-0">
                            {t.emoji}
                          </div>
                          <div className="min-w-0">
                            <div className={`text-sm font-black ${t.text} flex items-center gap-1.5`}>
                              <span>{t.name}</span>
                              {isCurrent && (
                                <span className="px-2 py-0.5 rounded-full bg-white/15 text-white text-[9px] font-black uppercase">
                                  Atual
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-bold text-slate-200 mt-0.5">
                              Requisito: <span className="text-white">{rangeLabel}</span>
                            </div>
                            <div className="text-[10px] text-slate-300 truncate">{t.motText}</div>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          {isUnlocked ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-black">
                              <CheckCircle2 size={11} /> {isCurrent ? 'Ativo' : 'Liberado'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-900 border border-white/12 text-slate-300 text-[10px] font-bold">
                              <Lock size={10} /> +{missing}
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-4 space-y-2">
                  <div className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Swords size={13} /> Como subir de Tier (Medalha)?
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Os Tiers medem sua <strong className="text-white">força competitiva</strong>. Cada vitória em{' '}
                    <strong className="text-cyan-300">Duelos por Turno (1v1)</strong> ou nas{' '}
                    <strong className="text-pink-300">Salas Ao Vivo (1v1 / 2v2 / Arena)</strong> soma +1 vitória para
                    desbloquear a próxima medalha até <strong className="text-orange-300">⚔️ Grão-Mestre</strong>.
                  </p>
                </div>
              </div>
            ) : (
              /* TAB 2: LEVELS & XP REQUIREMENTS */
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {dynamicLevels.map(lvl => {
                    const reqXp = getXPForLevel(lvl)
                    const reached = xp >= reqXp || effectiveLevel >= lvl
                    const isNext = lvl === effectiveLevel + 1
                    const remaining = Math.max(0, reqXp - xp)

                    return (
                      <div
                        key={lvl}
                        className={`rounded-2xl p-3 border text-center space-y-1 transition-all ${
                          lvl === effectiveLevel
                            ? 'bg-cyan-500/20 border-cyan-400/70 shadow-[0_0_20px_rgba(34,211,238,0.25)]'
                            : isNext
                              ? 'bg-violet-500/15 border-violet-400/50'
                              : reached
                                ? 'play-subcard border-emerald-400/30'
                                : 'bg-slate-950/55 border-white/10'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1 text-xs font-black text-white">
                          <span>Nív. {lvl}</span>
                          {lvl === effectiveLevel && <ChevronRight size={12} className="text-cyan-300" />}
                        </div>
                        <div className="text-[11px] font-black text-cyan-200 tabular-nums">
                          {reqXp.toLocaleString('pt-BR')} XP
                        </div>
                        <div className="text-[10px] font-bold">
                          {reached ? (
                            <span className="text-emerald-300">✓ Atingido</span>
                          ) : (
                            <span className="text-slate-400">Falta {remaining.toLocaleString('pt-BR')}</span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* How to earn XP */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 space-y-1.5">
                    <div className="text-xs font-black text-rose-300 flex items-center gap-1.5">
                      <Swords size={13} /> Duelos 1v1
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Vitória rende <strong className="text-white">+{duelWinBaseXp} XP base</strong> (aumenta por dificuldade e
                      questões) + <strong className="text-emerald-300">+{duelPerCorrectXp} XP por acerto</strong>. Empate dá +{duelDrawBaseXp} XP e
                      participação dá +{duelLoseBaseXp} XP.
                    </p>
                  </div>

                  <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 space-y-1.5">
                    <div className="text-xs font-black text-cyan-300 flex items-center gap-1.5">
                      <Zap size={13} /> Treino Solo
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Cada partida dá <strong className="text-white">+{soloCompleteXp} XP</strong> +{' '}
                      <strong className="text-emerald-300">+{soloPerCorrectXp} XP por acerto</strong> e bônus de{' '}
                      <strong className="text-amber-300">+{soloPerfectBonusXp} XP</strong> fechando
                      100% ({soloDailyLimit === 0 ? 'sem limite diário' : `até ${soloDailyLimit}/dia`}).
                    </p>
                  </div>

                  <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 space-y-1.5">
                    <div className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                      <Target size={13} /> Missões & Ofensiva
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Missões diárias/semanais dão pacotes extras de XP, e sua sequência diária ({streak}{' '}
                      {streak === 1 ? 'dia' : 'dias'} <Flame size={11} className="inline text-orange-400" />) soma de{' '}
                      <strong className="text-white">+{streakMinXp} XP</strong> até <strong className="text-amber-300">+{streakMaxXp} XP</strong>!
                    </p>
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

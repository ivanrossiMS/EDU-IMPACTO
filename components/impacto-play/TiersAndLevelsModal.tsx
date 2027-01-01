'use client'

import React, { useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronRight, Flame, Lock, Sparkles, Swords, Target, Trophy, X, Zap } from 'lucide-react'
import { PLAY_TIERS, getTierByWins } from '@/lib/impacto-play/types'
import { MAX_LEVEL, PLAY_REWARDS, getLevelProgress, getXPForLevel } from '@/lib/impacto-play/rewards'
import { triggerLevelUpCinematic } from '@/lib/impacto-play/hudEvents'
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
  quizWins?: number
  snakeWins?: number
  geoWins?: number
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
  quizWins,
  snakeWins,
  geoWins,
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
  const duelWinBaseXp = rewardsInfo?.duelWinBaseXp ?? 105
  const duelPerCorrectXp = rewardsInfo?.duelPerCorrectXp ?? 20
  const duelDrawBaseXp = rewardsInfo?.duelDrawBaseXp ?? 68
  const duelLoseBaseXp = rewardsInfo?.duelLoseBaseXp ?? 40
  const streakMinXp = rewardsInfo?.streakMinXp ?? 15
  const streakMaxXp = rewardsInfo?.streakMaxXp ?? 360
  const dialogRef = useRef<HTMLDialogElement>(null)
  const pointerDownOutside = useRef(false)
  const [activeTab, setActiveTab] = useState<'tiers' | 'levels'>('tiers')

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open && !dialog.open) {
      try {
        dialog.showModal()
      } catch {
        // Fallback harmless if dialog already open
      }
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  const requestClose = () => {
    const dialog = dialogRef.current
    if (dialog?.open) {
      dialog.close()
    } else {
      onClose()
    }
  }

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current
    if (!dialog) return false
    const r = dialog.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    pointerDownOutside.current = isOutsideDialog(e)
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if (pointerDownOutside.current && isOutsideDialog(e)) {
      requestClose()
    }
    pointerDownOutside.current = false
  }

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
    <dialog
      ref={dialogRef}
      aria-labelledby="tiers-levels-modal-title"
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = ''
        }
        if (open) onClose()
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...({ closedby: 'any' } as any)}
      className="play-dialog play-dialog-xl w-full"
    >
      {open && (
        <div className="play-card rounded-[2rem] w-full max-h-[90dvh] flex flex-col overflow-hidden border border-white/15 shadow-[0_0_80px_rgba(139,92,246,0.28)]">
          {/* Pinned Header */}
          <div className="flex items-start justify-between gap-3 px-5 sm:px-7 pt-5 sm:pt-6 pb-4 border-b border-white/10 shrink-0">
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-black uppercase tracking-[0.22em] text-amber-300 flex items-center gap-1.5">
                <Trophy size={13} aria-hidden="true" /> Sistema de Progressão
              </span>
              <h1 id="tiers-levels-modal-title" className="text-xl sm:text-2xl font-black text-white play-display mt-1">
                Tiers, Níveis & Requisitos
              </h1>
              <p className="text-xs text-slate-300 mt-0.5">
                Veja todas as medalhas competitivas e o quanto de experiência falta para evoluir.
              </p>
            </div>
            <button
              type="button"
              autoFocus
              onClick={requestClose}
              aria-label="Fechar janela de níveis"
              className="w-10 h-10 shrink-0 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/20 text-slate-200 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto no-scrollbar px-5 sm:px-7 py-4 sm:py-5 space-y-5">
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
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-300 flex-wrap">
                  <span>
                    {nextTier
                      ? `Faltam ${winsToNextTier} ${winsToNextTier === 1 ? 'vitória' : 'vitórias'} para ${nextTier.emoji} ${nextTier.name}`
                      : 'Você atingiu o Tier máximo da Arena!'}
                  </span>
                  {(quizWins !== undefined || snakeWins !== undefined || geoWins !== undefined) && (
                    <span className="text-[10px] font-bold text-slate-400 tabular-nums">
                      Quiz: {quizWins ?? 0} • Snake: {snakeWins ?? 0}
                      {geoWins !== undefined ? ` • Geo: ${geoWins}` : ''}
                    </span>
                  )}
                </div>
              </div>

              <div className="play-subcard rounded-2xl p-4 border border-cyan-400/25 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 text-xs font-black">
                      <Sparkles size={13} aria-hidden="true" /> Nível {effectiveLevel}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const previewTarget = effectiveLevel >= MAX_LEVEL ? MAX_LEVEL : effectiveLevel + 1
                        const previewOld = Math.max(1, previewTarget - 1)
                        requestClose()
                        setTimeout(() => {
                          triggerLevelUpCinematic({
                            oldLevel: previewOld,
                            newLevel: previewTarget,
                            totalXp: getXPForLevel(previewTarget) + Math.round((getXPForLevel(Math.min(MAX_LEVEL, previewTarget + 1)) - getXPForLevel(previewTarget)) * 0.35),
                            xpEarned: 150,
                            coinsEarned: 40,
                            source: 'preview',
                            forceReplay: true,
                          })
                        }, 160)
                      }}
                      className="px-2 py-1 rounded-lg bg-white/8 hover:bg-white/15 border border-white/15 text-[10px] font-black text-cyan-100 inline-flex items-center gap-1 cursor-pointer transition-colors"
                      title="Ver animação de subida de nível"
                    >
                      🎬 Prévia
                    </button>
                  </div>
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
                <Trophy size={14} className="text-amber-300" aria-hidden="true" />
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
                <Zap size={14} className="text-cyan-300" aria-hidden="true" />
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
                              <CheckCircle2 size={11} aria-hidden="true" /> {isCurrent ? 'Ativo' : 'Liberado'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-900 border border-white/12 text-slate-300 text-[10px] font-bold">
                              <Lock size={10} aria-hidden="true" /> +{missing}
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-4 space-y-2">
                  <div className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Swords size={13} aria-hidden="true" /> Como subir de Tier (Medalha)?
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Os Tiers somam suas vitórias em <strong className="text-white">todos os modos de jogo</strong>. Cada
                    vitória em <strong className="text-cyan-300">Duelos 1v1</strong>, nas{' '}
                    <strong className="text-pink-300">Salas Ao Vivo (1v1 / 2v2 / Arena)</strong>, no{' '}
                    <strong className="text-emerald-300">🐍 IMPACTO - Snake</strong> ou no{' '}
                    <strong className="text-sky-300">🌍 Impacto - Geo</strong> soma +1 vitória para desbloquear a
                    próxima medalha até <strong className="text-orange-300">⚔️ Grão-Mestre</strong>.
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
                          {lvl === effectiveLevel && <ChevronRight size={12} className="text-cyan-300" aria-hidden="true" />}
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

                {/* How to earn XP across all modes */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 space-y-1.5">
                    <div className="text-xs font-black text-rose-300 flex items-center gap-1.5">
                      <Swords size={13} aria-hidden="true" /> Duelos &amp; Salas Ao Vivo
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Vitória rende <strong className="text-white">+{duelWinBaseXp} XP base</strong> (aumenta por dificuldade e
                      questões) + <strong className="text-emerald-300">+{duelPerCorrectXp} XP por acerto</strong>. Empate dá +{duelDrawBaseXp} XP e
                      participação dá +{duelLoseBaseXp} XP.
                    </p>
                  </div>

                  <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 space-y-1.5">
                    <div className="text-xs font-black text-cyan-300 flex items-center gap-1.5">
                      <Zap size={13} aria-hidden="true" /> Treino Solo
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Cada partida dá <strong className="text-white">+{soloCompleteXp} XP</strong> +{' '}
                      <strong className="text-emerald-300">+{soloPerCorrectXp} XP por acerto</strong> e bônus de{' '}
                      <strong className="text-amber-300">+{soloPerfectBonusXp} XP</strong> fechando
                      100% ({soloDailyLimit === 0 ? 'sem limite diário' : `até ${soloDailyLimit}/dia`}).
                    </p>
                  </div>

                  <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 space-y-1.5">
                    <div className="text-xs font-black text-emerald-300 flex items-center gap-1.5">
                      <span aria-hidden="true">🐍</span> IMPACTO - Snake &amp; <span aria-hidden="true">🌍</span> Geo
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Todos os modos de <strong className="text-white">Snake</strong> e{' '}
                      <strong className="text-sky-300">Impacto - Geo</strong> somam{' '}
                      <strong className="text-white">XP compartilhado</strong> por abates, massa, países descobertos,
                      palpites precisos e vitórias na arena!
                    </p>
                  </div>

                  <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 space-y-1.5">
                    <div className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                      <Target size={13} aria-hidden="true" /> Missões &amp; Ofensiva
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Missões de todos os jogos dão XP extra, e sua sequência diária ({streak}{' '}
                      {streak === 1 ? 'dia' : 'dias'} <Flame size={11} className="inline text-orange-400" aria-hidden="true" />) soma de{' '}
                      <strong className="text-white">+{streakMinXp} XP</strong> até <strong className="text-amber-300">+{streakMaxXp} XP</strong>!
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Pinned Footer */}
          <div className="px-5 sm:px-7 py-3.5 border-t border-white/10 bg-slate-950/80 shrink-0 flex items-center justify-end">
            <button
              type="button"
              onClick={requestClose}
              className="w-full sm:w-auto min-h-[42px] px-6 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-black text-white inline-flex items-center justify-center gap-2 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2"
            >
              <X size={16} aria-hidden="true" />
              <span>Fechar</span>
            </button>
          </div>
        </div>
      )}
    </dialog>
  )
}

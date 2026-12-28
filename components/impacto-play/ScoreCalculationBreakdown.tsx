'use client'

import React from 'react'
import { Calculator, Flame, Sparkles, Target, Zap } from 'lucide-react'
import { buildQuestionScoreBreakdown } from '@/lib/impacto-play/scoring'

export interface ScoreCalculationProps {
  pointsEarned: number
  speedBonus?: number
  streakBonus?: number
  comboMultiplier?: number
  burnBonusPct?: number
  maxBetActive?: boolean
  maxBetBonusPct?: number
  doubleChoiceActive?: boolean
  doubleChoicePct?: number
  bombaRelogioBonusPoints?: number
  lightningReflexActive?: boolean
  streakCount?: number
  showFormula?: boolean
  compact?: boolean
}

/**
 * Exibe a fórmula explícita do cálculo da pontuação obtida na questão.
 */
export const ScoreFormulaNote: React.FC<{
  pointsEarned: number
  speedBonus?: number
  streakBonus?: number
  comboMultiplier?: number
  burnBonusPct?: number
  maxBetActive?: boolean
  maxBetBonusPct?: number
  doubleChoiceActive?: boolean
  doubleChoicePct?: number
  bombaRelogioBonusPoints?: number
  compact?: boolean
}> = ({
  pointsEarned,
  speedBonus,
  streakBonus,
  comboMultiplier,
  burnBonusPct,
  maxBetActive = false,
  maxBetBonusPct = 100,
  doubleChoiceActive = false,
  doubleChoicePct = 60,
  bombaRelogioBonusPoints = 0,
  compact = false,
}) => {
  const breakdown = buildQuestionScoreBreakdown({
    pointsEarned,
    speedBonus,
    streakBonus,
    comboMultiplier,
    burnBonusPct,
    maxBetActive,
    maxBetBonusPct,
    doubleChoiceActive,
    doubleChoicePct,
    bombaRelogioBonusPoints,
  })

  if (!breakdown) return null

  if (compact) {
    return (
      <p className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-300 tabular-nums">
        <Calculator size={12} className="text-emerald-300 shrink-0" aria-hidden="true" />
        <span className="text-emerald-300 font-bold">Cálculo:</span>
        <span>{breakdown.formulaText}</span>
      </p>
    )
  }

  return (
    <p className="inline-flex flex-wrap items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-950/65 border border-emerald-400/25 text-xs font-bold text-slate-200 tabular-nums max-w-full">
      <Calculator size={13} className="text-emerald-300 shrink-0" aria-hidden="true" />
      <span className="text-emerald-300 font-black uppercase tracking-wider text-[10px]">
        Cálculo:
      </span>
      <span>{breakdown.formulaText}</span>
    </p>
  )
}

/**
 * Renderiza os chips detalhados de composição da pontuação (base, rapidez,
 * combo, sequência e Supernova) e, opcionalmente, a linha de cálculo completa.
 */
export const ScoreCalculationBreakdown: React.FC<ScoreCalculationProps> = ({
  pointsEarned,
  speedBonus,
  streakBonus,
  comboMultiplier,
  burnBonusPct,
  maxBetActive = false,
  maxBetBonusPct = 100,
  doubleChoiceActive = false,
  doubleChoicePct = 60,
  bombaRelogioBonusPoints = 0,
  lightningReflexActive = false,
  streakCount = 0,
  showFormula = true,
  compact = false,
}) => {
  const breakdown = buildQuestionScoreBreakdown({
    pointsEarned,
    speedBonus,
    streakBonus,
    comboMultiplier,
    burnBonusPct,
    maxBetActive,
    maxBetBonusPct,
    doubleChoiceActive,
    doubleChoicePct,
    bombaRelogioBonusPoints,
  })

  if (!breakdown) return null

  const chipPadding = compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'

  return (
    <div className="flex flex-col items-center gap-2">
      <ul
        role="list"
        aria-label="Composição da pontuação"
        className="flex flex-wrap items-center justify-center gap-1.5 list-none p-0 m-0"
      >
        <li
          className={`${chipPadding} rounded-xl bg-emerald-500/18 border border-emerald-400/40 font-black text-emerald-200 inline-flex items-center gap-1 tabular-nums`}
        >
          <Target size={12} aria-hidden="true" /> Base +{breakdown.basePoints}
        </li>

        {breakdown.speedBonus > 0 && (
          <li
            className={`${chipPadding} rounded-xl ${
              lightningReflexActive
                ? 'bg-indigo-500/22 border-indigo-400/50 text-indigo-200'
                : 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
            } border font-black inline-flex items-center gap-1 tabular-nums`}
          >
            <Zap size={12} aria-hidden="true" />{' '}
            {lightningReflexActive ? 'Reflexo Relâmpago' : 'Rapidez'} +{breakdown.speedBonus}
          </li>
        )}

        {breakdown.comboMultiplier > 1 && (
          <li
            className={`${chipPadding} rounded-xl bg-orange-500/20 border border-orange-400/45 font-black text-orange-200 inline-flex items-center gap-1 tabular-nums`}
          >
            <Flame size={12} aria-hidden="true" /> Combo {breakdown.comboMultiplier.toFixed(1)}x (+
            {breakdown.comboBonusPoints})
          </li>
        )}

        {(breakdown.streakBonus > 0 || streakCount >= 2) && (
          <li
            className={`${chipPadding} rounded-xl bg-amber-500/20 border border-amber-400/45 font-black text-amber-200 inline-flex items-center gap-1 tabular-nums`}
          >
            <span aria-hidden="true">🔥</span>
            {streakCount >= 2 ? `${streakCount} acertos seguidos` : 'Sequência'}
            {breakdown.streakBonus > 0 ? ` (+${breakdown.streakBonus})` : ''}
          </li>
        )}

        {breakdown.burnBonusPoints > 0 && (
          <li
            className={`${chipPadding} rounded-xl ${
              breakdown.maxBetActive
                ? 'bg-amber-500/25 border-amber-300/60 text-amber-100'
                : 'bg-rose-500/20 border-rose-400/45 text-rose-200'
            } border font-black inline-flex items-center gap-1 tabular-nums`}
          >
            <Sparkles size={12} aria-hidden="true" />
            {breakdown.maxBetActive
              ? `Aposta Máxima ${breakdown.maxBetMultLabel}`
              : `Supernova${breakdown.burnBonusPct > 0 ? ` +${breakdown.burnBonusPct}%` : ''}`}{' '}
            (+{breakdown.burnBonusPoints})
          </li>
        )}

        {breakdown.doubleChoiceActive && (
          <li
            className={`${chipPadding} rounded-xl bg-purple-500/22 border border-purple-300/55 font-black text-purple-100 inline-flex items-center gap-1 tabular-nums`}
          >
            <span aria-hidden="true">🎯</span> Dupla Escolha ({breakdown.doubleChoicePct}%)
          </li>
        )}

        {breakdown.bombaRelogioBonusPoints > 0 && (
          <li
            className={`${chipPadding} rounded-xl bg-rose-500/25 border border-rose-300/65 font-black text-amber-100 inline-flex items-center gap-1 tabular-nums`}
          >
            <span aria-hidden="true">💣</span> Bomba Relógio (+{breakdown.bombaRelogioBonusPoints})
          </li>
        )}
      </ul>

      {showFormula && (
        <ScoreFormulaNote
          pointsEarned={pointsEarned}
          speedBonus={speedBonus}
          streakBonus={streakBonus}
          comboMultiplier={comboMultiplier}
          burnBonusPct={burnBonusPct}
          maxBetActive={maxBetActive}
          maxBetBonusPct={maxBetBonusPct}
          doubleChoiceActive={doubleChoiceActive}
          doubleChoicePct={doubleChoicePct}
          bombaRelogioBonusPoints={bombaRelogioBonusPoints}
          compact={compact}
        />
      )}
    </div>
  )
}

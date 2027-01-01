'use client'

import React from 'react'
import Link from 'next/link'
import { Crown, History, TrendingUp } from 'lucide-react'
import { formatDistanceKm } from '@/lib/impacto-play/geoguess/scoring'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import {
  ALL_SNAKE_SKILL_COMBO_IDS,
  SNAKE_SKILL_COMBOS,
} from '@/lib/impacto-play/snake/types'
import { getTierByWins, getTotalCompetitiveWins } from '@/lib/impacto-play/types'
import { cn } from '@/lib/utils'

export interface StudentSummaryStatsCardProps {
  profile: any
  tierInfo?: any
  achievements: any[]
  quizStats: any
  snakeStats: any
  geoguessStats?: any
  rankingEnabled?: boolean
  isGuardian?: boolean
  onOpenTiersModal?: () => void
  withAlunoParam: (href: string) => string
}

export const StudentSummaryStatsCard: React.FC<StudentSummaryStatsCardProps> = ({
  profile,
  tierInfo,
  achievements,
  quizStats,
  snakeStats,
  geoguessStats,
  rankingEnabled = true,
  isGuardian = false,
  onOpenTiersModal,
  withAlunoParam,
}) => {
  const quizMatchesTotal = Number(quizStats?.matchesPlayed ?? profile?.duels_played ?? 0)
  const quizWinsTotal = Number(quizStats?.wins ?? profile?.duel_wins ?? 0)
  const quizWinRate = Number(
    quizStats?.winRate ??
      (quizMatchesTotal > 0
        ? Math.round((quizWinsTotal / Math.max(1, quizMatchesTotal)) * 100)
        : 0)
  )
  const quizCorrectTotal = Number(quizStats?.correctTotal || 0)
  const quizQuestionsTotal = Number(quizStats?.questionsTotal || 0)
  const quizAccuracyPct = Number(quizStats?.accuracyPct || 0)
  const quizBestScore = Number(quizStats?.bestScore || 0)

  const snakeMatchesTotal = Number(snakeStats?.matchesPlayed || 0)
  const snakeWinsTotal = Number(snakeStats?.wins || 0)
  const snakeKillsTotal = Number(snakeStats?.eliminationsTotal || 0)
  const snakeBestMass = Number(snakeStats?.bestMass || 0)
  const snakeBestWidth = Number(snakeStats?.bestWidthScale || 1)

  const geoguessMatchesTotal = Number(geoguessStats?.matchesPlayed || 0)
  const geoguessWinsTotal = Number(geoguessStats?.wins || 0)
  const geoguessCountriesCount = Number(geoguessStats?.countriesCount || 0)
  const geoguessMonumentsCount = Number(
    geoguessStats?.monumentsCount ?? geoguessStats?.extraStats?.monumentsCount ?? 0
  )
  const geoguessPerfectGuesses = Number(geoguessStats?.perfectGuesses || 0)
  const geoguessBestErrorKm =
    typeof geoguessStats?.bestErrorKm === 'number' && Number.isFinite(geoguessStats.bestErrorKm)
      ? geoguessStats.bestErrorKm
      : null
  const geoguessXp = Number(geoguessStats?.geoXp || 0)
  const geoguessExplorerTitle = String(geoguessStats?.explorerTitle || 'Viajante Iniciante')
  const geoguessWinRate =
    geoguessMatchesTotal > 0 ? Math.round((geoguessWinsTotal / geoguessMatchesTotal) * 100) : 0

  const totalCombinedMatches = quizMatchesTotal + snakeMatchesTotal + geoguessMatchesTotal
  const totalCombinedWins = quizWinsTotal + snakeWinsTotal + geoguessWinsTotal
  const bestStreakDays = Math.max(Number(profile?.streak || 0), Number(profile?.best_streak || 0))
  const unlockedAchievementsCount = achievements.filter((a: any) => Boolean(a.unlocked)).length
  const achievementsPct =
    achievements.length > 0
      ? Math.round((unlockedAchievementsCount / achievements.length) * 100)
      : 0

  const resolvedTier =
    tierInfo?.tier ||
    getTierByWins(getTotalCompetitiveWins(quizWinsTotal, snakeWinsTotal, geoguessWinsTotal)).tier

  const comboCounts =
    snakeStats?.extraStats?.comboMasterCounts &&
    typeof snakeStats.extraStats.comboMasterCounts === 'object'
      ? snakeStats.extraStats.comboMasterCounts
      : {}
  const comboTotal = Number(snakeStats?.extraStats?.comboMasterTotal || 0)
  const comboBonus = Number(snakeStats?.extraStats?.comboMasterBonusScore || 0)

  const tierTitle = `${resolvedTier.emoji} ${resolvedTier.name}`

  return (
    <section
      aria-labelledby="hub-stats-title"
      className="play-card rounded-3xl p-5 sm:p-6 border border-white/12 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="hub-stats-title"
            className="text-lg sm:text-xl font-black text-white play-display flex items-center gap-2"
          >
            <TrendingUp size={18} className="text-cyan-300" aria-hidden="true" /> Resumo &amp; Estatísticas do Aluno
          </h2>
          <p className="text-xs text-slate-400">
            Desempenho geral da conta e métricas individuais organizadas por jogo.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={withAlunoParam('/impacto-play/historico')}
            onClick={() => playSfx.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 px-3 py-1.5 text-xs font-black text-cyan-200 transition"
          >
            <History size={13} aria-hidden="true" /> Histórico Completo
          </Link>
          {rankingEnabled !== false && (
            <Link
              href={withAlunoParam('/impacto-play/ranking')}
              onClick={() => playSfx.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/35 px-3 py-1.5 text-xs font-black text-amber-200 transition"
            >
              <Crown size={13} aria-hidden="true" /> Ranking Escolar
            </Link>
          )}
        </div>
      </div>

      {/* Bloco Global */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="play-subcard rounded-2xl p-3.5 text-center border border-white/10">
          <div className="text-[11px] font-bold text-slate-400">Partidas na Conta</div>
          <div className="text-xl font-black text-white tabular-nums mt-0.5">
            {totalCombinedMatches.toLocaleString('pt-BR')}
          </div>
        </div>
        <div className="play-subcard rounded-2xl p-3.5 text-center border border-white/10">
          <div className="text-[11px] font-bold text-slate-400">Vitórias Totais</div>
          <div className="text-xl font-black text-emerald-300 tabular-nums mt-0.5">
            {totalCombinedWins.toLocaleString('pt-BR')}
          </div>
        </div>
        <div className="play-subcard rounded-2xl p-3.5 text-center border border-white/10">
          <div className="text-[11px] font-bold text-slate-400">Recorde Ofensiva</div>
          <div className="text-xl font-black text-orange-300 tabular-nums mt-0.5">
            {bestStreakDays} {bestStreakDays === 1 ? 'dia' : 'dias'}
          </div>
        </div>
        <div
          className="play-subcard rounded-2xl p-3.5 text-center border border-white/10"
          title={`${unlockedAchievementsCount} de ${achievements.length} troféus`}
        >
          <div className="text-[11px] font-bold text-slate-400">Progresso Troféus</div>
          <div className="text-xl font-black text-amber-300 tabular-nums mt-0.5">
            {achievementsPct}%
          </div>
        </div>
      </div>

      {/* Resumos Individuais Separados por Jogo */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Resumo Quiz */}
        <div className="rounded-2xl bg-slate-950/65 border border-violet-400/25 p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-violet-200 flex items-center gap-1.5">
              ⚡ Resumo · Impacto - Quiz
            </span>
            <Link
              href={withAlunoParam('/impacto-play/historico?game=quiz')}
              onClick={() => playSfx.click()}
              className="text-[11px] font-bold text-violet-300 hover:text-violet-200 shrink-0"
            >
              Histórico Quiz →
            </Link>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="rounded-xl bg-white/[0.04] px-1.5 py-2">
              <div className="text-[10px] text-slate-400 font-bold">Partidas</div>
              <div className="text-sm font-black text-white tabular-nums">{quizMatchesTotal}</div>
            </div>
            <div className="rounded-xl bg-white/[0.04] px-1.5 py-2">
              <div className="text-[10px] text-slate-400 font-bold">Vitórias</div>
              <div className="text-sm font-black text-emerald-300 tabular-nums">{quizWinsTotal}</div>
            </div>
            <div className="rounded-xl bg-white/[0.04] px-1.5 py-2">
              <div className="text-[10px] text-slate-400 font-bold">Aproveit.</div>
              <div className="text-sm font-black text-cyan-300 tabular-nums">{quizWinRate}%</div>
            </div>
            {onOpenTiersModal ? (
              <button
                type="button"
                onClick={() => {
                  playSfx.click()
                  onOpenTiersModal()
                }}
                title={`${tierTitle} — ver patentes e requisitos`}
                className="rounded-xl bg-white/[0.04] hover:bg-white/[0.08] px-1.5 py-2 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-1"
              >
                <div className="text-[10px] text-slate-400 font-bold">Patente</div>
                <div className={cn('text-xs font-black truncate mt-0.5', resolvedTier.text || 'text-amber-200')}>
                  {resolvedTier.emoji} {resolvedTier.name}
                </div>
              </button>
            ) : (
              <div className="rounded-xl bg-white/[0.04] px-1.5 py-2" title={tierTitle}>
                <div className="text-[10px] text-slate-400 font-bold">Patente</div>
                <div className={cn('text-xs font-black truncate mt-0.5', resolvedTier.text || 'text-amber-200')}>
                  {resolvedTier.emoji} {resolvedTier.name}
                </div>
              </div>
            )}
          </div>
          {(quizQuestionsTotal > 0 || quizBestScore > 0) && (
            <div className="rounded-xl bg-white/[0.03] border border-violet-400/20 p-2.5 space-y-1.5 mt-auto">
              <div className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-wider">
                <span className="text-violet-200">🎯 DESEMPENHO QUIZ</span>
                <span className="text-slate-300 tabular-nums">{quizAccuracyPct}% precisão</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold border tabular-nums bg-slate-900/90 text-white border-violet-400/30">
                  <span>✅</span>
                  <span>Acertos</span>
                  <span className="text-emerald-300 font-black">
                    {quizCorrectTotal}/{quizQuestionsTotal}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold border tabular-nums bg-slate-900/90 text-white border-violet-400/30">
                  <span>🏆</span>
                  <span>Melhor Placar</span>
                  <span className="text-amber-300 font-black">
                    {quizBestScore.toLocaleString('pt-BR')}
                  </span>
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Resumo Snake */}
        <div className="rounded-2xl bg-slate-950/65 border border-emerald-400/25 p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-emerald-200 flex items-center gap-1.5">
              🐍 Resumo · IMPACTO - Snake
            </span>
            <Link
              href={withAlunoParam('/impacto-play/historico?game=snake')}
              onClick={() => playSfx.click()}
              className="text-[11px] font-bold text-emerald-300 hover:text-emerald-200 shrink-0"
            >
              Histórico Snake →
            </Link>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="rounded-xl bg-white/[0.04] px-1.5 py-2">
              <div className="text-[10px] text-slate-400 font-bold">Partidas</div>
              <div className="text-sm font-black text-white tabular-nums">{snakeMatchesTotal}</div>
            </div>
            <div className="rounded-xl bg-white/[0.04] px-1.5 py-2">
              <div className="text-[10px] text-slate-400 font-bold">Abates</div>
              <div className="text-sm font-black text-rose-300 tabular-nums">{snakeKillsTotal}</div>
            </div>
            <div className="rounded-xl bg-white/[0.04] px-1.5 py-2">
              <div className="text-[10px] text-slate-400 font-bold">Maior Massa</div>
              <div className="text-sm font-black text-cyan-300 tabular-nums">{snakeBestMass}</div>
            </div>
            <div className="rounded-xl bg-white/[0.04] px-1.5 py-2">
              <div className="text-[10px] text-slate-400 font-bold">Largura Máx.</div>
              <div className="text-sm font-black text-violet-300 tabular-nums">
                {snakeBestWidth.toFixed(1)}×
              </div>
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-amber-400/20 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-wider">
              <span className="text-amber-200">⚡ COMBO MASTER</span>
              <span className="text-slate-300 tabular-nums">
                {comboTotal} combos{' '}
                {comboBonus > 0 ? `· +${comboBonus.toLocaleString('pt-BR')} pts` : ''}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_SNAKE_SKILL_COMBO_IDS.map(cid => {
                const def = SNAKE_SKILL_COMBOS[cid]
                const count = Number(comboCounts[cid] || 0)
                return (
                  <span
                    key={cid}
                    title={`${def.name} — ${def.description}`}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold border tabular-nums',
                      count > 0
                        ? 'bg-slate-900/90 text-white border-amber-400/35'
                        : 'bg-slate-950/50 text-slate-500 border-white/8'
                    )}
                  >
                    <span>{def.icon}</span>
                    <span className="hidden sm:inline">{def.name}</span>
                    <span className={count > 0 ? 'text-amber-300 font-black' : 'text-slate-600'}>
                      {count}
                    </span>
                  </span>
                )
              })}
            </div>
          </div>
        </div>

        {/* Resumo GeoGuess */}
        <div className="rounded-2xl bg-slate-950/65 border border-sky-400/25 p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-sky-200 flex items-center gap-1.5">
              🌍 Resumo · Impacto - Geo
            </span>
            <Link
              href={withAlunoParam('/impacto-play/historico?game=geo')}
              onClick={() => playSfx.click()}
              className="text-[11px] font-bold text-sky-300 hover:text-sky-200 shrink-0"
            >
              Histórico Geo →
            </Link>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="rounded-xl bg-white/[0.04] px-1.5 py-2">
              <div className="text-[10px] text-slate-400 font-bold">Partidas</div>
              <div className="text-sm font-black text-white tabular-nums">{geoguessMatchesTotal}</div>
            </div>
            <div className="rounded-xl bg-white/[0.04] px-1.5 py-2">
              <div className="text-[10px] text-slate-400 font-bold">Vitórias</div>
              <div className="text-sm font-black text-emerald-300 tabular-nums">{geoguessWinsTotal}</div>
            </div>
            <div className="rounded-xl bg-white/[0.04] px-1.5 py-2">
              <div className="text-[10px] text-slate-400 font-bold">Países</div>
              <div className="text-sm font-black text-cyan-300 tabular-nums">{geoguessCountriesCount}</div>
            </div>
            <div className="rounded-xl bg-white/[0.04] px-1.5 py-2">
              <div className="text-[10px] text-slate-400 font-bold">Geo XP</div>
              <div className="text-sm font-black text-amber-200 tabular-nums">
                {geoguessXp.toLocaleString('pt-BR')}
              </div>
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-sky-400/20 p-2.5 space-y-2 mt-auto">
            <div className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-wider">
              <span className="text-sky-200 shrink-0">🧭 EXPLORADOR</span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/35 text-[9.5px] font-black text-sky-200 truncate max-w-[160px]">
                {geoguessExplorerTitle}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold border tabular-nums bg-slate-900/90 text-white border-sky-400/30">
                <span>🏛️</span>
                <span>Monumentos:</span>
                <span className="text-sky-300 font-black">{geoguessMonumentsCount}</span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold border tabular-nums bg-slate-900/90 text-white border-sky-400/30">
                <span>🎯</span>
                <span>5k Perfeitos:</span>
                <span className="text-amber-300 font-black">{geoguessPerfectGuesses}</span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold border tabular-nums bg-slate-900/90 text-white border-sky-400/30">
                <span>🏆</span>
                <span>Aproveit.:</span>
                <span className="text-emerald-300 font-black">{geoguessWinRate}%</span>
              </span>
              {geoguessBestErrorKm !== null && (
                <span className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold border tabular-nums bg-slate-900/90 text-white border-sky-400/30">
                  <span>📍</span>
                  <span>Melhor:</span>
                  <span className="text-cyan-300 font-black">
                    {formatDistanceKm(geoguessBestErrorKm)}
                  </span>
                </span>
              )}
            </div>
            <div className="pt-1 border-t border-white/[0.06]">
              <Link
                href={withAlunoParam(isGuardian ? '/impacto-play/geo' : '/impacto-play/geo?tab=passaporte')}
                onClick={() => playSfx.click()}
                className="inline-flex items-center justify-center w-full gap-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 px-2.5 py-1.5 text-[10.5px] font-black text-sky-100 transition"
              >
                {isGuardian
                  ? 'Ver Passaporte & Relatório Geo →'
                  : 'Ver Passaporte Virtual →'}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

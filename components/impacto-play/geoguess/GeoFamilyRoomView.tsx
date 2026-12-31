'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Eye,
  Gamepad2,
  History,
  Loader2,
  MapPin,
  Trophy,
} from 'lucide-react'
import { toast } from 'sonner'
import { formatDistanceKm } from '@/lib/impacto-play/geoguess/scoring'
import {
  GEOGUESS_MODES,
  countryCodeToFlagEmoji,
  type GeoMatchRoundSummary,
} from '@/lib/impacto-play/geoguess/types'
import {
  setGuardianPlayMode,
  usePlayContextParams,
} from '@/lib/impacto-play/guardianModeClient'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

export interface GeoFamilyRoomSummary {
  rank?: number
  isWinner?: boolean
  modeId?: string
  modeName?: string
  totalScore?: number
  avgErrorKm?: number
  bestErrorKm?: number
  countriesHit?: number
  perfectGuesses?: number
  xpAwarded?: number
  coinsAwarded?: number
  geoXpAwarded?: number
  roundSummaries?: GeoMatchRoundSummary[]
  podium?: Array<{
    rank: number
    playerId: string
    playerName: string
    turma?: string
    team?: string | null
    totalScore: number
    isBot?: boolean
    roundsCompleted?: number
  }>
}

interface GeoFamilyRoomViewProps {
  room?: any
  summary?: GeoFamilyRoomSummary | null
  studentPlayerId?: string
  studentDisplayName?: string
  errorMsg?: string | null
  withPlayContext: (href: string, overrideAlunoId?: string) => string
}

export const GeoFamilyRoomView: React.FC<GeoFamilyRoomViewProps> = ({
  room,
  summary,
  studentPlayerId,
  studentDisplayName = 'Estudante',
  errorMsg,
  withPlayContext,
}) => {
  const { alunoId, mirrorResponsavelId } = usePlayContextParams()
  const [activating, setActivating] = useState(false)

  const firstName = String(studentDisplayName || 'Estudante').split(' ')[0]
  const effectiveAlunoId = alunoId || studentPlayerId || ''
  const modeId = summary?.modeId || room?.mode
  const modeDef = GEOGUESS_MODES.find(m => m.id === modeId)
  const modeName = summary?.modeName || modeDef?.name || 'Impacto - Geo'
  const modeEmoji = modeDef?.emoji || '🌍'

  const handleActivateStudentPlay = async () => {
    if (activating) return
    setActivating(true)
    try {
      await setGuardianPlayMode({
        enabled: true,
        alunoId: effectiveAlunoId || undefined,
        espelharResponsavelId: mirrorResponsavelId || undefined,
      })
      playSfx.power()
      toast.success(`Visão de aluno ativada! Agora você pode jogar com ${firstName}.`)
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível ativar o modo de jogo.')
    } finally {
      setActivating(false)
    }
  }

  const hasFinishedReport = Boolean(
    summary && !room?.closedBeforeStart && !room?.closedWithoutRounds
  )
  const rounds = Array.isArray(summary?.roundSummaries) ? summary!.roundSummaries : []
  const podium = Array.isArray(summary?.podium) ? summary!.podium : []

  return (
    <div className="min-h-[100dvh] bg-slate-950 text-white px-4 py-5 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Compact Family Top Bar */}
        <header className="rounded-2xl border border-cyan-400/25 bg-slate-900/80 backdrop-blur-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <Link
              href={withPlayContext('/impacto-play/geo')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-bold text-slate-200 hover:text-white transition"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              Voltar ao Impacto Geo
            </Link>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-[10px] font-black uppercase tracking-wider text-cyan-200">
              <Eye size={11} aria-hidden="true" />
              Visão Família • Somente Leitura
            </span>
          </div>

          <button
            type="button"
            disabled={activating}
            onClick={() => void handleActivateStudentPlay()}
            className="min-h-[34px] px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-500 hover:brightness-110 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
          >
            {activating ? (
              <Loader2 size={13} className="animate-spin" aria-hidden="true" />
            ) : (
              <Gamepad2 size={14} aria-hidden="true" />
            )}
            Jogar com o aluno
          </button>
        </header>

        {hasFinishedReport ? (
          <div className="space-y-5">
            {/* Finished Match Header */}
            <section className="play-card rounded-3xl p-5 sm:p-6 border border-cyan-400/30 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center text-2xl shrink-0">
                    {modeEmoji}
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/18 border border-emerald-400/35 text-[10px] font-black uppercase text-emerald-200">
                      <CheckCircle2 size={11} aria-hidden="true" />
                      Partida Concluída
                    </div>
                    <h1 className="text-xl sm:text-2xl font-black text-white play-display truncate">
                      {modeName}
                    </h1>
                    <p className="text-xs text-slate-400">
                      Relatório informativo da expedição de{' '}
                      <strong className="text-slate-200">{studentDisplayName}</strong>.
                    </p>
                  </div>
                </div>

                {summary?.isWinner && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-amber-500/18 border border-amber-400/40 text-amber-200 text-xs font-black">
                    <Trophy size={14} aria-hidden="true" /> 1º Lugar
                  </span>
                )}
              </div>

              {/* Student KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Colocação</div>
                  <div className="text-lg font-black text-white tabular-nums mt-0.5">
                    #{Number(summary?.rank || 1)}º
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Pontuação</div>
                  <div className="text-lg font-black text-amber-200 tabular-nums mt-0.5">
                    {Number(summary?.totalScore || 0).toLocaleString('pt-BR')}
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Melhor Precisão</div>
                  <div className="text-lg font-black text-cyan-200 tabular-nums mt-0.5">
                    {Number.isFinite(Number(summary?.bestErrorKm))
                      ? formatDistanceKm(Number(summary?.bestErrorKm || 0))
                      : '—'}
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Erro Médio</div>
                  <div className="text-lg font-black text-slate-200 tabular-nums mt-0.5">
                    {Number.isFinite(Number(summary?.avgErrorKm))
                      ? formatDistanceKm(Number(summary?.avgErrorKm || 0))
                      : '—'}
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Países Acertados</div>
                  <div className="text-base font-black text-emerald-200 tabular-nums mt-0.5">
                    {Number(summary?.countriesHit || 0)}
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Perfect (5K)</div>
                  <div className="text-base font-black text-amber-200 tabular-nums mt-0.5">
                    {Number(summary?.perfectGuesses || 0)}
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Geo XP</div>
                  <div className="text-base font-black text-cyan-200 tabular-nums mt-0.5">
                    +{Number(summary?.geoXpAwarded || 0).toLocaleString('pt-BR')}
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Recompensas</div>
                  <div className="text-xs font-black text-slate-200 tabular-nums mt-1">
                    +{Number(summary?.xpAwarded || 0)} XP • +{Number(summary?.coinsAwarded || 0)} 🪙
                  </div>
                </div>
              </div>
            </section>

            {/* Final Standings */}
            {podium.length > 0 && (
              <section className="play-card rounded-3xl p-5 border border-white/12 space-y-3">
                <h2 className="text-base font-black text-white play-display flex items-center gap-2">
                  <Trophy size={16} className="text-amber-300" aria-hidden="true" />
                  Classificação Final
                </h2>
                <div className="space-y-2">
                  {podium.map(entry => {
                    const isStudent = studentPlayerId && entry.playerId === studentPlayerId
                    return (
                      <div
                        key={`${entry.playerId}-${entry.rank}`}
                        className={cn(
                          'rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-3',
                          isStudent
                            ? 'bg-cyan-500/14 border-cyan-400/45'
                            : 'bg-slate-950/60 border-white/10'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-white/[0.06] border border-white/12 text-xs font-black flex items-center justify-center shrink-0 tabular-nums">
                            {entry.rank}º
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-white truncate">
                              {entry.playerName}{' '}
                              {isStudent && (
                                <span className="text-[10px] font-black text-cyan-200 ml-1">
                                  ({firstName})
                                </span>
                              )}
                            </div>
                            {(entry.turma || entry.team) && (
                              <div className="text-[11px] text-slate-400 truncate">
                                {[entry.turma, entry.team].filter(Boolean).join(' • ')}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          {typeof entry.roundsCompleted === 'number' && (
                            <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/35 text-[10px] font-bold text-sky-200 whitespace-nowrap">
                              {entry.roundsCompleted} {entry.roundsCompleted === 1 ? 'rodada' : 'rodadas'}
                            </span>
                          )}
                          <span className="text-sm font-black text-amber-200">
                            {Number(entry.totalScore || 0).toLocaleString('pt-BR')} pts
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            )}

            {/* Round Summaries */}
            {rounds.length > 0 && (
              <section className="play-card rounded-3xl p-5 border border-white/12 space-y-3">
                <h2 className="text-base font-black text-white play-display flex items-center gap-2">
                  <MapPin size={16} className="text-emerald-300" aria-hidden="true" />
                  Resumo das Rodadas ({rounds.length})
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {rounds.map(r => (
                    <article
                      key={`round-${r.roundIndex}`}
                      className="rounded-2xl bg-slate-950/65 border border-white/10 p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xl shrink-0" aria-hidden="true">
                            {countryCodeToFlagEmoji(r.countryCode)}
                          </span>
                          <div className="min-w-0">
                            <div className="text-[10px] font-black uppercase text-slate-400 tabular-nums">
                              Rodada {r.roundIndex + 1}
                            </div>
                            <h3 className="text-sm font-black text-white truncate">
                              {r.destinationName}
                            </h3>
                            <p className="text-[11px] text-slate-400 truncate">
                              {[r.city, r.country].filter(Boolean).join(', ')}
                            </p>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-lg bg-white/[0.06] border border-white/12 text-xs font-black text-amber-200 tabular-nums shrink-0">
                          {Number(r.roundScore || 0).toLocaleString('pt-BR')} pts
                        </span>
                      </div>
                      <div className="text-[11px] text-cyan-200 font-bold tabular-nums">
                        {r.timedOut
                          ? 'Tempo esgotado nesta rodada'
                          : `Distância do palpite: ${formatDistanceKm(Number(r.distanceKm || 0))}`}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {/* Read-only exit actions */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                href={withPlayContext('/impacto-play/geo')}
                className="px-5 py-2.5 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-black text-white inline-flex items-center gap-1.5 transition"
              >
                <ArrowLeft size={14} aria-hidden="true" /> Voltar ao Resumo do Impacto Geo
              </Link>
              <Link
                href={withPlayContext('/impacto-play/geo?tab=passaporte')}
                className="px-5 py-2.5 rounded-2xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/40 text-xs font-black text-emerald-100 inline-flex items-center gap-1.5 transition"
              >
                <BookOpen size={14} aria-hidden="true" /> Ver Passaporte
              </Link>
            </div>
          </div>
        ) : (
          <section className="play-card rounded-3xl p-8 max-w-xl mx-auto text-center space-y-4 border border-white/12 my-10">
            <div className="w-14 h-14 rounded-2xl bg-cyan-500/15 border border-cyan-400/35 text-2xl flex items-center justify-center mx-auto">
              {errorMsg ? '🧭' : modeEmoji}
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-black text-white play-display">
                {errorMsg ? 'Partida Indisponível' : room?.title || modeName}
              </h1>
              {!errorMsg && room?.status && (
                <span className="inline-flex px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-[10px] font-black uppercase text-cyan-200">
                  {room.status === 'waiting'
                    ? 'Aguardando início'
                    : room.status === 'playing' || room.status === 'revealing'
                      ? 'Partida em andamento'
                      : 'Resumo encerrado'}
                </span>
              )}
              <p className="text-sm text-slate-300 leading-relaxed pt-1">
                {errorMsg
                  ? 'Não foi possível carregar os detalhes desta sala na Visão Família.'
                  : `Na Visão Família, o Impacto - Geo exibe apenas acompanhamento e resultados. Para participar ou jogar partidas com ${firstName}, ative "Jogar com o aluno".`}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <Link
                href={withPlayContext('/impacto-play/geo')}
                className="px-4 py-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-100 text-xs font-black inline-flex items-center gap-1.5 transition"
              >
                <ArrowLeft size={14} aria-hidden="true" /> Voltar ao Impacto Geo
              </Link>
              <Link
                href={withPlayContext('/impacto-play/geo?tab=expedicoes')}
                className="px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-slate-200 text-xs font-black inline-flex items-center gap-1.5 transition"
              >
                <History size={14} aria-hidden="true" /> Ver Expedições Concluídas
              </Link>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}

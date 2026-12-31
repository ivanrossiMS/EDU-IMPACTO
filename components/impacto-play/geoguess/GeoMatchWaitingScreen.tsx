'use client'

import React, { useMemo } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  Loader2,
  LogOut,
  Trophy,
  Users,
} from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'

export interface GeoMatchWaitingScreenProps {
  mode: 'corrida_global' | 'sobrevivencia'
  room: any
  myPlayerId: string
  myScore: number
  hasLeftMatch: boolean
  isStaffSpectator?: boolean
  leavingRoom?: boolean
  finalizingResults?: boolean
  isBotOnlyRemaining?: boolean
  fastForwardingBots?: boolean
  lastEliminatedBanner?: { roundIndex: number; playerName: string; isBot?: boolean } | null
  activeHumansCount?: number
  onEnterLiveSpectate?: () => void
  onFastForwardBots?: () => void
  onBackToLobby: () => void
  onLeaveMatch: () => void
  onCloseRoom?: () => void
}

interface RosterRow {
  playerId: string
  playerName: string
  avatarUrl?: string | null
  turma?: string
  isBot: boolean
  hasLeft: boolean
  leftReason?: string | null
  totalScore: number
  roundsCompleted: number
  eliminatedRound: number | null
  raceFinished: boolean
  hasLockedCurrent: boolean
}

export function GeoMatchWaitingScreen({
  mode,
  room,
  myPlayerId,
  myScore,
  hasLeftMatch,
  isStaffSpectator = false,
  leavingRoom = false,
  finalizingResults = false,
  isBotOnlyRemaining = false,
  fastForwardingBots = false,
  lastEliminatedBanner = null,
  activeHumansCount = 0,
  onEnterLiveSpectate,
  onFastForwardBots,
  onBackToLobby,
  onLeaveMatch,
  onCloseRoom,
}: GeoMatchWaitingScreenProps) {
  const isRace = mode === 'corrida_global'

  const roster: RosterRow[] = useMemo(() => {
    const participants: any[] = Array.isArray(room?.participants) ? room.participants : []
    const liveBoard: any[] = isRace && Array.isArray(room?.liveRaceBoard) ? room.liveRaceBoard : []

    if (isRace && liveBoard.length > 0) {
      const partMap = new Map(participants.map(p => [String(p.playerId), p]))
      return liveBoard.map(b => {
        const p = partMap.get(String(b.playerId))
        return {
          playerId: String(b.playerId),
          playerName: String(b.playerName || p?.playerName || 'Jogador'),
          avatarUrl: b.avatarUrl || p?.avatarUrl || null,
          turma: p?.turma,
          isBot: Boolean(b.isBot ?? p?.isBot),
          hasLeft: Boolean(b.hasLeft ?? p?.hasLeft),
          leftReason: b.leftReason ?? p?.leftReason ?? null,
          totalScore: Number(b.totalScore ?? p?.totalScore ?? 0),
          roundsCompleted: Number(b.roundsCompleted ?? p?.roundsCompleted ?? 0),
          eliminatedRound: p?.eliminatedRound ?? null,
          raceFinished: Boolean(b.raceFinished ?? p?.raceFinished),
          hasLockedCurrent: Boolean(p?.hasLockedCurrent),
        }
      })
    }

    return participants.map(p => ({
      playerId: String(p.playerId),
      playerName: String(p.playerName || 'Jogador'),
      avatarUrl: p.avatarUrl || null,
      turma: p.turma,
      isBot: Boolean(p.isBot),
      hasLeft: Boolean(p.hasLeft),
      leftReason: p.leftReason ?? null,
      totalScore: Number(p.totalScore || 0),
      roundsCompleted: Number(p.roundsCompleted || 0),
      eliminatedRound:
        p.eliminatedRound === null || p.eliminatedRound === undefined
          ? null
          : Number(p.eliminatedRound),
      raceFinished: Boolean(p.raceFinished),
      hasLockedCurrent: Boolean(p.hasLockedCurrent),
    }))
  }, [isRace, room?.participants, room?.liveRaceBoard])

  const myRow = useMemo(
    () => roster.find(r => r.playerId === myPlayerId) || null,
    [roster, myPlayerId]
  )
  const myRank = useMemo(() => {
    const idx = roster.findIndex(r => r.playerId === myPlayerId)
    return idx >= 0 ? idx + 1 : null
  }, [roster, myPlayerId])

  const raceHumans = roster.filter(r => !r.isBot)
  const raceTotalCount =
    Number(room?.raceTotalHumansCount || 0) || Math.max(1, raceHumans.length)
  const raceFinishedCount =
    typeof room?.raceFinishedHumansCount === 'number'
      ? Math.min(raceTotalCount, room.raceFinishedHumansCount)
      : raceHumans.filter(r => r.raceFinished || r.hasLeft).length

  const survivalTotalCount =
    Number(room?.survivalTotalCount || 0) || Math.max(1, roster.length)
  const survivalFinishedCount =
    typeof room?.survivalFinishedCount === 'number'
      ? Math.min(survivalTotalCount, room.survivalFinishedCount)
      : roster.filter(r => r.hasLeft || r.eliminatedRound !== null).length
  const aliveTotalCount =
    typeof room?.aliveTotalCount === 'number'
      ? room.aliveTotalCount
      : Math.max(0, survivalTotalCount - survivalFinishedCount)
  const lockedHumansCount = Number(room?.lockedHumansCount ?? 0)
  const aliveHumansCount = Number(room?.aliveHumansCount ?? 0)
  const currentRoundNum = Number(room?.currentRound ?? 0) + 1
  const myElimRound =
    room?.myEliminatedRound !== null && room?.myEliminatedRound !== undefined
      ? Number(room.myEliminatedRound)
      : myRow?.eliminatedRound ?? null

  const finishedCount = isRace ? raceFinishedCount : survivalFinishedCount
  const totalCount = isRace ? raceTotalCount : survivalTotalCount
  const progressMax = isRace ? Math.max(1, raceTotalCount) : Math.max(1, survivalTotalCount - 1)
  const progressValue = finalizingResults
    ? progressMax
    : Math.min(progressMax, Math.max(0, finishedCount))

  const accentBorder = isRace ? 'border-sky-400/40' : 'border-orange-400/40'
  const accentFill = isRace
    ? 'linear-gradient(90deg, #38bdf8, #22d3ee, #34d399)'
    : 'linear-gradient(90deg, #fb923c, #f59e0b, #f43f5e)'

  const headline = finalizingResults
    ? 'Todos terminaram! Preparando pódio...'
    : isBotOnlyRemaining
      ? 'Disputa final na arena!'
      : 'Aguardando todos terminarem'

  const subtitle = finalizingResults
    ? 'Consolidando pontuação final, classificação completa e recompensas...'
    : isRace
      ? 'Seu tempo acabou e sua pontuação já está salva. Assim que todos os jogadores finalizarem, o pódio completo aparecerá automaticamente!'
      : hasLeftMatch
        ? 'Sua pontuação está congelada. O resultado final completo será liberado assim que a arena terminar!'
        : isBotOnlyRemaining
          ? `Você foi eliminado${myElimRound !== null ? ` na Rodada ${myElimRound + 1}` : ''}, mas os ${aliveTotalCount} bots sobreviventes estão disputando as rodadas finais para definir o verdadeiro campeão!`
          : myElimRound !== null
            ? `Você foi eliminado na Rodada ${myElimRound + 1}. Aguardando os demais terminarem para sair o resultado completo e correto!`
            : 'Acompanhe o andamento da arena em tempo real até restar o vencedor!'

  const statusPillLabel = isRace
    ? `${finishedCount} / ${totalCount} finalizaram`
    : `${finishedCount} / ${totalCount} encerraram`

  const progressAriaLabel = isRace
    ? `Progresso de conclusão da Corrida Global: ${finishedCount} de ${totalCount} jogadores finalizaram`
    : `Progresso da Sobrevivência: ${finishedCount} de ${totalCount} participantes encerraram`

  return (
    <div className="min-h-[100dvh] w-full bg-slate-950 text-white flex flex-col items-center justify-center px-3 py-6 sm:p-6 overflow-y-auto">
      <div
        className={`relative w-full max-w-2xl play-card rounded-[1.85rem] border ${accentBorder} p-5 sm:p-7 shadow-2xl space-y-5 overflow-hidden`}
        style={{
          boxShadow: isRace
            ? '0 24px 64px -20px rgba(0,0,0,0.9), 0 0 42px -18px rgba(56,189,248,0.45)'
            : '0 24px 64px -20px rgba(0,0,0,0.9), 0 0 42px -18px rgba(249,115,22,0.42)',
        }}
      >
        {/* Top Ambient Aura */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-40 rounded-full blur-3xl opacity-45 ${
            isRace ? 'bg-sky-500/40' : 'bg-orange-500/40'
          }`}
        />

        {/* Header */}
        <div className="relative z-10 flex flex-col items-center text-center gap-3">
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10px] font-black uppercase tracking-[0.2em] ${
              isRace
                ? 'bg-sky-500/18 border-sky-400/45 text-sky-200'
                : 'bg-orange-500/18 border-orange-400/45 text-orange-200'
            }`}
          >
            {isRace ? (
              <>
                <Clock size={12} aria-hidden="true" /> Corrida Global
              </>
            ) : (
              <>
                <Flame size={12} aria-hidden="true" /> Sobrevivência · Rodada {currentRoundNum}
              </>
            )}
          </div>

          <div
            className={`relative w-16 h-16 rounded-full border-2 flex items-center justify-center shadow-xl ${
              finalizingResults
                ? 'bg-emerald-500/20 border-emerald-300/70'
                : isRace
                  ? 'bg-sky-500/15 border-sky-300/60'
                  : 'bg-orange-500/15 border-orange-300/60'
            }`}
          >
            {finalizingResults ? (
              <Trophy size={28} className="text-emerald-200" aria-hidden="true" />
            ) : (
              <Loader2
                size={28}
                className={`animate-spin ${isRace ? 'text-sky-200' : 'text-orange-200'}`}
                aria-hidden="true"
              />
            )}
          </div>

          <div className="space-y-1.5 max-w-lg" role="status" aria-live="polite">
            <h1 className="text-xl sm:text-2xl font-black text-white play-display leading-tight">
              {headline}
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed">{subtitle}</p>
          </div>

          {/* Primary X/X Counter Pill & Progress Bar */}
          <div className="w-full max-w-md space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border text-xs sm:text-sm font-black tabular-nums ${
                  finalizingResults
                    ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-100'
                    : isRace
                      ? 'bg-slate-950/90 border-sky-400/45 text-sky-100'
                      : 'bg-slate-950/90 border-orange-400/45 text-orange-100'
                }`}
              >
                <Users size={14} aria-hidden="true" />
                {statusPillLabel}
              </span>

              {!isRace && (
                <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-rose-500/15 border border-rose-400/40 text-xs font-black text-rose-100 tabular-nums">
                  <Flame size={12} aria-hidden="true" />
                  Restam {aliveTotalCount} {aliveTotalCount === 1 ? 'vivo' : 'vivos'}
                </span>
              )}

              {!isRace && !finalizingResults && isBotOnlyRemaining && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-cyan-500/18 border border-cyan-400/45 text-[11px] font-black text-cyan-100 tabular-nums">
                  🤖 Bots disputando Rodada {currentRoundNum}...
                </span>
              )}

              {!isRace && !finalizingResults && !isBotOnlyRemaining && room?.status === 'playing' && aliveHumansCount > 0 && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-cyan-500/12 border border-cyan-400/35 text-[11px] font-bold text-cyan-100 tabular-nums">
                  R{currentRoundNum}: {lockedHumansCount}/{aliveHumansCount} palpitaram
                </span>
              )}

              {!isRace && !finalizingResults && lastEliminatedBanner && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-rose-500/15 border border-rose-400/35 text-[10.5px] font-bold text-rose-200">
                  💀 {lastEliminatedBanner.isBot ? '🤖 ' : ''}
                  {lastEliminatedBanner.playerName.split(' ')[0]} caiu na R{lastEliminatedBanner.roundIndex + 1}
                </span>
              )}
            </div>

            <progress
              className="geo-wait-progress w-full h-2.5 block"
              value={progressValue}
              max={progressMax}
              aria-label={progressAriaLabel}
              style={{ ['--geo-progress-fill' as any]: accentFill }}
            />
          </div>
        </div>

        {/* Personal Frozen Telemetry Strip */}
        <div className="relative z-10 grid grid-cols-3 gap-2 sm:gap-3">
          <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 text-center">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
              {isRace ? 'Seus Pontos' : 'Sua Pontuação'}
            </div>
            <div className="text-base sm:text-lg font-black text-emerald-300 tabular-nums mt-0.5">
              {Number(myRow?.totalScore ?? myScore ?? 0).toLocaleString('pt-BR')}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 text-center">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
              {isRace ? 'Destinos' : 'Status'}
            </div>
            <div
              className={`text-sm sm:text-base font-black tabular-nums mt-1 truncate ${
                isRace
                  ? 'text-sky-200'
                  : myElimRound !== null
                    ? 'text-rose-200'
                    : 'text-amber-200'
              }`}
            >
              {isRace
                ? `${myRow?.roundsCompleted ?? 0} ${myRow?.roundsCompleted === 1 ? 'feito' : 'feitos'}`
                : hasLeftMatch
                  ? 'Saiu'
                  : myElimRound !== null
                    ? `Elim. R${myElimRound + 1}`
                    : 'Espectador'}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 text-center">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
              Posição Parcial
            </div>
            <div className="text-base sm:text-lg font-black text-amber-300 tabular-nums mt-0.5">
              {myRank !== null ? `#${myRank}º` : '—'}
            </div>
          </div>
        </div>

        {/* Live Arena / Race Standings */}
        <div className="relative z-10 rounded-2xl bg-slate-950/75 border border-white/10 overflow-hidden">
          <div className="px-3.5 py-2 border-b border-white/[0.08] bg-white/[0.02] flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-300">
              <Trophy size={12} className="text-amber-300" aria-hidden="true" />
              {isRace ? 'Classificação Parcial da Corrida' : 'Situação da Arena'}
            </span>
            <span className="text-[10px] font-bold text-slate-400 tabular-nums">
              {roster.length} {roster.length === 1 ? 'participante' : 'participantes'}
            </span>
          </div>

          <div className="max-h-60 sm:max-h-72 overflow-y-auto overscroll-contain divide-y divide-white/[0.06]">
            {roster.map((row, idx) => {
              const isMe = row.playerId === myPlayerId
              const isElim = row.eliminatedRound !== null

              let statusBadge: React.ReactNode = null
              if (isRace) {
                if (row.isBot) {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded-full bg-violet-500/18 border border-violet-400/35 text-[9.5px] font-black text-violet-200 whitespace-nowrap">
                      Bot
                    </span>
                  )
                } else if (row.hasLeft) {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/18 border border-amber-400/40 text-[9.5px] font-black text-amber-200 whitespace-nowrap">
                      Saiu
                    </span>
                  )
                } else if (row.raceFinished || finalizingResults) {
                  statusBadge = (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/18 border border-emerald-400/45 text-[9.5px] font-black text-emerald-200 whitespace-nowrap">
                      <CheckCircle2 size={10} aria-hidden="true" /> Terminou
                    </span>
                  )
                } else {
                  statusBadge = (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/18 border border-sky-400/45 text-[9.5px] font-black text-sky-200 whitespace-nowrap">
                      <Clock size={10} aria-hidden="true" /> Jogando...
                    </span>
                  )
                }
              } else {
                if (row.hasLeft && !isElim) {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/18 border border-amber-400/40 text-[9.5px] font-black text-amber-200 whitespace-nowrap">
                      Saiu
                    </span>
                  )
                } else if (isElim) {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/18 border border-rose-400/40 text-[9.5px] font-black text-rose-200 whitespace-nowrap tabular-nums">
                      💀 Elim. R{row.eliminatedRound! + 1}
                    </span>
                  )
                } else if (row.isBot) {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/18 border border-emerald-400/40 text-[9.5px] font-black text-emerald-200 whitespace-nowrap">
                      {isBotOnlyRemaining ? '🔥 Disputando...' : 'Vivo'}
                    </span>
                  )
                } else if (room?.status === 'playing') {
                  statusBadge = row.hasLockedCurrent ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/18 border border-emerald-400/45 text-[9.5px] font-black text-emerald-200 whitespace-nowrap">
                      <CheckCircle2 size={10} aria-hidden="true" /> Travou
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-500/18 border border-orange-400/45 text-[9.5px] font-black text-orange-200 whitespace-nowrap">
                      <Clock size={10} aria-hidden="true" /> Jogando...
                    </span>
                  )
                } else {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/18 border border-emerald-400/40 text-[9.5px] font-black text-emerald-200 whitespace-nowrap">
                      Sobreviveu
                    </span>
                  )
                }
              }

              return (
                <div
                  key={row.playerId}
                  className={`px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors ${
                    isMe
                      ? 'bg-cyan-400/[0.12]'
                      : row.hasLeft || isElim
                        ? 'opacity-70'
                        : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-6 shrink-0 text-center text-xs font-black tabular-nums ${
                        idx === 0
                          ? 'text-amber-300'
                          : idx === 1
                            ? 'text-slate-200'
                            : idx === 2
                              ? 'text-amber-500/90'
                              : 'text-slate-500'
                      }`}
                    >
                      {idx + 1}º
                    </span>
                    <AvatarComposer
                      avatarUrl={row.avatarUrl || '/play/avatars/default-impacto.png'}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`text-xs font-black truncate ${
                            isMe ? 'text-white' : 'text-slate-200'
                          }`}
                        >
                          {row.isBot ? '🤖 ' : ''}
                          {row.playerName.split(' ')[0]}
                        </span>
                        {isMe && (
                          <span className="shrink-0 px-1.5 py-px rounded-full bg-cyan-400/20 border border-cyan-300/40 text-[8.5px] font-black uppercase tracking-wider text-cyan-200">
                            Você
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        {row.roundsCompleted}{' '}
                        {row.roundsCompleted === 1 ? 'rodada' : 'rodadas'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="hidden sm:inline-flex">{statusBadge}</span>
                    <div className="text-right tabular-nums">
                      <div
                        className={`text-xs font-black ${
                          isMe ? 'text-cyan-200' : 'text-emerald-300'
                        }`}
                      >
                        {row.totalScore.toLocaleString('pt-BR')}
                      </div>
                      <div className="sm:hidden mt-0.5">{statusBadge}</div>
                      <div className="hidden sm:block text-[9px] font-bold text-slate-500">
                        pts
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Action Bar */}
        <div className="relative z-10 flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-2.5 pt-1">
          {onEnterLiveSpectate && activeHumansCount > 0 && !finalizingResults && (
            <button
              type="button"
              onClick={onEnterLiveSpectate}
              className="flex-1 min-h-[46px] px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-emerald-400 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-lg"
            >
              <Eye size={16} aria-hidden="true" />
              Assistir Humanos ao Vivo ({activeHumansCount})
            </button>
          )}

          {!isRace && isBotOnlyRemaining && onFastForwardBots && !finalizingResults && (
            <button
              type="button"
              disabled={fastForwardingBots || leavingRoom}
              onClick={onFastForwardBots}
              className="flex-1 min-h-[46px] px-5 py-3 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition shadow-lg"
            >
              {fastForwardingBots ? (
                <>
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                  Simulando rodadas finais...
                </>
              ) : (
                <>⚡ Ver Resultado Final Agora</>
              )}
            </button>
          )}

          {isRace || hasLeftMatch ? (
            <button
              type="button"
              onClick={onBackToLobby}
              className="flex-1 min-h-[46px] px-5 py-3 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-lg"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Voltar ao Lobby (Resultado sai ao fim)
            </button>
          ) : (
            <button
              type="button"
              disabled={leavingRoom || fastForwardingBots}
              onClick={onLeaveMatch}
              className="flex-1 min-h-[46px] px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/18 border border-white/20 text-white font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition"
            >
              <LogOut size={15} aria-hidden="true" />
              {leavingRoom ? 'Saindo...' : 'Sair Agora (Resultado sai ao encerrar)'}
            </button>
          )}

          {isStaffSpectator && onCloseRoom && (
            <button
              type="button"
              disabled={leavingRoom}
              onClick={onCloseRoom}
              className="min-h-[46px] px-5 py-3 rounded-2xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/45 text-rose-200 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition"
            >
              Encerrar Sala para Todos
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

'use client'

import React from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  CheckCircle2,
  Gamepad2,
  Gift,
  Globe,
  History,
  Loader2,
  Lock,
  Plus,
  Swords,
  Target,
  Trophy,
  Zap,
} from 'lucide-react'
import { DIFFICULTY_META, MODE_META } from '@/components/impacto-play/arena/types'
import { PLAY_THEMES, type PlayDifficulty, type PlayRoomMode } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface HubActivityPanelsProps {
  playerId: string
  missions: any[]
  openRooms: any[]
  achievements: any[]
  recentDuels: any[]
  claimingMissionId: string | null
  joiningRoomId: string | null
  onClaimMission: (missionId: string) => void
  onJoinRoom: (roomId: string) => void
  withAlunoParam: (href: string) => string
}

export const HubActivityPanels: React.FC<HubActivityPanelsProps> = ({
  playerId,
  missions,
  openRooms,
  achievements,
  recentDuels,
  claimingMissionId,
  joiningRoomId,
  onClaimMission,
  onJoinRoom,
  withAlunoParam,
}) => {
  const reducedMotion = useReducedMotion()

  // Prioritize claimable missions first, then incomplete, then already claimed
  const sortedMissions = [...missions].sort((a, b) => {
    const aReady = (a.current_count || 0) >= (a.target_count || 1) && !a.claimed_at
    const bReady = (b.current_count || 0) >= (b.target_count || 1) && !b.claimed_at
    if (aReady !== bReady) return aReady ? -1 : 1
    const aClaimed = Boolean(a.claimed_at)
    const bClaimed = Boolean(b.claimed_at)
    if (aClaimed !== bClaimed) return aClaimed ? 1 : -1
    return 0
  })

  const claimableCount = missions.filter(
    m => (m.current_count || 0) >= (m.target_count || 1) && !m.claimed_at
  ).length

  // Show unlocked trophies and closest-to-unlock trophies
  const featuredAchievements = [...achievements]
    .sort((a, b) => {
      if (Boolean(a.unlocked) !== Boolean(b.unlocked)) return a.unlocked ? -1 : 1
      return Number(b.progress_pct || 0) - Number(a.progress_pct || 0)
    })
    .slice(0, 4)

  const unlockedCount = achievements.filter(a => a.unlocked).length

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Row 1: Missões Ativas + Salas Públicas Abertas */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {/* Left: Missões Ativas com Resgate Direto */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.14 }}
          className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 border border-white/14"
        >
          <div className="flex items-center justify-between gap-2 flex-nowrap">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
                <Target size={18} aria-hidden="true" />
              </div>
              <h2 className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2 whitespace-nowrap">
                <span>Missões Ativas</span>
                {claimableCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 text-[10px] font-black whitespace-nowrap shrink-0">
                    {claimableCount} pronta{claimableCount === 1 ? '' : 's'}!
                  </span>
                )}
              </h2>
            </div>

            <Link
              href={withAlunoParam('/impacto-play/missoes')}
              onClick={() => playSfx.click()}
              className="text-xs font-black text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>Ver todas</span>
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>

          {sortedMissions.length === 0 ? (
            <div className="rounded-2xl play-subcard p-8 text-center text-sm text-slate-300">
              Nenhuma missão ativa no momento.
            </div>
          ) : (
            <div className="space-y-3">
              {sortedMissions.slice(0, 3).map(m => {
                const target = Math.max(1, Number(m.target_count || 1))
                const current = Math.min(Number(m.current_count || 0), target)
                const pct = Math.min(100, Math.round((current / target) * 100))
                const isCompleted = current >= target
                const isClaimed = Boolean(m.claimed_at)
                const isClaimable = isCompleted && !isClaimed
                const isBusy = claimingMissionId === m.id

                return (
                  <div
                    key={m.id}
                    className={cn(
                      'p-3 sm:p-4 rounded-2xl border transition-all space-y-2.5 sm:space-y-3',
                      isClaimable
                        ? 'bg-gradient-to-r from-emerald-500/18 via-cyan-500/10 to-slate-950/85 border-emerald-400/55 shadow-[0_10px_28px_-14px_rgba(16,185,129,0.6)]'
                        : isClaimed
                          ? 'play-subcard border-emerald-400/20 opacity-85'
                          : 'play-subcard'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border whitespace-nowrap shrink-0',
                            m.type === 'weekly'
                              ? 'bg-violet-500/20 border-violet-400/35 text-violet-200'
                              : 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200'
                          )}
                        >
                          {m.type === 'weekly' ? 'Semanal' : 'Diária'}
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-white leading-snug truncate">
                          {m.title}
                        </span>
                      </div>

                      <span className="px-2 py-0.5 rounded-lg bg-amber-500/12 border border-amber-400/25 text-[11px] font-black text-amber-200 whitespace-nowrap shrink-0 tabular-nums">
                        +{m.reward_xp} XP • +{m.reward_coins} 🪙
                      </span>
                    </div>

                    <div className="flex flex-wrap min-[380px]:flex-nowrap items-center gap-2.5 sm:gap-3">
                      <div className="flex-1 min-w-[100px] h-2.5 bg-white/10 rounded-full overflow-hidden">
                        <motion.div
                          initial={reducedMotion ? false : { width: 0 }}
                          animate={{ width: `${Math.max(pct > 0 ? 4 : 0, pct)}%` }}
                          transition={{ duration: 0.6 }}
                          className={cn(
                            'h-full rounded-full',
                            isCompleted
                              ? 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                              : 'bg-gradient-to-r from-violet-500 to-cyan-400'
                          )}
                        />
                      </div>

                      <span className="text-xs font-black text-slate-100 tabular-nums whitespace-nowrap shrink-0">
                        {current}/{target}
                      </span>

                      {isClaimable ? (
                        <button
                          type="button"
                          disabled={Boolean(claimingMissionId)}
                          onClick={() => onClaimMission(m.id)}
                          className="play-power-sheen px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-400 hover:brightness-110 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shadow-lg cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                        >
                          {isBusy ? (
                            <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                          ) : (
                            <Gift size={13} aria-hidden="true" />
                          )}
                          <span>{isBusy ? 'Resgatando...' : 'Resgatar'}</span>
                        </button>
                      ) : isClaimed ? (
                        <span className="px-2.5 py-1 rounded-xl bg-emerald-500/18 border border-emerald-400/35 text-emerald-200 text-[11px] font-black inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                          <CheckCircle2 size={12} aria-hidden="true" /> Resgatada
                        </span>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </motion.div>

        {/* Right: Salas Públicas Abertas */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.18 }}
          className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 border border-white/14 flex flex-col justify-between"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-nowrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-400/35 text-violet-300 flex items-center justify-center shrink-0">
                  <Gamepad2 size={18} aria-hidden="true" />
                </div>
                <h2 className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2 whitespace-nowrap">
                  <span>Salas Abertas</span>
                  <span className="px-2 py-0.5 rounded-full bg-violet-500/25 border border-violet-400/40 text-violet-100 text-xs font-black tabular-nums shrink-0">
                    {openRooms.length}
                  </span>
                </h2>
              </div>

              <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
                <Link
                  href={withAlunoParam('/impacto-play/arena?tab=historico')}
                  onClick={() => playSfx.click()}
                  className="text-xs font-bold text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <History size={13} aria-hidden="true" />
                  <span className="hidden sm:inline">Histórico das Salas</span>
                  <span className="sm:hidden">Histórico</span>
                </Link>
                <Link
                  href={withAlunoParam('/impacto-play/arena')}
                  onClick={() => playSfx.click()}
                  className="text-xs font-black text-violet-300 hover:text-violet-200 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <span>Abrir Lobby</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
            </div>

            {openRooms.length === 0 ? (
              <div className="rounded-2xl play-subcard text-center py-9 px-5 space-y-3.5">
                <div className="w-12 h-12 rounded-2xl bg-violet-500/18 border border-violet-400/30 flex items-center justify-center text-2xl mx-auto">
                  ⚔️
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-white font-black">Nenhuma sala aberta agora.</p>
                  <p className="text-xs text-slate-300">
                    Crie uma sala 1v1 ou 2v2 e chame seus colegas para jogar ao vivo!
                  </p>
                </div>
                <Link
                  href={withAlunoParam('/impacto-play/arena')}
                  onClick={() => playSfx.click()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-pink-600 hover:brightness-110 text-white text-xs font-black shadow-lg"
                >
                  <Plus size={14} aria-hidden="true" /> Criar Sala 1v1 ou 2v2
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                {openRooms.slice(0, 4).map((r: any) => {
                  const modeMeta = MODE_META[(r.mode as PlayRoomMode) || '1v1'] || MODE_META['1v1']
                  const diffMeta = DIFFICULTY_META[(r.difficulty as PlayDifficulty) || 'medium'] || DIFFICULTY_META.medium
                  const themeObj = PLAY_THEMES.find(t => t.id === r.theme) || PLAY_THEMES[0]
                  const hasPin = Boolean(r.is_private || (r.mode === 'classroom' && r.code))
                  const isJoiningThis = joiningRoomId === r.id

                  return (
                    <div
                      key={r.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 sm:p-4 rounded-2xl play-subcard hover:border-violet-400/45 transition-all"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-10 h-10 rounded-xl border flex items-center justify-center text-xl shrink-0"
                          style={{
                            backgroundColor: `${themeObj.color}20`,
                            borderColor: `${themeObj.color}50`,
                          }}
                        >
                          {themeObj.emoji}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded-md border text-[10px] font-black uppercase',
                                modeMeta.badgeClass
                              )}
                            >
                              {modeMeta.emoji} {modeMeta.label}
                            </span>
                            <span className={cn('px-2 py-0.5 rounded-md border text-[10px] font-black', diffMeta.badgeClass)}>
                              {diffMeta.emoji} {diffMeta.label}
                            </span>
                            {hasPin && r.code ? (
                              <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-white/15 text-[10px] font-mono font-black text-cyan-200 inline-flex items-center gap-1">
                                <Lock size={10} aria-hidden="true" /> {r.code}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-black text-emerald-200 inline-flex items-center gap-1">
                                <Globe size={10} aria-hidden="true" /> Livre
                              </span>
                            )}
                          </div>

                          <div className="text-sm font-black text-white truncate">
                            {r.title || themeObj.label}
                          </div>
                          <div className="text-[11px] text-slate-300 truncate">
                            Host: <span className="font-bold text-slate-100">{r.host_name}</span> • {themeObj.label}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(joiningRoomId)}
                        onClick={() => onJoinRoom(r.id)}
                        className="min-h-[38px] px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:brightness-110 text-slate-950 text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55 shrink-0 shadow"
                      >
                        {isJoiningThis ? (
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <>
                            <span>Entrar</span>
                            <ArrowRight size={13} aria-hidden="true" />
                          </>
                        )}
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </motion.div>
      </section>

      {/* Row 2: Mural de Troféus + Últimas Partidas */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {/* Mural de Conquistas */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.22 }}
          className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 border border-white/14"
        >
          <div className="flex items-center justify-between gap-2 flex-nowrap">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
                <Trophy size={18} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-black text-white play-display truncate">Conquistas em Destaque</h2>
                <p className="text-xs text-slate-400 truncate">
                  {unlockedCount} de {achievements.length} troféus desbloqueados
                </p>
              </div>
            </div>
            <Link
              href={withAlunoParam('/impacto-play/missoes?tab=conquistas')}
              onClick={() => playSfx.click()}
              className="text-xs font-black text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>Ver Mural</span>
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
            {featuredAchievements.map((a: any) => (
              <div
                key={a.id}
                className={cn(
                  'p-3 sm:p-3.5 rounded-2xl border flex items-start gap-3 transition-all',
                  a.unlocked
                    ? 'bg-gradient-to-br from-amber-500/18 to-orange-500/8 border-amber-400/45 shadow-lg shadow-amber-950/20'
                    : 'play-subcard opacity-80'
                )}
              >
                <div className="w-10 h-10 rounded-xl bg-black/30 flex items-center justify-center text-2xl shrink-0">
                  {a.icon}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-black text-white truncate">{a.title}</span>
                    {a.unlocked ? (
                      <CheckCircle2 size={14} className="text-emerald-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <span className="text-[10px] font-black text-cyan-300 tabular-nums shrink-0">
                        {Math.round(Number(a.progress_pct || 0))}%
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug mt-1 line-clamp-2">{a.description}</p>
                </div>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Duelos & Treinos Recentes */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.26 }}
          className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 border border-white/14"
        >
          <div className="flex items-center justify-between gap-2 flex-nowrap">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-rose-500/20 border border-rose-400/35 text-rose-300 flex items-center justify-center shrink-0">
                <Swords size={18} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-black text-white play-display truncate">Últimos Duelos & Treinos</h2>
                <p className="text-xs text-slate-400 truncate">Seu histórico recente na arena</p>
              </div>
            </div>
            <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
              <Link
                href={withAlunoParam('/impacto-play/historico')}
                onClick={() => playSfx.click()}
                className="text-xs font-black text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Histórico</span>
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
              <Link
                href={withAlunoParam('/impacto-play/duelos')}
                onClick={() => playSfx.click()}
                className="text-xs font-black text-rose-300 hover:text-rose-200 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Duelos</span>
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </div>

          {recentDuels.length === 0 ? (
            <div className="rounded-2xl play-subcard p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/18 border border-rose-400/30 flex items-center justify-center text-2xl mx-auto">
                ⚡
              </div>
              <div className="space-y-1">
                <p className="text-sm font-black text-white">Nenhuma partida registrada ainda</p>
                <p className="text-xs text-slate-300">
                  Jogue um Treino Solo ou desafie um colega para ver seus resultados aqui!
                </p>
              </div>
              <Link
                href={withAlunoParam('/impacto-play/solo')}
                onClick={() => playSfx.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs font-black hover:bg-cyan-500/30 transition-colors"
              >
                <Zap size={13} aria-hidden="true" /> Começar Treino Solo
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentDuels.slice(0, 4).map((d: any) => {
                const isChallenger = d.challenger_id === playerId
                const opponent = isChallenger ? d.challenged_name : d.challenger_name
                const myScore = isChallenger ? d.challenger_score : d.challenged_score
                const themeObj = PLAY_THEMES.find(t => t.id === d.theme)
                const isWin = d.status === 'completed' && d.winner_id === playerId
                const needsMyTurn =
                  (d.status === 'pending' && !isChallenger) ||
                  (d.status === 'active' &&
                    ((isChallenger && !d.challenger_completed_at) ||
                      (!isChallenger && !d.challenged_completed_at)))

                return (
                  <Link
                    key={d.id}
                    href={withAlunoParam(
                      d.mode === 'solo' ? '/impacto-play/solo' : `/impacto-play/duelos/${d.id}`
                    )}
                    onClick={() => playSfx.click()}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-2xl play-subcard hover:border-rose-400/45 transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-9 h-9 rounded-xl bg-slate-900 border border-white/12 flex items-center justify-center text-lg shrink-0"
                      >
                        {themeObj?.emoji || '🎯'}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-black text-white truncate">
                          {d.mode === 'solo' ? 'Treino Solo Adaptativo' : `Duelo vs ${opponent || 'Colega'}`}
                        </div>
                        <div className="text-[11px] text-slate-300 truncate">
                          {themeObj?.label || d.theme} • {d.question_count} questões
                        </div>
                      </div>
                    </div>

                    {needsMyTurn ? (
                      <span className="px-2.5 py-1 rounded-xl bg-rose-500/25 border border-rose-400/50 text-rose-100 text-[11px] font-black shrink-0">
                        Sua vez! →
                      </span>
                    ) : (
                      <span
                        className={cn(
                          'px-2.5 py-1 rounded-xl border text-[11px] font-black shrink-0 tabular-nums',
                          isWin
                            ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                            : 'bg-violet-500/18 border-violet-400/35 text-violet-200'
                        )}
                      >
                        {isWin ? '🏆 ' : ''}
                        {myScore ?? 0}/{d.question_count}
                      </span>
                    )}
                  </Link>
                )
              })}
            </div>
          )}
        </motion.div>
      </section>
    </div>
  )
}

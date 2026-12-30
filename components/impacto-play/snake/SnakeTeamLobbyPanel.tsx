'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Crown,
  Loader2,
  Lock,
  Play,
  Shuffle,
  Swords,
  Unlock,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { supabase } from '@/lib/supabase'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import {
  SNAKE_BOT_DIFFICULTIES,
  SNAKE_MODES,
  SNAKE_TEAM_COLORS,
  SNAKE_TEAM_META,
  isSnakeTimedMode,
  normalizeSnakeBotDifficulty,
  type SnakeBotDifficulty,
  type SnakeGameMode,
  type SnakeLobbyPlayer,
  type SnakeLobbyState,
  type SnakeRoomConfig,
  type SnakeTeamColor,
} from '@/lib/impacto-play/snake/types'
import { SNAKE_WORLD_RADIUS, createInitialBots } from '@/lib/impacto-play/snake/physics'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface SnakeTeamLobbyPanelProps {
  room: {
    id: string
    code?: string
    mode: SnakeGameMode
    title?: string
    host_player_id: string
    host_name?: string
    allow_bots?: boolean
    duration_seconds?: number
    room_config?: Partial<SnakeRoomConfig>
  }
  initialLobbyState: SnakeLobbyState | null
  player: {
    playerId: string
    displayName: string
    level: number
    turma?: string
    avatarUrl?: string
    backgroundUrl?: string | null
    borderUrl?: string | null
    isStaffSpectator?: boolean
  }
  onMatchStarted: (updatedRoom: any, assignedTeam: SnakeTeamColor | null) => void
  onLeaveLobby: () => void
}

export const SnakeTeamLobbyPanel: React.FC<SnakeTeamLobbyPanelProps> = ({
  room,
  initialLobbyState,
  player,
  onMatchStarted,
  onLeaveLobby,
}) => {
  const modeMeta = useMemo(
    () => SNAKE_MODES.find(m => m.id === room.mode) || SNAKE_MODES[0],
    [room.mode]
  )
  const isHost =
    String(room.host_player_id || '') === String(player.playerId || '') ||
    Boolean(player.isStaffSpectator)

  const [lobbyState, setLobbyState] = useState<SnakeLobbyState>(
    () =>
      initialLobbyState || {
        roomId: room.id,
        mode: room.mode,
        activeTeams:
          Array.isArray(room.room_config?.activeTeams) && room.room_config!.activeTeams!.length >= 2
            ? room.room_config!.activeTeams!
            : [...SNAKE_TEAM_COLORS],
        teamsLocked: Boolean(room.room_config?.teamsLocked),
        players: [],
        updatedAt: Date.now(),
      }
  )
  const [busy, setBusy] = useState<string | null>(null)
  const [botDifficulty, setBotDifficulty] = useState<SnakeBotDifficulty>(() =>
    normalizeSnakeBotDifficulty(room.room_config?.botDifficulty)
  )
  const [copiedPin, setCopiedPin] = useState(false)
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const startedFiredRef = useRef(false)
  const lobbyStateRef = useRef(lobbyState)
  lobbyStateRef.current = lobbyState
  const onMatchStartedRef = useRef(onMatchStarted)
  onMatchStartedRef.current = onMatchStarted

  const handleStartReceived = useCallback(
    (nextRoom: any, nextLobby?: SnakeLobbyState | null) => {
      if (startedFiredRef.current) return
      startedFiredRef.current = true
      const stateToRead = nextLobby || lobbyStateRef.current
      const myEntry = stateToRead.players.find(p => p.playerId === player.playerId)
      const assignedTeam =
        myEntry?.team ||
        (nextRoom?.room_config?.teamAssignments?.[player.playerId] as SnakeTeamColor | undefined) ||
        null
      playSfx.power()
      onMatchStartedRef.current(nextRoom, assignedTeam)
    },
    [player.playerId]
  )

  const syncLobbyFromServer = useCallback(async () => {
    try {
      const res = await apiFetch(
        `/api/impacto-play/snake/rooms/lobby?roomId=${encodeURIComponent(room.id)}`,
        { cache: 'no-store' }
      )
      if (!res.ok) return
      const json = await res.json().catch(() => ({}))
      if (json?.lobbyState) {
        setLobbyState(json.lobbyState)
      }
      if (json?.room?.status === 'playing') {
        handleStartReceived(json.room, json.lobbyState)
      }
    } catch {}
  }, [handleStartReceived, room.id])

  useEffect(() => {
    const ch = supabase.channel(`snake_lobby_${room.id}`, {
      config: { broadcast: { self: false, ack: false } },
    })

    ch.on('broadcast', { event: 'lobby_update' }, ({ payload }) => {
      if (payload?.lobbyState) {
        setLobbyState(payload.lobbyState as SnakeLobbyState)
      }
      if (payload?.botDifficulty) {
        setBotDifficulty(normalizeSnakeBotDifficulty(payload.botDifficulty))
      }
    })

    ch.on('broadcast', { event: 'lobby_started' }, ({ payload }) => {
      if (payload?.room) {
        handleStartReceived(payload.room, payload.lobbyState || null)
      }
    })

    ch.subscribe(status => {
      if (status === 'SUBSCRIBED') {
        // Announce presence to existing peers so everyone refreshes cleanly
        void ch.send({
          type: 'broadcast',
          event: 'lobby_update',
          payload: { lobbyState: lobbyStateRef.current },
        })
      }
    })

    channelRef.current = ch

    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      void syncLobbyFromServer()
    }, 3500)

    return () => {
      window.clearInterval(timer)
      channelRef.current = null
      void supabase.removeChannel(ch)
    }
  }, [room.id, syncLobbyFromServer, handleStartReceived])

  const broadcastState = (nextLobby: SnakeLobbyState) => {
    channelRef.current?.send({
      type: 'broadcast',
      event: 'lobby_update',
      payload: { lobbyState: nextLobby },
    })
  }

  const runLobbyAction = async (
    actionKey: string,
    payload: Record<string, any>,
    successMsg?: string
  ) => {
    setBusy(actionKey)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/snake/rooms/lobby', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: room.id, ...payload }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(json?.error || 'Não foi possível atualizar o lobby.')
        return
      }
      if (json?.lobbyState) {
        setLobbyState(json.lobbyState)
      }
      if (json?.botDifficulty) {
        const nextDiff = normalizeSnakeBotDifficulty(json.botDifficulty)
        setBotDifficulty(nextDiff)
        channelRef.current?.send({
          type: 'broadcast',
          event: 'lobby_update',
          payload: { lobbyState: json?.lobbyState || lobbyStateRef.current, botDifficulty: nextDiff },
        })
      } else if (json?.lobbyState) {
        broadcastState(json.lobbyState)
      }
      if (json?.room?.status === 'playing') {
        channelRef.current?.send({
          type: 'broadcast',
          event: 'lobby_started',
          payload: { room: json.room, lobbyState: json.lobbyState },
        })
        handleStartReceived(json.room, json.lobbyState)
        return
      }
      if (successMsg) toast.success(successMsg)
    } catch {
      toast.error('Erro de conexão com o lobby.')
    } finally {
      setBusy(null)
    }
  }

  const copyPin = () => {
    if (!room.code) return
    void navigator.clipboard?.writeText(room.code)
    setCopiedPin(true)
    toast.success(`PIN ${room.code} copiado!`)
    setTimeout(() => setCopiedPin(false), 1800)
  }

  const handleLeaveClick = async () => {
    playSfx.click()
    if (!player.isStaffSpectator) {
      try {
        const res = await apiFetch('/api/impacto-play/snake/rooms/lobby', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomId: room.id, action: 'leave_lobby' }),
        })
        const json = await res.json().catch(() => null)
        if (json?.lobbyState) {
          broadcastState(json.lobbyState)
        }
      } catch {}
    }
    onLeaveLobby()
  }

  const botCount = room.allow_bots === false ? 0 : Number(room.room_config?.botCount ?? 0)
  const previewBots = useMemo(() => {
    if (botCount <= 0) return []
    return createInitialBots(botCount, room.mode, SNAKE_WORLD_RADIUS, {
      botDifficulty,
      activeTeams: lobbyState.activeTeams,
      excludedTurma: player.turma,
      allowedTurmas: room.room_config?.allowedTurmas,
    })
  }, [botCount, room.mode, botDifficulty, lobbyState.activeTeams, player.turma, room.room_config?.allowedTurmas])

  const durationLabel = !isSnakeTimedMode(room.mode)
    ? 'Sem limite de tempo'
    : room.duration_seconds
      ? `${Math.floor(Number(room.duration_seconds) / 60)} min${
          Number(room.duration_seconds) % 60 > 0 ? ` ${Number(room.duration_seconds) % 60}s` : ''
        }`
      : `${Math.round(modeMeta.defaultDurationSec / 60)} min`

  // Render DUELO 1v1 Waiting Lobby (only when targeted 1v1 challenge with invitedPlayerId)
  if (room.mode === 'duelo_1v1' && room.room_config?.invitedPlayerId) {
    const invitedId = String(room.room_config?.invitedPlayerId || '')
    const invitedName = String(room.room_config?.invitedPlayerName || 'Desafiado')
    const hostEntry = lobbyState.players.find(p => p.playerId === room.host_player_id)
    const oppEntry = lobbyState.players.find(
      p => p.playerId !== room.host_player_id && (!invitedId || p.playerId === invitedId)
    )
    const bothOnline = Boolean(hostEntry && oppEntry)

    return (
      <div className="min-h-[100dvh] bg-slate-950 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-2xl play-card rounded-3xl border border-rose-400/35 p-5 sm:p-7 space-y-6 shadow-[0_24px_80px_rgba(244,63,94,0.18)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-rose-300">
                <Swords size={12} /> Duelo 1×1 Exclusivo
              </span>
              <h1 className="text-xl sm:text-2xl font-black text-white play-display">
                {room.title || 'Duelo 1×1 IMPACTO - Snake'}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => void handleLeaveClick()}
              className="rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 px-3.5 py-2 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft size={14} /> Voltar
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            {/* Challenger */}
            <div className="rounded-2xl bg-slate-900/80 border border-cyan-400/40 p-4 flex flex-col items-center text-center gap-2">
              <AvatarComposer
                avatarUrl={hostEntry?.avatarUrl || player.avatarUrl || '/play/avatars/default-impacto.png'}
                backgroundUrl={hostEntry?.backgroundUrl}
                borderUrl={hostEntry?.borderUrl}
                size="md"
              />
              <div className="min-w-0 w-full">
                <div className="text-xs font-black text-white truncate">
                  {hostEntry?.displayName || room.host_name || 'Desafiante'}
                </div>
                <div className="text-[10px] text-cyan-300 font-bold">Desafiante • Online</div>
              </div>
            </div>

            {/* VS Center */}
            <div className="flex flex-col items-center justify-center gap-2 py-2">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 to-orange-500 text-white font-black text-lg flex items-center justify-center shadow-lg">
                VS
              </div>
              {room.code && (
                <button
                  type="button"
                  onClick={copyPin}
                  className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 border border-white/15 px-3 py-1 text-[11px] font-black text-amber-300 cursor-pointer hover:bg-slate-800"
                >
                  <span>PIN {room.code}</span>
                  {copiedPin ? <Check size={12} /> : <Copy size={12} />}
                </button>
              )}
            </div>

            {/* Challenged */}
            <div
              className={cn(
                'rounded-2xl bg-slate-900/80 border p-4 flex flex-col items-center text-center gap-2',
                oppEntry ? 'border-emerald-400/50' : 'border-white/12 border-dashed'
              )}
            >
              {oppEntry ? (
                <>
                  <AvatarComposer
                    avatarUrl={oppEntry.avatarUrl || '/play/avatars/default-impacto.png'}
                    backgroundUrl={oppEntry.backgroundUrl}
                    borderUrl={oppEntry.borderUrl}
                    size="md"
                  />
                  <div className="min-w-0 w-full">
                    <div className="text-xs font-black text-white truncate">{oppEntry.displayName}</div>
                    <div className="text-[10px] text-emerald-300 font-bold">Pronto na Sala!</div>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-14 h-14 rounded-full bg-slate-800/80 border border-white/15 flex items-center justify-center text-slate-400">
                    <Loader2 size={22} className="animate-spin text-rose-300" />
                  </div>
                  <div className="min-w-0 w-full">
                    <div className="text-xs font-black text-white truncate">{invitedName}</div>
                    <div className="text-[10px] text-amber-300 font-bold">
                      Notificação enviada! Aguardando entrar...
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900/60 border border-white/10 px-4 py-3 text-xs text-slate-300 text-center">
            {bothOnline
              ? 'Os dois jogadores estão conectados! O criador já pode iniciar o confronto.'
              : `Esta sala aparece somente para você e ${invitedName}. Assim que entrar, vocês iniciam juntos na arena tática.`}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            {isHost ? (
              <>
                <button
                  type="button"
                  disabled={busy !== null || !oppEntry}
                  onClick={() => void runLobbyAction('start', { action: 'start_match', allowBots: false })}
                  className="flex-1 min-h-[46px] rounded-2xl bg-gradient-to-r from-rose-500 via-orange-500 to-amber-500 hover:brightness-110 text-white font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {busy === 'start' ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} fill="currentColor" />}
                  <span>{oppEntry ? 'Iniciar Duelo 1×1!' : 'Aguardando Adversário...'}</span>
                </button>
                {!oppEntry && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void runLobbyAction('start-bot', { action: 'start_match', allowBots: true })}
                    className="rounded-2xl bg-white/8 hover:bg-white/15 border border-white/15 px-4 py-3 text-xs font-black text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Bot size={15} className="text-cyan-300" />
                    <span>Treinar c/ 1 Bot</span>
                  </button>
                )}
              </>
            ) : (
              <div className="w-full rounded-2xl bg-emerald-500/15 border border-emerald-400/35 px-4 py-3 text-center text-xs font-black text-emerald-200">
                ✓ Você entrou na sala! Aguardando {room.host_name || 'o desafiante'} clicar em Iniciar...
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  // Render Universal Waiting Lobby for all non-team modes (Arena Global, Batalha de Turmas, Sobrevivencia, Chuva de Bonus, Contra o Tempo, open 1v1)
  if (room.mode !== 'equipes') {
    return (
      <div className="min-h-[100dvh] bg-slate-950 p-4 sm:p-6 overflow-y-auto">
        <div className="max-w-5xl mx-auto space-y-5">
          {/* Top Lobby Header */}
          <div className="play-card rounded-3xl border border-cyan-400/30 p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex flex-wrap items-center gap-2 text-[10px] font-black uppercase tracking-widest text-cyan-300">
                <span>
                  {modeMeta.emoji} Lobby • {modeMeta.name}
                </span>
                <span>•</span>
                <span>
                  {lobbyState.players.length} {lobbyState.players.length === 1 ? 'aluno' : 'alunos'}
                </span>
                {botCount > 0 && (
                  <>
                    <span>•</span>
                    <span className="text-emerald-300">
                      {botCount} {botCount === 1 ? 'bot' : 'bots'} ({SNAKE_BOT_DIFFICULTIES[botDifficulty].label})
                    </span>
                  </>
                )}
                <span>•</span>
                <span className={!isSnakeTimedMode(room.mode) ? 'text-amber-300' : 'text-slate-300'}>
                  {durationLabel}
                </span>
              </div>
              <h1 className="text-lg sm:text-2xl font-black text-white play-display truncate">
                {room.title || modeMeta.name}
              </h1>
              <p className="text-xs text-slate-300">
                Aguardando participantes no lobby. A partida inicia somente quando {room.host_name || 'o organizador'} clicar em Iniciar Partida.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {room.code && (
                <button
                  type="button"
                  onClick={copyPin}
                  className="min-h-[40px] rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 px-3.5 py-2 text-xs font-black text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>PIN {room.code}</span>
                  {copiedPin ? <Check size={14} /> : <Copy size={14} />}
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleLeaveClick()}
                className="min-h-[40px] rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 px-3.5 py-2 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft size={14} /> Sair
              </button>
            </div>
          </div>

          {/* Organizer Controls Bar */}
          {isHost && (
            <div className="play-card rounded-2xl border border-white/12 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-300 font-semibold">
                {player.isStaffSpectator
                  ? 'Você é o organizador (espectador). Inicie quando os alunos estiverem no lobby.'
                  : 'Você é o organizador da sala. Clique em Iniciar Partida quando todos estiverem prontos.'}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {botCount > 0 && (
                  <div className="inline-flex items-center gap-1 rounded-xl bg-slate-950/75 border border-white/12 p-1">
                    <span className="text-[10px] font-black text-slate-400 px-1.5">Bots:</span>
                    {(['easy', 'medium', 'hard'] as SnakeBotDifficulty[]).map(diff => (
                      <button
                        key={diff}
                        type="button"
                        disabled={busy !== null}
                        onClick={() =>
                          void runLobbyAction(
                            `diff-${diff}`,
                            { action: 'set_bot_difficulty', botDifficulty: diff },
                            `Bots: ${SNAKE_BOT_DIFFICULTIES[diff].label}`
                          )
                        }
                        className={cn(
                          'px-2 py-1 rounded-lg text-[11px] font-black cursor-pointer transition',
                          botDifficulty === diff
                            ? 'bg-violet-600 text-white shadow-sm'
                            : 'text-slate-300 hover:text-white hover:bg-white/10'
                        )}
                      >
                        {SNAKE_BOT_DIFFICULTIES[diff].label}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void runLobbyAction('start', { action: 'start_match' })}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-blue-500 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer shadow-lg disabled:opacity-50"
                >
                  {busy === 'start' ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} fill="currentColor" />}
                  <span>Iniciar Partida!</span>
                </button>
              </div>
            </div>
          )}

          {/* Students & Bots Roster */}
          <div className={cn('grid gap-4', botCount > 0 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1')}>
            {/* Students Card */}
            <section className="play-card rounded-2xl border border-cyan-400/25 p-4 sm:p-5 space-y-3 bg-slate-900/70">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
                <h2 className="text-sm font-black text-white flex items-center gap-2">
                  <Users size={16} className="text-cyan-300" />
                  <span>Alunos na Sala</span>
                </h2>
                <span className="rounded-full bg-cyan-500/18 border border-cyan-400/35 px-2.5 py-0.5 text-[11px] font-black text-cyan-200 tabular-nums">
                  {lobbyState.players.length} {lobbyState.players.length === 1 ? 'aluno' : 'alunos'}
                </span>
              </div>

              {lobbyState.players.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/12 p-6 text-center space-y-1">
                  <p className="text-xs font-bold text-slate-300">Nenhum aluno entrou no lobby ainda</p>
                  {room.code && (
                    <p className="text-[11px] text-slate-400">
                      Compartilhe o PIN <strong className="text-amber-300">{room.code}</strong> para os alunos entrarem.
                    </p>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {lobbyState.players.map(m => (
                    <div
                      key={m.playerId}
                      className={cn(
                        'rounded-xl border p-2.5 flex items-center justify-between gap-2',
                        m.playerId === player.playerId
                          ? 'bg-cyan-500/15 border-cyan-400/45'
                          : 'bg-slate-950/65 border-white/10'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarComposer
                          avatarUrl={m.avatarUrl || '/play/avatars/default-impacto.png'}
                          backgroundUrl={m.backgroundUrl}
                          borderUrl={m.borderUrl}
                          size="sm"
                          className="w-9 h-9 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate flex items-center gap-1">
                            <span className="truncate">{m.displayName}</span>
                            {m.isHost && (
                              <span title="Organizador" className="inline-flex items-center text-amber-300 shrink-0">
                                <Crown size={12} />
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            Nv.{m.level} {m.turma ? `• ${m.turma}` : ''}
                          </div>
                        </div>
                      </div>
                      <span className="rounded-md bg-emerald-500/18 border border-emerald-400/35 px-2 py-0.5 text-[10px] font-black text-emerald-200 shrink-0">
                        No lobby
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Bots Card (shown whenever bots > 0) */}
            {botCount > 0 && (
              <section className="play-card rounded-2xl border border-emerald-400/25 p-4 sm:p-5 space-y-3 bg-slate-900/70">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
                  <h2 className="text-sm font-black text-white flex items-center gap-2">
                    <Bot size={16} className="text-emerald-300" />
                    <span>Bots na Arena ({SNAKE_BOT_DIFFICULTIES[botDifficulty].label})</span>
                  </h2>
                  <span className="rounded-full bg-emerald-500/18 border border-emerald-400/35 px-2.5 py-0.5 text-[11px] font-black text-emerald-200 tabular-nums">
                    {previewBots.length} {previewBots.length === 1 ? 'bot' : 'bots'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-1">
                  {previewBots.map(bot => (
                    <div
                      key={bot.id}
                      className="rounded-xl border border-white/10 bg-slate-950/65 p-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-8 h-8 rounded-full border border-white/25 shrink-0 flex items-center justify-center text-xs shadow-inner"
                          style={{
                            background: `linear-gradient(135deg, ${bot.skin.c1}, ${bot.skin.c2})`,
                          }}
                        >
                          🤖
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate">{bot.name}</div>
                          <div className="text-[10px] text-slate-400 truncate">
                            Nv.{bot.level} • {bot.turma}
                          </div>
                        </div>
                      </div>
                      <span className="rounded-md bg-white/8 border border-white/12 px-1.5 py-0.5 text-[9px] font-black text-slate-300 shrink-0">
                        {SNAKE_BOT_DIFFICULTIES[botDifficulty].emoji} {SNAKE_BOT_DIFFICULTIES[botDifficulty].label}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {!isHost && (
            <div className="play-card rounded-2xl border border-cyan-400/30 p-4 text-center text-xs font-bold text-cyan-200 flex items-center justify-center gap-2">
              <Users size={15} />
              <span>Aguardando {room.host_name || 'o organizador da sala'} clicar em Iniciar Partida...</span>
            </div>
          )}
        </div>
      </div>
    )
  }

  // Render EQUIPES 4-Color Team Lobby Panel
  const toggleTeamColor = (color: SnakeTeamColor) => {
    const current = lobbyState.activeTeams
    const exists = current.includes(color)
    if (exists && current.length <= 2) {
      toast.info('Mantenha pelo menos 2 cores ativas para a disputa em equipes.')
      return
    }
    const next = exists ? current.filter(c => c !== color) : [...current, color]
    void runLobbyAction('active-teams', { action: 'set_active_teams', activeTeams: next })
  }

  return (
    <div className="min-h-[100dvh] bg-slate-950 p-4 sm:p-6 overflow-y-auto">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Top Lobby Header */}
        <div className="play-card rounded-3xl border border-blue-400/30 p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-cyan-300">
              <span>{modeMeta.emoji} Lobby de Equipes</span>
              <span>•</span>
              <span>{lobbyState.players.length} {lobbyState.players.length === 1 ? 'jogador' : 'jogadores'}</span>
              {botCount > 0 && (
                <>
                  <span>•</span>
                  <span className="text-emerald-300">
                    {botCount} bots ({SNAKE_BOT_DIFFICULTIES[botDifficulty].label})
                  </span>
                </>
              )}
            </div>
            <h1 className="text-lg sm:text-2xl font-black text-white play-display truncate">
              {room.title || 'Equipes · 4 Cores'}
            </h1>
            <p className="text-xs text-slate-300">
              Escolha sua cor ou organize quem joga junto com quem antes da partida começar!
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {room.code && (
              <button
                type="button"
                onClick={copyPin}
                className="min-h-[40px] rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 px-3.5 py-2 text-xs font-black text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>PIN {room.code}</span>
                {copiedPin ? <Check size={14} /> : <Copy size={14} />}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleLeaveClick()}
              className="min-h-[40px] rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 px-3.5 py-2 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft size={14} /> Sair
            </button>
          </div>
        </div>

        {/* Host Controls Bar */}
        {isHost && (
          <div className="play-card rounded-2xl border border-white/12 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-black text-slate-300 mr-1">Cores ativas:</span>
              {SNAKE_TEAM_COLORS.map(c => {
                const meta = SNAKE_TEAM_META[c]
                const active = lobbyState.activeTeams.includes(c)
                return (
                  <button
                    key={c}
                    type="button"
                    disabled={busy !== null}
                    onClick={() => toggleTeamColor(c)}
                    className={cn(
                      'px-2.5 py-1.5 rounded-xl text-xs font-black border inline-flex items-center gap-1.5 cursor-pointer transition',
                      active
                        ? meta.badgeBg
                        : 'bg-slate-900/70 border-white/10 text-slate-500 opacity-65 hover:opacity-100'
                    )}
                  >
                    <span>{meta.emoji}</span>
                    <span>{meta.name.replace('Time ', '')}</span>
                  </button>
                )
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {botCount > 0 && (
                <div className="inline-flex items-center gap-1 rounded-xl bg-slate-950/75 border border-white/12 p-1">
                  <span className="text-[10px] font-black text-slate-400 px-1.5">Bots:</span>
                  {(['easy', 'medium', 'hard'] as SnakeBotDifficulty[]).map(diff => (
                    <button
                      key={diff}
                      type="button"
                      disabled={busy !== null}
                      onClick={() =>
                        void runLobbyAction(
                          `diff-${diff}`,
                          { action: 'set_bot_difficulty', botDifficulty: diff },
                          `Bots: ${SNAKE_BOT_DIFFICULTIES[diff].label}`
                        )
                      }
                      className={cn(
                        'px-2 py-1 rounded-lg text-[11px] font-black cursor-pointer transition',
                        botDifficulty === diff
                          ? 'bg-violet-600 text-white shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-white/10'
                      )}
                    >
                      {SNAKE_BOT_DIFFICULTIES[diff].label}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={busy !== null || lobbyState.players.length < 2}
                onClick={() => void runLobbyAction('randomize', { action: 'randomize_teams' }, 'Times sorteados!')}
                className="px-3 py-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <Shuffle size={13} /> Sortear Times
              </button>

              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void runLobbyAction(
                    'lock',
                    { action: 'toggle_lock' },
                    lobbyState.teamsLocked ? 'Troca de times liberada.' : 'Times travados pelo host.'
                  )
                }
                className={cn(
                  'px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer',
                  lobbyState.teamsLocked
                    ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                    : 'bg-white/8 hover:bg-white/15 border-white/12 text-slate-200'
                )}
              >
                {lobbyState.teamsLocked ? <Lock size={13} /> : <Unlock size={13} />}
                <span>{lobbyState.teamsLocked ? 'Times Travados' : 'Permitir Trocas'}</span>
              </button>

              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void runLobbyAction('start', { action: 'start_match' })}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-blue-500 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer shadow-lg disabled:opacity-50"
              >
                {busy === 'start' ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} fill="currentColor" />}
                <span>Iniciar Partida!</span>
              </button>
            </div>
          </div>
        )}

        {/* 4 Team Columns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {lobbyState.activeTeams.map(teamId => {
            const meta = SNAKE_TEAM_META[teamId]
            const members: SnakeLobbyPlayer[] = lobbyState.players.filter(p => p.team === teamId)
            const myMember = members.some(m => m.playerId === player.playerId)
            const teamBots = previewBots.filter(b => b.team === teamId)

            return (
              <div
                key={teamId}
                className={cn(
                  'play-card rounded-2xl border p-4 flex flex-col justify-between gap-3 bg-slate-900/70',
                  meta.borderClass
                )}
                style={{ boxShadow: `0 12px 32px -18px ${meta.color}88` }}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-lg">{meta.emoji}</span>
                      <span className="text-sm font-black text-white truncate">{meta.name}</span>
                    </div>
                    <span className="rounded-full bg-white/8 px-2 py-0.5 text-[10px] font-black text-slate-200 tabular-nums">
                      {members.length} {members.length === 1 ? 'aluno' : 'alunos'}
                    </span>
                  </div>

                  <div className="space-y-2 min-h-[110px]">
                    {members.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[11px] text-slate-400">
                        Nenhum jogador neste time ainda
                      </div>
                    ) : (
                      members.map(m => (
                        <div
                          key={m.playerId}
                          className={cn(
                            'rounded-xl border p-2 flex items-center justify-between gap-2',
                            m.playerId === player.playerId
                              ? 'bg-white/10 border-cyan-400/45'
                              : 'bg-slate-950/60 border-white/10'
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <AvatarComposer
                              avatarUrl={m.avatarUrl || '/play/avatars/default-impacto.png'}
                              backgroundUrl={m.backgroundUrl}
                              borderUrl={m.borderUrl}
                              size="sm"
                              className="w-8 h-8 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-black text-white truncate flex items-center gap-1">
                                <span className="truncate">{m.displayName}</span>
                                {m.isHost && <Crown size={11} className="text-amber-300 shrink-0" />}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                Nv.{m.level} {m.turma ? `• ${m.turma}` : ''}
                              </div>
                            </div>
                          </div>

                          {/* Host quick move buttons */}
                          {isHost && lobbyState.activeTeams.length > 1 && (
                            <div className="flex items-center gap-1 shrink-0">
                              {lobbyState.activeTeams
                                .filter(other => other !== teamId)
                                .map(other => (
                                  <button
                                    key={other}
                                    type="button"
                                    disabled={busy !== null}
                                    title={`Mover ${m.displayName} para ${SNAKE_TEAM_META[other].name}`}
                                    onClick={() =>
                                      void runLobbyAction(`move-${m.playerId}-${other}`, {
                                        action: 'switch_team',
                                        targetPlayerId: m.playerId,
                                        team: other,
                                      })
                                    }
                                    className="w-5 h-5 rounded-full border border-white/25 hover:scale-110 transition cursor-pointer"
                                    style={{ backgroundColor: SNAKE_TEAM_META[other].color }}
                                    aria-label={`Mover para ${SNAKE_TEAM_META[other].name}`}
                                  />
                                ))}
                            </div>
                          )}
                        </div>
                      ))
                    )}

                    {teamBots.length > 0 && (
                      <div className="space-y-1 pt-1">
                        {teamBots.map(bot => (
                          <div
                            key={bot.id}
                            className="rounded-xl bg-slate-950/45 border border-white/8 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 flex items-center justify-between gap-1.5"
                          >
                            <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                              <Bot size={12} className="text-emerald-300 shrink-0" />
                              <span className="truncate">{bot.name}</span>
                            </span>
                            <span className="text-[9px] text-slate-400 shrink-0">
                              {SNAKE_BOT_DIFFICULTIES[botDifficulty].label}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {!player.isStaffSpectator && (
                  <button
                    type="button"
                    disabled={busy !== null || myMember || (lobbyState.teamsLocked && !isHost)}
                    onClick={() => void runLobbyAction(`join-${teamId}`, { action: 'switch_team', team: teamId })}
                    className={cn(
                      'w-full min-h-[38px] rounded-xl text-xs font-black border transition cursor-pointer disabled:cursor-default',
                      myMember
                        ? 'bg-white/12 border-white/25 text-white'
                        : lobbyState.teamsLocked && !isHost
                          ? 'bg-slate-900/50 border-white/10 text-slate-500'
                          : 'bg-slate-950/75 hover:bg-white/12 border-white/15 text-slate-200'
                    )}
                  >
                    {myMember
                      ? '✓ Seu Time Atual'
                      : lobbyState.teamsLocked && !isHost
                        ? 'Times Travados'
                        : `Entrar no ${meta.name}`}
                  </button>
                )}
              </div>
            )
          })}
        </div>

        {!isHost && (
          <div className="play-card rounded-2xl border border-cyan-400/30 p-4 text-center text-xs font-bold text-cyan-200 flex items-center justify-center gap-2">
            <Users size={15} />
            <span>Aguardando {room.host_name || 'o criador da sala'} iniciar a partida...</span>
          </div>
        )}
      </div>
    </div>
  )
}

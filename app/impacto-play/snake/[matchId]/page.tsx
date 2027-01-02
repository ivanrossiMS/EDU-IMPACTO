'use client'

import React, { Suspense, useEffect, useRef, useState } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { apiFetch } from '@/lib/api/apiClient'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { SnakeArenaClient } from '@/components/impacto-play/snake/SnakeArenaClient'
import { SnakeTeamLobbyPanel } from '@/components/impacto-play/snake/SnakeTeamLobbyPanel'
import {
  DEFAULT_SNAKE_COSMETICS,
  type SnakeCosmeticsSelection,
  type SnakeGameMode,
  type SnakeLobbyState,
  type SnakeMovementSpeedConfig,
  type SnakeMusicTrackId,
  type SnakeTeamColor,
} from '@/lib/impacto-play/snake/types'
import type { PassivePowerId } from '@/lib/impacto-play/passivePowers'

function SnakeMatchInner() {
  const params = useParams<{ matchId: string }>()
  const searchParams = useSearchParams()
  const router = useRouter()
  const { withPlayContext } = usePlayContextParams()

  const matchId = decodeURIComponent(String(params?.matchId || 'arena'))
  const modeParam = (searchParams?.get('mode') || 'arena_global') as SnakeGameMode
  const tokenParam = searchParams?.get('token') || null
  const spectateParam = searchParams?.get('spectate') === '1'

  const [readyData, setReadyData] = useState<{
    room: any
    lobbyState: SnakeLobbyState | null
    sessionToken: string | null
    cosmetics: SnakeCosmeticsSelection
    runtimeRules?: {
      powerDurationMs?: number
      powerBannerDurationMs?: number
      weathersEnabled?: boolean
      powersEnabled?: boolean
      allowedPowers?: string[]
      movementSpeeds?: Partial<SnakeMovementSpeedConfig>
      powerEffects?: Partial<import('@/lib/impacto-play/snake/snakeArenaConfig').SnakePowerEffectsConfig>
      arenaElements?: Partial<import('@/lib/impacto-play/snake/snakeArenaConfig').SnakeArenaElementsConfig>
      specialEvents?: Partial<import('@/lib/impacto-play/snake/snakeArenaConfig').SnakeSpecialEventsConfig>
      musicEnabled?: boolean
      musicTrack?: SnakeMusicTrackId
    } | null
    player: {
      playerId: string
      displayName: string
      level: number
      xp: number
      turma?: string
      team?: string | null
      avatarUrl?: string
      backgroundUrl?: string | null
      borderUrl?: string | null
      stickerUrls?: string[]
      passivePowers?: PassivePowerId[]
      isStaffSpectator?: boolean
      isStaffPlayer?: boolean
      isGuardianReadOnly?: boolean
    }
  } | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const loadedRoomIdRef = useRef<string | null>(null)
  const initialTokenRef = useRef<string | null>(tokenParam)
  initialTokenRef.current = tokenParam

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('impacto-play:immersive', { detail: { active: true } }))
    return () => {
      window.dispatchEvent(new CustomEvent('impacto-play:immersive', { detail: { active: false } }))
    }
  }, [])

  useEffect(() => {
    // Preserve an already-loaded arena and its finish cinematic modal for the current roomId
    // so closing the room on match end never tears down the final screen.
    if (loadedRoomIdRef.current === matchId) return

    let cancelled = false
    setReadyData(null)
    setErrorMsg(null)

    const boot = async () => {
      try {
        if (!spectateParam && matchId !== 'arena' && !matchId.endsWith('-arena')) {
          try {
            const rawCached = sessionStorage.getItem(`impacto_snake_preboot_${matchId}`)
            if (rawCached) {
              sessionStorage.removeItem(`impacto_snake_preboot_${matchId}`)
              const parsed = JSON.parse(rawCached)
              const json = parsed?.data
              if (
                parsed?.ts &&
                Date.now() - Number(parsed.ts) < 15_000 &&
                json?.room?.id &&
                !cancelled
              ) {
                loadedRoomIdRef.current = matchId
                setReadyData({
                  room: json.room,
                  lobbyState: json.lobbyState || null,
                  sessionToken: initialTokenRef.current || json.sessionToken || null,
                  cosmetics: json.cosmetics || DEFAULT_SNAKE_COSMETICS,
                  runtimeRules: json.snakeRuntimeRules || null,
                  player: json.player
                    ? { ...json.player, team: json.player.team ?? json.team ?? null }
                    : {
                        playerId: 'local-player',
                        displayName: 'Jogador',
                        level: 1,
                        xp: 0,
                        team: json.team ?? null,
                      },
                })
                return
              }
            }
          } catch {}
        }

        const joinRes = await apiFetch('/api/impacto-play/snake/rooms/join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            matchId === 'arena' || matchId.endsWith('-arena')
              ? { mode: modeParam, quickMatch: true, asSpectator: spectateParam }
              : { roomId: matchId, mode: modeParam, asSpectator: spectateParam }
          ),
        })
        const json = await joinRes.json().catch(() => ({}))
        if (!joinRes.ok || !json?.room) {
          if (!cancelled && loadedRoomIdRef.current !== matchId) {
            setErrorMsg(json?.error || 'Não foi possível carregar a arena Snake.')
          }
          return
        }
        if (!cancelled) {
          loadedRoomIdRef.current = matchId
          setReadyData({
            room: json.room,
            lobbyState: json.lobbyState || null,
            sessionToken: initialTokenRef.current || json.sessionToken || null,
            cosmetics: json.cosmetics || DEFAULT_SNAKE_COSMETICS,
            runtimeRules: json.snakeRuntimeRules || null,
            player: json.player
              ? { ...json.player, team: json.player.team ?? json.team ?? null }
              : {
                  playerId: 'local-player',
                  displayName: 'Jogador',
                  level: 1,
                  xp: 0,
                  team: json.team ?? null,
                },
          })
        }
      } catch {
        if (!cancelled && loadedRoomIdRef.current !== matchId) {
          setErrorMsg('Falha ao conectar à arena multiplayer.')
        }
      }
    }
    void boot()
    return () => {
      cancelled = true
    }
  }, [matchId, modeParam, spectateParam])

  if (errorMsg) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-center gap-4">
        <div className="text-4xl">🐍</div>
        <h1 className="text-xl font-black text-white">{errorMsg}</h1>
        <button
          type="button"
          onClick={() => router.push(withPlayContext('/impacto-play/snake'))}
          className="rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black px-5 py-2.5 text-sm cursor-pointer"
        >
          Voltar ao Lobby Snake
        </button>
      </div>
    )
  }

  if (!readyData) {
    return (
      <div className="fixed inset-0 z-[95] bg-[#020614] flex flex-col items-center justify-center gap-5 text-cyan-200 overflow-hidden select-none">
        <div aria-hidden="true" className="play-arena-grid-bg absolute inset-0 opacity-35" />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 48%, rgba(34,211,238,0.22) 0%, rgba(99,102,241,0.12) 45%, transparent 72%)',
          }}
        />
        <div className="relative flex items-center justify-center w-24 h-24">
          <div className="absolute inset-0 rounded-full border-2 border-dashed border-cyan-400/50 play-spin-slow" />
          <div className="w-16 h-16 rounded-full border-4 border-cyan-400/20 border-t-cyan-400 animate-spin shadow-[0_0_28px_rgba(34,211,238,0.4)]" />
          <span className="absolute text-2xl">🐍</span>
        </div>
        <div className="relative text-center space-y-1">
          <p className="text-sm font-black tracking-[0.2em] uppercase text-white play-display">
            Sincronizando Arena Snake
          </p>
          <p className="text-xs font-semibold text-cyan-300/80">
            Preparando contagem regressiva...
          </p>
        </div>
      </div>
    )
  }

  if (readyData.room.status === 'waiting') {
    return (
      <SnakeTeamLobbyPanel
        room={readyData.room}
        initialLobbyState={readyData.lobbyState}
        player={readyData.player}
        onMatchStarted={(updatedRoom: any, assignedTeam: SnakeTeamColor | null) => {
          setReadyData(prev =>
            prev
              ? {
                  ...prev,
                  room: updatedRoom,
                  player: {
                    ...prev.player,
                    team: assignedTeam || prev.player.team,
                  },
                }
              : prev
          )
        }}
        onLeaveLobby={() => router.push(withPlayContext('/impacto-play/snake'))}
      />
    )
  }

  return (
    <SnakeArenaClient
      key={readyData.room.id}
      room={readyData.room}
      sessionToken={readyData.sessionToken}
      player={readyData.player}
      cosmetics={readyData.cosmetics}
      allowedPowers={
        Array.isArray(readyData.room?.allowed_powers)
          ? readyData.room.allowed_powers
          : Array.isArray(readyData.room?.room_config?.allowedPowers)
            ? readyData.room.room_config.allowedPowers
            : (readyData.runtimeRules?.allowedPowers as any)
      }
      runtimeRules={readyData.runtimeRules || undefined}
      lobbyHref={withPlayContext('/impacto-play/snake')}
    />
  )
}

export default function ImpactoSnakeMatchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-300 font-bold text-sm">
          Carregando partida...
        </div>
      }
    >
      <SnakeMatchInner />
    </Suspense>
  )
}

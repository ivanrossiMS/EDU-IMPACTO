'use client'

import { supabase } from '@/lib/supabase'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { SnakeCosmeticsSelection, SnakePowerId } from './types'

export interface SnakeRemoteStatePacket {
  id: string
  name: string
  level: number
  turma?: string
  team?: string
  avatarUrl?: string
  cosmetics: SnakeCosmeticsSelection
  x: number
  y: number
  angle: number
  mass: number
  boost: boolean
  alive: boolean
  kills: number
  score: number
  activePower: SnakePowerId | null
  frozen: boolean
  ts: number
}

export interface SnakeCompactStatePacket {
  id: string
  name?: string
  level?: number
  turma?: string
  team?: string
  avatarUrl?: string
  cosmetics?: SnakeCosmeticsSelection
  x: number
  y: number
  angle: number
  mass: number
  boost: boolean
  alive: boolean
  kills: number
  score: number
  activePower: SnakePowerId | null
  frozen: boolean
  ts: number
}

export interface SnakeKillBroadcast {
  killerId: string
  killerName: string
  victimId: string
  victimName: string
  isRegicide?: boolean
  x: number
  y: number
  massDropped: number
}

export interface SnakeRoomFinishedBroadcast {
  roomId: string
  endedBy: string
  reason: 'time_up' | 'survival_end' | 'closed'
}

export interface SnakeRealtimePlayerMeta {
  name: string
  level: number
  turma?: string
  team?: string
  avatarUrl?: string
  cosmetics: SnakeCosmeticsSelection
}

export interface SnakeRealtimeClientOptions {
  roomId: string
  playerId: string
  playerMeta: SnakeRealtimePlayerMeta
  onRemoteState: (packet: SnakeRemoteStatePacket) => void
  onKillEvent: (ev: SnakeKillBroadcast) => void
  onRoomFinished?: (ev: SnakeRoomFinishedBroadcast) => void
  onPresenceCountChange?: (count: number) => void
  onLeavePlayer?: (playerId: string, cachedMeta?: SnakeRealtimePlayerMeta) => void
}

export class SnakeRealtimeBridge {
  private channel: RealtimeChannel | null = null
  private lastPresenceIds = new Set<string>()
  private readonly remoteMetaCache = new Map<
    string,
    {
      name: string
      level: number
      turma?: string
      team?: string
      avatarUrl?: string
      cosmetics: SnakeCosmeticsSelection
    }
  >()
  private readonly opts: SnakeRealtimeClientOptions

  constructor(opts: SnakeRealtimeClientOptions) {
    this.opts = opts
  }

  connect(): void {
    if (this.channel) return
    const ch = supabase.channel(`snake_arena_${this.opts.roomId}`, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: this.opts.playerId },
      },
    })

    ch.on('broadcast', { event: 'snake_state' }, ({ payload }) => {
      if (!payload || payload.id === this.opts.playerId) return
      const raw = payload as SnakeCompactStatePacket
      const cached = this.remoteMetaCache.get(raw.id)
      if (raw.name && raw.cosmetics) {
        this.remoteMetaCache.set(raw.id, {
          name: raw.name,
          level: raw.level ?? 1,
          turma: raw.turma,
          team: raw.team,
          avatarUrl: raw.avatarUrl,
          cosmetics: raw.cosmetics,
        })
      }
      const hydrated: SnakeRemoteStatePacket = {
        id: raw.id,
        name: raw.name || cached?.name || 'Jogador',
        level: raw.level ?? cached?.level ?? 1,
        turma: raw.turma ?? cached?.turma,
        team: raw.team ?? cached?.team,
        avatarUrl: raw.avatarUrl ?? cached?.avatarUrl,
        cosmetics: raw.cosmetics || cached?.cosmetics || this.opts.playerMeta.cosmetics,
        x: raw.x,
        y: raw.y,
        angle: raw.angle,
        mass: raw.mass,
        boost: raw.boost,
        alive: raw.alive,
        kills: raw.kills,
        score: raw.score,
        activePower: raw.activePower,
        frozen: raw.frozen,
        ts: raw.ts,
      }
      this.opts.onRemoteState(hydrated)
    })

    ch.on('broadcast', { event: 'snake_kill' }, ({ payload }) => {
      if (!payload) return
      this.opts.onKillEvent(payload as SnakeKillBroadcast)
    })

    ch.on('broadcast', { event: 'snake_room_finished' }, ({ payload }) => {
      if (!payload) return
      this.opts.onRoomFinished?.(payload as SnakeRoomFinishedBroadcast)
    })

    ch.on('presence', { event: 'sync' }, () => {
      const state = ch.presenceState() as Record<string, Array<Record<string, any>>>
      const currentIds = new Set(Object.keys(state))
      for (const pid of currentIds) {
        const meta = state[pid]?.[0]
        if (meta && pid !== this.opts.playerId && meta.name && meta.cosmetics) {
          this.remoteMetaCache.set(pid, {
            name: String(meta.name),
            level: Number(meta.level || 1),
            turma: meta.turma,
            team: meta.team,
            avatarUrl: meta.avatarUrl,
            cosmetics: meta.cosmetics as SnakeCosmeticsSelection,
          })
        }
      }
      for (const prevId of this.lastPresenceIds) {
        if (!currentIds.has(prevId) && prevId !== this.opts.playerId) {
          const cachedMeta = this.remoteMetaCache.get(prevId)
          this.remoteMetaCache.delete(prevId)
          this.opts.onLeavePlayer?.(prevId, cachedMeta)
        }
      }
      this.lastPresenceIds = currentIds
      this.opts.onPresenceCountChange?.(currentIds.size)
    })

    ch.subscribe(status => {
      if (status === 'SUBSCRIBED') {
        void ch.track({
          playerId: this.opts.playerId,
          ...this.opts.playerMeta,
          joinedAt: Date.now(),
        })
      }
    })

    this.channel = ch
  }

  broadcastState(packet: SnakeCompactStatePacket): void {
    if (!this.channel) return
    void this.channel.send({
      type: 'broadcast',
      event: 'snake_state',
      payload: packet,
    })
  }

  broadcastKill(ev: SnakeKillBroadcast): void {
    if (!this.channel) return
    void this.channel.send({
      type: 'broadcast',
      event: 'snake_kill',
      payload: ev,
    })
  }

  broadcastRoomFinished(ev: SnakeRoomFinishedBroadcast): void {
    if (!this.channel) return
    void this.channel.send({
      type: 'broadcast',
      event: 'snake_room_finished',
      payload: ev,
    })
  }

  disconnect(): void {
    if (!this.channel) return
    const target = this.channel
    this.channel = null
    void supabase.removeChannel(target)
  }
}

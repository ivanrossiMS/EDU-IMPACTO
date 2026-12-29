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

export interface SnakeRealtimeClientOptions {
  roomId: string
  playerId: string
  playerMeta: {
    name: string
    level: number
    turma?: string
    team?: string
    avatarUrl?: string
    cosmetics: SnakeCosmeticsSelection
  }
  onRemoteState: (packet: SnakeRemoteStatePacket) => void
  onKillEvent: (ev: SnakeKillBroadcast) => void
  onRoomFinished?: (ev: SnakeRoomFinishedBroadcast) => void
  onPresenceCountChange?: (count: number) => void
  onLeavePlayer?: (playerId: string) => void
}

export class SnakeRealtimeBridge {
  private channel: RealtimeChannel | null = null
  private lastPresenceIds = new Set<string>()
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
      this.opts.onRemoteState(payload as SnakeRemoteStatePacket)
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
      const state = ch.presenceState()
      const currentIds = new Set(Object.keys(state))
      for (const prevId of this.lastPresenceIds) {
        if (!currentIds.has(prevId) && prevId !== this.opts.playerId) {
          this.opts.onLeavePlayer?.(prevId)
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

  broadcastState(packet: SnakeRemoteStatePacket): void {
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

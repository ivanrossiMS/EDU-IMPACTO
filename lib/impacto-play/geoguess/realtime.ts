'use client'

import { supabase } from '@/lib/supabase'
import type { RealtimeChannel } from '@supabase/supabase-js'

export interface GeoCoopMessage {
  id: string
  playerId: string
  playerName: string
  team: string
  text: string
  ts: number
}

export interface GeoTeamPinProposal {
  playerId: string
  playerName: string
  team: string
  lat: number
  lng: number
  ts: number
}

export interface GeoLockedNotice {
  playerId: string
  playerName: string
  roundIndex: number
}

export interface GeoPresenceMember {
  playerId: string
  playerName: string
  team?: string
  avatarUrl?: string
  isSpectator?: boolean
  isStaff?: boolean
  spectatingTargetId?: string | null
  readyRoundKey?: string | null
  joinedAt?: number
}

export interface GeoSpectatorPovFrame {
  playerId: string
  playerName: string
  roundIndex: number
  ts: number
  mediaToken?: string | null
  isPanorama360: boolean
  yaw?: number
  pitch?: number
  fov?: number
  headingDeg?: number
  activeNodeId?: string | null
  stepIndex?: number
  distanceWalkedM?: number
  photoZoom?: number
  photoPanX?: number
  photoPanY?: number
  useSecondaryImg?: boolean
  mapOpen: boolean
  mapSize?: 'md' | 'lg' | 'mobile'
  mapCenter?: [number, number] | null
  mapZoom?: number | null
  selectedPin?: { lat: number; lng: number } | null
  secondPin?: { lat: number; lng: number } | null
  lockedGuess?: boolean
  submitting?: boolean
  remainingSec?: number | null
  activePowers?: Record<string, any>
  secondChanceRepositionMode?: boolean
}

export interface GeoPovRequestPayload {
  targetPlayerId: string
  requesterId: string
  ts: number
}

export interface GeoRoundSyncNotice {
  roundIndex: number
  readyCount: number
  totalExpected: number
  released: boolean
  readyPlayerIds?: string[]
  countdownStartAt?: string | null
  goAt?: string | null
  barrierOpenedAt?: string | null
  timeoutMs?: number
  serverNowMs?: number
  senderId?: string
  stateRev?: number
  raceClockStartedAt?: string | null
  raceEndsAt?: string | null
}

export interface GeoNextRoundReadyNotice {
  roundIndex: number
  readyCount: number
  totalExpected: number
  readyPlayerIds?: string[]
  advanced?: boolean
}

export interface GeoRoundAdvancePayload {
  roundIndex: number
  status: string
  mediaToken?: string | null
  isPanorama360?: boolean
  isHistoricalMode?: boolean
  hasHistoricalImage?: boolean
}

export interface GeoRematchReadyNotice {
  rematchRoomId: string
  rematchCode: string
  createdByPlayerId: string
  createdByName: string
  waitingCount: number
  waitingNames: string[]
  isFull?: boolean
}

export type GeoRealtimeConnectionStatus = 'connecting' | 'connected' | 'reconnecting'

export interface GeoRealtimeOptions {
  roomId: string
  playerId: string
  playerName: string
  team?: string
  avatarUrl?: string
  isSpectator?: boolean
  isStaff?: boolean
  spectatingTargetId?: string | null
  readyRoundKey?: string | null
  onStatusChange?: (status: GeoRealtimeConnectionStatus) => void
  onPresenceChange?: (members: GeoPresenceMember[]) => void
  onPlayerLocked?: (notice: GeoLockedNotice) => void
  onRoundSync?: (notice: GeoRoundSyncNotice) => void
  onNextRoundReady?: (notice: GeoNextRoundReadyNotice) => void
  onRoundAdvance?: (payload: GeoRoundAdvancePayload) => void
  onCoopMessage?: (msg: GeoCoopMessage) => void
  onTeamPinProposal?: (pin: GeoTeamPinProposal) => void
  onPovFrame?: (frame: GeoSpectatorPovFrame) => void
  onPovRequest?: (req: GeoPovRequestPayload) => void
  onRoomUpdated?: () => void
  onRoundRevealed?: (payload: { roundIndex: number; isMatchFinished: boolean }) => void
  onRaceFinished?: () => void
  onRoomClosed?: () => void
  onRematchReady?: (notice: GeoRematchReadyNotice) => void
  onSubscribed?: () => void
}

export class GeoGuessRealtimeBridge {
  private channel: RealtimeChannel | null = null
  private opts: GeoRealtimeOptions
  private subscribed = false
  private manuallyDisconnected = false
  private joinedAt = Date.now()
  private pendingBroadcasts = new Map<string, any>()

  constructor(opts: GeoRealtimeOptions) {
    this.opts = opts
  }

  isSubscribed(): boolean {
    return this.subscribed
  }

  private trackCurrentPresence(): void {
    if (!this.channel || !this.subscribed) return
    void this.channel.track({
      playerId: this.opts.playerId,
      playerName: this.opts.playerName,
      team: this.opts.team || null,
      avatarUrl: this.opts.avatarUrl || null,
      isSpectator: Boolean(this.opts.isSpectator),
      isStaff: Boolean(this.opts.isStaff),
      spectatingTargetId: this.opts.spectatingTargetId || null,
      readyRoundKey: this.opts.readyRoundKey || null,
      joinedAt: this.joinedAt,
    })
  }

  private flushPendingBroadcasts(): void {
    if (!this.channel || !this.subscribed || this.pendingBroadcasts.size === 0) return
    const entries = Array.from(this.pendingBroadcasts.entries())
    this.pendingBroadcasts.clear()
    for (const [event, payload] of entries) {
      void this.channel.send({ type: 'broadcast', event, payload })
    }
  }

  private sendCriticalBroadcast(event: string, payload: any): void {
    if (!this.channel || !this.subscribed) {
      this.pendingBroadcasts.set(event, payload)
      return
    }
    void this.channel.send({ type: 'broadcast', event, payload })
  }

  updatePresence(
    patch: Partial<
      Pick<
        GeoRealtimeOptions,
        'isSpectator' | 'isStaff' | 'spectatingTargetId' | 'readyRoundKey' | 'team' | 'avatarUrl' | 'playerName'
      >
    >
  ): void {
    this.opts = { ...this.opts, ...patch }
    this.trackCurrentPresence()
  }

  connect(): void {
    if (this.channel) return
    this.manuallyDisconnected = false
    this.joinedAt = Date.now()
    this.opts.onStatusChange?.('connecting')
    const ch = supabase.channel(`geoguess_room_${this.opts.roomId}`, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: this.opts.playerId },
      },
    })

    ch.on('broadcast', { event: 'geo_locked' }, ({ payload }) => {
      if (payload) this.opts.onPlayerLocked?.(payload as GeoLockedNotice)
    })

    ch.on('broadcast', { event: 'geo_round_sync' }, ({ payload }) => {
      if (payload) this.opts.onRoundSync?.(payload as GeoRoundSyncNotice)
    })

    ch.on('broadcast', { event: 'geo_next_round_ready' }, ({ payload }) => {
      if (payload) this.opts.onNextRoundReady?.(payload as GeoNextRoundReadyNotice)
    })

    ch.on('broadcast', { event: 'geo_round_advance' }, ({ payload }) => {
      if (payload) this.opts.onRoundAdvance?.(payload as GeoRoundAdvancePayload)
    })

    ch.on('broadcast', { event: 'geo_coop_msg' }, ({ payload }) => {
      if (payload) this.opts.onCoopMessage?.(payload as GeoCoopMessage)
    })

    ch.on('broadcast', { event: 'geo_team_pin' }, ({ payload }) => {
      if (payload) this.opts.onTeamPinProposal?.(payload as GeoTeamPinProposal)
    })

    ch.on('broadcast', { event: 'geo_pov_frame' }, ({ payload }) => {
      if (payload) this.opts.onPovFrame?.(payload as GeoSpectatorPovFrame)
    })

    ch.on('broadcast', { event: 'geo_pov_request' }, ({ payload }) => {
      if (payload) this.opts.onPovRequest?.(payload as GeoPovRequestPayload)
    })

    ch.on('broadcast', { event: 'geo_room_updated' }, () => {
      this.opts.onRoomUpdated?.()
    })

    ch.on('broadcast', { event: 'geo_round_revealed' }, ({ payload }) => {
      if (payload) this.opts.onRoundRevealed?.(payload as { roundIndex: number; isMatchFinished: boolean })
    })

    ch.on('broadcast', { event: 'geo_race_finished' }, () => {
      this.opts.onRaceFinished?.()
    })

    ch.on('broadcast', { event: 'geo_room_closed' }, () => {
      this.opts.onRoomClosed?.()
    })

    ch.on('broadcast', { event: 'geo_rematch_ready' }, ({ payload }) => {
      if (payload) this.opts.onRematchReady?.(payload as GeoRematchReadyNotice)
    })

    ch.on('presence', { event: 'sync' }, () => {
      const state = ch.presenceState() as Record<string, Array<Record<string, any>>>
      const members: GeoPresenceMember[] = Object.entries(state).map(([pid, entries]) => {
        const latest = entries?.[entries.length - 1] || entries?.[0] || {}
        return {
          playerId: pid,
          playerName: String(latest?.playerName || 'Explorador'),
          team: latest?.team ? String(latest.team) : undefined,
          avatarUrl: latest?.avatarUrl ? String(latest.avatarUrl) : undefined,
          isSpectator: Boolean(latest?.isSpectator),
          isStaff: Boolean(latest?.isStaff),
          spectatingTargetId: latest?.spectatingTargetId ? String(latest.spectatingTargetId) : null,
          readyRoundKey: latest?.readyRoundKey ? String(latest.readyRoundKey) : null,
          joinedAt: typeof latest?.joinedAt === 'number' ? latest.joinedAt : undefined,
        }
      })
      this.opts.onPresenceChange?.(members)
    })

    ch.subscribe(status => {
      if (status === 'SUBSCRIBED') {
        this.subscribed = true
        this.trackCurrentPresence()
        this.flushPendingBroadcasts()
        this.opts.onStatusChange?.('connected')
        this.opts.onSubscribed?.()
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        this.subscribed = false
        if (!this.manuallyDisconnected) {
          this.opts.onStatusChange?.('reconnecting')
        }
      }
    })

    this.channel = ch
  }

  broadcastLocked(notice: GeoLockedNotice): void {
    void this.channel?.send({ type: 'broadcast', event: 'geo_locked', payload: notice })
  }

  broadcastRoundSync(notice: GeoRoundSyncNotice): void {
    this.sendCriticalBroadcast('geo_round_sync', notice)
  }

  broadcastNextRoundReady(notice: GeoNextRoundReadyNotice): void {
    this.sendCriticalBroadcast('geo_next_round_ready', notice)
  }

  broadcastRoundAdvance(payload: GeoRoundAdvancePayload): void {
    this.sendCriticalBroadcast('geo_round_advance', payload)
  }

  broadcastCoopMessage(msg: GeoCoopMessage): void {
    void this.channel?.send({ type: 'broadcast', event: 'geo_coop_msg', payload: msg })
  }

  broadcastTeamPin(pin: GeoTeamPinProposal): void {
    void this.channel?.send({ type: 'broadcast', event: 'geo_team_pin', payload: pin })
  }

  broadcastPovFrame(frame: GeoSpectatorPovFrame): void {
    void this.channel?.send({ type: 'broadcast', event: 'geo_pov_frame', payload: frame })
  }

  requestPovSnapshot(req: GeoPovRequestPayload): void {
    void this.channel?.send({ type: 'broadcast', event: 'geo_pov_request', payload: req })
  }

  broadcastRoomUpdated(): void {
    void this.channel?.send({ type: 'broadcast', event: 'geo_room_updated', payload: { ts: Date.now() } })
  }

  broadcastRoundRevealed(payload: { roundIndex: number; isMatchFinished: boolean }): void {
    void this.channel?.send({ type: 'broadcast', event: 'geo_round_revealed', payload })
  }

  broadcastRaceFinished(): void {
    void this.channel?.send({ type: 'broadcast', event: 'geo_race_finished', payload: { ts: Date.now() } })
  }

  broadcastRoomClosed(): void {
    void this.channel?.send({ type: 'broadcast', event: 'geo_room_closed', payload: { ts: Date.now() } })
  }

  async broadcastRematchReady(notice: GeoRematchReadyNotice): Promise<void> {
    if (!this.channel) return
    await this.channel.send({ type: 'broadcast', event: 'geo_rematch_ready', payload: notice })
  }

  disconnect(): void {
    this.manuallyDisconnected = true
    this.subscribed = false
    this.pendingBroadcasts.clear()
    if (!this.channel) return
    const target = this.channel
    this.channel = null
    void supabase.removeChannel(target)
  }
}

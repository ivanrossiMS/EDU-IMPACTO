export interface GeoRoundSyncPlayer {
  playerId: string
  playerName: string
  avatarUrl?: string | null
  ready: boolean
}

export interface GeoRoundSyncClientState {
  roundIndex: number
  released: boolean
  readyPlayerIds: string[]
  readyCount: number
  totalExpected: number
  myReady?: boolean
  countdownStartAt?: string | null
  goAt?: string | null
  barrierOpenedAt?: string | null
  timeoutMs?: number
  serverNowMs?: number
  players?: GeoRoundSyncPlayer[]
  stateRev?: number
}

export interface GeoNextRoundReadyClientState {
  roundIndex: number
  readyCount: number
  totalExpected: number
  myReady?: boolean
  players?: GeoRoundSyncPlayer[]
}

export interface MergeGeoSyncOptions {
  myPlayerId?: string
  localReadyRoundKey?: string | null
  roomId?: string | null
  presenceReadyIds?: string[]
  localVotedRoundIndex?: number | null
}

const STATUS_RANK: Record<string, number> = {
  waiting: 0,
  starting: 1,
  playing: 2,
  revealing: 3,
  finished: 4,
}

function normalizeReadyIds(state?: GeoRoundSyncClientState | GeoNextRoundReadyClientState | null): string[] {
  if (!state) return []
  const ids = new Set<string>()
  if ('readyPlayerIds' in state && Array.isArray(state.readyPlayerIds)) {
    for (const id of state.readyPlayerIds) {
      if (id) ids.add(String(id))
    }
  }
  if (Array.isArray(state.players)) {
    for (const p of state.players) {
      if (p?.playerId && p.ready) ids.add(String(p.playerId))
    }
  }
  return Array.from(ids)
}

export function mergeGeoRoundSync(
  prev: GeoRoundSyncClientState | null | undefined,
  next: GeoRoundSyncClientState | null | undefined,
  opts?: MergeGeoSyncOptions
): GeoRoundSyncClientState | null {
  const myPlayerId = opts?.myPlayerId ? String(opts.myPlayerId) : ''
  const roomId = opts?.roomId ? String(opts.roomId) : ''
  const presenceReady = Array.isArray(opts?.presenceReadyIds)
    ? opts!.presenceReadyIds.filter(Boolean).map(String)
    : []

  if (!next) {
    if (!prev) return null
    return mergeGeoRoundSync(null, prev, opts)
  }

  const sameRound = Boolean(prev && prev.roundIndex === next.roundIndex)
  const basePrev = sameRound ? prev! : null

  const nextPlayers = Array.isArray(next.players) ? next.players : []
  const prevPlayers = basePrev && Array.isArray(basePrev.players) ? basePrev.players : []
  const expectedPlayers = nextPlayers.length > 0 ? nextPlayers : prevPlayers

  // Deduplicate expected players preserving order and filling avatarUrl/name from prev if missing
  const prevPlayerMap = new Map<string, GeoRoundSyncPlayer>()
  for (const p of prevPlayers) {
    if (p?.playerId) prevPlayerMap.set(String(p.playerId), p)
  }
  const seenExpected = new Set<string>()
  const normalizedExpected: GeoRoundSyncPlayer[] = []
  for (const p of expectedPlayers) {
    const pid = String(p?.playerId || '')
    if (!pid || seenExpected.has(pid)) continue
    seenExpected.add(pid)
    const old = prevPlayerMap.get(pid)
    normalizedExpected.push({
      playerId: pid,
      playerName: String(p.playerName || old?.playerName || 'Jogador'),
      avatarUrl: p.avatarUrl ?? old?.avatarUrl ?? null,
      ready: false,
    })
  }

  const mergedReady = new Set<string>()
  for (const id of normalizeReadyIds(basePrev)) mergedReady.add(id)
  for (const id of normalizeReadyIds(next)) mergedReady.add(id)
  for (const id of presenceReady) mergedReady.add(id)

  const expectedRoundKey = roomId ? `${roomId}:${next.roundIndex}` : ''
  const isLocalReadyForRound = Boolean(
    myPlayerId &&
      opts?.localReadyRoundKey &&
      expectedRoundKey &&
      opts.localReadyRoundKey === expectedRoundKey
  )
  if (isLocalReadyForRound) {
    mergedReady.add(myPlayerId)
  }

  // Filter out players who are no longer expected (e.g., left the room)
  const finalReadyIds =
    seenExpected.size > 0
      ? Array.from(mergedReady).filter(id => seenExpected.has(id))
      : Array.from(mergedReady)
  const finalReadySet = new Set(finalReadyIds)

  const finalPlayers: GeoRoundSyncPlayer[] = normalizedExpected.map(p => ({
    ...p,
    ready: finalReadySet.has(p.playerId),
  }))

  const computedReadyCount =
    finalPlayers.length > 0
      ? finalPlayers.filter(p => p.ready).length
      : Math.max(
          finalReadyIds.length,
          Number(basePrev?.readyCount || 0),
          Number(next.readyCount || 0)
        )

  const totalExpected =
    finalPlayers.length > 0
      ? finalPlayers.length
      : Math.max(Number(basePrev?.totalExpected || 0), Number(next.totalExpected || 0))

  const released = Boolean(basePrev?.released || next.released)
  const countdownStartAt = next.countdownStartAt || basePrev?.countdownStartAt || null
  const goAt = next.goAt || basePrev?.goAt || null
  const barrierOpenedAt = next.barrierOpenedAt || basePrev?.barrierOpenedAt || null
  const timeoutMs = Number(next.timeoutMs || basePrev?.timeoutMs || 15_000)
  const serverNowMs =
    typeof next.serverNowMs === 'number' && Number.isFinite(next.serverNowMs)
      ? next.serverNowMs
      : basePrev?.serverNowMs

  const myReady = myPlayerId
    ? finalReadySet.has(myPlayerId) || isLocalReadyForRound
    : Boolean(basePrev?.myReady || next.myReady)

  const stateRev =
    typeof next.stateRev === 'number' || typeof basePrev?.stateRev === 'number'
      ? Math.max(Number(basePrev?.stateRev || 0), Number(next.stateRev || 0))
      : undefined

  return {
    roundIndex: next.roundIndex,
    released,
    readyPlayerIds: finalReadyIds,
    readyCount: Math.min(totalExpected > 0 ? totalExpected : computedReadyCount, computedReadyCount),
    totalExpected,
    myReady,
    countdownStartAt,
    goAt,
    barrierOpenedAt,
    timeoutMs,
    ...(typeof serverNowMs === 'number' ? { serverNowMs } : {}),
    ...(stateRev !== undefined ? { stateRev } : {}),
    players: finalPlayers,
  }
}

export function mergeGeoNextRoundReady(
  prev: GeoNextRoundReadyClientState | null | undefined,
  next: GeoNextRoundReadyClientState | null | undefined,
  opts?: { myPlayerId?: string; localVotedRoundIndex?: number | null }
): GeoNextRoundReadyClientState | null {
  const myPlayerId = opts?.myPlayerId ? String(opts.myPlayerId) : ''
  if (!next) {
    return prev || null
  }
  const sameRound = Boolean(prev && prev.roundIndex === next.roundIndex)
  const basePrev = sameRound ? prev! : null

  const nextPlayers = Array.isArray(next.players) ? next.players : []
  const prevPlayers = basePrev && Array.isArray(basePrev.players) ? basePrev.players : []
  const expectedPlayers = nextPlayers.length > 0 ? nextPlayers : prevPlayers

  const prevPlayerMap = new Map<string, GeoRoundSyncPlayer>()
  for (const p of prevPlayers) {
    if (p?.playerId) prevPlayerMap.set(String(p.playerId), p)
  }

  const seenExpected = new Set<string>()
  const normalizedExpected: GeoRoundSyncPlayer[] = []
  for (const p of expectedPlayers) {
    const pid = String(p?.playerId || '')
    if (!pid || seenExpected.has(pid)) continue
    seenExpected.add(pid)
    const old = prevPlayerMap.get(pid)
    normalizedExpected.push({
      playerId: pid,
      playerName: String(p.playerName || old?.playerName || 'Jogador'),
      avatarUrl: p.avatarUrl ?? old?.avatarUrl ?? null,
      ready: false,
    })
  }

  const mergedReady = new Set<string>()
  for (const id of normalizeReadyIds(basePrev)) mergedReady.add(id)
  for (const id of normalizeReadyIds(next)) mergedReady.add(id)

  const localVoted = Boolean(
    myPlayerId &&
      typeof opts?.localVotedRoundIndex === 'number' &&
      opts.localVotedRoundIndex === next.roundIndex
  )
  if (localVoted) {
    mergedReady.add(myPlayerId)
  }

  const finalReadyIds =
    seenExpected.size > 0
      ? Array.from(mergedReady).filter(id => seenExpected.has(id))
      : Array.from(mergedReady)
  const finalReadySet = new Set(finalReadyIds)

  const finalPlayers: GeoRoundSyncPlayer[] = normalizedExpected.map(p => ({
    ...p,
    ready: finalReadySet.has(p.playerId),
  }))

  const totalExpected =
    finalPlayers.length > 0
      ? finalPlayers.length
      : Math.max(Number(basePrev?.totalExpected || 0), Number(next.totalExpected || 0))
  const computedReadyCount =
    finalPlayers.length > 0
      ? finalPlayers.filter(p => p.ready).length
      : Math.max(
          finalReadyIds.length,
          Number(basePrev?.readyCount || 0),
          Number(next.readyCount || 0)
        )

  const myReady = myPlayerId
    ? finalReadySet.has(myPlayerId) || localVoted
    : Boolean(basePrev?.myReady || next.myReady)

  return {
    roundIndex: next.roundIndex,
    readyCount: Math.min(totalExpected > 0 ? totalExpected : computedReadyCount, computedReadyCount),
    totalExpected,
    myReady,
    players: finalPlayers,
  }
}

export function mergeGeoRoomSnapshot<T extends Record<string, any>>(
  prev: T | null | undefined,
  next: T | null | undefined,
  opts?: MergeGeoSyncOptions
): T {
  if (!next) return (prev ?? next) as T
  if (!prev || prev.id !== next.id) {
    const syncOpts: MergeGeoSyncOptions = {
      ...opts,
      roomId: opts?.roomId ?? next.id,
    }
    const mergedSync = next.roundSync
      ? mergeGeoRoundSync(null, next.roundSync, syncOpts)
      : next.roundSync
    const mergedNextReady = next.nextRoundReady
      ? mergeGeoNextRoundReady(null, next.nextRoundReady, syncOpts)
      : next.nextRoundReady
    if (mergedSync === next.roundSync && mergedNextReady === next.nextRoundReady) {
      return next
    }
    return {
      ...next,
      roundSync: mergedSync,
      nextRoundReady: mergedNextReady,
    }
  }

  const syncOpts: MergeGeoSyncOptions = {
    ...opts,
    roomId: opts?.roomId ?? next.id,
  }

  const prevStatus = String(prev.status || '')
  const nextStatus = String(next.status || '')
  const prevRank = STATUS_RANK[prevStatus] ?? -1
  const nextRank = STATUS_RANK[nextStatus] ?? -1
  const prevRound = Number(prev.currentRound ?? 0)
  const nextRound = Number(next.currentRound ?? 0)

  const isStatusRegression =
    (prevStatus === 'finished' && nextStatus !== 'finished') ||
    (prevStatus !== 'waiting' && nextStatus === 'waiting')

  const isRoundRegression =
    prev.mode === 'corrida_global'
      ? nextRound < prevRound
      : nextRound < prevRound ||
        (nextRound === prevRound && prevStatus === 'revealing' && nextStatus === 'playing')

  const samePhaseAndRound = prevStatus === nextStatus && prevRound === nextRound
  const isStaleRev =
    samePhaseAndRound &&
    typeof prev.stateRev === 'number' &&
    typeof next.stateRev === 'number' &&
    next.stateRev < prev.stateRev

  if (isStatusRegression || isRoundRegression || isStaleRev) {
    const nextSyncSameRound =
      next.roundSync &&
      prev.roundSync &&
      next.roundSync.roundIndex === prev.roundSync.roundIndex
        ? mergeGeoRoundSync(prev.roundSync, next.roundSync, syncOpts)
        : prev.roundSync
          ? mergeGeoRoundSync(null, prev.roundSync, syncOpts)
          : prev.roundSync
    const nextReadySameRound =
      next.nextRoundReady &&
      prev.nextRoundReady &&
      next.nextRoundReady.roundIndex === prev.nextRoundReady.roundIndex
        ? mergeGeoNextRoundReady(prev.nextRoundReady, next.nextRoundReady, syncOpts)
        : prev.nextRoundReady
    if (
      nextSyncSameRound === prev.roundSync &&
      nextReadySameRound === prev.nextRoundReady
    ) {
      return prev
    }
    return {
      ...prev,
      roundSync: nextSyncSameRound,
      nextRoundReady: nextReadySameRound,
    }
  }

  const isAdvancingToNewRound = nextRound > prevRound || (prevRank < nextRank && nextStatus === 'playing')
  const prevSyncForMerge =
    prev.roundSync &&
    next.roundSync &&
    prev.roundSync.roundIndex === next.roundSync.roundIndex
      ? prev.roundSync
      : isAdvancingToNewRound
        ? null
        : prev.roundSync

  const mergedSync = next.roundSync
    ? mergeGeoRoundSync(prevSyncForMerge, next.roundSync, syncOpts)
    : samePhaseAndRound && prev.roundSync && !prev.roundSync.released
      ? mergeGeoRoundSync(null, prev.roundSync, syncOpts)
      : next.roundSync

  const mergedNextReady = next.nextRoundReady
    ? mergeGeoNextRoundReady(
        prev.nextRoundReady && prev.nextRoundReady.roundIndex === next.nextRoundReady.roundIndex
          ? prev.nextRoundReady
          : null,
        next.nextRoundReady,
        syncOpts
      )
    : next.nextRoundReady

  const mergedRev =
    typeof prev.stateRev === 'number' || typeof next.stateRev === 'number'
      ? Math.max(Number(prev.stateRev || 0), Number(next.stateRev || 0))
      : undefined

  return {
    ...next,
    roundSync: mergedSync,
    nextRoundReady: mergedNextReady,
    ...(mergedRev !== undefined ? { stateRev: mergedRev } : {}),
  }
}

interface ClockSample {
  offsetMs: number
  rttMs: number
  recordedAtMs: number
}

const CLOCK_SAMPLE_TTL_MS = 60_000
const CLOCK_SAMPLE_MAX = 8

export class ServerClockEstimator {
  private samples: ClockSample[] = []

  recordSample(serverNowMs: number, reqStartLocalMs: number, reqEndLocalMs: number): void {
    if (
      !Number.isFinite(serverNowMs) ||
      !Number.isFinite(reqStartLocalMs) ||
      !Number.isFinite(reqEndLocalMs)
    ) {
      return
    }
    const rttMs = Math.max(0, reqEndLocalMs - reqStartLocalMs)
    const midpoint = reqStartLocalMs + rttMs / 2
    const offsetMs = serverNowMs - midpoint
    this.samples.push({ offsetMs, rttMs, recordedAtMs: reqEndLocalMs })
    this.prune(reqEndLocalMs)
  }

  private prune(nowMs: number): void {
    const cutoff = nowMs - CLOCK_SAMPLE_TTL_MS
    this.samples = this.samples
      .filter(s => s.recordedAtMs >= cutoff)
      .slice(-CLOCK_SAMPLE_MAX)
  }

  getOffsetMs(nowMs = Date.now()): number {
    this.prune(nowMs)
    if (this.samples.length === 0) return 0
    const sorted = [...this.samples].sort((a, b) => a.rttMs - b.rttMs)
    if (sorted.length === 1) return Math.round(sorted[0].offsetMs)
    // Weighted average of the 2 lowest-RTT samples to minimize jitter/spike bias
    const a = sorted[0]
    const b = sorted[1]
    const wa = 1 / Math.max(10, a.rttMs)
    const wb = 1 / Math.max(10, b.rttMs)
    return Math.round((a.offsetMs * wa + b.offsetMs * wb) / (wa + wb))
  }

  nowServerMs(nowLocalMs = Date.now()): number {
    return nowLocalMs + this.getOffsetMs(nowLocalMs)
  }

  computeLocalTargetMs(
    serverIsoOrMs: string | number | null | undefined,
    fallbackServerNowMs?: number | null,
    nowLocalMs = Date.now()
  ): number | null {
    if (serverIsoOrMs === null || serverIsoOrMs === undefined) return null
    const targetServerMs =
      typeof serverIsoOrMs === 'number'
        ? serverIsoOrMs
        : new Date(serverIsoOrMs).getTime()
    if (!Number.isFinite(targetServerMs)) return null

    this.prune(nowLocalMs)
    if (this.samples.length > 0) {
      return Math.round(targetServerMs - this.getOffsetMs(nowLocalMs))
    }
    if (typeof fallbackServerNowMs === 'number' && Number.isFinite(fallbackServerNowMs)) {
      return Math.round(nowLocalMs + (targetServerMs - fallbackServerNowMs))
    }
    return Math.round(targetServerMs)
  }

  getSampleCount(nowMs = Date.now()): number {
    this.prune(nowMs)
    return this.samples.length
  }
}

import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import {
  fetchMapillaryStreetGraph,
  fetchPanoramaxStreetGraph,
  parsePanoramaxItemIds,
  type StreetGraphAnchor,
} from '@/lib/impacto-play/geoguess/infiniteEngine'
import { warmGeoMediaTiles } from '@/lib/impacto-play/geoguess/mediaProxyCache'
import {
  cacheStreetGraphMedia,
  createGeoMediaToken,
  loadGeoRoom,
  recordGeoApiUsage,
  resolveGeoRoomLockKey,
  saveGeoRoom,
  withRoomLock,
} from '@/lib/impacto-play/geoguess/storageServer'
import type {
  GeoStreetGraphClient,
  GeoStreetGraphNodeClient,
  GeoStreetGraphStore,
} from '@/lib/impacto-play/geoguess/types'

export const dynamic = 'force-dynamic'

const inflightGraphFetches = new Map<string, Promise<GeoStreetGraphStore | null>>()

function warmTopGraphNeighbors(graph: GeoStreetGraphStore, anchorNodeId?: string | null): void {
  const anchorNode = (anchorNodeId && graph.nodes?.[anchorNodeId]) || graph.nodes?.[graph.rootNodeId]
  if (!anchorNode?.neighbors?.length) return
  for (const edge of anchorNode.neighbors.slice(0, 2)) {
    const neighbor = graph.nodes?.[edge.to]
    if (!neighbor?.imageUrl) continue
    const relYaw = (((edge.bearingDeg - (neighbor.headingDeg || 0)) % 360) + 540) % 360 - 180
    warmGeoMediaTiles(neighbor, 4, { yawDeg: relYaw })
  }
}

function sanitizeGraphForClient(
  roomId: string,
  destId: string,
  graph: GeoStreetGraphStore
): GeoStreetGraphClient {
  const nodes: Record<string, GeoStreetGraphNodeClient> = {}
  for (const [id, n] of Object.entries(graph.nodes || {})) {
    nodes[id] = {
      id: n.id,
      mediaToken: createGeoMediaToken(destId, 'primary', roomId, 0, n.id),
      hasHd: Boolean((n.imageHdUrl && n.imageHdUrl !== n.imageUrl) || (n.tileTemplate && n.tileCols && n.tileRows)),
      tileGrid:
        n.tileTemplate && n.tileCols && n.tileRows
          ? { cols: n.tileCols, rows: n.tileRows }
          : null,
      headingDeg: Number.isFinite(n.headingDeg) ? n.headingDeg : 0,
      neighbors: Array.isArray(n.neighbors) ? n.neighbors : [],
      canExpand: Boolean(n.canExpand),
    }
  }
  return {
    rootNodeId: graph.rootNodeId,
    nodes,
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const roomId = String(searchParams.get('roomId') || '').trim()
  const requestedRoundRaw = searchParams.get('round')
  const expandFrom = String(searchParams.get('expandFrom') || '').trim()

  const { actor, errorResponse } = await resolvePlayActor(request, searchParams.get('alunoId'))
  if (errorResponse || !actor) return errorResponse!

  if (!roomId) {
    return NextResponse.json({ error: 'roomId obrigatório.' }, { status: 400 })
  }

  try {
    const sb = getAdminClient()
    const resolvedRoomId = await resolveGeoRoomLockKey(sb, roomId)
    if (!resolvedRoomId) {
      return NextResponse.json({ graph: null })
    }
    let room = await loadGeoRoom(sb, resolvedRoomId, { allowHotCacheMs: 5_000 })
    const parsedRequestedRound =
      requestedRoundRaw !== null && requestedRoundRaw !== '' ? Number(requestedRoundRaw) : null
    if (
      !room ||
      room.status !== 'playing' ||
      (room.mode !== 'corrida_global' &&
        parsedRequestedRound !== null &&
        Number.isInteger(parsedRequestedRound) &&
        room.current_round !== parsedRequestedRound)
    ) {
      room = await loadGeoRoom(sb, resolvedRoomId, { allowHotCacheMs: 0 })
    }
    if (!room || room.status !== 'playing') {
      return NextResponse.json({ graph: null })
    }
    if (
      room.mode !== 'corrida_global' &&
      parsedRequestedRound !== null &&
      Number.isInteger(parsedRequestedRound) &&
      room.current_round !== parsedRequestedRound
    ) {
      return NextResponse.json({ graph: null, staleRound: true }, { status: 409 })
    }

    const mePart = (room.room_config?.participants || []).find(p => p.playerId === actor.playerId)
    const viewerCanSpectateAnyRound = Boolean(
      actor.isStaff ||
        actor.isGuardianReadOnly ||
        actor.isMirrorSession ||
        Boolean(mePart?.hasLeft) ||
        (mePart?.eliminatedRound !== null && mePart?.eliminatedRound !== undefined) ||
        Boolean(mePart?.raceFinishedAt)
    )
    if (!actor.isStaff && !actor.isGuardianReadOnly && !actor.isMirrorSession) {
      if (!mePart) {
        return NextResponse.json({ error: 'Acesso negado a esta sala.' }, { status: 403 })
      }
      if (mePart.hasLeft && !viewerCanSpectateAnyRound) {
        return NextResponse.json({ error: 'Acesso negado a esta sala.' }, { status: 403 })
      }
    }

    if (!room.room_config?.useInfiniteEngine || room.room_config?.allowStreetWalk === false) {
      return NextResponse.json({ graph: null, disabled: true })
    }

    const isGlobalRace = room.mode === 'corrida_global'
    let roundIndex = room.current_round
    if (isGlobalRace) {
      const maxAllowedRound = viewerCanSpectateAnyRound
        ? Math.max(0, room.rounds_payload.length - 1)
        : Math.max(0, mePart?.currentRoundIndex ?? 0)
      if (requestedRoundRaw !== null && requestedRoundRaw !== '') {
        const parsed = Number(requestedRoundRaw)
        if (!Number.isInteger(parsed) || parsed < 0 || parsed > maxAllowedRound) {
          return NextResponse.json({ error: 'Rodada inválida.' }, { status: 403 })
        }
        roundIndex = parsed
      } else {
        roundIndex = maxAllowedRound
      }
    }

    const rMeta = room.rounds_payload[roundIndex]
    if (!rMeta) {
      return NextResponse.json({ graph: null })
    }

    const destId = rMeta.destinationId
    const dyn = room.room_config?.dynamicDestinations?.[destId]
    if (!dyn || !dyn.isPanorama360) {
      return NextResponse.json({ graph: null })
    }

    const existingGraph = room.room_config?.streetGraphs?.[destId] || null
    const existingNodeCount = Object.keys(existingGraph?.nodes || {}).length
    const alreadySatisfied = Boolean(
      existingGraph &&
        (!expandFrom
          ? existingNodeCount > 1
          : !existingGraph.nodes?.[expandFrom] ||
            (existingGraph.expandedNodes || []).includes(expandFrom) ||
            existingNodeCount >= 160)
    )

    const canonicalRoomId = room.id
    if (alreadySatisfied && existingGraph) {
      cacheStreetGraphMedia(canonicalRoomId, destId, existingGraph)
      warmTopGraphNeighbors(existingGraph, expandFrom || existingGraph.rootNodeId)
      return NextResponse.json({
        graph: sanitizeGraphForClient(canonicalRoomId, destId, existingGraph),
      })
    }

    const dedupeKey = `${canonicalRoomId}:${destId}:${expandFrom || 'init'}`
    let task = inflightGraphFetches.get(dedupeKey)
    if (!task) {
      task = (async (): Promise<GeoStreetGraphStore | null> => {
        const parsedItem = parsePanoramaxItemIds(dyn.panoramaxItemUrl)
        let anchor: StreetGraphAnchor

        if (expandFrom && existingGraph?.nodes?.[expandFrom]) {
          const n = existingGraph.nodes[expandFrom]
          anchor = {
            nodeId: n.id,
            lat: n.lat,
            lng: n.lng,
            imageUrl: n.imageUrl,
            imageHdUrl: n.imageHdUrl || null,
            tileTemplate: n.tileTemplate || null,
            tileCols: n.tileCols ?? null,
            tileRows: n.tileRows ?? null,
            headingDeg: n.headingDeg || 0,
            stacId: n.stacId,
            collectionId: n.collectionId,
            prevUrl: n.prevUrl || null,
            nextUrl: n.nextUrl || null,
          }
        } else {
          anchor = {
            nodeId: 'n0',
            lat: dyn.lat,
            lng: dyn.lng,
            imageUrl: dyn.imageUrl,
            imageHdUrl: dyn.imageHdUrl || null,
            tileTemplate: dyn.tileTemplate || null,
            tileCols: dyn.tileCols ?? null,
            tileRows: dyn.tileRows ?? null,
            headingDeg: dyn.headingDeg ?? 0,
            stacId: parsedItem?.itemId,
            collectionId: parsedItem?.collectionId,
            prevUrl: dyn.streetPrevUrl || null,
            nextUrl: dyn.streetNextUrl || null,
          }
        }

        const provider: 'panoramax' | 'mapillary' =
          dyn.sourceProvider === 'mapillary' ? 'mapillary' : 'panoramax'

        const initialAddedNodes = expandFrom ? 36 : 48
        const built =
          provider === 'mapillary'
            ? await fetchMapillaryStreetGraph({
                anchor,
                existingGraph,
                maxTotalNodes: 160,
                maxAddedNodes: initialAddedNodes,
              })
            : await fetchPanoramaxStreetGraph({
                anchor,
                existingGraph,
                maxTotalNodes: 160,
                maxAddedNodes: initialAddedNodes,
              })

        void recordGeoApiUsage(provider === 'mapillary' ? 'mapillary_calls' : 'panoramax_calls', 1)
        cacheStreetGraphMedia(canonicalRoomId, destId, built)

        // Re-read the latest room inside the room lock before saving so concurrent guesses/powers/expansions are never overwritten
        const builtNodeCount = Object.keys(built.nodes || {}).length
        let finalGraph: GeoStreetGraphStore = built
        await withRoomLock(canonicalRoomId, async () => {
          const fresh = await loadGeoRoom(sb, canonicalRoomId)
          if (!fresh) return
          fresh.room_config.streetGraphs = fresh.room_config.streetGraphs || {}
          const currentStored = fresh.room_config.streetGraphs[destId]
          if (!currentStored) {
            if (builtNodeCount <= 1) return
            fresh.room_config.streetGraphs[destId] = built
            await saveGeoRoom(sb, fresh)
            return
          }
          const mergedNodes = { ...currentStored.nodes }
          for (const [id, n] of Object.entries(built.nodes || {})) {
            if (!mergedNodes[id]) {
              if (Object.keys(mergedNodes).length >= 160) continue
              mergedNodes[id] = n
            } else {
              const existingEdges = mergedNodes[id].neighbors || []
              const mergedEdges = [...existingEdges]
              for (const e of n.neighbors || []) {
                if (mergedNodes[e.to] && !mergedEdges.some(ex => ex.to === e.to)) {
                  mergedEdges.push(e)
                }
              }
              mergedNodes[id] = {
                ...mergedNodes[id],
                neighbors: mergedEdges.slice(0, 8),
                canExpand: Boolean(mergedNodes[id].canExpand && n.canExpand),
              }
            }
          }
          const mergedExpanded = Array.from(
            new Set([...(currentStored.expandedNodes || []), ...(built.expandedNodes || [])])
          )
          const mergedGraph: GeoStreetGraphStore = {
            ...currentStored,
            nodes: mergedNodes,
            expandedNodes: mergedExpanded,
          }
          fresh.room_config.streetGraphs[destId] = mergedGraph
          finalGraph = mergedGraph
          cacheStreetGraphMedia(canonicalRoomId, destId, mergedGraph)
          await saveGeoRoom(sb, fresh)
        })

        return finalGraph
      })().finally(() => {
        inflightGraphFetches.delete(dedupeKey)
      })
      inflightGraphFetches.set(dedupeKey, task)
    }

    const resultGraph = await task
    if (!resultGraph) {
      return NextResponse.json({ graph: null })
    }

    warmTopGraphNeighbors(resultGraph, expandFrom || resultGraph.rootNodeId)
    return NextResponse.json({
      graph: sanitizeGraphForClient(canonicalRoomId, destId, resultGraph),
    })
  } catch (err: any) {
    console.error('[geoguess/street-graph GET]', err)
    return NextResponse.json({ error: 'Erro ao montar grafo de rua 360°.' }, { status: 500 })
  }
}

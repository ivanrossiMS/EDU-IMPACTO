import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { loadMatchPowerConfigsBatch } from '@/lib/impacto-play/powerConfig'
import { loadPlayerPassivesBatch } from '@/lib/impacto-play/passivePowersServer'
import {
  buildRoomHistoryListItem,
  type RoomParticipantProfileMeta,
} from '@/lib/impacto-play/roomHistory'
import {
  buildGeoGuessMatchHistoryItem,
  buildGeoGuessPendingHistoryItem,
  buildSnakeMatchHistoryItem,
  buildUnifiedDuelHistoryItem,
  buildUnifiedRoomHistoryItem,
  computeGeoGuessDetailedStats,
  computeSnakeDetailedStats,
  computeUnifiedHistoryStats,
  isSyntheticLiveRoomDuelRow,
  type UnifiedHistoryListItem,
} from '@/lib/impacto-play/unifiedHistory'
import {
  getPlayerSnakeStats,
  loadSnakeRecentMatchesSafe,
} from '@/lib/impacto-play/snake/snakeStatsServer'
import {
  getPlayerGeoStats,
  loadGeoRecentMatchesSafe,
  reconcileAndLoadPlayerGeoRooms,
} from '@/lib/impacto-play/geoguess/storageServer'
import { normalizeTextKey } from '@/lib/impacto-play/simuladosImporter'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  try {
    const rawGameFilter = (searchParams.get('game') || 'all').trim()
    const gameFilter = rawGameFilter === 'geo' ? 'geoguess' : rawGameFilter
    const modeFilter = (searchParams.get('mode') || 'all').trim()
    const themeFilter = (searchParams.get('theme') || 'all').trim()
    const outcomeFilter = (searchParams.get('outcome') || 'all').trim()
    const scopeParam = (searchParams.get('scope') || '').trim()
    const searchParam = normalizeTextKey(searchParams.get('search') || '')
    const limit = Math.min(300, Math.max(1, Number(searchParams.get('limit') || 200)))

    const effectiveScope =
      actor.isStaff && scopeParam !== 'mine' ? 'all' : 'mine'

    const sb = getAdminClient()

    const playerGeoRoomsState =
      effectiveScope === 'mine'
        ? await reconcileAndLoadPlayerGeoRooms(sb, actor.playerId)
        : { pendingMatches: [], recentSettledMatches: [] }

    const [{ data: myDuels }, { data: myPlayerEntries }, snakeMatches, snakeSnapshot, geoMatches, geoSnapshot] = await Promise.all([
      effectiveScope === 'mine'
        ? sb
            .from('play_duels')
            .select('*')
            .or(`challenger_id.eq."${actor.playerId}",challenged_id.eq."${actor.playerId}"`)
            .order('created_at', { ascending: false })
            .limit(180)
        : Promise.resolve({ data: [] as any[] }),
      effectiveScope === 'mine'
        ? sb
            .from('play_live_players')
            .select('room_id')
            .eq('player_id', actor.playerId)
            .order('joined_at', { ascending: false })
            .limit(250)
        : Promise.resolve({ data: [] as any[] }),
      loadSnakeRecentMatchesSafe(
        sb,
        effectiveScope === 'all' ? null : actor.playerId,
        150
      ),
      actor.isStaff
        ? Promise.resolve(null)
        : getPlayerSnakeStats(sb, actor.playerId),
      loadGeoRecentMatchesSafe(
        sb,
        effectiveScope === 'all' ? null : actor.playerId,
        150
      ),
      actor.isStaff
        ? Promise.resolve(null)
        : getPlayerGeoStats(sb, actor.playerId),
    ])

    const participatedIds = Array.from(
      new Set((myPlayerEntries || []).map((r: any) => String(r.room_id)).filter(Boolean))
    )

    const roomQueries: Array<PromiseLike<{ data: any[] | null }>> = [
      sb
        .from('play_live_rooms')
        .select('*')
        .eq('status', 'finished')
        .eq('host_player_id', actor.playerId)
        .order('created_at', { ascending: false })
        .limit(80),
    ]

    if (participatedIds.length > 0) {
      roomQueries.push(
        sb
          .from('play_live_rooms')
          .select('*')
          .eq('status', 'finished')
          .in('id', participatedIds)
          .order('created_at', { ascending: false })
          .limit(80)
      )
    }

    if (effectiveScope === 'all') {
      roomQueries.push(
        sb
          .from('play_live_rooms')
          .select('*')
          .eq('status', 'finished')
          .order('created_at', { ascending: false })
          .limit(80)
      )
    }

    const queryResults = await Promise.all(roomQueries)
    const roomById = new Map<string, any>()
    for (const res of queryResults) {
      for (const r of res.data || []) {
        if (r?.id) roomById.set(String(r.id), r)
      }
    }

    const roomsList = Array.from(roomById.values())
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
      .slice(0, 150)
    const roomIds = roomsList.map(r => String(r.id))

    const rawDuels = myDuels || []
    const suspectSyntheticIds = rawDuels
      .filter(
        (d: any) =>
          d.mode === 'challenge' &&
          d.status === 'completed' &&
          (!Array.isArray(d.challenger_answer_data) || d.challenger_answer_data.length === 0) &&
          (!Array.isArray(d.challenged_answer_data) || d.challenged_answer_data.length === 0)
      )
      .map((d: any) => String(d.id))

    const suspectQuestionCount = new Map<string, number>()
    if (suspectSyntheticIds.length > 0) {
      const { data: qLinks } = await sb
        .from('play_duel_questions')
        .select('duel_id')
        .in('duel_id', suspectSyntheticIds)
      for (const row of qLinks || []) {
        const did = String(row.duel_id)
        suspectQuestionCount.set(did, (suspectQuestionCount.get(did) || 0) + 1)
      }
    }

    const cleanDuels = rawDuels.filter(
      (d: any) => !isSyntheticLiveRoomDuelRow(d, suspectQuestionCount.get(String(d.id)) || 0)
    )

    const playersByRoom = new Map<string, any[]>()
    if (roomIds.length > 0) {
      const { data: allPlayers } = await sb
        .from('play_live_players')
        .select(
          'id, room_id, player_id, player_name, class_name, level, avatar_compose, team, score, detailed_score, streak, has_forfeit, answer_data, joined_at'
        )
        .in('room_id', roomIds)

      for (const p of allPlayers || []) {
        const rid = String(p.room_id)
        if (!playersByRoom.has(rid)) playersByRoom.set(rid, [])
        playersByRoom.get(rid)!.push(p)
      }
    }

    const duelProfileIds = Array.from(
      new Set(
        cleanDuels
          .flatMap((d: any) => [d.challenger_id, d.challenged_id])
          .filter(Boolean)
          .map(String)
      )
    )

    const roomPlayerIdsMissingPassives = Array.from(playersByRoom.entries())
      .filter(([rid]) => {
        const rm = roomsList.find(r => String(r.id) === rid)
        return rm && rm.mode !== 'classroom'
      })
      .flatMap(([, rPlayers]) =>
        rPlayers
          .filter(p => p.player_id && p.avatar_compose?.passivePowers === undefined)
          .map(p => String(p.player_id))
      )

    const allPassiveProfileIds = Array.from(
      new Set([...duelProfileIds, ...roomPlayerIdsMissingPassives])
    )
    const passivesMap =
      allPassiveProfileIds.length > 0 ? await loadPlayerPassivesBatch(sb, allPassiveProfileIds) : new Map()

    for (const [rid, rPlayers] of playersByRoom.entries()) {
      const rm = roomsList.find(r => String(r.id) === rid)
      const isClassroom = rm?.mode === 'classroom'
      for (const p of rPlayers) {
        if (p.avatar_compose && typeof p.avatar_compose === 'object') {
          if (isClassroom) {
            p.avatar_compose = { ...p.avatar_compose, passivePowers: [] }
          } else if (p.avatar_compose.passivePowers === undefined) {
            p.avatar_compose = {
              ...p.avatar_compose,
              passivePowers: passivesMap.get(String(p.player_id)) || [],
            }
          }
        }
      }
    }

    const profileMap = new Map<string, RoomParticipantProfileMeta>()
    if (duelProfileIds.length > 0) {
      const { data: profs } = await sb
        .from('play_profiles')
        .select(
          'player_id, turma, serie, level, duel_wins, selected_avatar_url, selected_background_url, selected_border_url, equipped_sticker_urls'
        )
        .in('player_id', duelProfileIds)

      for (const pr of profs || []) {
        profileMap.set(String(pr.player_id), {
          turma: String(pr.turma || ''),
          serie: String(pr.serie || ''),
          level: Number(pr.level || 1),
          duelWins: Number(pr.duel_wins || 0),
          avatarCompose: {
            avatarUrl: pr.selected_avatar_url || '/play/avatars/default-impacto.png',
            backgroundUrl: pr.selected_background_url || undefined,
            borderUrl: pr.selected_border_url || undefined,
            stickerUrls: Array.isArray(pr.equipped_sticker_urls) ? pr.equipped_sticker_urls : [],
            passivePowers: passivesMap.get(String(pr.player_id)) || [],
          },
        })
      }
    }

    const [roomPowerConfigs, duelPowerConfigs] = await Promise.all([
      loadMatchPowerConfigsBatch(sb, roomsList),
      loadMatchPowerConfigsBatch(sb, cleanDuels, 'challenge'),
    ])

    const duelItems: UnifiedHistoryListItem[] = cleanDuels.map((d: any) => {
      const pCfg = duelPowerConfigs.get(String(d.id)) || { powersEnabled: true, allowedPowers: [] }
      return {
        ...buildUnifiedDuelHistoryItem({
          duel: d,
          actorPlayerId: actor.playerId,
          powerConfig: pCfg,
          profileMap,
        }),
        gameId: 'quiz' as const,
      }
    })

    const roomItems: UnifiedHistoryListItem[] = roomsList.map(room => {
      const rid = String(room.id)
      const roomPlayers = playersByRoom.get(rid) || []
      const pCfg = roomPowerConfigs.get(rid) || { powersEnabled: true, allowedPowers: [] }
      const listItem = buildRoomHistoryListItem({
        room,
        players: roomPlayers,
        actorPlayerId: actor.playerId,
        powerConfig: pCfg,
      })
      return {
        ...buildUnifiedRoomHistoryItem(listItem, actor.playerId, roomPlayers),
        gameId: 'quiz' as const,
      }
    })

    const snakeItems: UnifiedHistoryListItem[] = (snakeMatches || []).map((sm: any) =>
      buildSnakeMatchHistoryItem(sm, profileMap.get(String(sm.player_id))?.avatarCompose || null)
    )

    const geoItemsCompleted: UnifiedHistoryListItem[] = (geoMatches || []).map((gm: any) =>
      buildGeoGuessMatchHistoryItem(gm, profileMap.get(String(gm.player_id))?.avatarCompose || null)
    )
    const completedGeoRoomIds = new Set(
      geoItemsCompleted.map(i => i.geoguessMeta?.roomId).filter(Boolean) as string[]
    )
    const geoPendingItems: UnifiedHistoryListItem[] = (playerGeoRoomsState.pendingMatches || [])
      .filter(pm => !completedGeoRoomIds.has(pm.id))
      .map(pm =>
        buildGeoGuessPendingHistoryItem(
          pm,
          {
            playerId: actor.playerId,
            displayName: actor.displayName,
            turma: actor.turma,
          },
          profileMap.get(actor.playerId)?.avatarCompose || null
        )
      )
    const geoItems: UnifiedHistoryListItem[] = [...geoPendingItems, ...geoItemsCompleted]

    const allItems = [...duelItems, ...roomItems, ...snakeItems, ...geoItems].sort(
      (a, b) =>
        new Date(b.completedAt || b.createdAt).getTime() -
        new Date(a.completedAt || a.createdAt).getTime()
    )

    const stats = computeUnifiedHistoryStats(allItems)
    const snakeDetailedStats = computeSnakeDetailedStats(snakeItems, snakeSnapshot)
    const geoguessDetailedStats = computeGeoGuessDetailedStats(geoItems, geoSnapshot)
    const snakeStatsSummary = {
      matchesCount: snakeDetailedStats.matchesPlayed,
      winsCount: snakeDetailedStats.wins,
      eliminationsTotal: snakeDetailedStats.eliminationsTotal,
      bestMass: snakeDetailedStats.bestMass,
      totalPowersUsed: snakeDetailedStats.powersUsedTotal,
    }

    let filtered = allItems
    if (gameFilter === 'quiz') {
      filtered = filtered.filter(i => i.gameId !== 'snake' && i.gameId !== 'geoguess')
    } else if (gameFilter === 'snake') {
      filtered = filtered.filter(i => i.gameId === 'snake')
    } else if (gameFilter === 'geoguess') {
      filtered = filtered.filter(i => i.gameId === 'geoguess')
    }
    if (modeFilter && modeFilter !== 'all') {
      filtered = filtered.filter(i =>
        i.gameId === 'snake'
          ? i.snakeMeta?.snakeMode === modeFilter
          : i.gameId === 'geoguess'
            ? i.geoguessMeta?.geoMode === modeFilter
            : i.mode === modeFilter
      )
    }
    if (themeFilter && themeFilter !== 'all') {
      filtered = filtered.filter(i => i.theme === themeFilter)
    }
    if (outcomeFilter && outcomeFilter !== 'all') {
      if (outcomeFilter === 'wins') {
        filtered = filtered.filter(i => i.outcome === 'victory')
      } else if (outcomeFilter === 'in_progress') {
        filtered = filtered.filter(i => i.outcome === 'in_progress')
      } else if (outcomeFilter === 'completed') {
        filtered = filtered.filter(i => i.outcome !== 'in_progress' && i.outcome !== 'declined')
      } else if (outcomeFilter === 'defeat') {
        filtered = filtered.filter(i => i.outcome === 'defeat' || i.outcome === 'forfeit')
      }
    }
    if (searchParam) {
      filtered = filtered.filter(item => {
        const roomPlayers = item.sourceType === 'room' ? playersByRoom.get(item.id) || [] : []
        const namesHay = roomPlayers.map(p => `${p.player_name || ''} ${p.class_name || ''}`).join(' ')
        const hay = normalizeTextKey(
          `${item.title} ${item.theme} ${item.turmaNome} ${item.hostName} ${item.opponentName || ''} ${item.code || ''} ${item.snakeMeta?.snakeModeLabel || ''} ${item.geoguessMeta?.geoModeLabel || ''} ${namesHay}`
        )
        return hay.includes(searchParam)
      })
    }

    return NextResponse.json({
      items: filtered.slice(0, limit),
      totalUnfiltered: allItems.length,
      stats,
      snakeStatsSummary,
      snakeDetailedStats,
      geoguessDetailedStats,
      actor: {
        playerId: actor.playerId,
        actorRole: actor.actorRole,
        isStaff: actor.isStaff,
        isGuardianReadOnly: actor.isGuardianReadOnly,
        displayName: actor.displayName,
        linkedStudents: actor.linkedStudents || [],
      },
    })
  } catch (err: any) {
    console.error('[impacto-play/history GET]', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao carregar histórico unificado.' },
      { status: 500 }
    )
  }
}

import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { loadMatchPowerConfigsBatch } from '@/lib/impacto-play/powerConfig'
import { loadPlayerPassivesBatch } from '@/lib/impacto-play/passivePowersServer'
import { buildRoomHistoryListItem } from '@/lib/impacto-play/roomHistory'
import { normalizeTextKey } from '@/lib/impacto-play/simuladosImporter'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  try {
    const modeFilter = (searchParams.get('mode') || 'all').trim()
    const themeFilter = (searchParams.get('theme') || 'all').trim()
    const scopeParam = (searchParams.get('scope') || '').trim()
    const searchParam = normalizeTextKey(searchParams.get('search') || '')
    const limit = Math.min(80, Math.max(1, Number(searchParams.get('limit') || 50)))

    const effectiveScope =
      actor.isStaff && scopeParam !== 'mine' ? 'all' : 'mine'

    const sb = getAdminClient()

    const { data: myPlayerEntries } = actor.isStaff
      ? { data: [] as any[] }
      : await sb
          .from('play_live_players')
          .select('room_id')
          .eq('player_id', actor.playerId)
          .order('joined_at', { ascending: false })
          .limit(200)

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

    let roomsList = Array.from(roomById.values()).sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    )

    if (modeFilter && modeFilter !== 'all') {
      roomsList = roomsList.filter(r => r.mode === modeFilter)
    }
    if (themeFilter && themeFilter !== 'all') {
      roomsList = roomsList.filter(r => r.theme === themeFilter)
    }

    roomsList = roomsList.slice(0, 80)
    const roomIds = roomsList.map(r => String(r.id))

    const playersByRoom = new Map<string, any[]>()
    if (roomIds.length > 0) {
      const { data: allPlayers } = await sb
        .from('play_live_players')
        .select(
          'id, room_id, player_id, player_name, class_name, level, avatar_compose, team, score, detailed_score, streak, has_forfeit, answer_data, joined_at'
        )
        .in('room_id', roomIds)

      const missingIds: string[] = []
      const roomModeById = new Map<string, string>(roomsList.map(r => [String(r.id), String(r.mode || '1v1')]))

      for (const p of allPlayers || []) {
        const rid = String(p.room_id)
        if (!playersByRoom.has(rid)) playersByRoom.set(rid, [])
        playersByRoom.get(rid)!.push(p)
        if (
          roomModeById.get(rid) !== 'classroom' &&
          p.player_id &&
          p.avatar_compose?.passivePowers === undefined
        ) {
          missingIds.push(String(p.player_id))
        }
      }

      const passivesMap = missingIds.length > 0 ? await loadPlayerPassivesBatch(sb, missingIds) : new Map()
      for (const [rid, rPlayers] of playersByRoom.entries()) {
        const isClassroom = roomModeById.get(rid) === 'classroom'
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
    }

    const powerConfigs = await loadMatchPowerConfigsBatch(sb, roomsList)

    let items = roomsList.map(room => {
      const rid = String(room.id)
      const pCfg = powerConfigs.get(rid) || { powersEnabled: true, allowedPowers: [] }
      return buildRoomHistoryListItem({
        room,
        players: playersByRoom.get(rid) || [],
        actorPlayerId: actor.playerId,
        powerConfig: pCfg,
      })
    })

    if (searchParam) {
      items = items.filter(item => {
        const roomPlayers = playersByRoom.get(item.id) || []
        const namesHay = roomPlayers.map(p => `${p.player_name || ''} ${p.class_name || ''}`).join(' ')
        const hay = normalizeTextKey(
          `${item.title} ${item.theme} ${item.turmaNome} ${item.serieNome} ${item.hostName} ${item.code || ''} ${namesHay}`
        )
        return hay.includes(searchParam)
      })
    }

    const summary = {
      totalRooms: items.length,
      classroomCount: items.filter(i => i.mode === 'classroom').length,
      duelRoomsCount: items.filter(i => i.mode !== 'classroom').length,
      winsCount: items.filter(i => Boolean(i.myResult?.isWinner)).length,
      participatedCount: items.filter(i => Boolean(i.myResult)).length,
    }

    return NextResponse.json({
      rooms: items.slice(0, limit),
      summary,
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
    console.error('[impacto-play/rooms/history GET]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar histórico das salas.' }, { status: 500 })
  }
}

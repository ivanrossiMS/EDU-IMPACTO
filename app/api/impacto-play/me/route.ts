import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayCatalogSeeded, syncAndEvaluateAchievements } from '@/lib/impacto-play/achievementsEngine'
import { sanitizeRoomForClient } from '@/lib/impacto-play/roomBalancing'
import { ensurePlayProfile, getPeriodKey, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import {
  applyRewardMultiplier,
  buildPublicPlayConfigSummary,
  getEffectiveRewardMultipliers,
} from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { getLevelProgress } from '@/lib/impacto-play/rewards'
import { getTierByWins } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  try {
    const sb = getAdminClient()
    const cfg = await getImpactoPlayConfig()
    const isAdmin = actor.actorRole === 'admin'
    const playConfigSummary = buildPublicPlayConfigSummary(cfg, isAdmin)

    if ((actor.isGuardianUser || actor.isGuardianReadOnly) && !cfg.rules.guardianAccessEnabled) {
      return NextResponse.json({
        actor,
        guardianDisabledByAdmin: true,
        playConfigSummary,
      })
    }

    if (actor.isStaff) {
      const { data: openRooms } = await sb
        .from('play_live_rooms')
        .select('*')
        .in('status', ['waiting', 'starting', 'question_open', 'playing'])
        .order('created_at', { ascending: false })
        .limit(12)

      return NextResponse.json({
        actor,
        profile: null,
        levelProgress: null,
        tierInfo: null,
        playConfigSummary,
        missions: [],
        achievements: [],
        newlyUnlockedAchievementIds: [],
        recentDuels: [],
        openRooms: (openRooms || [])
          .filter((r: any) => !r.is_private || r.host_player_id === actor.playerId)
          .map((r: any) => sanitizeRoomForClient(r)),
      })
    }

    const baseProfile = await ensurePlayProfile(actor)
    await ensurePlayCatalogSeeded(sb)

    const achMult = getEffectiveRewardMultipliers(cfg, 'achievements')
    const missionMult = getEffectiveRewardMultipliers(cfg, 'missions')

    const [
      achResult,
      { data: missions },
      { data: studentMissions },
      { data: recentDuels },
      { data: openRooms },
    ] = await Promise.all([
      syncAndEvaluateAchievements(sb, actor.playerId, {
        readOnly: actor.isGuardianReadOnly,
        achievementMultipliers: achMult,
      }),
      sb.from('play_missions').select('*').eq('is_active', true),
      sb.from('play_student_missions').select('*').eq('player_id', actor.playerId),
      sb
        .from('play_duels')
        .select('*')
        .or(`challenger_id.eq."${actor.playerId}",challenged_id.eq."${actor.playerId}"`)
        .order('created_at', { ascending: false })
        .limit(10),
      sb
        .from('play_live_rooms')
        .select('*')
        .in('status', ['waiting', 'starting', 'question_open', 'playing'])
        .order('created_at', { ascending: false })
        .limit(12),
    ])

    const profile = achResult.updatedProfile || baseProfile

    const activeMissions = (missions || []).map((m: any) => {
      const pKey = getPeriodKey(m.type)
      const prog = (studentMissions || []).find(
        (sm: any) => sm.mission_id === m.id && sm.period_key === pKey
      )
      return {
        ...m,
        base_reward_xp: Number(m.reward_xp || 0),
        base_reward_coins: Number(m.reward_coins || 0),
        reward_xp: applyRewardMultiplier(Number(m.reward_xp || 0), missionMult.xpMultiplier),
        reward_coins: applyRewardMultiplier(Number(m.reward_coins || 0), missionMult.coinsMultiplier),
        current_count: prog?.current_count || 0,
        completed_at: prog?.completed_at || null,
        claimed_at: prog?.claimed_at || null,
        period_key: pKey,
      }
    })

    const levelProgress = getLevelProgress(profile.xp || 0)
    const tierInfo = getTierByWins(profile.duel_wins || 0)

    return NextResponse.json({
      actor,
      profile,
      levelProgress,
      tierInfo,
      playConfigSummary,
      missions: activeMissions,
      achievements: achResult.achievements,
      newlyUnlockedAchievementIds: achResult.newlyUnlockedIds,
      recentDuels: recentDuels || [],
      openRooms: (openRooms || [])
        .filter((r: any) => !r.is_private || r.host_player_id === actor.playerId)
        .map((r: any) => sanitizeRoomForClient(r)),
    })
  } catch (err: any) {
    console.error('[impacto-play/me]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar perfil gamer.' }, { status: 500 })
  }
}

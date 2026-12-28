import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayCatalogSeeded, syncAndEvaluateAchievements } from '@/lib/impacto-play/achievementsEngine'
import {
  ensurePlayProfile,
  getPeriodKey,
  GUARDIAN_CONTEXT_COOKIE,
  GUARDIAN_PLAY_COOKIE,
  LEGACY_GUARDIAN_PLAY_COOKIE,
  MIRROR_ALUNO_COOKIE,
  MIRROR_MODE_COOKIE,
  MIRROR_RESP_COOKIE,
  resolvePlayActor,
} from '@/lib/impacto-play/serverAuth'
import {
  applyRewardMultiplier,
  buildPublicPlayConfigSummary,
  capEquippedStickers,
  getEffectiveRewardMultipliers,
} from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { getLevelProgress } from '@/lib/impacto-play/rewards'
import { getPlaySidebarBadgeCounts, getVisibleLiveRoomsForActor } from '@/lib/impacto-play/sidebarBadges'
import { loadPlayerPassivesBatch } from '@/lib/impacto-play/passivePowersServer'
import { getTierByWins } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const forceStaffEntry = searchParams.get('origem') === 'modulo'
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  try {
    const sb = getAdminClient()
    const cfg = await getImpactoPlayConfig()
    const isAdmin = actor.actorRole === 'admin'
    const playConfigSummary = buildPublicPlayConfigSummary(cfg, isAdmin)

    if ((actor.isGuardianUser || actor.isGuardianReadOnly) && !cfg.rules.guardianAccessEnabled) {
      const res = NextResponse.json(
        {
          actor,
          guardianDisabledByAdmin: true,
          playConfigSummary,
        },
        { headers: NO_CACHE_HEADERS }
      )
      if (actor.alunoId) {
        res.cookies.set(GUARDIAN_CONTEXT_COOKIE, String(actor.alunoId), {
          httpOnly: false,
          sameSite: 'lax',
          path: '/',
          maxAge: 60 * 60 * 12,
        })
      }
      return res
    }

    if (actor.isStaff) {
      const [enrichedOpenRooms, { count: activeQuestionsCount }] = await Promise.all([
        getVisibleLiveRoomsForActor(sb, actor, { includePowerConfig: true, limit: 24 }),
        sb
          .from('play_question_bank')
          .select('id', { count: 'exact', head: true })
          .eq('is_active', true),
      ])

      const sidebarCounts = await getPlaySidebarBadgeCounts(sb, actor, {
        cfg,
        visibleRooms: enrichedOpenRooms,
      })

      const res = NextResponse.json(
        {
          actor,
          profile: null,
          levelProgress: null,
          tierInfo: null,
          playConfigSummary,
          staffStats: {
            activeQuestionsCount: Number(activeQuestionsCount || 0),
          },
          missions: [],
          achievements: [],
          newlyUnlockedAchievementIds: [],
          recentDuels: [],
          openRooms: enrichedOpenRooms,
          sidebarCounts,
        },
        { headers: NO_CACHE_HEADERS }
      )
      if (forceStaffEntry) {
        res.cookies.set(LEGACY_GUARDIAN_PLAY_COOKIE, '', {
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
          maxAge: 0,
          expires: new Date(0),
        })
        for (const cName of [GUARDIAN_PLAY_COOKIE, GUARDIAN_CONTEXT_COOKIE, MIRROR_MODE_COOKIE, MIRROR_ALUNO_COOKIE, MIRROR_RESP_COOKIE]) {
          res.cookies.set(cName, '', {
            httpOnly: false,
            sameSite: 'lax',
            path: '/',
            maxAge: 0,
            expires: new Date(0),
          })
        }
      }
      return res
    }

    const baseProfile = await ensurePlayProfile(actor)
    await ensurePlayCatalogSeeded(sb)

    const achMult = getEffectiveRewardMultipliers(cfg, 'achievements')
    const missionMult = getEffectiveRewardMultipliers(cfg, 'missions')

    const [
      achResult,
      { data: missions },
      { data: recentDuels },
      openRooms,
      passivesMap,
    ] = await Promise.all([
      syncAndEvaluateAchievements(sb, actor.playerId, {
        readOnly: actor.isGuardianReadOnly || Boolean(actor.isMirrorSession),
        achievementMultipliers: achMult,
        prefetchedProfile: baseProfile,
      }),
      sb.from('play_missions').select('*').eq('is_active', true),
      sb
        .from('play_duels')
        .select('*')
        .or(`challenger_id.eq."${actor.playerId}",challenged_id.eq."${actor.playerId}"`)
        .order('created_at', { ascending: false })
        .limit(10),
      getVisibleLiveRoomsForActor(sb, actor, { includePowerConfig: true, limit: 16 }),
      loadPlayerPassivesBatch(sb, [actor.playerId], {
        passivePowersEnabled: cfg.rules.passivePowersEnabled,
        maxActive: cfg.rules.maxActivePassivePowers,
      }),
    ])

    const studentMissions = achResult.studentMissions || []
    const baseOrAchProfile = achResult.updatedProfile || baseProfile
    const profile = {
      ...baseOrAchProfile,
      equipped_sticker_urls: capEquippedStickers(
        baseOrAchProfile.equipped_sticker_urls,
        cfg.rules.maxEquippedStickers
      ),
      equipped_passive_powers: passivesMap.get(actor.playerId) || [],
    }
    const sidebarCounts = await getPlaySidebarBadgeCounts(sb, actor, {
      cfg,
      visibleRooms: openRooms,
      missions: missions || [],
      studentMissions,
    })

    const activeMissions = (missions || []).map((m: any) => {
      const pKey = getPeriodKey(m.type)
      const prog = studentMissions.find(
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

    const res = NextResponse.json(
      {
        actor,
        profile,
        levelProgress,
        tierInfo,
        playConfigSummary,
        missions: activeMissions,
        achievements: achResult.achievements,
        newlyUnlockedAchievementIds: achResult.newlyUnlockedIds,
        recentDuels: recentDuels || [],
        openRooms,
        sidebarCounts,
      },
      { headers: NO_CACHE_HEADERS }
    )

    if (actor.isGuardianUser && actor.alunoId) {
      res.cookies.set(GUARDIAN_CONTEXT_COOKIE, String(actor.alunoId), {
        httpOnly: false,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 12,
      })
    }

    return res
  } catch (err: any) {
    console.error('[impacto-play/me]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar perfil gamer.' }, { status: 500 })
  }
}

import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  getCachedMissionsCatalog,
  getMissionDifficultyTier,
  inferPlayCatalogGameId,
  selectActiveMissionsForPeriod,
  syncAndEvaluateAchievements,
} from '@/lib/impacto-play/achievementsEngine'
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
  getEffectiveMissionTarget,
  getEffectiveRewardMultipliers,
} from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { getMissionProgressState } from '@/lib/impacto-play/missionUtils'
import { getLevelProgress } from '@/lib/impacto-play/rewards'
import { getPlaySidebarBadgeCounts, getVisibleLiveRoomsForActor } from '@/lib/impacto-play/sidebarBadges'
import { loadPlayerPassivesBatch } from '@/lib/impacto-play/passivePowersServer'
import { getPlayerQuizStats } from '@/lib/impacto-play/quizStatsServer'
import {
  getPlayerSnakeStats,
  loadSnakeCosmeticsSafe,
} from '@/lib/impacto-play/snake/snakeStatsServer'
import {
  getPlayerGeoStats,
  listVisibleGeoRooms,
  loadGeoPassport,
} from '@/lib/impacto-play/geoguess/storageServer'
import { isSnakeRoomVisibleToActor, pruneAndEnrichSnakeRooms } from '@/lib/impacto-play/snake/snakeRoomServer'
import { getTierByWins, getTotalCompetitiveWins } from '@/lib/impacto-play/types'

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
      const baseProfile = await ensurePlayProfile(actor)
      const [
        passivesMap,
        snakeCosmeticsRes,
        enrichedOpenRooms,
        { count: activeQuestionsCount },
        openSnakeRoomsRes,
      ] = await Promise.all([
        loadPlayerPassivesBatch(sb, [actor.playerId], {
          passivePowersEnabled: cfg.rules.passivePowersEnabled,
          maxActive: cfg.rules.maxActivePassivePowers,
        }),
        loadSnakeCosmeticsSafe(sb, actor.playerId, baseProfile),
        getVisibleLiveRoomsForActor(sb, actor, { includePowerConfig: true, limit: 24 }),
        sb
          .from('play_question_bank')
          .select('id', { count: 'exact', head: true })
          .eq('is_active', true),
        sb
          .from('play_snake_rooms')
          .select('*')
          .in('status', ['waiting', 'playing'])
          .order('created_at', { ascending: false })
          .limit(20)
          .then((r: any) => r, () => ({ data: [] })),
      ])

      const staffProfile = {
        ...baseProfile,
        xp: 0,
        level: 1,
        streak: 0,
        best_streak: 0,
        duel_wins: 0,
        duels_played: 0,
        equipped_sticker_urls: capEquippedStickers(
          baseProfile.equipped_sticker_urls,
          cfg.rules.maxEquippedStickers
        ),
        equipped_passive_powers: passivesMap.get(actor.playerId) || [],
        selected_snake_skin_id: snakeCosmeticsRes.cosmetics.skinId,
        selected_snake_head_id: snakeCosmeticsRes.cosmetics.headId,
        selected_snake_hat_id: snakeCosmeticsRes.cosmetics.hatId,
        selected_snake_trail_id: snakeCosmeticsRes.cosmetics.trailId,
        snake_unlocked_cosmetics: snakeCosmeticsRes.unlockedCosmetics,
      }

      const [sidebarCounts, openSnakeRooms, openGeoGuessRooms] = await Promise.all([
        getPlaySidebarBadgeCounts(sb, actor, {
          cfg,
          visibleRooms: enrichedOpenRooms,
        }),
        pruneAndEnrichSnakeRooms(sb, openSnakeRoomsRes?.data || []),
        listVisibleGeoRooms(sb, actor),
      ])

      const res = NextResponse.json(
        {
          actor,
          profile: staffProfile,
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
          openSnakeRooms,
          openGeoGuessRooms,
          snakeCosmetics: snakeCosmeticsRes.cosmetics,
          snakeUnlockedCosmetics: snakeCosmeticsRes.unlockedCosmetics,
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

    const achMult = getEffectiveRewardMultipliers(cfg, 'achievements')
    const missionMult = getEffectiveRewardMultipliers(cfg, 'missions')

    const [
      achResult,
      missions,
      { data: recentDuels },
      openRooms,
      passivesMap,
      snakeStats,
      geoguessStats,
      geoguessPassport,
      openGeoGuessRooms,
      quizStats,
      snakeCosmeticsRes,
      openSnakeRoomsRes,
    ] = await Promise.all([
      syncAndEvaluateAchievements(sb, actor.playerId, {
        readOnly: actor.isGuardianReadOnly || Boolean(actor.isMirrorSession),
        achievementMultipliers: achMult,
        prefetchedProfile: baseProfile,
        maxUnlock: 1,
        missionDifficultyAdjustPct: cfg.rules.missionDifficultyAdjustPct,
        geoguessCareerConfig: cfg.rules.geoguessCareer,
      }),
      getCachedMissionsCatalog(sb),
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
      getPlayerSnakeStats(sb, actor.playerId),
      getPlayerGeoStats(sb, actor.playerId),
      loadGeoPassport(sb, actor.playerId),
      listVisibleGeoRooms(sb, actor),
      getPlayerQuizStats(sb, actor.playerId, baseProfile),
      loadSnakeCosmeticsSafe(sb, actor.playerId, baseProfile),
      sb
        .from('play_snake_rooms')
        .select('*')
        .in('status', ['waiting', 'playing'])
        .order('created_at', { ascending: false })
        .limit(24)
        .then((r: any) => r, () => ({ data: [] })),
    ])

    const studentMissions = achResult.studentMissions || []
    const rotatedCatalog = selectActiveMissionsForPeriod(missions || [])
    const rotatedIdSet = new Set(rotatedCatalog.map((m: any) => m.id))
    const visibleMissionsCatalog = (missions || []).filter((m: any) => {
      if (rotatedIdSet.has(m.id)) return true
      const pKey = getPeriodKey(m.type)
      return studentMissions.some((sm: any) => sm.mission_id === m.id && sm.period_key === pKey)
    })

    const baseOrAchProfile = achResult.updatedProfile || baseProfile
    const profile = {
      ...baseOrAchProfile,
      equipped_sticker_urls: capEquippedStickers(
        baseOrAchProfile.equipped_sticker_urls,
        cfg.rules.maxEquippedStickers
      ),
      equipped_passive_powers: passivesMap.get(actor.playerId) || [],
      selected_snake_skin_id: snakeCosmeticsRes.cosmetics.skinId,
      selected_snake_head_id: snakeCosmeticsRes.cosmetics.headId,
      selected_snake_hat_id: snakeCosmeticsRes.cosmetics.hatId,
      selected_snake_trail_id: snakeCosmeticsRes.cosmetics.trailId,
      snake_unlocked_cosmetics: snakeCosmeticsRes.unlockedCosmetics,
    }
    const [sidebarCounts, allSnakeRooms] = await Promise.all([
      getPlaySidebarBadgeCounts(sb, actor, {
        cfg,
        visibleRooms: openRooms,
        missions: visibleMissionsCatalog,
        studentMissions,
      }),
      pruneAndEnrichSnakeRooms(sb, openSnakeRoomsRes?.data || []),
    ])
    const openSnakeRooms = allSnakeRooms.filter(r => isSnakeRoomVisibleToActor(r, actor))

    const activeMissions = visibleMissionsCatalog.map((m: any) => {
      const pKey = getPeriodKey(m.type)
      const prog = studentMissions.find(
        (sm: any) => sm.mission_id === m.id && sm.period_key === pKey
      )
      const baseTarget = Math.max(1, Number(m.target_count || 1))
      const effectiveTarget = getEffectiveMissionTarget(
        baseTarget,
        cfg.rules.missionDifficultyAdjustPct
      )
      const mState = getMissionProgressState({
        current_count: prog?.current_count,
        target_count: effectiveTarget,
        completed_at: prog?.completed_at,
        claimed_at: prog?.claimed_at,
      })
      return {
        ...m,
        game_id: inferPlayCatalogGameId(m),
        difficulty_tier: getMissionDifficultyTier(m),
        base_target_count: baseTarget,
        target_count: effectiveTarget,
        base_reward_xp: Number(m.reward_xp || 0),
        base_reward_coins: Number(m.reward_coins || 0),
        reward_xp: applyRewardMultiplier(Number(m.reward_xp || 0), missionMult.xpMultiplier),
        reward_coins: applyRewardMultiplier(Number(m.reward_coins || 0), missionMult.coinsMultiplier),
        current_count: mState.rawCurrent,
        completed_at: mState.completed ? (prog?.completed_at || null) : null,
        claimed_at: prog?.claimed_at || null,
        period_key: pKey,
      }
    })

    const levelProgress = getLevelProgress(profile.xp || 0)
    const resolvedQuizWins = Math.max(Number(profile.duel_wins || 0), quizStats.wins)
    const totalCompetitiveWins = getTotalCompetitiveWins(
      resolvedQuizWins,
      snakeStats.wins,
      geoguessStats.wins
    )
    const tierInfo = {
      ...getTierByWins(totalCompetitiveWins),
      totalWins: totalCompetitiveWins,
      quizWins: resolvedQuizWins,
      snakeWins: Number(snakeStats.wins || 0),
      geoguessWins: Number(geoguessStats.wins || 0),
    }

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
        openSnakeRooms,
        openGeoGuessRooms,
        snakeStats,
        geoguessStats: {
          ...geoguessStats,
          countriesCount: geoguessPassport.discoveredCountries.length,
          destinationsCount: geoguessPassport.discoveredDestinations.length,
          monumentsCount: geoguessPassport.discoveredMonuments.length,
        },
        snakeCosmetics: snakeCosmeticsRes.cosmetics,
        snakeUnlockedCosmetics: snakeCosmeticsRes.unlockedCosmetics,
        quizStats: {
          matchesPlayed: Math.max(Number(profile.duels_played || 0), quizStats.matchesPlayed),
          competitiveMatches: quizStats.competitiveMatches,
          wins: Math.max(Number(profile.duel_wins || 0), quizStats.wins),
          losses: quizStats.losses,
          draws: quizStats.draws,
          xpEarned: quizStats.xpEarned,
          correctTotal: quizStats.correctTotal,
          questionsTotal: quizStats.questionsTotal,
          accuracyPct: quizStats.accuracyPct,
          bestScore: quizStats.bestScore,
          winRate: quizStats.winRatePct,
        },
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

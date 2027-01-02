import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { syncAndEvaluateAchievements } from '@/lib/impacto-play/achievementsEngine'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { loadPlayerPassivesBatch } from '@/lib/impacto-play/passivePowersServer'
import { getLevelProgress } from '@/lib/impacto-play/rewards'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { getPlaySidebarBadgeCounts } from '@/lib/impacto-play/sidebarBadges'
import { getPlayerSnakeStats } from '@/lib/impacto-play/snake/snakeStatsServer'
import { getPlayerGeoStats } from '@/lib/impacto-play/geoguess/storageServer'
import { getTotalCompetitiveWins } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
}

const BADGE_RECONCILE_TTL_MS = 60 * 1000
const gBadgeRoute = globalThis as unknown as {
  __impactoPlayBadgeReconcileAt?: Map<string, number>
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const includeHud = searchParams.get('includeHud') === '1'

  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  try {
    const sb = getAdminClient()
    const cfg = await getImpactoPlayConfig()

    let reconciledMissions: any[] | undefined
    if (
      !actor.isStaff &&
      !((actor.isGuardianUser || actor.isGuardianReadOnly) && !cfg.rules.guardianAccessEnabled)
    ) {
      if (!gBadgeRoute.__impactoPlayBadgeReconcileAt) {
        gBadgeRoute.__impactoPlayBadgeReconcileAt = new Map()
      }
      const now = Date.now()
      const lastAt = gBadgeRoute.__impactoPlayBadgeReconcileAt.get(actor.playerId) || 0
      if (now - lastAt >= BADGE_RECONCILE_TTL_MS) {
        if (gBadgeRoute.__impactoPlayBadgeReconcileAt.size > 1000) {
          gBadgeRoute.__impactoPlayBadgeReconcileAt.clear()
        }
        gBadgeRoute.__impactoPlayBadgeReconcileAt.set(actor.playerId, now)
        try {
          const syncRes = await syncAndEvaluateAchievements(sb, actor.playerId, { readOnly: true })
          reconciledMissions = syncRes.studentMissions
        } catch {
          // fallback to direct DB read in getPlaySidebarBadgeCounts
        }
      }
    }

    const counts = await getPlaySidebarBadgeCounts(sb, actor, {
      cfg,
      ...(reconciledMissions ? { studentMissions: reconciledMissions } : {}),
    })

    if (counts.guardianDisabledByAdmin) {
      return NextResponse.json(
        {
          isStaff: actor.isStaff,
          isGuardianReadOnly: actor.isGuardianReadOnly,
          isMirrorSession: Boolean(actor.isMirrorSession),
          mirrorTarget: actor.mirrorTarget || null,
          mirrorGuardianName: actor.mirrorGuardianName || null,
          displayName: actor.displayName,
          alunoId: actor.alunoId || actor.playerId,
          ...counts,
          ...(includeHud ? { profile: null, levelProgress: null } : {}),
        },
        { headers: NO_CACHE_HEADERS }
      )
    }

    let profile: any = null
    let levelProgress: any = null
    let totalWins: number | null = null

    if (includeHud) {
      if (actor.isStaff) {
        const [baseProf, passivesMap] = await Promise.all([
          ensurePlayProfile(actor),
          loadPlayerPassivesBatch(sb, [actor.playerId], {
            passivePowersEnabled: cfg.rules.passivePowersEnabled,
            maxActive: cfg.rules.maxActivePassivePowers,
          }),
        ])
        profile = {
          ...baseProf,
          xp: 0,
          level: 1,
          streak: 0,
          best_streak: 0,
          duel_wins: 0,
          duels_played: 0,
          equipped_passive_powers: passivesMap.get(actor.playerId) || [],
        }
        levelProgress = null
        totalWins = null
      } else {
        const [{ data: existingProf }, snakeStats, geoStats] = await Promise.all([
          sb
            .from('play_profiles')
            .select('*')
            .eq('player_id', actor.playerId)
            .maybeSingle(),
          getPlayerSnakeStats(sb, actor.playerId),
          getPlayerGeoStats(sb, actor.playerId),
        ])

        profile = existingProf || (await ensurePlayProfile(actor))
        levelProgress = getLevelProgress(profile?.xp || 0)
        totalWins = getTotalCompetitiveWins(profile?.duel_wins, snakeStats.wins, geoStats.wins)
      }
    }

    const snakeActivePowersCount = cfg.rules.snakePowersEnabled !== false
      ? cfg.rules.snakeAllowedPowers.length
      : 0
    const snakePowerDurationSec = Math.max(
      1,
      Math.round(Number(cfg.rules.snakePowerDurationMs || 10_000) / 1000)
    )
    const snakeHasPowersGuideContent =
      actor.isStaff ||
      snakeActivePowersCount > 0 ||
      (cfg.rules.snakeArenaElements?.enabled !== false &&
        (cfg.rules.snakeArenaElements?.enabledElements?.length ?? 0) > 0) ||
      (cfg.rules.snakeSpecialEvents?.enabled !== false &&
        (cfg.rules.snakeSpecialEvents?.allowedEvents?.length ?? 0) > 0)

    return NextResponse.json(
      {
        isStaff: actor.isStaff,
        isGuardianReadOnly: actor.isGuardianReadOnly,
        isMirrorSession: Boolean(actor.isMirrorSession),
        mirrorTarget: actor.mirrorTarget || null,
        mirrorGuardianName: actor.mirrorGuardianName || null,
        displayName: actor.displayName,
        alunoId: actor.alunoId || actor.playerId,
        snakeActivePowersCount,
        snakePowerDurationSec,
        snakeHasPowersGuideContent,
        ...counts,
        ...(includeHud ? { profile, levelProgress, totalWins } : {}),
      },
      { headers: NO_CACHE_HEADERS }
    )
  } catch (err: any) {
    console.error('[impacto-play/badges]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar notificações do Impacto Play.' }, { status: 500 })
  }
}

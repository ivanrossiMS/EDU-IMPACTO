import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { awardPlayProgress, getPeriodKey, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { applyRewardMultiplier, getEffectiveMissionTarget, getEffectiveRewardMultipliers } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import {
  ensurePlayCatalogSeeded,
  getCachedMissionsCatalog,
  inferPlayCatalogGameId,
} from '@/lib/impacto-play/achievementsEngine'
import { getMissionProgressState } from '@/lib/impacto-play/missionUtils'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isMirrorSession) {
    return NextResponse.json(
      { error: 'Modo Visualização (Espelhar): não é possível resgatar missões pela conta do aluno.' },
      { status: 403 }
    )
  }

  if (actor.isGuardianReadOnly) {
    return NextResponse.json({ error: 'Responsáveis não podem resgatar recompensas pelo aluno.' }, { status: 403 })
  }

  if (actor.isStaff) {
    return NextResponse.json(
      { error: 'Docentes e administradores não possuem missões, XP ou moedas de jogador.' },
      { status: 403 }
    )
  }

  try {
    const body = await request.json()
    const { missionId, action, gameFilter } = body || {}
    const sb = getAdminClient()
    await ensurePlayCatalogSeeded(sb)

    if (action === 'claim_all') {
      const [missionsCatalog, cfg, { data: studentRows }] = await Promise.all([
        getCachedMissionsCatalog(sb),
        getImpactoPlayConfig(),
        sb.from('play_student_missions').select('*').eq('player_id', actor.playerId),
      ])

      const nowIso = new Date().toISOString()
      const missionMult = getEffectiveRewardMultipliers(cfg, 'missions')

      const claimables: Array<{ mission: any; prog: any; xp: number; coins: number }> = []
      for (const mission of missionsCatalog || []) {
        if (mission.is_active === false) continue
        const gId = inferPlayCatalogGameId(mission)
        if (gameFilter && gameFilter !== 'all' && gId !== gameFilter) continue

        const periodKey = getPeriodKey(mission.type)
        const prog = (studentRows || []).find(
          (r: any) => r.mission_id === mission.id && r.period_key === periodKey
        )
        if (!prog || prog.claimed_at) continue
        const effectiveTarget = getEffectiveMissionTarget(
          Math.max(1, Number(mission.target_count || 1)),
          cfg.rules.missionDifficultyAdjustPct
        )
        const state = getMissionProgressState({
          current_count: prog.current_count,
          target_count: effectiveTarget,
          completed_at: prog.completed_at,
          claimed_at: prog.claimed_at,
        })
        if (!state.claimable) continue

        claimables.push({
          mission,
          prog,
          xp: applyRewardMultiplier(mission.reward_xp || 0, missionMult.xpMultiplier),
          coins: applyRewardMultiplier(mission.reward_coins || 0, missionMult.coinsMultiplier),
        })
      }

      if (claimables.length === 0) {
        return NextResponse.json({ error: 'Nenhuma missão concluída disponível para resgate.' }, { status: 400 })
      }

      const idsToClaim = claimables.map(c => c.prog.id).filter(Boolean)
      const { data: claimedRows } = await sb
        .from('play_student_missions')
        .update({ completed_at: nowIso, claimed_at: nowIso })
        .in('id', idsToClaim)
        .is('claimed_at', null)
        .select('id')

      const claimedIdSet = new Set((claimedRows || []).map((r: any) => r.id))
      const verifiedClaimables = claimables.filter(c => claimedIdSet.has(c.prog.id))
      if (verifiedClaimables.length === 0) {
        return NextResponse.json({ error: 'As missões selecionadas já foram resgatadas.' }, { status: 400 })
      }

      const totalXp = verifiedClaimables.reduce((acc, c) => acc + c.xp, 0)
      const totalCoins = verifiedClaimables.reduce((acc, c) => acc + c.coins, 0)
      const result = await awardPlayProgress(actor.playerId, {
        xpToAdd: totalXp,
        coinsToAdd: totalCoins,
        lightweightAchievements: true,
      })

      return NextResponse.json({
        success: true,
        batchClaimed: true,
        claimedCount: verifiedClaimables.length,
        claimedMissions: verifiedClaimables.map(c => ({
          id: c.mission.id,
          type: c.mission.type,
          game_id: inferPlayCatalogGameId(c.mission),
          title: c.mission.title,
          rewardXp: c.xp,
          rewardCoins: c.coins,
        })),
        rewardXp: totalXp,
        rewardCoins: totalCoins,
        profile: result?.profile,
        leveledUp: Boolean(result?.leveledUp),
        oldLevel: result?.oldLevel || 1,
        newLevel: result?.newLevel || 1,
        newlyUnlockedAchievements: result?.newlyUnlockedAchievements || [],
        newlyUnlockedAchievementDetails: result?.newlyUnlockedAchievementDetails || [],
      })
    }

    if (!missionId) {
      return NextResponse.json({ error: 'missionId obrigatório.' }, { status: 400 })
    }

    const [missionsCatalog, cfg] = await Promise.all([
      getCachedMissionsCatalog(sb),
      getImpactoPlayConfig(),
    ])
    const mission = (missionsCatalog || []).find((m: any) => m.id === missionId && m.is_active !== false)

    if (!mission) {
      return NextResponse.json({ error: 'Missão não encontrada ou inativa.' }, { status: 404 })
    }

    const periodKey = getPeriodKey(mission.type)
    const { data: prog } = await sb
      .from('play_student_missions')
      .select('*')
      .eq('player_id', actor.playerId)
      .eq('mission_id', missionId)
      .eq('period_key', periodKey)
      .maybeSingle()

    const effectiveSingleTarget = getEffectiveMissionTarget(
      Math.max(1, Number(mission.target_count || 1)),
      cfg.rules.missionDifficultyAdjustPct
    )
    const state = getMissionProgressState({
      current_count: prog?.current_count,
      target_count: effectiveSingleTarget,
      completed_at: prog?.completed_at,
      claimed_at: prog?.claimed_at,
    })
    if (!prog || !state.completed) {
      return NextResponse.json({ error: 'Missão ainda não concluída.' }, { status: 400 })
    }
    if (prog.claimed_at) {
      return NextResponse.json({ error: 'Recompensa já resgatada.' }, { status: 400 })
    }

    const nowIso = new Date().toISOString()
    const { data: claimedSingleRow } = await sb
      .from('play_student_missions')
      .update({
        completed_at: prog.completed_at || nowIso,
        claimed_at: nowIso,
      })
      .eq('id', prog.id)
      .is('claimed_at', null)
      .select('id')
      .maybeSingle()

    if (!claimedSingleRow) {
      return NextResponse.json({ error: 'Recompensa já resgatada.' }, { status: 409 })
    }

    const missionMult = getEffectiveRewardMultipliers(cfg, 'missions')
    const rewardXp = applyRewardMultiplier(mission.reward_xp || 0, missionMult.xpMultiplier)
    const rewardCoins = applyRewardMultiplier(mission.reward_coins || 0, missionMult.coinsMultiplier)

    const result = await awardPlayProgress(actor.playerId, {
      xpToAdd: rewardXp,
      coinsToAdd: rewardCoins,
      lightweightAchievements: true,
    })

    return NextResponse.json({
      success: true,
      rewardXp,
      rewardCoins,
      mission: {
        id: mission.id,
        type: mission.type,
        title: mission.title,
        description: mission.description,
      },
      profile: result?.profile,
      leveledUp: Boolean(result?.leveledUp),
      oldLevel: result?.oldLevel || 1,
      newLevel: result?.newLevel || 1,
      newlyUnlockedAchievements: result?.newlyUnlockedAchievements || [],
      newlyUnlockedAchievementDetails: result?.newlyUnlockedAchievementDetails || [],
    })
  } catch (err: any) {
    console.error('[impacto-play/missions]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao resgatar missão.' }, { status: 500 })
  }
}

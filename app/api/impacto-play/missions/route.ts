import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { awardPlayProgress, getPeriodKey, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { applyRewardMultiplier, getEffectiveRewardMultipliers } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'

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
    const { missionId } = await request.json()
    if (!missionId) {
      return NextResponse.json({ error: 'missionId obrigatório.' }, { status: 400 })
    }

    const sb = getAdminClient()
    const { data: mission } = await sb
      .from('play_missions')
      .select('*')
      .eq('id', missionId)
      .maybeSingle()

    if (!mission) {
      return NextResponse.json({ error: 'Missão não encontrada.' }, { status: 404 })
    }

    const periodKey = getPeriodKey(mission.type)
    const { data: prog } = await sb
      .from('play_student_missions')
      .select('*')
      .eq('player_id', actor.playerId)
      .eq('mission_id', missionId)
      .eq('period_key', periodKey)
      .maybeSingle()

    const isCompleted =
      Boolean(prog?.completed_at) ||
      Number(prog?.current_count || 0) >= Math.max(1, Number(mission.target_count || 1))
    if (!prog || !isCompleted) {
      return NextResponse.json({ error: 'Missão ainda não concluída.' }, { status: 400 })
    }
    if (prog.claimed_at) {
      return NextResponse.json({ error: 'Recompensa já resgatada.' }, { status: 400 })
    }

    const nowIso = new Date().toISOString()
    await sb
      .from('play_student_missions')
      .update({
        completed_at: prog.completed_at || nowIso,
        claimed_at: nowIso,
      })
      .eq('id', prog.id)

    const cfg = await getImpactoPlayConfig()
    const missionMult = getEffectiveRewardMultipliers(cfg, 'missions')
    const rewardXp = applyRewardMultiplier(mission.reward_xp || 0, missionMult.xpMultiplier)
    const rewardCoins = applyRewardMultiplier(mission.reward_coins || 0, missionMult.coinsMultiplier)

    const result = await awardPlayProgress(actor.playerId, {
      xpToAdd: rewardXp,
      coinsToAdd: rewardCoins,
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

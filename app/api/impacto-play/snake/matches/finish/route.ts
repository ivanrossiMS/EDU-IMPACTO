import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { SNAKE_MODES, type SnakeGameMode, type SnakeMatchResultSummary } from '@/lib/impacto-play/snake/types'
import {
  recordSnakeMatchOutcome,
  verifySnakeSessionToken,
} from '@/lib/impacto-play/snake/snakeStatsServer'
import { closeSnakeRoomInStore } from '@/lib/impacto-play/snake/snakeRoomServer'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  const body = await request.json().catch(() => ({}))
  if (actor.isGuardianReadOnly || actor.isMirrorSession || Boolean(body?.wasSpectator)) {
    try {
      if (body?.closeRoom && body?.summary?.roomId) {
        await closeSnakeRoomInStore(getAdminClient(), String(body.summary.roomId))
      }
    } catch {}
    return NextResponse.json({
      success: true,
      readOnly: true,
      xpAwarded: 0,
      coinsAwarded: 0,
      leveledUp: false,
      newlyUnlockedAchievements: [],
      newlyUnlockedAchievementDetails: [],
      crateEligible: false,
      crateChancePct: null,
    })
  }

  try {
    const summary = body?.summary as SnakeMatchResultSummary | undefined
    const sessionToken = String(body?.sessionToken || '')
    const closeRoom = Boolean(body?.closeRoom)
    if (!summary || !summary.roomId) {
      return NextResponse.json({ error: 'Resumo da partida obrigatório.' }, { status: 400 })
    }

    const tokenCheck = sessionToken ? verifySnakeSessionToken(sessionToken, actor.playerId) : null
    const sessionVerified = Boolean(tokenCheck?.valid)

    const sb = getAdminClient()

    if (closeRoom) {
      await closeSnakeRoomInStore(sb, String(summary.roomId))
    }

    // Anti-replay: prevent double reward claim for the same session token
    if (sessionToken) {
      const tokenKey = `snake_claimed_${sessionToken.slice(-24)}`
      const { data: existingClaim } = await sb
        .from('configuracoes')
        .select('chave')
        .eq('chave', tokenKey)
        .maybeSingle()
        .then((r: any) => r, () => ({ data: null }))
      if (existingClaim) {
        const receiptKey = `play_snake_match_receipt:${actor.playerId}:${String(summary.roomId)}`
        const { data: receiptRow } = await sb
          .from('configuracoes')
          .select('valor')
          .eq('chave', receiptKey)
          .maybeSingle()
          .then((r: any) => r, () => ({ data: null }))
        const receiptVal =
          receiptRow?.valor && typeof receiptRow.valor === 'object' ? (receiptRow.valor as any) : null
        const eligible = Boolean(receiptVal?.crateEligible)
        return NextResponse.json({
          success: true,
          alreadyRecorded: true,
          xpAwarded: 0,
          coinsAwarded: 0,
          leveledUp: false,
          newlyUnlockedAchievements: [],
          newlyUnlockedAchievementDetails: [],
          isWinner: Boolean(receiptVal?.isWinner),
          crateEligible: eligible,
          crateChancePct: typeof receiptVal?.crateChancePct === 'number' ? receiptVal.crateChancePct : null,
          crateTier: eligible ? receiptVal?.crateTier || null : null,
          crateTierWeights: eligible ? receiptVal?.crateTierWeights || null : null,
          cratePositionLabel: receiptVal?.cratePositionLabel || null,
          crateMatchId: String(summary.roomId),
        })
      }
      void sb
        .from('configuracoes')
        .upsert({ chave: tokenKey, valor: new Date().toISOString() }, { onConflict: 'chave' })
        .then(() => undefined, () => undefined)
    }

    const profile = await ensurePlayProfile(actor)
    const validMode: SnakeGameMode = SNAKE_MODES.some(m => m.id === summary.mode)
      ? summary.mode
      : 'arena_global'

    const outcome = await recordSnakeMatchOutcome({
      playerId: actor.playerId,
      playerName: actor.displayName,
      turma: actor.isStaff ? '' : actor.turma,
      summary: { ...summary, mode: validMode },
      avatarCompose: {
        avatarUrl: profile.selected_avatar_url || '/play/avatars/default-impacto.png',
        backgroundUrl: profile.selected_background_url || undefined,
        borderUrl: profile.selected_border_url || undefined,
        stickerUrls: profile.equipped_sticker_urls || [],
      },
      cosmetics: body?.cosmetics,
      sessionVerified,
      isStaffPlayer: Boolean(actor.isStaff),
    })

    return NextResponse.json({
      success: true,
      ...outcome,
    })
  } catch (err: any) {
    console.error('[impacto-play/snake/matches/finish POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao finalizar partida Snake.' }, { status: 500 })
  }
}

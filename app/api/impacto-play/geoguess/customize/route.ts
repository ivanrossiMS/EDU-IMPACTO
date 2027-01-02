import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { getGeoCosmeticById } from '@/lib/impacto-play/geoguess/cosmetics'
import { loadGeoCosmeticsSafe, saveGeoCosmeticsSafe } from '@/lib/impacto-play/geoguess/storageServer'
import type { GeoCosmeticCategory } from '@/lib/impacto-play/geoguess/types'

export const dynamic = 'force-dynamic'

const CATEGORY_TO_FIELD: Record<GeoCosmeticCategory, keyof import('@/lib/impacto-play/geoguess/types').GeoCosmeticsSelection> = {
  backpack: 'backpackId',
  hat: 'hatId',
  frame: 'frameId',
  marker: 'markerId',
  effect: 'effectId',
  title: 'titleId',
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isGuardianReadOnly || actor.isMirrorSession) {
    return NextResponse.json({ error: 'Modo somente leitura não pode comprar ou equipar cosméticos.' }, { status: 403 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const itemId = String(body?.itemId || '').trim()
    const sb = getAdminClient()
    const [profile, cfg] = await Promise.all([ensurePlayProfile(actor), getImpactoPlayConfig()])
    const item = getGeoCosmeticById(itemId, cfg.rules.geoguessShopPriceAdjustPct)
    if (!item) {
      return NextResponse.json({ error: 'Cosmético de explorador inválido.' }, { status: 400 })
    }

    const current = await loadGeoCosmeticsSafe(sb, actor.playerId, profile)
    const unlockedSet = new Set(current.unlockedCosmetics)
    let coins = Number(profile.coins || 0)

    if (!unlockedSet.has(item.id) && !item.isFree) {
      if (!actor.isStaff && !cfg.rules.geoguessShopEnabled) {
        return NextResponse.json({ error: 'A Loja de Explorador está pausada pela coordenação.' }, { status: 403 })
      }
      if (coins < item.priceCoins) {
        return NextResponse.json(
          { error: `Moedas insuficientes! Você tem ${coins} e precisa de ${item.priceCoins}.` },
          { status: 400 }
        )
      }
      const currentCoins = coins
      coins -= item.priceCoins
      unlockedSet.add(item.id)
      const { data: updatedProf, error: coinErr } = await sb
        .from('play_profiles')
        .update({ coins })
        .eq('player_id', actor.playerId)
        .eq('coins', currentCoins)
        .select('coins')
        .maybeSingle()
      if (coinErr) {
        return NextResponse.json({ error: 'Erro ao debitar moedas. Tente novamente.' }, { status: 500 })
      }
      if (!updatedProf) {
        return NextResponse.json(
          { error: 'Seu saldo de moedas mudou em outra ação. Recarregue e tente novamente.' },
          { status: 409 }
        )
      }
      coins = Number(updatedProf.coins)
    }

    const field = CATEGORY_TO_FIELD[item.category]
    const nextCosmetics = { ...current.cosmetics, [field]: item.id }
    const nextUnlocked = Array.from(unlockedSet)
    await saveGeoCosmeticsSafe(sb, actor.playerId, nextCosmetics, nextUnlocked)

    return NextResponse.json({
      ok: true,
      cosmetics: nextCosmetics,
      unlockedCosmetics: nextUnlocked,
      coins,
      equippedItem: item,
    })
  } catch (err: any) {
    console.error('[geoguess/customize POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao salvar visual de explorador.' }, { status: 500 })
  }
}

import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { applyShopPriceMultiplier } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import {
  SNAKE_HATS,
  SNAKE_HEADS,
  SNAKE_SKINS,
  SNAKE_TRAILS,
  type SnakeCosmeticCategory,
} from '@/lib/impacto-play/snake/types'
import { loadSnakeCosmeticsSafe } from '@/lib/impacto-play/snake/snakeStatsServer'

export const dynamic = 'force-dynamic'

interface ResolvedCosmeticItem {
  category: SnakeCosmeticCategory
  id: string
  name: string
  price: number
}

function findCosmeticItem(
  category: SnakeCosmeticCategory,
  itemId: string
): ResolvedCosmeticItem | null {
  const pick = (item?: { id: string; name: string; priceCoins: number }): ResolvedCosmeticItem | null =>
    item ? { category, id: item.id, name: item.name, price: Number(item.priceCoins || 0) } : null
  if (category === 'skin') return pick(SNAKE_SKINS.find(s => s.id === itemId))
  if (category === 'head') return pick(SNAKE_HEADS.find(h => h.id === itemId))
  if (category === 'hat') return pick(SNAKE_HATS.find(h => h.id === itemId))
  if (category === 'trail') return pick(SNAKE_TRAILS.find(t => t.id === itemId))
  return null
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isStaff || actor.isGuardianReadOnly || actor.isMirrorSession) {
    return NextResponse.json(
      { error: 'Modo somente leitura ou docente não pode comprar/alterar itens.' },
      { status: 403 }
    )
  }

  try {
    const body = await request.json()
    const action = String(body?.action || 'single')

    const sb = getAdminClient()
    const [profile, cfg] = await Promise.all([
      ensurePlayProfile(actor),
      getImpactoPlayConfig(),
    ])
    const currentState = await loadSnakeCosmeticsSafe(sb, actor.playerId, profile)
    const unlockedSet = new Set(currentState.unlockedCosmetics)
    const snakeShopEnabled = cfg.rules.snakeShopEnabled !== false
    const snakeShopPriceAdjustPct = Number(cfg.rules.snakeShopPriceAdjustPct || 0)
    const effectivePrice = (basePrice: number) =>
      basePrice <= 0 ? 0 : applyShopPriceMultiplier(basePrice, snakeShopPriceAdjustPct)

    let remainingCoins = Number(profile.coins || 0)
    const nextCosmetics = { ...currentState.cosmetics }

    if (action === 'apply_combo') {
      const rawItems = Array.isArray(body?.items) ? body.items : []
      const autoBuy = body?.autoBuy !== false

      const resolvedByCategory = new Map<SnakeCosmeticCategory, ResolvedCosmeticItem>()
      for (const raw of rawItems) {
        const cat = String(raw?.category || '') as SnakeCosmeticCategory
        const id = String(raw?.itemId || '')
        const found = findCosmeticItem(cat, id)
        if (!found) {
          return NextResponse.json({ error: 'Item de personalização Snake inválido no combo.' }, { status: 400 })
        }
        resolvedByCategory.set(cat, found)
      }

      if (resolvedByCategory.size === 0) {
        return NextResponse.json({ error: 'Nenhum item selecionado para aplicar.' }, { status: 400 })
      }

      const itemsToPurchase: ResolvedCosmeticItem[] = []
      const seenPurchaseKeys = new Set<string>()
      let totalCost = 0

      for (const item of resolvedByCategory.values()) {
        const isUnlocked = unlockedSet.has(item.id) || item.price <= 0
        if (!isUnlocked) {
          if (!snakeShopEnabled) {
            return NextResponse.json(
              { error: 'A loja da Garagem Snake está temporariamente pausada pela escola.' },
              { status: 403 }
            )
          }
          if (!autoBuy) {
            return NextResponse.json(
              { error: `O item "${item.name}" ainda está bloqueado.` },
              { status: 400 }
            )
          }
          const dedupKey = `${item.category}:${item.id}`
          if (!seenPurchaseKeys.has(dedupKey)) {
            seenPurchaseKeys.add(dedupKey)
            const finalPrice = effectivePrice(item.price)
            itemsToPurchase.push({ ...item, price: finalPrice })
            totalCost += finalPrice
          }
        }
      }

      if (remainingCoins < totalCost) {
        return NextResponse.json(
          { error: `Moedas insuficientes. Você tem ${remainingCoins} moedas e precisa de ${totalCost}.` },
          { status: 400 }
        )
      }

      const purchasedNow = itemsToPurchase.length > 0
      if (purchasedNow) {
        remainingCoins -= totalCost
        for (const it of itemsToPurchase) {
          unlockedSet.add(it.id)
        }
      }

      for (const [cat, item] of resolvedByCategory.entries()) {
        if (cat === 'skin') nextCosmetics.skinId = item.id
        if (cat === 'head') nextCosmetics.headId = item.id as any
        if (cat === 'hat') nextCosmetics.hatId = item.id as any
        if (cat === 'trail') nextCosmetics.trailId = item.id as any
      }

      const nextUnlocked = Array.from(unlockedSet)

      if (purchasedNow) {
        await sb
          .from('play_profiles')
          .update({ coins: remainingCoins, updated_at: new Date().toISOString() })
          .eq('player_id', actor.playerId)
      }

      const { error: colUpdateErr } = await sb
        .from('play_profiles')
        .update({
          selected_snake_skin_id: nextCosmetics.skinId,
          selected_snake_head_id: nextCosmetics.headId,
          selected_snake_hat_id: nextCosmetics.hatId,
          selected_snake_trail_id: nextCosmetics.trailId,
          snake_unlocked_cosmetics: nextUnlocked,
          updated_at: new Date().toISOString(),
        })
        .eq('player_id', actor.playerId)

      await sb.from('configuracoes').upsert(
        {
          chave: `snake_cosmetics_${actor.playerId}`,
          valor: JSON.stringify({
            cosmetics: nextCosmetics,
            unlockedCosmetics: nextUnlocked,
          }),
        },
        { onConflict: 'chave' }
      )

      return NextResponse.json({
        success: true,
        purchasedNow,
        purchasedItems: itemsToPurchase,
        appliedItems: Array.from(resolvedByCategory.values()),
        coins: remainingCoins,
        cosmetics: nextCosmetics,
        unlockedCosmetics: nextUnlocked,
        usedFallbackStorage: Boolean(colUpdateErr),
      })
    }

    // Default single-item buy or equip flow
    const category = String(body?.category || '') as SnakeCosmeticCategory
    const itemId = String(body?.itemId || '')
    const autoEquip = body?.autoEquip !== false
    const item = findCosmeticItem(category, itemId)
    if (!item) {
      return NextResponse.json({ error: 'Item de personalização Snake não encontrado.' }, { status: 404 })
    }

    const isUnlocked = unlockedSet.has(item.id) || item.price <= 0
    const finalItemPrice = effectivePrice(item.price)
    let purchasedNow = false

    if (!isUnlocked) {
      if (!snakeShopEnabled) {
        return NextResponse.json(
          { error: 'A loja da Garagem Snake está temporariamente pausada pela escola.' },
          { status: 403 }
        )
      }
      if (remainingCoins < finalItemPrice) {
        return NextResponse.json(
          { error: `Moedas insuficientes. Você tem ${remainingCoins} moedas e precisa de ${finalItemPrice}.` },
          { status: 400 }
        )
      }
      remainingCoins -= finalItemPrice
      unlockedSet.add(item.id)
      purchasedNow = true
    }

    if (!purchasedNow || autoEquip) {
      if (category === 'skin') nextCosmetics.skinId = item.id
      if (category === 'head') nextCosmetics.headId = item.id as any
      if (category === 'hat') nextCosmetics.hatId = item.id as any
      if (category === 'trail') nextCosmetics.trailId = item.id as any
    }

    const nextUnlocked = Array.from(unlockedSet)

    if (purchasedNow) {
      await sb
        .from('play_profiles')
        .update({ coins: remainingCoins, updated_at: new Date().toISOString() })
        .eq('player_id', actor.playerId)
    }

    const { error: colUpdateErr } = await sb
      .from('play_profiles')
      .update({
        selected_snake_skin_id: nextCosmetics.skinId,
        selected_snake_head_id: nextCosmetics.headId,
        selected_snake_hat_id: nextCosmetics.hatId,
        selected_snake_trail_id: nextCosmetics.trailId,
        snake_unlocked_cosmetics: nextUnlocked,
        updated_at: new Date().toISOString(),
      })
      .eq('player_id', actor.playerId)

    // Sempre sincroniza fallback JSON para garantir compatibilidade mesmo antes da migration SQL
    await sb.from('configuracoes').upsert(
      {
        chave: `snake_cosmetics_${actor.playerId}`,
        valor: JSON.stringify({
          cosmetics: nextCosmetics,
          unlockedCosmetics: nextUnlocked,
        }),
      },
      { onConflict: 'chave' }
    )

    return NextResponse.json({
      success: true,
      purchasedNow,
      autoEquip: !purchasedNow || autoEquip,
      item,
      coins: remainingCoins,
      cosmetics: nextCosmetics,
      unlockedCosmetics: nextUnlocked,
      usedFallbackStorage: Boolean(colUpdateErr),
    })
  } catch (err: any) {
    console.error('[impacto-play/snake/customize POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao equipar item do Snake.' }, { status: 500 })
  }
}

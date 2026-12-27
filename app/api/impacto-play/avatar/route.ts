import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { awardPlayProgress, ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { ensurePlayAvatarCatalogSeeded } from '@/lib/impacto-play/avatarCatalogSeed'
import { applyShopPriceMultiplier } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'

export const dynamic = 'force-dynamic'

type AvatarAction = 'buy' | 'equip' | 'unequip' | 'apply_combo'

interface AvatarPostBody {
  action?: AvatarAction
  itemId?: string
  autoEquip?: boolean
  layerType?: 'background' | 'border' | 'sticker'
  itemIds?: string[]
  autoBuy?: boolean
  clearBackground?: boolean
  clearBorder?: boolean
  clearStickers?: boolean
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isStaff) {
    return NextResponse.json(
      { error: 'Docentes e administradores não possuem perfil de jogador ou loja de avatares.' },
      { status: 403 }
    )
  }

  try {
    const sb = getAdminClient()
    const [profile, cfg] = await Promise.all([
      ensurePlayProfile(actor),
      getImpactoPlayConfig(),
      ensurePlayAvatarCatalogSeeded(sb),
    ])

    const [{ data: catalog }, { data: owned }] = await Promise.all([
      sb.from('play_avatar_catalog').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
      sb.from('play_student_avatars').select('*').eq('player_id', actor.playerId),
    ])

    const adjustedCatalog = (catalog || []).map((item: any) => {
      const basePrice = Number(item.price_coins || 0)
      const effectivePrice = item.is_free ? 0 : applyShopPriceMultiplier(basePrice, cfg.shopPriceAdjustPct)
      return {
        ...item,
        base_price_coins: basePrice,
        price_coins: effectivePrice,
      }
    })

    return NextResponse.json({
      profile,
      catalog: adjustedCatalog,
      ownedItemIds: (owned || []).map((o: any) => o.catalog_item_id),
      isReadOnly: actor.isGuardianReadOnly,
      isMirrorSession: Boolean(actor.isMirrorSession),
      shopEnabled: cfg.rules.avatarShopEnabled,
      shopPriceAdjustPct: cfg.shopPriceAdjustPct,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao carregar loja de avatares.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isMirrorSession) {
    return NextResponse.json(
      { error: 'Modo Visualização (Espelhar): não é possível comprar ou alterar o avatar pela conta do aluno.' },
      { status: 403 }
    )
  }

  if (actor.isGuardianReadOnly) {
    return NextResponse.json({ error: 'Responsáveis não podem comprar ou alterar o avatar do aluno.' }, { status: 403 })
  }

  if (actor.isStaff) {
    return NextResponse.json(
      { error: 'Docentes e administradores não possuem perfil de jogador ou avatar.' },
      { status: 403 }
    )
  }

  try {
    const body = (await request.json()) as AvatarPostBody
    const { action, itemId } = body

    const sb = getAdminClient()
    const [profile, cfg] = await Promise.all([
      ensurePlayProfile(actor),
      getImpactoPlayConfig(),
      ensurePlayAvatarCatalogSeeded(sb),
    ])

    // Desequipar camada específica (fundo, borda ou sticker)
    if (action === 'unequip') {
      const layerType = body.layerType
      if (!layerType || !['background', 'border', 'sticker'].includes(layerType)) {
        return NextResponse.json({ error: 'layerType inválido para remover.' }, { status: 400 })
      }

      const patch: Record<string, any> = { updated_at: new Date().toISOString() }
      if (layerType === 'background') patch.selected_background_url = null
      if (layerType === 'border') patch.selected_border_url = null
      if (layerType === 'sticker') {
        if (itemId) {
          const { data: targetItem } = await sb
            .from('play_avatar_catalog')
            .select('asset_url')
            .eq('id', itemId)
            .maybeSingle()
          const cur: string[] = Array.isArray(profile.equipped_sticker_urls) ? profile.equipped_sticker_urls : []
          patch.equipped_sticker_urls = targetItem?.asset_url
            ? cur.filter(u => u !== targetItem.asset_url)
            : []
        } else {
          patch.equipped_sticker_urls = []
        }
      }

      await sb.from('play_profiles').update(patch).eq('player_id', actor.playerId)
      const { data: updatedProf } = await sb
        .from('play_profiles')
        .select('*')
        .eq('player_id', actor.playerId)
        .single()

      return NextResponse.json({ success: true, profile: updatedProf })
    }

    // Aplicar (e opcionalmente desbloquear) uma combinação completa de camadas
    if (action === 'apply_combo') {
      const requestedIds = Array.from(new Set((body.itemIds || []).filter(Boolean)))
      const { data: catalogRows } = requestedIds.length
        ? await sb
            .from('play_avatar_catalog')
            .select('*')
            .in('id', requestedIds)
            .eq('is_active', true)
        : { data: [] as any[] }

      const itemById = new Map<string, any>((catalogRows || []).map((r: any) => [r.id, r]))
      for (const id of requestedIds) {
        if (!itemById.has(id)) {
          return NextResponse.json({ error: 'Um dos itens selecionados não existe no catálogo.' }, { status: 404 })
        }
      }

      const { data: ownedRows } = await sb
        .from('play_student_avatars')
        .select('catalog_item_id')
        .eq('player_id', actor.playerId)
      const ownedSet = new Set<string>((ownedRows || []).map((o: any) => String(o.catalog_item_id)))

      const itemsList = requestedIds.map(id => itemById.get(id))
      const toUnlock = itemsList.filter(it => !ownedSet.has(it.id))
      const paidItems = toUnlock.filter(it => !it.is_free && Number(it.price_coins || 0) > 0)
      const totalCost = paidItems.reduce(
        (sum, it) => sum + applyShopPriceMultiplier(Number(it.price_coins || 0), cfg.shopPriceAdjustPct),
        0
      )

      if (paidItems.length > 0 && !actor.isStaff && !cfg.rules.avatarShopEnabled) {
        return NextResponse.json(
          { error: 'As compras na Loja de Capivaras estão temporariamente pausadas pela coordenação.' },
          { status: 403 }
        )
      }

      if (paidItems.length > 0 && !body.autoBuy) {
        return NextResponse.json({ error: 'Compre os itens bloqueados antes de equipar.' }, { status: 403 })
      }

      if (totalCost > (profile.coins || 0)) {
        return NextResponse.json(
          { error: `Moedas insuficientes! Você precisa de ${totalCost} moedas para esta combinação.` },
          { status: 400 }
        )
      }

      if (totalCost > 0) {
        const { data: coinUpdated, error: coinErr } = await sb
          .from('play_profiles')
          .update({
            coins: (profile.coins || 0) - totalCost,
            updated_at: new Date().toISOString(),
          })
          .eq('player_id', actor.playerId)
          .gte('coins', totalCost)
          .select('coins')
          .maybeSingle()

        if (coinErr || !coinUpdated) {
          return NextResponse.json({ error: 'Saldo insuficiente ou atualizado. Recarregue a loja.' }, { status: 409 })
        }
      }

      if (toUnlock.length > 0) {
        await sb.from('play_student_avatars').upsert(
          toUnlock.map(it => ({
            player_id: actor.playerId,
            catalog_item_id: it.id,
            acquisition_type: it.is_free ? 'free' : 'purchase',
          })),
          { onConflict: 'player_id,catalog_item_id', ignoreDuplicates: true }
        )
      }

      const patch: Record<string, any> = { updated_at: new Date().toISOString() }
      const stickerUrls: string[] = []
      let hasStickerInPayload = false

      for (const it of itemsList) {
        if (it.type === 'avatar') patch.selected_avatar_url = it.asset_url
        if (it.type === 'background') patch.selected_background_url = it.asset_url
        if (it.type === 'border') patch.selected_border_url = it.asset_url
        if (it.type === 'sticker') {
          hasStickerInPayload = true
          if (!stickerUrls.includes(it.asset_url)) stickerUrls.push(it.asset_url)
        }
      }

      if (body.clearBackground) patch.selected_background_url = null
      if (body.clearBorder) patch.selected_border_url = null
      if (body.clearStickers) {
        patch.equipped_sticker_urls = []
      } else if (hasStickerInPayload) {
        patch.equipped_sticker_urls = stickerUrls.slice(-3)
      }

      await sb.from('play_profiles').update(patch).eq('player_id', actor.playerId)
      const prog = await awardPlayProgress(actor.playerId, { avatarCustomized: true })

      return NextResponse.json({
        success: true,
        profile: prog?.profile,
        boughtItemIds: paidItems.map(i => i.id),
        newlyUnlockedAchievements: prog?.newlyUnlockedAchievements || [],
        newlyUnlockedAchievementDetails: prog?.newlyUnlockedAchievementDetails || [],
      })
    }

    if (!itemId) {
      return NextResponse.json({ error: 'itemId obrigatório.' }, { status: 400 })
    }

    const { data: item } = await sb
      .from('play_avatar_catalog')
      .select('*')
      .eq('id', itemId)
      .eq('is_active', true)
      .maybeSingle()

    if (!item) {
      return NextResponse.json({ error: 'Item não encontrado no catálogo.' }, { status: 404 })
    }

    const { data: ownedRow } = await sb
      .from('play_student_avatars')
      .select('*')
      .eq('player_id', actor.playerId)
      .eq('catalog_item_id', itemId)
      .maybeSingle()

    if (action === 'buy') {
      if (!item.is_free && !actor.isStaff && !cfg.rules.avatarShopEnabled) {
        return NextResponse.json(
          { error: 'As compras na Loja de Capivaras estão temporariamente pausadas pela coordenação.' },
          { status: 403 }
        )
      }
      if (ownedRow) {
        return NextResponse.json({ error: 'Você já possui este item!' }, { status: 400 })
      }
      const price = item.is_free ? 0 : applyShopPriceMultiplier(Number(item.price_coins || 0), cfg.shopPriceAdjustPct)
      if (!item.is_free && (profile.coins || 0) < price) {
        return NextResponse.json({ error: 'Moedas insuficientes! Jogue mais partidas para ganhar moedas.' }, { status: 400 })
      }

      if (!item.is_free && price > 0) {
        const { data: coinUpdated, error: coinErr } = await sb
          .from('play_profiles')
          .update({ coins: (profile.coins || 0) - price, updated_at: new Date().toISOString() })
          .eq('player_id', actor.playerId)
          .gte('coins', price)
          .select('coins')
          .maybeSingle()

        if (coinErr || !coinUpdated) {
          return NextResponse.json({ error: 'Moedas insuficientes para concluir a compra.' }, { status: 409 })
        }
      }

      await sb.from('play_student_avatars').insert({
        player_id: actor.playerId,
        catalog_item_id: itemId,
        acquisition_type: item.is_free ? 'free' : 'purchase',
      })

      if (body.autoEquip) {
        const patch: Record<string, any> = { updated_at: new Date().toISOString() }
        if (item.type === 'avatar') patch.selected_avatar_url = item.asset_url
        if (item.type === 'background') patch.selected_background_url = item.asset_url
        if (item.type === 'border') patch.selected_border_url = item.asset_url
        if (item.type === 'sticker') {
          const cur: string[] = Array.isArray(profile.equipped_sticker_urls) ? profile.equipped_sticker_urls : []
          patch.equipped_sticker_urls = cur.includes(item.asset_url)
            ? cur
            : [...cur.slice(-2), item.asset_url]
        }
        await sb.from('play_profiles').update(patch).eq('player_id', actor.playerId)
      }

      const prog = await awardPlayProgress(actor.playerId, {
        avatarCustomized: Boolean(body.autoEquip),
      })

      return NextResponse.json({
        success: true,
        profile: prog?.profile || profile,
        boughtItemId: itemId,
        equipped: Boolean(body.autoEquip),
        newlyUnlockedAchievements: prog?.newlyUnlockedAchievements || [],
        newlyUnlockedAchievementDetails: prog?.newlyUnlockedAchievementDetails || [],
      })
    }

    if (action === 'equip') {
      if (!ownedRow && !item.is_free) {
        return NextResponse.json({ error: 'Compre este item antes de equipar.' }, { status: 403 })
      }
      if (!ownedRow && item.is_free) {
        await sb.from('play_student_avatars').upsert(
          { player_id: actor.playerId, catalog_item_id: itemId, acquisition_type: 'free' },
          { onConflict: 'player_id,catalog_item_id', ignoreDuplicates: true }
        )
      }

      const patch: Record<string, any> = { updated_at: new Date().toISOString() }
      if (item.type === 'avatar') patch.selected_avatar_url = item.asset_url
      if (item.type === 'background') patch.selected_background_url = item.asset_url
      if (item.type === 'border') patch.selected_border_url = item.asset_url
      if (item.type === 'sticker') {
        const cur: string[] = Array.isArray(profile.equipped_sticker_urls) ? profile.equipped_sticker_urls : []
        patch.equipped_sticker_urls = cur.includes(item.asset_url)
          ? cur.filter(u => u !== item.asset_url)
          : [...cur.slice(-2), item.asset_url]
      }

      await sb.from('play_profiles').update(patch).eq('player_id', actor.playerId)
      const prog = await awardPlayProgress(actor.playerId, { avatarCustomized: true })

      return NextResponse.json({
        success: true,
        profile: prog?.profile,
        newlyUnlockedAchievements: prog?.newlyUnlockedAchievements || [],
        newlyUnlockedAchievementDetails: prog?.newlyUnlockedAchievementDetails || [],
      })
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 })
  } catch (err: any) {
    console.error('[impacto-play/avatar]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao atualizar avatar.' }, { status: 500 })
  }
}

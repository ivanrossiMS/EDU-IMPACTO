import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import {
  BUILTIN_PLAY_SHOP_ASSETS,
  ensurePlayAvatarCatalogSeeded,
  markSeedItemsDeleted,
  restoreDefaultShopCatalog,
} from '@/lib/impacto-play/avatarCatalogSeed'
import { invalidateStaticPlayCatalogsCache } from '@/lib/impacto-play/achievementsEngine'
import { applyShopPriceMultiplier } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig, getPlayAdminAuditLogs, recordPlayAdminAudit } from '@/lib/impacto-play/playConfigServer'

export const dynamic = 'force-dynamic'

const VALID_TYPES = new Set(['avatar', 'background', 'border', 'sticker'])
const VALID_RARITIES = new Set(['common', 'rare', 'epic', 'legendary'])
const DEFAULT_FALLBACK_AVATAR = '/play/avatars/default-impacto.png'

function sanitizeAssetUrl(raw: unknown): string {
  const val = String(raw || '').trim()
  if (!val) return ''
  if (val.startsWith('/') && !val.startsWith('//')) return val.slice(0, 600)
  try {
    const parsed = new URL(val)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return val.slice(0, 600)
    }
  } catch {
    return ''
  }
  return ''
}

function buildItemId(type: string, name: string): string {
  const prefix =
    type === 'background' ? 'bg' : type === 'border' ? 'border' : type === 'sticker' ? 'sticker' : 'capy'
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
  const suffix = Math.random().toString(36).slice(2, 6)
  return `${prefix}-${slug || 'item'}-${suffix}`
}

function normalizeItemPayload(body: any, options?: { partial?: boolean }) {
  const partial = Boolean(options?.partial)
  const out: Record<string, any> = {}

  if (!partial || body.name !== undefined) {
    const name = String(body.name || '').trim().slice(0, 60)
    if (name.length < 2) {
      throw new Error('Informe um nome com pelo menos 2 caracteres.')
    }
    out.name = name
  }

  if (!partial || body.description !== undefined) {
    out.description = String(body.description ?? '').trim().slice(0, 180)
  }

  if (!partial || body.type !== undefined) {
    const type = String(body.type || 'avatar').trim()
    if (!VALID_TYPES.has(type)) {
      throw new Error('Categoria de item inválida.')
    }
    out.type = type
  }

  if (!partial || body.rarity !== undefined) {
    const rarity = String(body.rarity || 'common').trim()
    if (!VALID_RARITIES.has(rarity)) {
      throw new Error('Raridade inválida.')
    }
    out.rarity = rarity
  }

  if (!partial || body.asset_url !== undefined) {
    const assetUrl = sanitizeAssetUrl(body.asset_url)
    if (!assetUrl) {
      throw new Error('Informe uma imagem ou URL válida (iniciando com / ou https://).')
    }
    out.asset_url = assetUrl
  }

  if (!partial || body.price_coins !== undefined || body.is_free !== undefined) {
    const rawPrice = Number(body.price_coins ?? 0)
    const safePrice = Number.isFinite(rawPrice) ? Math.max(0, Math.min(999999, Math.round(rawPrice))) : 0
    const isFree = body.is_free === true || safePrice === 0
    out.is_free = isFree
    out.price_coins = isFree ? 0 : safePrice
  }

  if (!partial || body.is_featured !== undefined) {
    out.is_featured = Boolean(body.is_featured)
  }

  if (!partial || body.is_active !== undefined) {
    out.is_active = body.is_active !== false
  }

  if (!partial || body.sort_order !== undefined) {
    const rawOrder = Number(body.sort_order ?? 0)
    out.sort_order = Number.isFinite(rawOrder) ? Math.max(-9999, Math.min(99999, Math.round(rawOrder))) : 0
  }

  return out
}

async function cleanupProfilesAfterAssetDelete(sb: any, deletedItems: any[]) {
  if (deletedItems.length === 0) return
  const { data: remaining } = await sb.from('play_avatar_catalog').select('asset_url')
  const stillInUseUrls = new Set<string>((remaining || []).map((r: any) => String(r.asset_url || '')))

  const deadAvatars = new Set<string>()
  const deadBackgrounds = new Set<string>()
  const deadBorders = new Set<string>()
  const deadStickers = new Set<string>()

  for (const item of deletedItems) {
    const url = String(item.asset_url || '')
    if (!url || stillInUseUrls.has(url)) continue
    if (item.type === 'avatar') deadAvatars.add(url)
    else if (item.type === 'background') deadBackgrounds.add(url)
    else if (item.type === 'border') deadBorders.add(url)
    else if (item.type === 'sticker') deadStickers.add(url)
  }

  const nowIso = new Date().toISOString()

  for (const url of deadAvatars) {
    await sb
      .from('play_profiles')
      .update({ selected_avatar_url: DEFAULT_FALLBACK_AVATAR, updated_at: nowIso })
      .eq('selected_avatar_url', url)
  }

  for (const url of deadBackgrounds) {
    await sb
      .from('play_profiles')
      .update({ selected_background_url: null, updated_at: nowIso })
      .eq('selected_background_url', url)
  }

  for (const url of deadBorders) {
    await sb
      .from('play_profiles')
      .update({ selected_border_url: null, updated_at: nowIso })
      .eq('selected_border_url', url)
  }

  if (deadStickers.size > 0) {
    const { data: profilesWithStickers } = await sb
      .from('play_profiles')
      .select('player_id, equipped_sticker_urls')
      .not('equipped_sticker_urls', 'is', null)

    for (const prof of profilesWithStickers || []) {
      const cur: string[] = Array.isArray(prof.equipped_sticker_urls) ? prof.equipped_sticker_urls : []
      const next = cur.filter(u => !deadStickers.has(u))
      if (next.length !== cur.length) {
        await sb
          .from('play_profiles')
          .update({ equipped_sticker_urls: next, updated_at: nowIso })
          .eq('player_id', prof.player_id)
      }
    }
  }
}

async function syncProfilesOnAssetUrlChange(sb: any, oldItem: any, newAssetUrl: string) {
  const oldUrl = String(oldItem?.asset_url || '')
  if (!oldUrl || oldUrl === newAssetUrl) return

  const { data: others } = await sb
    .from('play_avatar_catalog')
    .select('id')
    .eq('asset_url', oldUrl)
    .neq('id', oldItem.id)
    .limit(1)

  if ((others || []).length > 0) return

  const nowIso = new Date().toISOString()
  if (oldItem.type === 'avatar') {
    await sb
      .from('play_profiles')
      .update({ selected_avatar_url: newAssetUrl, updated_at: nowIso })
      .eq('selected_avatar_url', oldUrl)
  } else if (oldItem.type === 'background') {
    await sb
      .from('play_profiles')
      .update({ selected_background_url: newAssetUrl, updated_at: nowIso })
      .eq('selected_background_url', oldUrl)
  } else if (oldItem.type === 'border') {
    await sb
      .from('play_profiles')
      .update({ selected_border_url: newAssetUrl, updated_at: nowIso })
      .eq('selected_border_url', oldUrl)
  } else if (oldItem.type === 'sticker') {
    const { data: profilesWithStickers } = await sb
      .from('play_profiles')
      .select('player_id, equipped_sticker_urls')
      .not('equipped_sticker_urls', 'is', null)

    for (const prof of profilesWithStickers || []) {
      const cur: string[] = Array.isArray(prof.equipped_sticker_urls) ? prof.equipped_sticker_urls : []
      if (!cur.includes(oldUrl)) continue
      const next = Array.from(new Set(cur.map(u => (u === oldUrl ? newAssetUrl : u))))
      await sb
        .from('play_profiles')
        .update({ equipped_sticker_urls: next, updated_at: nowIso })
        .eq('player_id', prof.player_id)
    }
  }
}

async function fetchAdminShopSnapshot(sb: any) {
  const [cfg, { data: items }, { data: ownedRows }] = await Promise.all([
    getImpactoPlayConfig({ bypassCache: true }),
    sb
      .from('play_avatar_catalog')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    sb.from('play_student_avatars').select('catalog_item_id'),
  ])

  const ownedCountByItem = new Map<string, number>()
  for (const row of ownedRows || []) {
    const id = String(row.catalog_item_id || '')
    if (!id) continue
    ownedCountByItem.set(id, (ownedCountByItem.get(id) || 0) + 1)
  }

  const enriched = (items || []).map((item: any) => {
    const basePrice = Number(item.price_coins || 0)
    const effectivePrice = item.is_free ? 0 : applyShopPriceMultiplier(basePrice, cfg.shopPriceAdjustPct)
    return {
      ...item,
      price_coins: basePrice,
      effective_price_coins: effectivePrice,
      owned_count: ownedCountByItem.get(String(item.id)) || 0,
    }
  })

  return {
    items: enriched,
    shopPriceAdjustPct: cfg.shopPriceAdjustPct,
    shopEnabled: cfg.rules.avatarShopEnabled,
    builtinAssets: BUILTIN_PLAY_SHOP_ASSETS,
  }
}

export async function GET(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.actorRole !== 'admin') {
    return NextResponse.json({ error: 'Operação restrita a administradores.' }, { status: 403 })
  }

  try {
    const sb = getAdminClient()
    await ensurePlayAvatarCatalogSeeded(sb)
    const snapshot = await fetchAdminShopSnapshot(sb)
    return NextResponse.json(snapshot)
  } catch (err: any) {
    console.error('[impacto-play/admin/shop GET]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar itens da loja.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.actorRole !== 'admin') {
    return NextResponse.json({ error: 'Operação restrita a administradores.' }, { status: 403 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const action = String(body.action || 'create')
    const sb = getAdminClient()
    await ensurePlayAvatarCatalogSeeded(sb)

    if (action === 'restore_defaults') {
      const { restoredCount } = await restoreDefaultShopCatalog(sb)
      invalidateStaticPlayCatalogsCache()
      const auditLogs = await recordPlayAdminAudit({
        adminId: actor.playerId,
        adminName: actor.displayName,
        action: 'restore_shop_defaults',
        summary:
          restoredCount > 0
            ? `Restaurou ${restoredCount} item(ns) padrão na Loja de Capivaras.`
            : 'Verificou catálogo padrão da Loja de Capivaras (todos os itens padrão já estavam presentes).',
        details: { restoredCount },
      })
      const snapshot = await fetchAdminShopSnapshot(sb)
      return NextResponse.json({ success: true, restoredCount, auditLogs, ...snapshot })
    }

    if (action === 'bulk_update') {
      const ids: string[] = Array.isArray(body.ids)
        ? Array.from(new Set(body.ids.map((id: unknown) => String(id).trim()).filter(Boolean)))
        : []
      if (ids.length === 0) {
        return NextResponse.json({ error: 'Selecione ao menos um item para ação em lote.' }, { status: 400 })
      }

      const operation = String(body.operation || '')
      const { data: targetItems } = await sb.from('play_avatar_catalog').select('*').in('id', ids)
      const targets = targetItems || []
      if (targets.length === 0) {
        return NextResponse.json({ error: 'Nenhum dos itens selecionados foi encontrado.' }, { status: 404 })
      }

      let auditSummary = ''

      if (operation === 'set_active') {
        const isActive = Boolean(body.is_active)
        await sb.from('play_avatar_catalog').update({ is_active: isActive }).in('id', ids)
        auditSummary = `${isActive ? 'Ativou' : 'Ocultou'} ${targets.length} item(ns) na Loja de Capivaras.`
      } else if (operation === 'set_featured') {
        const isFeatured = Boolean(body.is_featured)
        await sb.from('play_avatar_catalog').update({ is_featured: isFeatured }).in('id', ids)
        auditSummary = `${isFeatured ? 'Marcou destaque' : 'Removeu destaque'} em ${targets.length} item(ns) da loja.`
      } else if (operation === 'set_rarity') {
        const rarity = String(body.rarity || '')
        if (!VALID_RARITIES.has(rarity)) {
          return NextResponse.json({ error: 'Raridade inválida para alteração em lote.' }, { status: 400 })
        }
        await sb.from('play_avatar_catalog').update({ rarity }).in('id', ids)
        auditSummary = `Alterou raridade de ${targets.length} item(ns) da loja para ${rarity}.`
      } else if (operation === 'set_fixed_price') {
        const rawPrice = Math.max(0, Math.min(999999, Math.round(Number(body.price_coins || 0))))
        const isFree = Boolean(body.is_free) || rawPrice === 0
        const finalPrice = isFree ? 0 : rawPrice
        await sb
          .from('play_avatar_catalog')
          .update({ price_coins: finalPrice, is_free: isFree })
          .in('id', ids)
        auditSummary = isFree
          ? `Tornou ${targets.length} item(ns) gratuitos na loja.`
          : `Definiu preço base de ${finalPrice} moedas para ${targets.length} item(ns) da loja.`
      } else if (operation === 'adjust_price_pct') {
        const pct = Math.max(-95, Math.min(500, Math.round(Number(body.pct || 0))))
        const paidTargets = targets.filter((it: any) => !it.is_free && Number(it.price_coins || 0) > 0)
        for (const it of paidTargets) {
          const nextPrice = Math.max(1, Math.round((Number(it.price_coins || 0) * (100 + pct)) / 100))
          await sb.from('play_avatar_catalog').update({ price_coins: nextPrice }).eq('id', it.id)
        }
        auditSummary = `Reajustou preço base em ${pct > 0 ? `+${pct}%` : `${pct}%`} para ${paidTargets.length} item(ns) pagos da loja.`
      } else if (operation === 'delete') {
        await sb.from('play_avatar_catalog').delete().in('id', ids)
        await cleanupProfilesAfterAssetDelete(sb, targets)
        await markSeedItemsDeleted(sb, ids)
        auditSummary = `Excluiu permanentemente ${targets.length} item(ns) da Loja de Capivaras.`
      } else {
        return NextResponse.json({ error: 'Operação em lote não suportada.' }, { status: 400 })
      }

      invalidateStaticPlayCatalogsCache()
      const auditLogs = await recordPlayAdminAudit({
        adminId: actor.playerId,
        adminName: actor.displayName,
        action: 'bulk_shop_update',
        summary: auditSummary,
        details: { operation, count: targets.length, ids },
      })
      const snapshot = await fetchAdminShopSnapshot(sb)
      return NextResponse.json({ success: true, auditLogs, ...snapshot })
    }

    // Create single new item
    const payload = normalizeItemPayload(body, { partial: false })
    let newId = buildItemId(payload.type, payload.name)

    const { data: conflict } = await sb
      .from('play_avatar_catalog')
      .select('id')
      .eq('id', newId)
      .maybeSingle()
    if (conflict) {
      newId = `${newId}-${Date.now().toString(36).slice(-4)}`
    }

    const rowToInsert = {
      id: newId,
      ...payload,
    }

    const { data: inserted, error } = await sb
      .from('play_avatar_catalog')
      .insert(rowToInsert)
      .select('*')
      .single()

    if (error || !inserted) {
      throw new Error(error?.message || 'Não foi possível criar o item na loja.')
    }

    invalidateStaticPlayCatalogsCache()
    const auditLogs = await recordPlayAdminAudit({
      adminId: actor.playerId,
      adminName: actor.displayName,
      action: 'create_shop_item',
      summary: `Criou item "${inserted.name}" (${inserted.type}, ${inserted.is_free ? 'Grátis' : `${inserted.price_coins} moedas`}) na Loja.`,
      details: { id: inserted.id, type: inserted.type, price_coins: inserted.price_coins },
    })

    const snapshot = await fetchAdminShopSnapshot(sb)
    return NextResponse.json({ success: true, item: inserted, auditLogs, ...snapshot }, { status: 201 })
  } catch (err: any) {
    console.error('[impacto-play/admin/shop POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao processar solicitação da loja.' }, { status: 400 })
  }
}

export async function PATCH(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.actorRole !== 'admin') {
    return NextResponse.json({ error: 'Operação restrita a administradores.' }, { status: 403 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const id = String(body.id || '').trim()
    if (!id) {
      return NextResponse.json({ error: 'ID do item é obrigatório.' }, { status: 400 })
    }

    const sb = getAdminClient()
    const { data: existing } = await sb
      .from('play_avatar_catalog')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return NextResponse.json({ error: 'Item não encontrado na loja.' }, { status: 404 })
    }

    const patch = normalizeItemPayload(body, { partial: true })
    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'Nenhum campo válido enviado para atualização.' }, { status: 400 })
    }

    const { data: updated, error } = await sb
      .from('play_avatar_catalog')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single()

    if (error || !updated) {
      throw new Error(error?.message || 'Erro ao atualizar item da loja.')
    }

    if (patch.asset_url && patch.asset_url !== existing.asset_url) {
      await syncProfilesOnAssetUrlChange(sb, existing, patch.asset_url)
    }

    invalidateStaticPlayCatalogsCache()
    const auditLogs = await recordPlayAdminAudit({
      adminId: actor.playerId,
      adminName: actor.displayName,
      action: 'update_shop_item',
      summary: `Atualizou "${updated.name}" (${updated.is_free ? 'Grátis' : `${updated.price_coins} moedas`}, ${updated.is_active ? 'Ativo' : 'Oculto'}).`,
      details: { id: updated.id, patch },
    })

    const snapshot = await fetchAdminShopSnapshot(sb)
    return NextResponse.json({ success: true, item: updated, auditLogs, ...snapshot })
  } catch (err: any) {
    console.error('[impacto-play/admin/shop PATCH]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao atualizar item da loja.' }, { status: 400 })
  }
}

export async function DELETE(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.actorRole !== 'admin') {
    return NextResponse.json({ error: 'Operação restrita a administradores.' }, { status: 403 })
  }

  try {
    const { searchParams } = new URL(request.url)
    let id = String(searchParams.get('id') || '').trim()
    if (!id) {
      const body = await request.json().catch(() => ({}))
      id = String(body?.id || '').trim()
    }
    if (!id) {
      return NextResponse.json({ error: 'ID do item é obrigatório para exclusão.' }, { status: 400 })
    }

    const sb = getAdminClient()
    const { data: existing } = await sb
      .from('play_avatar_catalog')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return NextResponse.json({ error: 'Item não encontrado na loja.' }, { status: 404 })
    }

    const { error } = await sb.from('play_avatar_catalog').delete().eq('id', id)
    if (error) {
      throw new Error(error.message || 'Erro ao excluir item da loja.')
    }

    await cleanupProfilesAfterAssetDelete(sb, [existing])
    await markSeedItemsDeleted(sb, [id])
    invalidateStaticPlayCatalogsCache()

    const auditLogs = await recordPlayAdminAudit({
      adminId: actor.playerId,
      adminName: actor.displayName,
      action: 'delete_shop_item',
      summary: `Excluiu "${existing.name}" (${existing.type}) da Loja de Capivaras.`,
      details: { id: existing.id, name: existing.name, type: existing.type },
    })

    const snapshot = await fetchAdminShopSnapshot(sb)
    return NextResponse.json({ success: true, auditLogs, ...snapshot })
  } catch (err: any) {
    console.error('[impacto-play/admin/shop DELETE]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao excluir item da loja.' }, { status: 500 })
  }
}

import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import {
  deleteGeoDestination,
  loadAllGeoDestinations,
  recordGeoApiUsage,
  upsertGeoDestination,
} from '@/lib/impacto-play/geoguess/storageServer'
import type { GeoDestination } from '@/lib/impacto-play/geoguess/types'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!
  if (!actor.isStaff) return NextResponse.json({ error: 'Acesso restrito à equipe pedagógica.' }, { status: 403 })

  const { searchParams } = new URL(request.url)
  const action = searchParams.get('action')

  if (action === 'search_wikimedia') {
    const query = String(searchParams.get('q') || '').trim()
    if (!query) return NextResponse.json({ results: [] })
    try {
      void recordGeoApiUsage('wikimedia_calls', 1)
      const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=8&gsrsearch=${encodeURIComponent(query + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|size|extmetadata|mime&iiurlwidth=1280&format=json`
      const res = await fetch(url, { headers: { 'User-Agent': 'ImpactoGeoGuess/1.0 (https://colegioimpacto.edu.br)' } })
      const json = await res.json()
      const pages = Object.values(json?.query?.pages || {}) as any[]
      const results = pages
        .map(p => {
          const info = p?.imageinfo?.[0]
          if (!info || !info.mime?.startsWith('image/')) return null
          const meta = info.extmetadata || {}
          return {
            title: String(p.title || '').replace(/^File:/i, ''),
            url: String(info.thumburl || info.url || '').split('?')[0],
            width: Number(info.width || 0),
            height: Number(info.height || 0),
            attribution: String(meta.Artist?.value || meta.Credit?.value || 'Wikimedia Commons').replace(/<[^>]+>/g, '').trim().slice(0, 140),
            license: String(meta.LicenseShortName?.value || 'CC / Public Domain').replace(/<[^>]+>/g, '').trim().slice(0, 60),
            sourceUrl: String(info.descriptionurl || ''),
          }
        })
        .filter(Boolean)
      return NextResponse.json({ results })
    } catch (err: any) {
      return NextResponse.json({ results: [], error: err?.message || 'Erro ao buscar Wikimedia Commons.' })
    }
  }

  try {
    const sb = getAdminClient()
    const destinations = await loadAllGeoDestinations(sb)
    return NextResponse.json({ destinations })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao listar destinos.' }, { status: 500 })
  }
}

function validateDestinationPayload(raw: any, createdBy: string): GeoDestination | null {
  const name = String(raw?.name || '').trim()
  const city = String(raw?.city || '').trim()
  const country = String(raw?.country || '').trim()
  const countryCode = String(raw?.countryCode || raw?.country_code || '').trim().toUpperCase().slice(0, 2)
  const lat = Number(raw?.lat)
  const lng = Number(raw?.lng)
  const imageUrl = String(raw?.imageUrl || raw?.image_url || '').trim()

  if (!name || !city || !country || !/^[A-Z]{2}$/.test(countryCode)) return null
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
  if (!imageUrl.startsWith('https://')) return null

  const slug = `${countryCode.toLowerCase()}_${name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 32)}`

  return {
    id: String(raw?.id || slug).trim(),
    name,
    city,
    stateRegion: String(raw?.stateRegion || raw?.state_region || '').trim() || undefined,
    country,
    countryCode,
    continent: raw?.continent || 'América do Sul',
    lat: Number(lat.toFixed(4)),
    lng: Number(lng.toFixed(4)),
    difficulty: raw?.difficulty === 'easy' || raw?.difficulty === 'hard' ? raw.difficulty : 'medium',
    segments: Array.isArray(raw?.segments) && raw.segments.length > 0 ? raw.segments : ['ef1', 'ef2', 'em'],
    categories: Array.isArray(raw?.categories) ? raw.categories : [],
    disciplines: Array.isArray(raw?.disciplines) && raw.disciplines.length > 0 ? raw.disciplines : ['geografia'],
    biome: String(raw?.biome || ''),
    climate: String(raw?.climate || ''),
    languageName: String(raw?.languageName || raw?.language_name || ''),
    currencyName: String(raw?.currencyName || raw?.currency_name || ''),
    curiosity: String(raw?.curiosity || ''),
    culturalFact: String(raw?.culturalFact || raw?.cultural_fact || ''),
    historicalFact: String(raw?.historicalFact || raw?.historical_fact || ''),
    environmentalFact: String(raw?.environmentalFact || raw?.environmental_fact || ''),
    signClueOriginal: String(raw?.signClueOriginal || raw?.sign_clue_original || ''),
    signClueTranslated: String(raw?.signClueTranslated || raw?.sign_clue_translated || ''),
    imageUrl,
    imageSecondaryUrl: raw?.imageSecondaryUrl || raw?.image_secondary_url || null,
    imageHistoricalUrl: raw?.imageHistoricalUrl || raw?.image_historical_url || null,
    imageHistoricalYear: raw?.imageHistoricalYear ? Number(raw.imageHistoricalYear) : null,
    imageAttribution: String(raw?.imageAttribution || raw?.image_attribution || 'Wikimedia Commons'),
    imageLicense: String(raw?.imageLicense || raw?.image_license || 'CC / Public Domain'),
    imageSourceUrl: String(raw?.imageSourceUrl || raw?.image_source_url || ''),
    approvalStatus: raw?.approvalStatus === 'pending_ai' || raw?.approvalStatus === 'rejected' ? raw.approvalStatus : 'approved',
    isActive: raw?.isActive !== false,
    createdBy,
  }
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!
  if (!actor.isStaff) return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 })

  try {
    const body = await request.json().catch(() => ({}))
    const sb = getAdminClient()

    if (body?.action === 'batch_import' && Array.isArray(body?.items)) {
      const saved: GeoDestination[] = []
      const rejected: Array<{ index: number; reason: string }> = []
      for (let i = 0; i < Math.min(body.items.length, 100); i++) {
        const dest = validateDestinationPayload(body.items[i], actor.displayName)
        if (!dest) {
          rejected.push({ index: i, reason: 'Campos obrigatórios inválidos (nome, cidade, país, sigla ISO, lat/lng ou URL HTTPS).' })
          continue
        }
        await upsertGeoDestination(sb, dest)
        saved.push(dest)
      }
      return NextResponse.json({ importedCount: saved.length, rejected, saved })
    }

    if ((body?.action === 'approve' || body?.action === 'reject') && body?.id) {
      const all = await loadAllGeoDestinations(sb)
      const target = all.find(d => d.id === body.id)
      if (!target) return NextResponse.json({ error: 'Destino não encontrado.' }, { status: 404 })
      target.approvalStatus = body.action === 'approve' ? 'approved' : 'rejected'
      target.isActive = body.action === 'approve'
      await upsertGeoDestination(sb, target)
      return NextResponse.json({ destination: target })
    }

    const dest = validateDestinationPayload(body?.destination || body, actor.displayName)
    if (!dest) {
      return NextResponse.json(
        { error: 'Dados do destino inválidos. Verifique nome, cidade, país, código ISO, coordenadas e URL HTTPS.' },
        { status: 400 }
      )
    }
    const saved = await upsertGeoDestination(sb, dest)
    return NextResponse.json({ destination: saved })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao salvar destino.' }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  return POST(request)
}

export async function DELETE(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!
  if (!actor.isStaff) return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 })

  try {
    const { searchParams } = new URL(request.url)
    const id = String(searchParams.get('id') || '').trim()
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 })
    const sb = getAdminClient()
    await deleteGeoDestination(sb, id)
    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao remover destino.' }, { status: 500 })
  }
}

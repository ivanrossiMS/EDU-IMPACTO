import { NextResponse } from 'next/server'
import { GoogleGenAI } from '@google/genai'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { getImpactoPlayGeminiApiKey } from '@/lib/impacto-play/playAiSecrets'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import {
  getGeoApiUsageSummary,
  loadAllGeoDestinations,
  recordGeoApiUsage,
  upsertGeoDestination,
} from '@/lib/impacto-play/geoguess/storageServer'
import { evaluateGeoPhotoQuality } from '@/lib/impacto-play/geoguess/photoQualityGuard'
import type { GeoDestination } from '@/lib/impacto-play/geoguess/types'

export const dynamic = 'force-dynamic'

const UA = 'ImpactoGeoGuess/1.0 (https://colegioimpacto.edu.br; educational-geography)'

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!
  if (!actor.isStaff) return NextResponse.json({ error: 'Acesso restrito.' }, { status: 403 })

  try {
    const body = await request.json().catch(() => ({}))
    const action = String(body?.action || 'suggest')
    const sb = getAdminClient()

    if (action === 'audit_bank') {
      const dests = await loadAllGeoDestinations(sb)
      const issues: Array<{ id: string; name: string; issue: string }> = []
      const seenNames = new Map<string, string>()
      for (const d of dests) {
        const key = `${d.name.toLowerCase()}|${d.countryCode}`
        if (seenNames.has(key)) {
          issues.push({ id: d.id, name: d.name, issue: `Possível duplicata de "${seenNames.get(key)}".` })
        } else {
          seenNames.set(key, d.id)
        }
        if (!d.imageUrl?.startsWith('https://')) {
          issues.push({ id: d.id, name: d.name, issue: 'URL de imagem ausente ou não-HTTPS.' })
        } else {
          const pq = evaluateGeoPhotoQuality({ url: d.imageUrl, title: d.name })
          if (!pq.ok) {
            issues.push({ id: d.id, name: d.name, issue: `Foto principal suspeita: ${pq.reason || 'fora do contexto geográfico'}.` })
          }
        }
        if (d.imageSecondaryUrl) {
          const pq2 = evaluateGeoPhotoQuality({ url: d.imageSecondaryUrl, title: d.name })
          if (!pq2.ok) {
            issues.push({ id: d.id, name: d.name, issue: `Foto secundária suspeita: ${pq2.reason || 'fora do contexto geográfico'}.` })
          }
        }
        if (Math.abs(d.lat) > 90 || Math.abs(d.lng) > 180) {
          issues.push({ id: d.id, name: d.name, issue: 'Coordenadas fora dos limites geográficos.' })
        }
        if (!d.curiosity || !d.culturalFact || !d.historicalFact) {
          issues.push({ id: d.id, name: d.name, issue: 'Faltam informações pedagógicas no cartão educativo.' })
        }
      }
      return NextResponse.json({ totalDestinations: dests.length, issues })
    }

    // Sugestão inteligente de destino REAL (Wikimedia verificada + enriquecimento Gemini)
    const placeName = String(body?.placeName || '').trim()
    if (!placeName) {
      return NextResponse.json({ error: 'Informe o nome de um lugar real para enriquecer com IA.' }, { status: 400 })
    }

    const cfg = await getImpactoPlayConfig()
    const usage = await getGeoApiUsageSummary(sb)
    if (usage.today.gemini_calls >= cfg.rules.geoguessAiDailyLimit) {
      return NextResponse.json(
        { error: `Limite diário de curadoria IA atingido (${cfg.rules.geoguessAiDailyLimit}/dia).` },
        { status: 429 }
      )
    }

    // 1. Buscar imagem real + coordenadas verificadas na Wikipedia / Wikimedia Commons
    void recordGeoApiUsage('wikimedia_calls', 1)
    const wikiRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(placeName.replace(/\s+/g, '_'))}`,
      { headers: { 'User-Agent': UA } }
    )
    const wikiJson = wikiRes.ok ? await wikiRes.json() : null
    const lat = wikiJson?.coordinates?.lat ?? null
    const lng = wikiJson?.coordinates?.lon ?? null
    const rawThumb = wikiJson?.thumbnail?.source || wikiJson?.originalimage?.source || ''
    let imageUrl = rawThumb ? String(rawThumb).replace(/\/\d+px-/, '/1280px-').split('?')[0] : ''

    if (!imageUrl || typeof lat !== 'number' || typeof lng !== 'number') {
      return NextResponse.json(
        { error: 'Não encontramos fotografia real e coordenadas verificadas na Wikipedia para esse local. Tente o nome em inglês ou busque manualmente na aba Wikimedia.' },
        { status: 404 }
      )
    }

    const leadCheck = evaluateGeoPhotoQuality({
      url: imageUrl,
      title: wikiJson?.title || placeName,
      width: wikiJson?.originalimage?.width ?? null,
      height: wikiJson?.originalimage?.height ?? null,
    })
    if (!leadCheck.ok) {
      let replacementUrl = ''
      let bestScore = -1
      try {
        const imgsRes = await fetch(
          `https://en.wikipedia.org/w/api.php?action=query&format=json&generator=images&gimlimit=15&titles=${encodeURIComponent(wikiJson?.title || placeName)}&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=1280`,
          { headers: { 'User-Agent': UA } }
        )
        if (imgsRes.ok) {
          const imgsJson = await imgsRes.json()
          for (const p of Object.values(imgsJson?.query?.pages || {}) as any[]) {
            const info = p?.imageinfo?.[0]
            if (!info || info.mime !== 'image/jpeg') continue
            const candUrl = String(info.thumburl || info.url || '').split('?')[0]
            if (!candUrl.startsWith('https://')) continue
            const q = evaluateGeoPhotoQuality({
              url: candUrl,
              title: String(p?.title || ''),
              description: String(info.extmetadata?.ImageDescription?.value || '').replace(/<[^>]+>/g, ' '),
              categories: String(info.extmetadata?.Categories?.value || ''),
              objectName: String(info.extmetadata?.ObjectName?.value || ''),
              width: Number(info.width || 0),
              height: Number(info.height || 0),
              mime: info.mime,
            })
            if (q.ok && q.score > bestScore) {
              bestScore = q.score
              replacementUrl = candUrl
            }
          }
        }
      } catch {}

      if (!replacementUrl) {
        return NextResponse.json(
          { error: `A imagem principal da Wikipedia foi rejeitada pelo filtro de qualidade geográfica (${leadCheck.reason || 'fora do contexto'}) e nenhuma foto externa limpa foi encontrada. Escolha outra imagem manualmente na aba Wikimedia.` },
          { status: 422 }
        )
      }
      imageUrl = replacementUrl
    }

    // 2. Enriquecer pistas pedagógicas com Gemini (nunca gera imagem artificial!)
    const apiKey = await getImpactoPlayGeminiApiKey()
    let aiMeta: any = null
    if (apiKey) {
      try {
        const ai = new GoogleGenAI({ apiKey })
        void recordGeoApiUsage('gemini_calls', 1)
        const prompt = `Você é curador pedagógico de Geografia do Colégio Impacto (Brasil).
Retorne APENAS um JSON válido em português para o lugar REAL: "${wikiJson.title || placeName}" (lat ${lat}, lng ${lng}).
Resumo factual: ${String(wikiJson.extract || '').slice(0, 600)}
Formato exato JSON:
{
  "name": "nome em português",
  "city": "cidade",
  "stateRegion": "estado/região ou vazio",
  "country": "país em português",
  "countryCode": "ISO 2 letras",
  "continent": "América do Sul|América do Norte|América Central|Europa|África|Ásia|Oceania|Antártida",
  "difficulty": "easy|medium|hard",
  "segments": ["ef1","ef2","em"],
  "categories": ["monumento","natureza","urbano","cultura"],
  "disciplines": ["geografia","historia","ciencias"],
  "biome": "bioma",
  "climate": "clima",
  "languageName": "idioma",
  "currencyName": "moeda",
  "curiosity": "1 frase curiosa envolvente",
  "culturalFact": "1 frase cultural",
  "historicalFact": "1 frase histórica",
  "environmentalFact": "1 frase ambiental",
  "signClueOriginal": "expressão ou placa curta típica (sem citar o país)",
  "signClueTranslated": "tradução em português"
}`
        const res = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: prompt,
          config: { temperature: 0.2, responseMimeType: 'application/json' },
        })
        aiMeta = JSON.parse(String(res?.text || '{}'))
      } catch {
        aiMeta = null
      }
    }

    const slug = `ai_${String(aiMeta?.countryCode || 'xx').toLowerCase()}_${placeName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').slice(0, 28)}_${Date.now().toString(36).slice(-4)}`

    const draft: GeoDestination = {
      id: slug,
      name: String(aiMeta?.name || wikiJson.title || placeName),
      city: String(aiMeta?.city || wikiJson.title || placeName),
      stateRegion: aiMeta?.stateRegion || undefined,
      country: String(aiMeta?.country || 'Verificar país'),
      countryCode: String(aiMeta?.countryCode || 'BR').toUpperCase().slice(0, 2),
      continent: aiMeta?.continent || 'Europa',
      lat: Number(lat.toFixed(4)),
      lng: Number(lng.toFixed(4)),
      difficulty: aiMeta?.difficulty === 'easy' || aiMeta?.difficulty === 'hard' ? aiMeta.difficulty : 'medium',
      segments: Array.isArray(aiMeta?.segments) ? aiMeta.segments : ['ef2', 'em'],
      categories: Array.isArray(aiMeta?.categories) ? aiMeta.categories : ['monumento'],
      disciplines: Array.isArray(aiMeta?.disciplines) ? aiMeta.disciplines : ['geografia'],
      biome: String(aiMeta?.biome || 'Bioma a revisar'),
      climate: String(aiMeta?.climate || 'Clima a revisar'),
      languageName: String(aiMeta?.languageName || ''),
      currencyName: String(aiMeta?.currencyName || ''),
      curiosity: String(aiMeta?.curiosity || wikiJson.extract || '').slice(0, 260),
      culturalFact: String(aiMeta?.culturalFact || 'Revise antes de publicar.'),
      historicalFact: String(aiMeta?.historicalFact || 'Revise antes de publicar.'),
      environmentalFact: String(aiMeta?.environmentalFact || 'Revise antes de publicar.'),
      signClueOriginal: String(aiMeta?.signClueOriginal || ''),
      signClueTranslated: String(aiMeta?.signClueTranslated || ''),
      imageUrl,
      imageAttribution: 'Wikipedia / Wikimedia Commons',
      imageLicense: 'CC / Public Domain',
      imageSourceUrl: wikiJson?.content_urls?.desktop?.page || '',
      approvalStatus: 'pending_ai',
      isActive: false,
      createdBy: `ia:${actor.displayName}`,
    }

    await upsertGeoDestination(sb, draft)
    return NextResponse.json({
      destination: draft,
      aiUsed: Boolean(aiMeta),
      message: 'Rascunho criado com foto REAL verificada na Wikimedia e salvo na fila de aprovação!',
    })
  } catch (err: any) {
    console.error('[geoguess/admin/ai-curate]', err)
    return NextResponse.json({ error: err?.message || 'Erro na curadoria IA.' }, { status: 500 })
  }
}

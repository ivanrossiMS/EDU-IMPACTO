#!/usr/bin/env node
/**
 * Enriquece expandedLandmarks.ts usando prop=images (NÃO usa CirrusSearch!),
 * adicionando fotos secundárias reais (Rota Alternativa) e fotos históricas reais
 * (Passado & Presente), todas verificadas HTTP 200 image/*.
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const UA = 'ImpactoGeoGuess/1.0 (https://colegioimpacto.edu.br; educational-app)'
const EXPANDED_PATH = path.join(ROOT, 'lib/impacto-play/geoguess/expandedLandmarks.ts')
const SEED_PATH = path.join(ROOT, 'lib/impacto-play/geoguess/destinationsSeed.ts')

const BAD_RE = /\.(svg|png|gif|tif|tiff|webp|pdf)(\/|$|\?)|logo|flag|coat_of_arms|locator|blank|diagram|_map\b|\bmap_of|portrait|headshot|signature|emblem|seal_of|\bicon\b|stamp|coin|poster|blueprint|chart|plaque|commons-logo|wikimedia-logo|edit-clear|question_book|ambox|padlock|crystal_clear|symbol|arrow|compass|red_pog|blue_pog|green_pog|dot\.|location_map|floor_plan|coat\.jpg|crest|bandeira|brasao|_mapa|mapa_|painting|drawing|engraving|sketch|cartoon|bundesarchiv|hitler|nazi|soldiers|troops|battle|dead|corpse|victim/i
const HIST_RE = /(18[5-9]\d|19[0-5]\d|vintage|historic|construction|postcard|photochrom|chromolith|old_|_old|early_|19th|1900s|1910s|1920s|1930s)/i
const GOOD_SEC_RE = /(view|panorama|aerial|sunset|sunrise|night|exterior|facade|skyline|landscape|bridge|cathedral|palace|temple|falls|lake|park|square|castle|beach|mountain|tower|bay|harbou?r|plaza|fjord|canyon|arch|basilica|mosque|ruin|island)/i

function cleanUrl(u) {
  return String(u || '').split('?')[0].trim()
}

function extractWikiTitle(sourceUrl) {
  if (!sourceUrl) return null
  const m = sourceUrl.match(/^https:\/\/(en|pt)\.wikipedia\.org\/wiki\/([^#?]+)/)
  if (!m) return null
  return { lang: m[1], title: decodeURIComponent(m[2]) }
}

async function fetchJson(url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) })
    if (!r.ok) return null
    return await r.json()
  } catch {
    return null
  }
}

async function verifyHttp(url) {
  try {
    let r = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000) })
    if (r.status === 405 || r.status === 403) {
      r = await fetch(url, { method: 'GET', headers: { 'User-Agent': UA, Range: 'bytes=0-1023' }, signal: AbortSignal.timeout(6000) })
    }
    const ct = String(r.headers.get('content-type') || '').toLowerCase()
    return r.ok && ct.startsWith('image/')
  } catch {
    return false
  }
}

async function getArticleImageFiles(lang, title) {
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&prop=images&imlimit=60&titles=${encodeURIComponent(title)}`
  const j = await fetchJson(url)
  const page = Object.values(j?.query?.pages || {})[0]
  const imgs = Array.isArray(page?.images) ? page.images : []
  return imgs
    .map(i => String(i.title || ''))
    .filter(t => /\.(jpe?g)$/i.test(t) && !BAD_RE.test(t))
}

async function resolveFileInfos(lang, fileTitles) {
  if (!fileTitles.length) return []
  const chunk = fileTitles.slice(0, 15)
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1280&titles=${encodeURIComponent(chunk.join('|'))}`
  const j = await fetchJson(url)
  const pages = Object.values(j?.query?.pages || {})
  return pages
    .map(p => {
      const info = p?.imageinfo?.[0]
      if (!info || !String(info.mime || '').startsWith('image/jpeg')) return null
      const u = cleanUrl(info.thumburl || info.url || '')
      if (!u.startsWith('https://') || BAD_RE.test(u)) return null
      if ((info.width || 0) < 550) return null
      if ((info.height || 0) > (info.width || 1) * 1.15) return null
      return { title: String(p.title || ''), url: u, width: info.width, height: info.height }
    })
    .filter(Boolean)
}

async function runPool(items, concurrency, fn) {
  let i = 0
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (i < items.length) {
        const idx = i++
        await fn(items[idx], idx)
      }
    })
  )
}

async function main() {
  const src = fs.readFileSync(EXPANDED_PATH, 'utf8')
  const jsonStart = src.indexOf('= [') + 2
  const dests = JSON.parse(src.slice(jsonStart).trim())

  const seedSrc = fs.readFileSync(SEED_PATH, 'utf8')
  const usedUrls = new Set()
  const uRe = /"image(?:Secondary|Historical)?Url":\s*"([^"]+)"/g
  let m
  while ((m = uRe.exec(seedSrc))) usedUrls.add(cleanUrl(m[1]))
  for (const d of dests) {
    if (d.imageUrl) usedUrls.add(cleanUrl(d.imageUrl))
    if (d.imageSecondaryUrl) usedUrls.add(cleanUrl(d.imageSecondaryUrl))
    if (d.imageHistoricalUrl) usedUrls.add(cleanUrl(d.imageHistoricalUrl))
  }

  let addedHist = 0
  let addedSec = 0

  // 1. Buscar fotos históricas em destinos históricos sem imageHistoricalUrl
  const histPool = dests.filter(d =>
    !d.imageHistoricalUrl &&
    (d.categories?.includes('historico') || d.categories?.includes('monumento')) &&
    extractWikiTitle(d.imageSourceUrl)
  )
  console.log(`Escaneando ${histPool.length} artigos para fotos históricas e secundárias...`)

  await runPool(histPool.slice(0, 140), 8, async d => {
    const wt = extractWikiTitle(d.imageSourceUrl)
    if (!wt) return
    const files = await getArticleImageFiles(wt.lang, wt.title)
    if (!files.length) return

    const histFiles = files.filter(f => HIST_RE.test(f))
    if (histFiles.length > 0 && addedHist < 24) {
      const infos = await resolveFileInfos(wt.lang, histFiles)
      for (const inf of infos) {
        if (usedUrls.has(inf.url)) continue
        const ok = await verifyHttp(inf.url)
        if (!ok) continue
        const yrMatch = inf.title.match(/\b(18[5-9]\d|19[0-5]\d)\b/)
        d.imageHistoricalUrl = inf.url
        d.imageHistoricalYear = yrMatch ? Number(yrMatch[1]) : 1910
        usedUrls.add(inf.url)
        addedHist++
        break
      }
    }

    if (!d.imageSecondaryUrl && addedSec < 75) {
      const secFiles = files.filter(f => !HIST_RE.test(f) && GOOD_SEC_RE.test(f)).slice(0, 6)
      if (secFiles.length > 0) {
        const infos = await resolveFileInfos(wt.lang, secFiles)
        for (const inf of infos) {
          if (usedUrls.has(inf.url)) continue
          const ok = await verifyHttp(inf.url)
          if (!ok) continue
          d.imageSecondaryUrl = inf.url
          usedUrls.add(inf.url)
          addedSec++
          break
        }
      }
    }
  })

  // Se ainda faltar foto histórica, testar mais um lote dos demais
  if (addedHist < 16) {
    const extraHist = histPool.slice(140)
    await runPool(extraHist, 8, async d => {
      if (addedHist >= 24) return
      const wt = extractWikiTitle(d.imageSourceUrl)
      if (!wt) return
      const files = await getArticleImageFiles(wt.lang, wt.title)
      const histFiles = files.filter(f => HIST_RE.test(f))
      if (!histFiles.length) return
      const infos = await resolveFileInfos(wt.lang, histFiles)
      for (const inf of infos) {
        if (usedUrls.has(inf.url)) continue
        if (!(await verifyHttp(inf.url))) continue
        const yrMatch = inf.title.match(/\b(18[5-9]\d|19[0-5]\d)\b/)
        d.imageHistoricalUrl = inf.url
        d.imageHistoricalYear = yrMatch ? Number(yrMatch[1]) : 1910
        usedUrls.add(inf.url)
        addedHist++
        break
      }
    })
  }

  // E mais fotos secundárias se quiser chegar perto de 120+ totais
  if (addedSec < 50) {
    const secExtra = dests.filter(d => !d.imageSecondaryUrl && extractWikiTitle(d.imageSourceUrl)).slice(0, 60)
    await runPool(secExtra, 8, async d => {
      if (addedSec >= 60) return
      const wt = extractWikiTitle(d.imageSourceUrl)
      if (!wt) return
      const files = await getArticleImageFiles(wt.lang, wt.title)
      const infos = await resolveFileInfos(wt.lang, files.filter(f => !HIST_RE.test(f) && GOOD_SEC_RE.test(f)).slice(0, 5))
      for (const inf of infos) {
        if (usedUrls.has(inf.url)) continue
        if (!(await verifyHttp(inf.url))) continue
        d.imageSecondaryUrl = inf.url
        usedUrls.add(inf.url)
        addedSec++
        break
      }
    })
  }

  const header = `// AUTO-GERADO por scripts/build-geoguess-landmarks.mjs — não editar manualmente.\n// Todos os destinos abaixo têm fotos reais verificadas na Wikipedia / Wikimedia Commons.\nimport type { GeoDestination } from './types'\n\nexport const EXPANDED_GEOGUESS_DESTINATIONS: GeoDestination[] = `
  fs.writeFileSync(EXPANDED_PATH, header + JSON.stringify(dests, null, 2) + '\n', 'utf8')

  const totalHist = dests.filter(d => d.imageHistoricalUrl).length
  const totalSec = dests.filter(d => d.imageSecondaryUrl).length
  console.log(`Enriquecimento concluído!`)
  console.log(`+ Histórico novos: ${addedHist} (total expanded: ${totalHist}; +9 base = ${totalHist + 9})`)
  console.log(`+ Secundário novos: ${addedSec} (total expanded: ${totalSec}; +43 base = ${totalSec + 43})`)
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})

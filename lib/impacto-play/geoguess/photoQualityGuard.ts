export interface GeoPhotoQualityInput {
  url?: string | null
  title?: string | null
  description?: string | null
  categories?: string | null
  objectName?: string | null
  width?: number | null
  height?: number | null
  mime?: string | null
  allowHistorical?: boolean
}

export interface GeoPhotoQualityResult {
  ok: boolean
  score: number
  reason?: string
}

const SAFE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/webp', 'image/png'])

const WIKI_MAINTENANCE_CAT_RE = new RegExp(
  [
    'files with coordinates[^|]*',
    'pages with maps[^|]*',
    'images with annotations[^|]*',
    'self-published work[^|]*',
    'taken with [^|]*',
    'flickr images reviewed[^|]*',
    'media missing[^|]*',
    'cc-by[^|]*',
    'pd-[^|]*',
    'license migration[^|]*',
    'items with vrts[^|]*',
    'photographs taken on [^|]*',
    'images from [^|]*campaign[^|]*',
    'uploaded via [^|]*',
    'files from external sources[^|]*',
    'attribution only license[^|]*',
    'information field template[^|]*',
    'unsupported[^|]*',
    'fop-[^|]*',
    'wiki loves monuments[^|]*',
    'wiki loves earth[^|]*',
  ].join('|'),
  'gi'
)

const ARCHITECTURAL_CONCERT_HALL_RE = /(?:walt[_\s-]+disney[_\s-]+concert[_\s-]+hall|concert[_\s-]+hall|philharmoni[ce]|opera[_\s-]+house|symphony[_\s-]+hall)/gi

const PEOPLE_EVENTS_RE = /(?:red[_\s-]+velvet|(?<![a-z])k-?pop(?![a-z])|girl[_\s-]+group|boy[_\s-]+band|happy[_\s-]+concert|brit[_\s-]+awards|red[_\s-]+carpet|prime[_\s-]+minister|barack[_\s-]+obama|xi[_\s-]+jinping|negociaciones|press[_\s-]+conference|(?<![a-z])interviews?(?![a-z])|interviews[_\s-]+in|(?<![a-z])selfies?(?![a-z])|portraits?[_\s-]+of|(?<![a-z])singers?(?![a-z])|(?<![a-z])vocalists?(?![a-z])|(?<![a-z])musicians?(?![a-z])|(?<![a-z])celebrities(?![a-z])|(?<![a-z])actors?(?![a-z])|(?<![a-z])actresses?(?![a-z])|(?<![a-z])politicians?(?![a-z])|awards?[_\s-]+ceremon(?:y|ies)|opening[_\s-]+ceremon(?:y|ies)|protest[_\s-]+march|(?<![a-z])protests?(?![a-z])|(?<![a-z])demonstrations?(?![a-z])|(?<![a-z])funerals?(?![a-z])|memorial[_\s-]+service|mandela-memorial|(?<![a-z])cremations?(?![a-z])|cortejo[_\s-]+do[_\s-]+imperador|mulher[_\s-]+lava[_\s-]+roupa|service[_\s-]+in[_\s-]+brazil|barlaugsaltini|(?<![a-z])festivals?(?![a-z])|(?<![a-z])concert(?![a-z]))/i

const NON_PHOTO_GRAPHICS_RE = /(?:pins\.tourism|artist'?s?[_\s-]+rendering|architectural[_\s-]+rendering|3d[_\s-]+rendering|3d[_\s-]+model|(?<![a-z])miniaturk(?![a-z])|miniature[_\s-]+model|ludwig[_\s-]+passini|starry[_\s-]+night[_\s-]+over|(?<![a-z])paintings?(?![a-z])|(?<![a-z])drawings?(?![a-z])|(?<![a-z])illustrations?(?![a-z])|(?<![a-z])engravings?(?![a-z])|(?<![a-z])cartoons?(?![a-z])|(?<![a-z])anime(?![a-z])|(?<![a-z])manga(?![a-z])|(?<![a-z])comics?(?![a-z])|(?<![a-z])posters?(?![a-z])|(?<![a-z])flyers?(?![a-z])|(?<![a-z])brochures?(?![a-z])|(?<![a-z])tickets?(?![a-z])|(?<![a-z])logos?(?![a-z])|coat[_\s-]+of[_\s-]+arms|(?<![a-z])flag[_\s-]+of(?![a-z])|(?<![a-z])map[_\s-]+of(?![a-z])|admiralty[_\s-]+chart|(?<![a-z])diagrams?(?![a-z])|floor[_\s-]*plans?|(?<![a-z])locators?(?![a-z])|(?<![a-z])charts?(?![a-z])|(?<![a-z])stamps?(?![a-z])|(?<![a-z])banknotes?(?![a-z])|(?<![a-z])passports?(?![a-z])|(?<![a-z])documents?(?![a-z])|(?<![a-z])screenshots?(?![a-z])|(?<![a-z])plaques?(?![a-z])|(?<![a-z])tombstones?(?![a-z])|(?<![a-z])gravestones?(?![a-z])|(?<![a-z])skeletons?(?![a-z])|(?<![a-z])fossils?(?![a-z])|(?<![a-z])mummies(?![a-z])|millau[_\s-]+trac[eé])/i

const OFF_TOPIC_OBJECTS_RE = /(?:porsche[_\s-]+356|healey[_\s-]+silverstone|stock[_\s-]*car|race[_\s-]+car|space[_\s-]+shuttle.*launching|rocket[_\s-]+launch|tuned[_\s-]+mass[_\s-]+damper|iguane[_\s-]+des[_\s-]+fidji|(?<![a-z])iguanas?(?![a-z])|mountain[_\s-]+goat|lobo[_\s-]+marino|sea[_\s-]+lion|cole[cç][aã]o[_\s-]+de[_\s-]+peixes|(?<![a-z])zebras?(?![a-z])|polar[_\s-]+bear|ad[eé]lie[_\s-]+penguins|(?<![a-z])food(?![a-z])|(?<![a-z])dish(?:es)?(?![a-z])|(?<![a-z])pizza(?![a-z])|(?<![a-z])burgers?(?![a-z])|(?<![a-z])ramen(?![a-z])|(?<![a-z])sushi(?![a-z])|(?<![a-z])cakes?(?![a-z])|(?<![a-z])restrooms?(?![a-z])|(?<![a-z])toilets?(?![a-z])|(?<![a-z])bedrooms?(?![a-z])|(?<![a-z])bathrooms?(?![a-z])|(?<![a-z])kitchens?(?![a-z])|(?<![a-z])elevators?(?![a-z])|(?<![a-z])basements?(?![a-z])|(?<![a-z])garages?(?![a-z])|(?<![a-z])indoors?(?![a-z])|interior[_\s-]+room|(?<![a-z])graffiti(?![a-z])|(?<![a-z])murals?(?![a-z])|antigua[_\s-]+linea[_\s-]+de[_\s-]+madrid|into[_\s-]+the[_\s-]+jaws[_\s-]+of[_\s-]+death|morar[_\s-]+bay|bay[_\s-]+adelaide[_\s-]+centre|restaurante[_\s-]+the[_\s-]+swan|napoli[_\s-]+-[_\s-]+maschio[_\s-]+angioino|cambridge[_\s-]+-[_\s-]+st[_\s-]+john[_\s-]+college|cidade[_\s-]+de[_\s-]+nobres|dedo[_\s-]+de[_\s-]+deus)/i

const HISTORICAL_ERA_RE = /(?:bundesarchiv[_\s-]+dh[_\s-]+2|germany[_\s-]+\(1883\)|telluride[_\s-]+colorado[_\s-]+1940|scotland-staffa-fingals-cave-1900)/i

const POSITIVE_GEO_PATTERNS: RegExp[] = [
  /\b(?:exterior|facade|fachada)\b/i,
  /\b(?:panorama|panorâmica|panoramica|aerial|aérea|aerea|drone|skyline)\b/i,
  /\b(?:landscape|paisagem|cityscape|view of|views of|vista)\b/i,
  /\b(?:architecture|arquitetura|buildings?|streets?|squares?|praça|praca|bridges?|ponte)\b/i,
  /\b(?:stadium|estádio|estadio|arena|castle|castelo|cathedral|catedral|church|igreja|temple|templo|palace|palácio|palacio|ruins|ruínas|ruinas)\b/i,
  /\b(?:park|parque|beach|praia|mountain|montanha|glacier|geleira|cave|caverna|canyon|cânion|canion|waterfall|cachoeira|cataratas|volcano|vulcão|vulcao|lake|lago|harbou?r)\b/i,
]

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

function extractFilename(rawUrl: string): string {
  const clean = safeDecode(rawUrl.split('?')[0].split('#')[0])
  const lastSlash = clean.lastIndexOf('/')
  return lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean
}

function cleanCategories(rawCats: string): string {
  return rawCats.replace(WIKI_MAINTENANCE_CAT_RE, ' ').replace(/\|+/g, ' ').replace(/\s+/g, ' ').trim()
}

export function evaluateGeoPhotoQuality(input: GeoPhotoQualityInput): GeoPhotoQualityResult {
  const rawUrl = String(input.url || '').trim()
  const filename = rawUrl ? extractFilename(rawUrl) : ''
  const title = safeDecode(String(input.title || '')).trim()
  const description = String(input.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  const objectName = String(input.objectName || '').replace(/<[^>]+>/g, ' ').trim()
  const categories = cleanCategories(String(input.categories || ''))

  // 1. MIME guard
  if (input.mime) {
    const mimeBase = String(input.mime).split(';')[0].trim().toLowerCase()
    if (!SAFE_MIMES.has(mimeBase)) {
      return { ok: false, score: 0, reason: `Formato não suportado para fotografia: ${mimeBase}` }
    }
  }

  // 2. Dimension / aspect-ratio guard (reject tiny thumbs and portrait shots)
  const w = typeof input.width === 'number' && Number.isFinite(input.width) ? input.width : null
  const h = typeof input.height === 'number' && Number.isFinite(input.height) ? input.height : null
  if (w !== null && h !== null && w > 0 && h > 0) {
    if (w < 750 || h < 420) {
      return { ok: false, score: 0, reason: `Resolução insuficiente (${w}x${h})` }
    }
    if (w < h * 0.95) {
      return { ok: false, score: 0, reason: `Orientação vertical inadequada (${w}x${h})` }
    }
  }

  // 3. Broken/low-res filename markers (allow Wikimedia's `\d+px-thumbnail.jpg` for long names)
  if (filename) {
    const isBareThumb = /^thumbnail\.jpg$/i.test(filename)
    if (
      isBareThumb ||
      /landsat-tn/i.test(filename) ||
      /\.svg(?:\.png|\.jpg)?$/i.test(filename) ||
      /wellcome[_\s-]+l00/i.test(filename)
    ) {
      return { ok: false, score: 0, reason: `Arquivo de baixa qualidade ou gráfico: ${filename}` }
    }
  }

  // Combine searchable text fields
  const rawCombined = [filename, title, objectName, categories, description].filter(Boolean).join(' | ')
  // Mask out safe architectural "concert hall" phrases before running PEOPLE_EVENTS_RE
  const combinedForPeopleCheck = rawCombined.replace(ARCHITECTURAL_CONCERT_HALL_RE, ' ')

  if (PEOPLE_EVENTS_RE.test(combinedForPeopleCheck)) {
    const m = combinedForPeopleCheck.match(PEOPLE_EVENTS_RE)
    return { ok: false, score: 0, reason: `Foto de pessoa, evento ou show fora do contexto geográfico (${m?.[0] || 'evento'})` }
  }

  if (NON_PHOTO_GRAPHICS_RE.test(rawCombined)) {
    const m = rawCombined.match(NON_PHOTO_GRAPHICS_RE)
    return { ok: false, score: 0, reason: `Imagem não fotográfica, objeto, mapa ou renderização (${m?.[0] || 'gráfico'})` }
  }

  if (OFF_TOPIC_OBJECTS_RE.test(rawCombined)) {
    const m = rawCombined.match(OFF_TOPIC_OBJECTS_RE)
    return { ok: false, score: 0, reason: `Conteúdo fora do escopo geográfico (${m?.[0] || 'objeto'})` }
  }

  if (!input.allowHistorical && HISTORICAL_ERA_RE.test(rawCombined)) {
    const m = rawCombined.match(HISTORICAL_ERA_RE)
    return { ok: false, score: 0, reason: `Registro histórico em modo contemporâneo (${m?.[0] || 'arquivo'})` }
  }

  // 4. Positive geographic quality scoring
  let score = 50
  let bonus = 0
  for (const re of POSITIVE_GEO_PATTERNS) {
    if (re.test(rawCombined)) {
      bonus += 15
      if (bonus >= 45) break
    }
  }
  score += bonus

  if (w !== null && w >= 1600) {
    score += 10
  }

  // Penalize ambiguous indoor shots unless iconic architecture/panorama words appear
  if (
    /\b(?:interior|lobby|room|hall|museum|museu)\b/i.test(rawCombined) &&
    !/\b(?:exterior|facade|aerial|panorama|skyline|castle|cathedral|palace|oper|gallery|galerie)\b/i.test(rawCombined)
  ) {
    score -= 15
  }

  return { ok: true, score: Math.max(1, Math.min(100, score)) }
}

export function isSafeGeoPhotoUrl(
  url: string | null | undefined,
  opts?: { allowHistorical?: boolean }
): boolean {
  const clean = typeof url === 'string' ? url.trim() : ''
  if (!clean || !clean.startsWith('https://')) return false
  return evaluateGeoPhotoQuality({ url: clean, allowHistorical: opts?.allowHistorical }).ok
}

export function isSafeGeoDestinationPhoto(dest: {
  imageUrl?: string | null
  name?: string | null
  isHistoricalMode?: boolean
}): boolean {
  const url = typeof dest?.imageUrl === 'string' ? dest.imageUrl.trim() : ''
  if (!url || !url.startsWith('https://')) return false
  return evaluateGeoPhotoQuality({
    url,
    title: dest?.name || null,
    allowHistorical: dest?.isHistoricalMode,
  }).ok
}

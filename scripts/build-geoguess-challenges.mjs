#!/usr/bin/env node
/**
 * Gera e verifica o acervo dos 45 novos Desafios Temáticos do Impacto - Geo.
 * - Valida 100% das chaves de EXISTING_DESTINATION_CHALLENGE_TAGS contra os 524 destinos base
 * - Busca fotos REAIS e coordenadas verificadas na API MediaWiki (EN/PT) + Wikimedia Commons
 * - Rejeita SVGs, PNGs, mapas, diagramas de pista, logos, bandeiras, retratos e URLs duplicadas
 * - Valida HTTP 200 + content-type: image/* em paralelo com retry/backoff
 * - Escreve:
 *   1) lib/impacto-play/geoguess/challengeLandmarks.ts
 *   2) lib/impacto-play/geoguess/countryIndex.ts (total combinado: base + expanded + challenges)
 * - Verifica que TODOS os 45 desafios atingem >= 15 destinos (e maravilhas_mundo === 14!)
 */

import fs from 'node:fs'
import path from 'node:path'
import { EXISTING_DESTINATION_CHALLENGE_TAGS } from './data/challenges-existing-tags.mjs'
import { CHALLENGES_NATUREZA } from './data/challenges-natureza.mjs'
import { CHALLENGES_ARQUITETURA } from './data/challenges-arquitetura.mjs'
import { CHALLENGES_ESPORTES } from './data/challenges-esportes.mjs'
import { CHALLENGES_CULTURA_LAZER } from './data/challenges-cultura-lazer.mjs'

const ROOT = process.cwd()
const UA = 'ImpactoGeoGuess/1.0 (https://colegioimpacto.edu.br; educational-app)'

const CHALLENGE_TAGS = [
  'praias_paradisiacas', 'ilhas_mundo', 'vulcoes', 'montanhas_famosas', 'cachoeiras',
  'desertos', 'lagos_rios', 'florestas_tropicais', 'cavernas', 'parques_nacionais',
  'geleiras', 'dunas', 'maravilhas_naturais',
  'torres_famosas', 'pontes_famosas', 'arranha_ceus', 'monumentos_historicos', 'castelos',
  'palacios', 'catedrais_igrejas', 'templos_religiosos', 'pracas_famosas', 'museus',
  'piramides', 'patrimonios_unesco', 'maravilhas_mundo',
  'estadios_futebol', 'estadios_olimpicos', 'autodromos_f1', 'arenas_esportivas',
  'quadras_tenis', 'estadios_copa', 'centros_esportivos',
  'shoppings', 'parques_diversoes', 'parques_aquaticos', 'cenarios_filmes',
  'locais_historicos', 'universidades_famosas', 'zoologicos', 'aquarios', 'teatros',
  'restaurantes_iconicos', 'mercados_tradicionais', 'acontecimentos_historicos',
]

const BAD_IMG_RE = /\.(svg|png|gif|tif|tiff|webp|pdf)(\/|$|\?)|logo|flag_of|coat_of_arms|locator|blank|diagram|_map\b|\bmap_of|track_map|circuit_map|circuit_layout|layout\.|floorplan|floor_plan|\/wikipedia\/en\/|portrait|headshot|signature|emblem|seal_of|\bicon\b|stamp|coin|poster|blueprint|chart|plaque|painting_of|book_cover|coat\.jpg|crest|bandeira|brasao|_mapa|mapa_|route_map|location_map|seating_chart|schema|vector/i

const COUNTRY_PROFILES = {
  BR: { name: 'Brasil', continent: 'América do Sul', lang: 'Português', curr: 'Real (BRL)', biome: 'Diverso (Mata Atlântica / Cerrado / Amazônia)', climate: 'Tropical / Subtropical', signO: 'PARE • Sentido Obrigatório • Área Preservada', signT: 'Sinalização viária em língua portuguesa com padrão sul-americano.' },
  AR: { name: 'Argentina', continent: 'América do Sul', lang: 'Espanhol', curr: 'Peso Argentino (ARS)', biome: 'Pampa / Estepe Patagônica', climate: 'Temperado / Frio', signO: 'PARE • Avenida • Parada', signT: 'Placa urbana em espanhol do Cone Sul.' },
  CL: { name: 'Chile', continent: 'América do Sul', lang: 'Espanhol', curr: 'Peso Chileno (CLP)', biome: 'Andino / Desértico / Temperado', climate: 'Diverso (Árido a Frio)', signO: 'CEDA EL PASO • Ruta', signT: 'Sinalização rodoviária andina em espanhol.' },
  PE: { name: 'Peru', continent: 'América do Sul', lang: 'Espanhol / Quéchua', curr: 'Sol (PEN)', biome: 'Andes / Deserto Costeiro', climate: 'Árido / Andino', signO: 'PARE • Mirador • Plaza de Armas', signT: 'Sinalização em espanhol próxima a sítios andinos.' },
  CO: { name: 'Colômbia', continent: 'América do Sul', lang: 'Espanhol', curr: 'Peso Colombiano (COP)', biome: 'Andino / Floresta Tropical', climate: 'Tropical de Altitude', signO: 'PARE • Carrera / Calle', signT: 'Sistema urbano de ruas numeradas em espanhol.' },
  EC: { name: 'Equador', continent: 'América do Sul', lang: 'Espanhol', curr: 'Dólar Americano (USD)', biome: 'Andes / Equatorial', climate: 'Equatorial de Altitude', signO: 'PARE • Parque Nacional', signT: 'Sinalização em espanhol próxima à Linha do Equador.' },
  BO: { name: 'Bolívia', continent: 'América do Sul', lang: 'Espanhol / Aimará / Quéchua', curr: 'Boliviano (BOB)', biome: 'Altiplano Andino', climate: 'Frio de Altitude / Semiárido', signO: 'ALTO • Mirador', signT: 'Placa viária de grande altitude em espanhol.' },
  UY: { name: 'Uruguai', continent: 'América do Sul', lang: 'Espanhol', curr: 'Peso Uruguaio (UYU)', biome: 'Pampa / Costeiro', climate: 'Subtropical Úmido', signO: 'PARE • Rambla • Ruta', signT: 'Sinalização costeira em espanhol platino.' },
  VE: { name: 'Venezuela', continent: 'América do Sul', lang: 'Espanhol', curr: 'Bolívar (VES)', biome: 'Savana / Tepuis / Floresta', climate: 'Tropical', signO: 'PARE • Salto • Parque', signT: 'Sinalização de parque natural em espanhol caribenho.' },
  GY: { name: 'Guiana', continent: 'América do Sul', lang: 'Inglês', curr: 'Dólar Guianense (GYD)', biome: 'Floresta Tropical', climate: 'Equatorial Úmido', signO: 'STOP • Falls Trail • Keep Left', signT: 'Sinalização em inglês com trânsito pela mão esquerda.' },
  US: { name: 'Estados Unidos', continent: 'América do Norte', lang: 'Inglês', curr: 'Dólar Americano (USD)', biome: 'Temperado / Desértico / Subtropical', climate: 'Continental / Variado', signO: 'STOP • ONE WAY • 35 MPH', signT: 'Placa de trânsito em inglês usando milhas por hora.' },
  CA: { name: 'Canadá', continent: 'América do Norte', lang: 'Inglês / Francês', curr: 'Dólar Canadense (CAD)', biome: 'Floresta Boreal / Rochosas', climate: 'Continental Frio / Temperado', signO: 'STOP / ARRÊT • 50 KM/H', signT: 'Sinalização bilíngue com sistema métrico.' },
  MX: { name: 'México', continent: 'América do Norte', lang: 'Espanhol', curr: 'Peso Mexicano (MXN)', biome: 'Planalto / Tropical / Semiárido', climate: 'Tropical / Subtropical', signO: 'ALTO • Zona Arqueológica', signT: 'Placa viária octogonal em espanhol.' },
  CR: { name: 'Costa Rica', continent: 'América Central', lang: 'Espanhol', curr: 'Colón (CRC)', biome: 'Floresta Nublada / Tropical', climate: 'Tropical Úmido', signO: 'ALTO • Reserva Biológica', signT: 'Sinalização ecológica em espanhol centro-americano.' },
  CU: { name: 'Cuba', continent: 'América Central', lang: 'Espanhol', curr: 'Peso Cubano (CUP)', biome: 'Tropical Insular', climate: 'Tropical', signO: 'PARE • Plaza Mayor', signT: 'Placa colonial em espanhol insular.' },
  PR: { name: 'Porto Rico', continent: 'América Central', lang: 'Espanhol / Inglês', curr: 'Dólar Americano (USD)', biome: 'Tropical Insular', climate: 'Tropical', signO: 'PARE • Calle • Old Town', signT: 'Sinalização bilíngue espanhol/inglês.' },
  FR: { name: 'França', continent: 'Europa', lang: 'Francês', curr: 'Euro (EUR)', biome: 'Floresta Temperada', climate: 'Oceânico / Temperado', signO: 'ARRÊT • Sens Interdit • Sortie', signT: 'Placa viária em língua francesa.' },
  IT: { name: 'Itália', continent: 'Europa', lang: 'Italiano', curr: 'Euro (EUR)', biome: 'Mediterrâneo / Alpino', climate: 'Mediterrâneo / Temperado', signO: 'STOP • Senso Unico • Piazza', signT: 'Placa de centro histórico em italiano.' },
  ES: { name: 'Espanha', continent: 'Europa', lang: 'Espanhol', curr: 'Euro (EUR)', biome: 'Mediterrâneo / Semiárido', climate: 'Mediterrâneo', signO: 'STOP • Ceda el Paso • Plaza', signT: 'Placa de pedestres em espanhol europeu.' },
  PT: { name: 'Portugal', continent: 'Europa', lang: 'Português', curr: 'Euro (EUR)', biome: 'Mediterrâneo Atlântico', climate: 'Mediterrâneo', signO: 'STOP • Passadeira • Miradouro', signT: 'Placa em português europeu.' },
  GB: { name: 'Reino Unido', continent: 'Europa', lang: 'Inglês', curr: 'Libra Esterlina (GBP)', biome: 'Campos Verdes / Temperado', climate: 'Oceânico Úmido', signO: 'GIVE WAY • LOOK RIGHT • MPH', signT: 'Trânsito pela esquerda com velocidade em milhas.' },
  IE: { name: 'Irlanda', continent: 'Europa', lang: 'Inglês / Irlandês', curr: 'Euro (EUR)', biome: 'Pradarias Verdes / Costeiro', climate: 'Oceânico Úmido', signO: 'SLOW / GO MALL • Exit', signT: 'Placa bilíngue em inglês e gaélico.' },
  DE: { name: 'Alemanha', continent: 'Europa', lang: 'Alemão', curr: 'Euro (EUR)', biome: 'Floresta Temperada', climate: 'Temperado Oceânico', signO: 'Einbahnstraße • Ausgang', signT: 'Placa em alemão com a letra característica "ß".' },
  NL: { name: 'Países Baixos', continent: 'Europa', lang: 'Neerlandês', curr: 'Euro (EUR)', biome: 'Planície Costeira / Pôlderes', climate: 'Oceânico Temperado', signO: 'FIETSPAD • Centrum', signT: 'Placa de ciclovia prioritária em neerlandês.' },
  BE: { name: 'Bélgica', continent: 'Europa', lang: 'Francês / Neerlandês', curr: 'Euro (EUR)', biome: 'Floresta Temperada', climate: 'Oceânico Temperado', signO: 'CENTRE / CENTRUM • UIT', signT: 'Sinalização bilíngue da Europa Ocidental.' },
  CH: { name: 'Suíça', continent: 'Europa', lang: 'Alemão / Francês / Italiano', curr: 'Franco Suíço (CHF)', biome: 'Alpino', climate: 'Continental Alpino', signO: 'Ausfahrt / Sortie • 50 km/h', signT: 'Sinalização alpina multilíngue.' },
  AT: { name: 'Áustria', continent: 'Europa', lang: 'Alemão', curr: 'Euro (EUR)', biome: 'Alpino / Temperado', climate: 'Continental Alpino', signO: 'Haltestelle • Ausgang', signT: 'Placa em alemão alpino.' },
  MC: { name: 'Mônaco', continent: 'Europa', lang: 'Francês', curr: 'Euro (EUR)', biome: 'Costeiro Mediterrâneo', climate: 'Mediterrâneo', signO: 'Port • Circuit • Sortie', signT: 'Placa costeira em francês junto ao Mediterrâneo.' },
  IS: { name: 'Islândia', continent: 'Europa', lang: 'Islandês', curr: 'Coroa Islandesa (ISK)', biome: 'Tundra / Vulcânico', climate: 'Subpolar Oceânico', signO: 'STÖÐVA • Bílastæði', signT: 'Placa nórdica com letras ð, þ e æ.' },
  NO: { name: 'Noruega', continent: 'Europa', lang: 'Norueguês', curr: 'Coroa Norueguesa (NOK)', biome: 'Fiordes / Boreal', climate: 'Oceânico Frio / Subártico', signO: 'Vikeplikt • Parkering', signT: 'Placa escandinava com letras ø, æ e å.' },
  SE: { name: 'Suécia', continent: 'Europa', lang: 'Sueco', curr: 'Coroa Sueca (SEK)', biome: 'Taiga / Boreal', climate: 'Temperado Frio / Subártico', signO: 'Gångfartsområde • Ej infart', signT: 'Placa nórdica com vogais å, ä e ö.' },
  DK: { name: 'Dinamarca', continent: 'Europa', lang: 'Dinamarquês', curr: 'Coroa Dinamarquesa (DKK)', biome: 'Planície Costeira', climate: 'Oceânico Temperado', signO: 'Vigepligt • Cykelsti', signT: 'Placa nórdica de ciclovias e canais.' },
  CZ: { name: 'Tchéquia', continent: 'Europa', lang: 'Tcheco', curr: 'Coroa Tcheca (CZK)', biome: 'Floresta Temperada', climate: 'Continental Temperado', signO: 'POZOR • Náměstí • Východ', signT: 'Placa eslava com acentos č, ř e š.' },
  HU: { name: 'Hungria', continent: 'Europa', lang: 'Húngaro', curr: 'Forint (HUF)', biome: 'Planície Panônica', climate: 'Continental', signO: 'ÁLLJ • Tér • Kijárat', signT: 'Placa com vogais acentuadas longas (á, é, ő).' },
  SI: { name: 'Eslovênia', continent: 'Europa', lang: 'Esloveno', curr: 'Euro (EUR)', biome: 'Alpino / Floresta Temperada', climate: 'Alpino / Temperado', signO: 'STOP • Jezero • Izhod', signT: 'Placa alpina eslava.' },
  GR: { name: 'Grécia', continent: 'Europa', lang: 'Grego', curr: 'Euro (EUR)', biome: 'Mediterrâneo / Ilhas', climate: 'Mediterrâneo Quente', signO: 'ΣΤΟΠ • ΟΔΟΣ • ΕΞΟΔΟΣ', signT: 'Sinalização em alfabeto grego clássico.' },
  RU: { name: 'Rússia', continent: 'Europa', lang: 'Russo', curr: 'Rublo Russo (RUB)', biome: 'Taiga / Estepe / Tundra', climate: 'Continental Frio', signO: 'СТОП • Площадь • Выход', signT: 'Sinalização em alfabeto cirílico.' },
  JP: { name: 'Japão', continent: 'Ásia', lang: 'Japonês', curr: 'Iene (JPY)', biome: 'Floresta Temperada / Vulcânica', climate: 'Subtropical / Temperado', signO: '止まれ • 出口 • 入口', signT: 'Placa triangular vermelha em kanji/hiragana.' },
  CN: { name: 'China', continent: 'Ásia', lang: 'Mandarim', curr: 'Yuan (CNY)', biome: 'Diverso (Planícies / Montanhas / Desertos)', climate: 'Continental / Subtropical', signO: '停 • 出口 • 禁止通行', signT: 'Ideogramas chineses simplificados em sinalização viária.' },
  KR: { name: 'Coreia do Sul', continent: 'Ásia', lang: 'Coreano', curr: 'Won (KRW)', biome: 'Floresta Temperada Montanhosa', climate: 'Continental Monçônico', signO: '정지 • 출구 • 입구', signT: 'Escrita geométrica Hangul em placas urbanas.' },
  IN: { name: 'Índia', continent: 'Ásia', lang: 'Hindi / Inglês', curr: 'Rúpia Indiana (INR)', biome: 'Diverso (Deserto / Planície / Tropical)', climate: 'Tropical / Monçônico', signO: 'STOP • प्रवेश • बाहर', signT: 'Escrita Devanagari e inglês com mão esquerda.' },
  TH: { name: 'Tailândia', continent: 'Ásia', lang: 'Tailandês', curr: 'Baht (THB)', biome: 'Floresta Tropical', climate: 'Tropical Monçônico', signO: 'หยุด • ทางออก • วัด', signT: 'Alfabeto tailandês arredondado com mão esquerda.' },
  VN: { name: 'Vietnã', continent: 'Ásia', lang: 'Vietnamita', curr: 'Dong (VND)', biome: 'Floresta Tropical / Cárstico', climate: 'Tropical Monçônico', signO: 'DỪNG • Lối ra • Đường', signT: 'Alfabeto latino repleto de marcas tonais.' },
  MY: { name: 'Malásia', continent: 'Ásia', lang: 'Malaio', curr: 'Ringgit (MYR)', biome: 'Floresta Equatorial', climate: 'Equatorial Úmido', signO: 'BERHENTI • Keluar • Jalan', signT: 'Sinalização em malaio com mão esquerda.' },
  ID: { name: 'Indonésia', continent: 'Ásia', lang: 'Indonésio', curr: 'Rupia Indonésia (IDR)', biome: 'Floresta Equatorial / Vulcânica', climate: 'Equatorial', signO: 'BERHENTI • Keluar • Candi', signT: 'Placa em bahasa indonésio com mão esquerda.' },
  PH: { name: 'Filipinas', continent: 'Ásia', lang: 'Filipino / Inglês', curr: 'Peso Filipino (PHP)', biome: 'Arquipélago Tropical', climate: 'Tropical Marítimo', signO: 'STOP • Labasan • Resort', signT: 'Placa insular em inglês e tagalo.' },
  SG: { name: 'Singapura', continent: 'Ásia', lang: 'Inglês / Malaio / Mandarim', curr: 'Dólar de Singapura (SGD)', biome: 'Equatorial Urbano Verde', climate: 'Equatorial Úmido', signO: 'EXIT • No Littering • Gardens', signT: 'Sinalização multilíngue impecável com mão esquerda.' },
  TR: { name: 'Turquia', continent: 'Ásia', lang: 'Turco', curr: 'Lira Turca (TRY)', biome: 'Mediterrâneo / Estepe', climate: 'Mediterrâneo / Continental', signO: 'DUR • Çıkış • Meydan', signT: 'Placa em turco com letras ş, ğ, ç e ı.' },
  AE: { name: 'Emirados Árabes Unidos', continent: 'Ásia', lang: 'Árabe', curr: 'Dirham (AED)', biome: 'Deserto Árabe / Costeiro', climate: 'Desértico Quente', signO: 'قف • مخرج • طريق', signT: 'Escrita árabe acompanhada de inglês em grandes avenidas.' },
  SA: { name: 'Arábia Saudita', continent: 'Ásia', lang: 'Árabe', curr: 'Riyal Saudita (SAR)', biome: 'Deserto Árabe', climate: 'Desértico Hiperárido', signO: 'قف • موقع تراثي • Exit', signT: 'Escrita árabe e inglês em oásis desértico.' },
  QA: { name: 'Catar', continent: 'Ásia', lang: 'Árabe', curr: 'Riyal do Catar (QAR)', biome: 'Deserto Costeiro', climate: 'Desértico Quente', signO: 'قف • الكورنيش • Exit', signT: 'Placa moderna bilíngue em árabe e inglês.' },
  BH: { name: 'Bahrein', continent: 'Ásia', lang: 'Árabe', curr: 'Dinar do Bahrein (BHD)', biome: 'Deserto Costeiro / Ilha', climate: 'Desértico Quente', signO: 'قف • Exit • Bahrain', signT: 'Sinalização árabe/inglês no Golfo Pérsico.' },
  IQ: { name: 'Iraque', continent: 'Ásia', lang: 'Árabe / Curdo', curr: 'Dinar Iraquiano (IQD)', biome: 'Mesopotâmia / Semiárido', climate: 'Desértico Quente', signO: 'قف • بابل • Archaeological Site', signT: 'Escrita árabe em região histórica entre Tigre e Eufrates.' },
  EG: { name: 'Egito', continent: 'África', lang: 'Árabe', curr: 'Libra Egípcia (EGP)', biome: 'Deserto / Vale do Nilo', climate: 'Desértico Árido', signO: 'قف • شارع • مخرج', signT: 'Escrita árabe com algarismos orientais.' },
  MA: { name: 'Marrocos', continent: 'África', lang: 'Árabe / Amazigue / Francês', curr: 'Dirham Marroquino (MAD)', biome: 'Atlas / Semiárido / Saara', climate: 'Semiárido / Mediterrâneo', signO: 'قف • STOP • Rue / Avenue', signT: 'Placa bilíngue em escrita árabe e francês.' },
  ZA: { name: 'África do Sul', continent: 'África', lang: 'Inglês / Zulu / Africâner', curr: 'Rand (ZAR)', biome: 'Fynbos / Savana', climate: 'Mediterrâneo / Subtropical', signO: 'STOP • Exit • Keep Left', signT: 'Placa em inglês com direção pela esquerda.' },
  TN: { name: 'Tunísia', continent: 'África', lang: 'Árabe / Francês', curr: 'Dinar Tunisiano (TND)', biome: 'Mediterrâneo / Semiárido', climate: 'Mediterrâneo', signO: 'قف • Sortie • Avenue', signT: 'Placa norte-africana bilíngue árabe/francês.' },
  SD: { name: 'Sudão', continent: 'África', lang: 'Árabe / Inglês', curr: 'Libra Sudanesa (SDG)', biome: 'Deserto Núbio / Nilo', climate: 'Desértico Quente', signO: 'قف • Pyramids Site', signT: 'Placa histórica em escrita árabe e inglês.' },
  CD: { name: 'República Democrática do Congo', continent: 'África', lang: 'Francês', curr: 'Franco Congolês (CDF)', biome: 'Floresta Equatorial / Vulcânica', climate: 'Equatorial Úmido', signO: 'STOP • Parc National', signT: 'Sinalização de parque natural em francês.' },
  AU: { name: 'Austrália', continent: 'Oceania', lang: 'Inglês', curr: 'Dólar Australiano (AUD)', biome: 'Outback / Costeiro / Recifes', climate: 'Subtropical / Oceânico / Árido', signO: 'GIVE WAY • 60 km/h • Left', signT: 'Sinalização em inglês com direção pela esquerda.' },
  NZ: { name: 'Nova Zelândia', continent: 'Oceania', lang: 'Inglês / Maori', curr: 'Dólar Neozelandês (NZD)', biome: 'Alpino / Floresta Temperada', climate: 'Oceânico Temperado', signO: 'GIVE WAY • Ara / Lookouts', signT: 'Placa em inglês com termos maoris e mão esquerda.' },
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }
function cleanWikiUrl(raw) { return raw ? String(raw).split('?')[0].trim() : '' }

function isGoodPhoto(url, width = 800, height = 600, title = '') {
  if (!url || !url.startsWith('https://')) return false
  if (BAD_IMG_RE.test(url) || (title && BAD_IMG_RE.test(title))) return false
  if (width > 0 && width < 400) return false
  if (width > 0 && height > 0 && height > width * 1.25) return false
  return true
}

function loadExistingInfo() {
  const metaSrc = fs.readFileSync(path.join(ROOT, 'lib/impacto-play/geoguess/destinationsMeta.ts'), 'utf8')
  const seedSrc = fs.readFileSync(path.join(ROOT, 'lib/impacto-play/geoguess/destinationsSeed.ts'), 'utf8')
  const expSrc = fs.readFileSync(path.join(ROOT, 'lib/impacto-play/geoguess/expandedLandmarks.ts'), 'utf8')
  const expanded = JSON.parse(expSrc.replace(/^[\s\S]*?export const EXPANDED_GEOGUESS_DESTINATIONS: GeoDestination\[\] = /, '').trim())

  const existingIds = new Set()
  const existingUrls = new Set()
  const existingByCountry = {}

  const entryRe = /id:\s*'([^']+)'[\s\S]*?country:\s*'([^']+)'[\s\S]*?countryCode:\s*'([^']+)'[\s\S]*?continent:\s*'([^']+)'/g
  let m
  while ((m = entryRe.exec(metaSrc))) {
    const [, id, country, cc, continent] = m
    existingIds.add(id)
    const upCC = cc.toUpperCase()
    if (!existingByCountry[upCC]) existingByCountry[upCC] = { code: upCC, name: country, continent, curatedCount: 0 }
    existingByCountry[upCC].curatedCount += 1
  }

  for (const d of expanded) {
    existingIds.add(d.id)
    const upCC = d.countryCode.toUpperCase()
    if (!existingByCountry[upCC]) existingByCountry[upCC] = { code: upCC, name: d.country, continent: d.continent, curatedCount: 0 }
    existingByCountry[upCC].curatedCount += 1
    if (d.imageUrl) existingUrls.add(cleanWikiUrl(d.imageUrl))
    if (d.imageSecondaryUrl) existingUrls.add(cleanWikiUrl(d.imageSecondaryUrl))
    if (d.imageHistoricalUrl) existingUrls.add(cleanWikiUrl(d.imageHistoricalUrl))
  }

  const urlRe = /"(imageUrl|imageSecondaryUrl|imageHistoricalUrl)":\s*"([^"]+)"/g
  while ((m = urlRe.exec(seedSrc))) existingUrls.add(cleanWikiUrl(m[2]))

  return { existingIds, existingUrls, existingByCountry }
}

async function fetchJsonWithRetry(url, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(12000),
      })
      if (res.status === 429 || res.status >= 500) {
        await sleep(900 * (i + 1))
        continue
      }
      if (!res.ok) return null
      return await res.json()
    } catch {
      await sleep(500 * (i + 1))
    }
  }
  return null
}

async function batchQueryWikipedia(titles, lang = 'en') {
  const result = new Map()
  const chunkSize = 25
  for (let i = 0; i < titles.length; i += chunkSize) {
    const chunk = titles.slice(i, i + chunkSize)
    const api = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages|coordinates|info&inprop=url&pithumbsize=1280&pilimit=50&colimit=50&piprop=thumbnail|name&titles=${encodeURIComponent(chunk.join('|'))}`
    const data = await fetchJsonWithRetry(api)
    if (!data?.query?.pages) continue

    const normMap = new Map()
    for (const n of data.query.normalized || []) normMap.set(n.to, n.from)
    const redirMap = new Map()
    for (const r of data.query.redirects || []) {
      const prev = redirMap.get(r.to) || []
      prev.push(r.from)
      redirMap.set(r.to, prev)
    }

    for (const page of Object.values(data.query.pages)) {
      if (page.missing !== undefined) continue
      const info = {
        title: page.title,
        lat: page.coordinates?.[0]?.lat ?? null,
        lng: page.coordinates?.[0]?.lon ?? null,
        imageUrl: cleanWikiUrl(page.thumbnail?.source || ''),
        imageName: String(page.pageimage || ''),
        width: page.thumbnail?.width || 0,
        height: page.thumbnail?.height || 0,
        sourceUrl: page.fullurl || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title)}`,
        attribution: lang === 'pt' ? 'Wikipedia PT / Wikimedia Commons' : 'Wikipedia / Wikimedia Commons',
        license: 'CC / Public Domain',
      }
      result.set(page.title.toLowerCase(), info)
      const origNorm = normMap.get(page.title)
      if (origNorm) result.set(origNorm.toLowerCase(), info)
      for (const rf of redirMap.get(page.title) || []) {
        result.set(rf.toLowerCase(), info)
        const rn = normMap.get(rf)
        if (rn) result.set(rn.toLowerCase(), info)
      }
    }
    await sleep(140)
  }
  return result
}

async function searchCommonsImage(query, avoidUrls, minWidth = 500) {
  const api = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=15&gsrsearch=${encodeURIComponent(query + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|size|extmetadata|mime&iiurlwidth=1280&format=json`
  const data = await fetchJsonWithRetry(api)
  const pages = Object.values(data?.query?.pages || {})
  for (const p of pages) {
    const info = p?.imageinfo?.[0]
    if (!info || !String(info.mime || '').startsWith('image/jpeg')) continue
    const title = String(p.title || '')
    const url = cleanWikiUrl(info.thumburl || info.url || '')
    if (!isGoodPhoto(url, info.thumbwidth || info.width, info.thumbheight || info.height, title)) continue
    if ((info.width || 0) < minWidth) continue
    if (avoidUrls.has(url)) continue
    const meta = info.extmetadata || {}
    return {
      url,
      attribution: String(meta.Artist?.value || meta.Credit?.value || 'Wikimedia Commons').replace(/<[^>]+>/g, '').trim().slice(0, 120) || 'Wikimedia Commons',
      license: String(meta.LicenseShortName?.value || 'CC / Public Domain').replace(/<[^>]+>/g, '').trim().slice(0, 50) || 'CC / Public Domain',
      sourceUrl: String(info.descriptionurl || ''),
    }
  }
  return null
}

async function verifyImageUrl(url, retries = 4) {
  for (let i = 0; i < retries; i++) {
    try {
      await sleep(80)
      let res = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) })
      if (res.status === 405 || res.status === 403 || res.status === 429) {
        if (res.status === 429) {
          await sleep(1200 * (i + 1))
          continue
        }
        res = await fetch(url, { method: 'GET', headers: { 'User-Agent': UA, Range: 'bytes=0-1023' }, signal: AbortSignal.timeout(10000) })
      }
      if (res.status === 429 || res.status >= 500) {
        await sleep(1200 * (i + 1))
        continue
      }
      const ct = String(res.headers.get('content-type') || '').toLowerCase()
      return res.ok && ct.startsWith('image/')
    } catch {
      await sleep(700 * (i + 1))
    }
  }
  return false
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length)
  let idx = 0
  const workers = Array.from({ length: concurrency }, async () => {
    while (idx < items.length) {
      const i = idx++
      results[i] = await fn(items[i], i)
    }
  })
  await Promise.all(workers)
  return results
}

function getLookup(map, key) {
  if (!key) return null
  return map.get(key.toLowerCase()) || map.get(key.replace(/_/g, ' ').toLowerCase()) || null
}

async function main() {
  const { existingIds, existingUrls, existingByCountry } = loadExistingInfo()
  console.log(`Base existente: ${existingIds.size} destinos, ${Object.keys(existingByCountry).length} países`)

  // Validate existing tags map
  const invalidExistingKeys = []
  for (const id of Object.keys(EXISTING_DESTINATION_CHALLENGE_TAGS)) {
    if (!existingIds.has(id)) invalidExistingKeys.push(id)
  }
  if (invalidExistingKeys.length > 0) {
    console.warn(`[WARN] Chaves inexistentes em EXISTING_DESTINATION_CHALLENGE_TAGS (${invalidExistingKeys.length}):`, invalidExistingKeys.join(', '))
  }
  const cleanExistingTags = {}
  for (const [id, tags] of Object.entries(EXISTING_DESTINATION_CHALLENGE_TAGS)) {
    if (!existingIds.has(id)) continue
    cleanExistingTags[id] = [...new Set(tags.filter(t => CHALLENGE_TAGS.includes(t)))]
  }

  // Merge candidates
  const allRaw = [
    ...CHALLENGES_NATUREZA,
    ...CHALLENGES_ARQUITETURA,
    ...CHALLENGES_ESPORTES,
    ...CHALLENGES_CULTURA_LAZER,
  ]
  const seenIds = new Set(existingIds)
  const candidates = []
  for (const c of allRaw) {
    if (seenIds.has(c.id)) {
      console.warn(`[skip:dup-id] ${c.id}`)
      continue
    }
    if (!COUNTRY_PROFILES[c.cc]) {
      console.error(`[skip:no-country-profile] ${c.cc} (${c.id})`)
      continue
    }
    seenIds.add(c.id)
    candidates.push(c)
  }
  console.log(`Novos candidatos de desafios: ${candidates.length}`)

  const enTitles = [...new Set(candidates.map(c => c.wiki).filter(Boolean))]
  const ptTitles = [...new Set(candidates.map(c => c.wikiPt).filter(Boolean))]

  console.log(`Consultando Wikipedia EN (${enTitles.length})...`)
  const enMap = await batchQueryWikipedia(enTitles, 'en')
  console.log(`Consultando Wikipedia PT (${ptTitles.length})...`)
  const ptMap = await batchQueryWikipedia(ptTitles, 'pt')

  const usedUrls = new Set(existingUrls)
  const resolved = []
  const needsCommons = []

  for (const c of candidates) {
    const en = getLookup(enMap, c.wiki)
    const pt = getLookup(ptMap, c.wikiPt)
    const lat = c.lat ?? en?.lat ?? pt?.lat ?? null
    const lng = c.lng ?? en?.lng ?? pt?.lng ?? null

    // Also try Wikimedia Commons search for the lead photo if preferred, falling back cleanly
    if (c.preferCommons && c.commonsQuery) {
      needsCommons.push({ cand: c, lat: Number.isFinite(lat) ? Number(lat.toFixed(4)) : null, lng: Number.isFinite(lng) ? Number(lng.toFixed(4)) : null, sourceUrl: en?.sourceUrl || pt?.sourceUrl || '', fallbackWikiImg: en || pt || null })
      continue
    }

    let picked = null
    for (const src of [en, pt]) {
      if (!src) continue
      if (isGoodPhoto(src.imageUrl, src.width, src.height, src.imageName) && !usedUrls.has(src.imageUrl)) {
        picked = src
        break
      }
    }

    if (picked && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      usedUrls.add(picked.imageUrl)
      resolved.push({
        cand: c,
        lat: Number(lat.toFixed(4)),
        lng: Number(lng.toFixed(4)),
        imageUrl: picked.imageUrl,
        attribution: picked.attribution,
        license: picked.license,
        sourceUrl: picked.sourceUrl,
      })
    } else {
      needsCommons.push({
        cand: c,
        lat: Number.isFinite(lat) ? Number(lat.toFixed(4)) : null,
        lng: Number.isFinite(lng) ? Number(lng.toFixed(4)) : null,
        sourceUrl: en?.sourceUrl || pt?.sourceUrl || '',
        fallbackWikiImg: picked || null,
      })
    }
  }

  console.log(`Direto Wikipedia: ${resolved.length}; Commons/coordenadas: ${needsCommons.length}`)

  await runPool(needsCommons, 4, async item => {
    const c = item.cand
    let lat = item.lat
    let lng = item.lng

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      for (const lang of ['en', 'pt']) {
        const q = lang === 'pt' ? (c.wikiPt || c.name) : (c.wiki || c.name)
        const sApi = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=3&prop=coordinates|pageimages|info&inprop=url&pithumbsize=1280&pilimit=10&colimit=10`
        const sj = await fetchJsonWithRetry(sApi)
        for (const p of Object.values(sj?.query?.pages || {})) {
          if (p.coordinates?.[0]) {
            lat = Number(p.coordinates[0].lat.toFixed(4))
            lng = Number(p.coordinates[0].lon.toFixed(4))
            if (!item.sourceUrl) item.sourceUrl = p.fullurl || ''
            break
          }
        }
        if (Number.isFinite(lat) && Number.isFinite(lng)) break
      }
    }

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      console.warn(`[drop:no-coords] ${c.id} (${c.name})`)
      return
    }

    const queries = [c.commonsQuery, `${c.wiki || c.name}`, `${c.wikiPt || c.name}`, `${c.name.split('(')[0].trim()} ${c.city}`].filter(Boolean)
    let cm = null
    for (const q of queries) {
      cm = await searchCommonsImage(q, usedUrls, 450)
      if (cm) break
      await sleep(120)
    }
    if (!cm && item.fallbackWikiImg && isGoodPhoto(item.fallbackWikiImg.imageUrl, item.fallbackWikiImg.width, item.fallbackWikiImg.height, item.fallbackWikiImg.imageName) && !usedUrls.has(item.fallbackWikiImg.imageUrl)) {
      cm = {
        url: item.fallbackWikiImg.imageUrl,
        attribution: item.fallbackWikiImg.attribution,
        license: item.fallbackWikiImg.license,
        sourceUrl: item.fallbackWikiImg.sourceUrl,
      }
    }
    if (!cm) {
      console.warn(`[drop:no-img] ${c.id} (${c.name})`)
      return
    }
    usedUrls.add(cm.url)
    resolved.push({
      cand: c,
      lat,
      lng,
      imageUrl: cm.url,
      attribution: cm.attribution,
      license: cm.license,
      sourceUrl: cm.sourceUrl || item.sourceUrl,
    })
  })

  console.log(`Verificando HTTP 200 em ${resolved.length} imagens...`)
  const valid = []
  await runPool(resolved, 4, async r => {
    const ok = await verifyImageUrl(r.imageUrl)
    if (ok) {
      valid.push(r)
      return
    }
    const alt = await searchCommonsImage(`${r.cand.commonsQuery || r.cand.wiki || r.cand.name}`, usedUrls, 450)
    if (alt && (await verifyImageUrl(alt.url))) {
      usedUrls.add(alt.url)
      r.imageUrl = alt.url
      r.attribution = alt.attribution
      r.license = alt.license
      r.sourceUrl = alt.sourceUrl || r.sourceUrl
      valid.push(r)
      return
    }
    console.warn(`[drop:http] ${r.cand.id} -> ${r.imageUrl}`)
  })

  valid.sort((a, b) => a.cand.id.localeCompare(b.cand.id))

  const finalSeenUrls = new Set(existingUrls)
  const finalDestinations = []
  for (const r of valid) {
    if (finalSeenUrls.has(r.imageUrl)) continue
    finalSeenUrls.add(r.imageUrl)
    const cp = COUNTRY_PROFILES[r.cand.cc]
    finalDestinations.push({
      id: r.cand.id,
      name: r.cand.name,
      city: r.cand.city,
      ...(r.cand.stateRegion ? { stateRegion: r.cand.stateRegion } : {}),
      country: cp.name,
      countryCode: r.cand.cc,
      continent: cp.continent,
      lat: r.lat,
      lng: r.lng,
      difficulty: r.cand.diff,
      segments: r.cand.segs,
      categories: r.cand.cats,
      disciplines: r.cand.discs,
      biome: cp.biome,
      climate: cp.climate,
      languageName: cp.lang,
      currencyName: cp.curr,
      curiosity: r.cand.cur,
      culturalFact: r.cand.cul,
      historicalFact: r.cand.hist,
      environmentalFact: r.cand.env,
      signClueOriginal: cp.signO,
      signClueTranslated: cp.signT,
      imageUrl: r.imageUrl,
      imageSecondaryUrl: null,
      imageHistoricalUrl: null,
      imageHistoricalYear: null,
      imageAttribution: r.attribution || 'Wikipedia / Wikimedia Commons',
      imageLicense: r.license || 'CC / Public Domain',
      imageSourceUrl: r.sourceUrl || 'https://commons.wikimedia.org',
      approvalStatus: 'approved',
      isActive: true,
      createdBy: 'seed',
      timesPlayed: 0,
      avgErrorKm: 0,
    })
  }

  // Count coverage across ALL 45 challenge tags (existing enriched + new)
  const tagCounts = {}
  for (const tag of CHALLENGE_TAGS) tagCounts[tag] = 0
  for (const tags of Object.values(cleanExistingTags)) {
    for (const t of tags) tagCounts[t] = (tagCounts[t] || 0) + 1
  }
  for (const d of finalDestinations) {
    for (const t of d.categories) {
      if (tagCounts[t] !== undefined) tagCounts[t] += 1
    }
  }

  // Write challengeLandmarks.ts
  const outChallenges = `// AUTO-GERADO por scripts/build-geoguess-challenges.mjs — não editar manualmente.
// Todos os destinos abaixo têm fotos reais verificadas na Wikipedia / Wikimedia Commons.
import type { GeoCategoryTag, GeoDestination } from './types'

export const EXISTING_DESTINATION_CHALLENGE_TAGS: Record<string, GeoCategoryTag[]> = ${JSON.stringify(cleanExistingTags, null, 2)}

export const CHALLENGE_GEOGUESS_DESTINATIONS: GeoDestination[] = ${JSON.stringify(finalDestinations, null, 2)}
`
  fs.writeFileSync(path.join(ROOT, 'lib/impacto-play/geoguess/challengeLandmarks.ts'), outChallenges, 'utf8')

  // Rebuild countryIndex.ts (base + expanded + challenges)
  const countryMap = new Map()
  for (const [cc, entry] of Object.entries(existingByCountry)) {
    countryMap.set(cc, { ...entry })
  }
  for (const d of finalDestinations) {
    const existing = countryMap.get(d.countryCode)
    if (existing) existing.curatedCount += 1
    else countryMap.set(d.countryCode, { code: d.countryCode, name: d.country, continent: d.continent, curatedCount: 1 })
  }
  const countryIndex = Array.from(countryMap.values()).sort((a, b) => {
    if (a.code === 'BR') return -1
    if (b.code === 'BR') return 1
    if (b.curatedCount !== a.curatedCount) return b.curatedCount - a.curatedCount
    return a.name.localeCompare(b.name, 'pt-BR')
  })
  const outCountryIndex = `// AUTO-GERADO por scripts/build-geoguess-challenges.mjs — não editar manualmente.
import type { GeoContinent } from './types'

export interface CuratedCountryIndexItem {
  code: string
  name: string
  continent: GeoContinent
  curatedCount: number
}

export const CURATED_COUNTRY_INDEX: CuratedCountryIndexItem[] = ${JSON.stringify(countryIndex, null, 2)}
`
  fs.writeFileSync(path.join(ROOT, 'lib/impacto-play/geoguess/countryIndex.ts'), outCountryIndex, 'utf8')

  console.log('\n══════════════════════════════════════════')
  console.log(`Novos destinos verificados (desafios): ${finalDestinations.length}`)
  console.log(`Total combinado (base + expanded + desafios): ${existingIds.size + finalDestinations.length}`)
  console.log(`Países distintos totais: ${countryIndex.length}`)
  console.log('──────────────────────────────────────────')
  const shortages = []
  for (const tag of CHALLENGE_TAGS) {
    const count = tagCounts[tag] || 0
    const target = tag === 'maravilhas_mundo' ? 14 : 15
    const ok = tag === 'maravilhas_mundo' ? count === 14 : count >= target
    console.log(`${ok ? '✅' : '❌'} ${tag.padEnd(28)} ${String(count).padStart(3)} (meta: ${tag === 'maravilhas_mundo' ? '=14' : '>=15'})`)
    if (!ok) shortages.push({ tag, count, target })
  }
  console.log('══════════════════════════════════════════')
  if (shortages.length > 0) {
    console.error(`\n[FAIL] ${shortages.length} desafio(s) abaixo da meta:`, shortages)
    process.exit(1)
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})

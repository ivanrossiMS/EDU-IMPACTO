import { redactGeoPowerSpoilers } from './scoring'
import type { GeoContinent, GeoDestination } from './types'

export interface GeoDnaClue {
  relief: string
  populationDensity: string
  vegetation: string
  language: string
  currency: string
}

export type GeoGhostDistanceTier =
  | 'ultra_hot'
  | 'hot'
  | 'warm'
  | 'medium'
  | 'cool'
  | 'cold'
  | 'far'
  | 'abyss'

export interface GeoGhostDistanceBand {
  minKm: number
  maxKm: number | null
  label: string
  tier: GeoGhostDistanceTier
  flavor: string
}

export interface GeoTrafficClue {
  drivingSide: 'left' | 'right'
  drivingSideLabel: string
  signFeature: string
}

export interface GeoTimedEventClue {
  atSec: number
  phaseLabel: string
  emoji: string
  text: string
}

export const LEFT_HAND_TRAFFIC_COUNTRIES = new Set<string>([
  'GB', 'IE', 'JP', 'AU', 'NZ', 'IN', 'ZA', 'TH', 'ID', 'MY', 'SG', 'HK', 'MO',
  'PK', 'BD', 'LK', 'NP', 'BT', 'KE', 'TZ', 'UG', 'ZW', 'ZM', 'BW', 'NA', 'MZ',
  'MW', 'LS', 'SZ', 'MU', 'SC', 'CY', 'MT', 'JM', 'BB', 'BS', 'TT', 'GY', 'SR',
  'FJ', 'PG', 'SB', 'TO', 'WS', 'TL', 'BN', 'MV', 'AG', 'DM', 'GD', 'KN', 'LC',
  'VC', 'KY', 'BM', 'VG', 'VI',
])

const COUNTRY_SIGN_FEATURES: Record<string, string> = {
  BR: 'Placas de advertência em losango amarelo com borda preta e verso escuro ou metálico; rodovias sinalizadas por siglas de duas letras com traço.',
  US: 'Placas de limite de velocidade retangulares brancas com letras pretas verticais; placas de alerta em losango amarelo e ruas com nomes em fundo verde ou azul.',
  CA: 'Velocidade sempre indicada em placas brancas retangulares com a palavra "MAXIMUM"; alertas em losango amarelo com pictogramas nítidos.',
  MX: 'Placas de parada octogonais vermelhas com palavra de 4 letras em branco; advertências em losango amarelo e escudos de rodovia em preto e branco.',
  AR: 'Advertências em losango amarelo, sinais de trânsito com faixas diagonais vermelhas e postes frequentemente pintados em faixas.',
  CL: 'Placas de advertência amarelas em losango com borda preta fina e indicações rodoviárias em retângulos verdes com fonte clara.',
  CO: 'Placas de velocidade circulares brancas com borda vermelha e alertas em losango amarelo vivo com postes metálicos finos.',
  PE: 'Alertas rodoviários em losango amarelo e placas de orientação urbanas com fundo azul ou verde e setas grossas.',
  UY: 'Advertências em losango amarelo, placas de rua frequentemente em azul-escuro e sinalização horizontal bem espaçada.',
  BO: 'Sinalização rodoviária em losango amarelo com borda preta, com destaque para placas de altitude e curvas em serras.',
  EC: 'Advertências amarelas em losango e placas de orientação em azul ou verde com tipografia retangular bem contrastada.',
  PY: 'Sinalização de alerta em losango amarelo e placas urbanas azuis ou brancas com numeração de quadras.',
  GB: 'Placas de direção verdes em estradas principais, brancas em vias locais e azuis em rodovias; postes listrados e triângulos de alerta vermelhos.',
  IE: 'Placas de direção bilíngues (uma língua em itálico e outra em maiúsculas) e losangos amarelos de advertência incomuns na Europa.',
  FR: 'Placas de direção brancas para cidades locais, verdes para rotas principais e azuis para autoestradas; postes cilíndricos brancos com faixa vermelha.',
  DE: 'Placas de direção amarelas em estradas federais e azuis em autoestradas; postes brancos retangulares com refletor preto e faixa diagonal.',
  IT: 'Autoestradas em placas verdes e estradas estaduais em azul; setas direcionais alongadas e forte uso de placas brancas para pontos locais.',
  ES: 'Placas de advertência triangulares brancas com borda vermelha; autoestradas em azul e vias urbanas com fundo branco e cantos arredondados.',
  PT: 'Indicações em fundo azul para autoestradas e fundo branco para ruas locais; postes finos com faixas reflexivas nas curvas.',
  NL: 'Placas direcionais azuis com borda branca fina e fonte bem condensada; forte presença de ciclovias com sinalização vermelha e branca.',
  BE: 'Placas de orientação grandes com fundo azul ou verde em cruzamentos; postes frequentemente pintados de branco e cinza.',
  CH: 'Autoestradas sinalizadas em verde e estradas principais em azul; placas de distância muito precisas e passadeiras de pedestres amarelas.',
  AT: 'Sinalização direcional em azul para autoestradas e branco para vias secundárias; faixas refletoras brancas e vermelhas em postes.',
  SE: 'Alertas triangulares com fundo amarelo e borda vermelha; placas direcionais azuis em rodovias principais.',
  NO: 'Advertências triangulares com fundo branco e borda vermelha, mas desvios e direção usam muito amarelo e preto em setas pontiagudas.',
  FI: 'Alertas triangulares de fundo amarelo com borda vermelha; placas de distância azuis com números grandes e claros.',
  DK: 'Placas de direção brancas com texto vermelho em estradas comuns e verdes em autoestradas; postes triangulares brancos com faixa vermelha.',
  IS: 'Alertas triangulares com fundo amarelo e borda vermelha; placas direcionais amarelas com texto preto e setas retangulares.',
  PL: 'Placas de direção verdes em estradas nacionais e azuis em autoestradas; advertências triangulares de fundo amarelo com borda vermelha.',
  CZ: 'Autoestradas em verde e estradas secundárias em azul; placas de passagem de pedestres em azul com figura branca em destaque.',
  GR: 'Placas de direção azuis com texto geralmente apresentado em dois alfabetos (alfabeto local e latino) em amarelo e branco.',
  TR: 'Sinalização azul para rodovias comuns e verde para autoestradas; advertências triangulares brancas com borda vermelha.',
  RU: 'Sinalização de direção em azul ou verde usando alfabeto cirílico; faixas de pedestres frequentemente emolduradas por borda amarela fluorescente.',
  UA: 'Placas de direção azuis em alfabeto cirílico com nomes muitas vezes duplicados em caracteres latinos nas rotas principais.',
  JP: 'Placas de parada triangulares invertidas em vermelho, postes com faixas refletivas e direções em azul com caracteres logográficos e fonéticos.',
  CN: 'Sinalização direcional verde em vias expressas e azul em vias urbanas, utilizando caracteres ideográficos acompanhados ou não de romanização.',
  KR: 'Placas direcionais verdes com texto branco em alfabeto fonético geométrico próprio, acompanhadas de tradução latina nas vias principais.',
  IN: 'Grande variedade de placas verdes e azuis com textos em alfabetos indianos e inglês; faixas pintadas em preto e branco nas guias.',
  TH: 'Sinalização em azul e verde utilizando escrita cursiva própria com números e nomes frequentemente traduzidos para o alfabeto latino.',
  ID: 'Placas de direção em verde com texto branco em alfabeto latino e alertas em losango amarelo com borda preta.',
  VN: 'Placas de direção azuis e verdes com letras latinas repletas de sinais diacríticos e postes frequentemente com faixas vermelhas e brancas.',
  MY: 'Autoestradas em verde e estradas federais em azul; placas de advertência em losango amarelo com postes cinzas.',
  SG: 'Sinalização extremamente limpa em fundo verde ou azul com letras brancas em inglês e faixas de alerta pintadas com alta nitidez.',
  PH: 'Placas de orientação em verde e branco com forte uso de texto em inglês e advertências em losango amarelo.',
  AU: 'Placas de velocidade retangulares brancas com círculo vermelho; advertências amarelas em losango com silhuetas de fauna nativa.',
  NZ: 'Advertências amarelas em losango e placas de orientação em verde com texto branco bem legível e postes reflexivos brancos e vermelhos.',
  ZA: 'Placas de direção verdes com texto branco em autoestradas e marrons para turismo; triângulos de advertência brancos com borda vermelha.',
  EG: 'Sinalização azul ou verde com inscrições duplas em escrita árabe e caracteres latinos; placas de velocidade circulares vermelhas.',
  MA: 'Placas de orientação brancas e verdes combinando escrita latina e árabe (às vezes também tifinague) com borda triangular vermelha.',
  KE: 'Placas de alerta em losango amarelo e orientações em verde com texto em inglês; lombadas frequentemente destacadas com tinta branca.',
  TZ: 'Sinalização em inglês e suaíli com fundo verde para rotas principais e bordas vermelhas nos sinais de advertência.',
  AE: 'Placas de orientação enormes em azul ou verde com caligrafia árabe e inglês lado a lado sobre estruturas metálicas altas.',
  IL: 'Sinalização azul em rodovias e verde em rotas principais apresentando textos em até três alfabetos (hebraico, árabe e latino).',
  JO: 'Placas rodoviárias azuis e verdes com inscrição bilíngue em árabe e inglês e marcos de quilometragem bem visíveis.',
  CR: 'Placas de alerta em losango amarelo e sinalização turística com fundo azul ou marrom indicando reservas naturais.',
  PA: 'Advertências em losango amarelo com borda preta e escudos de rodovia em preto e branco no padrão centro-americano.',
  CU: 'Placas de orientação azuis e brancas com tipografia simples e advertências triangulares vermelhas e amarelas.',
  DO: 'Alertas amarelos em losango e placas direcionais verdes com texto branco e numeração de vias expressas.',
  RE: 'Sinalização viária no padrão francês com placas azuis/brancas, rotatórias e direção pela direita em relevo vulcânico insular.',
  YT: 'Placas de trânsito no padrão francês com nomes em francês e shimaore, trânsito pela direita em ilha tropical.',
  MU: 'Trânsito pela mão esquerda com placas direcionais brancas e verdes em inglês e francês em ilha do Índico.',
  NC: 'Placas viárias no padrão francês em paisagem costeira do Pacífico Sul com trânsito pela mão direita.',
  PF: 'Sinalização no padrão francês com referências em taitiano e trânsito pela mão direita em estradas litorâneas.',
  GP: 'Placas de trânsito no padrão francês com nomes de comunas caribenhas e trânsito pela mão direita.',
  MQ: 'Sinalização viária francesa com paisagem tropical montanhosa do Caribe e direção pela direita.',
  GF: 'Sinalização rodoviária francesa em plena região equatorial amazônica com trânsito pela direita.',
  TW: 'Placas direcionais verdes e azuis com caracteres chineses tradicionais acompanhados de romanização e mão direita.',
  HK: 'Trânsito pela mão esquerda com placas bilíngues em inglês e chinês tradicional sobre vias urbanas densas.',
  GE: 'Sinalização azul e verde combinando o alfabeto georgiano arredondado com transcrição latina.',
  HU: 'Placas de direção azuis e verdes com acentos agudos duplos (ő, ű) típicos da língua húngara.',
  HR: 'Autoestradas em verde e estradas estaduais em azul com letras eslavas (č, ć, ž, š, đ).',
  EE: 'Placas de direção azuis com nomes contendo vogais duplas e tremas (ä, ö, õ, ü) típicos do estoniano.',
  SN: 'Sinalização em francês na costa oeste africana com placas urbanas azuis/brancas e mão direita.',
  PR: 'Placas no padrão rodoviário norte-americano combinadas a nomes e instruções em espanhol com mão direita.',
  TN: 'Placas de direção bilíngues em árabe e francês com fundo azul ou branco e trânsito pela mão direita.',
  RO: 'Placas de direção em azul e verde com letras romenas (ă, â, î, ș, ț) e trânsito pela mão direita.',
  BG: 'Sinalização viária em alfabeto cirílico acompanhada de transliteração latina em rodovias principais.',
}

const CONTINENT_SIGN_FALLBACK: Record<GeoContinent, string> = {
  'América do Sul': 'Placas de advertência geralmente em losango amarelo com borda preta e sinalização direcional em verde ou azul.',
  'América do Norte': 'Placas de advertência em losango amarelo e limites de velocidade frequentemente em retângulos brancos verticais.',
  'América Central': 'Alertas em losango amarelo vivo e placas de orientação rodoviária em azul ou verde com setas simples.',
  Europa: 'Placas de advertência triangulares brancas ou amarelas com borda vermelha e direções em azul, verde ou branco.',
  África: 'Sinalização rodoviária em azul, verde ou amarelo combinando símbolos internacionais e idiomas oficiais regionais.',
  Ásia: 'Placas direcionais em azul ou verde frequentemente mesclando escritas locais com romanização para o alfabeto latino.',
  Oceania: 'Placas de advertência em losango amarelo com forte padrão de visibilidade e orientações limpas em verde e branco.',
  Antártida: 'Sinalização mínima de expedição em estacas coloridas (vermelho/laranja) para visibilidade na neve.',
}

const COUNTRY_LANG_CURRENCY_FALLBACK: Record<string, { language: string; currency: string }> = {
  BR: { language: 'Português', currency: 'Real (BRL)' },
  US: { language: 'Inglês', currency: 'Dólar Americano (USD)' },
  CA: { language: 'Inglês / Francês', currency: 'Dólar Canadense (CAD)' },
  MX: { language: 'Espanhol', currency: 'Peso Mexicano (MXN)' },
  AR: { language: 'Espanhol', currency: 'Peso Argentino (ARS)' },
  CL: { language: 'Espanhol', currency: 'Peso Chileno (CLP)' },
  CO: { language: 'Espanhol', currency: 'Peso Colombiano (COP)' },
  PE: { language: 'Espanhol / Quéchua', currency: 'Sol (PEN)' },
  UY: { language: 'Espanhol', currency: 'Peso Uruguaio (UYU)' },
  BO: { language: 'Espanhol', currency: 'Boliviano (BOB)' },
  EC: { language: 'Espanhol', currency: 'Dólar Americano (USD)' },
  PT: { language: 'Português', currency: 'Euro (EUR)' },
  ES: { language: 'Espanhol', currency: 'Euro (EUR)' },
  FR: { language: 'Francês', currency: 'Euro (EUR)' },
  IT: { language: 'Italiano', currency: 'Euro (EUR)' },
  DE: { language: 'Alemão', currency: 'Euro (EUR)' },
  GB: { language: 'Inglês', currency: 'Libra Esterlina (GBP)' },
  IE: { language: 'Inglês / Irlandês', currency: 'Euro (EUR)' },
  NL: { language: 'Holandês', currency: 'Euro (EUR)' },
  BE: { language: 'Francês / Holandês / Alemão', currency: 'Euro (EUR)' },
  CH: { language: 'Alemão / Francês / Italiano', currency: 'Franco Suíço (CHF)' },
  AT: { language: 'Alemão', currency: 'Euro (EUR)' },
  SE: { language: 'Sueco', currency: 'Coroa Sueca (SEK)' },
  NO: { language: 'Norueguês', currency: 'Coroa Norueguesa (NOK)' },
  FI: { language: 'Finlandês / Sueco', currency: 'Euro (EUR)' },
  DK: { language: 'Dinamarquês', currency: 'Coroa Dinamarquesa (DKK)' },
  IS: { language: 'Islandês', currency: 'Coroa Islandesa (ISK)' },
  GR: { language: 'Grego', currency: 'Euro (EUR)' },
  TR: { language: 'Turco', currency: 'Lira Turca (TRY)' },
  RU: { language: 'Russo', currency: 'Rublo Russo (RUB)' },
  JP: { language: 'Japonês', currency: 'Iene (JPY)' },
  CN: { language: 'Mandarim', currency: 'Yuan (CNY)' },
  KR: { language: 'Coreano', currency: 'Won (KRW)' },
  IN: { language: 'Hindi / Inglês', currency: 'Rupia Indiana (INR)' },
  TH: { language: 'Tailandês', currency: 'Baht (THB)' },
  ID: { language: 'Indonésio', currency: 'Rupia Indonésia (IDR)' },
  VN: { language: 'Vietnamita', currency: 'Dong (VND)' },
  MY: { language: 'Malaio', currency: 'Ringgit (MYR)' },
  SG: { language: 'Inglês / Mandarim / Malaio', currency: 'Dólar de Singapura (SGD)' },
  AU: { language: 'Inglês', currency: 'Dólar Australiano (AUD)' },
  NZ: { language: 'Inglês / Maori', currency: 'Dólar Neozelandês (NZD)' },
  ZA: { language: 'Inglês / Africâner / Zulu', currency: 'Rand (ZAR)' },
  EG: { language: 'Árabe', currency: 'Libra Egípcia (EGP)' },
  MA: { language: 'Árabe / Francês', currency: 'Dirham Marroquino (MAD)' },
  KE: { language: 'Suaíli / Inglês', currency: 'Xelim Queniano (KES)' },
  TZ: { language: 'Suaíli / Inglês', currency: 'Xelim Tanzaniano (TZS)' },
  AE: { language: 'Árabe', currency: 'Dirham (AED)' },
  RE: { language: 'Francês / Crioulo Reunionense', currency: 'Euro (EUR)' },
  YT: { language: 'Francês / Shimaore', currency: 'Euro (EUR)' },
  MU: { language: 'Inglês / Francês / Crioulo', currency: 'Rúpia Mauriciana (MUR)' },
  NC: { language: 'Francês', currency: 'Franco CFP (XPF)' },
  PF: { language: 'Francês / Taitiano', currency: 'Franco CFP (XPF)' },
  GP: { language: 'Francês / Crioulo', currency: 'Euro (EUR)' },
  MQ: { language: 'Francês / Crioulo', currency: 'Euro (EUR)' },
  GF: { language: 'Francês', currency: 'Euro (EUR)' },
  TW: { language: 'Mandarim', currency: 'Dólar de Taiwan (TWD)' },
  HK: { language: 'Cantonês / Inglês', currency: 'Dólar de Hong Kong (HKD)' },
  GE: { language: 'Georgiano', currency: 'Lari (GEL)' },
  HU: { language: 'Húngaro', currency: 'Florim (HUF)' },
  HR: { language: 'Croata', currency: 'Euro (EUR)' },
  EE: { language: 'Estoniano', currency: 'Euro (EUR)' },
  PL: { language: 'Polonês', currency: 'Złoty (PLN)' },
  CZ: { language: 'Tcheco', currency: 'Coroa Tcheca (CZK)' },
  SN: { language: 'Francês / Wolof', currency: 'Franco CFA (XOF)' },
  PR: { language: 'Espanhol / Inglês', currency: 'Dólar Americano (USD)' },
  PH: { language: 'Filipino / Inglês', currency: 'Peso Filipino (PHP)' },
  TN: { language: 'Árabe / Francês', currency: 'Dinar Tunisiano (TND)' },
  RO: { language: 'Romeno', currency: 'Leu Romeno (RON)' },
  BG: { language: 'Búlgaro', currency: 'Lev Búlgaro (BGN)' },
}

function deriveReliefLabel(dest: GeoDestination): string {
  const cats = new Set(dest.categories || [])
  const biomeLower = String(dest.biome || '').toLowerCase()
  const climateLower = String(dest.climate || '').toLowerCase()
  const absLat = Math.abs(Number(dest.lat || 0))

  if (cats.has('montanha') || /cordilheira|andes|alpes|himalaia|montanha|altitude|tepui|chapada/.test(biomeLower)) {
    return 'Cordilheira / Alta Montanha'
  }
  if (cats.has('polar') || /glacial|tundra|fiorde|gelo/.test(biomeLower) || absLat >= 62) {
    return 'Glacial / Fiordes e Tundra'
  }
  if (cats.has('deserto') || /duna|cânion|deserto|salar|árido/.test(biomeLower) || /árido|desértico/.test(climateLower)) {
    return 'Planície Árida / Dunas e Cânions'
  }
  if (cats.has('ilha') || /insular|arquipélago|atol/.test(biomeLower)) {
    return 'Insular / Arquipélago'
  }
  if (cats.has('praia') || /costeir|litor|recife|restinga|mangue/.test(biomeLower)) {
    return 'Costeiro / Litorâneo'
  }
  if (/planalto|serra|cerrado|altiplano/.test(biomeLower) || /de altitude/.test(climateLower)) {
    return 'Planalto / Serra'
  }
  if (cats.has('floresta') || /floresta|amazôni|selva|mata/.test(biomeLower)) {
    return 'Planície / Vale Florestal'
  }
  if (cats.has('urbano') || cats.has('capital')) {
    return 'Planície / Vale Urbano'
  }
  return 'Relevo Misto / Ondulado'
}

function derivePopulationDensityLabel(dest: GeoDestination): string {
  const cats = new Set(dest.categories || [])
  if (cats.has('capital')) {
    return 'Muito Alta (Grande Metrópole / Capital)'
  }
  if (cats.has('urbano')) {
    return 'Alta (Centro Urbano)'
  }
  if (cats.has('extremo') || cats.has('polar') || cats.has('deserto') || cats.has('floresta')) {
    return 'Muito Baixa (Área Natural / Remota)'
  }
  if (cats.has('natureza')) {
    return 'Baixa (Região Preservada)'
  }
  if (cats.has('ilha') || cats.has('praia') || cats.has('cultura') || cats.has('monumento')) {
    return 'Moderada (Área Histórica / Turística)'
  }
  return 'Moderada'
}

function deriveVegetationFallback(dest: GeoDestination): string {
  const climateLower = String(dest.climate || '').toLowerCase()
  const absLat = Math.abs(Number(dest.lat || 0))
  if (/polar|glacial|subpolar/.test(climateLower) || absLat >= 62) return 'Tundra e Vegetação Alpina'
  if (/desért|árido|semiárido/.test(climateLower)) return 'Vegetação Árida / Xerófita'
  if (/equatorial|tropical/.test(climateLower) || absLat < 23.5) return 'Vegetação Tropical / Subtropical'
  if (/mediterr/.test(climateLower)) return 'Vegetação Mediterrânea'
  return 'Vegetação Temperada / Mista'
}

export function computeGeoDnaClue(dest: GeoDestination): GeoDnaClue {
  const cc = String(dest.countryCode || '').trim().toUpperCase()
  const fallbackLC = COUNTRY_LANG_CURRENCY_FALLBACK[cc]

  const rawVeg = String(dest.biome || '').trim()
  const cleanVeg = rawVeg
    ? redactGeoPowerSpoilers(rawVeg, dest)
    : deriveVegetationFallback(dest)

  const language = String(dest.languageName || '').trim() || fallbackLC?.language || 'Idioma regional'
  const currency = String(dest.currencyName || '').trim() || fallbackLC?.currency || 'Moeda nacional'

  return {
    relief: deriveReliefLabel(dest),
    populationDensity: derivePopulationDensityLabel(dest),
    vegetation: cleanVeg || deriveVegetationFallback(dest),
    language,
    currency,
  }
}

export function computeGhostDistanceBand(distanceKm: number): GeoGhostDistanceBand {
  const d = Math.max(0, Number.isFinite(distanceKm) ? distanceKm : 0)
  if (d < 50) {
    return {
      minKm: 0,
      maxKm: 50,
      label: 'Menos de 50 km',
      tier: 'ultra_hot',
      flavor: 'Sinal fantasma escaldante!',
    }
  }
  if (d < 150) {
    return {
      minKm: 50,
      maxKm: 150,
      label: '50 km – 150 km',
      tier: 'hot',
      flavor: 'Muito perto do alvo!',
    }
  }
  if (d < 400) {
    return {
      minKm: 150,
      maxKm: 400,
      label: '150 km – 400 km',
      tier: 'warm',
      flavor: 'Na mesma região!',
    }
  }
  if (d < 900) {
    return {
      minKm: 400,
      maxKm: 900,
      label: '400 km – 900 km',
      tier: 'medium',
      flavor: 'Distância regional moderada',
    }
  }
  if (d < 2000) {
    return {
      minKm: 900,
      maxKm: 2000,
      label: '900 km – 2.000 km',
      tier: 'cool',
      flavor: 'Mesmo quadrante continental',
    }
  }
  if (d < 4500) {
    return {
      minKm: 2000,
      maxKm: 4500,
      label: '2.000 km – 4.500 km',
      tier: 'cold',
      flavor: 'Distância inter-regional longa',
    }
  }
  if (d < 8500) {
    return {
      minKm: 4500,
      maxKm: 8500,
      label: '4.500 km – 8.500 km',
      tier: 'far',
      flavor: 'Outro lado do oceano',
    }
  }
  return {
    minKm: 8500,
    maxKm: null,
    label: 'Mais de 8.500 km',
    tier: 'abyss',
    flavor: 'Extremo oposto do globo!',
  }
}

export function computeTrafficDetectiveClue(dest: GeoDestination): GeoTrafficClue {
  const cc = String(dest.countryCode || '').trim().toUpperCase()
  const isLeft = LEFT_HAND_TRAFFIC_COUNTRIES.has(cc)
  const rawSign =
    COUNTRY_SIGN_FEATURES[cc] ||
    CONTINENT_SIGN_FALLBACK[dest.continent] ||
    'Sinalização viária seguindo símbolos internacionais com contraste elevado.'
  return {
    drivingSide: isLeft ? 'left' : 'right',
    drivingSideLabel: isLeft ? 'Mão inglesa (lado esquerdo)' : 'Mão direita (lado direito)',
    signFeature: redactGeoPowerSpoilers(rawSign, dest),
  }
}

export interface GeoSolarClue {
  dominantDirection: string
  dominantAzimuthDeg: number // 0 = N, 180 = S
  shadowDirection: string
  skyArcMode: 'north' | 'south' | 'zenith'
  elevationBand: string
  elevationNorm: number // 0..1 for SVG arc rendering
  thermalZone: string
  livePhaseLabel: string
  livePhaseEmoji: string
  liveDirectionPt: string
  liveAzimuthDeg: number | null
  isNightNow: boolean
  detectiveTip: string
}

const SOLAR_CARDINALS_PT = [
  'Norte (N)',
  'Nordeste (NE)',
  'Leste (L)',
  'Sudeste (SE)',
  'Sul (S)',
  'Sudoeste (SO)',
  'Oeste (O)',
  'Noroeste (NO)',
] as const

/**
 * Calculates both the dominant astronomical Sun position (solar noon culmination)
 * and the approximate real-time Sun phase/azimuth at the destination without
 * revealing exact latitude or clock time.
 */
export function computeSolarPositionClue(
  dest: Pick<GeoDestination, 'lat' | 'lng'>,
  now: Date = new Date()
): GeoSolarClue {
  const lat = Math.max(-89.5, Math.min(89.5, Number(dest.lat || 0)))
  const lng = ((((Number(dest.lng || 0) + 180) % 360) + 360) % 360) - 180

  // 1. Dominant sky position (solar noon culmination)
  let dominantDirection: string
  let dominantAzimuthDeg: number
  let shadowDirection: string
  let skyArcMode: 'north' | 'south' | 'zenith'
  let detectiveTip: string

  if (lat > 23.44) {
    dominantDirection = 'Sul (S)'
    dominantAzimuthDeg = 180
    shadowDirection = 'Norte (N)'
    skyArcMode = 'south'
    detectiveTip = 'Sol predominante ao Sul na bússola — sombras apontam para o Norte!'
  } else if (lat < -23.44) {
    dominantDirection = 'Norte (N)'
    dominantAzimuthDeg = 0
    shadowDirection = 'Sul (S)'
    skyArcMode = 'north'
    detectiveTip = 'Sol predominante ao Norte na bússola — sombras apontam para o Sul!'
  } else {
    dominantDirection =
      lat > 6
        ? 'Zênite / leve tendência ao Sul'
        : lat < -6
          ? 'Zênite / leve tendência ao Norte'
          : 'Zênite (quase a pino)'
    dominantAzimuthDeg = lat >= 0 ? 180 : 0
    shadowDirection = 'Sombras curtas sob os objetos'
    skyArcMode = 'zenith'
    detectiveTip = 'Sol quase a pino na faixa tropical — sombras são curtas e verticais!'
  }

  // 2. Approximate noon solar elevation band & thermal zone
  const avgNoonElev = 90 - Math.abs(lat)
  let elevationBand: string
  let elevationNorm: number
  let thermalZone: string
  if (avgNoonElev >= 72) {
    elevationBand = 'Muito alto (72°–90°)'
    thermalZone = 'Zona Equatorial / Tropical'
    elevationNorm = 0.9
  } else if (avgNoonElev >= 52) {
    elevationBand = 'Alto (52°–72°)'
    thermalZone = 'Zona Tropical / Subtropical'
    elevationNorm = 0.68
  } else if (avgNoonElev >= 32) {
    elevationBand = 'Moderado (32°–52°)'
    thermalZone = 'Zona Temperada'
    elevationNorm = 0.45
  } else {
    elevationBand = 'Baixo no horizonte (< 32°)'
    thermalZone = 'Alta Latitude / Polar'
    elevationNorm = 0.22
  }

  // 3. Real-time Sun altitude & rounded azimuth (NOAA simplified spherical model)
  const startOfYear = Date.UTC(now.getUTCFullYear(), 0, 0)
  const dayOfYear = Math.floor((now.getTime() - startOfYear) / 86_400_000)
  const utcHours =
    now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600

  const declRad = (23.44 * Math.PI / 180) * Math.sin((2 * Math.PI / 365) * (dayOfYear - 81))
  const solarHour = ((utcHours + lng / 15) % 24 + 24) % 24
  let hDeg = (solarHour - 12) * 15
  if (hDeg > 180) hDeg -= 360
  if (hDeg < -180) hDeg += 360

  const latRad = (lat * Math.PI) / 180
  const hRad = (hDeg * Math.PI) / 180

  const sinAlt = Math.max(
    -1,
    Math.min(1, Math.sin(latRad) * Math.sin(declRad) + Math.cos(latRad) * Math.cos(declRad) * Math.cos(hRad))
  )
  const altDeg = (Math.asin(sinAlt) * 180) / Math.PI

  // Azimuth measured clockwise from true North (0=N, 90=E, 180=S, 270=W)
  const azY = -Math.sin(hRad)
  const azX = Math.tan(declRad) * Math.cos(latRad) - Math.sin(latRad) * Math.cos(hRad)
  const rawAzDeg = ((Math.atan2(azY, azX) * 180) / Math.PI + 360) % 360
  const roundedAzDeg = (Math.round(rawAzDeg / 15) * 15) % 360

  let isNightNow = false
  let livePhaseEmoji = '☀️'
  let livePhaseLabel = 'Sol perto do ponto mais alto agora'
  let liveDirectionPt: string = SOLAR_CARDINALS_PT[Math.round(roundedAzDeg / 45) % 8]
  let liveAzimuthDeg: number | null = roundedAzDeg

  if (altDeg < -6) {
    isNightNow = true
    livePhaseEmoji = '🌙'
    livePhaseLabel = 'Noite agora no local'
    liveDirectionPt = 'Abaixo do horizonte'
    liveAzimuthDeg = null
  } else if (altDeg < 8 && hDeg < 0) {
    livePhaseEmoji = '🌅'
    livePhaseLabel = 'Amanhecendo agora'
  } else if (altDeg < 8 && hDeg >= 0) {
    livePhaseEmoji = '🌇'
    livePhaseLabel = 'Pôr do sol agora'
  } else if (Math.abs(hDeg) <= 22.5) {
    livePhaseEmoji = '☀️'
    livePhaseLabel = 'Sol perto do ponto mais alto agora'
  } else if (hDeg < -22.5) {
    livePhaseEmoji = '🌤️'
    livePhaseLabel = 'Manhã agora no local'
  } else {
    livePhaseEmoji = '⛅'
    livePhaseLabel = 'Tarde agora no local'
  }

  return {
    dominantDirection,
    dominantAzimuthDeg,
    shadowDirection,
    skyArcMode,
    elevationBand,
    elevationNorm,
    thermalZone,
    livePhaseLabel,
    livePhaseEmoji,
    liveDirectionPt,
    liveAzimuthDeg,
    isNightNow,
    detectiveTip,
  }
}

export function buildProgressiveEventClues(
  dest: GeoDestination,
  eventId: 'sinal_intermitente' | 'chefao_geografico',
  roundDurationSec = 60
): GeoTimedEventClue[] {
  const dur = Math.max(20, Math.round(Number(roundDurationSec || 60)))
  const dna = computeGeoDnaClue(dest)
  const traffic = computeTrafficDetectiveClue(dest)
  const hemisphere = dest.lat >= 0 ? 'Hemisfério Norte' : 'Hemisfério Sul'
  const climate = String(dest.climate || '').trim() || 'Temperado / Variável'
  const isDynInf = dest.id.startsWith('inf_')

  const rawFact = isDynInf
    ? ''
    : String(dest.culturalFact || dest.environmentalFact || dest.historicalFact || dest.curiosity || '').trim()
  const redactedFact = rawFact ? redactGeoPowerSpoilers(rawFact, dest) : ''

  if (eventId === 'sinal_intermitente') {
    const marks = dur <= 32 ? [8, 16, 24] : [10, 20, 30]
    const clue3Text = redactedFact
      ? redactedFact
      : `Continente: ${dest.continent} • Densidade: ${dna.populationDensity}.`
    return [
      {
        atSec: marks[0],
        phaseLabel: `Sinal #1 • ${marks[0]}s`,
        emoji: '📡',
        text: `${hemisphere} • Clima ${climate} • Vegetação: ${dna.vegetation}`,
      },
      {
        atSec: marks[1],
        phaseLabel: `Sinal #2 • ${marks[1]}s`,
        emoji: '🛰️',
        text: `Relevo: ${dna.relief} • ${traffic.drivingSideLabel} • Idioma: ${dna.language} • Moeda: ${dna.currency}`,
      },
      {
        atSec: marks[2],
        phaseLabel: `Sinal #3 • ${marks[2]}s`,
        emoji: '🔓',
        text: clue3Text,
      },
    ]
  }

  // chefao_geografico
  const clampMark = (ratio: number) => Math.max(8, Math.min(Math.max(10, dur - 8), Math.round(dur * ratio)))
  const m1 = clampMark(0.2)
  const m2 = Math.max(m1 + 4, clampMark(0.45))
  const m3 = Math.max(m2 + 4, clampMark(0.7))
  const bossSecret = redactedFact
    ? `${redactedFact} • Continente: ${dest.continent}.`
    : `Destino localizado no continente: ${dest.continent}.`

  return [
    {
      atSec: Math.min(m1, Math.max(8, dur - 6)),
      phaseLabel: 'Dossiê I — Terreno',
      emoji: '👑',
      text: `${hemisphere} • Relevo: ${dna.relief} • Clima ${climate} • Vegetação: ${dna.vegetation}`,
    },
    {
      atSec: Math.min(m2, Math.max(10, dur - 4)),
      phaseLabel: 'Dossiê II — Sinais',
      emoji: '🛡️',
      text: `${traffic.drivingSideLabel} • ${traffic.signFeature} • Densidade: ${dna.populationDensity} • Idioma: ${dna.language} (${dna.currency})`,
    },
    {
      atSec: Math.min(m3, Math.max(12, dur - 2)),
      phaseLabel: 'Dossiê III — Arquivo Secreto',
      emoji: '🗝️',
      text: bossSecret,
    },
  ]
}

/**
 * Calculates approximate solar altitude in degrees using a simplified NOAA spherical model.
 * Positive values indicate daylight; >= 6° reliably excludes dusk/dawn/night even at high latitudes.
 */
export function computeSolarAltitudeDeg(lat: number, lng: number, date: Date): number {
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 0)
  const dayOfYear = Math.floor((date.getTime() - startOfYear) / 86_400_000)
  const utcHours =
    date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600
  const declRad = ((23.44 * Math.PI) / 180) * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81))
  const solarHour = (((utcHours + lng / 15) % 24) + 24) % 24
  let hDeg = (solarHour - 12) * 15
  if (hDeg > 180) hDeg -= 360
  if (hDeg < -180) hDeg += 360
  const latRad = (lat * Math.PI) / 180
  const hRad = (hDeg * Math.PI) / 180
  const sinAlt = Math.max(
    -1,
    Math.min(1, Math.sin(latRad) * Math.sin(declRad) + Math.cos(latRad) * Math.cos(declRad) * Math.cos(hRad))
  )
  return (Math.asin(sinAlt) * 180) / Math.PI
}

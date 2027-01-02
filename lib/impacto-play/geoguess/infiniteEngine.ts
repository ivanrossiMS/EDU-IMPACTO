import crypto from 'node:crypto'
import net from 'node:net'
import {
  ALL_GEOGUESS_EVENT_IDS,
  GEOGUESS_MODES,
  type GeoCategoryTag,
  type GeoContinent,
  type GeoDestination,
  type GeoEventId,
  type GeoModeId,
  type GeoSourceProvider,
  type GeoStreetGraphEdge,
  type GeoStreetGraphNodeServer,
  type GeoStreetGraphStore,
  type GeoStreetViewProvider,
} from './types'
import { computeBearingDegrees, haversineDistanceKm, resolveBrazilRegion, seededHash } from './scoring'
import {
  normalizeGeoEventEffects,
  type GeoEventEffectsConfig,
} from './geoEffectsConfig'
import { computeSolarAltitudeDeg } from './geoIntelMeta'
import {
  INFINITE_BRAZIL_ZONES,
  INFINITE_WORLD_ZONES,
  type InfiniteZone,
} from './infiniteZones'
import { isUnhealthyGeoMediaHost, probeGeoMediaImageUrl } from './imageMime'
import { extractPanoramaxTileMeta } from './panoTiling'
import { evaluateGeoPhotoQuality, isSafeGeoDestinationPhoto } from './photoQualityGuard'

export { INFINITE_BRAZIL_ZONES, INFINITE_WORLD_ZONES, type InfiniteZone } from './infiniteZones'

const UA = 'ImpactoEduGeoGuess/1.0 (+https://colegioimpacto.edu.br; contato@colegioimpacto.edu.br)'

const COUNTRY_EDU_META: Record<
  string,
  { language: string; currency: string; continent: GeoContinent; biome: string; climate: string }
> = {
  BR: { language: 'Português', currency: 'Real (BRL)', continent: 'América do Sul', biome: 'Diverso (Mata Atlântica / Cerrado / Amazônia)', climate: 'Tropical / Subtropical' },
  AR: { language: 'Espanhol', currency: 'Peso Argentino (ARS)', continent: 'América do Sul', biome: 'Pampa / Estepe', climate: 'Temperado' },
  CL: { language: 'Espanhol', currency: 'Peso Chileno (CLP)', continent: 'América do Sul', biome: 'Mediterrâneo / Andino', climate: 'Mediterrâneo / Frio' },
  UY: { language: 'Espanhol', currency: 'Peso Uruguaio (UYU)', continent: 'América do Sul', biome: 'Pampa', climate: 'Subtropical Úmido' },
  CO: { language: 'Espanhol', currency: 'Peso Colombiano (COP)', continent: 'América do Sul', biome: 'Andino / Tropical', climate: 'Tropical de Altitude' },
  PE: { language: 'Espanhol / Quéchua', currency: 'Sol (PEN)', continent: 'América do Sul', biome: 'Deserto Costeiro / Andes', climate: 'Árido / Andino' },
  EC: { language: 'Espanhol', currency: 'Dólar Americano (USD)', continent: 'América do Sul', biome: 'Andino / Equatorial', climate: 'Equatorial de Altitude' },
  US: { language: 'Inglês', currency: 'Dólar Americano (USD)', continent: 'América do Norte', biome: 'Urbano / Temperado', climate: 'Continental / Subtropical' },
  CA: { language: 'Inglês / Francês', currency: 'Dólar Canadense (CAD)', continent: 'América do Norte', biome: 'Floresta Temperada / Boreal', climate: 'Continental Frio' },
  MX: { language: 'Espanhol', currency: 'Peso Mexicano (MXN)', continent: 'América do Norte', biome: 'Planalto / Tropical', climate: 'Subtropical de Altitude' },
  CR: { language: 'Espanhol', currency: 'Colón (CRC)', continent: 'América Central', biome: 'Floresta Tropical', climate: 'Tropical' },
  PA: { language: 'Espanhol', currency: 'Balboa / USD', continent: 'América Central', biome: 'Floresta Tropical', climate: 'Tropical Úmido' },
  FR: { language: 'Francês', currency: 'Euro (EUR)', continent: 'Europa', biome: 'Floresta Temperada', climate: 'Oceânico / Temperado' },
  PT: { language: 'Português', currency: 'Euro (EUR)', continent: 'Europa', biome: 'Mediterrâneo', climate: 'Mediterrâneo Atlântico' },
  ES: { language: 'Espanhol', currency: 'Euro (EUR)', continent: 'Europa', biome: 'Mediterrâneo', climate: 'Mediterrâneo' },
  IT: { language: 'Italiano', currency: 'Euro (EUR)', continent: 'Europa', biome: 'Mediterrâneo', climate: 'Mediterrâneo / Temperado' },
  DE: { language: 'Alemão', currency: 'Euro (EUR)', continent: 'Europa', biome: 'Floresta Temperada', climate: 'Temperado Oceânico' },
  GB: { language: 'Inglês', currency: 'Libra Esterlina (GBP)', continent: 'Europa', biome: 'Floresta Temperada', climate: 'Oceânico Úmido' },
  NL: { language: 'Neerlandês', currency: 'Euro (EUR)', continent: 'Europa', biome: 'Planície Costeira', climate: 'Oceânico Temperado' },
  BE: { language: 'Francês / Neerlandês', currency: 'Euro (EUR)', continent: 'Europa', biome: 'Floresta Temperada', climate: 'Oceânico Temperado' },
  CH: { language: 'Alemão / Francês / Italiano', currency: 'Franco Suíço (CHF)', continent: 'Europa', biome: 'Alpino / Temperado', climate: 'Continental Alpino' },
  AT: { language: 'Alemão', currency: 'Euro (EUR)', continent: 'Europa', biome: 'Alpino / Temperado', climate: 'Continental' },
  CZ: { language: 'Tcheco', currency: 'Coroa Tcheca (CZK)', continent: 'Europa', biome: 'Floresta Temperada', climate: 'Continental Temperado' },
  PL: { language: 'Polonês', currency: 'Złoty (PLN)', continent: 'Europa', biome: 'Floresta Temperada', climate: 'Continental' },
  SE: { language: 'Sueco', currency: 'Coroa Sueca (SEK)', continent: 'Europa', biome: 'Taiga / Boreal', climate: 'Subártico / Temperado' },
  NO: { language: 'Norueguês', currency: 'Coroa Norueguesa (NOK)', continent: 'Europa', biome: 'Fjordes / Boreal', climate: 'Oceânico Frio' },
  GR: { language: 'Grego', currency: 'Euro (EUR)', continent: 'Europa', biome: 'Mediterrâneo', climate: 'Mediterrâneo Quente' },
  IE: { language: 'Inglês / Irlandês', currency: 'Euro (EUR)', continent: 'Europa', biome: 'Campos Verdes / Temperado', climate: 'Oceânico Úmido' },
  JP: { language: 'Japonês', currency: 'Iene (JPY)', continent: 'Ásia', biome: 'Floresta Temperada Subtropical', climate: 'Subtropical Úmido' },
  TW: { language: 'Mandarim', currency: 'Dólar de Taiwan (TWD)', continent: 'Ásia', biome: 'Floresta Subtropical', climate: 'Subtropical Úmido' },
  KR: { language: 'Coreano', currency: 'Won (KRW)', continent: 'Ásia', biome: 'Floresta Temperada', climate: 'Continental Monçônico' },
  TH: { language: 'Tailandês', currency: 'Baht (THB)', continent: 'Ásia', biome: 'Floresta Tropical', climate: 'Tropical Monçônico' },
  SG: { language: 'Inglês / Malaio / Mandarim', currency: 'Dólar de Singapura (SGD)', continent: 'Ásia', biome: 'Floresta Equatorial', climate: 'Equatorial Úmido' },
  IN: { language: 'Hindi / Inglês', currency: 'Rúpia Indiana (INR)', continent: 'Ásia', biome: 'Planície / Tropical', climate: 'Subtropical Semiárido' },
  TR: { language: 'Turco', currency: 'Lira Turca (TRY)', continent: 'Ásia', biome: 'Mediterrâneo / Estepe', climate: 'Mediterrâneo Continental' },
  AE: { language: 'Árabe', currency: 'Dirham (AED)', continent: 'Ásia', biome: 'Deserto Árabe', climate: 'Desértico Quente' },
  ID: { language: 'Indonésio', currency: 'Rupia Indonésia (IDR)', continent: 'Ásia', biome: 'Floresta Equatorial', climate: 'Equatorial' },
  ZA: { language: 'Inglês / Zulu / Africâner', currency: 'Rand (ZAR)', continent: 'África', biome: 'Fynbos / Mediterrâneo', climate: 'Mediterrâneo' },
  MA: { language: 'Árabe / Francês', currency: 'Dirham Marroquino (MAD)', continent: 'África', biome: 'Semiárido / Atlas', climate: 'Semiárido Quente' },
  EG: { language: 'Árabe', currency: 'Libra Egípcia (EGP)', continent: 'África', biome: 'Deserto / Vale do Nilo', climate: 'Desértico Árido' },
  KE: { language: 'Suaíli / Inglês', currency: 'Xelim Queniano (KES)', continent: 'África', biome: 'Savana / Planalto', climate: 'Subtropical de Altitude' },
  SN: { language: 'Francês / Wolof', currency: 'Franco CFA (XOF)', continent: 'África', biome: 'Sahel / Costeiro', climate: 'Tropical Semiárido' },
  AU: { language: 'Inglês', currency: 'Dólar Australiano (AUD)', continent: 'Oceania', biome: 'Costeiro / Temperado', climate: 'Subtropical / Oceânico' },
  NZ: { language: 'Inglês / Maori', currency: 'Dólar Neozelandês (NZD)', continent: 'Oceania', biome: 'Floresta Temperada', climate: 'Oceânico Temperado' },
  RE: { language: 'Francês / Crioulo Reunionense', currency: 'Euro (EUR)', continent: 'África', biome: 'Ilha Vulcânica / Tropical', climate: 'Tropical Oceânico' },
  YT: { language: 'Francês / Shimaore', currency: 'Euro (EUR)', continent: 'África', biome: 'Ilha Tropical / Recife', climate: 'Tropical Marítimo' },
  MU: { language: 'Inglês / Francês / Crioulo', currency: 'Rúpia Mauriciana (MUR)', continent: 'África', biome: 'Ilha Tropical / Costeiro', climate: 'Tropical Oceânico' },
  NC: { language: 'Francês', currency: 'Franco CFP (XPF)', continent: 'Oceania', biome: 'Recife / Tropical Insular', climate: 'Tropical Oceânico' },
  PF: { language: 'Francês / Taitiano', currency: 'Franco CFP (XPF)', continent: 'Oceania', biome: 'Atol / Ilha Vulcânica', climate: 'Tropical Marítimo' },
  GP: { language: 'Francês / Crioulo', currency: 'Euro (EUR)', continent: 'América Central', biome: 'Floresta Tropical / Caribe', climate: 'Tropical Úmido' },
  MQ: { language: 'Francês / Crioulo', currency: 'Euro (EUR)', continent: 'América Central', biome: 'Floresta Tropical / Vulcânica', climate: 'Tropical Úmido' },
  GF: { language: 'Francês', currency: 'Euro (EUR)', continent: 'América do Sul', biome: 'Floresta Amazônica Equatorial', climate: 'Equatorial Úmido' },
  DK: { language: 'Dinamarquês', currency: 'Coroa Dinamarquesa (DKK)', continent: 'Europa', biome: 'Planície Costeira / Temperado', climate: 'Oceânico Temperado' },
  FI: { language: 'Finlandês / Sueco', currency: 'Euro (EUR)', continent: 'Europa', biome: 'Taiga / Lagos Boreais', climate: 'Boreal / Subártico' },
  HR: { language: 'Croata', currency: 'Euro (EUR)', continent: 'Europa', biome: 'Mediterrâneo / Cárstico', climate: 'Mediterrâneo / Continental' },
  HU: { language: 'Húngaro', currency: 'Florim (HUF)', continent: 'Europa', biome: 'Planície Panônica / Temperado', climate: 'Continental Temperado' },
  EE: { language: 'Estoniano', currency: 'Euro (EUR)', continent: 'Europa', biome: 'Floresta Mista / Báltico', climate: 'Continental Frio' },
  PH: { language: 'Filipino / Inglês', currency: 'Peso Filipino (PHP)', continent: 'Ásia', biome: 'Arquipélago Tropical', climate: 'Tropical Monçônico' },
  GE: { language: 'Georgiano', currency: 'Lari (GEL)', continent: 'Ásia', biome: 'Cáucaso / Subtropical', climate: 'Subtropical Úmido / Alpino' },
  HK: { language: 'Cantonês / Inglês', currency: 'Dólar de Hong Kong (HKD)', continent: 'Ásia', biome: 'Costeiro Subtropical / Urbano', climate: 'Subtropical Úmido' },
  TN: { language: 'Árabe / Francês', currency: 'Dinar Tunisiano (TND)', continent: 'África', biome: 'Mediterrâneo / Semiárido', climate: 'Mediterrâneo Quente' },
  IS: { language: 'Islandês', currency: 'Coroa Islandesa (ISK)', continent: 'Europa', biome: 'Tundra / Campos Vulcânicos', climate: 'Subpolar Oceânico' },
  RO: { language: 'Romeno', currency: 'Leu Romeno (RON)', continent: 'Europa', biome: 'Floresta Temperada / Cárpatos', climate: 'Continental Temperado' },
  BG: { language: 'Búlgaro', currency: 'Lev Búlgaro (BGN)', continent: 'Europa', biome: 'Floresta Temperada / Mar Negro', climate: 'Continental / Mediterrâneo' },
  LU: { language: 'Luxemburguês / Francês / Alemão', currency: 'Euro (EUR)', continent: 'Europa', biome: 'Floresta Temperada / Ardenas', climate: 'Oceânico Temperado' },
}

export const COUNTRY_SIGN_CLUES: Record<string, { original: string; translated: string }> = {
  BR: { original: 'PARE • Sentido Obrigatório • Lixeira Seletiva', translated: 'Sinalização viária em língua portuguesa com padrão de trânsito do cone sul.' },
  AR: { original: 'PARE • Avenida • Colectivo / Parada', translated: 'Placa urbana em espanhol rioplatense indicando parada de ônibus local.' },
  CL: { original: 'CEDER EL PASO • Micro / Metro', translated: 'Sinalização em espanhol andino próxima ao transporte coletivo.' },
  UY: { original: 'PARE • Rambla • Ómnibus', translated: 'Referência viária em espanhol do Prata comum em avenidas costeiras.' },
  CO: { original: 'PARE • Carrera / Calle • Transmilenio', translated: 'Sistema de endereçamento em grade típico de grandes cidades andinas em espanhol.' },
  PE: { original: 'PARE • Jirón / Avenida • Paradero', translated: 'Nomenclatura tradicional de ruas em espanhol com influência colonial.' },
  EC: { original: 'PARE • Pasaje / Avenida • Trolebús', translated: 'Sinalização urbana equatorial em espanhol com altitude elevada.' },
  US: { original: 'STOP • ONE WAY • SPEED LIMIT 25 MPH', translated: 'Placa de trânsito em inglês usando sistema imperial (milhas por hora).' },
  CA: { original: 'STOP / ARRÊT • SPEED LIMIT 50 KM/H', translated: 'Sinalização bilíngue (inglês/francês) com limite em sistema métrico.' },
  MX: { original: 'ALTO • Eje Vial • Zócalo', translated: 'Placa de trânsito octogonal em espanhol característica da América do Norte.' },
  CR: { original: 'ALTO • Ceda el Paso • Pulpería', translated: 'Comércio de bairro e placa viária em espanhol tropical centro-americano.' },
  PA: { original: 'ALTO • Vía Expresa • Corredor', translated: 'Sinalização em espanhol de corredor viário próximo a vias marítimas.' },
  FR: { original: 'ARRÊT / CÉDEZ LE PASSAGE • Sens Interdit', translated: 'Placa viária em francês com código postal de 5 dígitos em placas azuis.' },
  PT: { original: 'STOP • Passadeira • Sentido Proibido', translated: 'Sinalização em português europeu com termologia típica da Península Ibérica.' },
  ES: { original: 'STOP • Ceda el Paso • Calle Peatonal', translated: 'Indicação de rua para pedestres em espanhol europeu.' },
  IT: { original: 'STOP • Senso Unico • ZTL', translated: 'Zona de tráfego limitado sinalizada em italiano nos centros históricos.' },
  DE: { original: 'Einbahnstraße • Ausgang • Fußgängerzone', translated: 'Sinalização viária em alemão com característico "ß" (Eszett).' },
  GB: { original: 'GIVE WAY • LOOK RIGHT • 30 MPH', translated: 'Trânsito pela mão esquerda com placas em inglês e velocidade em milhas.' },
  NL: { original: 'FIETSPAD • Eenrichtingsverkeer • Centrum', translated: 'Ciclovia prioritária sinalizada em neerlandês em terreno plano.' },
  BE: { original: 'CENTRE / CENTRUM • PARKING', translated: 'Placas frequentemente bilíngues (francês e neerlandês) na Europa Ocidental.' },
  CH: { original: 'Ausfahrt / Sortie • 50 km/h', translated: 'Sinalização alpina multilíngue (alemão, francês ou italiano).' },
  AT: { original: 'Einfahrt verboten • Haltestelle', translated: 'Placa de ponto de transporte em alemão típico da Europa Central.' },
  CZ: { original: 'POZOR • Jednosměrný provoz • Zastávka', translated: 'Idioma eslavo com acentos diacríticos (ř, š, č) em placas urbanas.' },
  PL: { original: 'USTĄP • Ulica • Przystanek', translated: 'Sinalização em polonês reconhecível pelas letras ł, ą, ę e cz.' },
  SE: { original: 'Gångfartsområde • Ej infart', translated: 'Placa nórdica amarela/vermelha com letras å, ä e ö.' },
  NO: { original: 'Vikeplikt • Innkjøring forbudt', translated: 'Sinalização escandinava reconhecível pelas letras ø, æ e å.' },
  GR: { original: 'ΣΤΟΠ • ΟΔΟΣ • ΕΞΟΔΟΣ', translated: 'Alfabeto grego presente em placas viárias e fachadas comerciais.' },
  IE: { original: 'SLOW / GO MALL • Way Out', translated: 'Placas bilíngues em inglês e gaélico irlandês com direção pela esquerda.' },
  JP: { original: '止まれ • 出口 • 駅前通り', translated: 'Sinalização triangular vermelha com caracteres kanji/hiragana e mão esquerda.' },
  TW: { original: '停 • 單行道 • 捷運站', translated: 'Caracteres chineses tradicionais em placas urbanas com trânsito à direita.' },
  KR: { original: '정지 • 일방통행 • 출구', translated: 'Escrita Hangul (círculos e traços geométricos) em sinais de trânsito urbanos.' },
  TH: { original: 'หยุด • ทางออก • ถนน', translated: 'Alfabeto tailandês arredondado presente em placas azuis e comerciais.' },
  SG: { original: 'EXIT • HDB • Please Queue Here', translated: 'Sinalização limpa em inglês combinada a idiomas asiáticos no equador.' },
  IN: { original: 'STOP • मार्ग • धीमे चलें', translated: 'Sinalização bilíngue com escrita Devanagari e trânsito pela mão esquerda.' },
  TR: { original: 'DUR • Cadde • Çıkış', translated: 'Placa viária em turco reconhecível pelas letras ş, ğ, ç e ı sem pingo.' },
  AE: { original: 'قف • مخرج • طريق سريع', translated: 'Escrita árabe acompanhada de tradução em inglês em grandes vias expressas.' },
  ID: { original: 'BERHENTI • Jalan • Keluar', translated: 'Placas urbanas em bahasa indonésio com tráfego pela mão esquerda.' },
  ZA: { original: 'STOP • Robot Ahead • Way Out', translated: 'Sinalização em inglês sul-africano (semáforos são chamados de "robots").' },
  MA: { original: 'قف • STOP • Boulevard', translated: 'Sinalização bilíngue combinando escrita árabe e francês no norte da África.' },
  EG: { original: 'قف • شارع • مخرج', translated: 'Placas em árabe moderno com numeração indo-arábica oriental.' },
  KE: { original: 'STOP • Stage / Matatu • Hakuna Park', translated: 'Sinalização em inglês e suaíli em corredor urbano tropical de altitude.' },
  SN: { original: 'STOP • Sens Interdit • Boulangerie', translated: 'Comércio e sinalização em francês na costa oeste africana.' },
  AU: { original: 'GIVE WAY • 50 km/h • School Zone', translated: 'Trânsito pela mão esquerda com placas brancas e amarelas em inglês.' },
  NZ: { original: 'GIVE WAY • Exit • Ara / Street', translated: 'Placas em inglês com ocasionais referências em língua maori e mão esquerda.' },
  RE: { original: 'CÉDEZ LE PASSAGE • Sens Interdit • Saint-Denis', translated: 'Sinalização viária francesa em ilha vulcânica tropical do Oceano Índico.' },
  YT: { original: 'ARRÊT • Sens Interdit • Route Nationale', translated: 'Placas no padrão francês em ilha tropical no canal de Moçambique.' },
  MU: { original: 'STOP • GIVE WAY • Speed Limit 60', translated: 'Trânsito pela mão esquerda com sinalização em inglês e francês.' },
  NC: { original: 'CÉDEZ LE PASSAGE • Voie Rapide • Nouméa', translated: 'Sinalização viária no padrão francês no Pacífico Sul com mão direita.' },
  PF: { original: 'STOP • Route de Ceinture • Papeete', translated: 'Placas no padrão francês em estradas litorâneas da Polinésia.' },
  GP: { original: 'CÉDEZ LE PASSAGE • Commune • Sens Interdit', translated: 'Sinalização francesa em arquipélago caribenho com direção à direita.' },
  MQ: { original: 'ARRÊT • Bourg • Route Départementale', translated: 'Placas viárias no padrão francês em ilha tropical do Caribe.' },
  GF: { original: 'CÉDEZ LE PASSAGE • Route Nationale • Cayenne', translated: 'Sinalização francesa em área equatorial amazônica com mão direita.' },
  DK: { original: 'UBETINGET VIGEPLIGT • Ensrettet • Gade', translated: 'Sinalização nórdica com letras æ, ø e å e forte cultura de ciclovias.' },
  FI: { original: 'VÄISTÄMISVELVOLLISUUS • Katu • Ulos', translated: 'Placas bilíngues em finlandês e sueco em região de lagos boreais.' },
  HR: { original: 'STOP • Jednosmjerna ulica • Izlaz', translated: 'Sinalização em croata com letras č, ć, ž, š e autoestradas verdes.' },
  HU: { original: 'ELSŐBBSÉGADÁS • Utca • Kijárat', translated: 'Placas em húngaro reconhecíveis pelos acentos ő e ű na Europa Central.' },
  EE: { original: 'ANNA TEED • Tänav • Väljasõit', translated: 'Sinalização em estoniano com vogais õ, ä, ö e ü na costa do Báltico.' },
  PH: { original: 'STOP • ONE WAY • Jeepney Stop', translated: 'Placas urbanas em inglês e filipino com trânsito pela mão direita.' },
  GE: { original: 'სტოპ • STOP • გამოსასვლელი', translated: 'Escrita georgiana arredondada acompanhada de transliteração latina.' },
  HK: { original: 'STOP • 停 • KEEP LEFT', translated: 'Placas bilíngues em inglês e chinês tradicional com trânsito pela esquerda.' },
  TN: { original: 'قف • STOP • Rue / شارع', translated: 'Placas bilíngues em árabe e francês típicas do norte africano mediterrâneo.' },
  IS: { original: 'STÖÐVA • Þ • Ð • Vegur', translated: 'Sinalização nórdica com letras islandesas exclusivas (þ, ð) em paisagem vulcânica.' },
  RO: { original: 'OPRIRE • Strada • Ieșire', translated: 'Placas viárias em romeno com letras ă, â, î, ș e ț no leste europeu.' },
  BG: { original: 'СТОП • Улица • Изход', translated: 'Sinalização em alfabeto cirílico búlgaro frequentemente com transcrição latina.' },
  LU: { original: 'STOP • Rue / Straße • Sortie', translated: 'Sinalização multilíngue em francês, alemão e luxemburguês com placas amarelas.' },
}

const POLAR_ZONES = new Set(['no_oslo', 'se_stockholm', 'ch_zurich', 'ch_geneva', 'ca_vancouver', 'ca_montreal', 'gb_edinburgh', 'fi_helsinki', 'dk_copenhagen', 'ee_tallinn', 'is_iceland'])
const TROPICAL_ZONES = new Set([
  'br_am_manaus', 'br_pa_belem', 'br_rj_cap', 'br_rj_niteroi', 'br_ba_salvador',
  'br_pe_recife', 'br_ce_fortaleza', 'br_rn_natal', 'br_pb_jp', 'br_al_maceio',
  'br_se_aracaju', 'br_ma_saoluis', 'br_pi_teresina', 'br_to_palmas', 'br_ro_pv',
  'us_miami', 'cr_sanjose', 'pa_panama', 'th_bangkok', 'th_chiangmai', 'sg_singapore', 'id_jakarta',
  'ph_manila', 're_reunion', 'yt_mayotte', 'mu_portlouis', 'nc_noumea', 'pf_tahiti',
  'gp_guadeloupe', 'mq_martinique', 'gf_cayenne', 'tw_kaohsiung', 'tw_tainan',
])
const ISLAND_ZONES = new Set([
  'br_sc_floripa', 'br_ma_saoluis', 'jp_tokyo', 'jp_kyoto', 'jp_osaka', 'jp_nagoya',
  'tw_taipei', 'tw_taichung', 'tw_tainan', 'tw_kaohsiung', 'hk_hongkong', 'ph_manila',
  'sg_singapore', 'id_jakarta', 'nz_auckland', 'nz_wellington', 'nz_christchurch',
  'gb_london', 'gb_edinburgh', 'ie_dublin', 're_reunion', 'yt_mayotte', 'mu_portlouis',
  'nc_noumea', 'pf_tahiti', 'gp_guadeloupe', 'mq_martinique',
])
const EXTREME_ZONES = new Set([
  'br_am_manaus', 'br_ro_pv', 'ec_quito', 'cl_valparaiso', 'sn_dakar',
  'eg_cairo', 'ke_nairobi', 'ma_marrakech', 'ma_north', 'za_capetown', 'ae_dubai', 'in_delhi',
  're_reunion', 'yt_mayotte', 'gf_cayenne', 'ge_tbilisi',
])
const NIGHT_CITY_ZONES = new Set([
  'us_nyc', 'us_la', 'us_chicago', 'us_miami', 'us_boston', 'jp_tokyo', 'jp_osaka', 'jp_nagoya', 'kr_seoul',
  'fr_paris', 'gb_london', 'de_berlin', 'es_madrid', 'es_barcelona', 'it_rome', 'hk_hongkong',
  'ae_dubai', 'sg_singapore', 'th_bangkok', 'tr_istanbul', 'br_sp_cap', 'br_rj_cap',
  'au_sydney', 'au_melbourne', 'ar_buenos_aires', 'mx_cdmx', 'tw_taipei', 'hu_budapest', 'cz_prague',
])

function resolveZoneCategories(zone: InfiniteZone, isBrazil: boolean): GeoCategoryTag[] {
  const cats = new Set<GeoCategoryTag>(['urbano'])
  if (isBrazil || zone.countryCode === 'BR') cats.add('brasil')
  if (POLAR_ZONES.has(zone.id)) cats.add('polar')
  if (TROPICAL_ZONES.has(zone.id)) cats.add('tropical')
  if (ISLAND_ZONES.has(zone.id)) cats.add('ilha')
  if (EXTREME_ZONES.has(zone.id)) cats.add('extremo')
  if (NIGHT_CITY_ZONES.has(zone.id)) cats.add('noturno')
  return Array.from(cats)
}

export interface RawStreetSpot {
  sourceProvider: GeoSourceProvider
  lat: number
  lng: number
  imageUrl: string
  imageHdUrl?: string | null
  tileTemplate?: string | null
  tileCols?: number | null
  tileRows?: number | null
  isPanorama360: boolean
  headingDeg: number | null
  attribution: string
  license: string
  sourceUrl: string
  prevUrl?: string | null
  nextUrl?: string | null
  itemUrl?: string | null
  collectionId?: string | null
  urlHash?: string
  qualityScore?: number
}

export function hashGeoSpotUrl(url: string): string {
  return crypto.createHash('sha1').update(String(url || '').trim()).digest('hex').slice(0, 12)
}

interface PanoramaxZoneCacheEntry {
  spots: RawStreetSpot[]
  fetchedAt: number
  nextStrategyIdx: number
  expiresAt: number
}

const PANORAMAX_MAX_CONCURRENT = 5
const PANORAMAX_POOL_TTL_MS = 45 * 60_000
const PANORAMAX_NEG_TTL_MS = 20 * 60_000
const PANORAMAX_POOL_MAX_ZONES = 150
const PANORAMAX_429_COOLDOWN_MS = 20_000

const gPanoramaxState = globalThis as unknown as {
  __impactoPanoramaxActive?: number
  __impactoPanoramaxQueue?: Array<() => void>
  __impactoPanoramaxRateLimitUntil?: number
  __impactoPanoramaxZonePoolCache?: Map<string, PanoramaxZoneCacheEntry>
  __impactoPanoramaxNegCache?: Map<string, number>
}

function getPanoramaxZoneCache(): Map<string, PanoramaxZoneCacheEntry> {
  if (!gPanoramaxState.__impactoPanoramaxZonePoolCache) {
    gPanoramaxState.__impactoPanoramaxZonePoolCache = new Map()
  }
  return gPanoramaxState.__impactoPanoramaxZonePoolCache
}

function getPanoramaxNegCache(): Map<string, number> {
  if (!gPanoramaxState.__impactoPanoramaxNegCache) {
    gPanoramaxState.__impactoPanoramaxNegCache = new Map()
  }
  return gPanoramaxState.__impactoPanoramaxNegCache
}

function setPanoramaxZoneCache(zoneKey: string, entry: PanoramaxZoneCacheEntry) {
  const cache = getPanoramaxZoneCache()
  cache.delete(zoneKey)
  cache.set(zoneKey, entry)
  if (cache.size > PANORAMAX_POOL_MAX_ZONES) {
    const oldest = cache.keys().next().value
    if (oldest) cache.delete(oldest)
  }
}

function markPanoramaxNegCache(zoneKey: string) {
  const cache = getPanoramaxNegCache()
  cache.delete(zoneKey)
  cache.set(zoneKey, Date.now() + PANORAMAX_NEG_TTL_MS)
  if (cache.size > PANORAMAX_POOL_MAX_ZONES) {
    const oldest = cache.keys().next().value
    if (oldest) cache.delete(oldest)
  }
}

function isPanoramaxRateLimited(): boolean {
  return Date.now() < (gPanoramaxState.__impactoPanoramaxRateLimitUntil || 0)
}

async function runPanoramaxThrottled<T>(fn: () => Promise<T>): Promise<T> {
  if (!gPanoramaxState.__impactoPanoramaxQueue) {
    gPanoramaxState.__impactoPanoramaxQueue = []
  }
  if (typeof gPanoramaxState.__impactoPanoramaxActive !== 'number') {
    gPanoramaxState.__impactoPanoramaxActive = 0
  }
  if (gPanoramaxState.__impactoPanoramaxActive >= PANORAMAX_MAX_CONCURRENT) {
    await new Promise<void>(resolve => {
      gPanoramaxState.__impactoPanoramaxQueue!.push(resolve)
    })
  }
  gPanoramaxState.__impactoPanoramaxActive += 1
  try {
    return await fn()
  } finally {
    gPanoramaxState.__impactoPanoramaxActive = Math.max(0, (gPanoramaxState.__impactoPanoramaxActive || 1) - 1)
    const next = gPanoramaxState.__impactoPanoramaxQueue?.shift()
    if (next) next()
  }
}

const PANORAMAX_DATETIME_SLICES = [
  '2024-07-01T00:00:00Z/..',
  '2023-01-01T00:00:00Z/2024-06-30T23:59:59Z',
  '2018-01-01T00:00:00Z/2022-12-31T23:59:59Z',
  '',
]

function jitterSubBbox(bbox: [number, number, number, number], seed: string): [number, number, number, number] {
  const [minLng, minLat, maxLng, maxLat] = bbox
  const spanLng = maxLng - minLng
  const spanLat = maxLat - minLat
  const subW = Math.min(spanLng, Math.max(0.04, spanLng * 0.48))
  const subH = Math.min(spanLat, Math.max(0.04, spanLat * 0.48))
  const rx = seededHash(`${seed}:x`)
  const ry = seededHash(`${seed}:y`)
  const startLng = minLng + rx * Math.max(0, spanLng - subW)
  const startLat = minLat + ry * Math.max(0, spanLat - subH)
  return [
    Number(startLng.toFixed(5)),
    Number(startLat.toFixed(5)),
    Number((startLng + subW).toFixed(5)),
    Number((startLat + subH).toFixed(5)),
  ]
}

function pickRandom<T>(arr: T[], seed: string): T {
  const idx = Math.floor(seededHash(seed) * arr.length) % arr.length
  return arr[idx]
}

function shuffleWithSeed<T>(arr: T[], seed: string): T[] {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(seededHash(`${seed}:s:${i}`) * (i + 1)) % (i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

const INDOOR_OR_OFFTOPIC_RE = /(indoor|interior|tunnel|underground|subway|metro_station|garage|parking_indoor|museum|mall|elevator|train_interior|bus_interior|stock[_ -]?car|race[_ -]?car|pit[_ -]?lane|showroom|bedroom|kitchen|bathroom|lobby|corridor|hallway|basement)/i

export function clusterAndRankPanoramaxFeatures(
  features: any[],
  opts?: {
    excludeUrlHashes?: Set<string>
    excludeCollections?: Set<string>
    minDistanceM?: number
    maxPerCollection?: number
    allowNight?: boolean
    requireWalkable?: boolean
  }
): RawStreetSpot[] {
  const excludeUrls = opts?.excludeUrlHashes || new Set<string>()
  const excludeCols = opts?.excludeCollections || new Set<string>()
  const allowNight = Boolean(opts?.allowNight)

  const parseAndScore = (f: any): (RawStreetSpot & { qualityScore: number; hasSeq: boolean }) | null => {
    const coords = f?.geometry?.coordinates
    const sdHref =
      f?.assets?.sd?.href && String(f.assets.sd.href).startsWith('https://')
        ? String(f.assets.sd.href)
        : null
    const hdHref =
      f?.assets?.hd?.href && String(f.assets.hd.href).startsWith('https://')
        ? String(f.assets.hd.href)
        : null
    const imageUrl = sdHref || hdHref
    if (!Array.isArray(coords) || coords.length < 2 || !imageUrl) return null
    const [lng, lat] = coords
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
    if (isUnhealthyGeoMediaHost(imageUrl)) return null

    const orient = f?.properties?.['pers:interior_orientation'] || {}
    const fov = Number(orient.field_of_view || 0)
    const dims = orient?.sensor_array_dimensions
    const sensorW = Array.isArray(dims) && dims.length === 2 ? Number(dims[0] || 0) : 0
    const sensorH = Array.isArray(dims) && dims.length === 2 ? Number(dims[1] || 0) : 0
    const projectionType = String(f?.properties?.exif?.['Xmp.GPano.ProjectionType'] || '').toLowerCase()

    const isEquirectByDims = sensorW >= 2048 && sensorH > 0 && sensorW >= sensorH * 1.9
    const is360 = fov >= 340 || (fov === 0 && (isEquirectByDims || projectionType === 'equirectangular'))
    if (!is360) return null
    // Reject tall portraits and low-res (<2048px) captures
    if (sensorH > 0 && sensorW > 0 && sensorH > sensorW * 1.05) return null
    if (sensorW > 0 && sensorW < 2048) return null

    // Reject severely tilted cameras (sky/ground/pocket shots)
    const pitchRaw = Number(f?.properties?.['pers:pitch'] ?? 0)
    const rollRaw = Number(f?.properties?.['pers:roll'] ?? 0)
    if (Number.isFinite(pitchRaw) && Math.abs(pitchRaw) > 22) return null
    if (Number.isFinite(rollRaw) && Math.abs(rollRaw) > 22) return null

    // Reject inaccurate GPS fixes or blurry low pixel-density captures
    const horizAcc = Number(f?.properties?.['quality:horizontal_accuracy'])
    if (Number.isFinite(horizAcc) && horizAcc > 50) return null
    const pxDensity = Number(f?.properties?.['panoramax:horizontal_pixel_density'])
    if (Number.isFinite(pxDensity) && pxDensity > 0 && pxDensity < 8) return null

    // Reject indoor, tunnel, garage, museum, or off-topic semantic tags / filenames
    const semRaw = Array.isArray(f?.properties?.semantics) ? JSON.stringify(f.properties.semantics) : ''
    const fileName = String(f?.properties?.['original_file:name'] || '')
    const titleStr = String(f?.properties?.title || '')
    if (
      INDOOR_OR_OFFTOPIC_RE.test(semRaw) ||
      INDOOR_OR_OFFTOPIC_RE.test(fileName) ||
      INDOOR_OR_OFFTOPIC_RE.test(titleStr)
    ) {
      return null
    }

    // Reject dark nighttime captures using true NOAA solar altitude (handles Nordic summer/winter accurately)
    const rawDt = f?.properties?.datetime
    if (!allowNight && rawDt) {
      const dtMs = Date.parse(String(rawDt))
      if (Number.isFinite(dtMs)) {
        const altDeg = computeSolarAltitudeDeg(Number(lat), Number(lng), new Date(dtMs))
        if (altDeg < 3) return null
      }
    }

    const urlHash = hashGeoSpotUrl(imageUrl)
    if (excludeUrls.has(urlHash)) return null

    const collectionId = f?.collection ? String(f.collection) : null
    if (collectionId && excludeCols.has(collectionId)) return null

    const links: Array<{ rel?: string; href?: string; title?: string }> = Array.isArray(f?.links) ? f.links : []
    const prevUrl =
      links.find(l => l.rel === 'prev' && l.href?.startsWith('https://api.panoramax.xyz/api/collections/'))?.href || null
    const nextUrl =
      links.find(l => l.rel === 'next' && l.href?.startsWith('https://api.panoramax.xyz/api/collections/'))?.href || null
    const itemUrl =
      links.find(l => l.rel === 'self' && l.href?.startsWith('https://api.panoramax.xyz/api/collections/'))?.href || null
    const licTitle = links.find(l => l.rel === 'license')?.title || 'CC-BY-SA-4.0'
    const producer = f?.providers?.[0]?.name || 'Contribuidor Panoramax'
    const headingRaw = f?.properties?.['view:azimuth']
    const headingDeg = typeof headingRaw === 'number' && Number.isFinite(headingRaw) ? headingRaw : 0
    const hasSeq = Boolean(prevUrl || nextUrl)

    let score = 0
    // Road continuity strongly favors real outdoor street-view sequences over random walls/interiors
    if (prevUrl && nextUrl) score += 35
    else if (hasSeq) score += 20

    if (sensorW >= 7680) score += 48
    else if (sensorW >= 5700) score += 34
    else if (sensorW >= 3840) score += 16
    else if (sensorW > 0 && sensorW < 3840) score -= 12

    if (hdHref) score += 20

    const year = Number(String(f?.properties?.datetime || '').slice(0, 4))
    if (Number.isFinite(year) && year >= 2023) score += 12
    else if (Number.isFinite(year) && year >= 2021) score += 6

    if (
      Number.isFinite(pitchRaw) &&
      Number.isFinite(rollRaw) &&
      Math.abs(pitchRaw) <= 6 &&
      Math.abs(rollRaw) <= 6
    ) {
      score += 10
    }

    if (Number.isFinite(pxDensity) && pxDensity >= 20) score += 18
    else if (Number.isFinite(pxDensity) && pxDensity >= 14) score += 10

    const tileMeta = extractPanoramaxTileMeta(f, isUnhealthyGeoMediaHost)
    if (tileMeta) score += 35
    return {
      sourceProvider: 'panoramax',
      lat: Number(lat),
      lng: Number(lng),
      imageUrl,
      imageHdUrl: hdHref && hdHref !== sdHref ? hdHref : null,
      tileTemplate: tileMeta?.tileTemplate || null,
      tileCols: tileMeta?.tileCols ?? null,
      tileRows: tileMeta?.tileRows ?? null,
      isPanorama360: true,
      headingDeg,
      attribution: `${producer} / Panoramax`,
      license: String(licTitle).slice(0, 48),
      sourceUrl: itemUrl || 'https://panoramax.xyz',
      prevUrl,
      nextUrl,
      itemUrl,
      collectionId,
      urlHash,
      qualityScore: score,
      hasSeq,
    }
  }

  const parsedAll = features
    .map(parseAndScore)
    .filter((s): s is RawStreetSpot & { qualityScore: number; hasSeq: boolean } => Boolean(s))

  // Compute local walkability weighting
  const requireWalkable = Boolean(opts?.requireWalkable)

  const adjustedAll = parsedAll.map(cand => {
    let nextScore = cand.qualityScore
    let sameColCount = 0
    let nearbyAnyCount = 0

    for (const other of parsedAll) {
      if (other === cand) continue
      const distM = haversineDistanceKm(cand.lat, cand.lng, other.lat, other.lng) * 1000
      if (cand.collectionId && other.collectionId === cand.collectionId && distM <= 250) {
        sameColCount += 1
      }
      if (distM <= 60) {
        nearbyAnyCount += 1
      }
    }

    const isWalkable = cand.hasSeq || sameColCount >= 2 || nearbyAnyCount >= 2
    if (requireWalkable && cand.prevUrl && cand.nextUrl) {
      nextScore += 30
    }
    if (sameColCount >= 4) {
      nextScore += 25
    }

    return { ...cand, qualityScore: nextScore, isWalkable }
  })

  // Strict walkable mode: never allow isolated single-shot 360° captures with no links or nearby neighbors
  const walkablePool = requireWalkable ? adjustedAll.filter(s => s.isWalkable) : adjustedAll
  if (walkablePool.length === 0) return []

  // Prefer true road sequences: drop standalone single-shot uploads whenever any sequence exists in batch
  const hasAnySequence = walkablePool.some(s => s.hasSeq)
  const ranked = (hasAnySequence ? walkablePool.filter(s => s.hasSeq) : walkablePool).sort(
    (a, b) => b.qualityScore - a.qualityScore
  )

  if (ranked.length === 0) return []

  const selectClustered = (minDistM: number, maxPerCol: number): RawStreetSpot[] => {
    const picked: RawStreetSpot[] = []
    const seenUrls = new Set<string>()
    const colCounts = new Map<string, number>()

    for (const cand of ranked) {
      if (cand.urlHash && seenUrls.has(cand.urlHash)) continue
      if (cand.collectionId) {
        const cur = colCounts.get(cand.collectionId) || 0
        if (cur >= maxPerCol) continue
      }
      if (minDistM > 0) {
        const tooClose = picked.some(
          p => haversineDistanceKm(p.lat, p.lng, cand.lat, cand.lng) * 1000 < minDistM
        )
        if (tooClose) continue
      }
      picked.push(cand)
      if (cand.urlHash) seenUrls.add(cand.urlHash)
      if (cand.collectionId) {
        colCounts.set(cand.collectionId, (colCounts.get(cand.collectionId) || 0) + 1)
      }
      if (picked.length >= 60) break
    }
    return picked
  }

  const strictMinDist = opts?.minDistanceM ?? 180
  const strictMaxPerCol = opts?.maxPerCollection ?? 2
  const strictPicked = selectClustered(strictMinDist, strictMaxPerCol)
  if (strictPicked.length >= 5 || (opts?.minDistanceM !== undefined && opts?.maxPerCollection !== undefined)) {
    return strictPicked
  }
  const relaxed = selectClustered(60, 4)
  return relaxed.length >= strictPicked.length ? relaxed : strictPicked
}

export async function fetchPanoramaxSpot(
  bbox: [number, number, number, number],
  seed: string,
  _prefer360 = true,
  timeoutMs = 3800,
  opts?: {
    zoneCacheKey?: string
    excludeUrlHashes?: Set<string>
    excludeCollections?: Set<string>
    allowNight?: boolean
    requireWalkable?: boolean
    onApiCall?: () => void
    fetcher?: typeof fetch
    skipProbe?: boolean
  }
): Promise<RawStreetSpot | null> {
  const allowNight = Boolean(opts?.allowNight)
  const requireWalkable = Boolean(opts?.requireWalkable)
  const baseZoneKey = opts?.zoneCacheKey || bbox.map(n => n.toFixed(3)).join(',')
  const zoneKey = `${baseZoneKey}:${allowNight ? 'night' : 'day'}:${requireWalkable ? 'walk' : 'any'}`
  const excludeUrls = opts?.excludeUrlHashes || new Set<string>()
  const excludeCols = opts?.excludeCollections || new Set<string>()
  const doFetch = opts?.fetcher || fetch

  const pickFreshFromPool = (
    pool: RawStreetSpot[],
    extraExcludedHashes?: Set<string>,
    seedSuffix = ''
  ): RawStreetSpot | null => {
    const isAllowed = (s: RawStreetSpot) => {
      if (isUnhealthyGeoMediaHost(s.imageUrl)) return false
      const h = s.urlHash || hashGeoSpotUrl(s.imageUrl)
      if (excludeUrls.has(h)) return false
      if (extraExcludedHashes?.has(h)) return false
      return true
    }
    const freshBoth = pool.filter(
      s => isAllowed(s) && (!s.collectionId || !excludeCols.has(s.collectionId))
    )
    const freshUrlOnly = freshBoth.length > 0 ? freshBoth : pool.filter(isAllowed)
    if (freshUrlOnly.length === 0) return null
    const topMax = Math.max(...freshUrlOnly.map(s => s.qualityScore || 0))
    const elite = freshUrlOnly.filter(s => (s.qualityScore || 0) >= topMax - 25)
    return pickRandom(elite.length > 0 ? elite : freshUrlOnly, `${seed}:pmxpool${seedSuffix}`)
  }

  const pruneCachedPool = (failedHashes: Set<string>) => {
    const poolCache = getPanoramaxZoneCache()
    const current = poolCache.get(zoneKey)
    if (!current) return
    const nextSpots = current.spots.filter(s => {
      if (isUnhealthyGeoMediaHost(s.imageUrl)) return false
      const h = s.urlHash || hashGeoSpotUrl(s.imageUrl)
      return !failedHashes.has(h)
    })
    current.spots = nextSpots
  }

  const pickVerifiedFreshFromPool = async (
    pool: RawStreetSpot[],
    seedSuffix = ''
  ): Promise<RawStreetSpot | null> => {
    const failedHashes = new Set<string>()
    for (let attempt = 0; attempt < 3; attempt++) {
      const candidate = pickFreshFromPool(pool, failedHashes, `${seedSuffix}:${attempt}`)
      if (!candidate) return null
      if (opts?.skipProbe) return candidate
      const reachable = await probeGeoMediaImageUrl(candidate.imageUrl, {
        timeoutMs: Math.min(timeoutMs, 2600),
        fetcher: opts?.fetcher,
      })
      if (reachable) return candidate
      failedHashes.add(candidate.urlHash || hashGeoSpotUrl(candidate.imageUrl))
      pruneCachedPool(failedHashes)
    }
    return null
  }

  const now = Date.now()
  const poolCache = getPanoramaxZoneCache()
  const negCache = getPanoramaxNegCache()
  const cached = poolCache.get(zoneKey)

  if (cached && now < cached.expiresAt) {
    const fromPool = await pickVerifiedFreshFromPool(cached.spots, ':cache')
    if (fromPool) return fromPool
    // Pool exhausted for this player's exclusions — allow refill below if not rate-limited
  }

  const negUntil = negCache.get(zoneKey)
  if (negUntil && now < negUntil) {
    return null
  }
  if (negUntil && now >= negUntil) {
    negCache.delete(zoneKey)
  }

  if (isPanoramaxRateLimited()) {
    return cached?.spots?.length ? pickVerifiedFreshFromPool(cached.spots, ':rl') : null
  }

  const strategyStart = cached ? cached.nextStrategyIdx % 2 : 0
  const sliceIdx = Math.floor(seededHash(`${seed}:dtslice`) * PANORAMAX_DATETIME_SLICES.length)
  const dtSlice = PANORAMAX_DATETIME_SLICES[(sliceIdx + (cached?.nextStrategyIdx || 0)) % PANORAMAX_DATETIME_SLICES.length]
  const isMicroBbox = Math.abs(bbox[2] - bbox[0]) <= 0.03 && Math.abs(bbox[3] - bbox[1]) <= 0.03
  const subBbox = isMicroBbox ? bbox : jitterSubBbox(bbox, `${seed}:sub:${cached?.nextStrategyIdx || 0}`)

  const queryUrls = isMicroBbox
    ? [
        `https://api.panoramax.xyz/api/search?bbox=${bbox.join(',')}&filter=field_of_view%3D360&limit=100`,
      ]
    : strategyStart === 0
      ? [
          `https://api.panoramax.xyz/api/search?bbox=${subBbox.join(',')}&filter=field_of_view%3D360&limit=100`,
          `https://api.panoramax.xyz/api/search?bbox=${bbox.join(',')}&filter=field_of_view%3D360${dtSlice ? `&datetime=${encodeURIComponent(dtSlice)}` : ''}&limit=100`,
        ]
      : [
          `https://api.panoramax.xyz/api/search?bbox=${bbox.join(',')}&filter=field_of_view%3D360${dtSlice ? `&datetime=${encodeURIComponent(dtSlice)}` : ''}&limit=100`,
          `https://api.panoramax.xyz/api/search?bbox=${bbox.join(',')}&filter=field_of_view%3D360&limit=100`,
        ]

  // STRICT 360° ONLY — never fall back to flat non-360 Panoramax photos (graffiti walls, interiors, etc.)
  let mergedRawFeatures: any[] = []
  let hadHttp429 = false
  let hadAnyOk = false

  for (const url of queryUrls) {
    if (isPanoramaxRateLimited()) break
    try {
      opts?.onApiCall?.()
      const res = await runPanoramaxThrottled(() =>
        doFetch(url, {
          headers: { 'User-Agent': UA, Accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        })
      )
      if (res.status === 429) {
        hadHttp429 = true
        gPanoramaxState.__impactoPanoramaxRateLimitUntil = Date.now() + PANORAMAX_429_COOLDOWN_MS
        break
      }
      if (!res.ok) continue
      hadAnyOk = true
      const data = await res.json()
      const feats: any[] = Array.isArray(data?.features) ? data.features : []
      if (feats.length > 0) {
        mergedRawFeatures = [...mergedRawFeatures, ...feats]
        if (mergedRawFeatures.length >= 25) break
      }
    } catch {
      // try next query strategy
    }
  }

  if (mergedRawFeatures.length > 0) {
    const existingSpots = cached?.spots || []
    const clustered = clusterAndRankPanoramaxFeatures(mergedRawFeatures, {
      allowNight,
      requireWalkable,
    })
    if (clustered.length > 0) {
      const seenHashes = new Set<string>()
      const mergedPool: RawStreetSpot[] = []
      for (const s of [...clustered, ...existingSpots]) {
        if (isUnhealthyGeoMediaHost(s.imageUrl)) continue
        const key = s.urlHash || hashGeoSpotUrl(s.imageUrl)
        if (seenHashes.has(key)) continue
        seenHashes.add(key)
        mergedPool.push({ ...s, urlHash: key })
        if (mergedPool.length >= 120) break
      }
      setPanoramaxZoneCache(zoneKey, {
        spots: mergedPool,
        fetchedAt: Date.now(),
        nextStrategyIdx: (cached?.nextStrategyIdx || 0) + 1,
        expiresAt: Date.now() + PANORAMAX_POOL_TTL_MS,
      })
      const picked = await pickVerifiedFreshFromPool(mergedPool, ':fresh')
      if (picked) return picked
      // Do not blacklist the entire zone just because one random sub-window/filter batch was exhausted
      return null
    }
    return null
  }

  if (hadAnyOk && !hadHttp429 && mergedRawFeatures.length === 0 && !cached?.spots?.length) {
    markPanoramaxNegCache(zoneKey)
  }
  return cached?.spots?.length ? pickVerifiedFreshFromPool(cached.spots, ':fb') : null
}

export function parsePanoramaxItemIds(itemUrl?: string | null): { collectionId: string; itemId: string } | null {
  if (!itemUrl) return null
  const m = String(itemUrl).match(
    /^https:\/\/api\.panoramax\.xyz\/api\/collections\/([^/]+)\/items\/([^/?#]+)/
  )
  if (!m) return null
  return { collectionId: m[1], itemId: m[2] }
}

export interface StreetGraphAnchor {
  nodeId: string
  lat: number
  lng: number
  imageUrl: string
  imageHdUrl?: string | null
  tileTemplate?: string | null
  tileCols?: number | null
  tileRows?: number | null
  headingDeg: number
  stacId?: string
  collectionId?: string
  prevUrl?: string | null
  nextUrl?: string | null
}

interface RawGraphCandidate {
  stacId: string
  collectionId: string
  lat: number
  lng: number
  imageUrl: string
  imageHdUrl: string | null
  tileTemplate?: string | null
  tileCols?: number | null
  tileRows?: number | null
  headingDeg: number
  rank: number | null
  datetimeMs: number
  prevUrl: string | null
  nextUrl: string | null
  sensorWidth?: number
}

function normalizeBearingDeg(deg: number): number {
  return ((Math.round(deg) % 360) + 360) % 360
}

function angleDiffDeg(a: number, b: number): number {
  const d = Math.abs(((a - b + 540) % 360) - 180)
  return d
}

function extractItemIdFromUrl(url?: string | null): string | null {
  if (!url) return null
  const m = String(url).match(/\/items\/([^/?#]+)/)
  return m ? m[1] : null
}

function addBidirectionalEdge(
  nodes: Record<string, GeoStreetGraphNodeServer>,
  fromId: string,
  toId: string,
  kind: 'forward' | 'backward' | 'turn'
) {
  if (fromId === toId) return
  const a = nodes[fromId]
  const b = nodes[toId]
  if (!a || !b) return
  const distM = Math.max(1, Math.round(haversineDistanceKm(a.lat, a.lng, b.lat, b.lng) * 1000))
  const bearingAB = normalizeBearingDeg(computeBearingDegrees(a.lat, a.lng, b.lat, b.lng))
  const bearingBA = normalizeBearingDeg(computeBearingDegrees(b.lat, b.lng, a.lat, a.lng))

  const pushOrUpgrade = (node: GeoStreetGraphNodeServer, edge: GeoStreetGraphEdge) => {
    const existing = node.neighbors.find(n => n.to === edge.to)
    if (existing) {
      if (existing.kind === 'turn' && edge.kind !== 'turn') {
        existing.kind = edge.kind
      }
      return
    }
    node.neighbors.push(edge)
  }

  pushOrUpgrade(a, { to: toId, bearingDeg: bearingAB, distanceM: distM, kind })
  pushOrUpgrade(b, {
    to: fromId,
    bearingDeg: bearingBA,
    distanceM: distM,
    kind: kind === 'forward' ? 'backward' : kind === 'backward' ? 'forward' : 'turn',
  })
}

function pruneNodeNeighbors(nodes: Record<string, GeoStreetGraphNodeServer>) {
  const MAX_NEIGHBORS = 8
  const MIN_SEP_DEG = 25

  for (const node of Object.values(nodes)) {
    const valid = node.neighbors.filter(edge => nodes[edge.to] && edge.to !== node.id)
    const sortByQuality = (a: GeoStreetGraphEdge, b: GeoStreetGraphEdge) => {
      const rankA = a.kind === 'turn' ? 1 : 0
      const rankB = b.kind === 'turn' ? 1 : 0
      if (rankA !== rankB) return rankA - rankB
      return a.distanceM - b.distanceM
    }

    // Group into 8 compass sectors of 45° for full 360° directional coverage
    const bestBySector = new Map<number, GeoStreetGraphEdge>()
    for (const edge of [...valid].sort(sortByQuality)) {
      const sector = Math.floor(((edge.bearingDeg + 22.5) % 360) / 45)
      if (!bestBySector.has(sector)) {
        bestBySector.set(sector, edge)
      }
    }

    const kept: GeoStreetGraphEdge[] = []
    const usedIds = new Set<string>()

    const tryAdd = (edge: GeoStreetGraphEdge) => {
      if (kept.length >= MAX_NEIGHBORS || usedIds.has(edge.to)) return
      if (kept.some(k => angleDiffDeg(k.bearingDeg, edge.bearingDeg) < MIN_SEP_DEG)) return
      kept.push(edge)
      usedIds.add(edge.to)
    }

    // Pass 1: one best edge per 45° sector (prioritizing forward/backward continuity & shortest distance)
    for (const edge of Array.from(bestBySector.values()).sort(sortByQuality)) {
      tryAdd(edge)
    }

    // Pass 2: fill any remaining slots up to MAX_NEIGHBORS
    for (const edge of [...valid].sort(sortByQuality)) {
      tryAdd(edge)
      if (kept.length >= MAX_NEIGHBORS) break
    }

    node.neighbors = kept
  }
}

function getNextNodeNumericId(nodes: Record<string, GeoStreetGraphNodeServer>): number {
  let maxId = 0
  for (const key of Object.keys(nodes)) {
    const m = /^n(\d+)$/.exec(key)
    if (m) maxId = Math.max(maxId, Number(m[1]) + 1)
  }
  return maxId
}

export function buildStreetGraphExpansion(params: {
  anchor: StreetGraphAnchor
  candidates: RawGraphCandidate[]
  provider: 'panoramax' | 'mapillary'
  existingGraph?: GeoStreetGraphStore | null
  maxTotalNodes?: number
  maxAddedNodes?: number
}): GeoStreetGraphStore {
  const maxTotalNodes = params.maxTotalNodes ?? 160
  const maxAddedNodes = params.maxAddedNodes ?? 36

  const nodes: Record<string, GeoStreetGraphNodeServer> = {}
  const expandedSet = new Set<string>(params.existingGraph?.expandedNodes || [])
  const rootNodeId = params.existingGraph?.rootNodeId || params.anchor.nodeId

  if (params.existingGraph) {
    for (const [id, n] of Object.entries(params.existingGraph.nodes)) {
      nodes[id] = {
        ...n,
        neighbors: n.neighbors.map(e => ({ ...e })),
      }
    }
  }

  // Ensure anchor node exists
  if (!nodes[params.anchor.nodeId]) {
    nodes[params.anchor.nodeId] = {
      id: params.anchor.nodeId,
      stacId: params.anchor.stacId,
      collectionId: params.anchor.collectionId,
      lat: params.anchor.lat,
      lng: params.anchor.lng,
      imageUrl: params.anchor.imageUrl,
      imageHdUrl: params.anchor.imageHdUrl || null,
      tileTemplate: params.anchor.tileTemplate || null,
      tileCols: params.anchor.tileCols ?? null,
      tileRows: params.anchor.tileRows ?? null,
      headingDeg: normalizeBearingDeg(params.anchor.headingDeg || 0),
      neighbors: [],
      canExpand: false,
      prevUrl: params.anchor.prevUrl || null,
      nextUrl: params.anchor.nextUrl || null,
    }
  }
  const anchorNode = nodes[params.anchor.nodeId]
  expandedSet.add(anchorNode.id)

  const stacToNodeId = new Map<string, string>()
  for (const n of Object.values(nodes)) {
    if (n.stacId) stacToNodeId.set(n.stacId, n.id)
  }

  let nextIdx = getNextNodeNumericId(nodes)
  let addedCount = 0

  const canAddMore = () => addedCount < maxAddedNodes && Object.keys(nodes).length < maxTotalNodes

  const ensureNodeFromCandidate = (c: RawGraphCandidate): string | null => {
    const existingId = stacToNodeId.get(c.stacId)
    if (existingId) return existingId
    if (!canAddMore()) return null
    // Deterministic STAC-derived node ID prevents ID collisions across concurrent graph expansions
    const baseId = `s_${crypto.createHash('sha1').update(`${params.provider}:${c.stacId}`).digest('hex').slice(0, 10)}`
    const id = nodes[baseId] ? `n${nextIdx++}` : baseId
    nodes[id] = {
      id,
      stacId: c.stacId,
      collectionId: c.collectionId,
      lat: c.lat,
      lng: c.lng,
      imageUrl: c.imageUrl,
      imageHdUrl: c.imageHdUrl,
      tileTemplate: c.tileTemplate || null,
      tileCols: c.tileCols ?? null,
      tileRows: c.tileRows ?? null,
      headingDeg: normalizeBearingDeg(c.headingDeg),
      neighbors: [],
      canExpand: false,
      prevUrl: c.prevUrl,
      nextUrl: c.nextUrl,
    }
    stacToNodeId.set(c.stacId, id)
    addedCount += 1
    return id
  }

  // Group candidates by collectionId
  const byCollection = new Map<string, RawGraphCandidate[]>()
  for (const c of params.candidates) {
    if (!byCollection.has(c.collectionId)) byCollection.set(c.collectionId, [])
    byCollection.get(c.collectionId)!.push(c)
  }
  for (const list of byCollection.values()) {
    list.sort((a, b) => {
      if (a.rank !== null && b.rank !== null && a.rank !== b.rank) return a.rank - b.rank
      if (a.datetimeMs !== b.datetimeMs) return a.datetimeMs - b.datetimeMs
      return a.stacId.localeCompare(b.stacId)
    })
  }

  // Enrich anchor metadata from candidate if matched
  if (anchorNode.stacId) {
    const anchorCand = params.candidates.find(c => c.stacId === anchorNode.stacId)
    if (anchorCand) {
      if (!anchorNode.collectionId) anchorNode.collectionId = anchorCand.collectionId
      if (!anchorNode.prevUrl) anchorNode.prevUrl = anchorCand.prevUrl
      if (!anchorNode.nextUrl) anchorNode.nextUrl = anchorCand.nextUrl
      if (!anchorNode.tileTemplate && anchorCand.tileTemplate) {
        anchorNode.tileTemplate = anchorCand.tileTemplate
        anchorNode.tileCols = anchorCand.tileCols ?? null
        anchorNode.tileRows = anchorCand.tileRows ?? null
      }
    }
  }

  const walkCollectionOutward = (
    list: RawGraphCandidate[],
    startIdx: number,
    startNodeId: string,
    minStepM: number
  ) => {
    // Forward walk
    let lastPos = nodes[startNodeId]
    let lastNodeId = startNodeId
    for (let i = startIdx + 1; i < list.length; i++) {
      const c = list[i]
      const distM = haversineDistanceKm(lastPos.lat, lastPos.lng, c.lat, c.lng) * 1000
      const isLast = i === list.length - 1
      if (distM < minStepM && !(isLast && distM >= 4)) continue
      const nid = ensureNodeFromCandidate(c)
      if (!nid) break
      addBidirectionalEdge(nodes, lastNodeId, nid, 'forward')
      lastNodeId = nid
      lastPos = nodes[nid]
    }
    // Backward walk
    lastPos = nodes[startNodeId]
    lastNodeId = startNodeId
    for (let i = startIdx - 1; i >= 0; i--) {
      const c = list[i]
      const distM = haversineDistanceKm(lastPos.lat, lastPos.lng, c.lat, c.lng) * 1000
      const isFirst = i === 0
      if (distM < minStepM && !(isFirst && distM >= 4)) continue
      const nid = ensureNodeFromCandidate(c)
      if (!nid) break
      addBidirectionalEdge(nodes, lastNodeId, nid, 'backward')
      lastNodeId = nid
      lastPos = nodes[nid]
    }
  }

  // 1) Primary sequence: anchor's own collection (adaptive stride: 6m on short pedestrian plazas, 12m on roads)
  const computeAdaptiveStride = (seq: RawGraphCandidate[], defaultStrideM: number): number => {
    if (seq.length < 2) return defaultStrideM
    let spanM = 0
    for (let i = 1; i < seq.length; i++) {
      spanM += haversineDistanceKm(seq[i - 1].lat, seq[i - 1].lng, seq[i].lat, seq[i].lng) * 1000
    }
    return spanM > 0 && spanM < 90 ? 6 : defaultStrideM
  }

  const anchorColId = anchorNode.collectionId
  if (anchorColId && byCollection.has(anchorColId)) {
    const seq = byCollection.get(anchorColId)!
    let anchorIdx = anchorNode.stacId ? seq.findIndex(c => c.stacId === anchorNode.stacId) : -1
    if (anchorIdx < 0) {
      let bestDist = Infinity
      for (let i = 0; i < seq.length; i++) {
        const d = haversineDistanceKm(anchorNode.lat, anchorNode.lng, seq[i].lat, seq[i].lng) * 1000
        if (d < bestDist) {
          bestDist = d
          anchorIdx = i
        }
      }
    }
    if (anchorIdx >= 0) {
      walkCollectionOutward(seq, anchorIdx, anchorNode.id, computeAdaptiveStride(seq, 12))
    }
  }

  // 2) Crossing / parallel sequences within 48m of any kept node (Smart Stride >= 14m)
  const currentNodesList = () => Object.values(nodes)
  const otherCollections = Array.from(byCollection.entries())
    .filter(([colId]) => colId !== anchorColId)
    .map(([colId, seq]) => {
      let bestDistM = Infinity
      let bestSeqIdx = 0
      const keptSnap = currentNodesList()
      for (let i = 0; i < seq.length; i++) {
        const c = seq[i]
        for (const kn of keptSnap) {
          const d = haversineDistanceKm(kn.lat, kn.lng, c.lat, c.lng) * 1000
          if (d < bestDistM) {
            bestDistM = d
            bestSeqIdx = i
          }
        }
      }
      return { colId, seq, bestDistM, bestSeqIdx }
    })
    .filter(item => item.bestDistM <= 48)
    .sort((a, b) => a.bestDistM - b.bestDistM)

  for (const col of otherCollections) {
    if (!canAddMore()) break
    const seedCand = col.seq[col.bestSeqIdx]
    const seedNodeId = ensureNodeFromCandidate(seedCand)
    if (!seedNodeId) break
    walkCollectionOutward(col.seq, col.bestSeqIdx, seedNodeId, 14)
  }

  // 3) Connect intersections, parallel streets & same-collection loops
  const areWithinTwoHops = (aId: string, bId: string): boolean => {
    const a = nodes[aId]
    if (!a) return false
    for (const e1 of a.neighbors) {
      if (e1.to === bId) return true
      const mid = nodes[e1.to]
      if (!mid) continue
      if (mid.neighbors.some(e2 => e2.to === bId)) return true
    }
    return false
  }

  const allKept = Object.values(nodes)
  for (let i = 0; i < allKept.length; i++) {
    const u = allKept[i]
    for (let j = i + 1; j < allKept.length; j++) {
      const v = allKept[j]
      const sameCol = Boolean(u.collectionId && v.collectionId && u.collectionId === v.collectionId)
      const distM = haversineDistanceKm(u.lat, u.lng, v.lat, v.lng) * 1000
      if (!sameCol) {
        if (distM >= 2 && distM <= 48) {
          addBidirectionalEdge(nodes, u.id, v.id, 'turn')
        }
      } else if (distM >= 10 && distM <= 44 && !areWithinTwoHops(u.id, v.id)) {
        addBidirectionalEdge(nodes, u.id, v.id, 'turn')
      }
    }
  }

  // 4) Fallback & lateral coverage guarantee so side steps exist when imagery is nearby
  if (anchorNode.neighbors.length === 0 && canAddMore()) {
    const nearby = params.candidates
      .filter(c => c.stacId !== anchorNode.stacId)
      .map(c => ({
        c,
        d: haversineDistanceKm(anchorNode.lat, anchorNode.lng, c.lat, c.lng) * 1000,
      }))
      .filter(item => item.d >= 2 && item.d <= 120)
      .sort((a, b) => a.d - b.d)
    for (const item of nearby.slice(0, 8)) {
      const nid = ensureNodeFromCandidate(item.c)
      if (!nid) break
      addBidirectionalEdge(nodes, anchorNode.id, nid, 'turn')
    }
  } else if (canAddMore()) {
    const refBearing =
      anchorNode.neighbors[0]?.bearingDeg ?? normalizeBearingDeg(anchorNode.headingDeg || 0)
    const relSigned = (bearing: number) => ((bearing - refBearing + 540) % 360) - 180
    const hasLeft = anchorNode.neighbors.some(e => {
      const r = relSigned(e.bearingDeg)
      return r >= -135 && r <= -45
    })
    const hasRight = anchorNode.neighbors.some(e => {
      const r = relSigned(e.bearingDeg)
      return r >= 45 && r <= 135
    })

    const attachNearestInSector = (minRel: number, maxRel: number) => {
      if (!canAddMore()) return
      let bestCand: RawGraphCandidate | null = null
      let bestDist = Infinity
      for (const c of params.candidates) {
        if (c.stacId === anchorNode.stacId) continue
        const d = haversineDistanceKm(anchorNode.lat, anchorNode.lng, c.lat, c.lng) * 1000
        if (d < 8 || d > 65) continue
        const bearing = normalizeBearingDeg(
          computeBearingDegrees(anchorNode.lat, anchorNode.lng, c.lat, c.lng)
        )
        const rel = relSigned(bearing)
        if (rel >= minRel && rel <= maxRel && d < bestDist) {
          bestDist = d
          bestCand = c
        }
      }
      if (bestCand) {
        const nid = ensureNodeFromCandidate(bestCand)
        if (nid) addBidirectionalEdge(nodes, anchorNode.id, nid, 'turn')
      }
    }

    if (!hasLeft) attachNearestInSector(-135, -45)
    if (!hasRight) attachNearestInSector(45, 135)
  }

  // 5) Deduplicate / prune neighbors cleanly per node (max 8 directions, 8 compass sectors, >= 25° apart)
  pruneNodeNeighbors(nodes)

  // 6) Mark expansion frontier nodes
  const totalCount = Object.keys(nodes).length
  for (const n of Object.values(nodes)) {
    if (expandedSet.has(n.id) || totalCount >= maxTotalNodes) {
      n.canExpand = false
      continue
    }
    const prevId = extractItemIdFromUrl(n.prevUrl)
    const nextId = extractItemIdFromUrl(n.nextUrl)
    const hasUnloadedPrev = Boolean(prevId && !stacToNodeId.has(prevId))
    const hasUnloadedNext = Boolean(nextId && !stacToNodeId.has(nextId))
    const isTip = n.neighbors.length <= 1
    n.canExpand = hasUnloadedPrev || hasUnloadedNext || isTip
  }

  return {
    rootNodeId,
    nodes,
    expandedNodes: Array.from(expandedSet),
    provider: params.provider,
  }
}

function parsePanoramaxFeatureToCandidate(f: any): RawGraphCandidate | null {
  const coords = f?.geometry?.coordinates
  if (!Array.isArray(coords) || coords.length < 2) return null
  const [lng, lat] = coords
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  const orient = f?.properties?.['pers:interior_orientation'] || {}
  const fov = Number(orient.field_of_view || 0)
  const dims = orient?.sensor_array_dimensions
  const sensorWidth = Array.isArray(dims) && dims.length === 2 ? Number(dims[0] || 0) : 0
  const sensorHeight = Array.isArray(dims) && dims.length === 2 ? Number(dims[1] || 0) : 0
  const projectionType = String(f?.properties?.exif?.['Xmp.GPano.ProjectionType'] || '').toLowerCase()
  const isEquirectFallback =
    fov === 0 &&
    ((sensorWidth >= 2048 && sensorHeight > 0 && sensorWidth >= sensorHeight * 1.9) ||
      projectionType === 'equirectangular')
  if (fov < 340 && !isEquirectFallback) return null
  const sdHref = f?.assets?.sd?.href && String(f.assets.sd.href).startsWith('https://')
    ? String(f.assets.sd.href)
    : null
  const rawHdHref = f?.assets?.hd?.href && String(f.assets.hd.href).startsWith('https://')
    ? String(f.assets.hd.href)
    : null
  const hdHref = rawHdHref && !isUnhealthyGeoMediaHost(rawHdHref) ? rawHdHref : null
  const imageUrl = sdHref || hdHref
  if (!imageUrl || !f?.id || !f?.collection) return null
  if (isUnhealthyGeoMediaHost(imageUrl)) return null
  const links: Array<{ rel?: string; href?: string }> = Array.isArray(f?.links) ? f.links : []
  const prevUrl =
    links.find(l => l.rel === 'prev' && l.href?.startsWith('https://api.panoramax.xyz/api/collections/'))?.href || null
  const nextUrl =
    links.find(l => l.rel === 'next' && l.href?.startsWith('https://api.panoramax.xyz/api/collections/'))?.href || null
  const rankRaw = f?.properties?.['geovisio:rank_in_collection']
  const rank = typeof rankRaw === 'number' && Number.isFinite(rankRaw) ? rankRaw : null
  const dt = f?.properties?.datetime ? Date.parse(String(f.properties.datetime)) : 0
  const azRaw = f?.properties?.['view:azimuth']
  const headingDeg = typeof azRaw === 'number' && Number.isFinite(azRaw) ? azRaw : 0

  const tileMeta = extractPanoramaxTileMeta(f, isUnhealthyGeoMediaHost)
  return {
    stacId: String(f.id),
    collectionId: String(f.collection),
    lat: Number(lat),
    lng: Number(lng),
    imageUrl,
    imageHdUrl: hdHref && hdHref !== sdHref ? hdHref : null,
    tileTemplate: tileMeta?.tileTemplate || null,
    tileCols: tileMeta?.tileCols ?? null,
    tileRows: tileMeta?.tileRows ?? null,
    headingDeg,
    rank,
    datetimeMs: Number.isFinite(dt) ? dt : 0,
    prevUrl,
    nextUrl,
    sensorWidth,
  }
}

export async function fetchPanoramaxStreetGraph(params: {
  anchor: StreetGraphAnchor
  existingGraph?: GeoStreetGraphStore | null
  maxTotalNodes?: number
  maxAddedNodes?: number
}): Promise<GeoStreetGraphStore> {
  const { anchor } = params
  const dLat = 0.0024
  const dLng = 0.0024 / Math.max(0.25, Math.cos((anchor.lat * Math.PI) / 180))
  const minLng = (anchor.lng - dLng).toFixed(5)
  const minLat = (anchor.lat - dLat).toFixed(5)
  const maxLng = (anchor.lng + dLng).toFixed(5)
  const maxLat = (anchor.lat + dLat).toFixed(5)

  const searchUrl = `https://api.panoramax.xyz/api/search?bbox=${minLng},${minLat},${maxLng},${maxLat}&filter=field_of_view%3D360&limit=100`
  const fetchPmxJson = async (url: string, timeoutMs: number): Promise<any | null> => {
    if (isPanoramaxRateLimited()) return null
    try {
      const r = await runPanoramaxThrottled(() =>
        fetch(url, {
          headers: { 'User-Agent': UA, Accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        })
      )
      if (r.status === 429) {
        gPanoramaxState.__impactoPanoramaxRateLimitUntil = Date.now() + PANORAMAX_429_COOLDOWN_MS
        return null
      }
      if (!r.ok) return null
      return await r.json()
    } catch {
      return null
    }
  }

  const requests: Array<Promise<any[]>> = [
    fetchPmxJson(searchUrl, 7000).then(j => (Array.isArray(j?.features) ? j.features : [])),
  ]

  if (anchor.collectionId && anchor.stacId) {
    const seqUrl = `https://api.panoramax.xyz/api/collections/${encodeURIComponent(anchor.collectionId)}/items?withPicture=${encodeURIComponent(anchor.stacId)}&limit=40`
    requests.push(
      fetchPmxJson(seqUrl, 7000).then(j => (Array.isArray(j?.features) ? j.features : []))
    )
  }

  const results = await Promise.all(requests)
  const dedup = new Map<string, RawGraphCandidate>()
  const upsertCandidate = (cand: RawGraphCandidate | null) => {
    if (!cand) return
    const existing = dedup.get(cand.stacId)
    if (!existing) {
      dedup.set(cand.stacId, cand)
    } else {
      const candScore = (cand.imageHdUrl ? 10000 : 0) + (cand.sensorWidth || 0)
      const exScore = (existing.imageHdUrl ? 10000 : 0) + (existing.sensorWidth || 0)
      if (candScore > exScore) {
        dedup.set(cand.stacId, cand)
      }
    }
  }

  for (const list of results) {
    for (const f of list) {
      upsertCandidate(parsePanoramaxFeatureToCandidate(f))
    }
  }

  const fetchDirectItem = async (itemUrl: string): Promise<RawGraphCandidate | null> => {
    if (!itemUrl || !itemUrl.startsWith('https://api.panoramax.xyz/api/collections/')) return null
    const json = await fetchPmxJson(itemUrl, 5000)
    return json ? parsePanoramaxFeatureToCandidate(json) : null
  }

  const directMissingUrls = new Set<string>()
  for (const linkUrl of [anchor.prevUrl, anchor.nextUrl]) {
    if (!linkUrl) continue
    const lid = extractItemIdFromUrl(linkUrl)
    if (lid && lid !== anchor.stacId && !dedup.has(lid)) {
      directMissingUrls.add(linkUrl)
    }
  }
  const directFetched: RawGraphCandidate[] = []
  if (directMissingUrls.size > 0) {
    const hop1 = await Promise.all(Array.from(directMissingUrls).map(u => fetchDirectItem(u)))
    for (const c of hop1) {
      if (!c) continue
      upsertCandidate(c)
      directFetched.push(c)
    }
  }

  let frontier = directFetched
  for (let hop = 2; hop <= 3; hop++) {
    if (dedup.size > 3 || frontier.length === 0) break
    const nextUrls = new Set<string>()
    for (const c of frontier) {
      for (const linkUrl of [c.prevUrl, c.nextUrl]) {
        if (!linkUrl) continue
        const lid = extractItemIdFromUrl(linkUrl)
        if (lid && lid !== anchor.stacId && !dedup.has(lid)) {
          nextUrls.add(linkUrl)
        }
      }
    }
    if (nextUrls.size === 0) break
    const fetchedHop = await Promise.all(Array.from(nextUrls).map(u => fetchDirectItem(u)))
    frontier = []
    for (const c of fetchedHop) {
      if (!c) continue
      upsertCandidate(c)
      frontier.push(c)
    }
  }

  return buildStreetGraphExpansion({
    anchor,
    candidates: Array.from(dedup.values()),
    provider: 'panoramax',
    existingGraph: params.existingGraph,
    maxTotalNodes: params.maxTotalNodes,
    maxAddedNodes: params.maxAddedNodes,
  })
}

export async function fetchMapillaryStreetGraph(params: {
  anchor: StreetGraphAnchor
  existingGraph?: GeoStreetGraphStore | null
  maxTotalNodes?: number
  maxAddedNodes?: number
}): Promise<GeoStreetGraphStore> {
  const token = process.env.MAPILLARY_ACCESS_TOKEN?.trim()
  const { anchor } = params
  if (!token) {
    return buildStreetGraphExpansion({
      anchor,
      candidates: [],
      provider: 'mapillary',
      existingGraph: params.existingGraph,
      maxTotalNodes: params.maxTotalNodes,
      maxAddedNodes: params.maxAddedNodes,
    })
  }
  const dLat = 0.0024
  const dLng = 0.0024 / Math.max(0.25, Math.cos((anchor.lat * Math.PI) / 180))
  const bbox = [
    (anchor.lng - dLng).toFixed(5),
    (anchor.lat - dLat).toFixed(5),
    (anchor.lng + dLng).toFixed(5),
    (anchor.lat + dLat).toFixed(5),
  ].join(',')

  let candidates: RawGraphCandidate[] = []
  try {
    const url = `https://graph.mapillary.com/images?access_token=${encodeURIComponent(token)}&bbox=${bbox}&is_pano=true&fields=id,thumb_2048_url,thumb_original_url,computed_geometry,compass_angle,sequence&limit=40`
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
    })
    if (res.ok) {
      const json = await res.json()
      const rows: any[] = Array.isArray(json?.data) ? json.data : []
      candidates = rows
        .filter(r => r?.id && r?.thumb_2048_url && Array.isArray(r?.computed_geometry?.coordinates))
        .map((r, idx) => {
          const [lng, lat] = r.computed_geometry.coordinates
          const sdUrl = String(r.thumb_2048_url)
          const origUrl = r.thumb_original_url ? String(r.thumb_original_url) : null
          return {
            stacId: String(r.id),
            collectionId: String(r.sequence || 'mapillary'),
            lat: Number(lat),
            lng: Number(lng),
            imageUrl: sdUrl,
            imageHdUrl: origUrl && origUrl.startsWith('https://') && origUrl !== sdUrl ? origUrl : null,
            headingDeg: typeof r.compass_angle === 'number' ? r.compass_angle : 0,
            rank: idx,
            datetimeMs: idx,
            prevUrl: null,
            nextUrl: null,
          }
        })
    }
  } catch {}

  return buildStreetGraphExpansion({
    anchor,
    candidates,
    provider: 'mapillary',
    existingGraph: params.existingGraph,
    maxTotalNodes: params.maxTotalNodes,
    maxAddedNodes: params.maxAddedNodes,
  })
}

export async function fetchPanoramaxStep(stacItemUrl: string): Promise<{
  imageUrl: string
  imageHdUrl: string | null
  tileTemplate: string | null
  tileCols: number | null
  tileRows: number | null
  prevUrl: string | null
  nextUrl: string | null
  isPanorama360: boolean
  headingDeg: number | null
} | null> {
  if (!stacItemUrl || !stacItemUrl.startsWith('https://api.panoramax.xyz/api/collections/')) {
    return null
  }
  if (isPanoramaxRateLimited()) return null
  try {
    const res = await runPanoramaxThrottled(() =>
      fetch(stacItemUrl, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
      })
    )
    if (res.status === 429) {
      gPanoramaxState.__impactoPanoramaxRateLimitUntil = Date.now() + PANORAMAX_429_COOLDOWN_MS
      return null
    }
    if (!res.ok) return null
    const f = await res.json()
    const sdHref = f?.assets?.sd?.href && String(f.assets.sd.href).startsWith('https://')
      ? String(f.assets.sd.href)
      : null
    const rawHdHref = f?.assets?.hd?.href && String(f.assets.hd.href).startsWith('https://')
      ? String(f.assets.hd.href)
      : null
    const hdHref = rawHdHref && !isUnhealthyGeoMediaHost(rawHdHref) ? rawHdHref : null
    const imageUrl = sdHref || hdHref
    if (!imageUrl || isUnhealthyGeoMediaHost(imageUrl)) return null
    const links: Array<{ rel?: string; href?: string }> = Array.isArray(f?.links) ? f.links : []
    const prevUrl = links.find(l => l.rel === 'prev' && l.href?.startsWith('https://api.panoramax.xyz/api/collections/'))?.href || null
    const nextUrl = links.find(l => l.rel === 'next' && l.href?.startsWith('https://api.panoramax.xyz/api/collections/'))?.href || null
    const orient = f?.properties?.['pers:interior_orientation'] || {}
    const fov = Number(orient.field_of_view || 0)
    const dims = orient?.sensor_array_dimensions
    const sensorW = Array.isArray(dims) && dims.length === 2 ? Number(dims[0] || 0) : 0
    const sensorH = Array.isArray(dims) && dims.length === 2 ? Number(dims[1] || 0) : 0
    const projectionType = String(f?.properties?.exif?.['Xmp.GPano.ProjectionType'] || '').toLowerCase()
    const isEquirectByDims = sensorW >= 2048 && sensorH > 0 && sensorW >= sensorH * 1.9
    const isPanorama360 = fov >= 340 || (fov === 0 && (isEquirectByDims || projectionType === 'equirectangular'))
    const headingRaw = f?.properties?.['view:azimuth']
    const tileMeta = extractPanoramaxTileMeta(f, isUnhealthyGeoMediaHost)
    return {
      imageUrl,
      imageHdUrl: hdHref && hdHref !== sdHref ? hdHref : null,
      tileTemplate: tileMeta?.tileTemplate || null,
      tileCols: tileMeta?.tileCols ?? null,
      tileRows: tileMeta?.tileRows ?? null,
      prevUrl,
      nextUrl,
      isPanorama360,
      headingDeg: typeof headingRaw === 'number' && Number.isFinite(headingRaw) ? headingRaw : 0,
    }
  } catch {
    return null
  }
}

export async function fetchMapillarySpot(
  bbox: [number, number, number, number],
  seed: string
): Promise<RawStreetSpot | null> {
  const token = process.env.MAPILLARY_ACCESS_TOKEN?.trim()
  if (!token) return null
  try {
    const url = `https://graph.mapillary.com/images?access_token=${encodeURIComponent(token)}&bbox=${bbox.join(',')}&is_pano=true&fields=id,thumb_2048_url,thumb_original_url,computed_geometry,is_pano,compass_angle&limit=24`
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(3800),
    })
    if (!res.ok) return null
    const data = await res.json()
    const rows: any[] = Array.isArray(data?.data) ? data.data : []
    const valid = rows.filter(
      r =>
        Boolean(r?.is_pano) &&
        r?.thumb_2048_url &&
        Array.isArray(r?.computed_geometry?.coordinates) &&
        !isUnhealthyGeoMediaHost(String(r.thumb_2048_url))
    )
    if (valid.length === 0) return null
    const chosen = pickRandom(valid, `${seed}:mpl`)
    const [lng, lat] = chosen.computed_geometry.coordinates
    const sdUrl = String(chosen.thumb_2048_url)
    const origUrl = chosen.thumb_original_url ? String(chosen.thumb_original_url) : null
    return {
      sourceProvider: 'mapillary',
      lat: Number(lat),
      lng: Number(lng),
      imageUrl: sdUrl,
      imageHdUrl: origUrl && origUrl.startsWith('https://') && origUrl !== sdUrl ? origUrl : null,
      isPanorama360: Boolean(chosen.is_pano),
      headingDeg: typeof chosen.compass_angle === 'number' ? chosen.compass_angle : 0,
      attribution: 'Mapillary Contributors',
      license: 'CC-BY-SA-4.0',
      sourceUrl: `https://www.mapillary.com/app/?pKey=${encodeURIComponent(String(chosen.id))}`,
    }
  } catch {
    return null
  }
}

export async function fetchGoogleStreetViewSpot(
  centerLat: number,
  centerLng: number,
  opts?: { headingDeg?: number | null; size?: string }
): Promise<RawStreetSpot | null> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim()
  if (!apiKey) return null
  try {
    const metaUrl = `https://maps.googleapis.com/maps/api/streetview/metadata?location=${centerLat.toFixed(5)},${centerLng.toFixed(5)}&radius=8000&source=outdoor&key=${encodeURIComponent(apiKey)}`
    const metaRes = await fetch(metaUrl, { signal: AbortSignal.timeout(3500) })
    if (!metaRes.ok) return null
    const meta = await metaRes.json()
    if (meta?.status !== 'OK' || !meta?.pano_id || !meta?.location) return null

    const safeSize = opts?.size && /^\d{3,4}x\d{3,4}$/.test(opts.size) ? opts.size : '640x480'
    const headingParam =
      typeof opts?.headingDeg === 'number' && Number.isFinite(opts.headingDeg)
        ? `&heading=${Math.round(((opts.headingDeg % 360) + 360) % 360)}`
        : ''
    // Never persist the raw Google Maps API key in room_config JSONB; media/route.ts injects it server-side only
    const imageUrl = `https://maps.googleapis.com/maps/api/streetview?size=${safeSize}&scale=2&fov=95&pitch=0${headingParam}&pano=${encodeURIComponent(String(meta.pano_id))}`
    return {
      sourceProvider: 'google_sv',
      lat: Number(meta.location.lat),
      lng: Number(meta.location.lng),
      imageUrl,
      imageHdUrl: null,
      isPanorama360: false,
      headingDeg:
        typeof opts?.headingDeg === 'number' && Number.isFinite(opts.headingDeg)
          ? ((opts.headingDeg % 360) + 360) % 360
          : 0,
      attribution: '© Google Street View',
      license: 'Google Maps Platform',
      sourceUrl: 'https://maps.google.com',
    }
  } catch {
    return null
  }
}

const BAD_WIKI_TOKENS = [
  'svg', 'map', 'logo', 'flag', 'coat', 'diagram', 'locator', 'blank',
  'plan', 'chart', 'icon', '.png', 'stamp', 'coin', 'poster', 'banner',
  'portrait', 'man', 'woman', 'people', 'selfie', 'document', 'scan',
  'stock_car', 'stockcar', 'race_car', 'chevrolet', 'ferrari', 'indoor',
  'interior', 'mural', 'graffiti', 'sculpture', 'painting', 'plaque',
  'sign', 'festival', 'concert', 'zebra', 'penguin', 'polar_bear',
]

export async function fetchWikimediaGeoSpot(
  centerLat: number,
  centerLng: number,
  seed: string,
  excludeUrlHashes?: Set<string>
): Promise<RawStreetSpot | null> {
  try {
    const gsUrl = `https://commons.wikimedia.org/w/api.php?action=query&format=json&list=geosearch&gsnamespace=6&gscoord=${centerLat.toFixed(5)}|${centerLng.toFixed(5)}&gsradius=10000&gslimit=24`
    const gsRes = await fetch(gsUrl, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(2600),
    })
    if (!gsRes.ok) return null
    const gsJson = await gsRes.json()
    const hits: Array<{ title: string; lat: number; lon: number }> = (gsJson?.query?.geosearch || []).filter(
      (h: any) => {
        const l = String(h?.title || '').toLowerCase()
        if (!l.endsWith('.jpg') && !l.endsWith('.jpeg')) return false
        if (BAD_WIKI_TOKENS.some(tok => l.includes(tok))) return false
        return evaluateGeoPhotoQuality({ title: String(h?.title || '') }).ok
      }
    )
    if (hits.length === 0) return null

    const chosenHits = shuffleWithSeed(hits, `${seed}:wgs`).slice(0, 12)
    const titles = chosenHits.map(h => h.title).join('|')
    const infoUrl = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=1920&titles=${encodeURIComponent(titles)}`
    const infoRes = await fetch(infoUrl, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(2600),
    })
    if (!infoRes.ok) return null
    const infoJson = await infoRes.json()
    // MediaWiki returns pages sorted by numeric pageid; score all passing candidates and pick from the elite outdoor tier
    const pages = shuffleWithSeed(Object.values(infoJson?.query?.pages || {}) as any[], `${seed}:wgsp`)
    const validCandidates: Array<{ spot: RawStreetSpot; score: number }> = []
    for (const p of pages) {
      const info = p?.imageinfo?.[0]
      if (!info || info.mime !== 'image/jpeg') continue
      const w = Number(info.width || 0)
      const h = Number(info.height || 0)
      const byteSize = Number(info.size || 0)
      if (w < 800 || h < 450 || w < h * 1.05) continue
      const matchHit = chosenHits.find(ch => ch.title === p.title)
      const imgUrl = String(info.thumburl || info.url || '').split('?')[0]
      if (!imgUrl.startsWith('https://')) continue
      const urlHash = hashGeoSpotUrl(imgUrl)
      if (excludeUrlHashes?.has(urlHash)) continue

      const categories = String(info.extmetadata?.Categories?.value || '')
      const description = String(info.extmetadata?.ImageDescription?.value || '').replace(/<[^>]+>/g, ' ')
      const objectName = String(info.extmetadata?.ObjectName?.value || '')
      const q = evaluateGeoPhotoQuality({
        url: imgUrl,
        title: String(p.title || ''),
        description,
        categories,
        objectName,
        width: w,
        height: h,
        mime: info.mime,
      })
      if (!q.ok) continue

      const origUrl = String(info.url || '').split('?')[0]
      const imageHdUrl =
        origUrl.startsWith('https://') &&
        origUrl !== imgUrl &&
        w >= 1600 &&
        w <= 6000 &&
        byteSize <= 6_000_000
          ? origUrl
          : null
      validCandidates.push({
        score: q.score,
        spot: {
          sourceProvider: 'wikimedia_geo',
          lat: matchHit?.lat ?? centerLat,
          lng: matchHit?.lon ?? centerLng,
          imageUrl: imgUrl,
          imageHdUrl,
          isPanorama360: false,
          headingDeg: null,
          attribution: String(info.extmetadata?.Artist?.value || 'Wikimedia Commons').replace(/<[^>]+>/g, '').trim().slice(0, 90),
          license: String(info.extmetadata?.LicenseShortName?.value || 'CC / Public Domain').replace(/<[^>]+>/g, '').trim().slice(0, 40),
          sourceUrl: info.descriptionurl || 'https://commons.wikimedia.org',
          urlHash,
        },
      })
    }
    if (validCandidates.length === 0) return null
    const maxScore = Math.max(...validCandidates.map(c => c.score))
    const elite = validCandidates.filter(c => c.score >= maxScore - 15)
    return pickRandom(elite, `${seed}:wgspick`).spot
  } catch {
    return null
  }
}

const NOMINATIM_CACHE_TTL_MS = 6 * 60 * 60_000
const NOMINATIM_CACHE_MAX = 500
const NOMINATIM_MIN_INTERVAL_MS = 1050
const gNominatim = globalThis as unknown as {
  __impactoGeoNominatimCache?: Map<string, { data: any; expiresAt: number }>
  __impactoGeoNominatimNextAt?: number
}

function getNominatimCache(): Map<string, { data: any; expiresAt: number }> {
  if (!gNominatim.__impactoGeoNominatimCache) {
    gNominatim.__impactoGeoNominatimCache = new Map()
  }
  return gNominatim.__impactoGeoNominatimCache
}

async function reverseGeocodeNominatim(lat: number, lng: number, timeoutMs = 1800) {
  const nominatimCache = getNominatimCache()
  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}`
  const cached = nominatimCache.get(cacheKey)
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data
  }
  try {
    const now = Date.now()
    const nextAt = gNominatim.__impactoGeoNominatimNextAt || 0
    const waitMs = Math.max(0, nextAt - now)
    gNominatim.__impactoGeoNominatimNextAt = Math.max(now, nextAt) + NOMINATIM_MIN_INTERVAL_MS
    if (waitMs > 0 && waitMs <= 2500) {
      await new Promise(resolve => setTimeout(resolve, waitMs))
    }
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}&accept-language=pt-BR`
    const res = await fetch(url, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) return null
    const j = await res.json()
    const a = j?.address || {}
    const parsed = {
      road: a.road || a.pedestrian || a.square || '',
      suburb: a.suburb || a.neighbourhood || a.district || '',
      city: a.city || a.town || a.municipality || a.village || '',
      state: a.state || '',
      country: a.country || '',
      countryCode: String(a.country_code || '').toUpperCase(),
    }
    nominatimCache.delete(cacheKey)
    nominatimCache.set(cacheKey, { data: parsed, expiresAt: Date.now() + NOMINATIM_CACHE_TTL_MS })
    if (nominatimCache.size > NOMINATIM_CACHE_MAX) {
      const oldest = nominatimCache.keys().next().value
      if (oldest) nominatimCache.delete(oldest)
    }
    return parsed
  } catch {
    return null
  }
}

const MAJOR_CONTINENTS_360: GeoContinent[] = [
  'Europa',
  'Ásia',
  'América do Norte',
  'América do Sul',
  'África',
  'Oceania',
]

function orderZonesByFreshnessAndLru(
  zones: InfiniteZone[],
  recentZoneIds: string[],
  recentCountryCodes: string[],
  seed: string
): InfiniteZone[] {
  const recentZoneIdx = new Map<string, number>()
  recentZoneIds.forEach((z, idx) => {
    if (!recentZoneIdx.has(z)) recentZoneIdx.set(z, idx)
  })
  const recentCountrySet = new Set(recentCountryCodes.map(c => c.toUpperCase()))

  const tierScore = (z: InfiniteZone): number => {
    const covBoost = z.coverage360 === 'high' ? 0 : z.coverage360 === 'medium' ? 1 : 2
    const isRecentZone = recentZoneIdx.has(z.id)
    const isRecentCountry = recentCountrySet.has(z.countryCode.toUpperCase())
    if (!isRecentZone && !isRecentCountry) return covBoost
    if (!isRecentZone && isRecentCountry) return 10 + covBoost
    return 20 + covBoost
  }

  return [...zones]
    .map(z => ({
      z,
      tier: tierScore(z),
      // Higher index in recentZoneIds = visited longer ago -> recycled sooner
      lruRank: recentZoneIdx.has(z.id) ? -(recentZoneIdx.get(z.id)!) : -9999,
      jitter: seededHash(`${seed}:zlru:${z.id}`),
    }))
    .sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier
      if (a.tier >= 20 && a.lruRank !== b.lruRank) return a.lruRank - b.lruRank
      return a.jitter - b.jitter
    })
    .map(x => x.z)
}

export function selectBalancedInfiniteZones(params: {
  zones: InfiniteZone[]
  roundCount: number
  isWorldMode: boolean
  isBrazilMode?: boolean
  recentZoneIds?: string[]
  recentCountryCodes?: string[]
  seed: string
}): InfiniteZone[] {
  const target = Math.max(0, Math.round(params.roundCount))
  if (target === 0 || params.zones.length === 0) return []

  const recentZones = params.recentZoneIds || []
  const recentCountries = params.recentCountryCodes || []

  if (!params.isWorldMode) {
    // Prefer verified 360° zones when available; in Brazil Explorer include all 5 regions when high/medium count < target
    const verified = params.zones.filter(z => z.coverage360 !== 'low')
    const primaryPool =
      params.isBrazilMode && verified.length < target
        ? params.zones
        : verified.length >= Math.min(target, 2)
          ? verified
          : params.zones
    const ordered = orderZonesByFreshnessAndLru(primaryPool, recentZones, recentCountries, params.seed)

    if (params.isBrazilMode) {
      const chosen: InfiniteZone[] = []
      const usedIds = new Set<string>()
      const usedRegions = new Set<string>()
      for (const z of ordered) {
        if (chosen.length >= target) break
        const reg = String(z.region || '').toLowerCase()
        if (!reg || usedRegions.has(reg)) continue
        chosen.push(z)
        usedIds.add(z.id)
        usedRegions.add(reg)
      }
      for (const z of ordered) {
        if (chosen.length >= target) break
        if (usedIds.has(z.id)) continue
        chosen.push(z)
        usedIds.add(z.id)
      }
      let cycle = 0
      while (chosen.length < target) {
        chosen.push(ordered[cycle % ordered.length])
        cycle += 1
      }
      return chosen
    }

    const chosen: InfiniteZone[] = []
    const usedIds = new Set<string>()
    const usedCountries = new Set<string>()
    for (const z of ordered) {
      if (chosen.length >= target) break
      const cc = z.countryCode.toUpperCase()
      if (usedCountries.has(cc)) continue
      chosen.push(z)
      usedIds.add(z.id)
      usedCountries.add(cc)
    }
    for (const z of ordered) {
      if (chosen.length >= target) break
      if (usedIds.has(z.id)) continue
      chosen.push(z)
      usedIds.add(z.id)
    }
    let cycle = 0
    while (chosen.length < target) {
      chosen.push(ordered[cycle % ordered.length])
      cycle += 1
    }
    return chosen
  }

  // World Mode: STRICTLY prefer verified 360° zones (high/medium)
  const verifiedWorld = params.zones.filter(z => z.coverage360 !== 'low')
  const worldPool = verifiedWorld.length >= target ? verifiedWorld : params.zones

  const byContinent = new Map<GeoContinent, InfiniteZone[]>()
  for (const z of worldPool) {
    const list = byContinent.get(z.continent) || []
    list.push(z)
    byContinent.set(z.continent, list)
  }
  for (const [cont, list] of byContinent.entries()) {
    byContinent.set(cont, orderZonesByFreshnessAndLru(list, recentZones, recentCountries, `${params.seed}:${cont}`))
  }

  const maxPerContinent = (cont: GeoContinent): number => {
    if (cont === 'América do Sul') return target <= 10 ? 1 : 2
    if (cont === 'América Central') return 1
    if (cont === 'África' || cont === 'Oceania') return Math.max(1, Math.min(2, Math.ceil(target / 4)))
    return Math.max(1, Math.min(3, Math.ceil(target / 3)))
  }

  const chosen: InfiniteZone[] = []
  const usedZoneIds = new Set<string>()
  const usedCountries = new Set<string>()
  const contCounts = new Map<GeoContinent, number>()
  let brazilCount = 0

  const takeFromContinent = (cont: GeoContinent, strictCountry: boolean, strictCap: boolean): boolean => {
    if (strictCap && (contCounts.get(cont) || 0) >= maxPerContinent(cont)) return false
    const list = byContinent.get(cont) || []
    const pick = list.find(z => {
      if (usedZoneIds.has(z.id)) return false
      const cc = z.countryCode.toUpperCase()
      if (strictCountry && usedCountries.has(cc)) return false
      if (strictCap && cc === 'BR' && brazilCount >= 1) return false
      return true
    })
    if (!pick) return false
    chosen.push(pick)
    usedZoneIds.add(pick.id)
    const cc = pick.countryCode.toUpperCase()
    usedCountries.add(cc)
    contCounts.set(pick.continent, (contCounts.get(pick.continent) || 0) + 1)
    if (cc === 'BR') brazilCount += 1
    return true
  }

  const nonSaMajors = shuffleWithSeed(
    MAJOR_CONTINENTS_360.filter(c => c !== 'América do Sul' && (byContinent.get(c)?.length || 0) > 0),
    `${params.seed}:mcont`
  )
  const hasSa = (byContinent.get('América do Sul')?.length || 0) > 0
  const includeSaInCycle1 =
    hasSa && (target >= 6 || seededHash(`${params.seed}:sa5`) < 0.6)
  const majorOrder: GeoContinent[] = includeSaInCycle1
    ? shuffleWithSeed([...nonSaMajors, 'América do Sul'], `${params.seed}:mcontfull`)
    : nonSaMajors
  const extraOrder = shuffleWithSeed(
    Array.from(byContinent.keys()).filter(c => !MAJOR_CONTINENTS_360.includes(c)),
    `${params.seed}:econt`
  )

  // Cycle 1: 1 pick per major continent (South America ~60% on 5r, guaranteed 1 on 6-10r)
  for (const cont of majorOrder) {
    if (chosen.length >= target) break
    takeFromContinent(cont, true, true)
  }

  // Cycle 2+: round-robin across majors + extras (e.g. América Central/Caribe) obeying caps & distinct countries
  const fullOrder = shuffleWithSeed(
    [...nonSaMajors, ...extraOrder, ...(hasSa ? (['América do Sul'] as GeoContinent[]) : [])],
    `${params.seed}:rrcont`
  )
  let progress = true
  while (chosen.length < target && progress) {
    progress = false
    for (const cont of fullOrder) {
      if (chosen.length >= target) break
      if (takeFromContinent(cont, true, true)) {
        progress = true
      }
    }
  }

  // Relax continent cap if needed (still distinct countries)
  progress = true
  while (chosen.length < target && progress) {
    progress = false
    for (const cont of fullOrder) {
      if (chosen.length >= target) break
      if (takeFromContinent(cont, true, false)) {
        progress = true
      }
    }
  }

  // Final fallback if pool has fewer distinct countries than roundCount
  if (chosen.length < target) {
    const fallbackAll = orderZonesByFreshnessAndLru(worldPool, recentZones, recentCountries, `${params.seed}:fill`)
    for (const z of fallbackAll) {
      if (chosen.length >= target) break
      if (usedZoneIds.has(z.id)) continue
      chosen.push(z)
      usedZoneIds.add(z.id)
    }
    let cycle = 0
    while (chosen.length < target) {
      chosen.push(fallbackAll[cycle % fallbackAll.length])
      cycle += 1
    }
  }

  return shuffleWithSeed(chosen, `${params.seed}:finalzorder`)
}

/**
 * Enriquece partidas Sem Mover (2D) quando o país escolhido possui poucos destinos curados.
 * Mantido propositalmente antes de generateInfiniteMatchDestinations para nunca poluir o motor 360°.
 */
export async function enrichNoMove2dSpotsForScope(params: {
  count: number
  targetCountryCode: string
  countryBbox: [number, number, number, number]
  countryName: string
  continent: GeoContinent
  seed: string
  existingUrls?: Set<string>
  providerPref?: GeoStreetViewProvider
  remainingGoogleBudget?: number
  onUsage?: (metric: 'google_sv_calls' | 'wikimedia_geo_calls') => void
}): Promise<{ destinations: GeoDestination[]; googleUsed: number }> {
  const needed = Math.max(0, Math.round(params.count))
  const cc = params.targetCountryCode.trim().toUpperCase()
  if (needed === 0 || !cc) return { destinations: [], googleUsed: 0 }

  const edu = COUNTRY_EDU_META[cc] || {
    language: 'Idioma local',
    currency: 'Moeda local',
    continent: params.continent,
    biome: 'Urbano / Regional',
    climate: 'Regional',
  }
  const signClue = COUNTRY_SIGN_CLUES[cc] || {
    original: `Sinalização local (${edu.language})`,
    translated: `Idioma predominante: ${edu.language} • Contexto regional de ${edu.continent}.`,
  }

  const seenUrls = new Set<string>(params.existingUrls || [])
  const excludeHashes = new Set<string>()
  for (const u of seenUrls) excludeHashes.add(hashGeoSpotUrl(u))

  let googleBudget =
    params.providerPref === 'google_capped' && process.env.GOOGLE_MAPS_API_KEY?.trim()
      ? Math.max(0, params.remainingGoogleBudget ?? 0)
      : 0
  let googleUsed = 0
  const destinations: GeoDestination[] = []

  const maxAttempts = Math.min(needed * 3, 12)
  for (let i = 0; i < maxAttempts && destinations.length < needed; i++) {
    const subBbox = jitterSubBbox(params.countryBbox, `${params.seed}:nm2d:${i}`)
    const centerLat = (subBbox[1] + subBbox[3]) / 2
    const centerLng = (subBbox[0] + subBbox[2]) / 2
    let spot: RawStreetSpot | null = null

    if (googleBudget > 0) {
      spot = await fetchGoogleStreetViewSpot(centerLat, centerLng, {
        headingDeg: Math.floor(seededHash(`${params.seed}:nmh:${i}`) * 360),
        size: '640x480',
      })
      if (spot) {
        googleBudget -= 1
        googleUsed += 1
        params.onUsage?.('google_sv_calls')
      }
    }

    if (!spot) {
      spot = await fetchWikimediaGeoSpot(
        centerLat,
        centerLng,
        `${params.seed}:nmw:${i}`,
        excludeHashes
      )
      if (spot) {
        params.onUsage?.('wikimedia_geo_calls')
      }
    }

    if (!spot || seenUrls.has(spot.imageUrl)) continue
    seenUrls.add(spot.imageUrl)
    excludeHashes.add(spot.urlHash || hashGeoSpotUrl(spot.imageUrl))

    const idHash = crypto
      .createHash('sha1')
      .update(`${spot.imageUrl}:${cc}:${params.seed}:${i}`)
      .digest('hex')
      .slice(0, 10)
    destinations.push({
      id: `inf_2d_${idHash}`,
      name: `${params.countryName} (${destinations.length + 1})`,
      city: params.countryName,
      country: params.countryName,
      countryCode: cc,
      continent: edu.continent,
      lat: spot.lat,
      lng: spot.lng,
      difficulty: 'medium',
      segments: ['ef1', 'ef2', 'em'],
      categories: cc === 'BR' ? ['brasil', 'urbano'] : ['urbano'],
      disciplines: ['geografia', 'cartografia', 'cultura'],
      biome: edu.biome,
      climate: edu.climate,
      languageName: edu.language,
      currencyName: edu.currency,
      curiosity: `Registro fotográfico real capturado em ${params.countryName}. Observe a arquitetura, a vegetação e a sinalização típica da região!`,
      culturalFact: `${params.countryName} tem como idioma predominante ${edu.language} e moeda ${edu.currency}.`,
      historicalFact: `A paisagem de ${params.countryName} revela marcas culturais e geográficas próprias do país.`,
      environmentalFact: `A região apresenta clima ${edu.climate.toLowerCase()} e contexto ambiental de ${edu.biome.toLowerCase()}.`,
      signClueOriginal: signClue.original,
      signClueTranslated: signClue.translated,
      imageUrl: spot.imageUrl,
      imageHdUrl: spot.imageHdUrl || null,
      imageSecondaryUrl: null,
      imageHistoricalUrl: null,
      imageAttribution: spot.attribution,
      imageLicense: spot.license,
      imageSourceUrl: spot.sourceUrl,
      approvalStatus: 'approved',
      isActive: true,
      createdBy: `nomove2d:${spot.sourceProvider}`,
      isPanorama360: false,
      headingDeg: spot.headingDeg,
      sourceProvider: spot.sourceProvider,
    })
  }

  return { destinations, googleUsed }
}

/**
 * Tenta enriquecer um destino de Lugares Famosos com captura 2D do Google Street View
 * (somente quando GOOGLE_MAPS_API_KEY + provider google_capped + orçamento disponíveis).
 */
export async function tryEnrichFamousLandmarkWithGoogleSv2d(
  dest: GeoDestination,
  opts: {
    providerPref: GeoStreetViewProvider
    remainingGoogleBudget: number
    onUsage?: (metric: 'google_sv_calls') => void
  }
): Promise<GeoDestination | null> {
  if (
    opts.providerPref !== 'google_capped' ||
    opts.remainingGoogleBudget <= 0 ||
    !process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    !Number.isFinite(dest.lat) ||
    !Number.isFinite(dest.lng)
  ) {
    return null
  }
  const offsetLat = dest.lat - 0.00055
  const offsetLng = dest.lng
  const headingDeg = computeBearingDegrees(offsetLat, offsetLng, dest.lat, dest.lng)
  const sv = await fetchGoogleStreetViewSpot(offsetLat, offsetLng, {
    headingDeg,
    size: '640x480',
  })
  if (!sv) return null
  opts.onUsage?.('google_sv_calls')
  const idHash = crypto
    .createHash('sha1')
    .update(`${dest.id}:${sv.imageUrl}`)
    .digest('hex')
    .slice(0, 10)
  return {
    ...dest,
    id: `inf_fam_${idHash}`,
    imageUrl: sv.imageUrl,
    imageHdUrl: null,
    imageSecondaryUrl: dest.imageUrl,
    imageAttribution: sv.attribution,
    imageLicense: sv.license,
    imageSourceUrl: sv.sourceUrl,
    isPanorama360: false,
    headingDeg: sv.headingDeg,
    sourceProvider: 'google_sv',
  }
}

export async function generateInfiniteMatchDestinations(params: {
  mode: GeoModeId
  roundCount: number
  allowedContinents?: string[]
  targetCountryCode?: string
  targetBrazilRegion?: string
  countryBbox?: [number, number, number, number]
  excludeDestinationIds?: string[]
  recentDestinationIds?: string[]
  recentZoneIds?: string[]
  recentUrlHashes?: string[]
  recentCollectionIds?: string[]
  recentCountryCodes?: string[]
  fastTimeoutMs?: number
  providerPref: GeoStreetViewProvider
  googleMonthlyCap: number
  currentGoogleMonthCalls: number
  eventsEnabled?: boolean
  allowedEvents?: GeoEventId[]
  schoolAllowedEvents?: GeoEventId[]
  eventEffects?: GeoEventEffectsConfig | null
  isUnlimitedMode?: boolean
  allowStreetWalk?: boolean
  fallbackCurated: GeoDestination[]
  seed: string
  fetcher?: typeof fetch
  skipProbe?: boolean
  onUsage?: (metric: 'panoramax_calls' | 'mapillary_calls' | 'google_sv_calls' | 'wikimedia_geo_calls' | 'nominatim_calls') => void
}): Promise<Array<{ destination: GeoDestination; eventId: GeoEventId | null }>> {
  const requireWalkable = params.allowStreetWalk !== false
  const isBrazil =
    params.mode === 'brasil_explorer' ||
    params.targetCountryCode?.toUpperCase() === 'BR' ||
    Boolean(params.targetBrazilRegion)
  const targetCC = params.targetCountryCode ? params.targetCountryCode.trim().toUpperCase() : ''
  const targetBrRegion = params.targetBrazilRegion ? params.targetBrazilRegion.trim().toLowerCase() : ''
  const isStrictCountryOrRegion = Boolean(targetCC || targetBrRegion)
  const isWorldMode =
    !isBrazil &&
    !targetCC &&
    !targetBrRegion &&
    !(params.allowedContinents && params.allowedContinents.length > 0)

  const excludeSet = new Set(params.excludeDestinationIds || [])
  const recentDestIds = params.recentDestinationIds || []
  const recentZoneIds = params.recentZoneIds || []
  const recentCountryCodes = params.recentCountryCodes || []
  const excludedUrlHashes = new Set<string>(params.recentUrlHashes || [])
  const excludedCollections = new Set<string>(params.recentCollectionIds || [])
  const spotTimeoutMs = params.fastTimeoutMs && params.fastTimeoutMs > 500 ? params.fastTimeoutMs : 3800

  // Deduplicate combined zones for country filtering
  const allZonesMap = new Map<string, InfiniteZone>()
  for (const z of [...INFINITE_BRAZIL_ZONES, ...INFINITE_WORLD_ZONES]) {
    allZonesMap.set(z.id, z)
  }
  const allCombinedZones = Array.from(allZonesMap.values())

  let zonePool: InfiniteZone[]
  if (targetBrRegion) {
    const regZones = INFINITE_BRAZIL_ZONES.filter(
      z => String(z.region || '').toLowerCase() === targetBrRegion
    )
    zonePool = regZones.length > 0 ? [...regZones] : [...INFINITE_BRAZIL_ZONES]
  } else if (targetCC) {
    const ccZones = allCombinedZones.filter(z => z.countryCode.toUpperCase() === targetCC)
    if (ccZones.length > 0) {
      zonePool = [...ccZones]
    } else {
      // Synthesize zones from curated destinations of that country or from its countryBbox
      const matchingCurated = params.fallbackCurated.filter(
        d => d.countryCode.toUpperCase() === targetCC
      )
      if (matchingCurated.length > 0) {
        zonePool = matchingCurated.map((d, i) => ({
          id: `syn_${targetCC.toLowerCase()}_${i}`,
          label: d.city || d.name,
          continent: d.continent,
          countryCode: targetCC,
          country: d.country,
          bbox: [
            Number((d.lng - 0.12).toFixed(4)),
            Number((d.lat - 0.12).toFixed(4)),
            Number((d.lng + 0.12).toFixed(4)),
            Number((d.lat + 0.12).toFixed(4)),
          ],
        }))
      } else if (params.countryBbox) {
        const meta = COUNTRY_EDU_META[targetCC]
        zonePool = [
          {
            id: `bbox_${targetCC.toLowerCase()}`,
            label: targetCC,
            continent: meta?.continent || 'Europa',
            countryCode: targetCC,
            country: targetCC,
            bbox: params.countryBbox,
          },
        ]
      } else {
        zonePool = [...INFINITE_WORLD_ZONES]
      }
    }
  } else if (isBrazil) {
    zonePool = [...INFINITE_BRAZIL_ZONES]
  } else {
    zonePool = [...INFINITE_WORLD_ZONES]
    if (params.allowedContinents && params.allowedContinents.length > 0) {
      const allowedSet = new Set(params.allowedContinents)
      const filtered = zonePool.filter(z => allowedSet.has(z.continent))
      if (filtered.length >= 1) zonePool = filtered
    }
  }

  const chosenZones = selectBalancedInfiniteZones({
    zones: zonePool,
    roundCount: params.roundCount,
    isWorldMode,
    isBrazilMode: isBrazil && !targetBrRegion,
    recentZoneIds,
    recentCountryCodes,
    seed: `${params.seed}:zones`,
  })

  const chosenZoneIds = new Set(chosenZones.map(z => z.id))
  const verifiedPivotPool = orderZonesByFreshnessAndLru(
    zonePool.filter(z => z.coverage360 !== 'low'),
    recentZoneIds,
    recentCountryCodes,
    `${params.seed}:pivot`
  )

  let remainingGoogleBudget = Math.max(0, params.googleMonthlyCap - params.currentGoogleMonthCalls)
  // Prefer strict scope fallback curated destinations first so country/region mode never leaks another country
  const targetBrCanon = targetBrRegion ? resolveBrazilRegion(targetBrRegion) : null
  const scopedFallback = targetBrRegion
    ? params.fallbackCurated.filter(d => {
        if (d.countryCode.toUpperCase() !== 'BR') return false
        const dReg = resolveBrazilRegion(d.stateRegion)
        if (targetBrCanon && dReg) return dReg === targetBrCanon
        return String(d.stateRegion || '').toLowerCase().includes(targetBrRegion)
      })
    : targetCC
      ? params.fallbackCurated.filter(d => d.countryCode.toUpperCase() === targetCC)
      : params.allowedContinents && params.allowedContinents.length > 0
        ? params.fallbackCurated.filter(d => params.allowedContinents!.includes(d.continent))
        : params.fallbackCurated

  const safeScopedFallback = scopedFallback.filter(d => isSafeGeoDestinationPhoto(d))
  const safeGlobalFallback = params.fallbackCurated.filter(d => isSafeGeoDestinationPhoto(d))
  const baseFallback =
    safeScopedFallback.length > 0
      ? safeScopedFallback
      : scopedFallback.length > 0
        ? scopedFallback
        : safeGlobalFallback.length > 0
          ? safeGlobalFallback
          : params.fallbackCurated
  const isNonChallengeExplore =
    params.mode === 'explorador_mundial' ||
    params.mode === 'brasil_explorer' ||
    params.mode === 'corrida_global' ||
    params.mode === 'sobrevivencia'

  const recentDestIdxMap = new Map<string, number>()
  recentDestIds.forEach((id, i) => {
    if (!recentDestIdxMap.has(id)) recentDestIdxMap.set(id, i)
  })
  const orderFallbackWithLru = (list: GeoDestination[], subSeed: string): GeoDestination[] => {
    const fresh = shuffleWithSeed(
      list.filter(d => !excludeSet.has(d.id) && !recentDestIdxMap.has(d.id)),
      `${subSeed}:ff`
    )
    const oldRecent = list
      .filter(d => !excludeSet.has(d.id) && recentDestIdxMap.has(d.id))
      .sort((a, b) => (recentDestIdxMap.get(b.id) ?? 0) - (recentDestIdxMap.get(a.id) ?? 0))
    const excluded = shuffleWithSeed(
      list.filter(d => excludeSet.has(d.id)),
      `${subSeed}:fx`
    )
    return [...fresh, ...oldRecent, ...excluded]
  }

  const orderedGlobalFallback = orderFallbackWithLru(baseFallback, `${params.seed}:fb`)
  const usedImageUrls = new Set<string>()
  const usedFallbackIds = new Set<string>()
  const usedPivotCountries = new Set<string>(chosenZones.map(z => z.countryCode.toUpperCase()))

  const pickScopedCuratedFallback = (preferredContinent: GeoContinent): GeoDestination => {
    const preferCore = (list: GeoDestination[]) => {
      if (!isNonChallengeExplore) return list
      const core = list.filter(d => !d.id.startsWith('ch_'))
      return core.length > 0 ? core : list
    }
    const safePool = baseFallback.filter(d => isSafeGeoDestinationPhoto(d))
    const activePool = safePool.length > 0 ? safePool : baseFallback
    // 1st priority: same continent, iconic core landmarks first, not yet used in this match, respecting LRU & exclusions
    if (!isStrictCountryOrRegion) {
      const sameContAll = activePool.filter(d => d.continent === preferredContinent && !usedFallbackIds.has(d.id))
      const sameCont = orderFallbackWithLru(
        preferCore(sameContAll),
        `${params.seed}:fbc:${preferredContinent}`
      )
      const pick = sameCont.find(d => !usedImageUrls.has(d.imageUrl))
      if (pick) {
        usedImageUrls.add(pick.imageUrl)
        usedFallbackIds.add(pick.id)
        return pick
      }
    }
    const unusedGlobal = preferCore(orderedGlobalFallback.filter(d => !usedFallbackIds.has(d.id) && isSafeGeoDestinationPhoto(d)))
    const unusedAny = orderedGlobalFallback.filter(d => !usedFallbackIds.has(d.id))
    const anyPick =
      unusedGlobal.find(d => !usedImageUrls.has(d.imageUrl)) ||
      unusedAny.find(d => !usedImageUrls.has(d.imageUrl)) ||
      orderedGlobalFallback[0] ||
      params.fallbackCurated[0]
    if (anyPick) {
      usedImageUrls.add(anyPick.imageUrl)
      usedFallbackIds.add(anyPick.id)
    }
    return anyPick
  }

  const allowNightForMode = Boolean(
    GEOGUESS_MODES.find(m => m.id === params.mode)?.forcedEventId === 'misterio_noturno'
  )

  const tryFetchSpotForZone = async (
    targetZone: InfiniteZone,
    attemptSeed: string
  ): Promise<RawStreetSpot | null> => {
    const subBbox = jitterSubBbox(targetZone.bbox, attemptSeed)
    const centerLat = (subBbox[1] + subBbox[3]) / 2
    const centerLng = (subBbox[0] + subBbox[2]) / 2

    // In walkable 360° mode, never short-circuit to static 2D Google Street View imagery
    const canGoogle =
      !requireWalkable &&
      params.providerPref === 'google_capped' &&
      Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim()) &&
      remainingGoogleBudget > 0

    let spot: RawStreetSpot | null = null

    if (canGoogle) {
      spot = await fetchGoogleStreetViewSpot(centerLat, centerLng)
      if (spot) {
        remainingGoogleBudget = Math.max(0, remainingGoogleBudget - 1)
        params.onUsage?.('google_sv_calls')
      }
    }

    if (!spot && params.providerPref === 'mapillary_preferred' && process.env.MAPILLARY_ACCESS_TOKEN?.trim()) {
      spot = await fetchMapillarySpot(subBbox, attemptSeed)
      if (spot) params.onUsage?.('mapillary_calls')
    }

    if (!spot) {
      // Primary R$ 0 engine: strict 360° Panoramax with zone pool cache, walkability enforcement & anti-429 throttling
      spot = await fetchPanoramaxSpot(
        targetZone.bbox,
        attemptSeed,
        true,
        Math.min(spotTimeoutMs, 3200),
        {
          zoneCacheKey: targetZone.id,
          requireWalkable,
          excludeUrlHashes: excludedUrlHashes,
          excludeCollections: excludedCollections,
          allowNight: allowNightForMode,
          fetcher: params.fetcher,
          skipProbe: params.skipProbe,
          onApiCall: () => params.onUsage?.('panoramax_calls'),
        }
      )
    }

    if (!spot && params.providerPref !== 'panoramax_only' && process.env.MAPILLARY_ACCESS_TOKEN?.trim()) {
      spot = await fetchMapillarySpot(targetZone.bbox, `${attemptSeed}:fb`)
      if (spot) params.onUsage?.('mapillary_calls')
    }

    return spot
  }

  const resolveSlot = async (initialZone: InfiniteZone, idx: number): Promise<GeoDestination> => {
    const slotSeed = `${params.seed}:r${idx}:${initialZone.id}`
    let activeZone = initialZone
    let spot = await tryFetchSpotForZone(initialZone, slotSeed)

    // Smart 360° pivot: keep SAME continent first using verified high/medium zones before falling back
    if (!spot && !targetCC && !targetBrRegion) {
      const sameContPivots = verifiedPivotPool
        .filter(
          z =>
            z.id !== initialZone.id &&
            !chosenZoneIds.has(z.id) &&
            z.continent === initialZone.continent
        )
        .slice(0, 5)

      for (const pz of sameContPivots) {
        chosenZoneIds.add(pz.id)
        const s = await tryFetchSpotForZone(pz, `${slotSeed}:piv:${pz.id}`)
        if (s) {
          spot = s
          activeZone = pz
          break
        }
      }
    }

    // World Mode overflow pivot: try verified 360° zone from another country/continent before dropping to curated
    if (!spot && isWorldMode) {
      const otherPivots = verifiedPivotPool
        .filter(
          z =>
            !chosenZoneIds.has(z.id) &&
            !usedPivotCountries.has(z.countryCode.toUpperCase())
        )
        .slice(0, 5)
      for (const pz of otherPivots) {
        chosenZoneIds.add(pz.id)
        usedPivotCountries.add(pz.countryCode.toUpperCase())
        const s = await tryFetchSpotForZone(pz, `${slotSeed}:opiv:${pz.id}`)
        if (s) {
          spot = s
          activeZone = pz
          break
        }
      }
    }

    // Final 360° rescue: allow a real verified 360° Panoramax capture even without walk graph before falling back to 2D
    if (!spot && requireWalkable) {
      const rescueZone =
        (isStrictCountryOrRegion
          ? initialZone
          : verifiedPivotPool.find(z => z.coverage360 === 'high' && z.continent === initialZone.continent) ||
            verifiedPivotPool.find(z => z.coverage360 === 'high') ||
            initialZone)
      if (rescueZone) {
        const rescued = await fetchPanoramaxSpot(
          rescueZone.bbox,
          `${slotSeed}:rescue360`,
          true,
          Math.min(spotTimeoutMs, 3200),
          {
            zoneCacheKey: rescueZone.id,
            requireWalkable: false,
            excludeUrlHashes: excludedUrlHashes,
            excludeCollections: excludedCollections,
            allowNight: allowNightForMode,
            fetcher: params.fetcher,
            skipProbe: params.skipProbe,
            onApiCall: () => params.onUsage?.('panoramax_calls'),
          }
        )
        if (rescued) {
          spot = rescued
          activeZone = rescueZone
        }
      }
    }

    if (!spot) {
      return pickScopedCuratedFallback(initialZone.continent)
    }

    const finalSpot = spot
    const urlHash = finalSpot.urlHash || hashGeoSpotUrl(finalSpot.imageUrl)
    if (usedImageUrls.has(finalSpot.imageUrl)) {
      return pickScopedCuratedFallback(activeZone.continent)
    }
    // Reserve immediately before awaiting Nominatim to prevent concurrent duplicate picks
    usedImageUrls.add(finalSpot.imageUrl)

    let geo: any = null
    const nomKey = `${finalSpot.lat.toFixed(3)},${finalSpot.lng.toFixed(3)}`
    const nomCached = getNominatimCache().get(nomKey)
    if (nomCached && Date.now() < nomCached.expiresAt) {
      geo = nomCached.data
    } else if (targetCC || idx === 0) {
      geo = await reverseGeocodeNominatim(finalSpot.lat, finalSpot.lng, 1400)
      if (geo) params.onUsage?.('nominatim_calls')
    }

    const geoCC = geo?.countryCode && /^[A-Z]{2}$/.test(geo.countryCode) ? geo.countryCode.toUpperCase() : ''
    // Reject cross-border leak when playing a strict single-country scope
    if (targetCC && geoCC && geoCC !== targetCC) {
      usedImageUrls.delete(finalSpot.imageUrl)
      return pickScopedCuratedFallback(activeZone.continent)
    }

    excludedUrlHashes.add(urlHash)
    if (finalSpot.collectionId) {
      excludedCollections.add(finalSpot.collectionId)
    }

    const cc = (geoCC || activeZone.countryCode).toUpperCase()
    const edu = COUNTRY_EDU_META[cc] || COUNTRY_EDU_META[activeZone.countryCode] || {
      language: 'Idioma local',
      currency: 'Moeda local',
      continent: activeZone.continent,
      biome: 'Urbano / Regional',
      climate: 'Regional',
    }
    const city = geo?.city || activeZone.label
    const country = geo?.country || activeZone.country
    const resolvedBrReg = cc === 'BR' ? (activeZone.region || resolveBrazilRegion(geo?.state) || undefined) : undefined
    const stateRegion =
      geo?.state && resolvedBrReg
        ? `${geo.state} • ${resolvedBrReg}`
        : geo?.state || resolvedBrReg || activeZone.region || undefined
    const placeName = geo?.road
      ? `${geo.road}${geo.suburb ? ` (${geo.suburb})` : ''}`
      : geo?.suburb
        ? `${geo.suburb}, ${city}`
        : `${city}`

    const idHash = crypto.createHash('sha1').update(`${finalSpot.imageUrl}:${Date.now()}:${idx}`).digest('hex').slice(0, 10)
    const signClue = COUNTRY_SIGN_CLUES[cc] || {
      original: `Sinalização local (${edu.language})`,
      translated: `Idioma predominante: ${edu.language} • Contexto regional de ${edu.continent}.`,
    }

    return {
      id: `inf_${idHash}`,
      name: placeName,
      city,
      stateRegion,
      country,
      countryCode: cc,
      continent: edu.continent,
      lat: finalSpot.lat,
      lng: finalSpot.lng,
      difficulty: 'medium',
      segments: ['ef1', 'ef2', 'em'],
      categories: resolveZoneCategories(activeZone, isBrazil),
      disciplines: ['geografia', 'cartografia', 'cultura'],
      biome: edu.biome,
      climate: edu.climate,
      languageName: edu.language,
      currencyName: edu.currency,
      curiosity: `Registro real capturado em ${placeName}, na cidade de ${city} (${country}). Observe a sinalização, o relevo e a arquitetura típica da região!`,
      culturalFact: `${city} faz parte de ${country}, onde o idioma predominante é ${edu.language} e a moeda oficial é ${edu.currency}.`,
      historicalFact: `A paisagem urbana de ${city}${stateRegion ? ` (${stateRegion})` : ''} reflete diferentes períodos de ocupação e planejamento viário da região.`,
      environmentalFact: `A área apresenta clima ${edu.climate.toLowerCase()} e integra o contexto ambiental de ${edu.biome.toLowerCase()}.`,
      signClueOriginal: signClue.original,
      signClueTranslated: signClue.translated,
      imageUrl: finalSpot.imageUrl,
      imageHdUrl: finalSpot.imageHdUrl || null,
      tileTemplate: finalSpot.tileTemplate || null,
      tileCols: finalSpot.tileCols ?? null,
      tileRows: finalSpot.tileRows ?? null,
      imageSecondaryUrl: null,
      imageHistoricalUrl: null,
      imageAttribution: finalSpot.attribution,
      imageLicense: finalSpot.license,
      imageSourceUrl: finalSpot.sourceUrl,
      approvalStatus: 'approved',
      isActive: true,
      createdBy: `infinite:${finalSpot.sourceProvider}`,
      isPanorama360: finalSpot.isPanorama360,
      headingDeg: finalSpot.headingDeg,
      sourceProvider: finalSpot.sourceProvider,
      streetPrevUrl: finalSpot.prevUrl || null,
      streetNextUrl: finalSpot.nextUrl || null,
      panoramaxItemUrl: finalSpot.itemUrl || null,
      infiniteZoneId: activeZone.id,
      panoramaxCollectionId: finalSpot.collectionId || null,
    }
  }

  // Run slots in a single wave of 5 to match Panoramax concurrency and speed up room creation
  const dests: GeoDestination[] = []
  const batchSize = 5
  for (let i = 0; i < chosenZones.length; i += batchSize) {
    const slice = chosenZones.slice(i, i + batchSize)
    const resolved = await Promise.all(slice.map((zone, offset) => resolveSlot(zone, i + offset)))
    for (const d of resolved) {
      if (d) dests.push(d)
    }
  }

  const modeDef = GEOGUESS_MODES.find(m => m.id === params.mode)
  const normEv = normalizeGeoEventEffects(params.eventEffects)
  const eventsOn =
    params.eventsEnabled !== false &&
    params.mode !== 'desafio_diario' &&
    !modeDef?.isHistoricalMode &&
    !modeDef?.isMysteryZoom

  const allowedEvSet = new Set(
    Array.isArray(params.allowedEvents)
      ? params.allowedEvents
      : ALL_GEOGUESS_EVENT_IDS
  )
  const finalThreshold = 1 - normEv.finalRoundDoublePointsChancePct / 100
  const eventThreshold = 1 - normEv.eventChancePct / 100

  const buildEventCandidates = (isLastRound: boolean): GeoEventId[] => {
    const cands: GeoEventId[] = []
    if (allowedEvSet.has('pontos_dobrados') && isLastRound) cands.push('pontos_dobrados')
    if (allowedEvSet.has('sem_fronteiras')) cands.push('sem_fronteiras')
    if (allowedEvSet.has('mapa_silencioso')) cands.push('mapa_silencioso')
    if (allowedEvSet.has('destino_relampago')) cands.push('destino_relampago')
    if (allowedEvSet.has('imagem_fragmentada')) cands.push('imagem_fragmentada')
    if (allowedEvSet.has('misterio_noturno')) cands.push('misterio_noturno')
    if (allowedEvSet.has('nevoa_misteriosa')) cands.push('nevoa_misteriosa')
    if (allowedEvSet.has('mundo_sem_cores')) cands.push('mundo_sem_cores')
    if (allowedEvSet.has('planeta_em_chamas')) cands.push('planeta_em_chamas')
    if (allowedEvSet.has('sinal_intermitente')) cands.push('sinal_intermitente')
    if (allowedEvSet.has('chefao_geografico')) cands.push('chefao_geografico')
    if (
      allowedEvSet.has('expedicao_continental') &&
      !params.targetCountryCode &&
      !params.targetBrazilRegion &&
      modeDef?.mapScope !== 'brazil'
    ) {
      cands.push('expedicao_continental')
    }
    return cands
  }

  const usedEventsInMatch = new Set<GeoEventId>()
  let prevEventId: GeoEventId | null = null
  const rounds = dests.map((destination, idx) => {
    if (modeDef?.forcedEventId) {
      if (
        Array.isArray(params.schoolAllowedEvents) &&
        !params.schoolAllowedEvents.includes(modeDef.forcedEventId)
      ) {
        return { destination, eventId: null }
      }
      return { destination, eventId: modeDef.forcedEventId }
    }
    let eventId: GeoEventId | null = null
    if (eventsOn && (idx > 0 || normEv.eventChancePct >= 100)) {
      const isLastRound = !params.isUnlimitedMode && idx === dests.length - 1
      const roll = seededHash(`${params.seed}:iev:${idx}`)
      if (
        isLastRound &&
        allowedEvSet.has('pontos_dobrados') &&
        normEv.finalRoundDoublePointsChancePct > 0 &&
        roll >= finalThreshold
      ) {
        eventId = 'pontos_dobrados'
      } else if (normEv.eventChancePct > 0 && roll >= eventThreshold) {
        const cands = buildEventCandidates(isLastRound)
        const freshEvents = cands.filter(c => !usedEventsInMatch.has(c) && c !== prevEventId)
        const dedup = cands.filter(c => c !== prevEventId)
        const poolEv = freshEvents.length > 0 ? freshEvents : dedup.length > 0 ? dedup : cands
        if (poolEv.length > 0) {
          eventId = pickRandom(poolEv, `${params.seed}:ievp:${idx}`)
        }
      }
    }
    if (eventId) usedEventsInMatch.add(eventId)
    prevEventId = eventId
    return { destination, eventId }
  })

  // Safeguard: when Arena Effects are explicitly enabled, guarantee at least 1 event per match
  if (
    eventsOn &&
    !modeDef?.forcedEventId &&
    normEv.eventChancePct > 0 &&
    rounds.length >= 2 &&
    rounds.every(r => r.eventId === null)
  ) {
    const gIdx = 1 + (Math.floor(seededHash(`${params.seed}:ievguarantee`) * (rounds.length - 1)) % (rounds.length - 1))
    const isLastRound = !params.isUnlimitedMode && gIdx === rounds.length - 1
    const cands = buildEventCandidates(isLastRound)
    if (cands.length > 0) {
      rounds[gIdx] = {
        destination: rounds[gIdx].destination,
        eventId: pickRandom(cands, `${params.seed}:ievguaranteepick`),
      }
    }
  }

  return rounds
}

const CITY_FACTS_CACHE_TTL_MS = 24 * 60 * 60_000
const CITY_FACTS_CACHE_MAX = 500
const cityFactsMemCache = new Map<string, { facts: any; expiresAt: number }>()
const cityFactsInFlight = new Set<string>()

function setCityFactsMemCache(key: string, facts: any) {
  cityFactsMemCache.delete(key)
  cityFactsMemCache.set(key, { facts, expiresAt: Date.now() + CITY_FACTS_CACHE_TTL_MS })
  if (cityFactsMemCache.size > CITY_FACTS_CACHE_MAX) {
    const oldest = cityFactsMemCache.keys().next().value
    if (oldest) cityFactsMemCache.delete(oldest)
  }
}

async function fetchAndCacheGeminiCityFacts(sb: any, apiKey: string, cacheKey: string, dest: GeoDestination) {
  const prompt = `Escreva 4 fatos educativos curtos (1 frase cada, em português do Brasil, adequados para alunos do Ensino Fundamental e Médio) sobre ${dest.city}, ${dest.stateRegion || ''}, ${dest.country}. Retorne APENAS JSON válido no formato: {"curiosity":"...","culturalFact":"...","historicalFact":"...","environmentalFact":"..."}`
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3, responseMimeType: 'application/json' },
      }),
      signal: AbortSignal.timeout(3500),
    }
  )
  if (!res.ok) return null
  const json = await res.json()
  const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text
  if (!rawText) return null
  const parsed = JSON.parse(rawText)
  const facts = {
    curiosity: String(parsed.curiosity || dest.curiosity).slice(0, 260),
    culturalFact: String(parsed.culturalFact || dest.culturalFact).slice(0, 260),
    historicalFact: String(parsed.historicalFact || dest.historicalFact).slice(0, 260),
    environmentalFact: String(parsed.environmentalFact || dest.environmentalFact).slice(0, 260),
  }
  setCityFactsMemCache(cacheKey, facts)
  void sb.from('configuracoes').upsert(
    { chave: cacheKey, valor: facts, updated_at: new Date().toISOString() },
    { onConflict: 'chave' }
  )
  return facts
}

/**
 * Enriquece curiosidades educativas da cidade usando Gemini (opcional, com cache em memória e no banco).
 */
export async function enrichInfiniteDestinationWithGemini(
  sb: any,
  dest: GeoDestination,
  opts?: { nonBlocking?: boolean }
): Promise<GeoDestination> {
  if (!dest.id.startsWith('inf_')) return dest
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) return dest

  const normCity = dest.city
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 40)
  const cacheKey = `geoguess_city_facts_${dest.countryCode.toLowerCase()}_${normCity}`

  const memHit = cityFactsMemCache.get(cacheKey)
  if (memHit && Date.now() < memHit.expiresAt) {
    const c = memHit.facts
    return {
      ...dest,
      curiosity: c.curiosity || dest.curiosity,
      culturalFact: c.culturalFact || dest.culturalFact,
      historicalFact: c.historicalFact || dest.historicalFact,
      environmentalFact: c.environmentalFact || dest.environmentalFact,
    }
  }

  try {
    const dbPromise = sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', cacheKey)
      .maybeSingle()
      .then((r: any) => r?.data ?? null, () => null)

    const cached = opts?.nonBlocking
      ? await Promise.race([
          dbPromise,
          new Promise<null>(resolve => setTimeout(() => resolve(null), 350)),
        ])
      : await dbPromise

    if (cached?.valor && typeof cached.valor === 'object') {
      const c = cached.valor as any
      setCityFactsMemCache(cacheKey, c)
      return {
        ...dest,
        curiosity: c.curiosity || dest.curiosity,
        culturalFact: c.culturalFact || dest.culturalFact,
        historicalFact: c.historicalFact || dest.historicalFact,
        environmentalFact: c.environmentalFact || dest.environmentalFact,
      }
    }

    if (opts?.nonBlocking) {
      if (!cityFactsInFlight.has(cacheKey)) {
        cityFactsInFlight.add(cacheKey)
        void fetchAndCacheGeminiCityFacts(sb, apiKey, cacheKey, dest)
          .catch(() => {})
          .finally(() => {
            cityFactsInFlight.delete(cacheKey)
          })
      }
      return dest
    }

    const facts = await fetchAndCacheGeminiCityFacts(sb, apiKey, cacheKey, dest)
    return facts ? { ...dest, ...facts } : dest
  } catch {
    return dest
  }
}

export function warmInfiniteCityFactsInBackground(sb: any, dests: GeoDestination[]): void {
  const targets = dests.filter(d => d.id.startsWith('inf_')).slice(0, 3)
  for (const d of targets) {
    void enrichInfiniteDestinationWithGemini(sb, d, { nonBlocking: true })
  }
}

function isBlockedIpv4(ip: string): boolean {
  const octets = ip.split('.').map(n => Number(n))
  if (octets.length !== 4 || octets.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true
  const [a, b] = octets
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 100 && b >= 64 && b <= 127) return true // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a >= 224) return true // multicast & reserved
  return false
}

function isBlockedIpv6(rawIp: string): boolean {
  const ip = rawIp.toLowerCase()
  if (ip === '::' || ip === '::1') return true
  if (ip.startsWith('::ffff:')) return true // block all IPv4-mapped IPv6 addresses
  if (ip.startsWith('fc') || ip.startsWith('fd')) return true // ULA fc00::/7
  if (/^fe[89ab]/.test(ip)) return true // link-local fe80::/10
  if (ip.startsWith('ff')) return true // multicast
  const expandedZeroLoopback = /^0+:0+:0+:0+:0+:0+:0+:(0+|1)$/.test(ip)
  if (expandedZeroLoopback) return true
  return false
}

/**
 * Validação SSRF para imagens externas de provedores verificados (Panoramax, Wikimedia, Mapillary, Google SV).
 * Somente URLs salvas no servidor (assinadas por AES-256-GCM) chegam ao proxy de mídia.
 */
export function isSafeExternalImageUrl(raw: string): boolean {
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:') return false
    if (u.username || u.password) return false
    if (u.port && u.port !== '443') return false
    const host = u.hostname.toLowerCase()
    const bare = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host
    if (
      !bare ||
      bare === 'localhost' ||
      bare.endsWith('.localhost') ||
      bare.endsWith('.local') ||
      bare.endsWith('.internal') ||
      bare === 'metadata' ||
      bare === 'metadata.google.internal'
    ) {
      return false
    }
    const ipVer = net.isIP(bare)
    if (ipVer === 4) return !isBlockedIpv4(bare)
    if (ipVer === 6) return !isBlockedIpv6(bare)
    return true
  } catch {
    return false
  }
}

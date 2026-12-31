#!/usr/bin/env node
/**
 * Gera e verifica a biblioteca expandida de Lugares Famosos do Impacto GeoGuess.
 * - Preserva 100% dos 108 destinos originais (lê destinationsMeta.ts + destinationsSeed.ts)
 * - Busca fotos REAIS e coordenadas verificadas na API MediaWiki (en + pt + Commons fallback)
 * - Busca opcionalmente segunda foto (Rota Alternativa) e foto histórica real (Passado & Presente)
 * - Valida HTTP 200 + content-type: image/* em paralelo com retry/backoff
 * - Rejeita SVGs, PNGs, mapas, logos, bandeiras, retratos, URLs duplicadas ou quebradas
 * - Escreve:
 *   1) lib/impacto-play/geoguess/expandedLandmarks.ts
 *   2) lib/impacto-play/geoguess/countryIndex.ts
 */

import fs from 'node:fs'
import path from 'node:path'
import { LANDMARKS_PART_1 } from './data/landmarks-part1.mjs'
import { LANDMARKS_PART_2 } from './data/landmarks-part2.mjs'
import { LANDMARKS_PART_3 } from './data/landmarks-part3.mjs'
import { LANDMARKS_PART_4 } from './data/landmarks-part4.mjs'

const ROOT = process.cwd()
const UA = 'ImpactoGeoGuess/1.0 (https://colegioimpacto.edu.br; educational-app)'

const BAD_IMG_RE = /\.(svg|png|gif|tif|tiff|webp|pdf)(\/|$|\?)|logo|flag_of|coat_of_arms|locator|blank|diagram|_map\b|\bmap_of|\/wikipedia\/en\/|portrait|headshot|signature|emblem|seal_of|\bicon\b|stamp|coin|poster|blueprint|chart|plaque|painting_of|book_cover|coat\.jpg|crest|bandeira|brasao|_mapa|mapa_/i

export const COUNTRY_PROFILES = {
  BR: { name: 'Brasil', continent: 'América do Sul', lang: 'Português', curr: 'Real (BRL)', biome: 'Diverso (Mata Atlântica / Cerrado / Amazônia)', climate: 'Tropical / Subtropical', signO: 'PARE • Sentido Obrigatório • Área Preservada', signT: 'Sinalização viária em língua portuguesa com padrão sul-americano.' },
  AR: { name: 'Argentina', continent: 'América do Sul', lang: 'Espanhol', curr: 'Peso Argentino (ARS)', biome: 'Pampa / Estepe Patagônica', climate: 'Temperado / Frio', signO: 'PARE • Avenida • Parada', signT: 'Placa urbana em espanhol do Cone Sul.' },
  CL: { name: 'Chile', continent: 'América do Sul', lang: 'Espanhol', curr: 'Peso Chileno (CLP)', biome: 'Andino / Desértico / Temperado', climate: 'Diverso (Árido a Frio)', signO: 'CEDA EL PASO • Ruta', signT: 'Sinalização rodoviária andina em espanhol.' },
  PE: { name: 'Peru', continent: 'América do Sul', lang: 'Espanhol / Quéchua', curr: 'Sol (PEN)', biome: 'Andes / Deserto Costeiro', climate: 'Árido / Andino', signO: 'PARE • Mirador • Plaza de Armas', signT: 'Sinalização em espanhol próxima a sítios andinos.' },
  CO: { name: 'Colômbia', continent: 'América do Sul', lang: 'Espanhol', curr: 'Peso Colombiano (COP)', biome: 'Andino / Floresta Tropical', climate: 'Tropical de Altitude', signO: 'PARE • Carrera / Calle', signT: 'Sistema urbano de ruas numeradas em espanhol.' },
  EC: { name: 'Equador', continent: 'América do Sul', lang: 'Espanhol', curr: 'Dólar Americano (USD)', biome: 'Andes / Equatorial', climate: 'Equatorial de Altitude', signO: 'PARE • Parque Nacional', signT: 'Sinalização em espanhol próxima à Linha do Equador.' },
  BO: { name: 'Bolívia', continent: 'América do Sul', lang: 'Espanhol / Aimará / Quéchua', curr: 'Boliviano (BOB)', biome: 'Altiplano Andino', climate: 'Frio de Altitude / Semiárido', signO: 'ALTO • Mirador', signT: 'Placa viária de grande altitude em espanhol.' },
  UY: { name: 'Uruguai', continent: 'América do Sul', lang: 'Espanhol', curr: 'Peso Uruguaio (UYU)', biome: 'Pampa / Costeiro', climate: 'Subtropical Úmido', signO: 'PARE • Rambla • Ruta', signT: 'Sinalização costeira em espanhol platino.' },
  PY: { name: 'Paraguai', continent: 'América do Sul', lang: 'Espanhol / Guarani', curr: 'Guarani (PYG)', biome: 'Mata Atlântica / Chaco', climate: 'Subtropical Úmido', signO: 'PARE • Avenida • Tapé', signT: 'Referência viária em região bilíngue da Bacia do Prata.' },
  VE: { name: 'Venezuela', continent: 'América do Sul', lang: 'Espanhol', curr: 'Bolívar (VES)', biome: 'Savana / Tepuis / Floresta', climate: 'Tropical', signO: 'PARE • Salto • Parque', signT: 'Sinalização de parque natural em espanhol caribenho.' },
  GY: { name: 'Guiana', continent: 'América do Sul', lang: 'Inglês', curr: 'Dólar Guianense (GYD)', biome: 'Floresta Tropical', climate: 'Equatorial Úmido', signO: 'STOP • Falls Trail • Keep Left', signT: 'Sinalização em inglês com trânsito pela mão esquerda.' },
  SR: { name: 'Suriname', continent: 'América do Sul', lang: 'Neerlandês', curr: 'Dólar do Suriname (SRD)', biome: 'Floresta Amazônica', climate: 'Equatorial Úmido', signO: 'STOP • Straat • Centrum', signT: 'Placa histórica em língua neerlandesa na zona tropical.' },
  US: { name: 'Estados Unidos', continent: 'América do Norte', lang: 'Inglês', curr: 'Dólar Americano (USD)', biome: 'Temperado / Desértico / Subtropical', climate: 'Continental / Variado', signO: 'STOP • ONE WAY • 35 MPH', signT: 'Placa de trânsito em inglês usando milhas por hora.' },
  CA: { name: 'Canadá', continent: 'América do Norte', lang: 'Inglês / Francês', curr: 'Dólar Canadense (CAD)', biome: 'Floresta Boreal / Rochosas', climate: 'Continental Frio / Temperado', signO: 'STOP / ARRÊT • 50 KM/H', signT: 'Sinalização bilíngue com sistema métrico.' },
  MX: { name: 'México', continent: 'América do Norte', lang: 'Espanhol', curr: 'Peso Mexicano (MXN)', biome: 'Planalto / Tropical / Semiárido', climate: 'Tropical / Subtropical', signO: 'ALTO • Zona Arqueológica', signT: 'Placa viária octogonal em espanhol.' },
  GT: { name: 'Guatemala', continent: 'América Central', lang: 'Espanhol', curr: 'Quetzal (GTQ)', biome: 'Floresta Tropical / Vulcânica', climate: 'Tropical de Altitude', signO: 'ALTO • Parque Nacional', signT: 'Sinalização em espanhol de região vulcânica tropical.' },
  CR: { name: 'Costa Rica', continent: 'América Central', lang: 'Espanhol', curr: 'Colón (CRC)', biome: 'Floresta Nublada / Tropical', climate: 'Tropical Úmido', signO: 'ALTO • Reserva Biológica', signT: 'Sinalização ecológica em espanhol centro-americano.' },
  PA: { name: 'Panamá', continent: 'América Central', lang: 'Espanhol', curr: 'Balboa / USD', biome: 'Floresta Tropical', climate: 'Tropical Úmido', signO: 'ALTO • Vía Marítima', signT: 'Sinalização em espanhol próxima a grandes canais.' },
  BZ: { name: 'Belize', continent: 'América Central', lang: 'Inglês', curr: 'Dólar de Belize (BZD)', biome: 'Recifes de Coral / Selva', climate: 'Tropical', signO: 'STOP • Marine Reserve', signT: 'Sinalização marítima em inglês tropical.' },
  CU: { name: 'Cuba', continent: 'América Central', lang: 'Espanhol', curr: 'Peso Cubano (CUP)', biome: 'Tropical Insular', climate: 'Tropical', signO: 'PARE • Plaza Mayor', signT: 'Placa colonial em espanhol insular.' },
  DO: { name: 'República Dominicana', continent: 'América Central', lang: 'Espanhol', curr: 'Peso Dominicano (DOP)', biome: 'Tropical Insular', climate: 'Tropical', signO: 'PARE • Zona Colonial', signT: 'Sinalização urbana histórica em espanhol.' },
  PR: { name: 'Porto Rico', continent: 'América Central', lang: 'Espanhol / Inglês', curr: 'Dólar Americano (USD)', biome: 'Tropical Insular', climate: 'Tropical', signO: 'PARE • Calle • Old Town', signT: 'Sinalização bilíngue espanhol/inglês.' },
  LC: { name: 'Santa Lúcia', continent: 'América Central', lang: 'Inglês', curr: 'Dólar do Caribe Oriental (XCD)', biome: 'Floresta Tropical Vulcânica', climate: 'Tropical', signO: 'STOP • Viewpoint • Keep Left', signT: 'Placa turística em inglês com mão esquerda.' },
  JM: { name: 'Jamaica', continent: 'América Central', lang: 'Inglês', curr: 'Dólar Jamaicano (JMD)', biome: 'Tropical Insular', climate: 'Tropical', signO: 'STOP • Falls Entry', signT: 'Sinalização em inglês com direção pela esquerda.' },
  CW: { name: 'Curaçao', continent: 'América Central', lang: 'Papiamento / Neerlandês', curr: 'Florim Caribenho', biome: 'Costeiro Semiárido Tropical', climate: 'Tropical Seco', signO: 'STOP • Pontonbrug • Kaya', signT: 'Sinalização misturando influência neerlandesa e crioula.' },
  BS: { name: 'Bahamas', continent: 'América Central', lang: 'Inglês', curr: 'Dólar das Bahamas (BSD)', biome: 'Atóis / Recifes', climate: 'Tropical', signO: 'STOP • Harbour • Keep Left', signT: 'Sinalização insular em inglês.' },
  HN: { name: 'Honduras', continent: 'América Central', lang: 'Espanhol', curr: 'Lempira (HNL)', biome: 'Floresta Tropical', climate: 'Tropical', signO: 'ALTO • Sitio Arqueológico', signT: 'Sinalização em espanhol de parque histórico.' },
  NI: { name: 'Nicarágua', continent: 'América Central', lang: 'Espanhol', curr: 'Córdoba (NIO)', biome: 'Vulcânico / Tropical', climate: 'Tropical', signO: 'ALTO • Plaza Central', signT: 'Placa urbana colonial em espanhol.' },
  BB: { name: 'Barbados', continent: 'América Central', lang: 'Inglês', curr: 'Dólar de Barbados (BBD)', biome: 'Coralino Tropical', climate: 'Tropical', signO: 'GIVE WAY • Wharf • Left', signT: 'Placa em inglês com direção pela esquerda.' },
  SV: { name: 'El Salvador', continent: 'América Central', lang: 'Espanhol', curr: 'Dólar Americano (USD)', biome: 'Vulcânico Tropical', climate: 'Tropical', signO: 'ALTO • Mirador del Volcán', signT: 'Placa de mirante em espanhol.' },
  FR: { name: 'França', continent: 'Europa', lang: 'Francês', curr: 'Euro (EUR)', biome: 'Floresta Temperada', climate: 'Oceânico / Temperado', signO: 'ARRÊT • Sens Interdit • Sortie', signT: 'Placa viária em língua francesa.' },
  IT: { name: 'Itália', continent: 'Europa', lang: 'Italiano', curr: 'Euro (EUR)', biome: 'Mediterrâneo / Alpino', climate: 'Mediterrâneo / Temperado', signO: 'STOP • Senso Unico • Piazza', signT: 'Placa de centro histórico em italiano.' },
  VA: { name: 'Vaticano', continent: 'Europa', lang: 'Italiano / Latim', curr: 'Euro (EUR)', biome: 'Urbano Histórico', climate: 'Mediterrâneo', signO: 'Piazza • Musei • Uscita', signT: 'Placa em italiano/latim em praça monumental.' },
  ES: { name: 'Espanha', continent: 'Europa', lang: 'Espanhol', curr: 'Euro (EUR)', biome: 'Mediterrâneo / Semiárido', climate: 'Mediterrâneo', signO: 'STOP • Ceda el Paso • Plaza', signT: 'Placa de pedestres em espanhol europeu.' },
  PT: { name: 'Portugal', continent: 'Europa', lang: 'Português', curr: 'Euro (EUR)', biome: 'Mediterrâneo Atlântico', climate: 'Mediterrâneo', signO: 'STOP • Passadeira • Miradouro', signT: 'Placa em português europeu.' },
  GB: { name: 'Reino Unido', continent: 'Europa', lang: 'Inglês', curr: 'Libra Esterlina (GBP)', biome: 'Campos Verdes / Temperado', climate: 'Oceânico Úmido', signO: 'GIVE WAY • LOOK RIGHT • MPH', signT: 'Trânsito pela esquerda com velocidade em milhas.' },
  IE: { name: 'Irlanda', continent: 'Europa', lang: 'Inglês / Irlandês', curr: 'Euro (EUR)', biome: 'Pradarias Verdes / Costeiro', climate: 'Oceânico Úmido', signO: 'SLOW / GO MALL • Exit', signT: 'Placa bilíngue em inglês e gaélico.' },
  DE: { name: 'Alemanha', continent: 'Europa', lang: 'Alemão', curr: 'Euro (EUR)', biome: 'Floresta Temperada', climate: 'Temperado Oceânico', signO: 'Einbahnstraße • Ausgang', signT: 'Placa em alemão com a letra característica "ß".' },
  NL: { name: 'Países Baixos', continent: 'Europa', lang: 'Neerlandês', curr: 'Euro (EUR)', biome: 'Planície Costeira / Pôlderes', climate: 'Oceânico Temperado', signO: 'FIETSPAD • Centrum', signT: 'Placa de ciclovia prioritária em neerlandês.' },
  BE: { name: 'Bélgica', continent: 'Europa', lang: 'Francês / Neerlandês', curr: 'Euro (EUR)', biome: 'Floresta Temperada', climate: 'Oceânico Temperado', signO: 'CENTRE / CENTRUM • UIT', signT: 'Sinalização bilíngue da Europa Ocidental.' },
  LU: { name: 'Luxemburgo', continent: 'Europa', lang: 'Luxemburguês / Francês / Alemão', curr: 'Euro (EUR)', biome: 'Floresta Temperada / Vales', climate: 'Oceânico Continental', signO: 'Sortie / Ausfahrt • Gratuit', signT: 'Placa multilíngue de pequeno país europeu.' },
  CH: { name: 'Suíça', continent: 'Europa', lang: 'Alemão / Francês / Italiano', curr: 'Franco Suíço (CHF)', biome: 'Alpino', climate: 'Continental Alpino', signO: 'Ausfahrt / Sortie • 50 km/h', signT: 'Sinalização alpina multilíngue.' },
  AT: { name: 'Áustria', continent: 'Europa', lang: 'Alemão', curr: 'Euro (EUR)', biome: 'Alpino / Temperado', climate: 'Continental Alpino', signO: 'Haltestelle • Ausgang', signT: 'Placa em alemão alpino.' },
  MC: { name: 'Mônaco', continent: 'Europa', lang: 'Francês', curr: 'Euro (EUR)', biome: 'Costeiro Mediterrâneo', climate: 'Mediterrâneo', signO: 'Port • Circuit • Sortie', signT: 'Placa costeira em francês junto ao Mediterrâneo.' },
  AD: { name: 'Andorra', continent: 'Europa', lang: 'Catalão', curr: 'Euro (EUR)', biome: 'Alpino / Pirineus', climate: 'Montanhoso Frio', signO: 'STOP • Centre • Sortida', signT: 'Placa montanhosa em idioma catalão.' },
  IS: { name: 'Islândia', continent: 'Europa', lang: 'Islandês', curr: 'Coroa Islandesa (ISK)', biome: 'Tundra / Vulcânico', climate: 'Subpolar Oceânico', signO: 'STÖÐVA • Bílastæði', signT: 'Placa nórdica com letras ð, þ e æ.' },
  NO: { name: 'Noruega', continent: 'Europa', lang: 'Norueguês', curr: 'Coroa Norueguesa (NOK)', biome: 'Fiordes / Boreal', climate: 'Oceânico Frio / Subártico', signO: 'Vikeplikt • Parkering', signT: 'Placa escandinava com letras ø, æ e å.' },
  SE: { name: 'Suécia', continent: 'Europa', lang: 'Sueco', curr: 'Coroa Sueca (SEK)', biome: 'Taiga / Boreal', climate: 'Temperado Frio / Subártico', signO: 'Gångfartsområde • Ej infart', signT: 'Placa nórdica com vogais å, ä e ö.' },
  DK: { name: 'Dinamarca', continent: 'Europa', lang: 'Dinamarquês', curr: 'Coroa Dinamarquesa (DKK)', biome: 'Planície Costeira', climate: 'Oceânico Temperado', signO: 'Vigepligt • Cykelsti', signT: 'Placa nórdica de ciclovias e canais.' },
  FI: { name: 'Finlândia', continent: 'Europa', lang: 'Finlandês / Sueco', curr: 'Euro (EUR)', biome: 'Taiga / Lagos Glaciais', climate: 'Continental Frio / Subártico', signO: 'Pysäkki • Uloskäynti', signT: 'Placa com duplas vogais típicas do finlandês.' },
  FO: { name: 'Ilhas Faroé', continent: 'Europa', lang: 'Feroês / Dinamarquês', curr: 'Coroa Dinamarquesa (DKK)', biome: 'Subártico Costeiro', climate: 'Oceânico Frio', signO: 'P-Pláss • Vík', signT: 'Placa insular nórdica do Atlântico Norte.' },
  CZ: { name: 'Tchéquia', continent: 'Europa', lang: 'Tcheco', curr: 'Coroa Tcheca (CZK)', biome: 'Floresta Temperada', climate: 'Continental Temperado', signO: 'POZOR • Náměstí • Východ', signT: 'Placa eslava com acentos č, ř e š.' },
  PL: { name: 'Polônia', continent: 'Europa', lang: 'Polonês', curr: 'Złoty (PLN)', biome: 'Floresta Temperada', climate: 'Continental', signO: 'USTĄP • Rynek • Ulica', signT: 'Placa com letras ł, ą e ę.' },
  HU: { name: 'Hungria', continent: 'Europa', lang: 'Húngaro', curr: 'Forint (HUF)', biome: 'Planície Panônica', climate: 'Continental', signO: 'ÁLLJ • Tér • Kijárat', signT: 'Placa com vogais acentuadas longas (á, é, ő).' },
  RO: { name: 'Romênia', continent: 'Europa', lang: 'Romeno', curr: 'Leu Romeno (RON)', biome: 'Montanhas Cárpatos / Temperado', climate: 'Continental', signO: 'STOP • Strada • Ieșire', signT: 'Placa em idioma latino oriental.' },
  SI: { name: 'Eslovênia', continent: 'Europa', lang: 'Esloveno', curr: 'Euro (EUR)', biome: 'Alpino / Floresta Temperada', climate: 'Alpino / Temperado', signO: 'STOP • Jezero • Izhod', signT: 'Placa alpina eslava.' },
  HR: { name: 'Croácia', continent: 'Europa', lang: 'Croata', curr: 'Euro (EUR)', biome: 'Mediterrâneo / Cárstico', climate: 'Mediterrâneo', signO: 'STOP • Ulica • Izlaz', signT: 'Placa costeira mediterrânea em alfabeto latino.' },
  ME: { name: 'Montenegro', continent: 'Europa', lang: 'Montenegrino', curr: 'Euro (EUR)', biome: 'Mediterrâneo Montanhoso', climate: 'Mediterrâneo', signO: 'STOP • Stari Grad', signT: 'Placa em cidade histórica costeira balcânica.' },
  BA: { name: 'Bósnia e Herzegovina', continent: 'Europa', lang: 'Bósnio / Croata / Sérvio', curr: 'Marco Conversível (BAM)', biome: 'Montanhoso Balcânico', climate: 'Continental / Mediterrâneo', signO: 'STOP • Most • Izlaz', signT: 'Placa histórica nos Bálcãs.' },
  RS: { name: 'Sérvia', continent: 'Europa', lang: 'Sérvio', curr: 'Dinar Sérvio (RSD)', biome: 'Planície / Montanha', climate: 'Continental', signO: 'СТОП / STOP • Ulica', signT: 'Sinalização que alterna alfabeto cirílico e latino.' },
  BG: { name: 'Bulgária', continent: 'Europa', lang: 'Búlgaro', curr: 'Lev Búlgaro (BGN)', biome: 'Montanhas Balcânicas', climate: 'Continental', signO: 'СТОП • Изход • Улица', signT: 'Placa em alfabeto cirílico da União Europeia.' },
  SK: { name: 'Eslováquia', continent: 'Europa', lang: 'Eslovaco', curr: 'Euro (EUR)', biome: 'Cárpatos / Temperado', climate: 'Continental', signO: 'STOP • Hrad • Východ', signT: 'Placa eslava da Europa Central.' },
  EE: { name: 'Estônia', continent: 'Europa', lang: 'Estoniano', curr: 'Euro (EUR)', biome: 'Floresta Boreal / Báltico', climate: 'Continental Frio', signO: 'Vanalinn • Väljapääs', signT: 'Placa báltica com vogais dobradas.' },
  LV: { name: 'Letônia', continent: 'Europa', lang: 'Letão', curr: 'Euro (EUR)', biome: 'Floresta Temperada / Báltico', climate: 'Continental Frio', signO: 'Vecrīga • Izeja', signT: 'Placa báltica com traços horizontais (ā, ī).' },
  LT: { name: 'Lituânia', continent: 'Europa', lang: 'Lituano', curr: 'Euro (EUR)', biome: 'Floresta Temperada / Lagos', climate: 'Continental Frio', signO: 'Pilis • Išėjimas', signT: 'Placa báltica em alfabeto latino com acentos.' },
  AL: { name: 'Albânia', continent: 'Europa', lang: 'Albanês', curr: 'Lek (ALL)', biome: 'Mediterrâneo Montanhoso', climate: 'Mediterrâneo', signO: 'NDAL • Rruga • Dalje', signT: 'Placa costeira mediterrânea em idioma albanês.' },
  GR: { name: 'Grécia', continent: 'Europa', lang: 'Grego', curr: 'Euro (EUR)', biome: 'Mediterrâneo / Ilhas', climate: 'Mediterrâneo Quente', signO: 'ΣΤΟΠ • ΟΔΟΣ • ΕΞΟΔΟΣ', signT: 'Sinalização em alfabeto grego clássico.' },
  MT: { name: 'Malta', continent: 'Europa', lang: 'Maltês / Inglês', curr: 'Euro (EUR)', biome: 'Costeiro Calcário', climate: 'Mediterrâneo', signO: 'STOP • Triq • Exit', signT: 'Placa insular bilíngue com trânsito à esquerda.' },
  CY: { name: 'Chipre', continent: 'Europa', lang: 'Grego / Turco', curr: 'Euro (EUR)', biome: 'Mediterrâneo Oriental', climate: 'Mediterrâneo Quente', signO: 'ΣΤΟΠ • EXIT • Left', signT: 'Placa mediterrânea com mão esquerda.' },
  RU: { name: 'Rússia', continent: 'Europa', lang: 'Russo', curr: 'Rublo Russo (RUB)', biome: 'Taiga / Estepe / Tundra', climate: 'Continental Frio', signO: 'СТОП • Площадь • Выход', signT: 'Sinalização em alfabeto cirílico.' },
  UA: { name: 'Ucrânia', continent: 'Europa', lang: 'Ucraniano', curr: 'Hryvnia (UAH)', biome: 'Estepe / Floresta Temperada', climate: 'Continental', signO: 'СТОП • Вулиця • Вихід', signT: 'Placa em alfabeto cirílico com as letras "ї" e "і".' },
  JP: { name: 'Japão', continent: 'Ásia', lang: 'Japonês', curr: 'Iene (JPY)', biome: 'Floresta Temperada / Vulcânica', climate: 'Subtropical / Temperado', signO: '止まれ • 出口 • 入口', signT: 'Placa triangular vermelha em kanji/hiragana.' },
  CN: { name: 'China', continent: 'Ásia', lang: 'Mandarim', curr: 'Yuan (CNY)', biome: 'Diverso (Planícies / Montanhas / Desertos)', climate: 'Continental / Subtropical', signO: '停 • 出口 • 禁止通行', signT: 'Ideogramas chineses simplificados em sinalização viária.' },
  TW: { name: 'Taiwan', continent: 'Ásia', lang: 'Mandarim', curr: 'Dólar de Taiwan (TWD)', biome: 'Floresta Subtropical / Montanha', climate: 'Subtropical Úmido', signO: '停 • 單行道 • 出口', signT: 'Caracteres chineses tradicionais em placas urbanas.' },
  HK: { name: 'Hong Kong', continent: 'Ásia', lang: 'Cantonês / Inglês', curr: 'Dólar de Hong Kong (HKD)', biome: 'Costeiro Subtropical Montanhoso', climate: 'Subtropical Úmido', signO: '出口 / EXIT • 停', signT: 'Sinalização bilíngue com direção pela esquerda.' },
  MO: { name: 'Macau', continent: 'Ásia', lang: 'Cantonês / Português', curr: 'Pataca (MOP)', biome: 'Costeiro Subtropical', climate: 'Subtropical Úmido', signO: 'Saída / 出口 • Largo', signT: 'Placas históricas bilíngues em português e chinês.' },
  KR: { name: 'Coreia do Sul', continent: 'Ásia', lang: 'Coreano', curr: 'Won (KRW)', biome: 'Floresta Temperada Montanhosa', climate: 'Continental Monçônico', signO: '정지 • 출구 • 입구', signT: 'Escrita geométrica Hangul em placas urbanas.' },
  IN: { name: 'Índia', continent: 'Ásia', lang: 'Hindi / Inglês', curr: 'Rúpia Indiana (INR)', biome: 'Diverso (Deserto / Planície / Tropical)', climate: 'Tropical / Monçônico', signO: 'STOP • प्रवेश • बाहर', signT: 'Escrita Devanagari e inglês com mão esquerda.' },
  NP: { name: 'Nepal', continent: 'Ásia', lang: 'Nepalês', curr: 'Rúpia Nepalesa (NPR)', biome: 'Himalaia / Alpino', climate: 'Montanhoso Frio / Subtropical', signO: 'रोक्नुहोस् • बाहिर', signT: 'Sinalização em escrita Devanagari nas montanhas.' },
  BT: { name: 'Butão', continent: 'Ásia', lang: 'Dzongkha', curr: 'Ngultrum (BTN)', biome: 'Floresta do Himalaia', climate: 'Alpino Temperado', signO: 'EXIT • Trail • Monastery', signT: 'Placa de trilha montanhosa no Himalaia.' },
  LK: { name: 'Sri Lanka', continent: 'Ásia', lang: 'Cingalês / Tâmil', curr: 'Rúpia do Sri Lanka (LKR)', biome: 'Floresta Tropical Insular', climate: 'Equatorial / Monçônico', signO: 'STOP • Heritage Site', signT: 'Placa insular com escrita arredondada e mão esquerda.' },
  MV: { name: 'Maldivas', continent: 'Ásia', lang: 'Divehi', curr: 'Rufiyaa (MVR)', biome: 'Atóis de Coral', climate: 'Equatorial Marítimo', signO: 'Jetty • Harbour • Island', signT: 'Sinalização marítima de atol no Oceano Índico.' },
  TH: { name: 'Tailândia', continent: 'Ásia', lang: 'Tailandês', curr: 'Baht (THB)', biome: 'Floresta Tropical', climate: 'Tropical Monçônico', signO: 'หยุด • ทางออก • วัด', signT: 'Alfabeto tailandês arredondado com mão esquerda.' },
  VN: { name: 'Vietnã', continent: 'Ásia', lang: 'Vietnamita', curr: 'Dong (VND)', biome: 'Floresta Tropical / Cárstico', climate: 'Tropical Monçônico', signO: 'DỪNG • Lối ra • Đường', signT: 'Alfabeto latino repleto de marcas tonais.' },
  MY: { name: 'Malásia', continent: 'Ásia', lang: 'Malaio', curr: 'Ringgit (MYR)', biome: 'Floresta Equatorial', climate: 'Equatorial Úmido', signO: 'BERHENTI • Keluar • Jalan', signT: 'Sinalização em malaio com mão esquerda.' },
  ID: { name: 'Indonésia', continent: 'Ásia', lang: 'Indonésio', curr: 'Rupia Indonésia (IDR)', biome: 'Floresta Equatorial / Vulcânica', climate: 'Equatorial', signO: 'BERHENTI • Keluar • Candi', signT: 'Placa em bahasa indonésio com mão esquerda.' },
  PH: { name: 'Filipinas', continent: 'Ásia', lang: 'Filipino / Inglês', curr: 'Peso Filipino (PHP)', biome: 'Arquipélago Tropical', climate: 'Tropical Marítimo', signO: 'STOP • Labasan • Resort', signT: 'Placa insular em inglês e tagalo.' },
  SG: { name: 'Singapura', continent: 'Ásia', lang: 'Inglês / Malaio / Mandarim', curr: 'Dólar de Singapura (SGD)', biome: 'Equatorial Urbano Verde', climate: 'Equatorial Úmido', signO: 'EXIT • No Littering • Gardens', signT: 'Sinalização multilíngue impecável com mão esquerda.' },
  LA: { name: 'Laos', continent: 'Ásia', lang: 'Lao', curr: 'Kip (LAK)', biome: 'Floresta Tropical Montanhosa', climate: 'Tropical Monçônico', signO: 'ຢຸດ • ທາງອອກ', signT: 'Alfabeto lao curvilíneo em placa tropical.' },
  MM: { name: 'Myanmar', continent: 'Ásia', lang: 'Birmanês', curr: 'Kyat (MMK)', biome: 'Planície / Tropical', climate: 'Tropical Monçônico', signO: 'ရပ်ပါ • အထွက်', signT: 'Escrita birmanesa formada por pequenos círculos.' },
  TR: { name: 'Turquia', continent: 'Ásia', lang: 'Turco', curr: 'Lira Turca (TRY)', biome: 'Mediterrâneo / Estepe', climate: 'Mediterrâneo / Continental', signO: 'DUR • Çıkış • Meydan', signT: 'Placa em turco com letras ş, ğ, ç e ı.' },
  AE: { name: 'Emirados Árabes Unidos', continent: 'Ásia', lang: 'Árabe', curr: 'Dirham (AED)', biome: 'Deserto Árabe / Costeiro', climate: 'Desértico Quente', signO: 'قف • مخرج • طريق', signT: 'Escrita árabe acompanhada de inglês em grandes avenidas.' },
  JO: { name: 'Jordânia', continent: 'Ásia', lang: 'Árabe', curr: 'Dinar Jordaniano (JOD)', biome: 'Deserto / Cânions', climate: 'Árido / Semiárido', signO: 'قف • وادي • مخرج', signT: 'Placa em escrita árabe e inglês em região desértica.' },
  IL: { name: 'Israel', continent: 'Ásia', lang: 'Hebraico / Árabe', curr: 'Shekel (ILS)', biome: 'Mediterrâneo / Deserto', climate: 'Mediterrâneo / Árido', signO: 'עצור • خروج • Exit', signT: 'Sinalização trilíngue com alfabeto hebraico, árabe e latino.' },
  SA: { name: 'Arábia Saudita', continent: 'Ásia', lang: 'Árabe', curr: 'Riyal Saudita (SAR)', biome: 'Deserto Árabe', climate: 'Desértico Hiperárido', signO: 'قف • موقع تراثي • Exit', signT: 'Escrita árabe e inglês em oásis desértico.' },
  QA: { name: 'Catar', continent: 'Ásia', lang: 'Árabe', curr: 'Riyal do Catar (QAR)', biome: 'Deserto Costeiro', climate: 'Desértico Quente', signO: 'قف • الكورنيش • Exit', signT: 'Placa moderna bilíngue em árabe e inglês.' },
  OM: { name: 'Omã', continent: 'Ásia', lang: 'Árabe', curr: 'Rial de Omã (OMR)', biome: 'Deserto / Montanhas Costeiras', climate: 'Desértico Quente', signO: 'قف • جامع • Exit', signT: 'Sinalização limpa em árabe e inglês.' },
  IR: { name: 'Irã', continent: 'Ásia', lang: 'Persa', curr: 'Rial Iraniano (IRR)', biome: 'Planalto Semiárido / Montanhas', climate: 'Árido Continental', signO: 'ایست • میدان • خروج', signT: 'Escrita persa-árabe em placas urbanas históricas.' },
  UZ: { name: 'Uzbequistão', continent: 'Ásia', lang: 'Uzbeque', curr: 'Som (UZS)', biome: 'Estepe / Deserto', climate: 'Continental Árido', signO: 'TO‘XTANG • Maydon • Chiqish', signT: 'Placa da Ásia Central em alfabeto latino com apóstrofos.' },
  KZ: { name: 'Cazaquistão', continent: 'Ásia', lang: 'Cazaque / Russo', curr: 'Tenge (KZT)', biome: 'Estepe / Cânions', climate: 'Continental Extremo', signO: 'ТОҚТА • Шығу', signT: 'Placa da Ásia Central em alfabeto cirílico estendido.' },
  GE: { name: 'Geórgia', continent: 'Ásia', lang: 'Georgiano', curr: 'Lari (GEL)', biome: 'Montanhas do Cáucaso', climate: 'Alpino / Subtropical', signO: 'გასასვლელი • EXIT', signT: 'Alfabeto georgiano único com traços arredondados.' },
  AM: { name: 'Armênia', continent: 'Ásia', lang: 'Armênio', curr: 'Dram (AMD)', biome: 'Planalto Montanhoso', climate: 'Continental Seco', signO: 'ԵԼՔ • EXIT', signT: 'Alfabeto armênio exclusivo em placa de montanha.' },
  AZ: { name: 'Azerbaijão', continent: 'Ásia', lang: 'Azerbaijano', curr: 'Manat (AZN)', biome: 'Costeiro / Semiárido', climate: 'Semiárido Temperado', signO: 'DAYAN • Çıxış • Şəhər', signT: 'Placa em alfabeto latino com a letra "ə".' },
  MN: { name: 'Mongólia', continent: 'Ásia', lang: 'Mongol', curr: 'Tugrik (MNT)', biome: 'Estepe / Deserto Frio', climate: 'Continental Seco Extremo', signO: 'ЗОГС • Говь', signT: 'Escrita cirílica mongol em região de estepes.' },
  PK: { name: 'Paquistão', continent: 'Ásia', lang: 'Urdu / Inglês', curr: 'Rúpia Paquistanesa (PKR)', biome: 'Planície / Montanhas', climate: 'Semiárido / Subtropical', signO: 'STOP • راستہ • Exit', signT: 'Sinalização em escrita urdu e inglês.' },
  EG: { name: 'Egito', continent: 'África', lang: 'Árabe', curr: 'Libra Egípcia (EGP)', biome: 'Deserto / Vale do Nilo', climate: 'Desértico Árido', signO: 'قف • شارع • مخرج', signT: 'Escrita árabe com algarismos orientais.' },
  MA: { name: 'Marrocos', continent: 'África', lang: 'Árabe / Amazigue / Francês', curr: 'Dirham Marroquino (MAD)', biome: 'Atlas / Semiárido / Saara', climate: 'Semiárido / Mediterrâneo', signO: 'قف • STOP • Rue / Avenue', signT: 'Placa bilíngue em escrita árabe e francês.' },
  ZA: { name: 'África do Sul', continent: 'África', lang: 'Inglês / Zulu / Africâner', curr: 'Rand (ZAR)', biome: 'Fynbos / Savana', climate: 'Mediterrâneo / Subtropical', signO: 'STOP • Exit • Keep Left', signT: 'Placa em inglês com direção pela esquerda.' },
  KE: { name: 'Quênia', continent: 'África', lang: 'Suaíli / Inglês', curr: 'Xelim Queniano (KES)', biome: 'Savana / Planalto', climate: 'Subtropical de Altitude', signO: 'STOP • Hifadhi • Exit', signT: 'Sinalização em suaíli e inglês com mão esquerda.' },
  TZ: { name: 'Tanzânia', continent: 'África', lang: 'Suaíli / Inglês', curr: 'Xelim Tanzaniano (TZS)', biome: 'Savana / Montanha', climate: 'Tropical de Altitude', signO: 'STOP • Hifadhi ya Taifa', signT: 'Placa de parque em suaíli e inglês.' },
  NA: { name: 'Namíbia', continent: 'África', lang: 'Inglês', curr: 'Dólar Namibiano (NAD)', biome: 'Deserto / Cânions', climate: 'Árido Quente', signO: 'STOP • Canyon View • Left', signT: 'Placa em inglês em paisagem árida.' },
  BW: { name: 'Botsuana', continent: 'África', lang: 'Inglês / Setswana', curr: 'Pula (BWP)', biome: 'Delta / Savana / Kalahari', climate: 'Semiárido Quente', signO: 'STOP • Reserve • Keep Left', signT: 'Placa ecológica em inglês com mão esquerda.' },
  TN: { name: 'Tunísia', continent: 'África', lang: 'Árabe / Francês', curr: 'Dinar Tunisiano (TND)', biome: 'Mediterrâneo / Semiárido', climate: 'Mediterrâneo', signO: 'قف • Sortie • Avenue', signT: 'Placa norte-africana bilíngue árabe/francês.' },
  DZ: { name: 'Argélia', continent: 'África', lang: 'Árabe / Amazigue', curr: 'Dinar Argelino (DZD)', biome: 'Mediterrâneo / Saara', climate: 'Mediterrâneo / Árido', signO: 'قف • Pont • Sortie', signT: 'Placa norte-africana em árabe e francês.' },
  ET: { name: 'Etiópia', continent: 'África', lang: 'Amárico', curr: 'Birr (ETB)', biome: 'Planalto Montanhoso', climate: 'Subtropical de Altitude', signO: 'ቁም • Exit • Heritage', signT: 'Sinalização com escrita etíope Ge’ez.' },
  SC: { name: 'Seychelles', continent: 'África', lang: 'Crioulo / Inglês / Francês', curr: 'Rúpia (SCR)', biome: 'Ilhas Graníticas Tropicais', climate: 'Tropical Marítimo', signO: 'STOP • Anse / Beach', signT: 'Placa insular com influência crioula, francesa e inglesa.' },
  MU: { name: 'Maurício', continent: 'África', lang: 'Inglês / Francês', curr: 'Rúpia Mauriciana (MUR)', biome: 'Ilha Vulcânica / Recifes', climate: 'Tropical Marítimo', signO: 'STOP • Plage • Keep Left', signT: 'Placa insular em inglês/francês com mão esquerda.' },
  SN: { name: 'Senegal', continent: 'África', lang: 'Francês / Wolof', curr: 'Franco CFA (XOF)', biome: 'Costeiro / Sahel', climate: 'Tropical Semiárido', signO: 'STOP • Sens Interdit', signT: 'Placa costeira em francês.' },
  GH: { name: 'Gana', continent: 'África', lang: 'Inglês', curr: 'Cedi (GHS)', biome: 'Floresta Costeira / Savana', climate: 'Tropical Úmido', signO: 'STOP • Castle Road', signT: 'Placa histórica costeira em inglês.' },
  CV: { name: 'Cabo Verde', continent: 'África', lang: 'Português / Crioulo', curr: 'Escudo Cabo-Verdiano', biome: 'Ilhas Vulcânicas', climate: 'Tropical Seco / Oceânico', signO: 'PARE • Miradouro • Estrada', signT: 'Sinalização insular em língua portuguesa.' },
  AO: { name: 'Angola', continent: 'África', lang: 'Português', curr: 'Kwanza (AOA)', biome: 'Savana / Floresta', climate: 'Tropical', signO: 'PARE • Miradouro • Quedas', signT: 'Sinalização natural em língua portuguesa.' },
  MZ: { name: 'Moçambique', continent: 'África', lang: 'Português', curr: 'Metical (MZN)', biome: 'Costeiro / Recifes / Savana', climate: 'Tropical', signO: 'PARE • Fortaleza • Mão Esq.', signT: 'Placa histórica em português com mão esquerda.' },
  NG: { name: 'Nigéria', continent: 'África', lang: 'Inglês', curr: 'Naira (NGN)', biome: 'Savana / Floresta Tropical', climate: 'Tropical', signO: 'STOP • Expressway • Exit', signT: 'Sinalização em inglês da África Ocidental.' },
  RW: { name: 'Ruanda', continent: 'África', lang: 'Quiniaruanda / Inglês / Francês', curr: 'Franco Ruandês (RWF)', biome: 'Colinas Verdes de Altitude', climate: 'Tropical de Altitude', signO: 'STOP • Umuganda • Exit', signT: 'Placa limpa em cidade de colinas.' },
  UG: { name: 'Uganda', continent: 'África', lang: 'Inglês / Suaíli', curr: 'Xelim Ugandês (UGX)', biome: 'Savana / Lagos / Floresta', climate: 'Equatorial de Altitude', signO: 'STOP • Falls Gate • Left', signT: 'Placa de parque em inglês com mão esquerda.' },
  SD: { name: 'Sudão', continent: 'África', lang: 'Árabe / Inglês', curr: 'Libra Sudanesa (SDG)', biome: 'Deserto Núbio / Nilo', climate: 'Desértico Quente', signO: 'قف • Pyramids Site', signT: 'Placa histórica em escrita árabe e inglês.' },
  ML: { name: 'Mali', continent: 'África', lang: 'Francês', curr: 'Franco CFA (XOF)', biome: 'Sahel / Rio Níger', climate: 'Semiárido Quente', signO: 'STOP • Place Centrale', signT: 'Placa em francês em região histórica do Sahel.' },
  AU: { name: 'Austrália', continent: 'Oceania', lang: 'Inglês', curr: 'Dólar Australiano (AUD)', biome: 'Outback / Costeiro / Recifes', climate: 'Subtropical / Oceânico / Árido', signO: 'GIVE WAY • 60 km/h • Left', signT: 'Sinalização em inglês com direção pela esquerda.' },
  NZ: { name: 'Nova Zelândia', continent: 'Oceania', lang: 'Inglês / Maori', curr: 'Dólar Neozelandês (NZD)', biome: 'Alpino / Floresta Temperada', climate: 'Oceânico Temperado', signO: 'GIVE WAY • Ara / Lookouts', signT: 'Placa em inglês com termos maoris e mão esquerda.' },
  PF: { name: 'Polinésia Francesa', continent: 'Oceania', lang: 'Francês / Taitiano', curr: 'Franco CFP', biome: 'Ilhas Vulcânicas / Lagoas', climate: 'Tropical Oceânico', signO: 'STOP • Plage • Ia ora na', signT: 'Sinalização insular misturando francês e taitiano.' },
  PW: { name: 'Palau', continent: 'Oceania', lang: 'Palauano / Inglês', curr: 'Dólar Americano (USD)', biome: 'Ilhas Cársticas / Corais', climate: 'Equatorial Marítimo', signO: 'Marine Sanctuary • Dock', signT: 'Sinalização de santuário marinho em inglês.' },
  WS: { name: 'Samoa', continent: 'Oceania', lang: 'Samoano / Inglês', curr: 'Tala (WST)', biome: 'Vulcânico Tropical Insular', climate: 'Equatorial Marítimo', signO: 'STOP • Fale • Keep Left', signT: 'Placa tropical em inglês e samoano.' },
  GL: { name: 'Groenlândia', continent: 'América do Norte', lang: 'Groenlandês / Dinamarquês', curr: 'Coroa Dinamarquesa (DKK)', biome: 'Calota Polar / Tundra', climate: 'Polar / Ártico', signO: 'Umiarsualivik • Havn', signT: 'Placa ártica em idioma inuíte e dinamarquês.' },
  AQ: { name: 'Antártida', continent: 'Antártida', lang: 'Internacional (Tratado Antártico)', curr: 'Sem moeda própria', biome: 'Deserto Polar de Gelo', climate: 'Polar Extremo', signO: 'Science Station • Ice Only', signT: 'Placa de base científica em ambiente polar.' },
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms))
}

function cleanWikiUrl(raw) {
  if (!raw) return ''
  return String(raw).split('?')[0].trim()
}

function isGoodPhoto(url, width = 800, height = 600) {
  if (!url || !url.startsWith('https://')) return false
  if (BAD_IMG_RE.test(url)) return false
  if (width > 0 && width < 400) return false
  if (width > 0 && height > 0 && height > width * 1.18) return false
  return true
}

function loadExistingSeedInfo() {
  const metaSrc = fs.readFileSync(path.join(ROOT, 'lib/impacto-play/geoguess/destinationsMeta.ts'), 'utf8')
  const seedSrc = fs.readFileSync(path.join(ROOT, 'lib/impacto-play/geoguess/destinationsSeed.ts'), 'utf8')

  const existingIds = new Set()
  const existingUrls = new Set()
  const existingNameKeys = new Set()
  const existingByCountry = {}

  const idRe = /\bid:\s*'([^']+)'/g
  let m
  while ((m = idRe.exec(metaSrc))) existingIds.add(m[1])

  const entryRe = /id:\s*'([^']+)'[\s\S]*?name:\s*'([^']+)'[\s\S]*?country:\s*'([^']+)'[\s\S]*?countryCode:\s*'([^']+)'[\s\S]*?continent:\s*'([^']+)'/g
  while ((m = entryRe.exec(metaSrc))) {
    const [, , name, country, cc, continent] = m
    existingNameKeys.add(`${name.toLowerCase()}|${cc.toUpperCase()}`)
    const upCC = cc.toUpperCase()
    if (!existingByCountry[upCC]) {
      existingByCountry[upCC] = { code: upCC, name: country, continent, curatedCount: 0 }
    }
    existingByCountry[upCC].curatedCount += 1
  }

  const urlRe = /"imageUrl":\s*"([^"]+)"/g
  while ((m = urlRe.exec(seedSrc))) existingUrls.add(cleanWikiUrl(m[1]))
  const secRe = /"imageSecondaryUrl":\s*"([^"]+)"/g
  while ((m = secRe.exec(seedSrc))) existingUrls.add(cleanWikiUrl(m[1]))
  const histRe = /"imageHistoricalUrl":\s*"([^"]+)"/g
  while ((m = histRe.exec(seedSrc))) existingUrls.add(cleanWikiUrl(m[1]))

  return { existingIds, existingUrls, existingNameKeys, existingByCountry }
}

async function fetchJsonWithRetry(url, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(12000),
      })
      if (res.status === 429 || res.status >= 500) {
        await sleep(800 * (i + 1))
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

async function searchCommonsImage(query, avoidUrls, minWidth = 640, extraExcludeRe = null) {
  const api = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=10&gsrsearch=${encodeURIComponent(query + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|size|extmetadata|mime&iiurlwidth=1280&format=json`
  const data = await fetchJsonWithRetry(api)
  const pages = Object.values(data?.query?.pages || {})
  for (const p of pages) {
    const info = p?.imageinfo?.[0]
    if (!info || !String(info.mime || '').startsWith('image/jpeg')) continue
    const title = String(p.title || '')
    const url = cleanWikiUrl(info.thumburl || info.url || '')
    if (!isGoodPhoto(url, info.thumbwidth || info.width, info.thumbheight || info.height)) continue
    if ((info.width || 0) < minWidth) continue
    if (avoidUrls.has(url)) continue
    if (extraExcludeRe && extraExcludeRe.test(title)) continue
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

async function verifyImageUrl(url, retries = 2) {
  for (let i = 0; i < retries; i++) {
    try {
      let res = await fetch(url, {
        method: 'HEAD',
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(7000),
      })
      if (res.status === 405 || res.status === 403) {
        res = await fetch(url, {
          method: 'GET',
          headers: { 'User-Agent': UA, Range: 'bytes=0-1023' },
          signal: AbortSignal.timeout(7000),
        })
      }
      if (res.status === 429) {
        await sleep(800 * (i + 1))
        continue
      }
      const ct = String(res.headers.get('content-type') || '').toLowerCase()
      return res.ok && ct.startsWith('image/')
    } catch {
      await sleep(350)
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
  const { existingIds, existingUrls, existingNameKeys, existingByCountry } = loadExistingSeedInfo()
  console.log(`Existentes no catálogo base: ${existingIds.size} destinos, ${Object.keys(existingByCountry).length} países`)

  const allCandidates = [...LANDMARKS_PART_1, ...LANDMARKS_PART_2, ...LANDMARKS_PART_3, ...LANDMARKS_PART_4]
  const seenLocalIds = new Set(existingIds)
  const seenLocalNames = new Set(existingNameKeys)
  const candidates = []
  for (const c of allCandidates) {
    if (seenLocalIds.has(c.id)) continue
    const nk = `${c.name.toLowerCase()}|${c.cc.toUpperCase()}`
    if (seenLocalNames.has(nk)) continue
    if (!COUNTRY_PROFILES[c.cc]) {
      console.warn(`[skip] País sem perfil: ${c.cc} (${c.id})`)
      continue
    }
    seenLocalIds.add(c.id)
    seenLocalNames.add(nk)
    candidates.push(c)
  }

  console.log(`Candidatos únicos para resolver na Wikipedia: ${candidates.length}`)

  const enTitles = [...new Set(candidates.map(c => c.wiki).filter(Boolean))]
  const ptTitles = [...new Set(candidates.map(c => c.wikiPt).filter(Boolean))]

  console.log(`Consultando Wikipedia EN (${enTitles.length} títulos)...`)
  const enMap = await batchQueryWikipedia(enTitles, 'en')
  console.log(`Encontrados em EN: ${enMap.size} chaves`)

  console.log(`Consultando Wikipedia PT (${ptTitles.length} títulos)...`)
  const ptMap = await batchQueryWikipedia(ptTitles, 'pt')
  console.log(`Encontrados em PT: ${ptMap.size} chaves`)

  const usedUrls = new Set(existingUrls)
  const resolved = []
  const needsCommons = []

  for (const c of candidates) {
    const en = getLookup(enMap, c.wiki)
    const pt = getLookup(ptMap, c.wikiPt)
    const lat = en?.lat ?? pt?.lat ?? null
    const lng = en?.lng ?? pt?.lng ?? null

    let picked = null
    for (const src of [en, pt]) {
      if (!src) continue
      if (isGoodPhoto(src.imageUrl, src.width, src.height) && !usedUrls.has(src.imageUrl)) {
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
    } else if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      needsCommons.push({ cand: c, lat: Number(lat.toFixed(4)), lng: Number(lng.toFixed(4)), sourceUrl: en?.sourceUrl || pt?.sourceUrl || '' })
    } else {
      needsCommons.push({ cand: c, lat: null, lng: null, sourceUrl: en?.sourceUrl || pt?.sourceUrl || '' })
    }
  }

  console.log(`Resolvidos direto via Wikipedia: ${resolved.length}; precisando fallback Commons/coordenadas: ${needsCommons.length}`)

  // Fallback para Wikimedia Commons (imagens + tentar coordenadas se faltarem via EN/PT search)
  await runPool(needsCommons, 6, async item => {
    const c = item.cand
    let lat = item.lat
    let lng = item.lng
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      // Try Wikipedia search for coords
      for (const lang of ['pt', 'en']) {
        const q = lang === 'pt' ? (c.wikiPt || c.name) : `${c.wiki || c.name} ${c.city}`
        const sApi = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=3&prop=coordinates|pageimages|info&inprop=url&pithumbsize=1280&pilimit=10&colimit=10`
        const sj = await fetchJsonWithRetry(sApi)
        const pages = Object.values(sj?.query?.pages || {})
        for (const p of pages) {
          if (p.coordinates?.[0]) {
            lat = Number(p.coordinates[0].lat.toFixed(4))
            lng = Number(p.coordinates[0].lon.toFixed(4))
            if (isGoodPhoto(cleanWikiUrl(p.thumbnail?.source), p.thumbnail?.width, p.thumbnail?.height)) {
              const u = cleanWikiUrl(p.thumbnail.source)
              if (!usedUrls.has(u)) {
                usedUrls.add(u)
                resolved.push({
                  cand: c,
                  lat,
                  lng,
                  imageUrl: u,
                  attribution: lang === 'pt' ? 'Wikipedia PT / Wikimedia Commons' : 'Wikipedia / Wikimedia Commons',
                  license: 'CC / Public Domain',
                  sourceUrl: p.fullurl || item.sourceUrl,
                })
                return
              }
            }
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

    const cm = await searchCommonsImage(`${c.wikiPt || c.name} ${c.city}`, usedUrls, 600)
      || await searchCommonsImage(`${c.wiki || c.name}`, usedUrls, 550)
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

  console.log(`Total pré-verificação HTTP: ${resolved.length}`)

  // Buscar fotos secundárias para os primeiros ~65 fáceis/médios e fotos históricas para os marcados com histQuery
  const histCandidates = resolved.filter(r => r.cand.histQuery)
  console.log(`Buscando ${histCandidates.length} fotos históricas adicionais...`)
  await runPool(histCandidates, 5, async r => {
    const hm = await searchCommonsImage(r.cand.histQuery, usedUrls, 450, /201\d|202\d/)
    if (hm) {
      usedUrls.add(hm.url)
      r.imageHistoricalUrl = hm.url
      r.imageHistoricalYear = r.cand.histYear || 1900
    }
  })

  // Também tentar fotos históricas reais extras para atingir 25+ no catálogo total (base tem 9)
  const extraHistTargets = [
    { id: 'us_times_square', q: 'Times Square 1900s vintage', yr: 1908 },
    { id: 'us_central_park', q: 'Central Park New York 1890', yr: 1890 },
    { id: 'us_hollywood_sign', q: 'Hollywoodland sign 1923', yr: 1923 },
    { id: 'us_niagara_falls', q: 'Niagara Falls 1900', yr: 1900 },
    { id: 'it_pompeia', q: 'Pompeii ruins 1890', yr: 1890 },
    { id: 'it_florenca_duomo', q: 'Florence Cathedral 1890', yr: 1890 },
    { id: 'it_trevi', q: 'Trevi Fountain 1890', yr: 1890 },
    { id: 'it_verona_rome', q: 'Pantheon Rome 1890', yr: 1890 },
    { id: 'fr_versailles', q: 'Palace of Versailles 1900', yr: 1900 },
    { id: 'fr_paris_sacre_coeur', q: 'Sacre Coeur Paris 1900', yr: 1900 },
    { id: 'de_cologne_cathedral', q: 'Cologne Cathedral 1900', yr: 1900 },
    { id: 'gb_buckingham', q: 'Buckingham Palace 1900', yr: 1900 },
    { id: 'gb_st_pauls', q: 'St Pauls Cathedral London 1900', yr: 1900 },
    { id: 'gb_stonehenge', q: 'Stonehenge 1890', yr: 1890 },
    { id: 'jp_sensoji', q: 'Asakusa Senso-ji Tokyo 1900', yr: 1900 },
    { id: 'in_golden_temple', q: 'Golden Temple Amritsar 1900', yr: 1900 },
    { id: 'tr_blue_mosque', q: 'Blue Mosque Constantinople 1890', yr: 1890 },
    { id: 'eg_abu_simbel', q: 'Abu Simbel 1890', yr: 1890 },
    { id: 'eg_karnak', q: 'Karnak temple 1890', yr: 1890 },
    { id: 'br_rj_arcos_lapa', q: 'Arcos da Lapa Rio 1900', yr: 1900 },
    { id: 'br_ba_elevador_lacerda', q: 'Elevador Lacerda Salvador 1930', yr: 1930 },
    { id: 'br_sp_mercado_municipal', q: 'Mercado Municipal Sao Paulo 1933', yr: 1933 },
    { id: 'br_rj_maracana', q: 'Maracana stadium 1950', yr: 1950 },
    { id: 'ca_quebec_frontenac', q: 'Chateau Frontenac 1900', yr: 1900 },
    { id: 'mx_teotihuacan', q: 'Teotihuacan 1900', yr: 1900 },
    { id: 'pt_lisboa_praca_comercio', q: 'Praca do Comercio Lisboa 1900', yr: 1900 },
    { id: 'be_grand_place', q: 'Grand Place Brussels 1900', yr: 1900 },
    { id: 'cz_prague_clock', q: 'Prague astronomical clock 1900', yr: 1900 },
    { id: 'au_harbour_bridge', q: 'Sydney Harbour Bridge construction 1930', yr: 1930 },
  ]
  const byId = new Map(resolved.map(r => [r.cand.id, r]))
  await runPool(extraHistTargets, 6, async t => {
    const r = byId.get(t.id)
    if (!r || r.imageHistoricalUrl) return
    const hm = await searchCommonsImage(t.q, usedUrls, 450, /201\d|202\d/)
    if (hm) {
      usedUrls.add(hm.url)
      r.imageHistoricalUrl = hm.url
      r.imageHistoricalYear = t.yr
    }
  })

  // Buscar fotos secundárias (Rota Alternativa) para os primeiros 90 destinos
  const secTargets = resolved.filter((_, i) => i % 2 === 0).slice(0, 95)
  console.log(`Buscando até ${secTargets.length} fotos secundárias (Rota Alternativa)...`)
  await runPool(secTargets, 6, async r => {
    const sm = await searchCommonsImage(`${r.cand.wiki || r.cand.name} ${r.cand.city}`, usedUrls, 600)
    if (sm && sm.url !== r.imageUrl) {
      usedUrls.add(sm.url)
      r.imageSecondaryUrl = sm.url
    }
  })

  // Verificação HTTP 200 image/* de todas as URLs primárias
  console.log(`Verificando HTTP 200 em ${resolved.length} URLs primárias...`)
  const valid = []
  await runPool(resolved, 10, async r => {
    const ok = await verifyImageUrl(r.imageUrl)
    if (!ok) {
      // Try one quick Commons fallback
      const alt = await searchCommonsImage(`${r.cand.wiki || r.cand.name}`, usedUrls, 500)
      if (alt && (await verifyImageUrl(alt.url))) {
        usedUrls.add(alt.url)
        r.imageUrl = alt.url
        r.attribution = alt.attribution
        r.license = alt.license
        r.sourceUrl = alt.sourceUrl || r.sourceUrl
      } else {
        console.warn(`[drop:http] ${r.cand.id} -> ${r.imageUrl}`)
        return
      }
    }
    if (r.imageSecondaryUrl) {
      const okSec = await verifyImageUrl(r.imageSecondaryUrl)
      if (!okSec) r.imageSecondaryUrl = null
    }
    if (r.imageHistoricalUrl) {
      const okHist = await verifyImageUrl(r.imageHistoricalUrl)
      if (!okHist) {
        r.imageHistoricalUrl = null
        r.imageHistoricalYear = null
      }
    }
    valid.push(r)
  })

  // Ordenar deterministicamente por país e ID
  valid.sort((a, b) => a.cand.id.localeCompare(b.cand.id))

  // Garantir unicidade absoluta de imageUrl no arquivo gerado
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
      imageSecondaryUrl: r.imageSecondaryUrl || null,
      imageHistoricalUrl: r.imageHistoricalUrl || null,
      imageHistoricalYear: r.imageHistoricalUrl ? (r.imageHistoricalYear || null) : null,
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

  // Construir countryIndex combinado (108 base + expandidos)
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

  // Escrever expandedLandmarks.ts
  const outExpanded = `// AUTO-GERADO por scripts/build-geoguess-landmarks.mjs — não editar manualmente.
// Todos os destinos abaixo têm fotos reais verificadas na Wikipedia / Wikimedia Commons.
import type { GeoDestination } from './types'

export const EXPANDED_GEOGUESS_DESTINATIONS: GeoDestination[] = ${JSON.stringify(finalDestinations, null, 2)}
`
  fs.writeFileSync(path.join(ROOT, 'lib/impacto-play/geoguess/expandedLandmarks.ts'), outExpanded, 'utf8')

  // Escrever countryIndex.ts (leve para bundle cliente — sem URLs nem pistas)
  const outCountryIndex = `// AUTO-GERADO por scripts/build-geoguess-landmarks.mjs — não editar manualmente.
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

  // Resumo
  const brTotal = countryMap.get('BR')?.curatedCount || 0
  const histNew = finalDestinations.filter(d => d.imageHistoricalUrl).length
  const secNew = finalDestinations.filter(d => d.imageSecondaryUrl).length
  const brRegions = new Set(
    finalDestinations
      .filter(d => d.countryCode === 'BR' && d.stateRegion)
      .map(d => d.stateRegion.split('•')[1]?.trim())
      .filter(Boolean)
  )
  const byCont = {}
  for (const d of finalDestinations) byCont[d.continent] = (byCont[d.continent] || 0) + 1

  console.log('\n══════════════════════════════════════════')
  console.log(`Novos destinos verificados: ${finalDestinations.length}`)
  console.log(`Total combinado (base + novos): ${existingIds.size + finalDestinations.length}`)
  console.log(`Países distintos totais: ${countryIndex.length}`)
  console.log(`Brasil total (base + novos): ${brTotal} (regiões novas: ${Array.from(brRegions).join(', ')})`)
  console.log(`Fotos históricas novas: ${histNew} (base tem 9 → total ~${9 + histNew})`)
  console.log(`Fotos secundárias novas: ${secNew} (base tem 43 → total ~${43 + secNew})`)
  console.log('Novos por continente:', byCont)
  console.log('══════════════════════════════════════════')
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})

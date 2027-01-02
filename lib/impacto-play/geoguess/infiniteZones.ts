import type { GeoContinent } from './types'

export interface InfiniteZone {
  id: string
  label: string
  continent: GeoContinent
  countryCode: string
  country: string
  region?: string
  /** [minLng, minLat, maxLng, maxLat] */
  bbox: [number, number, number, number]
  /** Empirical Panoramax 360° coverage density */
  coverage360?: 'high' | 'medium' | 'low'
}

export const INFINITE_BRAZIL_ZONES: InfiniteZone[] = [
  // Sudeste
  { id: 'br_sp_cap', label: 'São Paulo', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sudeste', bbox: [-47.20, -24.00, -46.20, -23.30], coverage360: 'high' },
  { id: 'br_sp_campinas', label: 'Campinas', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sudeste', bbox: [-47.14, -22.98, -46.96, -22.80], coverage360: 'low' },
  { id: 'br_sp_santos', label: 'Santos', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sudeste', bbox: [-46.40, -24.00, -46.28, -23.92], coverage360: 'low' },
  { id: 'br_sp_ribeirao', label: 'Ribeirão Preto', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sudeste', bbox: [-47.88, -21.26, -47.74, -21.12], coverage360: 'low' },
  { id: 'br_rj_cap', label: 'Rio de Janeiro', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sudeste', bbox: [-43.38, -23.02, -43.14, -22.84], coverage360: 'low' },
  { id: 'br_rj_niteroi', label: 'Niterói', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sudeste', bbox: [-43.15, -22.96, -43.02, -22.86], coverage360: 'low' },
  { id: 'br_rj_petropolis', label: 'Petrópolis', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sudeste', bbox: [-43.24, -22.56, -43.10, -22.46], coverage360: 'low' },
  { id: 'br_mg_bh', label: 'Belo Horizonte', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sudeste', bbox: [-44.20, -20.15, -43.70, -19.70], coverage360: 'high' },
  { id: 'br_mg_ouro_preto', label: 'Ouro Preto', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sudeste', bbox: [-43.55, -20.42, -43.46, -20.36], coverage360: 'low' },
  { id: 'br_mg_uberlandia', label: 'Uberlândia', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sudeste', bbox: [-48.35, -18.98, -48.20, -18.85], coverage360: 'low' },
  { id: 'br_es_vitoria', label: 'Vitória', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sudeste', bbox: [-40.36, -20.36, -40.26, -20.26], coverage360: 'low' },
  // Sul
  { id: 'br_pr_curitiba', label: 'Curitiba', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sul', bbox: [-49.36, -25.52, -49.18, -25.36], coverage360: 'low' },
  { id: 'br_pr_foz', label: 'Foz do Iguaçu', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sul', bbox: [-54.62, -25.60, -54.48, -25.46], coverage360: 'low' },
  { id: 'br_pr_londrina', label: 'Londrina', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sul', bbox: [-51.23, -23.38, -51.10, -23.26], coverage360: 'low' },
  { id: 'br_sc_floripa', label: 'Florianópolis', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sul', bbox: [-48.62, -27.72, -48.40, -27.45], coverage360: 'low' },
  { id: 'br_sc_blumenau', label: 'Blumenau', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sul', bbox: [-49.14, -26.96, -49.01, -26.86], coverage360: 'low' },
  { id: 'br_rs_poa', label: 'Porto Alegre', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sul', bbox: [-51.26, -30.14, -51.10, -29.98], coverage360: 'low' },
  { id: 'br_rs_gramado', label: 'Gramado', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sul', bbox: [-50.93, -29.42, -50.82, -29.34], coverage360: 'low' },
  // Centro-Oeste
  { id: 'br_df_bsb', label: 'Brasília', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Centro-Oeste', bbox: [-48.20, -16.05, -47.60, -15.55], coverage360: 'high' },
  { id: 'br_rural_cerrado', label: 'Interior de Goiás (Cerrado)', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Centro-Oeste', bbox: [-48.65, -16.35, -48.15, -15.88], coverage360: 'high' },
  { id: 'br_go_goiania', label: 'Goiânia', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Centro-Oeste', bbox: [-49.36, -16.76, -49.18, -16.60], coverage360: 'low' },
  { id: 'br_mt_cuiaba', label: 'Cuiabá', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Centro-Oeste', bbox: [-56.16, -15.66, -56.02, -15.54], coverage360: 'low' },
  { id: 'br_ms_cg', label: 'Campo Grande', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Centro-Oeste', bbox: [-54.68, -20.54, -54.54, -20.40], coverage360: 'low' },
  // Nordeste
  { id: 'br_ba_salvador', label: 'Salvador', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Nordeste', bbox: [-38.55, -13.02, -38.36, -12.88], coverage360: 'low' },
  { id: 'br_pe_recife', label: 'Recife', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Nordeste', bbox: [-34.96, -8.16, -34.86, -8.00], coverage360: 'low' },
  { id: 'br_ce_fortaleza', label: 'Fortaleza', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Nordeste', bbox: [-38.75, -3.95, -38.35, -3.65], coverage360: 'high' },
  { id: 'br_rn_natal', label: 'Natal', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Nordeste', bbox: [-35.28, -5.88, -35.16, -5.74], coverage360: 'low' },
  { id: 'br_pb_jp', label: 'João Pessoa', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Nordeste', bbox: [-34.92, -7.20, -34.80, -7.08], coverage360: 'low' },
  { id: 'br_al_maceio', label: 'Maceió', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Nordeste', bbox: [-35.78, -9.70, -35.68, -9.58], coverage360: 'low' },
  { id: 'br_se_aracaju', label: 'Aracaju', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Nordeste', bbox: [-37.10, -10.99, -37.02, -10.88], coverage360: 'low' },
  { id: 'br_ma_saoluis', label: 'São Luís', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Nordeste', bbox: [-44.34, -2.58, -44.20, -2.47], coverage360: 'low' },
  { id: 'br_pi_teresina', label: 'Teresina', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Nordeste', bbox: [-42.86, -5.14, -42.74, -5.02], coverage360: 'low' },
  // Norte
  { id: 'br_am_manaus', label: 'Manaus', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Norte', bbox: [-60.10, -3.18, -59.92, -3.02], coverage360: 'low' },
  { id: 'br_pa_belem', label: 'Belém', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Norte', bbox: [-48.52, -1.50, -48.40, -1.36], coverage360: 'low' },
  { id: 'br_to_palmas', label: 'Palmas', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Norte', bbox: [-48.38, -10.28, -48.28, -10.14], coverage360: 'low' },
  { id: 'br_ro_pv', label: 'Porto Velho', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Norte', bbox: [-63.94, -8.82, -63.84, -8.70], coverage360: 'low' },
]

export const INFINITE_WORLD_ZONES: InfiniteZone[] = [
  // América do Sul (zonas verificadas high + low para escopo de país específico)
  { id: 'br_sp_cap', label: 'São Paulo', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sudeste', bbox: [-47.20, -24.00, -46.20, -23.30], coverage360: 'high' },
  { id: 'br_mg_bh', label: 'Belo Horizonte', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Sudeste', bbox: [-44.20, -20.15, -43.70, -19.70], coverage360: 'high' },
  { id: 'br_df_bsb', label: 'Brasília', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Centro-Oeste', bbox: [-48.20, -16.05, -47.60, -15.55], coverage360: 'high' },
  { id: 'br_rural_cerrado', label: 'Interior de Goiás (Cerrado)', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Centro-Oeste', bbox: [-48.65, -16.35, -48.15, -15.88], coverage360: 'high' },
  { id: 'br_ce_fortaleza', label: 'Fortaleza', continent: 'América do Sul', countryCode: 'BR', country: 'Brasil', region: 'Nordeste', bbox: [-38.75, -3.95, -38.35, -3.65], coverage360: 'high' },
  { id: 'ar_buenos_aires', label: 'Buenos Aires', continent: 'América do Sul', countryCode: 'AR', country: 'Argentina', bbox: [-58.52, -34.70, -58.34, -34.53], coverage360: 'high' },
  { id: 'ar_rural_pampas', label: 'Pampas Argentinos (Interior)', continent: 'América do Sul', countryCode: 'AR', country: 'Argentina', bbox: [-61.45, -35.45, -60.35, -34.65], coverage360: 'high' },
  { id: 'ar_cordoba', label: 'Córdoba', continent: 'América do Sul', countryCode: 'AR', country: 'Argentina', bbox: [-64.26, -31.48, -64.12, -31.36], coverage360: 'high' },
  { id: 'ar_mendoza', label: 'Mendoza', continent: 'América do Sul', countryCode: 'AR', country: 'Argentina', bbox: [-69.00, -33.10, -68.60, -32.75], coverage360: 'high' },
  { id: 'ar_rosario', label: 'Rosário', continent: 'América do Sul', countryCode: 'AR', country: 'Argentina', bbox: [-60.85, -33.10, -60.50, -32.80], coverage360: 'high' },
  { id: 'gf_cayenne', label: 'Caiena', continent: 'América do Sul', countryCode: 'GF', country: 'Guiana Francesa', bbox: [-52.60, 4.75, -52.20, 5.00], coverage360: 'low' },
  { id: 'cl_santiago', label: 'Santiago', continent: 'América do Sul', countryCode: 'CL', country: 'Chile', bbox: [-70.72, -33.52, -70.56, -33.36], coverage360: 'low' },
  { id: 'cl_valparaiso', label: 'Valparaíso', continent: 'América do Sul', countryCode: 'CL', country: 'Chile', bbox: [-71.66, -33.08, -71.56, -33.00], coverage360: 'low' },
  { id: 'uy_montevideo', label: 'Montevidéu', continent: 'América do Sul', countryCode: 'UY', country: 'Uruguai', bbox: [-56.24, -34.93, -56.10, -34.84], coverage360: 'low' },
  { id: 'co_bogota', label: 'Bogotá', continent: 'América do Sul', countryCode: 'CO', country: 'Colômbia', bbox: [-74.16, 4.58, -74.02, 4.74], coverage360: 'low' },
  { id: 'co_medellin', label: 'Medellín', continent: 'América do Sul', countryCode: 'CO', country: 'Colômbia', bbox: [-75.64, 6.18, -75.52, 6.30], coverage360: 'low' },
  { id: 'pe_lima', label: 'Lima', continent: 'América do Sul', countryCode: 'PE', country: 'Peru', bbox: [-77.12, -12.16, -76.96, -12.00], coverage360: 'low' },
  { id: 'ec_quito', label: 'Quito', continent: 'América do Sul', countryCode: 'EC', country: 'Equador', bbox: [-78.56, -0.28, -78.44, -0.12], coverage360: 'low' },

  // América do Norte
  { id: 'us_nyc', label: 'Nova York', continent: 'América do Norte', countryCode: 'US', country: 'Estados Unidos', bbox: [-74.04, 40.68, -73.90, 40.82], coverage360: 'high' },
  { id: 'us_sf', label: 'São Francisco', continent: 'América do Norte', countryCode: 'US', country: 'Estados Unidos', bbox: [-122.50, 37.72, -122.38, 37.82], coverage360: 'high' },
  { id: 'us_chicago', label: 'Chicago', continent: 'América do Norte', countryCode: 'US', country: 'Estados Unidos', bbox: [-88.10, 41.60, -87.40, 42.20], coverage360: 'high' },
  { id: 'us_boston', label: 'Boston', continent: 'América do Norte', countryCode: 'US', country: 'Estados Unidos', bbox: [-71.30, 42.20, -70.95, 42.48], coverage360: 'high' },
  { id: 'us_portland', label: 'Portland', continent: 'América do Norte', countryCode: 'US', country: 'Estados Unidos', bbox: [-122.90, 45.38, -122.45, 45.65], coverage360: 'high' },
  { id: 'us_austin', label: 'Austin', continent: 'América do Norte', countryCode: 'US', country: 'Estados Unidos', bbox: [-97.80, 30.22, -97.68, 30.34], coverage360: 'high' },
  { id: 'us_seattle', label: 'Seattle', continent: 'América do Norte', countryCode: 'US', country: 'Estados Unidos', bbox: [-122.38, 47.56, -122.28, 47.66], coverage360: 'high' },
  { id: 'ca_toronto', label: 'Toronto', continent: 'América do Norte', countryCode: 'CA', country: 'Canadá', bbox: [-79.48, 43.62, -79.32, 43.74], coverage360: 'high' },
  { id: 'ca_montreal', label: 'Montreal', continent: 'América do Norte', countryCode: 'CA', country: 'Canadá', bbox: [-73.66, 45.46, -73.52, 45.58], coverage360: 'medium' },
  { id: 'us_miami', label: 'Miami', continent: 'América do Norte', countryCode: 'US', country: 'Estados Unidos', bbox: [-80.28, 25.72, -80.12, 25.86], coverage360: 'low' },
  { id: 'us_la', label: 'Los Angeles', continent: 'América do Norte', countryCode: 'US', country: 'Estados Unidos', bbox: [-118.42, 33.98, -118.18, 34.12], coverage360: 'low' },
  { id: 'ca_vancouver', label: 'Vancouver', continent: 'América do Norte', countryCode: 'CA', country: 'Canadá', bbox: [-123.18, 49.24, -123.06, 49.32], coverage360: 'low' },
  { id: 'mx_central', label: 'México Central', continent: 'América do Norte', countryCode: 'MX', country: 'México', bbox: [-103.50, 19.10, -98.80, 22.20], coverage360: 'high' },
  { id: 'mx_cdmx', label: 'Cidade do México', continent: 'América do Norte', countryCode: 'MX', country: 'México', bbox: [-99.22, 19.35, -99.08, 19.48], coverage360: 'low' },

  // América Central & Caribe
  { id: 'gp_guadeloupe', label: 'Guadalupe', continent: 'América Central', countryCode: 'GP', country: 'Guadalupe', bbox: [-61.85, 15.80, -61.00, 16.55], coverage360: 'high' },
  { id: 'mq_martinique', label: 'Martinica', continent: 'América Central', countryCode: 'MQ', country: 'Martinica', bbox: [-61.25, 14.35, -60.75, 14.90], coverage360: 'high' },
  { id: 'cr_sanjose', label: 'San José', continent: 'América Central', countryCode: 'CR', country: 'Costa Rica', bbox: [-84.14, 9.90, -84.02, 9.98], coverage360: 'low' },
  { id: 'pa_panama', label: 'Cidade do Panamá', continent: 'América Central', countryCode: 'PA', country: 'Panamá', bbox: [-79.58, 8.94, -79.46, 9.04], coverage360: 'low' },

  // Europa
  { id: 'fr_paris', label: 'Paris', continent: 'Europa', countryCode: 'FR', country: 'França', bbox: [2.25, 48.81, 2.42, 48.90], coverage360: 'high' },
  { id: 'fr_lyon', label: 'Lyon', continent: 'Europa', countryCode: 'FR', country: 'França', bbox: [4.76, 45.71, 4.92, 45.82], coverage360: 'high' },
  { id: 'fr_marseille', label: 'Marselha', continent: 'Europa', countryCode: 'FR', country: 'França', bbox: [5.32, 43.25, 5.44, 43.34], coverage360: 'high' },
  { id: 'fr_bordeaux', label: 'Bordeaux', continent: 'Europa', countryCode: 'FR', country: 'França', bbox: [-0.64, 44.80, -0.52, 44.89], coverage360: 'high' },
  { id: 'fr_rural_massif', label: 'Massif Central (Rural)', continent: 'Europa', countryCode: 'FR', country: 'França', bbox: [2.45, 44.95, 3.15, 45.45], coverage360: 'high' },
  { id: 'pt_lisbon', label: 'Lisboa', continent: 'Europa', countryCode: 'PT', country: 'Portugal', bbox: [-9.22, 38.69, -9.08, 38.78], coverage360: 'high' },
  { id: 'pt_porto', label: 'Porto', continent: 'Europa', countryCode: 'PT', country: 'Portugal', bbox: [-8.68, 41.12, -8.56, 41.20], coverage360: 'high' },
  { id: 'es_madrid', label: 'Madri', continent: 'Europa', countryCode: 'ES', country: 'Espanha', bbox: [-3.76, 40.38, -3.62, 40.48], coverage360: 'high' },
  { id: 'es_seville', label: 'Sevilha', continent: 'Europa', countryCode: 'ES', country: 'Espanha', bbox: [-6.04, 37.35, -5.92, 37.42], coverage360: 'high' },
  { id: 'de_berlin', label: 'Berlim', continent: 'Europa', countryCode: 'DE', country: 'Alemanha', bbox: [13.28, 52.46, 13.50, 52.57], coverage360: 'high' },
  { id: 'de_munich', label: 'Munique', continent: 'Europa', countryCode: 'DE', country: 'Alemanha', bbox: [11.48, 48.09, 11.66, 48.19], coverage360: 'high' },
  { id: 'gb_london', label: 'Londres', continent: 'Europa', countryCode: 'GB', country: 'Reino Unido', bbox: [-0.22, 51.46, -0.02, 51.56], coverage360: 'high' },
  { id: 'nl_amsterdam', label: 'Amsterdã', continent: 'Europa', countryCode: 'NL', country: 'Países Baixos', bbox: [4.82, 52.34, 4.96, 52.41], coverage360: 'high' },
  { id: 'be_brussels', label: 'Bruxelas', continent: 'Europa', countryCode: 'BE', country: 'Bélgica', bbox: [4.28, 50.81, 4.44, 50.89], coverage360: 'high' },
  { id: 'ch_geneva', label: 'Genebra', continent: 'Europa', countryCode: 'CH', country: 'Suíça', bbox: [6.00, 46.10, 6.30, 46.32], coverage360: 'high' },
  { id: 'at_vienna', label: 'Viena', continent: 'Europa', countryCode: 'AT', country: 'Áustria', bbox: [16.30, 48.16, 16.46, 48.25], coverage360: 'high' },
  { id: 'cz_prague', label: 'Praga', continent: 'Europa', countryCode: 'CZ', country: 'Tchéquia', bbox: [14.20, 49.95, 14.70, 50.20], coverage360: 'high' },
  { id: 'dk_copenhagen', label: 'Copenhague', continent: 'Europa', countryCode: 'DK', country: 'Dinamarca', bbox: [12.35, 55.58, 12.70, 55.80], coverage360: 'high' },
  { id: 'fi_helsinki', label: 'Helsinque', continent: 'Europa', countryCode: 'FI', country: 'Finlândia', bbox: [24.65, 60.10, 25.20, 60.35], coverage360: 'high' },
  { id: 'hr_zagreb', label: 'Zagreb', continent: 'Europa', countryCode: 'HR', country: 'Croácia', bbox: [15.75, 45.70, 16.20, 45.92], coverage360: 'high' },
  { id: 'se_stockholm', label: 'Estocolmo', continent: 'Europa', countryCode: 'SE', country: 'Suécia', bbox: [17.98, 59.30, 18.14, 59.38], coverage360: 'high' },
  { id: 'no_oslo', label: 'Oslo', continent: 'Europa', countryCode: 'NO', country: 'Noruega', bbox: [10.68, 59.88, 10.82, 59.95], coverage360: 'high' },
  { id: 'ie_dublin', label: 'Dublin', continent: 'Europa', countryCode: 'IE', country: 'Irlanda', bbox: [-6.34, 53.31, -6.18, 53.39], coverage360: 'high' },
  { id: 'is_iceland', label: 'Islândia', continent: 'Europa', countryCode: 'IS', country: 'Islândia', bbox: [-22.50, 63.40, -14.00, 66.20], coverage360: 'high' },
  { id: 'pl_lodz_central', label: 'Polônia Central', continent: 'Europa', countryCode: 'PL', country: 'Polônia', bbox: [18.80, 51.20, 21.30, 52.45], coverage360: 'high' },
  { id: 'pl_rural_central', label: 'Interior da Polônia', continent: 'Europa', countryCode: 'PL', country: 'Polônia', bbox: [19.15, 51.55, 19.85, 52.00], coverage360: 'high' },
  { id: 'gr_peloponnese', label: 'Grécia (Peloponeso)', continent: 'Europa', countryCode: 'GR', country: 'Grécia', bbox: [21.50, 36.60, 24.00, 38.20], coverage360: 'high' },
  { id: 'ro_transylvania', label: 'Transilvânia', continent: 'Europa', countryCode: 'RO', country: 'Romênia', bbox: [23.00, 45.60, 26.30, 47.10], coverage360: 'high' },
  { id: 'bg_blacksea', label: 'Bulgária', continent: 'Europa', countryCode: 'BG', country: 'Bulgária', bbox: [26.50, 41.10, 28.50, 43.30], coverage360: 'high' },
  { id: 'it_rome', label: 'Roma', continent: 'Europa', countryCode: 'IT', country: 'Itália', bbox: [12.30, 41.75, 12.70, 42.05], coverage360: 'medium' },
  { id: 'it_milan', label: 'Milão', continent: 'Europa', countryCode: 'IT', country: 'Itália', bbox: [9.00, 45.35, 9.40, 45.60], coverage360: 'medium' },
  { id: 'it_florence', label: 'Florença', continent: 'Europa', countryCode: 'IT', country: 'Itália', bbox: [11.20, 43.74, 11.30, 43.80], coverage360: 'medium' },
  { id: 'hu_budapest', label: 'Budapeste', continent: 'Europa', countryCode: 'HU', country: 'Hungria', bbox: [18.85, 47.35, 19.35, 47.65], coverage360: 'medium' },
  { id: 'ee_tallinn', label: 'Tallinn', continent: 'Europa', countryCode: 'EE', country: 'Estônia', bbox: [24.55, 59.35, 24.95, 59.52], coverage360: 'medium' },
  { id: 'ch_zurich', label: 'Zurique', continent: 'Europa', countryCode: 'CH', country: 'Suíça', bbox: [8.48, 47.34, 8.60, 47.42], coverage360: 'low' },
  { id: 'es_barcelona', label: 'Barcelona', continent: 'Europa', countryCode: 'ES', country: 'Espanha', bbox: [2.10, 41.35, 2.24, 41.45], coverage360: 'low' },
  { id: 'gb_edinburgh', label: 'Edimburgo', continent: 'Europa', countryCode: 'GB', country: 'Reino Unido', bbox: [-3.28, 55.92, -3.12, 55.98], coverage360: 'low' },
  { id: 'pl_warsaw', label: 'Varsóvia', continent: 'Europa', countryCode: 'PL', country: 'Polônia', bbox: [20.92, 52.18, 21.10, 52.28], coverage360: 'low' },
  { id: 'gr_athens', label: 'Atenas', continent: 'Europa', countryCode: 'GR', country: 'Grécia', bbox: [23.66, 37.94, 23.80, 38.04], coverage360: 'low' },

  // Ásia
  { id: 'jp_tokyo', label: 'Tóquio', continent: 'Ásia', countryCode: 'JP', country: 'Japão', bbox: [139.40, 35.40, 140.00, 35.90], coverage360: 'high' },
  { id: 'jp_kyoto', label: 'Quioto', continent: 'Ásia', countryCode: 'JP', country: 'Japão', bbox: [135.10, 34.50, 135.95, 35.15], coverage360: 'high' },
  { id: 'jp_nagoya', label: 'Nagoia', continent: 'Ásia', countryCode: 'JP', country: 'Japão', bbox: [136.70, 34.95, 137.20, 35.35], coverage360: 'high' },
  { id: 'tw_taipei', label: 'Taipé', continent: 'Ásia', countryCode: 'TW', country: 'Taiwan', bbox: [121.30, 24.90, 121.85, 25.25], coverage360: 'high' },
  { id: 'tw_taichung', label: 'Taichung', continent: 'Ásia', countryCode: 'TW', country: 'Taiwan', bbox: [120.45, 24.00, 120.85, 24.35], coverage360: 'high' },
  { id: 'tw_tainan', label: 'Tainan', continent: 'Ásia', countryCode: 'TW', country: 'Taiwan', bbox: [120.05, 22.90, 120.40, 23.20], coverage360: 'high' },
  { id: 'tw_kaohsiung', label: 'Kaohsiung', continent: 'Ásia', countryCode: 'TW', country: 'Taiwan', bbox: [120.15, 22.50, 120.55, 22.85], coverage360: 'high' },
  { id: 'tr_istanbul', label: 'Istambul', continent: 'Ásia', countryCode: 'TR', country: 'Turquia', bbox: [28.60, 40.80, 29.40, 41.30], coverage360: 'high' },
  { id: 'tr_izmir', label: 'Esmirna', continent: 'Ásia', countryCode: 'TR', country: 'Turquia', bbox: [26.90, 38.20, 27.40, 38.65], coverage360: 'high' },
  { id: 'th_chiangmai', label: 'Chiang Mai', continent: 'Ásia', countryCode: 'TH', country: 'Tailândia', bbox: [98.80, 18.60, 99.20, 19.00], coverage360: 'medium' },
  { id: 'ph_manila', label: 'Manila', continent: 'Ásia', countryCode: 'PH', country: 'Filipinas', bbox: [120.85, 14.35, 121.25, 14.80], coverage360: 'medium' },
  { id: 'ge_tbilisi', label: 'Tbilisi', continent: 'Ásia', countryCode: 'GE', country: 'Geórgia', bbox: [44.60, 41.55, 45.05, 41.85], coverage360: 'medium' },
  { id: 'hk_hongkong', label: 'Hong Kong', continent: 'Ásia', countryCode: 'HK', country: 'Hong Kong', bbox: [113.83, 22.15, 114.44, 22.56], coverage360: 'medium' },
  { id: 'jp_osaka', label: 'Osaka', continent: 'Ásia', countryCode: 'JP', country: 'Japão', bbox: [135.44, 34.62, 135.56, 34.74], coverage360: 'low' },
  { id: 'kr_seoul', label: 'Seul', continent: 'Ásia', countryCode: 'KR', country: 'Coreia do Sul', bbox: [126.90, 37.49, 127.08, 37.60], coverage360: 'low' },
  { id: 'th_bangkok', label: 'Bangkok', continent: 'Ásia', countryCode: 'TH', country: 'Tailândia', bbox: [100.46, 13.70, 100.62, 13.82], coverage360: 'low' },
  { id: 'sg_singapore', label: 'Singapura', continent: 'Ásia', countryCode: 'SG', country: 'Singapura', bbox: [103.78, 1.26, 103.92, 1.38], coverage360: 'low' },
  { id: 'in_delhi', label: 'Nova Délhi', continent: 'Ásia', countryCode: 'IN', country: 'Índia', bbox: [77.14, 28.54, 77.30, 28.68], coverage360: 'low' },
  { id: 'ae_dubai', label: 'Dubai', continent: 'Ásia', countryCode: 'AE', country: 'Emirados Árabes Unidos', bbox: [55.14, 25.08, 55.34, 25.28], coverage360: 'low' },
  { id: 'id_jakarta', label: 'Jacarta', continent: 'Ásia', countryCode: 'ID', country: 'Indonésia', bbox: [106.76, -6.28, 106.90, -6.14], coverage360: 'low' },

  // África
  { id: 'tn_sahel', label: 'Tunísia (Sahel)', continent: 'África', countryCode: 'TN', country: 'Tunísia', bbox: [9.80, 34.20, 11.10, 36.90], coverage360: 'high' },
  { id: 'za_western_cape', label: 'Cabo Ocidental', continent: 'África', countryCode: 'ZA', country: 'África do Sul', bbox: [18.20, -34.40, 21.50, -32.80], coverage360: 'medium' },
  { id: 're_reunion', label: 'Saint-Denis (Reunião)', continent: 'África', countryCode: 'RE', country: 'Reunião', bbox: [55.20, -21.40, 55.85, -20.85], coverage360: 'high' },
  { id: 'mu_portlouis', label: 'Port Louis (Maurício)', continent: 'África', countryCode: 'MU', country: 'Maurício', bbox: [57.30, -20.55, 57.82, -19.95], coverage360: 'high' },
  { id: 'yt_mayotte', label: 'Mamoudzou (Mayotte)', continent: 'África', countryCode: 'YT', country: 'Mayotte', bbox: [45.00, -13.02, 45.32, -12.62], coverage360: 'medium' },
  { id: 'ma_north', label: 'Marrocos Norte', continent: 'África', countryCode: 'MA', country: 'Marrocos', bbox: [-9.80, 30.30, -4.80, 35.90], coverage360: 'medium' },
  { id: 'za_capetown', label: 'Cidade do Cabo', continent: 'África', countryCode: 'ZA', country: 'África do Sul', bbox: [18.36, -34.00, 18.50, -33.86], coverage360: 'low' },
  { id: 'ma_marrakech', label: 'Marrakech', continent: 'África', countryCode: 'MA', country: 'Marrocos', bbox: [-8.06, 31.58, -7.94, 31.68], coverage360: 'low' },
  { id: 'eg_cairo', label: 'Cairo', continent: 'África', countryCode: 'EG', country: 'Egito', bbox: [31.18, 29.96, 31.34, 30.10], coverage360: 'low' },
  { id: 'ke_nairobi', label: 'Nairóbi', continent: 'África', countryCode: 'KE', country: 'Quênia', bbox: [36.74, -1.34, 36.90, -1.22], coverage360: 'low' },
  { id: 'sn_dakar', label: 'Dacar', continent: 'África', countryCode: 'SN', country: 'Senegal', bbox: [-17.50, 14.66, -17.40, 14.78], coverage360: 'low' },

  // Oceania
  { id: 'au_sydney', label: 'Sydney', continent: 'Oceania', countryCode: 'AU', country: 'Austrália', bbox: [150.60, -34.20, 151.40, -33.50], coverage360: 'high' },
  { id: 'au_melbourne', label: 'Melbourne', continent: 'Oceania', countryCode: 'AU', country: 'Austrália', bbox: [144.50, -38.30, 145.60, -37.50], coverage360: 'high' },
  { id: 'nz_auckland', label: 'Auckland', continent: 'Oceania', countryCode: 'NZ', country: 'Nova Zelândia', bbox: [174.40, -37.20, 175.10, -36.60], coverage360: 'high' },
  { id: 'nz_wellington', label: 'Wellington', continent: 'Oceania', countryCode: 'NZ', country: 'Nova Zelândia', bbox: [174.60, -41.40, 175.20, -40.90], coverage360: 'high' },
  { id: 'nz_christchurch', label: 'Christchurch', continent: 'Oceania', countryCode: 'NZ', country: 'Nova Zelândia', bbox: [172.30, -43.80, 172.90, -43.30], coverage360: 'high' },
  { id: 'nz_rural_south_island', label: 'Ilha Sul Rural (Canterbury)', continent: 'Oceania', countryCode: 'NZ', country: 'Nova Zelândia', bbox: [170.00, -44.50, 171.05, -43.75], coverage360: 'high' },
  { id: 'nc_noumea', label: 'Nouméa', continent: 'Oceania', countryCode: 'NC', country: 'Nova Caledônia', bbox: [166.10, -22.40, 166.80, -21.90], coverage360: 'high' },
  { id: 'pf_tahiti', label: 'Taiti', continent: 'Oceania', countryCode: 'PF', country: 'Polinésia Francesa', bbox: [-149.70, -17.90, -149.10, -17.40], coverage360: 'high' },
]


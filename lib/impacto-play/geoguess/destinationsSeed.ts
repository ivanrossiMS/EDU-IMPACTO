import { GEOGUESS_DESTINATIONS_META } from './destinationsMeta'
import { EXPANDED_GEOGUESS_DESTINATIONS } from './expandedLandmarks'
import {
  CHALLENGE_GEOGUESS_DESTINATIONS,
  EXISTING_DESTINATION_CHALLENGE_TAGS,
} from './challengeLandmarks'
import type { GeoDestination } from './types'

interface VerifiedMediaEntry {
  lat: number | null
  lng: number | null
  imageUrl: string
  imageSecondaryUrl: string | null
  imageHistoricalUrl: string | null
  imageAttribution: string
  imageLicense: string
  imageSourceUrl: string
}

const VERIFIED_WIKIMEDIA_MEDIA: Record<string, VerifiedMediaEntry> = {
  "br_cristo_redentor": {
    "lat": -22.9519,
    "lng": -43.2106,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4f/Christ_the_Redeemer_-_Cristo_Redentor.jpg/1280px-Christ_the_Redeemer_-_Cristo_Redentor.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Christ_the_Redeemer_(statue)"
  },
  "br_pao_acucar": {
    "lat": -22.9494,
    "lng": -43.1567,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8d/P%C3%A3o_de_A%C3%A7ucar_-_Sugarloaf_Mountain_-_Zuckerhut_-_2022.jpg/1280px-P%C3%A3o_de_A%C3%A7ucar_-_Sugarloaf_Mountain_-_Zuckerhut_-_2022.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/Sweet_Bread_Mountain.jpg/1280px-Sweet_Bread_Mountain.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Sugarloaf_Mountain"
  },
  "br_masp_paulista": {
    "lat": -23.5611,
    "lng": -46.6558,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/Vista_a%C3%A9rea_de_la_Avenida_Paulista_de_S%C3%A3o_Paulo_05.jpg/1280px-Vista_a%C3%A9rea_de_la_Avenida_Paulista_de_S%C3%A3o_Paulo_05.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/S%C3%A3o_Paulo_Museum_of_Art"
  },
  "br_brasilia_congresso": {
    "lat": -15.7997,
    "lng": -47.8642,
    "imageUrl": "https://upload.wikimedia.org/wikipedia/commons/9/93/National_Congress_of_Brazil.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cb/Congresso_Nacional_durante_o_nascer_do_sol.jpg/1280px-Congresso_Nacional_durante_o_nascer_do_sol.jpg",
    "imageHistoricalUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9a/Reflexos_do_Planalto.jpg/1280px-Reflexos_do_Planalto.jpg",
    "imageAttribution": "Marcelo Jorge Vieira from Brazil",
    "imageLicense": "CC BY-SA 2.0",
    "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:National_Congress_of_Brazil.jpg"
  },
  "br_pelourinho": {
    "lat": -12.9667,
    "lng": -38.5,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/24/Centro_Hist%C3%B3rico_Salvador_Vista_A%C3%A9rea_2021-0933.jpg/1280px-Centro_Hist%C3%B3rico_Salvador_Vista_A%C3%A9rea_2021-0933.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Historic_Center_of_Salvador"
  },
  "br_cataratas_iguacu": {
    "lat": -25.6867,
    "lng": -54.4447,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/73/Iguazu_Falls_aerial_view_December_25_2026.jpg/1280px-Iguazu_Falls_aerial_view_December_25_2026.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Iguazu_Falls"
  },
  "br_teatro_amazonas": {
    "lat": -3.1303,
    "lng": -60.0233,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/42/Noite_no_Teatro_Amazonas_%28cropped%29.jpg/1280px-Noite_no_Teatro_Amazonas_%28cropped%29.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Amazon_Theatre"
  },
  "br_lencois_maranhenses": {
    "lat": -2.5333,
    "lng": -43.1167,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a7/Len%C3%A7%C3%B3is_Maranhenses_2018.jpg/1280px-Len%C3%A7%C3%B3is_Maranhenses_2018.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a7/Len%C3%A7%C3%B3is_Maranhenses_2018.jpg/1280px-Len%C3%A7%C3%B3is_Maranhenses_2018.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Len%C3%A7%C3%B3is_Maranhenses_National_Park"
  },
  "br_fernando_noronha": {
    "lat": -3.855,
    "lng": -32.425,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/91/EDUARDO_MURUCI_-_BAIA_DOS_PORCOS-%28recorte%29.jpg/1280px-EDUARDO_MURUCI_-_BAIA_DOS_PORCOS-%28recorte%29.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e2/Fernando_De_Noronha_Insel_Baia_Do_Sancho_%28125362991%29.jpeg/1280px-Fernando_De_Noronha_Insel_Baia_Do_Sancho_%28125362991%29.jpeg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Fernando_de_Noronha"
  },
  "br_ouro_preto": {
    "lat": -20.3853,
    "lng": -43.5036,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4d/Conjunto_arquitet%C3%B4nico_e_urban%C3%ADstico_de_Ouro_Preto.JPG/1280px-Conjunto_arquitet%C3%B4nico_e_urban%C3%ADstico_de_Ouro_Preto.JPG",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Ouro_Preto"
  },
  "br_curitiba_jardim": {
    "lat": -25.4428,
    "lng": -49.2394,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c7/Curitiba_Botanic_Garden.jpg/1280px-Curitiba_Botanic_Garden.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Botanical_Garden_of_Curitiba"
  },
  "br_florianopolis_ponte": {
    "lat": -27.5935,
    "lng": -48.5649,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/Ponte_Hercilio_Luz_-_Florianopolis_-_Santa_Catarina.jpg/1280px-Ponte_Hercilio_Luz_-_Florianopolis_-_Santa_Catarina.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Herc%C3%ADlio_Luz_Bridge"
  },
  "br_olinda_recife": {
    "lat": -8,
    "lng": -34.8833,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1c/Convento_de_S%C3%A3o_Francisco_-_Olinda_-_Pernambuco_-_Brasil.jpg/1280px-Convento_de_S%C3%A3o_Francisco_-_Olinda_-_Pernambuco_-_Brasil.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Olinda"
  },
  "br_gramado": {
    "lat": -29.4,
    "lng": -50.8667,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/df/GRAMADO_-_RIO_GRANDE_DO_SUL_-_BRASIL_BY_AUGUSTO_JANISCKI_JUNIOR_%2814281900109%29.jpg/1280px-GRAMADO_-_RIO_GRANDE_DO_SUL_-_BRASIL_BY_AUGUSTO_JANISCKI_JUNIOR_%2814281900109%29.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c6/Lago_Negro_%28Gramado%29_0.JPG/1280px-Lago_Negro_%28Gramado%29_0.JPG",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Gramado"
  },
  "br_bonito_pantanal": {
    "lat": -17.4,
    "lng": -57.5,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6e/Pantanal%2C_south-central_South_America_5170.jpg/1280px-Pantanal%2C_south-central_South_America_5170.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7a/Rio_Formoso_em_Bonito_no_Mato_Grosso_do_Sul%2C_Serra_da_Bodoquena.jpg/1280px-Rio_Formoso_em_Bonito_no_Mato_Grosso_do_Sul%2C_Serra_da_Bodoquena.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Pantanal"
  },
  "br_chapada_diamantina": {
    "lat": -12.8803,
    "lng": -41.3722,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2b/Chapada_Diamantina_Panorama.jpg/1280px-Chapada_Diamantina_Panorama.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Chapada_Diamantina"
  },
  "br_ver_o_peso": {
    "lat": -1.4522,
    "lng": -48.5036,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/47/Ver-oPeso-Belem.jpg/1280px-Ver-oPeso-Belem.jpg",
    "imageSecondaryUrl": "https://upload.wikimedia.org/wikipedia/commons/d/d5/Mercado_-vista_a%C3%A9rea.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Ver-o-peso"
  },
  "br_fortaleza": {
    "lat": -3.7275,
    "lng": -38.5275,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/73/Fortaleza%2C_Brazil_%284%29_%28cropped%29.jpg/1280px-Fortaleza%2C_Brazil_%284%29_%28cropped%29.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/39/JADEQUEIROZ_PRAIA_DE_IRACEMA_FORTALEZA_CE_%2841060805792%29.jpg/1280px-JADEQUEIROZ_PRAIA_DE_IRACEMA_FORTALEZA_CE_%2841060805792%29.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Fortaleza"
  },
  "br_porto_alegre": {
    "lat": -30.0331,
    "lng": -51.23,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e5/IBPA_17398_-_Vista_a%C3%A9rea_da_Orla_Moacyr_Scliar%2C_na_capital._O_-_2018-10-02_-_Luciano_Lanes-PMPA_%28cropped%29.jpg/1280px-IBPA_17398_-_Vista_a%C3%A9rea_da_Orla_Moacyr_Scliar%2C_na_capital._O_-_2018-10-02_-_Luciano_Lanes-PMPA_%28cropped%29.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/98/Usina_do_gas%C3%B4metro_de_Porto_Alegre.jpg/1280px-Usina_do_gas%C3%B4metro_de_Porto_Alegre.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Porto_Alegre"
  },
  "br_pampulha_bh": {
    "lat": null,
    "lng": null,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/33/Vista_da_Igreja_de_S%C3%A3o_Francisco_de_Assis_com_a_Pampulha_ao_Fundo.jpg/1280px-Vista_da_Igreja_de_S%C3%A3o_Francisco_de_Assis_com_a_Pampulha_ao_Fundo.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Mateus Mendonça Ramos Simões",
    "imageLicense": "CC BY-SA 4.0",
    "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Vista_da_Igreja_de_S%C3%A3o_Francisco_de_Assis_com_a_Pampulha_ao_Fundo.jpg"
  },
  "br_paraty": {
    "lat": -23.2194,
    "lng": -44.7147,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/be/Paraty_05.JPG/1280px-Paraty_05.JPG",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/ba/Paraty_%E2%80%93_Ensemble_architectural_et_paysager_en_2005_%281%29.jpg/1280px-Paraty_%E2%80%93_Ensemble_architectural_et_paysager_en_2005_%281%29.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Paraty"
  },
  "br_petropolis": {
    "lat": -22.5081,
    "lng": -43.1752,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/24/Museu_Imperial_03_%28cropped%29.JPG/1280px-Museu_Imperial_03_%28cropped%29.JPG",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Imperial_Museum_of_Brazil"
  },
  "br_natal_careca": {
    "lat": -5.8856,
    "lng": -35.1634,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e2/Morro_do_Careca_Natal.jpg/1280px-Morro_do_Careca_Natal.jpg",
    "imageSecondaryUrl": "https://upload.wikimedia.org/wikipedia/commons/8/8f/Praia_de_Ponta_Negra.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Morro_do_Careca"
  },
  "br_maceio": {
    "lat": -9.6658,
    "lng": -35.735,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7f/Praia_de_Ipioca_-_Macei%C3%B3_-_Alagoas_%2811394603505%29.jpg/1280px-Praia_de_Ipioca_-_Macei%C3%B3_-_Alagoas_%2811394603505%29.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Macei%C3%B3"
  },
  "br_chapada_veadeiros": {
    "lat": -14.0057,
    "lng": -47.6846,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7c/ChapadaVeadeiros%2C_Alto_Paraiso_GO.jpg/1280px-ChapadaVeadeiros%2C_Alto_Paraiso_GO.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/73/Po%C3%A7o_Encantado_Waterfall%2C_Chapada_dos_Veadeiros%2C_Brazil.jpg/1280px-Po%C3%A7o_Encantado_Waterfall%2C_Chapada_dos_Veadeiros%2C_Brazil.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Chapada_dos_Veadeiros_National_Park"
  },
  "br_monte_roraima": {
    "lat": 5.1433,
    "lng": -60.7625,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/35/Roraima3_%2879%29.JPG/1280px-Roraima3_%2879%29.JPG",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Mount_Roraima"
  },
  "pe_machu_picchu": {
    "lat": -13.1633,
    "lng": -72.5456,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bb/Machu_Picchu%2C_2023_%28012%29.jpg/1280px-Machu_Picchu%2C_2023_%28012%29.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Machu_Picchu"
  },
  "bo_salar_uyuni": {
    "lat": -20.1338,
    "lng": -67.4891,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4a/Salar_Uyuni_au01.jpg/1280px-Salar_Uyuni_au01.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/61/Watching_Sunset_Salar_de_Uyuni_Bolivia_Luca_Galuzzi_2006.jpg/1280px-Watching_Sunset_Salar_de_Uyuni_Bolivia_Luca_Galuzzi_2006.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Salar_de_Uyuni"
  },
  "ar_buenos_aires": {
    "lat": -34.6036,
    "lng": -58.3817,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6b/Panorama_Obelisco_de_Buenos_Aires_2019.jpg/1280px-Panorama_Obelisco_de_Buenos_Aires_2019.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4f/Obelisk_of_Buenos_Aires_%282%29.jpg/1280px-Obelisk_of_Buenos_Aires_%282%29.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Obelisco_de_Buenos_Aires"
  },
  "cl_torres_del_paine": {
    "lat": -51,
    "lng": -73,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/ce/Torres_del_Paine_y_cuernos_del_Paine%2C_montaje.jpg/1280px-Torres_del_Paine_y_cuernos_del_Paine%2C_montaje.jpg",
    "imageSecondaryUrl": "https://upload.wikimedia.org/wikipedia/commons/9/95/091213_torres_del_paine_sumrise_5159_%284181391482%29.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Torres_del_Paine_National_Park"
  },
  "co_cartagena": {
    "lat": 10.4,
    "lng": -75.5,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3a/Baluarte_de_Santo_Domingo%2C_Cartagena_01.jpg/1280px-Baluarte_de_Santo_Domingo%2C_Cartagena_01.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Cartagena%2C_Colombia"
  },
  "ec_galapagos": {
    "lat": -0.5,
    "lng": -90.5,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/64/Lobo_marino_%28Zalophus_californianus_wollebaeki%29%2C_Punta_Pitt%2C_isla_de_San_Crist%C3%B3bal%2C_islas_Gal%C3%A1pagos%2C_Ecuador%2C_2015-07-24%2C_DD_11.JPG/1280px-Lobo_marino_%28Zalophus_californianus_wollebaeki%29%2C_Punta_Pitt%2C_isla_de_San_Crist%C3%B3bal%2C_islas_Gal%C3%A1pagos%2C_Ecuador%2C_2015-07-24%2C_DD_11.JPG",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0e/Gal%C3%A1pagos_Inseln%2C_Ecuador_%2813899318252%29.jpg/1280px-Gal%C3%A1pagos_Inseln%2C_Ecuador_%2813899318252%29.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Gal%C3%A1pagos_Islands"
  },
  "cl_atacama": {
    "lat": -24.5,
    "lng": -69.25,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ae/Snow_Comes_to_the_Atacama_Desert.jpg/1280px-Snow_Comes_to_the_Atacama_Desert.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f5/Sailing_Atacama_Desert.jpg/1280px-Sailing_Atacama_Desert.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "ESO/S. Guisard",
    "imageLicense": "CC BY 4.0",
    "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Snow_Comes_to_the_Atacama_Desert.jpg"
  },
  "cl_ilha_pascoa": {
    "lat": -27.12,
    "lng": -109.35,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8e/Easter_Island_5.jpg/1280px-Easter_Island_5.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Easter_Island"
  },
  "uy_montevideu": {
    "lat": -34.9056,
    "lng": -56.1842,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/59/PALACIO_LEGISLATIVO_01.JPG/1280px-PALACIO_LEGISLATIVO_01.JPG",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Montevideo"
  },
  "pe_lima": {
    "lat": -12.06,
    "lng": -77.0375,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Bas%C3%ADlica_Catedral_Metropolitana_de_Lima_%28cropped%29.jpg/1280px-Bas%C3%ADlica_Catedral_Metropolitana_de_Lima_%28cropped%29.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b8/Escolta_presidencial%2C_Plaza_de_Armas%2C_Lima%2C_Per%C3%BA%2C_2015-07-28%2C_DD_40.JPG/1280px-Escolta_presidencial%2C_Plaza_de_Armas%2C_Lima%2C_Per%C3%BA%2C_2015-07-28%2C_DD_40.JPG",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Lima"
  },
  "ec_quito": {
    "lat": -0.22,
    "lng": -78.5125,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5b/FACHADA_ASAMBLEA_NACIONAL._QUITO%2C_20_DE_FEBRERO_2020._01.jpg/1280px-FACHADA_ASAMBLEA_NACIONAL._QUITO%2C_20_DE_FEBRERO_2020._01.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/44/Quito_as_from_panecillo_Basilica.jpg/1280px-Quito_as_from_panecillo_Basilica.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Quito"
  },
  "us_estatua_liberdade": {
    "lat": 40.6892,
    "lng": -74.0444,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/89/Front_view_of_Statue_of_Liberty_%28cropped%29.jpg/1280px-Front_view_of_Statue_of_Liberty_%28cropped%29.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a1/Statue_of_Liberty_7.jpg/1280px-Statue_of_Liberty_7.jpg",
    "imageHistoricalUrl": "https://upload.wikimedia.org/wikipedia/commons/6/69/Construction-of-Statue-of-Liberty-04.jpg",
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Statue_of_Liberty"
  },
  "us_grand_canyon": {
    "lat": 36.3,
    "lng": -112.75,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/31/Canyon_River_Tree_%28165872763%29.jpeg/1280px-Canyon_River_Tree_%28165872763%29.jpeg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/50/Arizona_%26_Utah_-_Lake_Powell_aerial_view_of_Glen_Canyon_Dam_%28in_the_center_of_pic%29%2C_Wahweap_Marina_%28center_top%29%2C_the_town_of_Page_%28center_down%29_and_on_the_left_Colorado_River_downstream_towards_Grand_Canyon_%2850294961102%29.jpg/1280px-thumbnail.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Grand_Canyon"
  },
  "us_golden_gate": {
    "lat": 37.8197,
    "lng": -122.4786,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bf/Golden_Gate_Bridge_as_seen_from_Battery_East.jpg/1280px-Golden_Gate_Bridge_as_seen_from_Battery_East.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2f/Night_shot_of_Golden_Gate_Bridge_and_San_Francisco.jpg/1280px-Night_shot_of_Golden_Gate_Bridge_and_San_Francisco.jpg",
    "imageHistoricalUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/66/Architect_and_engineer_%281933%29_%2814595352667%29.jpg/1280px-Architect_and_engineer_%281933%29_%2814595352667%29.jpg",
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Golden_Gate_Bridge"
  },
  "mx_chichen_itza": {
    "lat": 20.6831,
    "lng": -88.5686,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/51/Chichen_Itza_3.jpg/1280px-Chichen_Itza_3.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Chichen_Itza"
  },
  "mx_cidade_mexico": {
    "lat": 19.4353,
    "lng": -99.1414,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/Bellas_Artes_01.jpg/1280px-Bellas_Artes_01.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Palacio_de_Bellas_Artes"
  },
  "ca_banff": {
    "lat": 51.3225,
    "lng": -116.1856,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c5/Moraine_Lake_17092005.jpg/1280px-Moraine_Lake_17092005.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6c/1_lake_louise_pano_2019.jpg/1280px-1_lake_louise_pano_2019.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Moraine_Lake"
  },
  "ca_toronto_cn": {
    "lat": 43.6426,
    "lng": -79.3871,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/05/CN_Tower_SkyPod_2023d.jpg/1280px-CN_Tower_SkyPod_2023d.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1b/CN_Tower_SkyPod_2023g.jpg/1280px-CN_Tower_SkyPod_2023g.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Antony-22",
    "imageLicense": "CC BY-SA 4.0",
    "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:CN_Tower_SkyPod_2023d.jpg"
  },
  "cu_havana": {
    "lat": 23.1367,
    "lng": -82.3589,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/12/DJI_0197_crp_wiki.jpg/1280px-DJI_0197_crp_wiki.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Havana"
  },
  "pa_canal_panama": {
    "lat": 9.12,
    "lng": -79.75,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d1/Agua_Clara_Locks_09_2019_0822.jpg/1280px-Agua_Clara_Locks_09_2019_0822.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/31/Administration_Building%2C_Panama_Canal.jpg/1280px-Administration_Building%2C_Panama_Canal.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Mariordo (Mario Roberto Durán Ortiz)",
    "imageLicense": "CC BY-SA 4.0",
    "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Agua_Clara_Locks_09_2019_0822.jpg"
  },
  "us_yellowstone": {
    "lat": 44.525,
    "lng": -110.8381,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0b/Aerial_image_of_Grand_Prismatic_Spring_%28view_from_the_south%29.jpg/1280px-Aerial_image_of_Grand_Prismatic_Spring_%28view_from_the_south%29.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Grand_Prismatic_Spring"
  },
  "us_las_vegas": {
    "lat": null,
    "lng": null,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ee/Las_Vegas_Strip_09_2017_4897.jpg/1280px-Las_Vegas_Strip_09_2017_4897.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Las_Vegas_Strip"
  },
  "us_monument_valley": {
    "lat": 36.9833,
    "lng": -110.1,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/78/Monument_Valley%2C_Utah%2C_USA_%2823611451292%29.jpg/1280px-Monument_Valley%2C_Utah%2C_USA_%2823611451292%29.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Monument_Valley"
  },
  "us_denali": {
    "lat": 63.0692,
    "lng": -151.0064,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/91/Wonder_Lake_and_Denali.jpg/1280px-Wonder_Lake_and_Denali.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/Alaska_sept_20_2010.jpg/1280px-Alaska_sept_20_2010.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Denali"
  },
  "fr_torre_eiffel": {
    "lat": 48.8582,
    "lng": 2.2945,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/06/2013_Fireworks_on_Eiffel_Tower_11.jpg/1280px-2013_Fireworks_on_Eiffel_Tower_11.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/14/Louis-Emile_Durandelle%2C_The_Eiffel_Tower_-_State_of_the_Construction%2C_1888.jpg/1280px-Louis-Emile_Durandelle%2C_The_Eiffel_Tower_-_State_of_the_Construction%2C_1888.jpg",
    "imageAttribution": "Yann Caradec from Paris, France",
    "imageLicense": "CC BY-SA 2.0",
    "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:2013_Fireworks_on_Eiffel_Tower_11.jpg"
  },
  "it_coliseu": {
    "lat": 41.8903,
    "lng": 12.4922,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/de/Colosseo_2020.jpg/1280px-Colosseo_2020.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Colosseum"
  },
  "it_veneza": {
    "lat": null,
    "lng": null,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/51/View_of_the_Grand_Canal_from_Rialto_to_Ca%27Foscari.jpg/1280px-View_of_the_Grand_Canal_from_Rialto_to_Ca%27Foscari.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Grand_Canal_(Venice)"
  },
  "gr_acropole": {
    "lat": 37.9717,
    "lng": 23.7261,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2c/1029_Acropolis_of_Athens_in_Greece_at_night_Photo_by_Giles_Laurent.jpg/1280px-1029_Acropolis_of_Athens_in_Greece_at_night_Photo_by_Giles_Laurent.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Acropolis_of_Athens"
  },
  "gb_big_ben": {
    "lat": 51.5007,
    "lng": -0.1245,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/05/Elizabeth_Tower_and_the_north_front_of_the_Palace_of_Westminster%2C_London.jpg/1280px-Elizabeth_Tower_and_the_north_front_of_the_Palace_of_Westminster%2C_London.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/Palace_of_Westminster%2C_London_-_Feb_2007.jpg/1280px-Palace_of_Westminster%2C_London_-_Feb_2007.jpg",
    "imageHistoricalUrl": "https://upload.wikimedia.org/wikipedia/commons/0/03/Walks_in_London_%281901%29_%2814780865534%29.jpg",
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Big_Ben"
  },
  "pt_torre_belem": {
    "lat": 38.6917,
    "lng": -9.2161,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/65/Torre_Bel%C3%A9m_April_2009-4a.jpg/1280px-Torre_Bel%C3%A9m_April_2009-4a.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Bel%C3%A9m_Tower"
  },
  "pt_porto_ponte": {
    "lat": 41.1399,
    "lng": -8.6093,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e8/Puente_Don_Luis_I%2C_Oporto%2C_Portugal%2C_2012-05-09%2C_DD_02.JPG/1280px-Puente_Don_Luis_I%2C_Oporto%2C_Portugal%2C_2012-05-09%2C_DD_02.JPG",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e9/Porto_-_Ponte_Dom_Lu%C3%ADs_I_%288239632086%29.jpg/1280px-Porto_-_Ponte_Dom_Lu%C3%ADs_I_%288239632086%29.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Dom_Lu%C3%ADs_I_Bridge"
  },
  "es_sagrada_familia": {
    "lat": 41.4037,
    "lng": 2.1743,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/23/Fachada_de_la_Sagrada_Familia_-_2026_-_a.jpg/1280px-Fachada_de_la_Sagrada_Familia_-_2026_-_a.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Sagrada_Fam%C3%ADlia"
  },
  "es_madri": {
    "lat": 40.4154,
    "lng": -3.7074,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Madrid_Plaza_Mayor_%2848733706273%29.jpg/1280px-Madrid_Plaza_Mayor_%2848733706273%29.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a8/Gran_Via%2C_Madrid_2021-01-08_-_50852673503.jpg/1280px-Gran_Via%2C_Madrid_2021-01-08_-_50852673503.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Plaza_Mayor%2C_Madrid"
  },
  "nl_amsterda": {
    "lat": 52.365,
    "lng": 4.8878,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/37/Amsterdam_Canals_-_July_2006.jpg/1280px-Amsterdam_Canals_-_July_2006.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Diliff",
    "imageLicense": "CC BY 2.5",
    "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Amsterdam_Canals_-_July_2006.jpg"
  },
  "cz_praga": {
    "lat": 50.0864,
    "lng": 14.4119,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/22/Prague_07-2016_view_from_Lesser_Town_Tower_of_Charles_Bridge_img3.jpg/1280px-Prague_07-2016_view_from_Lesser_Town_Tower_of_Charles_Bridge_img3.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Charles_Bridge"
  },
  "de_brandemburgo": {
    "lat": 52.5163,
    "lng": 13.3777,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/Brandenburger_Tor_abends.jpg/1280px-Brandenburger_Tor_abends.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/12/Brandenburger_Tor-Buch_Bothe_1990.jpg/1280px-Brandenburger_Tor-Buch_Bothe_1990.jpg",
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Brandenburg_Gate"
  },
  "de_neuschwanstein": {
    "lat": 47.5575,
    "lng": 10.7494,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ef/Schloss_Neuschwanstein_%2845_mm%29.jpg/1280px-Schloss_Neuschwanstein_%2845_mm%29.jpg",
    "imageSecondaryUrl": "https://upload.wikimedia.org/wikipedia/commons/2/21/Hang_glider_neuschwanstein_jan2006.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Neuschwanstein_Castle"
  },
  "gr_santorini": {
    "lat": 36.415,
    "lng": 25.4325,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0e/Santorini_pyrgos_kastellkirche_160707.jpg/1280px-Santorini_pyrgos_kastellkirche_160707.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/23/Santorini_-_Grecia_-_Vista_Aerea_del_promontorio_di_Ancient_Thira_-_agosto_2018.jpg/1280px-Santorini_-_Grecia_-_Vista_Aerea_del_promontorio_di_Ancient_Thira_-_agosto_2018.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "HpSchaefer Hans Peter Schaefer http://www.reserv-a-rt.de",
    "imageLicense": "CC BY-SA 3.0",
    "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Santorini_pyrgos_kastellkirche_160707.jpg"
  },
  "is_reykjavik_aurora": {
    "lat": 64.1458,
    "lng": -21.9425,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/04/Reykjav%C3%ADk%2C_view_from_Hallgr%C3%ADmskirkja_%282%29.jpg/1280px-Reykjav%C3%ADk%2C_view_from_Hallgr%C3%ADmskirkja_%282%29.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Reykjav%C3%ADk"
  },
  "no_geirangerfjord": {
    "lat": 62.121,
    "lng": 7.129,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/46/Geirangerfjord_.jpg/1280px-Geirangerfjord_.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Geirangerfjord"
  },
  "ch_matterhorn": {
    "lat": 45.9764,
    "lng": 7.6586,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/60/Matterhorn_from_Domh%C3%BCtte_-_2.jpg/1280px-Matterhorn_from_Domh%C3%BCtte_-_2.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Matterhorn"
  },
  "hr_dubrovnik": {
    "lat": 42.6403,
    "lng": 18.1083,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/67/The_walls_of_the_fortress_and_View_of_the_old_city._panorama.jpg/1280px-The_walls_of_the_fortress_and_View_of_the_old_city._panorama.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Dubrovnik"
  },
  "tr_hagia_sophia": {
    "lat": 41.0083,
    "lng": 28.98,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4a/Hagia_Sophia_%28228968325%29.jpeg/1280px-Hagia_Sophia_%28228968325%29.jpeg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Hagia_Sophia"
  },
  "gb_edimburgo": {
    "lat": 55.9486,
    "lng": -3.2008,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/Edinburgh_Castle_-_aerial_-_2025-04-19_01_%28cropped%29.jpg/1280px-Edinburgh_Castle_-_aerial_-_2025-04-19_01_%28cropped%29.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Edinburgh_Castle"
  },
  "at_viena": {
    "lat": 48.1845,
    "lng": 16.3119,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c9/Wien_-_Schloss_Sch%C3%B6nbrunn.JPG/1280px-Wien_-_Schloss_Sch%C3%B6nbrunn.JPG",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Sch%C3%B6nbrunn_Palace"
  },
  "hu_budapeste": {
    "lat": 47.5069,
    "lng": 19.0456,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/99/Hungarian_Parliament_Building_from_across_the_Danube%2C_2025-01-11.jpg/1280px-Hungarian_Parliament_Building_from_across_the_Danube%2C_2025-01-11.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Hungarian_Parliament_Building"
  },
  "eg_piramides_gize": {
    "lat": 29.9792,
    "lng": 31.1342,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e7/Great_Pyramid_of_Giza_-_Pyramid_of_Khufu.jpg/1280px-Great_Pyramid_of_Giza_-_Pyramid_of_Khufu.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3b/Spelterini_Pyramids.jpg/1280px-Spelterini_Pyramids.jpg",
    "imageHistoricalUrl": "https://upload.wikimedia.org/wikipedia/commons/4/43/Pyramides_de_Gizeh_%28Barclay%29.jpg",
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Great_Pyramid_of_Giza"
  },
  "za_cidade_cabo": {
    "lat": -33.9622,
    "lng": 18.4099,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/dc/Table_Mountain_DanieVDM.jpg/1280px-Table_Mountain_DanieVDM.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Table_Mountain"
  },
  "zm_cataratas_vitoria": {
    "lat": -17.9244,
    "lng": 25.8567,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/da/Cataratas_Victoria%2C_Zambia-Zimbabue%2C_2018-07-27%2C_DD_04.jpg/1280px-Cataratas_Victoria%2C_Zambia-Zimbabue%2C_2018-07-27%2C_DD_04.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Victoria_Falls"
  },
  "tz_serengeti": {
    "lat": -2.3308,
    "lng": 34.8333,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0b/Serengeti-Landscape-2012.JPG/1280px-Serengeti-Landscape-2012.JPG",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/48/Tanzania-_Serengeti_National_Park-_elefante.jpg/1280px-Tanzania-_Serengeti_National_Park-_elefante.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Bjørn Christian Tørrissen",
    "imageLicense": "CC BY-SA 3.0",
    "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Serengeti-Landscape-2012.JPG"
  },
  "ma_marrakech": {
    "lat": 31.63,
    "lng": -8.0089,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/35/%22Ein_lebendiger_Ort%2C_der_von_Touristen_und_Einheimischen_gleicherma%C3%9Fen_gesch%C3%A4tzt_wird%22._08.jpg/1280px-%22Ein_lebendiger_Ort%2C_der_von_Touristen_und_Einheimischen_gleicherma%C3%9Fen_gesch%C3%A4tzt_wird%22._08.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Marrakesh"
  },
  "tz_kilimanjaro": {
    "lat": null,
    "lng": null,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6c/Kilimanjaro_from_Amboseli.jpg/1280px-Kilimanjaro_from_Amboseli.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Mount_Kilimanjaro"
  },
  "ma_saara_merzouga": {
    "lat": 31.1667,
    "lng": -3.9833,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/84/Merzouga_Dunes_2011.jpg/1280px-Merzouga_Dunes_2011.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Erg_Chebbi"
  },
  "tz_zanzibar": {
    "lat": -6.1624,
    "lng": 39.1913,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/73/Zanzibar_sultan_palace.jpg/1280px-Zanzibar_sultan_palace.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Stone_Town"
  },
  "mg_baobas": {
    "lat": -20.25,
    "lng": 44.4194,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/38/Adansonia_grandidieri_Pat_Hooper.jpg/1280px-Adansonia_grandidieri_Pat_Hooper.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0a/Sunset_baobabs_Madagascar.jpg/1280px-Sunset_baobabs_Madagascar.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Avenue_of_the_Baobabs"
  },
  "na_deadvlei": {
    "lat": -24.7597,
    "lng": 15.2919,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c0/Dead_Vlei_4.jpg/1280px-Dead_Vlei_4.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Deadvlei"
  },
  "ma_chefchaouen": {
    "lat": 35.1714,
    "lng": -5.2697,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7c/Chefchaouen-the-blue-city-of-morocco-with-palm-trees-and-the-mountain-view-in-the-backrgound.jpg/1280px-Chefchaouen-the-blue-city-of-morocco-with-palm-trees-and-the-mountain-view-in-the-backrgound.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Chefchaouen"
  },
  "jp_shibuya": {
    "lat": 35.6595,
    "lng": 139.7006,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/88/Shibuya_Crossing%2C_Aerial.jpg/1280px-Shibuya_Crossing%2C_Aerial.jpg",
    "imageSecondaryUrl": "https://upload.wikimedia.org/wikipedia/commons/6/61/Shibuya_neons.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Shibuya_Crossing"
  },
  "jp_monte_fuji": {
    "lat": 35.3608,
    "lng": 138.7275,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f8/View_of_Mount_Fuji_from_%C5%8Cwakudani_20211202.jpg/1280px-View_of_Mount_Fuji_from_%C5%8Cwakudani_20211202.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Mount_Fuji"
  },
  "jp_fushimi_inari": {
    "lat": 34.9672,
    "lng": 135.7728,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0e/Torii_path_with_lantern_at_Fushimi_Inari_Taisha_Shrine%2C_Kyoto%2C_Japan.jpg/1280px-Torii_path_with_lantern_at_Fushimi_Inari_Taisha_Shrine%2C_Kyoto%2C_Japan.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Fushimi_Inari-taisha"
  },
  "cn_muralha_china": {
    "lat": 40.4314,
    "lng": 116.5644,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/23/The_Great_Wall_of_China_at_Jinshanling-edit.jpg/1280px-The_Great_Wall_of_China_at_Jinshanling-edit.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Great_Wall_of_China"
  },
  "cn_cidade_proibida": {
    "lat": 39.9158,
    "lng": 116.3908,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ef/The_Forbidden_City_-_View_from_Coal_Hill.jpg/1280px-The_Forbidden_City_-_View_from_Coal_Hill.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Forbidden_City"
  },
  "in_taj_mahal": {
    "lat": 27.175,
    "lng": 78.0419,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1d/Taj_Mahal_%28Edited%29.jpeg/1280px-Taj_Mahal_%28Edited%29.jpeg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/62/-The_Taj_Mahal_from_the_Banks_of_the_Yamuna_River-_MET_DP143011.jpg/1280px--The_Taj_Mahal_from_the_Banks_of_the_Yamuna_River-_MET_DP143011.jpg",
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Taj_Mahal"
  },
  "jo_petra": {
    "lat": null,
    "lng": null,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e8/Al_Deir_Petra.JPG/1280px-Al_Deir_Petra.JPG",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/Petra_Jordan_BW_23_1.JPG/1280px-Petra_Jordan_BW_23_1.JPG",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Petra"
  },
  "kh_angkor_wat": {
    "lat": 13.4125,
    "lng": 103.8667,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/41/Angkor_Wat.jpg/1280px-Angkor_Wat.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Angkor_Wat"
  },
  "sg_marina_bay": {
    "lat": 1.2825,
    "lng": 103.86,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c7/Marina_Bay_Sands_%28I%29.jpg/1280px-Marina_Bay_Sands_%28I%29.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ae/1_singapore_national_day_parade_2011_fireworks.jpg/1280px-1_singapore_national_day_parade_2011_fireworks.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Marina_Bay_Sands"
  },
  "ae_burj_khalifa": {
    "lat": 25.1972,
    "lng": 55.2742,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/90/Burj_Khalifa_%28worlds_tallest_building%29_and_the_Dubai_skyline_%2825781049892%29.jpg/1280px-Burj_Khalifa_%28worlds_tallest_building%29_and_the_Dubai_skyline_%2825781049892%29.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Burj_Khalifa"
  },
  "kr_seul": {
    "lat": 37.5799,
    "lng": 126.9768,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/63/%EA%B4%91%ED%99%94%EB%AC%B8_%EC%9B%94%EB%8C%80.jpg/1280px-%EA%B4%91%ED%99%94%EB%AC%B8_%EC%9B%94%EB%8C%80.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Gyeongbokgung"
  },
  "th_bangkok": {
    "lat": 13.7436,
    "lng": 100.4889,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2a/%E0%B9%80%E0%B8%88%E0%B8%94%E0%B8%B5%E0%B8%A2%E0%B9%8C%E0%B8%9B%E0%B8%A3%E0%B8%B0%E0%B8%98%E0%B8%B2%E0%B8%99%E0%B8%97%E0%B8%A3%E0%B8%87%E0%B8%9B%E0%B8%A3%E0%B8%B2%E0%B8%87%E0%B8%84%E0%B9%8C%E0%B8%A7%E0%B8%B1%E0%B8%94%E0%B8%AD%E0%B8%A3%E0%B8%B8%E0%B8%932.jpg/1280px-%E0%B9%80%E0%B8%88%E0%B8%94%E0%B8%B5%E0%B8%A2%E0%B9%8C%E0%B8%9B%E0%B8%A3%E0%B8%B0%E0%B8%98%E0%B8%B2%E0%B8%99%E0%B8%97%E0%B8%A3%E0%B8%87%E0%B8%9B%E0%B8%A3%E0%B8%B2%E0%B8%87%E0%B8%84%E0%B9%8C%E0%B8%A7%E0%B8%B1%E0%B8%94%E0%B8%AD%E0%B8%A3%E0%B8%B8%E0%B8%932.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/07/Wat_Arun_night.jpg/1280px-Wat_Arun_night.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Wat_Arun"
  },
  "id_bali": {
    "lat": -8.4333,
    "lng": 115.2833,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0b/Besakih_Bali_Indonesia_Pura-Besakih-03.jpg/1280px-Besakih_Bali_Indonesia_Pura-Besakih-03.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "CEphoto, Uwe Aranas",
    "imageLicense": "CC BY-SA 3.0",
    "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Besakih_Bali_Indonesia_Pura-Besakih-03.jpg"
  },
  "hk_victoria_harbour": {
    "lat": 22.29,
    "lng": 114.17,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/96/Hong_Kong_Skyline_viewed_from_Victoria_Peak.jpg/1280px-Hong_Kong_Skyline_viewed_from_Victoria_Peak.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c4/Hong_Kong_Victoria_Harbour_Pano_View_from_ICC_201105.jpg/1280px-Hong_Kong_Victoria_Harbour_Pano_View_from_ICC_201105.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Haydn Hsin",
    "imageLicense": "CC BY-SA 3.0",
    "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Hong_Kong_Skyline_viewed_from_Victoria_Peak.jpg"
  },
  "tr_capadocia": {
    "lat": 38.6183,
    "lng": 34.8672,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/59/Cappadocia_balloon_trip%2C_Ortahisar_Castle_%2811893715185%29.jpg/1280px-Cappadocia_balloon_trip%2C_Ortahisar_Castle_%2811893715185%29.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Cappadocia"
  },
  "np_everest": {
    "lat": 27.9883,
    "lng": 86.9253,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/15/Mt._Everest_from_Gokyo_Ri_November_5%2C_2012.jpg/1280px-Mt._Everest_from_Gokyo_Ri_November_5%2C_2012.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b9/Himalayas%2C_Nepal.jpg/1280px-Himalayas%2C_Nepal.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Mount_Everest"
  },
  "au_sydney_opera": {
    "lat": -33.8568,
    "lng": 151.2151,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/38/Sydney_opera_house_side_view.jpg/1280px-Sydney_opera_house_side_view.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/79/Sydney_%28AU%29%2C_Opera_House_--_2019_--_2130.jpg/1280px-Sydney_%28AU%29%2C_Opera_House_--_2019_--_2130.jpg",
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Sydney_Opera_House"
  },
  "au_barreira_corais": {
    "lat": -16.4,
    "lng": 145.8,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4f/ISS-45_StoryOfWater%2C_Great_Barrier_Reef%2C_Australia.jpg/1280px-ISS-45_StoryOfWater%2C_Great_Barrier_Reef%2C_Australia.jpg",
    "imageSecondaryUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/af/The_heart_reef%2C_part_of_the_Great_Barrier_Reef_near_Airlie_Beach%2C_Whitsunday_Islands%2C_Queensland.jpg/1280px-The_heart_reef%2C_part_of_the_Great_Barrier_Reef_near_Airlie_Beach%2C_Whitsunday_Islands%2C_Queensland.jpg",
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Great_Barrier_Reef"
  },
  "au_uluru": {
    "lat": -25.345,
    "lng": 131.0361,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a8/ULURU.jpg/1280px-ULURU.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Uluru"
  },
  "nz_queenstown": {
    "lat": -45.0311,
    "lng": 168.6625,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c9/Queenstown_1_%288168013172%29.jpg/1280px-Queenstown_1_%288168013172%29.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Queenstown%2C_New_Zealand"
  },
  "nz_milford_sound": {
    "lat": -44.6481,
    "lng": 167.9056,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b6/Milford_Sound_%28New_Zealand%29.JPG/1280px-Milford_Sound_%28New_Zealand%29.JPG",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Milford_Sound"
  },
  "pf_bora_bora": {
    "lat": -16.501,
    "lng": -151.74,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2a/Bora_Bora_ISS006.jpg/1280px-Bora_Bora_ISS006.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Wikipedia / Wikimedia Commons",
    "imageLicense": "CC / Public Domain",
    "imageSourceUrl": "https://en.wikipedia.org/wiki/Bora_Bora"
  },
  "fj_fiji": {
    "lat": -18,
    "lng": 179,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f5/Fiji_%289476712582%29_%282%29.jpg/1280px-Fiji_%289476712582%29_%282%29.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Julie Lyn from Washington, DC, USA",
    "imageLicense": "CC BY 2.0",
    "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Fiji_(9476712582)_(2).jpg"
  },
  "no_svalbard": {
    "lat": 78.22,
    "lng": 15.65,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/81/Piramida_Svalbard_IMG_6283.JPG/1280px-Piramida_Svalbard_IMG_6283.JPG",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "Bjoertvedt",
    "imageLicense": "CC BY-SA 3.0",
    "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Piramida_Svalbard_IMG_6283.JPG"
  },
  "aq_antartica": {
    "lat": -69.5,
    "lng": -65,
    "imageUrl": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Another_spectacular_cruise_northward_along_the_NW_coast_of_the_Antarctic_Peninsula._%2825385467883%29.jpg/1280px-Another_spectacular_cruise_northward_along_the_NW_coast_of_the_Antarctic_Peninsula._%2825385467883%29.jpg",
    "imageSecondaryUrl": null,
    "imageHistoricalUrl": null,
    "imageAttribution": "PaoMic",
    "imageLicense": "CC BY-SA 3.0",
    "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Ad%C3%A9lie_penguins_in_Antarctica,_Antarctic_Peninsula.JPEG"
  }
}

const BASE_SEED: GeoDestination[] = GEOGUESS_DESTINATIONS_META.map(meta => {
  const media = VERIFIED_WIKIMEDIA_MEDIA[meta.id]
  return {
    ...meta,
    lat: media?.lat ?? meta.lat,
    lng: media?.lng ?? meta.lng,
    imageUrl: media?.imageUrl || '',
    imageSecondaryUrl: media?.imageSecondaryUrl || null,
    imageHistoricalUrl: media?.imageHistoricalUrl || null,
    imageHistoricalYear: media?.imageHistoricalUrl ? meta.historicalYear ?? null : null,
    imageAttribution: media?.imageAttribution || 'Wikimedia Commons',
    imageLicense: media?.imageLicense || 'CC / Public Domain',
    imageSourceUrl: media?.imageSourceUrl || 'https://commons.wikimedia.org',
    approvalStatus: 'approved' as const,
    isActive: true,
    createdBy: 'seed',
    timesPlayed: 0,
    avgErrorKm: 0,
  }
}).filter(d => d.imageUrl.startsWith('https://'))

const _baseIds = new Set(BASE_SEED.map(d => d.id))
const _baseUrls = new Set(BASE_SEED.map(d => d.imageUrl))

const withChallengeTags = (d: GeoDestination): GeoDestination => {
  const extra = EXISTING_DESTINATION_CHALLENGE_TAGS[d.id]
  if (!extra || extra.length === 0) return d
  return {
    ...d,
    categories: Array.from(new Set([...d.categories, ...extra])),
  }
}

const ENRICHED_BASE = BASE_SEED.map(withChallengeTags)
const ENRICHED_EXPANDED = EXPANDED_GEOGUESS_DESTINATIONS
  .filter(d => d.imageUrl.startsWith('https://') && !_baseIds.has(d.id) && !_baseUrls.has(d.imageUrl))
  .map(withChallengeTags)

const _combinedIds = new Set([...ENRICHED_BASE, ...ENRICHED_EXPANDED].map(d => d.id))
const _combinedUrls = new Set([...ENRICHED_BASE, ...ENRICHED_EXPANDED].map(d => d.imageUrl))

export const GEOGUESS_DESTINATIONS_SEED: GeoDestination[] = [
  ...ENRICHED_BASE,
  ...ENRICHED_EXPANDED,
  ...CHALLENGE_GEOGUESS_DESTINATIONS.filter(
    d => d.imageUrl.startsWith('https://') && !_combinedIds.has(d.id) && !_combinedUrls.has(d.imageUrl)
  ),
]

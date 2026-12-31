import type { GeoCosmeticCategory, GeoExplorerCosmeticItem, GeoRarity } from './types'

interface BaseCosmeticSeed {
  id: string
  category: GeoCosmeticCategory
  name: string
  emoji: string
  description: string
  rarity: GeoRarity
  basePriceCoins: number
  accentColor: string
}

const RAW_GEO_COSMETICS: BaseCosmeticSeed[] = [
  // Mochilas
  { id: 'pack_classic', category: 'backpack', name: 'Mochila Escolar', emoji: '🎒', description: 'Parceira clássica das primeiras expedições.', rarity: 'common', basePriceCoins: 0, accentColor: '#38bdf8' },
  { id: 'pack_canvas', category: 'backpack', name: 'Mochila Lona Vintage', emoji: '🧳', description: 'Couro e lona para exploradores raiz.', rarity: 'rare', basePriceCoins: 120, accentColor: '#d97706' },
  { id: 'pack_alpine', category: 'backpack', name: 'Pack Alpino Pro', emoji: '⛰️', description: 'Preparada para neve, vento e grandes altitudes.', rarity: 'epic', basePriceCoins: 240, accentColor: '#60a5fa' },
  { id: 'pack_quantum', category: 'backpack', name: 'Mochila Orbital Neon', emoji: '🚀', description: 'Telemetria holográfica direto da órbita terrestre.', rarity: 'legendary', basePriceCoins: 420, accentColor: '#c084fc' },

  // Chapéus e Acessórios de Viagem
  { id: 'hat_none', category: 'hat', name: 'Sem Acessório', emoji: '🙂', description: 'Visual leve para viajar pelo mundo.', rarity: 'common', basePriceCoins: 0, accentColor: '#94a3b8' },
  { id: 'hat_safari', category: 'hat', name: 'Chapéu Safari', emoji: '🤠', description: 'Proteção solar para desbravar savanas e desertos.', rarity: 'rare', basePriceCoins: 110, accentColor: '#f59e0b' },
  { id: 'hat_aviator', category: 'hat', name: 'Óculos Aviador', emoji: '🕶️', description: 'Estilo piloto em voos transcontinentais.', rarity: 'rare', basePriceCoins: 140, accentColor: '#22d3ee' },
  { id: 'hat_beret', category: 'hat', name: 'Boina Parisiense', emoji: '🎨', description: 'Charme clássico nas capitais europeias.', rarity: 'epic', basePriceCoins: 220, accentColor: '#f43f5e' },
  { id: 'hat_captain', category: 'hat', name: 'Quepe de Comandante', emoji: '🧑‍✈️', description: 'Autoridade máxima na cabine de decolagem.', rarity: 'legendary', basePriceCoins: 390, accentColor: '#facc15' },

  // Molduras de Passaporte
  { id: 'frame_classic', category: 'frame', name: 'Passaporte Azul', emoji: '📘', description: 'Capa oficial do viajante Impacto.', rarity: 'common', basePriceCoins: 0, accentColor: '#3b82f6' },
  { id: 'frame_emerald', category: 'frame', name: 'Passaporte Amazônia', emoji: '💚', description: 'Detalhes dourados inspirados nas florestas.', rarity: 'rare', basePriceCoins: 150, accentColor: '#10b981' },
  { id: 'frame_burgundy', category: 'frame', name: 'Passaporte Diplomata', emoji: '📕', description: 'Elegância em vinho real e relevo metálico.', rarity: 'epic', basePriceCoins: 280, accentColor: '#e11d48' },
  { id: 'frame_aurum', category: 'frame', name: 'Passaporte Ouro Solar', emoji: '✨', description: 'Edição comemorativa para grandes mestres.', rarity: 'legendary', basePriceCoins: 520, accentColor: '#facc15' },

  // Marcadores de Mapa
  { id: 'marker_pin_cyan', category: 'marker', name: 'Pin Ciano Clássico', emoji: '📍', description: 'Marcador nítido de alta precisão.', rarity: 'common', basePriceCoins: 0, accentColor: '#06b6d4' },
  { id: 'marker_compass', category: 'marker', name: 'Rosa dos Ventos', emoji: '🧭', description: 'Marque palpites com elegância náutica.', rarity: 'rare', basePriceCoins: 120, accentColor: '#38bdf8' },
  { id: 'marker_flag', category: 'marker', name: 'Bandeira de Expedição', emoji: '🚩', description: 'Fincada como conquista territorial!', rarity: 'epic', basePriceCoins: 230, accentColor: '#f43f5e' },
  { id: 'marker_star', category: 'marker', name: 'Estrela Polar', emoji: '🌟', description: 'Brilho celeste sobre cada palpite.', rarity: 'legendary', basePriceCoins: 400, accentColor: '#fde047' },

  // Efeitos de Localização
  { id: 'effect_pulse', category: 'effect', name: 'Pulso Radar', emoji: '💠', description: 'Ondas circulares suaves no ponto marcado.', rarity: 'common', basePriceCoins: 0, accentColor: '#22d3ee' },
  { id: 'effect_ring_gold', category: 'effect', name: 'Anel Dourado', emoji: '⭕', description: 'Onda luminosa âmbar ao confirmar.', rarity: 'rare', basePriceCoins: 130, accentColor: '#f59e0b' },
  { id: 'effect_aurora', category: 'effect', name: 'Aurora Boreal', emoji: '🌌', description: 'Reflexos esmeralda e violeta no mapa.', rarity: 'epic', basePriceCoins: 260, accentColor: '#34d399' },
  { id: 'effect_supernova', category: 'effect', name: 'Impacto Supernova', emoji: '💥', description: 'Explosão luminosa de nível lendário!', rarity: 'legendary', basePriceCoins: 480, accentColor: '#e879f9' },

  // Títulos Personalizáveis
  { id: 'title_auto', category: 'title', name: 'Automático (Patente)', emoji: '🎖️', description: 'Exibe automaticamente seu nível de explorador.', rarity: 'common', basePriceCoins: 0, accentColor: '#94a3b8' },
  { id: 'title_cartografo', category: 'title', name: 'Cartógrafo Curioso', emoji: '🗺️', description: 'Para quem estuda cada detalhe do mapa.', rarity: 'rare', basePriceCoins: 140, accentColor: '#38bdf8' },
  { id: 'title_cacador_capitais', category: 'title', name: 'Caçador de Capitais', emoji: '🏙️', description: 'Especialista em skylines e centros históricos.', rarity: 'epic', basePriceCoins: 260, accentColor: '#818cf8' },
  { id: 'title_nomade_lendario', category: 'title', name: 'Nômade Lendário', emoji: '👑', description: 'Título máximo de quem cruza todos os oceanos.', rarity: 'legendary', basePriceCoins: 450, accentColor: '#facc15' },
]

export const GEO_COSMETIC_CATEGORY_META: Record<
  GeoCosmeticCategory,
  { label: string; emoji: string; desc: string }
> = {
  backpack: { label: 'Mochilas', emoji: '🎒', desc: 'Equipamento de expedição' },
  hat: { label: 'Chapéus & Acessórios', emoji: '🤠', desc: 'Estilo de viagem' },
  frame: { label: 'Molduras de Passaporte', emoji: '📘', desc: 'Capa do seu passaporte virtual' },
  marker: { label: 'Marcadores de Mapa', emoji: '📍', desc: 'Pin exclusivo nos palpites' },
  effect: { label: 'Efeitos de Localização', emoji: '✨', desc: 'Animação ao cravar o destino' },
  title: { label: 'Títulos de Explorador', emoji: '🎖️', desc: 'Título visível nos placares' },
}

export function buildGeoCosmeticsCatalog(priceAdjustPct = 0): GeoExplorerCosmeticItem[] {
  const factor = Math.max(0.2, (100 + Number(priceAdjustPct || 0)) / 100)
  return RAW_GEO_COSMETICS.map(item => {
    const isFree = item.basePriceCoins <= 0
    const priceCoins = isFree ? 0 : Math.max(10, Math.round(item.basePriceCoins * factor))
    return {
      ...item,
      priceCoins,
      isFree,
    }
  })
}

export function getGeoCosmeticById(id?: string | null, priceAdjustPct = 0): GeoExplorerCosmeticItem | null {
  if (!id) return null
  return buildGeoCosmeticsCatalog(priceAdjustPct).find(i => i.id === id) || null
}

export const FREE_GEO_COSMETIC_IDS = RAW_GEO_COSMETICS.filter(i => i.basePriceCoins <= 0).map(i => i.id)

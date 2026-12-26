export interface PlayAvatarCatalogSeedItem {
  id: string
  name: string
  description: string
  type: 'avatar' | 'background' | 'border' | 'sticker'
  rarity: 'common' | 'rare' | 'epic' | 'legendary'
  asset_url: string
  price_coins: number
  is_free: boolean
  is_featured: boolean
  is_active: boolean
  sort_order: number
}

export const PLAY_AVATAR_CATALOG_SEEDS: PlayAvatarCatalogSeedItem[] = [
  // ── AVATARES CAPIVARAS (34 modelos completos) ───────────────────────────────
  { id: 'capy-default', name: 'Capy Clássica', description: 'A mascote oficial do Colégio Impacto!', type: 'avatar', rarity: 'common', asset_url: '/play/avatars/default-impacto.png', price_coins: 0, is_free: true, is_featured: true, is_active: true, sort_order: 1 },
  { id: 'capy-impacto-joinha', name: 'Capy Impacto Joinha', description: 'Visual oficial Colégio Impacto desejando boa prova!', type: 'avatar', rarity: 'common', asset_url: '/play/avatars/capy_impacto_joinha.png', price_coins: 0, is_free: true, is_featured: true, is_active: true, sort_order: 2 },
  { id: 'capy-base', name: 'Capy Estudiosa', description: 'Pronta para qualquer desafio.', type: 'avatar', rarity: 'common', asset_url: '/play/avatars/3d/capy_base.png', price_coins: 0, is_free: true, is_featured: false, is_active: true, sort_order: 3 },
  { id: 'capy-3d-student', name: 'Capy Acadêmica', description: 'Uniforme impecável e foco total.', type: 'avatar', rarity: 'common', asset_url: '/play/avatars/3d/capy_3d_student.png', price_coins: 80, is_free: false, is_featured: true, is_active: true, sort_order: 4 },
  { id: 'capy-premade-happy', name: 'Capy Alegre', description: 'Comemorando cada acerto na arena!', type: 'avatar', rarity: 'common', asset_url: '/play/avatars/premade/capybara_happy.png', price_coins: 90, is_free: false, is_featured: false, is_active: true, sort_order: 5 },
  { id: 'capy-premade-student', name: 'Capy Colegial', description: 'Com lápis gigante pronto para anotar tudo.', type: 'avatar', rarity: 'common', asset_url: '/play/avatars/premade/capybara_student.png', price_coins: 100, is_free: false, is_featured: false, is_active: true, sort_order: 6 },
  { id: 'capy-premade-waving', name: 'Capy Amigável', description: 'Sempre pronta para fazer novos rivais nos duelos.', type: 'avatar', rarity: 'common', asset_url: '/play/avatars/premade/capybara_waving.png', price_coins: 110, is_free: false, is_featured: false, is_active: true, sort_order: 7 },
  { id: 'capy-premade-walking', name: 'Capy Aventureira', description: 'Mochila nas costas rumo ao topo do ranking.', type: 'avatar', rarity: 'common', asset_url: '/play/avatars/premade/capybara_walking.png', price_coins: 120, is_free: false, is_featured: false, is_active: true, sort_order: 8 },
  { id: 'capy-premade-sleeping', name: 'Capy Soneca', description: 'Recarregando as energias após a maratona de estudos.', type: 'avatar', rarity: 'common', asset_url: '/play/avatars/premade/capybara_sleeping.png', price_coins: 110, is_free: false, is_featured: false, is_active: true, sort_order: 9 },

  { id: 'capy-gamer', name: 'Capy Gamer', description: 'Headset ligado, reflexos no máximo!', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/3d/capy_gamer.png', price_coins: 150, is_free: false, is_featured: true, is_active: true, sort_order: 10 },
  { id: 'capy-premade-reading', name: 'Capy Leitora', description: 'Focada em interpretação de texto e literatura.', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/premade/capybara_reading.png', price_coins: 150, is_free: false, is_featured: false, is_active: true, sort_order: 11 },
  { id: 'capy-artist', name: 'Capy Artista', description: 'Criatividade sem limites.', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/3d/capy_artist.png', price_coins: 160, is_free: false, is_featured: false, is_active: true, sort_order: 12 },
  { id: 'capy-sporty', name: 'Capy Atleta', description: 'Energia e espírito de equipe.', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/3d/capy_sporty.png', price_coins: 160, is_free: false, is_featured: false, is_active: true, sort_order: 13 },
  { id: 'capy-premade-tongue', name: 'Capy Brincalhona', description: 'Descontraindo antes do próximo duelo ao vivo.', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/premade/capybara_tongue.png', price_coins: 160, is_free: false, is_featured: false, is_active: true, sort_order: 14 },
  { id: 'capy-premade-pointing', name: 'Capy Estratégica', description: 'Já descobriu qual alternativa é a correta!', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/premade/capybara_pointing.png', price_coins: 170, is_free: false, is_featured: false, is_active: true, sort_order: 15 },
  { id: 'capy-scientist', name: 'Capy Cientista', description: 'Mestre da química e dos experimentos.', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/3d/capy_scientist.png', price_coins: 180, is_free: false, is_featured: false, is_active: true, sort_order: 16 },
  { id: 'capy-explorer', name: 'Capy Exploradora', description: 'Pronta para desvendar a geografia.', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/3d/capy_explorer.png', price_coins: 180, is_free: false, is_featured: false, is_active: true, sort_order: 17 },
  { id: 'capy-premade-cheering', name: 'Capy Torcedora', description: 'Vibrando com cada combo da turma!', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/premade/capybara_cheering.png', price_coins: 180, is_free: false, is_featured: false, is_active: true, sort_order: 18 },
  { id: 'capy-premade-gamer', name: 'Capy Controle Pro', description: 'Mãos rápidas no joystick e nos poderes.', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/premade/capybara_gamer.png', price_coins: 190, is_free: false, is_featured: false, is_active: true, sort_order: 19 },
  { id: 'capy-premade-cool', name: 'Capy Estilosa', description: 'Óculos escuros e confiança de campeã.', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/premade/capybara_cool.png', price_coins: 200, is_free: false, is_featured: true, is_active: true, sort_order: 20 },

  { id: 'capy-3d-chef', name: 'Capy Chef', description: 'Cozinhando respostas perfeitas.', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_3d_chef.png', price_coins: 260, is_free: false, is_featured: false, is_active: true, sort_order: 21 },
  { id: 'capy-premade-love', name: 'Capy Apaixonada', description: 'Apaixonada por aprender coisas novas!', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/premade/capybara_love.png', price_coins: 260, is_free: false, is_featured: false, is_active: true, sort_order: 22 },
  { id: 'capy-premade-beach', name: 'Capy Verão', description: 'Clima leve até nos desafios mais difíceis.', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/premade/capybara_beach.png', price_coins: 270, is_free: false, is_featured: false, is_active: true, sort_order: 23 },
  { id: 'capy-3d-detective', name: 'Capy Detetive', description: 'Nenhuma pegadinha escapa dela.', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_3d_detective.png', price_coins: 280, is_free: false, is_featured: true, is_active: true, sort_order: 24 },
  { id: 'capy-3d-doctor', name: 'Capy Doutora', description: 'Especialista em ciências biológicas.', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_3d_doctor.png', price_coins: 280, is_free: false, is_featured: false, is_active: true, sort_order: 25 },
  { id: 'capy-premade-angry', name: 'Capy Determinada', description: 'Foco feroz para virar qualquer duelo!', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/premade/capybara_angry.png', price_coins: 290, is_free: false, is_featured: false, is_active: true, sort_order: 26 },
  { id: 'capy-3d-winter', name: 'Capy Inverno', description: 'Fria e calculista no cronômetro.', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_3d_winter.png', price_coins: 300, is_free: false, is_featured: false, is_active: true, sort_order: 27 },
  { id: 'capy-premade-cowboy', name: 'Capy Cowboy', description: 'O gatilho mais rápido do quiz.', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/premade/capybara_cowboy.png', price_coins: 310, is_free: false, is_featured: false, is_active: true, sort_order: 28 },
  { id: 'capy-3d-pilot', name: 'Capy Piloto', description: 'Velocidade máxima nos combos!', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_3d_pilot.png', price_coins: 320, is_free: false, is_featured: false, is_active: true, sort_order: 29 },
  { id: 'capy-3d-pirate', name: 'Capy Pirata', description: 'Em busca do tesouro de XP.', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_3d_pirate.png', price_coins: 340, is_free: false, is_featured: false, is_active: true, sort_order: 30 },

  { id: 'capy-3d-ninja', name: 'Capy Ninja', description: 'Responde em menos de 3 segundos!', type: 'avatar', rarity: 'legendary', asset_url: '/play/avatars/3d/capy_3d_ninja.png', price_coins: 500, is_free: false, is_featured: true, is_active: true, sort_order: 31 },
  { id: 'capy-3d-wizard', name: 'Capy Maga', description: 'Domina todos os poderes da arena.', type: 'avatar', rarity: 'legendary', asset_url: '/play/avatars/3d/capy_3d_wizard.png', price_coins: 550, is_free: false, is_featured: true, is_active: true, sort_order: 32 },
  { id: 'capy-3d-hero', name: 'Capy Super-Heroína', description: 'A lenda invencível da escola.', type: 'avatar', rarity: 'legendary', asset_url: '/play/avatars/3d/capy_3d_hero.png', price_coins: 650, is_free: false, is_featured: true, is_active: true, sort_order: 33 },
  { id: 'capy-3d-king', name: 'Capy Rei', description: 'Coroa reservada aos Grão-Mestres.', type: 'avatar', rarity: 'legendary', asset_url: '/play/avatars/3d/capy_3d_king.png', price_coins: 850, is_free: false, is_featured: true, is_active: true, sort_order: 34 },

  // ── FUNDOS (6 modelos) ───────────────────────────────────────────────────────
  { id: 'bg-blue-gradient', name: 'Fundo Céu Cósmico', description: 'Gradiente espacial azulado.', type: 'background', rarity: 'common', asset_url: '/play/avatars/bg/blue_gradient.svg', price_coins: 0, is_free: true, is_featured: false, is_active: true, sort_order: 40 },
  { id: 'bg-classroom', name: 'Sala de Aula', description: 'O ambiente clássico dos estudantes dedicados.', type: 'background', rarity: 'common', asset_url: '/play/avatars/bg/classroom.svg', price_coins: 120, is_free: false, is_featured: false, is_active: true, sort_order: 41 },
  { id: 'bg-emerald-forest', name: 'Floresta Esmeralda', description: 'Paisagem natural iluminada e serena.', type: 'background', rarity: 'rare', asset_url: '/play/avatars/bg/emerald_forest.svg', price_coins: 240, is_free: false, is_featured: false, is_active: true, sort_order: 42 },
  { id: 'bg-gold-sunset', name: 'Pôr do Sol Dourado', description: 'Brilho quente de final de tarde vitorioso.', type: 'background', rarity: 'rare', asset_url: '/play/avatars/bg/gold_sunset.svg', price_coins: 280, is_free: false, is_featured: false, is_active: true, sort_order: 43 },
  { id: 'bg-galaxy', name: 'Galáxia do Saber', description: 'Nebulosa profunda para mentes que exploram o infinito.', type: 'background', rarity: 'epic', asset_url: '/play/avatars/bg/galaxy.svg', price_coins: 360, is_free: false, is_featured: true, is_active: true, sort_order: 44 },
  { id: 'bg-neon-city', name: 'Cidade Neon', description: 'Luzes futuristas para os competidores mais modernos.', type: 'background', rarity: 'legendary', asset_url: '/play/avatars/bg/neon_city.svg', price_coins: 520, is_free: false, is_featured: true, is_active: true, sort_order: 45 },

  // ── BORDAS / MOLDURAS (5 modelos) ────────────────────────────────────────────
  { id: 'border-simple', name: 'Borda Neon Clássica', description: 'Moldura limpa para seu avatar.', type: 'border', rarity: 'common', asset_url: '/play/avatars/borders/simple.svg', price_coins: 0, is_free: true, is_featured: false, is_active: true, sort_order: 50 },
  { id: 'border-silver', name: 'Moldura de Prata', description: 'Acabamento metálico elegante e refinado.', type: 'border', rarity: 'rare', asset_url: '/play/avatars/borders/silver.svg', price_coins: 200, is_free: false, is_featured: false, is_active: true, sort_order: 51 },
  { id: 'border-gold', name: 'Moldura de Ouro', description: 'Brilhante e rara para grandes campeões.', type: 'border', rarity: 'epic', asset_url: '/play/avatars/borders/gold.svg', price_coins: 420, is_free: false, is_featured: true, is_active: true, sort_order: 52 },
  { id: 'border-cosmic', name: 'Moldura Cósmica', description: 'Aura dupla violeta e magenta vibrante.', type: 'border', rarity: 'epic', asset_url: '/play/avatars/borders/cosmic.svg', price_coins: 480, is_free: false, is_featured: false, is_active: true, sort_order: 53 },
  { id: 'border-diamond', name: 'Moldura Diamante', description: 'Cristalina e lendária — o ápice do estilo.', type: 'border', rarity: 'legendary', asset_url: '/play/avatars/borders/diamond.svg', price_coins: 780, is_free: false, is_featured: true, is_active: true, sort_order: 54 },

  // ── STICKERS / ADESIVOS (6 modelos) ──────────────────────────────────────────
  { id: 'sticker-lightning', name: 'Raio Relâmpago', description: 'Energia pura em cada questão.', type: 'sticker', rarity: 'common', asset_url: '/play/avatars/stickers/lightning.svg', price_coins: 75, is_free: false, is_featured: false, is_active: true, sort_order: 60 },
  { id: 'sticker-star', name: 'Estrela Dourada', description: 'Brilho especial no seu card.', type: 'sticker', rarity: 'rare', asset_url: '/play/avatars/stickers/star.svg', price_coins: 90, is_free: false, is_featured: false, is_active: true, sort_order: 61 },
  { id: 'sticker-rocket', name: 'Foguete do Conhecimento', description: 'Aprendizado na velocidade da luz!', type: 'sticker', rarity: 'rare', asset_url: '/play/avatars/stickers/rocket.svg', price_coins: 160, is_free: false, is_featured: false, is_active: true, sort_order: 62 },
  { id: 'sticker-medal', name: 'Medalha do Saber', description: 'Honraria dos estudantes mais dedicados.', type: 'sticker', rarity: 'rare', asset_url: '/play/avatars/stickers/medal.svg', price_coins: 220, is_free: false, is_featured: false, is_active: true, sort_order: 63 },
  { id: 'sticker-trophy', name: 'Troféu Arena', description: 'Símbolo de conquistas inesquecíveis.', type: 'sticker', rarity: 'epic', asset_url: '/play/avatars/stickers/trophy.svg', price_coins: 340, is_free: false, is_featured: false, is_active: true, sort_order: 64 },
  { id: 'sticker-crown', name: 'Coroa do Campeão', description: 'Reservada aos líderes do ranking.', type: 'sticker', rarity: 'legendary', asset_url: '/play/avatars/stickers/crown.svg', price_coins: 490, is_free: false, is_featured: true, is_active: true, sort_order: 65 },

  // ── COLEÇÃO EXTRA: CAPIVARAS (23 modelos) ────────────────────────────────────
  { id: 'capy-palhaco-baloes', name: 'Capy Palhaço dos Balões', description: 'Alegria e cores para animar a arena!', type: 'avatar', rarity: 'common', asset_url: '/play/avatars/3d/capy_palhaco_baloes.png', price_coins: 120, is_free: false, is_featured: false, is_active: true, sort_order: 101 },
  { id: 'capy-bombeiro', name: 'Capy Bombeiro', description: 'Sempre pronto para apagar qualquer dúvida.', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/3d/capy_bombeiro.png', price_coins: 180, is_free: false, is_featured: false, is_active: true, sort_order: 102 },
  { id: 'capy-xerife', name: 'Capy Xerife do Oeste', description: 'Laçando todas as respostas certas no duelo.', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/3d/capy_xerife.png', price_coins: 180, is_free: false, is_featured: false, is_active: true, sort_order: 103 },
  { id: 'capy-mestre-cuca', name: 'Capy Mestre-Cuca', description: 'Preparando a receita do 10 perfeito!', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/3d/capy_mestre_cuca.png', price_coins: 190, is_free: false, is_featured: false, is_active: true, sort_order: 104 },
  { id: 'capy-medico-plantao', name: 'Capy Plantão Médico', description: 'Diagnóstico preciso em cada questão.', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/3d/capy_medico_plantao.png', price_coins: 190, is_free: false, is_featured: false, is_active: true, sort_order: 105 },
  { id: 'capy-cientista-lab', name: 'Capy Cientista Lab', description: 'Fórmulas e reações brilhantes no laboratório.', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/3d/capy_cientista_lab.png', price_coins: 200, is_free: false, is_featured: false, is_active: true, sort_order: 106 },
  { id: 'capy-diretor-tv', name: 'Capy Diretor de Cinema', description: 'Luz, câmera, ação e ponto máximo no ranking!', type: 'avatar', rarity: 'rare', asset_url: '/play/avatars/3d/capy_diretor_tv.png', price_coins: 210, is_free: false, is_featured: true, is_active: true, sort_order: 107 },
  { id: 'capy-ferreiro', name: 'Capy Ferreiro Forjador', description: 'Forjando conhecimento no fogo da arena.', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_ferreiro.png', price_coins: 280, is_free: false, is_featured: false, is_active: true, sort_order: 108 },
  { id: 'capy-streamer-neon', name: 'Capy Streamer Neon', description: 'Setup RGB ligado para dominar os desafios.', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_streamer_neon.png', price_coins: 300, is_free: false, is_featured: true, is_active: true, sort_order: 109 },
  { id: 'capy-bobo-corte', name: 'Capy Bobo da Corte', description: 'Visual teatral cheio de truques e energia.', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_bobo_corte.png', price_coins: 310, is_free: false, is_featured: false, is_active: true, sort_order: 110 },
  { id: 'capy-capitao-pirata', name: 'Capy Capitão dos Mares', description: 'Com seu papagaio fiel em busca de tesouros!', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_capitao_pirata.png', price_coins: 320, is_free: false, is_featured: false, is_active: true, sort_order: 111 },
  { id: 'capy-corinthians', name: 'Capy Timão Alvinegra', description: 'Paixão alvinegra em campo dentro da arena!', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_corinthians.png', price_coins: 350, is_free: false, is_featured: true, is_active: true, sort_order: 112 },
  { id: 'capy-palmeiras', name: 'Capy Verdão Campeã', description: 'Garra alviverde rumo ao topo da tabela!', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_palmeiras.png', price_coins: 350, is_free: false, is_featured: true, is_active: true, sort_order: 113 },
  { id: 'capy-flamengo', name: 'Capy Mengão Rubro-Negra', description: 'Torcida vibrante em cada vitória!', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_flamengo.png', price_coins: 350, is_free: false, is_featured: true, is_active: true, sort_order: 114 },
  { id: 'capy-stitch', name: 'Capy Fantasia Espacial', description: 'Fofura intergaláctica com pelúcia companheira.', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_stitch.png', price_coins: 380, is_free: false, is_featured: true, is_active: true, sort_order: 115 },
  { id: 'capy-hellfire', name: 'Capy Caçadora Invertida', description: 'Pronta para desvendar mistérios de outra dimensão.', type: 'avatar', rarity: 'epic', asset_url: '/play/avatars/3d/capy_hellfire.png', price_coins: 390, is_free: false, is_featured: true, is_active: true, sort_order: 116 },
  { id: 'capy-astronauta', name: 'Capy Astronauta', description: 'Explorando as galáxias do conhecimento!', type: 'avatar', rarity: 'legendary', asset_url: '/play/avatars/3d/capy_astronauta.png', price_coins: 520, is_free: false, is_featured: true, is_active: true, sort_order: 117 },
  { id: 'capy-feiticeira', name: 'Capy Feiticeira Arcana', description: 'Cajado místico e feitiços de pura sabedoria.', type: 'avatar', rarity: 'legendary', asset_url: '/play/avatars/3d/capy_feiticeira.png', price_coins: 560, is_free: false, is_featured: true, is_active: true, sort_order: 118 },
  { id: 'capy-samurai', name: 'Capy Samurai Lendária', description: 'Honra, precisão e foco absoluto na batalha.', type: 'avatar', rarity: 'legendary', asset_url: '/play/avatars/3d/capy_samurai.png', price_coins: 600, is_free: false, is_featured: true, is_active: true, sort_order: 119 },
  { id: 'capy-guardiao', name: 'Capy Guardião Noturno', description: 'Capa e armadura para proteger sua liderança.', type: 'avatar', rarity: 'legendary', asset_url: '/play/avatars/3d/capy_guardiao.png', price_coins: 640, is_free: false, is_featured: false, is_active: true, sort_order: 120 },
  { id: 'capy-monarca', name: 'Capy Monarca Dourado', description: 'Espada erguida e manto real de campeão.', type: 'avatar', rarity: 'legendary', asset_url: '/play/avatars/3d/capy_monarca.png', price_coins: 720, is_free: false, is_featured: false, is_active: true, sort_order: 121 },
  { id: 'capy-imperador', name: 'Capy Imperador Real', description: 'Cetro e coroa de ouro da realeza Impacto.', type: 'avatar', rarity: 'legendary', asset_url: '/play/avatars/3d/capy_imperador.png', price_coins: 780, is_free: false, is_featured: false, is_active: true, sort_order: 122 },
  { id: 'capy-piloto-lenda', name: 'Capy Piloto Lendário', description: 'Capacete amarelo e velocidade histórica nas pistas!', type: 'avatar', rarity: 'legendary', asset_url: '/play/avatars/3d/capy_piloto_lenda.png', price_coins: 850, is_free: false, is_featured: true, is_active: true, sort_order: 123 },

  // ── COLEÇÃO EXTRA: FUNDOS (13 modelos) ───────────────────────────────────────
  { id: 'bg-praia-tropical', name: 'Praia Tropical', description: 'Ondas calmas e areia clara para estudar em paz.', type: 'background', rarity: 'common', asset_url: '/play/avatars/bg/tropical_beach.jpg', price_coins: 130, is_free: false, is_featured: false, is_active: true, sort_order: 140 },
  { id: 'bg-campo-verde', name: 'Campo ao Amanhecer', description: 'Paisagem serena de fazenda e ar puro.', type: 'background', rarity: 'common', asset_url: '/play/avatars/bg/countryside_dawn.jpg', price_coins: 140, is_free: false, is_featured: false, is_active: true, sort_order: 141 },
  { id: 'bg-vila-colorida', name: 'Vila Colorida', description: 'Casinhas vibrantes sob o céu ensolarado.', type: 'background', rarity: 'common', asset_url: '/play/avatars/bg/colorful_village.jpg', price_coins: 150, is_free: false, is_featured: false, is_active: true, sort_order: 142 },
  { id: 'bg-bolhas-pastel', name: 'Brilho Pastel', description: 'Gradiente suave com esferas translúcidas.', type: 'background', rarity: 'rare', asset_url: '/play/avatars/bg/pastel_bubbles.jpg', price_coins: 210, is_free: false, is_featured: false, is_active: true, sort_order: 143 },
  { id: 'bg-gramado-futebol', name: 'Arena do Gramado', description: 'Campo pronto para os grandes clássicos!', type: 'background', rarity: 'rare', asset_url: '/play/avatars/bg/soccer_pitch.jpg', price_coins: 220, is_free: false, is_featured: false, is_active: true, sort_order: 144 },
  { id: 'bg-praia-entardecer', name: 'Entardecer no Mar', description: 'Sol dourado refletindo sobre as ondas.', type: 'background', rarity: 'rare', asset_url: '/play/avatars/bg/ocean_sunset.jpg', price_coins: 240, is_free: false, is_featured: false, is_active: true, sort_order: 145 },
  { id: 'bg-mundo-blocos', name: 'Mundo em Blocos', description: 'Paisagem voxel cheia de aventura.', type: 'background', rarity: 'rare', asset_url: '/play/avatars/bg/voxel_world.jpg', price_coins: 260, is_free: false, is_featured: true, is_active: true, sort_order: 146 },
  { id: 'bg-arena-futurista', name: 'Palco Futurista', description: 'Pódio luminoso para destacar sua capivara.', type: 'background', rarity: 'rare', asset_url: '/play/avatars/bg/futuristic_stage.jpg', price_coins: 270, is_free: false, is_featured: false, is_active: true, sort_order: 147 },
  { id: 'bg-rede-neural', name: 'Mente Digital', description: 'Holograma brilhante de pura inteligência.', type: 'background', rarity: 'epic', asset_url: '/play/avatars/bg/digital_mind.jpg', price_coins: 350, is_free: false, is_featured: true, is_active: true, sort_order: 148 },
  { id: 'bg-grade-cyber', name: 'Grade Cibernética', description: 'Feixes roxos e cianos de alta tecnologia.', type: 'background', rarity: 'epic', asset_url: '/play/avatars/bg/cyber_grid.jpg', price_coins: 370, is_free: false, is_featured: false, is_active: true, sort_order: 149 },
  { id: 'bg-quarto-gamer', name: 'Quarto Gamer Neon', description: 'Luzes neon e setup completo para virar o jogo.', type: 'background', rarity: 'epic', asset_url: '/play/avatars/bg/gamer_room.jpg', price_coins: 400, is_free: false, is_featured: true, is_active: true, sort_order: 150 },
  { id: 'bg-cristais-rubi', name: 'Mosaico de Rubi', description: 'Facetas preciosas de rubi e âmbar brilhante.', type: 'background', rarity: 'legendary', asset_url: '/play/avatars/bg/ruby_mosaic.jpg', price_coins: 490, is_free: false, is_featured: false, is_active: true, sort_order: 151 },
  { id: 'bg-cyber-matrix', name: 'Núcleo Cyber Neon', description: 'Energia futurista extrema para veteranos.', type: 'background', rarity: 'legendary', asset_url: '/play/avatars/bg/cyber_matrix.jpg', price_coins: 550, is_free: false, is_featured: true, is_active: true, sort_order: 152 },

  // ── COLEÇÃO EXTRA: MOLDURAS (5 modelos) ──────────────────────────────────────
  { id: 'border-aco-ciber', name: 'Moldura Aço Cibernético', description: 'Estrutura metálica com luzes ciano de precisão.', type: 'border', rarity: 'rare', asset_url: '/play/avatars/borders/cyber_steel.png', price_coins: 260, is_free: false, is_featured: false, is_active: true, sort_order: 160 },
  { id: 'border-neon-prisma', name: 'Moldura Prisma Neon', description: 'Contorno futurista com brilho azul e violeta.', type: 'border', rarity: 'epic', asset_url: '/play/avatars/borders/cyber_prism.png', price_coins: 440, is_free: false, is_featured: true, is_active: true, sort_order: 161 },
  { id: 'border-realeza-safira', name: 'Moldura Realeza Safira', description: 'Colunas douradas cravejadas com joias azuis.', type: 'border', rarity: 'epic', asset_url: '/play/avatars/borders/royal_sapphire.png', price_coins: 490, is_free: false, is_featured: true, is_active: true, sort_order: 162 },
  { id: 'border-dragao-arcano', name: 'Moldura Cristais Arcanos', description: 'Ornamentos dourados envoltos em energia mística.', type: 'border', rarity: 'legendary', asset_url: '/play/avatars/borders/arcane_crystal.png', price_coins: 690, is_free: false, is_featured: true, is_active: true, sort_order: 163 },
  { id: 'border-gelo-fogo', name: 'Moldura Gelo & Fogo', description: 'Fusão elemental extrema de chamas e cristal azul.', type: 'border', rarity: 'legendary', asset_url: '/play/avatars/borders/ice_fire.png', price_coins: 790, is_free: false, is_featured: true, is_active: true, sort_order: 164 },

  // ── COLEÇÃO EXTRA: STICKERS (27 modelos) ─────────────────────────────────────
  { id: 'sticker-curativo-x', name: 'Curativo Duplo', description: 'Recuperando o fôlego após uma questão difícil!', type: 'sticker', rarity: 'common', asset_url: '/play/avatars/stickers/bandaid_cross.png', price_coins: 75, is_free: false, is_featured: false, is_active: true, sort_order: 170 },
  { id: 'sticker-coracao-curado', name: 'Coração Blindado', description: 'Nada abala sua confiança na prova.', type: 'sticker', rarity: 'common', asset_url: '/play/avatars/stickers/heart_bandaid.png', price_coins: 85, is_free: false, is_featured: false, is_active: true, sort_order: 171 },
  { id: 'sticker-bomba', name: 'Bomba Relâmpago', description: 'Explosão de pontos no momento certo!', type: 'sticker', rarity: 'common', asset_url: '/play/avatars/stickers/bomb.png', price_coins: 90, is_free: false, is_featured: false, is_active: true, sort_order: 172 },
  { id: 'sticker-headset', name: 'Headset Pro', description: 'Concentração total no áudio da arena.', type: 'sticker', rarity: 'common', asset_url: '/play/avatars/stickers/headset.png', price_coins: 95, is_free: false, is_featured: false, is_active: true, sort_order: 173 },
  { id: 'sticker-alvo', name: 'Na Mosca', description: 'Mira certeira na alternativa correta.', type: 'sticker', rarity: 'common', asset_url: '/play/avatars/stickers/bullseye.png', price_coins: 100, is_free: false, is_featured: false, is_active: true, sort_order: 174 },
  { id: 'sticker-bau-pixel', name: 'Baú de Tesouro', description: 'Recompensa desbloqueada com sucesso!', type: 'sticker', rarity: 'common', asset_url: '/play/avatars/stickers/pixel_chest.png', price_coins: 110, is_free: false, is_featured: false, is_active: true, sort_order: 175 },
  { id: 'sticker-diamante', name: 'Diamante Brilhante', description: 'Raro e valioso como suas melhores notas.', type: 'sticker', rarity: 'rare', asset_url: '/play/avatars/stickers/diamond.png', price_coins: 140, is_free: false, is_featured: false, is_active: true, sort_order: 176 },
  { id: 'sticker-trofeu-ouro', name: 'Taça da Vitória', description: 'Para quem sempre briga pelo pódio.', type: 'sticker', rarity: 'rare', asset_url: '/play/avatars/stickers/gold_cup.png', price_coins: 160, is_free: false, is_featured: false, is_active: true, sort_order: 177 },
  { id: 'sticker-trofeu-coracao', name: 'Troféu Paixão', description: 'Conquista especial de quem ama aprender.', type: 'sticker', rarity: 'rare', asset_url: '/play/avatars/stickers/heart_cup.png', price_coins: 170, is_free: false, is_featured: false, is_active: true, sort_order: 178 },
  { id: 'sticker-escudo-pixel', name: 'Escudo Coração Pixel', description: 'Vida extra no estilo retrô!', type: 'sticker', rarity: 'rare', asset_url: '/play/avatars/stickers/pixel_heart_shield.png', price_coins: 180, is_free: false, is_featured: false, is_active: true, sort_order: 179 },
  { id: 'sticker-hexa-alvo', name: 'Radar Tático', description: 'Precisão cibernética em cada jogada.', type: 'sticker', rarity: 'rare', asset_url: '/play/avatars/stickers/cyber_target_hex.png', price_coins: 190, is_free: false, is_featured: false, is_active: true, sort_order: 180 },
  { id: 'sticker-foguete-emblema', name: 'Foguete Orbital', description: 'Decolando rumo ao topo do placar.', type: 'sticker', rarity: 'rare', asset_url: '/play/avatars/stickers/cosmic_rocket.png', price_coins: 210, is_free: false, is_featured: false, is_active: true, sort_order: 181 },
  { id: 'sticker-gg', name: 'GG! Vitória', description: 'Fim de partida com estilo de campeão!', type: 'sticker', rarity: 'rare', asset_url: '/play/avatars/stickers/badge_gg.png', price_coins: 220, is_free: false, is_featured: true, is_active: true, sort_order: 182 },
  { id: 'sticker-modo-turbo', name: 'Modo Turbo', description: 'Velocidade máxima no cronômetro!', type: 'sticker', rarity: 'rare', asset_url: '/play/avatars/stickers/badge_modo_turbo.png', price_coins: 230, is_free: false, is_featured: true, is_active: true, sort_order: 183 },
  { id: 'sticker-expert', name: 'Selo Expert', description: 'Acertos consecutivos de alto nível.', type: 'sticker', rarity: 'epic', asset_url: '/play/avatars/stickers/badge_expert.png', price_coins: 280, is_free: false, is_featured: false, is_active: true, sort_order: 184 },
  { id: 'sticker-genio', name: 'Selo Gênio', description: 'Ideias brilhantes na ponta da língua!', type: 'sticker', rarity: 'epic', asset_url: '/play/avatars/stickers/badge_genio.png', price_coins: 300, is_free: false, is_featured: true, is_active: true, sort_order: 185 },
  { id: 'sticker-coroa-controle', name: 'Coroa Gamer', description: 'Domínio absoluto do controle da partida.', type: 'sticker', rarity: 'epic', asset_url: '/play/avatars/stickers/crown_controller.png', price_coins: 310, is_free: false, is_featured: false, is_active: true, sort_order: 186 },
  { id: 'sticker-caveira-rei', name: 'Caveira Real', description: 'Oponente destemido em qualquer duelo.', type: 'sticker', rarity: 'epic', asset_url: '/play/avatars/stickers/crown_skull.png', price_coins: 320, is_free: false, is_featured: false, is_active: true, sort_order: 187 },
  { id: 'sticker-elite', name: 'Insígnia Elite', description: 'Três estrelas reservadas aos melhores.', type: 'sticker', rarity: 'epic', asset_url: '/play/avatars/stickers/badge_elite.png', price_coins: 340, is_free: false, is_featured: false, is_active: true, sort_order: 188 },
  { id: 'sticker-epico', name: 'Emblema Épico', description: 'Chamas de determinação na arena.', type: 'sticker', rarity: 'epic', asset_url: '/play/avatars/stickers/badge_epico.png', price_coins: 360, is_free: false, is_featured: false, is_active: true, sort_order: 189 },
  { id: 'sticker-dominador', name: 'Selo Dominador', description: 'Força máxima para liderar o ranking.', type: 'sticker', rarity: 'epic', asset_url: '/play/avatars/stickers/badge_dominador.png', price_coins: 370, is_free: false, is_featured: false, is_active: true, sort_order: 190 },
  { id: 'sticker-imbativel', name: 'Escudo Imbatível', description: 'Defesa inabalável nas rodadas decisivas.', type: 'sticker', rarity: 'epic', asset_url: '/play/avatars/stickers/badge_imbativel.png', price_coins: 380, is_free: false, is_featured: false, is_active: true, sort_order: 191 },
  { id: 'sticker-invencivel', name: 'Cristal Invencível', description: 'Frieza e precisão que ninguém supera.', type: 'sticker', rarity: 'epic', asset_url: '/play/avatars/stickers/badge_invencivel.png', price_coins: 390, is_free: false, is_featured: false, is_active: true, sort_order: 192 },
  { id: 'sticker-mestre', name: 'Grão-Mestre Arcano', description: 'Sabedoria suprema nos livros e feitiços.', type: 'sticker', rarity: 'legendary', asset_url: '/play/avatars/stickers/badge_mestre.png', price_coins: 450, is_free: false, is_featured: true, is_active: true, sort_order: 193 },
  { id: 'sticker-lenda', name: 'Título Lenda', description: 'Seu nome gravado na história do Play!', type: 'sticker', rarity: 'legendary', asset_url: '/play/avatars/stickers/badge_lenda.png', price_coins: 480, is_free: false, is_featured: true, is_active: true, sort_order: 194 },
  { id: 'sticker-lendario', name: 'Espada Lendária', description: 'Glória alada para os maiores competidores.', type: 'sticker', rarity: 'legendary', asset_url: '/play/avatars/stickers/badge_lendario.png', price_coins: 520, is_free: false, is_featured: true, is_active: true, sort_order: 195 },
  { id: 'sticker-supremo', name: 'Coroa Suprema', description: 'O título máximo de soberania na escola!', type: 'sticker', rarity: 'legendary', asset_url: '/play/avatars/stickers/badge_supremo.png', price_coins: 580, is_free: false, is_featured: true, is_active: true, sort_order: 196 },
]

export const IMPACTO_PLAY_SHOP_SEED_STATE_KEY = 'impacto_play_shop_seed_state_v1'

export const BUILTIN_PLAY_SHOP_ASSETS: Array<{
  type: 'avatar' | 'background' | 'border' | 'sticker'
  label: string
  url: string
}> = [
  ...PLAY_AVATAR_CATALOG_SEEDS.map(s => ({
    type: s.type,
    label: s.name,
    url: s.asset_url,
  })),
  { type: 'avatar', label: 'Capy Clássica Base', url: '/play/avatars/default-capybara.png' },
  { type: 'avatar', label: 'Base Clara', url: '/play/avatars/base/light.png' },
  { type: 'avatar', label: 'Base Escura', url: '/play/avatars/base/dark.png' },
]

const SEED_ID_SET = new Set(PLAY_AVATAR_CATALOG_SEEDS.map(s => s.id))

interface ShopSeedState {
  deletedSeedIds: string[]
}

async function readShopSeedState(sb: any): Promise<ShopSeedState> {
  try {
    const { data } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', IMPACTO_PLAY_SHOP_SEED_STATE_KEY)
      .maybeSingle()
    const raw = data?.valor
    const deleted = Array.isArray(raw?.deletedSeedIds)
      ? raw.deletedSeedIds.map((id: unknown) => String(id)).filter((id: string) => SEED_ID_SET.has(id))
      : []
    return { deletedSeedIds: Array.from(new Set(deleted)) }
  } catch {
    return { deletedSeedIds: [] }
  }
}

async function writeShopSeedState(sb: any, state: ShopSeedState): Promise<void> {
  await sb.from('configuracoes').upsert(
    {
      chave: IMPACTO_PLAY_SHOP_SEED_STATE_KEY,
      valor: {
        deletedSeedIds: Array.from(new Set(state.deletedSeedIds.filter(id => SEED_ID_SET.has(id)))),
      },
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'chave' }
  )
}

export async function markSeedItemsDeleted(sb: any, itemIds: string[]): Promise<void> {
  const seedIds = itemIds.filter(id => SEED_ID_SET.has(id))
  if (seedIds.length === 0) return
  const cur = await readShopSeedState(sb)
  const merged = Array.from(new Set([...cur.deletedSeedIds, ...seedIds]))
  await writeShopSeedState(sb, { deletedSeedIds: merged })
}

let catalogSeedDone = false
let inflightCatalogSeed: Promise<void> | null = null

export async function ensurePlayAvatarCatalogSeeded(sb: any): Promise<void> {
  if (catalogSeedDone) return
  if (inflightCatalogSeed) return inflightCatalogSeed

  inflightCatalogSeed = (async () => {
    try {
      const [{ data: existingRows }, seedState] = await Promise.all([
        sb.from('play_avatar_catalog').select('id'),
        readShopSeedState(sb),
      ])
      const existingIds = new Set((existingRows || []).map((r: any) => String(r.id)))
      const deletedIds = new Set(seedState.deletedSeedIds)
      const missing = PLAY_AVATAR_CATALOG_SEEDS.filter(
        item => !existingIds.has(item.id) && !deletedIds.has(item.id)
      )
      if (missing.length > 0) {
        const { error } = await sb
          .from('play_avatar_catalog')
          .upsert(missing, { onConflict: 'id', ignoreDuplicates: true })
        if (error) console.warn('[impacto-play] avatar catalog seed warning:', error.message)
      }
      catalogSeedDone = true
    } catch (err) {
      console.warn('[impacto-play] ensurePlayAvatarCatalogSeeded failed:', err)
    } finally {
      inflightCatalogSeed = null
    }
  })()

  return inflightCatalogSeed
}

export async function restoreDefaultShopCatalog(sb: any): Promise<{ restoredCount: number }> {
  await writeShopSeedState(sb, { deletedSeedIds: [] })
  const { data: existingRows } = await sb.from('play_avatar_catalog').select('id')
  const existingIds = new Set((existingRows || []).map((r: any) => String(r.id)))
  const missing = PLAY_AVATAR_CATALOG_SEEDS.filter(item => !existingIds.has(item.id))
  if (missing.length > 0) {
    const { error } = await sb
      .from('play_avatar_catalog')
      .upsert(missing, { onConflict: 'id', ignoreDuplicates: true })
    if (error) throw new Error(error.message || 'Falha ao restaurar itens padrão da loja.')
  }
  catalogSeedDone = true
  return { restoredCount: missing.length }
}

export type GeoTipCategoryId =
  | 'bussola'
  | 'idiomas'
  | 'placas'
  | 'clima'
  | 'vegetacao'
  | 'infraestrutura'
  | 'brasil'
  | 'metodo'

export type GeoTipLevel = 'essencial' | 'intermediario' | 'pro'

export type GeoTipVisualKind =
  | 'sun_compass'
  | 'driving_side'
  | 'license_plates'
  | 'road_lines'
  | 'warning_signs'
  | 'utility_poles'
  | 'bollards'
  | 'soil_palette'
  | 'script_grid'
  | 'arch_palette'
  | 'br_highways'

export interface GeoTipCategoryMeta {
  id: GeoTipCategoryId
  title: string
  shortTitle: string
  subtitle: string
  emoji: string
  summary: string
  accentText: string
  accentBorder: string
  accentBg: string
  pillActive: string
  glowRgba: string
}

export interface GeoTipExample {
  label: string
  region: string
  note?: string
}

export interface GeoTipItem {
  id: string
  categoryId: GeoTipCategoryId
  title: string
  level: GeoTipLevel
  emoji: string
  signalBadge: string
  summary: string
  howToSpot: string[]
  examples: GeoTipExample[]
  watchOut?: string
  visualKind?: GeoTipVisualKind
  keywords: string[]
}

export interface CompassSimulatorMode {
  id: 'sul' | 'norte' | 'pino'
  label: string
  shortLabel: string
  sunDirectionDeg: number
  sunLabel: string
  shadowLabel: string
  hemisphere: string
  confidence: string
  explanation: string
  countries: string[]
  accentClass: string
  ringColor: string
}

export interface MagicScriptItem {
  id: string
  glyphs: string
  name: string
  region: string
  sampleWord: string
  tip: string
  accent: string
}

export interface BrazilDddGroup {
  id: 'sudeste' | 'sul' | 'centro-oeste' | 'nordeste' | 'norte'
  region: string
  emoji: string
  accentClass: string
  states: {
    uf: string
    name: string
    ddds: string[]
    highlight?: string
  }[]
}

export interface SixtySecondStep {
  step: number
  timeWindow: string
  title: string
  emoji: string
  focus: string
  checks: string[]
  accentBorder: string
  accentText: string
}

export interface DetectiveQuizQuestion {
  id: string
  clueTitle: string
  clueScenario: string
  clueBadges: string[]
  options: string[]
  correctIndex: number
  explanation: string
  categoryId: GeoTipCategoryId
}

export const GEO_TIP_LEVEL_META: Record<
  GeoTipLevel,
  { label: string; badgeClass: string }
> = {
  essencial: {
    label: 'Essencial',
    badgeClass: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200',
  },
  intermediario: {
    label: 'Intermediário',
    badgeClass: 'bg-sky-500/20 border-sky-400/45 text-sky-200',
  },
  pro: {
    label: 'Pro',
    badgeClass: 'bg-violet-500/20 border-violet-400/50 text-violet-200',
  },
}

export const GEO_TIP_CATEGORIES: readonly GeoTipCategoryMeta[] = [
  {
    id: 'bussola',
    title: 'Bússola & Posição do Sol',
    shortTitle: 'Bússola & Sol',
    subtitle: 'Hemisfério Norte ou Sul em segundos',
    emoji: '🧭',
    summary: 'Olhar para o céu e para as sombras é o atalho mais rápido para cortar metade do planeta logo no primeiro instante.',
    accentText: 'text-amber-300',
    accentBorder: 'border-amber-400/40',
    accentBg: 'from-amber-950/55 via-slate-900/90 to-slate-950/95',
    pillActive: 'bg-amber-500/25 border-amber-400/65 text-amber-100',
    glowRgba: 'rgba(245,158,11,0.3)',
  },
  {
    id: 'idiomas',
    title: 'Idiomas, Alfabetos & Domínios',
    shortTitle: 'Idiomas',
    subtitle: 'Letras únicas, escritas e sites (.br, .fr, .za)',
    emoji: '🔤',
    summary: 'Uma única letra especial em um outdoor ou endereço de loja já revela o país — mesmo sem falar o idioma.',
    accentText: 'text-cyan-300',
    accentBorder: 'border-cyan-400/40',
    accentBg: 'from-cyan-950/55 via-slate-900/90 to-slate-950/95',
    pillActive: 'bg-cyan-500/25 border-cyan-400/65 text-cyan-100',
    glowRgba: 'rgba(34,211,238,0.3)',
  },
  {
    id: 'placas',
    title: 'Trânsito, Placas & Sinalização',
    shortTitle: 'Placas & Vias',
    subtitle: 'Mão de direção, placas de carro e faixas',
    emoji: '🚦',
    summary: 'O asfalto e os carros nunca mentem: cor da faixa central, formato das placas e lado da mão de direção eliminam dezenas de países.',
    accentText: 'text-rose-300',
    accentBorder: 'border-rose-400/40',
    accentBg: 'from-rose-950/50 via-slate-900/90 to-slate-950/95',
    pillActive: 'bg-rose-500/25 border-rose-400/65 text-rose-100',
    glowRgba: 'rgba(244,63,94,0.28)',
  },
  {
    id: 'clima',
    title: 'Climas, Relevo & Solo',
    shortTitle: 'Clima & Solo',
    subtitle: 'Terra vermelha, tundra, desertos e relevo',
    emoji: '🌦️',
    summary: 'Cor do solo, umidade no ar, nuvens baixas e perfil das montanhas apontam a zona climática e reduzem muito a área de busca.',
    accentText: 'text-sky-300',
    accentBorder: 'border-sky-400/40',
    accentBg: 'from-sky-950/55 via-slate-900/90 to-slate-950/95',
    pillActive: 'bg-sky-500/25 border-sky-400/65 text-sky-100',
    glowRgba: 'rgba(56,189,248,0.3)',
  },
  {
    id: 'vegetacao',
    title: 'Vegetação & Biomas',
    shortTitle: 'Vegetação',
    subtitle: 'Bétulas, araucárias, eucaliptos e cactos',
    emoji: '🌿',
    summary: 'Árvores são assinaturas naturais: mesmo numa estrada vazia sem nenhuma placa, a flora revela o continente e até a latitude.',
    accentText: 'text-emerald-300',
    accentBorder: 'border-emerald-400/40',
    accentBg: 'from-emerald-950/55 via-slate-900/90 to-slate-950/95',
    pillActive: 'bg-emerald-500/25 border-emerald-400/65 text-emerald-100',
    glowRgba: 'rgba(16,185,129,0.3)',
  },
  {
    id: 'infraestrutura',
    title: 'Infraestrutura, Postes & Arquitetura',
    shortTitle: 'Postes & Casas',
    subtitle: 'Postes, balizadores, telhados e muros',
    emoji: '🏗️',
    summary: 'Cada país constrói postes de luz, balizadores de estrada e telhados do próprio jeito. É o segredo dos jogadores avançados.',
    accentText: 'text-violet-300',
    accentBorder: 'border-violet-400/40',
    accentBg: 'from-violet-950/55 via-slate-900/90 to-slate-950/95',
    pillActive: 'bg-violet-500/25 border-violet-400/65 text-violet-100',
    glowRgba: 'rgba(139,92,246,0.3)',
  },
  {
    id: 'brasil',
    title: 'Brasil & DDDs',
    shortTitle: 'Brasil & DDDs',
    subtitle: 'Códigos telefônicos, rodovias e biomas',
    emoji: '🇧🇷',
    summary: 'Um telefone pintado no muro ou uma placa BR- transforma um país gigante em uma região exata em poucos segundos.',
    accentText: 'text-lime-300',
    accentBorder: 'border-lime-400/40',
    accentBg: 'from-emerald-950/60 via-slate-900/90 to-slate-950/95',
    pillActive: 'bg-lime-500/25 border-lime-400/65 text-lime-100',
    glowRgba: 'rgba(132,204,22,0.28)',
  },
  {
    id: 'metodo',
    title: 'Método dos 60 Segundos',
    shortTitle: 'Método 60s',
    subtitle: 'Roteiro mental para acertar sem entrar em pânico',
    emoji: '⏱️',
    summary: 'Organize sua análise em 5 passos rápidos para unir todas as pistas e cravar o pino bem perto do alvo.',
    accentText: 'text-fuchsia-300',
    accentBorder: 'border-fuchsia-400/40',
    accentBg: 'from-fuchsia-950/50 via-slate-900/90 to-slate-950/95',
    pillActive: 'bg-fuchsia-500/25 border-fuchsia-400/65 text-fuchsia-100',
    glowRgba: 'rgba(217,70,239,0.28)',
  },
] as const

export const GEO_TIPS: readonly GeoTipItem[] = [
  // 1. BÚSSOLA & SOL
  {
    id: 'sol-regra-ouro',
    categoryId: 'bussola',
    title: 'Regra de Ouro do Sol na Bússola',
    level: 'essencial',
    emoji: '☀️',
    signalBadge: 'Hemisfério',
    summary: 'Se o Sol está mais ao Sul (ponta vermelha para baixo/trás), você está no Hemisfério Norte. Se está mais ao Norte, você está no Hemisfério Sul.',
    howToSpot: [
      'Gire a câmera até encontrar o brilho mais forte no céu e cheque a bússola no topo.',
      'Sol claramente no quadrante Sul (S/SE/SO) → Europa, EUA, Canadá, Japão, Rússia.',
      'Sol claramente no quadrante Norte (N/NE/NO) → Brasil (Centro-Sul), Argentina, Chile, Austrália, África do Sul.',
    ],
    examples: [
      { label: 'Sol a Sul (S)', region: 'Hemisfério Norte', note: 'França, Canadá, Alemanha, EUA, Coreia do Sul' },
      { label: 'Sol a Norte (N)', region: 'Hemisfério Sul', note: 'Austrália, Nova Zelândia, África do Sul, Argentina' },
    ],
    watchOut: 'Ao nascer (Leste) ou pôr do sol (Oeste), o ângulo pode parecer neutro. Prefira confirmar também com sombras ou placas.',
    visualKind: 'sun_compass',
    keywords: ['sol', 'bussola', 'bússola', 'hemisferio', 'hemisfério', 'norte', 'sul', 'sombra'],
  },
  {
    id: 'faixa-tropical-excecao',
    categoryId: 'bussola',
    title: 'A Exceção da Faixa Tropical',
    level: 'intermediario',
    emoji: '🌐',
    signalBadge: 'Entre os Trópicos',
    summary: 'Perto da Linha do Equador (entre Trópico de Câncer e Capricórnio), o Sol pode ficar tanto ao Norte quanto ao Sul dependendo da época do ano.',
    howToSpot: [
      'Sol bem alto no céu (sombras minúsculas bem embaixo dos objetos) indica baixa latitude.',
      'Se a vegetação é muito tropical (palmeiras, solo úmido) e o sol está quase a pino, não confie 100% só no sol.',
    ],
    examples: [
      { label: 'Norte do Brasil & Amazônia', region: 'Próximo ao Equador', note: 'Sol pode aparecer ligeiramente ao Norte ou Sul.' },
      { label: 'Indonésia, Malásia e Singapura', region: 'Sudeste Asiático', note: 'Use arquitetura, placas e mão inglesa junto.' },
      { label: 'Colômbia, Equador e Quênia', region: 'Linha Equatorial', note: 'Verifique cores de placas e solo vulcânico.' },
    ],
    watchOut: 'No Nordeste do Brasil ou no México Central, a estação do ano pode inverter momentaneamente o lado do sol.',
    keywords: ['equador', 'tropico', 'trópico', 'tropical', 'pino', 'estacao', 'estação', 'sol'],
  },
  {
    id: 'sombras-e-luz',
    categoryId: 'bussola',
    title: 'Truque das Sombras no Chão',
    level: 'essencial',
    emoji: '🌗',
    signalBadge: 'Céu Nublado',
    summary: 'Mesmo quando o sol está encoberto por nuvens ou prédios, a sombra das árvores, postes e carros revela de que lado ele está.',
    howToSpot: [
      'A sombra aponta sempre para o lado OPOSTO ao sol.',
      'Sombra apontando para o Norte (N) → o sol está ao Sul (provável Hemisfério Norte).',
      'Sombra apontando para o Sul (S) → o sol está ao Norte (provável Hemisfério Sul).',
    ],
    examples: [
      { label: 'Sombras muito longas', region: 'Altas Latitudes', note: 'Escandinávia, Canadá, Patagônia ou fim de tarde.' },
      { label: 'Sombras curtas embaixo do carro', region: 'Perto dos Trópicos ou meio-dia', note: 'Combine com vegetação e clima.' },
    ],
    keywords: ['sombra', 'sombras', 'nublado', 'poste', 'arvore', 'árvore', 'norte', 'sul'],
  },
  {
    id: 'antenas-parabolicas',
    categoryId: 'bussola',
    title: 'Antenas Parabólicas Apontam para o Equador',
    level: 'pro',
    emoji: '📡',
    signalBadge: 'Satélite',
    summary: 'Satélites geoestacionários ficam sobre a Linha do Equador: por isso antenas residenciais inclinam em direção a ele.',
    howToSpot: [
      'Se a maioria das antenas parabólicas em telhados aponta para o Sul → você provavelmente está no Hemisfério Norte.',
      'Se apontam para o Norte → você provavelmente está no Hemisfério Sul.',
      'Em países muito próximos ao Equador, as antenas ficam quase viradas direto para cima.',
    ],
    examples: [
      { label: 'Antenas viradas para o Sul', region: 'Europa, EUA, Japão, Turquia' },
      { label: 'Antenas viradas para o Norte', region: 'Sul do Brasil, Chile, Argentina, Austrália' },
    ],
    watchOut: 'Confira várias casas da mesma rua — uma única antena pode estar mirando um satélite de TV diferente.',
    keywords: ['antena', 'parabolica', 'parabólica', 'satelite', 'satélite', 'equador', 'telhado'],
  },

  // 2. IDIOMAS, ALFABETOS & DOMÍNIOS
  {
    id: 'alfabetos-instantaneos',
    categoryId: 'idiomas',
    title: 'Alfabetos que Entregam a Região na Hora',
    level: 'essencial',
    emoji: '🗺️',
    signalBadge: 'Escrita Não Latina',
    summary: 'Diferenciar 6 alfabetos não latinos elimina continentes inteiros em menos de 3 segundos.',
    howToSpot: [
      'Cirílico (Д, Ж, Я, П) → Rússia, Ucrânia, Bulgária, Sérvia, Mongólia, Cazaquistão.',
      'Hangul (círculos e traços geométricos: 한, 국, 어) → Coreia do Sul.',
      'Japonês mistura kanjis complexos com traços redondos simples (の, を, あ, い).',
      'Chinês tem blocos densos sem círculos e sem hiragana → Taiwan, Hong Kong, Singapura.',
    ],
    examples: [
      { label: 'І, Ї, Є no Cirílico', region: 'Ucrânia', note: 'Letras que não existem no cirílico russo padrão.' },
      { label: 'Ө, Ү no Cirílico', region: 'Mongólia', note: 'Geralmente em estepes abertas e céu azul.' },
      { label: 'Grego (Ω, Σ, Δ, Λ, Π)', region: 'Grécia e Chipre' },
      { label: 'Tailandês (laços finos) vs. Árabe vs. Hebraico', region: 'Tailândia / Oriente Médio / Israel' },
    ],
    visualKind: 'script_grid',
    keywords: ['alfabeto', 'cirilico', 'cirílico', 'ucrania', 'russia', 'japones', 'coreano', 'chines', 'grego', 'tailandes', 'arabe', 'hebraico', 'idioma'],
  },
  {
    id: 'letras-especiais-latinas',
    categoryId: 'idiomas',
    title: 'Letras Especiais do Alfabeto Latino',
    level: 'intermediario',
    emoji: '✨',
    signalBadge: 'Acentos & Símbolos',
    summary: 'Mesmo com alfabeto latino, diacríticos e combinações de letras funcionam como impressões digitais de cada país.',
    howToSpot: [
      'Ø, Å, Æ → Dinamarca e Noruega. Já Ä, Ö, Å (e muito AA/OO/EE/KK) → Suécia e Finlândia.',
      'Ł, Ą, Ż, Ć, Ś, Ź → Polônia (muito W, Z e CZ/SZ).',
      'ß (Eszett) → exclusivamente Alemanha e Áustria (Suíça usa SS).',
      'Ğ, Ş, İ (i maiúsculo com pingo) → Turquia.',
    ],
    examples: [
      { label: 'Ç, Ã, Õ', region: 'Brasil e Portugal', note: 'Use arquitetura, postes e solo para separar os dois.' },
      { label: 'Ñ, ¿, ¡', region: 'Espanha e América Latina', note: 'Sinais invertidos no começo de perguntas!' },
      { label: 'Ă, Ș, Ț (vírgula abaixo)', region: 'Romênia' },
      { label: 'Ð, Þ', region: 'Islândia' },
    ],
    watchOut: 'República Tcheca e Eslováquia usam Ř, Ě, Ů, Č; já a Croácia e Eslovênia usam Č, Š, Ž, Đ sem o Ř.',
    keywords: ['letras', 'acentos', 'espanhol', 'portugues', 'polonia', 'alemanha', 'turquia', 'romenia', 'islandia', 'dinamarca', 'noruega', 'suecia', 'finlandia'],
  },
  {
    id: 'dominios-internet',
    categoryId: 'idiomas',
    title: 'Domínios de Site em Fachadas e Caminhões',
    level: 'essencial',
    emoji: '💻',
    signalBadge: 'Atalho Rápido',
    summary: 'Olhar para o final de um site (".xx") em vans, placas de imobiliária ou vitrines é a forma mais certeira de confirmar o país.',
    howToSpot: [
      'Anote os códigos que mais confundem: .ch (Suíça), .de (Alemanha), .es (Espanha), .za (África do Sul).',
      'Cuidado com .co (Colômbia) vs .com (global) e .nl (Holanda) vs .no (Noruega).',
    ],
    examples: [
      { label: '.br / .pt', region: 'Brasil / Portugal' },
      { label: '.cl / .ar / .co / .pe / .mx', region: 'Chile / Argentina / Colômbia / Peru / México' },
      { label: '.fr / .it / .nl / .be / .pl / .at / .ch', region: 'França / Itália / Holanda / Bélgica / Polônia / Áustria / Suíça' },
      { label: '.au / .nz / .za / .jp / .id / .th / .tr', region: 'Austrália / Nova Zelândia / África do Sul / Japão / Indonésia / Tailândia / Turquia' },
    ],
    watchOut: '`.tv`, `.io` e `.ai` aparecem às vezes em empresas de tecnologia fora desses países. Prefira `.com.br`, `.co.uk`, `.co.za`, `.com.au`.',
    keywords: ['dominio', 'domínio', 'site', 'url', 'br', 'za', 'ch', 'de', 'nl', 'pl', 'au', 'nz', 'co'],
  },
  {
    id: 'palavras-de-rua',
    categoryId: 'idiomas',
    title: 'Dicionário Relâmpago de Placas de Rua',
    level: 'intermediario',
    emoji: '🪧',
    signalBadge: 'Vocabulário',
    summary: 'A primeira palavra de uma placa de rua já separa países vizinhos que usam letras parecidas.',
    howToSpot: [
      'Em bairros urbanos, dê zoom direto nas esquinas em busca do nome da via.',
      'Compare também palavras como "Saída", "Pare" e "Farmácia" em letreiros.',
    ],
    examples: [
      { label: 'Rue / Avenue / Boulevard', region: 'França, Bélgica, Quebec (Canadá)' },
      { label: 'Straße / Str. / Platz / Gasse', region: 'Alemanha, Áustria, Suíça' },
      { label: 'Calle / Av. / Carrera (Cra.)', region: 'Espanha, México, Colômbia (Carrera é clássico da Colômbia!)' },
      { label: 'Jalan / Jl.', region: 'Indonésia e Malásia' },
      { label: 'Ulica / Ul.', region: 'Polônia, Croácia, Sérvia, Rússia (Улица)' },
      { label: 'Väg / Gata  vs.  Vei / Gate', region: 'Suécia vs. Noruega' },
      { label: 'Via / Piazza  vs.  Straat', region: 'Itália vs. Holanda / Bélgica / África do Sul' },
    ],
    keywords: ['rua', 'rue', 'strasse', 'straße', 'calle', 'carrera', 'jalan', 'ulica', 'gata', 'gate', 'via', 'straat'],
  },

  // 3. TRÂNSITO, PLACAS & SINALIZAÇÃO
  {
    id: 'mao-de-direcao',
    categoryId: 'placas',
    title: 'Mão Inglesa (Esquerda) vs. Mão Direita',
    level: 'essencial',
    emoji: '🚗',
    signalBadge: 'Lado da Pista',
    summary: 'Ver de que lado os carros andam (e onde estão os sinais virados para você) reduz instantaneamente o mapa em cerca de 70%.',
    howToSpot: [
      'Se não houver carros, olhe para qual lado estão viradas as placas de trânsito — elas sempre encaram o motorista daquela faixa.',
      'Em rotatórias, carros que giram no sentido horário indicam mão esquerda (inglesa).',
    ],
    examples: [
      { label: 'Mão Esquerda (Europa)', region: 'Reino Unido, Irlanda, Malta, Chipre' },
      { label: 'Mão Esquerda (Ásia & Oceania)', region: 'Japão, Austrália, Nova Zelândia, Tailândia, Indonésia, Malásia, Índia, Singapura' },
      { label: 'Mão Esquerda (África)', region: 'África do Sul, Quênia, Botsuana, Namíbia, Lesoto, Eswatini' },
      { label: 'Mão Direita', region: 'Brasil, EUA, Canadá, Europa Continental, China, Rússia' },
    ],
    visualKind: 'driving_side',
    keywords: ['mao', 'mão', 'esquerda', 'direita', 'inglesa', 'transito', 'trânsito', 'carro', 'rotatoria'],
  },
  {
    id: 'placas-de-carro',
    categoryId: 'placas',
    title: 'Cores & Formatos das Placas de Carro',
    level: 'essencial',
    emoji: '🚙',
    signalBadge: 'Visual Rápido',
    summary: 'Mesmo borradas pelo Street View, as cores e a proporção das placas de veículos são uma das pistas mais poderosas do jogo.',
    howToSpot: [
      'Faixa azul só na esquerda → União Europeia. Faixa azul nos dois lados → Itália ou França.',
      'Placas inteiras amarelas → Holanda, Luxemburgo, Israel ou Colômbia (curta).',
      'Frente branca e traseira amarela → Reino Unido (e algumas regiões ex-britânicas).',
      'Placas curtas e altas com faixa azul no topo → Mercosul (Brasil, Argentina, Uruguai, Paraguai).',
    ],
    examples: [
      { label: 'Preta com letras brancas', region: 'Indonésia', note: 'Clássico e quase inconfundível no Sudeste Asiático!' },
      { label: 'Borda vermelha / faixa verde', region: 'Singapura / Tailândia / veículos comerciais' },
      { label: 'Faixa azul no topo (curta)', region: 'Mercosul', note: 'No Brasil antigo, placas cinzas também aparecem.' },
      { label: 'Branca curta sem faixa lateral', region: 'EUA, Canadá, México, Japão', note: 'No Japão, carros kei têm placa amarela.' },
    ],
    visualKind: 'license_plates',
    keywords: ['placa', 'placas', 'carro', 'mercosul', 'uniao europeia', 'ue', 'amarela', 'preta', 'uk', 'reino unido', 'indonesia', 'colombia'],
  },
  {
    id: 'faixas-no-asfalto',
    categoryId: 'placas',
    title: 'Faixas Amarelas vs. Brancas no Asfalto',
    level: 'intermediario',
    emoji: '🛣️',
    signalBadge: 'Pintura da Pista',
    summary: 'O jeito como cada país pinta o meio e as bordas da estrada funciona mesmo no meio do nada, sem placa ou casa nenhuma.',
    howToSpot: [
      'Faixa central AMARELA → muito comum nas Américas (Brasil, EUA, Canadá, México), Japão, Coreia e África do Sul.',
      'Faixa central BRANCA → padrão dominante na Europa Continental, Austrália e Nova Zelândia.',
      'Bordas externas AMARELAS contínuas → assinatura clássica de África do Sul, Botsuana, Irlanda e Israel.',
    ],
    examples: [
      { label: 'Dupla amarela no meio + branca na borda', region: 'Brasil, EUA, Canadá, Peru' },
      { label: 'Branca no meio + tracejada na borda', region: 'Suécia (bordas curtas), Noruega (central amarela!)' },
      { label: 'Amarela na borda + mão esquerda', region: 'África do Sul e Irlanda', note: 'Combine com vegetação e placas para separar.' },
    ],
    watchOut: 'A Noruega é a exceção famosa na Europa: ela usa faixa central AMARELA em muitas rodovias, diferenciando-se da Suécia (branca).',
    visualKind: 'road_lines',
    keywords: ['faixa', 'asfalto', 'estrada', 'amarela', 'branca', 'borda', 'noruega', 'suecia', 'africa do sul', 'irlanda'],
  },
  {
    id: 'placas-advertencia',
    categoryId: 'placas',
    title: 'Formato das Placas de Advertência & Pedestres',
    level: 'pro',
    emoji: '⚠️',
    signalBadge: 'Sinalização',
    summary: 'Placas triangulares, em losango e até o número de listras da faixa de pedestres variam bastante entre regiões.',
    howToSpot: [
      'Losango amarelo → Américas (Brasil, EUA, Canadá, Chile), Austrália, Japão e Tailândia.',
      'Triângulo branco com borda vermelha → padrão clássico da Europa Continental e Reino Unido.',
      'Triângulo AMARELO com borda vermelha → Suécia, Finlândia, Islândia, Polônia e Grécia!',
    ],
    examples: [
      { label: 'Placa "STOP" vs. "PARE" vs. "ALTO" vs. "DUR"', region: 'EUA/Europa / Brasil/PT / México/LatAm / Turquia' },
      { label: 'Placa de pedestre com 3, 4 ou 5 listras', region: 'Varia na Europa', note: 'Espanha costuma ter 8 listras; Polônia tem figura bem estilizada.' },
    ],
    visualKind: 'warning_signs',
    keywords: ['placa', 'advertencia', 'advertência', 'losango', 'triangulo', 'triângulo', 'stop', 'pare', 'alto', 'dur', 'pedestre'],
  },

  // 4. CLIMAS, RELEVO & SOLO
  {
    id: 'terra-vermelha',
    categoryId: 'clima',
    title: 'O Mistério da Terra Vermelha (Latossolo)',
    level: 'essencial',
    emoji: '🏜️',
    signalBadge: 'Cor do Solo',
    summary: 'Solo alaranjado ou vermelho forte aparece em poucas regiões marcantes do planeta — é só olhar a vegetação ao lado para acertar o continente.',
    howToSpot: [
      'Terra vermelha + postes de concreto vazados + carros comuns → Brasil (muito forte em MG, GO, SP, PR, BA).',
      'Terra vermelha bem seca + arbustos baixos + mão inglesa → Outback da Austrália.',
      'Terra vermelha + mato verde alto + placas de chapa preta/amarela → Leste Africano (Quênia/Uganda) ou Sudeste Asiático.',
    ],
    examples: [
      { label: 'Vermelho vivo + cultivo (cana, soja, café)', region: 'Interior do Brasil (Sudeste e Centro-Oeste)' },
      { label: 'Vermelho ferrugem + planície sem fim', region: 'Austrália (Território do Norte / WA)' },
      { label: 'Vermelho + palmeiras e telhado de zinco', region: 'Uganda, Quênia, Camboja, Tailândia' },
    ],
    visualKind: 'soil_palette',
    keywords: ['terra', 'vermelha', 'solo', 'clima', 'australia', 'outback', 'brasil', 'africa', 'asia'],
  },
  {
    id: 'artico-tundra',
    categoryId: 'clima',
    title: 'Clima Ártico, Subártico & Tundra',
    level: 'intermediario',
    emoji: '❄️',
    signalBadge: 'Alta Latitude',
    summary: 'Baixíssima vegetação, musgos, rochas escuras, neve residual e sol sempre bem baixo no horizonte gritam "extremo Norte".',
    howToSpot: [
      'Musgo verde-amarelado sobre rochas vulcânicas negras + praticamente sem árvores → Islândia.',
      'Montanhas íngremes cortadas por fiordes de água azul-escura → Noruega.',
      'Estradas retas de cascalho com pinheiros baixos e névoa → Alasca, Norte do Canadá ou Norte da Finlândia/Suécia.',
    ],
    examples: [
      { label: 'Campos de lava + cercas baixas + postes amarelos', region: 'Islândia' },
      { label: 'Paredões rochosos + túneis + casas vermelhas', region: 'Noruega' },
      { label: 'Floresta rala + faixa central amarela dupla', region: 'Alasca / Canadá' },
    ],
    keywords: ['artico', 'ártico', 'tundra', 'neve', 'frio', 'islandia', 'noruega', 'alasca', 'canada', 'finlandia'],
  },
  {
    id: 'clima-mediterraneo',
    categoryId: 'clima',
    title: 'Clima Mediterrâneo: Sol Dourado & Terracota',
    level: 'intermediario',
    emoji: '🫒',
    signalBadge: 'Verão Seco',
    summary: 'Morros amarelados ou rochosos, oliveiras cinza-esverdeadas, ciprestes altos e telhados de barro cor-de-telha criam um visual inconfundível.',
    howToSpot: [
      'Procure combinação de grama seca amarelada + árvores de copa baixa arredondada (oliveiras).',
      'Casas caiadas de branco com portas azuis e pedras calcárias → Grécia.',
      'Ciprestes altos em fileira + colinas suaves + casas bege → Itália (Toscana) e Sul da França.',
    ],
    examples: [
      { label: 'Oliveiras + placas brancas e azuis', region: 'Grécia' },
      { label: 'Telhados terracota + azulejos / calçada portuguesa', region: 'Portugal' },
      { label: 'Montanhas secas + placas brancas retangulares', region: 'Espanha' },
      { label: 'Vistas secas no Hemisfério Sul (Sol a Norte)', region: 'Chile Central, Califórnia (Norte) ou Cabo Ocidental (África do Sul)' },
    ],
    watchOut: 'Califórnia (EUA) e Chile Central têm clima mediterrâneo muito parecido! Use o sol na bússola e as placas de carro para desempatar.',
    keywords: ['mediterraneo', 'mediterrâneo', 'oliveira', 'cipreste', 'terracota', 'grecia', 'italia', 'espanha', 'portugal', 'chile', 'california'],
  },
  {
    id: 'clima-arido-deserto',
    categoryId: 'clima',
    title: 'Desertos & Clima Semiárido',
    level: 'essencial',
    emoji: '🌵',
    signalBadge: 'Ar Seco',
    summary: 'Areia clara, pedras expostas e quase nenhuma árvore podem parecer iguais — mas a cor do solo e o tipo de rodovia separam todos os desertos.',
    howToSpot: [
      'Solo amarelo-alaranjado seco + placas em inglês + rodovia impecável → Sudoeste dos EUA (Arizona, Utah, Nevada).',
      'Deserto rochoso absurdamente seco com Cordilheira ao fundo → Atacama (Chile) ou Peru.',
      'Caminhões e placas em árabe + dunas rosadas/cremes → Emirados Árabes, Jordânia, Omã.',
    ],
    examples: [
      { label: 'Areia branca/bege + dunas e placas em árabe', region: 'Oriente Médio / Tunísia' },
      { label: 'Planalto alto árido + cactos + casas de tijolo aparente sem reboco', region: 'Bolívia / Peru / Norte da Argentina' },
      { label: 'Arbustos baixos cinzentos + solo salgado', region: 'Austrália ou Namíbia' },
    ],
    keywords: ['deserto', 'arido', 'árido', 'areia', 'seco', 'atacama', 'chile', 'peru', 'arizona', 'mexico', 'oriente medio'],
  },

  // 5. VEGETAÇÃO & BIOMAS
  {
    id: 'betulas-e-taiga',
    categoryId: 'vegetacao',
    title: 'Bétulas Brancas & Floresta Boreal (Taiga)',
    level: 'essencial',
    emoji: '🌲',
    signalBadge: 'Tronco Branco',
    summary: 'Árvores de tronco branco com manchinhas pretas (bétulas) são uma das melhores dicas de vegetação para acertar o Leste Europeu e o Norte.',
    howToSpot: [
      'Troncos finos brancos misturados com campos altos e postes de madeira/concreto → Rússia, Bálticos (Estônia, Letônia, Lituânia), Finlândia.',
      'Pinheiros escuros altos e pontudos formando uma parede verde → Canadá, Escandinávia e Rússia (Taiga).',
    ],
    examples: [
      { label: 'Bétulas + placas cirílicas', region: 'Rússia' },
      { label: 'Bétulas + estradas limpas e placas finlandesas', region: 'Finlândia / Suécia / Estônia' },
      { label: 'Pinheiros densos + placas amarelas/brancas EUA', region: 'Canadá / Alasca / Norte dos EUA' },
    ],
    keywords: ['betula', 'bétula', 'tronco branco', 'taiga', 'pinheiro', 'russia', 'finlandia', 'canada', 'balticos'],
  },
  {
    id: 'araucarias-e-eucaliptos',
    categoryId: 'vegetacao',
    title: 'Araucárias & Eucaliptos: Sinais do Sul',
    level: 'intermediario',
    emoji: '🌳',
    signalBadge: 'Silhueta Única',
    summary: 'O formato da copa das árvores denuncia regiões inteiras mesmo à distância, sem precisar dar zoom.',
    howToSpot: [
      'Araucária (formato de "candelabro" ou guarda-chuva reto no topo) → praticamente garante Sul do Brasil (PR, SC, RS) ou áreas serranas de SP/MG.',
      'Eucaliptos de tronco liso claro com casca descascando → Austrália (muito comum nas bordas de estradas), mas também em plantações no Brasil, Portugal e África do Sul.',
    ],
    examples: [
      { label: 'Araucária + terra roxa ou asfalto BR', region: 'Paraná, Santa Catarina e Serra Gaúcha' },
      { label: 'Eucalipto + grama amarela + mão inglesa', region: 'Austrália (NSW, Victoria, WA)' },
      { label: 'Eucalipto + telhado terracota', region: 'Portugal ou Interior de SP/MG' },
    ],
    keywords: ['araucaria', 'araucária', 'eucalipto', 'parana', 'santa catarina', 'sul', 'australia', 'portugal'],
  },
  {
    id: 'palmeiras-e-dende',
    categoryId: 'vegetacao',
    title: 'Palmeiras, Bananeiras & Plantações de Dendê',
    level: 'intermediario',
    emoji: '🌴',
    signalBadge: 'Faixa Tropical',
    summary: 'Quando a vegetação fica super densa e cheia de palmeiras, foque no tipo de plantação e na organização do solo.',
    howToSpot: [
      'Fileiras gigantescas e simétricas de palmeiras baixas de folhas espinhosas (dendê/óleo de palma) → Malásia e Indonésia.',
      'Coqueiros altos finos em litoral de areia clara → Nordeste do Brasil, Caribe, Tailândia, Filipinas.',
      'Bananeiras em encostas úmidas e montanhosas → Equador, Colômbia, América Central, Uganda.',
    ],
    examples: [
      { label: 'Dendê + mão inglesa + placa preta', region: 'Indonésia' },
      { label: 'Dendê + placas azuis/brancas em malaio', region: 'Malásia' },
      { label: 'Coqueiros + postes brasileiros', region: 'Litoral do Nordeste (AL, PE, BA, CE)' },
    ],
    keywords: ['palmeira', 'coqueiro', 'dende', 'dendê', 'bananeira', 'tropical', 'malasia', 'indonesia', 'nordeste', 'tailandia'],
  },
  {
    id: 'cactos-comparacao',
    categoryId: 'vegetacao',
    title: 'Cactos: Saguaro (EUA/México) vs. Caatinga (Brasil)',
    level: 'pro',
    emoji: '🌵',
    signalBadge: 'Flora Árida',
    summary: 'Nem todo cacto significa deserto americano — observe o formato dos braços e o solo ao redor.',
    howToSpot: [
      'Saguaro (tronco grosso gigante com braços curvados para cima, tipo filme de faroeste) → Arizona (EUA) e Sonora (México).',
      'Mandacaru e xique-xique (mais finos, entre vegetação cinza retorcida e cercas de madeira rústica) → Sertão Nordestino do Brasil (Caatinga).',
      'Cacto candelabro em montanhas cinzentas → Peru, Bolívia ou Norte da Argentina.',
    ],
    examples: [
      { label: 'Saguaro + placas "Speed Limit"', region: 'Arizona, EUA' },
      { label: 'Mandacaru + solo pedregoso + placas BR', region: 'BA, PE, CE, PB, RN, PI' },
    ],
    keywords: ['cacto', 'saguaro', 'mandacaru', 'caatinga', 'arizona', 'mexico', 'nordeste', 'sertao'],
  },

  // 6. INFRAESTRUTURA, POSTES & ARQUITETURA
  {
    id: 'postes-vazados',
    categoryId: 'infraestrutura',
    title: 'Postes de Concreto Vazados ("Escada")',
    level: 'intermediario',
    emoji: '🗼',
    signalBadge: 'Fiação',
    summary: 'Os furos no corpo dos postes de energia são uma das pistas técnicas favoritas de campeões mundiais de GeoGuessr.',
    howToSpot: [
      'Poste cinza com furos retangulares grandes formando uma "escada" → Brasil, França, Romênia, Hungria e Polônia.',
      'Poste com furos redondos alinhados → muito típico da Polônia e de partes da Romênia.',
      'Poste Stobie (duas vigas de aço paralelas em formato de "H") → exclusivo do Sul da Austrália (Adelaide)!',
    ],
    examples: [
      { label: 'Escada cinza + fiação bagunçada', region: 'Brasil e Romênia', note: 'Use idioma, sol e muros para separar.' },
      { label: 'Poste de concreto com topo em "Y" ou isoladores azuis', region: 'França e Bélgica' },
      { label: 'Poste metálico com faixas amarelas e pretas diagonais', region: 'Japão e Taiwan', note: 'No Japão, a faixa vai mais embaixo e costuma ter placas verticais; Taiwan leva até o chão!' },
    ],
    visualKind: 'utility_poles',
    keywords: ['poste', 'postes', 'escada', 'vazado', 'stobie', 'brasil', 'franca', 'romenia', 'polonia', 'japao', 'taiwan', 'energia'],
  },
  {
    id: 'balizadores-bollards',
    categoryId: 'infraestrutura',
    title: 'Balizadores de Estrada (Bollards)',
    level: 'pro',
    emoji: '🚧',
    signalBadge: 'Acostamento',
    summary: 'Aqueles pequenos marcos fincados na beira do acostamento têm cores e formatos refletivos únicos em quase todo país.',
    howToSpot: [
      'Preto e branco com refletor vermelho retangular inclinado → Áustria e Alemanha (versões similares em Eslovênia/Rep. Tcheca).',
      'Branco cilíndrico com faixa vermelha ao redor → França e Suécia/Polônia (compare o formato da faixa).',
      'Amarelo brilhante do chão ao topo → Islândia (fácil de ver na neve!).',
      'Branco achatado com faixa vermelha fina no topo → Austrália. Com faixa vermelha larga na horizontal → Nova Zelândia.',
    ],
    examples: [
      { label: 'Todo branco com faixa preta inclinada', region: 'Alemanha / República Tcheca' },
      { label: 'Poste amarelo fino', region: 'Islândia' },
      { label: 'Faixa vermelha larga', region: 'Nova Zelândia vs. Austrália' },
    ],
    visualKind: 'bollards',
    keywords: ['balizador', 'bollard', 'acostamento', 'refletor', 'islandia', 'alemanha', 'austria', 'franca', 'australia', 'nova zelandia'],
  },
  {
    id: 'arquitetura-tipica',
    categoryId: 'infraestrutura',
    title: 'Arquitetura, Telhados & Muros',
    level: 'essencial',
    emoji: '🏘️',
    signalBadge: 'Construções',
    summary: 'Mesmo sem placas, o material das casas revela história, clima e cultura em um bater de olhos.',
    howToSpot: [
      'Tijolo vermelho aparente com janelas brancas e chaminés altas → Reino Unido, Irlanda e Holanda.',
      'Casas de madeira pintadas de vermelho-escuro com moldura branca ("Falu Red") → Suécia e Noruega.',
      'Muros altos de alvenaria, cerca elétrica/arame e caixa d’água azul no telhado → Brasil e América Latina.',
      'Telhados escuros brilhantes ondulados + ruas estreitas sem calçada + máquinas de venda → Japão.',
    ],
    examples: [
      { label: 'Tijolo cru sem reboco (cor laranja)', region: 'Peru, Bolívia e periferias da Colômbia/Equador' },
      { label: 'Prédios de concreto pré-moldado iguais (Khrushchyovka)', region: 'Rússia, Ucrânia e Leste Europeu' },
      { label: 'Varandas floridas + madeira escura + montanhas', region: 'Suíça e Áustria' },
    ],
    visualKind: 'arch_palette',
    keywords: ['arquitetura', 'casa', 'telhado', 'tijolo', 'muro', 'caixa dagua', 'falu red', 'suecia', 'uk', 'holanda', 'japao', 'peru'],
  },
  {
    id: 'cobertura-street-view',
    categoryId: 'infraestrutura',
    title: 'Detalhes do Carro, Câmera & Céu',
    level: 'pro',
    emoji: '📷',
    signalBadge: 'Meta Clues',
    summary: 'Além da paisagem real, detalhes de iluminação, placas de trânsito e infraestrutura de cada país fecham o diagnóstico.',
    howToSpot: [
      'Ruas muito estreitas com postes de madeira finos e placas de madeira/metal → áreas rurais do Japão ou Coreia.',
      'Placas de ônibus verdes/amarelas, cabines telefônicas vermelhas → Reino Unido.',
      'Placas rodoviárias verdes nos EUA/Austrália/Itália vs. azuis na França/Alemanha/Espanha.',
    ],
    examples: [
      { label: 'Autoestrada azul', region: 'França, Alemanha, Espanha, Reino Unido, Japão' },
      { label: 'Autoestrada verde', region: 'EUA, Brasil (BR-), Itália, Suíça, Suécia, Austrália' },
      { label: 'Autoestrada amarela', region: 'África do Sul (N/R), Polônia (secundárias), Reino Unido (A)' },
    ],
    watchOut: 'Alguns países mudam a cor da placa conforme o tipo de via (urbana vs. rodovia federal). Use sempre como pista complementar!',
    keywords: ['rodovia', 'placa verde', 'placa azul', 'autoestrada', 'camera', 'infraestrutura', 'onibus'],
  },

  // 7. BRASIL & DDDs
  {
    id: 'brasil-ddds',
    categoryId: 'brasil',
    title: 'Código DDD: O Superpoder Dentro do Brasil',
    level: 'essencial',
    emoji: '📞',
    signalBadge: '11 a 99',
    summary: 'No Brasil, quase toda loja, caminhão, outdoor e muro tem um número de telefone com DDD. O primeiro dígito já entrega a região inteira!',
    howToSpot: [
      '1x → São Paulo (11 capital, 12–19 interior e litoral).',
      '2x → Rio de Janeiro (21–24) e Espírito Santo (27–28).',
      '3x → Minas Gerais | 4x → PR e SC | 5x → Rio Grande do Sul.',
      '6x → Centro-Oeste + AC/RO/TO | 7x → BA/SE | 8x → NE | 9x → Norte (e MA: 98/99).',
    ],
    examples: [
      { label: '(11), (19), (16)', region: 'SP Capital / Campinas / Ribeirão Preto' },
      { label: '(31), (32), (34), (38)', region: 'BH / Juiz de Fora / Triângulo / Norte de MG' },
      { label: '(41), (47), (48), (51)', region: 'Curitiba / Norte SC / Floripa / Porto Alegre' },
      { label: '(71), (81), (85), (92)', region: 'Salvador / Recife / Fortaleza / Manaus' },
    ],
    keywords: ['brasil', 'ddd', 'telefone', 'codigo', 'código', 'sao paulo', 'rio', 'minas', 'bahia', 'nordeste', 'sul', 'norte'],
  },
  {
    id: 'brasil-rodovias',
    categoryId: 'brasil',
    title: 'Rodovias BR- e Siglas Estaduais',
    level: 'intermediario',
    emoji: '🛣️',
    signalBadge: 'BR-1xx a 4xx',
    summary: 'O primeiro número de uma rodovia federal (BR) revela se ela sai de Brasília, corta o país de Norte a Sul ou de Leste a Oeste.',
    howToSpot: [
      'BR-0xx → Radiais (saem de Brasília: BR-040, BR-050, BR-060).',
      'BR-1xx → Longitudinais (Norte ↔ Sul: BR-101 litoral, BR-116 interior).',
      'BR-2xx → Transversais (Leste ↔ Oeste: BR-230 Transamazônica, BR-262, BR-277).',
      'Placas estaduais trazem a sigla direta do estado: SP-, MG-, PR-, RS-, GO-, BA-, CE-, PE-.',
    ],
    examples: [
      { label: 'BR-101', region: 'Litoral (RN até RS)' },
      { label: 'BR-116', region: 'CE → BA → MG → RJ → SP → PR → SC → RS' },
      { label: 'BR-163 / BR-364', region: 'Eixo Centro-Oeste → Norte (MT, PA, RO, AC)' },
      { label: 'SP-330 / MG-050 / RS-115', region: 'Rodovias estaduais identificadas pela UF' },
    ],
    visualKind: 'br_highways',
    keywords: ['br', 'rodovia', 'estrada', 'brasil', '101', '116', 'sp', 'mg', 'pr', 'rs', 'ba', 'go'],
  },
  {
    id: 'brasil-biomas',
    categoryId: 'brasil',
    title: 'Reconhecendo os 5 Biomas Brasileiros',
    level: 'intermediario',
    emoji: '🦜',
    signalBadge: 'Brasil Regional',
    summary: 'Mesmo em uma estrada rural sem telefone ou placa, a cor da terra e o tipo de árvore separam Amazônia, Caatinga, Cerrado, Mata Atlântica e Sul.',
    howToSpot: [
      'Amazônia: floresta super alta e fechada, umidade alta, rios barrentos e casas de madeira/palafita.',
      'Caatinga: vegetação cinza/seca retorcida, cactos (mandacaru), solo pedregoso e céu azul intenso.',
      'Cerrado: árvores baixas de troncos tortos, capim dourado/seco e chapadões com terra vermelha.',
      'Mata Atlântica / Sul: serras verdes íngremes, bananeiras no litoral; araucárias e campos limpos nos Pampas do Sul.',
    ],
    examples: [
      { label: 'Terra roxa + soja/milho infinito', region: 'MT, MS, GO, Oeste do PR' },
      { label: 'Coqueiros + areia branca + falésias', region: 'Litoral do Nordeste' },
      { label: 'Campos verdes abertos + araucárias', region: 'PR, SC e RS' },
    ],
    keywords: ['bioma', 'amazonia', 'amazônia', 'caatinga', 'cerrado', 'mata atlantica', 'pampas', 'araucaria', 'brasil'],
  },
  {
    id: 'brasil-cidades',
    categoryId: 'brasil',
    title: 'Pistas Urbanas Brasileiras (Esquinas & Muros)',
    level: 'essencial',
    emoji: '🏙️',
    signalBadge: 'Cidades BR',
    summary: 'Placas de rua, cores de táxis, nomes de bairros e outdoors municipais fecham o acerto de cidades brasileiras.',
    howToSpot: [
      'Procure por nomes de prefeituras, cooperativas de ônibus, times de futebol ou bancos regionais (Banrisul = RS, Banestes = ES, BRB = DF, Banpará = PA).',
      'As placas de rua de São Paulo (azul-marinho com borda branca), Curitiba (verde), Rio de Janeiro (azul com brasão) e BH (azul claro) são bem distintas.',
      'Olhe outdoors de faculdades, supermercados regionais (Zaffari = RS, Verdemar = MG, Assaí/Atacadão = nacional) e provedores de fibra.',
    ],
    examples: [
      { label: 'Banrisul / Zaffari', region: 'Rio Grande do Sul' },
      { label: 'BRB / Quadras SQS / SQN / SHIN', region: 'Brasília (DF)' },
      { label: 'Placas de ônibus/prefeitura', region: 'Confirmam o município exato em segundos!' },
    ],
    keywords: ['cidade', 'brasil', 'banrisul', 'brb', 'zaffari', 'prefeitura', 'onibus', 'ônibus', 'placa de rua'],
  },

  // 8. MÉTODO DOS 60 SEGUNDOS
  {
    id: 'metodo-macro-micro',
    categoryId: 'metodo',
    title: 'Funil Macro → Micro (Nunca Dê Zoom Cedo Demais)',
    level: 'essencial',
    emoji: '🎯',
    signalBadge: 'Estratégia',
    summary: 'O maior erro de iniciantes é procurar o nome de uma rua no mapa antes de descobrir o continente e o país.',
    howToSpot: [
      'Primeiro garanta o continente e hemisfério (sol + clima + mão de direção).',
      'Depois feche no país (idioma + letras + placas + postes).',
      'Só então use números de rodovia, DDDs, placas de cidades e relevo para aproximar o pino.',
    ],
    examples: [
      { label: 'Acertar o país certo', region: 'Geralmente rende 4.000+ pts', note: 'Muito melhor do que arriscar o continente errado!' },
      { label: 'Acertar a região/estado', region: 'Rende 4.600 a 4.950 pts' },
    ],
    keywords: ['metodo', 'método', 'estrategia', 'estratégia', 'macro', 'micro', 'dica', 'pontuacao', '5k'],
  },
  {
    id: 'metodo-linha-estrada',
    categoryId: 'metodo',
    title: 'Alinhe o Pino Usando a Bússola e a Curva da Rua',
    level: 'pro',
    emoji: '📐',
    signalBadge: 'Mira 5K',
    summary: 'Quando encontrar a cidade ou rodovia certa, use o ângulo exato da rua no Street View para cravar 5.000 pontos (Mira Orbital).',
    howToSpot: [
      'Olhe para o Norte (ponta vermelha da bússola para cima) e veja em que direção a estrada segue (Leste-Oeste? Diagonal NE-SO?).',
      'Compare com o mapa até encontrar o trecho com exatamente o mesmo ângulo e a mesma esquina/curva.',
      'Observe prédios, rios ou pontes ao lado — isso garante precisão abaixo de 150 metros!',
    ],
    examples: [
      { label: 'Estrada reta na diagonal NO-SE', region: 'Descarte todas as vias Leste-Oeste no mapa' },
      { label: 'Esquina em T com rotatória', region: 'Ponto de ancoragem perfeito para o 5K' },
    ],
    keywords: ['5k', 'bussola', 'bússola', 'angulo', 'ângulo', 'esquina', 'curva', 'precisao', 'precisão'],
  },
  {
    id: 'metodo-caminhar-inteligente',
    categoryId: 'metodo',
    title: 'Ande com Objetivo (Estratégia de Movimento)',
    level: 'essencial',
    emoji: '🚶',
    signalBadge: 'Navegação 360°',
    summary: 'Em vez de sair clicando sem rumo, escolha sempre o caminho que leva a mais placas, cruzamentos e movimento urbano.',
    howToSpot: [
      'Em estradas rurais, siga em direção a cruzamentos maiores, curvas com placas ou cidades (nunca para o fim da rua).',
      'Se vir um caminhão, van de empresa ou ponto de ônibus, pare e leia telefone, site (.xx) e cidade.',
      'Clique no botão de voltar ao início quando tiver certeza do cruzamento para conferir o ângulo da pista.',
    ],
    examples: [
      { label: 'Descida ou avenida mais larga', region: 'Geralmente leva ao centro comercial' },
      { label: 'Posto de gasolina ou mercado', region: 'Rico em idioma, moeda e DDD' },
    ],
    keywords: ['movimento', 'andar', 'cruzamento', 'estrategia', 'estratégia', '360', 'placa', 'cidade'],
  },
  {
    id: 'metodo-hedge-seguro',
    categoryId: 'metodo',
    title: 'O Poder do "Hedge" (Pino Seguro em Dúvida)',
    level: 'intermediario',
    emoji: '🛡️',
    signalBadge: 'Gestão de Tempo',
    summary: 'Quando estiver em dúvida entre dois países ou regiões vizinhas (ex.: Suécia vs. Noruega ou Paraná vs. SC), coloque o pino na divisa até achar a pista decisiva.',
    howToSpot: [
      'Sempre fixe um pino provisório nos primeiros 20 segundos para não zerar se o tempo acabar.',
      'Em dúvida entre países do mesmo bloco, aposte no meio da fronteira para perder menos pontos.',
      'Só mude o pino para o extremo quando tiver uma pista forte (letra única, DDD, domínio ou placa).',
    ],
    examples: [
      { label: 'Dúvida Brasil x Uruguai x Argentina', region: 'Pino perto do Sul/fronteira protege a pontuação' },
      { label: 'Dúvida Espanha x Portugal', region: 'Meio da Península Ibérica reduz o risco' },
    ],
    watchOut: 'Não espere até o último segundo sem nenhum pino no mapa — um bom palpite médio vence qualquer timeout!',
    keywords: ['hedge', 'pino', 'seguro', 'tempo', 'divisa', 'fronteira', 'duvida', 'dúvida', 'pontuacao'],
  },
] as const

export const COMPASS_SIMULATOR_MODES: readonly CompassSimulatorMode[] = [
  {
    id: 'sul',
    label: 'Sol ao Sul',
    shortLabel: 'Sol ao Sul',
    sunDirectionDeg: 180,
    sunLabel: 'Sol posicionado ao Sul (S)',
    shadowLabel: 'Sombras apontam para o Norte (N)',
    hemisphere: 'Hemisfério Norte',
    confidence: 'Alta confiança acima do Trópico de Câncer',
    explanation: 'Você está ao Norte da linha onde o sol passa! Na maioria do ano, o sol brilha na metade Sul do céu e as sombras correm para o Norte.',
    countries: ['EUA', 'Canadá', 'França', 'Alemanha', 'Japão', 'Rússia'],
    accentClass: 'text-sky-300',
    ringColor: '#38bdf8',
  },
  {
    id: 'norte',
    label: 'Sol ao Norte',
    shortLabel: 'Sol ao Norte',
    sunDirectionDeg: 0,
    sunLabel: 'Sol posicionado ao Norte (N)',
    shadowLabel: 'Sombras apontam para o Sul (S)',
    hemisphere: 'Hemisfério Sul',
    confidence: 'Alta confiança abaixo do Trópico de Capricórnio',
    explanation: 'Você está ao Sul da linha onde o sol passa! Ele aparece inclinado para o Norte e projeta sombras para o Sul.',
    countries: ['Brasil (Centro-Sul)', 'Argentina', 'Chile', 'Austrália', 'Nova Zelândia', 'África do Sul'],
    accentClass: 'text-emerald-300',
    ringColor: '#34d399',
  },
  {
    id: 'pino',
    label: 'Sol a Pino',
    shortLabel: 'A Pino',
    sunDirectionDeg: 90,
    sunLabel: 'Sol quase no topo do céu',
    shadowLabel: 'Sombras curtinhas sob carros e árvores',
    hemisphere: 'Faixa Tropical / Equador',
    confidence: 'Cuidado: não decida o hemisfério só pelo sol!',
    explanation: 'Perto da Linha do Equador, o sol pode ficar ligeiramente ao Norte ou ao Sul dependendo do mês. Use placas, idioma e vegetação para confirmar.',
    countries: ['Norte do Brasil', 'Colômbia', 'Indonésia', 'Malásia', 'Quênia', 'Singapura'],
    accentClass: 'text-amber-300',
    ringColor: '#fbbf24',
  },
] as const

export const MAGIC_SCRIPTS_RADAR: readonly MagicScriptItem[] = [
  {
    id: 'nordic-no-dk',
    glyphs: 'Ø · Å · Æ',
    name: 'Nórdico Ocidental',
    region: 'Noruega & Dinamarca',
    sampleWord: 'København / Ålesund',
    tip: 'Letra O cortada (Ø) quase sempre aponta para Noruega ou Dinamarca — a Suécia usa Ö!',
    accent: '#38bdf8',
  },
  {
    id: 'nordic-se-fi',
    glyphs: 'Ä · Ö · Å',
    name: 'Escandinávia Oriental',
    region: 'Suécia & Finlândia',
    sampleWord: 'Göteborg / Hyvää päivää',
    tip: 'Se tiver muitas vogais duplas (AA, EE, II, KK, ÄÄ) sem Å, é Finlândia na hora.',
    accent: '#60a5fa',
  },
  {
    id: 'polish',
    glyphs: 'Ł · Ą · Ż',
    name: 'Polonês',
    region: 'Polônia',
    sampleWord: 'Łódź / Ulica',
    tip: 'O L cortado (Ł) combinado com muito Z, W e CZ/SZ entrega a Polônia em segundos.',
    accent: '#f43f5e',
  },
  {
    id: 'german',
    glyphs: 'ß',
    name: 'Eszett (B-zinho)',
    region: 'Alemanha & Áustria',
    sampleWord: 'Straße / Fußgänger',
    tip: 'Viu ß em uma placa? É Alemanha ou Áustria (a Suíça escreve "ss").',
    accent: '#f59e0b',
  },
  {
    id: 'spanish',
    glyphs: 'Ñ · ¿ · ¡',
    name: 'Espanhol',
    region: 'Espanha & América Latina',
    sampleWord: 'España / ¿Qué?',
    tip: 'Eñe (Ñ) e pontos invertidos (¿ ¡). Combine com o sol para separar Espanha de LatAm.',
    accent: '#fb923c',
  },
  {
    id: 'portuguese',
    glyphs: 'Ç · Ã · Õ',
    name: 'Português',
    region: 'Brasil & Portugal',
    sampleWord: 'Estação / São Paulo',
    tip: 'Til em vogais (Ã, Õ) com Ç. Separe Brasil de Portugal pela placa do carro e postes.',
    accent: '#34d399',
  },
  {
    id: 'korean',
    glyphs: '한 · 글',
    name: 'Hangul',
    region: 'Coreia do Sul',
    sampleWord: '서울특별시',
    tip: 'Viu pequenos círculos perfeitos e traços retos em bloquinhos? É Coreia do Sul!',
    accent: '#22d3ee',
  },
  {
    id: 'japanese',
    glyphs: 'あ · の · 漢',
    name: 'Japonês',
    region: 'Japão',
    sampleWord: '東京の交差点',
    tip: 'Mistura caracteres complexos (Kanji) com curvas bem simples como の, を, い.',
    accent: '#f472b6',
  },
  {
    id: 'cyrillic-ru',
    glyphs: 'Д · Ж · Я',
    name: 'Cirílico',
    region: 'Rússia, Bulgária, Sérvia...',
    sampleWord: 'Улица / Москва',
    tip: 'Letras "quadradas" estilo Rússia. Procure bandeiras, carros e arquitetura para o país exato.',
    accent: '#a78bfa',
  },
  {
    id: 'cyrillic-ua',
    glyphs: 'І · Ї · Є',
    name: 'Cirílico Ucraniano',
    region: 'Ucrânia',
    sampleWord: 'Київ / Вулиця',
    tip: 'O "i" latino com dois pontinhos (Ї) e o Є aberto só existem no cirílico da Ucrânia.',
    accent: '#facc15',
  },
  {
    id: 'greek',
    glyphs: 'Ω · Σ · Δ',
    name: 'Grego',
    region: 'Grécia & Chipre',
    sampleWord: 'Αθήνα / Οδός',
    tip: 'Símbolos que lembram aulas de matemática e física (π, Δ, Ω, Σ, Λ).',
    accent: '#38bdf8',
  },
  {
    id: 'thai',
    glyphs: 'ไทย',
    name: 'Tailandês',
    region: 'Tailândia',
    sampleWord: 'กรุงเทพมหานคร',
    tip: 'Escrita verticalizada cheia de "bolinhas/laços" nas pontas das letras. Mão esquerda!',
    accent: '#2dd4bf',
  },
  {
    id: 'turkish',
    glyphs: 'Ğ · Ş · İ',
    name: 'Turco',
    region: 'Turquia',
    sampleWord: 'İstanbul / Çıkış',
    tip: 'G com chapéu curvo (Ğ), Ş e I maiúsculo com pingo (İ). Placas têm faixa azul "TR".',
    accent: '#ef4444',
  },
] as const

export const BRAZIL_DDD_GROUPS: readonly BrazilDddGroup[] = [
  {
    id: 'sudeste',
    region: 'Sudeste',
    emoji: '🏙️',
    accentClass: 'border-cyan-400/40 text-cyan-200 bg-cyan-500/10',
    states: [
      { uf: 'SP', name: 'São Paulo', ddds: ['11', '12', '13', '14', '15', '16', '17', '18', '19'], highlight: '11 = Capital' },
      { uf: 'RJ', name: 'Rio de Janeiro', ddds: ['21', '22', '24'], highlight: '21 = Capital' },
      { uf: 'ES', name: 'Espírito Santo', ddds: ['27', '28'], highlight: '27 = Grande Vitória' },
      { uf: 'MG', name: 'Minas Gerais', ddds: ['31', '32', '33', '34', '35', '37', '38'], highlight: '31 = BH' },
    ],
  },
  {
    id: 'sul',
    region: 'Sul',
    emoji: '🌲',
    accentClass: 'border-emerald-400/40 text-emerald-200 bg-emerald-500/10',
    states: [
      { uf: 'PR', name: 'Paraná', ddds: ['41', '42', '43', '44', '45', '46'], highlight: '41 = Curitiba' },
      { uf: 'SC', name: 'Santa Catarina', ddds: ['47', '48', '49'], highlight: '48 = Florianópolis' },
      { uf: 'RS', name: 'Rio Grande do Sul', ddds: ['51', '53', '54', '55'], highlight: '51 = Porto Alegre' },
    ],
  },
  {
    id: 'centro-oeste',
    region: 'Centro-Oeste',
    emoji: '🌾',
    accentClass: 'border-amber-400/40 text-amber-200 bg-amber-500/10',
    states: [
      { uf: 'DF', name: 'Distrito Federal', ddds: ['61'], highlight: 'Brasília e entorno' },
      { uf: 'GO', name: 'Goiás', ddds: ['62', '64'], highlight: '62 = Goiânia' },
      { uf: 'MT', name: 'Mato Grosso', ddds: ['65', '66'], highlight: '65 = Cuiabá' },
      { uf: 'MS', name: 'Mato Grosso do Sul', ddds: ['67'], highlight: 'Campo Grande' },
    ],
  },
  {
    id: 'nordeste',
    region: 'Nordeste',
    emoji: '☀️',
    accentClass: 'border-orange-400/40 text-orange-200 bg-orange-500/10',
    states: [
      { uf: 'BA', name: 'Bahia', ddds: ['71', '73', '74', '75', '77'], highlight: '71 = Salvador' },
      { uf: 'SE', name: 'Sergipe', ddds: ['79'], highlight: 'Aracaju' },
      { uf: 'PE', name: 'Pernambuco', ddds: ['81', '87'], highlight: '81 = Recife' },
      { uf: 'AL', name: 'Alagoas', ddds: ['82'], highlight: 'Maceió' },
      { uf: 'PB', name: 'Paraíba', ddds: ['83'], highlight: 'João Pessoa' },
      { uf: 'RN', name: 'Rio Grande do Norte', ddds: ['84'], highlight: 'Natal' },
      { uf: 'CE', name: 'Ceará', ddds: ['85', '88'], highlight: '85 = Fortaleza' },
      { uf: 'PI', name: 'Piauí', ddds: ['86', '89'], highlight: '86 = Teresina' },
      { uf: 'MA', name: 'Maranhão', ddds: ['98', '99'], highlight: '98 = São Luís' },
    ],
  },
  {
    id: 'norte',
    region: 'Norte',
    emoji: '🦜',
    accentClass: 'border-lime-400/40 text-lime-200 bg-lime-500/10',
    states: [
      { uf: 'TO', name: 'Tocantins', ddds: ['63'], highlight: 'Palmas' },
      { uf: 'AC', name: 'Acre', ddds: ['68'], highlight: 'Rio Branco' },
      { uf: 'RO', name: 'Rondônia', ddds: ['69'], highlight: 'Porto Velho' },
      { uf: 'PA', name: 'Pará', ddds: ['91', '93', '94'], highlight: '91 = Belém' },
      { uf: 'AM', name: 'Amazonas', ddds: ['92', '97'], highlight: '92 = Manaus' },
      { uf: 'RR', name: 'Roraima', ddds: ['95'], highlight: 'Boa Vista' },
      { uf: 'AP', name: 'Amapá', ddds: ['96'], highlight: 'Macapá' },
    ],
  },
] as const

export const SIXTY_SECOND_STEPS: readonly SixtySecondStep[] = [
  {
    step: 1,
    timeWindow: '0–10s',
    title: 'Hemisfério & Clima',
    emoji: '🧭',
    focus: 'Olhe o céu, sombras e horizonte antes de se mover.',
    checks: ['Sol ao Sul (N) ou ao Norte (S)?', 'Solo vermelho, seco, tundra ou tropical?', 'Quais árvores dominam a paisagem?'],
    accentBorder: 'border-amber-400/45',
    accentText: 'text-amber-300',
  },
  {
    step: 2,
    timeWindow: '10–20s',
    title: 'Trânsito & Infraestrutura',
    emoji: '🚦',
    focus: 'Cheque a pista, carros, postes e balizadores.',
    checks: ['Mão inglesa (esquerda) ou direita?', 'Cor das placas de carro e faixas no chão', 'Tipo de poste de energia e telhados'],
    accentBorder: 'border-rose-400/45',
    accentText: 'text-rose-300',
  },
  {
    step: 3,
    timeWindow: '20–35s',
    title: 'Idioma & Escrita',
    emoji: '🔤',
    focus: 'Procure a primeira placa legível, loja ou caminhão.',
    checks: ['Alfabeto latino ou não latino?', 'Letras especiais (Ø, Ł, ß, Ñ, Ç, Ğ)?', 'Domínio de site (.br, .fr, .za, .cl)?'],
    accentBorder: 'border-cyan-400/45',
    accentText: 'text-cyan-300',
  },
  {
    step: 4,
    timeWindow: '35–50s',
    title: 'Números, Rodovias & DDDs',
    emoji: '🔢',
    focus: 'Afine o zoom dentro do país encontrado.',
    checks: ['No Brasil: leia DDDs (11–99) e BR-/UF-', 'Na Europa/EUA: números de rodovia e saída', 'Nome de cidade, rio, praia ou serra'],
    accentBorder: 'border-emerald-400/45',
    accentText: 'text-emerald-300',
  },
  {
    step: 5,
    timeWindow: '50–60s',
    title: 'Alinhamento pela Bússola',
    emoji: '🎯',
    focus: 'Garanta o pino seguro antes do cronômetro zerar.',
    checks: ['Coloque o pino no país confirmado cedo', 'Alinhe o ângulo exato da rua no mapa', 'Verifique curvas e esquinas vizinhas'],
    accentBorder: 'border-fuchsia-400/45',
    accentText: 'text-fuchsia-300',
  },
] as const

export const DETECTIVE_MINI_QUIZ: readonly DetectiveQuizQuestion[] = [
  {
    id: 'q-sol-norte',
    clueTitle: 'Pista do Céu',
    clueScenario: 'Você está em uma estrada seca de terra vermelha, carros na mão esquerda e o SOL está claramente inclinado para o NORTE.',
    clueBadges: ['Sol ao Norte', 'Mão Esquerda', 'Terra Vermelha'],
    options: ['Espanha', 'Austrália', 'Canadá', 'Alemanha'],
    correctIndex: 1,
    explanation: 'Sol ao Norte = Hemisfério Sul! Somado à mão esquerda e à terra vermelha seca, a combinação é a assinatura clássica do Outback da Austrália.',
    categoryId: 'bussola',
  },
  {
    id: 'q-placa-preta',
    clueTitle: 'Pista na Estrada',
    clueScenario: 'Você avista motos e carros com placas PRETAS de letras brancas, trânsito na mão esquerda e placas com a palavra "Jalan".',
    clueBadges: ['Placa Preta', 'Mão Esquerda', '"Jalan"'],
    options: ['Japão', 'Indonésia', 'Filipinas', 'Colômbia'],
    correctIndex: 1,
    explanation: 'Placa preta com texto branco + "Jalan" (rua) + mão esquerda entregam a Indonésia na hora!',
    categoryId: 'placas',
  },
  {
    id: 'q-letra-l-cortado',
    clueTitle: 'Pista no Outdoor',
    clueScenario: 'Em uma fachada aparece o texto "Łódź • Ulica • .pl" e postes de concreto com furos redondos.',
    clueBadges: ['Ł · ź', 'Ulica', '.pl'],
    options: ['Polônia', 'Noruega', 'Turquia', 'Romênia'],
    correctIndex: 0,
    explanation: 'O L cortado (Ł), a palavra "Ulica" e o domínio .pl são marcas registradas da Polônia.',
    categoryId: 'idiomas',
  },
  {
    id: 'q-ddd-brasil',
    clueTitle: 'Pista Brasileira',
    clueScenario: 'Você vê um muro pintado com "Ferreira Materiais — (48) 99812-0000" e ao fundo árvores em formato de candelabro (Araucárias).',
    clueBadges: ['DDD 48', 'Araucárias', 'Brasil'],
    options: ['Bahia', 'Santa Catarina', 'Minas Gerais', 'Pará'],
    correctIndex: 1,
    explanation: 'DDD 48 pertence à região de Florianópolis e Sul de Santa Catarina! Araucárias reforçam o Sul do Brasil.',
    categoryId: 'brasil',
  },
  {
    id: 'q-hangul',
    clueTitle: 'Pista de Alfabeto',
    clueScenario: 'As placas misturam símbolos geométricos com pequenos círculos (서울특별시) e os carros trafegam na mão direita com faixa amarela central.',
    clueBadges: ['Círculos na Escrita', 'Mão Direita', 'Faixa Amarela'],
    options: ['Japão', 'Taiwan', 'Coreia do Sul', 'Tailândia'],
    correctIndex: 2,
    explanation: 'O Hangul (Coreia do Sul) é fácil de reconhecer pelos pequenos círculos perfeitos e blocos geométricos. E ao contrário do Japão, dirige na mão direita!',
    categoryId: 'idiomas',
  },
  {
    id: 'q-islandia',
    clueTitle: 'Pista de Clima & Acostamento',
    clueScenario: 'Rochas vulcânicas cobertas de musgo amarelado, quase nenhuma árvore, balizadores totalmente AMARELOS na beira da pista e letras "Ð / Þ".',
    clueBadges: ['Balizador Amarelo', 'Musgo Vulcânico', 'Ð · Þ'],
    options: ['Islândia', 'Irlanda', 'Nova Zelândia', 'Chile'],
    correctIndex: 0,
    explanation: 'Balizadores amarelos brilhantes, paisagem vulcânica sem árvores e as letras especiais Ð/Þ são inconfundíveis da Islândia.',
    categoryId: 'infraestrutura',
  },
  {
    id: 'q-noruega-suecia',
    clueTitle: 'Duelo Nórdico',
    clueScenario: 'Estrada cercada por pinheiros escuros, casas de madeira vermelha, faixa central AMARELA e placas com a letra "Ø".',
    clueBadges: ['Faixa Amarela', 'Letra Ø', 'Fiordes'],
    options: ['Suécia', 'Finlândia', 'Noruega', 'Estônia'],
    correctIndex: 2,
    explanation: 'A Noruega se destaca dos vizinhos nórdicos por usar faixa central AMARELA na pista e a letra "Ø" (em vez do "Ö" sueco/finlandês).',
    categoryId: 'placas',
  },
  {
    id: 'q-cacto-br',
    clueTitle: 'Pista de Vegetação',
    clueScenario: 'Solo seco e pedregoso, vegetação cinza retorcida com cactos mandacaru e telefone com DDD (85) em um posto de combustível.',
    clueBadges: ['Caatinga', 'Mandacaru', 'DDD 85'],
    options: ['Ceará', 'Mato Grosso', 'Rio Grande do Sul', 'Amazonas'],
    correctIndex: 0,
    explanation: 'DDD 85 é a região metropolitana de Fortaleza (Ceará), no coração da Caatinga e litoral nordestino.',
    categoryId: 'vegetacao',
  },
] as const

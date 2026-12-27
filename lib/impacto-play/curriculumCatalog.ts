import type { SchoolStage } from './gradeResolution'

const SUBTOPICS_BY_THEME_AND_STAGE: Record<string, Record<SchoolStage, string[]>> = {
  conhecimentos_gerais: {
    ei: [
      'animais e sons da natureza',
      'estações do ano e clima',
      'profissões do dia a dia',
      'frutas, alimentos e cores',
      'meios de transporte conhecidos',
      'hábitos saudáveis e higiene',
    ],
    ef1: [
      'animais incríveis e recordes da natureza',
      'planetas do Sistema Solar e espaço',
      'inventos do dia a dia e curiosidades',
      'capitais, bandeiras e símbolos do Brasil',
      'profissões, trânsito e cidadania',
      'alimentos, vitaminas e corpo humano',
      'brincadeiras e culturas pelo mundo',
      'maravilhas e monumentos famosos',
    ],
    ef2: [
      'curiosidades científicas e espaço sideral',
      'países, bandeiras, idiomas e capitais',
      'grandes invenções e tecnologia no cotidiano',
      'recordes da natureza e ecologia global',
      'patrimônios mundiais e fatos históricos curiosos',
      'astronomia básica e fenômenos naturais',
      'cultura brasileira, folclore e gastronomia',
      'meio ambiente, reciclagem e sustentabilidade',
    ],
    em: [
      'atualidades científicas e exploração espacial',
      'geografia cultural, capitais e culturas do mundo',
      'inovações tecnológicas e inteligência artificial',
      'grandes marcos da humanidade e inventores',
      'biodiversidade, clima e sustentabilidade global',
      'curiosidades de arte, arquitetura e patrimônio',
      'cidadania digital e economia do cotidiano',
      'prêmios Nobel, literatura e cultura mundial',
    ],
  },
  matematica: {
    ei: ['contagem e quantidades', 'formas geométricas básicas', 'comparação maior e menor', 'sequências simples'],
    ef1: [
      'adição e subtração com troco',
      'tabuada e multiplicação prática',
      'divisão em partes iguais',
      'frações simples no dia a dia',
      'medidas de tempo e comprimento',
      'perímetro de figuras planas',
      'leitura de gráficos simples',
      'sistema monetário brasileiro',
    ],
    ef2: [
      'porcentagem e descontos',
      'razão e proporção',
      'regra de três simples',
      'equação do 1º grau',
      'área de triângulos e quadriláteros',
      'ângulos e polígonos',
      'potenciação e radiciação',
      'probabilidade básica',
      'números inteiros e negativos',
      'média aritmética e gráficos',
    ],
    em: [
      'função afim e gráficos',
      'função quadrática e vértice',
      'progressão aritmética e geométrica',
      'trigonometria no triângulo retângulo',
      'análise combinatória e contagem',
      'probabilidade condicional',
      'geometria espacial e volumes',
      'logaritmos e exponenciais',
      'estatística: média, mediana e desvio',
      'matemática financeira e juros compostos',
    ],
  },
  ciencias: {
    ei: ['partes do corpo humano', 'animais e seus habitats', 'plantas e água', 'dia e noite'],
    ef1: [
      'estados físicos da água',
      'cadeia alimentar simples',
      'partes da planta e germinação',
      'hábitos de higiene e saúde',
      'animais vertebrados e invertebrados',
      'sistema solar básico',
      'reciclagem e coleta seletiva',
      'sentidos do corpo humano',
    ],
    ef2: [
      'misturas homogêneas e heterogêneas',
      'camadas da Terra e rochas',
      'sistema digestório e respiratório',
      'sistema nervoso e órgãos dos sentidos',
      'máquinas simples e alavancas',
      'energia elétrica e circuitos simples',
      'classificação dos seres vivos e vírus/bactérias',
      'reprodução e genética introdutória',
      'modelos atômicos e tabela periódica inicial',
      'leis de Newton no cotidiano',
    ],
    em: [
      'divisão celular: mitose e meiose',
      'síntese proteica: DNA e RNA',
      'leis de Mendel e heredogramas',
      'ecologia: ciclos biogeoquímicos',
      'estequiometria e mol',
      'funções orgânicas e hidrocarbonetos',
      'equilíbrio químico e pH',
      'cinemática e gráficos de movimento',
      'termodinâmica e calorimetria',
      'eletrodinâmica e potência elétrica',
    ],
  },
  portugues: {
    ei: ['vogais e consoantes', 'rimas e sons iniciais', 'interpretação de frase curta', 'sinônimos simples'],
    ef1: [
      'separação de sílabas e tonicidade',
      'substantivos e adjetivos',
      'pontuação básica',
      'sinônimos e antônimos',
      'uso de M antes de P e B',
      'interpretação de tirinhas e fábulas',
      'tempos verbais básicos',
      'aumentativo e diminutivo',
    ],
    ef2: [
      'sujeito e predicado',
      'classes gramaticais (advérbio, conjunção, pronome)',
      'figuras de linguagem (metáfora, hipérbole, ironia)',
      'uso da crase',
      'regência e concordância verbal',
      'coesão e conectivos no texto',
      'gêneros textuais: crônica, notícia e charge',
      'interpretação de inferência',
    ],
    em: [
      'funções da linguagem',
      'variação linguística e norma culta',
      'orações subordinadas e conectivos argumentativos',
      'intertextualidade e ironia',
      'escolas literárias brasileiras (Barroco ao Modernismo)',
      'estrutura da dissertação argumentativa',
      'semântica: ambiguidade e polissemia',
      'vozes verbais e concordância nominal',
    ],
  },
  historia: {
    ei: ['família e comunidade', 'datas comemorativas e rotina', 'passado e presente dos objetos'],
    ef1: [
      'povos indígenas originários do Brasil',
      'chegada dos portugueses em 1500',
      'cultura africana na formação do Brasil',
      'imigração no Brasil',
      'independência do Brasil',
      'patrimônio histórico e memória',
    ],
    ef2: [
      'civilizações da Antiguidade (Egito e Mesopotâmia)',
      'Grécia e Roma antigas',
      'feudalismo na Idade Média',
      'grandes navegações e mercantilismo',
      'brasil colônia: açúcar e mineração',
      'iluminismo e Revolução Francesa',
      'Revolução Industrial',
      'Segundo Reinado e abolição da escravatura',
      'Proclamação da República',
      'Era Vargas e industrialização',
    ],
    em: [
      'crise de 1929 e ascensão dos totalitarismos',
      'Segunda Guerra Mundial',
      'Guerra Fria e mundo bipolar',
      'ditadura militar no Brasil e redemocratização',
      'descolonização da África e Ásia',
      'Constituição de 1988 e cidadania',
      'populismo na América Latina',
      'globalização e nova ordem mundial',
    ],
  },
  geografia: {
    ei: ['moradia e bairro', 'estações do ano', 'campo e cidade'],
    ef1: [
      'pontos cardeais e orientação',
      'paisagem natural e modificada',
      'regiões do Brasil',
      'rios, relevo e vegetação',
      'atividades econômicas: agricultura e indústria',
      'meios de transporte e comunicação',
    ],
    ef2: [
      'coordenadas geográficas e fusos horários',
      'biomas brasileiros',
      'climas do Brasil e fatores climáticos',
      'bacias hidrográficas brasileiras',
      'urbanização e metropolização',
      'fontes de energia renováveis e fósseis',
      'continentes e placas tectônicas',
      'demografia e pirâmide etária',
    ],
    em: [
      'geopolítica contemporânea e blocos econômicos',
      'agronegócio, reforma agrária e estrutura fundiária',
      'industrialização brasileira e desconcentração',
      'impactos ambientais urbanos e ilhas de calor',
      'fluxos migratórios internacionais',
      'cartografia: escalas e projeções',
      'matriz energética mundial e transição verde',
    ],
  },
  logica: {
    ei: ['sequência de cores e formas', 'qual figura não pertence ao grupo', 'contagem lógica'],
    ef1: ['sequências numéricas simples', 'charadas de posição e ordem', 'verdadeiro ou falso básico', 'padrões geométricos'],
    ef2: ['progressões e padrões numéricos', 'dedução com 3 personagens', 'proporções lógicas', 'conjuntos e interseção', 'raciocínio combinatório simples'],
    em: ['proposições lógicas e negação', 'implicação lógica (se... então)', 'análise de suficiência de dados', 'permutações e probabilidade lógica', 'paradoxos e inferência'],
  },
  arte: {
    ei: ['cores primárias e secundárias', 'instrumentos musicais', 'desenho e colagem'],
    ef1: ['cores quentes e frias', 'folclore e danças brasileiras', 'artes visuais e escultura', 'ritmo e sons na música'],
    ef2: ['Renascimento artístico', 'Barroco brasileiro (Aleijadinho)', 'Semana de Arte Moderna de 1922', 'arte indígena e afro-brasileira', 'teatro e elementos cênicos'],
    em: ['vanguardas europeias (Cubismo, Surrealismo, Expressionismo)', 'Tropicália e música popular brasileira', 'arte contemporânea e instalações', 'arquitetura modernista brasileira', 'fotografia e cinema como linguagem'],
  },
  esportes: {
    ei: ['brincadeiras tradicionais', 'esportes com bola', 'trabalho em equipe'],
    ef1: ['regras básicas do futebol e futsal', 'atletismo: corridas e saltos', 'esportes olímpicos conhecidos', 'importância do aquecimento'],
    ef2: ['voleibol e basquete: fundamentos', 'Olimpíadas e Paralimpíadas', 'esportes de raquete e rede', 'lutas e capoeira como patrimônio', 'benefícios cardiorrespiratórios do exercício'],
    em: ['fisiologia do exercício e frequência cardíaca', 'esportes de aventura e inclusão', 'história dos Jogos Olímpicos modernos', 'doping e ética esportiva', 'sedentarismo e qualidade de vida'],
  },
  series_tv: {
    ei: ['desenhos educativos clássicos', 'personagens de animações infantis', 'filmes de animação em família'],
    ef1: ['animações da Pixar e Disney', 'séries infantis brasileiras', 'desenhos de aventura e amizade', 'personagens icônicos de animações'],
    ef2: ['séries infantojuvenis de mistério e fantasia', 'animes populares adequados à idade', 'programas clássicos da TV brasileira', 'universos animados de ficção'],
    em: ['séries de ficção científica e mistério', 'adaptações literárias na TV e streaming', 'documentários e séries históricas', 'história das animações e sitcoms'],
  },
  entretenimento: {
    ei: ['músicas infantis e instrumentos', 'filmes de animação musicais', 'jogos educativos clássicos'],
    ef1: ['trilhas sonoras de filmes infantis', 'jogos de tabuleiro e videogame familiares', 'cultura popular brasileira', 'personagens de cinema infantil'],
    ef2: ['história dos videogames', 'gêneros musicais brasileiros', 'efeitos especiais e animação no cinema', 'cultura geek e quadrinhos'],
    em: ['cinema nacional e premiações', 'movimentos musicais globais e brasileiros', 'design de jogos e narrativa interativa', 'cultura pop, streaming e literatura jovem'],
  },
}

function normalizeKey(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/**
 * Picks 2-4 underrepresented subtopics for the requested theme and school stage,
 * avoiding topics already covered in recent student history or bank items to prevent LLM mode collapse.
 */
export function pickUnderrepresentedSubtopics(params: {
  theme: string
  stage: SchoolStage
  usedTextsOrSubtopics?: string[]
  count?: number
}): { chosen: string[]; avoidConcepts: string[] } {
  const { theme, stage, usedTextsOrSubtopics = [], count = 3 } = params
  const stageMap = SUBTOPICS_BY_THEME_AND_STAGE[theme]
  if (!stageMap) {
    // For 'aleatorio' (excluding simulados), sample across diverse core & general-knowledge themes
    const pool = [
      'conhecimentos_gerais',
      'matematica',
      'ciencias',
      'portugues',
      'historia',
      'geografia',
      'logica',
      'arte',
      'esportes',
    ].flatMap(th => SUBTOPICS_BY_THEME_AND_STAGE[th]?.[stage] || [])
    if (pool.length === 0) return { chosen: [], avoidConcepts: [] }
    return scoreAndPickSubtopics(pool, usedTextsOrSubtopics, count)
  }

  const list = stageMap[stage] || stageMap.ef2 || []
  return scoreAndPickSubtopics(list, usedTextsOrSubtopics, count)
}

function scoreAndPickSubtopics(
  candidates: string[],
  usedTextsOrSubtopics: string[],
  count: number
): { chosen: string[]; avoidConcepts: string[] } {
  const normalizedUsed = usedTextsOrSubtopics.map(normalizeKey).filter(Boolean)

  const scored = candidates.map(sub => {
    const tokens = normalizeKey(sub)
      .split(/\s+/)
      .filter(t => t.length >= 4)
    let hits = 0
    for (const used of normalizedUsed) {
      if (tokens.some(tok => used.includes(tok))) hits++
    }
    return { sub, hits, rand: Math.random() }
  })

  scored.sort((a, b) => {
    if (a.hits !== b.hits) return a.hits - b.hits
    return a.rand - b.rand
  })

  const chosen = scored.slice(0, count).map(s => s.sub)
  const avoidConcepts = scored
    .filter(s => s.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 6)
    .map(s => s.sub)

  return { chosen, avoidConcepts }
}

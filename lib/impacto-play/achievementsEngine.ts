import { calculateLevel, getPeriodKey } from './rewards'
import { applyRewardMultiplier, getEffectiveRewardMultipliers } from './playConfig'
import { isSyntheticLiveRoomDuelRow } from './unifiedHistory'

export interface PlayMissionSeed {
  id: string
  type: 'daily' | 'weekly' | 'epic'
  title: string
  description: string
  criteria: string
  target_count: number
  reward_xp: number
  reward_coins: number
}

export interface PlayAchievementSeed {
  id: string
  title: string
  description: string
  icon: string
  category:
    | 'geral'
    | 'questoes'
    | 'materias'
    | 'duelos'
    | 'xp'
    | 'nivel'
    | 'moedas'
    | 'streak'
    | 'avatar'
    | 'missoes'
    | 'ranking'
    | 'supremo'
  criteria: string
  required_count: number
  reward_xp: number
  reward_coins: number
}

export const PLAY_MISSIONS_CATALOG: PlayMissionSeed[] = [
  // Diárias
  {
    id: 'daily-solo-1',
    type: 'daily',
    title: 'Aquecimento Diário',
    description: 'Complete 1 partida no Treino Solo hoje.',
    criteria: 'duel_solo_completed',
    target_count: 1,
    reward_xp: 45,
    reward_coins: 15,
  },
  {
    id: 'daily-challenge-1',
    type: 'daily',
    title: 'Duelo de Rivais',
    description: 'Conclua 1 desafio contra um colega hoje.',
    criteria: 'duel_challenge_completed',
    target_count: 1,
    reward_xp: 65,
    reward_coins: 25,
  },
  {
    id: 'daily-correct-5',
    type: 'daily',
    title: 'Mira Certeira',
    description: 'Acerte 5 questões hoje em qualquer modo.',
    criteria: 'question_correct',
    target_count: 5,
    reward_xp: 55,
    reward_coins: 18,
  },
  {
    id: 'daily-realtime-1',
    type: 'daily',
    title: 'Adrenalina Ao Vivo',
    description: 'Participe de 1 duelo ao vivo ou Arena da Turma.',
    criteria: 'duel_realtime_completed',
    target_count: 1,
    reward_xp: 75,
    reward_coins: 25,
  },
  // Semanais
  {
    id: 'weekly-duels-5',
    type: 'weekly',
    title: 'Guerreiro da Semana',
    description: 'Conclua 5 partidas na semana em qualquer modo.',
    criteria: 'duel_completed',
    target_count: 5,
    reward_xp: 160,
    reward_coins: 50,
  },
  {
    id: 'weekly-solo-5',
    type: 'weekly',
    title: 'Treino Consistente',
    description: 'Complete 5 partidas no Treino Solo esta semana.',
    criteria: 'duel_solo_completed',
    target_count: 5,
    reward_xp: 140,
    reward_coins: 55,
  },
  {
    id: 'weekly-challenge-3',
    type: 'weekly',
    title: 'Semana de Combate',
    description: 'Complete 3 duelos por turno contra colegas na semana.',
    criteria: 'duel_challenge_completed',
    target_count: 3,
    reward_xp: 180,
    reward_coins: 65,
  },
  {
    id: 'weekly-correct-25',
    type: 'weekly',
    title: 'Maratona do Saber',
    description: 'Acerte 25 questões esta semana.',
    criteria: 'question_correct',
    target_count: 25,
    reward_xp: 220,
    reward_coins: 65,
  },
  {
    id: 'weekly-realtime-3',
    type: 'weekly',
    title: 'Estrela da Lousa',
    description: 'Participe de 3 batalhas Ao Vivo esta semana.',
    criteria: 'duel_realtime_completed',
    target_count: 3,
    reward_xp: 200,
    reward_coins: 70,
  },
  // Épicas
  {
    id: 'epic-avatar-1',
    type: 'epic',
    title: 'Estilo Próprio',
    description: 'Personalize seu avatar na Loja/Estúdio.',
    criteria: 'avatar_customized',
    target_count: 1,
    reward_xp: 60,
    reward_coins: 20,
  },
  {
    id: 'epic-correct-150',
    type: 'epic',
    title: 'Sábio Imparável',
    description: 'Acumule 150 respostas corretas na jornada.',
    criteria: 'question_correct',
    target_count: 150,
    reward_xp: 600,
    reward_coins: 220,
  },
  {
    id: 'epic-duels-25',
    type: 'epic',
    title: 'Lenda do Coliseu',
    description: 'Complete 25 batalhas no Impacto Play.',
    criteria: 'duel_completed',
    target_count: 25,
    reward_xp: 700,
    reward_coins: 300,
  },
]

export const PLAY_ACHIEVEMENTS_CATALOG: PlayAchievementSeed[] = [
  // ── Geral ──────────────────────────────────────────────────────────────────
  {
    id: 'ach-first-play',
    title: 'Primeiro Passo',
    description: 'Entrou na arena do Impacto Play pela primeira vez.',
    icon: '🚀',
    category: 'geral',
    criteria: 'login',
    required_count: 1,
    reward_xp: 15,
    reward_coins: 10,
  },
  {
    id: 'ach-early-bird',
    title: 'Alvorada de Ouro',
    description: 'Estudou e respondeu desafios bem cedo, antes das 8h.',
    icon: '🌅',
    category: 'geral',
    criteria: 'early_bird',
    required_count: 1,
    reward_xp: 45,
    reward_coins: 20,
  },
  {
    id: 'ach-night-owl',
    title: 'Voo da Coruja',
    description: 'Manteve o foco estudando após as 22h.',
    icon: '🦉',
    category: 'geral',
    criteria: 'night_owl',
    required_count: 1,
    reward_xp: 45,
    reward_coins: 20,
  },
  {
    id: 'ach-weekend-study',
    title: 'Saber Não Tem Folga',
    description: 'Respondeu desafios no sábado ou domingo.',
    icon: '📆',
    category: 'geral',
    criteria: 'weekend_study',
    required_count: 1,
    reward_xp: 45,
    reward_coins: 20,
  },

  // ── Questões (Acertos) ────────────────────────────────────────────────────
  {
    id: 'ach-correct-1',
    title: 'Código Quebrado',
    description: 'Acertou sua primeira questão na arena.',
    icon: '🧠',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 1,
    reward_xp: 25,
    reward_coins: 10,
  },
  {
    id: 'ach-correct-5',
    title: 'Mente Focada',
    description: 'Provou seu valor acertando 5 questões no total.',
    icon: '💡',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 5,
    reward_xp: 45,
    reward_coins: 20,
  },
  {
    id: 'ach-correct-10',
    title: 'Analista do Saber',
    description: 'Analisou e acertou 10 questões com precisão.',
    icon: '📊',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 10,
    reward_xp: 65,
    reward_coins: 25,
  },
  {
    id: 'ach-correct-25',
    title: 'Mente Afiada',
    description: 'Alcançou 25 respostas corretas.',
    icon: '🎯',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 25,
    reward_xp: 110,
    reward_coins: 45,
  },
  {
    id: 'ach-correct-50',
    title: 'Meio Caminho Andado',
    description: 'Cinquenta acertos! O conhecimento está se solidificando.',
    icon: '🌟',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 50,
    reward_xp: 180,
    reward_coins: 70,
  },
  {
    id: 'ach-correct-100',
    title: 'Enciclopédia Viva',
    description: 'Incríveis 100 acertos acumulados!',
    icon: '📚',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 100,
    reward_xp: 280,
    reward_coins: 110,
  },
  {
    id: 'ach-correct-200',
    title: 'Mestre da Lógica',
    description: 'Alcançou impressionantes 200 questões corretas.',
    icon: '🧙‍♂️',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 200,
    reward_xp: 500,
    reward_coins: 200,
  },
  {
    id: 'ach-correct-500',
    title: 'Entidade Cósmica',
    description: '500 acertos! Sua mente transcendeu os limites do comum.',
    icon: '🌌',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 500,
    reward_xp: 1000,
    reward_coins: 400,
  },

  // ── Matérias / Disciplinas ────────────────────────────────────────────────
  {
    id: 'ach-math-10',
    title: 'O Pitágoras Moderno',
    description: '10 acertos em Matemática na arena.',
    icon: '🧮',
    category: 'materias',
    criteria: 'math_correct',
    required_count: 10,
    reward_xp: 75,
    reward_coins: 30,
  },
  {
    id: 'ach-math-50',
    title: 'Oráculo da Equação',
    description: '50 acertos magistrais em Matemática!',
    icon: '📐',
    category: 'materias',
    criteria: 'math_correct',
    required_count: 50,
    reward_xp: 260,
    reward_coins: 110,
  },
  {
    id: 'ach-port-10',
    title: 'Domínio das Palavras',
    description: '10 acertos impecáveis em Português.',
    icon: '📖',
    category: 'materias',
    criteria: 'portuguese_correct',
    required_count: 10,
    reward_xp: 75,
    reward_coins: 30,
  },
  {
    id: 'ach-port-50',
    title: 'Escriba Ancestral',
    description: '50 acertos brilhantes em Português!',
    icon: '✒️',
    category: 'materias',
    criteria: 'portuguese_correct',
    required_count: 50,
    reward_xp: 260,
    reward_coins: 110,
  },
  {
    id: 'ach-sci-10',
    title: 'A Química Natural',
    description: 'Desvendou o universo com 10 acertos em Ciências.',
    icon: '🔬',
    category: 'materias',
    criteria: 'science_correct',
    required_count: 10,
    reward_xp: 75,
    reward_coins: 30,
  },
  {
    id: 'ach-sci-50',
    title: 'O Físico Quântico',
    description: '50 acertos em Ciências da Natureza!',
    icon: '🧪',
    category: 'materias',
    criteria: 'science_correct',
    required_count: 50,
    reward_xp: 260,
    reward_coins: 110,
  },
  {
    id: 'ach-hist-10',
    title: 'Guardião do Tempo',
    description: 'Dominou o passado com 10 acertos em História.',
    icon: '🏺',
    category: 'materias',
    criteria: 'history_correct',
    required_count: 10,
    reward_xp: 75,
    reward_coins: 30,
  },
  {
    id: 'ach-hist-50',
    title: 'Imperador da História',
    description: '50 acertos fulminantes em História!',
    icon: '🏛️',
    category: 'materias',
    criteria: 'history_correct',
    required_count: 50,
    reward_xp: 260,
    reward_coins: 110,
  },
  {
    id: 'ach-geo-10',
    title: 'Cidadão do Mundo',
    description: 'Explorou o planeta com 10 acertos em Geografia.',
    icon: '🌍',
    category: 'materias',
    criteria: 'geography_correct',
    required_count: 10,
    reward_xp: 75,
    reward_coins: 30,
  },
  {
    id: 'ach-geo-50',
    title: 'Efeito Bússola',
    description: '50 acertos formidáveis em Geografia!',
    icon: '🧭',
    category: 'materias',
    criteria: 'geography_correct',
    required_count: 50,
    reward_xp: 260,
    reward_coins: 110,
  },
  {
    id: 'ach-polymath-5',
    title: 'O Polímata Vencedor',
    description: 'Acertou pelo menos 3 questões em 5 temas ou matérias distintas.',
    icon: '🎓',
    category: 'materias',
    criteria: 'subjects_mastered',
    required_count: 5,
    reward_xp: 160,
    reward_coins: 70,
  },

  // ── Duelos (Vitórias, Gerais e Modos) ─────────────────────────────────────
  {
    id: 'ach-win-1',
    title: 'Primeira Vitória',
    description: 'Venceu seu primeiro duelo competitivo.',
    icon: '⚔️',
    category: 'duelos',
    criteria: 'duel_win',
    required_count: 1,
    reward_xp: 50,
    reward_coins: 20,
  },
  {
    id: 'ach-win-10',
    title: 'Imbatível na Turma',
    description: 'Acumulou 10 vitórias em duelos.',
    icon: '👑',
    category: 'duelos',
    criteria: 'duel_win',
    required_count: 10,
    reward_xp: 180,
    reward_coins: 70,
  },
  {
    id: 'ach-win-25',
    title: 'Mestre dos Duelos',
    description: '25 vitórias conquistadas na arena!',
    icon: '🥇',
    category: 'duelos',
    criteria: 'duel_win',
    required_count: 25,
    reward_xp: 380,
    reward_coins: 150,
  },
  {
    id: 'ach-win-50',
    title: 'Imperador da Arena',
    description: '50 vitórias! Seu trono no topo da arena é inabalável.',
    icon: '🌋',
    category: 'duelos',
    criteria: 'duel_win',
    required_count: 50,
    reward_xp: 750,
    reward_coins: 300,
  },
  {
    id: 'ach-duels-1',
    title: 'Primeiro Combate',
    description: 'Completou sua primeira partida na arena.',
    icon: '🥊',
    category: 'duelos',
    criteria: 'duel_completed',
    required_count: 1,
    reward_xp: 35,
    reward_coins: 15,
  },
  {
    id: 'ach-duels-5',
    title: 'Gladiador em Ascensão',
    description: 'Disputou 5 partidas no Impacto Play.',
    icon: '🛡️',
    category: 'duelos',
    criteria: 'duel_completed',
    required_count: 5,
    reward_xp: 95,
    reward_coins: 40,
  },
  {
    id: 'ach-duels-20',
    title: 'Coliseu Pessoal',
    description: '20 partidas concluídas. Seu nome já ressoa na arena!',
    icon: '🏟️',
    category: 'duelos',
    criteria: 'duel_completed',
    required_count: 20,
    reward_xp: 240,
    reward_coins: 95,
  },
  {
    id: 'ach-duels-50',
    title: 'Veterano da Arena',
    description: '50 batalhas de conhecimento concluídas!',
    icon: '🔱',
    category: 'duelos',
    criteria: 'duel_completed',
    required_count: 50,
    reward_xp: 520,
    reward_coins: 210,
  },
  {
    id: 'ach-solo-1',
    title: 'Lobo Solitário',
    description: 'Completou seu primeiro Desafio Solo adaptativo.',
    icon: '🎮',
    category: 'duelos',
    criteria: 'duel_solo_completed',
    required_count: 1,
    reward_xp: 30,
    reward_coins: 15,
  },
  {
    id: 'ach-solo-10',
    title: 'Solitário Implacável',
    description: '10 Treinos Solo concluídos com foco total.',
    icon: '🧘',
    category: 'duelos',
    criteria: 'duel_solo_completed',
    required_count: 10,
    reward_xp: 120,
    reward_coins: 50,
  },
  {
    id: 'ach-solo-50',
    title: 'Mestre das Sombras',
    description: '50 Treinos Solo concluídos. Disciplina pura!',
    icon: '🌑',
    category: 'duelos',
    criteria: 'duel_solo_completed',
    required_count: 50,
    reward_xp: 400,
    reward_coins: 160,
  },
  {
    id: 'ach-chal-1',
    title: 'O Desafiador',
    description: 'Enfrentou um colega em seu primeiro Duelo 1v1 por Turno.',
    icon: '⚔️',
    category: 'duelos',
    criteria: 'duel_challenge_completed',
    required_count: 1,
    reward_xp: 45,
    reward_coins: 20,
  },
  {
    id: 'ach-chal-10',
    title: 'Caçador de Rivais',
    description: '10 desafios por turno contra colegas concluídos!',
    icon: '💀',
    category: 'duelos',
    criteria: 'duel_challenge_completed',
    required_count: 10,
    reward_xp: 180,
    reward_coins: 75,
  },
  {
    id: 'ach-rt-1',
    title: 'Iniciante Ao Vivo',
    description: 'Participou da sua primeira Sala Ao Vivo ou Kahoot da Turma.',
    icon: '📺',
    category: 'duelos',
    criteria: 'duel_realtime_completed',
    required_count: 1,
    reward_xp: 55,
    reward_coins: 25,
  },
  {
    id: 'ach-rt-5',
    title: 'Combatente Ao Vivo',
    description: '5 batalhas ao vivo disputadas em tempo real.',
    icon: '🔴',
    category: 'duelos',
    criteria: 'duel_realtime_completed',
    required_count: 5,
    reward_xp: 150,
    reward_coins: 60,
  },
  {
    id: 'ach-rt-20',
    title: 'Gladiador Digital',
    description: '20 batalhas ao vivo! Reflexos de campeão.',
    icon: '⚡',
    category: 'duelos',
    criteria: 'duel_realtime_completed',
    required_count: 20,
    reward_xp: 360,
    reward_coins: 150,
  },

  // ── Nível e XP ────────────────────────────────────────────────────────────
  {
    id: 'ach-lvl-2',
    title: 'Primeira Evolução',
    description: 'Atingiu o Nível 2 no Impacto Play.',
    icon: '🌱',
    category: 'nivel',
    criteria: 'level',
    required_count: 2,
    reward_xp: 30,
    reward_coins: 15,
  },
  {
    id: 'ach-lvl-5',
    title: 'Avanço de Tier',
    description: 'Nível 5 alcançado! Você deixou de ser iniciante.',
    icon: '🥉',
    category: 'nivel',
    criteria: 'level',
    required_count: 5,
    reward_xp: 70,
    reward_coins: 35,
  },
  {
    id: 'ach-lvl-10',
    title: 'Status de Veterano',
    description: 'Nível 10! Seu nome já se destaca na escola.',
    icon: '🥈',
    category: 'nivel',
    criteria: 'level',
    required_count: 10,
    reward_xp: 150,
    reward_coins: 70,
  },
  {
    id: 'ach-lvl-20',
    title: 'Potencial Desbloqueado',
    description: 'Chegou ao Nível 20! Evolução imparável.',
    icon: '💎',
    category: 'nivel',
    criteria: 'level',
    required_count: 20,
    reward_xp: 320,
    reward_coins: 140,
  },
  {
    id: 'ach-lvl-50',
    title: 'Herdeiro do Status',
    description: 'Alcançou o esplendor do Nível 50!',
    icon: '💥',
    category: 'nivel',
    criteria: 'level',
    required_count: 50,
    reward_xp: 800,
    reward_coins: 380,
  },
  {
    id: 'ach-xp-1000',
    title: 'O Primeiro Milênio',
    description: 'Acumulou 1.000 XP no Impacto Play.',
    icon: '☄️',
    category: 'xp',
    criteria: 'xp',
    required_count: 1000,
    reward_xp: 70,
    reward_coins: 35,
  },
  {
    id: 'ach-xp-5000',
    title: 'Alta Voltagem',
    description: 'Alcançou impressionantes 5.000 XP de jornada.',
    icon: '✨',
    category: 'xp',
    criteria: 'xp',
    required_count: 5000,
    reward_xp: 180,
    reward_coins: 85,
  },
  {
    id: 'ach-xp-10000',
    title: 'Titã do Conhecimento',
    description: '10.000 XP! Você é referência entre os estudantes.',
    icon: '🔮',
    category: 'xp',
    criteria: 'xp',
    required_count: 10000,
    reward_xp: 360,
    reward_coins: 170,
  },
  {
    id: 'ach-xp-50000',
    title: 'O Supremo',
    description: '50.000 XP! Marca lendária para poucos escolhidos.',
    icon: '👑',
    category: 'xp',
    criteria: 'xp',
    required_count: 50000,
    reward_xp: 1000,
    reward_coins: 450,
  },

  // ── Moedas ────────────────────────────────────────────────────────────────
  {
    id: 'ach-coins-200',
    title: 'Primeiro Tesouro',
    description: 'Acumulou 400 moedas em caixa jogando na arena.',
    icon: '🪙',
    category: 'moedas',
    criteria: 'coins',
    required_count: 400,
    reward_xp: 40,
    reward_coins: 0,
  },
  {
    id: 'ach-coins-500',
    title: 'Cofre Cheio',
    description: 'Manteve 800 moedas guardadas para itens épicos.',
    icon: '💰',
    category: 'moedas',
    criteria: 'coins',
    required_count: 800,
    reward_xp: 80,
    reward_coins: 0,
  },
  {
    id: 'ach-coins-1000',
    title: 'Riqueza Contida',
    description: 'Alcançou 1.500 moedas simultâneas em conta!',
    icon: '🐷',
    category: 'moedas',
    criteria: 'coins',
    required_count: 1500,
    reward_xp: 160,
    reward_coins: 0,
  },
  {
    id: 'ach-coins-3000',
    title: 'Banqueiro da Arena',
    description: 'Incríveis 3.500 moedas acumuladas!',
    icon: '🏦',
    category: 'moedas',
    criteria: 'coins',
    required_count: 3500,
    reward_xp: 350,
    reward_coins: 0,
  },

  // ── Sequência (Streak) ────────────────────────────────────────────────────
  {
    id: 'ach-streak-2',
    title: 'A Chama se Acende',
    description: 'Manteve o foco por 2 dias seguidos.',
    icon: '🕯️',
    category: 'streak',
    criteria: 'streak',
    required_count: 2,
    reward_xp: 30,
    reward_coins: 15,
  },
  {
    id: 'ach-streak-3',
    title: 'Pegando Ritmo',
    description: 'Estudou e jogou por 3 dias seguidos.',
    icon: '🔥',
    category: 'streak',
    criteria: 'streak',
    required_count: 3,
    reward_xp: 50,
    reward_coins: 20,
  },
  {
    id: 'ach-streak-7',
    title: 'Semana Invicta',
    description: 'Manteve sequência de 7 dias consecutivos!',
    icon: '💎',
    category: 'streak',
    criteria: 'streak',
    required_count: 7,
    reward_xp: 140,
    reward_coins: 55,
  },
  {
    id: 'ach-streak-15',
    title: 'Ritmo Implacável',
    description: '15 dias seguidos estudando e competindo!',
    icon: '⚡',
    category: 'streak',
    criteria: 'streak',
    required_count: 15,
    reward_xp: 280,
    reward_coins: 110,
  },
  {
    id: 'ach-streak-30',
    title: 'Hábito Cristalizado',
    description: '30 dias seguidos de ofensiva! Disciplina absoluta.',
    icon: '🏆',
    category: 'streak',
    criteria: 'streak',
    required_count: 30,
    reward_xp: 600,
    reward_coins: 250,
  },

  // ── Avatar & Loja ─────────────────────────────────────────────────────────
  {
    id: 'ach-avatar',
    title: 'Identidade Visual',
    description: 'Personalizou sua Capivara no estúdio após entrar em combate ou comprar um item.',
    icon: '🎭',
    category: 'avatar',
    criteria: 'avatar_customized',
    required_count: 1,
    reward_xp: 20,
    reward_coins: 10,
  },
  {
    id: 'ach-item-buy-1',
    title: 'O Primeiro Luxo',
    description: 'Comprou seu primeiro item na Loja de Capivaras.',
    icon: '🛍️',
    category: 'avatar',
    criteria: 'items_purchased',
    required_count: 1,
    reward_xp: 35,
    reward_coins: 15,
  },
  {
    id: 'ach-items-5',
    title: 'Guarda-Roupa Premium',
    description: 'Desbloqueou 5 novos itens além dos iniciais na Loja de Capivaras.',
    icon: '👕',
    category: 'avatar',
    criteria: 'items_owned',
    required_count: 5,
    reward_xp: 80,
    reward_coins: 35,
  },
  {
    id: 'ach-items-12',
    title: 'Museu Pessoal',
    description: 'Possui 12 novos itens desbloqueados no seu estúdio!',
    icon: '🏺',
    category: 'avatar',
    criteria: 'items_owned',
    required_count: 12,
    reward_xp: 220,
    reward_coins: 90,
  },
  {
    id: 'ach-full-avatar',
    title: 'Obra de Arte',
    description: 'Equipou Capivara, Fundo e Borda personalizados juntos.',
    icon: '🎨',
    category: 'avatar',
    criteria: 'full_avatar',
    required_count: 1,
    reward_xp: 45,
    reward_coins: 20,
  },
  {
    id: 'ach-stickers-1',
    title: 'Grafite Digital',
    description: 'Equipou pelo menos 1 sticker estiloso no avatar.',
    icon: '✨',
    category: 'avatar',
    criteria: 'stickers_equipped',
    required_count: 1,
    reward_xp: 30,
    reward_coins: 15,
  },
  {
    id: 'ach-rare-item',
    title: 'Gosto Elevado',
    description: 'Desbloqueou um item Raro ou superior na Loja.',
    icon: '💠',
    category: 'avatar',
    criteria: 'rare_item',
    required_count: 1,
    reward_xp: 100,
    reward_coins: 0,
  },
  {
    id: 'ach-legendary-item',
    title: 'Cintilante',
    description: 'Conquistou um item Lendário na Loja de Capivaras!',
    icon: '🌟',
    category: 'avatar',
    criteria: 'legendary_item',
    required_count: 1,
    reward_xp: 280,
    reward_coins: 0,
  },

  // ── Missões ───────────────────────────────────────────────────────────────
  {
    id: 'ach-missions-1',
    title: 'Missão Dada...',
    description: '...é missão cumprida! Resgatou sua primeira missão.',
    icon: '🎯',
    category: 'missoes',
    criteria: 'missions_completed',
    required_count: 1,
    reward_xp: 40,
    reward_coins: 15,
  },
  {
    id: 'ach-missions-5',
    title: 'Primeiras Caçadas',
    description: 'Concluiu 5 missões na arena.',
    icon: '🏹',
    category: 'missoes',
    criteria: 'missions_completed',
    required_count: 5,
    reward_xp: 90,
    reward_coins: 35,
  },
  {
    id: 'ach-missions-10',
    title: 'Caçador Experiente',
    description: '10 missões completadas e resgatadas!',
    icon: '♟️',
    category: 'missoes',
    criteria: 'missions_completed',
    required_count: 10,
    reward_xp: 180,
    reward_coins: 75,
  },
  {
    id: 'ach-missions-25',
    title: 'Mestre das Missões',
    description: '25 missões concluídas! Dedicação exemplar.',
    icon: '🦸',
    category: 'missoes',
    criteria: 'missions_completed',
    required_count: 25,
    reward_xp: 400,
    reward_coins: 160,
  },
  {
    id: 'ach-mission-epic',
    title: 'Glória Épica',
    description: 'Completou sua primeira missão Épica!',
    icon: '🌋',
    category: 'missoes',
    criteria: 'epic_mission',
    required_count: 1,
    reward_xp: 260,
    reward_coins: 110,
  },

  // ── Ranking ───────────────────────────────────────────────────────────────
  {
    id: 'ach-rank-10',
    title: 'No Topo da Pirâmide',
    description: 'Entrou no Top 10 do Ranking Escolar (mín. 3 partidas, 300 XP e 10 competidores ativos).',
    icon: '🏔️',
    category: 'ranking',
    criteria: 'ranking_position',
    required_count: 1,
    reward_xp: 100,
    reward_coins: 40,
  },
  {
    id: 'ach-rank-3',
    title: 'Pódio Escolar',
    description: 'Alcançou o Top 3 do Ranking Escolar (mín. 5 partidas, 600 XP e 10 competidores ativos).',
    icon: '🥉',
    category: 'ranking',
    criteria: 'ranking_top3',
    required_count: 1,
    reward_xp: 200,
    reward_coins: 85,
  },
  {
    id: 'ach-rank-1',
    title: 'Trono Incontestado',
    description: 'Alcançou o 1º LUGAR no Ranking (mín. 10 partidas, 1.200 XP e 10 competidores ativos).',
    icon: '👑',
    category: 'ranking',
    criteria: 'ranking_first',
    required_count: 1,
    reward_xp: 400,
    reward_coins: 180,
  },

  // ── Supremo ───────────────────────────────────────────────────────────────
  {
    id: 'ach-all-30',
    title: 'Colecionador de Elite',
    description: 'Desbloqueou 30 conquistas diferentes no Impacto Play.',
    icon: '🎖️',
    category: 'supremo',
    criteria: 'all_achievements',
    required_count: 30,
    reward_xp: 600,
    reward_coins: 250,
  },
  {
    id: 'ach-all-60',
    title: 'IMPACTO ABSOLUTO',
    description: 'Desbloqueou 60 conquistas! Nome imortal no Hall da Fama.',
    icon: '🏆',
    category: 'supremo',
    criteria: 'all_achievements',
    required_count: 60,
    reward_xp: 1800,
    reward_coins: 800,
  },
]

export interface AchievementPlayerMetrics {
  xp: number
  coins: number
  level: number
  streakBest: number
  duelWins: number
  totalCorrect: number
  correctByTheme: Record<string, number>
  distinctThemesCorrect: number
  duelCompletedTotal: number
  duelSoloCompleted: number
  duelChallengeCompleted: number
  duelRealtimeCompleted: number
  missionsCompletedTotal: number
  epicMissionsCompleted: number
  itemsOwnedTotal: number
  itemsPurchasedTotal: number
  hasRareItem: boolean
  hasLegendaryItem: boolean
  avatarCustomized: boolean
  fullAvatarEquipped: boolean
  stickersEquippedCount: number
  earlyBirdCount: number
  nightOwlCount: number
  weekendStudyCount: number
  rankingPosition: number | null
  activeRankedPlayers: number
  unlockedNonSupremeCount: number
}

export function evaluateAchievementMetric(
  criteria: string,
  metrics: AchievementPlayerMetrics
): number {
  switch (criteria) {
    case 'login':
      return 1
    case 'question_correct':
    case 'activities_correct':
      return metrics.totalCorrect
    case 'math_correct':
      return metrics.correctByTheme.matematica || 0
    case 'portuguese_correct':
      return metrics.correctByTheme.portugues || 0
    case 'science_correct':
      return metrics.correctByTheme.ciencias || 0
    case 'history_correct':
      return metrics.correctByTheme.historia || 0
    case 'geography_correct':
      return metrics.correctByTheme.geografia || 0
    case 'subjects_mastered':
      return metrics.distinctThemesCorrect
    case 'duel_win':
    case 'duel_wins':
      return metrics.duelWins
    case 'duel_completed':
      return metrics.duelCompletedTotal
    case 'duel_solo_completed':
      return metrics.duelSoloCompleted
    case 'duel_challenge_completed':
      return metrics.duelChallengeCompleted
    case 'duel_realtime_completed':
      return metrics.duelRealtimeCompleted
    case 'level':
      return metrics.level
    case 'xp':
      return metrics.xp
    case 'coins':
      return metrics.duelCompletedTotal >= 1 ? metrics.coins : 0
    case 'streak':
      return metrics.streakBest
    case 'avatar_customized':
      return metrics.avatarCustomized ? 1 : 0
    case 'items_purchased':
      return metrics.itemsPurchasedTotal
    case 'items_owned':
      return metrics.itemsOwnedTotal
    case 'full_avatar':
      return metrics.fullAvatarEquipped ? 1 : 0
    case 'stickers_equipped':
      return metrics.stickersEquippedCount
    case 'rare_item':
      return metrics.hasRareItem ? 1 : 0
    case 'legendary_item':
      return metrics.hasLegendaryItem ? 1 : 0
    case 'missions_completed':
      return metrics.missionsCompletedTotal
    case 'epic_mission':
      return metrics.epicMissionsCompleted > 0 ? 1 : 0
    case 'ranking_position':
      return metrics.activeRankedPlayers >= 10 &&
        metrics.duelCompletedTotal >= 3 &&
        metrics.xp >= 300 &&
        metrics.rankingPosition !== null &&
        metrics.rankingPosition <= 10
        ? 1
        : 0
    case 'ranking_top3':
      return metrics.activeRankedPlayers >= 10 &&
        metrics.duelCompletedTotal >= 5 &&
        metrics.xp >= 600 &&
        metrics.rankingPosition !== null &&
        metrics.rankingPosition <= 3
        ? 1
        : 0
    case 'ranking_first':
      return metrics.activeRankedPlayers >= 10 &&
        metrics.duelCompletedTotal >= 10 &&
        metrics.xp >= 1200 &&
        metrics.rankingPosition === 1
        ? 1
        : 0
    case 'early_bird':
      return metrics.earlyBirdCount
    case 'night_owl':
      return metrics.nightOwlCount
    case 'weekend_study':
      return metrics.weekendStudyCount
    case 'all_achievements':
      return metrics.unlockedNonSupremeCount
    default:
      return 0
  }
}

let catalogSeededDone = false
let inflightCatalogSeed: Promise<void> | null = null

/**
 * Sincroniza idempotentemente todas as missões e conquistas no Supabase sem duplicar.
 */
export async function ensurePlayCatalogSeeded(sb: any): Promise<void> {
  if (catalogSeededDone) return
  if (inflightCatalogSeed) return inflightCatalogSeed

  inflightCatalogSeed = (async () => {
    try {
      await Promise.all([
        sb
          .from('play_missions')
          .upsert(
            PLAY_MISSIONS_CATALOG.map(m => ({ ...m, is_active: true })),
            { onConflict: 'id' }
          ),
        sb
          .from('play_achievements')
          .upsert(PLAY_ACHIEVEMENTS_CATALOG, { onConflict: 'id' }),
      ])
      invalidateStaticPlayCatalogsCache()
      catalogSeededDone = true
    } catch (err) {
      console.warn('[impacto-play] Falha ao sincronizar catálogo de conquistas/missões:', err)
    } finally {
      inflightCatalogSeed = null
    }
  })()

  return inflightCatalogSeed
}

const CATALOG_READ_CACHE_TTL_MS = 60_000

const gCatalogCache = globalThis as unknown as {
  __impactoPlayStaticCatalogs?: {
    achievements: any[]
    avatarCatalog: any[]
    missions: any[]
    expiresAt: number
  } | null
  __impactoPlayStaticCatalogsInflight?: Promise<{
    achievements: any[]
    avatarCatalog: any[]
    missions: any[]
  }> | null
}

export function invalidateStaticPlayCatalogsCache() {
  gCatalogCache.__impactoPlayStaticCatalogs = null
}

async function getStaticPlayCatalogs(sb: any): Promise<{
  achievements: any[]
  avatarCatalog: any[]
  missions: any[]
}> {
  const now = Date.now()
  if (gCatalogCache.__impactoPlayStaticCatalogs && gCatalogCache.__impactoPlayStaticCatalogs.expiresAt > now) {
    return gCatalogCache.__impactoPlayStaticCatalogs
  }
  if (gCatalogCache.__impactoPlayStaticCatalogsInflight) {
    return gCatalogCache.__impactoPlayStaticCatalogsInflight
  }
  const p = (async () => {
    const [{ data: achievements }, { data: avatarCatalog }, { data: missions }] = await Promise.all([
      sb.from('play_achievements').select('*'),
      sb.from('play_avatar_catalog').select('id, rarity'),
      sb.from('play_missions').select('*'),
    ])
    const result = {
      achievements: achievements || [],
      avatarCatalog: avatarCatalog || [],
      missions: missions || [],
    }
    gCatalogCache.__impactoPlayStaticCatalogs = {
      ...result,
      expiresAt: Date.now() + CATALOG_READ_CACHE_TTL_MS,
    }
    return result
  })().finally(() => {
    gCatalogCache.__impactoPlayStaticCatalogsInflight = null
  })
  gCatalogCache.__impactoPlayStaticCatalogsInflight = p
  return p
}

export async function getCachedMissionsCatalog(sb: any): Promise<any[]> {
  await ensurePlayCatalogSeeded(sb)
  const catalogs = await getStaticPlayCatalogs(sb)
  return catalogs.missions.filter((m: any) => m.is_active !== false)
}

function getBrasiliaHourAndDay(isoDate: string): { hour: number; dayOfWeek: number } | null {
  try {
    const d = new Date(isoDate)
    if (isNaN(d.getTime())) return null
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Sao_Paulo',
      hour: 'numeric',
      hour12: false,
      weekday: 'short',
    }).formatToParts(d)
    const hourStr = parts.find(p => p.type === 'hour')?.value || '12'
    const wk = parts.find(p => p.type === 'weekday')?.value || ''
    const hour = Number(hourStr) % 24
    const isWeekend = wk === 'Sat' || wk === 'Sun'
    return { hour, dayOfWeek: isWeekend ? 0 : 1 }
  } catch {
    return null
  }
}

/**
 * Recalcula todas as métricas do jogador no banco, desbloqueia conquistas elegíveis,
 * credita XP/Moedas atômicamente apenas para as recém-desbloqueadas, e retorna lista enriquecida com progresso.
 */
export async function syncAndEvaluateAchievements(
  sb: any,
  playerId: string,
  options?: {
    readOnly?: boolean
    achievementMultipliers?: { xpMultiplier: number; coinsMultiplier: number }
    prefetchedProfile?: any
  }
) {
  await ensurePlayCatalogSeeded(sb)

  let achMult = options?.achievementMultipliers
  const [playCfgMod, staticCatalogs] = await Promise.all([
    !achMult ? import('./playConfigServer') : Promise.resolve(null),
    getStaticPlayCatalogs(sb),
  ])

  if (!achMult && playCfgMod) {
    try {
      const cfg = await playCfgMod.getImpactoPlayConfig()
      achMult = getEffectiveRewardMultipliers(cfg, 'achievements')
    } catch {
      achMult = { xpMultiplier: 1, coinsMultiplier: 1 }
    }
  }
  if (!achMult) achMult = { xpMultiplier: 1, coinsMultiplier: 1 }

  const allAch = staticCatalogs.achievements
  const catalogItems = staticCatalogs.avatarCatalog
  const missionsCatalog = staticCatalogs.missions

  const [
    profileRes,
    { data: unlockedRows },
    { data: qHistory },
    { data: duels },
    { data: liveEntries },
    { data: ownedAvatars },
    { data: studentMissions },
    { data: topStudents },
  ] = await Promise.all([
    options?.prefetchedProfile
      ? Promise.resolve({ data: options.prefetchedProfile })
      : sb.from('play_profiles').select('*').eq('player_id', playerId).maybeSingle(),
    sb.from('play_student_achievements').select('*').eq('player_id', playerId),
    sb
      .from('play_student_question_history')
      .select('question_id, theme, was_correct, seen_at')
      .eq('player_id', playerId)
      .limit(2000),
    sb
      .from('play_duels')
      .select(
        'id, mode, status, challenger_id, challenged_id, challenger_score, challenged_score, challenger_answer_data, challenged_answer_data, completed_at, created_at'
      )
      .or(`challenger_id.eq."${playerId}",challenged_id.eq."${playerId}"`)
      .eq('status', 'completed')
      .limit(500),
    sb
      .from('play_live_players')
      .select('room_id, score, answer_data')
      .eq('player_id', playerId)
      .limit(500),
    sb
      .from('play_student_avatars')
      .select('catalog_item_id, acquisition_type')
      .eq('player_id', playerId),
    sb
      .from('play_student_missions')
      .select('mission_id, period_key, current_count, completed_at, claimed_at')
      .eq('player_id', playerId),
    sb
      .from('play_profiles')
      .select('player_id, xp, duel_wins, duels_played, streak, level, display_name')
      .eq('role', 'student')
      .gt('xp', 0)
      .gte('duels_played', 1)
      .order('xp', { ascending: false })
      .limit(100),
  ])
  const profile = profileRes?.data

  const histList = qHistory || []
  const bankIdsToResolveTheme = Array.from(
    new Set(
      histList
        .filter((h: any) => {
          if (!h?.was_correct || !h?.question_id) return false
          const th = String(h.theme || '').toLowerCase()
          return !th || th === 'aleatorio' || th === 'simulados'
        })
        .map((h: any) => String(h.question_id))
    )
  )

  const liveRoomIds = Array.from(new Set((liveEntries || []).map((l: any) => l.room_id).filter(Boolean)))
  const candidateSyntheticChallengeIds = (duels || [])
    .filter((d: any) => {
      if (d?.mode !== 'challenge' || d?.status !== 'completed') return false
      const cArr = Array.isArray(d.challenger_answer_data) ? d.challenger_answer_data : []
      const dArr = Array.isArray(d.challenged_answer_data) ? d.challenged_answer_data : []
      return cArr.length === 0 && dArr.length === 0
    })
    .map((d: any) => String(d.id))

  const [bankThemeRes, liveRoomsRes, duelQuestionsRes] = await Promise.all([
    bankIdsToResolveTheme.length > 0
      ? sb.from('play_question_bank').select('id, theme').in('id', bankIdsToResolveTheme.slice(0, 500))
      : Promise.resolve({ data: [] as any[] }),
    liveRoomIds.length > 0
      ? sb
          .from('play_live_rooms')
          .select('id, status, created_at')
          .in('id', liveRoomIds)
          .eq('status', 'finished')
      : Promise.resolve({ data: [] as any[] }),
    candidateSyntheticChallengeIds.length > 0
      ? sb
          .from('play_duel_questions')
          .select('duel_id')
          .in('duel_id', candidateSyntheticChallengeIds)
      : Promise.resolve({ data: [] as any[] }),
  ])

  const bankThemeById = new Map<string, string>()
  for (const bq of bankThemeRes?.data || []) {
    if (bq?.id && bq?.theme) bankThemeById.set(String(bq.id), String(bq.theme).toLowerCase())
  }

  const challengeIdsWithQuestions = new Set<string>(
    (duelQuestionsRes?.data || []).map((q: any) => String(q.duel_id))
  )

  const realCompletedDuels = (duels || []).filter((d: any) => {
    const qCount = challengeIdsWithQuestions.has(String(d.id)) ? 1 : 0
    return !isSyntheticLiveRoomDuelRow(d, qCount)
  })

  const finishedRoomById = new Map<string, any>()
  for (const r of liveRoomsRes?.data || []) {
    if (r?.id) finishedRoomById.set(String(r.id), r)
  }

  const todayKey = getPeriodKey('daily')
  const weekKey = getPeriodKey('weekly')

  let histTotalCorrect = 0
  let histCorrectToday = 0
  let histCorrectWeek = 0
  const correctByTheme: Record<string, number> = {}
  let earlyBirdCount = 0
  let nightOwlCount = 0
  let weekendStudyCount = 0

  const trackTimestampBadges = (isoDate: unknown) => {
    if (!isoDate) return
    const td = getBrasiliaHourAndDay(String(isoDate))
    if (!td) return
    if (td.hour < 8) earlyBirdCount = 1
    if (td.hour >= 22) nightOwlCount = 1
    if (td.dayOfWeek === 0) weekendStudyCount = 1
  }

  for (const h of histList) {
    if (h.was_correct) {
      histTotalCorrect++
      if (h.seen_at) {
        if (getPeriodKey('daily', h.seen_at) === todayKey) histCorrectToday++
        if (getPeriodKey('weekly', h.seen_at) === weekKey) histCorrectWeek++
      }
      const rawTheme = String(h.theme || '').toLowerCase()
      const resolvedTheme =
        (rawTheme === 'aleatorio' || rawTheme === 'simulados' || !rawTheme) && h.question_id
          ? bankThemeById.get(String(h.question_id)) || rawTheme
          : rawTheme
      if (resolvedTheme) correctByTheme[resolvedTheme] = (correctByTheme[resolvedTheme] || 0) + 1
    }
    trackTimestampBadges(h.seen_at)
  }

  const distinctThemesCorrect = Object.keys(correctByTheme).filter(
    k => k !== 'aleatorio' && k !== 'simulados' && correctByTheme[k] >= 3
  ).length

  let duelSoloCompleted = 0
  let duelChallengeCompleted = 0
  let soloToday = 0
  let soloWeek = 0
  let challengeToday = 0
  let challengeWeek = 0
  let matchCorrectTotal = 0
  let matchCorrectToday = 0
  let matchCorrectWeek = 0

  for (const d of realCompletedDuels) {
    const isSolo = d.mode === 'solo'
    const isChallenge = d.mode === 'challenge'
    if (isSolo) duelSoloCompleted++
    else if (isChallenge) duelChallengeCompleted++

    const ts = d.completed_at || d.created_at
    trackTimestampBadges(ts)

    const isSideChallenger = isSolo || String(d.challenger_id) === String(playerId)
    const sideCorrect = Math.max(
      0,
      Number(isSideChallenger ? d.challenger_score || 0 : d.challenged_score || 0)
    )
    matchCorrectTotal += sideCorrect

    if (ts) {
      const dDay = getPeriodKey('daily', ts)
      const dWeek = getPeriodKey('weekly', ts)
      if (dDay === todayKey) {
        if (isSolo) soloToday++
        if (isChallenge) challengeToday++
        matchCorrectToday += sideCorrect
      }
      if (dWeek === weekKey) {
        if (isSolo) soloWeek++
        if (isChallenge) challengeWeek++
        matchCorrectWeek += sideCorrect
      }
    }
  }

  let duelRealtimeCompleted = 0
  let realtimeToday = 0
  let realtimeWeek = 0
  const countedLiveRoomIds = new Set<string>()
  for (const le of liveEntries || []) {
    const rId = String(le.room_id || '')
    if (!rId || countedLiveRoomIds.has(rId)) continue
    const room = finishedRoomById.get(rId)
    if (!room) continue
    countedLiveRoomIds.add(rId)
    duelRealtimeCompleted++
    trackTimestampBadges(room.created_at)

    const ansArr = Array.isArray(le.answer_data) ? le.answer_data : []
    const roomCorrect =
      ansArr.length > 0
        ? ansArr.filter((a: any) => Boolean(a?.isCorrect)).length
        : Math.max(0, Number(le.score || 0))
    matchCorrectTotal += roomCorrect

    if (room.created_at) {
      const rDay = getPeriodKey('daily', room.created_at)
      const rWeek = getPeriodKey('weekly', room.created_at)
      if (rDay === todayKey) {
        realtimeToday++
        matchCorrectToday += roomCorrect
      }
      if (rWeek === weekKey) {
        realtimeWeek++
        matchCorrectWeek += roomCorrect
      }
    }
  }

  const totalCorrect = Math.max(histTotalCorrect, matchCorrectTotal)
  const duelCompletedTotal = Math.max(
    profile?.duels_played || 0,
    duelSoloCompleted + duelChallengeCompleted + duelRealtimeCompleted
  )

  const rarityById = new Map<string, string>()
  for (const c of catalogItems || []) rarityById.set(c.id, String(c.rarity || 'common'))

  const ownedList = ownedAvatars || []
  let itemsPurchasedTotal = 0
  let itemsOwnedNonStarter = 0
  let hasRareItem = false
  let hasLegendaryItem = false
  for (const o of ownedList) {
    if (o.acquisition_type !== 'starter') itemsOwnedNonStarter++
    if (o.acquisition_type === 'purchase' || o.acquisition_type === 'purchased') itemsPurchasedTotal++
    const r = rarityById.get(o.catalog_item_id) || 'common'
    if (r === 'rare' || r === 'epic' || r === 'legendary') hasRareItem = true
    if (r === 'legendary') hasLegendaryItem = true
  }

  const avatarCustomized = Boolean(
    itemsPurchasedTotal > 0 ||
      ((duelCompletedTotal >= 1 || ownedList.some((o: any) => o.acquisition_type !== 'starter')) &&
        ((profile?.selected_avatar_url && profile.selected_avatar_url !== '/play/avatars/default-impacto.png') ||
          Boolean(profile?.selected_background_url) ||
          Boolean(profile?.selected_border_url) ||
          (Array.isArray(profile?.equipped_sticker_urls) && profile.equipped_sticker_urls.length > 0)))
  )
  const fullAvatarEquipped = Boolean(
    (itemsPurchasedTotal > 0 || duelCompletedTotal >= 1) &&
      profile?.selected_avatar_url &&
      profile?.selected_background_url &&
      profile?.selected_border_url
  )
  const stickersEquippedCount = Array.isArray(profile?.equipped_sticker_urls)
    ? profile.equipped_sticker_urls.length
    : 0

  // Reconcile mission rows against real DB activity so failed/missed upserts never leave missions stuck
  const effectiveStudentMissions = [...(studentMissions || [])]
  if (profile && (missionsCatalog || []).length > 0) {
    const computeExpectedMissionCount = (mType: string, mCriteria: string): number | null => {
      if (mType === 'daily') {
        switch (mCriteria) {
          case 'duel_solo_completed':
            return soloToday
          case 'duel_challenge_completed':
            return challengeToday
          case 'duel_realtime_completed':
            return realtimeToday
          case 'duel_completed':
            return soloToday + challengeToday + realtimeToday
          case 'question_correct':
            return Math.max(histCorrectToday, matchCorrectToday)
          default:
            return null
        }
      }
      if (mType === 'weekly') {
        switch (mCriteria) {
          case 'duel_solo_completed':
            return soloWeek
          case 'duel_challenge_completed':
            return challengeWeek
          case 'duel_realtime_completed':
            return realtimeWeek
          case 'duel_completed':
            return soloWeek + challengeWeek + realtimeWeek
          case 'question_correct':
            return Math.max(histCorrectWeek, matchCorrectWeek)
          default:
            return null
        }
      }
      if (mType === 'epic') {
        switch (mCriteria) {
          case 'avatar_customized':
            return avatarCustomized ? 1 : 0
          case 'question_correct':
            return totalCorrect
          case 'duel_completed':
            return duelCompletedTotal
          case 'duel_solo_completed':
            return duelSoloCompleted
          case 'duel_challenge_completed':
            return duelChallengeCompleted
          case 'duel_realtime_completed':
            return duelRealtimeCompleted
          default:
            return null
        }
      }
      return null
    }

    const reconcileNowIso = new Date().toISOString()
    const missionReconcileUpserts: Array<{
      player_id: string
      mission_id: string
      period_key: string
      current_count: number
      completed_at: string | null
    }> = []

    for (const m of missionsCatalog || []) {
      if (m.is_active === false) continue
      const pKey = getPeriodKey(m.type)
      const expected = computeExpectedMissionCount(m.type, m.criteria)
      if (expected === null) continue
      const existingIdx = effectiveStudentMissions.findIndex(
        (sm: any) => sm.mission_id === m.id && sm.period_key === pKey
      )
      const existing = existingIdx >= 0 ? effectiveStudentMissions[existingIdx] : null
      if (existing?.claimed_at) continue

      const target = Math.max(1, Number(m.target_count || 1))
      const storedCount = Number(existing?.current_count || 0)
      const nextCount = Math.max(storedCount, expected)
      const shouldBeCompleted = nextCount >= target
      const nextCompletedAt =
        existing?.completed_at || (shouldBeCompleted ? reconcileNowIso : null)

      if (nextCount > storedCount || (shouldBeCompleted && !existing?.completed_at)) {
        const row = {
          player_id: playerId,
          mission_id: m.id,
          period_key: pKey,
          current_count: nextCount,
          completed_at: nextCompletedAt,
        }
        missionReconcileUpserts.push(row)
        if (existingIdx >= 0) {
          effectiveStudentMissions[existingIdx] = { ...existing, ...row }
        } else {
          effectiveStudentMissions.push({ ...row, claimed_at: null })
        }
      }
    }

    if (missionReconcileUpserts.length > 0 && !options?.readOnly) {
      const { error: recErr } = await sb
        .from('play_student_missions')
        .upsert(missionReconcileUpserts, { onConflict: 'player_id,mission_id,period_key' })
      if (recErr) {
        console.error('[impacto-play] Falha ao reconciliar missões:', recErr)
      }
    }
  }

  const missionTypeById = new Map<string, string>()
  for (const m of missionsCatalog || []) missionTypeById.set(m.id, m.type)

  const completedMissionsList = effectiveStudentMissions.filter((sm: any) =>
    Boolean(sm.completed_at || sm.claimed_at)
  )
  const epicMissionsCompleted = completedMissionsList.filter(
    (sm: any) => missionTypeById.get(sm.mission_id) === 'epic'
  ).length

  const rankedCompetitors = (topStudents || [])
    .filter((r: any) => Number(r.xp || 0) >= 100 && Number(r.duels_played || 0) >= 1)
    .sort(
      (a: any, b: any) =>
        Number(b.xp || 0) - Number(a.xp || 0) ||
        Number(b.duel_wins || 0) - Number(a.duel_wins || 0) ||
        Number(b.streak || 0) - Number(a.streak || 0) ||
        Number(b.level || 1) - Number(a.level || 1) ||
        String(a.display_name || '').localeCompare(String(b.display_name || ''), 'pt-BR')
    )
  const activeRankedPlayers = rankedCompetitors.length
  const rankIdx = rankedCompetitors.findIndex((r: any) => String(r.player_id) === String(playerId))
  const rankingPosition = rankIdx >= 0 ? rankIdx + 1 : null

  const unlockedMap = new Map<string, string>()
  for (const u of unlockedRows || []) {
    unlockedMap.set(u.achievement_id, u.unlocked_at || new Date().toISOString())
  }

  const catalogDefs = (allAch && allAch.length > 0 ? allAch : PLAY_ACHIEVEMENTS_CATALOG) as any[]
  const baseMetrics: AchievementPlayerMetrics = {
    xp: profile?.xp || 0,
    coins: profile?.coins || 0,
    level: profile?.level || 1,
    streakBest: Math.max(profile?.streak || 0, profile?.best_streak || 0),
    duelWins: profile?.duel_wins || 0,
    totalCorrect,
    correctByTheme,
    distinctThemesCorrect,
    duelCompletedTotal,
    duelSoloCompleted,
    duelChallengeCompleted,
    duelRealtimeCompleted,
    missionsCompletedTotal: completedMissionsList.length,
    epicMissionsCompleted,
    itemsOwnedTotal: itemsOwnedNonStarter,
    itemsPurchasedTotal,
    hasRareItem,
    hasLegendaryItem,
    avatarCustomized,
    fullAvatarEquipped,
    stickersEquippedCount,
    earlyBirdCount,
    nightOwlCount,
    weekendStudyCount,
    rankingPosition,
    activeRankedPlayers,
    unlockedNonSupremeCount: 0,
  }

  const nonSupremeDefs = catalogDefs.filter(d => d.criteria !== 'all_achievements')
  const supremeDefs = catalogDefs.filter(d => d.criteria === 'all_achievements')

  const pendingToInsert: Array<{ player_id: string; achievement_id: string; unlocked_at: string }> = []
  const nowIso = new Date().toISOString()

  if (!options?.readOnly && profile) {
    for (const def of nonSupremeDefs) {
      if (unlockedMap.has(def.id)) continue
      const cur = evaluateAchievementMetric(def.criteria, baseMetrics)
      if (cur >= (def.required_count || 1)) {
        unlockedMap.set(def.id, nowIso)
        pendingToInsert.push({ player_id: playerId, achievement_id: def.id, unlocked_at: nowIso })
      }
    }

    baseMetrics.unlockedNonSupremeCount = Array.from(unlockedMap.keys()).filter(
      id => !supremeDefs.some(s => s.id === id)
    ).length

    for (const def of supremeDefs) {
      if (unlockedMap.has(def.id)) continue
      const cur = evaluateAchievementMetric(def.criteria, baseMetrics)
      if (cur >= (def.required_count || 1)) {
        unlockedMap.set(def.id, nowIso)
        pendingToInsert.push({ player_id: playerId, achievement_id: def.id, unlocked_at: nowIso })
      }
    }
  } else {
    baseMetrics.unlockedNonSupremeCount = Array.from(unlockedMap.keys()).filter(
      id => !supremeDefs.some(s => s.id === id)
    ).length
  }

  let newlyUnlockedIds: string[] = []
  let updatedProfile: any = null
  if (pendingToInsert.length > 0 && !options?.readOnly && profile) {
    const { data: insertedRows } = await sb
      .from('play_student_achievements')
      .upsert(pendingToInsert, { onConflict: 'player_id,achievement_id', ignoreDuplicates: true })
      .select('achievement_id')

    newlyUnlockedIds = (insertedRows || []).map((r: any) => r.achievement_id)

    if (newlyUnlockedIds.length > 0) {
      const defMap = new Map(catalogDefs.map(d => [d.id, d]))
      let bonusXp = 0
      let bonusCoins = 0
      for (const id of newlyUnlockedIds) {
        const d = defMap.get(id)
        if (d) {
          bonusXp += applyRewardMultiplier(Number(d.reward_xp || 0), achMult.xpMultiplier)
          bonusCoins += applyRewardMultiplier(Number(d.reward_coins || 0), achMult.coinsMultiplier)
        }
      }
      if (bonusXp > 0 || bonusCoins > 0) {
        const nextXp = (profile.xp || 0) + bonusXp
        const nextCoins = (profile.coins || 0) + bonusCoins
        const { data: savedProf } = await sb
          .from('play_profiles')
          .update({
            xp: nextXp,
            coins: nextCoins,
            level: calculateLevel(nextXp),
            updated_at: nowIso,
          })
          .eq('player_id', playerId)
          .select('*')
          .maybeSingle()
        updatedProfile = savedProf || {
          ...profile,
          xp: nextXp,
          coins: nextCoins,
          level: calculateLevel(nextXp),
        }
      }
    }
  }

  const orderIndex = new Map(PLAY_ACHIEVEMENTS_CATALOG.map((c, idx) => [c.id, idx]))
  const sortedDefs = [...catalogDefs].sort((a, b) => {
    const ia = orderIndex.has(a.id) ? orderIndex.get(a.id)! : 9999
    const ib = orderIndex.has(b.id) ? orderIndex.get(b.id)! : 9999
    return ia - ib
  })

  const achievements = sortedDefs.map(def => {
    const unlocked = unlockedMap.has(def.id)
    const req = Math.max(1, Number(def.required_count || 1))
    const rawCurrent = evaluateAchievementMetric(def.criteria, baseMetrics)
    const current_count = unlocked ? req : Math.min(req, rawCurrent)
    const progress_pct = unlocked ? 100 : Math.min(100, Math.round((current_count / req) * 100))
    return {
      ...def,
      base_reward_xp: Number(def.reward_xp || 0),
      base_reward_coins: Number(def.reward_coins || 0),
      reward_xp: applyRewardMultiplier(Number(def.reward_xp || 0), achMult.xpMultiplier),
      reward_coins: applyRewardMultiplier(Number(def.reward_coins || 0), achMult.coinsMultiplier),
      unlocked,
      unlocked_at: unlockedMap.get(def.id) || null,
      current_count,
      progress_pct,
    }
  })

  return {
    achievements,
    newlyUnlockedIds,
    updatedProfile,
    metrics: baseMetrics,
    studentMissions: effectiveStudentMissions,
  }
}

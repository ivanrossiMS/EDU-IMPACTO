import type { PassivePowerId } from './passivePowers'

export type PlayTheme =
  | 'aleatorio'
  | 'conhecimentos_gerais'
  | 'matematica'
  | 'portugues'
  | 'historia'
  | 'geografia'
  | 'ciencias'
  | 'arte'
  | 'esportes'
  | 'series_tv'
  | 'entretenimento'
  | 'logica'
  | 'simulados'

export type PlayDifficulty = 'easy' | 'medium' | 'hard'

export type PlayPowerType =
  | 'shield'
  | 'dica'
  | 'freeze'
  | 'turbo'
  | 'swap'
  | 'eliminate'
  | 'segunda_chance'
  | 'queima'
  | 'aposta_maxima'
  | 'reflexo_relampago'
  | 'fenix'
  | 'detector_pegadinha'
  | 'dupla_escolha'
  | 'bomba_relogio'

export type PlayRoomMode = '1v1' | '2v2' | 'classroom'

export type PlayRoomStatus =
  | 'waiting'
  | 'starting'
  | 'question_open'
  | 'question_reveal'
  | 'leaderboard'
  | 'playing'
  | 'finished'

export interface PlayOptionClient {
  id: string
  text: string
  imageUrl?: string
}

export interface PlayOptionFull extends PlayOptionClient {
  isCorrect: boolean
}

export interface PlayQuestionClient {
  id: string
  questionText: string
  questionImages?: string[]
  options: PlayOptionClient[]
  sortOrder?: number
}

export interface PlayQuestionFull {
  id: string
  questionText: string
  questionImages?: string[]
  options: PlayOptionFull[]
  hint?: string
  explanation?: string
  sortOrder?: number
  bankQuestionId?: string
}

export interface PlayAnswerData {
  questionId: string
  selectedOptionId: string
  selectedOptionIds?: string[]
  isCorrect: boolean
  timeUsed: number
  timeMax: number
  pointsEarned: number
  speedBonus: number
  streakBonus: number
  comboMultiplier: number
  streakAtAnswer: number
  powerUsed?: PlayPowerType
  shieldActivated?: boolean
  energyBurnBonus?: number
  maxBetActive?: boolean
  doubleChoiceActive?: boolean
  lightningReflexActive?: boolean
  fenixRestoredFrom?: number
  bombaRelogioBonusPoints?: number
  passivePctBonus?: number
  quantumDuplicated?: boolean
  bigBangBonusPoints?: number
  triggeredPassives?: PassivePowerId[]
}

export interface PlayAvatarCompose {
  avatarUrl: string
  backgroundUrl?: string
  borderUrl?: string
  stickerUrls?: string[]
  passivePowers?: PassivePowerId[]
}

export type PlayGameId = 'quiz' | 'snake' | 'geoguess'

export interface PlayProfile {
  player_id: string
  role: 'student' | 'teacher' | 'admin'
  display_name: string
  aluno_id?: string | null
  turma?: string
  serie?: string
  unidade?: string
  level: number
  xp: number
  coins: number
  streak: number
  best_streak: number
  duel_wins: number
  duels_played: number
  selected_avatar_url: string
  selected_background_url?: string | null
  selected_border_url?: string | null
  equipped_sticker_urls?: string[]
  equipped_passive_powers?: PassivePowerId[]
  sound_enabled?: boolean
  selected_snake_skin_id?: string | null
  selected_snake_head_id?: string | null
  selected_snake_hat_id?: string | null
  selected_snake_trail_id?: string | null
  snake_unlocked_cosmetics?: string[] | null
}

export interface PlayLiveRoom {
  id: string
  code: string
  host_player_id: string
  host_name: string
  host_role: 'student' | 'teacher' | 'admin'
  mode: PlayRoomMode
  title?: string
  theme: PlayTheme
  difficulty: PlayDifficulty
  turma_nome?: string
  serie_nome?: string
  is_private: boolean
  auto_balance: boolean
  auto_balance_grade?: string
  status: PlayRoomStatus
  current_question: number
  total_questions: number
  time_per_question: number
  question_started_at?: string | null
  created_at: string
}

export interface PlayLivePlayer {
  id: string
  room_id: string
  player_id: string
  player_name: string
  class_name?: string
  level: number
  avatar_compose?: PlayAvatarCompose | null
  team?: string
  score: number
  detailed_score: number
  streak: number
  energy: number
  is_ready: boolean
  has_answered_current: boolean
  has_forfeit: boolean
  answer_data: PlayAnswerData[]
  joined_at: string
}

export interface PlayTierInfo {
  id: string
  name: string
  emoji: string
  minWins: number
  maxWins: number
  gradient: string
  text: string
  border: string
  glow: string
  bg: string
  motText: string
}

export const PLAY_THEMES: {
  id: PlayTheme
  emoji: string
  label: string
  color: string
  desc: string
}[] = [
  { id: 'aleatorio', emoji: '🎲', label: 'Aleatório', color: '#a78bfa', desc: 'Mix variado de temas (sem simulados)' },
  { id: 'conhecimentos_gerais', emoji: '💡', label: 'Conhecimentos Gerais', color: '#22d3ee', desc: 'Curiosidades, mundo, natureza e cotidiano' },
  { id: 'matematica', emoji: '🧮', label: 'Matemática', color: '#3b82f6', desc: 'Cálculos, álgebra e geometria' },
  { id: 'portugues', emoji: '📝', label: 'Português', color: '#f43f5e', desc: 'Gramática e interpretação' },
  { id: 'ciencias', emoji: '🧬', label: 'Ciências', color: '#34d399', desc: 'Biologia, física e química' },
  { id: 'historia', emoji: '📜', label: 'História', color: '#fb923c', desc: 'Brasil, mundo e civilizações' },
  { id: 'geografia', emoji: '🌍', label: 'Geografia', color: '#06b6d4', desc: 'Mapas, clima e geopolítica' },
  { id: 'logica', emoji: '🧩', label: 'Lógica', color: '#38bdf8', desc: 'Desafios de raciocínio' },
  { id: 'arte', emoji: '🎨', label: 'Arte', color: '#f472b6', desc: 'Movimentos e cultura' },
  { id: 'esportes', emoji: '⚽', label: 'Esportes', color: '#4ade80', desc: 'Olimpíadas e modalidades' },
  { id: 'series_tv', emoji: '📺', label: 'Séries/TV', color: '#c084fc', desc: 'Séries, desenhos e animações' },
  { id: 'entretenimento', emoji: '🎬', label: 'Cultura Pop', color: '#facc15', desc: 'Cinema, músicas e games' },
  { id: 'simulados', emoji: '📚', label: 'Banco Escolar', color: '#818cf8', desc: 'Questões dos professores' },
]

export function isValidPlayTheme(value: unknown): value is PlayTheme {
  if (typeof value !== 'string') return false
  const clean = value.trim()
  return PLAY_THEMES.some(t => t.id === clean)
}

export const PLAY_POWERS: Record<
  PlayPowerType,
  {
    id: PlayPowerType
    emoji: string
    label: string
    shortDesc: string
    desc: string
    color: string
    glow: string
    cost: number
  }
> = {
  shield: {
    id: 'shield',
    emoji: '🛡️',
    label: 'Escudo',
    shortDesc: 'Protege seu combo se errar',
    desc: 'Protege seu combo se você errar esta questão.',
    color: '#22d3ee',
    glow: 'rgba(34,211,238,0.4)',
    cost: 1,
  },
  dica: {
    id: 'dica',
    emoji: '💡',
    label: 'Dica IA',
    shortDesc: 'Revela uma pista da resposta',
    desc: 'Revela uma pista pedagógica da questão atual.',
    color: '#fbbf24',
    glow: 'rgba(251,191,36,0.4)',
    cost: 2,
  },
  freeze: {
    id: 'freeze',
    emoji: '❄️',
    label: 'Congelar',
    shortDesc: '+10s extras no cronômetro',
    desc: 'Adiciona +10s extras no cronômetro.',
    color: '#60a5fa',
    glow: 'rgba(96,165,250,0.4)',
    cost: 2,
  },
  turbo: {
    id: 'turbo',
    emoji: '⚡',
    label: 'Turbo',
    shortDesc: '2× energia por 3 acertos',
    desc: 'Próximos 3 acertos geram energia em dobro.',
    color: '#eab308',
    glow: 'rgba(234,179,8,0.4)',
    cost: 1,
  },
  swap: {
    id: 'swap',
    emoji: '🔄',
    label: 'Trocar',
    shortDesc: 'Troca por questão reserva',
    desc: 'Substitui a pergunta atual pela questão reserva.',
    color: '#14b8a6',
    glow: 'rgba(20,184,166,0.4)',
    cost: 3,
  },
  eliminate: {
    id: 'eliminate',
    emoji: '✂️',
    label: '50 / 50',
    shortDesc: 'Remove 2 erradas',
    desc: 'Elimina 2 alternativas incorretas.',
    color: '#c084fc',
    glow: 'rgba(192,132,252,0.4)',
    cost: 3,
  },
  segunda_chance: {
    id: 'segunda_chance',
    emoji: '⏳',
    label: '2ª Chance',
    shortDesc: 'Nova tentativa se errar',
    desc: 'Permite tentar outra alternativa se errar.',
    color: '#fb923c',
    glow: 'rgba(251,146,60,0.4)',
    cost: 3,
  },
  queima: {
    id: 'queima',
    emoji: '🔥',
    label: 'Supernova',
    shortDesc: '+25% pontos na questão',
    desc: '+25% de pontuação bônus nesta questão.',
    color: '#f97316',
    glow: 'rgba(249,115,22,0.5)',
    cost: 2,
  },
  aposta_maxima: {
    id: 'aposta_maxima',
    emoji: '🎯',
    label: 'Aposta Máxima',
    shortDesc: '2× pontos; errar zera combo e ⚡',
    desc: 'Dobro ou Nada: +100% de pontos se acertar; se errar, zera o combo e drena toda a energia. Incompatível com defesas.',
    color: '#f59e0b',
    glow: 'rgba(245,158,11,0.55)',
    cost: 4,
  },
  reflexo_relampago: {
    id: 'reflexo_relampago',
    emoji: '🌩️',
    label: 'Reflexo Relâmpago',
    shortDesc: 'Garante +45 pts de rapidez',
    desc: 'Bullet Time: trava o bônus máximo de rapidez (+45 pts) na questão, mesmo lendo com calma.',
    color: '#818cf8',
    glow: 'rgba(129,140,248,0.52)',
    cost: 2,
  },
  fenix: {
    id: 'fenix',
    emoji: '🐦‍🔥',
    label: 'Fênix',
    shortDesc: 'Restaura seu último combo perdido',
    desc: 'Ressurge das cinzas restaurando a maior sequência (≥ 2) perdida nesta partida ao acertar.',
    color: '#fb7185',
    glow: 'rgba(251,113,133,0.55)',
    cost: 3,
  },
  detector_pegadinha: {
    id: 'detector_pegadinha',
    emoji: '🧲',
    label: 'Detector de Pegadinha',
    shortDesc: 'Aponta 1 pegadinha e explica o erro',
    desc: 'Radar IA marca 1 alternativa armadilha específica e explica em 1 frase curta por que ela está errada.',
    color: '#10b981',
    glow: 'rgba(16,185,129,0.5)',
    cost: 2,
  },
  dupla_escolha: {
    id: 'dupla_escolha',
    emoji: '🎯',
    label: 'Dupla Escolha',
    shortDesc: 'Marque 2 opções • 60% dos pontos',
    desc: 'Marque duas alternativas. Se uma estiver correta, receba 60% dos pontos.',
    color: '#a855f7',
    glow: 'rgba(168,85,247,0.6)',
    cost: 3,
  },
  bomba_relogio: {
    id: 'bomba_relogio',
    emoji: '💣',
    label: 'Bomba Relógio',
    shortDesc: '3 acertos seguidos = +300 pts',
    desc: 'Acerte as próximas 3 questões consecutivas (sem errar) e ganhe 300 pontos extras.',
    color: '#ef4444',
    glow: 'rgba(239,68,68,0.65)',
    cost: 3,
  },
}

export const PLAY_TIERS: PlayTierInfo[] = [
  { id: 'bronze', name: 'Bronze', emoji: '🥉', minWins: 0, maxWins: 9, gradient: 'from-amber-800 to-orange-900', text: 'text-amber-400', border: 'border-amber-600/50', glow: 'rgba(180,83,9,0.55)', bg: 'rgba(120,53,15,0.25)', motText: 'Mostre do que você é capaz!' },
  { id: 'prata', name: 'Prata', emoji: '🥈', minWins: 10, maxWins: 24, gradient: 'from-slate-500 to-slate-600', text: 'text-slate-300', border: 'border-slate-400/50', glow: 'rgba(148,163,184,0.45)', bg: 'rgba(71,85,105,0.25)', motText: 'Continue crescendo!' },
  { id: 'ouro', name: 'Ouro', emoji: '🥇', minWins: 25, maxWins: 49, gradient: 'from-yellow-500 to-amber-600', text: 'text-yellow-300', border: 'border-yellow-500/50', glow: 'rgba(234,179,8,0.55)', bg: 'rgba(161,98,7,0.25)', motText: 'Você está brilhando!' },
  { id: 'platina', name: 'Platina', emoji: '💎', minWins: 50, maxWins: 99, gradient: 'from-cyan-500 to-sky-600', text: 'text-cyan-300', border: 'border-cyan-400/50', glow: 'rgba(34,211,238,0.55)', bg: 'rgba(8,145,178,0.25)', motText: 'Elite do conhecimento!' },
  { id: 'diamante', name: 'Diamante', emoji: '💠', minWins: 100, maxWins: 174, gradient: 'from-blue-500 to-indigo-600', text: 'text-blue-300', border: 'border-blue-500/50', glow: 'rgba(96,165,250,0.55)', bg: 'rgba(30,64,175,0.25)', motText: 'Lendário em evolução!' },
  { id: 'mestre', name: 'Mestre', emoji: '👑', minWins: 175, maxWins: 299, gradient: 'from-purple-500 to-violet-700', text: 'text-purple-300', border: 'border-purple-500/50', glow: 'rgba(168,85,247,0.55)', bg: 'rgba(88,28,135,0.25)', motText: 'Mestre absoluto!' },
  { id: 'grao_mestre', name: 'Grão-Mestre', emoji: '⚔️', minWins: 300, maxWins: Infinity, gradient: 'from-red-600 via-orange-500 to-yellow-400', text: 'text-orange-300', border: 'border-red-500/50', glow: 'rgba(239,68,68,0.60)', bg: 'rgba(127,29,29,0.25)', motText: 'O ápice da arena!' },
]

export function getTotalCompetitiveWins(
  quizWins?: number | null,
  snakeWins?: number | null,
  geoguessWins?: number | null
): number {
  return (
    Math.max(0, Number(quizWins || 0)) +
    Math.max(0, Number(snakeWins || 0)) +
    Math.max(0, Number(geoguessWins || 0))
  )
}

export function getTierByWins(totalWins: number) {
  let tier = PLAY_TIERS[0]
  for (let i = PLAY_TIERS.length - 1; i >= 0; i--) {
    if (totalWins >= PLAY_TIERS[i].minWins) {
      tier = PLAY_TIERS[i]
      break
    }
  }
  const idx = PLAY_TIERS.indexOf(tier)
  const nextTier = PLAY_TIERS[idx + 1] ?? null
  const winsInTier = totalWins - tier.minWins
  const tierRange = tier.maxWins === Infinity ? 50 : tier.maxWins - tier.minWins + 1
  const progressPercent = tier.maxWins === Infinity ? 100 : Math.min(100, (winsInTier / tierRange) * 100)
  const winsToNextTier = nextTier ? nextTier.minWins - totalWins : 0
  return { tier, nextTier, winsInTier, tierRange, progressPercent, winsToNextTier }
}

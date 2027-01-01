import { calculateLevel, getPeriodKey } from './rewards'
import { applyRewardMultiplier, getEffectiveMissionTarget, getEffectiveRewardMultipliers } from './playConfig'
import { evaluateGeoCareerProgress, type GeoCareerProgressionConfig } from './geoguess/types'
import { reconcileSoloMedals } from './geoguess/scopes'
import { isSyntheticLiveRoomDuelRow } from './unifiedHistory'

export type PlayCatalogGameId = 'global' | 'quiz' | 'snake' | 'geoguess'
export type MissionDifficultyTier = 'easy' | 'medium' | 'hard' | 'epic'

export interface PlayMissionSeed {
  id: string
  type: 'daily' | 'weekly' | 'epic'
  game_id?: PlayCatalogGameId
  slot_group?: string
  difficulty_tier?: MissionDifficultyTier
  title: string
  description: string
  criteria: string
  target_count: number
  reward_xp: number
  reward_coins: number
}

export interface PlayAchievementSeed {
  id: string
  game_id?: PlayCatalogGameId
  title: string
  description: string
  icon: string
  category:
    | 'geral'
    | 'questoes'
    | 'materias'
    | 'duelos'
    | 'snake'
    | 'geoguess'
    | 'cross_game'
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
  // ── Impacto - Quiz: Diárias (Pool rotativo: 2 ativas por dia = 1 Volume + 1 Habilidade) ──
  {
    id: 'daily-quiz-solo-3',
    type: 'daily',
    game_id: 'quiz',
    slot_group: 'daily_quiz_volume',
    difficulty_tier: 'easy',
    title: 'Ritmo de Treino',
    description: 'Complete 3 partidas no Treino Solo hoje.',
    criteria: 'duel_solo_completed',
    target_count: 3,
    reward_xp: 55,
    reward_coins: 22,
  },
  {
    id: 'daily-quiz-correct-20',
    type: 'daily',
    game_id: 'quiz',
    slot_group: 'daily_quiz_volume',
    difficulty_tier: 'medium',
    title: 'Chuva de Acertos',
    description: 'Acerte 25 questões hoje em qualquer modo do Impacto - Quiz.',
    criteria: 'question_correct',
    target_count: 25,
    reward_xp: 75,
    reward_coins: 30,
  },
  {
    id: 'daily-quiz-pvp-2',
    type: 'daily',
    game_id: 'quiz',
    slot_group: 'daily_quiz_volume',
    difficulty_tier: 'medium',
    title: 'Desafiante do Dia',
    description: 'Dispute 3 partidas competitivas (Duelos 1v1 ou Salas Ao Vivo) hoje.',
    criteria: 'duel_pvp_completed',
    target_count: 3,
    reward_xp: 80,
    reward_coins: 32,
  },
  {
    id: 'daily-quiz-win-2',
    type: 'daily',
    game_id: 'quiz',
    slot_group: 'daily_quiz_skill',
    difficulty_tier: 'hard',
    title: 'Mente Vencedora',
    description: 'Vença 2 Duelos 1v1 ou batalhas em Sala Ao Vivo hoje.',
    criteria: 'quiz_win',
    target_count: 2,
    reward_xp: 90,
    reward_coins: 36,
  },
  {
    id: 'daily-quiz-perfect-1',
    type: 'daily',
    game_id: 'quiz',
    slot_group: 'daily_quiz_skill',
    difficulty_tier: 'hard',
    title: 'Gabarito Impecável',
    description: 'Conclua uma partida do Impacto - Quiz hoje com 100% de acertos (mín. 5 questões).',
    criteria: 'quiz_perfect_match',
    target_count: 1,
    reward_xp: 85,
    reward_coins: 34,
  },
  {
    id: 'daily-quiz-themes-2',
    type: 'daily',
    game_id: 'quiz',
    slot_group: 'daily_quiz_skill',
    difficulty_tier: 'medium',
    title: 'Mente Versátil',
    description: 'Acerte pelo menos 3 questões em 2 matérias ou temas distintos hoje.',
    criteria: 'quiz_distinct_themes_today',
    target_count: 2,
    reward_xp: 70,
    reward_coins: 28,
  },
  {
    id: 'daily-quiz-streak-5',
    type: 'daily',
    game_id: 'quiz',
    slot_group: 'daily_quiz_skill',
    difficulty_tier: 'medium',
    title: 'Combo Certeiro',
    description: 'Alcance uma sequência de 7 acertos seguidos em uma partida do Quiz hoje.',
    criteria: 'quiz_best_streak_today',
    target_count: 7,
    reward_xp: 80,
    reward_coins: 32,
  },
  {
    id: 'daily-quiz-hard-1',
    type: 'daily',
    game_id: 'quiz',
    slot_group: 'daily_quiz_skill',
    difficulty_tier: 'hard',
    title: 'Mente Destemida',
    description: 'Conclua 1 partida do Quiz na dificuldade Difícil hoje (mín. 50% de acertos).',
    criteria: 'quiz_hard_match_today',
    target_count: 1,
    reward_xp: 75,
    reward_coins: 30,
  },

  // ── Impacto - Quiz: Semanais (Pool rotativo: 2 ativas por semana = 1 Volume + 1 Maestria) ──
  {
    id: 'weekly-quiz-duels-15',
    type: 'weekly',
    game_id: 'quiz',
    slot_group: 'weekly_quiz_volume',
    difficulty_tier: 'medium',
    title: 'Guerreiro da Semana',
    description: 'Conclua 20 partidas do Impacto - Quiz nesta semana em qualquer modo.',
    criteria: 'duel_completed',
    target_count: 20,
    reward_xp: 220,
    reward_coins: 88,
  },
  {
    id: 'weekly-quiz-solo-12',
    type: 'weekly',
    game_id: 'quiz',
    slot_group: 'weekly_quiz_volume',
    difficulty_tier: 'medium',
    title: 'Treino Consistente',
    description: 'Complete 15 partidas no Treino Solo esta semana.',
    criteria: 'duel_solo_completed',
    target_count: 15,
    reward_xp: 195,
    reward_coins: 78,
  },
  {
    id: 'weekly-quiz-correct-80',
    type: 'weekly',
    game_id: 'quiz',
    slot_group: 'weekly_quiz_volume',
    difficulty_tier: 'medium',
    title: 'Maratona do Saber',
    description: 'Acumule 120 respostas corretas no Impacto - Quiz esta semana.',
    criteria: 'question_correct',
    target_count: 120,
    reward_xp: 230,
    reward_coins: 92,
  },
  {
    id: 'weekly-quiz-pvp-6',
    type: 'weekly',
    game_id: 'quiz',
    slot_group: 'weekly_quiz_skill',
    difficulty_tier: 'medium',
    title: 'Semana de Combate',
    description: 'Dispute 10 partidas competitivas (Duelos 1v1 ou Salas Ao Vivo) na semana.',
    criteria: 'duel_pvp_completed',
    target_count: 10,
    reward_xp: 235,
    reward_coins: 94,
  },
  {
    id: 'weekly-quiz-wins-6',
    type: 'weekly',
    game_id: 'quiz',
    slot_group: 'weekly_quiz_skill',
    difficulty_tier: 'hard',
    title: 'Dominador da Lousa',
    description: 'Vença 8 Duelos 1v1 ou batalhas em Sala Ao Vivo esta semana.',
    criteria: 'quiz_win',
    target_count: 8,
    reward_xp: 265,
    reward_coins: 106,
  },
  {
    id: 'weekly-quiz-themes-4',
    type: 'weekly',
    game_id: 'quiz',
    slot_group: 'weekly_quiz_skill',
    difficulty_tier: 'hard',
    title: 'Polímata da Semana',
    description: 'Acerte pelo menos 5 questões em 4 matérias ou temas diferentes esta semana.',
    criteria: 'quiz_distinct_themes_week',
    target_count: 4,
    reward_xp: 240,
    reward_coins: 96,
  },
  {
    id: 'weekly-quiz-perfect-3',
    type: 'weekly',
    game_id: 'quiz',
    slot_group: 'weekly_quiz_skill',
    difficulty_tier: 'hard',
    title: 'Semana Sem Erros',
    description: 'Conclua 3 partidas do Impacto - Quiz com 100% de acertos esta semana.',
    criteria: 'quiz_perfect_match',
    target_count: 3,
    reward_xp: 245,
    reward_coins: 98,
  },
  {
    id: 'weekly-quiz-hard-wins-3',
    type: 'weekly',
    game_id: 'quiz',
    slot_group: 'weekly_quiz_skill',
    difficulty_tier: 'hard',
    title: 'Estrategista Hardcore',
    description: 'Vença 3 Duelos ou Salas Ao Vivo na dificuldade Difícil esta semana.',
    criteria: 'quiz_hard_win',
    target_count: 3,
    reward_xp: 260,
    reward_coins: 105,
  },

  // ── Impacto - Quiz: Épicas (Metas permanentes) ───────────────────────────
  {
    id: 'epic-quiz-correct-450',
    type: 'epic',
    game_id: 'quiz',
    slot_group: 'epic_quiz',
    difficulty_tier: 'epic',
    title: 'Sábio Imparável',
    description: 'Acumule 800 respostas corretas na jornada pelo Impacto - Quiz.',
    criteria: 'question_correct',
    target_count: 800,
    reward_xp: 520,
    reward_coins: 210,
  },
  {
    id: 'epic-quiz-duels-60',
    type: 'epic',
    game_id: 'quiz',
    slot_group: 'epic_quiz',
    difficulty_tier: 'epic',
    title: 'Lenda do Coliseu',
    description: 'Complete 100 batalhas de conhecimento no Impacto - Quiz.',
    criteria: 'duel_completed',
    target_count: 100,
    reward_xp: 560,
    reward_coins: 225,
  },
  {
    id: 'epic-quiz-wins-25',
    type: 'epic',
    game_id: 'quiz',
    slot_group: 'epic_quiz',
    difficulty_tier: 'epic',
    title: 'Imperador dos Duelos',
    description: 'Conquiste 40 vitórias em Duelos 1v1 ou Salas Ao Vivo.',
    criteria: 'quiz_win',
    target_count: 40,
    reward_xp: 620,
    reward_coins: 250,
  },
  {
    id: 'epic-quiz-perfect-10',
    type: 'epic',
    game_id: 'quiz',
    slot_group: 'epic_quiz',
    difficulty_tier: 'epic',
    title: 'Precisão Cirúrgica',
    description: 'Conclua 15 partidas do Impacto - Quiz com 100% de acertos.',
    criteria: 'quiz_perfect_match',
    target_count: 15,
    reward_xp: 540,
    reward_coins: 215,
  },
  {
    id: 'epic-quiz-hard-wins-15',
    type: 'epic',
    game_id: 'quiz',
    slot_group: 'epic_quiz',
    difficulty_tier: 'epic',
    title: 'Grão-Mestre do Difícil',
    description: 'Vença 15 Duelos ou Salas Ao Vivo na dificuldade Difícil.',
    criteria: 'quiz_hard_win',
    target_count: 15,
    reward_xp: 580,
    reward_coins: 235,
  },

  // ── IMPACTO - Snake: Diárias (Pool rotativo: 2 ativas por dia = 1 Combate + 1 Objetivo) ──
  {
    id: 'daily-snake-matches-4',
    type: 'daily',
    game_id: 'snake',
    slot_group: 'daily_snake_combat',
    difficulty_tier: 'easy',
    title: 'Aquecimento na Arena Snake',
    description: 'Complete 4 partidas válidas (ou 60s+) no IMPACTO - Snake hoje.',
    criteria: 'snake_match_completed',
    target_count: 4,
    reward_xp: 60,
    reward_coins: 24,
  },
  {
    id: 'daily-snake-kills-18',
    type: 'daily',
    game_id: 'snake',
    slot_group: 'daily_snake_combat',
    difficulty_tier: 'hard',
    title: 'Caçador de Cobras',
    description: 'Consiga 25 abates individuais no IMPACTO - Snake hoje.',
    criteria: 'snake_elimination',
    target_count: 25,
    reward_xp: 85,
    reward_coins: 34,
  },
  {
    id: 'daily-snake-mass-2000',
    type: 'daily',
    game_id: 'snake',
    slot_group: 'daily_snake_combat',
    difficulty_tier: 'hard',
    title: 'Colosso em Evolução',
    description: 'Atinja 3.600 de massa máxima em uma partida do IMPACTO - Snake hoje.',
    criteria: 'snake_max_mass',
    target_count: 3600,
    reward_xp: 85,
    reward_coins: 34,
  },
  {
    id: 'daily-snake-megacore-2',
    type: 'daily',
    game_id: 'snake',
    slot_group: 'daily_snake_combat',
    difficulty_tier: 'hard',
    title: 'Interceptador de Núcleos',
    description: 'Intercepte e devore 3 Mega Núcleos errantes no IMPACTO - Snake hoje.',
    criteria: 'snake_mega_cores',
    target_count: 3,
    reward_xp: 80,
    reward_coins: 32,
  },
  {
    id: 'daily-snake-powers-12',
    type: 'daily',
    game_id: 'snake',
    slot_group: 'daily_snake_objective',
    difficulty_tier: 'medium',
    title: 'Alquimista da Arena',
    description: 'Ative 25 poderes especiais de 10 segundos no IMPACTO - Snake hoje.',
    criteria: 'snake_powers_used',
    target_count: 25,
    reward_xp: 65,
    reward_coins: 26,
  },
  {
    id: 'daily-snake-gems-20',
    type: 'daily',
    game_id: 'snake',
    slot_group: 'daily_snake_objective',
    difficulty_tier: 'medium',
    title: 'Garimpeiro Diário',
    description: 'Colete 30 Gemas Bônus gigantes na arena Snake hoje.',
    criteria: 'snake_gems_eaten',
    target_count: 30,
    reward_xp: 70,
    reward_coins: 28,
  },
  {
    id: 'daily-snake-podium-2',
    type: 'daily',
    game_id: 'snake',
    slot_group: 'daily_snake_objective',
    difficulty_tier: 'medium',
    title: 'Pódio na Arena Neon',
    description: 'Termine no Top 3 em 2 partidas válidas do IMPACTO - Snake hoje.',
    criteria: 'snake_podium',
    target_count: 2,
    reward_xp: 75,
    reward_coins: 30,
  },
  {
    id: 'daily-snake-win-1',
    type: 'daily',
    game_id: 'snake',
    slot_group: 'daily_snake_objective',
    difficulty_tier: 'hard',
    title: 'Rei do Dia na Arena',
    description: 'Termine uma partida em 1º lugar (sem sair antes do fim) no IMPACTO - Snake hoje.',
    criteria: 'snake_win',
    target_count: 1,
    reward_xp: 85,
    reward_coins: 34,
  },
  {
    id: 'daily-snake-boxes-3',
    type: 'daily',
    game_id: 'snake',
    slot_group: 'daily_snake_objective',
    difficulty_tier: 'medium',
    title: 'Caçador de Caixas Surpresa',
    description: 'Abra 4 Caixas Surpresa na arena do IMPACTO - Snake hoje.',
    criteria: 'snake_mystery_boxes',
    target_count: 4,
    reward_xp: 65,
    reward_coins: 26,
  },
  {
    id: 'daily-snake-butterflies-2',
    type: 'daily',
    game_id: 'snake',
    slot_group: 'daily_snake_objective',
    difficulty_tier: 'medium',
    title: 'Caça às Borboletas',
    description: 'Capture 2 Borboletas Energéticas luminosas no IMPACTO - Snake hoje.',
    criteria: 'snake_butterflies',
    target_count: 2,
    reward_xp: 70,
    reward_coins: 28,
  },

  // ── IMPACTO - Snake: Semanais (Pool rotativo: 2 ativas por semana = 1 Volume + 1 Habilidade) ──
  {
    id: 'weekly-snake-play-20',
    type: 'weekly',
    game_id: 'snake',
    slot_group: 'weekly_snake_volume',
    difficulty_tier: 'medium',
    title: 'Maratonista Neon',
    description: 'Complete 25 partidas válidas no IMPACTO - Snake nesta semana.',
    criteria: 'snake_match_completed',
    target_count: 25,
    reward_xp: 225,
    reward_coins: 90,
  },
  {
    id: 'weekly-snake-gems-65',
    type: 'weekly',
    game_id: 'snake',
    slot_group: 'weekly_snake_volume',
    difficulty_tier: 'medium',
    title: 'Garimpeiro Cósmico',
    description: 'Colete 110 Gemas Bônus gigantes na arena nesta semana.',
    criteria: 'snake_gems_eaten',
    target_count: 110,
    reward_xp: 215,
    reward_coins: 86,
  },
  {
    id: 'weekly-snake-powers-40',
    type: 'weekly',
    game_id: 'snake',
    slot_group: 'weekly_snake_volume',
    difficulty_tier: 'medium',
    title: 'Mestre dos Poderes',
    description: 'Ative 90 poderes especiais de 10 segundos no IMPACTO - Snake esta semana.',
    criteria: 'snake_powers_used',
    target_count: 90,
    reward_xp: 210,
    reward_coins: 84,
  },
  {
    id: 'weekly-snake-podium-8',
    type: 'weekly',
    game_id: 'snake',
    slot_group: 'weekly_snake_volume',
    difficulty_tier: 'medium',
    title: 'Presença no Pódio Neon',
    description: 'Termine no Top 3 em 8 partidas válidas do IMPACTO - Snake esta semana.',
    criteria: 'snake_podium',
    target_count: 8,
    reward_xp: 220,
    reward_coins: 88,
  },
  {
    id: 'weekly-snake-wins-7',
    type: 'weekly',
    game_id: 'snake',
    slot_group: 'weekly_snake_skill',
    difficulty_tier: 'hard',
    title: 'Rei Semanal da Arena',
    description: 'Vença 10 partidas completas no IMPACTO - Snake nesta semana.',
    criteria: 'snake_win',
    target_count: 10,
    reward_xp: 280,
    reward_coins: 115,
  },
  {
    id: 'weekly-snake-kills-80',
    type: 'weekly',
    game_id: 'snake',
    slot_group: 'weekly_snake_skill',
    difficulty_tier: 'hard',
    title: 'Predador Apex',
    description: 'Acumule 120 abates individuais no IMPACTO - Snake nesta semana.',
    criteria: 'snake_elimination',
    target_count: 120,
    reward_xp: 275,
    reward_coins: 110,
  },
  {
    id: 'weekly-snake-megacore-8',
    type: 'weekly',
    game_id: 'snake',
    slot_group: 'weekly_snake_skill',
    difficulty_tier: 'hard',
    title: 'Devorador de Núcleos',
    description: 'Intercepte e devore 14 Mega Núcleos errantes na arena Snake esta semana.',
    criteria: 'snake_mega_cores',
    target_count: 14,
    reward_xp: 255,
    reward_coins: 102,
  },
  {
    id: 'weekly-snake-undefeated-2',
    type: 'weekly',
    game_id: 'snake',
    slot_group: 'weekly_snake_skill',
    difficulty_tier: 'hard',
    title: 'Sobrevivência Perfeita',
    description: 'Vença 2 partidas válidas do IMPACTO - Snake sem morrer nenhuma vez nesta semana.',
    criteria: 'snake_undefeated_win',
    target_count: 2,
    reward_xp: 265,
    reward_coins: 106,
  },

  // ── IMPACTO - Snake: Épicas ───────────────────────────────────────────────
  {
    id: 'epic-snake-mass-4500',
    type: 'epic',
    game_id: 'snake',
    slot_group: 'epic_snake',
    difficulty_tier: 'epic',
    title: 'Leviatã Cósmico',
    description: 'Alcance 10.000 de massa máxima em uma única partida do IMPACTO - Snake.',
    criteria: 'snake_max_mass',
    target_count: 10000,
    reward_xp: 520,
    reward_coins: 210,
  },
  {
    id: 'epic-snake-kills-250',
    type: 'epic',
    game_id: 'snake',
    slot_group: 'epic_snake',
    difficulty_tier: 'epic',
    title: 'Lenda das Colisões',
    description: 'Acumule 400 abates totais no IMPACTO - Snake.',
    criteria: 'snake_elimination',
    target_count: 400,
    reward_xp: 600,
    reward_coins: 240,
  },
  {
    id: 'epic-snake-survivor-8',
    type: 'epic',
    game_id: 'snake',
    slot_group: 'epic_snake',
    difficulty_tier: 'epic',
    title: 'Última Cobra de Pé',
    description: 'Vença 10 partidas no modo Sobrevivência (Battle Royale).',
    criteria: 'snake_survivor_win',
    target_count: 10,
    reward_xp: 580,
    reward_coins: 230,
  },
  {
    id: 'epic-snake-regicides-10',
    type: 'epic',
    game_id: 'snake',
    slot_group: 'epic_snake',
    difficulty_tier: 'epic',
    title: 'Caçador de Reis',
    description: 'Realize 15 Regicídios eliminando o líder coroado da arena Snake.',
    criteria: 'snake_regicide',
    target_count: 15,
    reward_xp: 510,
    reward_coins: 205,
  },
  {
    id: 'epic-snake-matches-60',
    type: 'epic',
    game_id: 'snake',
    slot_group: 'epic_snake',
    difficulty_tier: 'epic',
    title: 'Veterano Imortal Neon',
    description: 'Complete 80 partidas válidas no IMPACTO - Snake.',
    criteria: 'snake_match_completed',
    target_count: 80,
    reward_xp: 550,
    reward_coins: 220,
  },
  {
    id: 'epic-snake-chambers-5',
    type: 'epic',
    game_id: 'snake',
    slot_group: 'epic_snake',
    difficulty_tier: 'epic',
    title: 'Chaveiro Cósmico',
    description: 'Ajude a abrir a Câmara Cósmica 5 vezes no IMPACTO - Snake.',
    criteria: 'snake_chambers_opened',
    target_count: 5,
    reward_xp: 490,
    reward_coins: 195,
  },
  {
    id: 'epic-snake-undefeated-5',
    type: 'epic',
    game_id: 'snake',
    slot_group: 'epic_snake',
    difficulty_tier: 'epic',
    title: 'Lenda Invicta Neon',
    description: 'Vença 5 partidas válidas do IMPACTO - Snake sem sofrer nenhuma morte.',
    criteria: 'snake_undefeated_win',
    target_count: 5,
    reward_xp: 540,
    reward_coins: 215,
  },

  // ── Multi-Jogos (Global): Diárias (1/dia), Semanais (2/semana) e Épicas ──
  {
    id: 'daily-combo-quiz-snake-v2',
    type: 'daily',
    game_id: 'global',
    slot_group: 'daily_global_combo',
    difficulty_tier: 'hard',
    title: 'Combo Multi-Arena',
    description: 'Conclua 2 partidas de Impacto - Quiz e 2 partidas de IMPACTO - Snake hoje.',
    criteria: 'quiz_and_snake_today',
    target_count: 4,
    reward_xp: 105,
    reward_coins: 42,
  },
  {
    id: 'daily-cross-precision',
    type: 'daily',
    game_id: 'global',
    slot_group: 'daily_global_combo',
    difficulty_tier: 'hard',
    title: 'Foco & Reflexo',
    description: 'Acerte 12 questões no Quiz e consiga 12 abates no IMPACTO - Snake hoje.',
    criteria: 'quiz_and_snake_precision_today',
    target_count: 24,
    reward_xp: 105,
    reward_coins: 42,
  },
  {
    id: 'daily-cross-podium-win',
    type: 'daily',
    game_id: 'global',
    slot_group: 'daily_global_combo',
    difficulty_tier: 'hard',
    title: 'Dupla Glória do Dia',
    description: 'Vença 1 partida no Quiz (Duelo/Arena) e alcance o Top 3 no IMPACTO - Snake hoje.',
    criteria: 'quiz_win_and_snake_podium_today',
    target_count: 2,
    reward_xp: 100,
    reward_coins: 40,
  },
  {
    id: 'weekly-combo-quiz-snake',
    type: 'weekly',
    game_id: 'global',
    slot_group: 'weekly_global_combo',
    difficulty_tier: 'hard',
    title: 'Domínio Multi-Arena',
    description: 'Conclua 6 partidas de Impacto - Quiz e 6 partidas de IMPACTO - Snake nesta semana.',
    criteria: 'quiz_and_snake_week',
    target_count: 12,
    reward_xp: 295,
    reward_coins: 118,
  },
  {
    id: 'weekly-cross-precision',
    type: 'weekly',
    game_id: 'global',
    slot_group: 'weekly_global_combo',
    difficulty_tier: 'hard',
    title: 'Precisão Dupla Semanal',
    description: 'Acerte 40 questões no Quiz e consiga 40 abates no IMPACTO - Snake nesta semana.',
    criteria: 'quiz_and_snake_precision_week',
    target_count: 80,
    reward_xp: 300,
    reward_coins: 120,
  },
  {
    id: 'weekly-active-days-4',
    type: 'weekly',
    game_id: 'global',
    slot_group: 'weekly_global_habit',
    difficulty_tier: 'hard',
    title: 'Presença Inabalável',
    description: 'Conclua partidas válidas em pelo menos 4 dias diferentes nesta semana.',
    criteria: 'active_days_week',
    target_count: 4,
    reward_xp: 275,
    reward_coins: 110,
  },
  {
    id: 'epic-avatar-1',
    type: 'epic',
    game_id: 'global',
    slot_group: 'epic_global',
    difficulty_tier: 'easy',
    title: 'Estilo Próprio',
    description: 'Personalize seu avatar na Loja/Estúdio de Capivaras.',
    criteria: 'avatar_customized',
    target_count: 1,
    reward_xp: 45,
    reward_coins: 18,
  },
  {
    id: 'epic-cross-veteran-50',
    type: 'epic',
    game_id: 'global',
    slot_group: 'epic_global',
    difficulty_tier: 'epic',
    title: 'Campeão de Dois Mundos',
    description: 'Complete 35 partidas de Impacto - Quiz e 35 partidas de IMPACTO - Snake.',
    criteria: 'quiz_and_snake_epic',
    target_count: 70,
    reward_xp: 640,
    reward_coins: 255,
  },
  {
    id: 'epic-cross-wins-30',
    type: 'epic',
    game_id: 'global',
    slot_group: 'epic_global',
    difficulty_tier: 'epic',
    title: 'Soberano Multi-Jogos',
    description: 'Conquiste 20 vitórias no Quiz e 20 vitórias no IMPACTO - Snake.',
    criteria: 'quiz_and_snake_wins_epic',
    target_count: 40,
    reward_xp: 720,
    reward_coins: 290,
  },

  // ── Impacto - Geo: Diárias (Pool rotativo: 2 ativas por dia = 1 Expedição + 1 Precisão) ──
  {
    id: 'daily-geo-matches-2',
    type: 'daily',
    game_id: 'geoguess',
    slot_group: 'daily_geo_expedition',
    difficulty_tier: 'medium',
    title: 'Embarque Diário',
    description: 'Conclua 3 expedições válidas no Impacto - Geo hoje.',
    criteria: 'geoguess_match_completed',
    target_count: 3,
    reward_xp: 75,
    reward_coins: 30,
  },
  {
    id: 'daily-geo-daily-1',
    type: 'daily',
    game_id: 'geoguess',
    slot_group: 'daily_geo_expedition',
    difficulty_tier: 'medium',
    title: 'Desafio do Planeta',
    description: 'Conclua o Desafio Diário do Impacto - Geo hoje (mín. 60% de precisão).',
    criteria: 'geoguess_daily_match',
    target_count: 1,
    reward_xp: 85,
    reward_coins: 34,
  },
  {
    id: 'daily-geo-brazil-2',
    type: 'daily',
    game_id: 'geoguess',
    slot_group: 'daily_geo_expedition',
    difficulty_tier: 'medium',
    title: 'Rota Brasileira',
    description: 'Conclua 2 expedições válidas no modo Mapa do Brasil hoje.',
    criteria: 'geoguess_brazil_match',
    target_count: 2,
    reward_xp: 80,
    reward_coins: 32,
  },
  {
    id: 'daily-geo-challenge-2',
    type: 'daily',
    game_id: 'geoguess',
    slot_group: 'daily_geo_expedition',
    difficulty_tier: 'medium',
    title: 'Curador de Desafios',
    description: 'Complete 2 Desafios Temáticos no Impacto - Geo hoje.',
    criteria: 'geoguess_challenge_match',
    target_count: 2,
    reward_xp: 85,
    reward_coins: 34,
  },
  {
    id: 'daily-geo-countries-4',
    type: 'daily',
    game_id: 'geoguess',
    slot_group: 'daily_geo_precision',
    difficulty_tier: 'hard',
    title: 'Caçador de Fronteiras',
    description: 'Acerte o país em 8 rodadas do Impacto - Geo hoje.',
    criteria: 'geoguess_country_hit',
    target_count: 8,
    reward_xp: 95,
    reward_coins: 38,
  },
  {
    id: 'daily-geo-cities-3',
    type: 'daily',
    game_id: 'geoguess',
    slot_group: 'daily_geo_precision',
    difficulty_tier: 'hard',
    title: 'Olhar Urbano',
    description: 'Acerte a cidade em 3 rodadas do Impacto - Geo hoje.',
    criteria: 'geoguess_city_hit',
    target_count: 3,
    reward_xp: 105,
    reward_coins: 42,
  },
  {
    id: 'daily-geo-perfect-2',
    type: 'daily',
    game_id: 'geoguess',
    slot_group: 'daily_geo_precision',
    difficulty_tier: 'hard',
    title: 'Duplo Perfect',
    description: 'Conquiste 2 palpites PERFECT GUESS no Impacto - Geo hoje.',
    criteria: 'geoguess_perfect_guess',
    target_count: 2,
    reward_xp: 110,
    reward_coins: 44,
  },
  {
    id: 'daily-geo-hardcore-1',
    type: 'daily',
    game_id: 'geoguess',
    slot_group: 'daily_geo_precision',
    difficulty_tier: 'hard',
    title: 'Sem Fronteiras Hoje',
    description: 'Conclua 1 expedição em modo Hardcore (Sem Fronteiras, Cartógrafo Cego, Relâmpago, Zoom, etc.) hoje.',
    criteria: 'geoguess_hardcore_match',
    target_count: 1,
    reward_xp: 100,
    reward_coins: 40,
  },

  // ── Impacto - Geo: Semanais (Pool rotativo: 2 ativas por semana = 1 Volume + 1 Maestria) ──
  {
    id: 'weekly-geo-matches-15',
    type: 'weekly',
    game_id: 'geoguess',
    slot_group: 'weekly_geo_volume',
    difficulty_tier: 'medium',
    title: 'Volta ao Mundo Semanal',
    description: 'Complete 15 expedições válidas no Impacto - Geo esta semana.',
    criteria: 'geoguess_match_completed',
    target_count: 15,
    reward_xp: 250,
    reward_coins: 100,
  },
  {
    id: 'weekly-geo-brazil-3',
    type: 'weekly',
    game_id: 'geoguess',
    slot_group: 'weekly_geo_volume',
    difficulty_tier: 'medium',
    title: 'Expedição Brasil',
    description: 'Complete 6 partidas válidas no modo Mapa do Brasil esta semana.',
    criteria: 'geoguess_brazil_match',
    target_count: 6,
    reward_xp: 240,
    reward_coins: 96,
  },
  {
    id: 'weekly-geo-countries-25',
    type: 'weekly',
    game_id: 'geoguess',
    slot_group: 'weekly_geo_volume',
    difficulty_tier: 'hard',
    title: 'Carimbador da Semana',
    description: 'Acerte o país em 25 rodadas do Impacto - Geo esta semana.',
    criteria: 'geoguess_country_hit',
    target_count: 25,
    reward_xp: 260,
    reward_coins: 105,
  },
  {
    id: 'weekly-geo-challenge-8',
    type: 'weekly',
    game_id: 'geoguess',
    slot_group: 'weekly_geo_volume',
    difficulty_tier: 'hard',
    title: 'Maratona de Desafios',
    description: 'Complete 8 Desafios Temáticos no Impacto - Geo esta semana.',
    criteria: 'geoguess_challenge_match',
    target_count: 8,
    reward_xp: 255,
    reward_coins: 102,
  },
  {
    id: 'weekly-geo-wins-3',
    type: 'weekly',
    game_id: 'geoguess',
    slot_group: 'weekly_geo_mastery',
    difficulty_tier: 'hard',
    title: 'Navegador Vencedor',
    description: 'Conquiste 5 vitórias qualificadas (Ouro/Platina solo ou 1º lugar multiplayer) esta semana.',
    criteria: 'geoguess_win',
    target_count: 5,
    reward_xp: 290,
    reward_coins: 118,
  },
  {
    id: 'weekly-geo-perfect-2',
    type: 'weekly',
    game_id: 'geoguess',
    slot_group: 'weekly_geo_mastery',
    difficulty_tier: 'hard',
    title: 'Mira de Satélite',
    description: 'Conquiste 5 palpites PERFECT GUESS no Impacto - Geo esta semana.',
    criteria: 'geoguess_perfect_guess',
    target_count: 5,
    reward_xp: 300,
    reward_coins: 120,
  },
  {
    id: 'weekly-geo-cities-10',
    type: 'weekly',
    game_id: 'geoguess',
    slot_group: 'weekly_geo_mastery',
    difficulty_tier: 'hard',
    title: 'Guia de Capitais',
    description: 'Acerte a cidade em 10 rodadas do Impacto - Geo esta semana.',
    criteria: 'geoguess_city_hit',
    target_count: 10,
    reward_xp: 280,
    reward_coins: 112,
  },
  {
    id: 'weekly-geo-hardcore-4',
    type: 'weekly',
    game_id: 'geoguess',
    slot_group: 'weekly_geo_mastery',
    difficulty_tier: 'hard',
    title: 'Cartógrafo Extremo',
    description: 'Complete 4 expedições em modos Hardcore do Impacto - Geo esta semana.',
    criteria: 'geoguess_hardcore_match',
    target_count: 4,
    reward_xp: 295,
    reward_coins: 118,
  },

  // ── Impacto - Geo: Épicas (Permanentes) ───────────────────────────────
  {
    id: 'epic-geo-matches-25',
    type: 'epic',
    game_id: 'geoguess',
    slot_group: 'epic_geo',
    difficulty_tier: 'epic',
    title: 'Explorador Incansável',
    description: 'Complete 60 expedições válidas no Impacto - Geo.',
    criteria: 'geoguess_match_completed',
    target_count: 60,
    reward_xp: 620,
    reward_coins: 250,
  },
  {
    id: 'epic-geo-countries-25',
    type: 'epic',
    game_id: 'geoguess',
    slot_group: 'epic_geo',
    difficulty_tier: 'epic',
    title: 'Passaporte Dourado',
    description: 'Carimbe 50 países diferentes no seu Passaporte Virtual do Impacto - Geo.',
    criteria: 'geoguess_countries_discovered',
    target_count: 50,
    reward_xp: 720,
    reward_coins: 290,
  },
  {
    id: 'epic-geo-perfect-25',
    type: 'epic',
    game_id: 'geoguess',
    slot_group: 'epic_geo',
    difficulty_tier: 'epic',
    title: 'Precisão Orbital',
    description: 'Realize 25 palpites PERFECT GUESS na sua jornada no Impacto - Geo.',
    criteria: 'geoguess_perfect_guess',
    target_count: 25,
    reward_xp: 680,
    reward_coins: 275,
  },
  {
    id: 'epic-geo-medals-gold-10',
    type: 'epic',
    game_id: 'geoguess',
    slot_group: 'epic_geo',
    difficulty_tier: 'epic',
    title: 'Cofre de Ouro Global',
    description: 'Conquiste 10 medalhas Solo Ouro ou Platina em territórios diferentes.',
    criteria: 'geoguess_medals_gold_plus',
    target_count: 10,
    reward_xp: 750,
    reward_coins: 300,
  },
  {
    id: 'epic-geo-continents-6',
    type: 'epic',
    game_id: 'geoguess',
    slot_group: 'epic_geo',
    difficulty_tier: 'epic',
    title: 'Soberano dos Continentes',
    description: 'Domine 6 continentes no seu Passaporte Virtual do Impacto - Geo.',
    criteria: 'geoguess_continents_completed',
    target_count: 6,
    reward_xp: 900,
    reward_coins: 360,
  },
  {
    id: 'epic-geo-monuments-60',
    type: 'epic',
    game_id: 'geoguess',
    slot_group: 'epic_geo',
    difficulty_tier: 'epic',
    title: 'Grande Curador Mundial',
    description: 'Registre 60 monumentos e curiosidades no Álbum do Passaporte.',
    criteria: 'geoguess_monuments_discovered',
    target_count: 60,
    reward_xp: 700,
    reward_coins: 280,
  },

  // ── Tríade Impacto Play (Quiz + Snake + Geo) ──────────────────────────
  {
    id: 'daily-triad-play',
    type: 'daily',
    game_id: 'global',
    slot_group: 'daily_global_combo',
    difficulty_tier: 'hard',
    title: 'Tríade do Dia',
    description: 'Conclua 1 partida de Quiz, 1 de Snake e 1 de Impacto - Geo hoje.',
    criteria: 'triad_matches_today',
    target_count: 3,
    reward_xp: 120,
    reward_coins: 50,
  },
  {
    id: 'weekly-triad-master',
    type: 'weekly',
    game_id: 'global',
    slot_group: 'weekly_global_combo',
    difficulty_tier: 'hard',
    title: 'Mestre da Tríade Semanal',
    description: 'Conclua 3 partidas de Quiz, 3 de Snake e 3 de Impacto - Geo esta semana.',
    criteria: 'triad_matches_week',
    target_count: 9,
    reward_xp: 340,
    reward_coins: 140,
  },
  {
    id: 'epic-triad-veteran-90',
    type: 'epic',
    game_id: 'global',
    slot_group: 'epic_global',
    difficulty_tier: 'epic',
    title: 'Veterano dos Três Mundos',
    description: 'Complete 30 partidas de Quiz, 30 de Snake e 30 de Impacto - Geo.',
    criteria: 'triad_matches_epic',
    target_count: 90,
    reward_xp: 900,
    reward_coins: 360,
  },
  {
    id: 'epic-triad-wins-45',
    type: 'epic',
    game_id: 'global',
    slot_group: 'epic_global',
    difficulty_tier: 'epic',
    title: 'Tríplice Coroa Impacto',
    description: 'Conquiste 15 vitórias no Quiz, 15 no Snake e 15 no Impacto - Geo.',
    criteria: 'triad_wins_epic',
    target_count: 45,
    reward_xp: 1100,
    reward_coins: 450,
  },
]

const MISSION_SEED_BY_ID = new Map(PLAY_MISSIONS_CATALOG.map(m => [m.id, m]))

export function getMissionSlotGroup(m: {
  id?: string
  type?: string
  slot_group?: string | null
  game_id?: string | null
}): string {
  const seed = m.id ? MISSION_SEED_BY_ID.get(m.id) : undefined
  if (m.slot_group) return String(m.slot_group)
  if (seed?.slot_group) return seed.slot_group
  return `${String(m.type || 'daily')}_${String(m.game_id || 'quiz')}`
}

export function getMissionDifficultyTier(m: {
  id?: string
  type?: string
  difficulty_tier?: string | null
}): MissionDifficultyTier {
  const seed = m.id ? MISSION_SEED_BY_ID.get(m.id) : undefined
  const raw = m.difficulty_tier || seed?.difficulty_tier
  if (raw === 'easy' || raw === 'medium' || raw === 'hard' || raw === 'epic') return raw
  if (m.type === 'epic') return 'epic'
  if (m.type === 'weekly') return 'medium'
  return 'easy'
}

function deterministicHash(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * Seleciona deterministicamente o conjunto ativo de missões para o período atual:
 * - 5 Missões Diárias por dia (1 por slot_group: 2 Quiz + 2 Snake + 1 Multi-Jogos)
 * - 6 Missões Semanais por semana (1 por slot_group: 2 Quiz + 2 Snake + 2 Multi-Jogos)
 * - Todas as Missões Épicas permanentes
 */
export function selectActiveMissionsForPeriod<
  T extends {
    id: string
    type: string
    slot_group?: string | null
    game_id?: string | null
    is_active?: boolean
  },
>(catalog: T[], periodKeys?: { daily?: string; weekly?: string }): T[] {
  const dailyKey = periodKeys?.daily || getPeriodKey('daily')
  const weeklyKey = periodKeys?.weekly || getPeriodKey('weekly')

  const activeItems = catalog.filter(m => m.is_active !== false)
  const epics = activeItems.filter(m => m.type === 'epic')

  const pickBySlot = (items: T[], pType: 'daily' | 'weekly', pKey: string): T[] => {
    const groups = new Map<string, T[]>()
    const groupOrder: string[] = []
    for (const item of items) {
      const slot = getMissionSlotGroup(item)
      if (!groups.has(slot)) {
        groups.set(slot, [])
        groupOrder.push(slot)
      }
      groups.get(slot)!.push(item)
    }

    const picked: T[] = []
    for (const slot of groupOrder) {
      const pool = groups.get(slot)!
      if (pool.length === 1) {
        picked.push(pool[0])
      } else {
        const idx = deterministicHash(`${pType}:${pKey}:${slot}`) % pool.length
        picked.push(pool[idx])
      }
    }
    return picked
  }

  const dailies = pickBySlot(
    activeItems.filter(m => m.type === 'daily'),
    'daily',
    dailyKey
  )
  const weeklies = pickBySlot(
    activeItems.filter(m => m.type === 'weekly'),
    'weekly',
    weeklyKey
  )

  return [...dailies, ...weeklies, ...epics]
}

export function getActiveMissionIdSetForPeriod(
  catalog: Array<{
    id: string
    type: string
    slot_group?: string | null
    game_id?: string | null
    is_active?: boolean
  }> = PLAY_MISSIONS_CATALOG,
  periodKeys?: { daily?: string; weekly?: string }
): Set<string> {
  return new Set(selectActiveMissionsForPeriod(catalog, periodKeys).map(m => m.id))
}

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
    reward_coins: 5,
  },
  {
    id: 'ach-early-bird',
    title: 'Alvorada de Ouro',
    description: 'Estudou e jogou bem cedo (antes das 8h) em 5 dias diferentes.',
    icon: '🌅',
    category: 'geral',
    criteria: 'early_bird',
    required_count: 5,
    reward_xp: 80,
    reward_coins: 35,
  },
  {
    id: 'ach-night-owl',
    title: 'Voo da Coruja',
    description: 'Manteve o foco estudando após as 22h em 5 dias diferentes.',
    icon: '🦉',
    category: 'geral',
    criteria: 'night_owl',
    required_count: 5,
    reward_xp: 80,
    reward_coins: 35,
  },
  {
    id: 'ach-weekend-study',
    title: 'Saber Não Tem Folga',
    description: 'Estudou e competiu em 6 dias de fim de semana diferentes.',
    icon: '📆',
    category: 'geral',
    criteria: 'weekend_study',
    required_count: 6,
    reward_xp: 100,
    reward_coins: 45,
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
    reward_xp: 15,
    reward_coins: 8,
  },
  {
    id: 'ach-correct-5',
    title: 'Mente Focada',
    description: 'Provou seu valor acertando 25 questões no total.',
    icon: '💡',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 25,
    reward_xp: 40,
    reward_coins: 16,
  },
  {
    id: 'ach-correct-10',
    title: 'Analista do Saber',
    description: 'Analisou e acertou 75 questões com precisão.',
    icon: '📊',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 75,
    reward_xp: 75,
    reward_coins: 30,
  },
  {
    id: 'ach-correct-25',
    title: 'Mente Afiada',
    description: 'Alcançou 175 respostas corretas.',
    icon: '🎯',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 175,
    reward_xp: 130,
    reward_coins: 52,
  },
  {
    id: 'ach-correct-50',
    title: 'Meio Caminho Andado',
    description: '350 acertos! O conhecimento está se solidificando.',
    icon: '🌟',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 350,
    reward_xp: 210,
    reward_coins: 85,
  },
  {
    id: 'ach-correct-100',
    title: 'Enciclopédia Viva',
    description: 'Incríveis 700 acertos acumulados!',
    icon: '📚',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 700,
    reward_xp: 340,
    reward_coins: 140,
  },
  {
    id: 'ach-correct-200',
    title: 'Mestre da Lógica',
    description: 'Alcançou impressionantes 1.200 questões corretas.',
    icon: '🧙‍♂️',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 1200,
    reward_xp: 520,
    reward_coins: 210,
  },
  {
    id: 'ach-correct-500',
    title: 'Entidade Cósmica',
    description: '2.500 acertos! Sua mente transcendeu os limites do comum.',
    icon: '🌌',
    category: 'questoes',
    criteria: 'question_correct',
    required_count: 2500,
    reward_xp: 850,
    reward_coins: 350,
  },

  // ── Matérias / Disciplinas ────────────────────────────────────────────────
  {
    id: 'ach-math-10',
    title: 'O Pitágoras Moderno',
    description: '25 acertos em Matemática na arena.',
    icon: '🧮',
    category: 'materias',
    criteria: 'math_correct',
    required_count: 25,
    reward_xp: 65,
    reward_coins: 26,
  },
  {
    id: 'ach-math-50',
    title: 'Oráculo da Equação',
    description: '100 acertos magistrais em Matemática!',
    icon: '📐',
    category: 'materias',
    criteria: 'math_correct',
    required_count: 100,
    reward_xp: 220,
    reward_coins: 90,
  },
  {
    id: 'ach-port-10',
    title: 'Domínio das Palavras',
    description: '25 acertos impecáveis em Português.',
    icon: '📖',
    category: 'materias',
    criteria: 'portuguese_correct',
    required_count: 25,
    reward_xp: 65,
    reward_coins: 26,
  },
  {
    id: 'ach-port-50',
    title: 'Escriba Ancestral',
    description: '100 acertos brilhantes em Português!',
    icon: '✒️',
    category: 'materias',
    criteria: 'portuguese_correct',
    required_count: 100,
    reward_xp: 220,
    reward_coins: 90,
  },
  {
    id: 'ach-sci-10',
    title: 'A Química Natural',
    description: 'Desvendou o universo com 25 acertos em Ciências.',
    icon: '🔬',
    category: 'materias',
    criteria: 'science_correct',
    required_count: 25,
    reward_xp: 65,
    reward_coins: 26,
  },
  {
    id: 'ach-sci-50',
    title: 'O Físico Quântico',
    description: '100 acertos em Ciências da Natureza!',
    icon: '🧪',
    category: 'materias',
    criteria: 'science_correct',
    required_count: 100,
    reward_xp: 220,
    reward_coins: 90,
  },
  {
    id: 'ach-hist-10',
    title: 'Guardião do Tempo',
    description: 'Dominou o passado com 25 acertos em História.',
    icon: '🏺',
    category: 'materias',
    criteria: 'history_correct',
    required_count: 25,
    reward_xp: 65,
    reward_coins: 26,
  },
  {
    id: 'ach-hist-50',
    title: 'Imperador da História',
    description: '100 acertos fulminantes em História!',
    icon: '🏛️',
    category: 'materias',
    criteria: 'history_correct',
    required_count: 100,
    reward_xp: 220,
    reward_coins: 90,
  },
  {
    id: 'ach-geo-10',
    game_id: 'quiz',
    title: 'Cidadão do Mundo',
    description: 'Explorou o planeta com 25 acertos em Geografia.',
    icon: '🌍',
    category: 'materias',
    criteria: 'geography_correct',
    required_count: 25,
    reward_xp: 65,
    reward_coins: 26,
  },
  {
    id: 'ach-geo-50',
    game_id: 'quiz',
    title: 'Efeito Bússola',
    description: '100 acertos formidáveis em Geografia!',
    icon: '🧭',
    category: 'materias',
    criteria: 'geography_correct',
    required_count: 100,
    reward_xp: 220,
    reward_coins: 90,
  },
  {
    id: 'ach-polymath-5',
    title: 'O Polímata Vencedor',
    description: 'Acertou pelo menos 5 questões em 6 temas ou matérias distintas.',
    icon: '🎓',
    category: 'materias',
    criteria: 'subjects_mastered',
    required_count: 6,
    reward_xp: 180,
    reward_coins: 75,
  },

  // ── Duelos (Vitórias, Gerais, Modos & Precisão) ──────────────────────────
  {
    id: 'ach-win-1',
    title: 'Primeira Vitória',
    description: 'Venceu seu primeiro duelo competitivo.',
    icon: '⚔️',
    category: 'duelos',
    criteria: 'duel_win',
    required_count: 1,
    reward_xp: 40,
    reward_coins: 16,
  },
  {
    id: 'ach-win-10',
    title: 'Imbatível na Turma',
    description: 'Acumulou 15 vitórias em duelos.',
    icon: '👑',
    category: 'duelos',
    criteria: 'duel_win',
    required_count: 15,
    reward_xp: 140,
    reward_coins: 56,
  },
  {
    id: 'ach-win-25',
    title: 'Mestre dos Duelos',
    description: '40 vitórias conquistadas na arena!',
    icon: '🥇',
    category: 'duelos',
    criteria: 'duel_win',
    required_count: 40,
    reward_xp: 290,
    reward_coins: 120,
  },
  {
    id: 'ach-win-50',
    title: 'Imperador da Arena',
    description: '80 vitórias! Seu trono no topo da arena é inabalável.',
    icon: '🌋',
    category: 'duelos',
    criteria: 'duel_win',
    required_count: 80,
    reward_xp: 550,
    reward_coins: 225,
  },
  {
    id: 'ach-duels-1',
    title: 'Primeiro Combate',
    description: 'Completou suas primeiras 5 partidas no Impacto - Quiz.',
    icon: '🥊',
    category: 'duelos',
    criteria: 'duel_completed',
    required_count: 5,
    reward_xp: 35,
    reward_coins: 14,
  },
  {
    id: 'ach-duels-5',
    title: 'Gladiador em Ascensão',
    description: 'Disputou 20 partidas no Impacto - Quiz.',
    icon: '🛡️',
    category: 'duelos',
    criteria: 'duel_completed',
    required_count: 20,
    reward_xp: 90,
    reward_coins: 36,
  },
  {
    id: 'ach-duels-20',
    title: 'Coliseu Pessoal',
    description: '50 partidas concluídas. Seu nome já ressoa na arena!',
    icon: '🏟️',
    category: 'duelos',
    criteria: 'duel_completed',
    required_count: 50,
    reward_xp: 200,
    reward_coins: 80,
  },
  {
    id: 'ach-duels-50',
    title: 'Veterano da Arena',
    description: '120 batalhas de conhecimento concluídas!',
    icon: '🔱',
    category: 'duelos',
    criteria: 'duel_completed',
    required_count: 120,
    reward_xp: 400,
    reward_coins: 160,
  },
  {
    id: 'ach-solo-1',
    title: 'Lobo Solitário',
    description: 'Completou seu primeiro Desafio Solo adaptativo.',
    icon: '🎮',
    category: 'duelos',
    criteria: 'duel_solo_completed',
    required_count: 1,
    reward_xp: 25,
    reward_coins: 10,
  },
  {
    id: 'ach-solo-10',
    title: 'Solitário Implacável',
    description: '20 Treinos Solo concluídos com foco total.',
    icon: '🧘',
    category: 'duelos',
    criteria: 'duel_solo_completed',
    required_count: 20,
    reward_xp: 105,
    reward_coins: 42,
  },
  {
    id: 'ach-solo-50',
    title: 'Mestre das Sombras',
    description: '75 Treinos Solo concluídos. Disciplina pura!',
    icon: '🌑',
    category: 'duelos',
    criteria: 'duel_solo_completed',
    required_count: 75,
    reward_xp: 320,
    reward_coins: 130,
  },
  {
    id: 'ach-chal-1',
    title: 'O Desafiador',
    description: 'Enfrentou um colega em seu primeiro Duelo 1v1 por Turno.',
    icon: '⚔️',
    category: 'duelos',
    criteria: 'duel_challenge_completed',
    required_count: 1,
    reward_xp: 35,
    reward_coins: 15,
  },
  {
    id: 'ach-chal-10',
    title: 'Caçador de Rivais',
    description: '20 desafios por turno contra colegas concluídos!',
    icon: '💀',
    category: 'duelos',
    criteria: 'duel_challenge_completed',
    required_count: 20,
    reward_xp: 155,
    reward_coins: 62,
  },
  {
    id: 'ach-rt-1',
    title: 'Iniciante Ao Vivo',
    description: 'Participou da sua primeira Sala Ao Vivo ou Kahoot da Turma.',
    icon: '📺',
    category: 'duelos',
    criteria: 'duel_realtime_completed',
    required_count: 1,
    reward_xp: 40,
    reward_coins: 16,
  },
  {
    id: 'ach-rt-5',
    title: 'Combatente Ao Vivo',
    description: '12 batalhas ao vivo disputadas em tempo real.',
    icon: '🔴',
    category: 'duelos',
    criteria: 'duel_realtime_completed',
    required_count: 12,
    reward_xp: 135,
    reward_coins: 54,
  },
  {
    id: 'ach-rt-20',
    title: 'Gladiador Digital',
    description: '40 batalhas ao vivo! Reflexos de campeão.',
    icon: '⚡',
    category: 'duelos',
    criteria: 'duel_realtime_completed',
    required_count: 40,
    reward_xp: 310,
    reward_coins: 125,
  },
  {
    id: 'ach-quiz-perfect-3',
    game_id: 'quiz',
    title: 'Precisão Cirúrgica',
    description: 'Concluiu 3 partidas do Impacto - Quiz (mín. 5 questões) com 100% de acertos.',
    icon: '🎯',
    category: 'duelos',
    criteria: 'quiz_perfect_matches',
    required_count: 3,
    reward_xp: 95,
    reward_coins: 40,
  },
  {
    id: 'ach-quiz-perfect-15',
    game_id: 'quiz',
    title: 'Mente Infalível',
    description: 'Concluiu 15 partidas do Impacto - Quiz (mín. 5 questões) com 100% de acertos!',
    icon: '💎',
    category: 'duelos',
    criteria: 'quiz_perfect_matches',
    required_count: 15,
    reward_xp: 280,
    reward_coins: 115,
  },
  {
    id: 'ach-quiz-hard-win-5',
    game_id: 'quiz',
    title: 'Desafio Supremo',
    description: 'Venceu 5 Duelos ou Salas Ao Vivo na dificuldade Difícil.',
    icon: '🔥',
    category: 'duelos',
    criteria: 'quiz_hard_wins',
    required_count: 5,
    reward_xp: 170,
    reward_coins: 70,
  },
  {
    id: 'ach-quiz-streak-10',
    game_id: 'quiz',
    title: 'Raio Implacável',
    description: 'Acertou 10 questões seguidas sem errar em uma única partida do Quiz.',
    icon: '⚡',
    category: 'duelos',
    criteria: 'quiz_best_match_streak',
    required_count: 10,
    reward_xp: 150,
    reward_coins: 62,
  },

  // ── Nível e XP ────────────────────────────────────────────────────────────
  {
    id: 'ach-lvl-2',
    title: 'Primeira Evolução',
    description: 'Atingiu o Nível 4 no Impacto Play.',
    icon: '🌱',
    category: 'nivel',
    criteria: 'level',
    required_count: 4,
    reward_xp: 40,
    reward_coins: 16,
  },
  {
    id: 'ach-lvl-5',
    title: 'Avanço de Tier',
    description: 'Nível 8 alcançado! Você deixou de ser iniciante.',
    icon: '🥉',
    category: 'nivel',
    criteria: 'level',
    required_count: 8,
    reward_xp: 85,
    reward_coins: 36,
  },
  {
    id: 'ach-lvl-10',
    title: 'Status de Veterano',
    description: 'Nível 15! Seu nome já se destaca na escola.',
    icon: '🥈',
    category: 'nivel',
    criteria: 'level',
    required_count: 15,
    reward_xp: 170,
    reward_coins: 70,
  },
  {
    id: 'ach-lvl-20',
    title: 'Potencial Desbloqueado',
    description: 'Chegou ao Nível 30! Evolução imparável.',
    icon: '💎',
    category: 'nivel',
    criteria: 'level',
    required_count: 30,
    reward_xp: 320,
    reward_coins: 135,
  },
  {
    id: 'ach-lvl-50',
    title: 'Herdeiro do Status',
    description: 'Alcançou o esplendor do Nível 50!',
    icon: '💥',
    category: 'nivel',
    criteria: 'level',
    required_count: 50,
    reward_xp: 550,
    reward_coins: 230,
  },
  {
    id: 'ach-xp-1000',
    title: 'O Primeiro Milênio',
    description: 'Acumulou 3.500 XP no Impacto Play.',
    icon: '☄️',
    category: 'xp',
    criteria: 'xp',
    required_count: 3500,
    reward_xp: 85,
    reward_coins: 34,
  },
  {
    id: 'ach-xp-5000',
    title: 'Alta Voltagem',
    description: 'Alcançou impressionantes 12.000 XP de jornada.',
    icon: '✨',
    category: 'xp',
    criteria: 'xp',
    required_count: 12000,
    reward_xp: 190,
    reward_coins: 76,
  },
  {
    id: 'ach-xp-10000',
    title: 'Titã do Conhecimento',
    description: '30.000 XP! Você é referência entre os estudantes.',
    icon: '🔮',
    category: 'xp',
    criteria: 'xp',
    required_count: 30000,
    reward_xp: 360,
    reward_coins: 145,
  },
  {
    id: 'ach-xp-50000',
    title: 'O Supremo',
    description: '80.000 XP! Marca lendária para poucos escolhidos.',
    icon: '👑',
    category: 'xp',
    criteria: 'xp',
    required_count: 80000,
    reward_xp: 750,
    reward_coins: 300,
  },

  // ── Moedas ────────────────────────────────────────────────────────────────
  {
    id: 'ach-coins-200',
    title: 'Primeiro Tesouro',
    description: 'Acumulou 1.000 moedas em caixa jogando na arena.',
    icon: '🪙',
    category: 'moedas',
    criteria: 'coins',
    required_count: 1000,
    reward_xp: 45,
    reward_coins: 0,
  },
  {
    id: 'ach-coins-500',
    title: 'Cofre Cheio',
    description: 'Manteve 2.500 moedas guardadas para itens épicos.',
    icon: '💰',
    category: 'moedas',
    criteria: 'coins',
    required_count: 2500,
    reward_xp: 95,
    reward_coins: 0,
  },
  {
    id: 'ach-coins-1000',
    title: 'Riqueza Contida',
    description: 'Alcançou 5.000 moedas simultâneas em conta!',
    icon: '🐷',
    category: 'moedas',
    criteria: 'coins',
    required_count: 5000,
    reward_xp: 180,
    reward_coins: 0,
  },
  {
    id: 'ach-coins-3000',
    title: 'Banqueiro da Arena',
    description: 'Incríveis 10.000 moedas acumuladas!',
    icon: '🏦',
    category: 'moedas',
    criteria: 'coins',
    required_count: 10000,
    reward_xp: 360,
    reward_coins: 0,
  },

  // ── Sequência (Streak) ────────────────────────────────────────────────────
  {
    id: 'ach-streak-2',
    title: 'A Chama se Acende',
    description: 'Manteve o foco por 3 dias seguidos.',
    icon: '🕯️',
    category: 'streak',
    criteria: 'streak',
    required_count: 3,
    reward_xp: 30,
    reward_coins: 12,
  },
  {
    id: 'ach-streak-3',
    title: 'Pegando Ritmo',
    description: 'Estudou e jogou por 7 dias seguidos.',
    icon: '🔥',
    category: 'streak',
    criteria: 'streak',
    required_count: 7,
    reward_xp: 65,
    reward_coins: 26,
  },
  {
    id: 'ach-streak-7',
    title: 'Semana Invicta',
    description: 'Manteve sequência de 14 dias consecutivos!',
    icon: '💎',
    category: 'streak',
    criteria: 'streak',
    required_count: 14,
    reward_xp: 135,
    reward_coins: 55,
  },
  {
    id: 'ach-streak-15',
    title: 'Ritmo Implacável',
    description: '30 dias seguidos estudando e competindo!',
    icon: '⚡',
    category: 'streak',
    criteria: 'streak',
    required_count: 30,
    reward_xp: 280,
    reward_coins: 115,
  },
  {
    id: 'ach-streak-30',
    title: 'Hábito Cristalizado',
    description: '60 dias seguidos de ofensiva! Disciplina absoluta.',
    icon: '🏆',
    category: 'streak',
    criteria: 'streak',
    required_count: 60,
    reward_xp: 550,
    reward_coins: 225,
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
    reward_coins: 8,
  },
  {
    id: 'ach-item-buy-1',
    title: 'O Primeiro Luxo',
    description: 'Comprou seu primeiro item na Loja de Capivaras.',
    icon: '🛍️',
    category: 'avatar',
    criteria: 'items_purchased',
    required_count: 1,
    reward_xp: 30,
    reward_coins: 12,
  },
  {
    id: 'ach-items-5',
    title: 'Guarda-Roupa Premium',
    description: 'Desbloqueou 8 novos itens além dos iniciais na Loja de Capivaras.',
    icon: '👕',
    category: 'avatar',
    criteria: 'items_owned',
    required_count: 8,
    reward_xp: 85,
    reward_coins: 34,
  },
  {
    id: 'ach-items-12',
    title: 'Museu Pessoal',
    description: 'Possui 20 novos itens desbloqueados no seu estúdio!',
    icon: '🏺',
    category: 'avatar',
    criteria: 'items_owned',
    required_count: 20,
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
    reward_xp: 40,
    reward_coins: 16,
  },
  {
    id: 'ach-stickers-1',
    title: 'Grafite Digital',
    description: 'Equipou pelo menos 1 sticker estiloso no avatar.',
    icon: '✨',
    category: 'avatar',
    criteria: 'stickers_equipped',
    required_count: 1,
    reward_xp: 25,
    reward_coins: 10,
  },
  {
    id: 'ach-rare-item',
    title: 'Gosto Elevado',
    description: 'Desbloqueou um item Raro ou superior na Loja.',
    icon: '💠',
    category: 'avatar',
    criteria: 'rare_item',
    required_count: 1,
    reward_xp: 80,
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
    reward_xp: 200,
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
    reward_xp: 25,
    reward_coins: 10,
  },
  {
    id: 'ach-missions-5',
    title: 'Primeiras Caçadas',
    description: 'Concluiu e resgatou 10 missões na arena.',
    icon: '🏹',
    category: 'missoes',
    criteria: 'missions_completed',
    required_count: 10,
    reward_xp: 80,
    reward_coins: 32,
  },
  {
    id: 'ach-missions-10',
    title: 'Caçador Experiente',
    description: '25 missões completadas e resgatadas!',
    icon: '♟️',
    category: 'missoes',
    criteria: 'missions_completed',
    required_count: 25,
    reward_xp: 170,
    reward_coins: 68,
  },
  {
    id: 'ach-missions-25',
    title: 'Mestre das Missões',
    description: '50 missões concluídas! Dedicação exemplar.',
    icon: '🦸',
    category: 'missoes',
    criteria: 'missions_completed',
    required_count: 50,
    reward_xp: 340,
    reward_coins: 135,
  },
  {
    id: 'ach-missions-50',
    title: 'Lenda das Missões',
    description: '100 missões concluídas e resgatadas! Disciplina lendária.',
    icon: '🏅',
    category: 'missoes',
    criteria: 'missions_completed',
    required_count: 100,
    reward_xp: 620,
    reward_coins: 250,
  },
  {
    id: 'ach-mission-epic',
    title: 'Glória Épica',
    description: 'Completou e resgatou sua primeira missão Épica!',
    icon: '🌋',
    category: 'missoes',
    criteria: 'epic_mission',
    required_count: 1,
    reward_xp: 120,
    reward_coins: 60,
  },

  // ── Ranking ───────────────────────────────────────────────────────────────
  {
    id: 'ach-rank-10',
    title: 'No Topo da Pirâmide',
    description: 'Entrou no Top 10 do Ranking Escolar (mín. 8 partidas, 1.000 XP e 10 competidores ativos).',
    icon: '🏔️',
    category: 'ranking',
    criteria: 'ranking_position',
    required_count: 1,
    reward_xp: 110,
    reward_coins: 45,
  },
  {
    id: 'ach-rank-3',
    title: 'Pódio Escolar',
    description: 'Alcançou o Top 3 do Ranking Escolar (mín. 15 partidas, 2.500 XP e 10 competidores ativos).',
    icon: '🥉',
    category: 'ranking',
    criteria: 'ranking_top3',
    required_count: 1,
    reward_xp: 210,
    reward_coins: 85,
  },
  {
    id: 'ach-rank-1',
    title: 'Trono Incontestado',
    description: 'Alcançou o 1º LUGAR no Ranking (mín. 25 partidas, 5.000 XP e 10 competidores ativos).',
    icon: '👑',
    category: 'ranking',
    criteria: 'ranking_first',
    required_count: 1,
    reward_xp: 380,
    reward_coins: 155,
  },

  // ── Supremo ───────────────────────────────────────────────────────────────
  {
    id: 'ach-all-30',
    title: 'Colecionador de Elite',
    description: 'Desbloqueou 35 conquistas diferentes no Impacto Play.',
    icon: '🎖️',
    category: 'supremo',
    criteria: 'all_achievements',
    required_count: 35,
    reward_xp: 320,
    reward_coins: 135,
  },
  {
    id: 'ach-all-60',
    title: 'IMPACTO ABSOLUTO',
    description: 'Desbloqueou 70 conquistas! Nome imortal no Hall da Fama.',
    icon: '🏆',
    category: 'supremo',
    criteria: 'all_achievements',
    required_count: 70,
    reward_xp: 700,
    reward_coins: 300,
  },

  // ── IMPACTO - Snake ───────────────────────────────────────────────────────
  {
    id: 'ach-snake-first',
    game_id: 'snake',
    title: 'Primeira Rastejada',
    description: 'Completou sua primeira partida válida no IMPACTO - Snake.',
    icon: '🐍',
    category: 'snake',
    criteria: 'snake_matches',
    required_count: 1,
    reward_xp: 25,
    reward_coins: 12,
  },
  {
    id: 'ach-snake-10',
    game_id: 'snake',
    title: 'Veterano dos Circuitos',
    description: 'Completou 20 partidas válidas no IMPACTO - Snake.',
    icon: '⚡',
    category: 'snake',
    criteria: 'snake_matches',
    required_count: 20,
    reward_xp: 85,
    reward_coins: 36,
  },
  {
    id: 'ach-snake-50',
    game_id: 'snake',
    title: 'Mestre da Arena Neon',
    description: 'Completou 75 partidas válidas no IMPACTO - Snake.',
    icon: '🌌',
    category: 'snake',
    criteria: 'snake_matches',
    required_count: 75,
    reward_xp: 240,
    reward_coins: 100,
  },
  {
    id: 'ach-snake-win-1',
    game_id: 'snake',
    title: 'Coroa Inaugural',
    description: 'Conquistou o 1º lugar em uma partida do IMPACTO - Snake.',
    icon: '👑',
    category: 'snake',
    criteria: 'snake_wins',
    required_count: 1,
    reward_xp: 45,
    reward_coins: 20,
  },
  {
    id: 'ach-snake-win-10',
    game_id: 'snake',
    title: 'Dinastia Snake',
    description: 'Venceu 15 partidas em 1º lugar no IMPACTO - Snake.',
    icon: '🏆',
    category: 'snake',
    criteria: 'snake_wins',
    required_count: 15,
    reward_xp: 210,
    reward_coins: 90,
  },
  {
    id: 'ach-snake-win-30',
    game_id: 'snake',
    title: 'Soberano da Arena Neon',
    description: 'Conquistou impressionantes 35 vitórias em 1º lugar no IMPACTO - Snake!',
    icon: '🔱',
    category: 'snake',
    criteria: 'snake_wins',
    required_count: 35,
    reward_xp: 450,
    reward_coins: 190,
  },
  {
    id: 'ach-snake-kill-1',
    game_id: 'snake',
    title: 'Primeiras Presas',
    description: 'Eliminou 15 cobras adversárias no IMPACTO - Snake.',
    icon: '💥',
    category: 'snake',
    criteria: 'snake_eliminations',
    required_count: 15,
    reward_xp: 40,
    reward_coins: 16,
  },
  {
    id: 'ach-snake-kill-25',
    game_id: 'snake',
    title: 'Caçador Implacável',
    description: 'Somou 75 abates individuais no IMPACTO - Snake.',
    icon: '⚔️',
    category: 'snake',
    criteria: 'snake_eliminations',
    required_count: 75,
    reward_xp: 115,
    reward_coins: 48,
  },
  {
    id: 'ach-snake-kill-100',
    game_id: 'snake',
    title: 'Predador Supremo',
    description: 'Somou 250 abates individuais no IMPACTO - Snake.',
    icon: '🐉',
    category: 'snake',
    criteria: 'snake_eliminations',
    required_count: 250,
    reward_xp: 260,
    reward_coins: 110,
  },
  // ── Impacto - Geo ───────────────────────────────────────────────────────
  {
    id: 'ach-geo-first-flight',
    game_id: 'geoguess',
    title: 'Primeiro Embarque',
    description: 'Completou sua primeira expedição no Impacto - Geo.',
    icon: '🛫',
    category: 'geoguess',
    criteria: 'geoguess_matches',
    required_count: 1,
    reward_xp: 45,
    reward_coins: 20,
  },
  {
    id: 'ach-geo-wins-5',
    game_id: 'geoguess',
    title: 'Capitão de Expedição',
    description: 'Conquistou 10 vitórias qualificadas no Impacto - Geo.',
    icon: '🧭',
    category: 'geoguess',
    criteria: 'geoguess_wins',
    required_count: 10,
    reward_xp: 160,
    reward_coins: 65,
  },
  {
    id: 'ach-geo-perfect-1',
    game_id: 'geoguess',
    title: 'Precisão de Satélite',
    description: 'Realizou um PERFECT GUESS no Impacto - Geo.',
    icon: '🎯',
    category: 'geoguess',
    criteria: 'geoguess_perfect_guesses',
    required_count: 1,
    reward_xp: 80,
    reward_coins: 32,
  },
  {
    id: 'ach-geo-perfect-10',
    game_id: 'geoguess',
    title: 'Olho de Águia Global',
    description: 'Realizou 15 palpites PERFECT GUESS no Impacto - Geo.',
    icon: '🛰️',
    category: 'geoguess',
    criteria: 'geoguess_perfect_guesses',
    required_count: 15,
    reward_xp: 300,
    reward_coins: 125,
  },
  {
    id: 'ach-geo-countries-10',
    game_id: 'geoguess',
    title: 'Colecionador de Carimbos',
    description: 'Carimbou 15 países no Passaporte Virtual.',
    icon: '🛂',
    category: 'geoguess',
    criteria: 'geoguess_countries_discovered',
    required_count: 15,
    reward_xp: 170,
    reward_coins: 70,
  },
  {
    id: 'ach-geo-countries-30',
    game_id: 'geoguess',
    title: 'Embaixador Mundial',
    description: 'Carimbou 40 países no Passaporte Virtual.',
    icon: '🌐',
    category: 'geoguess',
    criteria: 'geoguess_countries_discovered',
    required_count: 40,
    reward_xp: 380,
    reward_coins: 155,
  },
  {
    id: 'ach-geo-monuments-15',
    game_id: 'geoguess',
    title: 'Curador de Monumentos',
    description: 'Descobriu 25 monumentos e destinos emblemáticos no Impacto - Geo.',
    icon: '🏛️',
    category: 'geoguess',
    criteria: 'geoguess_monuments_discovered',
    required_count: 25,
    reward_xp: 220,
    reward_coins: 90,
  },
  {
    id: 'ach-geo-continent-1',
    game_id: 'geoguess',
    title: 'Conquistador Continental',
    description: 'Dominou seu primeiro continente no Impacto - Geo.',
    icon: '🗺️',
    category: 'geoguess',
    criteria: 'geoguess_continents_completed',
    required_count: 1,
    reward_xp: 160,
    reward_coins: 65,
  },
  {
    id: 'ach-geo-continent-3',
    game_id: 'geoguess',
    title: 'Mestre dos Hemisférios',
    description: 'Dominou 3 continentes no Impacto - Geo.',
    icon: '🌍',
    category: 'geoguess',
    criteria: 'geoguess_continents_completed',
    required_count: 3,
    reward_xp: 300,
    reward_coins: 125,
  },
  {
    id: 'ach-geo-continent-6',
    game_id: 'geoguess',
    title: 'Guardião do Planeta',
    description: 'Dominou todos os 6 continentes povoados no Impacto - Geo!',
    icon: '👑',
    category: 'geoguess',
    criteria: 'geoguess_continents_completed',
    required_count: 6,
    reward_xp: 650,
    reward_coins: 280,
  },
  {
    id: 'ach-geo-matches-25',
    game_id: 'geoguess',
    title: 'Viajante Experiente',
    description: 'Completou 25 expedições válidas no Impacto - Geo.',
    icon: '🧳',
    category: 'geoguess',
    criteria: 'geoguess_matches',
    required_count: 25,
    reward_xp: 200,
    reward_coins: 85,
  },
  {
    id: 'ach-geo-matches-75',
    game_id: 'geoguess',
    title: 'Lenda das Expedições',
    description: 'Completou 75 expedições válidas no Impacto - Geo!',
    icon: '✈️',
    category: 'geoguess',
    criteria: 'geoguess_matches',
    required_count: 75,
    reward_xp: 520,
    reward_coins: 215,
  },
  {
    id: 'ach-geo-wins-25',
    game_id: 'geoguess',
    title: 'Comandante Global',
    description: 'Conquistou 25 vitórias qualificadas no Impacto - Geo.',
    icon: '⚓',
    category: 'geoguess',
    criteria: 'geoguess_wins',
    required_count: 25,
    reward_xp: 360,
    reward_coins: 150,
  },
  {
    id: 'ach-geo-wins-60',
    game_id: 'geoguess',
    title: 'Imperador dos Mapas',
    description: 'Conquistou 60 vitórias qualificadas no Impacto - Geo!',
    icon: '👑',
    category: 'geoguess',
    criteria: 'geoguess_wins',
    required_count: 60,
    reward_xp: 750,
    reward_coins: 310,
  },
  {
    id: 'ach-geo-perfect-40',
    game_id: 'geoguess',
    title: 'Sniper Planetário',
    description: 'Realizou impressionantes 40 palpites PERFECT GUESS no Impacto - Geo!',
    icon: '🔭',
    category: 'geoguess',
    criteria: 'geoguess_perfect_guesses',
    required_count: 40,
    reward_xp: 580,
    reward_coins: 240,
  },
  {
    id: 'ach-geo-countries-75',
    game_id: 'geoguess',
    title: 'Cidadão de Todos os Povos',
    description: 'Carimbou 75 países diferentes no Passaporte Virtual!',
    icon: '🗺️',
    category: 'geoguess',
    criteria: 'geoguess_countries_discovered',
    required_count: 75,
    reward_xp: 700,
    reward_coins: 290,
  },
  {
    id: 'ach-geo-monuments-60',
    game_id: 'geoguess',
    title: 'Guardião do Patrimônio',
    description: 'Descobriu 60 monumentos e destinos emblemáticos no Impacto - Geo.',
    icon: '🏰',
    category: 'geoguess',
    criteria: 'geoguess_monuments_discovered',
    required_count: 60,
    reward_xp: 420,
    reward_coins: 175,
  },
  {
    id: 'ach-geo-monuments-120',
    game_id: 'geoguess',
    title: 'Historiador do Globo',
    description: 'Descobriu 120 monumentos e destinos no Álbum do Passaporte!',
    icon: '🗿',
    category: 'geoguess',
    criteria: 'geoguess_monuments_discovered',
    required_count: 120,
    reward_xp: 780,
    reward_coins: 320,
  },
  {
    id: 'ach-geo-cities-25',
    game_id: 'geoguess',
    title: 'Cartógrafo Urbano',
    description: 'Acertou 25 cidades com precisão cirúrgica no Impacto - Geo.',
    icon: '🏙️',
    category: 'geoguess',
    criteria: 'geoguess_cities_hit',
    required_count: 25,
    reward_xp: 240,
    reward_coins: 100,
  },
  {
    id: 'ach-geo-cities-100',
    game_id: 'geoguess',
    title: 'Mestre das Metrópoles',
    description: 'Acertou 100 cidades com precisão cirúrgica no Impacto - Geo!',
    icon: '🌆',
    category: 'geoguess',
    criteria: 'geoguess_cities_hit',
    required_count: 100,
    reward_xp: 600,
    reward_coins: 250,
  },
  {
    id: 'ach-geo-medals-silver-5',
    game_id: 'geoguess',
    title: 'Vitrines de Prata',
    description: 'Conquistou 5 medalhas Solo Prata, Ouro ou Platina.',
    icon: '🥈',
    category: 'geoguess',
    criteria: 'geoguess_medals_silver_plus',
    required_count: 5,
    reward_xp: 200,
    reward_coins: 85,
  },
  {
    id: 'ach-geo-medals-gold-10',
    game_id: 'geoguess',
    title: 'Territórios Dourados',
    description: 'Conquistou 10 medalhas Solo Ouro ou Platina.',
    icon: '🥇',
    category: 'geoguess',
    criteria: 'geoguess_medals_gold_plus',
    required_count: 10,
    reward_xp: 450,
    reward_coins: 190,
  },
  {
    id: 'ach-geo-medals-plat-5',
    game_id: 'geoguess',
    title: 'Colecionador de Platina',
    description: 'Conquistou 5 medalhas Solo Platina (≥ 96% de aproveitamento).',
    icon: '💎',
    category: 'geoguess',
    criteria: 'geoguess_medals_platinum',
    required_count: 5,
    reward_xp: 520,
    reward_coins: 220,
  },
  {
    id: 'ach-geo-medals-plat-15',
    game_id: 'geoguess',
    title: 'Perfeição Continental',
    description: 'Conquistou 15 medalhas Solo Platina em territórios distintos!',
    icon: '💠',
    category: 'geoguess',
    criteria: 'geoguess_medals_platinum',
    required_count: 15,
    reward_xp: 980,
    reward_coins: 410,
  },
  {
    id: 'ach-geo-daily-streak-7',
    game_id: 'geoguess',
    title: 'Semana de Expedição',
    description: 'Completou o Desafio Diário Geo por 7 dias.',
    icon: '📅',
    category: 'geoguess',
    criteria: 'geoguess_daily_streak',
    required_count: 7,
    reward_xp: 260,
    reward_coins: 110,
  },
  {
    id: 'ach-geo-daily-streak-21',
    game_id: 'geoguess',
    title: 'Ritmo de Explorador',
    description: 'Completou 21 Desafios Diários no Impacto - Geo!',
    icon: '🔥',
    category: 'geoguess',
    criteria: 'geoguess_daily_streak',
    required_count: 21,
    reward_xp: 620,
    reward_coins: 260,
  },
  {
    id: 'ach-geo-precision-sub1km',
    game_id: 'geoguess',
    title: 'Mira a Menos de 1 km',
    description: 'Cravou um palpite a menos de 1 km de distância do destino real!',
    icon: '📍',
    category: 'geoguess',
    criteria: 'geoguess_best_precision_sub1km',
    required_count: 1,
    reward_xp: 300,
    reward_coins: 125,
  },
  {
    id: 'ach-geo-score-23500',
    game_id: 'geoguess',
    title: 'Quase Perfeito (23.5K+)',
    description: 'Atingiu 23.500 ou mais pontos em uma partida do Impacto - Geo.',
    icon: '⚡',
    category: 'geoguess',
    criteria: 'geoguess_best_score',
    required_count: 23500,
    reward_xp: 480,
    reward_coins: 200,
  },
  {
    id: 'ach-geo-hardcore-10',
    game_id: 'geoguess',
    title: 'Mestre Sem Fronteiras',
    description: 'Concluiu 10 expedições em modos Hardcore do Impacto - Geo.',
    icon: '💀',
    category: 'geoguess',
    criteria: 'geoguess_hardcore_matches',
    required_count: 10,
    reward_xp: 460,
    reward_coins: 195,
  },
  {
    id: 'ach-geo-rank-6',
    game_id: 'geoguess',
    title: 'Ascensão Cartográfica',
    description: 'Alcançou a patente NVL 06 (Mestre dos Mapas) na Carreira Geo.',
    icon: '🗺️',
    category: 'geoguess',
    criteria: 'geoguess_rank_level',
    required_count: 6,
    reward_xp: 380,
    reward_coins: 160,
  },
  {
    id: 'ach-geo-rank-9',
    game_id: 'geoguess',
    title: 'Guardião Consagrado',
    description: 'Alcançou a patente NVL 09 (Guardião do Planeta) na Carreira Geo.',
    icon: '🌍',
    category: 'geoguess',
    criteria: 'geoguess_rank_level',
    required_count: 9,
    reward_xp: 750,
    reward_coins: 320,
  },
  {
    id: 'ach-geo-rank-12',
    game_id: 'geoguess',
    title: 'Oráculo da Terra',
    description: 'Atingiu o ápice absoluto: patente NVL 12 na Carreira de Explorador!',
    icon: '👑',
    category: 'geoguess',
    criteria: 'geoguess_rank_level',
    required_count: 12,
    reward_xp: 1400,
    reward_coins: 600,
  },
  {
    id: 'ach-snake-kill-250',
    game_id: 'snake',
    title: 'Titã Apex da Arena',
    description: 'Somou incríveis 600 abates individuais no IMPACTO - Snake!',
    icon: '⚡',
    category: 'snake',
    criteria: 'snake_eliminations',
    required_count: 600,
    reward_xp: 520,
    reward_coins: 220,
  },
  {
    id: 'ach-snake-match-kills-8',
    game_id: 'snake',
    title: 'Tempestade em Série',
    description: 'Conseguiu 20 ou mais abates em uma única partida de IMPACTO - Snake.',
    icon: '🌪️',
    category: 'snake',
    criteria: 'snake_best_match_kills',
    required_count: 20,
    reward_xp: 150,
    reward_coins: 65,
  },
  {
    id: 'ach-snake-mass-1000',
    game_id: 'snake',
    title: 'Titã Cibernético',
    description: 'Cresceu em largura e comprimento até 3.500 de massa em uma partida.',
    icon: '🟣',
    category: 'snake',
    criteria: 'snake_max_mass',
    required_count: 3500,
    reward_xp: 80,
    reward_coins: 34,
  },
  {
    id: 'ach-snake-mass-3000',
    game_id: 'snake',
    title: 'Serpente Cósmica',
    description: 'Superou 6.500 de massa máxima em uma única partida!',
    icon: '🌠',
    category: 'snake',
    criteria: 'snake_max_mass',
    required_count: 6500,
    reward_xp: 175,
    reward_coins: 75,
  },
  {
    id: 'ach-snake-mass-4500',
    game_id: 'snake',
    title: 'Leviatã Galáctico',
    description: 'Alcançou colossais 10.000 de massa máxima em uma partida!',
    icon: '🪐',
    category: 'snake',
    criteria: 'snake_max_mass',
    required_count: 10000,
    reward_xp: 360,
    reward_coins: 155,
  },
  {
    id: 'ach-snake-powers-20',
    game_id: 'snake',
    title: 'Colecionador de Poderes',
    description: 'Ativou 60 poderes especiais de 10 segundos na arena Snake.',
    icon: '✨',
    category: 'snake',
    criteria: 'snake_powers_used',
    required_count: 60,
    reward_xp: 110,
    reward_coins: 46,
  },
  {
    id: 'ach-snake-arsenal-12',
    game_id: 'snake',
    title: 'Mestre do Arsenal Neon',
    description: 'Experimentou e ativou 12 poderes diferentes no IMPACTO - Snake.',
    icon: '🧪',
    category: 'snake',
    criteria: 'snake_distinct_powers',
    required_count: 12,
    reward_xp: 170,
    reward_coins: 72,
  },
  {
    id: 'ach-snake-megacore',
    game_id: 'snake',
    title: 'Devorador de Núcleos',
    description: 'Interceptou e devorou 20 Mega Núcleos errantes na arena.',
    icon: '👾',
    category: 'snake',
    criteria: 'snake_mega_cores',
    required_count: 20,
    reward_xp: 140,
    reward_coins: 60,
  },
  {
    id: 'ach-snake-gems-150',
    game_id: 'snake',
    title: 'Garimpeiro Lendário',
    description: 'Coletou 150 Gemas Bônus gigantes na arena Snake.',
    icon: '💎',
    category: 'snake',
    criteria: 'snake_gems_eaten',
    required_count: 150,
    reward_xp: 130,
    reward_coins: 55,
  },
  {
    id: 'ach-snake-boxes-25',
    game_id: 'snake',
    title: 'Explorador de Caixas',
    description: 'Abriu 25 Caixas Surpresa na arena do IMPACTO - Snake.',
    icon: '🎁',
    category: 'snake',
    criteria: 'snake_mystery_boxes',
    required_count: 25,
    reward_xp: 110,
    reward_coins: 46,
  },
  {
    id: 'ach-snake-butterflies-15',
    game_id: 'snake',
    title: 'Caçador de Borboletas',
    description: 'Capturou 15 Borboletas Energéticas luminosas na arena Snake.',
    icon: '🦋',
    category: 'snake',
    criteria: 'snake_butterflies',
    required_count: 15,
    reward_xp: 115,
    reward_coins: 48,
  },
  {
    id: 'ach-snake-chambers-3',
    game_id: 'snake',
    title: 'Guardião da Câmara Cósmica',
    description: 'Ajudou a abrir a Câmara Cósmica 3 vezes coletando Chaves Cósmicas.',
    icon: '🗝️',
    category: 'snake',
    criteria: 'snake_chambers_opened',
    required_count: 3,
    reward_xp: 185,
    reward_coins: 78,
  },
  {
    id: 'ach-snake-ufos-5',
    game_id: 'snake',
    title: 'Patrulha Anti-OVNI',
    description: 'Interceptou 5 Discos Voadores durante invasões alienígenas na arena.',
    icon: '🛸',
    category: 'snake',
    criteria: 'snake_ufos_intercepted',
    required_count: 5,
    reward_xp: 165,
    reward_coins: 70,
  },
  {
    id: 'ach-snake-undefeated-win',
    game_id: 'snake',
    title: 'Intocável da Arena',
    description: 'Venceu 3 partidas válidas em 1º lugar sem sofrer nenhuma morte.',
    icon: '🛡️',
    category: 'snake',
    criteria: 'snake_undefeated_wins',
    required_count: 3,
    reward_xp: 190,
    reward_coins: 80,
  },
  {
    id: 'ach-snake-duel1v1-5',
    game_id: 'snake',
    title: 'Duelista Venenoso',
    description: 'Venceu 5 partidas no modo Duelo 1×1 do IMPACTO - Snake.',
    icon: '⚔️',
    category: 'snake',
    criteria: 'snake_duel1v1_wins',
    required_count: 5,
    reward_xp: 160,
    reward_coins: 68,
  },
  {
    id: 'ach-snake-survivor',
    game_id: 'snake',
    title: 'Sobrevivente da Tempestade',
    description: 'Venceu 5 partidas no modo Sobrevivência (Battle Royale).',
    icon: '🛡️',
    category: 'snake',
    criteria: 'snake_survivor_wins',
    required_count: 5,
    reward_xp: 200,
    reward_coins: 85,
  },
  {
    id: 'ach-snake-phoenix',
    game_id: 'snake',
    title: 'Renascido das Cinzas',
    description: 'Sobreviveu a colisões fatais usando Fênix ou Segunda Chance 5 vezes.',
    icon: '🔥',
    category: 'snake',
    criteria: 'snake_phoenix_used',
    required_count: 5,
    reward_xp: 95,
    reward_coins: 40,
  },
  {
    id: 'ach-snake-regicide',
    game_id: 'snake',
    title: 'Regicídio na Arena',
    description: 'Eliminou o líder coroado da arena 10 vezes.',
    icon: '💎',
    category: 'snake',
    criteria: 'snake_regicides',
    required_count: 10,
    reward_xp: 175,
    reward_coins: 75,
  },
  {
    id: 'ach-snake-combo-double',
    game_id: 'snake',
    title: 'Combo: Double Impact',
    description: 'Executou 3 vezes o COMBO MASTER Double Impact (duas eliminações consecutivas).',
    icon: '💥',
    category: 'snake',
    criteria: 'snake_combo_double_impact',
    required_count: 3,
    reward_xp: 90,
    reward_coins: 38,
  },
  {
    id: 'ach-snake-combo-king',
    game_id: 'snake',
    title: 'Combo: King Slayer',
    description: 'Derrubou o líder da arena com o COMBO MASTER King Slayer 3 vezes.',
    icon: '👑',
    category: 'snake',
    criteria: 'snake_combo_king_slayer',
    required_count: 3,
    reward_xp: 120,
    reward_coins: 50,
  },
  {
    id: 'ach-snake-combo-dodge',
    game_id: 'snake',
    title: 'Combo: Perfect Dodge',
    description: 'Realizou 5 esquivas perfeitas registradas pelo COMBO MASTER.',
    icon: '🦋',
    category: 'snake',
    criteria: 'snake_combo_perfect_dodge',
    required_count: 5,
    reward_xp: 100,
    reward_coins: 42,
  },
  {
    id: 'ach-snake-combo-portal',
    game_id: 'snake',
    title: 'Combo: Portal Master',
    description: 'Executou 3 manobras táticas usando portais ou teleporte.',
    icon: '🌀',
    category: 'snake',
    criteria: 'snake_combo_portal_master',
    required_count: 3,
    reward_xp: 110,
    reward_coins: 45,
  },
  {
    id: 'ach-snake-combo-brain',
    game_id: 'snake',
    title: 'Combo: Big Brain',
    description: 'Derrotou cobras maiores utilizando estratégia 3 vezes (Big Brain).',
    icon: '🧠',
    category: 'snake',
    criteria: 'snake_combo_big_brain',
    required_count: 3,
    reward_xp: 130,
    reward_coins: 55,
  },
  {
    id: 'ach-snake-combo-team',
    game_id: 'snake',
    title: 'Combo: Team Legend',
    description: 'Salvou companheiros de equipe em ação 2 vezes (Team Legend).',
    icon: '🤝',
    category: 'snake',
    criteria: 'snake_combo_team_legend',
    required_count: 2,
    reward_xp: 115,
    reward_coins: 48,
  },
  {
    id: 'ach-snake-combo-titan',
    game_id: 'snake',
    title: 'Combo: Titan Hunter',
    description: 'Participou da derrota de 2 chefões da arena (Titan Hunter).',
    icon: '🐉',
    category: 'snake',
    criteria: 'snake_combo_titan_hunter',
    required_count: 2,
    reward_xp: 145,
    reward_coins: 60,
  },
  {
    id: 'ach-snake-combo-all7',
    game_id: 'snake',
    title: 'Mestre do COMBO MASTER',
    description: 'Completou todos os 7 combos de habilidade do IMPACTO - Snake pelo menos 1 vez.',
    icon: '🏆',
    category: 'snake',
    criteria: 'snake_combo_distinct_count',
    required_count: 7,
    reward_xp: 260,
    reward_coins: 110,
  },

  // ── Multi-Jogos (Cross-Game) ──────────────────────────────────────────────
  {
    id: 'ach-cross-dual-master',
    game_id: 'global',
    title: 'Mente & Reflexo',
    description: 'Completou pelo menos 8 partidas no Impacto - Quiz e 8 no IMPACTO - Snake.',
    icon: '🎮',
    category: 'cross_game',
    criteria: 'quiz_and_snake_total',
    required_count: 1,
    reward_xp: 145,
    reward_coins: 60,
  },
  {
    id: 'ach-cross-champion',
    game_id: 'global',
    title: 'Campeão Multi-Jogos',
    description: 'Somou 15 vitórias combinadas entre Quiz e Snake (ao menos 1 vitória em cada jogo).',
    icon: '🌟',
    category: 'cross_game',
    criteria: 'cross_game_wins',
    required_count: 15,
    reward_xp: 320,
    reward_coins: 135,
  },
  {
    id: 'ach-cross-polymath-legend',
    game_id: 'global',
    title: 'Lenda Híbrida',
    description: 'Somou 150 acertos no Impacto - Quiz e 150 abates no IMPACTO - Snake.',
    icon: '🧬',
    category: 'cross_game',
    criteria: 'cross_game_elite',
    required_count: 300,
    reward_xp: 380,
    reward_coins: 160,
  },
  {
    id: 'ach-triad-day',
    game_id: 'global',
    title: 'Maratona da Tríade',
    description: 'Jogou Impacto - Quiz, IMPACTO - Snake e Impacto - Geo no mesmo dia.',
    icon: '🌀',
    category: 'cross_game',
    criteria: 'triad_played_today',
    required_count: 1,
    reward_xp: 180,
    reward_coins: 75,
  },
  {
    id: 'ach-triad-explorer',
    game_id: 'global',
    title: 'Explorador Completo',
    description: 'Completou pelo menos 5 partidas em cada jogo (Quiz, Snake e Geo).',
    icon: '🎯',
    category: 'cross_game',
    criteria: 'triad_matches_each_5',
    required_count: 1,
    reward_xp: 280,
    reward_coins: 120,
  },
  {
    id: 'ach-triad-veteran',
    game_id: 'global',
    title: 'Veterano dos Três Mundos',
    description: 'Completou pelo menos 25 partidas em cada jogo (Quiz, Snake e Geo).',
    icon: '🏅',
    category: 'cross_game',
    criteria: 'triad_matches_each_25',
    required_count: 1,
    reward_xp: 650,
    reward_coins: 280,
  },
  {
    id: 'ach-triad-wins',
    game_id: 'global',
    title: 'Tríplice Coroa Suprema',
    description: 'Conquistou pelo menos 10 vitórias em cada jogo (Quiz, Snake e Geo).',
    icon: '👑',
    category: 'cross_game',
    criteria: 'triad_wins_each_10',
    required_count: 1,
    reward_xp: 900,
    reward_coins: 380,
  },
  {
    id: 'ach-all-100',
    title: 'CENTURIÃO DO PLAY',
    description: 'Desbloqueou 100 conquistas diferentes no Impacto Play!',
    icon: '💠',
    category: 'supremo',
    criteria: 'all_achievements',
    required_count: 100,
    reward_xp: 1200,
    reward_coins: 500,
  },
  {
    id: 'ach-all-135',
    title: 'DEUS DO IMPACTO PLAY',
    description: 'Desbloqueou 135 conquistas! Lenda eterna absoluta do Colégio Impacto.',
    icon: '🌌',
    category: 'supremo',
    criteria: 'all_achievements',
    required_count: 135,
    reward_xp: 2200,
    reward_coins: 950,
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
  snakeMatchesPlayed?: number
  snakeWins?: number
  snakeEliminationsTotal?: number
  snakeBestEliminationsMatch?: number
  snakeMaxMassBest?: number
  snakePowersUsedTotal?: number
  snakeGemsEaten?: number
  snakeMegaCoresEaten?: number
  snakeSurvivorWins?: number
  snakePhoenixUsed?: number
  snakeRegicidesTotal?: number
  snakeUndefeatedWins?: number
  snakeDuel1v1Wins?: number
  snakeButterfliesCaught?: number
  snakeChambersOpened?: number
  snakeUfosIntercepted?: number
  snakeMysteryBoxesOpened?: number
  snakeDistinctPowersCount?: number
  snakeComboDoubleImpact?: number
  snakeComboKingSlayer?: number
  snakeComboPerfectDodge?: number
  snakeComboPortalMaster?: number
  snakeComboBigBrain?: number
  snakeComboTeamLegend?: number
  snakeComboTitanHunter?: number
  snakeComboDistinctCount?: number
  snakeAndQuizPlayedToday?: boolean
  quizPerfectMatches?: number
  quizHardWins?: number
  quizBestMatchStreak?: number
  geoguessMatchesPlayed?: number
  geoguessWins?: number
  geoguessPerfectGuesses?: number
  geoguessCountriesDiscovered?: number
  geoguessMonumentsDiscovered?: number
  geoguessContinentsCompleted?: number
  geoguessCitiesHit?: number
  geoguessSilverPlusMedals?: number
  geoguessGoldPlusMedals?: number
  geoguessPlatinumMedals?: number
  geoguessDailyStreak?: number
  geoguessBestErrorKm?: number | null
  geoguessBestScore?: number
  geoguessHardcoreMatches?: number
  geoguessChallengeMatches?: number
  geoguessRankLevel?: number
  triadPlayedToday?: boolean
}

export function inferPlayCatalogGameId(def: {
  id?: string
  game_id?: string | null
  category?: string | null
  criteria?: string | null
}): PlayCatalogGameId {
  if (def.game_id === 'global' || def.game_id === 'quiz' || def.game_id === 'snake' || def.game_id === 'geoguess') {
    return def.game_id
  }
  const cat = String(def.category || '').toLowerCase()
  const crit = String(def.criteria || '').toLowerCase()
  const id = String(def.id || '').toLowerCase()
  if (cat === 'geoguess' || crit.startsWith('geoguess_')) return 'geoguess'
  if (cat === 'snake' || crit.startsWith('snake_') || id.includes('-snake-')) return 'snake'
  if (
    cat === 'questoes' ||
    cat === 'materias' ||
    cat === 'duelos' ||
    crit.includes('question') ||
    crit.includes('duel') ||
    crit.includes('_correct') ||
    crit === 'subjects_mastered' ||
    crit === 'activities_correct'
  ) {
    return 'quiz'
  }
  if (id.includes('-geo-')) return 'geoguess'
  return 'global'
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
    case 'snake_matches':
    case 'snake_match_completed':
      return metrics.snakeMatchesPlayed || 0
    case 'snake_wins':
    case 'snake_win':
      return metrics.snakeWins || 0
    case 'snake_eliminations':
    case 'snake_elimination':
      return metrics.snakeEliminationsTotal || 0
    case 'snake_best_match_kills':
      return metrics.snakeBestEliminationsMatch || 0
    case 'snake_max_mass':
      return metrics.snakeMaxMassBest || 0
    case 'snake_powers_used':
      return metrics.snakePowersUsedTotal || 0
    case 'snake_gems_eaten':
      return metrics.snakeGemsEaten || 0
    case 'snake_mega_cores':
      return metrics.snakeMegaCoresEaten || 0
    case 'snake_survivor_wins':
    case 'snake_survivor_win':
      return metrics.snakeSurvivorWins || 0
    case 'snake_phoenix_used':
      return metrics.snakePhoenixUsed || 0
    case 'snake_regicides':
    case 'snake_regicide':
      return metrics.snakeRegicidesTotal || 0
    case 'snake_undefeated_wins':
      return metrics.snakeUndefeatedWins || 0
    case 'snake_duel1v1_wins':
      return metrics.snakeDuel1v1Wins || 0
    case 'snake_butterflies':
      return metrics.snakeButterfliesCaught || 0
    case 'snake_chambers_opened':
      return metrics.snakeChambersOpened || 0
    case 'snake_ufos_intercepted':
      return metrics.snakeUfosIntercepted || 0
    case 'snake_mystery_boxes':
      return metrics.snakeMysteryBoxesOpened || 0
    case 'snake_distinct_powers':
      return metrics.snakeDistinctPowersCount || 0
    case 'snake_combo_double_impact':
      return metrics.snakeComboDoubleImpact || 0
    case 'snake_combo_king_slayer':
      return metrics.snakeComboKingSlayer || 0
    case 'snake_combo_perfect_dodge':
      return metrics.snakeComboPerfectDodge || 0
    case 'snake_combo_portal_master':
      return metrics.snakeComboPortalMaster || 0
    case 'snake_combo_big_brain':
      return metrics.snakeComboBigBrain || 0
    case 'snake_combo_team_legend':
      return metrics.snakeComboTeamLegend || 0
    case 'snake_combo_titan_hunter':
      return metrics.snakeComboTitanHunter || 0
    case 'snake_combo_distinct_count':
      return metrics.snakeComboDistinctCount || 0
    case 'quiz_perfect_matches':
      return metrics.quizPerfectMatches || 0
    case 'quiz_hard_wins':
      return metrics.quizHardWins || 0
    case 'quiz_best_match_streak':
      return metrics.quizBestMatchStreak || 0
    case 'geoguess_matches':
    case 'geoguess_match_completed':
      return metrics.geoguessMatchesPlayed || 0
    case 'geoguess_wins':
    case 'geoguess_win':
      return metrics.geoguessWins || 0
    case 'geoguess_perfect_guesses':
    case 'geoguess_perfect_guess':
      return metrics.geoguessPerfectGuesses || 0
    case 'geoguess_countries_discovered':
      return metrics.geoguessCountriesDiscovered || 0
    case 'geoguess_monuments_discovered':
      return metrics.geoguessMonumentsDiscovered || 0
    case 'geoguess_continents_completed':
      return metrics.geoguessContinentsCompleted || 0
    case 'geoguess_cities_hit':
    case 'geoguess_city_hit':
      return metrics.geoguessCitiesHit || 0
    case 'geoguess_medals_silver_plus':
      return metrics.geoguessSilverPlusMedals || 0
    case 'geoguess_medals_gold_plus':
      return metrics.geoguessGoldPlusMedals || 0
    case 'geoguess_medals_platinum':
      return metrics.geoguessPlatinumMedals || 0
    case 'geoguess_daily_streak':
      return metrics.geoguessDailyStreak || 0
    case 'geoguess_best_precision_sub1km':
      return typeof metrics.geoguessBestErrorKm === 'number' &&
        Number.isFinite(metrics.geoguessBestErrorKm) &&
        metrics.geoguessBestErrorKm >= 0 &&
        metrics.geoguessBestErrorKm < 1 &&
        (metrics.geoguessMatchesPlayed || 0) >= 1
        ? 1
        : 0
    case 'geoguess_best_score':
      return metrics.geoguessBestScore || 0
    case 'geoguess_hardcore_matches':
    case 'geoguess_hardcore_match':
      return metrics.geoguessHardcoreMatches || 0
    case 'geoguess_challenge_matches':
    case 'geoguess_challenge_match':
      return metrics.geoguessChallengeMatches || 0
    case 'geoguess_rank_level':
      return metrics.geoguessRankLevel || 1
    case 'triad_played_today':
      return metrics.triadPlayedToday ? 1 : 0
    case 'triad_matches_each_5':
      return metrics.duelCompletedTotal >= 5 &&
        (metrics.snakeMatchesPlayed || 0) >= 5 &&
        (metrics.geoguessMatchesPlayed || 0) >= 5
        ? 1
        : 0
    case 'triad_matches_each_25':
      return metrics.duelCompletedTotal >= 25 &&
        (metrics.snakeMatchesPlayed || 0) >= 25 &&
        (metrics.geoguessMatchesPlayed || 0) >= 25
        ? 1
        : 0
    case 'triad_wins_each_10':
      return (metrics.duelWins || 0) >= 10 &&
        (metrics.snakeWins || 0) >= 10 &&
        (metrics.geoguessWins || 0) >= 10
        ? 1
        : 0
    case 'quiz_and_snake_total':
      return metrics.duelCompletedTotal >= 8 && (metrics.snakeMatchesPlayed || 0) >= 8 ? 1 : 0
    case 'quiz_and_snake_today':
      return metrics.snakeAndQuizPlayedToday ? 1 : 0
    case 'cross_game_wins': {
      const qWins = metrics.duelWins || 0
      const sWins = metrics.snakeWins || 0
      if (qWins >= 1 && sWins >= 1) return qWins + sWins
      return Math.min(4, Math.max(qWins, sWins))
    }
    case 'cross_game_elite':
      return Math.min(150, metrics.totalCorrect || 0) + Math.min(150, metrics.snakeEliminationsTotal || 0)
    case 'level':
      return metrics.level
    case 'xp':
      return metrics.xp
    case 'coins':
      return metrics.duelCompletedTotal >= 1 ||
        (metrics.snakeMatchesPlayed || 0) >= 1 ||
        (metrics.geoguessMatchesPlayed || 0) >= 1
        ? metrics.coins
        : 0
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
        (metrics.duelCompletedTotal + (metrics.snakeMatchesPlayed || 0) + (metrics.geoguessMatchesPlayed || 0)) >= 8 &&
        metrics.xp >= 1000 &&
        metrics.rankingPosition !== null &&
        metrics.rankingPosition <= 10
        ? 1
        : 0
    case 'ranking_top3':
      return metrics.activeRankedPlayers >= 10 &&
        (metrics.duelCompletedTotal + (metrics.snakeMatchesPlayed || 0) + (metrics.geoguessMatchesPlayed || 0)) >= 15 &&
        metrics.xp >= 2500 &&
        metrics.rankingPosition !== null &&
        metrics.rankingPosition <= 3
        ? 1
        : 0
    case 'ranking_first':
      return metrics.activeRankedPlayers >= 10 &&
        (metrics.duelCompletedTotal + (metrics.snakeMatchesPlayed || 0) + (metrics.geoguessMatchesPlayed || 0)) >= 25 &&
        metrics.xp >= 5000 &&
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

const ACHIEVEMENT_CHAIN_OVERRIDES: Record<string, { chainKey: string; rank: number }> = {
  ranking_position: { chainKey: '__chain_ranking', rank: 1 },
  ranking_top3: { chainKey: '__chain_ranking', rank: 2 },
  ranking_first: { chainKey: '__chain_ranking', rank: 3 },
  rare_item: { chainKey: '__chain_item_rarity', rank: 1 },
  legendary_item: { chainKey: '__chain_item_rarity', rank: 2 },
  geoguess_medals_silver_plus: { chainKey: '__chain_geo_medals', rank: 1 },
  geoguess_medals_gold_plus: { chainKey: '__chain_geo_medals', rank: 2 },
  geoguess_medals_platinum: { chainKey: '__chain_geo_medals', rank: 3 },
}

/**
 * Seleciona conquistas desbloqueáveis respeitando progressão sequencial em cadeia
 * (máx. 1 degrau por trilha por avaliação) e limite por evento para entregar conquistas por vez.
 */
export function selectNextUnlockableAchievements<
  T extends {
    id: string
    criteria: string
    required_count?: number | null
    reward_xp?: number | null
  },
>(
  fullCatalogDefs: T[],
  unlockedBeforeIds: Set<string>,
  metrics: AchievementPlayerMetrics,
  options?: { maxUnlock?: number; candidateFilter?: (def: T) => boolean }
): T[] {
  const maxUnlock =
    typeof options?.maxUnlock === 'number' && Number.isFinite(options.maxUnlock)
      ? Math.max(1, Math.floor(options.maxUnlock))
      : Infinity

  const chains = new Map<string, T[]>()
  for (const def of fullCatalogDefs) {
    const override = ACHIEVEMENT_CHAIN_OVERRIDES[def.criteria]
    const chainKey = override ? override.chainKey : String(def.criteria || def.id)
    const list = chains.get(chainKey) || []
    list.push(def)
    chains.set(chainKey, list)
  }

  const prerequisiteById = new Map<string, string>()
  const catalogOrder = new Map(fullCatalogDefs.map((d, idx) => [d.id, idx]))

  for (const [, list] of chains) {
    if (list.length <= 1) continue
    const sorted = [...list].sort((a, b) => {
      const ovA = ACHIEVEMENT_CHAIN_OVERRIDES[a.criteria]?.rank
      const ovB = ACHIEVEMENT_CHAIN_OVERRIDES[b.criteria]?.rank
      if (ovA !== undefined && ovB !== undefined && ovA !== ovB) return ovA - ovB
      const reqDiff = Number(a.required_count || 1) - Number(b.required_count || 1)
      if (reqDiff !== 0) return reqDiff
      return (catalogOrder.get(a.id) ?? 9999) - (catalogOrder.get(b.id) ?? 9999)
    })
    for (let i = 1; i < sorted.length; i++) {
      prerequisiteById.set(sorted[i].id, sorted[i - 1].id)
    }
  }

  const eligible: T[] = []
  for (const def of fullCatalogDefs) {
    if (unlockedBeforeIds.has(def.id)) continue
    if (options?.candidateFilter && !options.candidateFilter(def)) continue
    const prereqId = prerequisiteById.get(def.id)
    if (prereqId && !unlockedBeforeIds.has(prereqId)) continue
    const cur = evaluateAchievementMetric(def.criteria, metrics)
    if (cur >= Math.max(1, Number(def.required_count || 1))) {
      eligible.push(def)
    }
  }

  eligible.sort((a, b) => {
    const aLogin = a.criteria === 'login' ? 0 : 1
    const bLogin = b.criteria === 'login' ? 0 : 1
    if (aLogin !== bLogin) return aLogin - bLogin

    const aFoundational = Math.max(1, Number(a.required_count || 1)) === 1 ? 0 : 1
    const bFoundational = Math.max(1, Number(b.required_count || 1)) === 1 ? 0 : 1
    if (aFoundational !== bFoundational) return aFoundational - bFoundational

    const xpDiff = Number(a.reward_xp || 0) - Number(b.reward_xp || 0)
    if (xpDiff !== 0) return xpDiff

    return (catalogOrder.get(a.id) ?? 9999) - (catalogOrder.get(b.id) ?? 9999)
  })

  return eligible.slice(0, maxUnlock)
}

const PLAY_CATALOG_SEED_SIGNATURE = `v7-missions-geo-career:${PLAY_MISSIONS_CATALOG.length}:${PLAY_ACHIEVEMENTS_CATALOG.length}:${PLAY_MISSIONS_CATALOG[PLAY_MISSIONS_CATALOG.length - 1]?.id || ''}:${PLAY_ACHIEVEMENTS_CATALOG[PLAY_ACHIEVEMENTS_CATALOG.length - 1]?.id || ''}`

export interface MissionEvaluationCounters {
  soloToday: number
  challengeToday: number
  realtimeToday: number
  quizCorrectToday: number
  quizWinsToday: number
  quizPerfectToday: number
  quizDistinctThemesToday: number
  quizBestStreakToday?: number
  quizHardMatchToday?: number
  snakeMatchesToday: number
  snakeWinsToday: number
  snakePodiumsToday?: number
  snakeKillsToday: number
  snakeBestMassToday: number
  snakePowersToday: number
  snakeGemsToday: number
  snakeMegaCoresToday?: number
  snakeBoxesToday?: number
  snakeButterfliesToday?: number
  soloWeek: number
  challengeWeek: number
  realtimeWeek: number
  quizCorrectWeek: number
  quizWinsWeek: number
  quizPerfectWeek: number
  quizDistinctThemesWeek: number
  quizHardWinsWeek?: number
  snakeMatchesWeek: number
  snakeWinsWeek: number
  snakePodiumsWeek?: number
  snakeUndefeatedWinsWeek?: number
  snakeKillsWeek: number
  snakeGemsWeek: number
  snakePowersWeek: number
  snakeMegaCoresWeek: number
  activeDaysWeek: number
  avatarCustomized: boolean
  quizCorrectTotal: number
  quizMatchesTotal: number
  quizSoloTotal: number
  quizChallengeTotal: number
  quizRealtimeTotal: number
  quizWinsTotal: number
  quizPerfectTotal: number
  quizHardWinsTotal?: number
  snakeMatchesTotal: number
  snakeWinsTotal: number
  snakeMaxMassBest: number
  snakeKillsTotal: number
  snakeSurvivorWins: number
  snakeRegicidesTotal: number
  snakeChambersTotal?: number
  snakeUndefeatedWinsTotal?: number
  geoguessMatchesTotal?: number
  geoguessCountriesTotal?: number
  geoguessMatchesToday?: number
  geoguessWinsToday?: number
  geoguessCountriesHitToday?: number
  geoguessCitiesHitToday?: number
  geoguessPerfectToday?: number
  geoguessBrazilToday?: number
  geoguessDailyToday?: number
  geoguessChallengeToday?: number
  geoguessHardcoreToday?: number
  geoguessMatchesWeek?: number
  geoguessWinsWeek?: number
  geoguessCountriesHitWeek?: number
  geoguessCitiesHitWeek?: number
  geoguessPerfectWeek?: number
  geoguessBrazilWeek?: number
  geoguessChallengeWeek?: number
  geoguessHardcoreWeek?: number
  geoguessWinsTotal?: number
  geoguessPerfectTotal?: number
  geoguessGoldPlusMedalsTotal?: number
  geoguessContinentsTotal?: number
  geoguessMonumentsTotal?: number
}

export const GEO_HARDCORE_MODE_IDS = new Set([
  // Novos desafios difíceis
  'desertos',
  'cavernas',
  'geleiras',
  'dunas',
  'piramides',
  'autodromos_f1',
  'quadras_tenis',
  'centros_esportivos',
  'zoologicos',
  'aquarios',
  'restaurantes_iconicos',
  'acontecimentos_historicos',
  // Legados preservados para histórico de conquistas antigas
  'sem_fronteiras_pro',
  'cartografo_cego',
  'desafio_relampago',
  'visao_fragmentada',
  'expedicao_polar',
  'desertos_mundo',
  'zoom_misterioso',
])

export const GEO_MULTIPLAYER_MODE_IDS = new Set([
  'duelo_geografico',
  'world_battle',
  'sobrevivencia',
  'corrida_global',
  'expedicao_cooperativa',
  'interclasses',
])

export const GEO_CHALLENGE_MODE_IDS = new Set([
  // 45 novos desafios temáticos
  'praias_paradisiacas',
  'ilhas_mundo',
  'vulcoes',
  'montanhas_famosas',
  'cachoeiras',
  'desertos',
  'lagos_rios',
  'florestas_tropicais',
  'cavernas',
  'parques_nacionais',
  'geleiras',
  'dunas',
  'maravilhas_naturais',
  'torres_famosas',
  'pontes_famosas',
  'arranha_ceus',
  'monumentos_historicos',
  'castelos',
  'palacios',
  'catedrais_igrejas',
  'templos_religiosos',
  'pracas_famosas',
  'museus',
  'piramides',
  'patrimonios_unesco',
  'maravilhas_mundo',
  'estadios_futebol',
  'estadios_olimpicos',
  'autodromos_f1',
  'arenas_esportivas',
  'quadras_tenis',
  'estadios_copa',
  'centros_esportivos',
  'shoppings',
  'parques_diversoes',
  'parques_aquaticos',
  'cenarios_filmes',
  'locais_historicos',
  'universidades_famosas',
  'zoologicos',
  'aquarios',
  'teatros',
  'restaurantes_iconicos',
  'mercados_tradicionais',
  'acontecimentos_historicos',
  // Legados preservados para histórico de conquistas antigas
  'monumentos_misteriosos',
  'capitais_mundo',
  'natureza_selvagem',
  'bandeiras_culturas',
  'vista_aerea',
  'zoom_misterioso',
  'passado_presente',
  'ilhas_misteriosas',
  'expedicao_polar',
  'cumes_montanhas',
  'desertos_mundo',
  'praias_paraisos',
  'florestas_selvas',
  'mundo_noturno',
  'visao_fragmentada',
  'cartografo_cego',
  'sem_fronteiras_pro',
  'desafio_relampago',
])

export function isGeoHardcoreMode(mode?: string | null): boolean {
  return Boolean(mode && GEO_HARDCORE_MODE_IDS.has(String(mode)))
}

export function isGeoChallengeMode(mode?: string | null): boolean {
  return Boolean(mode && GEO_CHALLENGE_MODE_IDS.has(String(mode)))
}

export function isValidCompletedGeoMatch(m: any): boolean {
  if (!m) return false
  const totalScore = Number(m.total_score ?? m.totalScore ?? 0)
  const countriesHit = Number(m.countries_hit ?? m.countriesHit ?? 0)
  const perfectGuesses = Number(m.perfect_guesses ?? m.perfectGuesses ?? 0)
  const roundsData = m.rounds_data ?? m.roundsData
  if (roundsData && typeof roundsData === 'object') {
    const subs = Array.isArray(roundsData) ? roundsData : Object.values(roundsData)
    if (subs.length > 0) {
      const answered = subs.filter((s: any) => s && !s.timedOut && s.lat !== null && s.lng !== null)
      return answered.length >= 1 && (totalScore >= 500 || countriesHit >= 1 || perfectGuesses >= 1)
    }
  }
  return totalScore >= 2500 || countriesHit >= 1 || perfectGuesses >= 1
}

export function isQualifiedGeoWin(m: any, maxPossibleScoreOverride?: number): boolean {
  if (!isValidCompletedGeoMatch(m)) return false
  const mode = String(m.mode || 'explorador_mundial')
  const totalScore = Number(m.total_score ?? m.totalScore ?? 0)
  const isWinner = Boolean(m.is_winner ?? m.isWinner)
  if (GEO_MULTIPLAYER_MODE_IDS.has(mode)) {
    return isWinner && totalScore >= 1500
  }
  if (mode === 'desafio_diario') {
    const maxScore = Math.max(5000, Number(maxPossibleScoreOverride || 25000))
    return totalScore >= Math.round(maxScore * 0.6)
  }
  const roundsData = m.rounds_data ?? m.roundsData
  const roundsCount =
    roundsData && typeof roundsData === 'object'
      ? Math.max(1, Array.isArray(roundsData) ? roundsData.length : Object.keys(roundsData).length)
      : 5
  const maxScore = Math.max(5000, Number(maxPossibleScoreOverride || roundsCount * 5000))
  return totalScore >= Math.round(maxScore * 0.8)
}

export function isValidCompletedSnakeMatch(sm: any): boolean {
  if (!sm) return false
  if (sm.early_exit) return Number(sm.duration_seconds || 0) >= 60
  const dur = sm.duration_seconds
  if (dur === undefined || dur === null) return true
  const numDur = Number(dur)
  if (Boolean(sm.is_winner)) return numDur >= 20
  if (sm.mode === 'sobrevivencia') return numDur >= 20
  return numDur >= 45
}

export function computeExpectedMissionCount(
  mType: string,
  mCriteria: string,
  c: MissionEvaluationCounters,
  targetCount = 1
): number | null {
  const halfCap = Math.max(1, Math.floor(Math.max(1, targetCount) / 2))

  if (mType === 'daily') {
    switch (mCriteria) {
      case 'duel_solo_completed':
        return c.soloToday
      case 'duel_challenge_completed':
        return c.challengeToday
      case 'duel_realtime_completed':
        return c.realtimeToday
      case 'duel_pvp_completed':
        return c.challengeToday + c.realtimeToday
      case 'duel_completed':
        return c.soloToday + c.challengeToday + c.realtimeToday
      case 'question_correct':
        return c.quizCorrectToday
      case 'quiz_win':
        return c.quizWinsToday
      case 'quiz_perfect_match':
        return c.quizPerfectToday
      case 'quiz_distinct_themes_today':
        return c.quizDistinctThemesToday
      case 'quiz_best_streak_today':
        return c.quizBestStreakToday ?? 0
      case 'quiz_hard_match_today':
        return c.quizHardMatchToday ?? 0
      case 'snake_match_completed':
        return c.snakeMatchesToday
      case 'snake_win':
        return c.snakeWinsToday
      case 'snake_podium':
        return c.snakePodiumsToday ?? 0
      case 'snake_elimination':
        return c.snakeKillsToday
      case 'snake_max_mass':
        return c.snakeBestMassToday
      case 'snake_powers_used':
        return c.snakePowersToday
      case 'snake_gems_eaten':
        return c.snakeGemsToday
      case 'snake_mega_cores':
        return c.snakeMegaCoresToday ?? 0
      case 'snake_mystery_boxes':
        return c.snakeBoxesToday ?? 0
      case 'snake_butterflies':
        return c.snakeButterfliesToday ?? 0
      case 'quiz_and_snake_today': {
        const quizToday = c.soloToday + c.challengeToday + c.realtimeToday
        return Math.min(halfCap, quizToday) + Math.min(halfCap, c.snakeMatchesToday)
      }
      case 'quiz_and_snake_precision_today':
        return Math.min(halfCap, c.quizCorrectToday) + Math.min(halfCap, c.snakeKillsToday)
      case 'quiz_win_and_snake_podium_today':
        return Math.min(halfCap, c.quizWinsToday) + Math.min(halfCap, c.snakePodiumsToday ?? 0)
      case 'geoguess_match_completed':
        return c.geoguessMatchesToday ?? 0
      case 'geoguess_win':
        return c.geoguessWinsToday ?? 0
      case 'geoguess_country_hit':
        return c.geoguessCountriesHitToday ?? 0
      case 'geoguess_city_hit':
        return c.geoguessCitiesHitToday ?? 0
      case 'geoguess_perfect_guess':
        return c.geoguessPerfectToday ?? 0
      case 'geoguess_brazil_match':
        return c.geoguessBrazilToday ?? 0
      case 'geoguess_daily_match':
        return c.geoguessDailyToday ?? 0
      case 'geoguess_challenge_match':
        return c.geoguessChallengeToday ?? 0
      case 'geoguess_hardcore_match':
        return c.geoguessHardcoreToday ?? 0
      case 'triad_matches_today': {
        const thirdCap = Math.max(1, Math.floor(Math.max(1, targetCount) / 3))
        const quizToday = c.soloToday + c.challengeToday + c.realtimeToday
        return (
          Math.min(thirdCap, quizToday) +
          Math.min(thirdCap, c.snakeMatchesToday) +
          Math.min(thirdCap, c.geoguessMatchesToday ?? 0)
        )
      }
      default:
        return null
    }
  }
  if (mType === 'weekly') {
    switch (mCriteria) {
      case 'duel_solo_completed':
        return c.soloWeek
      case 'duel_challenge_completed':
        return c.challengeWeek
      case 'duel_realtime_completed':
        return c.realtimeWeek
      case 'duel_pvp_completed':
        return c.challengeWeek + c.realtimeWeek
      case 'duel_completed':
        return c.soloWeek + c.challengeWeek + c.realtimeWeek
      case 'question_correct':
        return c.quizCorrectWeek
      case 'quiz_win':
        return c.quizWinsWeek
      case 'quiz_hard_win':
        return c.quizHardWinsWeek ?? 0
      case 'quiz_perfect_match':
        return c.quizPerfectWeek
      case 'quiz_distinct_themes_week':
        return c.quizDistinctThemesWeek
      case 'snake_match_completed':
        return c.snakeMatchesWeek
      case 'snake_win':
        return c.snakeWinsWeek
      case 'snake_podium':
        return c.snakePodiumsWeek ?? 0
      case 'snake_undefeated_win':
        return c.snakeUndefeatedWinsWeek ?? 0
      case 'snake_elimination':
        return c.snakeKillsWeek
      case 'snake_gems_eaten':
        return c.snakeGemsWeek
      case 'snake_powers_used':
        return c.snakePowersWeek
      case 'snake_mega_cores':
        return c.snakeMegaCoresWeek
      case 'quiz_and_snake_week': {
        const quizWeek = c.soloWeek + c.challengeWeek + c.realtimeWeek
        return Math.min(halfCap, quizWeek) + Math.min(halfCap, c.snakeMatchesWeek)
      }
      case 'quiz_and_snake_precision_week':
        return Math.min(halfCap, c.quizCorrectWeek) + Math.min(halfCap, c.snakeKillsWeek)
      case 'active_days_week':
        return c.activeDaysWeek
      case 'geoguess_match_completed':
        return c.geoguessMatchesWeek ?? 0
      case 'geoguess_win':
        return c.geoguessWinsWeek ?? 0
      case 'geoguess_country_hit':
        return c.geoguessCountriesHitWeek ?? 0
      case 'geoguess_city_hit':
        return c.geoguessCitiesHitWeek ?? 0
      case 'geoguess_perfect_guess':
        return c.geoguessPerfectWeek ?? 0
      case 'geoguess_brazil_match':
        return c.geoguessBrazilWeek ?? 0
      case 'geoguess_challenge_match':
        return c.geoguessChallengeWeek ?? 0
      case 'geoguess_hardcore_match':
        return c.geoguessHardcoreWeek ?? 0
      case 'triad_matches_week': {
        const thirdCap = Math.max(1, Math.floor(Math.max(1, targetCount) / 3))
        const quizWeek = c.soloWeek + c.challengeWeek + c.realtimeWeek
        return (
          Math.min(thirdCap, quizWeek) +
          Math.min(thirdCap, c.snakeMatchesWeek) +
          Math.min(thirdCap, c.geoguessMatchesWeek ?? 0)
        )
      }
      default:
        return null
    }
  }
  if (mType === 'epic') {
    switch (mCriteria) {
      case 'avatar_customized':
        return c.avatarCustomized ? 1 : 0
      case 'question_correct':
        return c.quizCorrectTotal
      case 'duel_completed':
        return c.quizMatchesTotal
      case 'duel_solo_completed':
        return c.quizSoloTotal
      case 'duel_challenge_completed':
        return c.quizChallengeTotal
      case 'duel_realtime_completed':
        return c.quizRealtimeTotal
      case 'duel_pvp_completed':
        return c.quizChallengeTotal + c.quizRealtimeTotal
      case 'quiz_win':
        return c.quizWinsTotal
      case 'quiz_hard_win':
        return c.quizHardWinsTotal ?? 0
      case 'quiz_perfect_match':
        return c.quizPerfectTotal
      case 'snake_max_mass':
        return c.snakeMaxMassBest
      case 'snake_elimination':
        return c.snakeKillsTotal
      case 'snake_survivor_win':
        return c.snakeSurvivorWins
      case 'snake_regicide':
      case 'snake_regicides':
        return c.snakeRegicidesTotal
      case 'snake_chambers_opened':
        return c.snakeChambersTotal ?? 0
      case 'snake_undefeated_win':
        return c.snakeUndefeatedWinsTotal ?? 0
      case 'snake_match_completed':
        return c.snakeMatchesTotal
      case 'snake_win':
        return c.snakeWinsTotal
      case 'quiz_and_snake_epic':
        return Math.min(halfCap, c.quizMatchesTotal) + Math.min(halfCap, c.snakeMatchesTotal)
      case 'quiz_and_snake_wins_epic':
        return Math.min(halfCap, c.quizWinsTotal) + Math.min(halfCap, c.snakeWinsTotal)
      case 'geoguess_match_completed':
        return c.geoguessMatchesTotal ?? 0
      case 'geoguess_countries_discovered':
        return c.geoguessCountriesTotal ?? 0
      case 'geoguess_perfect_guess':
        return c.geoguessPerfectTotal ?? 0
      case 'geoguess_medals_gold_plus':
        return c.geoguessGoldPlusMedalsTotal ?? 0
      case 'geoguess_continents_completed':
        return c.geoguessContinentsTotal ?? 0
      case 'geoguess_monuments_discovered':
        return c.geoguessMonumentsTotal ?? 0
      case 'triad_matches_epic': {
        const thirdCap = Math.max(1, Math.floor(Math.max(1, targetCount) / 3))
        return (
          Math.min(thirdCap, c.quizMatchesTotal) +
          Math.min(thirdCap, c.snakeMatchesTotal) +
          Math.min(thirdCap, c.geoguessMatchesTotal ?? 0)
        )
      }
      case 'triad_wins_epic': {
        const thirdCap = Math.max(1, Math.floor(Math.max(1, targetCount) / 3))
        return (
          Math.min(thirdCap, c.quizWinsTotal) +
          Math.min(thirdCap, c.snakeWinsTotal) +
          Math.min(thirdCap, c.geoguessWinsTotal ?? 0)
        )
      }
      default:
        return null
    }
  }
  return null
}

/**
 * Sincroniza idempotentemente todas as missões e conquistas no Supabase sem duplicar.
 * Desativa missões antigas aposentadas e faz fallback automático caso `game_id` ainda não exista.
 */
export async function ensurePlayCatalogSeeded(sb: any): Promise<void> {
  if (gCatalogCache.__impactoPlayCatalogSeededSig === PLAY_CATALOG_SEED_SIGNATURE) return
  if (gCatalogCache.__impactoPlayCatalogSeedInflight) return gCatalogCache.__impactoPlayCatalogSeedInflight

  const p = (async () => {
    try {
      const missionsPayload = PLAY_MISSIONS_CATALOG.map(
        ({ slot_group: _sg, difficulty_tier: _dt, ...m }) => ({
          ...m,
          game_id: inferPlayCatalogGameId(m),
          is_active: true,
        })
      )
      const achievementsPayload = PLAY_ACHIEVEMENTS_CATALOG.map(a => ({
        ...a,
        game_id: inferPlayCatalogGameId(a),
      }))
      const activeMissionIdSet = new Set(PLAY_MISSIONS_CATALOG.map(m => m.id))

      const [mRes, aRes, existingActiveRes] = await Promise.all([
        sb.from('play_missions').upsert(missionsPayload, { onConflict: 'id' }),
        sb.from('play_achievements').upsert(achievementsPayload, { onConflict: 'id' }),
        sb.from('play_missions').select('id').eq('is_active', true),
      ])

      if (mRes?.error) {
        const legacyMissions = missionsPayload.map(({ game_id: _g, ...rest }) => rest)
        await sb.from('play_missions').upsert(legacyMissions, { onConflict: 'id' })
      }
      if (aRes?.error) {
        const legacyAch = achievementsPayload.map(({ game_id: _g, ...rest }) => ({
          ...rest,
          category:
            rest.category === 'snake' ||
            rest.category === 'geoguess' ||
            rest.category === 'cross_game'
              ? 'geral'
              : rest.category,
        }))
        await sb.from('play_achievements').upsert(legacyAch, { onConflict: 'id' })
      }

      const staleIds = (existingActiveRes?.data || [])
        .map((r: any) => String(r.id))
        .filter((id: string) => !activeMissionIdSet.has(id))
      if (staleIds.length > 0) {
        await sb.from('play_missions').update({ is_active: false }).in('id', staleIds)
      }

      invalidateStaticPlayCatalogsCache()
      gCatalogCache.__impactoPlayCatalogSeededSig = PLAY_CATALOG_SEED_SIGNATURE
    } catch (err) {
      console.warn('[impacto-play] Falha ao sincronizar catálogo de conquistas/missões:', err)
    } finally {
      gCatalogCache.__impactoPlayCatalogSeedInflight = null
    }
  })()

  gCatalogCache.__impactoPlayCatalogSeedInflight = p
  return p
}

const CATALOG_READ_CACHE_TTL_MS = 60_000

const gCatalogCache = globalThis as unknown as {
  __impactoPlayCatalogSeededSig?: string | null
  __impactoPlayCatalogSeedInflight?: Promise<void> | null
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
    const achSeedMap = new Map(PLAY_ACHIEVEMENTS_CATALOG.map(a => [a.id, a]))
    const misSeedMap = new Map(PLAY_MISSIONS_CATALOG.map(m => [m.id, m]))
    const enrichedAchievements = (achievements && achievements.length > 0 ? achievements : PLAY_ACHIEVEMENTS_CATALOG)
      .filter((a: any) => achSeedMap.has(a.id))
      .map((a: any) => {
        const seed = achSeedMap.get(a.id)!
        return {
          ...a,
          ...seed,
          game_id: seed.game_id || inferPlayCatalogGameId(seed),
        }
      })
    const seenAchIds = new Set(enrichedAchievements.map((a: any) => a.id))
    for (const seed of PLAY_ACHIEVEMENTS_CATALOG) {
      if (!seenAchIds.has(seed.id)) {
        enrichedAchievements.push({ ...seed, game_id: seed.game_id || inferPlayCatalogGameId(seed) })
      }
    }
    const enrichedMissions = (missions && missions.length > 0 ? missions : PLAY_MISSIONS_CATALOG).map((m: any) => {
      const seed = misSeedMap.get(m.id)
      if (!seed) {
        return {
          ...m,
          is_active: false,
          game_id: inferPlayCatalogGameId(m),
        }
      }
      return {
        ...m,
        ...seed,
        is_active: true,
        game_id: inferPlayCatalogGameId(seed),
      }
    })
    const seenMissionIds = new Set(enrichedMissions.map((m: any) => m.id))
    for (const seed of PLAY_MISSIONS_CATALOG) {
      if (!seenMissionIds.has(seed.id)) {
        enrichedMissions.push({ ...seed, is_active: true, game_id: inferPlayCatalogGameId(seed) })
      }
    }
    const result = {
      achievements: enrichedAchievements,
      avatarCatalog: avatarCatalog || [],
      missions: enrichedMissions,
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

function getBrasiliaHourAndDay(isoDate: string): { hour: number; dayOfWeek: number; dateKey: string } | null {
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
    return { hour, dayOfWeek: isWeekend ? 0 : 1, dateKey: getPeriodKey('daily', d) }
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
    maxUnlock?: number
    missionDifficultyAdjustPct?: number
    geoguessCareerConfig?: Partial<GeoCareerProgressionConfig> | null
  }
) {
  await ensurePlayCatalogSeeded(sb)

  let achMult = options?.achievementMultipliers
  let missionDifficultyAdjustPct = options?.missionDifficultyAdjustPct
  let geoguessCareerConfig = options?.geoguessCareerConfig
  const needsCfg =
    !achMult || missionDifficultyAdjustPct === undefined || geoguessCareerConfig === undefined
  const [playCfgMod, staticCatalogs] = await Promise.all([
    needsCfg ? import('./playConfigServer') : Promise.resolve(null),
    getStaticPlayCatalogs(sb),
  ])

  if (needsCfg && playCfgMod) {
    try {
      const cfg = await playCfgMod.getImpactoPlayConfig()
      if (!achMult) achMult = getEffectiveRewardMultipliers(cfg, 'achievements')
      if (missionDifficultyAdjustPct === undefined) {
        missionDifficultyAdjustPct = cfg.rules.missionDifficultyAdjustPct ?? 0
      }
      if (geoguessCareerConfig === undefined) {
        geoguessCareerConfig = cfg.rules.geoguessCareer
      }
    } catch {
      if (!achMult) achMult = { xpMultiplier: 1, coinsMultiplier: 1 }
    }
  }
  if (!achMult) achMult = { xpMultiplier: 1, coinsMultiplier: 1 }
  const effectiveMissionDiffPct = Number(missionDifficultyAdjustPct ?? 0)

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
    snakeStatsRes,
    snakeMatchesRes,
    snakeFallbackStatsRes,
    geoStatsRes,
    geoFallbackStatsRes,
    geoMatchesRes,
    geoPassportRes,
    geoPassportFallbackRes,
  ] = await Promise.all([
    options?.prefetchedProfile
      ? Promise.resolve({ data: options.prefetchedProfile })
      : sb.from('play_profiles').select('*').eq('player_id', playerId).maybeSingle(),
    sb.from('play_student_achievements').select('*').eq('player_id', playerId),
    sb
      .from('play_student_question_history')
      .select('question_id, theme, was_correct, seen_at')
      .eq('player_id', playerId)
      .order('seen_at', { ascending: false })
      .limit(2000),
    sb
      .from('play_duels')
      .select(
        'id, mode, status, theme, difficulty, challenger_id, challenged_id, winner_id, question_count, challenger_score, challenged_score, challenger_detailed_score, challenged_detailed_score, challenger_answer_data, challenged_answer_data, completed_at, created_at'
      )
      .or(`challenger_id.eq."${playerId}",challenged_id.eq."${playerId}"`)
      .eq('status', 'completed')
      .order('created_at', { ascending: false })
      .limit(500),
    sb
      .from('play_live_players')
      .select('room_id, score, detailed_score, has_forfeit, answer_data')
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
      .gte('xp', 100)
      .order('xp', { ascending: false })
      .limit(100),
    sb
      .from('play_player_game_stats')
      .select('*')
      .eq('player_id', playerId)
      .eq('game_id', 'snake')
      .maybeSingle()
      .then((r: any) => r, () => ({ data: null, error: true })),
    sb
      .from('play_snake_match_players')
      .select(
        'mode, final_rank, is_winner, final_score, max_mass, eliminations, regicides, deaths, bonus_gems_eaten, mega_cores_eaten, powers_used_count, powers_used, duration_seconds, joined_at'
      )
      .eq('player_id', playerId)
      .order('joined_at', { ascending: false })
      .limit(200)
      .then((r: any) => r, () => ({ data: null, error: true })),
    sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', `snake_player_stats_${playerId}`)
      .maybeSingle()
      .then((r: any) => r, () => ({ data: null })),
    sb
      .from('play_player_game_stats')
      .select('*')
      .eq('player_id', playerId)
      .eq('game_id', 'geoguess')
      .maybeSingle()
      .then((r: any) => r, () => ({ data: null, error: true })),
    sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', `geoguess_player_stats_${playerId}`)
      .maybeSingle()
      .then((r: any) => r, () => ({ data: null })),
    sb
      .from('play_geoguess_match_players')
      .select(
        'mode, is_winner, total_score, countries_hit, perfect_guesses, rounds_data, finished_at'
      )
      .eq('player_id', playerId)
      .order('finished_at', { ascending: false })
      .limit(200)
      .then((r: any) => r, () => ({ data: null, error: true })),
    sb
      .from('play_geoguess_passport')
      .select('*')
      .eq('player_id', playerId)
      .maybeSingle()
      .then((r: any) => r, () => ({ data: null, error: true })),
    sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', `geoguess_passport_${playerId}`)
      .maybeSingle()
      .then((r: any) => r, () => ({ data: null })),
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

  const [bankThemeRes, liveRoomsRes, liveRoomStandingsRes, duelQuestionsRes] = await Promise.all([
    bankIdsToResolveTheme.length > 0
      ? sb.from('play_question_bank').select('id, theme').in('id', bankIdsToResolveTheme.slice(0, 500))
      : Promise.resolve({ data: [] as any[] }),
    liveRoomIds.length > 0
      ? sb
          .from('play_live_rooms')
          .select('id, status, mode, theme, difficulty, total_questions, created_at')
          .in('id', liveRoomIds)
          .eq('status', 'finished')
      : Promise.resolve({ data: [] as any[] }),
    liveRoomIds.length > 0
      ? sb
          .from('play_live_players')
          .select('room_id, player_id, detailed_score, score, has_forfeit')
          .in('room_id', liveRoomIds)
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

  const liveRoomPlayersMap = new Map<string, any[]>()
  for (const lp of liveRoomStandingsRes?.data || []) {
    if (!lp?.room_id) continue
    const rid = String(lp.room_id)
    const arr = liveRoomPlayersMap.get(rid) || []
    arr.push(lp)
    liveRoomPlayersMap.set(rid, arr)
  }

  const todayKey = getPeriodKey('daily')
  const weekKey = getPeriodKey('weekly')

  let histTotalCorrect = 0
  let histCorrectToday = 0
  let histCorrectWeek = 0
  const correctByTheme: Record<string, number> = {}
  const histByThemeToday: Record<string, number> = {}
  const histByThemeWeek: Record<string, number> = {}
  const matchByThemeToday: Record<string, number> = {}
  const matchByThemeWeek: Record<string, number> = {}
  const activeWeekDateKeys = new Set<string>()
  const earlyBirdDates = new Set<string>()
  const nightOwlDates = new Set<string>()
  const weekendStudyDates = new Set<string>()

  const trackTimestampBadges = (isoDate: unknown) => {
    if (!isoDate) return
    const td = getBrasiliaHourAndDay(String(isoDate))
    if (!td) return
    if (td.hour < 8) earlyBirdDates.add(td.dateKey)
    if (td.hour >= 22) nightOwlDates.add(td.dateKey)
    if (td.dayOfWeek === 0) weekendStudyDates.add(td.dateKey)
  }

  for (const h of histList) {
    if (h.was_correct) {
      histTotalCorrect++
      const rawTheme = String(h.theme || '').toLowerCase()
      const resolvedTheme =
        (rawTheme === 'aleatorio' || rawTheme === 'simulados' || !rawTheme) && h.question_id
          ? bankThemeById.get(String(h.question_id)) || rawTheme
          : rawTheme
      if (resolvedTheme) correctByTheme[resolvedTheme] = (correctByTheme[resolvedTheme] || 0) + 1
      if (h.seen_at) {
        if (getPeriodKey('daily', h.seen_at) === todayKey) {
          histCorrectToday++
          if (resolvedTheme) {
            histByThemeToday[resolvedTheme] = (histByThemeToday[resolvedTheme] || 0) + 1
          }
        }
        if (getPeriodKey('weekly', h.seen_at) === weekKey) {
          histCorrectWeek++
          if (resolvedTheme) {
            histByThemeWeek[resolvedTheme] = (histByThemeWeek[resolvedTheme] || 0) + 1
          }
        }
      }
    }
    trackTimestampBadges(h.seen_at)
  }

  const earlyBirdCount = earlyBirdDates.size
  const nightOwlCount = nightOwlDates.size
  const weekendStudyCount = weekendStudyDates.size

  const distinctThemesCorrect = Object.keys(correctByTheme).filter(
    k => k !== 'aleatorio' && k !== 'simulados' && correctByTheme[k] >= 5
  ).length

  const computeMaxAnswerStreak = (ansArr: any[]): number => {
    let best = 0
    let cur = 0
    for (const a of ansArr) {
      if (a?.isCorrect) {
        cur++
        if (cur > best) best = cur
      } else {
        cur = 0
      }
    }
    return best
  }

  let duelSoloCompleted = 0
  let duelChallengeCompleted = 0
  let soloToday = 0
  let soloWeek = 0
  let challengeToday = 0
  let challengeWeek = 0
  let matchCorrectTotal = 0
  let matchCorrectToday = 0
  let matchCorrectWeek = 0
  let challengeWinsTotal = 0
  let quizWinsToday = 0
  let quizWinsWeek = 0
  let quizPerfectTotal = 0
  let quizPerfectToday = 0
  let quizPerfectWeek = 0
  let quizBestStreakToday = 0
  let quizBestMatchStreakTotal = 0
  let quizHardWinsTotal = 0
  let quizHardWinsWeek = 0
  let quizHardMatchToday = 0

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
    const sideAnswers = isSideChallenger
      ? Array.isArray(d.challenger_answer_data)
        ? d.challenger_answer_data
        : []
      : Array.isArray(d.challenged_answer_data)
        ? d.challenged_answer_data
        : []
    const qCount = Math.max(0, Number(d.question_count || 0))
    const isPerfect = qCount >= 5 && sideCorrect >= qCount
    const isHardMatchPassing =
      String(d.difficulty || '').toLowerCase() === 'hard' &&
      qCount >= 5 &&
      sideCorrect >= Math.ceil(qCount * 0.5)
    const matchStreakAll =
      sideAnswers.length > 0 ? computeMaxAnswerStreak(sideAnswers) : isPerfect ? qCount : 0
    quizBestMatchStreakTotal = Math.max(quizBestMatchStreakTotal, matchStreakAll)

    let wonChallenge = false
    if (isChallenge) {
      if (d.winner_id) {
        wonChallenge = String(d.winner_id) === String(playerId)
      } else {
        const myDet = Number(isSideChallenger ? d.challenger_detailed_score ?? d.challenger_score ?? 0 : d.challenged_detailed_score ?? d.challenged_score ?? 0)
        const oppDet = Number(isSideChallenger ? d.challenged_detailed_score ?? d.challenged_score ?? 0 : d.challenger_detailed_score ?? d.challenger_score ?? 0)
        wonChallenge = myDet > oppDet
      }
      if (wonChallenge) {
        challengeWinsTotal++
        if (String(d.difficulty || '').toLowerCase() === 'hard') quizHardWinsTotal++
      }
    }
    if (isPerfect) quizPerfectTotal++
    matchCorrectTotal += sideCorrect

    const dTheme = String(d.theme || '').toLowerCase()
    if (ts) {
      const dDay = getPeriodKey('daily', ts)
      const dWeek = getPeriodKey('weekly', ts)
      if (dWeek === weekKey) {
        activeWeekDateKeys.add(dDay)
        if (isSolo) soloWeek++
        if (isChallenge) challengeWeek++
        if (wonChallenge) {
          quizWinsWeek++
          if (String(d.difficulty || '').toLowerCase() === 'hard') quizHardWinsWeek++
        }
        if (isPerfect) quizPerfectWeek++
        matchCorrectWeek += sideCorrect
        if (dTheme && dTheme !== 'aleatorio' && dTheme !== 'simulados' && sideCorrect > 0) {
          matchByThemeWeek[dTheme] = (matchByThemeWeek[dTheme] || 0) + sideCorrect
        }
      }
      if (dDay === todayKey) {
        if (isSolo) soloToday++
        if (isChallenge) challengeToday++
        if (wonChallenge) quizWinsToday++
        if (isPerfect) quizPerfectToday++
        if (isHardMatchPassing) quizHardMatchToday++
        matchCorrectToday += sideCorrect
        const matchStreak =
          sideAnswers.length > 0 ? computeMaxAnswerStreak(sideAnswers) : isPerfect ? qCount : 0
        quizBestStreakToday = Math.max(quizBestStreakToday, matchStreak)
        if (dTheme && dTheme !== 'aleatorio' && dTheme !== 'simulados' && sideCorrect > 0) {
          matchByThemeToday[dTheme] = (matchByThemeToday[dTheme] || 0) + sideCorrect
        }
      }
    }
  }

  let duelRealtimeCompleted = 0
  let realtimeToday = 0
  let realtimeWeek = 0
  let liveRoomWinsTotal = 0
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

    const hasForfeit = Boolean(le.has_forfeit)
    const totalRoomQuestions = Math.max(0, Number(room.total_questions || 0))
    const isPerfectRoom = !hasForfeit && totalRoomQuestions >= 5 && roomCorrect >= totalRoomQuestions
    if (isPerfectRoom) quizPerfectTotal++
    const roomStreakAll =
      ansArr.length > 0 ? computeMaxAnswerStreak(ansArr) : isPerfectRoom ? totalRoomQuestions : 0
    quizBestMatchStreakTotal = Math.max(quizBestMatchStreakTotal, roomStreakAll)

    const roomParticipants = liveRoomPlayersMap.get(rId) || []
    let wonRoom = false
    if (!hasForfeit && roomParticipants.length > 1) {
      let topDetailed = -1
      for (const rp of roomParticipants) {
        if (rp.has_forfeit) continue
        topDetailed = Math.max(topDetailed, Number(rp.detailed_score || 0))
      }
      const topPlayers = roomParticipants.filter(
        (rp: any) => !rp.has_forfeit && Number(rp.detailed_score || 0) === topDetailed
      )
      if (topDetailed > 0 && topPlayers.length === 1 && String(topPlayers[0].player_id) === String(playerId)) {
        wonRoom = true
        liveRoomWinsTotal++
        if (String(room.difficulty || '').toLowerCase() === 'hard') quizHardWinsTotal++
      }
    }

    const rTheme = String(room.theme || '').toLowerCase()
    const isHardRoomPassing =
      !hasForfeit &&
      String(room.difficulty || '').toLowerCase() === 'hard' &&
      totalRoomQuestions >= 5 &&
      roomCorrect >= Math.ceil(totalRoomQuestions * 0.5)
    if (room.created_at) {
      const rDay = getPeriodKey('daily', room.created_at)
      const rWeek = getPeriodKey('weekly', room.created_at)
      if (rWeek === weekKey) {
        activeWeekDateKeys.add(rDay)
        realtimeWeek++
        if (wonRoom) {
          quizWinsWeek++
          if (String(room.difficulty || '').toLowerCase() === 'hard') quizHardWinsWeek++
        }
        if (isPerfectRoom) quizPerfectWeek++
        matchCorrectWeek += roomCorrect
        if (rTheme && rTheme !== 'aleatorio' && rTheme !== 'simulados' && roomCorrect > 0) {
          matchByThemeWeek[rTheme] = (matchByThemeWeek[rTheme] || 0) + roomCorrect
        }
      }
      if (rDay === todayKey) {
        realtimeToday++
        if (wonRoom) quizWinsToday++
        if (isPerfectRoom) quizPerfectToday++
        if (isHardRoomPassing) quizHardMatchToday++
        matchCorrectToday += roomCorrect
        const roomStreak =
          ansArr.length > 0 ? computeMaxAnswerStreak(ansArr) : isPerfectRoom ? totalRoomQuestions : 0
        quizBestStreakToday = Math.max(quizBestStreakToday, roomStreak)
        if (rTheme && rTheme !== 'aleatorio' && rTheme !== 'simulados' && roomCorrect > 0) {
          matchByThemeToday[rTheme] = (matchByThemeToday[rTheme] || 0) + roomCorrect
        }
      }
    }
  }

  const allThemesToday = new Set([...Object.keys(histByThemeToday), ...Object.keys(matchByThemeToday)])
  let quizDistinctThemesToday = 0
  for (const th of allThemesToday) {
    if (th === 'aleatorio' || th === 'simulados') continue
    const cnt = Math.max(histByThemeToday[th] || 0, matchByThemeToday[th] || 0)
    if (cnt >= 3) quizDistinctThemesToday++
  }

  const allThemesWeek = new Set([...Object.keys(histByThemeWeek), ...Object.keys(matchByThemeWeek)])
  let quizDistinctThemesWeek = 0
  for (const th of allThemesWeek) {
    if (th === 'aleatorio' || th === 'simulados') continue
    const cnt = Math.max(histByThemeWeek[th] || 0, matchByThemeWeek[th] || 0)
    if (cnt >= 5) quizDistinctThemesWeek++
  }

  const totalCorrect = Math.max(histTotalCorrect, matchCorrectTotal)
  const duelCompletedTotal = Math.max(
    profile?.duels_played || 0,
    duelSoloCompleted + duelChallengeCompleted + duelRealtimeCompleted
  )
  const quizWinsTotal = Math.max(Number(profile?.duel_wins || 0), challengeWinsTotal + liveRoomWinsTotal)

  // Métricas consolidadas do IMPACTO - Snake (com fallback seguro se a migration não tiver rodado)
  let fallbackSnakeStats: any = null
  try {
    if (snakeFallbackStatsRes?.data?.valor) {
      fallbackSnakeStats =
        typeof snakeFallbackStatsRes.data.valor === 'string'
          ? JSON.parse(snakeFallbackStatsRes.data.valor)
          : snakeFallbackStatsRes.data.valor
    }
  } catch {
    fallbackSnakeStats = null
  }
  const dbSnakeRow = snakeStatsRes?.data || null
  const activeSnakeRow = dbSnakeRow || fallbackSnakeStats?.stats || null
  const snakeMatchesList: any[] = Array.isArray(snakeMatchesRes?.data)
    ? snakeMatchesRes.data
    : Array.isArray(fallbackSnakeStats?.recentMatches)
      ? fallbackSnakeStats.recentMatches
      : []

  let snakeMatchesToday = 0
  let snakeMatchesWeek = 0
  let snakeWinsToday = 0
  let snakeWinsWeek = 0
  let snakePodiumsToday = 0
  let snakePodiumsWeek = 0
  let snakeKillsToday = 0
  let snakeKillsWeek = 0
  let snakeBestMassToday = 0
  let snakeBestMassWeek = 0
  let snakePowersToday = 0
  let snakePowersWeek = 0
  let snakeGemsToday = 0
  let snakeGemsWeek = 0
  let snakeMegaCoresToday = 0
  let snakeMegaCoresWeek = 0
  let snakeUndefeatedWinsWeek = 0
  let snakeSurvivorWinsFromMatches = 0
  let snakeDuel1v1WinsFromMatches = 0
  let snakeUndefeatedWinsFromMatches = 0
  let snakeRegicidesFromMatches = 0
  let validSnakeMatchesFromList = 0
  const snakePowersSeenFromMatches = new Set<string>()

  for (const sm of snakeMatchesList) {
    const isCompletedSnake = isValidCompletedSnakeMatch(sm)
    const isPodiumSnake =
      isCompletedSnake && !sm?.early_exit && (Boolean(sm?.is_winner) || (Number(sm?.final_rank || 99) > 0 && Number(sm?.final_rank || 99) <= 3))
    if (isCompletedSnake) validSnakeMatchesFromList++
    if (sm?.is_winner && sm?.mode === 'sobrevivencia') snakeSurvivorWinsFromMatches++
    if (sm?.is_winner && sm?.mode === 'duelo_1v1') snakeDuel1v1WinsFromMatches++
    if (isCompletedSnake && sm?.is_winner && Number(sm?.deaths || 0) === 0) {
      snakeUndefeatedWinsFromMatches++
    }
    if (Array.isArray(sm?.powers_used)) {
      for (const p of sm.powers_used) {
        if (p) snakePowersSeenFromMatches.add(String(p))
      }
    }
    snakeRegicidesFromMatches += Number(sm?.regicides || 0)

    const ts = sm?.joined_at || sm?.finished_at
    if (!ts) continue
    trackTimestampBadges(ts)
    const sDay = getPeriodKey('daily', ts)
    const sWeek = getPeriodKey('weekly', ts)
    const countsShortActivity = isCompletedSnake || (!sm?.early_exit && Number(sm?.duration_seconds || 0) >= 20)
    if (sDay === todayKey) {
      if (isCompletedSnake) snakeMatchesToday++
      if (sm.is_winner) snakeWinsToday++
      if (isPodiumSnake) snakePodiumsToday++
      if (countsShortActivity) {
        snakeKillsToday += Number(sm.eliminations || 0)
        snakeBestMassToday = Math.max(snakeBestMassToday, Number(sm.max_mass || 0))
        snakePowersToday += Number(sm.powers_used_count || 0)
        snakeGemsToday += Number(sm.bonus_gems_eaten || 0)
        snakeMegaCoresToday += Number(sm.mega_cores_eaten || 0)
      }
    }
    if (sWeek === weekKey) {
      if (isCompletedSnake) {
        snakeMatchesWeek++
        activeWeekDateKeys.add(sDay)
      }
      if (sm.is_winner) snakeWinsWeek++
      if (isCompletedSnake && sm?.is_winner && Number(sm?.deaths || 0) === 0) {
        snakeUndefeatedWinsWeek++
      }
      if (isPodiumSnake) snakePodiumsWeek++
      if (countsShortActivity) {
        snakeKillsWeek += Number(sm.eliminations || 0)
        snakeBestMassWeek = Math.max(snakeBestMassWeek, Number(sm.max_mass || 0))
        snakeGemsWeek += Number(sm.bonus_gems_eaten || 0)
        snakePowersWeek += Number(sm.powers_used_count || 0)
        snakeMegaCoresWeek += Number(sm.mega_cores_eaten || 0)
      }
    }
  }

  const snakeMatchesPlayed = Math.max(Number(activeSnakeRow?.matches_played || 0), validSnakeMatchesFromList)
  const snakeWins = Number(activeSnakeRow?.wins || 0)
  const snakeEliminationsTotal = Number(activeSnakeRow?.eliminations_total || 0)
  const snakeBestEliminationsMatch = Number(activeSnakeRow?.best_eliminations_match || 0)
  const snakeMaxMassBest = Number(activeSnakeRow?.best_mass || 0)
  const snakePowersUsedTotal = Number(activeSnakeRow?.powers_used_total || 0)
  const snakeGemsEaten = Number(activeSnakeRow?.gems_eaten || 0)
  const snakeMegaCoresEaten = Number(activeSnakeRow?.mega_cores_eaten || 0)
  const snakeExtra = activeSnakeRow?.extra_stats || {}
  const snakeSurvivorWins = Math.max(Number(snakeExtra.survivorWins || 0), snakeSurvivorWinsFromMatches)
  const snakeDuel1v1Wins = Math.max(Number(snakeExtra.duel1v1Wins || 0), snakeDuel1v1WinsFromMatches)
  const snakeUndefeatedWins = Math.max(Number(snakeExtra.undefeatedWins || 0), snakeUndefeatedWinsFromMatches)
  const snakeButterfliesCaught = Number(snakeExtra.butterfliesCaughtTotal || 0)
  const snakeChambersOpened = Number(snakeExtra.chambersOpenedTotal || 0)
  const snakeUfosIntercepted = Number(snakeExtra.ufosInterceptedTotal || 0)
  const snakeMysteryBoxesOpened = Number(snakeExtra.mysteryBoxesOpenedTotal || 0)
  const extraDistinctPowers = Array.isArray(snakeExtra.distinctPowersUsed)
    ? snakeExtra.distinctPowersUsed.map(String)
    : []
  const snakeDistinctPowersCount = new Set([...extraDistinctPowers, ...snakePowersSeenFromMatches]).size
  const snakePhoenixUsed = Number(snakeExtra.phoenixOrSecondChanceUsed || 0)
  const snakeRegicidesTotal = Math.max(Number(snakeExtra.regicidesTotal || 0), snakeRegicidesFromMatches)
  const rawComboCounts =
    snakeExtra.comboMasterCounts && typeof snakeExtra.comboMasterCounts === 'object'
      ? snakeExtra.comboMasterCounts
      : {}
  const snakeComboDoubleImpact = Number(rawComboCounts.double_impact || 0)
  const snakeComboKingSlayer = Number(rawComboCounts.king_slayer || 0)
  const snakeComboPerfectDodge = Number(rawComboCounts.perfect_dodge || 0)
  const snakeComboPortalMaster = Number(rawComboCounts.portal_master || 0)
  const snakeComboBigBrain = Number(rawComboCounts.big_brain || 0)
  const snakeComboTeamLegend = Number(rawComboCounts.team_legend || 0)
  const snakeComboTitanHunter = Number(rawComboCounts.titan_hunter || 0)
  const snakeComboDistinctCount = [
    snakeComboDoubleImpact,
    snakeComboKingSlayer,
    snakeComboPerfectDodge,
    snakeComboPortalMaster,
    snakeComboBigBrain,
    snakeComboTeamLegend,
    snakeComboTitanHunter,
  ].filter(v => v >= 1).length
  const playedQuizToday = soloToday + challengeToday + realtimeToday > 0 || histCorrectToday > 0
  const snakeAndQuizPlayedToday = playedQuizToday && snakeMatchesToday > 0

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
      ((duelCompletedTotal >= 1 || snakeMatchesPlayed >= 1 || ownedList.some((o: any) => o.acquisition_type !== 'starter')) &&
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

  const snakeDailyExtra =
    snakeExtra.dailyMissionStats &&
    typeof snakeExtra.dailyMissionStats === 'object' &&
    snakeExtra.dailyMissionStats.dateKey === todayKey
      ? snakeExtra.dailyMissionStats
      : null
  const snakeBoxesToday = Number(snakeDailyExtra?.mysteryBoxes || 0)
  const snakeButterfliesToday = Number(snakeDailyExtra?.butterflies || 0)

  const dbGeoRow = geoStatsRes?.data || null
  const fallbackGeoObj =
    geoFallbackStatsRes?.data?.valor && typeof geoFallbackStatsRes.data.valor === 'object'
      ? (geoFallbackStatsRes.data.valor as any)
      : null
  const fallbackGeoRow = fallbackGeoObj?.stats || null
  const activeGeoRow = dbGeoRow || fallbackGeoRow || null
  const geoExtra = (activeGeoRow?.extra_stats || {}) as Record<string, any>

  const dbGeoPassport = geoPassportRes?.data || null
  const fbGeoPassport =
    geoPassportFallbackRes?.data?.valor && typeof geoPassportFallbackRes.data.valor === 'object'
      ? (geoPassportFallbackRes.data.valor as any)
      : null
  const rawGeoPassportStats =
    (dbGeoPassport?.stats && typeof dbGeoPassport.stats === 'object'
      ? dbGeoPassport.stats
      : fbGeoPassport?.stats && typeof fbGeoPassport.stats === 'object'
        ? fbGeoPassport.stats
        : {}) as Record<string, any>
  const geoSoloMedals = reconcileSoloMedals(
    (rawGeoPassportStats.soloMedals || fbGeoPassport?.soloMedals || {}) as Record<string, any>
  )
  let geoguessSilverPlusMedals = 0
  let geoguessGoldPlusMedals = 0
  let geoguessPlatinumMedals = 0
  for (const rec of Object.values(geoSoloMedals)) {
    const t = rec?.medal
    if (t === 'platinum') {
      geoguessPlatinumMedals++
      geoguessGoldPlusMedals++
      geoguessSilverPlusMedals++
    } else if (t === 'gold') {
      geoguessGoldPlusMedals++
      geoguessSilverPlusMedals++
    } else if (t === 'silver') {
      geoguessSilverPlusMedals++
    }
  }
  geoguessSilverPlusMedals = Math.max(geoguessSilverPlusMedals, Number(geoExtra.silverPlusMedals || 0))
  geoguessGoldPlusMedals = Math.max(geoguessGoldPlusMedals, Number(geoExtra.goldPlusMedals || 0))
  geoguessPlatinumMedals = Math.max(geoguessPlatinumMedals, Number(geoExtra.platinumMedals || 0))

  const geoMatchesList: any[] = Array.isArray(geoMatchesRes?.data)
    ? geoMatchesRes.data
    : Array.isArray(fallbackGeoObj?.recentMatches)
      ? fallbackGeoObj.recentMatches
      : []

  let geoguessMatchesToday = 0
  let geoguessWinsToday = 0
  let geoguessCountriesHitToday = 0
  let geoguessCitiesHitToday = 0
  let geoguessPerfectToday = 0
  let geoguessBrazilToday = 0
  let geoguessDailyToday = 0
  let geoguessChallengeToday = 0
  let geoguessHardcoreToday = 0
  let geoguessMatchesWeek = 0
  let geoguessWinsWeek = 0
  let geoguessCountriesHitWeek = 0
  let geoguessCitiesHitWeek = 0
  let geoguessPerfectWeek = 0
  let geoguessBrazilWeek = 0
  let geoguessChallengeWeek = 0
  let geoguessHardcoreWeek = 0
  let geoHardcoreFromList = 0
  let geoChallengeFromList = 0
  let geoCitiesFromList = 0
  let geoValidFromList = 0
  let geoWinsFromList = 0

  for (const gm of geoMatchesList) {
    const validGeo = isValidCompletedGeoMatch(gm)
    if (!validGeo) continue
    geoValidFromList++
    const qWin = isQualifiedGeoWin(gm)
    if (qWin) geoWinsFromList++

    const gMode = String(gm.mode || 'explorador_mundial')
    const isBr = gMode === 'brasil_explorer'
    const isDaily = gMode === 'desafio_diario'
    const isHard = isGeoHardcoreMode(gMode)
    const isChal = isGeoChallengeMode(gMode)
    if (isHard) geoHardcoreFromList++
    if (isChal) geoChallengeFromList++

    const cHit = Math.max(0, Number(gm.countries_hit || 0))
    const pHit = Math.max(0, Number(gm.perfect_guesses || 0))
    const rData = gm.rounds_data && typeof gm.rounds_data === 'object' ? Object.values(gm.rounds_data) : []
    const ciHit = rData.filter((s: any) => Boolean(s?.hitCity) && !s?.timedOut).length
    geoCitiesFromList += ciHit

    const ts = gm.finished_at || gm.joined_at
    if (!ts) continue
    trackTimestampBadges(ts)
    const gDay = getPeriodKey('daily', ts)
    const gWeek = getPeriodKey('weekly', ts)
    if (gWeek === weekKey) {
      activeWeekDateKeys.add(gDay)
      geoguessMatchesWeek++
      if (qWin) geoguessWinsWeek++
      geoguessCountriesHitWeek += cHit
      geoguessCitiesHitWeek += ciHit
      geoguessPerfectWeek += pHit
      if (isBr) geoguessBrazilWeek++
      if (isChal) geoguessChallengeWeek++
      if (isHard) geoguessHardcoreWeek++
    }
    if (gDay === todayKey) {
      geoguessMatchesToday++
      if (qWin) geoguessWinsToday++
      geoguessCountriesHitToday += cHit
      geoguessCitiesHitToday += ciHit
      geoguessPerfectToday += pHit
      if (isBr) geoguessBrazilToday++
      if (isDaily && Number(gm.total_score || 0) >= 15000) geoguessDailyToday++
      if (isChal) geoguessChallengeToday++
      if (isHard) geoguessHardcoreToday++
    }
  }

  const geoguessMatchesPlayed = Math.max(Number(activeGeoRow?.matches_played || 0), geoValidFromList)
  const geoguessWins = Math.max(Number(activeGeoRow?.wins || 0), geoWinsFromList)
  const geoguessPerfectGuesses = Math.max(
    Number(geoExtra.perfectGuesses || 0),
    Number(rawGeoPassportStats.perfectGuesses || 0)
  )
  const geoguessCountriesDiscovered = Math.max(
    Number(geoExtra.countriesCount || 0),
    Array.isArray(dbGeoPassport?.discovered_countries)
      ? dbGeoPassport.discovered_countries.length
      : Array.isArray(fbGeoPassport?.discoveredCountries)
        ? fbGeoPassport.discoveredCountries.length
        : 0
  )
  const geoguessMonumentsDiscovered = Math.max(
    Number(geoExtra.monumentsCount || 0),
    Array.isArray(dbGeoPassport?.discovered_monuments)
      ? dbGeoPassport.discovered_monuments.length
      : Array.isArray(fbGeoPassport?.discoveredMonuments)
        ? fbGeoPassport.discoveredMonuments.length
        : 0
  )
  const geoCompletedContList = Array.isArray(dbGeoPassport?.completed_continents)
    ? dbGeoPassport.completed_continents
    : Array.isArray(fbGeoPassport?.completedContinents)
      ? fbGeoPassport.completedContinents
      : Array.isArray(geoExtra.completedContinents)
        ? geoExtra.completedContinents
        : []
  const geoguessContinentsCompleted = geoCompletedContList.filter((c: any) => c !== 'Antártida').length
  const geoguessCitiesHit = Math.max(
    Number(geoExtra.citiesHit || 0),
    Number(rawGeoPassportStats.citiesHit || 0),
    geoCitiesFromList
  )
  const geoguessDailyStreak = Math.max(
    Number(geoExtra.dailyStreak || 0),
    Number(rawGeoPassportStats.dailyStreak || 0)
  )
  const geoguessBestErrorKm =
    typeof rawGeoPassportStats.bestErrorKm === 'number'
      ? rawGeoPassportStats.bestErrorKm
      : typeof geoExtra.bestErrorKm === 'number'
        ? geoExtra.bestErrorKm
        : null
  const geoguessBestScore = Math.max(
    Number(activeGeoRow?.best_score || 0),
    Number(rawGeoPassportStats.bestScore || 0)
  )
  const geoguessHardcoreMatches = Math.max(
    Number(geoExtra.hardcoreMatches || 0),
    Number(rawGeoPassportStats.hardcoreMatchesPlayed || 0),
    geoHardcoreFromList
  )
  const geoguessChallengeMatches = Math.max(
    Number(geoExtra.challengeMatches || 0),
    Number(rawGeoPassportStats.challengeMatchesPlayed || 0),
    geoChallengeFromList
  )
  const passportForCareer = {
    geoXp: Number(dbGeoPassport?.geo_xp ?? fbGeoPassport?.geoXp ?? geoExtra.geoXp ?? 0),
    discoveredDestinations: Array.isArray(dbGeoPassport?.discovered_destinations)
      ? dbGeoPassport.discovered_destinations
      : Array.isArray(fbGeoPassport?.discoveredDestinations)
        ? fbGeoPassport.discoveredDestinations
        : [],
    discoveredCountries: Array.isArray(dbGeoPassport?.discovered_countries)
      ? dbGeoPassport.discovered_countries
      : Array.isArray(fbGeoPassport?.discoveredCountries)
        ? fbGeoPassport.discoveredCountries
        : [],
    discoveredMonuments: Array.isArray(dbGeoPassport?.discovered_monuments)
      ? dbGeoPassport.discovered_monuments
      : Array.isArray(fbGeoPassport?.discoveredMonuments)
        ? fbGeoPassport.discoveredMonuments
        : [],
    completedContinents: geoCompletedContList,
    soloMedals: geoSoloMedals as any,
    stats: {
      matchesPlayed: geoguessMatchesPlayed,
      wins: geoguessWins,
      perfectGuesses: geoguessPerfectGuesses,
      countriesHit: Number(rawGeoPassportStats.countriesHit || 0),
      citiesHit: geoguessCitiesHit,
      avgErrorKm: Number(rawGeoPassportStats.avgErrorKm || geoExtra.avgErrorKm || 0),
      bestErrorKm: geoguessBestErrorKm,
      bestScore: geoguessBestScore,
      continentComboBest: Number(rawGeoPassportStats.continentComboBest || 0),
      dailyStreak: geoguessDailyStreak,
      lastDailyKey: rawGeoPassportStats.lastDailyKey || null,
    },
  }
  const geoguessRankLevel = evaluateGeoCareerProgress(passportForCareer, geoguessCareerConfig).rank.level
  const triadPlayedToday = playedQuizToday && snakeMatchesToday > 0 && geoguessMatchesToday > 0

  const missionCounters: MissionEvaluationCounters = {
    soloToday,
    challengeToday,
    realtimeToday,
    quizCorrectToday: Math.max(histCorrectToday, matchCorrectToday),
    quizWinsToday,
    quizPerfectToday,
    quizDistinctThemesToday,
    quizBestStreakToday,
    quizHardMatchToday,
    snakeMatchesToday,
    snakeWinsToday,
    snakePodiumsToday,
    snakeKillsToday,
    snakeBestMassToday,
    snakePowersToday,
    snakeGemsToday,
    snakeMegaCoresToday,
    snakeBoxesToday,
    snakeButterfliesToday,
    soloWeek,
    challengeWeek,
    realtimeWeek,
    quizCorrectWeek: Math.max(histCorrectWeek, matchCorrectWeek),
    quizWinsWeek,
    quizPerfectWeek,
    quizDistinctThemesWeek,
    quizHardWinsWeek,
    snakeMatchesWeek,
    snakeWinsWeek,
    snakePodiumsWeek,
    snakeUndefeatedWinsWeek,
    snakeKillsWeek,
    snakeGemsWeek,
    snakePowersWeek,
    snakeMegaCoresWeek,
    activeDaysWeek: activeWeekDateKeys.size,
    avatarCustomized,
    quizCorrectTotal: totalCorrect,
    quizMatchesTotal: duelCompletedTotal,
    quizSoloTotal: duelSoloCompleted,
    quizChallengeTotal: duelChallengeCompleted,
    quizRealtimeTotal: duelRealtimeCompleted,
    quizWinsTotal,
    quizPerfectTotal,
    quizHardWinsTotal,
    snakeMatchesTotal: snakeMatchesPlayed,
    snakeWinsTotal: snakeWins,
    snakeMaxMassBest,
    snakeKillsTotal: snakeEliminationsTotal,
    snakeSurvivorWins,
    snakeRegicidesTotal,
    snakeChambersTotal: snakeChambersOpened,
    snakeUndefeatedWinsTotal: snakeUndefeatedWins,
    geoguessMatchesTotal: geoguessMatchesPlayed,
    geoguessCountriesTotal: geoguessCountriesDiscovered,
    geoguessMatchesToday,
    geoguessWinsToday,
    geoguessCountriesHitToday,
    geoguessCitiesHitToday,
    geoguessPerfectToday,
    geoguessBrazilToday,
    geoguessDailyToday,
    geoguessChallengeToday,
    geoguessHardcoreToday,
    geoguessMatchesWeek,
    geoguessWinsWeek,
    geoguessCountriesHitWeek,
    geoguessCitiesHitWeek,
    geoguessPerfectWeek,
    geoguessBrazilWeek,
    geoguessChallengeWeek,
    geoguessHardcoreWeek,
    geoguessWinsTotal: geoguessWins,
    geoguessPerfectTotal: geoguessPerfectGuesses,
    geoguessGoldPlusMedalsTotal: geoguessGoldPlusMedals,
    geoguessContinentsTotal: geoguessContinentsCompleted,
    geoguessMonumentsTotal: geoguessMonumentsDiscovered,
  }

  const rotatedActiveMissionIds = getActiveMissionIdSetForPeriod(missionsCatalog || [], {
    daily: todayKey,
    weekly: weekKey,
  })

  // Reconcile mission rows against real DB activity so failed/missed upserts never leave missions stuck,
  // restricting to active rotated missions (or missions already progressed/claimed by the student this period)
  const effectiveStudentMissions = [...(studentMissions || [])]
  if (profile && (missionsCatalog || []).length > 0) {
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
      const existingIdx = effectiveStudentMissions.findIndex(
        (sm: any) => sm.mission_id === m.id && sm.period_key === pKey
      )
      const existing = existingIdx >= 0 ? effectiveStudentMissions[existingIdx] : null
      if (!rotatedActiveMissionIds.has(m.id) && !existing) continue
      if (existing?.claimed_at) continue

      const target = getEffectiveMissionTarget(
        Math.max(1, Number(m.target_count || 1)),
        effectiveMissionDiffPct
      )
      const expected = computeExpectedMissionCount(m.type, m.criteria, missionCounters, target)
      if (expected === null) continue

      const storedCount = Number(existing?.current_count || 0)
      const nextCount = Math.max(storedCount, expected)
      const shouldBeCompleted = nextCount >= target
      const nextCompletedAt = shouldBeCompleted
        ? existing?.completed_at || reconcileNowIso
        : null
      const needsCompletionClear = !shouldBeCompleted && Boolean(existing?.completed_at)

      if (nextCount > storedCount || (shouldBeCompleted && !existing?.completed_at) || needsCompletionClear) {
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

  const missionById = new Map<string, any>()
  for (const m of missionsCatalog || []) missionById.set(m.id, m)

  const completedMissionsList = effectiveStudentMissions.filter((sm: any) => Boolean(sm.claimed_at))
  const epicMissionsCompleted = completedMissionsList.filter(
    (sm: any) => missionById.get(sm.mission_id)?.type === 'epic'
  ).length

  const rankedCompetitors = (topStudents || [])
    .filter((r: any) => Number(r.xp || 0) >= 100)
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
    snakeMatchesPlayed,
    snakeWins,
    snakeEliminationsTotal,
    snakeBestEliminationsMatch,
    snakeMaxMassBest,
    snakePowersUsedTotal,
    snakeGemsEaten,
    snakeMegaCoresEaten,
    snakeSurvivorWins,
    snakePhoenixUsed,
    snakeRegicidesTotal,
    snakeUndefeatedWins,
    snakeDuel1v1Wins,
    snakeButterfliesCaught,
    snakeChambersOpened,
    snakeUfosIntercepted,
    snakeMysteryBoxesOpened,
    snakeDistinctPowersCount,
    snakeComboDoubleImpact,
    snakeComboKingSlayer,
    snakeComboPerfectDodge,
    snakeComboPortalMaster,
    snakeComboBigBrain,
    snakeComboTeamLegend,
    snakeComboTitanHunter,
    snakeComboDistinctCount,
    snakeAndQuizPlayedToday,
    quizPerfectMatches: quizPerfectTotal,
    quizHardWins: quizHardWinsTotal,
    quizBestMatchStreak: quizBestMatchStreakTotal,
    geoguessMatchesPlayed,
    geoguessWins,
    geoguessPerfectGuesses,
    geoguessCountriesDiscovered,
    geoguessMonumentsDiscovered,
    geoguessContinentsCompleted,
    geoguessCitiesHit,
    geoguessSilverPlusMedals,
    geoguessGoldPlusMedals,
    geoguessPlatinumMedals,
    geoguessDailyStreak,
    geoguessBestErrorKm,
    geoguessBestScore,
    geoguessHardcoreMatches,
    geoguessChallengeMatches,
    geoguessRankLevel,
    triadPlayedToday,
  }

  const nonSupremeDefs = catalogDefs.filter(d => d.criteria !== 'all_achievements')
  const supremeDefs = catalogDefs.filter(d => d.criteria === 'all_achievements')

  const pendingToInsert: Array<{ player_id: string; achievement_id: string; unlocked_at: string }> = []
  const nowIso = new Date().toISOString()

  if (!options?.readOnly && profile) {
    const unlockedBeforePass = new Set<string>(unlockedMap.keys())
    const maxUnlock =
      typeof options?.maxUnlock === 'number' && Number.isFinite(options.maxUnlock)
        ? Math.max(1, Math.floor(options.maxUnlock))
        : 2

    const chosenNonSupreme = selectNextUnlockableAchievements(nonSupremeDefs, unlockedBeforePass, baseMetrics, {
      maxUnlock,
    })
    for (const def of chosenNonSupreme) {
      unlockedMap.set(def.id, nowIso)
      pendingToInsert.push({ player_id: playerId, achievement_id: def.id, unlocked_at: nowIso })
    }

    baseMetrics.unlockedNonSupremeCount = Array.from(unlockedMap.keys()).filter(
      id => !supremeDefs.some(s => s.id === id)
    ).length

    const remainingBudget = maxUnlock - chosenNonSupreme.length
    if (remainingBudget > 0) {
      const chosenSupreme = selectNextUnlockableAchievements(supremeDefs, unlockedBeforePass, baseMetrics, {
        maxUnlock: remainingBudget,
      })
      for (const def of chosenSupreme) {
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
    achievements: achievements.map((a: any) => ({
      ...a,
      game_id: inferPlayCatalogGameId(a),
    })),
    newlyUnlockedIds,
    updatedProfile,
    metrics: baseMetrics,
    studentMissions: effectiveStudentMissions,
  }
}

const LIGHTWEIGHT_PROGRESS_CRITERIA = new Set([
  'xp',
  'coins',
  'level',
  'missions_completed',
  'epic_mission',
  'ranking_position',
  'ranking_top3',
  'ranking_first',
])

/**
 * Avaliação rápida de conquistas para eventos que alteram apenas XP, moedas, nível
 * e conclusão/resgate de missões (sem novas partidas, questões ou compras de avatar).
 * Evita varrer histórico de questões, duelos e salas ao vivo durante resgates de recompensa.
 */
export async function evaluateLightweightProgressAchievements(
  sb: any,
  playerId: string,
  options?: {
    achievementMultipliers?: { xpMultiplier: number; coinsMultiplier: number }
    prefetchedProfile?: any
    maxUnlock?: number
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

  const catalogDefs = (
    staticCatalogs.achievements && staticCatalogs.achievements.length > 0
      ? staticCatalogs.achievements
      : PLAY_ACHIEVEMENTS_CATALOG
  ) as any[]
  const missionsCatalog = staticCatalogs.missions || []

  const [profileRes, { data: unlockedRows }, { data: studentMissions }] = await Promise.all([
    options?.prefetchedProfile
      ? Promise.resolve({ data: options.prefetchedProfile })
      : sb.from('play_profiles').select('*').eq('player_id', playerId).maybeSingle(),
    sb.from('play_student_achievements').select('achievement_id, unlocked_at').eq('player_id', playerId),
    sb
      .from('play_student_missions')
      .select('mission_id, period_key, current_count, completed_at, claimed_at')
      .eq('player_id', playerId),
  ])

  const profile = profileRes?.data
  if (!profile) {
    return {
      newlyUnlockedIds: [] as string[],
      newlyUnlockedAchievementDetails: [] as any[],
      updatedProfile: null,
    }
  }

  const unlockedMap = new Map<string, string>()
  for (const u of unlockedRows || []) {
    unlockedMap.set(u.achievement_id, u.unlocked_at || new Date().toISOString())
  }

  const candidateDefs = catalogDefs.filter(
    d => LIGHTWEIGHT_PROGRESS_CRITERIA.has(d.criteria) && !unlockedMap.has(d.id)
  )
  const supremeDefs = catalogDefs.filter(d => d.criteria === 'all_achievements' && !unlockedMap.has(d.id))

  if (candidateDefs.length === 0 && supremeDefs.length === 0) {
    return {
      newlyUnlockedIds: [] as string[],
      newlyUnlockedAchievementDetails: [] as any[],
      updatedProfile: null,
    }
  }

  const needsRanking =
    Number(profile.xp || 0) >= 300 &&
    candidateDefs.some(
      d =>
        d.criteria === 'ranking_position' ||
        d.criteria === 'ranking_top3' ||
        d.criteria === 'ranking_first'
    )
  const needsSnakeMatchesCount =
    Number(profile.duels_played || 0) === 0 &&
    (needsRanking || candidateDefs.some(d => d.criteria === 'coins'))

  const [topStudentsRes, snakeStatsRes] = await Promise.all([
    needsRanking
      ? sb
          .from('play_profiles')
          .select('player_id, xp, duel_wins, streak, level, display_name')
          .eq('role', 'student')
          .gte('xp', 100)
          .order('xp', { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [] as any[] }),
    needsSnakeMatchesCount
      ? sb
          .from('play_player_game_stats')
          .select('matches_played')
          .eq('player_id', playerId)
          .eq('game_id', 'snake')
          .maybeSingle()
          .then((r: any) => r, () => ({ data: null }))
      : Promise.resolve({ data: null }),
  ])

  const missionById = new Map<string, any>()
  for (const m of missionsCatalog) missionById.set(m.id, m)

  const completedMissionsList = (studentMissions || []).filter((sm: any) => Boolean(sm.claimed_at))
  const epicMissionsCompleted = completedMissionsList.filter(
    (sm: any) => missionById.get(sm.mission_id)?.type === 'epic'
  ).length

  let activeRankedPlayers = 0
  let rankingPosition: number | null = null
  if (needsRanking) {
    const rankedCompetitors = (topStudentsRes?.data || [])
      .filter((r: any) => Number(r.xp || 0) >= 100)
      .sort(
        (a: any, b: any) =>
          Number(b.xp || 0) - Number(a.xp || 0) ||
          Number(b.duel_wins || 0) - Number(a.duel_wins || 0) ||
          Number(b.streak || 0) - Number(a.streak || 0) ||
          Number(b.level || 1) - Number(a.level || 1) ||
          String(a.display_name || '').localeCompare(String(b.display_name || ''), 'pt-BR')
      )
    activeRankedPlayers = rankedCompetitors.length
    const rankIdx = rankedCompetitors.findIndex((r: any) => String(r.player_id) === String(playerId))
    rankingPosition = rankIdx >= 0 ? rankIdx + 1 : null
  }

  const metrics: AchievementPlayerMetrics = {
    xp: Number(profile.xp || 0),
    coins: Number(profile.coins || 0),
    level: Number(profile.level || 1),
    streakBest: Math.max(Number(profile.streak || 0), Number(profile.best_streak || 0)),
    duelWins: Number(profile.duel_wins || 0),
    totalCorrect: 0,
    correctByTheme: {},
    distinctThemesCorrect: 0,
    duelCompletedTotal: Number(profile.duels_played || 0),
    duelSoloCompleted: 0,
    duelChallengeCompleted: 0,
    duelRealtimeCompleted: 0,
    missionsCompletedTotal: completedMissionsList.length,
    epicMissionsCompleted,
    itemsOwnedTotal: 0,
    itemsPurchasedTotal: 0,
    hasRareItem: false,
    hasLegendaryItem: false,
    avatarCustomized: false,
    fullAvatarEquipped: false,
    stickersEquippedCount: 0,
    earlyBirdCount: 0,
    nightOwlCount: 0,
    weekendStudyCount: 0,
    rankingPosition,
    activeRankedPlayers,
    unlockedNonSupremeCount: 0,
    snakeMatchesPlayed: Number(snakeStatsRes?.data?.matches_played || 0),
  }

  const nowIso = new Date().toISOString()
  const pendingToInsert: Array<{ player_id: string; achievement_id: string; unlocked_at: string }> = []
  const unlockedBeforePass = new Set<string>(unlockedMap.keys())
  const maxUnlock =
    typeof options?.maxUnlock === 'number' && Number.isFinite(options.maxUnlock)
      ? Math.max(1, Math.floor(options.maxUnlock))
      : 2

  const chosenNonSupreme = selectNextUnlockableAchievements(catalogDefs, unlockedBeforePass, metrics, {
    maxUnlock,
    candidateFilter: d => LIGHTWEIGHT_PROGRESS_CRITERIA.has(d.criteria),
  })
  for (const def of chosenNonSupreme) {
    unlockedMap.set(def.id, nowIso)
    pendingToInsert.push({ player_id: playerId, achievement_id: def.id, unlocked_at: nowIso })
  }

  const allSupremeIds = new Set(catalogDefs.filter(d => d.criteria === 'all_achievements').map(d => d.id))
  metrics.unlockedNonSupremeCount = Array.from(unlockedMap.keys()).filter(id => !allSupremeIds.has(id)).length

  const remainingBudget = maxUnlock - chosenNonSupreme.length
  if (remainingBudget > 0) {
    const chosenSupreme = selectNextUnlockableAchievements(supremeDefs, unlockedBeforePass, metrics, {
      maxUnlock: remainingBudget,
    })
    for (const def of chosenSupreme) {
      unlockedMap.set(def.id, nowIso)
      pendingToInsert.push({ player_id: playerId, achievement_id: def.id, unlocked_at: nowIso })
    }
  }

  if (pendingToInsert.length === 0) {
    return {
      newlyUnlockedIds: [] as string[],
      newlyUnlockedAchievementDetails: [] as any[],
      updatedProfile: null,
    }
  }

  const { data: insertedRows } = await sb
    .from('play_student_achievements')
    .upsert(pendingToInsert, { onConflict: 'player_id,achievement_id', ignoreDuplicates: true })
    .select('achievement_id')

  const newlyUnlockedIds = (insertedRows || []).map((r: any) => r.achievement_id)
  if (newlyUnlockedIds.length === 0) {
    return {
      newlyUnlockedIds: [] as string[],
      newlyUnlockedAchievementDetails: [] as any[],
      updatedProfile: null,
    }
  }

  const defMap = new Map(catalogDefs.map(d => [d.id, d]))
  let bonusXp = 0
  let bonusCoins = 0
  const newlyUnlockedAchievementDetails: any[] = []

  for (const id of newlyUnlockedIds) {
    const d = defMap.get(id)
    if (!d) continue
    const rxp = applyRewardMultiplier(Number(d.reward_xp || 0), achMult.xpMultiplier)
    const rcoins = applyRewardMultiplier(Number(d.reward_coins || 0), achMult.coinsMultiplier)
    bonusXp += rxp
    bonusCoins += rcoins
    newlyUnlockedAchievementDetails.push({
      ...d,
      game_id: inferPlayCatalogGameId(d),
      base_reward_xp: Number(d.reward_xp || 0),
      base_reward_coins: Number(d.reward_coins || 0),
      reward_xp: rxp,
      reward_coins: rcoins,
      unlocked: true,
      unlocked_at: nowIso,
      current_count: Math.max(1, Number(d.required_count || 1)),
      progress_pct: 100,
    })
  }

  let updatedProfile: any = null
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

  return {
    newlyUnlockedIds,
    newlyUnlockedAchievementDetails,
    updatedProfile,
  }
}

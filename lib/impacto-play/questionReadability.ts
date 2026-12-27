import {
  createDefaultAiBehaviorConfig,
  type PlayAiBehaviorConfig,
  type PlayAiConcisenessLevel,
  type PlayAiCreativityLevel,
} from './playConfig'
import type { PlayOptionFull } from './types'

export type ReadabilitySegment = 'ei_ef1_early' | 'ef1' | 'ef2' | 'em'

export interface ReadabilityBudget {
  segment: ReadabilitySegment
  label: string
  maxStemChars: number
  maxStemWords: number
  maxOptionChars: number
  maxOptionWords: number
  maxOptions: number
  maxHintChars: number
  maxExplanationChars: number
}

export interface ReadabilityAuditResult {
  isConcise: boolean
  issues: string[]
  stemChars: number
  stemWords: number
  maxOptionChars: number
  maxOptionWords: number
  optionCount: number
  hasNegativeTrap: boolean
  lengthSkewRatio: number
}

const SEGMENT_BUDGETS: Record<ReadabilitySegment, ReadabilityBudget> = {
  ei_ef1_early: {
    segment: 'ei_ef1_early',
    label: '1º–2º Ano EF',
    maxStemChars: 165,
    maxStemWords: 28,
    maxOptionChars: 48,
    maxOptionWords: 8,
    maxOptions: 4,
    maxHintChars: 95,
    maxExplanationChars: 140,
  },
  ef1: {
    segment: 'ef1',
    label: '3º–5º Ano EF',
    maxStemChars: 200,
    maxStemWords: 34,
    maxOptionChars: 60,
    maxOptionWords: 10,
    maxOptions: 4,
    maxHintChars: 110,
    maxExplanationChars: 160,
  },
  ef2: {
    segment: 'ef2',
    label: '6º–9º Ano EF',
    maxStemChars: 260,
    maxStemWords: 42,
    maxOptionChars: 75,
    maxOptionWords: 13,
    maxOptions: 4,
    maxHintChars: 120,
    maxExplanationChars: 180,
  },
  em: {
    segment: 'em',
    label: 'Ensino Médio',
    maxStemChars: 330,
    maxStemWords: 52,
    maxOptionChars: 95,
    maxOptionWords: 16,
    maxOptions: 4,
    maxHintChars: 130,
    maxExplanationChars: 200,
  },
}

export function getReadabilityBudget(
  gradeYear: number,
  concisenessLevel: PlayAiConcisenessLevel = 'equilibrado'
): ReadabilityBudget {
  const y = Math.min(12, Math.max(1, Math.round(Number(gradeYear) || 6)))
  const base =
    y <= 2
      ? SEGMENT_BUDGETS.ei_ef1_early
      : y <= 5
        ? SEGMENT_BUDGETS.ef1
        : y <= 9
          ? SEGMENT_BUDGETS.ef2
          : SEGMENT_BUDGETS.em

  if (concisenessLevel === 'ultra_curto') {
    return {
      ...base,
      maxStemChars: Math.round(base.maxStemChars * 0.78),
      maxStemWords: Math.max(12, Math.round(base.maxStemWords * 0.75)),
      maxOptionChars: Math.max(28, Math.round(base.maxOptionChars * 0.78)),
      maxOptionWords: Math.max(5, Math.round(base.maxOptionWords * 0.75)),
      maxHintChars: Math.round(base.maxHintChars * 0.85),
      maxExplanationChars: Math.round(base.maxExplanationChars * 0.85),
    }
  }
  if (concisenessLevel === 'detalhado') {
    return {
      ...base,
      maxStemChars: Math.round(base.maxStemChars * 1.15),
      maxStemWords: Math.round(base.maxStemWords * 1.15),
      maxOptionChars: Math.round(base.maxOptionChars * 1.1),
      maxOptionWords: Math.round(base.maxOptionWords * 1.1),
    }
  }
  return base
}

function countWords(text: string): number {
  const clean = String(text || '')
    .replace(/\[imagem\s*\d+\]/gi, ' ')
    .trim()
  if (!clean) return 0
  return clean.split(/\s+/).filter(Boolean).length
}

/**
 * Evaluates whether a question stem and its options fit fast 30-second mobile/projector reading
 * without overly long texts, 5-option clutter, or obvious answer-length giveaways.
 */
export function evaluateQuestionReadability(input: {
  questionText: string
  options: Array<Pick<PlayOptionFull, 'text' | 'isCorrect' | 'imageUrl'>>
  gradeMin?: number | null
  gradeMax?: number | null
}): ReadabilityAuditResult {
  const refYear = Number(input.gradeMin || 6)
  const budget = getReadabilityBudget(refYear)
  const stem = String(input.questionText || '').trim()
  const stemChars = stem.length
  const stemWords = countWords(stem)
  const opts = Array.isArray(input.options) ? input.options : []
  const optionCount = opts.length

  let maxOptionChars = 0
  let maxOptionWords = 0
  const textLengths: number[] = []
  let correctLen = 0
  let distractorSum = 0
  let distractorCount = 0

  for (const o of opts) {
    const t = String(o?.text || '').trim()
    const chars = t.length
    const words = countWords(t)
    if (chars > maxOptionChars) maxOptionChars = chars
    if (words > maxOptionWords) maxOptionWords = words
    if (chars > 0) {
      textLengths.push(chars)
      if (o?.isCorrect) correctLen = chars
      else {
        distractorSum += chars
        distractorCount++
      }
    }
  }

  const avgDistractor = distractorCount > 0 ? distractorSum / distractorCount : 0
  const lengthSkewRatio =
    avgDistractor >= 12 && correctLen > 0 ? Number((correctLen / avgDistractor).toFixed(2)) : 1

  const normStem = stem
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
  const hasNegativeTrap =
    /\b(exceto|nao e incorreto|nao esta errado|assinale a incorreta|nao corresponde)\b/.test(normStem)

  const issues: string[] = []
  if (stemChars > budget.maxStemChars || stemWords > budget.maxStemWords) {
    issues.push(`Enunciado longo (${stemChars} chars / ${stemWords} palavras; ideal ≤ ${budget.maxStemChars})`)
  }
  if (maxOptionChars > budget.maxOptionChars || maxOptionWords > budget.maxOptionWords) {
    issues.push(`Alternativa extensa (${maxOptionChars} chars; ideal ≤ ${budget.maxOptionChars})`)
  }
  if (optionCount > budget.maxOptions) {
    issues.push(`${optionCount} alternativas (ideal 4 para leitura rápida)`)
  }
  if (lengthSkewRatio >= 2.15 && correctLen >= 35) {
    issues.push('Alternativa correta muito maior que as incorretas (entrega a resposta)')
  }
  if (hasNegativeTrap && refYear <= 7) {
    issues.push('Negativa confusa para a faixa etária')
  }

  return {
    isConcise: issues.length === 0,
    issues,
    stemChars,
    stemWords,
    maxOptionChars,
    maxOptionWords,
    optionCount,
    hasNegativeTrap,
    lengthSkewRatio,
  }
}

export function getGeminiTemperatureForCreativity(level: PlayAiCreativityLevel): number {
  if (level === 'precisa') return 0.45
  if (level === 'criativa') return 0.94
  return 0.76
}

function getAgeProfileGuidance(gradeYear: number, languageStyle: PlayAiBehaviorConfig['languageStyle']): string {
  if (gradeYear <= 2) {
    return 'Público infantil (6 a 7 anos, Educação Infantil / 1º-2º Ano EF): use frases curtinhas (1 frase simples), palavras do cotidiano (animais, brinquedos, frutas, família, escola, natureza) e alternativas de 1 a 4 palavras fáceis de ler para crianças em alfabetização.'
  }
  if (gradeYear <= 5) {
    return 'Público infantil (8 a 10 anos, 3º-5º Ano EF): use linguagem alegre, curiosa e acolhedora, com exemplos de jogos, recreio, natureza, espaço e dia a dia escolar. Evite termos técnicos difíceis sem explicação simples.'
  }
  if (gradeYear <= 9) {
    if (languageStyle === 'infantil_ludico') {
      return 'Pré-adolescentes (11 a 14 anos, 6º-9º Ano EF): mantenha tom leve, descontraído, lúdico e super acessível, com situações divertidas do cotidiano e zero tom de prova formal.'
    }
    return 'Público infantojuvenil (11 a 14 anos, 6º-9º Ano EF): use linguagem jovial, dinâmica e natural (estilo quiz gamer), conectando o conteúdo com tecnologia, esportes, cotidiano e curiosidades, sem parecer texto de prova.'
  }
  if (languageStyle === 'infantil_ludico') {
    return 'Jovens do Ensino Médio (15 a 17 anos): linguagem leve, divertida, acessível e envolvente, explicando ideias complexas com exemplos práticos e tom descontraído.'
  }
  return 'Público jovem (15 a 17 anos, Ensino Médio): use linguagem jovial, ágil e inteligente (estilo desafio/quiz moderno), com situações reais, ciência, cultura e tecnologia, mantendo rigor conceitual sem "textão de ENEM".'
}

export function buildAiBehaviorPromptDirectives(params: {
  gradeYear: number
  gradeLabel?: string
  participantGrades?: string
  aiBehavior?: PlayAiBehaviorConfig | null
}): string[] {
  const cfg = params.aiBehavior || createDefaultAiBehaviorConfig()
  const gradeLabel = params.gradeLabel || `${params.gradeYear}º Ano`
  const lines: string[] = []

  lines.push(getAgeProfileGuidance(params.gradeYear, cfg.languageStyle))

  if (cfg.languageStyle === 'infantil_ludico') {
    lines.push(
      'Tom geral INFANTIL & LÚDICO: escreva com carinho, leveza e energia positiva, como um apresentador de jogo educativo para crianças.'
    )
  } else if (cfg.languageStyle === 'jovial_dinamico') {
    lines.push(
      'Tom geral JOVIAL & DINÂMICO: fale diretamente com o aluno de forma leve, animada e atual, como em um game show escolar divertido (sem gírias forçadas).'
    )
  } else if (cfg.languageStyle === 'equilibrado') {
    lines.push(
      'Tom geral CLARO & EQUILIBRADO: português natural, simpático e fácil de entender de primeira, sem formalismo exagerado.'
    )
  } else {
    lines.push(
      'Tom geral DIDÁTICO ESCOLAR: linguagem clara, amigável e organizada de sala de aula, adequada à idade da turma.'
    )
  }

  if (cfg.gradeAdaptationMode === 'estrito_turma') {
    lines.push(
      `Adaptação ESTRITA à turma (${gradeLabel}): só cobre conteúdos, contas e vocabulário que um estudante típico de ${gradeLabel} já domina.`
    )
  } else if (cfg.gradeAdaptationMode === 'adaptativo_participantes') {
    const participantsNote = params.participantGrades
      ? ` (participantes: ${params.participantGrades})`
      : ''
    lines.push(
      `Adaptação pelos participantes${participantsNote}: ajuste vocabulário, exemplos e nível exato para ${gradeLabel}, garantindo que todos os jogadores da turma consigam compreender.`
    )
  } else {
    lines.push(
      `Adaptação flexível com base em ${gradeLabel}: mantenha o vocabulário totalmente acessível para ${gradeLabel}, podendo fazer conexões leves com temas gerais.`
    )
  }

  if (cfg.questionFormat === 'situacoes_cotidiano') {
    lines.push('Formato dos enunciados: priorize mini-situações práticas do cotidiano (casa, escola, brincadeiras, esportes, tecnologia).')
  } else if (cfg.questionFormat === 'curiosidades_desafios') {
    lines.push('Formato dos enunciados: use estilo desafio rápido, "você sabia?" ou charada inteligente que desperte curiosidade.')
  } else if (cfg.questionFormat === 'perguntas_diretas') {
    lines.push('Formato dos enunciados: perguntas diretas e instantâneas, sem historinha introdutória.')
  } else {
    lines.push('Formato dos enunciados: varie naturalmente entre perguntas diretas, pequenas situações do cotidiano e curiosidades rápidas.')
  }

  if (cfg.optionsStyle === 'curtas_equilibradas') {
    lines.push('Estilo das alternativas: todas as 4 opções devem ser curtinhas, diretas, fáceis de bater o olho e com tamanho parecido.')
  } else if (cfg.optionsStyle === 'ludicas_plausiveis') {
    lines.push('Estilo das alternativas: opções simples, leves e divertidas (distratores plausíveis e criativos, sem pegadinhas cruéis ou palavras difíceis).')
  } else {
    lines.push('Estilo das alternativas: distratores inteligentes e bem pensados que exigem atenção ao conceito, mantendo linguagem jovem e clara.')
  }

  if (cfg.avoidAcademicFormalism) {
    lines.push(
      'PROIBIDO formalismo de prova/vestibular: NUNCA comece com "Assinale a alternativa", "Com base nos pressupostos", "Considere o excerto", "Acerca do", "Depreende-se" ou linguagem rebuscada.'
    )
  }

  if (cfg.avoidNegativeTraps) {
    lines.push('Evite pegadinhas confusas com negação dupla ou "EXCETO". Prefira perguntas diretas e afirmativas.')
  }

  if (cfg.useEmojisInQuestions === 'animado') {
    lines.push('Emojis: use 1 ou 2 emojis divertidos no enunciado e na explicação para deixar o quiz mais alegre (nunca repita emojis poluindo as alternativas).')
  } else if (cfg.useEmojisInQuestions === 'moderado') {
    lines.push('Emojis: pode usar no máximo 1 emoji sutil no enunciado ou na dica quando combinar naturalmente com o tema; mantenha as alternativas sem emojis.')
  } else {
    lines.push('Emojis: NÃO use emojis no enunciado, nas alternativas, na dica nem na explicação.')
  }

  if (cfg.hintStyle === 'passo_a_passo') {
    lines.push('Estilo da dica (hint): dê um mini passo de raciocínio ("Pense primeiro em...") sem entregar a resposta.')
  } else if (cfg.hintStyle === 'eliminacao') {
    lines.push('Estilo da dica (hint): ajude o aluno a eliminar uma ideia errada sem revelar a opção certa.')
  } else {
    lines.push('Estilo da dica (hint): pista amigável e animada em linguagem da turma, guiando o aluno sem dar spoiler.')
  }

  if (cfg.explanationStyle === 'curiosidade_extra') {
    lines.push('Estilo da explicação: confirme por que a resposta está certa em linguagem leve e adicione 1 mini curiosidade legal.')
  } else if (cfg.explanationStyle === 'educativa_clara') {
    lines.push('Estilo da explicação: 1 frase objetiva e gentil explicando o conceito certo para a turma.')
  } else {
    lines.push('Estilo da explicação: 1 frase positiva, leve e jovial celebrando o aprendizado.')
  }

  if (cfg.safetyAndEthicsFilter) {
    lines.push('Segurança escolar: zero violência explícita, zero bullying, zero temas adultos/sensíveis; mantenha tom inclusivo, positivo e educativo.')
  }

  if (cfg.customInstructions && cfg.customInstructions.trim()) {
    lines.push(`Diretrizes extras da escola: ${cfg.customInstructions.trim()}`)
  }

  return lines
}

export function buildReadabilityPromptRules(
  gradeYear: number,
  aiBehavior?: PlayAiBehaviorConfig | null,
  gradeLabel?: string,
  participantGrades?: string
): string {
  const b = getReadabilityBudget(gradeYear, aiBehavior?.concisenessLevel)
  const behaviorLines = buildAiBehaviorPromptDirectives({
    gradeYear,
    gradeLabel,
    participantGrades,
    aiBehavior,
  })

  return [
    `Enunciado curto e fácil de ler em até 8 segundos: máximo ${b.maxStemWords} palavras (≤ ${b.maxStemChars} caracteres).`,
    `Exatamente 4 alternativas (ids "a","b","c","d"), cada uma bem concisa com no máximo ${b.maxOptionWords} palavras (≤ ${b.maxOptionChars} caracteres).`,
    'Paralelismo obrigatório: todas as 4 alternativas devem ter tamanho e formato parecidos (NUNCA deixe a correta visivelmente mais longa ou mais detalhada que os distratores).',
    `Dica (hint) com no máximo ${b.maxHintChars} caracteres e explicação educativa em 1 frase direta (≤ ${b.maxExplanationChars} caracteres).`,
    ...behaviorLines,
  ].join('\n- ')
}

/**
 * Normalizes the correct option text into a compact canonical key so a single match
 * avoids serving multiple questions with the exact same factual answer (e.g. "Mitocôndria").
 */
export function normalizeTargetAnswer(options: Array<Pick<PlayOptionFull, 'text' | 'isCorrect'>>): string {
  const correct = (Array.isArray(options) ? options : []).find(o => o?.isCorrect)
  const norm = String(correct?.text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  if (!norm || /^\d+$/.test(norm) || norm.length <= 2) return ''
  return norm.slice(0, 80)
}

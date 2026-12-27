import { GoogleGenAI, Schema, ThinkingLevel, Type } from '@google/genai'
import { getImpactoPlayGeminiApiKey } from './playAiSecrets'
import { createDefaultAiBehaviorConfig, type PlayAiBehaviorConfig } from './playConfig'
import { detectUnresolvedQuestionMedia, unpackOptionsAndQuestionImages } from './questionMedia'
import {
  buildAiBehaviorPromptDirectives,
  buildReadabilityPromptRules,
  evaluateQuestionReadability,
  normalizeTargetAnswer,
} from './questionReadability'
import type { PlayDifficulty, PlayOptionFull } from './types'

export type BankAuditIssueCode =
  | 'broad_grade'
  | 'too_long_stem'
  | 'too_long_options'
  | 'five_options'
  | 'length_skew'
  | 'missing_concept_tag'
  | 'empirical_difficulty_mismatch'
  | 'missing_visual_media'

export interface BankQuestionAuditItem {
  id: string
  theme: string
  disciplina_nome: string | null
  subtopic: string | null
  grade_min: number
  grade_max: number
  difficulty: PlayDifficulty
  calibrated_difficulty?: PlayDifficulty | null
  attempts_count?: number
  correct_count?: number
  question_text: string
  questionImages: string[]
  options: PlayOptionFull[]
  hint: string
  explanation: string
  concept_tag?: string | null
  origin: string
  issues: BankAuditIssueCode[]
  issueLabels: string[]
  recommendedDifficulty?: PlayDifficulty
  empiricalAccuracyPct?: number | null
}

export interface AuditProposalDiff {
  id: string
  reason: string
  before: {
    gradeMin: number
    gradeMax: number
    difficulty: PlayDifficulty
    questionText: string
    options: PlayOptionFull[]
    hint: string
    explanation: string
    conceptTag?: string | null
  }
  after: {
    gradeMin: number
    gradeMax: number
    difficulty: PlayDifficulty
    questionText: string
    options: PlayOptionFull[]
    hint: string
    explanation: string
    conceptTag: string
    bloomLevel: 'remember' | 'understand' | 'apply' | 'analyze'
  }
}

export function computeEmpiricalDifficulty(
  attemptsCount?: number | null,
  correctCount?: number | null
): { recommended: PlayDifficulty | null; accuracyPct: number | null } {
  const attempts = Number(attemptsCount || 0)
  const corrects = Number(correctCount || 0)
  if (attempts < 15) return { recommended: null, accuracyPct: null }
  const acc = corrects / Math.max(1, attempts)
  const accuracyPct = Math.round(acc * 100)
  const recommended: PlayDifficulty = acc > 0.85 ? 'easy' : acc < 0.45 ? 'hard' : 'medium'
  return { recommended, accuracyPct }
}

export function auditBankQuestionRow(row: any): BankQuestionAuditItem {
  const unpacked = unpackOptionsAndQuestionImages(row.options, row.question_images)
  const gMin = Math.min(12, Math.max(1, Number(row.grade_min || 1)))
  const gMax = Math.min(12, Math.max(gMin, Number(row.grade_max || 12)))
  const gradeSpan = gMax - gMin
  const diff = (row.difficulty === 'easy' || row.difficulty === 'hard' ? row.difficulty : 'medium') as PlayDifficulty

  const readability = evaluateQuestionReadability({
    questionText: String(row.question_text || ''),
    options: unpacked.options,
    gradeMin: gMin,
    gradeMax: gMax,
  })

  const issues: BankAuditIssueCode[] = []
  const issueLabels: string[] = []

  if ((gMin <= 1 && gMax >= 12) || (gradeSpan > 3 && !row.grade_verified)) {
    issues.push('broad_grade')
    issueLabels.push(`Faixa de série ampla (${gMin}º–${gMax}º)`)
  }

  for (const msg of readability.issues) {
    if (msg.startsWith('Enunciado longo')) {
      issues.push('too_long_stem')
      issueLabels.push(msg)
    } else if (msg.startsWith('Alternativa extensa')) {
      issues.push('too_long_options')
      issueLabels.push(msg)
    } else if (msg.includes('alternativas (ideal 4')) {
      issues.push('five_options')
      issueLabels.push(msg)
    } else if (msg.includes('muito maior')) {
      issues.push('length_skew')
      issueLabels.push(msg)
    } else {
      issueLabels.push(msg)
    }
  }

  if (!row.concept_tag) {
    issues.push('missing_concept_tag')
    issueLabels.push('Sem tag de conceito')
  }

  const mediaCheck = detectUnresolvedQuestionMedia({
    questionText: String(row.question_text || ''),
    questionImages: unpacked.questionImages,
    options: unpacked.options,
  })
  if (mediaCheck.missingMedia) {
    issues.push('missing_visual_media')
    issueLabels.push(mediaCheck.reason || 'Questão referencia imagem ausente')
  }

  const emp = computeEmpiricalDifficulty(row.attempts_count, row.correct_count)
  if (emp.recommended && emp.recommended !== diff) {
    issues.push('empirical_difficulty_mismatch')
    issueLabels.push(`Acerto real ${emp.accuracyPct}% (sugerido: ${emp.recommended})`)
  }

  return {
    id: String(row.id),
    theme: String(row.theme || 'aleatorio'),
    disciplina_nome: row.disciplina_nome ? String(row.disciplina_nome) : null,
    subtopic: row.subtopic ? String(row.subtopic) : null,
    grade_min: gMin,
    grade_max: gMax,
    difficulty: diff,
    calibrated_difficulty: row.calibrated_difficulty || null,
    attempts_count: Number(row.attempts_count || 0),
    correct_count: Number(row.correct_count || 0),
    question_text: String(row.question_text || ''),
    questionImages: unpacked.questionImages,
    options: unpacked.options,
    hint: String(row.hint || ''),
    explanation: String(row.explanation || ''),
    concept_tag: row.concept_tag ? String(row.concept_tag) : null,
    origin: String(row.origin || 'ai'),
    issues,
    issueLabels,
    recommendedDifficulty: emp.recommended || undefined,
    empiricalAccuracyPct: emp.accuracyPct,
  }
}

const GEMINI_AUDIT_MODELS = ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'] as const

export async function proposeBankQuestionOptimizationsWithGemini(
  items: BankQuestionAuditItem[],
  aiBehavior?: PlayAiBehaviorConfig
): Promise<{ proposals: AuditProposalDiff[]; error?: string }> {
  const apiKey = await getImpactoPlayGeminiApiKey()
  if (!apiKey) {
    return { proposals: [], error: 'Chave Gemini do Impacto Play não configurada.' }
  }
  if (items.length === 0) return { proposals: [] }

  const batch = items.slice(0, 12)
  const ai = new GoogleGenAI({ apiKey })

  const compactInput = batch.map(item => ({
    id: item.id,
    theme: item.theme,
    disciplina: item.disciplina_nome || item.theme,
    currentGradeMin: item.grade_min,
    currentGradeMax: item.grade_max,
    currentDifficulty: item.difficulty,
    empiricalAccuracyPct: item.empiricalAccuracyPct,
    issues: item.issueLabels,
    questionText: item.question_text,
    options: item.options.map(o => ({
      id: o.id,
      text: o.text,
      hasImage: Boolean(o.imageUrl),
      isCorrect: Boolean(o.isCorrect),
    })),
    hint: item.hint,
    explanation: item.explanation,
  }))

  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      items: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            gradeMin: { type: Type.INTEGER },
            gradeMax: { type: Type.INTEGER },
            difficulty: { type: Type.STRING },
            questionText: { type: Type.STRING },
            hint: { type: Type.STRING },
            explanation: { type: Type.STRING },
            conceptTag: { type: Type.STRING },
            bloomLevel: { type: Type.STRING },
            reason: { type: Type.STRING },
            options: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  text: { type: Type.STRING },
                  isCorrect: { type: Type.BOOLEAN },
                },
                required: ['id', 'text', 'isCorrect'],
              },
            },
          },
          required: [
            'id',
            'gradeMin',
            'gradeMax',
            'difficulty',
            'questionText',
            'hint',
            'explanation',
            'conceptTag',
            'bloomLevel',
            'reason',
            'options',
          ],
        },
      },
    },
    required: ['items'],
  }

  const behavior = aiBehavior || createDefaultAiBehaviorConfig()
  const behaviorNotes =
    behavior.adaptOnBankAudit !== false
      ? `\nDiretrizes de linguagem configuradas pela escola:\n- ${buildAiBehaviorPromptDirectives({
          gradeYear: 5,
          gradeLabel: 'cada série alvo',
          aiBehavior: behavior,
        }).join('\n- ')}`
      : ''

  const prompt = `Você é um especialista em avaliação escolar brasileira (BNCC) e microlearning infantojuvenil.
Receberá questões existentes de um quiz educacional (30s por pergunta) e deve:
1. Classificar a faixa de série ideal (gradeMin e gradeMax de 1 a 12, onde 1..5 = EF1, 6..9 = EF2, 10..12 = 1ª..3ª Série EM), mantendo intervalo justo (máximo 2 ou 3 anos dentro da MESMA etapa escolar).
2. Ajustar "difficulty" ("easy" | "medium" | "hard") **de acordo com a série alvo** (considere também empiricalAccuracyPct quando disponível).
3. Reescrever o enunciado ("questionText") e as alternativas ("options") para ficarem MENORES, MAIS DIRETOS, com LINGUAGEM INFANTIL/JOVIAL adequada à série e FÁCEIS DE LER em celular/projetor, preservando o conteúdo exato, a resposta correta e eventuais marcadores [IMAGEM N] ou alternativas com hasImage=true.
4. Garantir 4 alternativas paralelas e equilibradas (sem deixar a correta muito mais longa; remova a 5ª alternativa incorreta se houver 5).
5. Definir "conceptTag" curto em snake_case e "bloomLevel" ("remember" | "understand" | "apply" | "analyze").
6. Explicar brevemente em "reason" o que foi ajustado.

Regras gerais de legibilidade por faixa:
- EF1 (1..5): ${buildReadabilityPromptRules(3, behavior)}
- EF2 (6..9): ${buildReadabilityPromptRules(7, behavior)}
- EM (10..12): ${buildReadabilityPromptRules(11, behavior)}${behaviorNotes}

Questões para otimizar:
${JSON.stringify(compactInput)}`

  let lastErr = 'Falha ao gerar propostas com IA.'
  for (const model of GEMINI_AUDIT_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: schema,
          temperature: 0.35,
          ...(model.startsWith('gemini-helium') || model.startsWith('gemini-4') || model.startsWith('gemini-3')
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      })

      const parsed = JSON.parse(response.text || '{}')
      const outList = Array.isArray(parsed.items) ? parsed.items : []
      const byId = new Map(batch.map(b => [b.id, b]))
      const proposals: AuditProposalDiff[] = []

      for (const rawOut of outList) {
        const orig = byId.get(String(rawOut?.id || ''))
        if (!orig) continue

        // Preserve image URLs attached to original options by matching id or index
        const origOptById = new Map(orig.options.map(o => [o.id, o]))
        const nextOpts: PlayOptionFull[] = []
        const rawOpts = Array.isArray(rawOut.options) ? rawOut.options.slice(0, 4) : []

        for (let i = 0; i < rawOpts.length; i++) {
          const ro = rawOpts[i]
          const matchingOrig = origOptById.get(String(ro?.id || '')) || orig.options[i]
          const text = String(ro?.text || matchingOrig?.text || '').trim().slice(0, 200)
          const imageUrl = matchingOrig?.imageUrl
          if (!text && !imageUrl) continue
          nextOpts.push({
            id: ['a', 'b', 'c', 'd'][nextOpts.length],
            text,
            ...(imageUrl ? { imageUrl } : {}),
            isCorrect: Boolean(ro?.isCorrect),
          })
        }

        if (nextOpts.length < 2) continue
        const firstCorrect = nextOpts.findIndex(o => o.isCorrect)
        nextOpts.forEach((o, i) => {
          o.isCorrect = i === (firstCorrect >= 0 ? firstCorrect : 0)
        })

        const gMin = Math.min(12, Math.max(1, Number(rawOut.gradeMin || orig.grade_min)))
        const gMax = Math.min(12, Math.max(gMin, Number(rawOut.gradeMax || orig.grade_max)))
        const rawDiff = String(rawOut.difficulty || orig.difficulty)
        const difficulty: PlayDifficulty =
          rawDiff === 'easy' || rawDiff === 'hard' || rawDiff === 'medium' ? rawDiff : orig.difficulty
        const bloomRaw = String(rawOut.bloomLevel || 'understand')
        const bloomLevel =
          bloomRaw === 'remember' || bloomRaw === 'understand' || bloomRaw === 'apply' || bloomRaw === 'analyze'
            ? bloomRaw
            : 'understand'

        const conceptTag =
          String(rawOut.conceptTag || orig.concept_tag || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9:_]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 64) ||
          normalizeTargetAnswer(nextOpts).replace(/\s+/g, '_') ||
          'geral'

        proposals.push({
          id: orig.id,
          reason: String(rawOut.reason || 'Ajuste de faixa de série, dificuldade e legibilidade.').slice(0, 220),
          before: {
            gradeMin: orig.grade_min,
            gradeMax: orig.grade_max,
            difficulty: orig.difficulty,
            questionText: orig.question_text,
            options: orig.options,
            hint: orig.hint,
            explanation: orig.explanation,
            conceptTag: orig.concept_tag,
          },
          after: {
            gradeMin: gMin,
            gradeMax: gMax,
            difficulty,
            questionText: String(rawOut.questionText || orig.question_text).trim().slice(0, 480),
            options: nextOpts,
            hint: String(rawOut.hint || orig.hint).trim().slice(0, 200),
            explanation: String(rawOut.explanation || orig.explanation).trim().slice(0, 260),
            conceptTag,
            bloomLevel,
          },
        })
      }

      if (proposals.length > 0) {
        return { proposals }
      }
      lastErr = 'A IA não retornou propostas válidas.'
    } catch (err: any) {
      lastErr = String(err?.message || 'Erro ao otimizar questões.')
      const low = lastErr.toLowerCase()
      if (low.includes('api key') || low.includes('permission') || low.includes('quota')) break
    }
  }

  return { proposals: [], error: lastErr }
}

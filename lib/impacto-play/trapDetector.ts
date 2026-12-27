import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai'
import { getImpactoPlayGeminiApiKey } from './playAiSecrets'
import { createDefaultAiBehaviorConfig } from './playConfig'
import { getImpactoPlayConfig } from './playConfigServer'
import type { PlayOptionFull } from './types'

const TRAP_GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-2.5-flash'] as const

function tokenizePt(text: string): Set<string> {
  return new Set(
    String(text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(t => t.length >= 3)
  )
}

/**
 * Seleciona a alternativa incorreta mais plausível ("pegadinha") dentre as opções restantes,
 * sem nunca expor ou selecionar a alternativa correta.
 */
export function pickMostPlausibleTrapOption(params: {
  questionText: string
  options: PlayOptionFull[]
  excludeOptionIds?: string[]
}): PlayOptionFull | null {
  const excluded = new Set((params.excludeOptionIds || []).map(String))
  const wrongs = (params.options || []).filter(o => !o.isCorrect && !excluded.has(String(o.id)))
  if (wrongs.length === 0) return null
  if (wrongs.length === 1) return wrongs[0]

  const stemTokens = tokenizePt(params.questionText)
  const correctOpt = (params.options || []).find(o => o.isCorrect)
  const correctLen = (correctOpt?.text || '').length || 30

  let best = wrongs[0]
  let bestScore = -Infinity

  for (const opt of wrongs) {
    const optTokens = tokenizePt(opt.text || '')
    let overlap = 0
    for (const tok of optTokens) {
      if (stemTokens.has(tok)) overlap += 2
    }
    const lenDiff = Math.abs((opt.text || '').length - correctLen)
    const score = overlap * 10 - lenDiff * 0.15 + ((opt.text || '').length > 0 ? 1 : -5)
    if (score > bestScore) {
      bestScore = score
      best = opt
    }
  }

  return best
}

function buildFallbackTrapReason(trapOptionText: string): string {
  const clean = String(trapOptionText || '').trim()
  if (!clean) {
    return 'Cuidado: essa alternativa é uma armadilha comum e não atende ao que o enunciado pede.'
  }
  const snippet = clean.length > 42 ? `${clean.slice(0, 39)}...` : clean
  return `Armadilha detectada em "${snippet}": ela distorce o conceito principal pedido no enunciado.`
}

/**
 * Identifica 1 alternativa pegadinha e gera uma explicação curta (1 frase) de por que está errada,
 * sem revelar a resposta correta. Possui timeout curto e fallback determinístico.
 */
export async function detectQuestionTrap(params: {
  questionText: string
  options: PlayOptionFull[]
  explanation?: string
  excludeOptionIds?: string[]
}): Promise<{ trapOptionId: string; trapReason: string } | null> {
  const trap = pickMostPlausibleTrapOption(params)
  if (!trap) return null

  const fallbackReason = buildFallbackTrapReason(trap.text)
  const apiKey = await getImpactoPlayGeminiApiKey()
  if (!apiKey) {
    return { trapOptionId: trap.id, trapReason: fallbackReason }
  }

  const ai = new GoogleGenAI({ apiKey })
  const schema = {
    type: Type.OBJECT,
    properties: {
      trapReason: {
        type: Type.STRING,
        description:
          'Uma frase curta (máx 150 caracteres) em Português explicando por que essa alternativa específica é uma pegadinha/erro, SEM revelar qual é a resposta certa.',
      },
    },
    required: ['trapReason'],
  }

  const aiBehavior = await getImpactoPlayConfig()
    .then(c => c.aiBehavior)
    .catch(() => createDefaultAiBehaviorConfig())
  const toneHint =
    aiBehavior.languageStyle === 'infantil_ludico'
      ? 'linguagem infantil, leve, carinhosa e bem fácil de entender'
      : aiBehavior.languageStyle === 'jovial_dinamico'
        ? 'linguagem jovial, animada e direta (sem formalismo de prova)'
        : 'linguagem clara, simples e amigável'

  const prompt = `Você é um tutor pedagógico analisando uma questão de quiz escolar para crianças e jovens.
Enunciado: "${String(params.questionText || '').slice(0, 360)}"
Alternativa incorreta (pegadinha): "${String(trap.text || '').slice(0, 180)}"
${params.explanation ? `Contexto da explicação: "${String(params.explanation).slice(0, 220)}"` : ''}

Explique em EXATAMENTE 1 frase curta (máximo 150 caracteres, em Português do Brasil) por que esta alternativa específica está errada ou é uma pegadinha.
REGRAS RÍGIDAS:
- Use ${toneHint}.
- NÃO revele nem dê o resultado da alternativa correta.
- NÃO cite letras (A, B, C, D).
- Seja direto, didático e divertido.`

  const timeoutPromise = new Promise<null>(resolve => setTimeout(() => resolve(null), 2400))

  const aiCallPromise = (async () => {
    for (const model of TRAP_GEMINI_MODELS) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: schema,
            temperature: 0.4,
            ...(model.startsWith('gemini-3') ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          },
        })
        const parsed = JSON.parse(res.text || '{}')
        const reason = String(parsed?.trapReason || '').trim()
        if (reason.length >= 12) {
          return reason.slice(0, 170)
        }
      } catch {
        // try next model
      }
    }
    return null
  })()

  const aiReason = await Promise.race([aiCallPromise, timeoutPromise]).catch(() => null)
  return {
    trapOptionId: trap.id,
    trapReason: aiReason || fallbackReason,
  }
}

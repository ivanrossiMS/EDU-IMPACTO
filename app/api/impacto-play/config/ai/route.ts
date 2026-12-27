import { NextResponse } from 'next/server'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { recordPlayAdminAudit } from '@/lib/impacto-play/playConfigServer'
import { normalizeAiBehaviorConfig } from '@/lib/impacto-play/playConfig'
import { generateQuestionsWithGeminiDetailed } from '@/lib/impacto-play/questionEngine'
import { isValidPlayTheme, type PlayDifficulty } from '@/lib/impacto-play/types'
import {
  getImpactoPlayAiStatus,
  saveImpactoPlayGeminiApiKey,
  testImpactoPlayGeminiKey,
} from '@/lib/impacto-play/playAiSecrets'

export const dynamic = 'force-dynamic'

function forbiddenResponse() {
  return NextResponse.json(
    { error: 'Apenas administradores, diretores e coordenadores podem gerenciar a chave de IA.' },
    { status: 403 }
  )
}

export async function GET(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!
  if (actor.actorRole !== 'admin') return forbiddenResponse()

  try {
    const status = await getImpactoPlayAiStatus()
    return NextResponse.json({ status })
  } catch (err: any) {
    console.error('[impacto-play/config/ai GET]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar status da IA.' }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!
  if (actor.actorRole !== 'admin') return forbiddenResponse()

  try {
    const body = await request.json().catch(() => ({}))
    const action = body?.action === 'clear' ? 'clear' : 'save'
    const rawKey = action === 'clear' ? '' : String(body?.geminiApiKey || '').trim()

    if (action === 'save') {
      if (!rawKey) {
        return NextResponse.json(
          { error: 'Informe uma chave Gemini válida antes de salvar.' },
          { status: 400 }
        )
      }
      if (rawKey.length < 16 || /\s/.test(rawKey)) {
        return NextResponse.json(
          { error: 'Formato de chave Gemini inválido. Verifique se não há espaços extras.' },
          { status: 400 }
        )
      }
    }

    const status = await saveImpactoPlayGeminiApiKey(rawKey, {
      displayName: actor.displayName,
    })

    const auditSummary =
      action === 'clear'
        ? 'Removeu a chave Gemini dedicada do Impacto Play (voltando ao fallback do servidor).'
        : `Atualizou a chave Gemini dedicada do Impacto Play (${status.panelKeyMasked || 'configurada'}).`

    const auditLogs = await recordPlayAdminAudit({
      adminId: actor.playerId,
      adminName: actor.displayName,
      action: action === 'clear' ? 'remove_ai_key' : 'update_ai_key',
      summary: auditSummary,
      details: {
        source: status.source,
        maskedKey: status.maskedKey,
      },
    })

    return NextResponse.json({
      success: true,
      status,
      auditLogs,
    })
  } catch (err: any) {
    console.error('[impacto-play/config/ai PUT]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao salvar chave Gemini.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!
  if (actor.actorRole !== 'admin') return forbiddenResponse()

  try {
    const body = await request.json().catch(() => ({}))

    if (body?.action === 'preview_questions') {
      if (!isValidPlayTheme(body.theme)) {
        return NextResponse.json(
          { ok: false, error: 'Selecione um tema para gerar a prévia.' },
          { status: 400 }
        )
      }
      const difficulty: PlayDifficulty =
        body.difficulty === 'easy' || body.difficulty === 'hard' ? body.difficulty : 'medium'
      const grade = String(body.grade || '5º Ano').trim().slice(0, 40)
      const aiBehavior = normalizeAiBehaviorConfig(body.aiBehavior)

      const res = await generateQuestionsWithGeminiDetailed({
        theme: body.theme,
        difficulty,
        count: 2,
        grade,
        participantGrades: grade,
        aiBehavior,
        skipLogging: true,
        playerId: actor.playerId,
      })

      if (res.usedFallback) {
        return NextResponse.json(
          { ok: false, error: res.error || 'Não foi possível gerar prévia com a IA agora.' },
          { status: 503 }
        )
      }

      return NextResponse.json({
        ok: true,
        questions: res.questions,
        modelUsed: res.modelUsed,
        inputTokens: res.inputTokens,
        outputTokens: res.outputTokens,
      })
    }

    const overrideKey = typeof body?.geminiApiKey === 'string' ? body.geminiApiKey.trim() : ''
    const result = await testImpactoPlayGeminiKey(overrideKey || undefined)
    return NextResponse.json(result, { status: result.ok ? 200 : 400 })
  } catch (err: any) {
    console.error('[impacto-play/config/ai POST]', err)
    return NextResponse.json({ ok: false, error: err?.message || 'Erro ao testar conexão Gemini.' }, { status: 500 })
  }
}

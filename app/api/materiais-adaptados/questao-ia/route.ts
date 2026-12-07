import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  AcaoQuestaoIA,
  PRIMARY_TEXT_MODEL,
  estimateGeminiCostUsd,
  transformSingleQuestionWithAI,
} from '@/lib/materiais-adaptados/aiService'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  const supabaseAdmin = getAdminClient()
  const start = Date.now()

  try {
    const body = await request.json()
    const {
      materialId,
      questao,
      acao,
      disciplina,
      serie,
      nivelAdaptacao,
      configVisual,
      perfilPedagogico,
    } = body

    if (!questao || !acao) {
      return NextResponse.json({ error: 'Questão e ação são obrigatórias.' }, { status: 400 })
    }

    const result = await transformSingleQuestionWithAI({
      questao,
      acao: acao as AcaoQuestaoIA,
      disciplina: disciplina || 'Geral',
      serie: serie || '',
      nivelAdaptacao: nivelAdaptacao || 'nivel_1_leve',
      configVisual,
      perfilPedagogico: perfilPedagogico || null,
    })

    await supabaseAdmin.from('materiais_adaptados_ia_logs').insert({
      id_material: materialId || null,
      usuario_id: dbUser.id,
      usuario_nome: dbUser.nome || '',
      acao: String(acao),
      modelo: PRIMARY_TEXT_MODEL,
      tokens_entrada: result.tokensEntrada,
      tokens_saida: result.tokensSaida,
      custo_estimado_usd: estimateGeminiCostUsd(result.tokensEntrada, result.tokensSaida),
      duracao_ms: Date.now() - start,
      status: 'sucesso',
    })

    return NextResponse.json({ data: result.questaoAtualizada })
  } catch (err: any) {
    console.error('[API materiais-adaptados/questao-ia POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao transformar questão.' }, { status: 500 })
  }
}

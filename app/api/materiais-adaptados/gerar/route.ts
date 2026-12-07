import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  PRIMARY_TEXT_MODEL,
  estimateGeminiCostUsd,
  generateAdaptedMaterialWithAI,
} from '@/lib/materiais-adaptados/aiService'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  const supabaseAdmin = getAdminClient()
  const start = Date.now()

  try {
    const body = await request.json()

    if (!body.disciplina || !body.conteudo || !body.serie) {
      return NextResponse.json(
        { error: 'Série, Disciplina e Conteúdo são obrigatórios.' },
        { status: 400 }
      )
    }

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 55000)

    request.signal?.addEventListener('abort', () => controller.abort())

    let result
    try {
      result = await generateAdaptedMaterialWithAI({
        titulo: body.titulo,
        anoLetivo: String(body.anoLetivo || new Date().getFullYear()),
        segmento: String(body.segmento || ''),
        serie: String(body.serie),
        turma: String(body.turma || ''),
        disciplina: String(body.disciplina),
        bimestre: String(body.bimestre || ''),
        conteudo: String(body.conteudo),
        objetivosAprendizagem: Array.isArray(body.objetivosAprendizagem)
          ? body.objetivosAprendizagem
          : String(body.objetivosAprendizagem || '')
              .split('\n')
              .map(s => s.trim())
              .filter(Boolean),
        habilidadesBncc: Array.isArray(body.habilidadesBncc)
          ? body.habilidadesBncc
          : String(body.habilidadesBncc || '')
              .split(/[,;\n]/)
              .map(s => s.trim())
              .filter(Boolean),
        conhecimentosPrevios: String(body.conhecimentosPrevios || ''),
        tipoMaterial: body.tipoMaterial || 'atividade_individual',
        tiposQuestoesCombinados: Array.isArray(body.tiposQuestoesCombinados)
          ? body.tiposQuestoesCombinados
          : ['discursiva'],
        nivelAdaptacao: body.nivelAdaptacao || 'nivel_1_leve',
        quantidadeQuestoes: Math.min(20, Math.max(1, Number(body.quantidadeQuestoes || 5))),
        perfilPedagogico: body.perfilPedagogico || null,
        configVisual: body.configVisual,
        allowAiImages: Boolean(body.allowAiImages),
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timeoutId)
    }

    // Salvar perfil pedagógico se fornecido e ainda não tiver ID
    let perfilId = body.perfilPedagogico?.id || null
    if (!perfilId && body.perfilPedagogico && (body.idAluno || body.perfilPedagogico.condicoes?.length > 0)) {
      const { data: savedPerfil } = await supabaseAdmin
        .from('materiais_adaptados_perfis')
        .insert({
          id_aluno: body.idAluno || null,
          condicoes: body.perfilPedagogico.condicoes || [],
          nivel_aprendizagem: body.perfilPedagogico.nivel_aprendizagem || 'em_desenvolvimento',
          capacidade_leitura: body.perfilPedagogico.capacidade_leitura || 'adequada',
          capacidade_escrita: body.perfilPedagogico.capacidade_escrita || 'adequada',
          capacidade_interpretacao: body.perfilPedagogico.capacidade_interpretacao || 'adequada',
          raciocinio_matematico: body.perfilPedagogico.raciocinio_matematico || 'adequado',
          coordenacao_motora: body.perfilPedagogico.coordenacao_motora || 'adequada',
          nivel_autonomia: body.perfilPedagogico.nivel_autonomia || 'parcial',
          interesses: body.perfilPedagogico.interesses || '',
          dificuldades_especificas: body.perfilPedagogico.dificuldades_especificas || '',
          recomendacoes_pedagogicas: body.perfilPedagogico.recomendacoes_pedagogicas || '',
          observacoes_adicionais: body.perfilPedagogico.observacoes_adicionais || '',
          pei_referencia: body.perfilPedagogico.pei_referencia || null,
          criado_por: dbUser.id,
        })
        .select('id')
        .single()
      perfilId = savedPerfil?.id || null
    }

    // Persistir rascunho no banco para recuperação de sessão
    const { data: created, error: createErr } = await supabaseAdmin
      .from('materiais_adaptados')
      .insert({
        titulo: result.conteudoEstruturado.titulo,
        subtitulo: result.conteudoEstruturado.subtitulo || '',
        ano_letivo: String(body.anoLetivo || new Date().getFullYear()),
        segmento: String(body.segmento || ''),
        serie: String(body.serie),
        turma: String(body.turma || ''),
        disciplina: String(body.disciplina),
        bimestre: String(body.bimestre || ''),
        conteudo: String(body.conteudo),
        objetivos_aprendizagem: body.objetivosAprendizagem || [],
        habilidades_bncc: body.habilidadesBncc || [],
        conhecimentos_previos: String(body.conhecimentosPrevios || ''),
        tipo_material: body.tipoMaterial || 'atividade_individual',
        tipos_questoes_combinados: body.tiposQuestoesCombinados || [],
        nivel_adaptacao: body.nivelAdaptacao || 'nivel_1_leve',
        status: 'rascunho',
        id_aluno: body.idAluno || null,
        aluno_nome_cache: body.alunoNome || null,
        id_perfil_pedagogico: perfilId,
        id_professor: dbUser.id,
        professor_nome: dbUser.nome || 'Professor(a)',
        config_visual: body.configVisual,
        conteudo_estruturado: result.conteudoEstruturado,
        origem_tipo: 'zero',
        versao_atual: 1,
      })
      .select()
      .single()

    if (createErr || !created) {
      throw new Error(createErr?.message || 'Erro ao salvar material gerado.')
    }

    await Promise.all([
      supabaseAdmin.from('materiais_adaptados_gabaritos').upsert({
        id_material: created.id,
        respostas_completas: result.gabarito.respostasCompletas,
        objetivos_por_atividade: result.gabarito.objetivosPorAtividade,
        habilidades_trabalhadas: result.gabarito.habilidadesTrabalhadas,
        orientacoes_aplicacao: result.gabarito.orientacoesAplicacao,
        sugestoes_mediacao: result.gabarito.sugestoesMediacao,
        criterios_avaliacao: result.gabarito.criteriosAvaliacao,
        recursos_complementares: result.gabarito.recursosComplementares,
        acompanhamento_evolucao: result.gabarito.acompanhamentoEvolucao,
      }),
      supabaseAdmin.from('materiais_adaptados_versoes').insert({
        id_material: created.id,
        versao: 1,
        snapshot: {
          config_visual: created.config_visual,
          conteudo_estruturado: created.conteudo_estruturado,
        },
        resumo_alteracao: 'Geração inicial por IA',
        alterado_por: dbUser.id,
        alterado_por_nome: dbUser.nome || '',
      }),
      supabaseAdmin.from('materiais_adaptados_ia_logs').insert({
        id_material: created.id,
        usuario_id: dbUser.id,
        usuario_nome: dbUser.nome || '',
        acao: 'gerar_completo',
        modelo: PRIMARY_TEXT_MODEL,
        tokens_entrada: result.tokensEntrada,
        tokens_saida: result.tokensSaida,
        custo_estimado_usd: estimateGeminiCostUsd(result.tokensEntrada, result.tokensSaida),
        duracao_ms: result.duracaoMs,
        status: 'sucesso',
      }),
    ])

    return NextResponse.json({
      data: {
        ...created,
        gabarito: result.gabarito,
      },
    })
  } catch (err: any) {
    const isAborted = err?.name === 'AbortError' || String(err?.message || '').includes('cancelada')
    await supabaseAdmin.from('materiais_adaptados_ia_logs').insert({
      usuario_id: dbUser.id,
      usuario_nome: dbUser.nome || '',
      acao: 'gerar_completo',
      modelo: PRIMARY_TEXT_MODEL,
      duracao_ms: Date.now() - start,
      status: isAborted ? 'cancelado' : 'erro',
      erro_mensagem: err?.message || 'Erro desconhecido',
    })

    return NextResponse.json(
      { error: err?.message || 'Erro ao gerar material com IA.' },
      { status: isAborted ? 499 : 500 }
    )
  }
}

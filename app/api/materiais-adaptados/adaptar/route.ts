import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { adaptExistingMaterialWithAI, OpcaoAdaptacaoExistente } from '@/lib/materiais-adaptados/adaptService'
import { PRIMARY_TEXT_MODEL, estimateGeminiCostUsd } from '@/lib/materiais-adaptados/aiService'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  const supabaseAdmin = getAdminClient()
  const start = Date.now()

  try {
    const contentType = request.headers.get('content-type') || ''
    let body: any = {}
    let textoOriginal = ''
    let imagemBase64: { data: string; mimeType: string } | null = null
    let origemTipo = 'texto'
    let origemReferenciaId: string | null = null

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData()
      const file = formData.get('file') as File | null
      const metaRaw = formData.get('meta') as string | null
      body = metaRaw ? JSON.parse(metaRaw) : {}

      if (file) {
        const buffer = Buffer.from(await file.arrayBuffer())
        const fileName = file.name.toLowerCase()

        if (fileName.endsWith('.pdf') || file.type === 'application/pdf') {
          origemTipo = 'upload_pdf'
          const pdfParseModule: any = await import('pdf-parse')
          const pdfParse = pdfParseModule.default || pdfParseModule
          const parsed = await pdfParse(buffer)
          textoOriginal = parsed.text || ''
        } else if (fileName.endsWith('.docx') || file.type.includes('wordprocessingml')) {
          origemTipo = 'upload_docx'
          const mammoth = await import('mammoth')
          const result = await mammoth.extractRawText({ buffer })
          textoOriginal = result.value || ''
        } else if (file.type.startsWith('image/')) {
          origemTipo = 'upload_imagem'
          imagemBase64 = {
            data: buffer.toString('base64'),
            mimeType: file.type,
          }
          textoOriginal = body.textoAdicional || `Imagem importada: ${file.name}`
        } else {
          origemTipo = 'texto'
          textoOriginal = buffer.toString('utf-8')
        }
      }
    } else {
      body = await request.json()
      origemTipo = body.origemTipo || 'texto'
      origemReferenciaId = body.origemReferenciaId || null
      textoOriginal = body.textoOriginal || ''

      // Importar de Simulados / Provas / Banco de Questões existentes sem alterá-los
      if (origemTipo === 'simulado_existente' && origemReferenciaId) {
        const { data: questoes } = await supabaseAdmin
          .from('simulados_questoes')
          .select('id, enunciado, tipo_questao, simulados_alternativas(letra, texto, correta)')
          .eq('id_simulado', origemReferenciaId)
          .order('ordem', { ascending: true })

        if (questoes && questoes.length > 0) {
          textoOriginal = questoes
            .map((q: any, i: number) => {
              const alts = (q.simulados_alternativas || [])
                .map((a: any) => `  ${a.letra || ''}) ${a.texto}`)
                .join('\n')
              return `Questão ${i + 1}: ${String(q.enunciado || '').replace(/<[^>]+>/g, ' ')}\n${alts}`
            })
            .join('\n\n')
        } else {
          // Verificar em provas_upload / simulados_upload
          const { data: provaUpload } = await supabaseAdmin
            .from('provas_upload')
            .select('id, titulo, disciplina, arquivo_url')
            .eq('id', origemReferenciaId)
            .maybeSingle()
          if (provaUpload) {
            textoOriginal = `${provaUpload.titulo} (${provaUpload.disciplina})\n${body.textoOriginal || ''}`
          }
        }
      } else if (origemTipo === 'banco_questoes' && Array.isArray(body.questoesIds) && body.questoesIds.length > 0) {
        const { data: questoes } = await supabaseAdmin
          .from('simulados_questoes')
          .select('id, enunciado, simulados_alternativas(letra, texto)')
          .in('id', body.questoesIds)

        if (questoes) {
          textoOriginal = questoes
            .map((q: any, i: number) => {
              const alts = (q.simulados_alternativas || [])
                .map((a: any) => `  ${a.letra || ''}) ${a.texto}`)
                .join('\n')
              return `Questão ${i + 1}: ${String(q.enunciado || '').replace(/<[^>]+>/g, ' ')}\n${alts}`
            })
            .join('\n\n')
        }
      }
    }

    if (!textoOriginal.trim() && !imagemBase64) {
      return NextResponse.json(
        { error: 'Forneça um arquivo (PDF, DOCX, imagem), texto ou selecione uma avaliação existente.' },
        { status: 400 }
      )
    }

    const opcoesAdaptacao: OpcaoAdaptacaoExistente[] =
      Array.isArray(body.opcoesAdaptacao) && body.opcoesAdaptacao.length > 0
        ? body.opcoesAdaptacao
        : ['material_completo']

    const result = await adaptExistingMaterialWithAI({
      textoOriginal,
      imagemBase64,
      opcoesAdaptacao,
      disciplina: String(body.disciplina || 'Geral'),
      serie: String(body.serie || ''),
      segmento: String(body.segmento || ''),
      nivelAdaptacao: body.nivelAdaptacao || 'nivel_2_moderado',
      perfilPedagogico: body.perfilPedagogico || null,
      configVisual: body.configVisual,
      questoesEspecificasIndices: body.questoesEspecificasIndices,
    })

    const conteudoOriginalPreservado = {
      texto: textoOriginal.slice(0, 20000),
      resumo: result.resumoOriginalIdentificado,
      origemTipo,
      origemReferenciaId,
    }

    const { data: created, error: createErr } = await supabaseAdmin
      .from('materiais_adaptados')
      .insert({
        titulo: `${result.conteudoEstruturado.titulo} (Adaptado)`,
        subtitulo: result.conteudoEstruturado.subtitulo || '',
        ano_letivo: String(body.anoLetivo || new Date().getFullYear()),
        segmento: String(body.segmento || ''),
        serie: String(body.serie || ''),
        turma: String(body.turma || ''),
        disciplina: String(body.disciplina || 'Geral'),
        bimestre: String(body.bimestre || ''),
        conteudo: String(body.conteudo || 'Material adaptado de avaliação existente'),
        tipo_material: body.tipoMaterial || 'avaliacao_adaptada',
        nivel_adaptacao: body.nivelAdaptacao || 'nivel_2_moderado',
        status: 'rascunho',
        id_aluno: body.idAluno || null,
        aluno_nome_cache: body.alunoNome || null,
        id_professor: dbUser.id,
        professor_nome: dbUser.nome || 'Professor(a)',
        config_visual: body.configVisual,
        conteudo_estruturado: result.conteudoEstruturado,
        origem_tipo: origemTipo,
        origem_referencia_id: origemReferenciaId,
        conteudo_original: conteudoOriginalPreservado,
        versao_atual: 1,
      })
      .select()
      .single()

    if (createErr || !created) {
      throw new Error(createErr?.message || 'Erro ao salvar material adaptado.')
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
      supabaseAdmin.from('materiais_adaptados_ia_logs').insert({
        id_material: created.id,
        usuario_id: dbUser.id,
        usuario_nome: dbUser.nome || '',
        acao: 'adaptar_existente',
        modelo: PRIMARY_TEXT_MODEL,
        tokens_entrada: result.tokensEntrada,
        tokens_saida: result.tokensSaida,
        custo_estimado_usd: estimateGeminiCostUsd(result.tokensEntrada, result.tokensSaida),
        duracao_ms: Date.now() - start,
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
    console.error('[API materiais-adaptados/adaptar POST]', err)
    await supabaseAdmin.from('materiais_adaptados_ia_logs').insert({
      usuario_id: dbUser.id,
      usuario_nome: dbUser.nome || '',
      acao: 'adaptar_existente',
      modelo: PRIMARY_TEXT_MODEL,
      duracao_ms: Date.now() - start,
      status: 'erro',
      erro_mensagem: err?.message || 'Erro na adaptação',
    })
    return NextResponse.json({ error: err?.message || 'Erro ao adaptar material.' }, { status: 500 })
  }
}

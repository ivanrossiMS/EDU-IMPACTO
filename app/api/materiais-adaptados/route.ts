import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { classifyStaffTier } from '@/lib/materiais-adaptados/permissions'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { dbUser, perfil, cargo, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  try {
    const url = new URL(request.url)
    const tab = url.searchParams.get('tab') || 'meus' // meus | biblioteca | aluno
    const page = Math.max(1, Number(url.searchParams.get('page') || 1))
    const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get('pageSize') || 18)))
    const from = (page - 1) * pageSize
    const to = from + pageSize - 1

    const search = (url.searchParams.get('search') || '').trim()
    const anoLetivo = url.searchParams.get('anoLetivo') || ''
    const segmento = url.searchParams.get('segmento') || ''
    const serie = url.searchParams.get('serie') || ''
    const disciplina = url.searchParams.get('disciplina') || ''
    const bimestre = url.searchParams.get('bimestre') || ''
    const nivel = url.searchParams.get('nivel') || ''
    const tipo = url.searchParams.get('tipo') || ''
    const status = url.searchParams.get('status') || ''
    const professor = url.searchParams.get('professor') || ''
    const alunoId = url.searchParams.get('alunoId') || ''

    const tier = classifyStaffTier(perfil, cargo)
    const supabaseAdmin = getAdminClient()

    // Evitar carregar conteudo_estruturado e imagens pesadas na listagem inicial
    let query = supabaseAdmin
      .from('materiais_adaptados')
      .select(
        `id, titulo, subtitulo, ano_letivo, segmento, serie, turma, disciplina, bimestre,
         conteudo, tipo_material, nivel_adaptacao, status, id_aluno, aluno_nome_cache,
         id_professor, professor_nome, versao_atual, eh_modelo, eh_anonimizado,
         compartilhado_biblioteca, favorito_por, origem_tipo, parecer_revisao,
         aprovado_em, created_at, updated_at`,
        { count: 'exact' }
      )
      .order('updated_at', { ascending: false })

    if (tab === 'meus') {
      query = query.eq('id_professor', dbUser.id)
    } else if (tab === 'biblioteca') {
      if (tier === 'professor') {
        query = query.or(
          `id_professor.eq.${dbUser.id},and(status.eq.aprovado,compartilhado_biblioteca.eq.true),and(status.eq.aprovado,eh_anonimizado.eq.true)`
        )
      } else {
        query = query.or('compartilhado_biblioteca.eq.true,status.eq.aprovado,status.eq.aguardando_revisao')
      }
    } else if (tab === 'aluno') {
      query = query.not('id_aluno', 'is', null)
      if (tier === 'professor') {
        query = query.eq('id_professor', dbUser.id)
      }
      if (alunoId) {
        query = query.eq('id_aluno', alunoId)
      }
    }

    if (anoLetivo) query = query.eq('ano_letivo', anoLetivo)
    if (segmento) query = query.eq('segmento', segmento)
    if (serie) query = query.eq('serie', serie)
    if (disciplina) query = query.eq('disciplina', disciplina)
    if (bimestre) query = query.eq('bimestre', bimestre)
    if (nivel) query = query.eq('nivel_adaptacao', nivel)
    if (tipo) query = query.eq('tipo_material', tipo)
    if (status) query = query.eq('status', status)
    if (professor) query = query.ilike('professor_nome', `%${professor}%`)
    if (search) {
      query = query.or(`titulo.ilike.%${search}%,conteudo.ilike.%${search}%,disciplina.ilike.%${search}%`)
    }

    const { data, error, count } = await query.range(from, to)

    if (error) {
      console.error('[API materiais-adaptados GET]', error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({
      data: data || [],
      pagination: {
        page,
        pageSize,
        total: count || 0,
        totalPages: Math.max(1, Math.ceil((count || 0) / pageSize)),
      },
    })
  } catch (err: any) {
    console.error('[API materiais-adaptados GET] erro:', err)
    return NextResponse.json({ error: err.message || 'Erro interno' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  try {
    const body = await request.json()
    const supabaseAdmin = getAdminClient()

    const payload = {
      titulo: String(body.titulo || 'Material Adaptado').trim(),
      subtitulo: String(body.subtitulo || ''),
      ano_letivo: String(body.ano_letivo || new Date().getFullYear()),
      segmento: String(body.segmento || ''),
      serie: String(body.serie || ''),
      turma: String(body.turma || ''),
      disciplina: String(body.disciplina || ''),
      bimestre: String(body.bimestre || ''),
      conteudo: String(body.conteudo || ''),
      objetivos_aprendizagem: body.objetivos_aprendizagem || [],
      habilidades_bncc: body.habilidades_bncc || [],
      conhecimentos_previos: String(body.conhecimentos_previos || ''),
      tipo_material: body.tipo_material || 'atividade_individual',
      tipos_questoes_combinados: body.tipos_questoes_combinados || [],
      nivel_adaptacao: body.nivel_adaptacao || 'nivel_1_leve',
      status: 'rascunho',
      id_aluno: body.id_aluno || null,
      aluno_nome_cache: body.aluno_nome_cache || null,
      id_perfil_pedagogico: body.id_perfil_pedagogico || null,
      id_professor: dbUser.id,
      professor_nome: dbUser.nome || 'Professor(a)',
      config_visual: body.config_visual || {},
      conteudo_estruturado: body.conteudo_estruturado || { titulo: body.titulo || '', paginas: [], questoes: [] },
      origem_tipo: body.origem_tipo || 'zero',
      origem_referencia_id: body.origem_referencia_id || null,
      conteudo_original: body.conteudo_original || null,
      versao_atual: 1,
      eh_modelo: Boolean(body.eh_modelo),
      eh_anonimizado: Boolean(body.eh_anonimizado),
      compartilhado_biblioteca: Boolean(body.compartilhado_biblioteca),
    }

    const { data: created, error } = await supabaseAdmin
      .from('materiais_adaptados')
      .insert(payload)
      .select()
      .single()

    if (error || !created) {
      throw new Error(error?.message || 'Falha ao salvar material adaptado.')
    }

    // Salvar gabarito separado se fornecido
    if (body.gabarito) {
      await supabaseAdmin.from('materiais_adaptados_gabaritos').upsert({
        id_material: created.id,
        respostas_completas: body.gabarito.respostasCompletas || [],
        objetivos_por_atividade: body.gabarito.objetivosPorAtividade || [],
        habilidades_trabalhadas: body.gabarito.habilidadesTrabalhadas || [],
        orientacoes_aplicacao: body.gabarito.orientacoesAplicacao || '',
        sugestoes_mediacao: body.gabarito.sugestoesMediacao || '',
        criterios_avaliacao: body.gabarito.criteriosAvaliacao || '',
        recursos_complementares: body.gabarito.recursosComplementares || '',
        acompanhamento_evolucao: body.gabarito.acompanhamentoEvolucao || '',
      })
    }

    // Registrar versão inicial e auditoria LGPD
    await Promise.all([
      supabaseAdmin.from('materiais_adaptados_versoes').insert({
        id_material: created.id,
        versao: 1,
        snapshot: {
          config_visual: created.config_visual,
          conteudo_estruturado: created.conteudo_estruturado,
        },
        resumo_alteracao: 'Versão inicial criada',
        alterado_por: dbUser.id,
        alterado_por_nome: dbUser.nome || '',
      }),
      supabaseAdmin.from('materiais_adaptados_historico_acessos').insert({
        id_material: created.id,
        id_perfil: created.id_perfil_pedagogico,
        usuario_id: dbUser.id,
        usuario_nome: dbUser.nome || '',
        acao: 'criar_material',
        detalhes: { origem_tipo: created.origem_tipo, nivel: created.nivel_adaptacao },
      }),
    ])

    return NextResponse.json({ data: created })
  } catch (err: any) {
    console.error('[API materiais-adaptados POST]', err)
    return NextResponse.json({ error: err.message || 'Erro ao criar material' }, { status: 500 })
  }
}

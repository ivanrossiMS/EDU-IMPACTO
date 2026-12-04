import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server/authGuard'
import { createClient } from '@supabase/supabase-js'
import { ControliDClient } from '@/lib/controlid'
import { resolveStudentAutorizadoSairSozinho, isExitBlockingDevice } from '@/lib/portariaUtils'
import { recordPortariaMovimentacao, resolveActorFromUser } from '@/lib/server/portariaMovimentacoesLogger'
import { applyPortariaPhotoOutcomeToStudent } from '@/lib/server/portariaFotoStatusSync'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

/**
 * POST /api/portaria/sync
 * Sincroniza um ou todos os alunos ativos com um dispositivo iDFace.
 * Body: { dispositivo_id, aluno_id? (opcional, se omitido sincroniza todos) }
 */
export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth()
  if (errorResponse) return errorResponse

  try {
    const body = await req.json()
    const { dispositivo_id, aluno_id } = body

    if (!dispositivo_id) {
      return NextResponse.json({ error: 'dispositivo_id obrigatório' }, { status: 400 })
    }

    // Buscar dispositivo
    const { data: device, error: devErr } = await supabase
      .from('portaria_dispositivos')
      .select('*')
      .eq('id', dispositivo_id)
      .single()

    if (devErr || !device) {
      return NextResponse.json({ error: 'Dispositivo não encontrado' }, { status: 404 })
    }

    if (!device.ip) {
      return NextResponse.json({ error: 'IP do dispositivo não configurado' }, { status: 400 })
    }

    // Buscar alunos
    let alunosQuery = supabase
      .from('alunos')
      .select('id, nome, matricula, foto, status, dados')
      .or('status.neq.inativo,status.is.null')

    if (aluno_id) {
      alunosQuery = alunosQuery.eq('id', aluno_id)
    }

    const [{ data: alunos, error: alunoErr }, { data: configRow }] = await Promise.all([
      alunosQuery,
      supabase.from('configuracoes').select('valor').eq('chave', 'portaria_config').maybeSingle(),
    ])
    if (alunoErr) throw alunoErr

    const bloquearSaidaAtivo = configRow?.valor?.bloquear_saida_nao_autorizados !== false

    if (!alunos || alunos.length === 0) {
      return NextResponse.json({ error: 'Nenhum aluno ativo encontrado' }, { status: 404 })
    }

    // Inicializar client iDFace
    const client = new ControliDClient({
      ip: device.ip,
      port: device.porta || 443,
      login: (device.configuracao as any)?.login || 'admin',
      password: (device.configuracao as any)?.password || 'admin',
    })

    let exitBlockGroupId: number | null = null
    if (isExitBlockingDevice(device)) {
      try {
        const exitCfg = await client.ensureExitBlockingRuleConfigured()
        if (exitCfg.configured && exitCfg.groupId) {
          exitBlockGroupId = exitCfg.groupId
        }
      } catch (exitErr: any) {
        console.warn('[Portaria Sync] Regra de saída falhou:', exitErr.message)
      }
    }

    const results: any[] = []

    for (const aluno of alunos) {
      const codigo = aluno.matricula
      if (!codigo) {
        results.push({ aluno_id: aluno.id, nome: aluno.nome, status: 'erro', erro: 'Sem código' })
        continue
      }

      const numericId = parseInt(codigo.replace(/\D/g, ''), 10)
      if (isNaN(numericId) || numericId <= 0) {
        results.push({ aluno_id: aluno.id, nome: aluno.nome, status: 'erro', erro: 'Código inválido' })
        continue
      }

      try {
        // Criar/atualizar usuário no iDFace
        await client.createUser(numericId, aluno.nome, codigo)
        await client.ensureUserDefaultGroup(numericId, 1)

        if (exitBlockGroupId) {
          const autorizado = resolveStudentAutorizadoSairSozinho(aluno, (aluno as any).dados)
          const deveBloquear = bloquearSaidaAtivo && !autorizado
          await client.syncStudentExitBlockGroup(numericId, deveBloquear, exitBlockGroupId).catch(() => {})
        }

        let fotoEnviada = false
        let fotoErroDetalhe = ''

        // Enviar foto se existir
        if (aluno.foto && typeof aluno.foto === 'string' && aluno.foto.length > 50) {
          try {
            await client.setUserImage(numericId, aluno.foto)
            fotoEnviada = true
          } catch (photoErr: any) {
            // Foto falhou mas o usuário foi criado — preservar detalhe da recusa
            fotoErroDetalhe = String(photoErr?.message || 'Falha ao enviar biometria facial para a catraca')
            console.warn(`Foto falhou para ${aluno.nome}: ${fotoErroDetalhe}`)
          }
        }

        // Atualizar registro de sync
        const syncNow = new Date().toISOString()
        await supabase.from('portaria_sync').upsert({
          aluno_id: aluno.id,
          dispositivo_id,
          status: 'sincronizado',
          ultima_sync: syncNow,
          foto_enviada: fotoEnviada,
          erro_detalhe: fotoErroDetalhe,
          updated_at: syncNow,
        }, { onConflict: 'aluno_id,dispositivo_id' })

        if (aluno.foto && typeof aluno.foto === 'string' && aluno.foto.length > 50) {
          await applyPortariaPhotoOutcomeToStudent({
            alunoId: aluno.id,
            fotoEnviada,
            erroDetalhe: fotoErroDetalhe || null,
            dispositivoId: dispositivo_id,
            dispositivoNome: device.nome,
            dispositivoIp: device.ip,
            atualizadoEm: syncNow,
          })
        }

        results.push({ aluno_id: aluno.id, nome: aluno.nome, status: 'sucesso', foto: fotoEnviada, fotoErro: fotoErroDetalhe || null })
      } catch (err: any) {
        // Registrar falha
        await supabase.from('portaria_sync').upsert({
          aluno_id: aluno.id,
          dispositivo_id,
          status: 'erro',
          erro_detalhe: err.message,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'aluno_id,dispositivo_id' })

        results.push({ aluno_id: aluno.id, nome: aluno.nome, status: 'erro', erro: err.message })
      }
    }

    // Atualizar status do dispositivo
    await supabase.from('portaria_dispositivos').update({
      status: 'online',
      ultima_comunicacao: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('id', dispositivo_id)

    const successCount = results.filter(r => r.status === 'sucesso').length
    const errorCount = results.filter(r => r.status === 'erro').length
    const { atorNome, atorPerfil } = await resolveActorFromUser(user)
    const singleStudent = aluno_id && alunos.length === 1 ? alunos[0] : null

    await recordPortariaMovimentacao({
      direcao: 'erp_para_catraca',
      categoria: 'cadastro_aluno',
      acao: singleStudent ? 'SYNC_ALUNO_INDIVIDUAL' : 'SYNC_LOTE_DISPOSITIVO',
      titulo: singleStudent
        ? `Sincronização individual de ${singleStudent.nome} → ${device.nome}`
        : `Sincronização manual para ${device.nome} (${successCount}/${results.length})`,
      descricao: singleStudent
        ? `Aluno ${singleStudent.nome} (Matrícula ${singleStudent.matricula || '—'}) enviado para "${device.nome}": ${successCount > 0 ? 'sucesso' : results[0]?.erro || 'falha'}.`
        : `Envio para "${device.nome}" (${device.ip}): ${successCount} sucesso(s), ${errorCount} erro(s) de ${results.length} aluno(s).`,
      status: errorCount > 0 && successCount === 0 ? 'erro' : errorCount > 0 ? 'aviso' : 'sucesso',
      origem: 'web_erp',
      atorNome,
      atorPerfil,
      dispositivoId: device.id,
      dispositivoNome: device.nome,
      dispositivoIp: device.ip,
      alunoId: singleStudent ? singleStudent.id : null,
      alunoNome: singleStudent ? singleStudent.nome : null,
      numericId: singleStudent?.matricula || null,
      detalhes: {
        total: results.length,
        sucesso: successCount,
        erros: errorCount,
        resultadosAmostra: results.slice(0, 20),
      },
    })

    return NextResponse.json({
      total: results.length,
      sucesso: successCount,
      erros: errorCount,
      resultados: results,
    })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

/** GET: buscar status de sync de alunos com dispositivo */
export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth()
  if (errorResponse) return errorResponse

  try {
    const url = new URL(req.url)
    const dispositivo_id = url.searchParams.get('dispositivo_id')

    let query = supabase
      .from('portaria_sync')
      .select('*')
      .order('updated_at', { ascending: false })

    if (dispositivo_id) query = query.eq('dispositivo_id', dispositivo_id)

    const { data, error } = await query
    if (error) throw error

    return NextResponse.json({ data })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

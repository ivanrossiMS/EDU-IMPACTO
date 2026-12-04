import { createClient } from '@supabase/supabase-js'
import { ControliDClient } from '@/lib/controlid'
import { isValidStudentPhoto } from '@/lib/utils'
import { resolveStudentAutorizadoSairSozinho, isExitBlockingDevice } from '@/lib/portariaUtils'
import { recordPortariaMovimentacao } from '@/lib/server/portariaMovimentacoesLogger'
import { applyPortariaPhotoOutcomeToStudent } from '@/lib/server/portariaFotoStatusSync'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

/**
 * Sincroniza as alterações de um aluno em segundo plano com todas as catracas iDFace online.
 * Com base nas regras ativas de "Configurações da Portaria".
 */
export async function syncStudentToDevices(studentId: string, actionType: 'create' | 'update' | 'delete') {
  try {
    console.log(`[Portaria Sync] Iniciando tarefa para Aluno: ${studentId}, Ação: ${actionType}`)

    // 1. Buscar configurações ativas da portaria
    const { data: configRes } = await supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'portaria_config')
      .maybeSingle()

    const config = configRes?.valor || {}

    // Respeitar os toggles da página de configurações
    if (actionType === 'create' && config.sync_automatica_novos_alunos === false) {
      console.log('[Portaria Sync] Cadastro automático de novos alunos desativado nas configurações. Ignorando.')
      return
    }

    // 2. Buscar todos os dispositivos iDFace cadastrados
    const { data: devices } = await supabase
      .from('portaria_dispositivos')
      .select('*')

    if (!devices || devices.length === 0) {
      console.log('[Portaria Sync] Nenhum dispositivo iDFace cadastrado para sincronizar.')
      return
    }

    // ─── CASO: DELEÇÃO ──────────────────────────────────────────────────────────
    if (actionType === 'delete') {
      if (config.remover_inativos_automaticamente === false) {
        console.log('[Portaria Sync] Remoção automática desativada nas configurações. Ignorando.')
        return
      }

      const numericId = parseInt(studentId.replace(/\D/g, ''), 10)
      if (isNaN(numericId)) return

      const deleteResults: Array<{ id: string; dispositivo: string; ip: string; status: string; erro?: string }> = []

      await Promise.allSettled(devices.map(async (dev) => {
        // Marcar como pendente para este leitor
        await supabase.from('portaria_sync').upsert({
          aluno_id: studentId,
          dispositivo_id: dev.id,
          status: 'pendente',
          erro_detalhe: 'Remoção de inativo pendente de envio para o leitor',
          updated_at: new Date().toISOString()
        }, { onConflict: 'aluno_id,dispositivo_id' })

        try {
          const client = new ControliDClient({
            ip: dev.ip,
            port: dev.porta || 80,
            login: dev.configuracao?.login || 'admin',
            password: dev.configuracao?.password || 'Pass1081$'
          })

          await client.deleteUser(numericId)
          console.log(`✅ [Portaria Sync] Removido ID ${numericId} do leitor "${dev.nome}"`)
          
          await supabase.from('portaria_sync').upsert({
            aluno_id: studentId,
            dispositivo_id: dev.id,
            status: 'sincronizado',
            ultima_sync: new Date().toISOString(),
            erro_detalhe: '',
            updated_at: new Date().toISOString()
          }, { onConflict: 'aluno_id,dispositivo_id' })

          deleteResults.push({ id: dev.id, dispositivo: dev.nome, ip: dev.ip, status: 'removido_direto' })
        } catch (err: any) {
          console.log(`ℹ️ [Portaria Sync] Enfileirado para envio local no leitor "${dev.nome}": ${err.message}`)
          deleteResults.push({ id: dev.id, dispositivo: dev.nome, ip: dev.ip, status: 'enfileirado_daemon', erro: err?.message })
        }
      }))

      const directOk = deleteResults.filter(r => r.status === 'removido_direto').length
      await recordPortariaMovimentacao({
        direcao: 'erp_para_catraca',
        categoria: 'exclusao_aluno',
        acao: directOk > 0 ? 'EXCLUIR_ALUNO_CATRACA' : 'ENFILEIRAR_EXCLUSAO_ALUNO',
        titulo: `Exclusão de aluno (ID ${numericId}) nas catracas`,
        descricao: directOk === devices.length
          ? `Aluno ID ${numericId} removido diretamente de ${directOk} catraca(s).`
          : `Exclusão de aluno ID ${numericId}: ${directOk} direta(s) e ${devices.length - directOk} enfileirada(s) para o daemon local.`,
        status: directOk > 0 ? 'sucesso' : 'aviso',
        origem: 'api_sync',
        alunoId: studentId,
        numericId,
        dispositivosAlvo: deleteResults.map(r => ({
          id: r.id,
          nome: r.dispositivo,
          ip: r.ip,
          status: r.status,
          detalhe: r.erro || null,
        })),
        detalhes: { acaoOriginal: actionType, dispositivos: deleteResults },
      })
      return
    }

    const studentStr = String(studentId || '').trim()
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studentStr)
    const orConds = [`matricula.eq.${studentStr}`]
    if (isUuid) orConds.push(`id.eq.${studentStr}`)

    const { data: student } = await supabase
      .from('alunos')
      .select('id, nome, matricula, foto, status, dados')
      .or(orConds.join(','))
      .maybeSingle()

    if (!student) {
      console.log(`[Portaria Sync] Aluno ${studentId} não encontrado no banco.`)
      return
    }

    const statusLower = (student.status || '').toLowerCase()
    const isStudentActive = statusLower !== 'inativo' && statusLower !== 'cancelado' && statusLower !== 'transferido'

    // Se o aluno foi alterado para inativo, e a remoção automática está ativa: exclui do leitor
    if (!isStudentActive) {
      if (config.remover_inativos_automaticamente !== false) {
        console.log(`[Portaria Sync] Aluno ${student.nome} está inativo (${student.status}). Removendo do hardware.`)
        await syncStudentToDevices(studentId, 'delete')
      }
      return
    }

    const codigo = student.matricula || student.dados?.codigo || student.id
    if (!codigo) {
      console.log(`[Portaria Sync] Aluno ${student.nome} está sem número de matrícula. Sincronização cancelada.`)
      return
    }

    const numericId = parseInt(codigo.replace(/\D/g, ''), 10)
    if (isNaN(numericId)) {
      console.log(`[Portaria Sync] Matrícula "${codigo}" não pôde ser convertida para ID numérico.`)
      return
    }

    const hasValidPhoto = isValidStudentPhoto(student.foto)
    const autorizadoSairSozinho = resolveStudentAutorizadoSairSozinho(student, student.dados)
    const bloquearSaidaAtivo = config.bloquear_saida_nao_autorizados !== false
    const deveBloquearSaida = bloquearSaidaAtivo && !autorizadoSairSozinho
    const targetName = String(student.nome || `Aluno ${numericId}`).slice(0, 30)
    const nowIso = new Date().toISOString()

    // 1. Enfileirar imediatamente em lote como 'pendente' no banco online
    // (garante persistência antes de qualquer tentativa direta em LAN / timeout serverless)
    await supabase.from('portaria_sync').upsert(
      devices.map((dev) => ({
        aluno_id: student.id,
        dispositivo_id: dev.id,
        status: 'pendente',
        foto_enviada: false,
        erro_detalhe: 'Aguardando sincronização com a catraca local',
        updated_at: nowIso,
      })),
      { onConflict: 'aluno_id,dispositivo_id' }
    )

    const deviceResults: Array<{
      dispositivoId: string
      dispositivo: string
      ip: string
      status: 'sincronizado_direto' | 'pendente_fila'
      fotoEnviada?: boolean
      bloqueioSaidaAplicado?: boolean
      motivo?: string
    }> = []

    await Promise.allSettled(devices.map(async (dev) => {
      // 2. Tentar sincronização direta (se a catraca for diretamente acessível por IP/VPN)
      try {
        const client = new ControliDClient({
          ip: dev.ip,
          port: dev.porta || 80,
          login: dev.configuracao?.login || 'admin',
          password: dev.configuracao?.password || 'Pass1081$'
        })

        // Cadastrar/atualizar cadastro básico do usuário no leitor
        try {
          await client.createUser(numericId, targetName, codigo)
        } catch (createErr: any) {
          const createMsg = String(createErr?.message || '').toLowerCase()
          if (createMsg.includes('timed out') || createMsg.includes('abort') || createMsg.includes('auth error') || createMsg.includes('fetch failed')) {
            throw createErr
          }
          await client.updateUser(numericId, targetName)
        }
        await client.ensureUserDefaultGroup(numericId, 1)

        let bloqueioAplicado = false
        if (isExitBlockingDevice(dev)) {
          try {
            const exitCfg = await client.ensureExitBlockingRuleConfigured()
            if (exitCfg.configured && exitCfg.groupId) {
              await client.syncStudentExitBlockGroup(numericId, deveBloquearSaida, exitCfg.groupId)
              bloqueioAplicado = true
            }
          } catch (exitErr: any) {
            console.warn(`⚠️ [Portaria Sync Direto] Regra de saída falhou em "${dev.nome}":`, exitErr.message)
          }
        }
        console.log(`✅ [Portaria Sync Direto] Cadastro básico de "${student.nome}" enviado para "${dev.nome}"`)

        let fotoEnviada = false
        let fotoErroDetalhe = ''
        // Enviar/atualizar foto facial se a opção estiver ativa
        if (config.reenviar_foto_ao_atualizar !== false && hasValidPhoto) {
          try {
            await client.setUserImage(numericId, student.foto!)
            fotoEnviada = true
            console.log(`📸 [Portaria Sync Direto] Foto facial de "${student.nome}" enviada para "${dev.nome}"`)
          } catch (photoErr: any) {
            fotoErroDetalhe = String(photoErr?.message || 'Falha ao enviar biometria facial para a catraca')
            console.warn(`⚠️ [Portaria Sync Direto] Foto falhou para "${student.nome}" em "${dev.nome}":`, fotoErroDetalhe)
          }
        }

        // Marcar como sincronizado com sucesso (preservando eventual recusa biométrica da foto)
        const syncUpdatedAt = new Date().toISOString()
        await supabase.from('portaria_sync').upsert({
          aluno_id: student.id,
          dispositivo_id: dev.id,
          status: 'sincronizado',
          ultima_sync: syncUpdatedAt,
          foto_enviada: fotoEnviada,
          erro_detalhe: fotoErroDetalhe,
          updated_at: syncUpdatedAt
        }, { onConflict: 'aluno_id,dispositivo_id' })

        if (hasValidPhoto && config.reenviar_foto_ao_atualizar !== false) {
          await applyPortariaPhotoOutcomeToStudent({
            alunoId: student.id,
            fotoEnviada,
            erroDetalhe: fotoErroDetalhe || null,
            dispositivoId: dev.id,
            dispositivoNome: dev.nome,
            dispositivoIp: dev.ip,
            atualizadoEm: syncUpdatedAt,
          })
        }

        deviceResults.push({
          dispositivoId: dev.id,
          dispositivo: dev.nome,
          ip: dev.ip,
          status: 'sincronizado_direto',
          fotoEnviada,
          bloqueioSaidaAplicado: bloqueioAplicado,
        })

      } catch (err: any) {
        const rawErr = String(err?.message || 'Catraca em rede local (aguardando daemon)')
        const isLanTimeout = /timeout|abort|econnrefused|fetch failed|network/i.test(rawErr)
        const isPrivateIp = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(String(dev.ip || '').trim())
        const motivoLegivel =
          isLanTimeout && isPrivateIp
            ? `Servidor sem alcance direto à rede local (${dev.ip}) — aguardando daemon local Sincronizar_Catraca.py (${rawErr})`
            : rawErr
        console.log(`ℹ️ [Portaria Sync Queue] Aluno "${student.nome}" retido na fila online (Pendente para "${dev.nome}"): ${rawErr}`)
        deviceResults.push({
          dispositivoId: dev.id,
          dispositivo: dev.nome,
          ip: dev.ip,
          status: 'pendente_fila',
          motivo: motivoLegivel,
        })
      }
    }))

    const diretos = deviceResults.filter(r => r.status === 'sincronizado_direto').length
    const pendentes = deviceResults.filter(r => r.status === 'pendente_fila').length
    await recordPortariaMovimentacao({
      direcao: 'erp_para_catraca',
      categoria: 'cadastro_aluno',
      acao: actionType === 'create' ? 'CADASTRAR_ALUNO_CATRACA' : 'ATUALIZAR_ALUNO_CATRACA',
      titulo: `${actionType === 'create' ? 'Cadastro' : 'Atualização'} de aluno enviado para catracas`,
      descricao: `Aluno ${student.nome} (Matrícula/ID ${numericId}): ${diretos} catraca(s) gravada(s) diretamente, ${pendentes} enfileirada(s) para o daemon local.${hasValidPhoto ? ' Foto facial incluída.' : ' Sem foto facial válida.'}`,
      status: diretos > 0 ? 'sucesso' : 'aviso',
      origem: 'api_sync',
      alunoId: student.id,
      alunoNome: student.nome,
      numericId,
      dispositivosAlvo: deviceResults.map(r => ({
        id: r.dispositivoId,
        nome: r.dispositivo,
        ip: r.ip,
        status: r.status,
        detalhe: r.motivo || (r.fotoEnviada ? 'Cadastro e foto gravados' : null),
      })),
      detalhes: {
        acaoOriginal: actionType,
        hasValidPhoto,
        autorizadoSairSozinho,
        deveBloquearSaida,
        dispositivos: deviceResults,
      },
    })
  } catch (err: any) {
    console.error('❌ [Portaria Sync General Error]', err.message)
  }
}

/**
 * Enfileira em lote alunos recém-importados ou alterados para sincronização local pelas catracas.
 */
export async function enqueueStudentsForPortariaSync(
  studentIds: string[],
  reason = 'Importação em lote de alunos'
): Promise<void> {
  try {
    const uniqueIds = Array.from(new Set((studentIds || []).map((id) => String(id || '').trim()).filter(Boolean)))
    if (uniqueIds.length === 0) return

    const { data: configRes } = await supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'portaria_config')
      .maybeSingle()

    const config = configRes?.valor || {}
    if (config.sync_automatica_novos_alunos === false) return

    const { data: devices } = await supabase
      .from('portaria_dispositivos')
      .select('id, nome, ip')

    if (!devices || devices.length === 0) return

    const nowIso = new Date().toISOString()
    const rows: Array<{
      aluno_id: string
      dispositivo_id: string
      status: string
      erro_detalhe: string
      updated_at: string
    }> = []

    for (const alunoId of uniqueIds) {
      for (const dev of devices) {
        rows.push({
          aluno_id: alunoId,
          dispositivo_id: dev.id,
          status: 'pendente',
          erro_detalhe: reason,
          updated_at: nowIso,
        })
      }
    }

    const chunkSize = 200
    for (let i = 0; i < rows.length; i += chunkSize) {
      await supabase
        .from('portaria_sync')
        .upsert(rows.slice(i, i + chunkSize), { onConflict: 'aluno_id,dispositivo_id' })
    }

    await recordPortariaMovimentacao({
      direcao: 'erp_para_catraca',
      categoria: 'fila_sincronizacao',
      acao: 'ENFILEIRAR_LOTE_ALUNOS',
      titulo: `Enfileiramento em lote (${uniqueIds.length} aluno(s))`,
      descricao: `${uniqueIds.length} aluno(s) enfileirados para ${devices.length} catraca(s) (${rows.length} operações). Motivo: ${reason}.`,
      status: 'sucesso',
      origem: 'api_sync',
      dispositivosAlvo: devices.map(d => ({
        id: d.id,
        nome: d.nome,
        ip: d.ip,
        status: 'enfileirado_daemon',
      })),
      detalhes: { totalAlunos: uniqueIds.length, totalDispositivos: devices.length, totalOperacoes: rows.length, reason },
    })
  } catch (err: any) {
    console.error('❌ [Portaria Batch Enqueue Error]', err?.message || err)
  }
}

/**
 * Sincroniza a foto cadastrada na catraca física de volta para o cadastro do aluno no ERP.
 * Disparado automaticamente quando um usuário cadastra/atualiza a face direto na catraca.
 */
export async function syncPhotoFromDeviceToStudent(userIdStr: string, deviceSerial?: string) {
  try {
    console.log(`[Portaria Webhook Image Sync] Sincronizando foto do ID do leitor: ${userIdStr}`)

    const numericId = parseInt(userIdStr.replace(/\D/g, ''), 10)
    if (isNaN(numericId)) return

    // 1. Resolver o leitor iDFace
    let device: any = null
    if (deviceSerial) {
      const { data: dev } = await supabase
        .from('portaria_dispositivos')
        .select('*')
        .eq('status', 'online')
        .or(`id.eq.${deviceSerial},nome.ilike.%${deviceSerial}%`)
        .limit(1)
        .maybeSingle()
      device = dev
    }

    if (!device) {
      const { data: firstDev } = await supabase
        .from('portaria_dispositivos')
        .select('*')
        .eq('status', 'online')
        .limit(1)
        .maybeSingle()
      device = firstDev
    }

    if (!device) {
      console.warn('[Portaria Webhook Image Sync] Nenhum leitor online encontrado para baixar a foto.')
      return
    }

    // 2. Inicializar cliente e baixar a foto
    const client = new ControliDClient({
      ip: device.ip,
      port: device.porta || 80,
      login: device.configuracao?.login || 'admin',
      password: device.configuracao?.password || 'admin'
    })

    const base64Image = await client.getUserImage(numericId)
    if (!base64Image || !isValidStudentPhoto(base64Image)) {
      console.log(`[Portaria Webhook Image Sync] Nenhuma foto válida encontrada na catraca para o ID ${numericId}`)
      return
    }


    // 3. Atualizar cadastro do aluno correspondente no banco (busca por matricula)
    const { data: student } = await supabase
      .from('alunos')
      .select('id, nome')
      .eq('matricula', userIdStr)
      .maybeSingle()

    if (!student) {
      console.warn(`[Portaria Webhook Image Sync] Aluno com matrícula "${userIdStr}" não encontrado no ERP.`)
      return
    }

    const { error: updateErr } = await supabase
      .from('alunos')
      .update({
        foto: base64Image,
        updated_at: new Date().toISOString()
      })
      .eq('id', student.id)

    if (updateErr) {
      console.error(`[Portaria Webhook Image Sync] Erro ao salvar foto no Supabase para ${student.nome}:`, updateErr.message)
      await recordPortariaMovimentacao({
        direcao: 'catraca_para_erp',
        categoria: 'foto_facial',
        acao: 'BAIXAR_FOTO_CATRACA',
        titulo: `Falha ao salvar foto da catraca no ERP`,
        descricao: `Foto capturada na catraca "${device.nome}" para ${student.nome} (ID ${numericId}), mas falhou ao gravar no banco: ${updateErr.message}`,
        status: 'erro',
        origem: 'webhook_catraca',
        dispositivoId: device.id,
        dispositivoNome: device.nome,
        dispositivoIp: device.ip,
        alunoId: student.id,
        alunoNome: student.nome,
        numericId,
      })
    } else {
      console.log(`✅ [Portaria Webhook Image Sync] Foto facial de "${student.nome}" sincronizada com sucesso do leitor para o ERP!`)
      await recordPortariaMovimentacao({
        direcao: 'catraca_para_erp',
        categoria: 'foto_facial',
        acao: 'BAIXAR_FOTO_CATRACA',
        titulo: `Foto facial sincronizada da catraca para o ERP`,
        descricao: `Foto facial cadastrada diretamente no leitor "${device.nome}" foi importada e salva no cadastro de ${student.nome} (ID ${numericId}).`,
        status: 'sucesso',
        origem: 'webhook_catraca',
        dispositivoId: device.id,
        dispositivoNome: device.nome,
        dispositivoIp: device.ip,
        alunoId: student.id,
        alunoNome: student.nome,
        numericId,
      })
    }
  } catch (err: any) {
    console.error('[Portaria Webhook Image Sync Error]', err.message)
  }
}

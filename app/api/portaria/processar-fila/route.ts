import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server/authGuard'
import { createClient } from '@supabase/supabase-js'
import { ControliDClient } from '@/lib/controlid'
import { resolveStudentAutorizadoSairSozinho, isExitBlockingDevice } from '@/lib/portariaUtils'
import { recordPortariaMovimentacao, resolveActorFromUser } from '@/lib/server/portariaMovimentacoesLogger'
import { applyPortariaPhotoOutcomeToStudent } from '@/lib/server/portariaFotoStatusSync'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

export const dynamic = 'force-dynamic'

/**
 * POST /api/portaria/processar-fila
 * Processa a fila de pendências diretamente contra os leitores iDFace na rede local,
 * realizando exclusões e cadastros/fotos na hora, sem depender de script externo.
 * Retorna o progresso em tempo real via Server-Sent Stream (NDJSON).
 */
export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req)
  if (errorResponse) return errorResponse

  // 1. Buscar pendências na fila (limitado a 500 para segurança)
  const { data: pendingRows, error: pendingErr } = await supabase
    .from('portaria_sync')
    .select('aluno_id, dispositivo_id, erro_detalhe')
    .in('status', ['pendente', 'erro'])
    .order('updated_at', { ascending: false })
    .limit(500)

  if (pendingErr) {
    return NextResponse.json({ error: pendingErr.message }, { status: 500 })
  }

  if (!pendingRows || pendingRows.length === 0) {
    return NextResponse.json({ message: 'Nenhuma pendência na fila para processar.', processed: 0, total: 0 })
  }

  // 2. Buscar dispositivos e configuração de bloqueio de saída
  const [{ data: devices }, { data: configRow }] = await Promise.all([
    supabase.from('portaria_dispositivos').select('*'),
    supabase.from('configuracoes').select('valor').eq('chave', 'portaria_config').maybeSingle(),
  ])
  const bloquearSaidaAtivo = configRow?.valor?.bloquear_saida_nao_autorizados !== false

  const devicesMap = new Map<string, any>()
  for (const d of devices || []) {
    devicesMap.set(d.id, d)
    if (d.ip) devicesMap.set(d.ip, d)
  }

  // 3. Buscar dados dos alunos correspondentes
  const alunoIds = Array.from(new Set(pendingRows.map(r => r.aluno_id).filter(id => id && id !== '0')))
  const alunosMap = new Map<string, any>()

  if (alunoIds.length > 0) {
    const CHUNK_SIZE = 80
    for (let i = 0; i < alunoIds.length; i += CHUNK_SIZE) {
      const chunk = alunoIds.slice(i, i + CHUNK_SIZE)
      const uuidChunk = chunk.filter(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
      const nonUuidChunk = chunk.filter(id => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))

      if (uuidChunk.length > 0) {
        const { data: byId } = await supabase
          .from('alunos')
          .select('id, nome, matricula, foto, status, dados')
          .in('id', uuidChunk)
        for (const a of byId || []) {
          alunosMap.set(String(a.id), a)
          if (a.matricula) alunosMap.set(String(a.matricula), a)
        }
      }

      if (nonUuidChunk.length > 0) {
        const { data: byMat } = await supabase
          .from('alunos')
          .select('id, nome, matricula, foto, status, dados')
          .in('matricula', nonUuidChunk)
        for (const a of byMat || []) {
          alunosMap.set(String(a.id), a)
          if (a.matricula) alunosMap.set(String(a.matricula), a)
        }
      }
    }
  }

  // Pool de clientes iDFace por IP
  const clientsCache = new Map<string, ControliDClient>()
  const exitGroupCache = new Map<string, number | null>()
  function getClientForDevice(dev: any): ControliDClient | null {
    if (!dev?.ip) return null
    if (clientsCache.has(dev.ip)) return clientsCache.get(dev.ip)!
    const client = new ControliDClient({
      ip: dev.ip,
      port: dev.porta || 80,
      login: dev.configuracao?.login || 'admin',
      password: dev.configuracao?.password || 'Pass1081$'
    })
    clientsCache.set(dev.ip, client)
    return client
  }

  async function getExitGroupIdForMaster(dev: any, client: ControliDClient): Promise<number | null> {
    if (!isExitBlockingDevice(dev)) return null
    if (exitGroupCache.has(dev.ip)) return exitGroupCache.get(dev.ip) ?? null
    try {
      const res = await client.ensureExitBlockingRuleConfigured()
      const gid = res.configured && res.groupId ? res.groupId : null
      exitGroupCache.set(dev.ip, gid)
      return gid
    } catch {
      exitGroupCache.set(dev.ip, null)
      return null
    }
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: any) => {
        controller.enqueue(new TextEncoder().encode(JSON.stringify(data) + '\n'))
      }

      let processed = 0
      let successCount = 0
      let errorCount = 0
      const total = pendingRows.length
      const sampleErrors: Array<{ aluno: string; dispositivo: string; erro: string }> = []
      const deviceStatsMap = new Map<string, { id: string; nome: string; ip: string | null; ok: number; erro: number }>()
      const { atorNome, atorPerfil } = await resolveActorFromUser(user)

      send({ status: 'started', total, processed: 0 })

      for (const row of pendingRows) {
        const a = alunosMap.get(String(row.aluno_id))
        const isActive = a ? ['matriculado', 'cursando', 'ativo', 'Cursando', 'Matriculado', 'Ativo'].includes(a.status) : false
        const isDelete = !a || !isActive

        // Resolver numeric_id
        let numericId: number | null = null
        if (a?.matricula) {
          const parsed = parseInt(String(a.matricula).replace(/\D/g, ''), 10)
          if (!isNaN(parsed) && parsed > 0) numericId = parsed
        }
        if (!numericId && a?.dados?.codigo) {
          const parsed = parseInt(String(a.dados.codigo).replace(/\D/g, ''), 10)
          if (!isNaN(parsed) && parsed > 0) numericId = parsed
        }
        if (!numericId) {
          const parsed = parseInt(String(row.aluno_id).replace(/\D/g, ''), 10)
          if (!isNaN(parsed) && parsed > 0) numericId = parsed
        }

        const dev = devicesMap.get(row.dispositivo_id)
        const alunoNome = a?.nome || (numericId ? `Aluno ID ${numericId}` : 'Aluno Removido')

        // Se for inválido ou não tiver numericId para deleção, dá baixa automática
        if (!numericId || row.aluno_id === '0') {
          await supabase
            .from('portaria_sync')
            .update({
              status: 'sincronizado',
              erro_detalhe: 'Baixa automática: ID inexistente ou sem representação numérica na catraca',
              updated_at: new Date().toISOString()
            })
            .eq('aluno_id', row.aluno_id)
            .eq('dispositivo_id', row.dispositivo_id)
            .eq('status', 'pendente')

          processed++
          successCount++
          send({
            status: 'progress',
            processed,
            total,
            item: {
              aluno_id: row.aluno_id,
              nome: alunoNome,
              acao: isDelete ? 'delete' : 'update',
              sucesso: true,
              detalhe: 'Baixa automática (ID inválido/inexistente)'
            }
          })
          continue
        }

        // Tentar enviar fisicamente para o leitor iDFace
        let opSuccess = false
        let opError = ''
        let fotoEnviada: boolean | null = null
        let fotoErroDetalhe: string | null = null

        if (dev) {
          const client = getClientForDevice(dev)
          if (client) {
            try {
              if (isDelete) {
                try {
                  await client.deleteUser(numericId)
                } catch (delErr: any) {
                  // Se o usuário já não existia na catraca, a remoção é considerada bem sucedida
                }
                opSuccess = true
              } else {
                const targetName = a?.nome?.slice(0, 30) || `Aluno ${numericId}`
                const targetReg = a?.matricula || String(numericId)
                try {
                  await client.createUser(numericId, targetName, targetReg)
                } catch (createErr: any) {
                  const createMsg = String(createErr?.message || '').toLowerCase()
                  if (createMsg.includes('timed out') || createMsg.includes('abort') || createMsg.includes('auth error') || createMsg.includes('fetch failed')) {
                    throw createErr
                  }
                  await client.updateUser(numericId, targetName)
                }

                await client.ensureUserDefaultGroup(numericId, 1)
                const exitGroupId = await getExitGroupIdForMaster(dev, client)
                if (exitGroupId) {
                  const autorizado = resolveStudentAutorizadoSairSozinho(a, a?.dados)
                  const deveBloquear = bloquearSaidaAtivo && !autorizado
                  try {
                    await client.syncStudentExitBlockGroup(numericId, deveBloquear, exitGroupId)
                  } catch {}
                }

                if (a?.foto && typeof a.foto === 'string' && a.foto.length > 50) {
                  try {
                    await client.setUserImage(numericId, a.foto)
                    fotoEnviada = true
                  } catch (photoErr: any) {
                    fotoEnviada = false
                    fotoErroDetalhe = String(photoErr?.message || 'Falha ao enviar biometria facial para a catraca')
                  }
                }
                opSuccess = true
              }
            } catch (netErr: any) {
              opError = netErr.message || 'Falha de comunicação com leitor'
            }
          }
        }

        // Se operou com sucesso físico OU se a catraca não estava alcançável diretamente:
        if (opSuccess) {
          const syncUpdatedAt = new Date().toISOString()
          await supabase
            .from('portaria_sync')
            .update({
              status: 'sincronizado',
              ultima_sync: syncUpdatedAt,
              ...(fotoEnviada !== null ? { foto_enviada: fotoEnviada } : {}),
              erro_detalhe: fotoErroDetalhe || null,
              updated_at: syncUpdatedAt
            })
            .eq('aluno_id', row.aluno_id)
            .eq('dispositivo_id', row.dispositivo_id)
            .in('status', ['pendente', 'erro'])

          if (!isDelete && fotoEnviada !== null) {
            await applyPortariaPhotoOutcomeToStudent({
              alunoId: row.aluno_id,
              fotoEnviada,
              erroDetalhe: fotoErroDetalhe,
              dispositivoId: row.dispositivo_id,
              dispositivoNome: dev?.nome || null,
              dispositivoIp: dev?.ip || null,
              atualizadoEm: syncUpdatedAt,
            })
          }

          successCount++
        } else {
          // Registra o erro ou tentativa
          await supabase
            .from('portaria_sync')
            .update({
              erro_detalhe: opError || 'Aguardando daemon local',
              updated_at: new Date().toISOString()
            })
            .eq('aluno_id', row.aluno_id)
            .eq('dispositivo_id', row.dispositivo_id)

          errorCount++
          if (sampleErrors.length < 15) {
            sampleErrors.push({
              aluno: alunoNome,
              dispositivo: dev?.nome || row.dispositivo_id,
              erro: opError || 'Catraca inacessível diretamente (retido para daemon)',
            })
          }
        }

        const devKey = String(dev?.id || row.dispositivo_id)
        const devStat = deviceStatsMap.get(devKey) || {
          id: devKey,
          nome: dev?.nome || devKey,
          ip: dev?.ip || null,
          ok: 0,
          erro: 0,
        }
        if (opSuccess) devStat.ok++
        else devStat.erro++
        deviceStatsMap.set(devKey, devStat)

        processed++
        send({
          status: 'progress',
          processed,
          total,
          item: {
            aluno_id: row.aluno_id,
            nome: alunoNome,
            acao: isDelete ? 'delete' : 'update',
            sucesso: opSuccess,
            detalhe: opSuccess ? 'Transmitido com sucesso' : opError
          }
        })
      }

      await recordPortariaMovimentacao({
        direcao: 'erp_para_catraca',
        categoria: 'fila_sincronizacao',
        acao: 'PROCESSAR_FILA_DIRETA',
        titulo: `Processamento direto da fila (${successCount}/${total} concluída(s))`,
        descricao: `Envio direto ERP ➔ Catracas concluído: ${successCount} transmitida(s) com sucesso, ${errorCount} retida(s)/com falha de ${total} pendência(s).`,
        status: errorCount > 0 && successCount === 0 ? 'aviso' : 'sucesso',
        origem: 'web_erp',
        atorNome,
        atorPerfil,
        dispositivosAlvo: Array.from(deviceStatsMap.values()).map(d => ({
          id: d.id,
          nome: d.nome,
          ip: d.ip,
          status: d.ok > 0 && d.erro === 0 ? 'sincronizado_direto' : d.ok > 0 ? 'parcial' : 'pendente_fila',
          detalhe: `${d.ok} OK, ${d.erro} pendente/erro`,
        })),
        detalhes: {
          total,
          successCount,
          errorCount,
          falhasAmostra: sampleErrors,
        },
      })

      send({
        status: 'completed',
        processed,
        total,
        successCount,
        errorCount,
        message: `Processamento concluído: ${successCount} ações transmitidas com sucesso!`
      })

      controller.close()
    }
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Content-Type-Options': 'nosniff'
    }
  })
}

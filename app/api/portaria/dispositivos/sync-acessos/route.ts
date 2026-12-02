import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server/authGuard'
import { createClient } from '@supabase/supabase-js'
import { ControliDClient } from '@/lib/controlid'
import { POST as webhookPOST } from '../../webhook/route'
import { recordPortariaMovimentacao, resolveActorFromUser } from '@/lib/server/portariaMovimentacoesLogger'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

/**
 * POST /api/portaria/dispositivos/sync-acessos
 * Sincroniza logs de acesso da memória física da catraca para o ERP.
 * 
 * Comportamento:
 * - Busca TODOS os logs da catraca no período solicitado
 * - Mostra o total encontrado na catraca
 * - Insere APENAS os registros que ainda NÃO existem no sistema (dedup por eventId determinístico)
 * - Retorna ao final: total na catraca, já existentes, novos inseridos
 */
export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth()
  if (errorResponse) return errorResponse

  const { searchParams } = new URL(req.url)
  const dispositivoId = searchParams.get('id')
  const host = req.headers.get('host') || 'localhost:3000'
  const protocol = req.headers.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https')

  // Ler as datas do corpo da requisição
  const body = await req.json().catch(() => ({}))
  const startDateStr = body.startDate
  const endDateStr = body.endDate

  let timeFilter: any = {}
  if (startDateStr && endDateStr) {
    const startT = Math.floor(new Date(`${startDateStr}T00:00:00-04:00`).getTime() / 1000)
    const endT = Math.floor(new Date(`${endDateStr}T23:59:59-04:00`).getTime() / 1000)
    timeFilter = { ">=": startT, "<=": endT }
  } else {
    const timestamp = Math.floor(Date.now() / 1000) - (3 * 24 * 60 * 60)
    timeFilter = { ">": timestamp }
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: any) => {
        controller.enqueue(new TextEncoder().encode(JSON.stringify(data) + '\n'))
      }

      const { atorNome, atorPerfil } = await resolveActorFromUser(user)
      try {
        const { data: configRes } = await supabase
          .from('configuracoes')
          .select('valor')
          .eq('chave', 'portaria_config')
          .maybeSingle()

        const config = configRes?.valor || {}
        const configuredToken = config.token_seguranca_webhook || ''
        const webhookUrl = `${protocol}://${host}/api/portaria/webhook${configuredToken ? '?token=' + configuredToken : ''}`

        let query = supabase.from('portaria_dispositivos').select('*').eq('status', 'online')
        if (dispositivoId) {
          query = query.eq('id', dispositivoId)
        }
        const { data: devices, error: devErr } = await query

        if (devErr || !devices || devices.length === 0) {
          send({ status: 'error', error: 'Nenhum dispositivo online encontrado.' })
          controller.close()
          return
        }

        const isLocalIp = (ip: string) => /^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|127\.|localhost)/.test(ip)
        
        const allLocal = devices.every(d => d.ip && isLocalIp(d.ip))
        const hasLocal = devices.some(d => d.ip && isLocalIp(d.ip))
        const forceLocal = body.forceLocal === true
        
        if (!forceLocal) {
          if (dispositivoId && hasLocal) {
            send({ status: 'error', error: 'IP Privado detectado. A nuvem não pode baixar logs da rede local da escola. Use a opção 1 do Sincronizar_Catraca.sh (ou .py) no computador da portaria, ou marque a opção "Estou na rede local".' })
            controller.close()
            return
          } else if (allLocal) {
            send({ status: 'error', error: 'IPs Privados detectados nas catracas. A nuvem não pode baixar logs da rede local da escola. Use a opção 1 do Sincronizar_Catraca.sh (ou .py) no computador da portaria, ou marque a opção "Estou na rede local".' })
            controller.close()
            return
          }
        }

        // ── ETAPA 1: Buscar todos os logs da catraca ──────────────────────────────
        send({ status: 'fetching', message: 'Buscando registros na memória da catraca...' })

        let allLogs: any[] = []
        let deviceErrors: string[] = []
        const deviceFetchSummary: Array<{ id: string; nome: string; ip: string; status: string; detalhe: string }> = []
        for (const device of devices) {
          const targetIp = device.configuracao?.url_externa || device.configuracao?.ip_externo || device.ip
          const targetPort = device.configuracao?.porta_externa || device.porta || 443
          if (!targetIp) continue;

          const loginParams = device.configuracao as any || {};
          const { atorNome, atorPerfil } = await resolveActorFromUser(user)
      try {
            const client = new ControliDClient({
              ip: targetIp,
              port: targetPort,
              login: loginParams.login || 'admin',
              password: loginParams.password || 'admin',
            })
            await client.authenticate()

            const protocol = targetPort === 80 ? 'http' : 'https'
            const cleanIp = targetIp.replace(/^https?:\/\//i, '')
            const baseUrl = `${protocol}://${cleanIp}:${targetPort}`
            
            let lastId = 0
            let keepFetching = true
            let deviceLogs: any[] = []
            
            while (keepFetching) {
              const sessionToken = encodeURIComponent((client as any).session || '')
              const res = await fetch(`${baseUrl}/load_objects.fcgi?session=${sessionToken}`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Cookie: `session=${(client as any).session}`
                },
                body: JSON.stringify({
                  object: "access_logs",
                  where: { access_logs: { time: timeFilter, id: { ">": lastId } } },
                  limit: 1000
                })
              })

              if (res.ok) {
                const data = await res.json()
                const logs = data.access_logs || []
                
                if (logs.length > 0) {
                  deviceLogs = deviceLogs.concat(logs)
                  lastId = Math.max(...logs.map((l: any) => l.id))
                }
                
                if (logs.length < 1000) {
                  keepFetching = false
                }
              } else {
                console.error(`Erro buscando logs do dispositivo ${device.nome}: ${res.status}`)
                keepFetching = false
              }
            }

            // Aplicar o filtro de data localmente para garantir que o limitador funcionou perfeitamente
            // NOTA: l.time na Control iD já vem com os dígitos locais codificados como epoch UTC
            if (startDateStr && endDateStr) {
               const startUtc = Math.floor(new Date(`${startDateStr}T00:00:00Z`).getTime() / 1000)
               const endUtc = Math.floor(new Date(`${endDateStr}T23:59:59Z`).getTime() / 1000)
               const startLocal = Math.floor(new Date(`${startDateStr}T00:00:00-04:00`).getTime() / 1000)
               const endLocal = Math.floor(new Date(`${endDateStr}T23:59:59-04:00`).getTime() / 1000)
               deviceLogs = deviceLogs.filter((l: any) => (l.time >= startUtc && l.time <= endUtc) || (l.time >= startLocal && l.time <= endLocal))
            }

            allLogs = allLogs.concat(deviceLogs.map((l: any) => ({ ...l, device_id: device.id || l.device_id })))
            deviceFetchSummary.push({
              id: device.id,
              nome: device.nome,
              ip: targetIp,
              status: 'sucesso',
              detalhe: `${deviceLogs.length} acesso(s) lido(s)`,
            })
          } catch (err: any) {
            console.error(`Erro conectando ao dispositivo ${device.nome}:`, err.message)
            deviceErrors.push(`Dispositivo "${device.nome}" (${targetIp}): ${err.message}`)
            deviceFetchSummary.push({
              id: device.id,
              nome: device.nome,
              ip: targetIp,
              status: 'erro',
              detalhe: err.message,
            })
          }
        }

        const totalFromDevice = allLogs.length

        if (totalFromDevice === 0) {
          if (deviceErrors.length > 0) {
            const isCloudHost = !host.includes('localhost') && !host.includes('127.0.0.1') && !host.includes('192.168.') && !host.includes('10.')
            const hasLocalIps = devices.some(d => d.ip && isLocalIp(d.ip))
            const errMessage = isCloudHost && hasLocalIps
              ? `O servidor online (${host}) não consegue conectar aos IPs locais privados (${devices.map(d => `${d.nome} [${d.ip}]`).join(', ')}).`
              : `Falha de comunicação com as catracas: ${deviceErrors.join('; ')}`

            await recordPortariaMovimentacao({
              direcao: 'catraca_para_erp',
              categoria: 'acesso_passagem',
              acao: 'SYNC_ACESSOS_ANTIGOS_ERRO',
              titulo: 'Falha ao buscar acessos antigos nas catracas',
              descricao: errMessage,
              status: 'erro',
              origem: 'web_erp',
              atorNome,
              atorPerfil,
              dispositivosAlvo: deviceFetchSummary,
              detalhes: { startDate: startDateStr, endDate: endDateStr, deviceErrors },
            })

            if (isCloudHost && hasLocalIps) {
              send({
                status: 'error',
                error: `O servidor online (${host}) não consegue conectar aos IPs locais privados (${devices.map(d => `${d.nome} [${d.ip}]`).join(', ')}). A nuvem não tem acesso direto à rede local da escola. Para sincronizar estando no site online: utilize o script local 'Sincronizar_Catraca.py' no computador da escola ou configure um IP Público/DDNS.`
              })
            } else {
              send({
                status: 'error',
                error: `Falha de comunicação com as catracas: ${deviceErrors.join('; ')}`
              })
            }
            controller.close()
            return
          }

          await recordPortariaMovimentacao({
            direcao: 'catraca_para_erp',
            categoria: 'acesso_passagem',
            acao: 'SYNC_ACESSOS_ANTIGOS',
            titulo: 'Sincronização de acessos antigos (0 novos)',
            descricao: `Período ${startDateStr || 'últimos 3 dias'} a ${endDateStr || 'hoje'}: nenhum registro encontrado na memória das catracas.`,
            status: 'sucesso',
            origem: 'web_erp',
            atorNome,
            atorPerfil,
            dispositivosAlvo: deviceFetchSummary,
            detalhes: { startDate: startDateStr, endDate: endDateStr, totalFromDevice: 0, alreadyExisting: 0, newInserted: 0 },
          })

          send({ status: 'completed', total: 0, alreadyExisting: 0, newInserted: 0 })
          controller.close()
          return
        }

        // ── ETAPA 2: Calcular os IDs determinísticos de cada log ─────────────────
        // O mesmo algoritmo usado no webhook para gerar eventId
        type LogWithEventId = { log: any; eventId: string; logDate: string }
        const logsWithIds: LogWithEventId[] = allLogs.map((log) => {
          const deviceSerial = String(log.device_id || '').trim()
          const isMasterOr154 = deviceSerial === '0M0200/02638E' || deviceSerial === '0M0200/0263A6' || deviceSerial === '192.168.1.150' || deviceSerial === '192.168.1.154'
          const prefix = isMasterOr154 ? 'idface-mestre' : `idface-${deviceSerial}`
          let eventId = ''
          if (log.id) {
            eventId = `${prefix}-${log.id}`
          } else {
            eventId = `${prefix}-${log.user_id || ''}-${log.time || ''}`
          }
          const logDate = log.time ? new Date(Number(log.time) * 1000).toISOString().slice(0, 10) : ''
          return { log, eventId, logDate }
        })

        // ── ETAPA 3: Verificar quais IDs já existem no Supabase (mesma data + frequência garantida) ──
        send({ status: 'checking', total: totalFromDevice, message: 'Verificando registros já existentes no sistema...' })

        const eventIds = logsWithIds.map(x => x.eventId).filter(id => !id.includes('undefined') && id.length > 10)

        // Buscar em lotes de 500 para evitar limite de URL
        const BATCH_SIZE = 500
        const existingEventDateMap = new Map<string, string>()
        for (let i = 0; i < eventIds.length; i += BATCH_SIZE) {
          const chunk = eventIds.slice(i, i + BATCH_SIZE)
          const { data: existing } = await supabase
            .from('portaria_eventos')
            .select('id, data_hora')
            .in('id', chunk)
          if (existing) {
            existing.forEach((r: any) => {
              existingEventDateMap.set(r.id, String(r.data_hora || '').slice(0, 10))
            })
          }
        }

        // Também verificar quais frequências já existem nas datas dos logs para garantir que nenhum aluno com evento na catraca fique sem frequência
        const logDates = Array.from(new Set(logsWithIds.map(x => x.logDate).filter(Boolean)))
        const existingFreqValidSet = new Set<string>()
        if (logDates.length > 0) {
          const { data: freqRows } = await supabase
            .from('frequencias')
            .select('aluno_id, data, presente, dados')
            .in('data', logDates)
          if (freqRows) {
            freqRows.forEach((f: any) => {
              const dt = String(f.data || '').slice(0, 10)
              const aId = String(f.aluno_id || '').trim()
              const regPor = String(f.dados?.registradoPor || '').toLowerCase()
              const isSaidaOnly = f.dados?.origem === 'catraca_saida' || regPor.includes('saída') || regPor.includes('saida')
              if (aId && dt && f.presente && !isSaidaOnly && f.dados?.horaEntrada) {
                existingFreqValidSet.add(`${aId}_${dt}`)
              }
            })
          }
        }

        const newLogs = logsWithIds.filter(x => {
          const existingDate = existingEventDateMap.get(x.eventId)
          // Se o eventId existe mas é de outra data (colisão de ID de log após reset de memória da catraca), reprocessar!
          if (!existingDate || (x.logDate && existingDate !== x.logDate)) {
            return true
          }
          // Se for evento reconhecido e liberado de entrada e o aluno ainda não tem entrada válida em frequencias nessa data, reprocessar!
          const uid = x.log.user_id ? String(x.log.user_id).trim() : ''
          const isDeniedLog = Number(x.log.event) === 6
          if (!isDeniedLog && uid && uid !== '0' && x.logDate && !existingFreqValidSet.has(`${uid}_${x.logDate}`)) {
            return true
          }
          return false
        })
        const toInsert = newLogs.length
        const alreadyExisting = totalFromDevice - toInsert

        // Emitir o resumo pré-processamento para a UI
        send({
          status: 'started',
          total: totalFromDevice,
          alreadyExisting,
          toInsert,
          processed: 0
        })

        if (toInsert === 0) {
          await recordPortariaMovimentacao({
            direcao: 'catraca_para_erp',
            categoria: 'acesso_passagem',
            acao: 'SYNC_ACESSOS_ANTIGOS',
            titulo: `Sincronização de acessos antigos (${totalFromDevice} já existentes)`,
            descricao: `Período ${startDateStr || 'últimos 3 dias'} a ${endDateStr || 'hoje'}: ${totalFromDevice} registro(s) analisado(s) na catraca, todos já estavam no ERP.`,
            status: 'sucesso',
            origem: 'web_erp',
            atorNome,
            atorPerfil,
            dispositivosAlvo: deviceFetchSummary,
            detalhes: { startDate: startDateStr, endDate: endDateStr, totalFromDevice, alreadyExisting, newInserted: 0 },
          })

          // Nenhum registro novo — tudo já existe
          send({
            status: 'completed',
            total: totalFromDevice,
            alreadyExisting,
            newInserted: 0
          })
          controller.close()
          return
        }

        // ── ETAPA 4: Inserir apenas os registros novos via webhook ───────────────
        let newInserted = 0
        for (const { log } of newLogs) {
          const pId = log.portal_id ?? log.portal ?? 0
          const rId = log.reader_id ?? 0
          const dId = log.direction
          const doorId = log.door_id ?? log.door ?? 0
          const compId = log.component_id ?? 0
          const ruleId = log.identification_rule_id ?? log.rule_id ?? 0
          const devIdStr = String(log.device_id || '').trim()
          const isDev154 = devIdStr === '0M0200/0263A6' || devIdStr === '192.168.1.154'
          const isDev150 = devIdStr === '0M0200/02638E' || devIdStr === '192.168.1.150'
          const isDev155 = devIdStr === '0M0200/02639C' || devIdStr === '192.168.1.155'
          
          let direction = 'entrada'
          if (isDev154) {
            direction = 'saida'
          } else if ((isDev150 || isDev155) && (pId === 1 || pId === 101 || compId === 810373890 || doorId === 1)) {
            direction = 'saida'
          } else {
            direction = 'entrada'
          }

          const webhookPayload = {
            object_changes: [
              {
                object: "access_logs",
                type: "inserted",
                values: log
              }
            ],
            device_id: log.device_id,
            portal_id: pId || undefined,
            tipo: direction,
            sentido: direction
          }

          const localReq = new NextRequest(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(webhookPayload)
          })
          await webhookPOST(localReq).catch((err: any) => {
            console.error('[Sync Acessos] Falha ao processar webhook interno', err)
          })

          newInserted++

          send({
            status: 'progress',
            total: totalFromDevice,
            alreadyExisting,
            toInsert,
            processed: newInserted
          })
        }

        await recordPortariaMovimentacao({
          direcao: 'catraca_para_erp',
          categoria: 'acesso_passagem',
          acao: 'SYNC_ACESSOS_ANTIGOS',
          titulo: `Sincronização de acessos antigos (${newInserted} importado(s))`,
          descricao: `Período ${startDateStr || 'últimos 3 dias'} a ${endDateStr || 'hoje'}: ${totalFromDevice} na catraca, ${alreadyExisting} já existentes, ${newInserted} novo(s) importado(s) e reprocessado(s) na frequência.`,
          status: deviceErrors.length > 0 ? 'aviso' : 'sucesso',
          origem: 'web_erp',
          atorNome,
          atorPerfil,
          dispositivosAlvo: deviceFetchSummary,
          detalhes: { startDate: startDateStr, endDate: endDateStr, totalFromDevice, alreadyExisting, newInserted, deviceErrors },
        })

        send({
          status: 'completed',
          total: totalFromDevice,
          alreadyExisting,
          newInserted
        })
        controller.close()
      } catch (err: any) {
        send({ status: 'error', error: err.message })
        controller.close()
      }
    }
  })

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
    }
  })
}

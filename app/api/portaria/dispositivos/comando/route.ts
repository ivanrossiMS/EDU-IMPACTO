import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server/authGuard'
import { createClient } from '@supabase/supabase-js'
import { ControliDClient } from '@/lib/controlid'
import { recordPortariaMovimentacao, resolveActorFromUser } from '@/lib/server/portariaMovimentacoesLogger'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

function isLocalIp(ip: string) {
  return /^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|127\.|localhost)/.test(ip)
}

/**
 * POST /api/portaria/dispositivos/comando
 * Executa comandos remotos e diagnósticos em tempo real no hardware iDFace.
 * Body: { dispositivo_id: string, comando: string, webhookUrl?: string }
 */
export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth()
  if (errorResponse) return errorResponse

  let targetDeviceId = ''
  try {
    const body = await req.json().catch(() => ({}))
    const { dispositivo_id, comando } = body
    targetDeviceId = dispositivo_id || ''

    if (!targetDeviceId) {
      return NextResponse.json({ error: 'dispositivo_id é obrigatório.' }, { status: 400 })
    }

    if (!comando) {
      return NextResponse.json({ error: 'comando é obrigatório.' }, { status: 400 })
    }

    // 1. Buscar detalhes do dispositivo
    const { data: device, error: devErr } = await supabase
      .from('portaria_dispositivos')
      .select('*')
      .eq('id', targetDeviceId)
      .single()

    if (devErr || !device) {
      return NextResponse.json({ error: 'Dispositivo iDFace não encontrado.' }, { status: 404 })
    }

    if (!device.ip) {
      return NextResponse.json({ error: 'Endereço IP do dispositivo não configurado.' }, { status: 400 })
    }

    const port = device.porta || 80

    // 2. Inicializar cliente iDFace
    const client = new ControliDClient({
      ip: device.ip,
      port,
      login: (device.configuracao as any)?.login || 'admin',
      password: (device.configuracao as any)?.password || 'admin',
    })

    let result: any = null

    // 3. Executar o comando correspondente
    switch (comando) {
      case 'abrir_catraca':
        result = await client.openDoor()
        break

      case 'reiniciar':
        result = await client.reboot()
        break

      case 'sync_relogio':
        result = await client.setSystemTime(new Date())
        break

      case 'config_webhook': {
        // Resolve a URL de webhook do ERP automaticamente
        let host = req.headers.get('host') || 'localhost:3000'
        
        // Se estiver rodando localmente (localhost), pegar o IP real da máquina na rede para que a catraca consiga acessar
        if (host.includes('localhost') || host.includes('127.0.0.1')) {
          const { networkInterfaces } = require('os')
          const nets = networkInterfaces()
          let localIp = 'localhost'
          for (const name of Object.keys(nets)) {
            for (const net of nets[name]) {
              if (net.family === 'IPv4' && !net.internal) {
                localIp = net.address
                break
              }
            }
            if (localIp !== 'localhost') break
          }
          host = host.replace(/localhost|127\.0\.0\.1/, localIp)
        }

        const protocol = host.includes('localhost') || host.includes('127.0.0.1') ? 'http' : (req.headers.get('x-forwarded-proto') || 'http')
        let baseAppUrl = process.env.NEXT_PUBLIC_BASE_URL || `${protocol}://${host}`
        baseAppUrl = baseAppUrl.replace(/\/$/, '')
        const defaultWebhook = `${baseAppUrl}/api/portaria/webhook`
        const baseWebhook = body.webhookUrl || defaultWebhook
        
        // Buscar se existe token de segurança configurado
        const { data: configRes } = await supabase
          .from('configuracoes')
          .select('valor')
          .eq('chave', 'portaria_config')
          .maybeSingle()
        
        const token = configRes?.valor?.token_seguranca_webhook || ''
        const finalWebhook = token ? `${baseWebhook}?token=${token}` : baseWebhook
        
        result = await client.setMonitorConfig(finalWebhook)
        break
      }

      case 'ping': {
        let activeSuccess = false
        try {
          // Tentar ping ativo em tempo real diretamente no leitor (funciona em ambiente local ou conexões diretas)
          const info = await client.getDeviceInfo()
          if (info && info.online) {
            result = { online: true, info }
            activeSuccess = true

            if (info.serial) {
              const currentConfig = (device.configuracao as any) || {}
              const newConfig = { ...currentConfig, serial: info.serial }

              // Se o ID atual for UUID (ex: tem hífen), tentar migrar para o serial físico
              if (device.id.includes('-')) {
                try {
                  const { error: updateIdErr } = await supabase
                    .from('portaria_dispositivos')
                    .update({
                      id: info.serial,
                      configuracao: newConfig,
                      status: 'online',
                      ultima_comunicacao: new Date().toISOString(),
                      updated_at: new Date().toISOString(),
                    })
                    .eq('id', device.id)

                  if (!updateIdErr) {
                    console.log(`[iDFace Comando Ping] ID atualizado de ${device.id} para ${info.serial}`)
                    targetDeviceId = info.serial
                  }
                } catch (err: any) {
                  console.warn('[iDFace Comando Ping] Exceção ao migrar ID:', err.message)
                }
              }
            }
          }
        } catch (activePingErr: any) {
          console.warn(`[iDFace Comando Ping] Ping direto em ${device.ip}:${port} falhou (${activePingErr.message}). Testando fallback passivo...`)
        }

        if (!activeSuccess) {
          // Se o ping direto não respondeu (nuvem ➔ LAN), verifica se a catraca enviou sinal recente
          const lastComm = device.ultima_comunicacao ? new Date(device.ultima_comunicacao) : null
          const now = new Date()
          // 24h de janela passiva para considerar online
          const isRecent = lastComm && (now.getTime() - lastComm.getTime() < 24 * 60 * 60 * 1000)

          if (isRecent) {
            result = {
              online: true,
              info: { serial: device.id, msg: `Ping Passivo OK: Catraca respondeu via nuvem recentemente (${lastComm?.toLocaleTimeString('pt-BR')})` }
            }
          } else {
            return NextResponse.json({
              error: `A catraca '${device.nome}' (${device.ip}) ainda não salvou a conexão iDCloud para 'impacto-edu.net'. Na aba do navegador com o IP ${device.ip}, coloque 'Modo iDCloud' em 'Personalizado', defina o servidor como 'impacto-edu.net' e clique em Salvar.`
            }, { status: 400 })
          }
        }
        break
      }

      default:
        return NextResponse.json({ error: `Comando '${comando}' inválido ou não suportado.` }, { status: 400 })
    }

    // 4. Se a ação funcionou, atualiza o status do dispositivo como online no banco de dados
    await supabase.from('portaria_dispositivos').update({
      status: 'online',
      ultima_comunicacao: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('id', targetDeviceId)

    const { atorNome, atorPerfil } = await resolveActorFromUser(user)
    await recordPortariaMovimentacao({
      direcao: 'erp_para_catraca',
      categoria: 'comando_hardware',
      acao: `COMANDO_${String(comando).toUpperCase()}`,
      titulo: `Comando "${comando}" executado em ${device.nome}`,
      descricao: `Operador enviou comando remoto "${comando}" para a catraca "${device.nome}" (${device.ip}:${port}) com sucesso.`,
      status: 'sucesso',
      origem: 'web_erp',
      atorNome,
      atorPerfil,
      dispositivoId: targetDeviceId,
      dispositivoNome: device.nome,
      dispositivoIp: device.ip,
      detalhes: { comando, porta: port, resultado: result || null },
    })

    return NextResponse.json({ success: true, result })
  } catch (err: any) {
    console.error('[iDFace Command Error]', err.message)
    const errMsg = err.message || ''

    let deviceIp = ''
    let deviceNome = ''
    try {
      if (targetDeviceId) {
        const { data: dev } = await supabase.from('portaria_dispositivos').select('ip, nome').eq('id', targetDeviceId).maybeSingle()
        if (dev?.ip) deviceIp = dev.ip
        if (dev?.nome) deviceNome = dev.nome
      }
    } catch { /* ignore */ }

    const { atorNome, atorPerfil } = await resolveActorFromUser(user)
    await recordPortariaMovimentacao({
      direcao: 'erp_para_catraca',
      categoria: 'comando_hardware',
      acao: 'COMANDO_HARDWARE_ERRO',
      titulo: `Falha ao enviar comando para ${deviceNome || targetDeviceId}`,
      descricao: errMsg || 'Erro ao executar comando remoto na catraca.',
      status: 'erro',
      origem: 'web_erp',
      atorNome,
      atorPerfil,
      dispositivoId: targetDeviceId || null,
      dispositivoNome: deviceNome || null,
      dispositivoIp: deviceIp || null,
    })

    if (errMsg.includes('timeout') || errMsg.includes('ECONNREFUSED') || errMsg.includes('fetch failed') || errMsg.includes('aborted')) {
      return NextResponse.json({
        error: `O ERP está rodando ONLINE na nuvem e o IP (${deviceIp || '192.168.x.x'}) é um IP privado da rede local da escola. Para configurar o Webhook automaticamente, basta rodar o script 'Sincronizar_Catraca.py' 1 vez no computador da escola, ou cadastrar a URL 'https://impacto-edu.net/api/portaria/webhook' no menu do iDFace.`
      }, { status: 400 })
    }
    return NextResponse.json({ error: `Erro ao executar comando: ${err.message}` }, { status: 500 })
  }
}

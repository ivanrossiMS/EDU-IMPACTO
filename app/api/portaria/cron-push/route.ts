import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { triggerCalendarRemindersIfDue } from '@/lib/server/calendarReminders'
import { triggerBirthdayAnnouncementsIfDue } from '@/lib/server/aniversarioHelper'
import { recordPortariaMovimentacao, hasRecentPortariaMovimentacao } from '@/lib/server/portariaMovimentacoesLogger'
import { timingSafeTokenEqual } from '@/lib/server/postgrestSanitize'

/**
 * GET /api/portaria/cron-push
 * Cron job do Vercel (roda a cada minuto via vercel.json).
 *
 * ⚠️ ARQUITETURA IMPORTANTE:
 * Este cron roda na NUVEM (Vercel/Netlify) e NÃO tem acesso aos IPs locais das catracas
 * (192.168.1.x). Tentar conectar diretamente resulta em timeout garantido.
 *
 * O fluxo correto de sincronização nas catracas é feito por:
 *   1. Push Protocol iDFace: a catraca faz POST no webhook a cada heartbeat e recebe
 *      comandos (add_objects / destroy_objects) na resposta — AUTOMÁTICO.
 *   2. Script Local: Sincronizar_Catraca.py rodando na rede local da escola.
 *
 * Este cron tem as seguintes responsabilidades VÁLIDAS:
 *   a) Monitorar a fila portaria_sync e logar pendências antigas (>30 min sem resolver)
 *   b) Marcar dispositivos como offline se não comunicaram há mais de 10 min
 *   c) Emitir alertas no log para o time de operações
 */
export async function GET(req: Request) {
  const supabase = getAdminClient()
  // Verificar se é uma chamada autorizada do Cron (fail-closed em produção)
  const authHeader = req.headers.get('authorization') || ''
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : ''
  const isCronSecretValid = Boolean(process.env.CRON_SECRET && timingSafeTokenEqual(bearer, process.env.CRON_SECRET))
  if (!isCronSecretValid) {
    // Permitir chamadas locais de teste apenas em ambiente de desenvolvimento
    const host = req.headers.get('host') || ''
    const isLocalDev = process.env.NODE_ENV === 'development' && (host.includes('localhost') || host.includes('127.0.0.1'))
    if (!isLocalDev) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
  }

  try {
    triggerCalendarRemindersIfDue('portaria_cron_push')
    triggerBirthdayAnnouncementsIfDue('portaria_cron_push')
    const now = new Date()

    // ─── 1. Monitorar dispositivos: marcar offline se não comunicaram há >10 min ────
    const offlineThreshold = new Date(now.getTime() - 10 * 60 * 1000).toISOString()
    const { data: devices } = await supabase
      .from('portaria_dispositivos')
      .select('id, nome, ip, status, ultima_comunicacao')

    const deviceStatus: any[] = []
    for (const dev of devices || []) {
      const ultimaComm = dev.ultima_comunicacao ? new Date(dev.ultima_comunicacao) : null
      const estaOffline = !ultimaComm || ultimaComm.toISOString() < offlineThreshold

      if (estaOffline && dev.status !== 'offline') {
        await supabase
          .from('portaria_dispositivos')
          .update({ status: 'offline' })
          .eq('id', dev.id)
        console.warn(`[Cron Portaria] Dispositivo "${dev.nome}" marcado como OFFLINE (última comunicação: ${dev.ultima_comunicacao || 'nunca'})`)
        await recordPortariaMovimentacao({
          direcao: 'catraca_para_erp',
          categoria: 'reconciliacao',
          acao: 'DISPOSITIVO_OFFLINE',
          titulo: `Catraca "${dev.nome}" ficou OFFLINE`,
          descricao: `Dispositivo "${dev.nome}" (${dev.ip || dev.id}) sem comunicação há mais de 10 minutos (última comunicação: ${dev.ultima_comunicacao || 'nunca'}).`,
          status: 'aviso',
          origem: 'cron_nuvem',
          dispositivoId: dev.id,
          dispositivoNome: dev.nome,
          dispositivoIp: dev.ip || null,
        })
        deviceStatus.push({ device: dev.nome, action: 'marcado_offline', ultima_comunicacao: dev.ultima_comunicacao })
      } else {
        deviceStatus.push({ device: dev.nome, status: dev.status, ultima_comunicacao: dev.ultima_comunicacao })
      }
    }

    // ─── 2. Monitorar fila: detectar pendências antigas (>30 min) e logar alertas ───
    const staleThreshold = new Date(now.getTime() - 30 * 60 * 1000).toISOString()
    const { data: stalePending, count: staleCount } = await supabase
      .from('portaria_sync')
      .select('aluno_id, dispositivo_id, updated_at', { count: 'exact' })
      .eq('status', 'pendente')
      .lt('updated_at', staleThreshold)

    if (staleCount && staleCount > 0) {
      console.warn(
        `[Cron Portaria] ⚠️ ${staleCount} sincronização(ões) PENDENTE(S) há mais de 30 minutos. ` +
        `Verifique se as catracas estão enviando heartbeat ao webhook (/api/portaria/webhook) ` +
        `e se o Sincronizar_Catraca.py está rodando na rede local.`
      )
      const alreadyLogged = await hasRecentPortariaMovimentacao('FILA_PENDENTE_ATRASADA', 30)
      if (!alreadyLogged) {
        await recordPortariaMovimentacao({
          direcao: 'interno',
          categoria: 'fila_sincronizacao',
          acao: 'FILA_PENDENTE_ATRASADA',
          titulo: `${staleCount} sincronização(ões) parada(s) há >30 min`,
          descricao: `Existem ${staleCount} pendência(s) na fila portaria_sync aguardando o daemon local Sincronizar_Catraca.py ou Push Protocol há mais de 30 minutos.`,
          status: 'aviso',
          origem: 'cron_nuvem',
          detalhes: { staleCount },
        })
      }
    }

    // ─── 3. Contar total de pendências ativas ───────────────────────────────────────
    const { count: totalPendente } = await supabase
      .from('portaria_sync')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'pendente')

    const summary = {
      status: 'ok',
      timestamp: now.toISOString(),
      dispositivos: deviceStatus,
      fila: {
        pendentes_total: totalPendente ?? 0,
        pendentes_antigos_30min: staleCount ?? 0,
        nota: staleCount && staleCount > 0
          ? 'Execute Sincronizar_Catraca.py na rede local ou verifique o Push Protocol das catracas'
          : 'Fila saudável'
      }
    }

    console.log('[Cron Portaria] Verificação concluída:', JSON.stringify(summary))
    return NextResponse.json(summary)
  } catch (err: any) {
    console.error('[Cron Push Error]', err.message)
    return NextResponse.json({ status: 'error', error: err.message }, { status: 500 })
  }
}

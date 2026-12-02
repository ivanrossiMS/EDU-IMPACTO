import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { syncPhotoFromDeviceToStudent } from '@/lib/portariaSync'
import { getTurmaSchedule, calcularFrequenciaDia, getFirstPresentTempoIndex } from '@/lib/frequenciaEngine'
import { isValidStudentPhoto } from '@/lib/utils'
import { recordPortariaMovimentacao } from '@/lib/server/portariaMovimentacoesLogger'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

/**
 * POST /api/portaria/webhook
 * Endpoint PÚBLICO que recebe eventos push do equipamento iDFace.
 * O iDFace envia POST automáticos quando reconhece uma face.
 * NUNCA retornar erro HTTP (para não perder eventos).
 */
export async function POST(req: Request) {
  try {
    // 0. Validar token de segurança se estiver configurado no ERP
    const { searchParams } = new URL(req.url)
    const requestToken = searchParams.get('token') || ''

    const { data: configRes } = await supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'portaria_config')
      .maybeSingle()

    const config = configRes?.valor || {}
    const configuredToken = config.token_seguranca_webhook || ''

    if (configuredToken && requestToken !== configuredToken) {
      console.warn('⚠️ [Portaria Webhook Security Alert] Token inválido ou ausente:', requestToken)
      return NextResponse.json({ error: 'Acesso negado: Token inválido.' }, { status: 403 })
    }

    const payload = await req.json().catch(() => ({}))
    console.log('📬 [Webhook iDFace Recebido]', JSON.stringify(payload, null, 2))

    // Se o evento for de alteração de objeto (ex: cadastro de face/template direto na catraca física)
    if (payload.object_changes && Array.isArray(payload.object_changes)) {
      for (const change of payload.object_changes) {
        if ((change.object === 'templates' || change.object === 'users') && (change.type === 'inserted' || change.type === 'updated')) {
          const uId = change.values?.user_id || change.values?.userId
          if (uId) {
            syncPhotoFromDeviceToStudent(String(uId), payload.device_id || payload.serial || '').catch((err: any) =>
              console.error('[Portaria Webhook Image Sync Error]', err.message)
            )
          }
        }
      }
    }

    // O iDFace envia dados em formato plano OU no formato do Monitor oficial: { object_changes: [ { values: { ... } } ] }
    // IMPORTANTE: user_id = 0 significa face NÃO reconhecida (negado). Não tratar como vazio!
    // Usamos null como sentinela para "campo ausente" e 0 para "negado pelo equipamento".
    let userIdRaw: number | string | null = null
    let eventTimeRaw = payload.time || payload.timestamp || ''
    let eventType = payload.event_type || payload.type || 'entrada'

    let deviceSerial =
      payload.device_id || payload.serial || payload.deviceId || payload.idface_serial ||
      searchParams.get('device_id') || searchParams.get('deviceId') || searchParams.get('serial') ||
      req.headers.get('x-device-id') || req.headers.get('device-id') || req.headers.get('device_id') || req.headers.get('x-serial') || ''

    // 1. Priorizar extração do user_id do objeto de mudanças (object_changes.values) enviado pelas catracas/scripts
    if (payload.object_changes && Array.isArray(payload.object_changes) && payload.object_changes.length > 0) {
      const change = payload.object_changes[0]
      if (change.values) {
        if (change.values.user_id !== undefined && change.values.user_id !== null)       userIdRaw = change.values.user_id
        else if (change.values.userId !== undefined && change.values.userId !== null)   userIdRaw = change.values.userId
        else if (change.values.id_usuario !== undefined && change.values.id_usuario !== null) userIdRaw = change.values.id_usuario
        
        eventTimeRaw = eventTimeRaw || change.values.time || change.values.timestamp || ''
        deviceSerial = deviceSerial || change.values.device_id || change.values.deviceSerial || ''
      }
    }

    // 2. Se não veio em object_changes, buscar nos campos de usuário do payload raiz
    // NOTA: NUNCA usar payload.id pois payload.id é o ID sequencial do log na catraca, NÃO o id do aluno!
    if (userIdRaw === null) {
      if (payload.user_id !== undefined && payload.user_id !== null)             userIdRaw = payload.user_id
      else if (payload.userId !== undefined && payload.userId !== null)         userIdRaw = payload.userId
      else if (payload.user_id_equipamento !== undefined && payload.user_id_equipamento !== null) userIdRaw = payload.user_id_equipamento
      else if (payload.id_usuario !== undefined && payload.id_usuario !== null) userIdRaw = payload.id_usuario
      else if (payload.access_logs?.user_id !== undefined && payload.access_logs?.user_id !== null) userIdRaw = payload.access_logs.user_id
      else if (payload.event?.user_id !== undefined && payload.event?.user_id !== null) userIdRaw = payload.event.user_id
      else if (payload.data?.user_id !== undefined && payload.data?.user_id !== null) userIdRaw = payload.data.user_id
    }

    if (!eventTimeRaw) {
      eventTimeRaw = payload.access_logs?.time || payload.event?.time || payload.data?.time || ''
    }

    // Normalizar userId: null = ausente, 0 = face negada, >0 = usuário reconhecido
    const userIdNum = userIdRaw !== null ? Number(userIdRaw) : null
    const userId = userIdNum !== null ? String(userIdNum) : ''

    // Converter data de UNIX em segundos/milissegundos ou String para ISO 8601
    // As catracas Control iD gravam o horário local da escola (America/Campo_Grande)
    // diretamente no timestamp numérico (sem fuso).
    let eventTime = ''
    if (eventTimeRaw) {
      const numTime = Number(eventTimeRaw)
      if (!isNaN(numTime) && numTime > 0) {
        const isSeconds = String(numTime).length <= 10
        eventTime = new Date(numTime * (isSeconds ? 1000 : 1)).toISOString()
      } else if (typeof eventTimeRaw === 'string') {
        const trimmed = eventTimeRaw.trim()
        const noTzMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/)
        if (noTzMatch) {
          const [, y, m, dia, h, min, s = '00'] = noTzMatch
          eventTime = `${y}-${m}-${dia}T${h}:${min}:${s}.000Z`
        } else {
          const d = new Date(trimmed)
          if (!isNaN(d.getTime())) {
            const parts = new Intl.DateTimeFormat('en-CA', {
              timeZone: 'America/Campo_Grande',
              year: 'numeric', month: '2-digit', day: '2-digit',
              hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
            }).formatToParts(d)
            const map: Record<string, string> = {}
            parts.forEach(p => map[p.type] = p.value)
            eventTime = `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}:${map.second}.000Z`
          }
        }
      }
    }

    if (!eventTime) {
      const now = new Date()
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Campo_Grande',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
      }).formatToParts(now)
      const map: Record<string, string> = {}
      parts.forEach(p => map[p.type] = p.value)
      eventTime = `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}:${map.second}.000Z`
    }

    // Tentar resolver o aluno pelo código do equipamento
    // O iDFace cadastra usuários com id = parseInt(matricula) e envia esse mesmo id no access_log.
    // user_id = 0 → face não reconhecida (nenhum template correspondente na catraca)
    // user_id > 0 → usuário reconhecido, buscar aluno pelo id numérico da matrícula
    let alunoId: string | null = null
    let alunoNome = ''
    let alunoTurma: string | null = null
    let alunoTurno: string | null = null
    let alunoResponsaveis: any[] = []

    // Só tenta resolver aluno se houver user_id válido (> 0)
    if (userIdNum !== null && userIdNum > 0) {
      const rawUserIdStr = String(userIdNum).trim()
      const cleanUserIdZero = rawUserIdStr.replace(/^0+/, '')

      // ── 1. FAST PATH (INDEXED POSTGRES): busca direta em 'alunos' por ID ou Matrícula (< 20ms) ──
      const isRawUserUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawUserIdStr)
      const candidateFilters = [`matricula.eq.${rawUserIdStr}`]
      if (isRawUserUuid) {
        candidateFilters.push(`id.eq.${rawUserIdStr}`)
      }
      if (cleanUserIdZero && cleanUserIdZero !== rawUserIdStr) {
        candidateFilters.push(`matricula.eq.${cleanUserIdZero}`)
        if (isRawUserUuid) {
          candidateFilters.push(`id.eq.${cleanUserIdZero}`)
        }
      }

      let match: any = null

      const { data: directAluno } = await supabase
        .from('alunos')
        .select('id, nome, matricula, turma, turno, status, dados')
        .or(candidateFilters.join(','))
        .neq('status', 'inativo')
        .limit(1)
        .maybeSingle()

      if (directAluno) {
        match = directAluno
      }

      // ── 2. FAST PATH SECUNDÁRIO: Se não achou na coluna principal, busca por dados->>codigo ou dados->>matricula ──
      if (!match) {
        const { data: jsonAluno } = await supabase
          .from('alunos')
          .select('id, nome, matricula, turma, turno, status, dados')
          .or(`dados->>codigo.eq.${rawUserIdStr},dados->>matricula.eq.${rawUserIdStr},dados->>codigoAluno.eq.${rawUserIdStr}`)
          .neq('status', 'inativo')
          .limit(1)
          .maybeSingle()

        if (jsonAluno) {
          match = jsonAluno
        }
      }

      // ── 3. FAST PATH TERCIÁRIO: Se não for aluno, pode ser responsável com crachá ──
      if (!match) {
        const respFilters = [`codigo.eq.${rawUserIdStr}`, `rfid.eq.${rawUserIdStr}`]
        if (isRawUserUuid) {
          respFilters.push(`id.eq.${rawUserIdStr}`)
        }

        const { data: respFound } = await supabase
          .from('responsaveis')
          .select('id, nome, codigo, rfid')
          .or(respFilters.join(','))
          .limit(1)
          .maybeSingle()

        if (respFound) {
          const { data: respLinks } = await supabase
            .from('aluno_responsavel')
            .select('aluno_id')
            .eq('responsavel_id', respFound.id)

          const linkAlunoIds = (respLinks || []).map((l: any) => l.aluno_id).filter(Boolean)
          if (linkAlunoIds.length > 0) {
            const { data: linkedStudent } = await supabase
              .from('alunos')
              .select('id, nome, matricula, turma, turno, status, dados')
              .in('id', linkAlunoIds)
              .or('status.neq.inativo,status.is.null')
              .limit(1)
              .maybeSingle()
            if (linkedStudent) match = linkedStudent
          }
        }
      }

      // ── 4. SLOW PATH (Fallback de contingência): Somente se NADA acima encontrar ──
      if (!match) {
        const fetchAllPages = async (table: string, selectFields: string, orFilter?: string) => {
          let allData: any[] = []
          let from = 0
          const step = 1000
          while (true) {
            let q = supabase.from(table).select(selectFields)
            if (orFilter) q = q.or(orFilter)
            const { data, error } = await q.range(from, from + step - 1)
            if (error || !data || data.length === 0) break
            allData = allData.concat(data)
            if (data.length < step) break
            from += step
          }
          return allData
        }

        const [ativos, responsaveis, links] = await Promise.all([
          fetchAllPages('alunos', 'id, nome, matricula, turma, turno, status, dados', 'status.neq.inativo,status.is.null'),
          fetchAllPages('responsaveis', 'id, nome, codigo, rfid, dados'),
          fetchAllPages('aluno_responsavel', 'aluno_id, responsavel_id, parentesco'),
        ])

        if (ativos && ativos.length > 0) {
          match = ativos.find(a => {
            const candidates = [
              a.id, a.matricula,
              a.dados?.codigo, a.dados?.matricula, a.dados?.codigoAluno, a.dados?.id
            ].filter(Boolean).map(x => String(x).trim())

            return candidates.some(c => {
              if (c === rawUserIdStr || c.toLowerCase() === rawUserIdStr.toLowerCase()) return true
              if (cleanUserIdZero && c.replace(/^0+/, '') === cleanUserIdZero) return true
              const num = parseInt(c.replace(/\D/g, ''), 10)
              return !isNaN(num) && num === userIdNum
            })
          })

          if (!match && responsaveis.length > 0 && links.length > 0) {
            const respMatch = responsaveis.find(r => {
              const candidates = [r.id, r.codigo, r.rfid, r.dados?.codigo, r.dados?.id].filter(Boolean).map(x => String(x).trim())
              return candidates.some(c => {
                if (c === rawUserIdStr || c.toLowerCase() === rawUserIdStr.toLowerCase()) return true
                if (cleanUserIdZero && c.replace(/^0+/, '') === cleanUserIdZero) return true
                const num = parseInt(c.replace(/\D/g, ''), 10)
                return !isNaN(num) && num === userIdNum
              })
            })

            if (respMatch) {
              const link = links.find(l => String(l.responsavel_id).trim() === String(respMatch.id).trim())
              if (link) {
                match = ativos.find(a => String(a.id).trim() === String(link.aluno_id).trim())
              }
            }
          }
        }
      }

      if (match) {
        alunoId = match.id
        alunoNome = match.nome
        alunoTurno = match.turno || match.dados?.turno || null
        alunoResponsaveis = [{ id: `parent_of_${match.id}` }]

        // ── Resolver a Turma do Aluno em alta performance ──
        const rawTurma = match.turma || match.dados?.turma || match.dados?.turmaId || match.dados?.serieTurma || match.dados?.historicoTurmas?.[0]?.serieTurma || match.dados?.historicoTurmas?.[0]?.turma || null
        
        if (rawTurma) {
          const { data: foundT } = await supabase
            .from('turmas')
            .select('id, nome, codigo')
            .or(`id.eq.${rawTurma},codigo.eq.${rawTurma},nome.eq.${rawTurma}`)
            .limit(1)
            .maybeSingle()

          if (foundT) {
            alunoTurma = foundT.id
          } else {
            alunoTurma = String(rawTurma)
          }
        }

        console.log(`✅ [Webhook Portaria] Aluno resolvido em alta velocidade: ${match.nome} (user_id catraca: ${userIdNum} → matrícula: ${match.matricula || match.id}) | Turma: ${alunoTurma || 'Nenhum'})`)
      } else {
        console.warn(`⚠️ [Webhook Portaria] user_id ${userIdNum} não corresponde a nenhum aluno. Verifique se os alunos estão sincronizados nas catracas.`)
      }
    } else if (userIdNum === 0) {
      console.log(`🚫 [Webhook Portaria] Acesso negado — face não reconhecida pelo equipamento (user_id=0)`)
    }

    // Resolver dispositivo
    let dispositivoId = ''
    let dispositivoNome = ''
    let dispositivoIp = ''
    let dispositivoSentido: 'entrada' | 'saida' = 'entrada'

    if (deviceSerial) {
      const serialAlt = deviceSerial.includes('/') ? deviceSerial.replace('/', '-') : deviceSerial.replace('-', '/')
      const { data: dev } = await supabase
        .from('portaria_dispositivos')
        .select('id, nome, ip, configuracao')
        .or(`id.eq.${deviceSerial},id.eq.${serialAlt},configuracao->>serial.eq.${deviceSerial},configuracao->>serial.eq.${serialAlt},ip.eq.${deviceSerial}`)
        .limit(1)
        .maybeSingle()

      if (dev) {
        dispositivoId = dev.id
        dispositivoNome = dev.nome
        dispositivoIp = dev.ip || ''
      }
    }

    // Fallback por IP do cliente que enviou o webhook
    if (!dispositivoId) {
      const xForwardedFor = req.headers.get('x-forwarded-for')
      const xRealIp = req.headers.get('x-real-ip')
      const clientIp = (xForwardedFor ? xForwardedFor.split(',')[0].trim() : xRealIp || '').replace(/^::ffff:/, '')

      if (clientIp && clientIp !== '127.0.0.1' && clientIp !== '::1') {
        const { data: devByIp } = await supabase
          .from('portaria_dispositivos')
          .select('id, nome, ip, configuracao')
          .eq('ip', clientIp)
          .limit(1)
          .maybeSingle()

        if (devByIp) {
          dispositivoId = devByIp.id
          dispositivoNome = devByIp.nome
          dispositivoIp = devByIp.ip || clientIp
        }
      }
    }

    // Se o dispositivo não foi identificado, usar o primeiro disponível
    if (!dispositivoId) {
      const { data: firstDev } = await supabase
        .from('portaria_dispositivos')
        .select('id, nome, ip, configuracao')
        .limit(1)
        .maybeSingle()

      dispositivoId = firstDev?.id || 'unknown'
      dispositivoNome = firstDev?.nome || 'Desconhecido'
      dispositivoIp = firstDev?.ip || ''
    }

    // ── REGRA DE OURO DA ESCOLA (CONTROL ID) ──
    // A ÚNICA catraca que registra saída é a .154 (Saída - Rua das Garças):
    // 1. Diretamente na .154 (IP 192.168.1.154 / Serial 0M0200/0263A6 / Nome "Garças")
    // 2. No Mestre .150 (IP 192.168.1.150 / Serial 0M0200/02638E) quando portal_id == 2 (Terminal Remoto .154)
    // TODAS as outras catracas (.155 FUND1, .105 INF, e .150 Portal 1) são 100% ENTRADA!

    const portalIdRaw =
      payload.portal_id ??
      payload.portalId ??
      payload.portal ??
      payload.object_changes?.[0]?.values?.portal_id ??
      payload.object_changes?.[0]?.values?.portalId ??
      payload.object_changes?.[0]?.values?.portal ??
      searchParams.get('portal_id') ??
      searchParams.get('portal')

    const pId = (portalIdRaw !== undefined && portalIdRaw !== null && portalIdRaw !== '') ? Number(portalIdRaw) : 0

    const readerIdRaw =
      payload.reader_id ??
      payload.readerId ??
      payload.reader ??
      payload.object_changes?.[0]?.values?.reader_id ??
      payload.object_changes?.[0]?.values?.readerId ??
      payload.object_changes?.[0]?.values?.reader ??
      searchParams.get('reader_id')

    const rId = (readerIdRaw !== undefined && readerIdRaw !== null && readerIdRaw !== '') ? Number(readerIdRaw) : 0

    const directionRaw =
      payload.direction ??
      payload.object_changes?.[0]?.values?.direction ??
      searchParams.get('direction')

    const dId = (directionRaw !== undefined && directionRaw !== null && directionRaw !== '') ? Number(directionRaw) : null

    const doorIdRaw =
      payload.door_id ??
      payload.doorId ??
      payload.door ??
      payload.object_changes?.[0]?.values?.door_id ??
      payload.object_changes?.[0]?.values?.doorId ??
      payload.object_changes?.[0]?.values?.door ??
      searchParams.get('door_id')

    const doorId = (doorIdRaw !== undefined && doorIdRaw !== null && doorIdRaw !== '') ? Number(doorIdRaw) : 0

    const compIdRaw =
      payload.component_id ??
      payload.componentId ??
      payload.object_changes?.[0]?.values?.component_id ??
      payload.object_changes?.[0]?.values?.componentId ??
      searchParams.get('component_id')

    const compId = compIdRaw ? Number(compIdRaw) : 0

    const devSerialOrIp = String(deviceSerial || '').trim()
    const devNomeLower = String(dispositivoNome || '').toLowerCase()

    const isDevice154 =
      devSerialOrIp === '0M0200/0263A6' ||
      devSerialOrIp.includes('0263A6') ||
      devSerialOrIp === '192.168.1.154' ||
      dispositivoId === '0M0200/0263A6' ||
      devNomeLower.includes('garças') ||
      devNomeLower.includes('garcas')

    const isMaster150 =
      devSerialOrIp === '0M0200/02638E' ||
      devSerialOrIp.includes('02638E') ||
      devSerialOrIp === '192.168.1.150' ||
      dispositivoId === '0M0200/02638E' ||
      devNomeLower.includes('médio') ||
      devNomeLower.includes('medio')

    const isBidirectional155 =
      devSerialOrIp === '0M0200/02639C' ||
      devSerialOrIp.includes('02639C') ||
      devSerialOrIp === '192.168.1.155' ||
      dispositivoId === '0M0200/02639C' ||
      (devNomeLower.includes('fund1') && devNomeLower.includes('principal'))

    const explicitTipo = searchParams.get('tipo') || searchParams.get('sentido') || payload?.tipo || payload?.sentido || payload?.event_type

    const ruleIdRaw =
      payload.identification_rule_id ??
      payload.rule_id ??
      payload.object_changes?.[0]?.values?.identification_rule_id ??
      searchParams.get('identification_rule_id')
    const ruleId = ruleIdRaw ? Number(ruleIdRaw) : 0

    // ── MESTRE .150 (CONTROL ID ID NEXT): Duas rotas físicas distintas ──
    // Portal 2 (Rota Principal Local .150 / Comp 810373889): ENTRADA (Portaria Principal / Médio)
    // Portal 1 (Outra Rota / Terminal Remoto .154 / Comp 810373890): SAÍDA (Rua das Garças)
    // ── CATRACA .155 (FUND1 - PRINCIPAL): Lados invertidos idênticos à .150 ──
    // Portal 2 (Comp 810373889): ENTRADA (Portaria FUND1- PRINCIPAL)
    // Portal 1 (Comp 810373890): SAÍDA (Portaria FUND1 - Saída)
    // A catraca .105 (INF) continua 100% ENTRADA SEMPRE!
    const isExplicitExitRoute150 = pId === 1 || pId === 101 || compId === 810373890 || doorId === 1
    const isExplicitEntryRoute150 = pId === 2 || pId === 102 || compId === 810373889 || doorId === 2

    if (isMaster150 || isDevice154) {
      if (isExplicitExitRoute150) {
        // SAÍDA FÍSICA NA .154 (RUA DAS GARÇAS) - PORTAL 1
        dispositivoSentido = 'saida'
        dispositivoNome = 'Saida - Rua das Garças'
        dispositivoId = '0M0200/0263A6'
      } else if (isExplicitEntryRoute150) {
        // ENTRADA FÍSICA NA .150 (PORTARIA MÉDIO) - PORTAL 2
        dispositivoSentido = 'entrada'
        dispositivoNome = 'Portaria Médio - PRINCIPAL'
        dispositivoId = '0M0200/02638E'
      } else if (isDevice154 || explicitTipo === 'saida') {
        dispositivoSentido = 'saida'
        dispositivoNome = 'Saida - Rua das Garças'
        dispositivoId = '0M0200/0263A6'
      } else {
        dispositivoSentido = 'entrada'
        dispositivoNome = 'Portaria Médio - PRINCIPAL'
        dispositivoId = '0M0200/02638E'
      }
    } else if (isBidirectional155) {
      const isExplicitExitRoute155 = pId === 1 || pId === 101 || compId === 810373890 || doorId === 1
      const isExplicitEntryRoute155 = pId === 2 || pId === 102 || compId === 810373889 || doorId === 2

      if (isExplicitExitRoute155 || (!isExplicitEntryRoute155 && explicitTipo === 'saida')) {
        dispositivoSentido = 'saida'
        dispositivoId = '0M0200/02639C'
        dispositivoNome = 'Portaria FUND1 - Saída'
      } else {
        dispositivoSentido = 'entrada'
        dispositivoId = '0M0200/02639C'
        dispositivoNome = 'Portaria FUND1- PRINCIPAL'
      }
    } else {
      // Todas as demais (.105 INF) são ESTRITAMENTE ENTRADA SEMPRE
      dispositivoSentido = 'entrada'
      // Limpa qualquer sufixo "(Saída)" no nome caso existisse
      dispositivoNome = dispositivoNome.replace(/\s*\([Ss]a[ií]da\)/g, '').trim()
    }

    // Atualizar status e batimento cardíaco do dispositivo imediatamente no Supabase
    if (dispositivoId && dispositivoId !== 'unknown') {
      await supabase.from('portaria_dispositivos').update({
        status: 'online',
        ultima_comunicacao: new Date().toISOString(),
      }).eq('id', dispositivoId)

      if (isMaster150 || dispositivoId === '0M0200/0263A6') {
        await supabase.from('portaria_dispositivos').update({
          status: 'online',
          ultima_comunicacao: new Date().toISOString(),
        }).eq('id', '0M0200/02638E')
      }
    }

    // Verificar código de evento do log Control iD (7 = Acesso Concedido, 6 = Acesso Negado por regra/bloqueio)
    const rawAccessEvent =
      payload.access_event ??
      payload.object_changes?.[0]?.values?.event ??
      payload.access_logs?.event ??
      (typeof payload.event === 'number' || typeof payload.event === 'string' ? payload.event : null)
    const accessEventNum =
      rawAccessEvent !== undefined && rawAccessEvent !== null && rawAccessEvent !== '' && !isNaN(Number(rawAccessEvent))
        ? Number(rawAccessEvent)
        : null
    const isBlockedByDeviceRule = accessEventNum === 6

    // Determinar status do evento:
    // sucesso       → aluno identificado e acesso liberado
    // negado        → face não reconhecida (user_id = 0) OU bloqueado por regra da catraca (event = 6)
    // inconsistencia → user_id presente mas aluno não encontrado
    // falha         → payload sem identificação nenhuma
    let eventStatus: string
    if (userIdNum === 0 || isBlockedByDeviceRule) {
      // Face não cadastrada OU bloqueio ativo na catraca (ex: saída bloqueada) → negado
      eventStatus = 'negado'
    } else if (alunoId) {
      // Aluno identificado → Sempre confirmado como sucesso
      eventStatus = 'sucesso'
    } else if (userIdNum && userIdNum > 0) {
      // user_id presente mas aluno não encontrado no ERP → inconsistencia
      eventStatus = 'inconsistencia'
    } else {
      // Payload sem qualquer identificação
      eventStatus = 'falha'
    }

    // ID determinístico para evitar duplicações e conflito entre processos concorrentes:
    // Prioridade: (1) object_changes.id → enviado pelo Sincronizar_Catraca.py
    //             (2) payload.id       → alguns firmwares enviam diretamente
    //             (3) device+user+minuto → Push Protocol em tempo real (granularidade 1 min evita dupl)
    let eventId: string
    const logRawId = payload.object_changes?.[0]?.values?.id ?? (payload.id && payload.id !== 0 ? payload.id : null)

    if (logRawId) {
      if (isMaster150 || isDevice154) {
        // As catracas .150 e .154 compartilham a mesma sequência de logs no mestre .150.
        // O ID único 'idface-mestre-${logRawId}' garante IDEMPOTÊNCIA ABSOLUTA:
        // Mesmo se múltiplos scripts ou requisições concorrentes enviarem o mesmo log,
        // o Supabase fará upsert no MESMO registro em vez de criar um evento fantasma duplo.
        eventId = `idface-mestre-${logRawId}`
      } else {
        eventId = `idface-${dispositivoId}-${logRawId}`
      }
    } else {
      // Granularidade de 1 minuto: evita duplicação se a catraca enviar o mesmo evento 2x no mesmo minuto
      const minuteBucket = Math.floor(new Date(eventTime).getTime() / 60000)
      const prefix = (isMaster150 || isDevice154) ? 'idface-mestre' : `idface-${dispositivoId}`
      eventId = `${prefix}-${userIdNum ?? 'anon'}-${minuteBucket}`
    }

    // Salvar evento — upsert garante idempotência ao re-processar ou receber push duplicado
    const { error: insertErr } = await supabase.from('portaria_eventos').upsert({
      id: eventId,
      aluno_id: alunoId,
      aluno_nome: alunoNome,
      dispositivo_id: dispositivoId,
      dispositivo_nome: dispositivoNome,
      tipo: dispositivoSentido,
      status: eventStatus,
      data_hora: eventTime,
      created_at: new Date().toISOString(),
      // Guardar o user_id numérico original da catraca para diagnóstico
      user_id_equipamento: userIdNum !== null ? String(userIdNum) : '',
      confianca: payload.score || payload.confidence || 0,
      foto_captura: payload.image || null,
      payload_raw: payload,
      unidade: payload.unidade || '',
    })

    if (insertErr) {
      console.error('[Supabase Portaria Insert Error]', insertErr)
    }

    // Registrar anomalias relevantes (ex: ID na catraca sem aluno no ERP ou bloqueio de saída ativo) no log de movimentações
    if (eventStatus === 'inconsistencia' && userIdNum && userIdNum > 0) {
      await recordPortariaMovimentacao({
        direcao: 'catraca_para_erp',
        categoria: 'acesso_passagem',
        acao: 'INCONSISTENCIA_ID_CATRACA',
        titulo: `ID ${userIdNum} passou na catraca sem vínculo no ERP`,
        descricao: `A catraca "${dispositivoNome}" enviou passagem (${dispositivoSentido}) do usuário ID ${userIdNum}, mas não há aluno ativo correspondente no ERP.`,
        status: 'aviso',
        origem: 'webhook_catraca',
        dispositivoId,
        dispositivoNome,
        dispositivoIp: dispositivoIp || null,
        numericId: userIdNum,
        detalhes: { eventId, tipo: dispositivoSentido, eventTime },
      })
    } else if (isBlockedByDeviceRule && alunoId) {
      await recordPortariaMovimentacao({
        direcao: 'catraca_para_erp',
        categoria: 'bloqueio_saida',
        acao: 'SAIDA_BLOQUEADA_CATRACA',
        titulo: `Saída bloqueada na catraca: ${alunoNome || `ID ${userIdNum}`}`,
        descricao: `Aluno ${alunoNome || `ID ${userIdNum}`} teve o giro bloqueado na catraca "${dispositivoNome}" por regra de não autorização de saída sozinho.`,
        status: 'aviso',
        origem: 'webhook_catraca',
        dispositivoId,
        dispositivoNome,
        dispositivoIp: dispositivoIp || null,
        alunoId,
        alunoNome,
        numericId: userIdNum,
        detalhes: { eventId, tipo: dispositivoSentido, eventTime },
      })
    }

    // Integração automática de presença e saída (Frequência Escolar & Agenda Digital)
    if (eventStatus === 'sucesso' && alunoId) {
      try {
        // 1. Resolver data e hora local do evento no fuso oficial da escola (America/Campo_Grande)
        // NOTA TÉCNICA: O eventTime armazena os dígitos exatos da data e hora local da escola em campos UTC
        // (ex: "2026-09-25T06:56:52.000Z" representa 06:56:52 local da escola).
        // Extraímos os componentes de data e hora via métodos UTC para NÃO aplicar desconto duplo de fuso.
        const eventDateObj = new Date(eventTime)
        const year = eventDateObj.getUTCFullYear()
        const month = String(eventDateObj.getUTCMonth() + 1).padStart(2, '0')
        const day = String(eventDateObj.getUTCDate()).padStart(2, '0')
        const localDate = `${year}-${month}-${day}`
        
        const localHour = String(eventDateObj.getUTCHours()).padStart(2, '0')
        const localMin = String(eventDateObj.getUTCMinutes()).padStart(2, '0')
        const localTimeStr = `${localHour}:${localMin}`

        // 2. Determinar a data oficial de HOJE na escola (America/Campo_Grande)
        // CRÍTICO: Pushes de presença/saída são alertas ao vivo para os pais.
        // Se o sistema estiver processando logs retroativos/históricos de dias anteriores (ex: reconexão após fim de semana ou catraca offline),
        // a frequência e o evento são devidamente gravados no banco de dados,
        // MAS o envio de notificação push deve ser suprimido para NÃO notificar pais sobre entradas de dias passados.
        const schoolTodayParts = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Campo_Grande',
          year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
        }).formatToParts(new Date())
        const schoolTodayMap: Record<string, string> = {}
        schoolTodayParts.forEach(p => schoolTodayMap[p.type] = p.value)
        const todaySchoolDate = `${schoolTodayMap.year}-${schoolTodayMap.month}-${schoolTodayMap.day}`
        const isEventFromToday = localDate === todaySchoolDate

        const currentYear = new Date().getFullYear().toString()
        const freqId = `FREQ-${alunoId}-${localDate}`
        const diarioId = alunoTurma ? `DIARIO-${alunoTurma}-${currentYear}` : `DIARIO-PORTARIA-${currentYear}`

        const { data: existingFreq } = await supabase
          .from('frequencias')
          .select('*')
          .eq('id', freqId)
          .maybeSingle()

        if (dispositivoSentido === 'saida') {
          // ══════════════════════════════════════════════════════════════
          // FLUXO DE SAÍDA DE ALUNOS (CATRACA DE SAÍDA - .154)
          // ══════════════════════════════════════════════════════════════

          const labelCatraca = dispositivoNome ? `Saiu Sozinho (${dispositivoNome})` : 'Saiu Sozinho (Saida - Rua das Garças)'

          // Lista de todas as saídas do aluno no dia
          const saidasExistentes: any[] = Array.isArray(existingFreq?.dados?.saidas)
            ? [...existingFreq.dados.saidas]
            : (existingFreq?.dados?.saidaHorario ? [{
                hora: existingFreq.dados.saidaHorario,
                dispositivo: existingFreq.dados.saidaResponsavel || labelCatraca,
                data_hora: `${localDate}T${existingFreq.dados.saidaHorario}:00-04:00`,
                tipo: 'saida'
              }] : [])

          // 🛡️ Anti-bounce na própria catraca de saída:
          // Se já houve uma saída registrada para este mesmo aluno no exato mesmo minuto (ex: dupla leitura em 15s),
          // não duplicamos o card nem o push notification.
          const ultimaSaidaRegistrada = saidasExistentes.length > 0 ? saidasExistentes[saidasExistentes.length - 1] : null
          const isMesmoMinutoSaida = ultimaSaidaRegistrada && ultimaSaidaRegistrada.hora === localTimeStr

          if (isMesmoMinutoSaida) {
            console.log(`ℹ️ [Portaria Webhook] Saída de ${alunoNome} às ${localTimeStr} já processada neste mesmo minuto. Evitando disparo duplicado.`)
            return NextResponse.json({
              ok: true,
              status: 'already_processed_minute',
              message: `Saída às ${localTimeStr} já processada neste minuto.`
            })
          }

          saidasExistentes.push({
            hora: localTimeStr,
            dispositivo: labelCatraca,
            data_hora: eventTime,
            tipo: 'saida'
          })

          console.log(`🚪 [Portaria Webhook] Registrando SAÍDA para ${alunoNome} às ${localTimeStr} via ${dispositivoNome} (Total saídas hoje: ${saidasExistentes.length})`)

          const existingRegPorSaida = String(existingFreq?.dados?.registradoPor || '')
          const existingOrigemSaida = String(existingFreq?.dados?.origem || '')
          const existingTemposSaida = existingFreq?.dados?.tempos || existingFreq?.tempos
          const hasExistingTemposSaida = Boolean(
            existingTemposSaida &&
            typeof existingTemposSaida === 'object' &&
            Object.values(existingTemposSaida).some(v => v === 'P' || v === 'F' || v === 'J')
          )
          const hasValidExistingEntry = Boolean(
            existingFreq?.dados?.horaEntrada ||
            hasExistingTemposSaida ||
            (existingFreq &&
              existingOrigemSaida !== 'catraca_saida' &&
              !existingRegPorSaida.toLowerCase().includes('saída') &&
              !existingRegPorSaida.toLowerCase().includes('saida') &&
              existingFreq.dados?.horaRegistro)
          )

          // 1. Atualizar ou criar registro de frequência com o histórico de saídas
          // CRÍTICO: Se o aluno NÃO tinha registro de entrada anterior, marcamos claramente como
          // registro exclusivo de saída ('Catraca iDFace (Saída)' / 'catraca_saida') e NÃO preenchemos
          // horaRegistro com o horário da saída para jamais ser confundido com Entrada Manual.
          const { error: freqUpdErr } = await supabase.from('frequencias').upsert({
            id: freqId,
            aluno_id: alunoId,
            turma_id: alunoTurma || existingFreq?.turma_id || null,
            data: localDate,
            presente: hasValidExistingEntry ? (existingFreq?.presente ?? true) : false,
            justificativa: existingFreq?.justificativa || '',
            dados: {
              ...(existingFreq?.dados || {}),
              saidaCancelada: false,
              saidas: saidasExistentes,
              totalSaidas: saidasExistentes.length,
              ultimaSaida: localTimeStr,
              saidaHorario: localTimeStr,
              saidaResponsavel: labelCatraca,
              saidaOrigem: 'catraca',
              anoLetivo: currentYear,
              diarioId: existingFreq?.dados?.diarioId || diarioId,
              registradoPor: hasValidExistingEntry ? (existingFreq?.dados?.registradoPor || 'Catraca iDFace') : 'Catraca iDFace (Saída)',
              origem: hasValidExistingEntry ? (existingFreq?.dados?.origem || 'catraca') : 'catraca_saida',
              horaEntrada: existingFreq?.dados?.horaEntrada || '',
              horaRegistro: hasValidExistingEntry ? (existingFreq?.dados?.horaRegistro || existingFreq?.dados?.horaEntrada || '') : '',
            }
          })

          if (freqUpdErr) {
            console.error('[Portaria Integration Saida Frequencia Error]', freqUpdErr)
          }

          // 2. Registrar na tabela saida_calls (apenas 1 registro consolidado por aluno/dia na catraca)
          const callId = `saida-catraca-${alunoId}-${localDate}`
          const confirmedIso = `${localDate}T${localTimeStr}:00-04:00`
          const callDados = {
            studentId: String(alunoId),
            studentName: alunoNome,
            studentClass: alunoTurma || '',
            guardianId: 'catraca-saida',
            guardianName: labelCatraca,
            calledAt: confirmedIso,
            confirmedAt: confirmedIso,
            status: 'confirmed',
            tipo: 'sozinho',
            origem: 'catraca_idface',
            dispositivoNome: dispositivoNome || 'Saida - Rua das Garças',
            horaSaida: localTimeStr,
          }

          const eventTimestampIso = new Date(confirmedIso).toISOString()

          await supabase.from('saida_calls').upsert({
            id: callId,
            dados: callDados,
            created_at: eventTimestampIso
          }, { onConflict: 'id' })

          // Se o aluno possuía chamadas em aberto (waiting/called) hoje, confirma-as automaticamente
          try {
            const startOfDayIso = new Date(`${localDate}T00:00:00-04:00`).toISOString()
            const { data: openCalls } = await supabase
              .from('saida_calls')
              .select('id, dados')
              .gte('created_at', startOfDayIso)
              .eq('dados->>studentId', String(alunoId))

            if (Array.isArray(openCalls) && openCalls.length > 0) {
              for (const row of openCalls) {
                if (!row || row.id === callId) continue
                const d = typeof row.dados === 'string' ? JSON.parse(row.dados) : (row.dados || {})
                if (d.status === 'waiting' || d.status === 'called') {
                  await supabase
                    .from('saida_calls')
                    .update({
                      dados: {
                        ...d,
                        status: 'confirmed',
                        confirmedAt: d.confirmedAt || confirmedIso,
                      }
                    })
                    .eq('id', row.id)
                }
              }
            }
          } catch (openUpdateErr) {
            console.warn('[Portaria Webhook] Falha ao atualizar chamadas abertas do aluno:', openUpdateErr)
          }

          // 3. Disparo do Push Notification para os Responsáveis na Agenda Digital
          try {
            const { sendAgendaPushNotification } = await import('@/lib/server/agendaNotifications')
            const { getResponsavelIdsForTargets } = await import('@/lib/server/notificationHelper')
            const { formatFriendlyStudentName } = await import('@/lib/studentNameHelper')

            const nomeAmigavel = formatFriendlyStudentName(alunoNome)
            const unpaddedId = String(alunoId).replace(/^0+/, '')
            const studentTargets = Array.from(new Set([String(alunoId), unpaddedId, unpaddedId.padStart(6, '0')].filter(Boolean)))
            const targetIds = await getResponsavelIdsForTargets({ targetStudents: studentTargets })

            if (targetIds.length > 0 && isEventFromToday) {
              const pushItemId = `saida_catraca_${alunoId}_${localDate}_${localTimeStr.replace(':', '')}`
              await sendAgendaPushNotification({
                type: 'saida',
                itemId: pushItemId,
                title: '🎓 Saída Confirmada',
                message: `A saída de ${nomeAmigavel} foi confirmada na portaria às ${localTimeStr} (Saiu sozinho).`,
                targetUserIds: targetIds,
                targetUrl: `/agenda-digital/${alunoId}/frequencia`,
                metadata: {
                  aluno_id: String(alunoId),
                  data: String(localDate),
                  hora: localTimeStr,
                  tipo: 'saida_sozinho',
                  origem: 'sincronizar_catraca',
                  sender_type: 'automatico',
                  sender_name: 'Automático',
                  dispositivo: dispositivoNome || 'Catraca Rua das Garças'
                }
              })
              console.log(`✅ [Portaria Webhook] Push de Saída Confirmada disparado para ${nomeAmigavel} (${targetIds.length} destinatários)`)
            } else if (!isEventFromToday) {
              console.log(`ℹ️ [Portaria Webhook] Push de saída para ${nomeAmigavel} suprimido: evento histórico de data anterior (${localDate} vs hoje ${todaySchoolDate}).`)
            } else {
              console.warn(`⚠️ [Portaria Webhook] Nenhum responsável encontrado para envio de push de saída do aluno ${alunoNome} (ID: ${alunoId})`)
            }
          } catch (pushErr: any) {
            console.error('[Push Saida Dispatch Error]', pushErr)
          }

        } else {
          // ══════════════════════════════════════════════════════════════
          // FLUXO DE ENTRADA (SUPORTE A 1ª ENTRADA OU MÚLTIPLAS ENTRADAS)
          // ══════════════════════════════════════════════════════════════
          const permitirMultiplas = !!config.permitir_multiplas_entradas

          const existingRegPor = String(existingFreq?.dados?.registradoPor || '')
          const existingOrigem = String(existingFreq?.dados?.origem || '')
          const isExistingSaidaOnly =
            existingOrigem === 'catraca_saida' ||
            existingRegPor.toLowerCase().includes('saída') ||
            existingRegPor.toLowerCase().includes('saida') ||
            (!existingFreq?.dados?.horaEntrada && !existingFreq?.dados?.tempos && Boolean(existingFreq?.dados?.saidaHorario))
          const naoTinhaEntradaValida =
            !existingFreq ||
            !existingFreq.dados?.horaEntrada ||
            existingFreq.presente === false ||
            isExistingSaidaOnly

          // 2. Verificar se já existe lançamento de ENTRADA válida para este aluno neste dia
          if (existingFreq && !naoTinhaEntradaValida) {
            if (!permitirMultiplas) {
              console.log(`ℹ️ [Portaria Integration] Aluno ${alunoNome} (ID: ${alunoId}) já possui registro de entrada em ${localDate}. Modo 'Apenas 1ª entrada' ativo: registro preservado sem sobreposição.`)
            } else {
              // ── MODO MÚLTIPLAS ENTRADAS ATIVADO ──
              // 🛡️ Proteção anti-duplicação inteligente: não duplicar se a última entrada foi há menos de 3 minutos
              const ultimaEntradaRegistrada = existingFreq.dados?.ultimaEntrada || existingFreq.dados?.horaEntrada
              let diffMinutos = 999
              if (ultimaEntradaRegistrada) {
                const [uh, um] = String(ultimaEntradaRegistrada).split(':').map(Number)
                const [eh, em] = localTimeStr.split(':').map(Number)
                if (!isNaN(uh) && !isNaN(um) && !isNaN(eh) && !isNaN(em)) {
                  diffMinutos = Math.abs((eh * 60 + em) - (uh * 60 + um))
                }
              }

              if (diffMinutos < 3) {
                console.log(`ℹ️ [Portaria Anti-Bounce] Reentrada de ${alunoNome} às ${localTimeStr} ignorada por proximidade (${diffMinutos} min da última entrada). Evento físico salvo em portaria_eventos.`)
              } else {
                console.log(`🔄 [Portaria Integration] Registrando REENTRADA para ${alunoNome} às ${localTimeStr} via ${dispositivoNome}`)

                const entradasExistentes: any[] = Array.isArray(existingFreq.dados?.entradas)
                  ? [...existingFreq.dados.entradas]
                  : (existingFreq.dados?.horaEntrada ? [{
                      hora: existingFreq.dados.horaEntrada,
                      dispositivo: existingFreq.dados.registradoPor || 'Catraca iDFace',
                      data_hora: existingFreq.dados?.horaRegistro ? `${localDate}T${existingFreq.dados.horaRegistro}:00.000Z` : eventTime,
                      tipo: 'primeira_entrada'
                    }] : [])

                entradasExistentes.push({
                  hora: localTimeStr,
                  dispositivo: dispositivoNome || 'Catraca iDFace',
                  data_hora: eventTime,
                  tipo: 'reentrada'
                })

                const { error: freqUpdErr } = await supabase.from('frequencias').update({
                  presente: true,
                  dados: {
                    ...(existingFreq.dados || {}),
                    entradas: entradasExistentes,
                    ultimaEntrada: localTimeStr,
                    totalEntradas: entradasExistentes.length,
                    horaRegistro: localTimeStr,
                  }
                }).eq('id', freqId)

                if (freqUpdErr) {
                  console.error('[Portaria Integration Multiplas Entradas Error]', freqUpdErr)
                } else {
                  console.log(`✅ [Portaria Integration] Nova entrada (${localTimeStr}) registrada com sucesso para ${alunoNome} (Total: ${entradasExistentes.length})`)

                  // Disparo de Push Notification para os Pais na Agenda Digital
                  if (alunoId && isEventFromToday) {
                    try {
                      const { sendAgendaPushNotification } = await import('@/lib/server/agendaNotifications')
                      const { getResponsavelIdsForTargets } = await import('@/lib/server/notificationHelper')
                      const { formatFriendlyStudentName } = await import('@/lib/studentNameHelper')
                      const nomeAmigavel = formatFriendlyStudentName(alunoNome)
                      const unpaddedId = String(alunoId).replace(/^0+/, '')
                      const studentTargets = Array.from(new Set([String(alunoId), unpaddedId, unpaddedId.padStart(6, '0')].filter(Boolean)))
                      const targetIds = await getResponsavelIdsForTargets({ targetStudents: studentTargets })

                      if (targetIds.length > 0) {
                        const pushItemId = `reentrada_catraca_${alunoId}_${localDate}_${localTimeStr.replace(':', '')}`
                        await sendAgendaPushNotification({
                          type: 'frequencia',
                          itemId: pushItemId,
                          title: '🎓 Nova Entrada Confirmada',
                          message: `Nova entrada de ${nomeAmigavel} foi confirmada na portaria às ${localTimeStr} via ${dispositivoNome || 'Catraca'}.`,
                          targetUserIds: targetIds,
                          targetUrl: `/agenda-digital/${alunoId}/frequencia`,
                          metadata: {
                            aluno_id: String(alunoId),
                            data: String(localDate),
                            hora: localTimeStr,
                            tipo: 'reentrada',
                            origem: 'sincronizar_catraca',
                            sender_type: 'automatico',
                            sender_name: 'Automático',
                            dispositivo: dispositivoNome || 'Catraca'
                          }
                        })
                        console.log(`✅ [Portaria Webhook] Push de Nova Entrada disparado para ${nomeAmigavel} (${targetIds.length} destinatários)`)
                      }
                    } catch (e) {
                      console.error('[Push Multiplas Entradas Dispatch Error]', e)
                    }
                  } else if (alunoId && !isEventFromToday) {
                    console.log(`ℹ️ [Portaria Webhook] Push de reentrada para ${alunoNome} suprimido: evento histórico de data anterior (${localDate} vs hoje ${todaySchoolDate}).`)
                  }
                }
              }
            }
          } else {
            // 3. Salvar ou atualizar registro de PRIMEIRA entrada (inclusive quando havia falta prévia ou apenas saída)
            const prevDados = existingFreq?.dados || {}
            let updatedTempos = prevDados.tempos
            if (updatedTempos && typeof updatedTempos === 'object') {
              const newT: Record<string, string> = {}
              for (const [k, v] of Object.entries(updatedTempos)) {
                newT[k] = (v === 'F' || v === '-') ? 'P' : String(v)
              }
              updatedTempos = newT
            }

            const row = {
              id: freqId,
              aluno_id: alunoId,
              turma_id: alunoTurma || existingFreq?.turma_id || null,
              data: localDate,
              presente: true,
              justificativa: '',
              dados: {
                ...prevDados,
                ...(updatedTempos ? { tempos: updatedTempos } : {}),
                diarioId: prevDados.diarioId || diarioId,
                anoLetivo: currentYear,
                registradoPor: 'Catraca iDFace',
                origem: 'catraca',
                horarioIndefinido: false,
                horaEntrada: localTimeStr,
                horaRegistro: localTimeStr,
                entradas: [
                  {
                    hora: localTimeStr,
                    dispositivo: dispositivoNome || 'Catraca iDFace',
                    data_hora: eventTime,
                    tipo: 'primeira_entrada'
                  }
                ],
                totalEntradas: 1,
                ultimaEntrada: localTimeStr
              }
            }

            const { error: insertErr } = await supabase.from('frequencias').upsert(row)
            if (insertErr) {
              console.error('[Portaria Integration Frequencia Insert Error]', insertErr)
            } else {
              console.log(`✅ [Portaria Integration] Horário de entrada (${localTimeStr}) registrado com sucesso para ${alunoNome} em ${localDate}`)
              
              // 4. Disparo do Push Notification para os Pais na Agenda Digital
              if (alunoId && isEventFromToday) {
                try {
                  const { sendAgendaPushNotification } = await import('@/lib/server/agendaNotifications')
                  const { getResponsavelIdsForTargets } = await import('@/lib/server/notificationHelper')
                  const { formatFriendlyStudentName } = await import('@/lib/studentNameHelper')
                  const nomeAmigavel = formatFriendlyStudentName(alunoNome)
                  const unpaddedId = String(alunoId).replace(/^0+/, '')
                  const studentTargets = Array.from(new Set([String(alunoId), unpaddedId, unpaddedId.padStart(6, '0')].filter(Boolean)))
                  const targetIds = await getResponsavelIdsForTargets({ targetStudents: studentTargets })
                  
                  if (targetIds.length > 0) {
                    await sendAgendaPushNotification({
                      type: 'frequencia',
                      itemId: `${freqId}_presente`,
                      collapseId: `freq_${freqId}`,
                      title: '✅ Presença Confirmada',
                      message: `A presença de ${nomeAmigavel} foi confirmada na escola (Entrada às ${localTimeStr}).`,
                      targetUserIds: targetIds,
                      targetUrl: `/agenda-digital/${alunoId}/frequencia`,
                      metadata: {
                        aluno_id: String(alunoId),
                        data: String(localDate),
                        status: 'presente',
                        origem: 'sincronizar_catraca',
                        sender_type: 'automatico',
                        sender_name: 'Automático',
                        dispositivo: dispositivoNome || 'Catraca iDFace'
                      }
                    })
                    console.log(`✅ [Portaria Webhook] Push de Presença Confirmada disparado para ${nomeAmigavel} (${targetIds.length} destinatários)`)
                  }
                } catch (e) {
                  console.error('[Push Dispatch Error]', e)
                }
              } else if (alunoId && !isEventFromToday) {
                console.log(`ℹ️ [Portaria Webhook] Push de presença para ${alunoNome} suprimido: evento histórico de data anterior (${localDate} vs hoje ${todaySchoolDate}). Frequência salva no banco sem disparar push.`)
              }
            }
          }
        }
      } catch (err: any) {
        console.error('[Portaria Integration Error]', err.message)
      }
    }

    // ══════════════════════════════════════════════════════════════════════════════
    // PUSH PROTOCOL OFICIAL CONTROLID
    // A catraca iDFace espera UMA transação por ping no formato:
    // { "verb": "POST", "endpoint": "add_objects", "body": {...}, "contentType": "application/json" }
    // Ref: https://www.controlid.com.br/documentacao/push-protocol/
    // ══════════════════════════════════════════════════════════════════════════════
    if (dispositivoId) {
      if (dispositivoId !== 'unknown') {
        await supabase.from('portaria_dispositivos').update({
          status: 'online',
          ultima_comunicacao: new Date().toISOString(),
        }).eq('id', dispositivoId)

        // Se for passagem no conjunto Mestre .150 / Saída .154, atualizar o status do mestre físico
        if (isMaster150 || dispositivoId === '0M0200/0263A6') {
          await supabase.from('portaria_dispositivos').update({
            status: 'online',
            ultima_comunicacao: new Date().toISOString(),
          }).eq('id', '0M0200/02638E')
        }
      }

      // NOTA DE ARQUITETURA:
      // NÃO consumir itens de `portaria_sync` aqui durante o POST de passagem (`object_changes`)!
      // O daemon `Sincronizar_Catraca.py` consome `/api/portaria/sync-queue` enviando TANTO o cadastro (`create_objects`)
      // QUANTO a foto facial (`user_set_image.fcgi`). Consumir `portaria_sync` no webhook de passagem marcava
      // o aluno como `sincronizado` sem enviar a foto facial para a catraca.
    }

    return NextResponse.json({ status: 'ok', evento: eventStatus })
  } catch (e: any) {
    // NUNCA retornar erro — loggar e retornar 200
    console.error('[Webhook Portaria Error]', e.message)
    return NextResponse.json({ status: 'ok', warning: 'internal_error_logged' })
  }
}

/**
 * GET /api/portaria/webhook
 * Alguns firmwares do iDFace usam GET para o heartbeat do Push Protocol.
 * Delega para /api/portaria/push que serve a fila de forma idempotente.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const deviceSerial =
    searchParams.get('device_id') ||
    searchParams.get('deviceId') ||
    searchParams.get('serial') ||
    req.headers.get('x-device-id') ||
    req.headers.get('device-id') ||
    ''

  const pushUrl = new URL('/api/portaria/push', req.url)
  if (deviceSerial) pushUrl.searchParams.set('device_id', deviceSerial)

  const pushResp = await fetch(pushUrl.toString(), {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' }
  })

  const text = await pushResp.text()
  if (!text || text === '') return new Response('', { status: 200 })
  try {
    const data = JSON.parse(text)
    return NextResponse.json(data)
  } catch {
    return new Response(text, { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
}

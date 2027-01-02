import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { timingSafeTokenEqual } from '@/lib/server/postgrestSanitize'

export const dynamic = 'force-dynamic'

const FALLBACK_KEY = 'matriculas_contratos_list'

/**
 * POST /api/matriculas/zapsign/webhook
 * Endpoint público para recepção de webhooks oficiais do ZapSign.
 * Configurar no painel ZapSign: Configurações > Integrações > Webhooks
 */
export async function POST(request: Request) {
  try {
    const webhookSecret = process.env.ZAPSIGN_WEBHOOK_SECRET
    if (!webhookSecret) {
      if (process.env.NODE_ENV === 'production') {
        console.error('[ZapSign Webhook] ZAPSIGN_WEBHOOK_SECRET não configurado em produção.')
        return NextResponse.json({ error: 'Webhook secret não configurado.' }, { status: 503 })
      }
    } else {
      const url = new URL(request.url)
      const provided =
        request.headers.get('x-zapsign-secret') ||
        request.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ||
        url.searchParams.get('secret') ||
        ''
      if (!timingSafeTokenEqual(provided, webhookSecret)) {
        return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
      }
    }

    const payload = await request.json()
    console.log('[ZapSign Webhook] Evento recebido:', payload?.event_type || payload?.status, payload?.token)

    const docToken = payload?.token || payload?.doc_token
    if (!docToken) {
      return NextResponse.json({ message: 'Token não encontrado no payload.' }, { status: 200 })
    }

    const eventType = payload?.event_type || ''
    const docStatus = payload?.status || ''
    const rawSignedFile = payload?.signed_file || null
    let signedFile: string | null = null
    if (typeof rawSignedFile === 'string' && rawSignedFile.trim()) {
      try {
        const parsed = new URL(rawSignedFile.trim())
        if (
          parsed.protocol === 'https:' &&
          (parsed.hostname.endsWith('zapsign.com.br') || parsed.hostname.endsWith('amazonaws.com'))
        ) {
          signedFile = parsed.toString()
        }
      } catch {}
    }

    let novoStatus: string | null = null

    if (eventType === 'doc_signed' || docStatus === 'signed') {
      novoStatus = 'assinado'
    } else if (eventType === 'doc_refused' || docStatus === 'refused') {
      novoStatus = 'recusado'
    } else if (docStatus === 'canceled') {
      novoStatus = 'cancelado'
    }

    if (!novoStatus) {
      return NextResponse.json({ message: 'Evento ignorado ou sem alteração de status.' }, { status: 200 })
    }

    const supabase = getAdminClient()

    const updates: any = {
      status: novoStatus,
      zapsign_status: docStatus || eventType,
      updated_at: new Date().toISOString(),
    }
    if (signedFile) {
      updates.signed_file_url = signedFile
    }

    // 1. Atualiza na tabela matriculas_contratos
    try {
      await supabase
        .from('matriculas_contratos')
        .update(updates)
        .eq('zapsign_doc_token', docToken)
    } catch (e) {
      // continua
    }

    // 2. Atualiza no fallback
    try {
      const { data: configData } = await supabase
        .from('configuracoes')
        .select('valor')
        .eq('chave', FALLBACK_KEY)
        .maybeSingle()

      if (Array.isArray(configData?.valor)) {
        const updatedList = configData.valor.map((c: any) => {
          if (c.zapsign_doc_token === docToken) {
            const currentMetadata = (c.metadata && typeof c.metadata === 'object') ? c.metadata : {}
            const isCompleted = novoStatus === 'assinado'
            const currentSigners: any[] = Array.isArray(currentMetadata.signers) ? currentMetadata.signers : []
            const totalSigners = currentSigners.length || currentMetadata.totalSigners || 1

            const updatedMetadata = {
              ...currentMetadata,
              totalSigners,
              numAssinados: isCompleted ? totalSigners : currentMetadata.numAssinados,
              pendentes: isCompleted ? [] : currentMetadata.pendentes,
              signers: isCompleted
                ? currentSigners.map(s => ({ ...s, status: 'signed', signed_at: s.signed_at || new Date().toISOString() }))
                : currentSigners,
              lastWebhookAt: new Date().toISOString(),
            }

            return {
              ...c,
              ...updates,
              metadata: updatedMetadata,
            }
          }
          return c
        })

        await supabase
          .from('configuracoes')
          .upsert({
            chave: FALLBACK_KEY,
            valor: updatedList,
            updated_at: new Date().toISOString()
          }, { onConflict: 'chave' })
      }
    } catch (e) {
      // continua
    }

    return NextResponse.json({
      success: true,
      message: `Status do contrato atualizado para "${novoStatus}".`,
      docToken,
    })
  } catch (err: any) {
    console.error('[ZapSign Webhook Error]:', err)
    // Retorna 200 para evitar retentativas desnecessárias do ZapSign em caso de payload malformado
    return NextResponse.json({ error: err.message }, { status: 200 })
  }
}

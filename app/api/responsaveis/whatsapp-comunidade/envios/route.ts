import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'

export const dynamic = 'force-dynamic'

const TABLE_NAME = 'whatsapp_comunidade_envios'
const FALLBACK_CONFIG_KEY = 'whatsapp_comunidade_envios_fallback'

function isMissingTableError(error: any): boolean {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || '').toLowerCase()
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache') ||
    msg.includes('could not find the table')
  )
}

async function readFallbackMap(supabase: any): Promise<Record<string, any>> {
  const { data } = await supabase
    .from('configuracoes')
    .select('valor')
    .eq('chave', FALLBACK_CONFIG_KEY)
    .maybeSingle()
  if (data?.valor && typeof data.valor === 'object' && !Array.isArray(data.valor)) {
    return data.valor as Record<string, any>
  }
  return {}
}

async function writeFallbackMap(supabase: any, nextMap: Record<string, any>): Promise<void> {
  await supabase
    .from('configuracoes')
    .upsert(
      {
        chave: FALLBACK_CONFIG_KEY,
        valor: nextMap,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'chave' }
    )
}

function makeRecordKey(responsavelId: string, campanhaChave: string): string {
  return `${responsavelId}::${campanhaChave}`
}

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const supabase = getAdminClient()
  const { searchParams } = new URL(request.url)
  const campanhaChave = (searchParams.get('campanha_chave') || '').trim()

  let query = supabase
    .from(TABLE_NAME)
    .select('*')
    .order('enviado_em', { ascending: false })
    .limit(10000)

  if (campanhaChave) {
    query = query.eq('campanha_chave', campanhaChave)
  }

  const { data, error } = await query

  if (error) {
    if (isMissingTableError(error)) {
      const fallbackMap = await readFallbackMap(supabase)
      const list = Object.values(fallbackMap).filter((item: any) =>
        campanhaChave ? item?.campanha_chave === campanhaChave : true
      )
      return NextResponse.json({
        envios: list,
        tableExists: false,
      })
    }
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  return NextResponse.json({
    envios: data || [],
    tableExists: true,
  })
}

export async function POST(request: Request) {
  const { user, dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const supabase = getAdminClient()
  try {
    const body = await request.json()
    const itemsRaw = Array.isArray(body?.items) ? body.items : [body]
    const actorName = String(dbUser?.nome || user?.email || 'Equipe').trim()
    const nowIso = new Date().toISOString()

    const rows = itemsRaw
      .filter((it: any) => it && String(it.responsavel_id || '').trim() !== '')
      .map((it: any) => ({
        responsavel_id: String(it.responsavel_id).trim(),
        campanha_chave: String(it.campanha_chave || 'geral').trim() || 'geral',
        segmento: it.segmento ? String(it.segmento).trim() : null,
        link_comunidade: String(it.link_comunidade || '').trim(),
        telefone_normalizado: String(it.telefone_normalizado || '').trim(),
        telefone_exibicao: it.telefone_exibicao ? String(it.telefone_exibicao).trim() : null,
        responsavel_nome: it.responsavel_nome ? String(it.responsavel_nome).trim() : null,
        status: it.status === 'ignorado' ? 'ignorado' : 'enviado',
        enviado_por: String(it.enviado_por || actorName).trim(),
        enviado_em: it.enviado_em || nowIso,
        observacao: it.observacao ? String(it.observacao).trim() : null,
      }))

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Nenhum registro válido enviado.' }, { status: 400 })
    }

    const { data, error } = await supabase
      .from(TABLE_NAME)
      .upsert(rows, { onConflict: 'responsavel_id,campanha_chave' })
      .select()

    if (error) {
      if (isMissingTableError(error)) {
        const fallbackMap = await readFallbackMap(supabase)
        for (const r of rows) {
          const key = makeRecordKey(r.responsavel_id, r.campanha_chave)
          fallbackMap[key] = {
            id: key,
            ...r,
            created_at: fallbackMap[key]?.created_at || nowIso,
            updated_at: nowIso,
          }
        }
        await writeFallbackMap(supabase, fallbackMap)
        return NextResponse.json({
          ok: true,
          envios: rows.map((r: any) => fallbackMap[makeRecordKey(r.responsavel_id, r.campanha_chave)]),
          tableExists: false,
        })
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({
      ok: true,
      envios: data || [],
      tableExists: true,
    })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Erro ao registrar envio.' }, { status: 400 })
  }
}

export async function DELETE(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const supabase = getAdminClient()
  const { searchParams } = new URL(request.url)
  const responsavelId = (searchParams.get('responsavel_id') || '').trim()
  const campanhaChave = (searchParams.get('campanha_chave') || '').trim()
  const resetAllCampaign = searchParams.get('reset_campanha') === 'true'

  if (resetAllCampaign && campanhaChave) {
    const { error } = await supabase
      .from(TABLE_NAME)
      .delete()
      .eq('campanha_chave', campanhaChave)

    if (error) {
      if (isMissingTableError(error)) {
        const fallbackMap = await readFallbackMap(supabase)
        for (const [k, v] of Object.entries(fallbackMap)) {
          if ((v as any)?.campanha_chave === campanhaChave) {
            delete fallbackMap[k]
          }
        }
        await writeFallbackMap(supabase, fallbackMap)
        return NextResponse.json({ ok: true, tableExists: false })
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ ok: true, tableExists: true })
  }

  if (!responsavelId) {
    return NextResponse.json({ error: 'responsavel_id é obrigatório.' }, { status: 400 })
  }

  let query = supabase.from(TABLE_NAME).delete().eq('responsavel_id', responsavelId)
  if (campanhaChave) {
    query = query.eq('campanha_chave', campanhaChave)
  }
  const { error } = await query

  if (error) {
    if (isMissingTableError(error)) {
      const fallbackMap = await readFallbackMap(supabase)
      if (campanhaChave) {
        delete fallbackMap[makeRecordKey(responsavelId, campanhaChave)]
      } else {
        for (const k of Object.keys(fallbackMap)) {
          if (k.startsWith(`${responsavelId}::`)) delete fallbackMap[k]
        }
      }
      await writeFallbackMap(supabase, fallbackMap)
      return NextResponse.json({ ok: true, tableExists: false })
    }
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  return NextResponse.json({ ok: true, tableExists: true })
}

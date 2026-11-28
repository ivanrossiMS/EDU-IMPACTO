import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { createProtectedClient } from '@/lib/server/supabaseAuthFactory'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { calculateSha256, extractClientIp, generateProtocolCode } from '@/lib/contracts/cryptoSignature'

export async function GET(req: NextRequest) {
  const { errorResponse } = await requireStaff(req)
  if (errorResponse) return errorResponse

  const supabase = await createProtectedClient()
  const { searchParams } = new URL(req.url)
  const aluno_id = searchParams.get('aluno_id')

  try {
    let query = supabase
      .from('documentos_emitidos')
      .select('*')
      .order('data_emissao', { ascending: false })

    if (aluno_id) {
      query = query.eq('aluno_id', aluno_id)
    }

    const { data, error } = await query

    if (error) throw error
    return NextResponse.json(data)
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireStaff(req)
  if (errorResponse) return errorResponse

  const supabase = await createProtectedClient()
  try {
    const body = await req.json()
    const { aluno_id, aluno_nome, documento_tipo, emitido_por, conteudo_html } = body

    if (!aluno_id || !documento_tipo) {
      return NextResponse.json({ error: 'Campos obrigatórios ausentes' }, { status: 400 })
    }

    const { data, error } = await supabase
      .from('documentos_emitidos')
      .insert([{ aluno_id, documento_tipo, emitido_por }])
      .select()

    if (error) throw error

    const inserted = data[0]
    const ano = String(new Date().getFullYear())
    const protocolo = generateProtocolCode(ano).replace(/^IMP-/, 'IMP-DOC-')
    const nowIso = inserted?.data_emissao || new Date().toISOString()
    const payloadStr = `${inserted?.id || ''}|${protocolo}|${aluno_id}|${documento_tipo}|${emitido_por || ''}|${nowIso}|${conteudo_html ? String(conteudo_html).slice(0, 4000) : ''}`
    const hashSha256 = calculateSha256(payloadStr)

    try {
      const admin = getAdminClient()
      await admin.from('logs_auditoria').insert({
        tabela_nome: 'documento_escolar_autenticidade',
        registro_id: protocolo,
        acao: 'EMITIR_DOCUMENTO_ESCOLAR',
        dados_novos: {
          documento_emitido_id: inserted?.id || null,
          protocolo,
          hashSha256,
          aluno_id,
          aluno_nome: aluno_nome || null,
          documento_tipo,
          emitido_por: emitido_por || user?.email || 'Secretaria',
          data_emissao: nowIso,
          ip: extractClientIp(req.headers),
        },
        usuario_id: user?.id || null,
        data_hora: nowIso,
      })
    } catch (logErr) {
      console.warn('[API /documentos] Falha ao registrar selo de autenticidade:', logErr)
    }

    return NextResponse.json({ ...inserted, protocolo, hashSha256 })
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}

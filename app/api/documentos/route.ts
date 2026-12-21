import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { createProtectedClient } from '@/lib/server/supabaseAuthFactory'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  calculateAuditTrailHash,
  calculateEventHash,
  calculateSha256,
  extractClientIp,
  generateProtocolCode,
  getPublicValidationUrl,
  parseUserAgent,
} from '@/lib/contracts/cryptoSignature'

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

    const docs = Array.isArray(data) ? data : []
    if (docs.length === 0) return NextResponse.json([])

    // Enriquecer com protocolos, assinaturas e selo SHA-256/PKCS#7 de logs_auditoria
    const sealByDocId = new Map<string, any>()
    try {
      const admin = getAdminClient()
      const { data: logs } = await admin
        .from('logs_auditoria')
        .select('registro_id, dados_novos, data_hora')
        .eq('tabela_nome', 'documento_escolar_autenticidade')
        .order('data_hora', { ascending: false })
        .limit(500)

      for (const l of logs || []) {
        const d = (l.dados_novos || {}) as any
        if (d.documento_emitido_id) {
          sealByDocId.set(String(d.documento_emitido_id), {
            protocolo: d.protocolo || l.registro_id,
            hashSha256: d.hashSha256 || null,
            hashPdfFinalSha256: d.hashPdfFinalSha256 || null,
            storagePdfPath: d.storagePdfPath || null,
            aluno_nome: d.aluno_nome || null,
            representantes: Array.isArray(d.representantes) ? d.representantes : [],
            validationUrl: d.protocolo ? getPublicValidationUrl(d.protocolo) : null,
          })
        }
      }
    } catch {}

    const enriched = docs.map((doc: any) => {
      const seal = sealByDocId.get(String(doc.id))
      return {
        ...doc,
        protocolo: seal?.protocolo || null,
        hashSha256: seal?.hashSha256 || null,
        hashPdfFinalSha256: seal?.hashPdfFinalSha256 || null,
        storagePdfPath: seal?.storagePdfPath || null,
        aluno_nome: seal?.aluno_nome || doc.aluno_nome || null,
        representantes: seal?.representantes || [],
        validationUrl: seal?.validationUrl || null,
      }
    })

    return NextResponse.json(enriched)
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
    const {
      aluno_id,
      aluno_nome,
      aluno_cpf,
      aluno_serie_turma,
      documento_tipo,
      emitido_por,
      conteudo_html,
      unidade,
      representantes,
      posicoes,
      margens,
      incluirAssinatura,
      incluirSelo,
    } = body

    if (!aluno_id || !documento_tipo) {
      return NextResponse.json({ error: 'Campos obrigatórios ausentes' }, { status: 400 })
    }

    const emissorLabel = emitido_por || user?.user_metadata?.nome || user?.email || 'Secretaria'

    const { data, error } = await supabase
      .from('documentos_emitidos')
      .insert([{ aluno_id, documento_tipo, emitido_por: emissorLabel }])
      .select()

    if (error) throw error

    const inserted = data[0]
    const ano = String(new Date().getFullYear())
    const protocolo = generateProtocolCode(ano).replace(/^IMP-/, 'IMP-DOC-')
    const validationUrl = getPublicValidationUrl(protocolo)
    const nowIso = inserted?.data_emissao || new Date().toISOString()

    const repsSanitized = Array.isArray(representantes)
      ? representantes.map((r: any) => ({
          id: r.id || '',
          nome: String(r.nome || '').trim(),
          cargo: String(r.cargo || 'Representante Legal').trim(),
          cpf: String(r.cpf || '').trim(),
          estiloCaligrafico: r.estiloCaligrafico || 'classica',
          assinaturaBase64: r.assinaturaBase64 || null,
        }))
      : []

    const repsSignatureSeed = repsSanitized
      .map(r => `${r.nome}|${r.cargo}|${r.cpf}`)
      .join(';')

    const payloadStr = `${inserted?.id || ''}|${protocolo}|${aluno_id}|${documento_tipo}|${emissorLabel}|${nowIso}|${unidade?.cnpj || ''}|${repsSignatureSeed}|${conteudo_html ? String(conteudo_html).slice(0, 12000) : ''}`
    const hashSha256 = calculateSha256(payloadStr)

    const ip = extractClientIp(req.headers)
    const ua = req.headers.get('user-agent') || ''
    const parsedUa = parseUserAgent(ua)

    const ev1Hash = calculateEventHash('GENESIS', protocolo, nowIso, 'DOCUMENTO_EMITIDO', ip)
    const trilhaAuditoria: any[] = [
      {
        timestamp: nowIso,
        evento: 'DOCUMENTO_EMITIDO',
        descricao: `Documento "${documento_tipo}" emitido para ${aluno_nome || aluno_id} por ${emissorLabel} (IP ${ip}).`,
        ip,
        hash: ev1Hash,
      },
    ]

    if (repsSanitized.length > 0) {
      const ev2Hash = calculateEventHash(ev1Hash, protocolo, nowIso, 'ASSINATURA_ESCOLA', ip)
      trilhaAuditoria.push({
        timestamp: nowIso,
        evento: 'ASSINATURA_ESCOLA',
        descricao: `Chancela eletrônica institucional de ${repsSanitized.map(r => `${r.nome} (${r.cargo})`).join(', ')} (${unidade?.razaoSocial || 'Colégio Impacto'} - CNPJ ${unidade?.cnpj || '04.395.789/0001-88'}).`,
        ip,
        hash: ev2Hash,
      })
    }

    const trilhaAuditoriaHash = calculateAuditTrailHash(trilhaAuditoria)

    try {
      const admin = getAdminClient()
      await admin.from('logs_auditoria').insert({
        tabela_nome: 'documento_escolar_autenticidade',
        registro_id: protocolo,
        acao: 'EMITIR_DOCUMENTO_ESCOLAR',
        dados_novos: {
          documento_emitido_id: inserted?.id || null,
          protocolo,
          validationUrl,
          hashSha256,
          trilhaAuditoriaHash,
          trilhaAuditoria,
          aluno_id,
          aluno_nome: aluno_nome || null,
          aluno_cpf: aluno_cpf || null,
          aluno_serie_turma: aluno_serie_turma || null,
          documento_tipo,
          emitido_por: emissorLabel,
          data_emissao: nowIso,
          unidade: unidade || {
            razaoSocial: 'COLÉGIO IMPACTO CENTRO DE ENSINO LTDA',
            cnpj: '04.395.789/0001-88',
          },
          representantes: repsSanitized,
          posicoes: posicoes || null,
          margens: margens || null,
          incluirAssinatura: Boolean(incluirAssinatura),
          incluirSelo: Boolean(incluirSelo),
          ip,
          dispositivo: parsedUa.device,
          sistemaOperacional: parsedUa.os,
          navegador: parsedUa.browser,
        },
        usuario_id: user?.id || null,
        data_hora: nowIso,
      })
    } catch (logErr) {
      console.warn('[API /documentos] Falha ao registrar selo de autenticidade:', logErr)
    }

    return NextResponse.json({
      ...inserted,
      protocolo,
      validationUrl,
      hashSha256,
      trilhaAuditoriaHash,
      data_emissao: nowIso,
    })
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}

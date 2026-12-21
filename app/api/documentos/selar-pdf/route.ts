import path from 'path'
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { assinarPdfCriptograficamente } from '@/lib/contracts/institutionalCertificate'
import {
  calculateAuditTrailHash,
  calculateEventHash,
  calculateSha256,
  extractClientIp,
} from '@/lib/contracts/cryptoSignature'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireStaff(req)
  if (errorResponse) return errorResponse

  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const rawProtocolo = String(formData.get('protocolo') || '').trim()
    const responseMode = String(formData.get('responseMode') || 'binary')

    if (!file || !rawProtocolo) {
      return NextResponse.json(
        { error: 'Arquivo PDF e protocolo são obrigatórios para selagem criptográfica.' },
        { status: 400 }
      )
    }

    if (file.size > 20 * 1024 * 1024) {
      return NextResponse.json({ error: 'PDF excede o limite de 20 MB.' }, { status: 400 })
    }

    const safeProtocolo = path.basename(rawProtocolo).replace(/[^a-zA-Z0-9._-]/g, '_')
    const rawPdfBytes = new Uint8Array(await file.arrayBuffer())

    const admin = getAdminClient()

    // Busca registro de auditoria existente para enriquecer metadados da assinatura
    const { data: logRow } = await admin
      .from('logs_auditoria')
      .select('id, dados_novos, data_hora')
      .eq('tabela_nome', 'documento_escolar_autenticidade')
      .ilike('registro_id', safeProtocolo)
      .order('data_hora', { ascending: false })
      .limit(1)
      .maybeSingle()

    const dadosAtuais = (logRow?.dados_novos || {}) as any
    const unidadeRazao = dadosAtuais?.unidade?.razaoSocial || 'COLÉGIO IMPACTO CENTRO DE ENSINO LTDA'
    const unidadeCnpj = dadosAtuais?.unidade?.cnpj || '04.395.789/0001-88'
    const reps: any[] = Array.isArray(dadosAtuais?.representantes) ? dadosAtuais.representantes : []
    const repsResumo = reps.length > 0
      ? reps.map(r => `${r.nome} (${r.cargo})`).join('; ')
      : 'Secretaria Escolar'

    // Aplica Assinatura Criptográfica PKCS#7 Detached (/Type /Sig + /ByteRange)
    const signedPdfBytes = await assinarPdfCriptograficamente({
      pdfBytes: rawPdfBytes,
      name: `${unidadeRazao} (CNPJ: ${unidadeCnpj})`,
      reason: `Documento Escolar Oficial (${safeProtocolo}) • Signatários: ${repsResumo} • Lei 14.063/2020 e MP 2.200-2/2001`,
      contactInfo: 'secretaria@colegioimpacto.net',
      location: 'Campo Grande - MS, Brasil',
    })

    const hashPdfFinalSha256 = calculateSha256(signedPdfBytes)
    const storagePdfPath = `emitidos/${safeProtocolo}.pdf`

    // Persiste o PDF selado no Storage para conferência pericial e download futuro
    const { error: uploadErr } = await admin.storage
      .from('documentos')
      .upload(storagePdfPath, Buffer.from(signedPdfBytes), {
        contentType: 'application/pdf',
        cacheControl: '3600',
        upsert: true,
      })

    if (uploadErr) {
      console.warn('[API /documentos/selar-pdf] Erro ao salvar PDF no Storage:', uploadErr)
    }

    const seladoEm = new Date().toISOString()
    const ip = extractClientIp(req.headers)
    const trilhaAnterior: any[] = Array.isArray(dadosAtuais.trilhaAuditoria) ? dadosAtuais.trilhaAuditoria : []
    const prevHash = trilhaAnterior[trilhaAnterior.length - 1]?.hash || dadosAtuais.hashSha256 || hashPdfFinalSha256
    const eventHash = calculateEventHash(
      prevHash,
      safeProtocolo,
      seladoEm,
      'DOCUMENTO_CONCLUIDO',
      ip
    )

    const novaTrilha = [
      ...trilhaAnterior,
      {
        timestamp: seladoEm,
        evento: 'DOCUMENTO_CONCLUIDO',
        descricao: `PDF selado com assinatura criptográfica X.509 PKCS#7 (/Type /Sig e /ByteRange) por ${user?.email || 'Secretaria'}. Hash do PDF final (SHA-256): ${hashPdfFinalSha256}`,
        ip,
        hash: eventHash,
      },
    ]
    const trilhaAuditoriaHash = calculateAuditTrailHash(novaTrilha)
    const hasIcpEnv = Boolean(process.env.INSTITUTIONAL_CERT_P12_BASE64 || process.env.INSTITUTIONAL_CERT_PATH)

    if (logRow?.id) {
      await admin
        .from('logs_auditoria')
        .update({
          dados_novos: {
            ...dadosAtuais,
            hashPdfFinalSha256,
            storagePdfPath: uploadErr ? null : storagePdfPath,
            seladoEm,
            certificadoTipo: hasIcpEnv ? 'Certificado Digital A1 ICP-Brasil (PKCS#7)' : 'Certificado X.509 Corporativo Institucional (PKCS#7)',
            trilhaAuditoria: novaTrilha,
            trilhaAuditoriaHash,
          },
        })
        .eq('id', logRow.id)
    }

    if (responseMode === 'json') {
      return NextResponse.json({
        success: true,
        protocolo: safeProtocolo,
        hashPdfFinalSha256,
        trilhaAuditoriaHash,
        seladoEm,
        storagePdfPath: uploadErr ? null : storagePdfPath,
        pdfBase64: Buffer.from(signedPdfBytes).toString('base64'),
      })
    }

    return new NextResponse(Buffer.from(signedPdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="Documento_Oficial_${safeProtocolo}.pdf"`,
        'X-Protocolo': safeProtocolo,
        'X-Hash-Sha256': hashPdfFinalSha256,
        'Cache-Control': 'no-store',
      },
    })
  } catch (err: any) {
    console.error('[API /documentos/selar-pdf] Erro:', err)
    return NextResponse.json({ error: err.message || 'Falha ao selar PDF criptograficamente' }, { status: 500 })
  }
}

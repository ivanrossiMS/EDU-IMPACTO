/**
 * lib/server/documentoEscolarValidation.ts
 *
 * Consulta e formatação pericial de documentos escolares emitidos pela Secretaria
 * (tabela `logs_auditoria` com `tabela_nome = 'documento_escolar_autenticidade'`).
 */

import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  calculateAuditTrailHash,
  maskCpf,
  maskName,
} from '@/lib/contracts/cryptoSignature'

export interface DocumentoEscolarLogRecord {
  id: string
  registro_id: string
  data_hora: string
  dados_novos: any
}

/**
 * Busca um documento escolar emitido pelo protocolo (IMP-DOC-...) ou pelo hash SHA-256
 * (seja o hash original do conteúdo ou o hash final do PDF selado criptograficamente).
 */
export async function buscarDocumentoEscolarPorCodigoOuHash(
  codigoOuHash: string
): Promise<DocumentoEscolarLogRecord | null> {
  const clean = String(codigoOuHash || '').trim()
  if (!clean) return null

  const supabase = getAdminClient()
  const upper = clean.toUpperCase()

  // 1. Busca direta por registro_id (protocolo)
  try {
    const { data: byProtocol } = await supabase
      .from('logs_auditoria')
      .select('id, registro_id, data_hora, dados_novos')
      .eq('tabela_nome', 'documento_escolar_autenticidade')
      .ilike('registro_id', upper)
      .order('data_hora', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (byProtocol) return byProtocol as DocumentoEscolarLogRecord
  } catch (err) {
    console.warn('[DocEscolarValidation] Erro na busca por protocolo:', err)
  }

  // 2. Busca por hash SHA-256 (original ou PDF final selado)
  try {
    const { data: rows } = await supabase
      .from('logs_auditoria')
      .select('id, registro_id, data_hora, dados_novos')
      .eq('tabela_nome', 'documento_escolar_autenticidade')
      .order('data_hora', { ascending: false })
      .limit(500)

    if (Array.isArray(rows)) {
      const match = rows.find((r: any) => {
        const d = r.dados_novos || {}
        return (
          String(d.protocolo || '').toUpperCase() === upper ||
          String(d.hashSha256 || '').toUpperCase() === upper ||
          String(d.hashPdfFinalSha256 || '').toUpperCase() === upper ||
          String(d.trilhaAuditoriaHash || '').toUpperCase() === upper
        )
      })
      if (match) return match as DocumentoEscolarLogRecord
    }
  } catch (err) {
    console.warn('[DocEscolarValidation] Erro na busca por hash:', err)
  }

  return null
}

/**
 * Baixa o PDF final selado do Storage pelo protocolo ou caminho salvo.
 */
export async function baixarPdfDocumentoEscolar(protocoloOuCodigo: string): Promise<{
  buffer: Buffer
  fileName: string
} | null> {
  const rec = await buscarDocumentoEscolarPorCodigoOuHash(protocoloOuCodigo)
  if (!rec) return null

  const d = rec.dados_novos || {}
  const safeProtocolo = String(d.protocolo || rec.registro_id || '').replace(/[^a-zA-Z0-9._-]/g, '_')
  const storagePath = d.storagePdfPath || (safeProtocolo ? `emitidos/${safeProtocolo}.pdf` : '')
  if (!storagePath) return null

  const supabase = getAdminClient()
  try {
    const { data, error } = await supabase.storage.from('documentos').download(storagePath)
    if (error || !data) return null
    const ab = await data.arrayBuffer()
    if (ab.byteLength < 100) return null
    return {
      buffer: Buffer.from(ab),
      fileName: `Documento_Oficial_${safeProtocolo}.pdf`,
    }
  } catch {
    return null
  }
}

/**
 * Constrói o Dossiê Pericial completo compatível com ValidarAssinaturaClient.
 */
export async function montarDossierDocumentoEscolar(codigoOuHash: string) {
  const rec = await buscarDocumentoEscolarPorCodigoOuHash(codigoOuHash)
  if (!rec) return null

  const d = rec.dados_novos || {}
  const protocolo = String(d.protocolo || rec.registro_id || '').trim()
  const dataEmissao = d.data_emissao || rec.data_hora
  const repsRaw: any[] = Array.isArray(d.representantes) ? d.representantes : []
  const unidade = d.unidade || {}

  let cfgLogo: string | null = null
  try {
    const supabase = getAdminClient()
    const { data: logoRow } = await supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'cfgEscolaLogo')
      .maybeSingle()
    cfgLogo = logoRow?.valor || null
  } catch {}

  const representantesNormalizados = repsRaw.map((r: any, idx: number) => ({
    id: r.id || `rep_${idx + 1}`,
    nome: r.nome || 'Representante Legal',
    cargo: r.cargo || 'Representante Legal',
    cpf: r.cpf ? maskCpf(r.cpf) : undefined,
    estiloCaligrafico: r.estiloCaligrafico || 'classica',
    assinaturaBase64: r.assinaturaBase64 || null,
  }))

  const repPrincipal = representantesNormalizados[0]
  const trilhaAuditoria: Array<{
    timestamp: string
    evento: string
    descricao: string
    ip?: string
    hash?: string
  }> = Array.isArray(d.trilhaAuditoria) && d.trilhaAuditoria.length > 0
    ? d.trilhaAuditoria
    : [
        {
          timestamp: dataEmissao,
          evento: 'DOCUMENTO_EMITIDO',
          descricao: `Documento "${d.documento_tipo || 'Documento Escolar'}" emitido para ${d.aluno_nome || 'Aluno'} por ${d.emitido_por || 'Secretaria'}.`,
          ip: d.ip || '127.0.0.1',
          hash: d.hashSha256 || '',
        },
        ...(representantesNormalizados.length > 0
          ? [
              {
                timestamp: dataEmissao,
                evento: 'ASSINATURA_ESCOLA',
                descricao: `Chancela eletrônica institucional aplicada por ${representantesNormalizados.map(r => `${r.nome} (${r.cargo})`).join(', ')}.`,
                ip: d.ip || '127.0.0.1',
                hash: d.hashSha256 || '',
              },
            ]
          : []),
        ...(d.hashPdfFinalSha256
          ? [
              {
                timestamp: d.seladoEm || dataEmissao,
                evento: 'DOCUMENTO_CONCLUIDO',
                descricao: `PDF selado criptograficamente com certificado X.509 PKCS#7 (/ByteRange) e armazenado em custódia digital.`,
                ip: d.ip || '127.0.0.1',
                hash: d.hashPdfFinalSha256,
              },
            ]
          : []),
      ]

  const trilhaAuditoriaHash =
    d.trilhaAuditoriaHash || calculateAuditTrailHash(trilhaAuditoria)

  return {
    valido: true,
    tipoDossier: 'documento_escolar' as const,
    status: 'assinado',
    statusDescricao: d.hashPdfFinalSha256
      ? 'Documento Escolar Oficial Assinado e Selado Digitalmente (PKCS#7)'
      : 'Documento Escolar Oficial Autenticado pela Secretaria',
    protocolo,
    tituloDocumento: d.documento_tipo || 'Documento Escolar Oficial',
    anoLetivo: new Date(dataEmissao).getFullYear().toString(),
    alunoNome: d.aluno_nome || `Aluno #${d.aluno_id || ''}`,
    alunoCpfMascarado: d.aluno_cpf ? maskCpf(d.aluno_cpf) : '—',
    alunoSerieTurma: d.aluno_serie_turma || 'Ensino Regular',
    responsavelNomeMascarado: d.emitido_por || 'Secretaria Escolar',
    responsavelNome: d.emitido_por || 'Secretaria Escolar',
    responsavelEstiloCaligrafico: 'formal',
    responsavelAssinaturaBase64: null,
    responsavelCpfMascarado: 'Emissor Institucional Autenticado',
    responsavelEmailMascarado: 'secretaria@colegioimpacto.net',
    responsavelTelefoneMascarado: 'Uso Administrativo Interno',
    responsavelParentesco: 'Emissão Oficial • Secretaria Escolar',
    dataCriacao: dataEmissao,
    dataAssinatura: d.seladoEm || dataEmissao,
    documentoOriginalHash: d.hashSha256 || 'N/A',
    documentoAssinadoHash: d.hashPdfFinalSha256 || d.hashSha256 || 'Emissão impressa sem PDF armazenado',
    trilhaAuditoriaHash,
    logoUrl: cfgLogo || '/logo-impacto-clean.png',
    escolaRepresentante: {
      nome: repPrincipal?.nome || 'SECRETARIA ESCOLAR',
      cargo: repPrincipal?.cargo || 'Instituição de Ensino',
      razaoSocial: unidade.razaoSocial || 'COLÉGIO IMPACTO CENTRO DE ENSINO LTDA',
      cnpj: unidade.cnpj || '04.395.789/0001-88',
      estiloCaligrafico: repPrincipal?.estiloCaligrafico || 'classica',
      assinaturaBase64: repPrincipal?.assinaturaBase64 || null,
      dataHoraAssinatura: dataEmissao,
      semAssinaturaRepresentante: representantesNormalizados.length === 0,
      representantes: representantesNormalizados,
    },
    metadadosTecnicos: {
      ip: d.ip || 'Protegido',
      dispositivo: d.dispositivo || 'Estação Secretaria Escolar',
      sistemaOperacional: d.sistemaOperacional || 'SO Verificado',
      navegador: d.navegador || 'Navegador Web',
      dataHoraAssinatura: d.seladoEm || dataEmissao,
    },
    trilhaAuditoria,
    downloadDisponivel: Boolean(d.storagePdfPath),
    pdfBase64: null,
    certificadoTipo: d.certificadoTipo || (d.hashPdfFinalSha256 ? 'X.509 PKCS#7 Institucional' : null),
  }
}

export function maskStudentOrIssuerName(name?: string | null): string {
  return maskName(name)
}

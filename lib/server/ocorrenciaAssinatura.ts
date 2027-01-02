import crypto from 'crypto'
import {
  calculateSha256,
  extractClientIp,
  generateProtocolCode,
  maskCpf,
  parseUserAgent,
} from '@/lib/contracts/cryptoSignature'
import { formatarCPF, formatTimestampSelo, validarCPF } from '@/lib/contracts/sealUtils'
import { getOcorrenciaAnexo, parseOcorrenciaDados, type OcorrenciaAnexoInfo } from '@/lib/utils/ocorrenciaAnexo'

function getOcorrenciaHmacSecrets(): string[] {
  const ordered = [
    process.env.OCORRENCIA_HMAC_SECRET,
    process.env.APP_HMAC_SECRET,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.LEGACY_HMAC_SECRET,
    process.env.LEGACY_SUPABASE_SERVICE_ROLE_KEY,
    process.env.NEXTAUTH_SECRET,
  ]
  const unique = Array.from(new Set(ordered.filter((s): s is string => Boolean(s && s.trim())).map(s => s.trim())))
  return unique.length > 0 ? unique : ['impacto-edu-ocorrencias-sign-hmac-2026']
}

const MAX_ATTACHMENT_HASH_BYTES = 25 * 1024 * 1024

export interface OcorrenciaAssinaturaDigital {
  versao: string
  tipo: 'ASSINATURA_ELETRONICA_AVANCADA'
  baseLegal: string
  status: 'valida'
  protocolo: string
  assinadoEm: string
  dataHoraFormatada: string
  signatarioNome: string
  signatarioUsuarioId: string
  signatarioEmail: string | null
  signatarioCpfMascarado: string
  signatarioCpfHashSha256: string
  alunoId: string
  ocorrenciaId: string
  anexoNome: string
  anexoUrl: string
  anexoTamanho: number | null
  anexoHashSha256: string
  anexoHashTipo: 'arquivo_sha256' | 'metadados_sha256'
  documentoHashSha256: string
  assinaturaHashSha256: string
  seloHmacSha256: string
  ip: string
  dispositivo: string
  sistemaOperacional: string
  navegador: string
  userAgent: string
}

function createHmacHex(data: string, secret?: string): string {
  const key = secret || getOcorrenciaHmacSecrets()[0]
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest('hex').toUpperCase()
}

function verifyHmacHexWithRotation(data: string, actualHex: string): boolean {
  for (const secret of getOcorrenciaHmacSecrets()) {
    if (safeTimingEqualHex(createHmacHex(data, secret), actualHex)) {
      return true
    }
  }
  return false
}

function safeTimingEqualHex(expectedHex: string, actualHex: string): boolean {
  if (!expectedHex || !actualHex || expectedHex.length !== actualHex.length) return false
  try {
    return crypto.timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(actualHex, 'hex'))
  } catch {
    return false
  }
}

export function computeOcorrenciaDocumentHash(oc: any, anexo?: OcorrenciaAnexoInfo | null): string {
  const dados = parseOcorrenciaDados(oc?.dados)
  const resolvedAnexo = anexo ?? getOcorrenciaAnexo(oc)
  const alunoId = String(oc?.aluno_id || dados.alunoId || dados.aluno_id || '').replace(/^a_?/, '').trim()
  const canonicalPayload = [
    String(oc?.id || '').trim(),
    alunoId,
    String(oc?.data || '').trim(),
    String(oc?.descricao || '').trim(),
    String(resolvedAnexo?.url || '').trim(),
    String(resolvedAnexo?.name || '').trim(),
    String(resolvedAnexo?.size || 0),
  ].join('|')

  return calculateSha256(canonicalPayload)
}

export function computeCanonicalSignatureHash(fields: {
  protocolo: string
  ocorrenciaId: string
  alunoId: string
  signatarioNome: string
  signatarioCpfHashSha256: string
  assinadoEm: string
  documentoHashSha256: string
  anexoHashSha256: string
  ip: string
}): string {
  const payload = [
    fields.protocolo,
    fields.ocorrenciaId,
    fields.alunoId,
    fields.signatarioNome,
    fields.signatarioCpfHashSha256,
    fields.assinadoEm,
    fields.documentoHashSha256,
    fields.anexoHashSha256,
    fields.ip,
  ].join('|')

  return calculateSha256(payload)
}

async function computeAttachmentSha256(anexo: OcorrenciaAnexoInfo): Promise<{
  hash: string
  tipo: 'arquivo_sha256' | 'metadados_sha256'
}> {
  const fallbackHash = calculateSha256(
    `${anexo.url}|${anexo.name}|${anexo.size || 0}|${anexo.mime}`
  )

  if (!anexo.url.startsWith('http://') && !anexo.url.startsWith('https://')) {
    return { hash: fallbackHash, tipo: 'metadados_sha256' }
  }

  if (anexo.size && anexo.size > MAX_ATTACHMENT_HASH_BYTES) {
    return { hash: fallbackHash, tipo: 'metadados_sha256' }
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 4500)
  try {
    const res = await fetch(anexo.url, {
      method: 'GET',
      signal: controller.signal,
      cache: 'no-store',
    })
    if (!res.ok) {
      return { hash: fallbackHash, tipo: 'metadados_sha256' }
    }
    const contentLength = Number(res.headers.get('content-length') || 0)
    if (contentLength > MAX_ATTACHMENT_HASH_BYTES) {
      return { hash: fallbackHash, tipo: 'metadados_sha256' }
    }
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.byteLength === 0 || buf.byteLength > MAX_ATTACHMENT_HASH_BYTES) {
      return { hash: fallbackHash, tipo: 'metadados_sha256' }
    }
    return { hash: calculateSha256(buf), tipo: 'arquivo_sha256' }
  } catch {
    return { hash: fallbackHash, tipo: 'metadados_sha256' }
  } finally {
    clearTimeout(timeoutId)
  }
}

export async function buildOcorrenciaAssinaturaDigital(params: {
  existingOc: any
  anexo: OcorrenciaAnexoInfo
  cpfRaw: string
  signatarioNome: string
  signatarioUsuarioId: string
  signatarioEmail?: string | null
  requestHeaders?: Headers
  assinadoEm?: string
}): Promise<OcorrenciaAssinaturaDigital> {
  const cpfDigits = String(params.cpfRaw || '').replace(/\D/g, '')
  if (!validarCPF(cpfDigits)) {
    throw new Error('CPF inválido para assinatura digital.')
  }

  const dados = parseOcorrenciaDados(params.existingOc?.dados)
  const ocorrenciaId = String(params.existingOc?.id || '').trim()
  const alunoId = String(params.existingOc?.aluno_id || dados.alunoId || dados.aluno_id || '')
    .replace(/^a_?/, '')
    .trim()
  const assinadoEm = params.assinadoEm || new Date().toISOString()
  const anoRef = String(dados.ano || params.existingOc?.data?.slice(0, 4) || new Date().getFullYear())
  const protocolo = generateProtocolCode(anoRef).replace(/^IMP-/, 'OC-')
  const formattedCpf = formatarCPF(cpfDigits)
  const signatarioCpfMascarado = maskCpf(formattedCpf)
  const signatarioCpfHashSha256 = calculateSha256(`${ocorrenciaId}|${cpfDigits}`)

  const ip = params.requestHeaders ? extractClientIp(params.requestHeaders) : '127.0.0.1 (Ambiente Interno)'
  const rawUa = params.requestHeaders?.get('user-agent') || ''
  const uaInfo = parseUserAgent(rawUa)

  const [anexoHashRes] = await Promise.all([computeAttachmentSha256(params.anexo)])
  const documentoHashSha256 = computeOcorrenciaDocumentHash(params.existingOc, params.anexo)

  const assinaturaHashSha256 = computeCanonicalSignatureHash({
    protocolo,
    ocorrenciaId,
    alunoId,
    signatarioNome: params.signatarioNome,
    signatarioCpfHashSha256,
    assinadoEm,
    documentoHashSha256,
    anexoHashSha256: anexoHashRes.hash,
    ip,
  })

  const seloHmacSha256 = createHmacHex(assinaturaHashSha256)

  return {
    versao: '1.0',
    tipo: 'ASSINATURA_ELETRONICA_AVANCADA',
    baseLegal: 'MP nº 2.200-2/2001 (Art. 10, § 2º) e Lei nº 14.063/2020',
    status: 'valida',
    protocolo,
    assinadoEm,
    dataHoraFormatada: formatTimestampSelo(assinadoEm),
    signatarioNome: params.signatarioNome,
    signatarioUsuarioId: params.signatarioUsuarioId,
    signatarioEmail: params.signatarioEmail || null,
    signatarioCpfMascarado,
    signatarioCpfHashSha256,
    alunoId,
    ocorrenciaId,
    anexoNome: params.anexo.name,
    anexoUrl: params.anexo.url,
    anexoTamanho: params.anexo.size,
    anexoHashSha256: anexoHashRes.hash,
    anexoHashTipo: anexoHashRes.tipo,
    documentoHashSha256,
    assinaturaHashSha256,
    seloHmacSha256,
    ip,
    dispositivo: uaInfo.device,
    sistemaOperacional: uaInfo.os,
    navegador: uaInfo.browser,
    userAgent: rawUa.slice(0, 200),
  }
}

export function verifyOcorrenciaAssinaturaDigital(oc: any): {
  hasSignature: boolean
  valid: boolean
  reason?: string
} {
  const dados = parseOcorrenciaDados(oc?.dados)
  const sig: OcorrenciaAssinaturaDigital | undefined = oc?.assinatura_digital || dados.assinatura_digital
  if (!sig || typeof sig !== 'object') {
    return { hasSignature: false, valid: false, reason: 'Sem assinatura digital registrada.' }
  }

  const expectedDocHash = computeOcorrenciaDocumentHash(oc)
  if (!safeTimingEqualHex(expectedDocHash, String(sig.documentoHashSha256 || ''))) {
    return { hasSignature: true, valid: false, reason: 'Hash do documento/anexo divergente.' }
  }

  const expectedSigHash = computeCanonicalSignatureHash({
    protocolo: String(sig.protocolo || ''),
    ocorrenciaId: String(sig.ocorrenciaId || ''),
    alunoId: String(sig.alunoId || ''),
    signatarioNome: String(sig.signatarioNome || ''),
    signatarioCpfHashSha256: String(sig.signatarioCpfHashSha256 || ''),
    assinadoEm: String(sig.assinadoEm || ''),
    documentoHashSha256: expectedDocHash,
    anexoHashSha256: String(sig.anexoHashSha256 || ''),
    ip: String(sig.ip || ''),
  })

  if (!safeTimingEqualHex(expectedSigHash, String(sig.assinaturaHashSha256 || ''))) {
    return { hasSignature: true, valid: false, reason: 'Hash da assinatura divergente.' }
  }

  if (!verifyHmacHexWithRotation(expectedSigHash, String(sig.seloHmacSha256 || ''))) {
    return { hasSignature: true, valid: false, reason: 'Selo HMAC inválido.' }
  }

  return { hasSignature: true, valid: true }
}

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  formatOcorrenciaFileSize,
  getOcorrenciaAnexo,
  normalizeOcorrenciaRecord,
  parseOcorrenciaDados,
} from '../lib/utils/ocorrenciaAnexo.ts'
import {
  buildOcorrenciaAssinaturaDigital,
  verifyOcorrenciaAssinaturaDigital,
} from '../lib/server/ocorrenciaAssinatura.ts'

const ROOT = process.cwd()

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

test('normalizeOcorrenciaRecord - normaliza campos planos, dados JSONB, ciência e anexos', () => {
  const row = {
    id: 'OC-100',
    aluno_id: 'a_004697',
    descricao: 'Relato de teste',
    data: '2026-11-28',
    status: 'aberta',
    dados: {
      turma_id: 'T1',
      ano: '2026',
      anexoUrl: 'https://proj.supabase.co/storage/v1/object/public/comunicados-midia/ocorrencias/1732800000000_evidencia.webp?v=1',
      anexoNome: '',
      anexoTipo: '',
      anexoTamanho: 245760,
      ciencia_responsavel: true,
      data_ciencia: '2026-11-28T15:10:00.000Z',
      responsavel_ciencia: 'Maria Silva',
    },
  }

  const normalized = normalizeOcorrenciaRecord(row, { T1: '4º ANO A - MATUTINO' })
  assert.equal(normalized.aluno_id, '004697')
  assert.equal(normalized.alunoId, '004697')
  assert.equal(normalized.turmaNome, '4º ANO A - MATUTINO')
  assert.equal(normalized.ano, '2026')
  assert.equal(normalized.ciencia_responsavel, true)
  assert.equal(normalized.responsavel_ciencia, 'Maria Silva')
  assert.equal(normalized.anexoNome, 'evidencia.webp')
  assert.equal(normalized.anexoTipo, 'image/webp')
  assert.equal(normalized.anexoTamanho, 245760)
})

test('getOcorrenciaAnexo - classifica corretamente imagem, PDF, vídeo, áudio, documento e formatos legados', () => {
  const imgAnexo = getOcorrenciaAnexo({
    dados: {
      anexoUrl: 'https://proj.supabase.co/storage/v1/object/public/comunicados-midia/ocorrencias/foto.webp',
      anexoNome: 'foto.webp',
      anexoTipo: 'image/webp',
      anexoTamanho: 102400,
    },
  })
  assert.equal(imgAnexo?.kind, 'image')
  assert.equal(imgAnexo?.sizeLabel, '100 KB')

  const pdfAnexo = getOcorrenciaAnexo({
    anexoUrl: 'https://proj.supabase.co/storage/v1/object/public/comunicados-midia/ocorrencias/1234567890_ata.pdf?token=abc',
    anexoNome: 'ata.pdf',
    anexoTipo: '',
    anexoTamanho: 2 * 1024 * 1024,
  })
  assert.equal(pdfAnexo?.kind, 'pdf')
  assert.equal(pdfAnexo?.mime, 'application/pdf')
  assert.equal(pdfAnexo?.sizeLabel, '2.0 MB')

  const legacyAnexo = getOcorrenciaAnexo({
    dados: {
      anexos: ['comunicado.docx|https://proj.supabase.co/storage/v1/object/public/comunicados-midia/ocorrencias/comunicado.docx|application/vnd.openxmlformats-officedocument.wordprocessingml.document|45000'],
    },
  })
  assert.equal(legacyAnexo?.kind, 'document')
  assert.equal(legacyAnexo?.name, 'comunicado.docx')
  assert.equal(legacyAnexo?.extension, 'DOCX')

  const videoAnexo = getOcorrenciaAnexo({
    anexoUrl: 'https://proj.supabase.co/storage/v1/object/public/comunicados-midia/ocorrencias/video.mp4',
  })
  assert.equal(videoAnexo?.kind, 'video')

  const audioAnexo = getOcorrenciaAnexo({
    anexoUrl: 'https://proj.supabase.co/storage/v1/object/public/comunicados-midia/ocorrencias/audio.mp3',
  })
  assert.equal(audioAnexo?.kind, 'audio')

  assert.equal(getOcorrenciaAnexo({}), null)
  assert.equal(formatOcorrenciaFileSize(0), '')
  assert.deepEqual(parseOcorrenciaDados('{"a":1}'), { a: 1 })
})

test('Portal dos Responsáveis/Aluno e Colaborador - exibição de anexo, Realtime normalizado e fluxo seguro de ciência', () => {
  const familyPage = readRepoFile('app/agenda-digital/[slug]/ocorrencias/page.tsx')
  assert.ok(familyPage.includes('OcorrenciaAnexoCard'), 'Portal da família deve renderizar OcorrenciaAnexoCard')
  assert.ok(familyPage.includes('normalizeOcorrenciaRecord'), 'Portal da família deve normalizar registros de API e Realtime')
  assert.ok(familyPage.includes('apiFetch(\'/api/ocorrencias\''), 'handleAssinar deve usar apiFetch para incluir Bearer token no mobile/Capacitor')
  assert.ok(familyPage.includes('responsavel_ciencia'), 'handleAssinar deve enviar e exibir responsavel_ciencia')
  assert.ok(familyPage.includes('filtersOpen'), 'Botão Filtros na página de ocorrências deve ser funcional')
  assert.ok(!familyPage.includes('ReenviarPushModal'), 'Página da família não deve expor ReenviarPushModal')
  assert.ok(!familyPage.includes('/api/ocorrencias/reenviar-push'), 'Página da família não deve chamar /api/ocorrencias/reenviar-push')
  assert.ok(!familyPage.includes('(params as any)?.slug') && !familyPage.includes('params.slug'), 'Não deve acessar params.slug diretamente sem unwrap no Next.js 16')

  const colabPage = readRepoFile('app/agenda-digital/colaborador/ocorrencias/page.tsx')
  assert.ok(colabPage.includes('OcorrenciaAnexoCard'), 'Portal do colaborador deve exibir anexos das ocorrências')
  assert.ok(colabPage.includes('normalizeOcorrenciaRecord'), 'Portal do colaborador deve normalizar ocorrências')

  const acadPage = readRepoFile('app/(app)/academico/ocorrencias/page.tsx')
  assert.ok(acadPage.includes('OcorrenciaAnexoCard'), 'Drawer acadêmico deve renderizar OcorrenciaAnexoCard')
  assert.ok(acadPage.includes('disabled={isUploading}'), 'Botão Salvar Ocorrência deve ficar desabilitado durante upload de anexo')
  assert.ok(acadPage.includes('resolveMimeType'), 'Upload no modal deve resolver MIME type mesmo quando file.type vier vazio')
})

test('API /api/ocorrencias e CSP - normalização, proteção contra recursão de dados, bloqueio de aluno e frame-src PDF', () => {
  const routeSrc = readRepoFile('app/api/ocorrencias/route.ts')
  assert.ok(routeSrc.includes('normalizeOcorrenciaRecord'), 'API /api/ocorrencias deve usar normalizeOcorrenciaRecord')
  assert.ok(routeSrc.includes('dados: _ignoredDados'), 'buildRow deve remover dados aninhado para evitar recursão dados.dados')
  assert.ok(routeSrc.includes('Apenas responsáveis podem assinar ciência de ocorrências.'), 'POST /api/ocorrencias deve impedir aluno de assinar ciência')
  assert.ok(routeSrc.includes('validarCPF') && routeSrc.includes('buildOcorrenciaAssinaturaDigital'), 'POST /api/ocorrencias deve exigir CPF válido e gerar assinatura digital quando houver anexo')
  assert.ok(routeSrc.includes('verifyOcorrenciaAssinaturaDigital'), 'API deve verificar integridade criptográfica da assinatura digital')

  const nextConfigSrc = readRepoFile('next.config.ts')
  assert.ok(nextConfigSrc.includes('https://*.supabase.co'), 'CSP frame-src deve permitir visualização inline de PDFs hospedados no Supabase')
})

test('Assinatura Digital com CPF - geração de hashes, protocolo, selo HMAC e detecção de adulteração', async () => {
  const existingOc = {
    id: 'OC-DIG-1',
    aluno_id: '4697',
    data: '2026-11-28',
    descricao: 'Aluno apresentou documento médico/evidência.',
    dados: {
      ano: '2026',
      anexoUrl: 'data:text/plain;base64,VGVzdGU=',
      anexoNome: 'evidencia.txt',
      anexoTipo: 'text/plain',
      anexoTamanho: 5,
    },
  }
  const anexo = getOcorrenciaAnexo(existingOc)
  assert.ok(anexo)

  await assert.rejects(
    () =>
      buildOcorrenciaAssinaturaDigital({
        existingOc,
        anexo,
        cpfRaw: '111.111.111-11',
        signatarioNome: 'Maria Silva',
        signatarioUsuarioId: 'user-1',
      }),
    /CPF inválido/
  )

  const sig = await buildOcorrenciaAssinaturaDigital({
    existingOc,
    anexo,
    cpfRaw: '52998224725',
    signatarioNome: 'Maria Silva',
    signatarioUsuarioId: 'user-1',
    signatarioEmail: 'maria@exemplo.com',
  })

  assert.match(sig.protocolo, /^OC-2026-[A-Z0-9]{6}$/)
  assert.equal(sig.signatarioCpfMascarado, '***.982.***-**')
  assert.equal(sig.documentoHashSha256.length, 64)
  assert.equal(sig.anexoHashSha256.length, 64)
  assert.equal(sig.assinaturaHashSha256.length, 64)
  assert.equal(sig.seloHmacSha256.length, 64)

  const signedOc = {
    ...existingOc,
    dados: {
      ...existingOc.dados,
      ciencia_responsavel: true,
      assinatura_digital: sig,
    },
  }

  const validCheck = verifyOcorrenciaAssinaturaDigital(signedOc)
  assert.equal(validCheck.hasSignature, true)
  assert.equal(validCheck.valid, true)

  const tamperedDesc = { ...signedOc, descricao: 'Texto alterado indevidamente' }
  assert.equal(verifyOcorrenciaAssinaturaDigital(tamperedDesc).valid, false)

  const tamperedHmac = {
    ...signedOc,
    dados: {
      ...signedOc.dados,
      assinatura_digital: { ...sig, seloHmacSha256: '0'.repeat(64) },
    },
  }
  assert.equal(verifyOcorrenciaAssinaturaDigital(tamperedHmac).valid, false)

  const familyPage = readRepoFile('app/agenda-digital/[slug]/ocorrencias/page.tsx')
  assert.ok(familyPage.includes('OcorrenciaAssinaturaModal') && familyPage.includes('OcorrenciaAssinaturaComprovante'))
  const colabPage = readRepoFile('app/agenda-digital/colaborador/ocorrencias/page.tsx')
  assert.ok(colabPage.includes('OcorrenciaAssinaturaComprovante'))
  const acadPage = readRepoFile('app/(app)/academico/ocorrencias/page.tsx')
  assert.ok(acadPage.includes('OcorrenciaAssinaturaComprovante'))
})

test('modal in-app do anexo suporta PDF canvas com zoom, download, compartilhamento e assinatura na própria tela', () => {
  const modal = readRepoFile('components/ocorrencias/OcorrenciaAnexoModal.tsx')
  assert.ok(modal.includes('PdfCanvasViewer'))
  assert.ok(modal.includes('enableGestures={true}'))
  assert.ok(modal.includes('navigator.share'))
  assert.ok(modal.includes('Baixar'))
  assert.ok(modal.includes('Compartilhar'))
  assert.ok(modal.includes('Assinar Ciência Digital (CPF)'))
  assert.ok(modal.includes('onRequestSign'))

  const card = readRepoFile('components/ocorrencias/OcorrenciaAnexoCard.tsx')
  assert.ok(card.includes('OcorrenciaAnexoModal'))
  assert.ok(card.includes('onRequestSign'))

  const cpfModal = readRepoFile('components/ocorrencias/OcorrenciaAssinaturaModal.tsx')
  assert.ok(cpfModal.includes('zIndex: 100020'))

  const familyPage = readRepoFile('app/agenda-digital/[slug]/ocorrencias/page.tsx')
  assert.ok(familyPage.includes('onRequestSign={() => handleAssinar(o.id)}'))
})

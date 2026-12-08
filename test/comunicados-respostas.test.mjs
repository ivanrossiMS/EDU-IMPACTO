import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  canUserDeleteComunicadoResposta,
  canUserPostAsRemetente,
} from '../lib/server/comunicadosRespostasAuth.ts'
import {
  buildAttachmentViewerItem,
  detectAttachmentMediaType,
  extractRespostaAttachmentUrls,
  parseRespostaAnexo,
  sanitizeComunicadoResposta,
} from '../lib/comunicadosRespostasUtils.ts'

const ROOT = process.cwd()

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

test('Responsável pode excluir o próprio comentário com anexo no comunicado do filho', () => {
  const allowed = canUserDeleteComunicadoResposta({
    user: {
      id: 'auth-mae-1',
      email: 'ivan.rossi2@example.com',
      app_metadata: {},
    },
    msg: {
      remetente_id: '4697',
      is_admin: false,
      anexos: [
        'https://cdn.example.com/storage/v1/object/public/comunicados-midia/uploads/123_foto.jpg',
        {
          __author__: {
            id: 'auth-mae-1',
            auth_id: 'auth-mae-1',
            responsavel_id: null,
            email: 'ivan.rossi2@example.com',
            nome: 'ivan.rossi2+',
            foto: null,
          },
        },
      ],
    },
    isStaff: false,
    canViewAllThreads: false,
    authAlunoIds: new Set(['4697']),
    authRespIds: new Set(['resp-88']),
  })

  assert.equal(allowed, true)
})

test('Segundo responsável do mesmo aluno NÃO pode excluir comentário do outro responsável', () => {
  const allowed = canUserDeleteComunicadoResposta({
    user: {
      id: 'auth-pai-2',
      email: 'outro.responsavel@example.com',
      app_metadata: {},
    },
    msg: {
      remetente_id: '4697',
      is_admin: false,
      anexos: [
        'https://cdn.example.com/storage/v1/object/public/comunicados-midia/uploads/123_foto.jpg',
        {
          __author__: {
            id: 'auth-mae-1',
            auth_id: 'auth-mae-1',
            responsavel_id: 'resp-88',
            email: 'ivan.rossi2@example.com',
          },
        },
      ],
    },
    isStaff: false,
    canViewAllThreads: false,
    authAlunoIds: new Set(['4697']),
    authRespIds: new Set(['resp-99']),
  })

  assert.equal(allowed, false)
})

test('Família/Aluno NUNCA pode excluir resposta da escola/admin (is_admin=true), mesmo tendo o mesmo remetente_id do aluno', () => {
  const allowed = canUserDeleteComunicadoResposta({
    user: {
      id: 'auth-mae-1',
      email: 'ivan.rossi2@example.com',
      app_metadata: { aluno_id: '4697' },
    },
    msg: {
      remetente_id: '4697',
      is_admin: true,
      anexos: [],
    },
    isStaff: false,
    canViewAllThreads: false,
    authAlunoIds: new Set(['4697']),
    authRespIds: new Set(['resp-88']),
  })

  assert.equal(allowed, false)
})

test('Fallback legado (sem __author__) permite exclusão apenas para IDs autorizados da própria família', () => {
  const allowedOwn = canUserDeleteComunicadoResposta({
    user: { id: 'auth-mae-1', email: 'mae@example.com' },
    msg: { remetente_id: '4697', is_admin: false, anexos: ['https://cdn.example.com/doc.pdf'] },
    isStaff: false,
    canViewAllThreads: false,
    authAlunoIds: new Set(['4697']),
    authRespIds: new Set(['resp-88']),
  })
  assert.equal(allowedOwn, true)

  const allowedOther = canUserDeleteComunicadoResposta({
    user: { id: 'auth-mae-1', email: 'mae@example.com' },
    msg: { remetente_id: '9999', is_admin: false, anexos: [] },
    isStaff: false,
    canViewAllThreads: false,
    authAlunoIds: new Set(['4697']),
    authRespIds: new Set(['resp-88']),
  })
  assert.equal(allowedOther, false)
})

test('Staff moderador (canViewAllThreads) pode excluir qualquer comentário e colaborador comum só o próprio', () => {
  assert.equal(
    canUserDeleteComunicadoResposta({
      user: { id: 'auth-admin' },
      msg: { remetente_id: '4697', is_admin: false, anexos: [] },
      isStaff: true,
      canViewAllThreads: true,
    }),
    true
  )

  assert.equal(
    canUserDeleteComunicadoResposta({
      user: { id: 'auth-prof-1', email: 'prof1@escola.com' },
      msg: {
        remetente_id: 'f_12',
        is_admin: false,
        anexos: [{ __author__: { auth_id: 'auth-prof-1', id: 'auth-prof-1', email: 'prof1@escola.com' } }],
      },
      isStaff: true,
      canViewAllThreads: false,
      dbUser: { id: '12' },
    }),
    true
  )

  assert.equal(
    canUserDeleteComunicadoResposta({
      user: { id: 'auth-prof-2', email: 'prof2@escola.com' },
      msg: {
        remetente_id: '4697',
        is_admin: true,
        anexos: [{ __author__: { auth_id: 'auth-admin', id: 'sys-1', email: 'dir@escola.com' } }],
      },
      isStaff: true,
      canViewAllThreads: false,
      dbUser: { id: '99' },
    }),
    false
  )
})

test('canUserPostAsRemetente bloqueia IDOR de remetente_id para famílias', () => {
  assert.equal(
    canUserPostAsRemetente({
      user: { id: 'auth-mae-1' },
      remetenteId: '4697',
      isStaff: false,
      authAlunoIds: new Set(['4697']),
      authRespIds: new Set(['resp-88']),
    }),
    true
  )

  assert.equal(
    canUserPostAsRemetente({
      user: { id: 'auth-mae-1' },
      remetenteId: '9999',
      isStaff: false,
      authAlunoIds: new Set(['4697']),
      authRespIds: new Set(['resp-88']),
    }),
    false
  )
})

test('extractRespostaAttachmentUrls e sanitizeComunicadoResposta removem metadados internos e preservam URLs de anexos', () => {
  const rawAnexos = [
    'https://proj.supabase.co/storage/v1/object/public/comunicados-midia/uploads/a.png',
    'comprovante.pdf|https://proj.supabase.co/storage/v1/object/public/comunicados-midia/uploads/b.pdf|application/pdf|1024',
    { __reactions__: [{ emoji: '❤️', user_id: '4697', user_name: 'Mãe' }] },
    { __author__: { auth_id: 'auth-mae-1', nome: 'Mãe', foto: 'https://foto.jpg', id: 'auth-mae-1' } },
  ]

  const urls = extractRespostaAttachmentUrls(rawAnexos)
  assert.deepEqual(urls, [
    'https://proj.supabase.co/storage/v1/object/public/comunicados-midia/uploads/a.png',
    'https://proj.supabase.co/storage/v1/object/public/comunicados-midia/uploads/b.pdf',
  ])

  const sanitized = sanitizeComunicadoResposta({ id: 'msg-1', anexos: rawAnexos, reacoes: [] })
  assert.equal(sanitized.anexos.length, 2)
  assert.equal(sanitized.reacoes.length, 1)
  assert.equal(sanitized.reacoes[0].emoji, '❤️')
  assert.equal(sanitized.autor_foto, 'https://foto.jpg')
})

test('Contratos da API comunicados_respostas e ComunicadoViewModal estão protegidos e sanitizados', () => {
  const routeSrc = readRepoFile('app/api/comunicados_respostas/route.ts')
  assert.ok(routeSrc.includes('canUserDeleteComunicadoResposta'))
  assert.ok(routeSrc.includes('canUserPostAsRemetente'))
  assert.ok(routeSrc.includes('deleteStorageFilesByUrls'))
  assert.ok(!routeSrc.includes('user.user_metadata?.aluno_id'), 'GET/DELETE não deve confiar em user_metadata.aluno_id')

  const modalSrc = readRepoFile('components/agenda/ComunicadoViewModal.tsx')
  assert.ok(modalSrc.includes('sanitizeComunicadoResposta'))
  assert.ok(modalSrc.includes('apiFetch(delUrl'))
  assert.ok(modalSrc.includes('handleOpenAttachmentInApp'))
  assert.ok(modalSrc.includes('ChatMediaViewerModal'))
  assert.ok(!modalSrc.includes('<a key={i} href={url} target="_blank"'))

  const chatSrc = readRepoFile('components/ComunicadoChat.tsx')
  assert.ok(chatSrc.includes('ChatMediaViewerModal'))
  assert.ok(!chatSrc.includes('<a key={i} href={url} target="_blank"'))
})

test('parseRespostaAnexo, detectAttachmentMediaType e buildAttachmentViewerItem preparam anexos para abertura in-app', () => {
  const imgItem = buildAttachmentViewerItem(
    'https://proj.supabase.co/storage/v1/object/public/comunicados-midia/uploads/1796755641824_foto_comprovante.jpg?token=abc',
    'Anexo 1'
  )
  assert.deepEqual(imgItem, {
    type: 'image',
    url: 'https://proj.supabase.co/storage/v1/object/public/comunicados-midia/uploads/1796755641824_foto_comprovante.jpg?token=abc',
    fileName: 'foto_comprovante.jpg',
  })

  const pdfItem = buildAttachmentViewerItem(
    'boletim.pdf|https://proj.supabase.co/storage/v1/object/public/comunicados-midia/uploads/123_boletim.pdf|application/pdf|20480',
    'Anexo 1'
  )
  assert.deepEqual(pdfItem, {
    type: 'pdf',
    url: 'https://proj.supabase.co/storage/v1/object/public/comunicados-midia/uploads/123_boletim.pdf',
    fileName: 'boletim.pdf',
    fileSize: 20480,
  })

  assert.equal(detectAttachmentMediaType('https://cdn.example.com/video.MP4'), 'video')
  assert.equal(detectAttachmentMediaType('https://cdn.example.com/planilha.xlsx'), 'file')
  assert.equal(parseRespostaAnexo(null), null)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  getServerPhotoCache,
  setServerPhotoCache,
  invalidateServerPhotoCache,
  normalizePhotoCacheKey,
} from '../lib/server/studentPhotoServerCache.ts'
import { clampCropOffsets, computePinchCropState } from '../lib/utils/studentPhotoCrop.ts'

test('studentPhotoServerCache: normaliza chaves, armazena e invalida corretamente', () => {
  invalidateServerPhotoCache()

  assert.equal(normalizePhotoCacheKey('a_4697'), '4697')
  assert.equal(normalizePhotoCacheKey('ALU4697'), '4697')
  assert.equal(normalizePhotoCacheKey(' 4697 '), '4697')

  const sampleFoto = 'data:image/jpeg;base64,' + 'A'.repeat(250)
  setServerPhotoCache('4697', sampleFoto)
  assert.equal(getServerPhotoCache('4697')?.photo, sampleFoto)
  assert.equal(getServerPhotoCache('a_4697')?.photo, sampleFoto)

  invalidateServerPhotoCache('4697')
  assert.equal(getServerPhotoCache('4697'), undefined)
})

test('studentPhotoClient: clampCropOffsets restringe deslocamento dentro dos limites da imagem', () => {
  // Imagem quadrada 1000x1000 em zoom 1x não pode deslocar além de 0
  const clampedAtOne = clampCropOffsets(1000, 1000, {
    offsetXRatio: 0.4,
    offsetYRatio: -0.4,
    zoom: 1,
    rotationDeg: 0,
  })
  assert.equal(clampedAtOne.offsetXRatio, 0)
  assert.equal(clampedAtOne.offsetYRatio, 0)

  // Imagem 2000x1000 em zoom 1x cobre altura (maxY = 0) e permite pan horizontal (maxX = 0.5)
  const clampedLandscape = clampCropOffsets(2000, 1000, {
    offsetXRatio: 0.8,
    offsetYRatio: 0.3,
    zoom: 1,
    rotationDeg: 0,
  })
  assert.equal(clampedLandscape.offsetXRatio, 0.5)
  assert.equal(clampedLandscape.offsetYRatio, 0)

  // Rotacionada 90 graus: 2000x1000 vira 1000x2000 (maxX = 0, maxY = 0.5)
  const clampedRotated = clampCropOffsets(2000, 1000, {
    offsetXRatio: 0.4,
    offsetYRatio: -0.9,
    zoom: 1,
    rotationDeg: 90,
  })
  assert.equal(clampedRotated.offsetXRatio, 0)
  assert.equal(clampedRotated.offsetYRatio, -0.5)
})

test('studentPhotoClient: computePinchCropState calcula zoom por pinça mantendo limites e ponto focal', () => {
  // Pinça abrindo 2x a partir de zoom 1.0 no centro
  const zoomedIn = computePinchCropState({
    srcW: 1000,
    srcH: 1000,
    rotationDeg: 0,
    startZoom: 1,
    startOffsetXRatio: 0,
    startOffsetYRatio: 0,
    startDist: 100,
    currentDist: 200,
    startMidRatioX: 0,
    startMidRatioY: 0,
    currentMidRatioX: 0,
    currentMidRatioY: 0,
  })
  assert.equal(zoomedIn.zoom, 2)
  assert.equal(zoomedIn.offsetXRatio, 0)
  assert.equal(zoomedIn.offsetYRatio, 0)

  // Pinça limitada ao máximo (3x) com deslocamento simultâneo dos dois dedos
  const clampedMax = computePinchCropState({
    srcW: 1000,
    srcH: 1000,
    rotationDeg: 0,
    startZoom: 2,
    startOffsetXRatio: 0,
    startOffsetYRatio: 0,
    startDist: 100,
    currentDist: 300,
    startMidRatioX: 0,
    startMidRatioY: 0,
    currentMidRatioX: 0.2,
    currentMidRatioY: -0.2,
  })
  assert.equal(clampedMax.zoom, 3)
  assert.equal(clampedMax.offsetXRatio, 0.2)
  assert.equal(clampedMax.offsetYRatio, -0.2)
})

test('contrato de segurança e sincronização bidirecional de foto entre Agenda Digital e /academico/alunos', () => {
  const fotoApi = fs.readFileSync(
    path.join(process.cwd(), 'app/api/agenda/aluno-foto/route.ts'),
    'utf8'
  )
  assert.match(fotoApi, /resolveUserRole/)
  assert.match(fotoApi, /resolveFamilyScope/)
  assert.match(fotoApi, /isStudentAccessBlocked/)
  assert.match(fotoApi, /invalidateAlunosCache/)
  assert.match(fotoApi, /clearPerfilAcessoCache/)
  assert.match(fotoApi, /invalidateServerPhotoCache/)
  assert.match(fotoApi, /syncStudentToDevices/)
  assert.match(fotoApi, /logs_auditoria/)
  assert.match(fotoApi, /data:image\\\/\(jpeg\|jpg\|png\|webp\);base64/)

  const alunoByIdApi = fs.readFileSync(
    path.join(process.cwd(), 'app/api/alunos/[id]/route.ts'),
    'utf8'
  )
  assert.match(alunoByIdApi, /isValidStudentPhoto/)
  assert.match(alunoByIdApi, /foto:\s*resolvedFoto/)
  assert.match(alunoByIdApi, /no-store/)

  const alunosApi = fs.readFileSync(
    path.join(process.cwd(), 'app/api/alunos/route.ts'),
    'utf8'
  )
  assert.match(alunosApi, /invalidateServerPhotoCache/)
  assert.match(alunosApi, /row\.dados\.foto = row\.foto/)

  const fotoSection = fs.readFileSync(
    path.join(process.cwd(), 'app/agenda-digital/components/AlunoFotoSection.tsx'),
    'utf8'
  )
  assert.match(fotoSection, /<dialog/)
  assert.match(fotoSection, /overscroll-behavior:\s*contain/)
  assert.match(fotoSection, /capture="user"/)
  assert.match(fotoSection, /ad:open-aluno-foto-modal/)
  assert.match(fotoSection, /syncLocalStudentPhotoCaches/)
  assert.match(fotoSection, /Foto deve ser focada no rosto inteiro para que as catracas reconheçam/)
  assert.match(fotoSection, /ad-foto-attention-badge/)
  assert.match(fotoSection, /computePinchCropState/)
  assert.doesNotMatch(fotoSection, /Remover Foto|ad-foto-remove-btn|Trash2/)

  const perfilPage = fs.readFileSync(
    path.join(process.cwd(), 'app/agenda-digital/[slug]/perfil/page.tsx'),
    'utf8'
  )
  assert.match(perfilPage, /AlunoFotoSection/)

  const layoutPage = fs.readFileSync(
    path.join(process.cwd(), 'app/agenda-digital/[slug]/layout.tsx'),
    'utf8'
  )
  assert.match(layoutPage, /ad:aluno-foto-updated/)
  assert.match(layoutPage, /ad_student_live_/)
  assert.match(layoutPage, /cache:\s*'no-store'/)

  const perfilAcessoApi = fs.readFileSync(
    path.join(process.cwd(), 'app/api/agenda/perfil-acesso/route.ts'),
    'utf8'
  )
  assert.match(perfilAcessoApi, /no-store, max-age=0/)
  assert.doesNotMatch(perfilAcessoApi, /stale-while-revalidate/)

  const headerCard = fs.readFileSync(
    path.join(process.cwd(), 'app/agenda-digital/[slug]/components/StudentHeaderCard.tsx'),
    'utf8'
  )
  assert.match(headerCard, /\/agenda-digital\/\$\{targetSlug\}\/perfil/)
  assert.match(headerCard, /ad:focus-aluno-foto-section/)
  assert.match(headerCard, /resolveValidStudentPhoto/)
  assert.doesNotMatch(headerCard, /ad:open-aluno-foto-modal/)
  assert.doesNotMatch(headerCard, /isOnPerfilPage/)

  const alunosPage = fs.readFileSync(
    path.join(process.cwd(), 'app/(app)/academico/alunos/page.tsx'),
    'utf8'
  )
  assert.match(alunosPage, /gestao_alunos_realtime_sync/)
  assert.match(alunosPage, /compressStudentPhotoDirectJpeg/)
  assert.match(alunosPage, /setCachedStudentPhoto/)

  // Isolamento de foto: alterar foto do aluno nunca deve alterar foto de colaborador/responsável
  assert.match(fotoApi, /isStrictStudentAuth/)
  assert.match(fotoApi, /appMeta\.role_type === 'aluno'/)
  assert.match(fotoApi, /!meta\.colaborador_id/)
  assert.match(fotoApi, /!meta\.responsavel_id/)
  assert.match(fotoSection, /isStandaloneStudentSession/)
  assert.match(fotoSection, /isStrictStudentSession/)

  const authMeApi = fs.readFileSync(
    path.join(process.cwd(), 'app/api/auth/me/route.ts'),
    'utf8'
  )
  assert.match(authMeApi, /const ownAluno = \(!hasStaffRole && !dbResp\) \? dbAluno : null/)
  assert.match(authMeApi, /studentPhotosToExclude/)
  assert.match(authMeApi, /pollutedMetaFoto/)

  const moduleRouting = fs.readFileSync(
    path.join(process.cwd(), 'lib/auth/moduleRouting.ts'),
    'utf8'
  )
  assert.match(moduleRouting, /export function isStandaloneStudentSession/)
})

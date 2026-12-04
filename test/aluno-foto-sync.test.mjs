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
import {
  isBiometricPhotoRejectionError,
  translateControlIdPhotoErrorPtBr,
  buildFotoBiometriaAnalisandoStatus,
  buildFotoBiometriaRejectionStatus,
  resolveFotoBiometriaStatus,
} from '../lib/portariaFotoStatus.ts'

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
  assert.doesNotMatch(fotoSection, /Escolher da Galeria|Escolher Outra|galleryInputRef/)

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

  // Contrato de exibição de recusa biométrica e estado analisando ("REFAZER" / "ANALISANDO")
  assert.match(headerCard, /ad-header-refazer-badge/)
  assert.match(headerCard, /ad-header-analisando-badge/)
  assert.match(headerCard, /REFAZER/)
  assert.match(headerCard, /ANALISANDO/)
  assert.match(fotoSection, /Foto recusada • Refazer/)
  assert.match(fotoSection, /Analisando na catraca\.\.\./)
  assert.match(fotoSection, /Recusada pela catraca — Refazer foto/)
  assert.match(fotoSection, /Refazer Foto/)
  assert.match(fotoSection, /setQueriesData/)
  assert.match(perfilPage, /noCache:\s*true,\s*staleTime:\s*0/)
  assert.match(layoutPage, /isFotoAnalisandoLive/)

  const layoutCss = fs.readFileSync(
    path.join(process.cwd(), 'app/agenda-digital/[slug]/agenda-layout.css'),
    'utf8'
  )
  assert.match(layoutCss, /\.ad-header-refazer-badge[\s\S]*top:\s*3px/)
  assert.match(layoutCss, /\.ad-header-analisando-badge[\s\S]*top:\s*3px/)

  const syncQueueApi = fs.readFileSync(
    path.join(process.cwd(), 'app/api/portaria/sync-queue/route.ts'),
    'utf8'
  )
  assert.match(syncQueueApi, /applyPortariaPhotoOutcomeToStudent/)
  assert.match(fotoApi, /resolveInitialStatusForReplacedPhoto/)
})

test('portariaFotoStatus: detecta recusas biométricas e traduz erros Control iD para português claro', () => {
  assert.equal(
    isBiometricPhotoRejectionError('Biometria recusada pela catraca (Face too close to image borders)'),
    true
  )
  assert.equal(isBiometricPhotoRejectionError('Biometria recusada (No face detected)'), true)
  assert.equal(isBiometricPhotoRejectionError('Timed out connecting to 192.168.1.150'), false)
  assert.equal(isBiometricPhotoRejectionError('Aguardando daemon local'), false)
  assert.equal(isBiometricPhotoRejectionError(''), false)

  const borders = translateControlIdPhotoErrorPtBr(
    'Biometria recusada pela catraca (Face too close to image borders)'
  )
  assert.match(borders.motivoPtBr, /bordas da imagem/i)
  assert.match(borders.dicaAcao, /Refaça a foto/i)

  const multi = translateControlIdPhotoErrorPtBr('Biometria recusada pela catraca (More than one face)')
  assert.match(multi.motivoPtBr, /mais de um rosto/i)

  const blurry = translateControlIdPhotoErrorPtBr('Image too blurry')
  assert.match(blurry.motivoPtBr, /desfocada|nitidez/i)
})

test('portariaFotoStatus: resolveFotoBiometriaStatus prioriza estado do aluno e respeita nova foto após recusa antiga', () => {
  const rejectedStatus = buildFotoBiometriaRejectionStatus({
    erroDetalhe: 'Biometria recusada pela catraca (Face too close to image borders)',
    dispositivoNome: 'Portaria Médio - PRINCIPAL',
    dispositivoIp: '192.168.1.150',
    atualizadoEm: '2026-12-04T08:00:08.000Z',
  })

  // 1. Quando aluno.dados.fotoBiometriaStatus está recusado
  const resolvedDirect = resolveFotoBiometriaStatus({
    id: '4697',
    dados: { fotoBiometriaStatus: rejectedStatus },
  })
  assert.equal(resolvedDirect?.recusada, true)
  assert.equal(resolvedDirect?.dispositivoNome, 'Portaria Médio - PRINCIPAL')
  assert.match(resolvedDirect?.motivoPtBr || '', /bordas da imagem/i)

  // 2. Fallback para registros existentes em portaria_sync anteriores ao deploy
  const resolvedFromSync = resolveFotoBiometriaStatus(
    { id: '4697', dados: {} },
    [
      {
        foto_enviada: false,
        erro_detalhe: 'Biometria recusada pela catraca (Face too close to image borders)',
        updated_at: '2026-12-04T08:00:08.000Z',
        dispositivo_nome: 'Portaria Médio - PRINCIPAL',
      },
    ]
  )
  assert.equal(resolvedFromSync?.recusada, true)
  assert.match(resolvedFromSync?.motivoPtBr || '', /bordas da imagem/i)

  // 3. Após envio de nova foto (fotoAtualizadaEm mais recente + fotoBiometriaStatus: null), recusa antiga não ressuscita
  const clearedAfterNewUpload = resolveFotoBiometriaStatus(
    {
      id: '4697',
      dados: {
        fotoAtualizadaEm: '2026-12-04T09:00:00.000Z',
        fotoBiometriaStatus: null,
      },
    },
    [
      {
        foto_enviada: false,
        erro_detalhe: 'Biometria recusada pela catraca (Face too close to image borders)',
        updated_at: '2026-12-04T08:00:08.000Z',
      },
    ]
  )
  assert.equal(clearedAfterNewUpload, null)

  // 4. Se uma nova sincronização após a recusa aceitou a foto (foto_enviada: true), limpa a recusa
  const clearedAfterAccept = resolveFotoBiometriaStatus(
    { id: '4697', dados: {} },
    [
      {
        foto_enviada: false,
        erro_detalhe: 'Biometria recusada pela catraca (Face too close to image borders)',
        updated_at: '2026-12-04T08:00:08.000Z',
      },
      {
        foto_enviada: true,
        erro_detalhe: null,
        updated_at: '2026-12-04T09:05:00.000Z',
      },
    ]
  )
  assert.equal(clearedAfterAccept, null)

  // 5. Quando foto recusada é substituída, status muda para 'analisando' e não volta para recusa antiga
  const analyzingStatus = buildFotoBiometriaAnalisandoStatus('2026-12-04T09:10:00.000Z')
  const resolvedAnalyzing = resolveFotoBiometriaStatus(
    {
      id: '4697',
      dados: {
        fotoAtualizadaEm: '2026-12-04T09:10:00.000Z',
        fotoBiometriaStatus: analyzingStatus,
      },
    },
    [
      {
        foto_enviada: false,
        erro_detalhe: 'Biometria recusada pela catraca (Face too close to image borders)',
        updated_at: '2026-12-04T08:00:08.000Z',
      },
    ]
  )
  assert.equal(resolvedAnalyzing?.estado, 'analisando')
  assert.equal(resolvedAnalyzing?.analisando, true)
  assert.equal(resolvedAnalyzing?.recusada, false)
})

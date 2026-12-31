import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  ALL_GEO_MUSIC_TRACK_IDS,
  CONCRETE_GEO_MUSIC_TRACK_IDS,
  DEFAULT_GEO_MUSIC_TRACK_ID,
  GEO_MUSIC_TRACK_OPTIONS,
  normalizeGeoMusicTrackId,
} from '../lib/impacto-play/geoguess/types.ts'
import {
  buildPublicPlayConfigSummary,
  createDefaultImpactoPlayConfig,
  normalizeImpactoPlayConfig,
} from '../lib/impacto-play/playConfig.ts'

function readRepo(relPath) {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('catálogo de trilhas do Impacto - Geo possui 6 músicas concretas, rotação aleatória e silêncio', () => {
  assert.equal(DEFAULT_GEO_MUSIC_TRACK_ID, 'horizonte_classico')
  assert.equal(CONCRETE_GEO_MUSIC_TRACK_IDS.length, 6)
  assert.equal(GEO_MUSIC_TRACK_OPTIONS.length, 8)

  const ids = GEO_MUSIC_TRACK_OPTIONS.map(o => o.id)
  assert.equal(new Set(ids).size, 8)
  assert.deepEqual(ids, ALL_GEO_MUSIC_TRACK_IDS)

  const previewableIds = GEO_MUSIC_TRACK_OPTIONS.filter(o => o.previewable).map(o => o.id)
  assert.deepEqual(previewableIds, CONCRETE_GEO_MUSIC_TRACK_IDS)

  const nonPreviewable = GEO_MUSIC_TRACK_OPTIONS.filter(o => !o.previewable).map(o => o.id)
  assert.deepEqual(nonPreviewable, ['aleatorio', 'silencio'])

  const recommended = GEO_MUSIC_TRACK_OPTIONS.filter(o => o.recommended)
  assert.equal(recommended.length, 1)
  assert.equal(recommended[0].id, 'horizonte_classico')
})

test('normalizeGeoMusicTrackId aceita trilhas válidas e faz fallback seguro', () => {
  for (const trackId of ALL_GEO_MUSIC_TRACK_IDS) {
    assert.equal(normalizeGeoMusicTrackId(trackId), trackId)
  }
  assert.equal(normalizeGeoMusicTrackId('  expedicao_lofi  '), 'expedicao_lofi')
  assert.equal(normalizeGeoMusicTrackId('faixa_inexistente'), DEFAULT_GEO_MUSIC_TRACK_ID)
  assert.equal(normalizeGeoMusicTrackId(''), DEFAULT_GEO_MUSIC_TRACK_ID)
  assert.equal(normalizeGeoMusicTrackId(null), DEFAULT_GEO_MUSIC_TRACK_ID)
  assert.equal(normalizeGeoMusicTrackId(undefined), DEFAULT_GEO_MUSIC_TRACK_ID)
})

test('playConfig define padrão, normaliza e expõe geoguessMusicTrack no resumo público', () => {
  const def = createDefaultImpactoPlayConfig()
  assert.equal(def.rules.geoguessMusicTrack, 'horizonte_classico')

  const validTracks = [
    'expedicao_lofi',
    'atlas_eletronico',
    'brisa_tropical',
    'trilha_epica',
    'pixel_explorer',
    'aleatorio',
    'silencio',
  ]
  for (const track of validTracks) {
    const normalized = normalizeImpactoPlayConfig({
      rules: { geoguessMusicTrack: track },
    })
    assert.equal(normalized.rules.geoguessMusicTrack, track)
    const summary = buildPublicPlayConfigSummary(normalized, false)
    assert.equal(summary.rules.geoguessMusicTrack, track)
  }

  const invalid = normalizeImpactoPlayConfig({
    rules: { geoguessMusicTrack: 'trilha_invalida' },
  })
  assert.equal(invalid.rules.geoguessMusicTrack, 'horizonte_classico')
})

test('motor procedural e APIs/UI estão conectados ponta a ponta', () => {
  const soundEngine = readRepo('lib/impacto-play/geoguess/soundEngine.ts')
  for (const id of CONCRETE_GEO_MUSIC_TRACK_IDS) {
    assert.ok(soundEngine.includes(`${id}: {`), `soundEngine deve implementar composição ${id}`)
  }
  assert.ok(soundEngine.includes('export function previewGeoMusicTrack'))
  assert.ok(soundEngine.includes('export function stopGeoMusicPreview'))
  assert.ok(soundEngine.includes('export function syncGeoMusicTrack'))

  const configRoute = readRepo('app/api/impacto-play/config/route.ts')
  assert.ok(configRoute.includes('geoguessMusicTrack: saved.rules.geoguessMusicTrack'))
  assert.ok(configRoute.includes('Música: ${saved.rules.geoguessMusicTrack}'))

  const geoMeRoute = readRepo('app/api/impacto-play/geoguess/me/route.ts')
  assert.ok(geoMeRoute.includes("musicTrack: cfg.rules.geoguessMusicTrack || 'horizonte_classico'"))

  const storageServer = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(storageServer.includes("musicTrack: cfg?.rules?.geoguessMusicTrack || 'horizonte_classico'"))

  const configPage = readRepo('app/impacto-play/configuracoes/page.tsx')
  assert.ok(configPage.includes('GeoMusicConfigSection'))

  const musicSection = readRepo('components/impacto-play/admin/GeoMusicConfigSection.tsx')
  assert.ok(musicSection.includes('previewGeoMusicTrack'))
  assert.ok(musicSection.includes('stopGeoMusicPreview'))
  assert.ok(musicSection.includes('geoguessMusicTrack'))

  const roomPage = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(roomPage.includes('syncGeoMusicTrack'))
  assert.ok(roomPage.includes('musicTrack'))
})

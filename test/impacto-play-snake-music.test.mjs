import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  ALL_SNAKE_MUSIC_TRACK_IDS,
  CONCRETE_SNAKE_MUSIC_TRACK_IDS,
  DEFAULT_SNAKE_MUSIC_TRACK_ID,
  SNAKE_MUSIC_TRACK_OPTIONS,
  normalizeSnakeMusicTrackId,
} from '../lib/impacto-play/snake/types.ts'
import { resolveSnakeMusicIntensity } from '../lib/impacto-play/snake/musicEngine.ts'
import {
  buildPublicPlayConfigSummary,
  createDefaultImpactoPlayConfig,
  normalizeImpactoPlayConfig,
} from '../lib/impacto-play/playConfig.ts'

function readRepo(relPath) {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('catálogo de trilhas do IMPACTO - Snake possui 6 músicas concretas e rotação aleatória', () => {
  assert.equal(DEFAULT_SNAKE_MUSIC_TRACK_ID, 'neon_bounce')
  assert.equal(CONCRETE_SNAKE_MUSIC_TRACK_IDS.length, 6)
  assert.equal(SNAKE_MUSIC_TRACK_OPTIONS.length, 7)

  const ids = SNAKE_MUSIC_TRACK_OPTIONS.map(o => o.id)
  assert.equal(new Set(ids).size, 7)
  assert.deepEqual(ids, ALL_SNAKE_MUSIC_TRACK_IDS)

  const previewableIds = SNAKE_MUSIC_TRACK_OPTIONS.filter(o => o.previewable).map(o => o.id)
  assert.deepEqual(previewableIds, CONCRETE_SNAKE_MUSIC_TRACK_IDS)

  const nonPreviewable = SNAKE_MUSIC_TRACK_OPTIONS.filter(o => !o.previewable).map(o => o.id)
  assert.deepEqual(nonPreviewable, ['aleatorio'])

  const recommended = SNAKE_MUSIC_TRACK_OPTIONS.filter(o => o.recommended)
  assert.equal(recommended.length, 1)
  assert.equal(recommended[0].id, 'neon_bounce')
})

test('normalizeSnakeMusicTrackId aceita trilhas válidas e faz fallback seguro', () => {
  for (const trackId of ALL_SNAKE_MUSIC_TRACK_IDS) {
    assert.equal(normalizeSnakeMusicTrackId(trackId), trackId)
  }
  assert.equal(normalizeSnakeMusicTrackId('  turbo_hyperdrive  '), 'turbo_hyperdrive')
  assert.equal(normalizeSnakeMusicTrackId('faixa_inexistente'), DEFAULT_SNAKE_MUSIC_TRACK_ID)
  assert.equal(normalizeSnakeMusicTrackId(''), DEFAULT_SNAKE_MUSIC_TRACK_ID)
  assert.equal(normalizeSnakeMusicTrackId(null), DEFAULT_SNAKE_MUSIC_TRACK_ID)
  assert.equal(normalizeSnakeMusicTrackId(undefined), DEFAULT_SNAKE_MUSIC_TRACK_ID)
})

test('playConfig define padrão, normaliza toggle e trilha Snake e expõe no resumo público', () => {
  const def = createDefaultImpactoPlayConfig()
  assert.equal(def.rules.snakeMusicEnabled, true)
  assert.equal(def.rules.snakeMusicTrack, 'neon_bounce')

  for (const track of ALL_SNAKE_MUSIC_TRACK_IDS) {
    const enabledCfg = normalizeImpactoPlayConfig({
      rules: { snakeMusicEnabled: true, snakeMusicTrack: track },
    })
    assert.equal(enabledCfg.rules.snakeMusicEnabled, true)
    assert.equal(enabledCfg.rules.snakeMusicTrack, track)

    const disabledCfg = normalizeImpactoPlayConfig({
      rules: { snakeMusicEnabled: false, snakeMusicTrack: track },
    })
    assert.equal(disabledCfg.rules.snakeMusicEnabled, false)
    assert.equal(disabledCfg.rules.snakeMusicTrack, track)

    const summary = buildPublicPlayConfigSummary(disabledCfg, false)
    assert.equal(summary.rules.snakeMusicEnabled, false)
    assert.equal(summary.rules.snakeMusicTrack, track)
  }

  // Fallback para trilha inválida
  const invalid = normalizeImpactoPlayConfig({
    rules: { snakeMusicTrack: 'trilha_invalida' },
  })
  assert.equal(invalid.rules.snakeMusicEnabled, true)
  assert.equal(invalid.rules.snakeMusicTrack, 'neon_bounce')

  // Retrocompatibilidade com configs legadas sem campos de música Snake
  const legacy = normalizeImpactoPlayConfig({ rules: { snakeEnabled: true } })
  assert.equal(legacy.rules.snakeMusicEnabled, true)
  assert.equal(legacy.rules.snakeMusicTrack, 'neon_bounce')

  // Retrocompatibilidade se alguém enviar 'silencio' legado sem snakeMusicEnabled
  const legacySilent = normalizeImpactoPlayConfig({
    rules: { snakeMusicTrack: 'silencio' },
  })
  assert.equal(legacySilent.rules.snakeMusicEnabled, false)
  assert.equal(legacySilent.rules.snakeMusicTrack, 'neon_bounce')
})

test('resolveSnakeMusicIntensity respeita prioridades dinâmicas do gameplay', () => {
  const base = {
    introCountdownActive: false,
    matchFinished: false,
    isTimedMode: true,
    timeLeftSec: 120,
    stormPct: 100,
    goldenPinataActive: false,
    hasActivePower: false,
    killStreak: 0,
    weatherId: 'normal',
    hasSpecialEvent: false,
  }

  assert.equal(resolveSnakeMusicIntensity({ ...base, matchFinished: true, goldenPinataActive: true }), 'off')
  assert.equal(resolveSnakeMusicIntensity({ ...base, introCountdownActive: true, timeLeftSec: 10 }), 'chill')
  assert.equal(resolveSnakeMusicIntensity({ ...base, timeLeftSec: 30, goldenPinataActive: true }), 'final_rush')
  assert.equal(resolveSnakeMusicIntensity({ ...base, isTimedMode: false, stormPct: 35, goldenPinataActive: true }), 'final_rush')
  assert.equal(resolveSnakeMusicIntensity({ ...base, timeLeftSec: 0 }), 'normal')
  assert.equal(resolveSnakeMusicIntensity({ ...base, goldenPinataActive: true, hasActivePower: true }), 'boss')
  assert.equal(resolveSnakeMusicIntensity({ ...base, hasActivePower: true }), 'hype')
  assert.equal(resolveSnakeMusicIntensity({ ...base, killStreak: 3 }), 'hype')
  assert.equal(resolveSnakeMusicIntensity({ ...base, weatherId: 'super_turbo' }), 'hype')
  assert.equal(resolveSnakeMusicIntensity({ ...base, weatherId: 'gem_fever' }), 'hype')
  assert.equal(resolveSnakeMusicIntensity({ ...base, hasSpecialEvent: true }), 'hype')
  assert.equal(resolveSnakeMusicIntensity(base), 'normal')
})

test('motor procedural e APIs/UI do Snake estão conectados ponta a ponta', () => {
  const musicEngine = readRepo('lib/impacto-play/snake/musicEngine.ts')
  for (const id of CONCRETE_SNAKE_MUSIC_TRACK_IDS) {
    assert.ok(musicEngine.includes(`${id}: {`), `musicEngine deve implementar composição ${id}`)
  }
  assert.ok(musicEngine.includes('export function previewSnakeMusicTrack'))
  assert.ok(musicEngine.includes('export function stopSnakeMusicPreview'))
  assert.ok(musicEngine.includes('export function syncSnakeMusicConfig'))
  assert.ok(musicEngine.includes('createDynamicsCompressor'))
  assert.ok(musicEngine.includes('createDelay'))

  const configRoute = readRepo('app/api/impacto-play/config/route.ts')
  assert.ok(configRoute.includes('snakeMusicEnabled: saved.rules.snakeMusicEnabled'))
  assert.ok(configRoute.includes('snakeMusicTrack: saved.rules.snakeMusicTrack'))
  assert.ok(configRoute.includes("música ${saved.rules.snakeMusicEnabled ? saved.rules.snakeMusicTrack : 'OFF'}"))

  const joinRoute = readRepo('app/api/impacto-play/snake/rooms/join/route.ts')
  assert.ok(joinRoute.includes('musicEnabled: cfg.rules.snakeMusicEnabled !== false'))
  assert.ok(joinRoute.includes('musicTrack: cfg.rules.snakeMusicTrack'))

  const matchPage = readRepo('app/impacto-play/snake/[matchId]/page.tsx')
  assert.ok(matchPage.includes('musicEnabled?: boolean'))
  assert.ok(matchPage.includes('musicTrack?: SnakeMusicTrackId'))

  const rulesTab = readRepo('components/impacto-play/admin/RulesAndModesTab.tsx')
  assert.ok(rulesTab.includes('SnakeMusicConfigSection'))
  assert.ok(rulesTab.includes('snake-music-config'))

  const musicSection = readRepo('components/impacto-play/admin/SnakeMusicConfigSection.tsx')
  assert.ok(musicSection.includes('role="switch"'))
  assert.ok(musicSection.includes('previewSnakeMusicTrack'))
  assert.ok(musicSection.includes('stopSnakeMusicPreview'))
  assert.ok(musicSection.includes('stopGeoMusicPreview'))
  assert.ok(musicSection.includes('snakeMusicEnabled'))
  assert.ok(musicSection.includes('snakeMusicTrack'))

  const geoSection = readRepo('components/impacto-play/admin/GeoMusicConfigSection.tsx')
  assert.ok(geoSection.includes('stopSnakeMusicPreview'))

  const arenaClient = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  assert.ok(arenaClient.includes('resolveSnakeMusicIntensity'))
  assert.ok(arenaClient.includes('startSnakeMusic'))
  assert.ok(arenaClient.includes('stopSnakeMusic'))
  assert.ok(arenaClient.includes('musicMutedToggle'))
  assert.ok(arenaClient.includes('duckSnakeMusicBriefly'))
  assert.ok(arenaClient.includes('unlockSnakeMusicAudio'))
})

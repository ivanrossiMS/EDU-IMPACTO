import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

import { getScopeKey, resolveGeoScopeConfig } from '../lib/impacto-play/geoguess/scopes.ts'
import { pickDestinationsForMatch } from '../lib/impacto-play/geoguess/scoring.ts'
import { GEOGUESS_DESTINATIONS_SEED } from '../lib/impacto-play/geoguess/destinationsSeed.ts'

const readRepo = rel => fs.readFileSync(rel, 'utf8')

test('getScopeKey e resolveGeoScopeConfig suportam escopo famous (Lugares Famosos)', () => {
  const scope = { type: 'famous', value: 'famous', label: 'Lugares Famosos' }
  assert.equal(getScopeKey(scope), 'famous')
  const cfg = resolveGeoScopeConfig(scope)
  assert.equal(cfg.scopeKey, 'famous')
  assert.equal(cfg.scopeLabel, 'Lugares Famosos')
  assert.equal(cfg.mapScope, 'world')
  assert.equal(cfg.bounds, null)
  assert.equal(cfg.bbox, null)
  assert.equal(cfg.decayKm, 1950)
})

test('pickDestinationsForMatch com isFamousMode prioriza monumentos/ícones balanceados globalmente', () => {
  const picks = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'explorador_mundial',
    roundCount: 5,
    isFamousMode: true,
    seed: 'famous-test-1',
  })
  assert.equal(picks.length, 5)
  assert.equal(new Set(picks.map(p => p.destination.countryCode)).size, 5)
  const famousCats = new Set([
    'monumento', 'maravilhas_mundo', 'patrimonios_unesco', 'torres_famosas', 'pontes_famosas',
    'castelos', 'palacios', 'catedrais_igrejas', 'templos_religiosos', 'piramides',
    'estadios_futebol', 'pracas_famosas', 'arranha_ceus', 'museus', 'maravilhas_naturais',
    'historico', 'capital',
  ])
  for (const r of picks) {
    assert.ok(
      r.destination.categories.some(c => famousCats.has(c)),
      `Destino ${r.destination.id} em isFamousMode deveria pertencer a categoria famosa`
    )
  }
})

test('Sem Mover (2D) respeita estritamente Mundo, Continente e País', () => {
  const brPicks = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'brasil_explorer',
    roundCount: 5,
    targetCountryCode: 'BR',
    seed: 'nm-br-1',
  })
  assert.ok(brPicks.every(r => r.destination.countryCode === 'BR'))

  const euPicks = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'explorador_mundial',
    roundCount: 5,
    allowedContinents: ['Europa'],
    seed: 'nm-eu-1',
  })
  assert.ok(euPicks.every(r => r.destination.continent === 'Europa'))

  const jpPicks = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'explorador_mundial',
    roundCount: 5,
    targetCountryCode: 'JP',
    seed: 'nm-jp-1',
  })
  assert.ok(jpPicks.every(r => r.destination.countryCode === 'JP'))
})

test('Contratos de UX: GeoDestinationStage contain+zoom, GeoPanorama360Stage inércia/buffer/2-hop, e UI reorganizada', () => {
  const destSrc = readRepo('components/impacto-play/geoguess/GeoDestinationStage.tsx')
  assert.ok(destSrc.includes("fitMode?: 'contain' | 'cover'"))
  assert.ok(destSrc.includes("fitMode = 'contain'"))
  assert.ok(destSrc.includes('object-contain'))
  assert.ok(destSrc.includes('zoomAtPoint'))
  assert.ok(destSrc.includes('[1, 2, 3]'))

  const panoSrc = readRepo('components/impacto-play/geoguess/GeoPanorama360Stage.tsx')
  assert.ok(panoSrc.includes('panVelRef'))
  assert.ok(panoSrc.includes('queuedStepRef'))
  assert.ok(panoSrc.includes('hop2Target'))
  assert.ok(panoSrc.includes('clickRippleElRef'))
  assert.ok(panoSrc.includes('const MAX_TEXTURE_CACHE = 14'))

  const soloSrc = readRepo('components/impacto-play/geoguess/GeoSoloSetupDialog.tsx')
  assert.ok(soloSrc.includes('Andar 360°'))
  assert.ok(soloSrc.includes('Sem Mover'))
  assert.ok(soloSrc.includes("id: 'famous'"))
  assert.ok(soloSrc.includes('Lugares Famosos'))

  const createSrc = readRepo('components/impacto-play/geoguess/GeoCreateRoomDialog.tsx')
  assert.ok(createSrc.includes('Andar 360°'))
  assert.ok(createSrc.includes('Sem Mover'))
  assert.ok(createSrc.includes("scopeTab === 'famous'"))

  const chalSrc = readRepo('components/impacto-play/geoguess/GeoChallengesDialog.tsx')
  assert.ok(chalSrc.includes('title="Andar 360°"'))
  assert.ok(!chalSrc.includes('title="Andar no 360°"'))
  assert.ok(chalSrc.includes('setPowersEnabled(schoolPowersEnabled && schoolPowerPool.length > 0)'))
  assert.ok(chalSrc.includes('setEventsEnabled(schoolEventsEnabled && schoolEventPool.length > 0)'))

  const lobbySrc = readRepo('components/impacto-play/geoguess/GeoWaitingLobby.tsx')
  assert.ok(lobbySrc.includes('Andar 360°'))
  assert.ok(lobbySrc.includes('Lugares Famosos · 2D'))
  assert.ok(lobbySrc.includes('Sem Mover · 2D'))

  const noticeSrc = readRepo('components/impacto-play/geoguess/GeoMovementRuleNotice.tsx')
  assert.ok(noticeSrc.includes("'Andar 360°'"))
  assert.ok(noticeSrc.includes("'Sem Mover'"))

  const engineSrc = readRepo('lib/impacto-play/geoguess/infiniteEngine.ts')
  assert.ok(engineSrc.includes('export async function enrichNoMove2dSpotsForScope'))
  assert.ok(engineSrc.includes('export async function tryEnrichFamousLandmarkWithGoogleSv2d'))
  assert.ok(engineSrc.includes('&is_pano=true&'))
  assert.ok(engineSrc.includes('const PANORAMAX_MAX_CONCURRENT = 5'))
  const genBody = engineSrc.slice(engineSrc.indexOf('export async function generateInfiniteMatchDestinations'))
  assert.ok(!genBody.includes('fetchWikimediaGeoSpot('))
})

test('Modo de Visão inicia sem seleção e é obrigatório em todos os diálogos de configuração', () => {
  const soloSrc = readRepo('components/impacto-play/geoguess/GeoSoloSetupDialog.tsx')
  assert.ok(soloSrc.includes('useState<boolean | null>(null)'))
  assert.ok(soloSrc.includes('setUseInfinite(null)'))
  assert.ok(soloSrc.includes('aria-required="true"'))
  assert.ok(soloSrc.includes('aria-checked={useInfinite === true}'))
  assert.ok(soloSrc.includes('aria-checked={useInfinite === false}'))
  assert.ok(!soloSrc.includes('aria-checked={!useInfinite}'))
  assert.ok(!soloSrc.includes('setUseInfinite(defaultUseInfinite)'))
  assert.ok(soloSrc.includes('nextStep === 3 && visionSelectionMissing'))
  assert.ok(soloSrc.includes('if (visionSelectionMissing)'))
  assert.ok(soloSrc.includes('useInfinite === true'))

  const createSrc = readRepo('components/impacto-play/geoguess/GeoCreateRoomDialog.tsx')
  assert.ok(createSrc.includes('useState<boolean | null>(null)'))
  assert.ok(createSrc.includes('setUseInfiniteEngine(null)'))
  assert.ok(createSrc.includes('aria-required="true"'))
  assert.ok(createSrc.includes('aria-checked={useInfiniteEngine === true}'))
  assert.ok(createSrc.includes('aria-checked={useInfiniteEngine === false}'))
  assert.ok(!createSrc.includes('aria-checked={!useInfiniteEngine}'))
  assert.ok(createSrc.includes('nextStep > 2 && visionSelectionMissing'))
  assert.ok(createSrc.includes('if (visionSelectionMissing)'))

  const chalSrc = readRepo('components/impacto-play/geoguess/GeoChallengesDialog.tsx')
  assert.ok(chalSrc.includes('useState<boolean | null>(null)'))
  assert.ok(chalSrc.includes('setUseInfinite(null)'))
  assert.ok(chalSrc.includes('aria-required="true"'))
  assert.ok(chalSrc.includes('aria-checked={useInfinite === true}'))
  assert.ok(chalSrc.includes('aria-checked={useInfinite === false}'))
  assert.ok(!chalSrc.includes('aria-checked={!useInfinite}'))
  assert.ok(!chalSrc.includes('setUseInfinite(defaultUseInfinite)'))
  assert.ok(chalSrc.includes('!isDailyDirect && !targetMode.useCuratedOnly && infiniteEnabled && useInfinite === null'))
})

test('Destino (Onde você quer explorar?) inicia sem seleção e é obrigatório em Solo e Criar Sala', () => {
  const soloSrc = readRepo('components/impacto-play/geoguess/GeoSoloSetupDialog.tsx')
  assert.ok(soloSrc.includes('useState<GeoSoloSetupTab | null>(null)'))
  assert.ok(soloSrc.includes('useState<GeoScopeSelection | null>(null)'))
  assert.ok(soloSrc.includes('setTab(null)'))
  assert.ok(soloSrc.includes('setSelectedScope(null)'))
  assert.ok(soloSrc.includes('nextStep > 1 && scopeSelectionMissing'))
  assert.ok(soloSrc.includes('if (!selectedScope)'))
  assert.ok(!soloSrc.includes("value: 'América do Sul'"))
  assert.ok(!soloSrc.includes("value: 'BR'"))

  const createSrc = readRepo('components/impacto-play/geoguess/GeoCreateRoomDialog.tsx')
  assert.ok(createSrc.includes('useState<ScopeTab | null>(null)'))
  assert.ok(createSrc.includes('useState<string | null>(null)'))
  assert.ok(createSrc.includes('setScopeTab(null)'))
  assert.ok(createSrc.includes('setScopeCountry(null)'))
  assert.ok(createSrc.includes('nextStep > 2 && scopeSelectionMissing'))
  assert.ok(createSrc.includes('if (scopeSelectionMissing)'))

  const geoPageSrc = readRepo('app/impacto-play/geo/page.tsx')
  assert.ok(!geoPageSrc.includes("setSoloSetupScope({ type: 'world'"))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const readRepo = rel => fs.readFileSync(path.join(process.cwd(), rel), 'utf8')

function createMockLibertyStyle() {
  return {
    version: 8,
    sources: {
      ne2_shaded: {
        type: 'raster',
        tiles: ['https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png'],
      },
      openmaptiles: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#f8f4f0' } },
      { id: 'natural_earth', type: 'raster', source: 'ne2_shaded', paint: { 'raster-opacity': 0.6 } },
      { id: 'park', type: 'fill', source: 'openmaptiles', 'source-layer': 'park', paint: { 'fill-color': '#d8e8c8' } },
      { id: 'landcover_wood', type: 'fill', source: 'openmaptiles', 'source-layer': 'landcover', paint: {} },
      { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': 'rgb(158,189,255)' } },
      { id: 'waterway_river', type: 'line', source: 'openmaptiles', 'source-layer': 'waterway', minzoom: 10, paint: {} },
      { id: 'road_motorway_casing', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 5, paint: {} },
      { id: 'road_motorway', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 5, paint: {} },
      { id: 'boundary_3', type: 'line', source: 'openmaptiles', 'source-layer': 'boundary', minzoom: 5, paint: {} },
      {
        id: 'boundary_2',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'boundary',
        filter: ['all', ['==', ['get', 'admin_level'], 2]],
        paint: {},
      },
      { id: 'boundary_disputed', type: 'line', source: 'openmaptiles', 'source-layer': 'boundary', paint: {} },
      { id: 'water_name_point_label', type: 'symbol', source: 'openmaptiles', 'source-layer': 'water_name', layout: {}, paint: {} },
      { id: 'highway-name-major', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', layout: {}, paint: {} },
      { id: 'highway-shield-non-us', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', minzoom: 8, layout: {}, paint: {} },
      { id: 'airport', type: 'symbol', source: 'openmaptiles', 'source-layer': 'aerodrome_label', minzoom: 10, layout: {}, paint: {} },
      { id: 'label_other', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 8, layout: {}, paint: {} },
      { id: 'label_village', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 9, layout: {}, paint: {} },
      { id: 'label_town', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 6, layout: {}, paint: {} },
      { id: 'label_state', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 5, maxzoom: 8, layout: {}, paint: {} },
      { id: 'label_city', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 3, layout: {}, paint: {} },
      { id: 'label_city_capital', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 3, layout: {}, paint: {} },
      { id: 'label_country_3', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 2, maxzoom: 9, layout: {}, paint: {} },
    ],
  }
}

test('buildGeoModernMapStyle: geoguessr mode is immutable, Portuguese-first, and enriches borders/labels/peaks', async () => {
  const { buildGeoModernMapStyle } = await import('../lib/impacto-play/geoguess/mapStyleCache.ts')
  const raw = createMockLibertyStyle()
  const rawSnapshot = JSON.stringify(raw)

  const styled = buildGeoModernMapStyle(raw, 'geoguessr')
  assert.equal(JSON.stringify(raw), rawSnapshot, 'buildGeoModernMapStyle must not mutate raw cached style')

  const byId = new Map(styled.layers.map(l => [l.id, l]))

  // Portuguese-first labels
  assert.ok(JSON.stringify(byId.get('label_country_3')?.layout?.['text-field']).includes('name:pt'))
  assert.ok(JSON.stringify(byId.get('label_city_capital')?.layout?.['text-field']).includes('name:pt'))
  assert.ok(JSON.stringify(byId.get('label_state')?.layout?.['text-field']).includes('name:pt'))
  assert.ok(JSON.stringify(byId.get('water_name_point_label')?.layout?.['text-field']).includes('name:pt'))

  // Local road names preserved for street-sign clues
  const roadTf = JSON.stringify(byId.get('highway-name-major')?.layout?.['text-field'])
  assert.ok(roadTf.includes('name:latin') && roadTf.indexOf('name:latin') < roadTf.indexOf('name:pt'))

  // Airport label includes IATA code
  assert.ok(JSON.stringify(byId.get('airport')?.layout?.['text-field']).includes('iata'))
  assert.ok((byId.get('airport')?.minzoom ?? 99) <= 8.5)

  // Crisp country border casing immediately before boundary_2
  const casingIdx = styled.layers.findIndex(l => l.id === 'boundary_2_casing')
  const b2Idx = styled.layers.findIndex(l => l.id === 'boundary_2')
  assert.ok(casingIdx >= 0 && casingIdx === b2Idx - 1, 'boundary_2_casing must precede boundary_2')

  // Earlier zooms for states, provinces, capitals, and cities
  assert.ok((byId.get('boundary_3')?.minzoom ?? 99) <= 3.5)
  assert.ok((byId.get('label_state')?.minzoom ?? 99) <= 3.5)
  assert.ok((byId.get('label_city_capital')?.minzoom ?? 99) <= 2.5)
  assert.ok(JSON.stringify(byId.get('label_city_capital')?.layout?.['icon-image']).includes('star_stroked_11'))
  assert.ok((byId.get('label_city')?.minzoom ?? 99) <= 3)

  // Mountain peaks layer must NOT start with geo- so mapa_silencioso hides it automatically
  const peak = byId.get('place_mountain_peak')
  assert.ok(peak, 'place_mountain_peak layer should be inserted')
  assert.ok(!peak.id.startsWith('geo-'))
  assert.equal(peak['source-layer'], 'mountain_peak')
  assert.ok(JSON.stringify(peak.layout?.['text-field']).includes('ele'))
})

test('buildGeoModernMapStyle: terrain mode injects Esri shaded relief and lowers mountain peak minzoom', async () => {
  const { buildGeoModernMapStyle } = await import('../lib/impacto-play/geoguess/mapStyleCache.ts')
  const raw = createMockLibertyStyle()
  const styled = buildGeoModernMapStyle(raw, 'terrain')
  const byId = new Map(styled.layers.map(l => [l.id, l]))

  assert.ok(styled.sources.esri_shaded_relief, 'terrain mode must add esri_shaded_relief source')
  assert.ok(byId.has('esri-relief-base'), 'terrain mode must insert esri-relief-base layer')
  assert.ok(!byId.has('natural_earth'), 'terrain mode should replace natural_earth raster')
  assert.ok((byId.get('place_mountain_peak')?.minzoom ?? 99) <= 6.5)
})

test('buildGeoModernMapStyle: satellite mode uses Esri imagery, removes opaque fills, and ensures dark halos', async () => {
  const { buildGeoModernMapStyle } = await import('../lib/impacto-play/geoguess/mapStyleCache.ts')
  const raw = createMockLibertyStyle()
  const styled = buildGeoModernMapStyle(raw, 'satellite')
  const byId = new Map(styled.layers.map(l => [l.id, l]))

  assert.ok(styled.sources.esri_world_imagery, 'satellite mode must add esri_world_imagery source')
  assert.ok(byId.has('esri-satellite-base'), 'satellite mode must insert esri-satellite-base layer')
  assert.ok(!byId.has('park'), 'satellite mode must remove opaque park fill')
  assert.ok(!byId.has('landcover_wood'), 'satellite mode must remove opaque landcover_wood fill')
  assert.ok(!byId.has('water'), 'satellite mode must remove opaque water fill')
  assert.ok(!byId.has('natural_earth'), 'satellite mode must remove natural_earth raster')

  assert.equal(byId.get('label_country_3')?.paint?.['text-color'], '#ffffff')
  assert.ok(String(byId.get('label_country_3')?.paint?.['text-halo-color']).includes('2,6,23'))
  assert.equal(byId.get('label_city_capital')?.paint?.['text-color'], '#ffffff')
  assert.ok(String(byId.get('label_city_capital')?.paint?.['text-halo-color']).includes('2,6,23'))
})

test('GeoInteractiveMap: modern controls, ScaleControl, visual modes, and preserved invariants', () => {
  const mapSrc = readRepo('components/impacto-play/geoguess/GeoInteractiveMap.tsx')
  assert.ok(mapSrc.includes('geo-map-modern'), 'root container must carry geo-map-modern class')
  assert.ok(mapSrc.includes('ScaleControl'), 'must add MapLibre metric ScaleControl')
  assert.ok(!mapSrc.includes('new maplibregl.NavigationControl'), 'must replace default white NavigationControl')
  assert.ok(mapSrc.includes('impacto_geo_map_mode'), 'must persist visual map mode in localStorage')
  assert.ok(mapSrc.includes("'geoguessr'") && mapSrc.includes("'terrain'") && mapSrc.includes("'satellite'"))
  assert.ok(mapSrc.includes('Aproximar mapa') && mapSrc.includes('Afastar mapa') && mapSrc.includes('Centralizar mapa'))
  assert.ok(mapSrc.includes("map.on('style.load'") && !mapSrc.includes("map.on('styledata'"))
  assert.ok(mapSrc.includes('clickTolerance: 10') && mapSrc.includes('lineMetrics: true'))

  const cssSrc = readRepo('app/impacto-play/play.css')
  assert.ok(cssSrc.includes('.geo-map-modern .maplibregl-ctrl-scale'))
  assert.ok(cssSrc.includes('.geo-map-modern .maplibregl-ctrl-attrib'))
})

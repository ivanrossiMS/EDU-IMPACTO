import test from 'node:test'
import assert from 'node:assert/strict'

test('photoQualityGuard rejects celebrities, concerts, politicians, renders, cars, animals, ceremonies, and bad aspect/resolution', async () => {
  const { evaluateGeoPhotoQuality } = await import('../lib/impacto-play/geoguess/photoQualityGuard.ts')

  const rejectedUrls = [
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/01/Red_Velvet_at_Lotte_World_Happy_concert_01.jpg/1280px-Red_Velvet_at_Lotte_World_Happy_concert_01.jpg',
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5d/BRIT_Awards_2020_Red_Carpet.jpg/1280px-BRIT_Awards_2020_Red_Carpet.jpg',
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9c/The_Prime_Minister_visits_St_George%27s_Park_-_53248476680.jpg/1280px-The_Prime_Minister_visits_St_George%27s_Park_-_53248476680.jpg",
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ec/Arrancan_las_negociaciones_para_la_permanencia_del_Mutua_Madrid_Open_m%C3%A1s_all%C3%A1_de_2021_01.jpg/1280px-Arrancan_las_negociaciones_para_la_permanencia_del_Mutua_Madrid_Open_m%C3%A1s_all%C3%A1_de_2021_01.jpg',
    'https://upload.wikimedia.org/wikipedia/commons/5/53/Pins.Tourism_and_Interests.jpg',
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/89/Artist%27s_rendering_of_Lusail_when_completed.jpg/1280px-Artist%27s_rendering_of_Lusail_when_completed.jpg",
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/02/Barack_Obama_in_Cape_Coast_Castle.jpg/1280px-Barack_Obama_in_Cape_Coast_Castle.jpg',
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7f/Porsche_356_B_Roadster_dutch_licence_registration_JP-43-PL_pic2.jpg/1280px-Porsche_356_B_Roadster_dutch_licence_registration_JP-43-PL_pic2.jpg',
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/44/Healey_Silverstone_%2817.06.2007%29.jpg/1280px-Healey_Silverstone_%2817.06.2007%29.jpg',
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/67/Iguane_des_Fidji2.jpg/1280px-Iguane_des_Fidji2.jpg',
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/51/Mountain_Goat_at_Hidden_Lake.jpg/1280px-Mountain_Goat_at_Hidden_Lake.jpg',
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0e/Varanasi%2C_India%2C_Ghats%2C_Cremation_ceremony_in_progress.jpg/1280px-Varanasi%2C_India%2C_Ghats%2C_Cremation_ceremony_in_progress.jpg',
  ]

  for (const url of rejectedUrls) {
    const res = evaluateGeoPhotoQuality({ url })
    assert.equal(res.ok, false, `Expected rejection for ${url}, got ok=true`)
  }

  // Interview category metadata rejection
  const interviewRes = evaluateGeoPhotoQuality({
    url: 'https://upload.wikimedia.org/wikipedia/commons/a/aa/Barlaugsaltini.jpg',
    categories: 'University of Bologna|Interviews in Italy|GFDL',
  })
  assert.equal(interviewRes.ok, false, 'Must reject interview metadata')

  // Portrait & low-res rejection
  assert.equal(
    evaluateGeoPhotoQuality({ url: 'https://example.com/photo.jpg', width: 600, height: 1000 }).ok,
    false,
    'Must reject portrait shot'
  )
  assert.equal(
    evaluateGeoPhotoQuality({ url: 'https://example.com/photo.jpg', width: 350, height: 210 }).ok,
    false,
    'Must reject tiny low-res shot'
  )
  assert.equal(
    evaluateGeoPhotoQuality({ url: 'https://example.com/thumbnail.jpg', width: 1280, height: 720 }).ok,
    false,
    'Must reject bare thumbnail.jpg filename'
  )
})

test('photoQualityGuard accepts iconic landmarks, concert hall architecture, and ranks exteriors higher than indoors', async () => {
  const { evaluateGeoPhotoQuality } = await import('../lib/impacto-play/geoguess/photoQualityGuard.ts')

  const accepted = [
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8c/Walt_Disney_Concert_Hall%2C_LA%2C_CA%2C_jjron_22.03.2012.jpg/1280px-Walt_Disney_Concert_Hall%2C_LA%2C_CA%2C_jjron_22.03.2012.jpg',
    'https://thumb.wikimedia.org/wikipedia/en/thumb/b/be/Lotte_World_day_view_4_%28cropped%29.jpg/1280px-Lotte_World_day_view_4_%28cropped%29.jpg',
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/Caja_M%C3%A1gica_exterior.jpg/1280px-Caja_M%C3%A1gica_exterior.jpg',
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e7/Archiginnasio_ora_blu_Bologna.jpg/1280px-Archiginnasio_ora_blu_Bologna.jpg',
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Final_land_excursion_to_Isla_Bartomome_and_the_lava_beds_on_the_E_coast_of_Isla_San_Salvadore_-_iconic_Pinnacle_rock_on_Isla_Bartolome_-_loading_up_to_return_to_Isla_Bartomolme_%2816691243795%29.jpg/1280px-thumbnail.jpg',
  ]
  for (const url of accepted) {
    const res = evaluateGeoPhotoQuality({ url })
    assert.equal(res.ok, true, `Expected acceptance for ${url}, got reason=${res.reason}`)
  }

  const extScore = evaluateGeoPhotoQuality({
    url: 'https://example.com/National_Palace_exterior_panorama.jpg',
    width: 2400,
    height: 1600,
  }).score
  const indoorScore = evaluateGeoPhotoQuality({
    url: 'https://example.com/lobby_room.jpg',
    width: 1200,
    height: 800,
  }).score
  assert.ok(extScore > indoorScore, `Exterior (${extScore}) must outrank ambiguous indoor (${indoorScore})`)

  // Maintenance categories containing "maps" or "coordinates" must not false-positive
  const maintOk = evaluateGeoPhotoQuality({
    url: 'https://example.com/Brasilia_Square.jpg',
    categories: 'Files with coordinates|Pages with maps|Self-published work',
  })
  assert.equal(maintOk.ok, true)
})

test('Full-catalog zero-regression gate: 100% of GEOGUESS_DESTINATIONS_SEED primary & secondary URLs pass photoQualityGuard', async () => {
  const { GEOGUESS_DESTINATIONS_SEED } = await import('../lib/impacto-play/geoguess/destinationsSeed.ts')
  const { evaluateGeoPhotoQuality } = await import('../lib/impacto-play/geoguess/photoQualityGuard.ts')

  const failures = []
  for (const d of GEOGUESS_DESTINATIONS_SEED) {
    const p = evaluateGeoPhotoQuality({ url: d.imageUrl, title: d.name })
    if (!p.ok) {
      failures.push(`${d.id} [primary]: ${p.reason} (${d.imageUrl})`)
    }
    if (d.imageSecondaryUrl) {
      const s = evaluateGeoPhotoQuality({ url: d.imageSecondaryUrl, title: d.name })
      if (!s.ok) {
        failures.push(`${d.id} [secondary]: ${s.reason} (${d.imageSecondaryUrl})`)
      }
    }
  }

  assert.equal(
    failures.length,
    0,
    `Found ${failures.length} invalid catalog photo(s):\n${failures.join('\n')}`
  )
})

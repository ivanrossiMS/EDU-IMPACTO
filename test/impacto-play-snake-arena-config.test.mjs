import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

const {
  ALL_SNAKE_ARENA_ELEMENT_IDS,
  ALL_SNAKE_SPECIAL_EVENT_IDS,
  SNAKE_ARENA_ELEMENT_EFFECT_BOUNDS,
  SNAKE_POWER_EFFECT_BOUNDS,
  SNAKE_SPECIAL_EVENT_EFFECT_BOUNDS,
  createDefaultSnakeArenaElements,
  createDefaultSnakePowerEffects,
  createDefaultSnakeSpecialEvents,
  getSnakeArenaElementDynamicCopy,
  getSnakePowerDurationMs,
  getSnakePowerDynamicDescription,
  getSnakeSpecialEventDynamicCopy,
  normalizeSnakeArenaElements,
  normalizeSnakePowerEffects,
  normalizeSnakeSpecialEvents,
} = await import('../lib/impacto-play/snake/snakeArenaConfig.ts')

const {
  ALL_SNAKE_POWER_IDS,
} = await import('../lib/impacto-play/snake/types.ts')

const {
  buildPublicPlayConfigSummary,
  createDefaultImpactoPlayConfig,
  normalizeImpactoPlayConfig,
} = await import('../lib/impacto-play/playConfig.ts')

const {
  SNAKE_WORLD_RADIUS,
  applyBlackHolePull,
  applyVampireSiphon,
  buildSnakeTailPath,
  createInitialBots,
  getSnakeAttractRadius,
  shouldTriggerLightningWhipSurge,
} = await import('../lib/impacto-play/snake/physics.ts')

const {
  createInitialArenaEventsState,
  spawnMeteorWave,
  stepArenaEvents,
  triggerAlienInvasion,
} = await import('../lib/impacto-play/snake/arenaEvents.ts')

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

function makeTestCallbacks(overrides = {}) {
  let id = 5000
  const cinematics = []
  const cb = {
    allocateWorldId: () => id++,
    mode: 'arena_global',
    worldRadius: SNAKE_WORLD_RADIUS,
    stormRadius: SNAKE_WORLD_RADIUS,
    frame: 1,
    baseGemCount: 16,
    powersEnabled: true,
    powerPool: ['shield', 'turbo', 'magnet'],
    localSnakeId: 'bot-1',
    camX: 0,
    camY: 0,
    emitShockwave: () => {},
    emitParticles: () => {},
    emitFloatingText: () => {},
    addCameraShake: () => {},
    rechargeLocalTurbo: () => {},
    grantLocalSpeedBoost: () => {},
    grantLocalPower: () => {},
    pushToast: () => {},
    pushKillFeed: () => {},
    triggerCinematic: ev => cinematics.push(ev),
    playSfx: () => {},
    onStatIncrement: () => {},
    ...overrides,
  }
  return { cb, cinematics }
}

test('playConfig normaliza snakePowerEffects, snakeArenaElements e snakeSpecialEvents com clamping e retrocompatibilidade', () => {
  const def = createDefaultImpactoPlayConfig()
  assert.equal(ALL_SNAKE_POWER_IDS.length, 19)
  assert.equal(ALL_SNAKE_ARENA_ELEMENT_IDS.length, 15)
  assert.equal(ALL_SNAKE_SPECIAL_EVENT_IDS.length, 2)
  assert.deepEqual(def.rules.snakePowerEffects, createDefaultSnakePowerEffects())
  assert.deepEqual(def.rules.snakeArenaElements, createDefaultSnakeArenaElements())
  assert.deepEqual(def.rules.snakeSpecialEvents, createDefaultSnakeSpecialEvents())

  // Retrocompatibilidade: snakeWeathersEnabled=false e snakePowerDurationMs=15000 sem novos campos
  const legacy = normalizeImpactoPlayConfig({
    rules: {
      snakeWeathersEnabled: false,
      snakePowerDurationMs: 15000,
    },
  })
  assert.equal(legacy.rules.snakeWeathersEnabled, false)
  assert.equal(legacy.rules.snakeArenaElements.enabledElements.includes('cosmic_weathers'), false)
  assert.equal(legacy.rules.snakePowerEffects.shieldDurationSec, 15)
  assert.equal(legacy.rules.snakePowerEffects.teleportInvincibilitySec, 2)

  // Clamping seguro
  const clamped = normalizeImpactoPlayConfig({
    rules: {
      snakePowerEffects: {
        shieldCollisions: 99,
        shieldDurationSec: 1,
        prismWallLifeSec: 1.74,
      },
      snakeArenaElements: {
        enabled: true,
        enabledElements: ['energy_volcanoes', 'invalid_element'],
        effects: {
          volcanoCrystalMass: 9999,
          volcanoIntervalSec: 1,
        },
      },
      snakeSpecialEvents: {
        enabled: true,
        allowedEvents: ['meteor_shower', 'unknown_event'],
        effects: {
          alienUfoHp: 99,
          meteorCrystalScore: 9999,
        },
      },
    },
  })
  assert.equal(clamped.rules.snakePowerEffects.shieldCollisions, SNAKE_POWER_EFFECT_BOUNDS.shieldCollisions.max)
  assert.equal(clamped.rules.snakePowerEffects.shieldDurationSec, SNAKE_POWER_EFFECT_BOUNDS.shieldDurationSec.min)
  assert.equal(clamped.rules.snakePowerEffects.prismWallLifeSec, 1.5)
  assert.deepEqual(clamped.rules.snakeArenaElements.enabledElements, ['energy_volcanoes'])
  assert.equal(
    clamped.rules.snakeArenaElements.effects.volcanoCrystalMass,
    SNAKE_ARENA_ELEMENT_EFFECT_BOUNDS.volcanoCrystalMass.max
  )
  assert.equal(
    clamped.rules.snakeArenaElements.effects.volcanoIntervalSec,
    SNAKE_ARENA_ELEMENT_EFFECT_BOUNDS.volcanoIntervalSec.min
  )
  assert.deepEqual(clamped.rules.snakeSpecialEvents.allowedEvents, ['meteor_shower'])
  assert.equal(
    clamped.rules.snakeSpecialEvents.effects.alienUfoHp,
    SNAKE_SPECIAL_EVENT_EFFECT_BOUNDS.alienUfoHp.max
  )
  assert.equal(
    clamped.rules.snakeSpecialEvents.effects.meteorCrystalScore,
    SNAKE_SPECIAL_EVENT_EFFECT_BOUNDS.meteorCrystalScore.max
  )

  const summary = buildPublicPlayConfigSummary(clamped, false)
  assert.equal(summary.rules.snakePowerEffects.shieldCollisions, 5)
  assert.equal(summary.rules.snakeSpecialEvents.allowedEvents.length, 1)
})

test('Descrições dinâmicas refletem valores editados dos poderes, vulcões e eventos especiais', () => {
  const customPowerEffects = normalizeSnakePowerEffects({
    shieldCollisions: 3,
    shieldMineBonusMass: 90,
    shieldDurationSec: 14,
    phoenixKeepMassPct: 80,
    secondChanceKeepMassPct: 90,
    teleportInvincibilitySec: 4,
  })
  const shieldDesc = getSnakePowerDynamicDescription('shield', customPowerEffects)
  assert.match(shieldDesc, /3 colisões letais/)
  assert.match(shieldDesc, /\+90 massa/)
  assert.match(shieldDesc, /14s/)
  assert.equal(getSnakePowerDurationMs('shield', customPowerEffects), 14_000)
  assert.equal(getSnakePowerDurationMs('teleport', customPowerEffects), 4_000)
  assert.match(getSnakePowerDynamicDescription('phoenix', customPowerEffects), /80%/)
  assert.match(getSnakePowerDynamicDescription('second_chance', customPowerEffects), /90%/)

  const customElements = normalizeSnakeArenaElements({
    effects: {
      volcanoCount: 4,
      volcanoIntervalSec: 12,
      volcanoCrystalCount: 14,
      volcanoCrystalMass: 75,
      volcanoCrystalScore: 250,
      volcanoRadiantPowers: 2,
    },
  })
  const volcanoCopy = getSnakeArenaElementDynamicCopy('energy_volcanoes', customElements)
  assert.match(volcanoCopy, /4 vulcões/)
  assert.match(volcanoCopy, /12s/)
  assert.match(volcanoCopy, /14 Cristais de Energia 2\.5D/)
  assert.match(volcanoCopy, /\+75 massa \/ \+250 pts/)
  assert.match(volcanoCopy, /2 cristais radiantes com Poder/)

  const customSpecial = normalizeSnakeSpecialEvents({
    effects: {
      alienUfoCount: 5,
      alienUfoHp: 4,
      alienJackpotMass: 120,
      alienJackpotScore: 400,
    },
  })
  const alienCopy = getSnakeSpecialEventDynamicCopy('alien_invasion', customSpecial)
  assert.match(alienCopy, /5 naves OVNI/)
  assert.match(alienCopy, /4 golpes/)
  assert.match(alienCopy, /\+120 massa \/ \+400 pts/)
})

test('arenaEvents respeita desativação de elementos/eventos e aplica valores customizados na simulação', () => {
  // Desativar Vulcões e Câmara Cósmica impede criação inicial
  const disabledElements = normalizeSnakeArenaElements({
    enabled: true,
    enabledElements: ['gem_train'],
  })
  const disabledSpecial = normalizeSnakeSpecialEvents({
    enabled: false,
  })
  const disabledState = createInitialArenaEventsState({
    roomId: 'disabled-test',
    mode: 'arena_global',
    arenaElements: disabledElements,
    specialEvents: disabledSpecial,
  })
  assert.equal(disabledState.volcanoes.length, 0)
  assert.equal(disabledState.cosmicKeys.length, 0)
  assert.equal(disabledState.cosmicChamber.disabled, true)
  assert.equal(disabledState.butterflies.length, 0)

  // Valores customizados de Vulcão são lançados e pousam como gemas com massa/pontos configurados
  const customElements = normalizeSnakeArenaElements({
    enabled: true,
    enabledElements: ['energy_volcanoes'],
    effects: {
      volcanoCount: 2,
      volcanoIntervalSec: 10,
      volcanoCrystalCount: 6,
      volcanoCrystalMass: 75,
      volcanoCrystalScore: 250,
      volcanoRadiantPowers: 0,
    },
  })
  const customState = createInitialArenaEventsState({
    roomId: 'custom-volcano',
    mode: 'arena_global',
    arenaElements: customElements,
  })
  assert.equal(customState.volcanoes.length, 2)
  customState.volcanoes[0].state = 'warning'
  customState.volcanoes[0].stateTicks = 1
  const bonusGems = []
  const { cb } = makeTestCallbacks({
    arenaElements: customElements,
    specialEvents: disabledSpecial,
  })

  for (let f = 1; f <= 260; f++) {
    cb.frame = f
    stepArenaEvents({
      state: customState,
      snakes: [],
      orbs: [],
      bonusGems,
      powerCapsules: [],
      mysteryBoxes: [],
      megaCores: [],
      cb,
    })
  }
  assert.ok(bonusGems.length > 0, 'Volcano crystals should land as bonus gems')
  assert.equal(bonusGems[0].massValue, 75)
  assert.equal(bonusGems[0].scoreValue, 250)

  // Evento especial customizado: Invasão Alienígena com 4 OVNIs de 2 HP e Jackpot +320
  const customSpecial = normalizeSnakeSpecialEvents({
    enabled: true,
    allowedEvents: ['alien_invasion'],
    effects: {
      alienUfoCount: 4,
      alienUfoHp: 2,
      alienDurationSec: 18,
      alienJackpotMass: 110,
      alienJackpotScore: 320,
    },
  })
  triggerAlienInvasion(customState, 'arena_global', SNAKE_WORLD_RADIUS, SNAKE_WORLD_RADIUS, {
    ufoCount: customSpecial.effects.alienUfoCount,
    ufoHp: customSpecial.effects.alienUfoHp,
    durationSec: customSpecial.effects.alienDurationSec,
  })
  assert.equal(customState.ufoShips.length, 4)
  assert.equal(customState.ufoShips[0].hp, 2)

  const [hunter] = createInitialBots(1, 'arena_global', SNAKE_WORLD_RADIUS)
  hunter.boost = true
  const ufo = customState.ufoShips[0]
  const ufoGems = []
  const { cb: ufoCb } = makeTestCallbacks({
    arenaElements: customElements,
    specialEvents: customSpecial,
  })
  for (let hit = 0; hit < 2; hit++) {
    hunter.x = ufo.x
    hunter.y = ufo.y
    ufo.damageCooldownBySnake[hunter.id] = 0
    ufoCb.frame += 1
    stepArenaEvents({
      state: customState,
      snakes: [hunter],
      orbs: [],
      bonusGems: ufoGems,
      powerCapsules: [],
      mysteryBoxes: [],
      megaCores: [],
      cb: ufoCb,
    })
  }
  assert.equal(customState.ufoShips.length, 3)
  assert.ok(ufoGems.some(g => g.massValue === 110 && g.icon === '🛸'))

  // Chuva de Meteoros respeita quantidade customizada por cratera e massa/pontos
  customState.activeSpecialEvent = 'meteor_shower'
  customState.specialEventEndFrame = 400
  customState.meteorWaveCooldown = 999
  spawnMeteorWave(customState, SNAKE_WORLD_RADIUS, SNAKE_WORLD_RADIUS, [], 1)
  const meteorGems = []
  const meteorSpecial = normalizeSnakeSpecialEvents({
    enabled: true,
    allowedEvents: ['meteor_shower'],
    effects: {
      meteorCrystalCount: 4,
      meteorCrystalMass: 68,
      meteorCrystalScore: 210,
    },
  })
  const { cb: mCb } = makeTestCallbacks({ specialEvents: meteorSpecial })
  for (let f = 1; f <= 130; f++) {
    mCb.frame = f
    stepArenaEvents({
      state: customState,
      snakes: [],
      orbs: [],
      bonusGems: meteorGems,
      powerCapsules: [],
      mysteryBoxes: [],
      megaCores: [],
      cb: mCb,
    })
  }
  const stellarGems = meteorGems.filter(g => g.icon === '🌠')
  assert.equal(stellarGems.length, 4)
  assert.equal(stellarGems[0].massValue, 68)
  assert.equal(stellarGems[0].scoreValue, 210)
})

test('physics.ts aplica overrides de raio, cadência do chicote e dreno do vampiro', () => {
  assert.equal(getSnakeAttractRadius('magnet', 20, { magnetRadius: 500 }), 500)
  assert.equal(getSnakeAttractRadius('hurricane', 20, { hurricaneRadius: 620 }), 620)
  assert.equal(shouldTriggerLightningWhipSurge(480, 600, 60), true)
  assert.equal(shouldTriggerLightningWhipSurge(540, 600, 60), true)

  const [caster, victim] = createInitialBots(2, 'arena_global', SNAKE_WORLD_RADIUS)
  caster.spawnShieldTicks = 0
  victim.spawnShieldTicks = 0
  victim.mass = 400
  caster.x = 0
  caster.y = 0
  victim.x = 420
  victim.y = 0
  victim.path = buildSnakeTailPath(victim.x, victim.y, victim.angle, victim.mass)

  const beams = []
  applyVampireSiphon({
    caster,
    targets: [victim],
    friendlyFireOff: false,
    isTurmaMode: false,
    normalizeTurma: s => String(s || ''),
    outBeams: beams,
    radiusOverride: 480,
    drainMultiplier: 2,
  })
  assert.ok(beams.length > 0, 'Custom vampire radius 480px should reach victim at 420px')
  assert.ok(victim.mass < 400)

  const orbs = []
  const bh = applyBlackHolePull({
    caster,
    targets: [victim],
    friendlyFireOff: false,
    isTurmaMode: false,
    normalizeTurma: s => String(s || ''),
    frame: 5,
    outOrbs: orbs,
    radiusOverride: 500,
  })
  assert.ok(bh.extractedCount > 0, 'Custom blackHoleRadius 500px should extract orbs at 420px')
})

test('Admin UI, APIs e telas do Snake estão conectados ponta a ponta', () => {
  const adminSrc = readRepo('components/impacto-play/admin/RulesAndModesTab.tsx')
  const govSrc = readRepo('components/impacto-play/admin/SnakeGovernanceSections.tsx')
  const joinApiSrc = readRepo('app/api/impacto-play/snake/rooms/join/route.ts')
  const clientSrc = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  const showcaseSrc = readRepo('components/impacto-play/snake/SnakePowersShowcaseGrid.tsx')
  const snakePageSrc = readRepo('app/impacto-play/snake/page.tsx')

  assert.ok(adminSrc.includes('SnakePowersGovernanceSection'))
  assert.ok(adminSrc.includes('SnakeArenaElementsGovernanceSection'))
  assert.ok(adminSrc.includes('SnakeSpecialEventsGovernanceSection'))
  assert.ok(govSrc.includes('Novos Elementos Interativos na Arena'))
  assert.ok(govSrc.includes('Eventos Especiais Durante as Partidas'))
  assert.ok(joinApiSrc.includes('powerEffects: cfg.rules.snakePowerEffects'))
  assert.ok(joinApiSrc.includes('arenaElements: cfg.rules.snakeArenaElements'))
  assert.ok(joinApiSrc.includes('specialEvents: cfg.rules.snakeSpecialEvents'))
  assert.ok(clientSrc.includes('snakePowerEffects'))
  assert.ok(clientSrc.includes('snakeArenaElements'))
  assert.ok(clientSrc.includes('snakeSpecialEvents'))
  assert.ok(showcaseSrc.includes('getSnakePowerDynamicDescription'))
  assert.ok(snakePageSrc.includes('getSnakeArenaElementDynamicCopy'))
  assert.ok(snakePageSrc.includes('getSnakeSpecialEventDynamicCopy'))
})

test('Poderes, elementos e eventos desativados ficam ocultos para aluno/responsável', async () => {
  const lobbyTabsMod = await import('../lib/impacto-play/snake/lobbyTabs.ts')
  const zeroPowers = lobbyTabsMod.getSnakePowersTabMeta({ activePowersCount: 0, powerDurationSec: 10 })
  assert.equal(zeroPowers.title, 'Arena & Elementos')
  assert.equal(zeroPowers.shortLabel, 'Arena')

  const sixteenPowers = lobbyTabsMod.getSnakePowersTabMeta({ activePowersCount: 16, powerDurationSec: 12 })
  assert.equal(sixteenPowers.title, '16 Poderes (12s) & Arena')

  const defaultTab = lobbyTabsMod.getSnakePowersTabMeta()
  assert.equal(defaultTab.title, 'Poderes & Arena')
  assert.equal(defaultTab.title.includes('11 Poderes'), false)

  const showcaseSrc = readRepo('components/impacto-play/snake/SnakePowersShowcaseGrid.tsx')
  assert.ok(showcaseSrc.includes('if (!isStaff && visiblePowerIds.length === 0)'))
  assert.ok(showcaseSrc.includes('return null'))
  assert.ok(showcaseSrc.includes('visiblePowerIds.map'))

  const snakePageSrc = readRepo('app/impacto-play/snake/page.tsx')
  assert.ok(snakePageSrc.includes('visibleArenaElements.length > 0'))
  assert.ok(snakePageSrc.includes('visibleSpecialEvents.length > 0'))
  assert.ok(snakePageSrc.includes('isStaffActor && !isActive'))
  assert.ok(snakePageSrc.includes('isStaff={isStaffActor}'))

  const createDialogSrc = readRepo('components/impacto-play/snake/SnakeCreateRoomDialog.tsx')
  assert.ok(createDialogSrc.includes('effectivePowersAllowed'))
  assert.equal(createDialogSrc.includes('Array.isArray(allowedPowerIds) && allowedPowerIds.length > 0'), false)

  const avatarPageSrc = readRepo('app/impacto-play/avatar/page.tsx')
  assert.ok(avatarPageSrc.includes("t.id !== 'passive' || passivePowersEnabled"))
  assert.ok(avatarPageSrc.includes('if (!passivePowersEnabled) return []'))

  const stageSrc = readRepo('components/impacto-play/avatar-studio/StudioHeroStage.tsx')
  assert.ok(stageSrc.includes('{passivePowersEnabled && ('))
})

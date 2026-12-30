import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

const {
  SNAKE_BOSS_SKILL_META,
  SNAKE_BOSS_SKILL_RADII,
  SNAKE_WORLD_RADIUS,
  applyBossSeismicPulse,
  applyBossSiphon,
  buildSnakeTailPath,
  createInitialBots,
  getBossArmorTier,
  getSnakeSegments,
} = await import('../lib/impacto-play/snake/physics.ts')

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

test('getBossArmorTier scales Boss HP bonus, armor plates, and power radius as Boss grows', () => {
  const t0 = getBossArmorTier(420)
  const t1 = getBossArmorTier(650)
  const t2 = getBossArmorTier(1000)
  const t3 = getBossArmorTier(1450)

  assert.equal(t0.tier, 0)
  assert.equal(t0.maxPlates, 0)

  assert.equal(t1.tier, 1)
  assert.equal(t1.maxPlates, 1)
  assert.ok(t1.hpBonus > 0 && t1.radiusMult > 1)

  assert.equal(t2.tier, 2)
  assert.equal(t2.maxPlates, 2)
  assert.ok(t2.hpBonus > t1.hpBonus && t2.cooldownMult < t1.cooldownMult)

  assert.equal(t3.tier, 3)
  assert.equal(t3.maxPlates, 3)
  assert.ok(t3.radiusMult > t2.radiusMult && t3.cooldownMult < t2.cooldownMult)
})

test('applyBossSiphon drains nearby snakes into loot orbs, grows Boss mass, slows targets, and respects shields/floor', () => {
  const [boss, normalTarget, smallTarget, shieldedTarget] = createInitialBots(
    4,
    'arena_global',
    SNAKE_WORLD_RADIUS
  )
  boss.isGoldenPinata = true
  boss.x = 0
  boss.y = 0
  boss.angle = 0
  boss.mass = 420
  boss.path = buildSnakeTailPath(boss.x, boss.y, boss.angle, boss.mass)

  normalTarget.x = 240
  normalTarget.y = 0
  normalTarget.angle = 0
  normalTarget.mass = 360
  normalTarget.spawnShieldTicks = 0
  normalTarget.path = buildSnakeTailPath(normalTarget.x, normalTarget.y, normalTarget.angle, normalTarget.mass)

  smallTarget.x = 0
  smallTarget.y = 180
  smallTarget.mass = 99 // below 102 floor
  smallTarget.spawnShieldTicks = 0
  smallTarget.path = buildSnakeTailPath(smallTarget.x, smallTarget.y, smallTarget.angle, smallTarget.mass)

  shieldedTarget.x = -160
  shieldedTarget.y = 0
  shieldedTarget.mass = 450
  shieldedTarget.spawnShieldTicks = 60
  shieldedTarget.path = buildSnakeTailPath(shieldedTarget.x, shieldedTarget.y, shieldedTarget.angle, shieldedTarget.mass)

  const outOrbs = []
  const outBeams = []
  let nextId = 1

  const res = applyBossSiphon({
    boss,
    targets: [boss, normalTarget, smallTarget, shieldedTarget],
    frame: 5, // divisible by 5 -> triggers extraction
    outOrbs,
    allocateOrbId: () => nextId++,
    outBeams,
  })

  assert.equal(res.extractedCount, 1)
  assert.ok(res.extractedMass > 0, 'Expected positive extractedMass from normalTarget')
  assert.ok(boss.mass > 420, 'Boss mass must grow as it sucks points from nearby snakes')
  assert.ok(normalTarget.mass < 360 && normalTarget.mass >= 102, 'Normal target drained safely above floor')
  assert.ok((normalTarget.chronoSlowTicks || 0) > 0, 'Affected target receives gravity drag slowdown')
  assert.ok(normalTarget.x < 240, 'Affected target receives gentle inward gravity pull')
  assert.equal(smallTarget.mass, 99, 'Small snake below floor must not be drained')
  assert.equal(shieldedTarget.mass, 450, 'Shielded snake must not be drained')
  assert.equal(outOrbs.length, 1)
  assert.equal(outOrbs[0].sourceSnakeId, normalTarget.id)
  assert.ok(outOrbs[0].sourceIgnoreTicks > 0)
  assert.ok(outBeams.length >= 1, 'Expected tether beams to be emitted')
})

test('applyBossSiphon sucks snakes near the Boss tail/body even when far from the Boss head, with +20% radius (576)', () => {
  assert.equal(SNAKE_BOSS_SKILL_RADII.siphon, 576)
  const [boss, tailTarget] = createInitialBots(2, 'arena_global', SNAKE_WORLD_RADIUS)
  boss.isGoldenPinata = true
  boss.x = 400
  boss.y = 0
  boss.angle = 0
  boss.mass = 2000 // Long boss snake whose rendered tail extends far behind x=400
  boss.path = buildSnakeTailPath(boss.x, boss.y, boss.angle, boss.mass)

  const bossSegs = getSnakeSegments(boss).segs
  const tailTip = bossSegs[bossSegs.length - 1]
  // Place target far (>700px) from Boss head (400, 0), but within 576px of Boss tail!
  tailTarget.x = tailTip.x - 200
  tailTarget.y = tailTip.y + 80
  tailTarget.angle = 0
  tailTarget.mass = 350
  tailTarget.spawnShieldTicks = 0
  tailTarget.path = buildSnakeTailPath(tailTarget.x, tailTarget.y, tailTarget.angle, tailTarget.mass)

  assert.ok(
    Math.hypot(tailTarget.x - boss.x, tailTarget.y - boss.y) > 700,
    'Target must be outside head-only siphon range'
  )

  const outOrbs = []
  const outBeams = []
  let nextId = 1
  const res = applyBossSiphon({
    boss,
    targets: [boss, tailTarget],
    frame: 5,
    outOrbs,
    allocateOrbId: () => nextId++,
    outBeams,
  })

  assert.equal(res.extractedCount, 1, 'Boss Siphon must drain snakes near its body/tail')
  assert.ok(tailTarget.mass < 350)
  assert.ok(outBeams.some(b => b.toX < boss.x - 150), 'Beam must attach to Boss body/tail rather than head')
})

test('applyBossSeismicPulse pushes nearby snakes strongly, slows them, and drains mass without lethal damage', () => {
  const [boss, nearby, farAway] = createInitialBots(3, 'arena_global', SNAKE_WORLD_RADIUS)
  boss.isGoldenPinata = true
  boss.x = 0
  boss.y = 0

  nearby.x = 120
  nearby.y = 0
  nearby.mass = 300
  nearby.spawnShieldTicks = 0
  nearby.path = buildSnakeTailPath(nearby.x, nearby.y, nearby.angle, nearby.mass)

  farAway.x = SNAKE_BOSS_SKILL_RADII.seismicPulse + 200
  farAway.y = 0
  farAway.mass = 300
  farAway.spawnShieldTicks = 0
  farAway.path = buildSnakeTailPath(farAway.x, farAway.y, farAway.angle, farAway.mass)

  const res = applyBossSeismicPulse({
    boss,
    targets: [boss, nearby, farAway],
    stormRadius: SNAKE_WORLD_RADIUS,
  })

  assert.equal(res.pushedSnakes.length, 1)
  assert.equal(res.pushedSnakes[0].id, nearby.id)
  assert.ok(nearby.x > 220, 'Nearby snake should be strongly pushed away from boss')
  assert.ok(nearby.mass < 300, 'Nearby snake loses a small chunk of mass on pulse hit')
  assert.ok(res.drainedMassTotal > 0)
  assert.ok(nearby.alive, 'Seismic pulse must never instakill')
  assert.ok((nearby.shockedTicks || 0) >= 70, 'Nearby snake receives significant shock slowdown')
  assert.equal(farAway.x, SNAKE_BOSS_SKILL_RADII.seismicPulse + 200, 'Out-of-range snake unaffected')
})

test('All 6 Boss skills, thunder zones, armor plates, VFX, SFX, bot AI, and GPU cinematics are wired end-to-end', () => {
  for (const id of ['siphon', 'seismic_pulse', 'meteor_dash', 'prism_shell', 'pinata_mines', 'thunder_vortex']) {
    assert.ok(SNAKE_BOSS_SKILL_META[id], `Missing metadata for boss skill: ${id}`)
  }

  const rendererSrc = readRepo('lib/impacto-play/snake/renderer.ts')
  assert.ok(rendererSrc.includes('drawBossSkillFieldVfx'))
  assert.ok(rendererSrc.includes('tb.isBossBomb'))
  assert.ok(rendererSrc.includes('thunderZones'))
  assert.ok(rendererSrc.includes('getBossArmorTier'))

  const sfxSrc = readRepo('lib/impacto-play/snake/soundEffects.ts')
  assert.ok(sfxSrc.includes('bossTelegraph'))
  assert.ok(sfxSrc.includes('bossSeismicBoom'))
  assert.ok(sfxSrc.includes('bossShellBreak'))
  assert.ok(sfxSrc.includes('bossThunderStrike'))
  assert.ok(sfxSrc.includes('bossEvolve'))

  const botSrc = readRepo('lib/impacto-play/snake/botAi.ts')
  assert.ok(botSrc.includes("bot.bossSkill === 'meteor_dash'"))
  assert.ok(botSrc.includes("other.bossSkill === 'seismic_pulse'"))
  assert.ok(botSrc.includes('thunderZones'))

  const overlaySrc = readRepo('components/impacto-play/snake/SnakePowerCinematicOverlay.tsx')
  assert.ok(overlaySrc.includes('SnakeBossCinematic'))

  const clientSrc = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  assert.ok(clientSrc.includes('applyBossSiphon'))
  assert.ok(clientSrc.includes('applyBossSeismicPulse'))
  assert.ok(clientSrc.includes('getBossArmorTier'))
  assert.ok(clientSrc.includes('nextPinataSpawnFrame: 60 * 60'))
  assert.ok(clientSrc.includes('w.nextPinataSpawnFrame = Number.MAX_SAFE_INTEGER'))
  assert.ok(clientSrc.includes('w.nextPinataSpawnFrame = w.frame + 60 * 60'))
  assert.ok(clientSrc.includes('thunderZones'))
  assert.ok(clientSrc.includes('boss_evolve'))
  assert.ok(clientSrc.includes('siphon_interrupt'))
  assert.ok(clientSrc.includes('shell_break'))
})

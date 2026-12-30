import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

const {
  LIGHTNING_WHIP_SURGE_DURATION_TICKS,
  LIGHTNING_WHIP_SURGE_INTERVAL_TICKS,
  SNAKE_POWER_RADII,
  SNAKE_WORLD_RADIUS,
  SpatialHashGrid,
  applyLightningWhipStrike,
  buildSnakeTailPath,
  createInitialBots,
  getSnakeAttractRadius,
  getSnakeSegments,
  shouldTriggerLightningWhipSurge,
} = await import('../lib/impacto-play/snake/physics.ts')

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

test('Chicote Elétrico: cadência exata de 2s sem disparos prematuros ou no tick final', () => {
  assert.equal(LIGHTNING_WHIP_SURGE_INTERVAL_TICKS, 120)
  assert.ok(LIGHTNING_WHIP_SURGE_DURATION_TICKS >= 20)

  const localTotal = 600
  const localFiredAt = []
  for (let ticks = localTotal - 1; ticks >= 0; ticks -= 1) {
    if (shouldTriggerLightningWhipSurge(ticks, localTotal)) {
      localFiredAt.push(ticks)
    }
  }
  assert.deepEqual(localFiredAt, [480, 360, 240, 120])

  const botTotal = 300
  const botFiredAt = []
  for (let ticks = botTotal - 1; ticks >= 0; ticks -= 1) {
    if (shouldTriggerLightningWhipSurge(ticks, botTotal)) {
      botFiredAt.push(ticks)
    }
  }
  assert.deepEqual(botFiredAt, [180, 60])
})

test('Chicote Elétrico: acerta cabeça e segmentos do corpo no cone frontal, respeita aliados e gera espólio energizado', () => {
  const [caster, frontEnemy, bodyEnemy, behindEnemy, allyTeam, allyTurma] = createInitialBots(
    6,
    'arena_global',
    SNAKE_WORLD_RADIUS
  )
  const normTurma = raw => String(raw || '').trim().toLowerCase()

  caster.id = 'caster'
  caster.x = 0
  caster.y = 0
  caster.angle = 0
  caster.mass = 400
  caster.team = 'azul'
  caster.turma = '8A'
  caster.dashTicks = LIGHTNING_WHIP_SURGE_DURATION_TICKS
  caster.score = 0

  // 1. Rival à frente dentro do alcance do chicote (~290px < 340px)
  frontEnemy.id = 'front-enemy'
  frontEnemy.x = 290
  frontEnemy.y = 40
  frontEnemy.angle = Math.PI
  frontEnemy.mass = 300
  frontEnemy.team = 'vermelho'
  frontEnemy.turma = '9B'
  frontEnemy.spawnShieldTicks = 0
  frontEnemy.shockedTicks = 0
  frontEnemy.frozenTicks = 0
  frontEnemy.path = buildSnakeTailPath(frontEnemy.x, frontEnemy.y, frontEnemy.angle, frontEnemy.mass)

  // 2. Rival com cabeça longe (650px), mas corpo/cauda cruzando o cone frontal do chicote (~240px)
  bodyEnemy.id = 'body-enemy'
  bodyEnemy.x = 650
  bodyEnemy.y = 0
  bodyEnemy.angle = 0
  bodyEnemy.mass = 900
  bodyEnemy.team = 'vermelho'
  bodyEnemy.turma = '9B'
  bodyEnemy.spawnShieldTicks = 0
  bodyEnemy.shockedTicks = 0
  bodyEnemy.frozenTicks = 0
  bodyEnemy.path = buildSnakeTailPath(bodyEnemy.x, bodyEnemy.y, bodyEnemy.angle, bodyEnemy.mass, 400)
  const bodySegs = getSnakeSegments(bodyEnemy).segs
  assert.ok(
    bodySegs.some(seg => seg.x > 160 && seg.x < SNAKE_POWER_RADII.lightningDashWhip),
    'Corpo do rival deve cruzar o alcance frontal do chicote enquanto a cabeça está longe'
  )

  // 3. Rival atrás e fora do núcleo de choque (> 165px atrás, cauda estendendo para a esquerda)
  behindEnemy.id = 'behind-enemy'
  behindEnemy.x = -240
  behindEnemy.y = 0
  behindEnemy.angle = 0
  behindEnemy.mass = 260
  behindEnemy.team = 'vermelho'
  behindEnemy.turma = '9B'
  behindEnemy.spawnShieldTicks = 0
  behindEnemy.shockedTicks = 0
  behindEnemy.path = buildSnakeTailPath(behindEnemy.x, behindEnemy.y, behindEnemy.angle, behindEnemy.mass)

  // 4. Aliados de equipe e turma dentro do cone frontal
  allyTeam.id = 'ally-team'
  allyTeam.x = 200
  allyTeam.y = 0
  allyTeam.team = 'azul'
  allyTeam.turma = '9B'
  allyTeam.spawnShieldTicks = 0
  allyTeam.shockedTicks = 0
  allyTeam.path = buildSnakeTailPath(allyTeam.x, allyTeam.y, 0, allyTeam.mass)

  allyTurma.id = 'ally-turma'
  allyTurma.x = 220
  allyTurma.y = 20
  allyTurma.team = 'verde'
  allyTurma.turma = '8A'
  allyTurma.spawnShieldTicks = 0
  allyTurma.shockedTicks = 0
  allyTurma.path = buildSnakeTailPath(allyTurma.x, allyTurma.y, 0, allyTurma.mass)

  const orbs = []
  const beams = []
  const orbGrid = new SpatialHashGrid(260)

  const res = applyLightningWhipStrike({
    caster,
    targets: [frontEnemy, bodyEnemy, behindEnemy, allyTeam, allyTurma],
    friendlyFireOff: true,
    isTurmaMode: true,
    normalizeTurma: normTurma,
    frame: 12,
    outOrbs: orbs,
    orbGrid,
    allocateOrbId: () => orbs.length + 1,
    outBeams: beams,
  })

  const hitIds = res.hitTargets.map(h => h.target.id)
  assert.ok(hitIds.includes('front-enemy'), 'Deve eletrocutar rival no cone frontal do chicote')
  assert.ok(hitIds.includes('body-enemy'), 'Deve eletrocutar rival pelo corpo dentro do cone frontal')
  assert.ok(!hitIds.includes('behind-enemy'), 'Não deve acertar rival distante atrás do cone frontal')
  assert.ok(!hitIds.includes('ally-team'), 'Deve respeitar aliado de equipe')
  assert.ok(!hitIds.includes('ally-turma'), 'Deve respeitar colega de turma')

  assert.ok(frontEnemy.shockedTicks > 0 && frontEnemy.frozenTicks >= 45)
  assert.ok(frontEnemy.mass < 300)
  assert.ok(bodyEnemy.shockedTicks > 0 && bodyEnemy.mass < 900)
  assert.ok(caster.mass > 400 && caster.score >= 110)
  assert.ok(beams.length >= 2, 'Deve emitir feixes elétricos no ponto de impacto')
  assert.ok(orbs.length >= 2 && orbs.every(o => o.isLoot && o.sourceIgnoreTicks > 0))

  // Sem dashTicks ativo, chicote não dispara golpe
  caster.dashTicks = 0
  frontEnemy.shockedTicks = 0
  const idleRes = applyLightningWhipStrike({
    caster,
    targets: [frontEnemy],
    friendlyFireOff: false,
    isTurmaMode: false,
    normalizeTurma: normTurma,
  })
  assert.equal(idleRes.hitTargets.length, 0)
  assert.ok(getSnakeAttractRadius('lightning_dash', 18) > getSnakeAttractRadius(null, 18))
})

test('Chicote Elétrico: Chefão recebe choque visual + bônus sem quebrar massa e UI cinematográfica integrada', () => {
  const [caster, boss] = createInitialBots(2, 'arena_global', SNAKE_WORLD_RADIUS)
  caster.x = 0
  caster.y = 0
  caster.angle = 0
  caster.dashTicks = LIGHTNING_WHIP_SURGE_DURATION_TICKS

  boss.isGoldenPinata = true
  boss.x = 240
  boss.y = 0
  boss.mass = 1000
  boss.spawnShieldTicks = 0
  boss.shockedTicks = 0
  boss.pinataHitFlashTicks = 0
  boss.path = buildSnakeTailPath(boss.x, boss.y, 0, boss.mass)

  const bossOrbs = []
  const bossRes = applyLightningWhipStrike({
    caster,
    targets: [boss],
    friendlyFireOff: false,
    isTurmaMode: false,
    normalizeTurma: s => String(s || ''),
    outOrbs: bossOrbs,
    allocateOrbId: () => bossOrbs.length + 1,
  })

  assert.equal(bossRes.hitTargets.length, 1)
  assert.equal(bossRes.hitTargets[0].isBoss, true)
  assert.equal(boss.mass, 1000)
  assert.ok(boss.shockedTicks > 0 && boss.pinataHitFlashTicks > 0)
  assert.equal(bossOrbs.length, 2)

  const arenaSrc = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  const overlaySrc = readRepo('components/impacto-play/snake/SnakePowerCinematicOverlay.tsx')
  const whipCinematicSrc = readRepo('components/impacto-play/snake/SnakeLightningWhipCinematic.tsx')
  const rendererSrc = readRepo('lib/impacto-play/snake/renderer.ts')
  const sfxSrc = readRepo('lib/impacto-play/snake/soundEffects.ts')

  assert.match(arenaSrc, /applyLightningWhipStrike/)
  assert.match(arenaSrc, /shouldTriggerLightningWhipSurge/)
  assert.match(arenaSrc, /triggerLightningWhipCinematic/)
  assert.match(arenaSrc, /lightningWhipCinematic=\{lightningWhipCinematic\}/)
  assert.match(arenaSrc, /whipSurgeSeq=\{whipSurgeSeq\}/)
  assert.match(overlaySrc, /SnakeLightningWhipCinematic/)
  assert.match(overlaySrc, /whip-surge-pulse-/)
  assert.match(whipCinematicSrc, /CHICOTE ELÉTRICO!/)
  assert.match(whipCinematicSrc, /useReducedMotion/)
  assert.match(whipCinematicSrc, /pointer-events-none fixed inset-0/)
  assert.match(rendererSrc, /if \(power === 'lightning_dash'\)/)
  assert.match(rendererSrc, /isLightningDash \|\| isShocked/)
  assert.match(sfxSrc, /lightningWhipZap\(/)
})

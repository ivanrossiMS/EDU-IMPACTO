import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

const {
  SNAKE_BASE_SPEED,
  SNAKE_WORLD_RADIUS,
  applyBlackHolePull,
  applyHurricanePush,
  buildSnakeTailPath,
  createInitialBots,
  getSnakeSegmentCount,
  getSnakeSegments,
  getSnakeWidthRadius,
  pushSnakePathPoint,
} = await import('../lib/impacto-play/snake/physics.ts')

test('pushSnakePathPoint keeps body tracking head smoothly at mass 743, 3179 and 5500 without drift or gaps', () => {
  for (const [mass, speed] of [
    [743, SNAKE_BASE_SPEED], // Screenshot #1 exact mass (minStep > SNAKE_BASE_SPEED)
    [3179, SNAKE_BASE_SPEED], // Screenshot #2 giant bot mass (minStep = 7 > turbo & base)
    [5500, 1.5], // Max mass while slowed/frozen
  ]) {
    let x = 0
    let y = 0
    let angle = 0
    const path = buildSnakeTailPath(x, y, angle, mass)

    for (let frame = 0; frame < 360; frame++) {
      angle += Math.sin(frame * 0.04) * 0.045
      x += Math.cos(angle) * speed
      y += Math.sin(angle) * speed
      pushSnakePathPoint(path, x, y, mass)
    }

    const expectedCount = getSnakeSegmentCount(mass)
    const expectedR = getSnakeWidthRadius(mass)
    const expectedSpacing = expectedR * 0.52
    const { segs, r } = getSnakeSegments({ x, y, mass, path })

    assert.equal(r, expectedR)
    assert.equal(
      segs.length,
      expectedCount,
      `Mass ${mass} should keep full ${expectedCount} segments (got ${segs.length})`
    )
    assert.ok(Math.hypot(segs[0].x - x, segs[0].y - y) < 0.001, 'segs[0] must match head')

    for (let i = 1; i < segs.length; i++) {
      const dist = Math.hypot(segs[i].x - segs[i - 1].x, segs[i].y - segs[i - 1].y)
      assert.ok(
        dist <= expectedSpacing + 0.05 && dist >= expectedSpacing * 0.85,
        `Mass ${mass} segment ${i} chord ${dist.toFixed(2)} out of bounds for arc spacing ${expectedSpacing.toFixed(2)}`
      )
    }
  }
})

test('getSnakeSegments interpolates sparse edges cleanly without leaving empty ribbon gaps', () => {
  const mass = 743
  const r = getSnakeWidthRadius(mass)
  const spacing = r * 0.52
  const sparsePath = [
    { x: 0, y: 0 },
    { x: -120, y: 0 },
    { x: -120, y: -180 },
    { x: -400, y: -180 },
  ]
  const { segs } = getSnakeSegments({ x: 0, y: 0, mass, path: sparsePath })
  assert.ok(segs.length > 15, 'Should interpolate multiple spheres along long edges')
  for (let i = 1; i < segs.length; i++) {
    const dist = Math.hypot(segs[i].x - segs[i - 1].x, segs[i].y - segs[i - 1].y)
    assert.ok(
      dist <= spacing + 0.05,
      `Interpolated segment ${i} should never exceed spacing (${dist.toFixed(2)} > ${spacing.toFixed(2)})`
    )
  }
})

test('pushSnakePathPoint translates body if a sudden >450px discontinuity occurs instead of stretching across arena', () => {
  const mass = 800
  const path = buildSnakeTailPath(100, 100, 0, mass)
  pushSnakePathPoint(path, 2100, 1600, mass)
  const { segs } = getSnakeSegments({ x: 2100, y: 1600, mass, path })
  for (let i = 1; i < segs.length; i++) {
    const dist = Math.hypot(segs[i].x - segs[i - 1].x, segs[i].y - segs[i - 1].y)
    assert.ok(dist < getSnakeWidthRadius(mass), `Unexpected gap after jump: ${dist}`)
  }
})

test('buildSnakeTailPath covers 100% of segments even at max mass 5500', () => {
  const mass = 5500
  const path = buildSnakeTailPath(0, 0, 0, mass)
  const { segs } = getSnakeSegments({ x: 0, y: 0, mass, path })
  assert.equal(segs.length, getSnakeSegmentCount(mass))
})

test('applyHurricanePush and applyBlackHolePull keep target path[0] synced with displaced head', () => {
  const [caster, target] = createInitialBots(2, 'arena_global', SNAKE_WORLD_RADIUS)
  caster.mass = 1200
  caster.x = 0
  caster.y = 0
  target.mass = 300
  target.x = 120
  target.y = 0
  target.path = buildSnakeTailPath(target.x, target.y, target.angle, target.mass)

  applyHurricanePush({
    caster,
    targets: [caster, target],
    stormRadius: SNAKE_WORLD_RADIUS,
    friendlyFireOff: false,
    isTurmaMode: false,
    normalizeTurma: s => String(s || ''),
  })
  assert.ok(Math.hypot(target.path[0].x - target.x, target.path[0].y - target.y) < 0.001)

  applyBlackHolePull({
    caster,
    targets: [caster, target],
    stormRadius: SNAKE_WORLD_RADIUS,
    friendlyFireOff: false,
    isTurmaMode: false,
    normalizeTurma: s => String(s || ''),
  })
  assert.ok(Math.hypot(target.path[0].x - target.x, target.path[0].y - target.y) < 0.001)
})

test('SnakeArenaClient and renderer guard remote respawn/teleport snaps, bounces and spine discontinuities', () => {
  const clientSrc = fs.readFileSync(
    path.join(ROOT, 'components/impacto-play/snake/SnakeArenaClient.tsx'),
    'utf8'
  )
  const rendererSrc = fs.readFileSync(
    path.join(ROOT, 'lib/impacto-play/snake/renderer.ts'),
    'utf8'
  )

  assert.ok(clientSrc.includes('wasAlive'), 'Remote player tracking must check alive transitions')
  assert.ok(
    clientSrc.includes('distToPacket > 280'),
    'Remote player loop must snap & rebuild tail path on teleports/respawns'
  )
  assert.ok(
    rendererSrc.includes('traceSmoothSpine'),
    'Renderer must trace smooth spine across all segments with discontinuity guard'
  )
})

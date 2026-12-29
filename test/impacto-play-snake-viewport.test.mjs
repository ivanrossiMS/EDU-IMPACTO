import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  resolveCanvasViewportMetrics,
  syncCanvasToViewport,
} from '../lib/impacto-play/snake/viewport.ts'

function createFakeCanvas(initialRect = { width: 390, height: 844, left: 0, top: 0 }) {
  let rect = { ...initialRect }
  const style = { width: '390px', height: '844px' }
  const transformCalls = []
  const canvas = {
    width: 0,
    height: 0,
    get clientWidth() {
      return Math.round(rect.width)
    },
    get clientHeight() {
      return Math.round(rect.height)
    },
    style,
    getBoundingClientRect() {
      return { ...rect }
    },
    setRect(next) {
      rect = { ...rect, ...next }
    },
  }
  const ctx = {
    setTransform(a, b, c, d, e, f) {
      transformCalls.push([a, b, c, d, e, f])
    },
  }
  return { canvas, ctx, transformCalls }
}

test('resolveCanvasViewportMetrics prefers laid-out canvas box over stale window dimensions', () => {
  const m = resolveCanvasViewportMetrics({
    rectWidth: 844,
    rectHeight: 390,
    rectLeft: 0,
    rectTop: 0,
    windowInnerWidth: 390, // Stale during iOS rotation
    windowInnerHeight: 844,
    devicePixelRatio: 3,
  })

  assert.equal(m.width, 844)
  assert.equal(m.height, 390)
  assert.equal(m.dpr, 2) // Clamped to max 2
  assert.equal(m.bufferWidth, 1688)
  assert.equal(m.bufferHeight, 780)
  assert.equal(m.scaleX, 2)
  assert.equal(m.scaleY, 2)
})

test('resolveCanvasViewportMetrics handles fractional CSS sizes without subpixel gaps', () => {
  const m = resolveCanvasViewportMetrics({
    rectWidth: 390.4,
    rectHeight: 844.4,
    devicePixelRatio: 2,
  })

  assert.equal(m.bufferWidth, 781)
  assert.equal(m.bufferHeight, 1689)
  assert.equal(m.width * m.scaleX, m.bufferWidth)
  assert.equal(m.height * m.scaleY, m.bufferHeight)
})

test('syncCanvasToViewport clears inline pixel styles and recovers cleanly across portrait <-> landscape rotations', () => {
  const originalWindow = globalThis.window
  globalThis.window = {
    innerWidth: 390,
    innerHeight: 844,
    devicePixelRatio: 2,
    visualViewport: { width: 390, height: 844, offsetLeft: 0, offsetTop: 0 },
  }

  try {
    const { canvas, ctx, transformCalls } = createFakeCanvas({ width: 390, height: 844, left: 0, top: 0 })

    // 1. Initial portrait mount
    const r1 = syncCanvasToViewport(canvas, ctx, null, null, true)
    assert.equal(canvas.style.width, '')
    assert.equal(canvas.style.height, '')
    assert.equal(canvas.width, 780)
    assert.equal(canvas.height, 1688)
    assert.equal(r1.metrics.width, 390)
    assert.equal(r1.metrics.height, 844)
    assert.equal(r1.orientationFlipped, false)

    // 2. Mid-rotation transient iOS state (390 x 390)
    canvas.setRect({ width: 390, height: 390 })
    const r2 = syncCanvasToViewport(canvas, ctx, r1.metrics, null)
    assert.equal(canvas.width, 780)
    assert.equal(canvas.height, 780)
    assert.equal(r2.resized, true)
    assert.equal(r2.orientationFlipped, false)

    // 3. Settled landscape state (844 x 390) — must expand to full width & flip orientation
    canvas.setRect({ width: 844, height: 390 })
    const r3 = syncCanvasToViewport(canvas, ctx, r2.metrics, null)
    assert.equal(canvas.width, 1688)
    assert.equal(canvas.height, 780)
    assert.equal(r3.metrics.width, 844)
    assert.equal(r3.metrics.height, 390)
    assert.equal(r3.resized, true)
    assert.equal(r3.orientationFlipped, false) // prev was square 390x390

    // Direct flip from landscape -> portrait (without intermediate square frame)
    canvas.setRect({ width: 390, height: 844 })
    const r4 = syncCanvasToViewport(canvas, ctx, r3.metrics, null)
    assert.equal(canvas.width, 780)
    assert.equal(canvas.height, 1688)
    assert.equal(r4.metrics.width, 390)
    assert.equal(r4.metrics.height, 844)
    assert.equal(r4.resized, true)
    assert.equal(r4.orientationFlipped, true)

    // Stable frame: no unnecessary canvas buffer reset or transform calls
    const countBeforeStable = transformCalls.length
    const r5 = syncCanvasToViewport(canvas, ctx, r4.metrics, null)
    assert.equal(r5.resized, false)
    assert.equal(r5.orientationFlipped, false)
    assert.equal(transformCalls.length, countBeforeStable)
  } finally {
    globalThis.window = originalWindow
  }
})

test('SnakeArenaClient uses viewport sync without locking inline canvas pixel dimensions', () => {
  const src = fs.readFileSync(
    path.join(process.cwd(), 'components/impacto-play/snake/SnakeArenaClient.tsx'),
    'utf8'
  )

  assert.doesNotMatch(src, /canvas\.style\.width\s*=/)
  assert.doesNotMatch(src, /canvas\.style\.height\s*=/)
  assert.match(src, /syncCanvasToViewport/)
  assert.match(src, /orientationchange/)
  assert.match(src, /ResizeObserver/)
  assert.match(src, /visualViewport/)
  assert.match(src, /safe-area-inset-left/)
  assert.match(src, /safe-area-inset-right/)
})

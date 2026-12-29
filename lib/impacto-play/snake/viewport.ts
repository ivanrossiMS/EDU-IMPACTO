/**
 * Viewport & DPR synchronization helpers for the Snake Arena canvas.
 *
 * Mobile WebViews (especially iOS Safari and Capacitor WKWebView) frequently
 * emit `resize` or `orientationchange` events before `window.innerWidth`,
 * `window.innerHeight`, or `100dvh` finish reflowing across rotation frames.
 * Measuring the laid-out canvas box (never locking inline CSS pixel sizes)
 * and re-verifying every animation frame prevents partial-canvas clipping.
 */

export interface SnakeViewportMetrics {
  width: number
  height: number
  offsetLeft: number
  offsetTop: number
  dpr: number
  bufferWidth: number
  bufferHeight: number
  scaleX: number
  scaleY: number
}

export interface ViewportMeasurementInput {
  rectWidth?: number
  rectHeight?: number
  rectLeft?: number
  rectTop?: number
  canvasClientWidth?: number
  canvasClientHeight?: number
  containerClientWidth?: number
  containerClientHeight?: number
  visualViewportWidth?: number
  visualViewportHeight?: number
  visualViewportOffsetLeft?: number
  visualViewportOffsetTop?: number
  windowInnerWidth?: number
  windowInnerHeight?: number
  devicePixelRatio?: number
}

function firstPositive(...values: Array<number | undefined>): number {
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      return v
    }
  }
  return 1
}

/**
 * Resolves the authoritative CSS viewport dimensions, backing buffer size,
 * and canvas 2D transform scale factors without relying on stale window globals.
 */
export function resolveCanvasViewportMetrics(
  input: ViewportMeasurementInput
): SnakeViewportMetrics {
  const width = firstPositive(
    input.rectWidth,
    input.canvasClientWidth,
    input.containerClientWidth,
    input.visualViewportWidth,
    input.windowInnerWidth
  )
  const height = firstPositive(
    input.rectHeight,
    input.canvasClientHeight,
    input.containerClientHeight,
    input.visualViewportHeight,
    input.windowInnerHeight
  )

  const hasRect =
    typeof input.rectWidth === 'number' &&
    input.rectWidth > 0 &&
    typeof input.rectHeight === 'number' &&
    input.rectHeight > 0

  const offsetLeft = hasRect
    ? Number.isFinite(input.rectLeft)
      ? (input.rectLeft as number)
      : 0
    : Number.isFinite(input.visualViewportOffsetLeft)
      ? (input.visualViewportOffsetLeft as number)
      : 0
  const offsetTop = hasRect
    ? Number.isFinite(input.rectTop)
      ? (input.rectTop as number)
      : 0
    : Number.isFinite(input.visualViewportOffsetTop)
      ? (input.visualViewportOffsetTop as number)
      : 0

  const rawDpr =
    typeof input.devicePixelRatio === 'number' &&
    Number.isFinite(input.devicePixelRatio) &&
    input.devicePixelRatio > 0
      ? input.devicePixelRatio
      : 1
  const dpr = Math.min(2, Math.max(1, rawDpr))

  const bufferWidth = Math.max(1, Math.round(width * dpr))
  const bufferHeight = Math.max(1, Math.round(height * dpr))
  const scaleX = bufferWidth / width
  const scaleY = bufferHeight / height

  return {
    width,
    height,
    offsetLeft,
    offsetTop,
    dpr,
    bufferWidth,
    bufferHeight,
    scaleX,
    scaleY,
  }
}

export interface CanvasSyncResult {
  metrics: SnakeViewportMetrics
  resized: boolean
  orientationFlipped: boolean
}

/**
 * Reads the live layout box of `canvas` / `container` and synchronizes the
 * canvas backing buffer and 2D context transform if anything changed.
 * Deliberately leaves `canvas.style.width` and `canvas.style.height` unset
 * so CSS (`w-full h-full`) always owns layout sizing across rotations.
 */
export function syncCanvasToViewport(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  prev: SnakeViewportMetrics | null,
  container?: HTMLElement | null,
  forceTransform = false
): CanvasSyncResult {
  const rect = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null
  const vv = typeof window !== 'undefined' ? window.visualViewport : null

  const metrics = resolveCanvasViewportMetrics({
    rectWidth: rect?.width,
    rectHeight: rect?.height,
    rectLeft: rect?.left,
    rectTop: rect?.top,
    canvasClientWidth: canvas.clientWidth,
    canvasClientHeight: canvas.clientHeight,
    containerClientWidth: container?.clientWidth,
    containerClientHeight: container?.clientHeight,
    visualViewportWidth: vv?.width,
    visualViewportHeight: vv?.height,
    visualViewportOffsetLeft: vv?.offsetLeft,
    visualViewportOffsetTop: vv?.offsetTop,
    windowInnerWidth: typeof window !== 'undefined' ? window.innerWidth : undefined,
    windowInnerHeight: typeof window !== 'undefined' ? window.innerHeight : undefined,
    devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : 1,
  })

  // Clear any legacy inline pixel dimensions so CSS layout rules remain authoritative
  if (canvas.style.width) canvas.style.width = ''
  if (canvas.style.height) canvas.style.height = ''

  const bufferChanged =
    canvas.width !== metrics.bufferWidth || canvas.height !== metrics.bufferHeight
  if (bufferChanged) {
    canvas.width = metrics.bufferWidth
    canvas.height = metrics.bufferHeight
  }

  const transformChanged =
    forceTransform ||
    bufferChanged ||
    !prev ||
    prev.scaleX !== metrics.scaleX ||
    prev.scaleY !== metrics.scaleY

  if (transformChanged) {
    ctx.setTransform(metrics.scaleX, 0, 0, metrics.scaleY, 0, 0)
  }

  const layoutChanged =
    bufferChanged ||
    !prev ||
    prev.width !== metrics.width ||
    prev.height !== metrics.height ||
    prev.offsetLeft !== metrics.offsetLeft ||
    prev.offsetTop !== metrics.offsetTop ||
    prev.dpr !== metrics.dpr

  const orientationFlipped = Boolean(
    prev &&
      prev.width !== prev.height &&
      metrics.width !== metrics.height &&
      (prev.width > prev.height) !== (metrics.width > metrics.height)
  )

  return {
    metrics,
    resized: layoutChanged,
    orientationFlipped,
  }
}

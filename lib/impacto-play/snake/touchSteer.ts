/**
 * Direct screen-position touch steering for Impacto Snake.
 *
 * Touching or sliding anywhere on the screen steers the snake smoothly toward
 * the finger's position relative to the snake's head on screen — matching the
 * natural 1:1 desktop mouse mental model with zero invisible joystick anchors,
 * zero sudden turn-snaps, and zero dropped quick taps/flicks.
 */

export const TOUCH_STEER_HEAD_DEADZONE_PX = 10

export interface TouchSteerState {
  active: boolean
  pointerId: number | null
  knobX: number
  knobY: number
  pendingX: number | null
  pendingY: number | null
  alpha: number
}

export function createTouchSteerState(): TouchSteerState {
  return {
    active: false,
    pointerId: null,
    knobX: 0,
    knobY: 0,
    pendingX: null,
    pendingY: null,
    alpha: 0,
  }
}

export function beginTouchSteer(
  state: TouchSteerState,
  pointerId: number,
  clientX: number,
  clientY: number
): void {
  state.active = true
  state.pointerId = pointerId
  state.knobX = clientX
  state.knobY = clientY
  state.pendingX = clientX
  state.pendingY = clientY
  state.alpha = Math.max(state.alpha, 0.3)
}

export function updateTouchSteer(
  state: TouchSteerState,
  clientX: number,
  clientY: number
): void {
  if (!state.active) return
  state.knobX = clientX
  state.knobY = clientY
  state.pendingX = clientX
  state.pendingY = clientY
}

export function computeDirectSteerAngle(
  targetX: number,
  targetY: number,
  originX: number,
  originY: number,
  deadzonePx = TOUCH_STEER_HEAD_DEADZONE_PX
): number | null {
  const dx = targetX - originX
  const dy = targetY - originY
  if (Math.hypot(dx, dy) <= deadzonePx) return null
  return Math.atan2(dy, dx)
}

export function endTouchSteer(state: TouchSteerState): void {
  state.active = false
  state.pointerId = null
}

export function stepTouchSteerVisual(state: TouchSteerState, dtScale = 1): void {
  const step = Math.max(0.25, Math.min(2.5, dtScale))
  if (state.active) {
    state.alpha = Math.min(1, state.alpha + 0.25 * step)
  } else if (state.alpha > 0) {
    state.alpha = Math.max(0, state.alpha - 0.22 * step)
  }
}

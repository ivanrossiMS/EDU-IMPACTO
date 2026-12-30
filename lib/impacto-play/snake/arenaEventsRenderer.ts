import {
  evalQuadraticBezier,
  getSnakeCarriedKeyCount,
  type SnakeArenaEventsState,
  type SnakeCosmicKey,
} from './arenaEvents'
import { getSnakeWidthRadius, type SnakeEntity } from './physics'

export interface ArenaEventsRenderContext {
  ctx: CanvasRenderingContext2D
  camX: number
  camY: number
  camZoom: number
  viewWidth: number
  viewHeight: number
  frame: number
  worldRadius: number
  events: SnakeArenaEventsState
  localSnake: SnakeEntity
}

function inBounds(
  x: number,
  y: number,
  pad: number,
  camX: number,
  camY: number,
  halfW: number,
  halfH: number
): boolean {
  return Math.abs(x - camX) <= halfW + pad && Math.abs(y - camY) <= halfH + pad
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  sides: number,
  radius: number,
  rot = 0
): void {
  ctx.beginPath()
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2
    const px = cx + Math.cos(a) * radius
    const py = cy + Math.sin(a) * radius
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
}

function drawCosmicKeyGlyph(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  color: string,
  secondaryColor: string,
  rot: number
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.scale(scale, scale)

  // Soft outer halo
  ctx.beginPath()
  ctx.arc(0, 0, 20, 0, Math.PI * 2)
  ctx.fillStyle = `${color}2b`
  ctx.fill()

  // Key bow (diamond ring)
  ctx.beginPath()
  ctx.arc(-6, 0, 7, 0, Math.PI * 2)
  ctx.lineWidth = 3
  ctx.strokeStyle = color
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(-6, 0, 3, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()

  // Shaft & teeth
  ctx.beginPath()
  ctx.moveTo(1, 0)
  ctx.lineTo(14, 0)
  ctx.moveTo(9, 0)
  ctx.lineTo(9, 5.5)
  ctx.moveTo(13, 0)
  ctx.lineTo(13, 4.5)
  ctx.lineCap = 'round'
  ctx.lineWidth = 3
  ctx.strokeStyle = secondaryColor
  ctx.stroke()

  ctx.restore()
}

/**
 * Floor-level visuals (tracks, craters, meteor reticles, volcanoes, cosmic chamber, UFO ground beams).
 * Drawn inside world camera transform BEFORE snakes and orbs.
 */
export function drawArenaEventsFloorLayer(rc: ArenaEventsRenderContext): void {
  const { ctx, camX, camY, camZoom, viewWidth, viewHeight, frame, events } = rc
  const halfW = (viewWidth * 0.5) / camZoom + 220
  const halfH = (viewHeight * 0.5) / camZoom + 220

  // 1. Gem Train Holographic Track
  for (const tr of events.gemTrains) {
    const isTelegraph = tr.phase === 'telegraph'
    const pulse = 0.55 + Math.sin(frame * 0.18) * 0.35
    ctx.save()
    // Outer glow rail
    ctx.beginPath()
    ctx.moveTo(tr.p0.x, tr.p0.y)
    ctx.quadraticCurveTo(tr.p1.x, tr.p1.y, tr.p2.x, tr.p2.y)
    ctx.lineWidth = isTelegraph ? 44 : 36
    ctx.strokeStyle = isTelegraph
      ? `rgba(56, 189, 248, ${0.12 + pulse * 0.12})`
      : 'rgba(56, 189, 248, 0.14)'
    ctx.stroke()

    // Inner twin neon rails
    ctx.beginPath()
    ctx.moveTo(tr.p0.x, tr.p0.y)
    ctx.quadraticCurveTo(tr.p1.x, tr.p1.y, tr.p2.x, tr.p2.y)
    ctx.setLineDash([28, 18])
    ctx.lineDashOffset = -frame * 5.2
    ctx.lineWidth = isTelegraph ? 5 : 4
    ctx.strokeStyle = isTelegraph ? `rgba(250, 204, 21, ${0.55 + pulse * 0.35})` : 'rgba(56, 189, 248, 0.65)'
    ctx.stroke()

    // Animated directional chevrons along the bezier track during telegraph
    if (isTelegraph) {
      const steps = 14
      ctx.font = 'bold 22px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = `rgba(253, 224, 71, ${0.6 + pulse * 0.35})`
      for (let i = 1; i < steps; i++) {
        const t = ((i / steps) + (frame * 0.008)) % 1
        const pt = evalQuadraticBezier(tr.p0, tr.p1, tr.p2, t)
        if (!inBounds(pt.x, pt.y, 60, camX, camY, halfW, halfH)) continue
        ctx.save()
        ctx.translate(pt.x, pt.y)
        ctx.rotate(pt.angle)
        ctx.fillText('»', 0, 0)
        ctx.restore()
      }
    }
    ctx.restore()
  }

  // 2. Meteor Craters
  for (const cr of events.meteorCraters) {
    if (!inBounds(cr.x, cr.y, cr.r + 40, camX, camY, halfW, halfH)) continue
    const alpha = Math.min(1, cr.ttlTicks / 120)
    ctx.save()
    ctx.globalAlpha = alpha
    const grad = ctx.createRadialGradient(cr.x, cr.y, 4, cr.x, cr.y, cr.r)
    grad.addColorStop(0, 'rgba(251, 146, 60, 0.42)')
    grad.addColorStop(0.55, 'rgba(124, 45, 18, 0.36)')
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)')
    ctx.beginPath()
    ctx.arc(cr.x, cr.y, cr.r, 0, Math.PI * 2)
    ctx.fillStyle = grad
    ctx.fill()

    // Glowing fracture ring
    ctx.beginPath()
    ctx.arc(cr.x, cr.y, cr.r * 0.72, 0, Math.PI * 2)
    ctx.setLineDash([12, 9])
    ctx.lineWidth = 2.4
    ctx.strokeStyle = 'rgba(253, 186, 116, 0.55)'
    ctx.stroke()
    ctx.restore()
  }

  // 3. Meteor Strike Telegraphs (Ground Warning Reticles)
  for (const ms of events.meteorStrikes) {
    if (!inBounds(ms.x, ms.y, ms.r + 80, camX, camY, halfW, halfH)) continue
    const progress =
      ms.phase === 'telegraph'
        ? 1 - ms.ticks / Math.max(1, ms.maxTicks)
        : 1
    ctx.save()
    // Outer danger zone
    ctx.beginPath()
    ctx.arc(ms.x, ms.y, ms.r, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(244, 63, 94, ${0.1 + progress * 0.18})`
    ctx.fill()
    ctx.lineWidth = 3
    ctx.setLineDash([14, 10])
    ctx.lineDashOffset = -frame * 2.2
    ctx.strokeStyle = ms.phase === 'falling' ? '#fde047' : '#fb7185'
    ctx.stroke()

    // Expanding inner impact timer circle
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.arc(ms.x, ms.y, Math.max(8, ms.r * progress), 0, Math.PI * 2)
    ctx.fillStyle = `rgba(251, 146, 60, ${0.14 + progress * 0.24})`
    ctx.fill()
    ctx.lineWidth = 2.2
    ctx.strokeStyle = '#fdba74'
    ctx.stroke()

    // Center crosshair
    ctx.beginPath()
    ctx.moveTo(ms.x - 16, ms.y)
    ctx.lineTo(ms.x + 16, ms.y)
    ctx.moveTo(ms.x, ms.y - 16)
    ctx.lineTo(ms.x, ms.y + 16)
    ctx.lineWidth = 2
    ctx.strokeStyle = '#ffffff'
    ctx.stroke()
    ctx.restore()
  }

  // 4. Energy Volcanoes
  for (const v of events.volcanoes) {
    if (!inBounds(v.x, v.y, v.r + 90, camX, camY, halfW, halfH)) continue
    const isWarn = v.state === 'warning'
    const isErupt = v.state === 'erupting'
    const chargeRatio =
      v.state === 'charging'
        ? 1 - v.stateTicks / Math.max(1, v.maxStateTicks)
        : 1
    const shakeX = isWarn || isErupt ? Math.sin(frame * 0.9 + v.phase) * (isErupt ? 4 : 2.5) : 0
    const shakeY = isWarn || isErupt ? Math.cos(frame * 1.1 + v.phase) * (isErupt ? 4 : 2.5) : 0
    const vx = v.x + shakeX
    const vy = v.y + shakeY

    ctx.save()
    // Outer thermal aura
    const auraR = v.r + (isErupt ? 46 : isWarn ? 34 : 22)
    const auraGrad = ctx.createRadialGradient(vx, vy, v.r * 0.3, vx, vy, auraR)
    auraGrad.addColorStop(0, isErupt ? 'rgba(251, 146, 60, 0.55)' : 'rgba(249, 115, 22, 0.28)')
    auraGrad.addColorStop(1, 'rgba(249, 115, 22, 0)')
    ctx.beginPath()
    ctx.arc(vx, vy, auraR, 0, Math.PI * 2)
    ctx.fillStyle = auraGrad
    ctx.fill()

    // Obsidian base octagon
    drawPolygon(ctx, vx, vy, 8, v.r, frame * 0.004 + v.phase)
    ctx.fillStyle = '#1c1917'
    ctx.fill()
    ctx.lineWidth = 3.5
    ctx.strokeStyle = isErupt ? '#fde047' : isWarn ? '#f43f5e' : '#fb923c'
    ctx.stroke()

    // Charge ring
    ctx.beginPath()
    ctx.arc(vx, vy, v.r + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * chargeRatio)
    ctx.lineWidth = 4.5
    ctx.lineCap = 'round'
    ctx.strokeStyle = isErupt ? '#fde047' : isWarn ? '#fb7185' : '#fb923c'
    ctx.stroke()

    // Glowing magma crater core
    const coreR = v.r * (0.28 + chargeRatio * 0.26 + (isErupt ? Math.sin(frame * 0.4) * 0.08 : 0))
    const magmaGrad = ctx.createRadialGradient(vx, vy, 2, vx, vy, coreR)
    magmaGrad.addColorStop(0, '#fef08a')
    magmaGrad.addColorStop(0.55, '#f97316')
    magmaGrad.addColorStop(1, '#9a3412')
    ctx.beginPath()
    ctx.arc(vx, vy, coreR, 0, Math.PI * 2)
    ctx.fillStyle = magmaGrad
    ctx.fill()

    ctx.font = 'bold 12px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillStyle = isErupt ? '#fde047' : isWarn ? '#fda4af' : '#fed7aa'
    ctx.fillText(
      isErupt ? '🌋 ERUPÇÃO!' : isWarn ? '⚠️ PRESSÃO MÁXIMA!' : `🌋 VULCÃO ${Math.round(chargeRatio * 100)}%`,
      vx,
      vy + v.r + 24
    )
    ctx.restore()
  }

  // 5. Cosmic Chamber (3-Key Special Treasure Vault)
  const ch = events.cosmicChamber
  if (!ch.disabled && inBounds(ch.x, ch.y, ch.r + 100, camX, camY, halfW, halfH)) {
    const isOpen = ch.state === 'open'
    const isCooldown = ch.state === 'cooldown'
    const pulseScale = ch.pulseTicks > 0 ? 1 + (ch.pulseTicks / 18) * 0.14 : 1
    const cr = ch.r * pulseScale

    ctx.save()
    // Radiant floor halo
    const haloGrad = ctx.createRadialGradient(ch.x, ch.y, cr * 0.2, ch.x, ch.y, cr + 55)
    haloGrad.addColorStop(0, isOpen ? 'rgba(250, 204, 21, 0.38)' : 'rgba(168, 85, 247, 0.26)')
    haloGrad.addColorStop(1, 'rgba(168, 85, 247, 0)')
    ctx.beginPath()
    ctx.arc(ch.x, ch.y, cr + 55, 0, Math.PI * 2)
    ctx.fillStyle = haloGrad
    ctx.fill()

    // Outer runic ring
    drawPolygon(ctx, ch.x, ch.y, 8, cr, frame * 0.006)
    ctx.fillStyle = isOpen ? 'rgba(250, 204, 21, 0.16)' : 'rgba(15, 23, 42, 0.85)'
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = isOpen ? '#facc15' : isCooldown ? '#64748b' : '#e879f9'
    ctx.stroke()

    // Iris barrier petals when locked (open outward as openProgress -> 1)
    if (!isCooldown) {
      const petalSpread = ch.openProgress * 46
      for (let p = 0; p < 6; p++) {
        const ang = (p / 6) * Math.PI * 2 + frame * 0.012
        const px = ch.x + Math.cos(ang) * (20 + petalSpread)
        const py = ch.y + Math.sin(ang) * (20 + petalSpread)
        ctx.beginPath()
        ctx.arc(px, py, 16 * (1 - ch.openProgress * 0.5), 0, Math.PI * 2)
        ctx.fillStyle = isOpen ? 'rgba(250, 204, 21, 0.38)' : 'rgba(192, 132, 252, 0.24)'
        ctx.fill()
      }
    }

    // 3 Key Socket Pedestals around the rim
    const keyColors: Record<string, string> = {
      solar: '#facc15',
      lunar: '#22d3ee',
      stellar: '#e879f9',
    }
    const order = ['solar', 'lunar', 'stellar'] as const
    for (let i = 0; i < 3; i++) {
      const variant = order[i]
      const filled = ch.socketedVariants.includes(variant) || isOpen
      const ang = -Math.PI / 2 + (i / 3) * Math.PI * 2
      const sx = ch.x + Math.cos(ang) * (cr - 14)
      const sy = ch.y + Math.sin(ang) * (cr - 14)
      ctx.beginPath()
      ctx.arc(sx, sy, 13, 0, Math.PI * 2)
      ctx.fillStyle = filled ? keyColors[variant] : 'rgba(15, 23, 42, 0.92)'
      ctx.fill()
      ctx.lineWidth = 2.5
      ctx.strokeStyle = keyColors[variant]
      ctx.stroke()
    }

    ctx.font = '32px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(isOpen ? '👑' : isCooldown ? '⏳' : '🗝️', ch.x, ch.y)

    ctx.font = 'bold 13px sans-serif'
    ctx.fillStyle = isOpen ? '#fef08a' : isCooldown ? '#94a3b8' : '#f5d0fe'
    const label = isOpen
      ? `✨ CÂMARA ABERTA (${Math.ceil(ch.openTicks / 60)}s)`
      : isCooldown
        ? `RECARREGANDO (${Math.ceil(ch.cooldownTicks / 60)}s)`
        : `CÂMARA CÓSMICA (${ch.socketedVariants.length}/3)`
    ctx.fillText(label, ch.x, ch.y + cr + 24)
    ctx.restore()
  }

  // 6. UFO Ground Tractor Beam Rings (intercept zone!)
  for (const ufo of events.ufoShips) {
    if (!inBounds(ufo.x, ufo.y, ufo.beamRadius + 40, camX, camY, halfW, halfH)) continue
    ctx.save()
    ctx.beginPath()
    ctx.arc(ufo.x, ufo.y, ufo.beamRadius, 0, Math.PI * 2)
    ctx.fillStyle = `${ufo.color}1e`
    ctx.fill()
    ctx.setLineDash([12, 8])
    ctx.lineDashOffset = frame * 2
    ctx.lineWidth = 2.5
    ctx.strokeStyle = `${ufo.color}aa`
    ctx.stroke()
    ctx.restore()
  }

  // 7. Mystery Shells Floor Reef Halo & Precision Timer Ring (🐚 Conchas Misteriosas)
  for (const sh of events.mysteryShells || []) {
    if (!inBounds(sh.x, sh.y, sh.r + 75, camX, camY, halfW, halfH)) continue
    const isClosing = sh.state === 'closing'
    const isOpen = sh.state === 'open' || sh.state === 'opening'
    const ringRatio =
      sh.maxStateTicks > 0 ? Math.max(0, Math.min(1, sh.stateTicks / sh.maxStateTicks)) : 0
    ctx.save()
    // Bioluminescent coral/pearl floor aura
    const floorGrad = ctx.createRadialGradient(sh.x, sh.y, sh.r * 0.2, sh.x, sh.y, sh.r + 42)
    floorGrad.addColorStop(
      0,
      isClosing
        ? 'rgba(244, 63, 94, 0.34)'
        : isOpen
          ? `${sh.color}42`
          : 'rgba(15, 23, 42, 0.3)'
    )
    floorGrad.addColorStop(1, 'rgba(15, 23, 42, 0)')
    ctx.beginPath()
    ctx.arc(sh.x, sh.y, sh.r + 42, 0, Math.PI * 2)
    ctx.fillStyle = floorGrad
    ctx.fill()

    // Precision window countdown ring
    ctx.beginPath()
    ctx.arc(sh.x, sh.y, sh.r + 14, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'
    ctx.lineWidth = 4
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(sh.x, sh.y, sh.r + 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ringRatio)
    ctx.lineWidth = isClosing ? 5.5 : 4
    ctx.lineCap = 'round'
    ctx.strokeStyle = isClosing ? '#fb7185' : isOpen ? '#5eead4' : '#64748b'
    ctx.stroke()

    if (isClosing) {
      ctx.beginPath()
      ctx.arc(sh.x, sh.y, sh.r * 0.92 + Math.sin(frame * 0.5) * 4, 0, Math.PI * 2)
      ctx.setLineDash([10, 7])
      ctx.strokeStyle = '#fb7185'
      ctx.lineWidth = 2.6
      ctx.stroke()
    }
    ctx.restore()
  }

  // 8. Abductor UFOs Ground Tractor Ring & Drop-Zone Holographic Beacon (🛸 Nave Abdutora)
  for (const ab of events.abductorUfos || []) {
    if (ab.state === 'abducting' && inBounds(ab.x, ab.y, ab.beamRadius + 40, camX, camY, halfW, halfH)) {
      ctx.save()
      ctx.beginPath()
      ctx.arc(ab.x, ab.y, ab.beamRadius, 0, Math.PI * 2)
      ctx.fillStyle = `${ab.color}18`
      ctx.fill()
      ctx.setLineDash([14, 9])
      ctx.lineDashOffset = -frame * 2.4
      ctx.lineWidth = 2.6
      ctx.strokeStyle = `${ab.color}aa`
      ctx.stroke()
      ctx.restore()
    }
    if (
      (ab.state === 'relocating' || ab.state === 'depositing') &&
      inBounds(ab.targetX, ab.targetY, 150, camX, camY, halfW, halfH)
    ) {
      const pulse = 58 + Math.sin(frame * 0.16 + ab.phase) * 9
      ctx.save()
      ctx.beginPath()
      ctx.arc(ab.targetX, ab.targetY, pulse, 0, Math.PI * 2)
      ctx.fillStyle = `${ab.color}1f`
      ctx.fill()
      ctx.setLineDash([12, 8])
      ctx.lineDashOffset = frame * 2
      ctx.lineWidth = 2.8
      ctx.strokeStyle = '#facc15'
      ctx.stroke()
      ctx.setLineDash([])
      ctx.font = 'bold 11px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillStyle = '#fef08a'
      ctx.fillText('🛸 DEPÓSITO DE RECURSOS', ab.targetX, ab.targetY + pulse + 16)
      ctx.restore()
    }
  }
}

/**
 * Top-layer visuals (airborne 2.5D crystals, keys, articulated train, butterflies, UFOs, falling meteors).
 * Drawn inside world camera transform AFTER snakes so aerial entities feel 2.5D!
 */
export function drawArenaEventsTopLayer(rc: ArenaEventsRenderContext): void {
  const { ctx, camX, camY, camZoom, viewWidth, viewHeight, frame, events } = rc
  const halfW = (viewWidth * 0.5) / camZoom + 220
  const halfH = (viewHeight * 0.5) / camZoom + 220

  // 1. 2.5D Airborne Crystals (ground shadow + elevated glowing gem)
  for (const ac of events.airborneCrystals) {
    if (!inBounds(ac.x, ac.y, 120, camX, camY, halfW, halfH)) continue
    const shadowScale = Math.max(0.35, 1 - ac.z / 260)
    ctx.save()
    // Ground shadow
    ctx.beginPath()
    ctx.ellipse(ac.x, ac.y, ac.r * 0.65 * shadowScale, ac.r * 0.35 * shadowScale, 0, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(2, 6, 23, 0.48)'
    ctx.fill()

    // Elevated crystal
    const drawY = ac.y - ac.z
    ctx.beginPath()
    ctx.arc(ac.x, drawY, ac.r * 0.72, 0, Math.PI * 2)
    ctx.fillStyle = `${ac.color}44`
    ctx.fill()
    drawPolygon(ctx, ac.x, drawY, 6, ac.r * 0.56, frame * 0.12)
    ctx.fillStyle = ac.color
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = '#ffffff'
    ctx.stroke()
    ctx.restore()
  }

  // 2. Cosmic Keys (ground beacons + orbiting keys on carriers)
  const drawKey = (key: SnakeCosmicKey) => {
    if (key.state === 'socketed') return
    if (!inBounds(key.x, key.y, 80, camX, camY, halfW, halfH)) return
    const hover = key.state === 'on_ground' ? Math.sin(frame * 0.08 + key.orbitPhase) * 6 : 0
    ctx.save()
    if (key.state === 'on_ground') {
      // Beacon ring
      ctx.beginPath()
      ctx.arc(key.x, key.y, 32 + Math.sin(frame * 0.1) * 4, 0, Math.PI * 2)
      ctx.strokeStyle = `${key.color}77`
      ctx.lineWidth = 2.2
      ctx.stroke()
    }
    drawCosmicKeyGlyph(
      ctx,
      key.x,
      key.y + hover,
      key.state === 'carried' ? 0.92 : 1.25,
      key.color,
      key.secondaryColor,
      key.state === 'carried' ? frame * 0.06 : Math.sin(frame * 0.05) * 0.25
    )
    if (key.state === 'on_ground') {
      ctx.font = 'bold 11px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillStyle = key.color
      ctx.fillText(key.label.toUpperCase(), key.x, key.y + 38)
    }
    ctx.restore()
  }
  for (const key of events.cosmicKeys) drawKey(key)

  // 3. Articulated Gem Train (Cars -> Headlight -> Futuristic Locomotive)
  for (const tr of events.gemTrains) {
    if (tr.phase === 'telegraph') continue
    // Energy tether along cars
    if (tr.cars.length > 0) {
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(tr.headX, tr.headY)
      for (const car of tr.cars) ctx.lineTo(car.x, car.y)
      ctx.lineWidth = 6
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)'
      ctx.stroke()
      ctx.restore()
    }

    // Draw Cars back-to-front
    for (let ci = tr.cars.length - 1; ci >= 0; ci--) {
      const car = tr.cars[ci]
      if (!inBounds(car.x, car.y, 70, camX, camY, halfW, halfH)) continue
      ctx.save()
      ctx.translate(car.x, car.y)
      ctx.rotate(car.angle)

      // Cargo glow
      ctx.beginPath()
      ctx.roundRect(-24, -17, 48, 34, 10)
      ctx.fillStyle = '#0f172a'
      ctx.fill()
      ctx.lineWidth = 3
      ctx.strokeStyle = car.color
      ctx.stroke()

      // Gem payload crystal inside car
      drawPolygon(ctx, 0, 0, 6, 10, frame * 0.08 + ci)
      ctx.fillStyle = car.color
      ctx.fill()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.restore()
    }

    // Futuristic Locomotive
    if (inBounds(tr.headX, tr.headY, 160, camX, camY, halfW, halfH)) {
      ctx.save()
      ctx.translate(tr.headX, tr.headY)
      ctx.rotate(tr.headAngle)

      // Volumetric headlight cone
      const beamGrad = ctx.createLinearGradient(18, 0, 190, 0)
      beamGrad.addColorStop(0, 'rgba(250, 204, 21, 0.36)')
      beamGrad.addColorStop(1, 'rgba(56, 189, 248, 0)')
      ctx.beginPath()
      ctx.moveTo(18, -10)
      ctx.lineTo(190, -56)
      ctx.lineTo(190, 56)
      ctx.lineTo(18, 10)
      ctx.closePath()
      ctx.fillStyle = beamGrad
      ctx.fill()

      // Shield bumper arc
      ctx.beginPath()
      ctx.arc(10, 0, 28, -Math.PI * 0.45, Math.PI * 0.45)
      ctx.lineWidth = 4
      ctx.strokeStyle = '#38bdf8'
      ctx.stroke()

      // Sleek chassis
      ctx.beginPath()
      ctx.moveTo(30, 0)
      ctx.lineTo(10, -21)
      ctx.lineTo(-28, -19)
      ctx.lineTo(-28, 19)
      ctx.lineTo(10, 21)
      ctx.closePath()
      ctx.fillStyle = '#0f172a'
      ctx.fill()
      ctx.lineWidth = 3.2
      ctx.strokeStyle = '#facc15'
      ctx.stroke()

      // Cockpit visor
      ctx.beginPath()
      ctx.ellipse(8, 0, 9, 10, 0, 0, Math.PI * 2)
      ctx.fillStyle = '#38bdf8'
      ctx.fill()
      ctx.restore()
    }
  }

  // 4. Quantum Butterflies (3D Flapping Neon Wings)
  for (const bf of events.butterflies) {
    if (!inBounds(bf.x, bf.y, 70, camX, camY, halfW, halfH)) continue
    const flap = Math.max(0.24, Math.abs(Math.cos(bf.wingPhase)))
    ctx.save()
    ctx.translate(bf.x, bf.y)
    ctx.rotate(bf.angle + Math.PI / 2)

    // Soft glow disc
    ctx.beginPath()
    ctx.arc(0, 0, 26, 0, Math.PI * 2)
    ctx.fillStyle = `${bf.color}26`
    ctx.fill()

    // Upper & lower wings (mirrored left & right, scaled horizontally by flap)
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.scale(side * flap, 1)
      // Upper wing
      ctx.beginPath()
      ctx.moveTo(0, -2)
      ctx.bezierCurveTo(18, -22, 28, -4, 10, 4)
      ctx.closePath()
      ctx.fillStyle = `${bf.color}cc`
      ctx.fill()
      ctx.lineWidth = 1.6
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()
      // Lower wing
      ctx.beginPath()
      ctx.moveTo(0, 2)
      ctx.bezierCurveTo(18, 8, 14, 22, 2, 12)
      ctx.closePath()
      ctx.fillStyle = `${bf.secondaryColor}bb`
      ctx.fill()
      ctx.restore()
    }

    // Luminous body core
    ctx.beginPath()
    ctx.ellipse(0, 0, 3.2, 10, 0, 0, Math.PI * 2)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.restore()
  }

  // 5. Falling Meteors (Diagonal Plasma Comet Streak)
  for (const ms of events.meteorStrikes) {
    if (ms.phase !== 'falling') continue
    const t = 1 - ms.ticks / Math.max(1, ms.maxTicks)
    const mx = ms.startX + (ms.x - ms.startX) * t
    const my = ms.startY + (ms.y - ms.startY) * t
    if (!inBounds(mx, my, 240, camX, camY, halfW, halfH)) continue
    ctx.save()
    const tailX = mx - (ms.x - ms.startX) * 0.25
    const tailY = my - (ms.y - ms.startY) * 0.25
    const trailGrad = ctx.createLinearGradient(tailX, tailY, mx, my)
    trailGrad.addColorStop(0, 'rgba(251, 146, 60, 0)')
    trailGrad.addColorStop(1, 'rgba(253, 224, 71, 0.92)')
    ctx.beginPath()
    ctx.moveTo(tailX, tailY)
    ctx.lineTo(mx, my)
    ctx.lineWidth = 22
    ctx.lineCap = 'round'
    ctx.strokeStyle = trailGrad
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(mx, my, 20, 0, Math.PI * 2)
    ctx.fillStyle = '#fde047'
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#fb7185'
    ctx.stroke()
    ctx.restore()
  }

  // 6. UFO Ships (Conical Tractor Beam + Hovering Saucer + HP Bar)
  for (const ufo of events.ufoShips) {
    if (!inBounds(ufo.x, ufo.y, 140, camX, camY, halfW, halfH)) continue
    const bob = Math.sin(frame * 0.14 + ufo.id) * 5
    const uy = ufo.y - ufo.z + bob

    ctx.save()
    // Conical tractor beam down to the floor ring
    const beamGrad = ctx.createLinearGradient(ufo.x, uy, ufo.x, ufo.y)
    beamGrad.addColorStop(0, `${ufo.color}55`)
    beamGrad.addColorStop(1, `${ufo.color}12`)
    ctx.beginPath()
    ctx.moveTo(ufo.x - 16, uy + 8)
    ctx.lineTo(ufo.x + 16, uy + 8)
    ctx.lineTo(ufo.x + ufo.beamRadius, ufo.y)
    ctx.lineTo(ufo.x - ufo.beamRadius, ufo.y)
    ctx.closePath()
    ctx.fillStyle = beamGrad
    ctx.fill()

    // Saucer body
    ctx.beginPath()
    ctx.ellipse(ufo.x, uy, 40, 16, 0, 0, Math.PI * 2)
    ctx.fillStyle = ufo.hitFlashTicks > 0 ? '#ffffff' : '#1e293b'
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = ufo.color
    ctx.stroke()

    // Glass dome
    ctx.beginPath()
    ctx.arc(ufo.x, uy - 6, 17, Math.PI, 0)
    ctx.fillStyle = `${ufo.color}aa`
    ctx.fill()

    // Rotating rim lights
    for (let li = 0; li < 5; li++) {
      const lx = ufo.x + Math.sin(frame * 0.15 + (li / 5) * Math.PI * 2) * 30
      ctx.beginPath()
      ctx.arc(lx, uy + 3, 3.2, 0, Math.PI * 2)
      ctx.fillStyle = li % 2 === 0 ? '#fde047' : '#ffffff'
      ctx.fill()
    }

    // HP Pips above UFO
    for (let h = 0; h < ufo.maxHp; h++) {
      ctx.fillStyle = h < ufo.hp ? '#34d399' : 'rgba(15, 23, 42, 0.8)'
      ctx.fillRect(ufo.x - 18 + h * 13, uy - 34, 10, 4)
    }
    ctx.restore()
  }

  // 7. Mystery Shells (2.5D Articulated Bivalve Shells + Luminous Pearl Core)
  for (const sh of events.mysteryShells || []) {
    if (!inBounds(sh.x, sh.y, sh.r + 75, camX, camY, halfW, halfH)) continue
    const spread = sh.openRatio * 26
    const isClosing = sh.state === 'closing'
    const pearlColor =
      sh.pearlKind === 'golden_pearl'
        ? '#facc15'
        : sh.pearlKind === 'power_pearl'
          ? '#e879f9'
          : '#f8fafc'

    ctx.save()
    ctx.translate(sh.x, sh.y)

    // Inner glowing pearl bed when opening/open
    if (sh.openRatio > 0.1) {
      ctx.beginPath()
      ctx.arc(0, 0, sh.r * 0.56, 0, Math.PI * 2)
      ctx.fillStyle = sh.pearlAvailable ? `${sh.color}44` : 'rgba(15, 23, 42, 0.72)'
      ctx.fill()

      if (sh.pearlAvailable) {
        const pPulse = 15 + Math.sin(frame * 0.16 + sh.phase) * 2.5
        const pGrad = ctx.createRadialGradient(-4, -5, 2, 0, 0, pPulse)
        pGrad.addColorStop(0, '#ffffff')
        pGrad.addColorStop(0.45, pearlColor)
        pGrad.addColorStop(1, sh.color)
        ctx.beginPath()
        ctx.arc(0, 0, pPulse, 0, Math.PI * 2)
        ctx.fillStyle = pGrad
        ctx.fill()
        ctx.lineWidth = 2.2
        ctx.strokeStyle = '#ffffff'
        ctx.stroke()

        if (sh.pearlKind === 'power_pearl') {
          ctx.font = '14px sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText('⚡', 0, 1)
        }
      }
    }

    // Two articulated scalloped shell halves parting left/right (or top/bottom)
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.translate(side * spread, 0)
      ctx.rotate(side * sh.openRatio * 0.22)
      ctx.beginPath()
      ctx.arc(0, 0, sh.r * 0.86, side === -1 ? Math.PI * 0.5 : -Math.PI * 0.5, side === -1 ? Math.PI * 1.5 : Math.PI * 0.5)
      ctx.closePath()
      const shellGrad = ctx.createLinearGradient(-sh.r, -sh.r, sh.r, sh.r)
      shellGrad.addColorStop(0, '#1e293b')
      shellGrad.addColorStop(0.55, isClosing ? '#9f1239' : '#0f766e')
      shellGrad.addColorStop(1, isClosing ? '#fb7185' : sh.color)
      ctx.fillStyle = shellGrad
      ctx.fill()
      ctx.lineWidth = 3.2
      ctx.strokeStyle = isClosing ? '#fda4af' : sh.openRatio > 0.5 ? '#99f6e4' : '#cbd5e1'
      ctx.stroke()

      // Scallop ridges
      ctx.beginPath()
      for (let ri = -2; ri <= 2; ri++) {
        const ra = (side === -1 ? Math.PI : 0) + ri * 0.34
        ctx.moveTo(0, 0)
        ctx.lineTo(Math.cos(ra) * sh.r * 0.8, Math.sin(ra) * sh.r * 0.8)
      }
      ctx.lineWidth = 1.4
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)'
      ctx.stroke()
      ctx.restore()
    }

    // Status label
    ctx.font = 'bold 11px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillStyle = isClosing ? '#fda4af' : sh.openRatio >= 0.55 && sh.pearlAvailable ? '#99f6e4' : '#cbd5e1'
    const shLabel = isClosing
      ? '⚠️ FECHANDO!'
      : sh.openRatio >= 0.55 && sh.pearlAvailable
        ? '🐚 PÉROLA ABERTA!'
        : sh.openRatio >= 0.55
          ? '🐚 COLETADA'
          : '🐚 CONCHA FECHADA'
    ctx.fillText(shLabel, 0, sh.r + 28)
    ctx.restore()
  }

  // 8. Abductor UFOs (2.5D Lifting Food + Translucent Cargo Saucer)
  for (const ab of events.abductorUfos || []) {
    // Lifting items rising into the beam
    for (const item of ab.liftingItems) {
      if (!inBounds(item.x, item.y, 120, camX, camY, halfW, halfH)) continue
      ctx.save()
      ctx.beginPath()
      ctx.arc(item.x, item.y - item.z, item.isGem ? 9 : 6, 0, Math.PI * 2)
      ctx.fillStyle = item.color
      ctx.fill()
      ctx.lineWidth = 1.5
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()
      ctx.restore()
    }

    if (!inBounds(ab.x, ab.y, 160, camX, camY, halfW, halfH)) continue
    const bob = Math.sin(frame * 0.12 + ab.phase) * 4.5
    const uy = ab.y - ab.z + bob

    ctx.save()
    // Tractor beam cone when abducting or depositing
    if (ab.state === 'abducting' || ab.state === 'depositing') {
      const bGrad = ctx.createLinearGradient(ab.x, uy, ab.x, ab.y)
      bGrad.addColorStop(0, `${ab.color}66`)
      bGrad.addColorStop(1, `${ab.color}14`)
      ctx.beginPath()
      ctx.moveTo(ab.x - 16, uy + 8)
      ctx.lineTo(ab.x + 16, uy + 8)
      ctx.lineTo(ab.x + ab.beamRadius * (ab.state === 'depositing' ? 0.72 : 1), ab.y)
      ctx.lineTo(ab.x - ab.beamRadius * (ab.state === 'depositing' ? 0.72 : 1), ab.y)
      ctx.closePath()
      ctx.fillStyle = bGrad
      ctx.fill()
    }

    // Saucer body
    ctx.beginPath()
    ctx.ellipse(ab.x, uy, 38, 15, 0, 0, Math.PI * 2)
    ctx.fillStyle = '#0f172a'
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = ab.color
    ctx.stroke()

    // Glass dome with visible abducted orbs inside!
    ctx.beginPath()
    ctx.arc(ab.x, uy - 5, 17, Math.PI, 0)
    ctx.fillStyle = `${ab.color}44`
    ctx.fill()
    ctx.lineWidth = 1.8
    ctx.strokeStyle = '#e2e8f0'
    ctx.stroke()

    const cargoPreview = Math.min(5, ab.cargoOrbs.length)
    for (let ci = 0; ci < cargoPreview; ci++) {
      const co = ab.cargoOrbs[ci]
      const cx = ab.x - 10 + ci * 5
      const cy = uy - 10 - (ci % 2) * 3
      ctx.beginPath()
      ctx.arc(cx, cy, 3, 0, Math.PI * 2)
      ctx.fillStyle = co.color
      ctx.fill()
    }

    // Cargo indicator label
    ctx.font = 'bold 10px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillStyle = ab.state === 'depositing' ? '#fde047' : '#e9d5ff'
    ctx.fillText(
      ab.state === 'depositing'
        ? '🛸 DEPOSITANDO!'
        : ab.state === 'relocating'
          ? `🛸 TRANSPORTANDO (${ab.cargoOrbs.length})`
          : `🛸 ABDUTORA ${ab.cargoOrbs.length}/${ab.maxCargo}`,
      ab.x,
      uy - 28
    )
    ctx.restore()
  }
}

/**
 * Subtle screen-edge pointers for off-screen high-drama objectives
 * (Cosmic Chamber when carrying a key or open, Gem Train, UFOs).
 */
export function drawArenaEventsOffscreenHints(rc: ArenaEventsRenderContext): void {
  const { ctx, camX, camY, camZoom, viewWidth, viewHeight, events, localSnake } = rc
  if (!localSnake.alive) return

  const targets: Array<{ x: number; y: number; icon: string; color: string }> = []
  const carried = getSnakeCarriedKeyCount(localSnake.id, events)

  if (carried > 0 || events.cosmicChamber.state === 'open') {
    targets.push({
      x: events.cosmicChamber.x,
      y: events.cosmicChamber.y,
      icon: events.cosmicChamber.state === 'open' ? '👑' : '🗝️',
      color: '#facc15',
    })
  }
  for (const tr of events.gemTrains) {
    targets.push({
      x: tr.phase === 'telegraph' ? tr.p0.x : tr.headX,
      y: tr.phase === 'telegraph' ? tr.p0.y : tr.headY,
      icon: '🚂',
      color: '#38bdf8',
    })
  }
  for (const ufo of events.ufoShips) {
    targets.push({ x: ufo.x, y: ufo.y, icon: '🛸', color: ufo.color })
  }
  for (const sh of events.mysteryShells || []) {
    if (sh.openRatio >= 0.55 && sh.pearlAvailable) {
      targets.push({ x: sh.x, y: sh.y, icon: '🐚', color: sh.color })
    }
  }
  for (const ab of events.abductorUfos || []) {
    if (ab.state === 'relocating' || ab.state === 'depositing') {
      targets.push({ x: ab.targetX, y: ab.targetY, icon: '🛸', color: '#facc15' })
    }
  }

  const pad = 54
  const rad = Math.min(viewWidth, viewHeight) * 0.37
  for (let i = 0; i < Math.min(3, targets.length); i++) {
    const t = targets[i]
    const sx = viewWidth * 0.5 + (t.x - camX) * camZoom
    const sy = viewHeight * 0.5 + (t.y - camY) * camZoom
    if (sx >= pad && sx <= viewWidth - pad && sy >= pad && sy <= viewHeight - pad) continue

    const ang = Math.atan2(t.y - camY, t.x - camX)
    const ix = viewWidth * 0.5 + Math.cos(ang) * rad
    const iy = viewHeight * 0.5 + Math.sin(ang) * rad

    ctx.save()
    ctx.translate(ix, iy)
    ctx.beginPath()
    ctx.arc(0, 0, 16, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)'
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = t.color
    ctx.stroke()
    ctx.font = '14px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(t.icon, 0, 1)
    ctx.restore()
  }
}

/**
 * Minimap markers inside the 104x104 circular radar.
 */
export function drawArenaEventsMinimap(params: {
  miniCtx: CanvasRenderingContext2D
  center: number
  scale: number
  frame: number
  events: SnakeArenaEventsState
  snakes: SnakeEntity[]
}): void {
  const { miniCtx, center, scale: sc, frame, events, snakes } = params

  // Train tracks & locomotive
  for (const tr of events.gemTrains) {
    miniCtx.beginPath()
    miniCtx.moveTo(center + tr.p0.x * sc, center + tr.p0.y * sc)
    miniCtx.quadraticCurveTo(
      center + tr.p1.x * sc,
      center + tr.p1.y * sc,
      center + tr.p2.x * sc,
      center + tr.p2.y * sc
    )
    miniCtx.strokeStyle = 'rgba(56, 189, 248, 0.55)'
    miniCtx.lineWidth = 1.5
    miniCtx.stroke()

    if (tr.phase === 'running') {
      miniCtx.beginPath()
      miniCtx.arc(center + tr.headX * sc, center + tr.headY * sc, 3.6, 0, Math.PI * 2)
      miniCtx.fillStyle = '#38bdf8'
      miniCtx.fill()
    }
  }

  // Volcanoes
  for (const v of events.volcanoes) {
    miniCtx.beginPath()
    miniCtx.arc(center + v.x * sc, center + v.y * sc, v.state === 'erupting' ? 4 : 2.6, 0, Math.PI * 2)
    miniCtx.fillStyle = v.state === 'erupting' ? '#fde047' : v.state === 'warning' ? '#f43f5e' : '#fb923c'
    miniCtx.fill()
  }

  // Cosmic Chamber
  const ch = events.cosmicChamber
  miniCtx.beginPath()
  miniCtx.arc(center + ch.x * sc, center + ch.y * sc, ch.state === 'open' ? 4.8 : 3.5, 0, Math.PI * 2)
  miniCtx.fillStyle = ch.state === 'open' ? '#facc15' : '#e879f9'
  miniCtx.fill()

  // Cosmic Keys (ground or carrier pulse!)
  for (const key of events.cosmicKeys) {
    if (key.state === 'socketed') continue
    miniCtx.beginPath()
    miniCtx.arc(
      center + key.x * sc,
      center + key.y * sc,
      key.state === 'carried' && frame % 20 < 10 ? 3.5 : 2.5,
      0,
      Math.PI * 2
    )
    miniCtx.fillStyle = key.color
    miniCtx.fill()
  }

  // UFOs
  for (const ufo of events.ufoShips) {
    miniCtx.beginPath()
    miniCtx.arc(center + ufo.x * sc, center + ufo.y * sc, 3.6, 0, Math.PI * 2)
    miniCtx.fillStyle = '#34d399'
    miniCtx.fill()
  }

  // Mystery Shells
  for (const sh of events.mysteryShells || []) {
    const isOpen = sh.openRatio >= 0.55 && sh.pearlAvailable
    miniCtx.beginPath()
    miniCtx.arc(center + sh.x * sc, center + sh.y * sc, isOpen ? 3.5 : 2.3, 0, Math.PI * 2)
    miniCtx.fillStyle = isOpen ? '#5eead4' : '#64748b'
    miniCtx.fill()
  }

  // Abductor UFOs & active drop beacons
  for (const ab of events.abductorUfos || []) {
    miniCtx.beginPath()
    miniCtx.arc(center + ab.x * sc, center + ab.y * sc, 3.2, 0, Math.PI * 2)
    miniCtx.fillStyle = '#c084fc'
    miniCtx.fill()
    if (ab.state === 'relocating' || ab.state === 'depositing') {
      miniCtx.beginPath()
      miniCtx.arc(center + ab.targetX * sc, center + ab.targetY * sc, 2.8, 0, Math.PI * 2)
      miniCtx.strokeStyle = '#facc15'
      miniCtx.lineWidth = 1.2
      miniCtx.stroke()
    }
  }

  // Meteor strike warnings
  for (const ms of events.meteorStrikes) {
    miniCtx.beginPath()
    miniCtx.arc(center + ms.x * sc, center + ms.y * sc, 2.2, 0, Math.PI * 2)
    miniCtx.fillStyle = '#fb7185'
    miniCtx.fill()
  }

  // Ensure carried keys don't obscure local head radius check (noop guard)
  void snakes
  void getSnakeWidthRadius
}

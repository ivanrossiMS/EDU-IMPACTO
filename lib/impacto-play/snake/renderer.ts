import {
  SNAKE_POWERS,
  SNAKE_SKINS,
  SNAKE_TEAM_META,
  type SnakeArenaWeatherId,
  type SnakeCosmeticsSelection,
  type SnakeSkinDef,
  type SnakeTeamColor,
  type SnakeTrailEffectId,
} from './types'
import {
  SNAKE_POWER_RADII,
  SNAKE_WORLD_RADIUS,
  getSnakeSegments,
  getSnakeWidthRadius,
  type SnakeAcidCloud,
  type SnakeArmoredVault,
  type SnakeBoostPad,
  type SnakeBonusGem,
  type SnakeBumperPillar,
  type SnakeElectricMine,
  type SnakeEntity,
  type SnakeFoodOrb,
  type SnakeFrenzyZone,
  type SnakeHeartLoot,
  type SnakeHyperLane,
  type SnakeMegaCore,
  type SnakeMysteryBox,
  type SnakeParticle,
  type SnakePowerCapsule,
  type SnakePrismSegment,
  type SnakeShockwaveRing,
  type SnakeTrailBomb,
  type SnakeTrailParticleShape,
  type SnakeVampireBeam,
  type SnakeWormhole,
} from './physics'
import { type TouchSteerState } from './touchSteer'

const hexRgbCache = new Map<string, [number, number, number]>()
const avatarImgCache = new Map<string, HTMLImageElement | null>()

function hexToRgb(hex: string): [number, number, number] {
  const hit = hexRgbCache.get(hex)
  if (hit) return hit
  const clean = hex.startsWith('#') ? hex.slice(1) : hex
  const n = parseInt(clean, 16)
  const rgb: [number, number, number] = Number.isFinite(n)
    ? [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    : [56, 189, 248]
  hexRgbCache.set(hex, rgb)
  return rgb
}

function lerpColor(h1: string, h2: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(h1)
  const [r2, g2, b2] = hexToRgb(h2)
  return `rgb(${Math.round(r1 + (r2 - r1) * t)}, ${Math.round(g1 + (g2 - g1) * t)}, ${Math.round(b1 + (b2 - b1) * t)})`
}

export function getCachedAvatarImage(url?: string): HTMLImageElement | null {
  if (!url || typeof Image === 'undefined') return null
  if (avatarImgCache.has(url)) return avatarImgCache.get(url) || null
  avatarImgCache.set(url, null)
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => {
    avatarImgCache.set(url, img)
  }
  img.onerror = () => {
    avatarImgCache.set(url, null)
  }
  img.src = url.startsWith('/play/avatars/') && url.endsWith('.png') && !url.includes('?') ? `${url}?v=2` : url
  return null
}

export function createFadedHexFloorPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (typeof document === 'undefined') return null
  const r = 48
  const w = r * 3
  const h = Math.sqrt(3) * r
  const off = document.createElement('canvas')
  off.width = Math.round(w)
  off.height = Math.round(h)
  const ox = off.getContext('2d')
  if (!ox) return null

  const drawHex = (cx: number, cy: number) => {
    ox.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i
      const x = cx + (r - 1.5) * Math.cos(a)
      const y = cy + (r - 1.5) * Math.sin(a)
      if (i === 0) ox.moveTo(x, y)
      else ox.lineTo(x, y)
    }
    ox.closePath()
    ox.fillStyle = 'rgba(255, 255, 255, 0.012)'
    ox.fill()
    ox.lineWidth = 1
    ox.strokeStyle = 'rgba(125, 211, 252, 0.068)'
    ox.stroke()
  }

  ;[
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
    [w / 2, h / 2],
    [w / 2, -h / 2],
    [w / 2, h * 1.5],
  ].forEach(([cx, cy]) => drawHex(cx, cy))

  return ctx.createPattern(off, 'repeat')
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rad: number
) {
  const r = Math.min(rad, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

const PRISM_PALETTE = ['#f43f5e', '#fb923c', '#facc15', '#34d399', '#22d3ee', '#a855f7']

export function drawUltraModernSnake(
  ctx: CanvasRenderingContext2D,
  snake: Pick<
    SnakeEntity,
    | 'x'
    | 'y'
    | 'angle'
    | 'targetAngle'
    | 'mass'
    | 'path'
    | 'skin'
    | 'cosmetics'
    | 'avatarUrl'
    | 'gulpWave'
    | 'blinkSeed'
    | 'activePower'
    | 'frozenTicks'
    | 'chronoSlowTicks'
    | 'shockedTicks'
    | 'spawnShieldTicks'
    | 'isCrownedLeader'
    | 'isClone'
    | 'isGoldenPinata'
    | 'killStreak'
    | 'team'
  >,
  frame: number,
  boostActive: boolean,
  options?: { overrideSegs?: { x: number; y: number }[]; overrideRadius?: number }
) {
  const layout = options?.overrideSegs
    ? { segs: options.overrideSegs, r: options.overrideRadius ?? 18 }
    : getSnakeSegments(snake)

  const { segs, r: baseR } = layout
  if (segs.length === 0) return

  const isGhost = snake.activePower === 'ghost' || Boolean(snake.isClone)
  const isStealth = snake.activePower === 'stealth_cloak'
  const isDominance = snake.activePower === 'dominance'
  const isFrozen = (snake.frozenTicks || 0) > 0
  const isChronoSlow = (snake.chronoSlowTicks || 0) > 0
  const isShocked = (snake.shockedTicks || 0) > 0
  const isPinata = Boolean(snake.isGoldenPinata)
  const drawSkin: SnakeSkinDef = isDominance || isPinata
    ? SNAKE_SKINS.find(s => s.id === 'imperial_crown') || snake.skin
    : snake.skin

  ctx.save()
  if (isStealth) {
    ctx.globalAlpha = 'isLocal' in snake && (snake as SnakeEntity).isLocal ? 0.34 : 0.12
  } else if (isGhost) {
    ctx.globalAlpha = snake.isClone ? 0.54 : 0.45
  }
  if (snake.spawnShieldTicks > 0 && frame % 12 < 5 && !isGhost && !isStealth) {
    ctx.globalAlpha = 0.72
  }

  // Kill-streak fiery bounty aura
  if ((snake.killStreak || 0) >= 3 && segs.length > 2) {
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(segs[0].x, segs[0].y)
    for (let i = 2; i < segs.length; i += 2) ctx.lineTo(segs[i].x, segs[i].y)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = baseR * 3.3
    ctx.strokeStyle = `rgba(251, 146, 60, ${0.18 + Math.sin(frame * 0.22) * 0.08})`
    ctx.stroke()
    ctx.restore()
  }

  // Team ring highlight when in team mode
  const teamGlow =
    snake.team === 'azul'
      ? '#3b82f6'
      : snake.team === 'vermelho'
        ? '#f43f5e'
        : snake.team === 'verde'
          ? '#10b981'
          : snake.team === 'ouro'
            ? '#facc15'
            : null

  // 1. Soft Neon Underglow Spine
  if (segs.length > 2) {
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(segs[0].x, segs[0].y)
    for (let i = 2; i < segs.length; i += 2) ctx.lineTo(segs[i].x, segs[i].y)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = baseR * (boostActive ? 2.95 : 2.38)
    ctx.strokeStyle = isFrozen
      ? 'rgba(125, 211, 252, 0.22)'
      : isShocked
        ? 'rgba(253, 224, 71, 0.32)'
        : isChronoSlow
          ? 'rgba(34, 211, 238, 0.28)'
          : teamGlow
            ? `${teamGlow}35`
            : `${drawSkin.c1}${boostActive ? '4c' : '22'}`
    ctx.stroke()
    ctx.restore()
  }

  // 2. Sculpted Overlapping 3D Spheres + Tapered Tail + Gulp Wave
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i]
    const prog = i / Math.max(1, segs.length - 1)
    const taper = prog > 0.74 ? 1 - ((prog - 0.74) / 0.26) * 0.58 : 1
    let gulp = 1
    if (snake.gulpWave > 0 && i < 18) {
      const distWave = Math.abs(i - (1 - snake.gulpWave) * 16)
      if (distWave < 5) {
        gulp += Math.cos((distWave / 5) * (Math.PI / 2)) * 0.34 * snake.gulpWave
      }
    }
    const sr = (i === 0 ? baseR * 1.13 : baseR * taper) * gulp

    // Ground drop shadow
    ctx.beginPath()
    ctx.arc(s.x + sr * 0.18, s.y + sr * 0.26, sr * 1.02, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(3, 7, 18, 0.34)'
    ctx.fill()

    // Segment tone
    let bodyTone: string
    if (isFrozen) {
      bodyTone = '#7dd3fc'
    } else if (drawSkin.pattern === 'prism') {
      bodyTone = PRISM_PALETTE[(i + (boostActive ? Math.floor(frame / 3) : 0)) % PRISM_PALETTE.length]
    } else {
      const waveT = 0.5 + 0.5 * Math.sin(i * 0.35 - (boostActive ? frame * 0.38 : frame * 0.05))
      bodyTone = lerpColor(drawSkin.c1, drawSkin.c2, waveT)
    }

    const grad = ctx.createRadialGradient(s.x - sr * 0.3, s.y - sr * 0.34, sr * 0.1, s.x, s.y, sr)
    grad.addColorStop(0, isFrozen ? '#f0f9ff' : drawSkin.hi)
    grad.addColorStop(0.32, bodyTone)
    grad.addColorStop(1, isFrozen ? '#0369a1' : drawSkin.rim)

    ctx.beginPath()
    ctx.arc(s.x, s.y, sr, 0, Math.PI * 2)
    ctx.fillStyle = grad
    ctx.fill()

    // Dorsal Skin Patterns (static + live frame-animated patterns!)
    if (i > 1 && i < segs.length - 2) {
      if ((drawSkin.pattern === 'chevron' || drawSkin.pattern === 'flame') && i % 3 === 0) {
        const pulse = drawSkin.pattern === 'flame' ? 0.38 + 0.1 * Math.sin(frame * 0.18 + i) : 0.44
        ctx.beginPath()
        ctx.arc(s.x, s.y, sr * pulse, 0, Math.PI * 2)
        ctx.fillStyle = `${drawSkin.c3}cc`
        ctx.fill()
      } else if (drawSkin.pattern === 'stars' && i % 4 === 0) {
        const twinkle = 0.65 + 0.35 * Math.sin(frame * 0.14 + i * 1.7)
        ctx.save()
        ctx.globalAlpha *= twinkle
        ctx.beginPath()
        ctx.arc(s.x + Math.sin(i) * sr * 0.3, s.y + Math.cos(i) * sr * 0.3, sr * 0.2, 0, Math.PI * 2)
        ctx.fillStyle = '#ffffff'
        ctx.fill()
        ctx.restore()
      } else if (drawSkin.pattern === 'stripe' && i % 2 === 0) {
        ctx.beginPath()
        ctx.arc(s.x, s.y, sr * 0.52, 0, Math.PI * 2)
        ctx.fillStyle = `${drawSkin.c3}66`
        ctx.fill()
      } else if (drawSkin.pattern === 'circuit' && i % 3 === 0) {
        ctx.beginPath()
        ctx.arc(s.x, s.y, sr * 0.58, 0, Math.PI * 2)
        ctx.strokeStyle = `${drawSkin.c3}aa`
        ctx.lineWidth = Math.max(1.5, sr * 0.1)
        ctx.stroke()
      } else if (drawSkin.pattern === 'scales' && i % 2 === 0) {
        ctx.beginPath()
        ctx.arc(s.x, s.y, sr * 0.72, -0.8, 0.8)
        ctx.strokeStyle = `${drawSkin.c3}88`
        ctx.lineWidth = Math.max(1.4, sr * 0.09)
        ctx.stroke()
      } else if (drawSkin.pattern === 'aurora_wave') {
        const wave = 0.5 + 0.5 * Math.sin(i * 0.52 - frame * (boostActive ? 0.28 : 0.11))
        if (wave > 0.35) {
          ctx.beginPath()
          ctx.arc(s.x, s.y, sr * (0.35 + wave * 0.35), 0, Math.PI * 2)
          ctx.fillStyle = `${drawSkin.c3}${Math.round(wave * 170).toString(16).padStart(2, '0')}`
          ctx.fill()
        }
      } else if (drawSkin.pattern === 'cyber_pulse') {
        const pulseWave = ((frame * (boostActive ? 0.42 : 0.2) - i) % 7 + 7) % 7
        if (pulseWave < 1.8) {
          const intensity = 1 - pulseWave / 1.8
          ctx.beginPath()
          ctx.arc(s.x, s.y, sr * 0.78, 0, Math.PI * 2)
          ctx.strokeStyle = drawSkin.c3
          ctx.lineWidth = Math.max(1.8, sr * 0.16 * intensity)
          ctx.stroke()
        }
      } else if (drawSkin.pattern === 'matrix_rain' && i % 2 === 0) {
        const bitOn = Math.sin(frame * 0.16 + i * 2.1) > -0.2
        if (bitOn) {
          ctx.fillStyle = `${drawSkin.c3}cc`
          const bw = sr * 0.24
          const bh = sr * 0.58
          ctx.fillRect(s.x - bw * 0.5, s.y - bh * 0.5, bw, bh)
        }
      } else if (drawSkin.pattern === 'plasma_core' && i % 3 === 0) {
        const orbA = frame * 0.12 + i
        ctx.beginPath()
        ctx.arc(s.x, s.y, sr * 0.34, 0, Math.PI * 2)
        ctx.fillStyle = `${drawSkin.c3}dd`
        ctx.fill()
        ctx.beginPath()
        ctx.arc(s.x + Math.cos(orbA) * sr * 0.62, s.y + Math.sin(orbA) * sr * 0.62, sr * 0.16, 0, Math.PI * 2)
        ctx.fillStyle = '#ffffff'
        ctx.fill()
      } else if (drawSkin.pattern === 'diamond_holo' && i % 2 === 0) {
        const spin = frame * 0.06 + i * 0.4
        ctx.save()
        ctx.translate(s.x, s.y)
        ctx.rotate(spin)
        const d = sr * 0.5
        ctx.beginPath()
        ctx.moveTo(0, -d)
        ctx.lineTo(d * 0.68, 0)
        ctx.lineTo(0, d)
        ctx.lineTo(-d * 0.68, 0)
        ctx.closePath()
        ctx.fillStyle = `${drawSkin.c3}b8`
        ctx.fill()
        ctx.strokeStyle = '#ffffffaa'
        ctx.lineWidth = 1.1
        ctx.stroke()
        ctx.restore()
      } else if (drawSkin.pattern === 'lava_crack') {
        const glow = 0.55 + 0.45 * Math.sin(frame * 0.13 + i * 0.9)
        ctx.beginPath()
        ctx.moveTo(s.x - sr * 0.55, s.y - sr * 0.25)
        ctx.lineTo(s.x, s.y + sr * 0.18)
        ctx.lineTo(s.x + sr * 0.55, s.y - sr * 0.2)
        ctx.strokeStyle = `rgba(251, 146, 60, ${glow.toFixed(2)})`
        ctx.lineWidth = Math.max(1.8, sr * 0.16)
        ctx.lineCap = 'round'
        ctx.stroke()
      }
    }
  }

  // 3. Customizable Head / Character (16 Character Heads + 16 Accessories!)
  drawSnakeCharacterHead(ctx, snake, baseR * 1.13, frame, boostActive)
  ctx.restore()
}

function drawSnakeCharacterHead(
  ctx: CanvasRenderingContext2D,
  snake: Pick<
    SnakeEntity,
    'x' | 'y' | 'angle' | 'targetAngle' | 'cosmetics' | 'avatarUrl' | 'blinkSeed' | 'isCrownedLeader'
  >,
  hr: number,
  frame: number,
  boostActive: boolean
) {
  const cosmetics: SnakeCosmeticsSelection = snake.cosmetics
  const headId = cosmetics.headId || 'classic'
  const hatId = cosmetics.hatId || 'none'
  const blinkClosed = (frame + (snake.blinkSeed || 0)) % 195 > 188

  ctx.save()
  ctx.translate(snake.x, snake.y)

  // Character-specific head silhouette details BEFORE eyes
  if (headId === 'axolotl') {
    ;[-1, 1].forEach(side => {
      for (let g = 0; g < 3; g++) {
        const ang = snake.angle + side * (1.55 + g * 0.25)
        const gx = Math.cos(ang) * hr * 1.16
        const gy = Math.sin(ang) * hr * 1.16
        ctx.beginPath()
        ctx.arc(gx, gy, hr * 0.22, 0, Math.PI * 2)
        ctx.fillStyle = '#f472b6'
        ctx.fill()
      }
    })
  } else if (headId === 'cat') {
    ;[-1, 1].forEach(side => {
      const a = snake.angle + side * 1.95
      const tipX = Math.cos(a) * hr * 1.32
      const tipY = Math.sin(a) * hr * 1.32
      const b1X = Math.cos(a - 0.35) * hr * 0.85
      const b1Y = Math.sin(a - 0.35) * hr * 0.85
      const b2X = Math.cos(a + 0.35) * hr * 0.85
      const b2Y = Math.sin(a + 0.35) * hr * 0.85
      ctx.beginPath()
      ctx.moveTo(b1X, b1Y)
      ctx.lineTo(tipX, tipY)
      ctx.lineTo(b2X, b2Y)
      ctx.closePath()
      ctx.fillStyle = '#0f172a'
      ctx.fill()
      ctx.strokeStyle = '#22d3ee'
      ctx.lineWidth = 1.6
      ctx.stroke()
    })
  } else if (headId === 'shark') {
    const finA = snake.angle + Math.PI
    ctx.beginPath()
    ctx.moveTo(Math.cos(finA + 0.6) * hr * 0.7, Math.sin(finA + 0.6) * hr * 0.7)
    ctx.lineTo(Math.cos(finA) * hr * 1.45, Math.sin(finA) * hr * 1.45)
    ctx.lineTo(Math.cos(finA - 0.6) * hr * 0.7, Math.sin(finA - 0.6) * hr * 0.7)
    ctx.closePath()
    ctx.fillStyle = '#0284c7'
    ctx.fill()
  } else if (headId === 'dragon') {
    ;[-1, 1].forEach(side => {
      const a = snake.angle + side * 2.1
      ctx.beginPath()
      ctx.moveTo(Math.cos(a - 0.25) * hr * 0.75, Math.sin(a - 0.25) * hr * 0.75)
      ctx.lineTo(Math.cos(a) * hr * 1.48, Math.sin(a) * hr * 1.48)
      ctx.lineTo(Math.cos(a + 0.25) * hr * 0.75, Math.sin(a + 0.25) * hr * 0.75)
      ctx.closePath()
      ctx.fillStyle = '#f59e0b'
      ctx.fill()
    })
  } else if (headId === 'alien') {
    ;[-0.45, 0.45].forEach((off, idx) => {
      const sway = Math.sin(frame * 0.12 + idx * Math.PI) * 0.08
      const a = snake.angle + Math.PI + off + sway
      const ax = Math.cos(a) * hr * 1.35
      const ay = Math.sin(a) * hr * 1.35
      ctx.beginPath()
      ctx.moveTo(Math.cos(a) * hr * 0.8, Math.sin(a) * hr * 0.8)
      ctx.lineTo(ax, ay)
      ctx.strokeStyle = '#34d399'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(ax, ay, hr * 0.18, 0, Math.PI * 2)
      ctx.fillStyle = '#a7f3d0'
      ctx.fill()
    })
  } else if (headId === 'fox') {
    ;[-1, 1].forEach(side => {
      const a = snake.angle + side * 1.98
      const tipX = Math.cos(a) * hr * 1.42
      const tipY = Math.sin(a) * hr * 1.42
      const b1X = Math.cos(a - 0.34) * hr * 0.82
      const b1Y = Math.sin(a - 0.34) * hr * 0.82
      const b2X = Math.cos(a + 0.34) * hr * 0.82
      const b2Y = Math.sin(a + 0.34) * hr * 0.82
      ctx.beginPath()
      ctx.moveTo(b1X, b1Y)
      ctx.lineTo(tipX, tipY)
      ctx.lineTo(b2X, b2Y)
      ctx.closePath()
      ctx.fillStyle = '#f97316'
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(tipX, tipY)
      ctx.lineTo((tipX + b1X) * 0.5, (tipY + b1Y) * 0.5)
      ctx.lineTo((tipX + b2X) * 0.5, (tipY + b2Y) * 0.5)
      ctx.closePath()
      ctx.fillStyle = '#fff7ed'
      ctx.fill()
    })
  } else if (headId === 'panda') {
    ;[-1, 1].forEach(side => {
      const ex = Math.cos(snake.angle + side * 1.85) * hr * 0.9
      const ey = Math.sin(snake.angle + side * 1.85) * hr * 0.9
      ctx.beginPath()
      ctx.arc(ex, ey, hr * 0.38, 0, Math.PI * 2)
      ctx.fillStyle = '#0f172a'
      ctx.fill()
    })
    ctx.beginPath()
    ctx.arc(0, 0, hr * 0.94, 0, Math.PI * 2)
    ctx.fillStyle = '#f8fafc'
    ctx.fill()
  } else if (headId === 'owl') {
    ;[-1, 1].forEach(side => {
      const flutter = Math.sin(frame * 0.14) * 0.06
      const a = snake.angle + side * (1.92 + flutter)
      ctx.beginPath()
      ctx.moveTo(Math.cos(a - 0.25) * hr * 0.78, Math.sin(a - 0.25) * hr * 0.78)
      ctx.lineTo(Math.cos(a) * hr * 1.42, Math.sin(a) * hr * 1.42)
      ctx.lineTo(Math.cos(a + 0.25) * hr * 0.78, Math.sin(a + 0.25) * hr * 0.78)
      ctx.closePath()
      ctx.fillStyle = '#f59e0b'
      ctx.fill()
    })
  } else if (headId === 'wolf_cyber') {
    ;[-1, 1].forEach(side => {
      const a = snake.angle + side * 2.02
      ctx.beginPath()
      ctx.moveTo(Math.cos(a - 0.3) * hr * 0.78, Math.sin(a - 0.3) * hr * 0.78)
      ctx.lineTo(Math.cos(a) * hr * 1.48, Math.sin(a) * hr * 1.48)
      ctx.lineTo(Math.cos(a + 0.3) * hr * 0.78, Math.sin(a + 0.3) * hr * 0.78)
      ctx.closePath()
      ctx.fillStyle = '#1e293b'
      ctx.fill()
      ctx.strokeStyle = boostActive ? '#f43f5e' : '#38bdf8'
      ctx.lineWidth = 1.8
      ctx.stroke()
    })
  } else if (headId === 'unicorn') {
    // Flowing rainbow mane behind head + golden spiral horn in front
    PRISM_PALETTE.slice(0, 4).forEach((col, mi) => {
      const ma = snake.angle + Math.PI + (mi - 1.5) * 0.28 + Math.sin(frame * 0.14 + mi) * 0.08
      ctx.beginPath()
      ctx.arc(Math.cos(ma) * hr * 1.02, Math.sin(ma) * hr * 1.02, hr * 0.26, 0, Math.PI * 2)
      ctx.fillStyle = col
      ctx.fill()
    })
    const ha = snake.angle
    ctx.beginPath()
    ctx.moveTo(Math.cos(ha - 0.22) * hr * 0.78, Math.sin(ha - 0.22) * hr * 0.78)
    ctx.lineTo(Math.cos(ha) * hr * 1.65, Math.sin(ha) * hr * 1.65)
    ctx.lineTo(Math.cos(ha + 0.22) * hr * 0.78, Math.sin(ha + 0.22) * hr * 0.78)
    ctx.closePath()
    ctx.fillStyle = '#fde047'
    ctx.fill()
    ctx.strokeStyle = '#fffbeb'
    ctx.lineWidth = 1.5
    ctx.stroke()
  } else if (headId === 'phoenix_spirit') {
    // Flickering fire crest plumes
    const colors = ['#f43f5e', '#fb923c', '#fde047']
    for (let fi = -2; fi <= 2; fi++) {
      const flicker = Math.sin(frame * 0.24 + fi * 1.3) * 0.18
      const fa = snake.angle + Math.PI + fi * 0.34 + flicker
      const len = hr * (1.28 + (fi === 0 ? 0.26 : 0))
      ctx.beginPath()
      ctx.moveTo(Math.cos(fa - 0.18) * hr * 0.76, Math.sin(fa - 0.18) * hr * 0.76)
      ctx.lineTo(Math.cos(fa) * len, Math.sin(fa) * len)
      ctx.lineTo(Math.cos(fa + 0.18) * hr * 0.76, Math.sin(fa + 0.18) * hr * 0.76)
      ctx.closePath()
      ctx.fillStyle = colors[Math.abs(fi) % colors.length]
      ctx.fill()
    }
  } else if (headId === 'celestial_guardian') {
    // Orbiting arcane runes
    for (let ri = 0; ri < 3; ri++) {
      const ra = frame * 0.06 + (ri * Math.PI * 2) / 3
      const rx = Math.cos(ra) * hr * 1.34
      const ry = Math.sin(ra) * hr * 1.34
      ctx.beginPath()
      ctx.arc(rx, ry, hr * 0.17, 0, Math.PI * 2)
      ctx.fillStyle = ri === 0 ? '#fde047' : '#38bdf8'
      ctx.fill()
    }
  }

  // Cyber Bot or Mecha Titan Visor Face
  if (headId === 'cyber_bot' || headId === 'mecha_titan') {
    ctx.save()
    ctx.rotate(snake.angle)
    ctx.fillStyle = headId === 'mecha_titan' ? '#1e293b' : '#0f172a'
    ctx.strokeStyle = boostActive ? '#f472b6' : headId === 'mecha_titan' ? '#facc15' : '#22d3ee'
    ctx.lineWidth = 2.2
    drawRoundedRectPath(ctx, -hr * 0.14, -hr * 0.74, hr * 0.88, hr * 1.48, hr * 0.32)
    ctx.fill()
    ctx.stroke()

    if (headId === 'mecha_titan') {
      // Glowing central arc core
      const pulse = 0.75 + 0.25 * Math.sin(frame * 0.2)
      ctx.beginPath()
      ctx.arc(-hr * 0.18, 0, hr * 0.24 * pulse, 0, Math.PI * 2)
      ctx.fillStyle = boostActive ? '#f43f5e' : '#22d3ee'
      ctx.fill()
      // Tactical slit eyes
      ctx.fillStyle = boostActive ? '#facc15' : '#38bdf8'
      drawRoundedRectPath(ctx, hr * 0.22, -hr * 0.52, hr * 0.24, hr * 0.36, 4)
      ctx.fill()
      drawRoundedRectPath(ctx, hr * 0.22, hr * 0.16, hr * 0.24, hr * 0.36, 4)
      ctx.fill()
    } else {
      // Animated LED eyes inside visor
      ctx.fillStyle = boostActive ? '#facc15' : '#22d3ee'
      const scanOffset = Math.sin(frame * 0.15) * hr * 0.05
      ;[-hr * 0.3, hr * 0.3].forEach(ey => {
        ctx.beginPath()
        ctx.arc(hr * 0.32 + scanOffset, ey, hr * 0.16, 0, Math.PI * 2)
        ctx.fill()
      })
    }
    ctx.restore()
  } else if (headId !== 'capybara') {
    // Panda dark eye patches
    if (headId === 'panda') {
      ;[-0.62, 0.62].forEach(off => {
        const px = Math.cos(snake.angle + off) * hr * 0.44
        const py = Math.sin(snake.angle + off) * hr * 0.44
        ctx.beginPath()
        ctx.arc(px, py, hr * 0.42, 0, Math.PI * 2)
        ctx.fillStyle = '#0f172a'
        ctx.fill()
      })
    }

    // Expressive Blinking Target-Tracking Eyes (+3rd eye for Alien!)
    ;[-1, 1].forEach(side => {
      const cx = Math.cos(snake.angle + side * 1.25) * hr * 0.62
      const cy = Math.sin(snake.angle + side * 1.25) * hr * 0.62
      ctx.beginPath()
      ctx.arc(cx, cy, hr * 0.19, 0, Math.PI * 2)
      ctx.fillStyle =
        headId === 'fox'
          ? 'rgba(244, 63, 94, 0.55)'
          : headId === 'celestial_guardian'
            ? 'rgba(250, 204, 21, 0.5)'
            : 'rgba(244, 114, 182, 0.32)'
      ctx.fill()
    })

    const eyeOffsets = headId === 'alien' ? [-0.64, 0, 0.64] : [-0.62, 0.62]
    const eyeDist = hr * 0.44
    const eyeR = hr * (headId === 'alien' ? 0.28 : headId === 'owl' ? 0.4 : 0.35)
    const pupilR = eyeR * 0.56
    const lookDx = Math.cos(snake.targetAngle) * (eyeR * 0.32)
    const lookDy = Math.sin(snake.targetAngle) * (eyeR * 0.32)

    eyeOffsets.forEach(off => {
      const ex = Math.cos(snake.angle + off) * eyeDist
      const ey = Math.sin(snake.angle + off) * eyeDist
      if (blinkClosed) {
        ctx.beginPath()
        ctx.arc(ex, ey, eyeR * 0.75, 0, Math.PI)
        ctx.strokeStyle = headId === 'panda' ? '#ffffff' : '#0f172a'
        ctx.lineWidth = 2.2
        ctx.stroke()
      } else {
        ctx.beginPath()
        ctx.arc(ex, ey, eyeR, 0, Math.PI * 2)
        ctx.fillStyle =
          headId === 'phoenix_spirit'
            ? '#fef08a'
            : headId === 'wolf_cyber'
              ? '#cffafe'
              : '#ffffff'
        ctx.fill()
        ctx.beginPath()
        ctx.arc(ex + lookDx, ey + lookDy, pupilR, 0, Math.PI * 2)
        ctx.fillStyle =
          headId === 'dragon' || headId === 'phoenix_spirit'
            ? '#b91c1c'
            : headId === 'fox'
              ? '#b45309'
              : headId === 'wolf_cyber'
                ? '#0284c7'
                : '#0f172a'
        ctx.fill()
        ctx.beginPath()
        ctx.arc(ex + lookDx - pupilR * 0.35, ey + lookDy - pupilR * 0.35, pupilR * 0.34, 0, Math.PI * 2)
        ctx.fillStyle = '#ffffff'
        ctx.fill()
      }
    })

    // Owl golden beak tip
    if (headId === 'owl') {
      const bx = Math.cos(snake.angle) * hr * 0.92
      const by = Math.sin(snake.angle) * hr * 0.92
      ctx.beginPath()
      ctx.moveTo(bx + Math.cos(snake.angle) * hr * 0.28, by + Math.sin(snake.angle) * hr * 0.28)
      ctx.lineTo(bx + Math.cos(snake.angle + 1.5) * hr * 0.16, by + Math.sin(snake.angle + 1.5) * hr * 0.16)
      ctx.lineTo(bx + Math.cos(snake.angle - 1.5) * hr * 0.16, by + Math.sin(snake.angle - 1.5) * hr * 0.16)
      ctx.closePath()
      ctx.fillStyle = '#facc15'
      ctx.fill()
    }
  }

  // Accessories (16 Hats/Accessories + Leader Crown!)
  if (hatId === 'capy_ears') {
    ;[-1, 1].forEach(side => {
      const ex = Math.cos(snake.angle + side * 1.75) * hr * 0.8
      const ey = Math.sin(snake.angle + side * 1.75) * hr * 0.8
      ctx.beginPath()
      ctx.arc(ex, ey, hr * 0.36, 0, Math.PI * 2)
      ctx.fillStyle = '#92400e'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(ex, ey, hr * 0.2, 0, Math.PI * 2)
      ctx.fillStyle = '#fde68a'
      ctx.fill()
    })
  } else if (hatId === 'star_glasses') {
    ctx.save()
    ctx.rotate(snake.angle)
    ;[-hr * 0.44, hr * 0.44].forEach(sy => {
      ctx.save()
      ctx.translate(hr * 0.34, sy)
      ctx.beginPath()
      for (let i = 0; i < 10; i++) {
        const rStar = i % 2 === 0 ? hr * 0.34 : hr * 0.16
        const sa = (i * Math.PI) / 5
        if (i === 0) ctx.moveTo(Math.cos(sa) * rStar, Math.sin(sa) * rStar)
        else ctx.lineTo(Math.cos(sa) * rStar, Math.sin(sa) * rStar)
      }
      ctx.closePath()
      ctx.fillStyle = '#facc15'
      ctx.fill()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 1.4
      ctx.stroke()
      ctx.restore()
    })
    ctx.restore()
  } else if (hatId === 'visor') {
    ctx.save()
    ctx.rotate(snake.angle)
    ctx.fillStyle = 'rgba(34, 211, 238, 0.78)'
    ctx.strokeStyle = '#e0f2fe'
    ctx.lineWidth = 1.6
    drawRoundedRectPath(ctx, hr * 0.06, -hr * 0.64, hr * 0.54, hr * 1.28, 6)
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  } else if (hatId === 'party_crown') {
    const bob = Math.sin(frame * 0.16) * hr * 0.08
    ctx.save()
    ctx.translate(0, -hr * 0.9 + bob)
    ctx.beginPath()
    ctx.moveTo(-hr * 0.42, 0)
    ctx.lineTo(0, -hr * 0.92)
    ctx.lineTo(hr * 0.42, 0)
    ctx.closePath()
    ctx.fillStyle = '#ec4899'
    ctx.fill()
    ctx.strokeStyle = '#facc15'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, -hr * 0.95, hr * 0.16, 0, Math.PI * 2)
    ctx.fillStyle = '#22d3ee'
    ctx.fill()
    ctx.restore()
  } else if (hatId === 'ninja') {
    ctx.save()
    ctx.rotate(snake.angle)
    ctx.fillStyle = '#e11d48'
    drawRoundedRectPath(ctx, -hr * 0.65, -hr * 0.88, hr * 0.44, hr * 1.76, 6)
    ctx.fill()
    // Animated flowing ninja headband ribbons
    const flutter = Math.sin(frame * 0.22) * hr * 0.18
    ctx.beginPath()
    ctx.moveTo(-hr * 0.62, -hr * 0.2)
    ctx.lineTo(-hr * 1.48, -hr * 0.42 + flutter)
    ctx.lineTo(-hr * 1.38, -hr * 0.12 + flutter)
    ctx.closePath()
    ctx.fillStyle = '#be123c'
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(-hr * 0.62, hr * 0.2)
    ctx.lineTo(-hr * 1.42, hr * 0.44 - flutter)
    ctx.lineTo(-hr * 1.32, hr * 0.14 - flutter)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  } else if (hatId === 'headphones') {
    const hueShift = PRISM_PALETTE[Math.floor(frame / 10) % PRISM_PALETTE.length]
    ctx.save()
    ctx.rotate(snake.angle)
    ctx.beginPath()
    ctx.arc(0, 0, hr * 0.98, Math.PI * 0.55, Math.PI * 1.45)
    ctx.strokeStyle = '#1e293b'
    ctx.lineWidth = hr * 0.22
    ctx.stroke()
    ;[-1, 1].forEach(side => {
      ctx.beginPath()
      ctx.ellipse(0, side * hr * 0.98, hr * 0.36, hr * 0.24, 0, 0, Math.PI * 2)
      ctx.fillStyle = '#0f172a'
      ctx.fill()
      ctx.strokeStyle = hueShift
      ctx.lineWidth = 2.4
      ctx.stroke()
    })
    ctx.restore()
  } else if (hatId === 'astronaut') {
    ctx.beginPath()
    ctx.arc(0, 0, hr * 1.24, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(186, 230, 253, 0.14)'
    ctx.fill()
    ctx.lineWidth = 2.4
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.75)'
    ctx.stroke()
    // Specular helmet reflection arc
    ctx.beginPath()
    ctx.arc(0, 0, hr * 1.06, -Math.PI * 0.8, -Math.PI * 0.35)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'
    ctx.lineWidth = 2
    ctx.stroke()
  } else if (hatId === 'wizard_hat') {
    ctx.save()
    ctx.translate(0, -hr * 0.84)
    // Brim
    ctx.beginPath()
    ctx.ellipse(0, 0, hr * 0.88, hr * 0.24, 0, 0, Math.PI * 2)
    ctx.fillStyle = '#4c1d95'
    ctx.fill()
    ctx.strokeStyle = '#facc15'
    ctx.lineWidth = 1.8
    ctx.stroke()
    // Cone
    ctx.beginPath()
    ctx.moveTo(-hr * 0.52, -hr * 0.04)
    ctx.lineTo(hr * 0.14, -hr * 1.06)
    ctx.lineTo(hr * 0.48, -hr * 0.04)
    ctx.closePath()
    ctx.fillStyle = '#6d28d9'
    ctx.fill()
    // Glowing star spark on tip
    const tipPulse = 0.75 + 0.25 * Math.sin(frame * 0.2)
    ctx.beginPath()
    ctx.arc(hr * 0.14, -hr * 1.06, hr * 0.16 * tipPulse, 0, Math.PI * 2)
    ctx.fillStyle = '#fde047'
    ctx.fill()
    ctx.restore()
  } else if (hatId === 'horns') {
    ;[-1, 1].forEach(side => {
      const a = snake.angle + side * 2.15
      ctx.beginPath()
      ctx.moveTo(Math.cos(a - 0.22) * hr * 0.7, Math.sin(a - 0.22) * hr * 0.7)
      ctx.lineTo(Math.cos(a) * hr * 1.45, Math.sin(a) * hr * 1.45)
      ctx.lineTo(Math.cos(a + 0.22) * hr * 0.7, Math.sin(a + 0.22) * hr * 0.7)
      ctx.closePath()
      ctx.fillStyle = '#f43f5e'
      ctx.fill()
    })
  } else if (hatId === 'samurai_kabuto') {
    ctx.save()
    ctx.rotate(snake.angle)
    ctx.beginPath()
    ctx.arc(0, 0, hr * 1.06, Math.PI * 0.55, Math.PI * 1.45)
    ctx.strokeStyle = '#b91c1c'
    ctx.lineWidth = hr * 0.28
    ctx.stroke()
    // Golden Kuwagata crest
    ;[-1, 1].forEach(side => {
      ctx.beginPath()
      ctx.moveTo(hr * 0.28, side * hr * 0.18)
      ctx.quadraticCurveTo(hr * 0.72, side * hr * 0.85, hr * 0.98, side * hr * 0.62)
      ctx.strokeStyle = '#facc15'
      ctx.lineWidth = 3
      ctx.lineCap = 'round'
      ctx.stroke()
    })
    ctx.restore()
  } else if (hatId === 'halo') {
    const hover = Math.sin(frame * 0.12) * hr * 0.08
    ctx.beginPath()
    ctx.ellipse(0, -hr * 1.2 + hover, hr * 0.7, hr * 0.26, 0, 0, Math.PI * 2)
    ctx.strokeStyle = '#fde047'
    ctx.lineWidth = 3.4
    ctx.stroke()
  } else if (hatId === 'orbit_satellites') {
    ctx.save()
    ctx.rotate(frame * 0.04)
    ctx.beginPath()
    ctx.ellipse(0, 0, hr * 1.45, hr * 0.56, 0.35, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)'
    ctx.lineWidth = 1.8
    ctx.stroke()
    for (let si = 0; si < 3; si++) {
      const sa = frame * 0.08 + (si * Math.PI * 2) / 3
      ctx.beginPath()
      ctx.arc(Math.cos(sa) * hr * 1.38, Math.sin(sa) * hr * 1.38, hr * 0.18, 0, Math.PI * 2)
      ctx.fillStyle = si === 0 ? '#facc15' : si === 1 ? '#22d3ee' : '#e879f9'
      ctx.fill()
    }
    ctx.restore()
  } else if (hatId === 'mecha_wings') {
    const flap = Math.sin(frame * (boostActive ? 0.35 : 0.15)) * 0.16
    ;[-1, 1].forEach(side => {
      const wa = snake.angle + Math.PI + side * (1.28 + flap)
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(Math.cos(wa - 0.18) * hr * 0.75, Math.sin(wa - 0.18) * hr * 0.75)
      ctx.lineTo(Math.cos(wa) * hr * 1.88, Math.sin(wa) * hr * 1.88)
      ctx.lineTo(Math.cos(wa + 0.32) * hr * 1.28, Math.sin(wa + 0.32) * hr * 1.28)
      ctx.closePath()
      ctx.fillStyle = boostActive ? 'rgba(244, 114, 182, 0.78)' : 'rgba(34, 211, 238, 0.72)'
      ctx.fill()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 1.6
      ctx.stroke()
      ctx.restore()
    })
  } else if (hatId === 'cosmic_crown') {
    const hover = Math.sin(frame * 0.14) * hr * 0.09
    ctx.save()
    ctx.translate(0, -hr * 1.15 + hover)
    ctx.beginPath()
    ctx.moveTo(-hr * 0.56, hr * 0.2)
    ctx.lineTo(-hr * 0.62, -hr * 0.28)
    ctx.lineTo(-hr * 0.22, -hr * 0.02)
    ctx.lineTo(0, -hr * 0.45)
    ctx.lineTo(hr * 0.22, -hr * 0.02)
    ctx.lineTo(hr * 0.62, -hr * 0.28)
    ctx.lineTo(hr * 0.56, hr * 0.2)
    ctx.closePath()
    ctx.fillStyle = '#facc15'
    ctx.fill()
    ctx.strokeStyle = '#e879f9'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, -hr * 0.54, hr * 0.14, 0, Math.PI * 2)
    ctx.fillStyle = '#22d3ee'
    ctx.fill()
    ctx.restore()
  }

  if (hatId === 'crown' || snake.isCrownedLeader) {
    const crownHover = Math.sin(frame * 0.14) * hr * 0.06
    ctx.font = `${Math.round(hr * 1.05)}px sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('👑', 0, -hr * 1.15 + crownHover)
  }

  ctx.restore()
}

export interface RenderArenaParams {
  ctx: CanvasRenderingContext2D
  miniCtx: CanvasRenderingContext2D | null
  hexPattern: CanvasPattern | null
  width: number
  height: number
  camX: number
  camY: number
  camZoom: number
  worldRadius?: number
  stormRadius: number
  frame: number
  localSnake: SnakeEntity
  remoteSnakes: SnakeEntity[]
  orbs: SnakeFoodOrb[]
  bonusGems: SnakeBonusGem[]
  powerCapsules: SnakePowerCapsule[]
  mysteryBoxes: SnakeMysteryBox[]
  boostPads: SnakeBoostPad[]
  wormholes: SnakeWormhole[]
  mines: SnakeElectricMine[]
  megaCore: SnakeMegaCore | null
  megaCores?: SnakeMegaCore[]
  frenzyZone: SnakeFrenzyZone | null
  hyperLanes?: SnakeHyperLane[]
  bumperPillars?: SnakeBumperPillar[]
  acidClouds?: SnakeAcidCloud[]
  armoredVaults?: SnakeArmoredVault[]
  trailBombs?: SnakeTrailBomb[]
  prismSegments?: SnakePrismSegment[]
  heartLoots?: SnakeHeartLoot[]
  vampireBeams?: SnakeVampireBeam[]
  shockwaveRings?: SnakeShockwaveRing[]
  weatherId?: SnakeArenaWeatherId
  particles: SnakeParticle[]
  screenParticles: SnakeParticle[]
  localBoosting: boolean
  showRivalCompass?: boolean
  touchSteer?: TouchSteerState | null
}

export function renderSnakeArena(params: RenderArenaParams) {
  const {
    ctx,
    miniCtx,
    hexPattern,
    width: VW,
    height: VH,
    camX,
    camY,
    camZoom,
    worldRadius = SNAKE_WORLD_RADIUS,
    stormRadius,
    frame,
    localSnake,
    remoteSnakes,
    orbs,
    bonusGems,
    powerCapsules,
    mysteryBoxes,
    boostPads,
    wormholes,
    mines,
    megaCore,
    megaCores,
    frenzyZone,
    hyperLanes = [],
    bumperPillars = [],
    acidClouds = [],
    armoredVaults = [],
    trailBombs = [],
    prismSegments = [],
    heartLoots = [],
    vampireBeams = [],
    shockwaveRings = [],
    weatherId = 'normal',
    particles,
    screenParticles,
    localBoosting,
    showRivalCompass = false,
    touchSteer = null,
  } = params

  // 1. Ultra-modern faded gradient + drifting parallax nebulas
  const isBlackout = weatherId === 'blackout_neon'
  const bg = ctx.createLinearGradient(0, 0, VW, VH)
  if (isBlackout) {
    bg.addColorStop(0, '#02040a')
    bg.addColorStop(0.5, '#050816')
    bg.addColorStop(1, '#010206')
  } else {
    bg.addColorStop(0, '#081227')
    bg.addColorStop(0.5, '#0e1f44')
    bg.addColorStop(1, '#060c1d')
  }
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, VW, VH)

  const nebulas = [
    { x: VW * 0.25 - camX * 0.06, y: VH * 0.25 - camY * 0.06, r: 380, c: 'rgba(56, 189, 248, 0.11)' },
    { x: VW * 0.78 - camX * 0.05, y: VH * 0.72 - camY * 0.05, r: 420, c: 'rgba(139, 92, 246, 0.12)' },
    { x: VW * 0.52 - camX * 0.04, y: VH * 0.18 - camY * 0.04, r: 300, c: 'rgba(16, 185, 129, 0.07)' },
  ]
  for (const n of nebulas) {
    const ng = ctx.createRadialGradient(n.x, n.y, 10, n.x, n.y, n.r)
    ng.addColorStop(0, n.c)
    ng.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = ng
    ctx.fillRect(0, 0, VW, VH)
  }

  ctx.save()
  ctx.translate(VW / 2, VH / 2)
  ctx.scale(camZoom, camZoom)
  ctx.translate(-camX, -camY)

  // Subtle faded hex floor inside giant arena
  if (hexPattern) {
    ctx.save()
    if (isBlackout) ctx.globalAlpha = 0.28
    ctx.fillStyle = hexPattern
    ctx.beginPath()
    ctx.arc(0, 0, worldRadius, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // World border (luminous elastic bumper barrier) + Storm ring (Sobrevivência)
  ctx.save()
  ctx.beginPath()
  ctx.arc(0, 0, worldRadius + 8, 0, Math.PI * 2)
  ctx.lineWidth = 18
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.14)'
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(0, 0, worldRadius, 0, Math.PI * 2)
  ctx.lineWidth = 10
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)'
  ctx.stroke()
  ctx.restore()

  if (stormRadius < worldRadius - 20) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(0, 0, stormRadius, 0, Math.PI * 2)
    ctx.setLineDash([24, 16])
    ctx.lineDashOffset = -frame * 1.4
    ctx.lineWidth = 8
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.85)'
    ctx.stroke()
    ctx.restore()
  }

  // Frenzy Zone 2x/3x
  if (frenzyZone) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(frenzyZone.x, frenzyZone.y, frenzyZone.r, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(34, 211, 238, 0.055)'
    ctx.fill()
    ctx.setLineDash([18, 12])
    ctx.lineDashOffset = -frame * 0.9
    ctx.lineWidth = 3.5
    ctx.strokeStyle = frenzyZone.multiplier === 3 ? 'rgba(250, 204, 21, 0.6)' : 'rgba(34, 211, 238, 0.5)'
    ctx.stroke()
    ctx.font = 'bold 18px sans-serif'
    ctx.fillStyle = frenzyZone.multiplier === 3 ? 'rgba(253, 224, 71, 0.88)' : 'rgba(103, 232, 249, 0.85)'
    ctx.textAlign = 'center'
    ctx.fillText(`⚡ ZONA FRENESI ${frenzyZone.multiplier}×`, frenzyZone.x, frenzyZone.y - frenzyZone.r + 32)
    ctx.restore()
  }

  const viewHalfW = VW / camZoom + 140
  const viewHalfH = VH / camZoom + 140

  // Hyper-Turbo Energy Lanes
  for (const lane of hyperLanes) {
    const laneAng = Math.atan2(lane.y2 - lane.y1, lane.x2 - lane.x1)
    const laneLen = Math.hypot(lane.x2 - lane.x1, lane.y2 - lane.y1)
    ctx.save()
    ctx.translate(lane.x1, lane.y1)
    ctx.rotate(laneAng)
    ctx.fillStyle = `${lane.color}16`
    ctx.fillRect(0, -lane.width * 0.5, laneLen, lane.width)
    ctx.strokeStyle = `${lane.color}66`
    ctx.lineWidth = 2.5
    ctx.setLineDash([22, 16])
    ctx.lineDashOffset = -frame * 4.5
    ctx.strokeRect(0, -lane.width * 0.5, laneLen, lane.width)
    // Animated directional chevrons
    ctx.fillStyle = `${lane.color}aa`
    ctx.font = 'bold 26px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const step = 110
    const shift = (frame * 5) % step
    for (let lx = shift; lx < laneLen - 20; lx += step) {
      ctx.fillText('»', lx, 0)
    }
    ctx.restore()
  }

  // Drifting Acid Plasma Clouds (High-Risk Zones)
  for (const ac of acidClouds) {
    if (Math.abs(ac.x - camX) > viewHalfW + ac.r || Math.abs(ac.y - camY) > viewHalfH + ac.r) continue
    const pulseR = ac.r + Math.sin(frame * 0.06 + ac.phase) * 10
    const ag = ctx.createRadialGradient(ac.x, ac.y, pulseR * 0.15, ac.x, ac.y, pulseR)
    ag.addColorStop(0, 'rgba(132, 204, 22, 0.28)')
    ag.addColorStop(0.65, 'rgba(16, 185, 129, 0.16)')
    ag.addColorStop(1, 'rgba(16, 185, 129, 0)')
    ctx.beginPath()
    ctx.arc(ac.x, ac.y, pulseR, 0, Math.PI * 2)
    ctx.fillStyle = ag
    ctx.fill()
    ctx.save()
    ctx.beginPath()
    ctx.arc(ac.x, ac.y, pulseR * 0.92, 0, Math.PI * 2)
    ctx.setLineDash([14, 10])
    ctx.lineDashOffset = frame * 0.8
    ctx.strokeStyle = 'rgba(163, 230, 53, 0.55)'
    ctx.lineWidth = 2.6
    ctx.stroke()
    ctx.restore()
    ctx.font = 'bold 12px sans-serif'
    ctx.fillStyle = '#bef264'
    ctx.textAlign = 'center'
    ctx.fillText('☣️ NUVEM ÁCIDA', ac.x, ac.y - pulseR + 22)
  }

  // Pinball Bumper Pillars
  for (const bp of bumperPillars) {
    if (Math.abs(bp.x - camX) > viewHalfW + bp.r || Math.abs(bp.y - camY) > viewHalfH + bp.r) continue
    const bounceScale = bp.pulseTicks > 0 ? 1 + (bp.pulseTicks / 12) * 0.24 : 1
    const br = bp.r * bounceScale
    ctx.beginPath()
    ctx.arc(bp.x, bp.y, br + 16, 0, Math.PI * 2)
    ctx.fillStyle = `${bp.color}24`
    ctx.fill()
    const bgGrad = ctx.createRadialGradient(bp.x - br * 0.25, bp.y - br * 0.25, 4, bp.x, bp.y, br)
    bgGrad.addColorStop(0, '#ffffff')
    bgGrad.addColorStop(0.4, bp.color)
    bgGrad.addColorStop(1, '#0f172a')
    ctx.beginPath()
    ctx.arc(bp.x, bp.y, br, 0, Math.PI * 2)
    ctx.fillStyle = bgGrad
    ctx.fill()
    ctx.lineWidth = 3.5
    ctx.strokeStyle = bp.pulseTicks > 0 ? '#ffffff' : bp.color
    ctx.stroke()
    ctx.font = '26px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('⚡', bp.x, bp.y)
  }

  // Armored Vaults (Contested Multi-Hit Loot Cores)
  for (const av of armoredVaults) {
    if (Math.abs(av.x - camX) > viewHalfW + av.r || Math.abs(av.y - camY) > viewHalfH + av.r) continue
    const hitOffset = av.hitFlashTicks > 0 ? (av.hitFlashTicks % 2 === 0 ? 4 : -4) : 0
    const vx = av.x + hitOffset
    const vy = av.y
    const pulse = av.r + Math.sin(frame * 0.08 + av.phase) * 3
    ctx.beginPath()
    ctx.arc(vx, vy, pulse + 22, 0, Math.PI * 2)
    ctx.fillStyle = av.hitFlashTicks > 0 ? 'rgba(255,255,255,0.28)' : 'rgba(251, 191, 36, 0.16)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(vx, vy, pulse, 0, Math.PI * 2)
    ctx.fillStyle = '#1e1b4b'
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#fbbf24'
    ctx.stroke()
    // HP Arc
    const hpRatio = Math.max(0, Math.min(1, av.hp / Math.max(1, av.maxHp)))
    ctx.beginPath()
    ctx.arc(vx, vy, pulse + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpRatio)
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    ctx.strokeStyle = hpRatio > 0.5 ? '#34d399' : hpRatio > 0.25 ? '#facc15' : '#f43f5e'
    ctx.stroke()
    ctx.font = '34px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('🏦', vx, vy)
    ctx.font = 'bold 12px sans-serif'
    ctx.fillStyle = '#fde68a'
    ctx.fillText(`COFRE ${av.hp}/${av.maxHp}`, vx, vy + pulse + 22)
  }

  // Crystallized Prism Wall Segments
  for (const ps of prismSegments) {
    if (Math.abs(ps.x - camX) > viewHalfW || Math.abs(ps.y - camY) > viewHalfH) continue
    const alpha = Math.min(1, ps.ttlTicks / 45)
    ctx.save()
    ctx.globalAlpha = alpha * 0.9
    ctx.beginPath()
    ctx.arc(ps.x, ps.y, ps.r, 0, Math.PI * 2)
    ctx.fillStyle = `${ps.color}44`
    ctx.fill()
    ctx.lineWidth = 2.6
    ctx.strokeStyle = '#e0f2fe'
    ctx.stroke()
    ctx.restore()
  }

  // Trail Bombs
  for (const tb of trailBombs) {
    if (Math.abs(tb.x - camX) > viewHalfW || Math.abs(tb.y - camY) > viewHalfH) continue
    const pulse = tb.r + Math.sin(frame * 0.24 + tb.phase) * 3
    ctx.beginPath()
    ctx.arc(tb.x, tb.y, pulse + 10, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(244, 63, 94, 0.2)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(tb.x, tb.y, pulse, 0, Math.PI * 2)
    ctx.fillStyle = '#2e1018'
    ctx.fill()
    ctx.lineWidth = 2.6
    ctx.strokeStyle = tb.color
    ctx.stroke()
    ctx.font = '20px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('💣', tb.x, tb.y)
  }

  // Snake Hearts (Giant concentrated loot)
  for (const hl of heartLoots) {
    if (Math.abs(hl.x - camX) > viewHalfW || Math.abs(hl.y - camY) > viewHalfH) continue
    const pulse = hl.r + Math.sin(frame * 0.16 + hl.phase) * 4.5
    ctx.beginPath()
    ctx.arc(hl.x, hl.y, pulse + 20, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(244, 63, 94, 0.24)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(hl.x, hl.y, pulse, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(40, 8, 24, 0.9)'
    ctx.fill()
    ctx.lineWidth = 3.2
    ctx.strokeStyle = hl.color
    ctx.stroke()
    ctx.font = '34px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('❤️‍🔥', hl.x, hl.y)
    ctx.font = 'bold 12px sans-serif'
    ctx.fillStyle = '#fda4af'
    ctx.fillText(`+${hl.massValue} NÚCLEO`, hl.x, hl.y + pulse + 16)
  }

  // Boost Pads
  for (const bp of boostPads) {
    if (Math.abs(bp.x - camX) > viewHalfW || Math.abs(bp.y - camY) > viewHalfH) continue
    ctx.save()
    ctx.translate(bp.x, bp.y)
    ctx.rotate(bp.angle)
    ctx.beginPath()
    ctx.arc(0, 0, bp.r, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(34, 211, 238, 0.09)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.5)'
    ctx.lineWidth = 2.8
    ctx.stroke()
    ctx.font = 'bold 30px sans-serif'
    ctx.fillStyle = '#67e8f9'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('»', 0, 0)
    ctx.restore()
  }

  // Paired Wormhole Portals
  for (const wh of wormholes) {
    if (Math.abs(wh.x - camX) > viewHalfW || Math.abs(wh.y - camY) > viewHalfH) continue
    const outsideStorm = Math.hypot(wh.x, wh.y) > stormRadius - 80
    const pulse = wh.r + Math.sin(frame * 0.1 + wh.phase) * 4
    ctx.save()
    if (outsideStorm) ctx.globalAlpha = 0.25
    ctx.save()
    ctx.translate(wh.x, wh.y)
    ctx.rotate(frame * 0.04)
    ctx.beginPath()
    ctx.arc(0, 0, pulse + 14, 0, Math.PI * 2)
    ctx.fillStyle = `${wh.color}22`
    ctx.fill()
    ctx.beginPath()
    ctx.arc(0, 0, pulse, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)'
    ctx.fill()
    ctx.setLineDash([16, 10])
    ctx.lineWidth = 4
    ctx.strokeStyle = wh.color
    ctx.stroke()
    ctx.restore()
    ctx.font = '32px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('🌀', wh.x, wh.y)
    ctx.font = 'bold 12px sans-serif'
    ctx.fillStyle = wh.color
    ctx.fillText(outsideStorm ? 'FORA DA ZONA' : 'PORTAL', wh.x, wh.y + pulse + 16)
    ctx.restore()
  }

  // Electric Mines (neutralized visually during gem_fever)
  for (const mn of mines) {
    if (Math.abs(mn.x - camX) > viewHalfW || Math.abs(mn.y - camY) > viewHalfH) continue
    const pulse = mn.r + Math.sin(frame * 0.15 + mn.phase) * 2.5
    ctx.save()
    if (weatherId === 'gem_fever') ctx.globalAlpha = 0.26
    ctx.beginPath()
    ctx.arc(mn.x, mn.y, pulse + 10, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(244, 63, 94, 0.16)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(mn.x, mn.y, pulse, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(30, 10, 20, 0.86)'
    ctx.fill()
    ctx.lineWidth = 2.6
    ctx.strokeStyle = '#fb7185'
    ctx.stroke()
    ctx.font = '24px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('💥', mn.x, mn.y)
    ctx.restore()
  }

  // Common & Loot Orbs
  for (const o of orbs) {
    if (Math.abs(o.x - camX) > viewHalfW || Math.abs(o.y - camY) > viewHalfH) continue
    const pulse = o.r + Math.sin(frame * 0.09 + o.phase) * 0.8
    ctx.beginPath()
    ctx.arc(o.x, o.y, pulse * 2.15, 0, Math.PI * 2)
    ctx.fillStyle = `${o.color}28`
    ctx.fill()
    const og = ctx.createRadialGradient(o.x - pulse * 0.3, o.y - pulse * 0.3, 1, o.x, o.y, pulse)
    og.addColorStop(0, '#ffffff')
    og.addColorStop(0.5, o.color)
    og.addColorStop(1, `${o.color}cc`)
    ctx.beginPath()
    ctx.arc(o.x, o.y, pulse, 0, Math.PI * 2)
    ctx.fillStyle = og
    ctx.fill()
  }

  // Large Bonus Gems
  for (const g of bonusGems) {
    if (Math.abs(g.x - camX) > viewHalfW || Math.abs(g.y - camY) > viewHalfH) continue
    const pulse = g.r + Math.sin(frame * 0.08 + g.phase) * 3
    ctx.beginPath()
    ctx.arc(g.x, g.y, pulse + 16, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(250, 204, 21, 0.16)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(g.x, g.y, pulse, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)'
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = '#facc15'
    ctx.stroke()
    ctx.font = '34px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(g.icon, g.x, g.y)
    ctx.font = 'bold 13px sans-serif'
    ctx.fillStyle = '#fde047'
    ctx.fillText(g.label, g.x, g.y + pulse + 16)
  }

  // Large Mystery Boxes
  for (const mb of mysteryBoxes) {
    if (Math.abs(mb.x - camX) > viewHalfW || Math.abs(mb.y - camY) > viewHalfH) continue
    const pulse = mb.r + Math.sin(frame * 0.1 + mb.phase) * 3.5
    ctx.beginPath()
    ctx.arc(mb.x, mb.y, pulse + 16, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(217, 70, 239, 0.18)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(mb.x, mb.y, pulse, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(30, 14, 48, 0.88)'
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = '#e879f9'
    ctx.stroke()
    ctx.font = '34px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('🎁', mb.x, mb.y)
    ctx.font = 'bold 12px sans-serif'
    ctx.fillStyle = '#f5d0fe'
    ctx.fillText('CAIXA BÔNUS', mb.x, mb.y + pulse + 15)
  }

  // Large Power Capsules (40px!)
  for (const cap of powerCapsules) {
    if (Math.abs(cap.x - camX) > viewHalfW || Math.abs(cap.y - camY) > viewHalfH) continue
    const meta = SNAKE_POWERS[cap.powerId]
    const pulse = cap.r + Math.sin(frame * 0.09 + cap.phase) * 3
    ctx.beginPath()
    ctx.arc(cap.x, cap.y, pulse + 18, 0, Math.PI * 2)
    ctx.fillStyle = `${meta.color}28`
    ctx.fill()
    ctx.save()
    ctx.translate(cap.x, cap.y)
    ctx.rotate(frame * 0.03 + cap.phase)
    ctx.beginPath()
    ctx.arc(0, 0, pulse + 6, 0, Math.PI * 2)
    ctx.setLineDash([12, 8])
    ctx.lineWidth = 2.6
    ctx.strokeStyle = meta.color
    ctx.stroke()
    ctx.restore()
    ctx.beginPath()
    ctx.arc(cap.x, cap.y, pulse, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(10, 18, 38, 0.9)'
    ctx.fill()
    ctx.lineWidth = 3.2
    ctx.strokeStyle = meta.color
    ctx.stroke()
    ctx.font = '36px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(meta.icon, cap.x, cap.y)
    ctx.font = 'bold 13px sans-serif'
    ctx.fillStyle = meta.color
    ctx.fillText(meta.shortName.toUpperCase(), cap.x, cap.y + pulse + 16)
  }

  // Giant Wandering Mega Cores
  const activeMegaCores = megaCores && megaCores.length > 0 ? megaCores : megaCore ? [megaCore] : []
  for (const mc of activeMegaCores) {
    if (Math.abs(mc.x - camX) > viewHalfW + 80 || Math.abs(mc.y - camY) > viewHalfH + 80) continue
    const mcPulse = mc.r + Math.sin(frame * 0.08 + mc.phase) * 4.5
    ctx.beginPath()
    ctx.arc(mc.x, mc.y, mcPulse + 26, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(52, 211, 153, 0.2)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(mc.x, mc.y, mcPulse, 0, Math.PI * 2)
    ctx.fillStyle = '#064e3b'
    ctx.fill()
    ctx.lineWidth = 4.2
    ctx.strokeStyle = '#34d399'
    ctx.stroke()
    ctx.font = '46px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('👾', mc.x, mc.y)
    ctx.font = 'bold 14px sans-serif'
    ctx.fillStyle = '#6ee7b7'
    ctx.fillText('MEGA +60', mc.x, mc.y + mcPulse + 18)
  }

  // Remote / Bot Snakes
  for (const rs of remoteSnakes) {
    if (!rs.alive) continue
    drawSnakePowerFieldAura(ctx, rs, frame, true)
    drawUltraModernSnake(ctx, rs, frame, rs.boost)
    const r = getSnakeWidthRadius(rs.mass)
    const teamMeta = rs.team && (rs.team as SnakeTeamColor) in SNAKE_TEAM_META ? SNAKE_TEAM_META[rs.team as SnakeTeamColor] : null
    const teamPrefix = teamMeta ? `${teamMeta.emoji} ` : ''
    const streakPrefix = (rs.killStreak || 0) >= 3 ? `🔥 ` : ''
    const pinataPrefix = rs.isGoldenPinata ? `🪙 ` : ''
    const turmaSuffix = !teamMeta && rs.turma ? ` [${rs.turma.split('•')[0].trim()}]` : ''
    ctx.save()
    if (rs.activePower === 'stealth_cloak') ctx.globalAlpha = 0.14
    ctx.font = '600 14px sans-serif'
    ctx.fillStyle = rs.isGoldenPinata ? '#fde047' : teamMeta ? teamMeta.color : 'rgba(255,255,255,0.9)'
    ctx.textAlign = 'center'
    ctx.fillText(`${pinataPrefix}${streakPrefix}${teamPrefix}Nv.${rs.level} ${rs.name}${turmaSuffix}`, rs.x, rs.y + r + 24)
    ctx.restore()
  }

  // Vampire Siphon Energy Beams
  for (const vb of vampireBeams) {
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(vb.fromX, vb.fromY)
    const mx = (vb.fromX + vb.toX) * 0.5 + Math.sin(frame * 0.35) * 18
    const my = (vb.fromY + vb.toY) * 0.5 + Math.cos(frame * 0.35) * 18
    ctx.quadraticCurveTo(mx, my, vb.toX, vb.toY)
    ctx.strokeStyle = vb.color
    ctx.lineWidth = 4.2
    ctx.setLineDash([12, 8])
    ctx.lineDashOffset = frame * 3
    ctx.stroke()
    ctx.restore()
  }

  // Local Snake Power Auras & Render (rich full-duration aura for all powers)
  if (localSnake.alive) {
    const localR = getSnakeWidthRadius(localSnake.mass)
    drawSnakePowerFieldAura(ctx, localSnake, frame, false)

    drawUltraModernSnake(ctx, localSnake, frame, localBoosting)
    ctx.font = '700 15px sans-serif'
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.fillText(`Nv.${localSnake.level} ${localSnake.name}`, localSnake.x, localSnake.y + localR + 28)
  }

  // World Shockwave Rings
  for (const sw of shockwaveRings) {
    if (!sw.active) continue
    ctx.save()
    ctx.globalAlpha = Math.max(0, sw.life)
    ctx.beginPath()
    ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2)
    ctx.strokeStyle = sw.color
    ctx.lineWidth = sw.lineWidth
    ctx.stroke()
    ctx.restore()
  }

  // World Particles
  for (const p of particles) {
    if (!p.active) continue
    ctx.globalAlpha = Math.max(0, p.life)
    if (p.shape && p.shape !== 'orb') {
      drawCustomParticleShape(ctx, p.x, p.y, p.r, p.color, p.shape, p.rot || 0)
    } else {
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
      ctx.fillStyle = p.color
      ctx.fill()
    }
  }
  ctx.globalAlpha = 1
  ctx.restore()

  // Screen-space Particle Rain (Snowflakes, Phoenix Embers, Hyperspace Sparks)
  for (const sp of screenParticles) {
    if (!sp.active) continue
    ctx.save()
    ctx.globalAlpha = Math.max(0, sp.life)
    if (sp.kind === 'streak') {
      ctx.strokeStyle = sp.color
      ctx.lineWidth = 2.6
      ctx.beginPath()
      ctx.moveTo(sp.x, sp.y)
      ctx.lineTo(sp.x - sp.vx * 2.4, sp.y - sp.vy * 2.4)
      ctx.stroke()
    } else {
      ctx.fillStyle = sp.color
      ctx.beginPath()
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  // Directional Rival Compass in Duelo 1v1 when opponent is off-screen
  if (showRivalCompass && localSnake.alive) {
    const targetRival = remoteSnakes.find(rs => rs.alive && !rs.isClone)
    if (targetRival) {
      const sx = VW / 2 + (targetRival.x - camX) * camZoom
      const sy = VH / 2 + (targetRival.y - camY) * camZoom
      const pad = 48
      if (sx < pad || sx > VW - pad || sy < pad || sy > VH - pad) {
        const ang = Math.atan2(targetRival.y - camY, targetRival.x - camX)
        const rad = Math.min(VW, VH) * 0.34
        const ix = VW / 2 + Math.cos(ang) * rad
        const iy = VH / 2 + Math.sin(ang) * rad
        ctx.save()
        ctx.translate(ix, iy)
        ctx.rotate(ang)
        ctx.beginPath()
        ctx.moveTo(14, 0)
        ctx.lineTo(-8, -9)
        ctx.lineTo(-4, 0)
        ctx.lineTo(-8, 9)
        ctx.closePath()
        ctx.fillStyle = '#f43f5e'
        ctx.fill()
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 1.8
        ctx.stroke()
        ctx.restore()
      }
    }
  }

  // Ultra-discreet fingertip micro-glint (zero joystick clutter, unobstructed arena view)
  if (touchSteer && touchSteer.alpha > 0.01) {
    const fx = touchSteer.knobX
    const fy = touchSteer.knobY

    ctx.save()
    ctx.globalAlpha = touchSteer.alpha * 0.34
    ctx.beginPath()
    ctx.arc(fx, fy, 6, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(34, 211, 238, 0.22)'
    ctx.fill()
    ctx.lineWidth = 1
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.5)'
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(fx, fy, 2, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
    ctx.fill()
    ctx.restore()
  }

  // Minimap
  if (miniCtx) {
    const M = 104
    const center = M / 2
    const sc = (center - 6) / worldRadius
    miniCtx.clearRect(0, 0, M, M)
    miniCtx.beginPath()
    miniCtx.arc(center, center, center - 2, 0, Math.PI * 2)
    miniCtx.fillStyle = 'rgba(6, 12, 28, 0.8)'
    miniCtx.fill()

    if (stormRadius < worldRadius - 20) {
      miniCtx.beginPath()
      miniCtx.arc(center, center, stormRadius * sc, 0, Math.PI * 2)
      miniCtx.strokeStyle = 'rgba(244, 63, 94, 0.7)'
      miniCtx.lineWidth = 1.5
      miniCtx.stroke()
    }
    if (frenzyZone) {
      miniCtx.beginPath()
      miniCtx.arc(center + frenzyZone.x * sc, center + frenzyZone.y * sc, frenzyZone.r * sc, 0, Math.PI * 2)
      miniCtx.strokeStyle = 'rgba(34, 211, 238, 0.55)'
      miniCtx.lineWidth = 1.4
      miniCtx.stroke()
    }
    for (const mc of activeMegaCores) {
      miniCtx.beginPath()
      miniCtx.arc(center + mc.x * sc, center + mc.y * sc, 3.2, 0, Math.PI * 2)
      miniCtx.fillStyle = '#34d399'
      miniCtx.fill()
    }
    for (const av of armoredVaults) {
      miniCtx.beginPath()
      miniCtx.arc(center + av.x * sc, center + av.y * sc, 3.2, 0, Math.PI * 2)
      miniCtx.fillStyle = '#fbbf24'
      miniCtx.fill()
    }
    for (const rs of remoteSnakes) {
      if (!rs.alive) continue
      if (rs.activePower === 'stealth_cloak') continue
      const teamMeta = rs.team && (rs.team as SnakeTeamColor) in SNAKE_TEAM_META ? SNAKE_TEAM_META[rs.team as SnakeTeamColor] : null
      miniCtx.beginPath()
      miniCtx.arc(center + rs.x * sc, center + rs.y * sc, rs.isCrownedLeader || rs.isGoldenPinata ? 3.8 : 2.5, 0, Math.PI * 2)
      miniCtx.fillStyle = rs.isGoldenPinata ? '#fef08a' : rs.isCrownedLeader ? '#facc15' : teamMeta ? teamMeta.color : rs.skin.c1
      miniCtx.fill()
    }
    if (localSnake.alive) {
      miniCtx.beginPath()
      miniCtx.arc(center + localSnake.x * sc, center + localSnake.y * sc, 4, 0, Math.PI * 2)
      miniCtx.fillStyle = '#ffffff'
      miniCtx.fill()
    }
  }
}

function drawSnakePowerFieldAura(
  ctx: CanvasRenderingContext2D,
  snake: Pick<SnakeEntity, 'x' | 'y' | 'mass' | 'activePower'>,
  frame: number,
  isRemote: boolean
) {
  const power = snake.activePower
  if (!power) return
  if (isRemote && power === 'stealth_cloak') return

  const pMeta = SNAKE_POWERS[power]
  const auraR =
    power === 'black_hole'
      ? SNAKE_POWER_RADII.blackHolePull
      : power === 'hurricane'
        ? SNAKE_POWER_RADII.hurricane
        : power === 'chrono_field'
          ? SNAKE_POWER_RADII.chronoField
          : power === 'midas_touch'
            ? SNAKE_POWER_RADII.midasTouch
            : power === 'vampire_bite'
              ? SNAKE_POWER_RADII.vampireBite
              : power === 'magnet'
                ? SNAKE_POWER_RADII.magnet
                : power === 'dominance'
                  ? SNAKE_POWER_RADII.dominanceMagnet
                  : 0

  if (auraR > 0) {
    ctx.save()
    if (isRemote) ctx.globalAlpha = 0.52
    ctx.beginPath()
    ctx.arc(snake.x, snake.y, auraR + Math.sin(frame * 0.18) * 16, 0, Math.PI * 2)
    ctx.strokeStyle = `${pMeta.color}99`
    ctx.lineWidth = power === 'black_hole' ? 4.5 : 3.5
    ctx.setLineDash([18, 12])
    ctx.lineDashOffset = power === 'black_hole' ? frame * 3.5 : -frame * 2.2
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(snake.x, snake.y, auraR * 0.62, 0, Math.PI * 2)
    ctx.strokeStyle = `${pMeta.secondaryColor}44`
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.restore()
  }

  if (isRemote) return

  const localR = getSnakeWidthRadius(snake.mass)
  const haloR = localR + 22 + Math.sin(frame * 0.15) * 4
  ctx.save()
  ctx.translate(snake.x, snake.y)
  ctx.rotate(frame * 0.045)
  ctx.beginPath()
  ctx.arc(0, 0, haloR, 0, Math.PI * 2)
  ctx.strokeStyle = pMeta.color
  ctx.lineWidth = power === 'dominance' || power === 'shield' ? 4.2 : 3
  ctx.setLineDash([16, 10])
  ctx.stroke()
  for (let oi = 0; oi < 3; oi++) {
    const oa = (oi * Math.PI * 2) / 3
    ctx.beginPath()
    ctx.arc(Math.cos(oa) * haloR, Math.sin(oa) * haloR, 4.5, 0, Math.PI * 2)
    ctx.fillStyle = oi % 2 === 0 ? '#ffffff' : pMeta.secondaryColor
    ctx.fill()
  }
  ctx.restore()
}

export function drawCustomParticleShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  shape: SnakeTrailParticleShape,
  rot = 0
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.fillStyle = color
  ctx.strokeStyle = color

  if (shape === 'star') {
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const len = i % 2 === 0 ? r * 1.65 : r * 0.52
      const a = (i * Math.PI) / 4
      if (i === 0) ctx.moveTo(Math.cos(a) * len, Math.sin(a) * len)
      else ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len)
    }
    ctx.closePath()
    ctx.fill()
  } else if (shape === 'crystal') {
    ctx.beginPath()
    ctx.moveTo(0, -r * 1.5)
    ctx.lineTo(r * 0.9, 0)
    ctx.lineTo(0, r * 1.5)
    ctx.lineTo(-r * 0.9, 0)
    ctx.closePath()
    ctx.fill()
  } else if (shape === 'bolt') {
    ctx.lineWidth = Math.max(1.6, r * 0.5)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(-r * 1.1, -r * 0.7)
    ctx.lineTo(0, -r * 0.1)
    ctx.lineTo(-r * 0.3, r * 0.35)
    ctx.lineTo(r * 1.1, r * 0.9)
    ctx.stroke()
  } else if (shape === 'petal') {
    ctx.beginPath()
    ctx.ellipse(0, 0, r * 1.35, r * 0.72, 0.4, 0, Math.PI * 2)
    ctx.fill()
  } else if (shape === 'ring') {
    ctx.lineWidth = Math.max(1.5, r * 0.45)
    ctx.beginPath()
    ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2)
    ctx.stroke()
  } else if (shape === 'coin') {
    ctx.beginPath()
    ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#fffbeb'
    ctx.lineWidth = 1.1
    ctx.stroke()
  } else if (shape === 'glitch') {
    ctx.fillRect(-r * 1.2, -r * 0.65, r * 2.4, r * 1.3)
  } else if (shape === 'heart') {
    const hs = r * 0.95
    ctx.beginPath()
    ctx.moveTo(0, hs * 0.7)
    ctx.bezierCurveTo(-hs * 1.6, -hs * 0.4, -hs * 0.8, -hs * 1.5, 0, -hs * 0.5)
    ctx.bezierCurveTo(hs * 0.8, -hs * 1.5, hs * 1.6, -hs * 0.4, 0, hs * 0.7)
    ctx.closePath()
    ctx.fill()
  } else {
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()
}

export function getTrailParticleSpec(
  trailId: SnakeTrailEffectId,
  tick: number
): { color: string; shape: SnakeTrailParticleShape } {
  switch (trailId) {
    case 'solar_flames':
      return {
        color: tick % 3 === 0 ? '#facc15' : tick % 2 === 0 ? '#fb923c' : '#f43f5e',
        shape: 'orb',
      }
    case 'ice_shards':
      return {
        color: tick % 2 === 0 ? '#e0f2fe' : '#7dd3fc',
        shape: 'crystal',
      }
    case 'star_dust':
      return {
        color: tick % 2 === 0 ? '#fde047' : '#a78bfa',
        shape: 'star',
      }
    case 'lightning_arcs':
      return {
        color: tick % 2 === 0 ? '#ffffff' : '#38bdf8',
        shape: 'bolt',
      }
    case 'rainbow_prism':
      return {
        color: PRISM_PALETTE[tick % PRISM_PALETTE.length],
        shape: tick % 3 === 0 ? 'star' : 'orb',
      }
    case 'heart_pulse':
      return {
        color: tick % 3 === 0 ? '#fbcfe8' : tick % 2 === 0 ? '#f472b6' : '#fb7185',
        shape: 'heart',
      }
    case 'sakura_petals':
      return {
        color: tick % 3 === 0 ? '#fff1f2' : tick % 2 === 0 ? '#f9a8d4' : '#f472b6',
        shape: 'petal',
      }
    case 'emerald_matrix':
      return {
        color: tick % 3 === 0 ? '#bbf7d0' : tick % 2 === 0 ? '#4ade80' : '#10b981',
        shape: 'glitch',
      }
    case 'cyber_glitches':
      return {
        color: tick % 3 === 0 ? '#f43f5e' : tick % 2 === 0 ? '#22d3ee' : '#a855f7',
        shape: 'glitch',
      }
    case 'gold_coins':
      return {
        color: tick % 3 === 0 ? '#fef08a' : tick % 2 === 0 ? '#fbbf24' : '#f59e0b',
        shape: 'coin',
      }
    case 'void_vortex':
      return {
        color: tick % 3 === 0 ? '#22d3ee' : tick % 2 === 0 ? '#c084fc' : '#6366f1',
        shape: 'ring',
      }
    case 'neon_sparks':
    default:
      return {
        color: tick % 2 === 0 ? '#22d3ee' : '#38bdf8',
        shape: 'orb',
      }
  }
}

export function getTrailParticleColor(trailId: SnakeTrailEffectId, tick: number): string {
  return getTrailParticleSpec(trailId, tick).color
}

import {
  drawArenaEventsFloorLayer,
  drawArenaEventsMinimap,
  drawArenaEventsOffscreenHints,
  drawArenaEventsTopLayer,
} from './arenaEventsRenderer'
import type { SnakeArenaEventsState } from './arenaEvents'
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
  GOLDEN_PINATA_MAX_HP,
  LIGHTNING_WHIP_CONE_HALF_ANGLE,
  LIGHTNING_WHIP_SURGE_DURATION_TICKS,
  SNAKE_BOSS_SKILL_META,
  SNAKE_BOSS_SKILL_RADII,
  SNAKE_POWER_RADII,
  SNAKE_WORLD_RADIUS,
  getBossArmorTier,
  getSnakeSegmentCount,
  getSnakeSegments,
  getSnakeWidthRadius,
  type SnakeAcidCloud,
  type SnakeArmoredVault,
  type SnakeBoostPad,
  type SnakeBonusGem,
  type SnakeBossThunderZone,
  type SnakeBumperPillar,
  type SnakeElectricMine,
  type SnakeEntity,
  type SnakeFloatingText,
  type SnakeFoodOrb,
  type SnakeFrenzyZone,
  type SnakeHeartLoot,
  type SnakeHyperLane,
  type SnakeMegaCore,
  type SnakeMysteryBox,
  type SnakeParticle,
  type SnakePolarityRepelZone,
  type SnakePowerCapsule,
  type SnakePrismSegment,
  type SnakeShockwaveRing,
  type SnakeTrailBomb,
  type SnakeTrailParticleShape,
  type SnakeVampireBeam,
  type SnakeWormhole,
} from './physics'
import { type TouchSteerState } from './touchSteer'
import {
  formatSnakeShortTurma,
  parseSnakeParticipantName,
  resolveSnakeShortNames,
  type ResolvedSnakeNameEntry,
} from './nameFormat'

const hexRgbCache = new Map<string, [number, number, number]>()
const avatarImgCache = new Map<string, HTMLImageElement | null>()

// ── Offscreen Sprite Caches (eliminate per-frame radial gradients & emoji text rasterization) ──
const SEGMENT_STAMP_SIZE = 128
const SEGMENT_STAMP_RADIUS = 44
const SEGMENT_STAMP_CX = 60
const SEGMENT_STAMP_CY = 56
const segmentStampCache = new Map<string, HTMLCanvasElement>()

const ORB_SPRITE_SIZE = 96
const ORB_SPRITE_RADIUS = 20
const orbSpriteCache = new Map<string, HTMLCanvasElement>()

const nebulaSpriteCache = new Map<string, HTMLCanvasElement>()
const bumperCoreCache = new Map<string, HTMLCanvasElement>()
const emojiDiscCache = new Map<string, HTMLCanvasElement>()
let acidCloudSpriteCache: HTMLCanvasElement | null = null

let cachedBgKey = ''
let cachedBgGrad: CanvasGradient | null = null

const snakeLayoutScratch: { segs: { x: number; y: number }[]; r: number } = { segs: [], r: 18 }

function pruneMapIfNeeded<K, V>(map: Map<K, V>, maxSize: number) {
  if (map.size <= maxSize) return
  const firstKey = map.keys().next().value
  if (firstKey !== undefined) map.delete(firstKey)
}

function getSegmentSphereStamp(
  cacheKey: string,
  hi: string,
  tone: string,
  rim: string
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const hit = segmentStampCache.get(cacheKey)
  if (hit) return hit

  const off = document.createElement('canvas')
  off.width = SEGMENT_STAMP_SIZE
  off.height = SEGMENT_STAMP_SIZE
  const ox = off.getContext('2d')
  if (!ox) return null

  const r = SEGMENT_STAMP_RADIUS
  const cx = SEGMENT_STAMP_CX
  const cy = SEGMENT_STAMP_CY

  // Ground drop shadow
  ox.beginPath()
  ox.arc(cx + r * 0.18, cy + r * 0.26, r * 1.02, 0, Math.PI * 2)
  ox.fillStyle = 'rgba(3, 7, 18, 0.34)'
  ox.fill()

  // 3-stop sculpted sphere radial gradient
  const grad = ox.createRadialGradient(cx - r * 0.3, cy - r * 0.34, r * 0.1, cx, cy, r)
  grad.addColorStop(0, hi)
  grad.addColorStop(0.32, tone)
  grad.addColorStop(1, rim)
  ox.beginPath()
  ox.arc(cx, cy, r, 0, Math.PI * 2)
  ox.fillStyle = grad
  ox.fill()

  pruneMapIfNeeded(segmentStampCache, 420)
  segmentStampCache.set(cacheKey, off)
  return off
}

function getOrbSprite(color: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const hit = orbSpriteCache.get(color)
  if (hit) return hit

  const off = document.createElement('canvas')
  off.width = ORB_SPRITE_SIZE
  off.height = ORB_SPRITE_SIZE
  const ox = off.getContext('2d')
  if (!ox) return null

  const half = ORB_SPRITE_SIZE / 2
  const r = ORB_SPRITE_RADIUS

  ox.beginPath()
  ox.arc(half, half, r * 2.15, 0, Math.PI * 2)
  ox.fillStyle = `${color}28`
  ox.fill()

  const og = ox.createRadialGradient(half - r * 0.3, half - r * 0.3, 1, half, half, r)
  og.addColorStop(0, '#ffffff')
  og.addColorStop(0.5, color)
  og.addColorStop(1, `${color}cc`)
  ox.beginPath()
  ox.arc(half, half, r, 0, Math.PI * 2)
  ox.fillStyle = og
  ox.fill()

  pruneMapIfNeeded(orbSpriteCache, 64)
  orbSpriteCache.set(color, off)
  return off
}

function getNebulaSprite(color: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const hit = nebulaSpriteCache.get(color)
  if (hit) return hit

  const size = 256
  const half = size / 2
  const off = document.createElement('canvas')
  off.width = size
  off.height = size
  const ox = off.getContext('2d')
  if (!ox) return null

  const ng = ox.createRadialGradient(half, half, 4, half, half, half)
  ng.addColorStop(0, color)
  ng.addColorStop(1, 'rgba(0,0,0,0)')
  ox.fillStyle = ng
  ox.fillRect(0, 0, size, size)

  nebulaSpriteCache.set(color, off)
  return off
}

function getAcidCloudSprite(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  if (acidCloudSpriteCache) return acidCloudSpriteCache

  const size = 256
  const half = size / 2
  const off = document.createElement('canvas')
  off.width = size
  off.height = size
  const ox = off.getContext('2d')
  if (!ox) return null

  const ag = ox.createRadialGradient(half, half, half * 0.15, half, half, half)
  ag.addColorStop(0, 'rgba(132, 204, 22, 0.28)')
  ag.addColorStop(0.65, 'rgba(16, 185, 129, 0.16)')
  ag.addColorStop(1, 'rgba(16, 185, 129, 0)')
  ox.fillStyle = ag
  ox.beginPath()
  ox.arc(half, half, half, 0, Math.PI * 2)
  ox.fill()

  acidCloudSpriteCache = off
  return off
}

function getBumperCoreSprite(color: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const hit = bumperCoreCache.get(color)
  if (hit) return hit

  const size = 128
  const half = size / 2
  const r = 54
  const off = document.createElement('canvas')
  off.width = size
  off.height = size
  const ox = off.getContext('2d')
  if (!ox) return null

  const bgGrad = ox.createRadialGradient(half - r * 0.25, half - r * 0.25, 4, half, half, r)
  bgGrad.addColorStop(0, '#ffffff')
  bgGrad.addColorStop(0.4, color)
  bgGrad.addColorStop(1, '#0f172a')
  ox.beginPath()
  ox.arc(half, half, r, 0, Math.PI * 2)
  ox.fillStyle = bgGrad
  ox.fill()

  ox.font = '32px sans-serif'
  ox.textAlign = 'center'
  ox.textBaseline = 'middle'
  ox.fillText('⚡', half, half)

  pruneMapIfNeeded(bumperCoreCache, 32)
  bumperCoreCache.set(color, off)
  return off
}

function getEmojiDiscSprite(
  key: string,
  fillStyle: string,
  strokeStyle: string,
  lineWidth: number,
  emoji: string,
  emojiFontPx: number
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const hit = emojiDiscCache.get(key)
  if (hit) return hit

  const size = 128
  const half = size / 2
  const r = 52
  const off = document.createElement('canvas')
  off.width = size
  off.height = size
  const ox = off.getContext('2d')
  if (!ox) return null

  ox.beginPath()
  ox.arc(half, half, r, 0, Math.PI * 2)
  ox.fillStyle = fillStyle
  ox.fill()
  ox.lineWidth = lineWidth * (r / 36)
  ox.strokeStyle = strokeStyle
  ox.stroke()

  ox.font = `${Math.round(emojiFontPx * (r / 36))}px sans-serif`
  ox.textAlign = 'center'
  ox.textBaseline = 'middle'
  ox.fillText(emoji, half, half)

  pruneMapIfNeeded(emojiDiscCache, 96)
  emojiDiscCache.set(key, off)
  return off
}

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

const NAMEPLATE_FONT_STACK = '"Plus Jakarta Sans", system-ui, -apple-system, BlinkMacSystemFont, sans-serif'
const NAMEPLATE_LEVEL_FONT = `800 10.5px ${NAMEPLATE_FONT_STACK}`
const NAMEPLATE_TAG_FONT = `800 9px ${NAMEPLATE_FONT_STACK}`
const NAMEPLATE_NAME_FONT = `700 12px ${NAMEPLATE_FONT_STACK}`
const NAMEPLATE_LOCAL_NAME_FONT = `800 12.5px ${NAMEPLATE_FONT_STACK}`
const NAMEPLATE_EMOJI_FONT = '11px sans-serif'

const nameplateTextWidthCache = new Map<string, number>()
let cachedArenaNameMapKey = ''
let cachedArenaNameMap = new Map<string, ResolvedSnakeNameEntry>()

function measureCachedTextWidth(ctx: CanvasRenderingContext2D, font: string, text: string): number {
  const cacheKey = `${font}|${text}`
  const hit = nameplateTextWidthCache.get(cacheKey)
  if (hit !== undefined) return hit
  ctx.font = font
  const width = ctx.measureText(text).width
  pruneMapIfNeeded(nameplateTextWidthCache, 400)
  nameplateTextWidthCache.set(cacheKey, width)
  return width
}

function getArenaShortNameMap(
  localSnake: SnakeEntity,
  remoteSnakes: SnakeEntity[]
): Map<string, ResolvedSnakeNameEntry> {
  let key = `${localSnake.id}:${localSnake.name}`
  for (let i = 0; i < remoteSnakes.length; i++) {
    const rs = remoteSnakes[i]
    if (!rs.alive || rs.isGoldenPinata) continue
    key += `|${rs.id}:${rs.name}`
  }
  if (key === cachedArenaNameMapKey) {
    return cachedArenaNameMap
  }
  const participants: Array<{ id: string; name: string; isBot?: boolean }> = [
    { id: localSnake.id, name: localSnake.name, isBot: localSnake.isBot },
  ]
  for (let i = 0; i < remoteSnakes.length; i++) {
    const rs = remoteSnakes[i]
    if (!rs.alive || rs.isGoldenPinata) continue
    participants.push({ id: rs.id, name: rs.name, isBot: rs.isBot })
  }
  cachedArenaNameMap = resolveSnakeShortNames(participants, 14)
  cachedArenaNameMapKey = key
  return cachedArenaNameMap
}

function drawSnakeNameplate(
  ctx: CanvasRenderingContext2D,
  snake: SnakeEntity,
  headRadius: number,
  camZoom: number,
  resolvedName?: ResolvedSnakeNameEntry
) {
  const parsed = resolvedName ?? (() => {
    const p = parseSnakeParticipantName(snake.name)
    return {
      shortName: p.cleanName,
      cleanName: p.cleanName,
      rawName: snake.name,
      isBot: Boolean(snake.isBot) || p.isBot,
      isClone: p.isClone,
    }
  })()

  const isLocal = Boolean(snake.isLocal)
  const isCrowned = Boolean(snake.isCrownedLeader)
  const isClone = Boolean(snake.isClone || parsed.isClone)
  const isBot = Boolean(parsed.isBot && !isClone)
  const streak = snake.killStreak || 0
  const hasStreak = streak >= 3
  const teamMeta =
    snake.team && (snake.team as SnakeTeamColor) in SNAKE_TEAM_META
      ? SNAKE_TEAM_META[snake.team as SnakeTeamColor]
      : null
  const shortTurma = !teamMeta && snake.turma ? formatSnakeShortTurma(snake.turma, 11) : ''

  // Subtle inverse-zoom compensation so giant snakes zoomed out stay readable
  const labelScale = Math.min(1.38, Math.max(0.95, 1 / Math.pow(Math.max(0.45, camZoom), 0.52)))
  const anchorY = snake.y + headRadius + (isLocal ? 25 : 22) * labelScale

  const pillH = isLocal || isCrowned ? 24 : 22
  const innerPillH = 16
  const padX = 6
  const gap = 5

  const lvlText = `Nv.${snake.level}`
  const lvlPillW = measureCachedTextWidth(ctx, NAMEPLATE_LEVEL_FONT, lvlText) + 10

  const nameFont = isLocal || isCrowned ? NAMEPLATE_LOCAL_NAME_FONT : NAMEPLATE_NAME_FONT
  const nameW = measureCachedTextWidth(ctx, nameFont, parsed.shortName)

  const streakText = hasStreak ? `🔥${streak}` : ''
  const streakPillW = hasStreak
    ? measureCachedTextWidth(ctx, NAMEPLATE_TAG_FONT, streakText) + 8
    : 0

  const botPillW = isBot ? measureCachedTextWidth(ctx, NAMEPLATE_TAG_FONT, 'BOT') + 8 : 0
  const clonePillW = isClone ? measureCachedTextWidth(ctx, NAMEPLATE_TAG_FONT, 'CLONE') + 8 : 0
  const turmaPillW = shortTurma
    ? measureCachedTextWidth(ctx, NAMEPLATE_TAG_FONT, shortTurma) + 9
    : 0

  // Identity marker width: crown / team emoji / glowing skin orb
  const hasCrownIcon = isCrowned
  const hasTeamEmoji = Boolean(teamMeta)
  const hasSkinOrb = !hasCrownIcon && !hasTeamEmoji && !isBot

  let contentW = lvlPillW + gap + nameW
  if (hasCrownIcon) contentW += 12 + gap
  if (hasTeamEmoji) contentW += 12 + gap
  if (hasSkinOrb) contentW += 8 + gap
  if (isBot) contentW += botPillW + gap
  if (hasStreak) contentW += streakPillW + gap
  if (isClone) contentW += gap + clonePillW
  if (shortTurma) contentW += gap + turmaPillW

  const pillW = Math.ceil(contentW + padX * 2)

  ctx.save()
  ctx.translate(snake.x, anchorY)
  ctx.scale(labelScale, labelScale)

  // Soft outer halo for local player, crowned leader, or hot streak (faster than shadowBlur)
  if (isLocal || isCrowned || hasStreak) {
    drawRoundedRectPath(ctx, -pillW / 2 - 2.5, -pillH / 2 - 2.5, pillW + 5, pillH + 5, (pillH + 5) / 2)
    ctx.fillStyle = isCrowned
      ? 'rgba(250, 204, 21, 0.22)'
      : isLocal
        ? 'rgba(34, 211, 238, 0.20)'
        : 'rgba(251, 146, 60, 0.20)'
    ctx.fill()
  }

  // Main dark glassmorphic capsule
  drawRoundedRectPath(ctx, -pillW / 2, -pillH / 2, pillW, pillH, pillH / 2)
  ctx.fillStyle = isLocal ? 'rgba(8, 22, 44, 0.88)' : 'rgba(6, 12, 28, 0.82)'
  ctx.fill()
  ctx.lineWidth = isLocal || isCrowned ? 1.5 : 1.15
  ctx.strokeStyle = isCrowned
    ? 'rgba(250, 204, 21, 0.88)'
    : isLocal
      ? 'rgba(34, 211, 238, 0.85)'
      : hasStreak
        ? 'rgba(251, 146, 60, 0.8)'
        : teamMeta
          ? teamMeta.color
          : 'rgba(148, 163, 184, 0.36)'
  ctx.stroke()

  // Crisp top specular highlight edge
  ctx.beginPath()
  ctx.moveTo(-pillW / 2 + pillH / 2, -pillH / 2 + 1)
  ctx.lineTo(pillW / 2 - pillH / 2, -pillH / 2 + 1)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)'
  ctx.lineWidth = 0.85
  ctx.stroke()

  let cursorX = -pillW / 2 + padX
  ctx.textBaseline = 'middle'

  // 1. Level mini-pill
  drawRoundedRectPath(ctx, cursorX, -innerPillH / 2, lvlPillW, innerPillH, innerPillH / 2)
  if (isLocal || isCrowned) {
    ctx.fillStyle = '#facc15'
    ctx.fill()
    ctx.fillStyle = '#0f172a'
  } else {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.16)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)'
    ctx.lineWidth = 0.9
    ctx.stroke()
    ctx.fillStyle = '#fde047'
  }
  ctx.font = NAMEPLATE_LEVEL_FONT
  ctx.textAlign = 'center'
  ctx.fillText(lvlText, cursorX + lvlPillW / 2, 0.5)
  cursorX += lvlPillW + gap

  // 2. Crown / Team / Skin Orb / BOT marker
  if (hasCrownIcon) {
    ctx.font = NAMEPLATE_EMOJI_FONT
    ctx.textAlign = 'center'
    ctx.fillText('👑', cursorX + 6, 0.5)
    cursorX += 12 + gap
  }
  if (hasTeamEmoji && teamMeta) {
    ctx.font = NAMEPLATE_EMOJI_FONT
    ctx.textAlign = 'center'
    ctx.fillText(teamMeta.emoji, cursorX + 6, 0.5)
    cursorX += 12 + gap
  } else if (hasSkinOrb) {
    const dotCx = cursorX + 4
    ctx.beginPath()
    ctx.arc(dotCx, 0, 3.6, 0, Math.PI * 2)
    ctx.fillStyle = snake.skin.c1
    ctx.fill()
    ctx.strokeStyle = isLocal ? '#ffffff' : 'rgba(255, 255, 255, 0.55)'
    ctx.lineWidth = 0.9
    ctx.stroke()
    cursorX += 8 + gap
  }
  if (isBot) {
    drawRoundedRectPath(ctx, cursorX, -7.5, botPillW, 15, 7.5)
    ctx.fillStyle = 'rgba(148, 163, 184, 0.16)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)'
    ctx.lineWidth = 0.8
    ctx.stroke()
    ctx.font = NAMEPLATE_TAG_FONT
    ctx.fillStyle = '#cbd5e1'
    ctx.textAlign = 'center'
    ctx.fillText('BOT', cursorX + botPillW / 2, 0.5)
    cursorX += botPillW + gap
  }

  // 3. Hot kill-streak badge
  if (hasStreak) {
    drawRoundedRectPath(ctx, cursorX, -7.5, streakPillW, 15, 7.5)
    ctx.fillStyle = 'rgba(249, 115, 22, 0.24)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.6)'
    ctx.lineWidth = 0.85
    ctx.stroke()
    ctx.font = NAMEPLATE_TAG_FONT
    ctx.fillStyle = '#fed7aa'
    ctx.textAlign = 'center'
    ctx.fillText(streakText, cursorX + streakPillW / 2, 0.5)
    cursorX += streakPillW + gap
  }

  // 4. Abbreviated participant name
  ctx.font = nameFont
  ctx.fillStyle = isLocal || isCrowned ? '#ffffff' : '#f1f5f9'
  ctx.textAlign = 'left'
  ctx.fillText(parsed.shortName, cursorX, 0.5)
  cursorX += nameW

  // 5. Clone indicator
  if (isClone) {
    cursorX += gap
    drawRoundedRectPath(ctx, cursorX, -7.5, clonePillW, 15, 7.5)
    ctx.fillStyle = 'rgba(167, 139, 250, 0.22)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(196, 181, 253, 0.45)'
    ctx.lineWidth = 0.8
    ctx.stroke()
    ctx.font = NAMEPLATE_TAG_FONT
    ctx.fillStyle = '#ddd6fe'
    ctx.textAlign = 'center'
    ctx.fillText('CLONE', cursorX + clonePillW / 2, 0.5)
    cursorX += clonePillW
  }

  // 6. Compact Turma micro-pill
  if (shortTurma) {
    cursorX += gap
    drawRoundedRectPath(ctx, cursorX, -7.5, turmaPillW, 15, 7.5)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)'
    ctx.lineWidth = 0.8
    ctx.stroke()
    ctx.font = NAMEPLATE_TAG_FONT
    ctx.fillStyle = '#cbd5e1'
    ctx.textAlign = 'center'
    ctx.fillText(shortTurma, cursorX + turmaPillW / 2, 0.5)
  }

  ctx.restore()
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
    | 'pinataHp'
    | 'pinataMaxHp'
    | 'pinataHitFlashTicks'
    | 'bossSkill'
    | 'bossSkillPhase'
    | 'bossStunTicks'
    | 'killStreak'
    | 'team'
  > & { shieldCharges?: number },
  frame: number,
  boostActive: boolean,
  options?: {
    overrideSegs?: { x: number; y: number }[]
    overrideRadius?: number
    viewBounds?: { minX: number; maxX: number; minY: number; maxY: number }
  }
) {
  const layout = options?.overrideSegs
    ? { segs: options.overrideSegs, r: options.overrideRadius ?? 18 }
    : getSnakeSegments(snake, snakeLayoutScratch)

  const { segs, r: baseR } = layout
  if (segs.length === 0) return

  const viewBounds = options?.viewBounds
  const isGhost = snake.activePower === 'ghost' || Boolean(snake.isClone)
  const isStealth = snake.activePower === 'stealth_cloak'
  const isDominance = snake.activePower === 'dominance'
  const isMidas = snake.activePower === 'midas_touch'
  const isLightningDash = snake.activePower === 'lightning_dash'
  const isFrozen = (snake.frozenTicks || 0) > 0
  const isChronoSlow = (snake.chronoSlowTicks || 0) > 0
  const isShocked = (snake.shockedTicks || 0) > 0
  const isPinata = Boolean(snake.isGoldenPinata)
  const pinataHitFlash = isPinata ? snake.pinataHitFlashTicks || 0 : 0
  const pinataHpRatio = isPinata
    ? Math.max(0, Math.min(1, (snake.pinataHp ?? GOLDEN_PINATA_MAX_HP) / Math.max(1, snake.pinataMaxHp ?? GOLDEN_PINATA_MAX_HP)))
    : 1
  const drawSkin: SnakeSkinDef = isDominance || isMidas || isPinata
    ? SNAKE_SKINS.find(s => s.id === 'imperial_crown') || snake.skin
    : snake.skin

  ctx.save()
  if (pinataHitFlash > 0) {
    ctx.translate(Math.sin(frame * 2.5) * 4, Math.cos(frame * 3.1) * 3)
  }
  if (isStealth) {
    ctx.globalAlpha = 'isLocal' in snake && (snake as SnakeEntity).isLocal ? 0.34 : 0.12
  } else if (isGhost) {
    ctx.globalAlpha = snake.isClone ? 0.54 : 0.45
  }
  if (snake.spawnShieldTicks > 0 && frame % 12 < 5 && !isGhost && !isStealth) {
    ctx.globalAlpha = 0.72
  }

  const traceSmoothSpine = (maxGap: number) => {
    ctx.beginPath()
    ctx.moveTo(segs[0].x, segs[0].y)
    let prev = segs[0]
    for (let i = 1; i < segs.length; i++) {
      const cur = segs[i]
      const dx = cur.x - prev.x
      const dy = cur.y - prev.y
      if (dx * dx + dy * dy > maxGap * maxGap) {
        ctx.moveTo(cur.x, cur.y)
      } else {
        ctx.lineTo(cur.x, cur.y)
      }
      prev = cur
    }
  }

  // Kill-streak fiery bounty aura
  if ((snake.killStreak || 0) >= 3 && segs.length > 2) {
    traceSmoothSpine(baseR * 2.8)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = baseR * 3.3
    ctx.strokeStyle = `rgba(251, 146, 60, ${(0.18 + Math.sin(frame * 0.22) * 0.08).toFixed(2)})`
    ctx.stroke()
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

  // 1. Soft Neon Underglow Spine (Chefão gets dual-layer armored plasma aura!)
  const hasIronShield =
    !isPinata && (snake.activePower === 'shield' || (snake.shieldCharges || 0) > 0)
  if (segs.length > 2) {
    if (hasIronShield) {
      // Escudo: Borda de ferro brilhante em volta de toda a cobra!
      const gleam = 0.5 + 0.5 * Math.sin(frame * 0.22)
      traceSmoothSpine(baseR * 2.8)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = baseR * 2.86
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)'
      ctx.stroke()

      traceSmoothSpine(baseR * 2.8)
      ctx.lineWidth = baseR * 2.66
      ctx.strokeStyle = '#94a3b8'
      ctx.stroke()

      traceSmoothSpine(baseR * 2.8)
      ctx.lineWidth = baseR * 2.42
      ctx.strokeStyle = gleam > 0.5 ? '#f8fafc' : '#cbd5e1'
      ctx.stroke()

      traceSmoothSpine(baseR * 2.8)
      ctx.lineWidth = baseR * 2.18
      ctx.strokeStyle = `rgba(56, 189, 248, ${(0.32 + gleam * 0.3).toFixed(2)})`
      ctx.stroke()
    }
    if (isPinata) {
      const auraPulse = 0.5 + 0.5 * Math.sin(frame * 0.18)
      const bossAuraColor =
        pinataHitFlash > 0
          ? 'rgba(255, 255, 255, 0.55)'
          : pinataHpRatio <= 0.35
            ? `rgba(244, 63, 94, ${(0.28 + auraPulse * 0.18).toFixed(2)})`
            : `rgba(250, 204, 21, ${(0.24 + auraPulse * 0.16).toFixed(2)})`
      traceSmoothSpine(baseR * 2.8)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = baseR * 3.65
      ctx.strokeStyle = bossAuraColor
      ctx.stroke()

      traceSmoothSpine(baseR * 2.8)
      ctx.lineWidth = baseR * 1.45
      ctx.strokeStyle = pinataHpRatio <= 0.35 ? 'rgba(251, 146, 60, 0.45)' : 'rgba(56, 189, 248, 0.32)'
      ctx.stroke()
    } else {
      traceSmoothSpine(baseR * 2.8)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = baseR * (boostActive ? 2.95 : 2.38)
      ctx.strokeStyle = isFrozen
        ? 'rgba(125, 211, 252, 0.22)'
        : isShocked
          ? 'rgba(253, 224, 71, 0.42)'
          : isLightningDash
            ? 'rgba(56, 189, 248, 0.44)'
            : isChronoSlow
              ? 'rgba(34, 211, 238, 0.28)'
              : isMidas
                ? 'rgba(254, 240, 138, 0.44)'
                : teamGlow
                  ? `${teamGlow}35`
                  : `${drawSkin.c1}${boostActive ? '4c' : '22'}`
      ctx.stroke()
    }
  }

  const prismPhase = boostActive ? Math.floor(frame / 3) : 0
  const wavePhase = boostActive ? frame * 0.38 : frame * 0.05
  const pattern = drawSkin.pattern

  // 2. Sculpted Overlapping 3D Spheres + Tapered Tail + Gulp Wave (pre-baked sprite blitting)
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
    if (
      viewBounds &&
      (s.x + sr * 1.5 < viewBounds.minX ||
        s.x - sr * 1.5 > viewBounds.maxX ||
        s.y + sr * 1.5 < viewBounds.minY ||
        s.y - sr * 1.5 > viewBounds.maxY)
    ) {
      continue
    }

    if (isPinata) {
      // Ultra-modern Cyber-Boss Exo-Armor Plates, Swept-Back Fins & Plasma Core
      const prevSeg = i > 0 ? segs[i - 1] : null
      const segAng = prevSeg
        ? Math.atan2(prevSeg.y - s.y, prevSeg.x - s.x)
        : snake.angle
      const coreColor =
        pinataHitFlash > 0
          ? '#ffffff'
          : pinataHpRatio <= 0.35
            ? '#fb7185'
            : pinataHpRatio <= 0.65
              ? '#fb923c'
              : '#facc15'
      const accentColor = pinataHpRatio <= 0.35 ? '#fde047' : '#38bdf8'
      const corePulse = 0.5 + 0.5 * Math.sin(frame * 0.22 - i * 0.45)

      ctx.save()
      ctx.translate(s.x, s.y)
      ctx.rotate(segAng)

      // Tail plasma exhaust jet on final segment
      if (i === segs.length - 1) {
        const flameLen = sr * (1.7 + corePulse * 0.9)
        ctx.beginPath()
        ctx.moveTo(-sr * 0.5, -sr * 0.42)
        ctx.lineTo(-sr * 0.5 - flameLen, 0)
        ctx.lineTo(-sr * 0.5, sr * 0.42)
        ctx.closePath()
        ctx.fillStyle = `${accentColor}aa`
        ctx.fill()
      }

      // Swept-back cyber thruster fins on alternating armor plates
      if (i > 0 && i < segs.length - 1 && i % 2 === 0) {
        const finSpan = sr * (1.46 + corePulse * 0.14)
        ;[-1, 1].forEach(side => {
          ctx.beginPath()
          ctx.moveTo(sr * 0.45, side * sr * 0.55)
          ctx.lineTo(-sr * 0.48, side * finSpan)
          ctx.lineTo(-sr * 0.92, side * sr * 0.78)
          ctx.lineTo(-sr * 0.35, side * sr * 0.45)
          ctx.closePath()
          ctx.fillStyle = '#0f172a'
          ctx.fill()
          ctx.lineWidth = Math.max(1.5, sr * 0.1)
          ctx.strokeStyle = coreColor
          ctx.stroke()
        })
      }

      // Octagonal / Chamfered Titanium-Obsidian Armor Plate
      const ar = sr * 1.06
      ctx.beginPath()
      ctx.moveTo(ar * 0.95, -ar * 0.42)
      ctx.lineTo(ar * 0.42, -ar * 0.96)
      ctx.lineTo(-ar * 0.62, -ar * 0.86)
      ctx.lineTo(-ar * 0.95, 0)
      ctx.lineTo(-ar * 0.62, ar * 0.86)
      ctx.lineTo(ar * 0.42, ar * 0.96)
      ctx.lineTo(ar * 0.95, ar * 0.42)
      ctx.closePath()
      ctx.fillStyle = pinataHitFlash > 0 ? '#fef9c3' : i % 2 === 0 ? '#0b1120' : '#1e1b4b'
      ctx.fill()
      ctx.lineWidth = Math.max(2, sr * 0.14)
      ctx.strokeStyle = coreColor
      ctx.stroke()

      // Glowing Dorsal Plasma Core Diamond
      const dSize = ar * (0.42 + corePulse * 0.12)
      ctx.beginPath()
      ctx.moveTo(dSize, 0)
      ctx.lineTo(0, dSize * 0.74)
      ctx.lineTo(-dSize, 0)
      ctx.lineTo(0, -dSize * 0.74)
      ctx.closePath()
      ctx.fillStyle = i % 3 === 0 ? accentColor : coreColor
      ctx.fill()

      ctx.restore()
      continue
    }

    let stamp: HTMLCanvasElement | null = null
    if (isFrozen) {
      stamp = getSegmentSphereStamp('frozen', '#f0f9ff', '#7dd3fc', '#0369a1')
    } else if (pattern === 'prism') {
      const pIdx = (i + prismPhase) % PRISM_PALETTE.length
      stamp = getSegmentSphereStamp(
        `prism:${drawSkin.id}:${pIdx}`,
        drawSkin.hi,
        PRISM_PALETTE[pIdx],
        drawSkin.rim
      )
    } else {
      const waveT = 0.5 + 0.5 * Math.sin(i * 0.35 - wavePhase)
      const bucket = Math.round(waveT * 15)
      stamp = getSegmentSphereStamp(
        `${drawSkin.id}:${bucket}`,
        drawSkin.hi,
        lerpColor(drawSkin.c1, drawSkin.c2, bucket / 15),
        drawSkin.rim
      )
    }

    if (stamp) {
      const scale = sr / SEGMENT_STAMP_RADIUS
      const drawSize = SEGMENT_STAMP_SIZE * scale
      ctx.drawImage(
        stamp,
        s.x - SEGMENT_STAMP_CX * scale,
        s.y - SEGMENT_STAMP_CY * scale,
        drawSize,
        drawSize
      )
    } else {
      ctx.beginPath()
      ctx.arc(s.x + sr * 0.18, s.y + sr * 0.26, sr * 1.02, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(3, 7, 18, 0.34)'
      ctx.fill()

      let bodyTone: string
      if (isFrozen) {
        bodyTone = '#7dd3fc'
      } else if (pattern === 'prism') {
        bodyTone = PRISM_PALETTE[(i + prismPhase) % PRISM_PALETTE.length]
      } else {
        const waveT = 0.5 + 0.5 * Math.sin(i * 0.35 - wavePhase)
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
    }

    // Dorsal Skin Patterns (static + live frame-animated patterns!)
    if (i > 1 && i < segs.length - 2) {
      if ((pattern === 'chevron' || pattern === 'flame') && i % 3 === 0) {
        const pulse = pattern === 'flame' ? 0.38 + 0.1 * Math.sin(frame * 0.18 + i) : 0.44
        ctx.beginPath()
        ctx.arc(s.x, s.y, sr * pulse, 0, Math.PI * 2)
        ctx.fillStyle = `${drawSkin.c3}cc`
        ctx.fill()
      } else if (pattern === 'stars' && i % 4 === 0) {
        const twinkle = 0.65 + 0.35 * Math.sin(frame * 0.14 + i * 1.7)
        const prevAlpha = ctx.globalAlpha
        ctx.globalAlpha = prevAlpha * twinkle
        ctx.beginPath()
        ctx.arc(s.x + Math.sin(i) * sr * 0.3, s.y + Math.cos(i) * sr * 0.3, sr * 0.2, 0, Math.PI * 2)
        ctx.fillStyle = '#ffffff'
        ctx.fill()
        ctx.globalAlpha = prevAlpha
      } else if (pattern === 'stripe' && i % 2 === 0) {
        ctx.beginPath()
        ctx.arc(s.x, s.y, sr * 0.52, 0, Math.PI * 2)
        ctx.fillStyle = `${drawSkin.c3}66`
        ctx.fill()
      } else if (pattern === 'circuit' && i % 3 === 0) {
        ctx.beginPath()
        ctx.arc(s.x, s.y, sr * 0.58, 0, Math.PI * 2)
        ctx.strokeStyle = `${drawSkin.c3}aa`
        ctx.lineWidth = Math.max(1.5, sr * 0.1)
        ctx.stroke()
      } else if (pattern === 'scales' && i % 2 === 0) {
        ctx.beginPath()
        ctx.arc(s.x, s.y, sr * 0.72, -0.8, 0.8)
        ctx.strokeStyle = `${drawSkin.c3}88`
        ctx.lineWidth = Math.max(1.4, sr * 0.09)
        ctx.stroke()
      } else if (pattern === 'aurora_wave') {
        const wave = 0.5 + 0.5 * Math.sin(i * 0.52 - frame * (boostActive ? 0.28 : 0.11))
        if (wave > 0.35) {
          ctx.beginPath()
          ctx.arc(s.x, s.y, sr * (0.35 + wave * 0.35), 0, Math.PI * 2)
          ctx.fillStyle = `${drawSkin.c3}${Math.round(wave * 170).toString(16).padStart(2, '0')}`
          ctx.fill()
        }
      } else if (pattern === 'cyber_pulse') {
        const pulseWave = ((frame * (boostActive ? 0.42 : 0.2) - i) % 7 + 7) % 7
        if (pulseWave < 1.8) {
          const intensity = 1 - pulseWave / 1.8
          ctx.beginPath()
          ctx.arc(s.x, s.y, sr * 0.78, 0, Math.PI * 2)
          ctx.strokeStyle = drawSkin.c3
          ctx.lineWidth = Math.max(1.8, sr * 0.16 * intensity)
          ctx.stroke()
        }
      } else if (pattern === 'matrix_rain' && i % 2 === 0) {
        const bitOn = Math.sin(frame * 0.16 + i * 2.1) > -0.2
        if (bitOn) {
          ctx.fillStyle = `${drawSkin.c3}cc`
          const bw = sr * 0.24
          const bh = sr * 0.58
          ctx.fillRect(s.x - bw * 0.5, s.y - bh * 0.5, bw, bh)
        }
      } else if (pattern === 'plasma_core' && i % 3 === 0) {
        const orbA = frame * 0.12 + i
        ctx.beginPath()
        ctx.arc(s.x, s.y, sr * 0.34, 0, Math.PI * 2)
        ctx.fillStyle = `${drawSkin.c3}dd`
        ctx.fill()
        ctx.beginPath()
        ctx.arc(s.x + Math.cos(orbA) * sr * 0.62, s.y + Math.sin(orbA) * sr * 0.62, sr * 0.16, 0, Math.PI * 2)
        ctx.fillStyle = '#ffffff'
        ctx.fill()
      } else if (pattern === 'diamond_holo' && i % 2 === 0) {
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
      } else if (pattern === 'lava_crack') {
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

  // 2B. Energized Chicote Elétrico Trail & Electrocuted Rival Crackling Arcs
  if ((isLightningDash || isShocked) && segs.length > 2) {
    const arcStep = Math.max(2, Math.floor(segs.length / 10))
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    // Jagged plasma ribbon connecting segments along spine/tail
    ctx.beginPath()
    let started = false
    for (let i = 0; i < segs.length; i += arcStep) {
      const s = segs[i]
      if (
        viewBounds &&
        (s.x < viewBounds.minX - 40 ||
          s.x > viewBounds.maxX + 40 ||
          s.y < viewBounds.minY - 40 ||
          s.y > viewBounds.maxY + 40)
      ) {
        started = false
        continue
      }
      const jitterAmt = baseR * (isShocked ? 1.15 : 0.85)
      const jx = Math.sin(frame * 1.45 + i * 2.1) * jitterAmt
      const jy = Math.cos(frame * 1.65 + i * 1.7) * jitterAmt
      if (!started) {
        ctx.moveTo(s.x + jx, s.y + jy)
        started = true
      } else {
        ctx.lineTo(s.x + jx, s.y + jy)
      }
    }
    if (started) {
      ctx.strokeStyle = isShocked ? 'rgba(56, 189, 248, 0.72)' : 'rgba(56, 189, 248, 0.65)'
      ctx.lineWidth = Math.max(3.5, baseR * 0.28)
      ctx.stroke()

      ctx.strokeStyle = isShocked ? '#fde047' : '#fef08a'
      ctx.lineWidth = Math.max(1.8, baseR * 0.14)
      ctx.stroke()
    }

    // Secondary crackling forks around shocked victim head & tail
    if (isShocked) {
      for (let bi = 0; bi < 4; bi++) {
        const ang = frame * 0.28 + (bi * Math.PI) / 2
        const innerR = baseR * 0.9
        const midR = baseR * 1.55
        const outerR = baseR * 2.15
        const midOff = Math.sin(frame * 0.9 + bi * 2.3) * 0.35
        ctx.beginPath()
        ctx.moveTo(snake.x + Math.cos(ang) * innerR, snake.y + Math.sin(ang) * innerR)
        ctx.lineTo(snake.x + Math.cos(ang + midOff) * midR, snake.y + Math.sin(ang + midOff) * midR)
        ctx.lineTo(snake.x + Math.cos(ang - midOff * 0.6) * outerR, snake.y + Math.sin(ang - midOff * 0.6) * outerR)
        ctx.strokeStyle = bi % 2 === 0 ? '#fde047' : '#ffffff'
        ctx.lineWidth = 2.2
        ctx.stroke()
      }
    }
    ctx.restore()
  }

  // 3. Customizable Head / Character (or Dedicated Ultra-Modern Boss Dreadnought Head!)
  const headR = baseR * 1.13
  if (
    !viewBounds ||
    (snake.x + headR * 2.8 >= viewBounds.minX &&
      snake.x - headR * 2.8 <= viewBounds.maxX &&
      snake.y + headR * 2.8 >= viewBounds.minY &&
      snake.y - headR * 2.8 <= viewBounds.maxY)
  ) {
    if (isPinata) {
      drawBossSnakeHead(ctx, snake, headR * 1.24, frame, pinataHpRatio, pinataHitFlash)
    } else {
      drawSnakeCharacterHead(ctx, snake, headR, frame, boostActive)
    }
  }
  ctx.restore()
}

function drawBossSnakeHead(
  ctx: CanvasRenderingContext2D,
  snake: Pick<SnakeEntity, 'x' | 'y' | 'angle' | 'targetAngle'>,
  hr: number,
  frame: number,
  hpRatio: number,
  hitFlash: number
) {
  const pulse = 0.5 + 0.5 * Math.sin(frame * (hpRatio <= 0.4 ? 0.34 : 0.18))
  const coreColor =
    hitFlash > 0 ? '#ffffff' : hpRatio <= 0.35 ? '#fb7185' : hpRatio <= 0.65 ? '#fb923c' : '#facc15'
  const visorColor = hpRatio <= 0.35 ? '#f43f5e' : '#38bdf8'

  ctx.save()
  ctx.translate(snake.x, snake.y)

  // Outer dashed target ring + counter-rotating 4-bracket cyber lock-on reticle
  ctx.save()
  ctx.beginPath()
  ctx.arc(0, 0, hr * (1.46 + pulse * 0.14), 0, Math.PI * 2)
  ctx.setLineDash([8, 6])
  ctx.lineDashOffset = -frame * 1.6
  ctx.lineWidth = hitFlash > 0 ? 3.8 : 2.4
  ctx.strokeStyle = coreColor
  ctx.stroke()
  ctx.setLineDash([])

  ctx.rotate(frame * 0.03)
  const lockR = hr * 1.24
  ctx.strokeStyle = visorColor
  ctx.lineWidth = 2.4
  for (let qi = 0; qi < 4; qi++) {
    const a = (qi * Math.PI) / 2 + Math.PI / 4
    ctx.beginPath()
    ctx.arc(0, 0, lockR, a - 0.22, a + 0.22)
    ctx.stroke()
  }
  ctx.restore()

  // Oriented Boss Dreadnought Chassis
  ctx.save()
  ctx.rotate(snake.angle)

  // Twin swept-back cyber-horns / mandible blades
  ;[-1, 1].forEach(side => {
    ctx.beginPath()
    ctx.moveTo(hr * 0.15, side * hr * 0.72)
    ctx.lineTo(-hr * 1.28, side * hr * 1.38)
    ctx.lineTo(-hr * 0.78, side * hr * 0.62)
    ctx.closePath()
    ctx.fillStyle = '#0f172a'
    ctx.fill()
    ctx.lineWidth = 2.2
    ctx.strokeStyle = coreColor
    ctx.stroke()

    // Glowing blade edge highlight
    ctx.beginPath()
    ctx.moveTo(hr * 0.05, side * hr * 0.78)
    ctx.lineTo(-hr * 1.18, side * hr * 1.3)
    ctx.strokeStyle = visorColor
    ctx.lineWidth = 1.6
    ctx.stroke()
  })

  // Armored angular dreadnought hull
  ctx.beginPath()
  ctx.moveTo(hr * 1.18, 0)
  ctx.lineTo(hr * 0.56, -hr * 0.88)
  ctx.lineTo(-hr * 0.58, -hr * 0.96)
  ctx.lineTo(-hr * 1.02, -hr * 0.44)
  ctx.lineTo(-hr * 1.02, hr * 0.44)
  ctx.lineTo(-hr * 0.58, hr * 0.96)
  ctx.lineTo(hr * 0.56, hr * 0.88)
  ctx.closePath()
  ctx.fillStyle = hitFlash > 0 ? '#fef08a' : '#090d1a'
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = coreColor
  ctx.stroke()

  // Inner metallic forehead shield bevel
  ctx.beginPath()
  ctx.moveTo(hr * 0.86, 0)
  ctx.lineTo(hr * 0.25, -hr * 0.56)
  ctx.lineTo(-hr * 0.48, -hr * 0.48)
  ctx.lineTo(-hr * 0.48, hr * 0.48)
  ctx.lineTo(hr * 0.25, hr * 0.56)
  ctx.closePath()
  ctx.fillStyle = '#1e1b4b'
  ctx.fill()
  ctx.lineWidth = 1.6
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)'
  ctx.stroke()

  // Hyper-Visor Slit with animated scanning core
  ctx.beginPath()
  ctx.moveTo(hr * 0.72, -hr * 0.46)
  ctx.lineTo(hr * 0.95, 0)
  ctx.lineTo(hr * 0.72, hr * 0.46)
  ctx.lineTo(hr * 0.42, hr * 0.34)
  ctx.lineTo(hr * 0.54, 0)
  ctx.lineTo(hr * 0.42, -hr * 0.34)
  ctx.closePath()
  ctx.fillStyle = visorColor
  ctx.fill()

  const scanY = Math.sin(frame * 0.2) * hr * 0.24
  ctx.beginPath()
  ctx.arc(hr * 0.68, scanY, hr * 0.14, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()

  // Forehead Reactor Gem
  ctx.beginPath()
  ctx.arc(-hr * 0.08, 0, hr * (0.24 + pulse * 0.05), 0, Math.PI * 2)
  ctx.fillStyle = coreColor
  ctx.fill()
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 1.4
  ctx.stroke()
  ctx.restore()

  // Floating Cyber-Crown Hologram above Boss Head
  const crownHover = Math.sin(frame * 0.14) * hr * 0.1
  ctx.save()
  ctx.translate(0, -hr * 1.18 + crownHover)
  ctx.beginPath()
  ctx.moveTo(-hr * 0.56, hr * 0.2)
  ctx.lineTo(-hr * 0.64, -hr * 0.28)
  ctx.lineTo(-hr * 0.22, -hr * 0.02)
  ctx.lineTo(0, -hr * 0.5)
  ctx.lineTo(hr * 0.22, -hr * 0.02)
  ctx.lineTo(hr * 0.64, -hr * 0.28)
  ctx.lineTo(hr * 0.56, hr * 0.2)
  ctx.closePath()
  ctx.fillStyle = coreColor
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = '#ffffff'
  ctx.stroke()
  ctx.restore()

  // Impact Flash + Orbiting Stars when hit
  if (hitFlash > 0) {
    const flashAlpha = Math.min(0.75, hitFlash / 14)
    ctx.beginPath()
    ctx.arc(0, 0, hr * 1.35, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(255, 255, 255, ${(flashAlpha * 0.55).toFixed(2)})`
    ctx.fill()

    for (let si = 0; si < 3; si++) {
      const sa = frame * 0.28 + (si * Math.PI * 2) / 3
      const sx = Math.cos(sa) * hr * 1.68
      const sy = Math.sin(sa) * hr * 1.68
      ctx.font = `bold ${Math.round(hr * 0.7)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#fef08a'
      ctx.fillText('★', sx, sy)
    }
  }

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
  thunderZones?: SnakeBossThunderZone[]
  vampireBeams?: SnakeVampireBeam[]
  wormholes?: SnakeWormhole[]
  polarityRepelZones?: SnakePolarityRepelZone[]
  shockwaveRings?: SnakeShockwaveRing[]
  floatingTexts?: SnakeFloatingText[]
  weatherId?: SnakeArenaWeatherId
  arenaEvents?: SnakeArenaEventsState | null
  particles: SnakeParticle[]
  screenParticles: SnakeParticle[]
  localBoosting: boolean
  showRivalCompass?: boolean
  touchSteer?: TouchSteerState | null
  powerEffects?: Partial<import('./snakeArenaConfig').SnakePowerEffectsConfig> | null
  megaCoreMassValue?: number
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
    thunderZones = [],
    vampireBeams = [],
    wormholes = [],
    polarityRepelZones = [],
    shockwaveRings = [],
    floatingTexts = [],
    weatherId = 'normal',
    arenaEvents = null,
    particles,
    screenParticles,
    localBoosting,
    showRivalCompass = false,
    touchSteer = null,
    powerEffects = null,
    megaCoreMassValue = 60,
  } = params

  // 1. Ultra-modern faded gradient + drifting parallax nebulas (cached offscreen sprites)
  const isBlackout = weatherId === 'blackout_neon'
  const bgKey = `${VW}:${VH}:${isBlackout ? 1 : 0}`
  if (!cachedBgGrad || cachedBgKey !== bgKey) {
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
    cachedBgGrad = bg
    cachedBgKey = bgKey
  }
  ctx.fillStyle = cachedBgGrad
  ctx.fillRect(0, 0, VW, VH)

  const nebulas = [
    { x: VW * 0.25 - camX * 0.06, y: VH * 0.25 - camY * 0.06, r: 380, c: 'rgba(56, 189, 248, 0.11)' },
    { x: VW * 0.78 - camX * 0.05, y: VH * 0.72 - camY * 0.05, r: 420, c: 'rgba(139, 92, 246, 0.12)' },
    { x: VW * 0.52 - camX * 0.04, y: VH * 0.18 - camY * 0.04, r: 300, c: 'rgba(16, 185, 129, 0.07)' },
  ]
  for (const n of nebulas) {
    const sprite = getNebulaSprite(n.c)
    if (sprite) {
      ctx.drawImage(sprite, n.x - n.r, n.y - n.r, n.r * 2, n.r * 2)
    } else {
      const ng = ctx.createRadialGradient(n.x, n.y, 10, n.x, n.y, n.r)
      ng.addColorStop(0, n.c)
      ng.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = ng
      ctx.fillRect(0, 0, VW, VH)
    }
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

  if (arenaEvents) {
    drawArenaEventsFloorLayer({
      ctx,
      camX,
      camY,
      camZoom,
      viewWidth: VW,
      viewHeight: VH,
      frame,
      worldRadius,
      events: arenaEvents,
      localSnake,
    })
  }

  // Linked Spatial Portals (Wormholes) for Portal Master maneuvers
  for (const wh of wormholes) {
    if (Math.abs(wh.x - camX) > (VW * 0.5) / camZoom + wh.r + 160 || Math.abs(wh.y - camY) > (VH * 0.5) / camZoom + wh.r + 160) {
      continue
    }
    ctx.save()
    ctx.translate(wh.x, wh.y)
    const pGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, wh.r + 22)
    pGrad.addColorStop(0, '#020617')
    pGrad.addColorStop(0.45, `${wh.color}88`)
    pGrad.addColorStop(0.8, `${wh.color}28`)
    pGrad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.beginPath()
    ctx.arc(0, 0, wh.r + 22, 0, Math.PI * 2)
    ctx.fillStyle = pGrad
    ctx.fill()

    // Counter-rotating portal event horizon rings
    for (let ring = 0; ring < 2; ring++) {
      ctx.save()
      ctx.rotate((ring === 0 ? 1 : -1.4) * frame * 0.05 + wh.phase)
      ctx.beginPath()
      ctx.arc(0, 0, wh.r - ring * 11, 0, Math.PI * 2)
      ctx.setLineDash([14, 9])
      ctx.lineWidth = ring === 0 ? 3.5 : 2.5
      ctx.strokeStyle = ring === 0 ? wh.color : '#ffffff'
      ctx.stroke()
      ctx.restore()
    }

    ctx.font = '22px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('🌀', 0, 0)
    ctx.font = 'bold 11px sans-serif'
    ctx.fillStyle = wh.color
    ctx.fillText('PORTAL ESPACIAL', 0, wh.r + 20)
    ctx.restore()
  }

  // Under-Snake Area Power Fields (Black Hole Black/Purple Void, Hurricane Vortex, Reverse Polarity)
  if (localSnake.alive) {
    drawSnakeUnderlayPowerVfx(ctx, localSnake, frame, false, powerEffects)
  }
  for (const rs of remoteSnakes) {
    if (!rs.alive) continue
    drawSnakeUnderlayPowerVfx(ctx, rs, frame, true, powerEffects)
  }

  // Active Reverse Polarity Repulsion Bubbles around affected enemies
  for (const rz of polarityRepelZones) {
    if (Math.abs(rz.x - camX) > (VW * 0.5) / camZoom + rz.r + 120 || Math.abs(rz.y - camY) > (VH * 0.5) / camZoom + rz.r + 120) {
      continue
    }
    ctx.save()
    // 1. Repulsion field dome fill (rose core -> electric sky barrier)
    const rzGrad = ctx.createRadialGradient(rz.x, rz.y, 12, rz.x, rz.y, rz.r)
    rzGrad.addColorStop(0, 'rgba(251, 113, 133, 0.2)')
    rzGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.1)')
    rzGrad.addColorStop(0.92, 'rgba(251, 113, 133, 0.26)')
    rzGrad.addColorStop(1, 'rgba(56, 189, 248, 0)')
    ctx.beginPath()
    ctx.arc(rz.x, rz.y, rz.r, 0, Math.PI * 2)
    ctx.fillStyle = rzGrad
    ctx.fill()

    // 2. Dual counter-rotating electromagnetic boundary rings
    ctx.setLineDash([14, 9])
    ctx.lineDashOffset = -frame * 3.4
    ctx.lineWidth = 2.8
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.85)'
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(rz.x, rz.y, rz.r * 0.86, 0, Math.PI * 2)
    ctx.setLineDash([10, 12])
    ctx.lineDashOffset = frame * 2.8
    ctx.lineWidth = 2.2
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)'
    ctx.stroke()
    ctx.setLineDash([])

    // 3. Staggered outward repulsion pulse waves
    for (let wi = 0; wi < 3; wi++) {
      const waveP = (frame * 0.038 + wi / 3) % 1
      const wr = 18 + (rz.r - 18) * (1 - Math.pow(1 - waveP, 1.8))
      const wAlpha = Math.max(0, (1 - waveP) * 0.78)
      ctx.beginPath()
      ctx.arc(rz.x, rz.y, wr, 0, Math.PI * 2)
      ctx.strokeStyle = wi % 2 === 0 ? `rgba(56, 189, 248, ${wAlpha.toFixed(2)})` : `rgba(251, 113, 133, ${wAlpha.toFixed(2)})`
      ctx.lineWidth = 2.6 - waveP * 1.2
      ctx.stroke()
    }

    // 4. Outward repulsion chevrons around enemy perimeter (clearly shows food being pushed away)
    for (let ci = 0; ci < 8; ci++) {
      const cPulse = (frame * 0.042 + ci * 0.125) % 1
      const cAng = (ci * Math.PI * 2) / 8 + frame * 0.03
      const cDist = rz.r * (0.72 + cPulse * 0.28)
      const cAlpha = Math.sin(cPulse * Math.PI) * 0.88
      ctx.save()
      ctx.translate(rz.x, rz.y)
      ctx.rotate(cAng)
      ctx.translate(cDist, 0)
      ctx.beginPath()
      ctx.moveTo(-6, -8)
      ctx.lineTo(6, 0)
      ctx.lineTo(-6, 8)
      ctx.strokeStyle = ci % 2 === 0 ? `rgba(224, 242, 254, ${cAlpha.toFixed(2)})` : `rgba(254, 205, 211, ${cAlpha.toFixed(2)})`
      ctx.lineWidth = 2.4
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.stroke()
      ctx.restore()
    }

    // 5. Twin crackling electromagnetic tether arcs from caster -> affected enemy + traveling pulses
    const mx1 = (rz.casterX + rz.x) * 0.5 + Math.sin(frame * 0.34) * 26
    const my1 = (rz.casterY + rz.y) * 0.5 + Math.cos(frame * 0.34) * 26
    const mx2 = (rz.casterX + rz.x) * 0.5 - Math.cos(frame * 0.29) * 24
    const my2 = (rz.casterY + rz.y) * 0.5 + Math.sin(frame * 0.29) * 24

    ctx.beginPath()
    ctx.moveTo(rz.casterX, rz.casterY)
    ctx.quadraticCurveTo(mx1, my1, rz.x, rz.y)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)'
    ctx.lineWidth = 3.2
    ctx.stroke()

    ctx.beginPath()
    ctx.moveTo(rz.casterX, rz.casterY)
    ctx.quadraticCurveTo(mx2, my2, rz.x, rz.y)
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.62)'
    ctx.lineWidth = 2
    ctx.setLineDash([10, 8])
    ctx.lineDashOffset = -frame * 4.5
    ctx.stroke()
    ctx.setLineDash([])

    // Traveling magnetic polarity pulses along tether
    for (let pi = 0; pi < 3; pi++) {
      const t = (frame * 0.045 + pi / 3) % 1
      const omt = 1 - t
      const px = omt * omt * rz.casterX + 2 * omt * t * mx1 + t * t * rz.x
      const py = omt * omt * rz.casterY + 2 * omt * t * my1 + t * t * rz.y
      ctx.beginPath()
      ctx.arc(px, py, 4.4, 0, Math.PI * 2)
      ctx.fillStyle = pi % 2 === 0 ? '#e0f2fe' : '#fda4af'
      ctx.fill()
    }
    ctx.restore()
  }

  const viewHalfW = (VW * 0.5) / camZoom + 180
  const viewHalfH = (VH * 0.5) / camZoom + 180
  const viewBounds = {
    minX: camX - viewHalfW,
    maxX: camX + viewHalfW,
    minY: camY - viewHalfH,
    maxY: camY + viewHalfH,
  }

  // Hyper-Turbo Energy Lanes
  for (const lane of hyperLanes) {
    const laneMinX = Math.min(lane.x1, lane.x2) - lane.width
    const laneMaxX = Math.max(lane.x1, lane.x2) + lane.width
    const laneMinY = Math.min(lane.y1, lane.y2) - lane.width
    const laneMaxY = Math.max(lane.y1, lane.y2) + lane.width
    if (
      laneMaxX < viewBounds.minX ||
      laneMinX > viewBounds.maxX ||
      laneMaxY < viewBounds.minY ||
      laneMinY > viewBounds.maxY
    ) {
      continue
    }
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
  const acidSprite = getAcidCloudSprite()
  for (const ac of acidClouds) {
    if (Math.abs(ac.x - camX) > viewHalfW + ac.r || Math.abs(ac.y - camY) > viewHalfH + ac.r) continue
    const pulseR = ac.r + Math.sin(frame * 0.06 + ac.phase) * 10
    if (acidSprite) {
      ctx.drawImage(acidSprite, ac.x - pulseR, ac.y - pulseR, pulseR * 2, pulseR * 2)
    } else {
      const ag = ctx.createRadialGradient(ac.x, ac.y, pulseR * 0.15, ac.x, ac.y, pulseR)
      ag.addColorStop(0, 'rgba(132, 204, 22, 0.28)')
      ag.addColorStop(0.65, 'rgba(16, 185, 129, 0.16)')
      ag.addColorStop(1, 'rgba(16, 185, 129, 0)')
      ctx.beginPath()
      ctx.arc(ac.x, ac.y, pulseR, 0, Math.PI * 2)
      ctx.fillStyle = ag
      ctx.fill()
    }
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
    const bumperCore = getBumperCoreSprite(bp.color)
    if (bumperCore) {
      const ds = (br / 54) * 128
      ctx.drawImage(bumperCore, bp.x - ds * 0.5, bp.y - ds * 0.5, ds, ds)
      ctx.beginPath()
      ctx.arc(bp.x, bp.y, br, 0, Math.PI * 2)
      ctx.lineWidth = 3.5
      ctx.strokeStyle = bp.pulseTicks > 0 ? '#ffffff' : bp.color
      ctx.stroke()
    } else {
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

  // Trail Bombs (including Golden Piñata Boss Spark Bombs!)
  for (const tb of trailBombs) {
    if (Math.abs(tb.x - camX) > viewHalfW || Math.abs(tb.y - camY) > viewHalfH) continue
    const pulse = tb.r + Math.sin(frame * 0.24 + tb.phase) * 3
    if (tb.isBossBomb) {
      const spin = frame * 0.08 + tb.phase
      ctx.save()
      ctx.beginPath()
      ctx.arc(tb.x, tb.y, pulse + 16, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(250, 204, 21, 0.22)'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(tb.x, tb.y, pulse + 10, 0, Math.PI * 2)
      ctx.setLineDash([7, 6])
      ctx.lineDashOffset = -frame * 1.4
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.85)'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.setLineDash([])
      ctx.beginPath()
      ctx.arc(tb.x, tb.y, pulse, 0, Math.PI * 2)
      ctx.fillStyle = '#241034'
      ctx.fill()
      ctx.lineWidth = 3
      ctx.strokeStyle = frame % 12 < 6 ? '#facc15' : '#fb7185'
      ctx.stroke()
      drawCustomParticleShape(
        ctx,
        tb.x + Math.cos(spin) * (pulse + 4),
        tb.y + Math.sin(spin) * (pulse + 4),
        4.2,
        '#fef08a',
        'star',
        spin
      )
      ctx.font = '20px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('💣', tb.x, tb.y)
      ctx.restore()
      continue
    }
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

  // Boss Thunder Vortex Ground Zones (telegraph hazard circles + lightning bolt strike!)
  for (const tz of thunderZones) {
    if (Math.abs(tz.x - camX) > viewHalfW + tz.r + 60 || Math.abs(tz.y - camY) > viewHalfH + tz.r + 60) {
      continue
    }
    ctx.save()
    if ((tz.detonatedTicks || 0) > 0) {
      const dAlpha = Math.max(0, Math.min(1, (tz.detonatedTicks || 0) / 16))
      ctx.globalAlpha = dAlpha
      const blastGrad = ctx.createRadialGradient(tz.x, tz.y, 4, tz.x, tz.y, tz.r * 1.15)
      blastGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)')
      blastGrad.addColorStop(0.38, 'rgba(250, 204, 21, 0.72)')
      blastGrad.addColorStop(0.75, 'rgba(56, 189, 248, 0.4)')
      blastGrad.addColorStop(1, 'rgba(56, 189, 248, 0)')
      ctx.beginPath()
      ctx.arc(tz.x, tz.y, tz.r * 1.15, 0, Math.PI * 2)
      ctx.fillStyle = blastGrad
      ctx.fill()

      // Jagged sky-to-ground lightning pillar
      ctx.beginPath()
      ctx.moveTo(tz.x + 14, tz.y - 280)
      ctx.lineTo(tz.x - 18, tz.y - 175)
      ctx.lineTo(tz.x + 16, tz.y - 95)
      ctx.lineTo(tz.x - 10, tz.y - 35)
      ctx.lineTo(tz.x, tz.y)
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 6
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.stroke()
      ctx.strokeStyle = '#fde047'
      ctx.lineWidth = 11
      ctx.globalAlpha = dAlpha * 0.45
      ctx.stroke()
    } else {
      const prog = Math.max(0, Math.min(1, 1 - tz.ttlTicks / Math.max(1, tz.maxTtlTicks)))
      const warnGrad = ctx.createRadialGradient(tz.x, tz.y, 8, tz.x, tz.y, tz.r)
      warnGrad.addColorStop(0, 'rgba(250, 204, 21, 0.14)')
      warnGrad.addColorStop(0.7, 'rgba(244, 63, 94, 0.24)')
      warnGrad.addColorStop(1, 'rgba(244, 63, 94, 0.36)')
      ctx.beginPath()
      ctx.arc(tz.x, tz.y, tz.r, 0, Math.PI * 2)
      ctx.fillStyle = warnGrad
      ctx.fill()
      ctx.strokeStyle = frame % 8 < 4 ? '#fde047' : '#fb7185'
      ctx.lineWidth = 2.8
      ctx.setLineDash([10, 7])
      ctx.lineDashOffset = -frame * 2.2
      ctx.stroke()
      ctx.setLineDash([])

      // Shrinking lock-on ring showing exact impact moment
      const innerR = Math.max(12, tz.r * (1 - prog))
      ctx.beginPath()
      ctx.arc(tz.x, tz.y, innerR, 0, Math.PI * 2)
      ctx.strokeStyle = '#ffffffcc'
      ctx.lineWidth = 2.6
      ctx.stroke()

      ctx.font = '900 22px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('⚡', tz.x, tz.y)
    }
    ctx.restore()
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

  // Common & Loot Orbs (pre-baked sprite blitting)
  for (let i = 0; i < orbs.length; i++) {
    const o = orbs[i]
    if (Math.abs(o.x - camX) > viewHalfW || Math.abs(o.y - camY) > viewHalfH) continue
    const pulse = o.r + Math.sin(frame * 0.09 + o.phase) * 0.8
    const sprite = getOrbSprite(o.color)
    if (sprite) {
      const scale = pulse / ORB_SPRITE_RADIUS
      const drawSize = ORB_SPRITE_SIZE * scale
      ctx.drawImage(sprite, o.x - drawSize * 0.5, o.y - drawSize * 0.5, drawSize, drawSize)
    } else {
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
  }

  // Large Bonus Gems
  for (const g of bonusGems) {
    if (Math.abs(g.x - camX) > viewHalfW || Math.abs(g.y - camY) > viewHalfH) continue
    const pulse = g.r + Math.sin(frame * 0.08 + g.phase) * 3
    ctx.beginPath()
    ctx.arc(g.x, g.y, pulse + 16, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(250, 204, 21, 0.16)'
    ctx.fill()
    const gemCore = getEmojiDiscSprite(`gem:${g.icon}`, 'rgba(15, 23, 42, 0.84)', '#facc15', 3, g.icon, 34)
    if (gemCore) {
      const ds = (pulse / 52) * 128
      ctx.drawImage(gemCore, g.x - ds * 0.5, g.y - ds * 0.5, ds, ds)
    } else {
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
    }
    ctx.font = 'bold 13px sans-serif'
    ctx.fillStyle = '#fde047'
    ctx.textAlign = 'center'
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
    const mbCore = getEmojiDiscSprite('mystery', 'rgba(30, 14, 48, 0.88)', '#e879f9', 3, '🎁', 34)
    if (mbCore) {
      const ds = (pulse / 52) * 128
      ctx.drawImage(mbCore, mb.x - ds * 0.5, mb.y - ds * 0.5, ds, ds)
    } else {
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
    }
    ctx.font = 'bold 12px sans-serif'
    ctx.fillStyle = '#f5d0fe'
    ctx.textAlign = 'center'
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
    const capCore = getEmojiDiscSprite(`power:${cap.powerId}`, 'rgba(10, 18, 38, 0.9)', meta.color, 3.2, meta.icon, 36)
    if (capCore) {
      const ds = (pulse / 52) * 128
      ctx.drawImage(capCore, cap.x - ds * 0.5, cap.y - ds * 0.5, ds, ds)
    } else {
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
    }
    ctx.font = 'bold 13px sans-serif'
    ctx.fillStyle = meta.color
    ctx.textAlign = 'center'
    ctx.fillText(meta.shortName.toUpperCase(), cap.x, cap.y + pulse + 16)
    if (cap.powerId === 'midas_touch') {
      const glintAngle = frame * 0.06 + cap.phase
      for (let gi = 0; gi < 3; gi++) {
        const ga = glintAngle + (gi * Math.PI * 2) / 3
        const gx = cap.x + Math.cos(ga) * (pulse + 12)
        const gy = cap.y + Math.sin(ga) * (pulse + 12)
        drawCustomParticleShape(ctx, gx, gy, 4.4, gi % 2 === 0 ? '#ffffff' : '#fef08a', 'star', ga)
      }
    }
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
    const mcCore = getEmojiDiscSprite('megacore', '#064e3b', '#34d399', 4.2, '👾', 42)
    if (mcCore) {
      const ds = (mcPulse / 52) * 128
      ctx.drawImage(mcCore, mc.x - ds * 0.5, mc.y - ds * 0.5, ds, ds)
    } else {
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
    }
    ctx.font = 'bold 14px sans-serif'
    ctx.fillStyle = '#6ee7b7'
    ctx.textAlign = 'center'
    ctx.fillText(`MEGA +${Math.round(megaCoreMassValue)}`, mc.x, mc.y + mcPulse + 18)
  }

  const arenaShortNames = getArenaShortNameMap(localSnake, remoteSnakes)

  // Remote / Bot Snakes (frustum-culled per snake & per segment!)
  for (const rs of remoteSnakes) {
    if (!rs.alive) continue
    const r = getSnakeWidthRadius(rs.mass)
    const maxBodyReach = getSnakeSegmentCount(rs.mass) * r * 0.56 + 180
    if (Math.abs(rs.x - camX) > viewHalfW + maxBodyReach || Math.abs(rs.y - camY) > viewHalfH + maxBodyReach) {
      continue
    }
    const headInView =
      Math.abs(rs.x - camX) <= viewHalfW + r * 3 &&
      Math.abs(rs.y - camY) <= viewHalfH + r * 3
    if (headInView) {
      drawSnakePowerFieldAura(ctx, rs, frame, true, powerEffects)
    }
    if (rs.isGoldenPinata) {
      drawBossSkillFieldVfx(ctx, rs, frame)
    }
    drawUltraModernSnake(ctx, rs, frame, rs.boost, { viewBounds })
    if (!headInView) continue
    ctx.save()
    if (rs.activePower === 'stealth_cloak') {
      const stealthAlpha =
        typeof powerEffects?.stealthOpacityPct === 'number'
          ? Math.max(0.02, 1 - powerEffects.stealthOpacityPct / 100)
          : 0.14
      ctx.globalAlpha = stealthAlpha
    }
    if (rs.isGoldenPinata) {
      const hp = Math.max(0, rs.pinataHp ?? GOLDEN_PINATA_MAX_HP)
      const maxHp = Math.max(1, rs.pinataMaxHp ?? GOLDEN_PINATA_MAX_HP)
      const hpRatio = hp / maxHp
      const armorPlates = Math.max(0, rs.bossArmorPlates || 0)
      const maxPlates = Math.max(0, rs.bossMaxArmorPlates || 0)
      const tierInfo = getBossArmorTier(rs.mass)
      const segW = maxHp > 12 ? 6 : maxHp > 8 ? 7 : 11
      const segGap = maxHp > 8 ? 2 : 3
      const barW = maxHp * segW + (maxHp - 1) * segGap
      const plateGap = maxPlates > 0 ? 6 : 0
      const platesW = maxPlates > 0 ? maxPlates * 11 + (maxPlates - 1) * 3 : 0
      const totalBarW = barW + plateGap + platesW
      const barX = rs.x - totalBarW / 2
      const barY = rs.y - r * 2.3 - 22

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)'
      drawRoundedRectPath(ctx, barX - 6, barY - 4, totalBarW + 12, 16, 8)
      ctx.fill()
      ctx.strokeStyle = armorPlates > 0 ? '#2dd4bf' : hpRatio <= 0.35 ? '#fb7185' : '#facc15'
      ctx.lineWidth = 1.6
      ctx.stroke()

      for (let pi = 0; pi < maxHp; pi++) {
        const sx = barX + pi * (segW + segGap)
        ctx.fillStyle =
          pi < hp
            ? hpRatio <= 0.35
              ? '#fb7185'
              : hpRatio <= 0.65
                ? '#fb923c'
                : '#facc15'
            : 'rgba(255, 255, 255, 0.14)'
        drawRoundedRectPath(ctx, sx, barY, segW, 8, 3)
        ctx.fill()
      }

      if (maxPlates > 0) {
        const platesStartX = barX + barW + plateGap
        for (let ai = 0; ai < maxPlates; ai++) {
          const px = platesStartX + ai * 14
          ctx.fillStyle = ai < armorPlates ? '#38bdf8' : 'rgba(56, 189, 248, 0.18)'
          drawRoundedRectPath(ctx, px, barY - 0.5, 11, 9, 3)
          ctx.fill()
          if (ai < armorPlates) {
            ctx.strokeStyle = '#e0f2fe'
            ctx.lineWidth = 1
            ctx.stroke()
          }
        }
      }

      const treasury = Math.round(rs.bossTreasuryMass || 0)
      const isStunned = (rs.bossStunTicks || 0) > 0
      const activeSkillMeta = rs.bossSkill ? SNAKE_BOSS_SKILL_META[rs.bossSkill] : null
      let statusChipText = ''
      let statusChipColor = '#fef08a'
      if (isStunned) {
        statusChipText = '💫 ATORDOADO! BATA AGORA!'
        statusChipColor = '#38bdf8'
      } else if (activeSkillMeta && rs.bossSkillPhase === 'telegraph') {
        statusChipText = `${activeSkillMeta.icon} ${activeSkillMeta.telegraphLabel}`
        statusChipColor = activeSkillMeta.color
      } else if (activeSkillMeta && rs.bossSkillPhase === 'active') {
        statusChipText =
          rs.bossSkill === 'prism_shell'
            ? '🛡️ BLINDAGEM! USE TURBO!'
            : `${activeSkillMeta.icon} ${activeSkillMeta.label}`
        statusChipColor = activeSkillMeta.color
      } else if (activeSkillMeta && rs.bossSkillPhase === 'recover') {
        statusChipText = '😮‍💨 OFEGANTE! TROMBE!'
        statusChipColor = '#34d399'
      }

      if (statusChipText) {
        ctx.font = '900 12px sans-serif'
        const tw = Math.max(118, ctx.measureText(statusChipText).width + 22)
        const chipX = rs.x - tw / 2
        const chipY = barY - 26
        ctx.fillStyle = 'rgba(2, 6, 23, 0.9)'
        drawRoundedRectPath(ctx, chipX, chipY, tw, 20, 10)
        ctx.fill()
        ctx.strokeStyle = statusChipColor
        ctx.lineWidth = 1.6
        ctx.stroke()
        ctx.fillStyle = '#ffffff'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(statusChipText, rs.x, chipY + 10)
      }

      const hintText =
        armorPlates > 0
          ? ` • 🛡️${armorPlates} PLACA${armorPlates > 1 ? 'S' : ''}`
          : hp === maxHp
            ? ' • TROMBE NELE!'
            : hp <= Math.max(2, Math.ceil(maxHp * 0.25))
              ? ' • QUASE!'
              : ''
      const tierTag = tierInfo.badge ? `${tierInfo.badge} • ` : ''
      const treasuryTag = treasury >= 6 ? ` • 🪙+${treasury}` : ''
      const bossLabel = `${tierTag}👑 CHEFÃO ${hp}/${maxHp}${treasuryTag}${hintText}`
      const bossFont = `800 12px ${NAMEPLATE_FONT_STACK}`
      const bossTw = measureCachedTextWidth(ctx, bossFont, bossLabel) + 20
      const bossLabelY = rs.y + r * 1.65 + 20
      ctx.fillStyle = 'rgba(2, 6, 23, 0.86)'
      drawRoundedRectPath(ctx, rs.x - bossTw / 2, bossLabelY - 11, bossTw, 22, 11)
      ctx.fill()
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)'
      ctx.lineWidth = 1.4
      ctx.stroke()
      ctx.font = bossFont
      ctx.fillStyle = '#fef08a'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(bossLabel, rs.x, bossLabelY + 0.5)
    } else {
      drawSnakeNameplate(ctx, rs, r, camZoom, arenaShortNames.get(rs.id))
    }
    ctx.restore()
  }

  // Vampire Siphon Energy Beams (double-helix plasma siphon + flowing crimson life orbs!)
  for (let vbi = 0; vbi < vampireBeams.length; vbi++) {
    const vb = vampireBeams[vbi]
    ctx.save()
    const wave = Math.sin(frame * 0.28 + vbi * 1.4) * 24
    const waveCos = Math.cos(frame * 0.28 + vbi * 1.4) * 24
    const mx = (vb.fromX + vb.toX) * 0.5 + wave
    const my = (vb.fromY + vb.toY) * 0.5 + waveCos
    const mx2 = (vb.fromX + vb.toX) * 0.5 - wave
    const my2 = (vb.fromY + vb.toY) * 0.5 - waveCos

    // Outer scarlet neon aura
    ctx.beginPath()
    ctx.moveTo(vb.fromX, vb.fromY)
    ctx.quadraticCurveTo(mx, my, vb.toX, vb.toY)
    ctx.strokeStyle = 'rgba(225, 29, 72, 0.42)'
    ctx.lineWidth = 9
    ctx.lineCap = 'round'
    ctx.stroke()

    // Core hot rose-white siphon filament
    ctx.beginPath()
    ctx.moveTo(vb.fromX, vb.fromY)
    ctx.quadraticCurveTo(mx, my, vb.toX, vb.toY)
    ctx.strokeStyle = '#fda4af'
    ctx.lineWidth = 2.8
    ctx.stroke()

    // Counter-twist amethyst shadow strand
    ctx.beginPath()
    ctx.moveTo(vb.fromX, vb.fromY)
    ctx.quadraticCurveTo(mx2, my2, vb.toX, vb.toY)
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)'
    ctx.lineWidth = 2.2
    ctx.setLineDash([10, 8])
    ctx.lineDashOffset = -frame * 4
    ctx.stroke()
    ctx.setLineDash([])

    // Victim bite/drain crimson shock ring
    const biteR = 12 + ((frame * 0.8 + vbi * 4) % 16)
    ctx.beginPath()
    ctx.arc(vb.fromX, vb.fromY, biteR, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.65)'
    ctx.lineWidth = 2.2
    ctx.stroke()

    // 4 glowing blood-essence orbs rushing from victim -> vampire!
    for (let oi = 0; oi < 4; oi++) {
      const t = (frame * 0.055 + oi * 0.25 + vbi * 0.13) % 1
      const omt = 1 - t
      const ox = omt * omt * vb.fromX + 2 * omt * t * mx + t * t * vb.toX
      const oy = omt * omt * vb.fromY + 2 * omt * t * my + t * t * vb.toY
      ctx.beginPath()
      ctx.arc(ox, oy, 5.2, 0, Math.PI * 2)
      ctx.fillStyle = oi % 2 === 0 ? '#fb7185' : '#fef2f2'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(ox, oy, 8.5, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(225, 29, 72, 0.28)'
      ctx.fill()
    }
    ctx.restore()
  }

  // Local Snake Power Auras & Render (rich full-duration aura for all powers)
  if (localSnake.alive) {
    const localR = getSnakeWidthRadius(localSnake.mass)
    drawSnakePowerFieldAura(ctx, localSnake, frame, false, powerEffects)

    drawUltraModernSnake(ctx, localSnake, frame, localBoosting, { viewBounds })
    drawSnakeNameplate(ctx, localSnake, localR, camZoom, arenaShortNames.get(localSnake.id))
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
  if (arenaEvents) {
    drawArenaEventsTopLayer({
      ctx,
      camX,
      camY,
      camZoom,
      viewWidth: VW,
      viewHeight: VH,
      frame,
      worldRadius,
      events: arenaEvents,
      localSnake,
    })
  }
  // World Floating Combat Texts (e.g. TROMBADA! -1 / JACKPOT!)
  for (const ft of floatingTexts) {
    if (!ft.active) continue
    ctx.save()
    ctx.globalAlpha = Math.max(0, Math.min(1, ft.life * 1.25))
    ctx.font = `900 ${Math.round(17 * ft.scale)}px sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 4.2
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)'
    ctx.strokeText(ft.text, ft.x, ft.y)
    ctx.fillStyle = ft.color
    ctx.fillText(ft.text, ft.x, ft.y)
    ctx.restore()
  }
  ctx.globalAlpha = 1
  ctx.restore()

  if (arenaEvents) {
    drawArenaEventsOffscreenHints({
      ctx,
      camX,
      camY,
      camZoom,
      viewWidth: VW,
      viewHeight: VH,
      frame,
      worldRadius,
      events: arenaEvents,
      localSnake,
    })
  }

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
    miniCtx.save()
    miniCtx.beginPath()
    miniCtx.arc(center, center, center - 2, 0, Math.PI * 2)
    miniCtx.fillStyle = 'rgba(6, 12, 28, 0.8)'
    miniCtx.fill()
    miniCtx.clip()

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
    for (const wh of wormholes) {
      miniCtx.beginPath()
      miniCtx.arc(center + wh.x * sc, center + wh.y * sc, 2.9, 0, Math.PI * 2)
      miniCtx.fillStyle = wh.color
      miniCtx.fill()
    }
    if (arenaEvents) {
      drawArenaEventsMinimap({
        miniCtx,
        center,
        scale: sc,
        frame,
        events: arenaEvents,
        snakes: [localSnake, ...remoteSnakes],
      })
    }
    let hasGoldenPinata = false
    for (const rs of remoteSnakes) {
      if (!rs.alive) continue
      if (rs.isGoldenPinata) {
        hasGoldenPinata = true
        continue
      }
      if (rs.activePower === 'stealth_cloak') continue
      const teamMeta = rs.team && (rs.team as SnakeTeamColor) in SNAKE_TEAM_META ? SNAKE_TEAM_META[rs.team as SnakeTeamColor] : null
      miniCtx.beginPath()
      miniCtx.arc(center + rs.x * sc, center + rs.y * sc, rs.isCrownedLeader ? 3.8 : 2.5, 0, Math.PI * 2)
      miniCtx.fillStyle = rs.isCrownedLeader ? '#facc15' : teamMeta ? teamMeta.color : rs.skin.c1
      miniCtx.fill()
    }
    if (localSnake.alive) {
      miniCtx.beginPath()
      miniCtx.arc(center + localSnake.x * sc, center + localSnake.y * sc, 4, 0, Math.PI * 2)
      miniCtx.fillStyle = '#ffffff'
      miniCtx.fill()
    }
    if (hasGoldenPinata) {
      for (const rs of remoteSnakes) {
        if (!rs.alive || !rs.isGoldenPinata) continue
        drawMinimapGoldenPinata(miniCtx, center + rs.x * sc, center + rs.y * sc, frame)
      }
    }
    miniCtx.restore()
  }
}

/**
 * Renders the Golden Capybara boss beacon on the circular radar minimap
 * with a wide pulsing halo, dual expanding sonar rings, high-contrast core, and rotating star gleam.
 */
export function drawMinimapGoldenPinata(
  miniCtx: CanvasRenderingContext2D,
  x: number,
  y: number,
  frame: number
) {
  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.22)
  const coreR = 7.4 + pulse * 2.4
  const haloR = 16 + pulse * 6

  miniCtx.save()

  const haloGrad = miniCtx.createRadialGradient(x, y, 2, x, y, haloR)
  haloGrad.addColorStop(0, 'rgba(254, 240, 138, 0.85)')
  haloGrad.addColorStop(0.45, 'rgba(250, 204, 21, 0.42)')
  haloGrad.addColorStop(1, 'rgba(245, 158, 11, 0)')
  miniCtx.beginPath()
  miniCtx.arc(x, y, haloR, 0, Math.PI * 2)
  miniCtx.fillStyle = haloGrad
  miniCtx.fill()

  for (let i = 0; i < 2; i++) {
    const p = (frame * 0.04 + i * 0.5) % 1
    const ringR = coreR + p * 18
    const alpha = (1 - p) * 0.92
    miniCtx.beginPath()
    miniCtx.arc(x, y, ringR, 0, Math.PI * 2)
    miniCtx.strokeStyle = `rgba(254, 240, 138, ${alpha.toFixed(2)})`
    miniCtx.lineWidth = 2.4 - p * 1.4
    miniCtx.stroke()
  }

  const coreGrad = miniCtx.createRadialGradient(
    x - coreR * 0.28,
    y - coreR * 0.28,
    coreR * 0.12,
    x,
    y,
    coreR
  )
  coreGrad.addColorStop(0, '#ffffff')
  coreGrad.addColorStop(0.35, '#fef08a')
  coreGrad.addColorStop(0.75, '#facc15')
  coreGrad.addColorStop(1, '#d97706')

  miniCtx.beginPath()
  miniCtx.arc(x, y, coreR, 0, Math.PI * 2)
  miniCtx.fillStyle = coreGrad
  miniCtx.fill()
  miniCtx.lineWidth = 2.2
  miniCtx.strokeStyle = '#451a03'
  miniCtx.stroke()

  miniCtx.beginPath()
  miniCtx.arc(x, y, coreR - 1.2, 0, Math.PI * 2)
  miniCtx.lineWidth = 1.2
  miniCtx.strokeStyle = '#fef9c3'
  miniCtx.stroke()

  miniCtx.translate(x, y)
  miniCtx.rotate(frame * 0.05)
  const outerSpark = coreR * 0.72
  const innerSpark = coreR * 0.22
  miniCtx.beginPath()
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerSpark : innerSpark
    const a = (i * Math.PI) / 4
    if (i === 0) miniCtx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    else miniCtx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  miniCtx.closePath()
  miniCtx.fillStyle = '#ffffff'
  miniCtx.fill()

  miniCtx.restore()
}

function drawBossSkillFieldVfx(
  ctx: CanvasRenderingContext2D,
  boss: SnakeEntity,
  frame: number
) {
  const r = getSnakeWidthRadius(boss.mass)
  const tierInfo = getBossArmorTier(boss.mass)
  const armorPlates = Math.max(0, boss.bossArmorPlates || 0)
  const skill = boss.bossSkill
  const phase = boss.bossSkillPhase
  const ticks = Math.max(0, boss.bossSkillTicks || 0)
  const totalTicks = Math.max(1, boss.bossSkillTotalTicks || 60)
  const progress = Math.max(0, Math.min(1, 1 - ticks / totalTicks))

  // Orbiting Armor Plate Satellites (reflects Boss resistance from size/armor skill!)
  if (armorPlates > 0) {
    ctx.save()
    ctx.translate(boss.x, boss.y)
    const orbitR = r * 2.15
    ctx.beginPath()
    ctx.arc(0, 0, orbitR, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)'
    ctx.lineWidth = 1.6
    ctx.stroke()
    for (let pi = 0; pi < armorPlates; pi++) {
      const a = frame * 0.055 + (pi * Math.PI * 2) / armorPlates
      const px = Math.cos(a) * orbitR
      const py = Math.sin(a) * orbitR
      drawCustomParticleShape(ctx, px, py, 7.5, '#38bdf8', 'crystal', a)
      drawCustomParticleShape(ctx, px, py, 4.2, '#ffffff', 'crystal', a)
    }
    ctx.restore()
  }

  // Titan Tier 2/3 Extra Outer Royal Halo
  if (tierInfo.tier >= 2) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(boss.x, boss.y, r * 1.9 + Math.sin(frame * 0.14) * 5, 0, Math.PI * 2)
    ctx.strokeStyle = tierInfo.tier === 3 ? 'rgba(244, 63, 94, 0.48)' : 'rgba(250, 204, 21, 0.4)'
    ctx.lineWidth = 2.8
    ctx.setLineDash([12, 8])
    ctx.lineDashOffset = -frame * 1.8
    ctx.stroke()
    ctx.restore()
  }

  // Stunned dizzy stars orbiting head
  if ((boss.bossStunTicks || 0) > 0) {
    ctx.save()
    ctx.translate(boss.x, boss.y)
    for (let i = 0; i < 4; i++) {
      const a = frame * 0.16 + (i * Math.PI) / 2
      const sx = Math.cos(a) * (r * 1.85)
      const sy = Math.sin(a) * (r * 1.85)
      drawCustomParticleShape(ctx, sx, sy, 6.5, i % 2 === 0 ? '#38bdf8' : '#fde047', 'star', a)
    }
    ctx.beginPath()
    ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)'
    ctx.lineWidth = 2.5
    ctx.setLineDash([8, 8])
    ctx.stroke()
    ctx.restore()
    return
  }

  if (!skill || !phase) return

  if (skill === 'siphon') {
    const maxR = SNAKE_BOSS_SKILL_RADII.siphon * tierInfo.radiusMult
    const bossLayout = getSnakeSegments(boss, snakeLayoutScratch)
    const bossSegs = bossLayout.segs.length > 0 ? bossLayout.segs : [{ x: boss.x, y: boss.y }]
    const spineStep = Math.max(1, Math.floor(bossSegs.length / 10))
    const traceBossBodyCapsule = (radiusPx: number) => {
      ctx.beginPath()
      ctx.moveTo(bossSegs[0].x, bossSegs[0].y)
      for (let i = spineStep; i < bossSegs.length; i += spineStep) {
        ctx.lineTo(bossSegs[i].x, bossSegs[i].y)
      }
      const lastSeg = bossSegs[bossSegs.length - 1]
      ctx.lineTo(lastSeg.x, lastSeg.y)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = radiusPx * 2
    }

    ctx.save()
    if (phase === 'telegraph') {
      const ringR = maxR * (1 - progress * 0.2)
      traceBossBodyCapsule(ringR)
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.12)'
      ctx.stroke()
      traceBossBodyCapsule(ringR * 0.55)
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.12)'
      ctx.stroke()

      const anchors = [bossSegs[0], bossSegs[Math.floor(bossSegs.length * 0.5)], bossSegs[bossSegs.length - 1]]
      for (let ai = 0; ai < anchors.length; ai++) {
        const anc = anchors[ai]
        ctx.beginPath()
        ctx.arc(anc.x, anc.y, ringR * (ai === 0 ? 1 : 0.86), 0, Math.PI * 2)
        ctx.setLineDash([14, 10])
        ctx.lineDashOffset = frame * 2.5
        ctx.strokeStyle = ai === 0 ? 'rgba(250, 204, 21, 0.78)' : 'rgba(192, 132, 252, 0.45)'
        ctx.lineWidth = ai === 0 ? 3 : 2
        ctx.stroke()
      }
    } else if (phase === 'active') {
      const pulseR = maxR + Math.sin(frame * 0.2) * 16
      // Uniform whole-body capsule aura (single path stroke = zero overlap seams)
      traceBossBodyCapsule(pulseR)
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.15)'
      ctx.stroke()
      traceBossBodyCapsule(pulseR * 0.58)
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.14)'
      ctx.stroke()

      // Counter-rotating vortex rings anchored at head, torso, and tail
      const anchors = [bossSegs[0], bossSegs[Math.floor(bossSegs.length * 0.5)], bossSegs[bossSegs.length - 1]]
      for (let ai = 0; ai < anchors.length; ai++) {
        const anc = anchors[ai]
        const ringScale = ai === 0 ? 1 : 0.92
        ctx.beginPath()
        ctx.arc(anc.x, anc.y, pulseR * ringScale, 0, Math.PI * 2)
        ctx.setLineDash([22, 12])
        ctx.lineDashOffset = (ai % 2 === 0 ? 1 : -1) * frame * 4.5
        ctx.strokeStyle = ai === 0 ? 'rgba(192, 132, 252, 0.82)' : 'rgba(250, 204, 21, 0.48)'
        ctx.lineWidth = ai === 0 ? 3.8 : 2.6
        ctx.stroke()
      }

      // Dual inner contracting golden pull rings around head & mid-body
      for (let ri = 0; ri < 2; ri++) {
        const anc = anchors[ri % anchors.length]
        const innerP = (frame * 0.032 + ri * 0.5) % 1
        const innerR = maxR * (1 - innerP)
        ctx.beginPath()
        ctx.arc(anc.x, anc.y, Math.max(r * 1.2, innerR), 0, Math.PI * 2)
        ctx.setLineDash([])
        ctx.strokeStyle = `rgba(250, 204, 21, ${((1 - innerP) * 0.72).toFixed(2)})`
        ctx.lineWidth = 2.6
        ctx.stroke()
      }

      // Orbiting treasure magnet sparks around the Boss body
      for (let i = 0; i < 8; i++) {
        const anc = anchors[i % anchors.length]
        const a = -frame * 0.065 + (i * Math.PI * 2) / 8
        const sr = maxR * 0.84
        drawCustomParticleShape(
          ctx,
          anc.x + Math.cos(a) * sr,
          anc.y + Math.sin(a) * sr,
          6,
          i % 2 === 0 ? '#facc15' : '#c084fc',
          i % 2 === 0 ? 'coin' : 'star',
          a
        )
      }
    }
    ctx.restore()
  } else if (skill === 'seismic_pulse') {
    const maxR = SNAKE_BOSS_SKILL_RADII.seismicPulse * tierInfo.radiusMult
    ctx.save()
    if (phase === 'telegraph') {
      const grad = ctx.createRadialGradient(boss.x, boss.y, r, boss.x, boss.y, maxR)
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.22)')
      grad.addColorStop(0.75, 'rgba(250, 204, 21, 0.16)')
      grad.addColorStop(1, 'rgba(244, 63, 94, 0.24)')
      ctx.beginPath()
      ctx.arc(boss.x, boss.y, maxR, 0, Math.PI * 2)
      ctx.fillStyle = grad
      ctx.fill()
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)'
      ctx.lineWidth = 3
      ctx.setLineDash([12, 8])
      ctx.stroke()

      // Shrinking trigger ring (visual countdown to blast!)
      const shrinkR = Math.max(r * 1.4, maxR * (1 - progress))
      ctx.beginPath()
      ctx.arc(boss.x, boss.y, shrinkR, 0, Math.PI * 2)
      ctx.setLineDash([])
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 3.5
      ctx.stroke()
    }
    ctx.restore()
  } else if (skill === 'meteor_dash') {
    const dashAngle = boss.bossDashAngle ?? boss.angle
    ctx.save()
    if (phase === 'telegraph') {
      // Holographic laser trajectory corridor ahead of Boss
      const laneLen = 620
      ctx.translate(boss.x, boss.y)
      ctx.rotate(dashAngle)
      const corridorGrad = ctx.createLinearGradient(0, 0, laneLen, 0)
      corridorGrad.addColorStop(0, 'rgba(251, 146, 60, 0.42)')
      corridorGrad.addColorStop(0.7, 'rgba(250, 204, 21, 0.2)')
      corridorGrad.addColorStop(1, 'rgba(250, 204, 21, 0)')
      ctx.fillStyle = corridorGrad
      ctx.fillRect(0, -r * 1.35, laneLen, r * 2.7)

      ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)'
      ctx.lineWidth = 2.4
      ctx.setLineDash([16, 10])
      ctx.lineDashOffset = -frame * 5
      ctx.strokeRect(0, -r * 1.35, laneLen, r * 2.7)
      ctx.setLineDash([])

      ctx.fillStyle = '#fef08a'
      ctx.font = '900 24px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const shift = (frame * 7) % 90
      for (let lx = 60 + shift; lx < laneLen - 40; lx += 90) {
        ctx.fillText('»', lx, 0)
      }
    } else if (phase === 'active') {
      // Supersonic Mach cone in front of Boss
      ctx.translate(boss.x, boss.y)
      ctx.rotate(boss.angle)
      ctx.beginPath()
      ctx.moveTo(r * 2.2, 0)
      ctx.quadraticCurveTo(r * 0.6, -r * 2.4, -r * 1.8, -r * 2.8)
      ctx.moveTo(r * 2.2, 0)
      ctx.quadraticCurveTo(r * 0.6, r * 2.4, -r * 1.8, r * 2.8)
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.88)'
      ctx.lineWidth = 4
      ctx.lineCap = 'round'
      ctx.stroke()

      ctx.beginPath()
      ctx.moveTo(r * 1.85, 0)
      ctx.quadraticCurveTo(r * 0.4, -r * 1.8, -r * 1.4, -r * 2.1)
      ctx.moveTo(r * 1.85, 0)
      ctx.quadraticCurveTo(r * 0.4, r * 1.8, -r * 1.4, r * 2.1)
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)'
      ctx.lineWidth = 2.4
      ctx.stroke()
    } else if (phase === 'recover') {
      ctx.beginPath()
      ctx.arc(boss.x, boss.y, r * 2.2 + Math.sin(frame * 0.25) * 4, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)'
      ctx.lineWidth = 2.5
      ctx.setLineDash([8, 8])
      ctx.stroke()
    }
    ctx.restore()
  } else if (skill === 'prism_shell') {
    ctx.save()
    ctx.translate(boss.x, boss.y)
    const hexR = r * (phase === 'telegraph' ? 1.5 + progress * 0.9 : 2.45 + Math.sin(frame * 0.16) * 0.12)
    ctx.rotate(frame * 0.035)
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      const hx = Math.cos(a) * hexR
      const hy = Math.sin(a) * hexR
      if (i === 0) ctx.moveTo(hx, hy)
      else ctx.lineTo(hx, hy)
    }
    ctx.closePath()
    ctx.fillStyle = phase === 'active' ? 'rgba(45, 212, 191, 0.18)' : 'rgba(45, 212, 191, 0.08)'
    ctx.fill()
    ctx.lineWidth = phase === 'active' ? 4 : 2.4
    ctx.strokeStyle = phase === 'active' ? '#5eead4' : '#99f6e4'
    ctx.stroke()

    if (phase === 'active') {
      ctx.rotate(-frame * 0.07)
      ctx.beginPath()
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3
        const hx = Math.cos(a) * hexR * 0.78
        const hy = Math.sin(a) * hexR * 0.78
        if (i === 0) ctx.moveTo(hx, hy)
        else ctx.lineTo(hx, hy)
      }
      ctx.closePath()
      ctx.lineWidth = 2
      ctx.strokeStyle = '#ffffffaa'
      ctx.stroke()
    }
    ctx.restore()
  } else if (skill === 'pinata_mines') {
    ctx.save()
    ctx.beginPath()
    ctx.arc(boss.x, boss.y, r * 2.1 + Math.sin(frame * 0.25) * 6, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.72)'
    ctx.lineWidth = 3
    ctx.setLineDash([10, 8])
    ctx.lineDashOffset = -frame * 2
    ctx.stroke()
    ctx.restore()
  } else if (skill === 'thunder_vortex') {
    ctx.save()
    ctx.translate(boss.x, boss.y)
    for (let i = 0; i < 6; i++) {
      const a = frame * 0.14 + (i * Math.PI * 2) / 6
      const br = r * (2.1 + (i % 2) * 0.45)
      drawCustomParticleShape(ctx, Math.cos(a) * br, Math.sin(a) * br, 6.5, i % 2 === 0 ? '#fde047' : '#38bdf8', 'bolt', a)
    }
    ctx.beginPath()
    ctx.arc(0, 0, r * 2.35, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.78)'
    ctx.lineWidth = 2.8
    ctx.setLineDash([12, 8])
    ctx.stroke()
    ctx.restore()
  }
}

/**
 * Renders rich area-of-effect power animations UNDERNEATH the snake:
 * - Black Hole: deep pitch-black & purple void pulling matter inward across the full radius
 * - Hurricane: sweeping multi-arm cyclone spiral vortex pulling inward across the full radius
 * - Reverse Polarity: expanding electromagnetic rose/cyan polarity field
 */
function drawSnakeUnderlayPowerVfx(
  ctx: CanvasRenderingContext2D,
  snake: Pick<SnakeEntity, 'x' | 'y' | 'mass' | 'activePower'>,
  frame: number,
  isRemote: boolean,
  powerEffects?: Partial<import('./snakeArenaConfig').SnakePowerEffectsConfig> | null
) {
  const power = snake.activePower
  if (!power) return

  if (power === 'black_hole') {
    const r = powerEffects?.blackHoleRadius ?? SNAKE_POWER_RADII.blackHolePull
    const coreR = Math.max(46, getSnakeWidthRadius(snake.mass) * 2.15)
    ctx.save()
    if (isRemote) ctx.globalAlpha = 0.78

    // 1. Deep black-to-purple gravitational void disc underneath the snake
    const voidGrad = ctx.createRadialGradient(snake.x, snake.y, coreR * 0.25, snake.x, snake.y, r)
    voidGrad.addColorStop(0, 'rgba(2, 1, 8, 0.96)')
    voidGrad.addColorStop(0.24, 'rgba(30, 5, 62, 0.88)')
    voidGrad.addColorStop(0.52, 'rgba(88, 28, 135, 0.56)')
    voidGrad.addColorStop(0.78, 'rgba(147, 51, 234, 0.24)')
    voidGrad.addColorStop(1, 'rgba(168, 85, 247, 0)')
    ctx.beginPath()
    ctx.arc(snake.x, snake.y, r, 0, Math.PI * 2)
    ctx.fillStyle = voidGrad
    ctx.fill()

    // 2. Swirling purple accretion spiral arms pulling inward into the void
    ctx.save()
    ctx.translate(snake.x, snake.y)
    for (let arm = 0; arm < 5; arm++) {
      const baseAng = frame * 0.055 + (arm * Math.PI * 2) / 5
      ctx.beginPath()
      for (let step = 0; step <= 18; step++) {
        const t = step / 18
        const rad = r * (1 - t * 0.84)
        const ang = baseAng + t * 2.65
        const px = Math.cos(ang) * rad
        const py = Math.sin(ang) * rad
        if (step === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.strokeStyle = arm % 2 === 0 ? 'rgba(192, 132, 252, 0.62)' : 'rgba(129, 140, 248, 0.5)'
      ctx.lineWidth = 4.2
      ctx.lineCap = 'round'
      ctx.stroke()
    }

    // 3. Inward-pulling void particles & collapsing gravitational rings
    for (let ri = 0; ri < 3; ri++) {
      const p = (frame * 0.025 + ri / 3) % 1
      const ringR = r * (1 - p)
      ctx.beginPath()
      ctx.arc(0, 0, Math.max(coreR * 0.6, ringR), 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(192, 132, 252, ${(Math.sin(p * Math.PI) * 0.58).toFixed(2)})`
      ctx.lineWidth = 2.4
      ctx.stroke()
    }

    for (let pi = 0; pi < 14; pi++) {
      const p = ((frame * 0.028 + pi * 0.071) % 1)
      const rad = r * (1 - p * 0.88)
      const ang = pi * 0.9 + p * 3.4 + frame * 0.02
      const px = Math.cos(ang) * rad
      const py = Math.sin(ang) * rad
      ctx.beginPath()
      ctx.arc(px, py, 2.2 + (1 - p) * 2.5, 0, Math.PI * 2)
      ctx.fillStyle = pi % 3 === 0 ? '#f3e8ff' : pi % 2 === 0 ? '#c084fc' : '#818cf8'
      ctx.fill()
    }

    // 4. Pitch-black singularity event horizon core + glowing purple rim
    ctx.beginPath()
    ctx.arc(0, 0, coreR, 0, Math.PI * 2)
    ctx.fillStyle = '#020108'
    ctx.fill()
    ctx.lineWidth = 3.5
    ctx.strokeStyle = '#c084fc'
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, 0, coreR * 1.18, 0, Math.PI * 2)
    ctx.lineWidth = 1.6
    ctx.strokeStyle = 'rgba(233, 213, 255, 0.55)'
    ctx.stroke()
    ctx.restore()
    ctx.restore()
  } else if (power === 'hurricane') {
    const r = powerEffects?.hurricaneRadius ?? SNAKE_POWER_RADII.hurricane
    ctx.save()
    if (isRemote) ctx.globalAlpha = 0.72

    // 1. Centrifugal storm-eye radial pressure field (bright eye pushing out to crisp perimeter)
    const hGrad = ctx.createRadialGradient(snake.x, snake.y, 16, snake.x, snake.y, r)
    hGrad.addColorStop(0, 'rgba(224, 242, 254, 0.26)')
    hGrad.addColorStop(0.28, 'rgba(56, 189, 248, 0.16)')
    hGrad.addColorStop(0.76, 'rgba(139, 92, 246, 0.08)')
    hGrad.addColorStop(0.95, 'rgba(56, 189, 248, 0.22)')
    hGrad.addColorStop(1, 'rgba(96, 165, 250, 0)')
    ctx.beginPath()
    ctx.arc(snake.x, snake.y, r, 0, Math.PI * 2)
    ctx.fillStyle = hGrad
    ctx.fill()

    ctx.translate(snake.x, snake.y)

    // 2. Staggered outward-expanding gale shockwave ripples (expulsion pressure waves)
    for (let wi = 0; wi < 3; wi++) {
      const waveP = (frame * 0.028 + wi / 3) % 1
      const easedP = 1 - Math.pow(1 - waveP, 1.85)
      const wr = r * (0.14 + 0.86 * easedP)
      const wAlpha = Math.max(0, (1 - waveP) * 0.56)
      ctx.beginPath()
      ctx.arc(0, 0, wr, 0, Math.PI * 2)
      ctx.strokeStyle = wi % 2 === 0 ? `rgba(125, 211, 252, ${wAlpha.toFixed(3)})` : `rgba(196, 181, 253, ${wAlpha.toFixed(3)})`
      ctx.lineWidth = 3.6 - waveP * 1.8
      ctx.stroke()
    }

    // 3. Six centrifugal sweeping wind arms whipping OUTWARD from eye to perimeter
    for (let arm = 0; arm < 6; arm++) {
      const baseAng = frame * 0.095 + (arm * Math.PI * 2) / 6
      ctx.beginPath()
      let tipX = 0
      let tipY = 0
      let tipAng = baseAng
      for (let step = 0; step <= 18; step++) {
        const t = step / 18
        const rad = 24 + (r - 24) * Math.pow(t, 0.92)
        const ang = baseAng + t * 2.05
        const px = Math.cos(ang) * rad
        const py = Math.sin(ang) * rad
        if (step === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
        tipX = px
        tipY = py
        tipAng = ang
      }
      ctx.strokeStyle = arm % 2 === 0 ? 'rgba(125, 211, 252, 0.62)' : 'rgba(196, 181, 253, 0.48)'
      ctx.lineWidth = 4.2
      ctx.lineCap = 'round'
      ctx.stroke()

      // Outward wind-blade tip glowing at the spiral exit
      ctx.save()
      ctx.translate(tipX, tipY)
      ctx.rotate(tipAng + 0.35)
      ctx.beginPath()
      ctx.moveTo(10, 0)
      ctx.lineTo(-8, -5.5)
      ctx.lineTo(-4, 0)
      ctx.lineTo(-8, 5.5)
      ctx.closePath()
      ctx.fillStyle = arm % 2 === 0 ? 'rgba(224, 242, 254, 0.85)' : 'rgba(167, 139, 250, 0.78)'
      ctx.fill()
      ctx.restore()
    }

    // 4. Perimeter repulsion barrier ring + 8 outward chevron gusts
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.97, 0, Math.PI * 2)
    ctx.setLineDash([22, 14])
    ctx.lineDashOffset = -frame * 5.2
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.68)'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.setLineDash([])

    for (let ci = 0; ci < 8; ci++) {
      const cPulse = (frame * 0.036 + ci * 0.125) % 1
      const cDist = r * (0.76 + cPulse * 0.22)
      const cAng = (ci * Math.PI * 2) / 8 + frame * 0.025
      const cAlpha = Math.sin(cPulse * Math.PI) * 0.75
      ctx.save()
      ctx.rotate(cAng)
      ctx.translate(cDist, 0)
      ctx.beginPath()
      ctx.moveTo(-7, -11)
      ctx.lineTo(7, 0)
      ctx.lineTo(-7, 11)
      ctx.strokeStyle = `rgba(224, 242, 254, ${cAlpha.toFixed(3)})`
      ctx.lineWidth = 2.6
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.stroke()
      ctx.restore()
    }

    // 5. High-velocity wind streaks & particles blasting OUTWARD
    for (let pi = 0; pi < 20; pi++) {
      const p = (frame * 0.042 + pi * 0.05) % 1
      const rad = 28 + (r - 22) * Math.pow(p, 0.74)
      const ang = pi * 0.92 + p * 2.8 + frame * 0.04
      const px = Math.cos(ang) * rad
      const py = Math.sin(ang) * rad
      const prevRad = Math.max(20, rad - 22)
      const prevAng = ang - 0.11
      ctx.beginPath()
      ctx.moveTo(Math.cos(prevAng) * prevRad, Math.sin(prevAng) * prevRad)
      ctx.lineTo(px, py)
      ctx.strokeStyle =
        pi % 3 === 0
          ? `rgba(255, 255, 255, ${((1 - p) * 0.72).toFixed(2)})`
          : `rgba(125, 211, 252, ${((1 - p) * 0.65).toFixed(2)})`
      ctx.lineWidth = 2.2
      ctx.lineCap = 'round'
      ctx.stroke()

      drawCustomParticleShape(
        ctx,
        px,
        py,
        2.8 + (1 - p) * 2.4,
        pi % 3 === 0 ? '#ffffff' : pi % 2 === 0 ? '#7dd3fc' : '#c4b5fd',
        pi % 2 === 0 ? 'petal' : 'star',
        ang
      )
    }
    ctx.restore()
  } else if (power === 'reverse_polarity') {
    const r = powerEffects?.reversePolarityRadius ?? SNAKE_POWER_RADII.reversePolarityField
    ctx.save()
    if (isRemote) ctx.globalAlpha = 0.72

    // 1. Dipolar electromagnetic aura gradient
    const rpGrad = ctx.createRadialGradient(snake.x, snake.y, 18, snake.x, snake.y, r)
    rpGrad.addColorStop(0, 'rgba(251, 113, 133, 0.16)')
    rpGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.1)')
    rpGrad.addColorStop(0.92, 'rgba(251, 113, 133, 0.18)')
    rpGrad.addColorStop(1, 'rgba(56, 189, 248, 0)')
    ctx.beginPath()
    ctx.arc(snake.x, snake.y, r, 0, Math.PI * 2)
    ctx.fillStyle = rpGrad
    ctx.fill()

    ctx.translate(snake.x, snake.y)

    // 2. Staggered outward-expanding polarity repulsion waves
    for (let wi = 0; wi < 2; wi++) {
      const waveP = (frame * 0.032 + wi * 0.5) % 1
      const wr = r * (0.14 + 0.86 * (1 - Math.pow(1 - waveP, 1.7)))
      const wAlpha = Math.max(0, (1 - waveP) * 0.6)
      ctx.beginPath()
      ctx.arc(0, 0, wr, 0, Math.PI * 2)
      ctx.strokeStyle = wi === 0 ? `rgba(56, 189, 248, ${wAlpha.toFixed(2)})` : `rgba(251, 113, 133, ${wAlpha.toFixed(2)})`
      ctx.lineWidth = 3.2 - waveP * 1.4
      ctx.stroke()
    }

    // 3. Outer dipolar segmented barrier rings (Crimson North + Electric Cyan South)
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.98, 0, Math.PI * 2)
    ctx.setLineDash([22, 12])
    ctx.lineDashOffset = -frame * 3.2
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.68)'
    ctx.lineWidth = 3.2
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2)
    ctx.setLineDash([14, 16])
    ctx.lineDashOffset = frame * 2.8
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.56)'
    ctx.lineWidth = 2.2
    ctx.stroke()
    ctx.setLineDash([])

    // 4. Curved dipolar magnetic field arcs + orbiting North/South polarity cores
    ctx.save()
    ctx.rotate(frame * 0.025)
    for (let mi = 0; mi < 4; mi++) {
      ctx.save()
      ctx.rotate((mi * Math.PI) / 2)
      ctx.beginPath()
      ctx.arc(0, r * 0.42, r * 0.46, -0.75, 0.75)
      ctx.strokeStyle = mi % 2 === 0 ? 'rgba(251, 113, 133, 0.42)' : 'rgba(56, 189, 248, 0.42)'
      ctx.lineWidth = 2.4
      ctx.stroke()
      ctx.restore()
    }
    const poleDist = Math.min(r * 0.34, 140)
    for (let pIdx = 0; pIdx < 2; pIdx++) {
      const pa = pIdx * Math.PI + frame * 0.04
      const px = Math.cos(pa) * poleDist
      const py = Math.sin(pa) * poleDist
      ctx.beginPath()
      ctx.arc(px, py, 10, 0, Math.PI * 2)
      ctx.fillStyle = pIdx === 0 ? 'rgba(251, 113, 133, 0.88)' : 'rgba(56, 189, 248, 0.88)'
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()
    }
    ctx.restore()

    // 5. Perimeter repulsion chevrons pointing OUTWARD
    for (let ci = 0; ci < 10; ci++) {
      const cPulse = (frame * 0.036 + ci * 0.1) % 1
      const cAng = (ci * Math.PI * 2) / 10 - frame * 0.018
      const cDist = r * (0.78 + cPulse * 0.2)
      const cAlpha = Math.sin(cPulse * Math.PI) * 0.68
      ctx.save()
      ctx.rotate(cAng)
      ctx.translate(cDist, 0)
      ctx.beginPath()
      ctx.moveTo(-6, -8)
      ctx.lineTo(6, 0)
      ctx.lineTo(-6, 8)
      ctx.strokeStyle = ci % 2 === 0 ? `rgba(56, 189, 248, ${cAlpha.toFixed(2)})` : `rgba(251, 113, 133, ${cAlpha.toFixed(2)})`
      ctx.lineWidth = 2.4
      ctx.lineCap = 'round'
      ctx.stroke()
      ctx.restore()
    }
    ctx.restore()
  } else if (power === 'vampire_bite') {
    const r = powerEffects?.vampireRadius ?? SNAKE_POWER_RADII.vampireBite
    ctx.save()
    if (isRemote) ctx.globalAlpha = 0.72

    // 1. Crimson Blood-Moon eclipse ground aura
    const vGrad = ctx.createRadialGradient(snake.x, snake.y, 18, snake.x, snake.y, r)
    vGrad.addColorStop(0, 'rgba(225, 29, 72, 0.28)')
    vGrad.addColorStop(0.42, 'rgba(159, 18, 57, 0.18)')
    vGrad.addColorStop(0.82, 'rgba(126, 34, 206, 0.11)')
    vGrad.addColorStop(1, 'rgba(225, 29, 72, 0)')
    ctx.beginPath()
    ctx.arc(snake.x, snake.y, r, 0, Math.PI * 2)
    ctx.fillStyle = vGrad
    ctx.fill()

    ctx.translate(snake.x, snake.y)

    // 2. Staggered crimson sonar waves scanning for rivals
    for (let wi = 0; wi < 3; wi++) {
      const waveP = (frame * 0.025 + wi / 3) % 1
      const wr = r * (0.16 + 0.84 * waveP)
      const wAlpha = Math.max(0, (1 - waveP) * 0.62)
      ctx.beginPath()
      ctx.arc(0, 0, wr, 0, Math.PI * 2)
      ctx.strokeStyle = wi % 2 === 0 ? `rgba(244, 63, 94, ${wAlpha.toFixed(2)})` : `rgba(192, 132, 252, ${wAlpha.toFixed(2)})`
      ctx.lineWidth = 3 - waveP * 1.4
      ctx.stroke()
    }

    // 3. Rotating gothic crimson rune sigil & outer barrier ring
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.96, 0, Math.PI * 2)
    ctx.setLineDash([20, 12])
    ctx.lineDashOffset = -frame * 2.4
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.68)'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.setLineDash([])

    ctx.save()
    ctx.rotate(frame * 0.018)
    for (let ri = 0; ri < 6; ri++) {
      ctx.save()
      ctx.rotate((ri * Math.PI) / 3)
      ctx.beginPath()
      ctx.moveTo(r * 0.35, 0)
      ctx.quadraticCurveTo(r * 0.62, -r * 0.16, r * 0.86, 0)
      ctx.quadraticCurveTo(r * 0.62, r * 0.16, r * 0.35, 0)
      ctx.fillStyle = ri % 2 === 0 ? 'rgba(225, 29, 72, 0.14)' : 'rgba(168, 85, 247, 0.12)'
      ctx.fill()
      ctx.strokeStyle = ri % 2 === 0 ? 'rgba(251, 113, 133, 0.42)' : 'rgba(192, 132, 252, 0.35)'
      ctx.lineWidth = 1.6
      ctx.stroke()
      ctx.restore()
    }
    ctx.restore()

    // 4. Orbiting crimson blood droplets & violet sparks
    for (let pi = 0; pi < 12; pi++) {
      const ang = frame * 0.036 + (pi * Math.PI * 2) / 12
      const rad = r * (0.45 + 0.42 * Math.sin(frame * 0.04 + pi))
      const px = Math.cos(ang) * rad
      const py = Math.sin(ang) * rad
      drawCustomParticleShape(
        ctx,
        px,
        py,
        pi % 2 === 0 ? 4.4 : 3.6,
        pi % 3 === 0 ? '#fda4af' : pi % 2 === 0 ? '#e11d48' : '#c084fc',
        pi % 2 === 0 ? 'heart' : 'star',
        ang
      )
    }
    ctx.restore()
  }
}

function drawSnakePowerFieldAura(
  ctx: CanvasRenderingContext2D,
  snake: Pick<SnakeEntity, 'x' | 'y' | 'angle' | 'mass' | 'activePower' | 'dashTicks' | 'shieldCharges'>,
  frame: number,
  isRemote: boolean,
  powerEffects?: Partial<import('./snakeArenaConfig').SnakePowerEffectsConfig> | null
) {
  const power = snake.activePower
  const hasIronShield = power === 'shield' || (snake.shieldCharges || 0) > 0
  if (hasIronShield) {
    // Shining metallic iron shield ring & orbiting iron rivets around head
    const hr = getSnakeWidthRadius(snake.mass)
    const shieldR = hr * 1.62 + Math.sin(frame * 0.2) * 2.5
    ctx.save()
    ctx.translate(snake.x, snake.y)
    if (isRemote) ctx.globalAlpha = 0.84

    const rimGrad = ctx.createLinearGradient(-shieldR, -shieldR, shieldR, shieldR)
    rimGrad.addColorStop(0, '#64748b')
    rimGrad.addColorStop(0.35, '#f8fafc')
    rimGrad.addColorStop(0.65, '#38bdf8')
    rimGrad.addColorStop(1, '#94a3b8')

    ctx.beginPath()
    ctx.arc(0, 0, shieldR, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)'
    ctx.fill()
    ctx.lineWidth = 4.5
    ctx.strokeStyle = rimGrad
    ctx.stroke()

    ctx.rotate(frame * 0.04)
    ctx.beginPath()
    ctx.arc(0, 0, shieldR + 5, 0, Math.PI * 2)
    ctx.setLineDash([14, 10])
    ctx.lineWidth = 2
    ctx.strokeStyle = '#e0f2fe'
    ctx.stroke()
    ctx.setLineDash([])

    for (let ri = 0; ri < 4; ri++) {
      const ra = (ri * Math.PI) / 2
      ctx.beginPath()
      ctx.arc(Math.cos(ra) * shieldR, Math.sin(ra) * shieldR, 4, 0, Math.PI * 2)
      ctx.fillStyle = '#f8fafc'
      ctx.fill()
      ctx.lineWidth = 1.4
      ctx.strokeStyle = '#334155'
      ctx.stroke()
    }
    ctx.restore()
  }

  if (!power) return
  if (isRemote && power === 'stealth_cloak') return

  const pMeta = SNAKE_POWERS[power]
  if (power === 'lightning_dash') {
    const r = getSnakeWidthRadius(snake.mass)
    const whipReach = (powerEffects?.lightningReachPx ?? SNAKE_POWER_RADII.lightningDashWhip) + r * 1.1
    const shockR = SNAKE_POWER_RADII.lightningDashShock
    const dashTicks = snake.dashTicks || 0
    const surgeActive = dashTicks > 0 || (isRemote && frame % 120 < LIGHTNING_WHIP_SURGE_DURATION_TICKS)
    const surgeProg =
      dashTicks > 0
        ? Math.max(0, Math.min(1, 1 - dashTicks / LIGHTNING_WHIP_SURGE_DURATION_TICKS))
        : (frame % 120) / LIGHTNING_WHIP_SURGE_DURATION_TICKS

    ctx.save()
    ctx.translate(snake.x, snake.y)
    ctx.rotate(snake.angle)
    if (isRemote) ctx.globalAlpha = 0.78

    // Subtle holographic frontal whip range arc for local player
    if (!isRemote) {
      ctx.beginPath()
      ctx.arc(0, 0, whipReach, -LIGHTNING_WHIP_CONE_HALF_ANGLE, LIGHTNING_WHIP_CONE_HALF_ANGLE)
      ctx.strokeStyle = surgeActive ? 'rgba(253, 224, 71, 0.52)' : 'rgba(56, 189, 248, 0.24)'
      ctx.lineWidth = surgeActive ? 3 : 1.8
      ctx.setLineDash([14, 10])
      ctx.lineDashOffset = -frame * 3.5
      ctx.stroke()
      ctx.setLineDash([])
    }

    // Armed head electric whiskers (always visible while Chicote is active)
    for (const side of [-1, 1]) {
      const flick = Math.sin(frame * 0.48 + side) * 0.18
      ctx.beginPath()
      ctx.moveTo(r * 0.7, side * r * 0.5)
      ctx.lineTo(r * 1.8, side * (r * 1.1 + flick * 24))
      ctx.lineTo(r * 2.9, side * (r * 0.45 - flick * 18))
      ctx.strokeStyle = '#38bdf8'
      ctx.lineWidth = 2.6
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.stroke()
    }

    if (surgeActive) {
      // Expanding shock core ring around head
      const ringR = shockR * (0.42 + surgeProg * 0.65)
      ctx.beginPath()
      ctx.arc(0, 0, ringR, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(253, 224, 71, ${((1 - surgeProg) * 0.72).toFixed(2)})`
      ctx.lineWidth = 4.5 - surgeProg * 2.5
      ctx.stroke()

      // Dynamic sweeping S-curve Electric Whip lashing across the frontal cone!
      const sweepDir = Math.floor(frame / 120) % 2 === 0 ? 1 : -1
      const tipAngle = sweepDir * (-0.98 + surgeProg * 1.96)
      const whipLen = whipReach * (0.45 + Math.sin(Math.min(1, surgeProg * 1.35) * Math.PI * 0.5) * 0.55)
      const tipX = Math.cos(tipAngle) * whipLen
      const tipY = Math.sin(tipAngle) * whipLen

      const c1Angle = tipAngle * 0.35 - sweepDir * 0.55
      const c2Angle = tipAngle * 0.78 + sweepDir * 0.42
      const c1x = Math.cos(c1Angle) * whipLen * 0.38
      const c1y = Math.sin(c1Angle) * whipLen * 0.38
      const c2x = Math.cos(c2Angle) * whipLen * 0.72
      const c2y = Math.sin(c2Angle) * whipLen * 0.72

      const whipAlpha = Math.max(0.15, 1 - Math.max(0, surgeProg - 0.55) * 1.9)
      ctx.save()
      ctx.globalAlpha *= whipAlpha
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      // Outer cyan plasma aura
      ctx.beginPath()
      ctx.moveTo(r * 0.85, 0)
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tipX, tipY)
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.52)'
      ctx.lineWidth = 16
      ctx.stroke()

      // Mid neon gold lightning whip
      ctx.beginPath()
      ctx.moveTo(r * 0.85, 0)
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tipX, tipY)
      ctx.strokeStyle = '#fde047'
      ctx.lineWidth = 7
      ctx.stroke()

      // White-hot inner core
      ctx.beginPath()
      ctx.moveTo(r * 0.85, 0)
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tipX, tipY)
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 2.6
      ctx.stroke()

      // Branching fork bolts off the whip spine
      for (let fi = 0; fi < 3; fi++) {
        const fBaseX = fi === 0 ? c1x : fi === 1 ? c2x : tipX * 0.88
        const fBaseY = fi === 0 ? c1y : fi === 1 ? c2y : tipY * 0.88
        const forkA = tipAngle + (fi % 2 === 0 ? 0.55 : -0.62) + Math.sin(frame * 0.9 + fi) * 0.25
        const forkLen = 36 + fi * 12
        ctx.beginPath()
        ctx.moveTo(fBaseX, fBaseY)
        ctx.lineTo(
          fBaseX + Math.cos(forkA) * forkLen * 0.55,
          fBaseY + Math.sin(forkA) * forkLen * 0.55
        )
        ctx.lineTo(
          fBaseX + Math.cos(forkA + 0.28) * forkLen,
          fBaseY + Math.sin(forkA + 0.28) * forkLen
        )
        ctx.strokeStyle = fi % 2 === 0 ? '#fef08a' : '#38bdf8'
        ctx.lineWidth = 2.2
        ctx.stroke()
      }

      // Tip impact crackle starburst
      drawCustomParticleShape(ctx, tipX, tipY, 11, '#ffffff', 'star', frame * 0.25)
      drawCustomParticleShape(ctx, tipX, tipY, 7.5, '#fde047', 'star', -frame * 0.32)
      ctx.restore()
    }

    ctx.restore()
  } else if (power === 'phoenix') {
    const r = getSnakeWidthRadius(snake.mass)
    const wingBeat = Math.sin(frame * 0.22) * 0.18
    ctx.save()
    ctx.translate(snake.x, snake.y)
    ctx.rotate(snake.angle)
    if (isRemote) ctx.globalAlpha = 0.72
    ;[-1, 1].forEach(side => {
      const baseAngle = side * (2.12 + wingBeat)
      ctx.save()
      ctx.rotate(baseAngle)
      ctx.beginPath()
      ctx.moveTo(r * 0.45, 0)
      ctx.quadraticCurveTo(r * 1.45, side * r * 0.85, r * 2.35, side * r * 0.15)
      ctx.quadraticCurveTo(r * 1.55, -side * r * 0.42, r * 0.45, 0)
      ctx.closePath()
      ctx.fillStyle = side === 1 ? 'rgba(251, 146, 60, 0.56)' : 'rgba(250, 204, 21, 0.52)'
      ctx.fill()
      ctx.strokeStyle = '#fde047'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.restore()
    })
    ctx.restore()
  }

  if (power === 'vampire_bite') {
    const vr = getSnakeWidthRadius(snake.mass)
    const flap = Math.sin(frame * 0.24) * 0.16
    ctx.save()
    ctx.translate(snake.x, snake.y)
    ctx.rotate(snake.angle)
    if (isRemote) ctx.globalAlpha = 0.78
    // Crimson Vampire Shadow Wings
    ;[-1, 1].forEach(side => {
      ctx.save()
      ctx.scale(1, side)
      ctx.rotate(flap)
      ctx.beginPath()
      ctx.moveTo(-vr * 0.2, vr * 0.72)
      ctx.quadraticCurveTo(-vr * 1.15, vr * 2.5, -vr * 2.35, vr * 1.95)
      ctx.quadraticCurveTo(-vr * 1.6, vr * 1.35, -vr * 1.9, vr * 0.85)
      ctx.quadraticCurveTo(-vr * 1.1, vr * 0.9, -vr * 0.45, vr * 0.52)
      ctx.closePath()
      ctx.fillStyle = 'rgba(159, 18, 57, 0.62)'
      ctx.fill()
      ctx.strokeStyle = '#fb7185'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.restore()
    })
    // Twin gleaming razor fangs projecting forward
    ;[-1, 1].forEach(side => {
      ctx.beginPath()
      ctx.moveTo(vr * 0.75, side * vr * 0.42)
      ctx.lineTo(vr * 1.65, side * vr * 0.24)
      ctx.lineTo(vr * 0.85, side * vr * 0.14)
      ctx.closePath()
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      ctx.strokeStyle = '#e11d48'
      ctx.lineWidth = 1.6
      ctx.stroke()
    })
    ctx.restore()
  }

  const auraR =
    power === 'chrono_field'
      ? (powerEffects?.chronoRadius ?? SNAKE_POWER_RADII.chronoField)
      : power === 'midas_touch'
        ? SNAKE_POWER_RADII.midasTouch
        : power === 'magnet'
          ? (powerEffects?.magnetRadius ?? SNAKE_POWER_RADII.magnet)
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
    if (power === 'midas_touch') {
      const ringR = auraR + Math.sin(frame * 0.18) * 16
      for (let mi = 0; mi < 6; mi++) {
        const ma = frame * 0.03 + (mi * Math.PI * 2) / 6
        const mx = snake.x + Math.cos(ma) * ringR
        const my = snake.y + Math.sin(ma) * ringR
        drawCustomParticleShape(ctx, mx, my, mi % 2 === 0 ? 7 : 5, mi % 2 === 0 ? '#ffffff' : '#fef08a', 'star', ma)
      }
    }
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

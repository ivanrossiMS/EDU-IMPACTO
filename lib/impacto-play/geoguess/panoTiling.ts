export interface GeoTileGrid {
  cols: number
  rows: number
}

export interface GeoTileSourceMeta {
  tileTemplate: string
  tileCols: number
  tileRows: number
}

export interface PrioritizedTile {
  col: number
  row: number
  key: string
  tier: 0 | 1 | 2
  distSq: number
}

const MIN_COLS = 2
const MAX_COLS = 32
const MIN_ROWS = 2
const MAX_ROWS = 16

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}

export function extractPanoramaxTileMeta(
  feature: any,
  isUnhealthyHost?: (url: string) => boolean
): GeoTileSourceMeta | null {
  const rawTpl = feature?.asset_templates?.tiles?.href
  if (typeof rawTpl !== 'string') return null
  const tpl = rawTpl.trim()
  if (!tpl.startsWith('https://')) return null
  if (!tpl.includes('{TileCol}') || !tpl.includes('{TileRow}')) return null
  if (isUnhealthyHost) {
    const sampleUrl = tpl.replace('{TileCol}', '0').replace('{TileRow}', '0')
    if (isUnhealthyHost(sampleUrl)) return null
  }

  const tileMatrix = feature?.properties?.['tiles:tile_matrix_sets']?.geovisio?.tileMatrix
  if (!Array.isArray(tileMatrix) || tileMatrix.length === 0) return null

  let bestCols = 0
  let bestRows = 0
  let bestGridArea = 0
  let bestTileArea = -1
  for (const tm of tileMatrix) {
    if (!tm) continue
    const cols = Number(tm.matrixWidth)
    const rows = Number(tm.matrixHeight)
    if (
      !Number.isInteger(cols) ||
      !Number.isInteger(rows) ||
      cols < MIN_COLS ||
      cols > MAX_COLS ||
      rows < MIN_ROWS ||
      rows > MAX_ROWS
    ) {
      continue
    }
    const gridArea = cols * rows
    const tw = Number(tm.tileWidth)
    const th = Number(tm.tileHeight)
    const tileArea = Number.isFinite(tw) && Number.isFinite(th) && tw > 0 && th > 0 ? tw * th : 0
    if (gridArea > bestGridArea || (gridArea === bestGridArea && tileArea > bestTileArea)) {
      bestCols = cols
      bestRows = rows
      bestGridArea = gridArea
      bestTileArea = tileArea
    }
  }
  if (bestGridArea === 0) return null

  return {
    tileTemplate: tpl,
    tileCols: bestCols,
    tileRows: bestRows,
  }
}

export function buildPanoramaxTileUrl(template: string, col: number, row: number): string {
  return template.replace(/\{TileCol\}/g, String(col)).replace(/\{TileRow\}/g, String(row))
}

function tileCenterDistSq(
  col: number,
  row: number,
  cols: number,
  rows: number,
  centerU: number,
  centerVTop: number
): number {
  const tileU = (col + 0.5) / cols
  const tileVTop = (row + 0.5) / rows
  const rawDu = Math.abs(tileU - centerU)
  const du = Math.min(rawDu, 1 - rawDu)
  // Scale V distance relative to U (180° vs 360°) so angular distance is isotropic
  const dv = (tileVTop - centerVTop) * 0.5
  return du * du + dv * dv
}

export function getInitialCenterTileCoords(
  cols: number,
  rows: number,
  maxTiles = 6
): Array<{ col: number; row: number }> {
  if (cols < MIN_COLS || rows < MIN_ROWS || maxTiles <= 0) return []
  const centerU = 0.5
  const centerVTop = 0.5
  const coords: Array<{ col: number; row: number; distSq: number }> = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      coords.push({
        col,
        row,
        distSq: tileCenterDistSq(col, row, cols, rows, centerU, centerVTop),
      })
    }
  }
  coords.sort((a, b) => {
    if (Math.abs(a.distSq - b.distSq) > 1e-9) return a.distSq - b.distSq
    // Deterministic tie-breaking: upper-horizon row first, then left-to-right
    if (a.row !== b.row) return a.row - b.row
    return a.col - b.col
  })
  return coords.slice(0, maxTiles).map(({ col, row }) => ({ col, row }))
}

function dirToTileCoord(
  dx: number,
  dy: number,
  dz: number,
  cols: number,
  rows: number
): { col: number; row: number } {
  const pitchRad = Math.asin(clamp(dy, -1, 1))
  const yawRad = Math.atan2(dz, dx)
  const yawDeg = (yawRad * 180) / Math.PI
  const pitchDeg = (pitchRad * 180) / Math.PI
  const u = (((0.5 + yawDeg / 360) % 1) + 1) % 1
  const vTop = clamp(0.5 - pitchDeg / 180, 0, 0.999999)
  const col = Math.floor(u * cols) % cols
  const row = Math.min(rows - 1, Math.max(0, Math.floor(vTop * rows)))
  return { col, row }
}

/**
 * Computes viewport-prioritized tiles matching GeoPanorama360Stage's
 * createOrientedSphereGeometry (`scale(-1, 1, 1); rotateY(Math.PI)`):
 *   phi   = degToRad(90 - pitchDeg)
 *   theta = degToRad(yawDeg)
 *   fwd   = (sin(phi)*cos(theta), cos(phi), sin(phi)*sin(theta))
 *   yaw=0, pitch=0 -> u=0.5, vTop=0.5
 */
export function computePrioritizedTilesForCamera(params: {
  yawDeg: number
  pitchDeg: number
  fovDeg: number
  aspect: number
  cols: number
  rows: number
  overscan?: number
}): { visibleKeys: Set<string>; queue: PrioritizedTile[] } {
  const { yawDeg, pitchDeg, fovDeg, aspect, cols, rows } = params
  const overscan = params.overscan ?? 1.08
  const visibleKeys = new Set<string>()

  const phi = ((90 - clamp(pitchDeg, -89.5, 89.5)) * Math.PI) / 180
  const theta = (yawDeg * Math.PI) / 180
  const fx = Math.sin(phi) * Math.cos(theta)
  const fy = Math.cos(phi)
  const fz = Math.sin(phi) * Math.sin(theta)

  // Three.js lookAt right = normalize(forward x worldUp(0,1,0))
  let rx = -fz
  const ry = 0
  let rz = fx
  const rLen = Math.hypot(rx, rz)
  if (rLen > 1e-6) {
    rx /= rLen
    rz /= rLen
  } else {
    rx = 0
    rz = 1
  }

  // camera up = right x forward
  const ux = ry * fz - rz * fy
  const uy = rz * fx - rx * fz
  const uz = rx * fy - ry * fx

  const safeAspect = Number.isFinite(aspect) && aspect > 0.1 ? aspect : 16 / 9
  const halfTanV = Math.tan((clamp(fovDeg, 10, 120) * Math.PI) / 360)
  const halfTanH = halfTanV * safeAspect

  const samplesX = 7
  const samplesY = 5
  for (let sy = 0; sy < samplesY; sy++) {
    const ny = ((sy / (samplesY - 1)) * 2 - 1) * overscan
    for (let sx = 0; sx < samplesX; sx++) {
      const nx = ((sx / (samplesX - 1)) * 2 - 1) * overscan
      const vx = fx + rx * (nx * halfTanH) + ux * (ny * halfTanV)
      const vy = fy + ry * (nx * halfTanH) + uy * (ny * halfTanV)
      const vz = fz + rz * (nx * halfTanH) + uz * (ny * halfTanV)
      const vLen = Math.hypot(vx, vy, vz) || 1
      const { col, row } = dirToTileCoord(vx / vLen, vy / vLen, vz / vLen, cols, rows)
      visibleKeys.add(`${col}_${row}`)
    }
  }

  const centerU = (((0.5 + yawDeg / 360) % 1) + 1) % 1
  const centerVTop = clamp(0.5 - pitchDeg / 180, 0, 0.999999)

  const queue: PrioritizedTile[] = []
  for (let row = 0; row < rows; row++) {
    const isHorizon = rows >= 4 ? row >= 1 && row <= rows - 2 : true
    for (let col = 0; col < cols; col++) {
      const key = `${col}_${row}`
      const tier: 0 | 1 | 2 = visibleKeys.has(key) ? 0 : isHorizon ? 1 : 2
      const distSq = tileCenterDistSq(col, row, cols, rows, centerU, centerVTop)
      queue.push({ col, row, key, tier, distSq })
    }
  }

  queue.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier
    if (Math.abs(a.distSq - b.distSq) > 1e-9) return a.distSq - b.distSq
    if (a.row !== b.row) return a.row - b.row
    return a.col - b.col
  })

  return { visibleKeys, queue }
}

export function getPrioritizedTileCoordsForView(params: {
  yawDeg: number
  pitchDeg?: number
  fovDeg?: number
  aspect?: number
  cols: number
  rows: number
  maxTiles?: number
}): Array<{ col: number; row: number }> {
  const { cols, rows } = params
  const maxTiles = params.maxTiles ?? 6
  if (cols < MIN_COLS || rows < MIN_ROWS || maxTiles <= 0) return []
  const { queue } = computePrioritizedTilesForCamera({
    yawDeg: params.yawDeg,
    pitchDeg: params.pitchDeg ?? 0,
    fovDeg: params.fovDeg ?? 74,
    aspect: params.aspect ?? 16 / 9,
    cols,
    rows,
  })
  return queue.slice(0, maxTiles).map(({ col, row }) => ({ col, row }))
}

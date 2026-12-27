import * as THREE from 'three'
import { HEAD, headSurfaceZ, headTopY } from '../anatomy'
import { Kit, mix, shade, type V3 } from '../kit'
import type { PartBuilders } from '../types'

/**
 * Ponto exato na superfície lateral/frontal/traseira do crânio (caixa arredondada)
 * para um ângulo `angle` em XZ (`0 = +Z` frente, `π/2 = +X` direita) e altura `y`.
 */
function headPerimeterPoint(angle: number, y: number, offset = 0): V3 {
  const [hx, hy, hz] = HEAD.half
  const r = HEAD.rad
  const cx = hx - r
  const cz = hz - r
  const dy = Math.max(Math.abs(y) - (hy - r), 0)
  const ux = Math.sin(angle)
  const uz = Math.cos(angle)

  let lo = 0.05
  let hi = 1.4
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) * 0.5
    const dx = Math.max(Math.abs(mid * ux) - cx, 0)
    const dz = Math.max(Math.abs(mid * uz) - cz, 0)
    if (dx * dx + dy * dy + dz * dz < r * r) lo = mid
    else hi = mid
  }
  const dist = (lo + hi) * 0.5 + offset
  return [dist * ux, y, dist * uz]
}

/**
 * Ponto exato no contorno XY da cabeça (para tiaras e elásticos laterais/queixo) em um dado `z`.
 */
function headProfileXY(angleFromTop: number, z = 0.04, offset = 0): V3 {
  const [hx, hy, hz] = HEAD.half
  const r = HEAD.rad
  const cx = hx - r
  const cy = hy - r
  const dz = Math.max(Math.abs(z) - (hz - r), 0)
  const ux = Math.sin(angleFromTop)
  const uy = Math.cos(angleFromTop)

  let lo = 0.05
  let hi = 1.4
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) * 0.5
    const dx = Math.max(Math.abs(mid * ux) - cx, 0)
    const dy = Math.max(Math.abs(mid * uy) - cy, 0)
    if (dx * dx + dy * dy + dz * dz < r * r) lo = mid
    else hi = mid
  }
  const dist = (lo + hi) * 0.5 + offset
  return [dist * ux, dist * uy, z]
}

/** Clareia cores muito escuras e escurece cores muito claras para detalhes sempre visíveis. */
function contrastShade(c: THREE.ColorRepresentation, amt = 0.14): THREE.Color {
  const col = new THREE.Color(c)
  const hsl = { h: 0, s: 0, l: 0 }
  col.getHSL(hsl)
  const dir = hsl.l < 0.28 ? 1 : -1
  return shade(col, dir * Math.abs(amt))
}

/**
 * Geometria de aba curva para boné de beisebol:
 * encaixa rente na borda frontal da cúpula (v=0), projeta-se para a frente com arco lateral (∩)
 * e borda frontal arredondada.
 */
function buildCapVisorGeo(k: Kit, width = 0.55, length = 0.62, arch = 0.09, thick = 0.048): THREE.BufferGeometry {
  const nu = 28
  const profSteps = 22
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const halfT = thick * 0.5
  const sampleProfile = (sIdx: number): { v: number; t: number } => {
    if (sIdx <= 9) {
      const f = sIdx / 9
      return { v: f, t: halfT * (1 - 0.16 * f) }
    }
    if (sIdx <= 13) {
      const a = ((sIdx - 9) / 4) * Math.PI
      return { v: 1 + (0.045 / length) * Math.sin(a), t: halfT * 0.84 * Math.cos(a) }
    }
    const f = 1 - (sIdx - 13) / (profSteps - 13)
    return { v: f, t: -halfT * (1 - 0.16 * f) }
  }

  const ringStride = profSteps + 1
  for (let iu = 0; iu <= nu; iu++) {
    const u = (iu / nu) * 2 - 1
    const theta0 = u * 1.15
    const theta1 = u * 0.92
    const x0 = width * 0.98 * Math.sin(theta0)
    const z0 = width * 0.98 * Math.cos(theta0) - 0.02
    const taper = Math.max(0, Math.cos(u * Math.PI * 0.5))
    const x1 = x0 + (width * 0.98 * Math.sin(theta1) - x0) * taper
    const z1 = z0 + length * Math.pow(taper, 0.72)

    for (let ip = 0; ip <= profSteps; ip++) {
      const { v, t } = sampleProfile(ip)
      const x = x0 + (x1 - x0) * v
      const z = z0 + (z1 - z0) * v
      const yBase = (-arch * u * u * v - 0.03 * v) * taper
      positions.push(x, yBase + t * (0.35 + 0.65 * taper), z)
      uvs.push(iu / nu, ip / profSteps)
    }
  }

  for (let iu = 0; iu < nu; iu++) {
    for (let ip = 0; ip < profSteps; ip++) {
      const a = iu * ringStride + ip
      const b = (iu + 1) * ringStride + ip
      const c = (iu + 1) * ringStride + (ip + 1)
      const d = iu * ringStride + (ip + 1)
      indices.push(a, d, b, b, d, c)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  k.disposables.push(geo)
  return geo
}

/**
 * Chifre curvo afilado com seção circular suave (sem emendas visíveis).
 */
function buildCurvedHornGeo(
  k: Kit,
  points: V3[],
  rBase: number,
  rTip: number,
  segU = 26,
  segV = 18
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)))
  const frames = curve.computeFrenetFrames(segU, false)
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU
    const p = curve.getPointAt(u)
    const N = frames.normals[iu]
    const B = frames.binormals[iu]
    const r = iu === segU ? 0.002 : rBase * Math.pow(1 - u, 0.72) + rTip * u

    for (let iv = 0; iv <= segV; iv++) {
      const v = (iv / segV) * Math.PI * 2
      const cs = Math.cos(v)
      const sn = Math.sin(v)
      positions.push(
        p.x + r * (cs * N.x + sn * B.x),
        p.y + r * (cs * N.y + sn * B.y),
        p.z + r * (cs * N.z + sn * B.z)
      )
      uvs.push(u, iv / segV)
    }
  }

  const stride = segV + 1
  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = iu * stride + iv
      const b = (iu + 1) * stride + iv
      const c = (iu + 1) * stride + (iv + 1)
      const d = iu * stride + (iv + 1)
      indices.push(a, b, d, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  k.disposables.push(geo)
  return geo
}

/** Fita de pano chata e fluida (para pontas da bandana ninja). */
function buildClothTailGeo(
  k: Kit,
  points: V3[],
  wStart: number,
  wEnd: number,
  thick = 0.024,
  segU = 20
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)))
  const profSteps = 12
  const positions: number[] = []
  const indices: number[] = []
  const upHint = new THREE.Vector3(0, 0.88, 0.48).normalize()
  const stride = profSteps + 1

  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU
    const p = curve.getPointAt(u)
    const T = curve.getTangentAt(u).normalize()
    const side = new THREE.Vector3().crossVectors(T, upHint).normalize()
    const normal = new THREE.Vector3().crossVectors(side, T).normalize()
    // Afina suavemente bem na pontinha final
    const tipTaper = u > 0.85 ? 1 - ((u - 0.85) / 0.15) * 0.35 : 1
    const hw = (wStart + (wEnd - wStart) * u) * 0.5 * tipTaper
    const ht = thick * 0.5 * (1 - 0.25 * u)

    for (let ip = 0; ip <= profSteps; ip++) {
      const a = (ip / profSteps) * Math.PI * 2
      const cs = Math.cos(a)
      const sn = Math.sin(a)
      positions.push(
        p.x + side.x * cs * hw + normal.x * sn * ht,
        p.y + side.y * cs * hw + normal.y * sn * ht,
        p.z + side.z * cs * hw + normal.z * sn * ht
      )
    }
  }

  for (let iu = 0; iu < segU; iu++) {
    for (let ip = 0; ip < profSteps; ip++) {
      const a = iu * stride + ip
      const b = (iu + 1) * stride + ip
      const c = (iu + 1) * stride + (ip + 1)
      const d = iu * stride + (ip + 1)
      indices.push(a, d, b, b, d, c)
    }
  }

  // Fecha a ponta final da fita
  const tipCenterIdx = positions.length / 3
  const pEnd = curve.getPointAt(1)
  positions.push(pEnd.x, pEnd.y, pEnd.z)
  const lastRing = segU * stride
  for (let ip = 0; ip < profSteps; ip++) {
    indices.push(lastRing + ip, lastRing + ip + 1, tipCenterIdx)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  k.disposables.push(geo)
  return geo
}

/**
 * Faixa fechada que abraça o contorno exato do crânio, podendo inclinar de `yFront` a `yBack`.
 */
function buildHeadbandGeo(k: Kit, yFront: number, yBack: number, height: number, thick: number, seg = 56): THREE.BufferGeometry {
  const profSteps = 10
  const halfH = height * 0.5
  const positions: number[] = []
  const indices: number[] = []

  const prof: Array<[number, number]> = []
  for (let i = 0; i <= profSteps; i++) {
    const a = (i / profSteps) * Math.PI * 2
    prof.push([Math.sin(a) * halfH, (Math.cos(a) * 0.5 + 0.5) * thick])
  }

  const stride = profSteps + 1
  for (let i = 0; i <= seg; i++) {
    const angle = (i / seg) * Math.PI * 2
    const tBack = 0.5 - 0.5 * Math.cos(angle)
    const y = yFront + (yBack - yFront) * tBack
    const [bx, by, bz] = headPerimeterPoint(angle, y, -0.004)
    const lenXZ = Math.hypot(bx, bz) || 1
    const nx = bx / lenXZ
    const nz = bz / lenXZ

    for (let ip = 0; ip <= profSteps; ip++) {
      const [dy, out] = prof[ip]
      positions.push(bx + nx * out, by + dy, bz + nz * out)
    }
  }

  for (let i = 0; i < seg; i++) {
    for (let ip = 0; ip < profSteps; ip++) {
      const a = i * stride + ip
      const b = (i + 1) * stride + ip
      const c = (i + 1) * stride + (ip + 1)
      const d = i * stride + (ip + 1)
      indices.push(a, b, d, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  k.disposables.push(geo)
  return geo
}

function makePompom(k: Kit, r: number, mat: THREE.Material, pos: V3): THREE.Group {
  const g = k.group(pos)
  g.add(k.sph(r * 0.72, mat))
  const dirs: V3[] = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -0.7, 0],
    [0, 0, 1], [0, 0, -1], [0.7, 0.7, 0.3], [-0.7, 0.7, 0.3],
    [0.7, 0.5, -0.6], [-0.7, 0.5, -0.6],
  ]
  for (const [dx, dy, dz] of dirs) {
    const m = Math.hypot(dx, dy, dz) || 1
    g.add(k.sph(r * 0.48, mat, [(dx / m) * r * 0.42, (dy / m) * r * 0.42, (dz / m) * r * 0.42], undefined, undefined, 16))
  }
  return g
}

/** Avalia ponto (r, y) e normal (nr, ny) num perfil de revolução (lathe) por parâmetro t ∈ [0, 1]. */
function sampleLatheProfile(profile: Array<[number, number]>, t: number): { r: number; y: number; nr: number; ny: number } {
  const segs = profile.length - 1
  const scaled = Math.min(segs - 0.0001, Math.max(0, t * segs))
  const i = Math.floor(scaled)
  const f = scaled - i
  const [r0, y0] = profile[i]
  const [r1, y1] = profile[i + 1]
  const dr = r1 - r0
  const dy = y1 - y0
  const len = Math.hypot(dr, dy) || 1
  // Para perfil subindo (dy > 0, dr < 0), normal externa aponta para (+r, +y) = (dy, -dr)
  return {
    r: r0 + dr * f,
    y: y0 + dy * f,
    nr: dy / len,
    ny: -dr / len,
  }
}

/**
 * Chapéus (grupo A). Coordenadas: espaço da CABEÇA (origem no centro da cabeça, frente = +Z).
 * O topo do crânio fica em y ≈ 0.65 (plano em |x|<0.3, |z|<0.22) — use headTopY(x, z).
 */
export const HATS: PartBuilders = {
  /** 🍊 Laranja Zen — o meme da capivara com laranja na cabeça. Cores fixas. */
  orange: ({ k, rig }) => {
    const y = headTopY(0, 0)
    const tex = k.canvasTex('hat:orange_peel', 128, 128, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h)
      grad.addColorStop(0, '#ffa928')
      grad.addColorStop(0.55, '#fb8c1a')
      grad.addColorStop(1, '#e66e0d')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = 'rgba(180, 75, 5, 0.22)'
      for (let i = 0; i < 160; i++) {
        const px = ((i * 73) % 127) + 0.5
        const py = ((i * 41) % 127) + 0.5
        ctx.fillRect(px, py, 2, 2)
      }
    })
    const skin = k.std('#ffffff', { rough: 0.44, map: tex })
    rig.head.add(k.sph(0.3, skin, [0, y + 0.22, 0.02], [1.04, 0.9, 1.04]))
    rig.head.add(k.cyl(0.024, 0.032, 0.09, k.std('#5b3a12'), [0, y + 0.5, 0.02], 16, [0.06, 0, -0.06]))
    const leafMat = k.std('#2ea44f', { rough: 0.45 })
    rig.head.add(k.sph(0.125, leafMat, [0.1, y + 0.515, 0.03], [1.45, 0.22, 0.82], [0.08, 0.15, 0.32]))
    rig.head.add(k.sph(0.075, k.std('#4ade80', { rough: 0.45 }), [-0.06, y + 0.51, 0.04], [1.3, 0.2, 0.75], [0, -0.2, -0.45]))
  },

  /** 🧢 Boné — boné de beisebol estruturado com cúpula alta, aba curva e painéis. */
  cap: ({ k, rig, color }) => {
    const main = k.std(color, { rough: 0.55 })
    const dark = k.std(contrastShade(color, 0.12), { rough: 0.56 })
    const underVisor = k.std(contrastShade(color, 0.24), { rough: 0.65 })
    const stitch = k.std(contrastShade(color, 0.18), { rough: 0.62 })

    // Senta limpo acima das orelhas, cúpula alta e redonda
    const g = k.group([0, 0.54, 0.04], [-0.08, 0, 0])
    const rx = 0.63
    const ry = 0.59
    const rz = 0.65

    g.add(k.dome(1, main, [0, 0, 0], [rx, ry, rz]))

    // Costuras dos 6 painéis
    for (let i = 0; i < 3; i++) {
      const seam = k.tor(1.003, 0.011, stitch, [0, 0, 0], Math.PI, [0, (i * Math.PI) / 3, 0], 32)
      seam.scale.set(rx, ry, rz)
      g.add(seam)
    }

    // Ilhós respiráveis sutis no alto dos painéis
    for (const sx of [-1, 1]) {
      g.add(k.tor(0.023, 0.008, stitch, [sx * 0.23, 0.47, 0.28], Math.PI * 2, [-0.55, sx * 0.35, 0], 16))
      g.add(k.tor(0.023, 0.008, stitch, [sx * 0.46, 0.33, 0.02], Math.PI * 2, [0, sx * Math.PI / 2, 0.52], 16))
    }

    // Botão no topo
    g.add(k.sph(0.075, dark, [0, ry + 0.01, 0], [1.15, 0.65, 1.15]))

    // Aba curva na frente (encaixe suave nas têmporas sem pontas laterais)
    const visorGeo = buildCapVisorGeo(k, 0.62, 0.66, 0.085, 0.05)
    const visor = new THREE.Mesh(visorGeo, dark)
    visor.position.set(0, 0.012, 0.02)
    visor.rotation.x = 0.03
    visor.castShadow = true
    visor.receiveShadow = true
    g.add(visor)

    const underGeo = buildCapVisorGeo(k, 0.59, 0.62, 0.085, 0.022)
    const under = new THREE.Mesh(underGeo, underVisor)
    under.position.set(0, -0.002, 0.02)
    under.rotation.x = 0.03
    g.add(under)

    // Borda inferior + tira snapback ajustável atrás
    const rim = k.tor(1.005, 0.022, dark, [0, 0.005, 0], Math.PI * 1.66, [Math.PI / 2, 0, Math.PI * 0.67], 40)
    rim.scale.set(rx, rz, 1)
    g.add(rim)
    const strap = k.tor(1.032, 0.026, k.std('#e2e8f0', { rough: 0.42 }), [0, 0.06, 0], Math.PI * 0.36, [Math.PI / 2, 0, -Math.PI * 0.68], 20)
    strap.scale.set(rx, rz, 1)
    g.add(strap)

    rig.head.add(g)
  },

  /** 🦆 Patinho de Borracha — patinho amarelo brilhante sentado na cabeça. */
  duck: ({ k, rig, color }) => {
    const y = headTopY(0, 0) - 0.015
    const bodyMat = k.std(color, { rough: 0.24, metal: 0.04 })
    const wingMat = k.std(shade(color, -0.08), { rough: 0.28 })
    const billMat = k.std('#f97316', { rough: 0.24 })
    const billDark = k.std('#ea580c', { rough: 0.3 })
    const eyeMat = k.std('#110a08', { rough: 0.1 })

    const g = k.group([0, y, 0.02])
    g.add(k.sph(0.265, bodyMat, [0, 0.175, -0.03], [1.05, 0.84, 1.26]))
    g.add(k.cone(0.115, 0.22, bodyMat, [0, 0.28, -0.31], 20, [-0.88, 0, 0]))
    g.add(k.sph(0.055, bodyMat, [0, 0.34, -0.38]))

    for (const sx of [-1, 1]) {
      g.add(k.sph(0.14, wingMat, [sx * 0.255, 0.195, -0.03], [0.44, 0.68, 1.12], [0.1, 0, -sx * 0.2]))
    }

    g.add(k.sph(0.21, bodyMat, [0, 0.43, 0.13], [1.03, 0.96, 1.0]))
    g.add(k.cone(0.052, 0.12, bodyMat, [0, 0.635, 0.10], 16, [-0.36, 0, 0.1]))

    // Bico laranja largo e clássico de patinho de borracha
    g.add(k.sph(0.11, billMat, [0, 0.405, 0.35], [1.26, 0.39, 1.18], [0.05, 0, 0]))
    g.add(k.sph(0.088, billDark, [0, 0.365, 0.325], [1.08, 0.32, 0.96], [0.16, 0, 0]))

    for (const sx of [-1, 1]) {
      g.add(k.sph(0.036, eyeMat, [sx * 0.106, 0.47, 0.29]))
      g.add(k.sph(0.014, k.basic('#ffffff'), [sx * 0.116, 0.482, 0.32]))
      g.add(k.sph(0.045, k.basic('#fb7185', 0.48), [sx * 0.152, 0.40, 0.25], [1, 0.72, 0.35]))
    }

    rig.head.add(g)
  },

  /** 🧶 Gorro com Pompom — tricô com barra dobrada, listras/ranhuras e pompom fofo. */
  beanie: ({ k, rig, color }) => {
    const knitTex = k.canvasTex('hat:beanie_knit_v2', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#efefef'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, h * 0.34, w, h * 0.10)
      ctx.fillStyle = '#d4d4d8'
      ctx.fillRect(0, h * 0.44, w, h * 0.05)
      for (let x = 0; x < w; x += 8) {
        ctx.fillStyle = x % 16 === 0 ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.22)'
        ctx.fillRect(x, 0, 3, h)
        for (let y = 0; y < h; y += 12) {
          ctx.fillStyle = 'rgba(0,0,0,0.08)'
          ctx.fillRect(x + 1, y + (x % 16 === 0 ? 0 : 6), 4, 4)
        }
      }
    })

    const mainMat = k.std(color, { rough: 0.86, map: knitTex })
    const cuffMat = k.std(contrastShade(color, 0.09), { rough: 0.88, map: knitTex })
    const stripeMat = k.std(mix(color, '#ffffff', 0.65), { rough: 0.85 })
    const pomMat = k.std(mix(color, '#ffffff', 0.72), { rough: 0.92 })

    const g = k.group([0, 0.52, -0.02], [-0.14, 0, 0])
    const rx = 0.64
    const rz = 0.65

    g.add(k.dome(1, mainMat, [0, 0.05, 0], [rx, 0.62, rz]))

    const stripe = k.tor(1.005, 0.032, stripeMat, [0, 0.14, 0], Math.PI * 2, [Math.PI / 2, 0, 0], 40)
    stripe.scale.set(rx * 0.985, rz * 0.985, 1.1)
    g.add(stripe)

    const cuff = k.tor(1.02, 0.09, cuffMat, [0, 0.03, 0], Math.PI * 2, [Math.PI / 2, 0, 0], 44)
    cuff.scale.set(rx, rz, 1.25)
    g.add(cuff)

    const ribs = 20
    for (let i = 0; i < ribs; i++) {
      const a = (i / ribs) * Math.PI * 2
      const rib = k.cap(0.028, 0.13, i % 2 === 0 ? cuffMat : mainMat, [
        Math.sin(a) * rx * 1.07,
        0.03,
        Math.cos(a) * rz * 1.07,
      ])
      rib.rotation.y = a
      g.add(rib)
    }

    g.add(makePompom(k, 0.175, pomMat, [0, 0.70, -0.02]))
    rig.head.add(g)
  },

  /** 🥳 Chapéu de Festa — cone listrado levemente inclinado com pompom/estrelinhas e elástico. */
  party: ({ k, rig, color }) => {
    const stripeTex = k.canvasTex('hat:party_stripes', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#c4c4cc'
      for (let i = -h; i < w + h; i += 44) {
        ctx.beginPath()
        ctx.moveTo(i, 0)
        ctx.lineTo(i + 20, 0)
        ctx.lineTo(i + 20 - h * 0.65, h)
        ctx.lineTo(i - h * 0.65, h)
        ctx.closePath()
        ctx.fill()
      }
      ctx.fillStyle = '#ffe58f'
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 6; c++) {
          ctx.beginPath()
          ctx.arc((c * 44 + (r % 2) * 22) % w, r * 44 + 22, 6, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    })

    const coneMat = k.std(color, { rough: 0.42, map: stripeTex })
    const goldMat = k.glow('#fde047', 0.55, { rough: 0.25 })
    const pinkMat = k.std('#f472b6', { rough: 0.45 })
    const cyanMat = k.std('#22d3ee', { rough: 0.45 })

    // Cone inclinado e dimensionado para caber confortavelmente no enquadramento bust
    const xTilt = 0.16
    const yAttach = headTopY(xTilt, 0.04) - 0.02
    const g = k.group([xTilt, yAttach, 0.04], [0.06, 0, -0.24])

    g.add(k.cone(0.28, 0.65, coneMat, [0, 0.315, 0], 32))

    const trimColors = [goldMat, pinkMat, cyanMat, k.std('#ffffff', { rough: 0.45 })]
    const nTrim = 14
    for (let i = 0; i < nTrim; i++) {
      const a = (i / nTrim) * Math.PI * 2
      g.add(k.sph(0.052, trimColors[i % trimColors.length], [Math.sin(a) * 0.275, 0.015, Math.cos(a) * 0.275], undefined, undefined, 14))
    }

    const starShape = k.starShape(0.068, 0.03, 5)
    g.add(k.extrude(starShape, 0.024, goldMat, [0.02, 0.28, 0.16], 0.008, [-0.36, 0.1, 0]))
    g.add(k.extrude(k.starShape(0.05, 0.022, 5), 0.02, cyanMat, [-0.12, 0.20, 0.13], 0.006, [-0.3, -0.65, 0]))

    g.add(makePompom(k, 0.095, k.std('#fffaf0', { rough: 0.85 }), [0, 0.66, 0]))
    g.add(k.extrude(k.starShape(0.082, 0.036, 5), 0.026, goldMat, [0, 0.75, 0], 0.009))

    rig.head.add(g)

    // Elástico fino que acompanha exatamente a silhueta das bochechas e queixo (dos dois lados da base do chapéu)
    const strapPts: V3[] = []
    const steps = 22
    for (let i = 0; i <= steps; i++) {
      const ang = -0.07 * Math.PI - (i / steps) * (1.76 * Math.PI)
      strapPts.push(headProfileXY(ang, 0.03, 0.014))
    }
    rig.head.add(k.tube(strapPts, 0.02, k.std('#e2e8f0', { rough: 0.45 }), 48))
  },

  /** 👨‍🍳 Touca de Chef — faixa + cúpula alta e fofa com pregas. */
  chef: ({ k, rig, color }) => {
    const main = k.std(color, { rough: 0.56 })
    const band = k.std(shade(color, -0.07), { rough: 0.62 })
    const trim = k.std(shade(color, -0.13), { rough: 0.65 })

    const g = k.group([0, 0.53, 0.01], [-0.04, 0, 0])

    g.add(k.cyl(0.54, 0.52, 0.20, band, [0, 0.09, 0], 32))
    g.add(k.tor(0.522, 0.022, trim, [0, 0.005, 0], Math.PI * 2, [Math.PI / 2, 0, 0], 36))
    g.add(k.tor(0.542, 0.02, trim, [0, 0.185, 0], Math.PI * 2, [Math.PI / 2, 0, 0], 36))

    // Cúpula alta e fofa com 10 pregas bem marcadas (dentro do quadro seguro)
    g.add(k.sph(0.47, main, [0, 0.42, 0], [1.05, 0.84, 1.05]))
    const nPleats = 10
    for (let i = 0; i < nPleats; i++) {
      const a = (i / nPleats) * Math.PI * 2
      const rad = i % 2 === 0 ? 0.43 : 0.40
      const puff = k.cap(0.17, 0.20, i % 2 === 0 ? main : band, [
        Math.sin(a) * rad,
        0.39,
        Math.cos(a) * rad,
      ])
      puff.rotation.set(Math.cos(a) * 0.24, 0, -Math.sin(a) * 0.24)
      g.add(puff)
    }
    g.add(k.sph(0.46, main, [0, 0.56, 0], [1.1, 0.48, 1.1]))

    rig.head.add(g)
  },

  /** 🐱 Orelhas de Gato — tiara fina abraçando o crânio + duas orelhas pontudas com interior rosa. */
  catears: ({ k, rig, color }) => {
    const outerMat = k.std(color, { rough: 0.48 })
    const bandMat = k.std(contrastShade(color, 0.14), { rough: 0.45 })
    const colObj = new THREE.Color(color)
    const hsl = { h: 0, s: 0, l: 0 }
    colObj.getHSL(hsl)
    const innerHex = hsl.l > 0.82 ? '#fb7185' : '#fbcfe8'
    const pinkMat = k.std(innerHex, { rough: 0.56 })

    // Tiara acompanha a curva superior da cabeça e encaixa dentro das laterais sem sobressair
    const zBand = 0.08
    const pts: V3[] = []
    for (let i = 0; i <= 20; i++) {
      const u = (i / 20) * 2 - 1 // -1 .. +1
      const ang = u * 0.44 * Math.PI
      const off = Math.abs(u) > 0.88 ? -0.025 : 0.018
      pts.push(headProfileXY(ang, zBand, off))
    }
    rig.head.add(k.tube(pts, 0.031, bandMat, 40))

    const earShape = new THREE.Shape()
    earShape.moveTo(-0.18, 0)
    earShape.quadraticCurveTo(-0.14, 0.26, 0, 0.39)
    earShape.quadraticCurveTo(0.14, 0.26, 0.18, 0)
    earShape.quadraticCurveTo(0, -0.03, -0.18, 0)

    const innerShape = new THREE.Shape()
    innerShape.moveTo(-0.105, 0.035)
    innerShape.quadraticCurveTo(-0.08, 0.195, 0, 0.285)
    innerShape.quadraticCurveTo(0.08, 0.195, 0.105, 0.035)
    innerShape.closePath()

    for (const sx of [-1, 1]) {
      const ex = sx * 0.40
      const ey = headTopY(ex, zBand) - 0.006
      const eg = k.group([ex, ey, zBand], [0.06, sx * 0.14, -sx * 0.26])
      eg.add(k.extrude(earShape, 0.075, outerMat, [0, 0, 0], 0.035))
      eg.add(k.extrude(innerShape, 0.04, pinkMat, [0, 0, 0.036], 0.018))
      rig.head.add(eg)
    }
  },

  /** 🌸 Coroa de Flores — tiara trançada de folhas + flores rosa, amarelas, brancas e lilás (cores fixas). */
  flowers: ({ k, rig }) => {
    const vineDark = k.std('#15803d', { rough: 0.65 })
    const vineLight = k.std('#22c55e', { rough: 0.6 })
    const leafMat = k.std('#4ade80', { rough: 0.5 })

    // Cipós trançados abraçando a coroa do crânio
    for (const phase of [0, Math.PI]) {
      const pts: V3[] = []
      const n = 44
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        const y = 0.505 + Math.sin(a * 6 + phase) * 0.018
        pts.push(headPerimeterPoint(a, y, 0.022 + Math.cos(a * 6 + phase) * 0.008))
      }
      pts.push(pts[0])
      rig.head.add(k.tube(pts, 0.026, phase === 0 ? vineDark : vineLight, 56))
    }

    // Folhas exuberantes apontando para cima/fora
    const nLeaves = 12
    for (let i = 0; i < nLeaves; i++) {
      const a = (i / nLeaves) * Math.PI * 2 + 0.16
      const p = headPerimeterPoint(a, 0.525, 0.042)
      const leaf = k.sph(0.105, i % 2 === 0 ? leafMat : vineLight, p, [1.35, 0.22, 0.68])
      leaf.rotation.set(0.38 * Math.cos(a), -a + (i % 2 === 0 ? 0.55 : -0.55), 0.42 * Math.sin(a))
      rig.head.add(leaf)
    }

    // Flores maiores e mais volumosas (rosa, amarelo, branco, lilás)
    const flowerColors = ['#f472b6', '#facc15', '#fffdf7', '#c084fc', '#fb7185', '#fde047', '#d8b4fe']
    const flowerAngles = [0, 0.48, -0.48, 0.96, -0.96, 2.35, -2.35]
    const centerGold = k.glow('#fbbf24', 0.28, { rough: 0.35 })

    flowerAngles.forEach((a, idx) => {
      const petalMat = k.std(flowerColors[idx % flowerColors.length], { rough: 0.4 })
      const pos = headPerimeterPoint(a, idx === 0 ? 0.535 : 0.515, 0.055)
      const fg = k.group(pos)
      fg.lookAt(pos[0] * 2, pos[1] + 0.65, pos[2] * 2)
      const scale = idx === 0 ? 1.38 : Math.abs(a) < 1.1 ? 1.2 : 1.05
      fg.scale.setScalar(scale)

      fg.add(k.sph(0.052, centerGold, [0, 0, 0.028], [1, 1, 0.72]))
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2
        const px = Math.cos(pa) * 0.072
        const py = Math.sin(pa) * 0.072
        fg.add(k.sph(0.06, petalMat, [px, py, 0.012], [1.08, 0.82, 0.45], [0, 0, pa]))
      }
      rig.head.add(fg)
    })
  },

  /** 🥷 Bandana Ninja — faixa na testa com placa metálica + nó e duas pontas esvoaçantes atrás. */
  ninja: ({ k, rig, color }) => {
    const bandMat = k.std(color, { rough: 0.65 })
    const foldMat = k.std(contrastShade(color, 0.14), { rough: 0.62 })
    const metalMat = k.metal('#cbd5e1', 0.22)

    const bandMesh = new THREE.Mesh(buildHeadbandGeo(k, 0.43, 0.28, 0.155, 0.036, 56), bandMat)
    bandMesh.castShadow = true
    bandMesh.receiveShadow = true
    rig.head.add(bandMesh)

    const crestTex = k.canvasTex('hat:ninja_plate', 256, 128, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, w, h)
      grad.addColorStop(0, '#f1f5f9')
      grad.addColorStop(0.5, '#cbd5e1')
      grad.addColorStop(1, '#94a3b8')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = '#475569'
      ctx.lineWidth = 5
      ctx.strokeRect(10, 10, w - 20, h - 20)
      ctx.fillStyle = '#1e293b'
      ctx.beginPath()
      ctx.moveTo(w / 2, h * 0.20)
      ctx.lineTo(w / 2 + 12, h * 0.44)
      ctx.lineTo(w / 2 + 34, h * 0.50)
      ctx.lineTo(w / 2 + 12, h * 0.56)
      ctx.lineTo(w / 2, h * 0.80)
      ctx.lineTo(w / 2 - 12, h * 0.56)
      ctx.lineTo(w / 2 - 34, h * 0.50)
      ctx.lineTo(w / 2 - 12, h * 0.44)
      ctx.closePath()
      ctx.fill()
    })
    const plateMat = k.std('#ffffff', { rough: 0.24, metal: 0.85, map: crestTex })
    const zFront = headSurfaceZ(0, 0.43)
    rig.head.add(k.box(0.46, 0.175, 0.044, plateMat, [0, 0.43, zFront + 0.036], 0.016))

    for (const sx of [-1, 1]) {
      for (const sy of [-0.048, 0, 0.048]) {
        rig.head.add(k.sph(0.016, metalMat, [sx * 0.195, 0.43 + sy, zFront + 0.058]))
      }
    }

    // Nó traseiro + duas pontas abertas para as laterais (esvoaçam visíveis até de frente)
    const backPos = headPerimeterPoint(Math.PI, 0.28, 0.055)
    const knotGroup = k.group(backPos)
    knotGroup.add(k.sph(0.09, foldMat, [0, 0, 0], [1.1, 0.9, 0.85]))
    knotGroup.add(k.tor(0.07, 0.025, bandMat, [0, 0, -0.02], Math.PI * 2, [0.3, 0.4, 0], 20))

    const makeTail = (sx: number, flare: number, yDrop: number) => {
      const pivot = k.group([sx * 0.06, 0, -0.03])
      const pts: V3[] = [
        [0, 0, 0],
        [sx * 0.34 * flare, yDrop * 0.15, -0.24],
        [sx * 0.72 * flare, yDrop * 0.55, -0.42],
        [sx * 0.96 * flare, yDrop, -0.34],
      ]
      const tailMesh = new THREE.Mesh(buildClothTailGeo(k, pts, 0.085, 0.135, 0.025), sx > 0 ? bandMat : foldMat)
      tailMesh.castShadow = true
      tailMesh.receiveShadow = true
      pivot.add(tailMesh)
      knotGroup.add(pivot)
      return pivot
    }

    const tailL = makeTail(-1, 1.0, -0.28)
    const tailR = makeTail(1, 0.92, -0.16)
    rig.head.add(knotGroup)

    k.onFrame(t => {
      tailL.rotation.y = Math.sin(t * 3.8) * 0.14
      tailL.rotation.z = Math.cos(t * 3.1) * 0.09
      tailR.rotation.y = Math.sin(t * 4.2 + 1.1) * 0.16
      tailR.rotation.z = Math.cos(t * 3.5 + 0.7) * 0.10
    })
  },

  /** 😈 Chifrinhos — dois chifrinhos curvos brilhantes em cima da cabeça. */
  devil: ({ k, rig, color }) => {
    const hornMat = k.std(color, {
      rough: 0.16,
      metal: 0.18,
      emissive: color,
      emissiveIntensity: 0.2,
    })
    const baseMat = k.std(contrastShade(color, 0.22), { rough: 0.35 })

    for (const sx of [-1, 1]) {
      const hx = sx * 0.31
      const hz = 0.15
      const hy = headTopY(hx, hz) - 0.058
      const g = k.group([hx, hy, hz], [0, 0, -sx * 0.08])

      g.add(k.tor(0.115, 0.032, baseMat, [0, 0.052, 0], Math.PI * 2, [Math.PI / 2, sx * 0.14, 0], 24))

      const hornGeo = buildCurvedHornGeo(
        k,
        [
          [0, 0, 0],
          [sx * 0.12, 0.15, -0.02],
          [sx * 0.18, 0.31, -0.04],
          [sx * 0.09, 0.46, 0.03],
        ],
        0.128,
        0.012
      )
      const horn = new THREE.Mesh(hornGeo, hornMat)
      horn.castShadow = true
      horn.receiveShadow = true
      g.add(horn)
      rig.head.add(g)
    }
  },

  /** 🍄 Cogumelo Mágico — chapéu grande arredondado vermelho com bolinhas brancas. */
  mushroom: ({ k, rig, color }) => {
    const capMat = k.std(color, { rough: 0.4, emissive: color, emissiveIntensity: 0.06 })
    const spotMat = k.std('#fffdf7', { rough: 0.46 })
    const gillMat = k.std('#fef3c7', { rough: 0.72 })
    const rimMat = k.std('#fde68a', { rough: 0.68 })

    const g = k.group([0, 0.53, 0.01], [-0.05, 0, 0])

    // Lamelas macias sob o chapéu
    g.add(k.cyl(0.72, 0.52, 0.13, gillMat, [0, 0.05, 0], 32))
    g.add(k.tor(0.66, 0.055, rimMat, [0, 0.08, 0], Math.PI * 2, [Math.PI / 2, 0, 0], 32))

    // Perfil arredondado do chapéu grande de cogumelo
    const profile: Array<[number, number]> = [
      [0.64, 0.07],
      [0.84, 0.09],
      [0.94, 0.18],
      [0.92, 0.31],
      [0.80, 0.46],
      [0.58, 0.59],
      [0.31, 0.67],
      [0.0, 0.69],
    ]
    g.add(k.lathe(profile, capMat, [0, 0, 0], 40))

    // Bolinhas brancas exatamente sobre a superfície da cúpula (frente, lados, topo e trás)
    const spots: Array<{ t: number; a: number; r: number }> = [
      { t: 0.58, a: 0.0, r: 0.155 }, // grande bem na frente
      { t: 0.42, a: 0.62, r: 0.125 },
      { t: 0.42, a: -0.62, r: 0.125 },
      { t: 0.66, a: 1.35, r: 0.12 },
      { t: 0.66, a: -1.35, r: 0.12 },
      { t: 0.88, a: 0.4, r: 0.115 },
      { t: 0.82, a: -2.1, r: 0.115 },
      { t: 0.45, a: 2.25, r: 0.13 },
      { t: 0.45, a: -2.25, r: 0.13 },
      { t: 0.52, a: Math.PI, r: 0.145 },
    ]
    for (const s of spots) {
      const { r: surfR, y: surfY, nr, ny } = sampleLatheProfile(profile, s.t)
      const ux = Math.sin(s.a)
      const uz = Math.cos(s.a)
      const px = surfR * ux
      const pz = surfR * uz
      const nx = nr * ux
      const nz = nr * uz
      const spot = k.sph(s.r, spotMat, [px + nx * 0.004, surfY + ny * 0.004, pz + nz * 0.004], [1, 1, 0.36])
      spot.lookAt(px + nx, surfY + ny, pz + nz)
      g.add(spot)
    }

    // Esporos mágicos flutuando ao redor
    const sporeMat = k.glow('#fef08a', 1.4)
    const spores = [0, 1, 2, 3, 4].map(i => {
      const sp = k.sph(i % 2 === 0 ? 0.03 : 0.022, sporeMat)
      g.add(sp)
      return { sp, i }
    })
    k.onFrame(t => {
      for (const { sp, i } of spores) {
        const a = t * 0.85 + i * ((Math.PI * 2) / 5)
        const rad = 1.02 + (i % 2) * 0.08
        sp.position.set(Math.cos(a) * rad, 0.32 + Math.sin(t * 2.1 + i * 1.4) * 0.11, Math.sin(a) * rad)
      }
    })

    rig.head.add(g)
  },
}

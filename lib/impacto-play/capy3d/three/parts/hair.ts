import * as THREE from 'three'
import { HEAD, headSurfaceZ, headTopY } from '../anatomy'
import { glowSprite, hash01, particleField, shade, type Kit, type V3 } from '../kit'
import type { PartBuilders } from '../types'

const HAIR_ROUGH = 0.64

let CACHED_HAIR_CAP: THREE.BufferGeometry | null = null

/**
 * Malha de casquete ajustada milimetricamente à caixa arredondada do crânio.
 * Sem bordas salientes de "chapéu"; acompanha a testa, contorna as orelhas e desce atrás.
 */
function buildSnugCapGeo(frontTheta: number, sideTheta: number, backTheta: number, thickness: number): THREE.BufferGeometry {
  const [hx, hy, hz] = HEAD.half
  const r = HEAD.rad
  const cx = hx - r
  const cy = hy - r
  const cz = hz - r
  const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v))

  const segU = 40
  const segV = 18
  const positions: number[] = []
  const indices: number[] = []

  for (let iv = 0; iv <= segV; iv++) {
    const vFrac = iv / segV
    const edgeFade = vFrac > 0.78 ? 1 - (vFrac - 0.78) / 0.22 : 1
    const off = -0.008 + (thickness + 0.008) * Math.pow(edgeFade, 0.75)

    for (let iu = 0; iu <= segU; iu++) {
      const phi = (iu / segU) * Math.PI * 2
      const cosP = Math.cos(phi)
      const sinP = Math.sin(phi)

      const earDip = Math.exp(-Math.pow((sinP + 0.14) / 0.45, 2))
      const fb = sinP >= 0 ? frontTheta : backTheta
      const tMax = fb * (1 - earDip) + sideTheta * earDip * 0.85 + frontTheta * earDip * 0.15
      const theta = vFrac * tMax

      const sinT = Math.sin(theta)
      const cosT = Math.cos(theta)
      const px = cosP * sinT * 2.0
      const py = cosT * 2.0
      const pz = sinP * sinT * 2.0

      const bx = clamp(px, cx)
      const by = clamp(py, cy)
      const bz = clamp(pz, cz)
      let nx = px - bx
      let ny = py - by
      let nz = pz - bz
      const len = Math.hypot(nx, ny, nz) || 1
      nx /= len
      ny /= len
      nz /= len

      positions.push(bx + (r + off) * nx, by + (r + off) * ny, bz + (r + off) * nz)
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu
      const b = a + segU + 1
      indices.push(a, a + 1, b, b, a + 1, b + 1)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function hairCapMesh(mat: THREE.Material): THREE.Mesh {
  if (!CACHED_HAIR_CAP) CACHED_HAIR_CAP = buildSnugCapGeo(0.28 * Math.PI, 0.25 * Math.PI, 0.48 * Math.PI, 0.032)
  const m = new THREE.Mesh(CACHED_HAIR_CAP, mat)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

/** Variação suave e proporcional de luminosidade (segura para cores escuras). */
function softShade(c: THREE.Color, factor: number): THREE.Color {
  const hsl = { h: 0, s: 0, l: 0 }
  c.getHSL(hsl)
  const delta = factor >= 0 ? (1 - hsl.l) * factor * 0.24 : hsl.l * factor * 0.45
  return shade(c, delta)
}

/** Tubo liso e afilado ao longo de curva 3D (zero aspecto segmentado) com pontinha arredondada. */
function taperedCurl(k: Kit, mat: THREE.Material, pts: V3[], rBase: number, rTip: number): THREE.Group {
  const g = k.group()
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)))
  const tubSegs = 22
  const radSegs = 14
  const geo = new THREE.TubeGeometry(curve, tubSegs, 1, radSegs, false)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const frames = curve.computeFrenetFrames(tubSegs, false)

  for (let i = 0; i <= tubSegs; i++) {
    const u = i / tubSegs
    const c = curve.getPointAt(u)
    const r = rBase * (1 - u) + rTip * u
    const N = frames.normals[i]
    const B = frames.binormals[i]
    for (let j = 0; j <= radSegs; j++) {
      const idx = i * (radSegs + 1) + j
      const a = (j / radSegs) * Math.PI * 2
      const sin = Math.sin(a)
      const cos = -Math.cos(a)
      pos.setXYZ(idx, c.x + r * (cos * N.x + sin * B.x), c.y + r * (cos * N.y + sin * B.y), c.z + r * (cos * N.z + sin * B.z))
    }
  }
  geo.computeVertexNormals()
  k.disposables.push(geo)
  const m = new THREE.Mesh(geo, mat)
  m.castShadow = true
  m.receiveShadow = true
  g.add(m)
  // Fecha ponta com esfera suave
  const end = pts[pts.length - 1]
  g.add(k.sph(rTip, mat, end, undefined, undefined, 14))
  return g
}

/** Perfil 2D de espeto anime curvo e pontudo. */
function spikeShape(len: number, baseW: number, curve: number): THREE.Shape {
  const sh = new THREE.Shape()
  sh.moveTo(-baseW * 0.5, 0)
  sh.bezierCurveTo(-baseW * 0.42, len * 0.42, curve - baseW * 0.18, len * 0.78, curve, len)
  sh.bezierCurveTo(curve + baseW * 0.16, len * 0.72, baseW * 0.48, len * 0.36, baseW * 0.5, 0)
  sh.closePath()
  return sh
}

/** Espeto arredondado (estilo moicano) via LatheGeometry. */
function roundedSpike(k: Kit, mat: THREE.Material, h: number, r: number, pos: V3, rot: V3, scale: V3 = [1.0, 1, 1.08]): THREE.Mesh {
  const m = k.lathe(
    [
      [r, 0],
      [r * 0.96, h * 0.2],
      [r * 0.76, h * 0.54],
      [r * 0.46, h * 0.82],
      [r * 0.25, h * 0.94],
      [0, h],
    ],
    mat,
    pos,
    24,
    rot
  )
  m.scale.set(...scale)
  return m
}

/** Lágrima suave para chamas animadas. */
function flameDrop(k: Kit, mat: THREE.Material, h: number, r: number, pos: V3, rot: V3): THREE.Mesh {
  return k.lathe(
    [
      [0.001, 0],
      [r * 0.78, h * 0.12],
      [r, h * 0.28],
      [r * 0.82, h * 0.52],
      [r * 0.44, h * 0.76],
      [r * 0.15, h * 0.92],
      [0, h],
    ],
    mat,
    pos,
    20,
    rot
  )
}

/**
 * Cabelos (slot 'hair'). Coordenadas no espaço da CABEÇA (`rig.head`).
 * Topo do crânio em `headTopY(x, z) ≈ 0.65`, olhos em `(±0.43, 0.14, ~0.76)`, orelhas em `(±0.66, 0.50, -0.10)`.
 */
export const HAIR: PartBuilders = {
  /** 🌱 Tufinho — 3 mechinhas/cachinhos curvos no topo, fofo. */
  tuft: ({ k, rig, color }) => {
    const main = k.std(color, { rough: 0.68 })
    const hi = k.std(softShade(color, 0.22), { rough: 0.66 })
    const dark = k.std(softShade(color, -0.18), { rough: 0.7 })
    const y = headTopY(0, 0.12)

    rig.head.add(k.sph(1, dark, [0, y - 0.01, 0.12], [0.22, 0.075, 0.18]))
    rig.head.add(
      taperedCurl(
        k,
        main,
        [
          [0, y - 0.04, 0.11],
          [0.01, y + 0.13, 0.14],
          [0.08, y + 0.27, 0.2],
          [0.18, y + 0.31, 0.24],
        ],
        0.095,
        0.026
      )
    )
    rig.head.add(
      taperedCurl(
        k,
        dark,
        [
          [-0.07, y - 0.05, 0.08],
          [-0.14, y + 0.09, 0.09],
          [-0.24, y + 0.19, 0.12],
          [-0.31, y + 0.16, 0.16],
        ],
        0.082,
        0.022
      )
    )
    rig.head.add(
      taperedCurl(
        k,
        hi,
        [
          [0.08, y - 0.05, 0.15],
          [0.17, y + 0.07, 0.19],
          [0.27, y + 0.14, 0.23],
          [0.32, y + 0.1, 0.27],
        ],
        0.078,
        0.022
      )
    )
  },

  /** 🦔 Moicano — crista de espetos arredondados de frente para trás. */
  mohawk: ({ k, rig, color }) => {
    const main = k.std(color, { rough: 0.54 })
    const hi = k.std(softShade(color, 0.22), { rough: 0.52 })
    const dark = k.std(softShade(color, -0.25), { rough: 0.62 })

    const ridgePts: V3[] = []
    for (let i = 0; i <= 10; i++) {
      const z = 0.6 - (i / 10) * 1.28
      ridgePts.push([0, headTopY(0, z) - 0.012, z])
    }
    rig.head.add(k.tube(ridgePts, 0.105, dark, 28))

    const spikes: Array<{ z: number; h: number; r: number; rx: number; alt: boolean }> = [
      { z: 0.54, h: 0.31, r: 0.115, rx: 0.58, alt: false },
      { z: 0.35, h: 0.42, r: 0.138, rx: 0.28, alt: true },
      { z: 0.15, h: 0.5, r: 0.155, rx: 0.06, alt: false },
      { z: -0.06, h: 0.49, r: 0.15, rx: -0.14, alt: true },
      { z: -0.27, h: 0.43, r: 0.14, rx: -0.36, alt: false },
      { z: -0.47, h: 0.36, r: 0.125, rx: -0.62, alt: true },
      { z: -0.63, h: 0.28, r: 0.11, rx: -0.9, alt: false },
    ]
    for (const s of spikes) {
      const sy = headTopY(0, s.z) - 0.05
      rig.head.add(roundedSpike(k, s.alt ? main : hi, s.h, s.r, [0, sy, s.z], [s.rx, 0, 0], [1.05, 1, 1.12]))
    }
  },

  /** 🧑‍🎤 Topetão — topete alto e volumoso para a frente, estilo rockabilly. */
  quiff: ({ k, rig, color }) => {
    const main = k.std(color, { rough: 0.46 })
    const hi = k.std(softShade(color, 0.18), { rough: 0.4 })
    const dark = k.std(softShade(color, -0.2), { rough: 0.54 })

    rig.head.add(hairCapMesh(dark))
    for (const sx of [-1, 1]) {
      rig.head.add(k.sph(1, dark, [sx * 0.42, 0.54, 0.04], [0.22, 0.13, 0.44], [0, sx * 0.12, sx * -0.16]))
    }

    // Corpo contínuo e fluido da onda rockabilly cobrindo bem a testa
    rig.head.add(k.sph(1, main, [0, 0.7, 0.16], [0.58, 0.23, 0.58], [-0.22, 0, 0]))
    rig.head.add(k.sph(1, main, [0.05, 0.86, 0.38], [0.46, 0.25, 0.48], [-0.18, 0.18, -0.18]))
    rig.head.add(k.sph(1, main, [0.02, 0.72, 0.57], [0.46, 0.22, 0.34], [0.18, 0.1, -0.1]))
    rig.head.add(k.sph(1, hi, [-0.06, 0.96, 0.36], [0.28, 0.14, 0.4], [-0.24, -0.14, 0.16]))
    rig.head.add(k.sph(1, hi, [0.04, 0.78, 0.64], [0.26, 0.11, 0.24], [0.22, 0.12, -0.1]))
  },

  /** 🍡 Coque — coque redondo no alto + elástico. */
  bun: ({ k, rig, color }) => {
    const main = k.std(color, { rough: HAIR_ROUGH })
    const hi = k.std(softShade(color, 0.22), { rough: HAIR_ROUGH })
    const dark = k.std(softShade(color, -0.18), { rough: HAIR_ROUGH })
    const tieMat = k.std('#f43f5e', { rough: 0.45 })
    const beadMat = k.std('#fde047', { rough: 0.32 })

    rig.head.add(hairCapMesh(dark))
    for (const sx of [-1, 1]) {
      rig.head.add(k.sph(1, main, [sx * 0.22, 0.59, 0.28], [0.3, 0.1, 0.34], [0.22, sx * 0.25, sx * -0.18]))
    }

    const bz = -0.12
    const baseY = headTopY(0, bz)
    rig.head.add(k.tor(0.21, 0.05, tieMat, [0, baseY + 0.06, bz], Math.PI * 2, [Math.PI / 2, 0, 0]))
    rig.head.add(k.sph(0.055, beadMat, [0, baseY + 0.08, bz + 0.22]))
    rig.head.add(k.sph(0.27, main, [0, baseY + 0.26, bz], [1.06, 0.9, 1.04]))
    rig.head.add(k.tor(0.16, 0.055, hi, [0, baseY + 0.28, bz], Math.PI * 2, [Math.PI / 2 + 0.16, 0.14, 0]))
    rig.head.add(k.sph(0.12, hi, [0.04, baseY + 0.42, bz + 0.01], [1.1, 0.72, 1.0]))
  },

  /** 💁 Franjinha — franja curta na testa (sem cobrir olhos em y≈0.14) + casquete fino. */
  bangs: ({ k, rig, color }) => {
    const main = k.std(color, { rough: HAIR_ROUGH })
    const dark = k.std(softShade(color, -0.16), { rough: HAIR_ROUGH })

    rig.head.add(hairCapMesh(dark))

    // Cortina contínua e uniforme na testa (sem "dedinhos" listrados; olhos livres em y=0.14)
    rig.head.add(k.sph(1, main, [0, 0.5, 0.42], [0.64, 0.16, 0.36], [0.28, 0, 0]))
    const fringe: Array<{ x: number; y: number; sx: number; sy: number; rz: number }> = [
      { x: 0, y: 0.49, sx: 0.2, sy: 0.16, rz: 0 },
      { x: -0.17, y: 0.49, sx: 0.18, sy: 0.155, rz: 0.12 },
      { x: 0.17, y: 0.49, sx: 0.18, sy: 0.155, rz: -0.12 },
      { x: -0.34, y: 0.48, sx: 0.17, sy: 0.145, rz: 0.24 },
      { x: 0.34, y: 0.48, sx: 0.17, sy: 0.145, rz: -0.24 },
      { x: -0.49, y: 0.45, sx: 0.14, sy: 0.135, rz: 0.34 },
      { x: 0.49, y: 0.45, sx: 0.14, sy: 0.135, rz: -0.34 },
    ]
    for (const f of fringe) {
      const z = headSurfaceZ(f.x, f.y) - 0.045
      rig.head.add(k.sph(1, main, [f.x, f.y, z], [f.sx, f.sy, 0.1], [0.32, f.x * 0.46, f.rz]))
    }
    for (const sx of [-1, 1]) {
      rig.head.add(k.cap(0.075, 0.18, main, [sx * 0.63, 0.37, headSurfaceZ(0.63, 0.37) - 0.06], [0.16, 0, sx * -0.15]))
    }
  },

  /** 🎀 Maria-chiquinha — dois rabos laterais volumosos com elásticos coloridos, balançando. */
  pigtails: ({ k, rig, color }) => {
    const main = k.std(color, { rough: HAIR_ROUGH })
    const hi = k.std(softShade(color, 0.18), { rough: HAIR_ROUGH })
    const dark = k.std(softShade(color, -0.18), { rough: HAIR_ROUGH })
    const tieMat = k.std('#ec4899', { rough: 0.42 })
    const bowMat = k.std('#fdf2f8', { rough: 0.4 })

    rig.head.add(hairCapMesh(dark))
    for (const sx of [-1, 1]) {
      rig.head.add(k.sph(1, main, [sx * 0.24, 0.61, 0.1], [0.34, 0.1, 0.46], [0.1, sx * -0.14, sx * -0.26]))
    }

    const tails: Array<{ g: THREE.Group; sx: number }> = []
    for (const sx of [-1, 1]) {
      const g = k.group([sx * 0.77, 0.34, -0.2])
      g.add(k.tor(0.11, 0.045, tieMat, [0, 0, 0], Math.PI * 2, [0, sx * (Math.PI / 2), 0]))
      g.add(k.sph(0.062, tieMat, [sx * 0.04, 0.05, 0.09], [1.1, 0.85, 0.8]))
      g.add(k.sph(0.045, bowMat, [sx * 0.04, 0.05, 0.12]))
      g.add(k.sph(0.16, main, [sx * 0.13, -0.13, -0.01], [0.95, 1.32, 0.95], [0.04, 0, sx * 0.28]))
      g.add(k.sph(0.215, hi, [sx * 0.21, -0.39, -0.02], [1.0, 1.28, 0.95], [0.04, 0, sx * 0.16]))
      g.add(k.sph(0.115, main, [sx * 0.27, -0.62, 0.02], [1.08, 1.18, 0.95], [-0.12, 0, sx * 0.34]))
      rig.head.add(g)
      tails.push({ g, sx })
    }

    k.onFrame(t => {
      for (const { g, sx } of tails) {
        const phase = sx > 0 ? 0.35 : 0
        g.rotation.z = sx * 0.12 + Math.sin(t * 2.4 + phase) * 0.085
        g.rotation.x = 0.06 + Math.cos(t * 1.9 + phase) * 0.045
      }
    })
  },

  /** 🌀 Cacheadinho — nuvem de cachos esféricos ao redor do topo. */
  curly: ({ k, rig, color }) => {
    const mats = [
      k.std(color, { rough: 0.84 }),
      k.std(softShade(color, 0.12), { rough: 0.84 }),
      k.std(softShade(color, -0.12), { rough: 0.86 }),
    ]
    rig.head.add(hairCapMesh(mats[2]))

    const puffs: Array<[number, number, number, number]> = [
      [-0.45, 0.54, 0.48, 0.19],
      [-0.23, 0.58, 0.56, 0.2],
      [0, 0.6, 0.58, 0.21],
      [0.23, 0.58, 0.56, 0.2],
      [0.45, 0.54, 0.48, 0.19],
      [-0.6, 0.66, 0.24, 0.2],
      [-0.34, 0.74, 0.3, 0.21],
      [0, 0.78, 0.34, 0.22],
      [0.34, 0.74, 0.3, 0.21],
      [0.6, 0.66, 0.24, 0.2],
      [-0.38, 0.81, -0.02, 0.22],
      [0, 0.86, 0.0, 0.24],
      [0.38, 0.81, -0.02, 0.22],
      [-0.42, 0.76, -0.34, 0.21],
      [0, 0.81, -0.36, 0.22],
      [0.42, 0.76, -0.34, 0.21],
      [-0.64, 0.48, -0.44, 0.2],
      [-0.34, 0.56, -0.6, 0.21],
      [0, 0.6, -0.65, 0.22],
      [0.34, 0.56, -0.6, 0.21],
      [0.64, 0.48, -0.44, 0.2],
      [-0.46, 0.3, -0.64, 0.19],
      [0, 0.32, -0.7, 0.2],
      [0.46, 0.3, -0.64, 0.19],
    ]
    puffs.forEach(([x, y, z, r], i) => {
      const m = mats[Math.floor(hash01(i + 7) * mats.length)]
      const j = (hash01(i * 3 + 1) - 0.5) * 0.03
      rig.head.add(k.sph(r, m, [x, y + j, z], [1.08, 0.96, 1.08]))
    })
  },

  /** 🌳 Black Power — grande esfera volumosa e fofa atrás/acima, sem cobrir o rosto. */
  afro: ({ k, rig, color }) => {
    const main = k.std(color, { rough: 0.94 })

    // Grande esfera fofa atrás/acima (topo em y=1.28, rosto e orelhas livres)
    rig.head.add(k.sph(1, main, [0, 0.52, -0.3], [0.98, 0.76, 0.84]))

    // Cachos uniformes da mesma cor para dar textura fofa à silhueta sem manchas
    const halo: Array<[number, number, number, number]> = [
      [-0.44, 0.58, 0.32, 0.21],
      [-0.22, 0.64, 0.38, 0.22],
      [0, 0.66, 0.4, 0.23],
      [0.22, 0.64, 0.38, 0.22],
      [0.44, 0.58, 0.32, 0.21],
      [-0.78, 0.68, -0.2, 0.3],
      [0.78, 0.68, -0.2, 0.3],
      [-0.56, 0.96, -0.26, 0.3],
      [0.56, 0.96, -0.26, 0.3],
      [0, 1.04, -0.28, 0.31],
      [-0.82, 0.36, -0.38, 0.28],
      [0.82, 0.36, -0.38, 0.28],
      [-0.48, 0.26, -0.8, 0.28],
      [0.48, 0.26, -0.8, 0.28],
      [0, 0.72, -0.86, 0.29],
      [0, 0.22, -0.88, 0.28],
    ]
    for (const [x, y, z, r] of halo) {
      rig.head.add(k.sph(r, main, [x, y, z]))
    }
  },

  /** ⚡ Espetado Anime — grandes espetos pontudos radiais estilo anime. */
  spikes: ({ k, rig, color }) => {
    const main = k.std(color, { rough: 0.46 })
    const hi = k.std(softShade(color, 0.24), { rough: 0.42 })
    const dark = k.std(softShade(color, -0.2), { rough: 0.54 })

    rig.head.add(hairCapMesh(dark))

    const locks: Array<{ pos: V3; rot: V3; len: number; w: number; curve: number; mat: THREE.Material }> = [
      { pos: [0.02, 0.58, -0.02], rot: [-0.14, 0.12, -0.08], len: 0.66, w: 0.28, curve: 0.15, mat: hi },
      { pos: [-0.2, 0.56, -0.08], rot: [-0.22, -0.18, 0.34], len: 0.6, w: 0.25, curve: -0.13, mat: main },
      { pos: [0.22, 0.56, -0.06], rot: [-0.2, 0.2, -0.36], len: 0.58, w: 0.25, curve: 0.13, mat: main },
      { pos: [-0.48, 0.54, 0.04], rot: [0.06, 0.16, 0.85], len: 0.58, w: 0.24, curve: -0.14, mat: hi },
      { pos: [0.48, 0.54, 0.04], rot: [0.06, -0.16, -0.85], len: 0.58, w: 0.24, curve: 0.14, mat: hi },
      { pos: [-0.62, 0.4, -0.18], rot: [-0.12, 0.28, 1.2], len: 0.48, w: 0.22, curve: -0.1, mat: dark },
      { pos: [0.62, 0.4, -0.18], rot: [-0.12, -0.28, -1.2], len: 0.48, w: 0.22, curve: 0.1, mat: dark },
      { pos: [-0.22, 0.56, 0.46], rot: [0.82, -0.16, 0.34], len: 0.3, w: 0.19, curve: -0.07, mat: hi },
      { pos: [0.2, 0.56, 0.46], rot: [0.82, 0.16, -0.34], len: 0.3, w: 0.19, curve: 0.07, mat: hi },
      { pos: [0, 0.58, 0.38], rot: [0.58, 0, 0.08], len: 0.35, w: 0.21, curve: 0.06, mat: main },
      { pos: [0, 0.5, -0.44], rot: [-0.9, 0, 0], len: 0.56, w: 0.26, curve: 0.08, mat: main },
      { pos: [-0.36, 0.46, -0.42], rot: [-0.82, -0.38, 0.5], len: 0.5, w: 0.23, curve: -0.1, mat: dark },
      { pos: [0.36, 0.46, -0.42], rot: [-0.82, 0.38, -0.5], len: 0.5, w: 0.23, curve: 0.1, mat: dark },
    ]
    for (const s of locks) {
      rig.head.add(k.extrude(spikeShape(s.len, s.w, s.curve), 0.075, s.mat, s.pos, 0.038, s.rot))
    }
  },

  /** 🔥 Cabelo de Fogo — chamas emissivas laranja→amarelo animadas + fagulhas. */
  flame: ({ k, rig }) => {
    // Base escura de brasa escondida dentro da coroa (sem borda rosada na testa)
    const rootMat = k.std('#5c1309', { rough: 0.5, emissive: '#b91c1c', emissiveIntensity: 0.55 })
    const orangeMat = k.glow('#e84500', 0.95, { rough: 0.45 })
    const flameMat = k.glow('#ff6b00', 1.1, { rough: 0.4 })
    const yellowMat = k.glow('#facc15', 1.35, { rough: 0.3 })

    rig.head.add(k.sph(1, rootMat, [0, 0.56, -0.04], [0.48, 0.13, 0.44]))

    interface FlameSpec {
      pos: V3
      rot: V3
      h: number
      r: number
      mat: THREE.Material
      spd: number
      ph: number
      amp: number
    }

    const specs: FlameSpec[] = [
      // Núcleo amarelo vibrante no centro
      { pos: [0, 0.59, 0.02], rot: [-0.06, 0, 0.04], h: 0.68, r: 0.21, mat: yellowMat, spd: 5.2, ph: 0.0, amp: 0.15 },
      { pos: [-0.15, 0.59, 0.12], rot: [0.06, 0, 0.16], h: 0.55, r: 0.16, mat: yellowMat, spd: 6.1, ph: 1.2, amp: 0.17 },
      { pos: [0.15, 0.59, 0.1], rot: [0.05, 0, -0.18], h: 0.57, r: 0.16, mat: yellowMat, spd: 5.7, ph: 2.3, amp: 0.17 },
      { pos: [0, 0.57, -0.16], rot: [-0.22, 0, -0.05], h: 0.6, r: 0.19, mat: yellowMat, spd: 4.9, ph: 3.1, amp: 0.15 },
      // Anel laranja intenso em volta do núcleo
      { pos: [0, 0.58, 0.28], rot: [0.22, 0, 0], h: 0.44, r: 0.17, mat: flameMat, spd: 6.6, ph: 0.7, amp: 0.18 },
      { pos: [-0.26, 0.57, 0.22], rot: [0.15, 0, 0.3], h: 0.46, r: 0.16, mat: orangeMat, spd: 5.9, ph: 1.8, amp: 0.18 },
      { pos: [0.26, 0.57, 0.22], rot: [0.15, 0, -0.3], h: 0.46, r: 0.16, mat: orangeMat, spd: 6.3, ph: 2.9, amp: 0.18 },
      { pos: [-0.39, 0.54, -0.02], rot: [-0.04, 0, 0.44], h: 0.49, r: 0.17, mat: orangeMat, spd: 5.4, ph: 4.1, amp: 0.17 },
      { pos: [0.39, 0.54, -0.02], rot: [-0.04, 0, -0.44], h: 0.49, r: 0.17, mat: orangeMat, spd: 5.6, ph: 0.4, amp: 0.17 },
      { pos: [-0.26, 0.52, -0.28], rot: [-0.38, 0, 0.32], h: 0.48, r: 0.16, mat: flameMat, spd: 6.0, ph: 2.1, amp: 0.17 },
      { pos: [0.26, 0.52, -0.28], rot: [-0.38, 0, -0.32], h: 0.48, r: 0.16, mat: flameMat, spd: 5.5, ph: 3.7, amp: 0.17 },
      { pos: [0, 0.5, -0.38], rot: [-0.48, 0, 0], h: 0.5, r: 0.17, mat: orangeMat, spd: 5.1, ph: 1.4, amp: 0.16 },
    ]

    const flames = specs.map(s => {
      const m = flameDrop(k, s.mat, s.h, s.r, s.pos, s.rot)
      rig.head.add(m)
      return { m, s }
    })

    k.onFrame(t => {
      for (const { m, s } of flames) {
        const w1 = Math.sin(t * s.spd + s.ph)
        const w2 = Math.cos(t * (s.spd * 0.77) + s.ph * 1.3)
        m.scale.set(1 - w1 * 0.08, 1 + w1 * s.amp, 1 - w2 * 0.08)
        m.rotation.set(s.rot[0] + w2 * 0.09, s.rot[1], s.rot[2] + w1 * 0.1)
      }
    })

    const sparks = particleField(
      k,
      18,
      glowSprite('#fde047'),
      0.13,
      (i, t, out) => {
        const u = (t * 0.55 + hash01(i + 10)) % 1
        const ang = hash01(i * 5 + 3) * Math.PI * 2
        const rad = 0.12 + hash01(i * 7 + 1) * 0.32
        const sway = Math.sin(t * 4 + i) * 0.05
        out[0] = Math.cos(ang) * rad * (1 - u * 0.35) + sway
        out[1] = 0.68 + u * 0.64
        out[2] = Math.sin(ang) * rad * (1 - u * 0.35) - 0.04
      },
      { additive: true, opacity: 0.92 }
    )
    rig.head.add(sparks)
  },
}

import * as THREE from 'three'
import { headTopY } from '../anatomy'
import { glowSprite, Kit, particleField, shade, type V3 } from '../kit'
import type { PartBuilders } from '../types'

/**
 * Chapéus (grupo B — premium). Coordenadas: espaço da CABEÇA (origem no centro da cabeça, frente = +Z).
 * O topo do crânio fica em y ≈ 0.65 (plano em |x|<0.30, |z|<0.225) — use headTopY(x, z).
 * As orelhas ficam em (±0.66, 0.5, -0.1) e sobem até x ≈ ±0.76, y ≈ 0.73.
 */

const TAU = Math.PI * 2

/** Contraste suave para faixas: clareia cores escuras e escurece cores muito claras. */
function contrastBand(color: THREE.Color, amt = 0.22): THREE.Color {
  const hsl = { h: 0, s: 0, l: 0 }
  color.getHSL(hsl)
  return shade(color, hsl.l > 0.7 ? -amt : amt)
}

/**
 * Tubo de raio variável ao longo de uma curva suave (transporte paralelo sem torção),
 * ideal para gorros caídos, chapéus de bruxo e chifres curvos.
 */
function taperedTubeGeo(
  k: Kit,
  points: V3[],
  radiusAt: (u: number) => number,
  radialSegs = 20,
  tubularSegs = 32,
  capEnd = true
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)))
  const centers: THREE.Vector3[] = []
  const tangents: THREE.Vector3[] = []
  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs
    centers.push(curve.getPointAt(u))
    tangents.push(curve.getTangentAt(u).normalize())
  }

  // Quadro de transporte paralelo
  let normal = new THREE.Vector3(0, 0, 1)
  if (Math.abs(tangents[0].dot(normal)) > 0.9) normal.set(1, 0, 0)
  normal.crossVectors(tangents[0], normal).normalize()

  const pos: number[] = []
  const idx: number[] = []
  const vPerRing = radialSegs + 1

  for (let i = 0; i <= tubularSegs; i++) {
    if (i > 0) {
      const axis = new THREE.Vector3().crossVectors(tangents[i - 1], tangents[i])
      const len = axis.length()
      if (len > 1e-6) {
        axis.divideScalar(len)
        const angle = Math.acos(Math.min(1, Math.max(-1, tangents[i - 1].dot(tangents[i]))))
        normal.applyAxisAngle(axis, angle)
      }
    }
    const binormal = new THREE.Vector3().crossVectors(tangents[i], normal).normalize()
    const u = i / tubularSegs
    const r = radiusAt(u)
    const c = centers[i]

    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * TAU
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      pos.push(
        c.x + r * (ca * normal.x + sa * binormal.x),
        c.y + r * (ca * normal.y + sa * binormal.y),
        c.z + r * (ca * normal.z + sa * binormal.z)
      )
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * vPerRing + j
      const b = (i + 1) * vPerRing + j
      const c = (i + 1) * vPerRing + (j + 1)
      const d = i * vPerRing + (j + 1)
      idx.push(a, b, d, b, c, d)
    }
  }

  if (capEnd) {
    const tipCenterIdx = pos.length / 3
    const endC = centers[tubularSegs]
    const endT = tangents[tubularSegs]
    const tipR = radiusAt(1)
    pos.push(endC.x + endT.x * tipR * 0.6, endC.y + endT.y * tipR * 0.6, endC.z + endT.z * tipR * 0.6)
    const baseRing = tubularSegs * vPerRing
    for (let j = 0; j < radialSegs; j++) {
      idx.push(baseRing + j, tipCenterIdx, baseRing + j + 1)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  k.disposables.push(geo)
  return geo
}

/**
 * Aba esculpida fechada e sólida em coordenadas polares (x = r*cos(theta), z = r*sin(theta)).
 * `yAt(t, theta)` define a altura da linha média da aba para t ∈ [0,1] (de rInner a rOuter).
 */
function sculptedBrimGeo(
  k: Kit,
  rInner: number,
  rOuter: number,
  halfThick: number,
  yAt: (t: number, theta: number) => number,
  rAt: (t: number, theta: number) => number = t => rInner + (rOuter - rInner) * t,
  radialSegs = 64,
  ringSegs = 8
): THREE.BufferGeometry {
  // Perfil transversal: topo (t: 0->1), borda externa arredondada (5 pts), base (t: 1->0)
  const profCount = ringSegs + 1 + 4 + (ringSegs + 1)
  const pos: number[] = []
  const idx: number[] = []

  for (let i = 0; i <= radialSegs; i++) {
    const theta = (i / radialSegs) * TAU
    const ct = Math.cos(theta)
    const st = Math.sin(theta)

    // Topo: t de 0 a 1
    for (let s = 0; s <= ringSegs; s++) {
      const t = s / ringSegs
      const r = rAt(t, theta)
      const y = yAt(t, theta) + halfThick * (1 - 0.15 * t)
      pos.push(r * ct, y, r * st)
    }
    // Borda externa arredondada (de +phi a -phi)
    const rEdge = rAt(1, theta)
    const yEdge = yAt(1, theta)
    const edgeThick = halfThick * 0.85
    for (let e = 1; e <= 4; e++) {
      const phi = Math.PI / 2 - (e / 5) * Math.PI
      const r = rEdge + edgeThick * Math.cos(phi)
      const y = yEdge + edgeThick * Math.sin(phi)
      pos.push(r * ct, y, r * st)
    }
    // Base: t de 1 a 0
    for (let s = ringSegs; s >= 0; s--) {
      const t = s / ringSegs
      const r = rAt(t, theta)
      const y = yAt(t, theta) - halfThick * (1 - 0.15 * t)
      pos.push(r * ct, y, r * st)
    }
  }

  for (let i = 0; i < radialSegs; i++) {
    for (let j = 0; j < profCount - 1; j++) {
      const a = i * profCount + j
      const b = (i + 1) * profCount + j
      const c = (i + 1) * profCount + (j + 1)
      const d = i * profCount + (j + 1)
      idx.push(a, b, c, a, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  k.disposables.push(geo)
  return geo
}

/** Copa de chapéu de cowboy com vinco central ("cattleman crease") e pinça frontal. */
function cowboyCrownGeo(k: Kit, rx: number, rz: number, h: number, radialSegs = 48, heightSegs = 18): THREE.BufferGeometry {
  const pos: number[] = []
  const idx: number[] = []
  const vPerRing = radialSegs + 1

  for (let iy = 0; iy <= heightSegs; iy++) {
    const v = iy / heightSegs // 0 na base, 1 no centro do topo
    // perfil vertical: base cilíndrica com leve afunilamento, topo abobadado
    const profileR = v < 0.72 ? 1 - 0.14 * (v / 0.72) : Math.cos(((v - 0.72) / 0.28) * (Math.PI / 2)) * 0.86
    const baseY = v < 0.72 ? (v / 0.72) * h * 0.85 : h * 0.85 + Math.sin(((v - 0.72) / 0.28) * (Math.PI / 2)) * h * 0.15

    for (let ix = 0; ix <= radialSegs; ix++) {
      const theta = (ix / radialSegs) * TAU
      const ct = Math.cos(theta)
      const st = Math.sin(theta)
      let x = rx * profileR * ct
      let z = rz * profileR * st
      let y = baseY

      // Pinça frontal suave (st > 0 é frente +Z): afina levemente a metade frontal no alto
      const frontPinch = Math.max(0, st) * Math.pow(v, 1.3)
      x *= 1 - 0.24 * frontPinch

      // Vinco central no topo (vale ao longo do eixo Z) + duas cristas laterais
      const topMask = Math.max(0, (v - 0.45) / 0.55)
      const normX = x / (rx * 0.86 + 1e-4)
      const valley = Math.exp(-normX * normX * 14)
      const ridges = Math.exp(-Math.pow(Math.abs(normX) - 0.52, 2) * 18)
      y += topMask * (-0.115 * valley + 0.032 * ridges)

      pos.push(x, y, z)
    }
  }

  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * vPerRing + ix
      const b = iy * vPerRing + ix + 1
      const c = (iy + 1) * vPerRing + ix + 1
      const d = (iy + 1) * vPerRing + ix
      idx.push(a, c, b, a, d, c)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  k.disposables.push(geo)
  return geo
}

function makeMesh(geo: THREE.BufferGeometry, mat: THREE.Material, pos?: V3, rot?: V3): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat)
  if (pos) m.position.set(...pos)
  if (rot) m.rotation.set(...rot)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

/** Forma 2D de lua crescente para o chapéu de bruxo. */
function crescentShape(rOuter: number, rInner: number, offset: number): THREE.Shape {
  const sh = new THREE.Shape()
  const steps = 28
  for (let i = 0; i <= steps; i++) {
    const a = -Math.PI * 0.68 + (i / steps) * Math.PI * 1.36
    const x = Math.cos(a) * rOuter
    const y = Math.sin(a) * rOuter
    if (i === 0) sh.moveTo(x, y)
    else sh.lineTo(x, y)
  }
  for (let i = steps; i >= 0; i--) {
    const a = -Math.PI * 0.56 + (i / steps) * Math.PI * 1.12
    const x = offset + Math.cos(a) * rInner
    const y = Math.sin(a) * rInner
    sh.lineTo(x, y)
  }
  sh.closePath()
  return sh
}

/** Fivela dourada estilizada (4 barras + pino central). */
function goldBuckle(k: Kit, goldMat: THREE.Material, innerMat: THREE.Material, w = 0.17, h = 0.14): THREE.Group {
  const g = k.group()
  const t = 0.028
  const d = 0.028
  g.add(k.box(w, t, d, goldMat, [0, h / 2 - t / 2, 0], 0.01))
  g.add(k.box(w, t, d, goldMat, [0, -h / 2 + t / 2, 0], 0.01))
  g.add(k.box(t, h, d, goldMat, [-w / 2 + t / 2, 0, 0], 0.01))
  g.add(k.box(t, h, d, goldMat, [w / 2 - t / 2, 0, 0], 0.01))
  g.add(k.box(t * 0.8, h - t, d * 0.9, goldMat, [0, 0, 0.002], 0.008))
  g.add(k.box(w - t * 1.5, h - t * 1.5, d * 0.55, innerMat, [0, 0, -0.006], 0.005))
  return g
}

/** Caveirinha estilizada fofa + ossinhos cruzados para o tricórnio pirata. */
function buildPirateEmblem(k: Kit, boneMat: THREE.Material, darkMat: THREE.Material): THREE.Group {
  const g = k.group()
  // Ossinhos cruzados atrás
  for (const sx of [-1, 1]) {
    const bone = k.group([0, -0.015, -0.025], [0, 0, sx * 0.72])
    bone.add(k.cap(0.022, 0.28, boneMat))
    for (const end of [-1, 1]) {
      bone.add(k.sph(0.024, boneMat, [-0.017, end * 0.145, 0]))
      bone.add(k.sph(0.024, boneMat, [0.017, end * 0.145, 0]))
    }
    g.add(bone)
  }
  // Crânio gordinho e fofo
  g.add(k.sph(0.095, boneMat, [0, 0.02, 0.015], [1.14, 0.94, 0.78]))
  g.add(k.box(0.11, 0.065, 0.09, boneMat, [0, -0.055, 0.025], 0.024))
  // Olhos redondos escuros
  for (const sx of [-1, 1]) {
    g.add(k.sph(0.027, darkMat, [sx * 0.042, 0.018, 0.075], [1, 1.12, 0.5]))
  }
  // Narizinho + risquinhos dos dentes
  g.add(k.sph(0.014, darkMat, [0, -0.018, 0.088], [0.85, 1.15, 0.5]))
  for (const dx of [-0.022, 0.022]) {
    g.add(k.box(0.008, 0.028, 0.02, darkMat, [dx, -0.065, 0.068], 0.003))
  }
  return g
}

export const HATS_PREMIUM: PartBuilders = {
  /** 🎩 Cartola — cilindro alto com aba redonda, faixa mais clara + fivela dourada; usa `color`. */
  tophat: ({ k, rig, color }) => {
    const baseY = headTopY(0, 0) - 0.04
    const g = k.group([0, baseY, -0.02], [0.04, 0, -0.07])
    const main = k.std(color, { rough: 0.48 })
    const rimUnder = k.std(shade(color, -0.1), { rough: 0.58 })
    const bandMat = k.std(contrastBand(color, 0.24), { rough: 0.36 })
    const gold = k.metal('#fbbf24', 0.22)

    // Copa levemente acinturada/alargada no topo com quina arredondada
    const crownProfile: Array<[number, number]> = [
      [0.42, 0.0],
      [0.405, 0.15],
      [0.44, 0.34],
      [0.485, 0.48],
      [0.475, 0.53],
      [0.425, 0.555],
      [0.0, 0.558],
    ]
    g.add(k.lathe(crownProfile, main, [0, 0.02, 0], 36))

    // Aba redonda com leve curvatura para cima nas bordas (encaixa entre as orelhas)
    const brimGeo = sculptedBrimGeo(
      k,
      0.32,
      0.64,
      0.026,
      t => 0.03 + 0.048 * Math.pow(t, 2.2),
      t => 0.32 + (0.64 - 0.32) * t,
      48,
      6
    )
    g.add(makeMesh(brimGeo, main))
    g.add(k.tor(0.418, 0.018, rimUnder, [0, 0.032, 0], TAU, [Math.PI / 2, 0, 0]))

    // Faixa decorativa mais clara + fivela dourada na frente
    g.add(k.cyl(0.418, 0.412, 0.125, bandMat, [0, 0.105, 0], 36))
    const buckle = goldBuckle(k, gold, main, 0.18, 0.15)
    buckle.position.set(0, 0.105, 0.42)
    g.add(buckle)

    rig.head.add(g)
  },

  /** 🤠 Chapéu de Cowboy — aba larga curvada para cima nas laterais, copa com vinco e fita; usa `color`. */
  cowboy: ({ k, rig, color }) => {
    const baseY = headTopY(0, 0) - 0.06
    const g = k.group([0, baseY, -0.02], [-0.03, 0, 0])
    const main = k.std(color, { rough: 0.64 })
    const bandMat = k.std(shade(color, -0.26), { rough: 0.42 })
    const gold = k.metal('#fbbf24', 0.24)

    // Aba larga: laterais (±X, cos²θ) sobem bem; frente/trás (±Z, sin²θ) caem suavemente
    const brimGeo = sculptedBrimGeo(
      k,
      0.36,
      0.95,
      0.03,
      (t, theta) => {
        const ct = Math.cos(theta)
        const st = Math.sin(theta)
        const edge = Math.pow(t, 1.5)
        return 0.02 + edge * (0.29 * ct * ct - 0.065 * st * st)
      },
      (t, theta) => {
        const oval = 1 + 0.06 * Math.cos(2 * theta)
        return (0.36 + (0.95 - 0.36) * t) * oval
      },
      64,
      10
    )
    g.add(makeMesh(brimGeo, main))

    // Copa com vinco central e pinça frontal
    const crownGeo = cowboyCrownGeo(k, 0.51, 0.54, 0.47)
    g.add(makeMesh(crownGeo, main, [0, 0.02, 0]))

    // Fita mais contrastante em volta da base da copa
    const band = k.cyl(0.493, 0.515, 0.105, bandMat, [0, 0.08, 0], 40)
    band.scale.set(1.0, 1, 1.055)
    g.add(band)

    // Fivelinha dourada western na frente da fita
    const buckle = goldBuckle(k, gold, bandMat, 0.145, 0.115)
    buckle.position.set(0, 0.08, 0.535)
    g.add(buckle)

    rig.head.add(g)
  },

  /** 🎓 Capelo de Formatura — placa quadrada 45°, base cilíndrica, botão e tassel dourado balançando; usa `color`. */
  graduation: ({ k, rig, color }) => {
    const baseY = headTopY(0, 0) - 0.05
    // Inclinação para frente (+X rot) para o losango 45° aparecer bem na câmera frontal e limpar as orelhas
    const g = k.group([0, baseY, -0.02], [0.25, 0, 0])
    const main = k.std(color, { rough: 0.52 })
    const trim = k.std(contrastBand(color, 0.16), { rough: 0.46 })
    const gold = k.metal('#fbbf24', 0.24)
    const goldBright = k.std('#fde047', { rough: 0.3, metal: 0.65 })

    // Base cilíndrica que abraça o topo da cabeça entre as orelhas
    g.add(k.cyl(0.48, 0.54, 0.23, main, [0, 0.115, 0], 36))
    g.add(k.tor(0.538, 0.018, trim, [0, 0.012, 0], TAU, [Math.PI / 2, 0, 0]))

    // Placa quadrada achatada rotacionada 45° + borda sutil para leitura em fundo escuro
    const boardY = 0.245
    g.add(k.box(1.1, 0.055, 1.1, main, [0, boardY, 0], 0.022, [0, Math.PI / 4, 0]))
    g.add(k.box(1.12, 0.022, 1.12, trim, [0, boardY, 0], 0.01, [0, Math.PI / 4, 0]))

    // Botão dourado central
    const btnY = boardY + 0.04
    g.add(k.cyl(0.072, 0.08, 0.038, gold, [0, btnY, 0], 24))

    // Cordão dourado até a ponta direita da placa (+X, fora da orelha!)
    const tipX = 0.76
    const cordPoints: V3[] = [
      [0.03, btnY + 0.005, 0],
      [0.42, btnY + 0.012, 0.03],
      [tipX, boardY + 0.015, 0.01],
    ]
    g.add(makeMesh(taperedTubeGeo(k, cordPoints, () => 0.018, 10, 14, false), goldBright))

    // Franja/tassel dourada pendurada que balança suavemente
    const tasselPivot = k.group([tipX, boardY + 0.005, 0.01], [-0.25, 0, 0])
    tasselPivot.add(k.cyl(0.017, 0.017, 0.14, goldBright, [0, -0.07, 0], 10))
    tasselPivot.add(k.sph(0.044, gold, [0, -0.15, 0]))
    tasselPivot.add(k.cone(0.08, 0.18, goldBright, [0, -0.255, 0], 16))
    tasselPivot.add(k.tor(0.036, 0.013, gold, [0, -0.188, 0], TAU, [Math.PI / 2, 0, 0]))
    g.add(tasselPivot)

    k.onFrame(t => {
      tasselPivot.rotation.z = 0.08 + Math.sin(t * 2.8) * 0.14
      tasselPivot.rotation.x = -0.25 + Math.cos(t * 2.1) * 0.07
    })

    rig.head.add(g)
  },

  /** 🎅 Gorro de Natal — cone caído com ponta curva, barra branca fofa e pompom que balança; usa `color`. */
  santa: ({ k, rig, color }) => {
    const baseY = headTopY(0, 0) - 0.09
    const g = k.group([0, baseY, -0.02])
    const main = k.std(color, { rough: 0.66 })
    const fluff = k.std('#f8fafc', { rough: 0.88 })

    // Barra branca fofa assentando confortavelmente entre as orelhas
    const cuffR = 0.56
    const cuffY = 0.08
    g.add(k.tor(cuffR, 0.11, fluff, [0, cuffY, 0], TAU, [Math.PI / 2, 0, 0]))
    const puffCount = 16
    for (let i = 0; i < puffCount; i++) {
      const a = (i / puffCount) * TAU
      const pr = 0.105 + (i % 2) * 0.018
      g.add(k.sph(pr, fluff, [Math.cos(a) * cuffR, cuffY + (i % 2) * 0.012, Math.sin(a) * cuffR], [1.05, 0.92, 1.05], undefined, 16))
    }

    // Cone caído com ponta curva para a direita (cabe com folga no enquadramento bust/full)
    const conePts: V3[] = [
      [0, 0.06, 0],
      [0.05, 0.26, -0.02],
      [0.24, 0.4, -0.01],
      [0.54, 0.39, 0.04],
      [0.74, 0.23, 0.09],
      [0.81, 0.09, 0.13],
    ]
    const hatCone = makeMesh(
      taperedTubeGeo(k, conePts, u => 0.53 * Math.pow(1 - u, 0.88) + 0.045, 24, 34, true),
      main
    )
    g.add(hatCone)

    // Pompom fofo na ponta com balanço suave em função pura de `t`
    const pomPivot = k.group([0.81, 0.09, 0.13])
    const pom = k.group([0, -0.04, 0])
    pom.add(k.sph(0.135, fluff, [0, 0, 0], undefined, undefined, 22))
    pom.add(k.sph(0.085, fluff, [0.055, 0.045, 0.05], undefined, undefined, 14))
    pom.add(k.sph(0.08, fluff, [-0.05, -0.045, 0.05], undefined, undefined, 14))
    pomPivot.add(pom)
    g.add(pomPivot)

    k.onFrame(t => {
      pomPivot.rotation.z = Math.sin(t * 3.4) * 0.2
      pomPivot.rotation.x = Math.cos(t * 2.5) * 0.09
    })

    rig.head.add(g)
  },

  /** 🧙 Chapéu de Bruxo — cone alto torto com ponta dobrada, aba larga, fivela e estrelinhas/luas douradas; usa `color`. */
  wizard: ({ k, rig, color }) => {
    const baseY = headTopY(0, 0) - 0.05
    const g = k.group([0, baseY, -0.03], [-0.03, 0, 0])
    const main = k.std(color, { rough: 0.58 })
    const bandMat = k.std(shade(color, -0.22), { rough: 0.42 })
    const goldMetal = k.metal('#fbbf24', 0.22)
    const goldGlow = k.glow('#fde047', 1.45, { rough: 0.28 })

    // Aba larga levemente ondulada, subindo suavemente nas laterais para limpar as orelhas
    const brimGeo = sculptedBrimGeo(
      k,
      0.34,
      0.92,
      0.026,
      (t, theta) => {
        const wave = Math.sin(theta * 2 + 0.3) * 0.035 + Math.cos(theta) * Math.cos(theta) * 0.15
        return 0.03 + Math.pow(t, 1.45) * (wave - 0.03)
      },
      undefined,
      64,
      9
    )
    g.add(makeMesh(brimGeo, main))

    // Cone alto e torto com ponta dobrada (proporção que cabe inteira no bust!)
    const conePts: V3[] = [
      [0, 0.03, 0],
      [-0.04, 0.24, -0.01],
      [-0.08, 0.45, -0.02],
      [0.01, 0.59, 0.02],
      [0.26, 0.63, 0.06],
      [0.44, 0.49, 0.1],
    ]
    g.add(
      makeMesh(
        taperedTubeGeo(k, conePts, u => 0.48 * Math.pow(1 - u, 1.05) + 0.026, 24, 36, true),
        main
      )
    )

    // Faixa + fivela dourada
    g.add(k.cyl(0.425, 0.47, 0.105, bandMat, [0, 0.085, 0], 36))
    const buckle = goldBuckle(k, goldMetal, bandMat, 0.16, 0.13)
    buckle.position.set(0, 0.085, 0.46)
    g.add(buckle)

    // Lua crescente dourada brilhante na frente do cone
    const moon = k.extrude(crescentShape(0.105, 0.084, 0.05), 0.02, goldGlow, [-0.05, 0.31, 0.33], 0.008, [0.22, -0.1, -0.25])
    moon.castShadow = false
    g.add(moon)

    // Estrelinhas douradas brilhantes no chapéu
    const starShape = k.starShape(0.068, 0.03, 5)
    const stars: Array<{ pos: V3; rot: V3; sc: number }> = [
      { pos: [0.22, 0.24, 0.28], rot: [0.25, 0.45, 0.15], sc: 1.0 },
      { pos: [-0.27, 0.39, 0.14], rot: [0.15, -0.8, 0.3], sc: 0.88 },
      { pos: [0.06, 0.47, 0.22], rot: [0.3, 0.1, -0.2], sc: 0.85 },
      { pos: [-0.06, 0.36, -0.28], rot: [-0.25, Math.PI, 0.1], sc: 0.9 },
    ]
    stars.forEach(s => {
      const m = k.extrude(starShape, 0.018, goldGlow, s.pos, 0.006, s.rot, s.sc)
      m.castShadow = false
      g.add(m)
    })

    // Estrelinha mágica flutuando perto da ponta dobrada (sempre virada de frente para a câmera!)
    const magicStar = k.extrude(k.starShape(0.082, 0.035, 5), 0.022, goldGlow, [0.54, 0.52, 0.13], 0.007)
    magicStar.castShadow = false
    g.add(magicStar)
    k.onFrame(t => {
      magicStar.position.y = 0.52 + Math.sin(t * 2.7) * 0.04
      magicStar.rotation.y = Math.sin(t * 1.4) * 0.35
      magicStar.rotation.z = Math.sin(t * 2.0) * 0.22
    })

    rig.head.add(g)
  },

  /** 😇 Auréola Angelical — toro dourado brilhante flutuando acima da cabeça com bobbing e rotação; cores fixas. */
  halo: ({ k, rig }) => {
    const baseY = headTopY(0, 0) + 0.27
    const g = k.group([0, baseY, 0.04])

    const haloMat = k.glow('#fde047', 1.4, {
      rough: 0.18,
      metal: 0.55,
      emissive: '#f59e0b',
      emissiveIntensity: 1.35,
    })
    const auraMat = k.basic('#fef9c3', 0.18)

    // Grupo com inclinação fixa para a câmera sempre ver o furo elíptico da auréola!
    const tilt = k.group([0, 0, 0], [-0.34, 0, 0])
    const ring = k.tor(0.47, 0.052, haloMat, [0, 0, 0], TAU, [Math.PI / 2, 0, 0], 48)
    ring.castShadow = false
    const glowRing = k.tor(0.47, 0.082, auraMat, [0, 0, 0], TAU, [Math.PI / 2, 0, 0], 40)
    glowRing.castShadow = false
    tilt.add(ring, glowRing)
    g.add(tilt)

    // Brilhinhos orbitais suaves em volta da auréola
    const sparkles = particleField(
      k,
      6,
      glowSprite('#fef08a'),
      0.15,
      (i, t, out) => {
        const a = t * 1.3 + (i / 6) * TAU
        const r = 0.55 + Math.sin(t * 2.4 + i) * 0.035
        out[0] = Math.cos(a) * r
        out[1] = Math.sin(t * 2.8 + i * 1.7) * 0.055
        out[2] = Math.sin(a) * r
      },
      { additive: true, opacity: 0.85 }
    )
    tilt.add(sparkles)

    k.onFrame(t => {
      g.position.y = baseY + Math.sin(t * 2.3) * 0.045
      tilt.rotation.z = Math.sin(t * 1.4) * 0.06
      ring.rotation.z = t * 0.8
      haloMat.emissiveIntensity = 1.25 + 0.3 * Math.sin(t * 3.1)
    })

    rig.head.add(g)
  },

  /** 🏴‍☠️ Tricórnio Pirata — 3 pontas com borda dourada fina e caveirinha branca fofa + ossinhos; usa `color`. */
  pirate: ({ k, rig, color }) => {
    const baseY = headTopY(0, 0) - 0.04
    const g = k.group([0, baseY, -0.02], [-0.03, 0, 0])
    const main = k.std(color, { rough: 0.62 })
    const inner = k.std(shade(color, -0.14), { rough: 0.72 })
    const gold = k.metal('#fbbf24', 0.24)
    const bone = k.std('#f8fafc', { rough: 0.44 })
    const dark = k.std('#1e293b', { rough: 0.4 })

    // Copa arredondada baixa no centro
    g.add(k.dome(1, inner, [0, 0.01, 0], [0.54, 0.38, 0.52]))

    // Função de altura/raio do tricórnio: 3 pontas (frente-direita ~30°, frente-esquerda ~150°, trás ~270°)
    const rOuter = (theta: number) => {
      const lobe = 0.5 + 0.5 * Math.sin(3 * theta)
      return 0.64 + 0.34 * Math.pow(lobe, 1.35)
    }
    const yBrim = (t: number, theta: number) => {
      const lobe = 0.5 + 0.5 * Math.sin(3 * theta)
      const fold = Math.pow(t, 1.35)
      return 0.04 + fold * (0.25 + 0.14 * Math.pow(lobe, 1.4))
    }

    const brimGeo = sculptedBrimGeo(
      k,
      0.38,
      0.94,
      0.025,
      yBrim,
      (t, theta) => 0.38 + (rOuter(theta) - 0.38) * t,
      72,
      8
    )
    g.add(makeMesh(brimGeo, main))

    // Borda dourada fina acompanhando exatamente o contorno das 3 pontas
    const trimPts: V3[] = []
    const trimSegs = 60
    for (let i = 0; i < trimSegs; i++) {
      const th = (i / trimSegs) * TAU
      const r = rOuter(th)
      trimPts.push([r * Math.cos(th), yBrim(1, th) + 0.005, r * Math.sin(th)])
    }
    const trimCurve = new THREE.CatmullRomCurve3(
      trimPts.map(p => new THREE.Vector3(...p)),
      true
    )
    const trimGeo = new THREE.TubeGeometry(trimCurve, 96, 0.024, 10, true)
    k.disposables.push(trimGeo)
    g.add(makeMesh(trimGeo, gold))

    // Caveirinha fofa + ossinhos centralizada na aba frontal (+Z)
    const emblem = buildPirateEmblem(k, bone, dark)
    emblem.position.set(0, 0.24, 0.61)
    emblem.rotation.x = -0.1
    emblem.scale.setScalar(1.22)
    g.add(emblem)

    rig.head.add(g)
  },

  /** 🛡️ Capacete Viking — calota metálica com faixa, protetor nasal e DOIS chifres curvos de marfim; usa `color`. */
  viking: ({ k, rig, color }) => {
    const y = headTopY(0, 0)
    const g = k.group([0, y - 0.25, -0.02])
    const metalMat = k.std(color, { metal: 0.85, rough: 0.26 })
    const bandMat = k.std(shade(color, -0.2), { metal: 0.9, rough: 0.3 })
    const rivetMat = k.metal('#fde047', 0.25)
    const ivory = k.std('#fef6e4', { rough: 0.36 })
    const hornBase = k.metal('#b45309', 0.32)

    // Calota metálica abraçando a cabeça
    g.add(k.dome(1, metalMat, [0, 0, 0], [0.91, 0.56, 0.86]))

    // Faixa metálica na borda + crista arqueada acompanhando exatamente a calota
    const browBand = k.cyl(0.895, 0.915, 0.11, bandMat, [0, 0.055, 0], 40)
    browBand.scale.set(1.0, 1, 0.945)
    g.add(browBand)

    const ridge = k.tor(0.9, 0.036, bandMat, [0, 0.01, 0], Math.PI, [0, Math.PI / 2, 0])
    ridge.scale.set(0.97, 0.64, 1.0)
    g.add(ridge)

    // Rebites decorativos ao longo da faixa
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU
      if (Math.abs(Math.cos(a)) > 0.92) continue
      g.add(k.sph(0.028, rivetMat, [Math.cos(a) * 0.91, 0.055, Math.sin(a) * 0.86]))
    }

    // Protetor nasal curto entre os olhos (sem cobrir os olhos)
    g.add(k.box(0.11, 0.22, 0.075, bandMat, [0, -0.02, 0.85], 0.028))
    g.add(k.sph(0.024, rivetMat, [0, -0.08, 0.888]))

    // DOIS chifres curvos de marfim bem visíveis e bem enquadrados
    for (const sx of [-1, 1]) {
      const socket = k.cyl(0.115, 0.155, 0.11, hornBase, [sx * 0.84, 0.16, 0.0], 20, [0, 0, -sx * 1.15])
      g.add(socket)

      const hornPts: V3[] = [
        [sx * 0.81, 0.15, 0.0],
        [sx * 1.03, 0.22, 0.04],
        [sx * 1.18, 0.38, 0.09],
        [sx * 1.18, 0.59, 0.12],
        [sx * 1.06, 0.75, 0.13],
      ]
      g.add(
        makeMesh(
          taperedTubeGeo(k, hornPts, u => 0.13 * Math.pow(1 - u, 0.76) + 0.024, 18, 26, true),
          ivory
        )
      )
    }

    rig.head.add(g)
  },

  /** 🚀 Capacete Espacial — esfera de vidro transparente envolvendo toda a cabeça, colarinho metálico e antena piscando; cores fixas. */
  astronaut: ({ k, rig }) => {
    const g = k.group()
    const glassMat = k.glass('#cdeaff', 0.23)
    const whiteMat = k.std('#f1f5f9', { rough: 0.34 })
    const silverMat = k.metal('#94a3b8', 0.25)
    const darkSeal = k.std('#1e293b', { rough: 0.5 })
    const beaconMat = k.glow('#ef4444', 2.0, { rough: 0.2 })
    const accentBlue = k.std('#3b82f6', { rough: 0.35 })

    // Cúpula parcial de vidro (encaixa perfeitamente no colarinho sem invadir o tronco!)
    const domeGeo = new THREE.SphereGeometry(1.11, 44, 30, 0, TAU, 0, 2.24)
    k.disposables.push(domeGeo)
    const dome = new THREE.Mesh(domeGeo, glassMat)
    dome.position.set(0, 0.07, 0.08)
    dome.scale.set(0.99, 0.95, 1.01)
    dome.castShadow = false
    dome.receiveShadow = false
    g.add(dome)

    // Anel/colarinho metálico na base do capacete
    const collarY = -0.57
    g.add(k.tor(0.85, 0.062, silverMat, [0, collarY + 0.045, 0.08], TAU, [Math.PI / 2, 0, 0], 44))
    g.add(k.tor(0.84, 0.085, whiteMat, [0, collarY - 0.025, 0.08], TAU, [Math.PI / 2, 0, 0], 44))
    g.add(k.tor(0.79, 0.032, darkSeal, [0, collarY + 0.08, 0.08], TAU, [Math.PI / 2, 0, 0], 40))

    // Travas azul/prata no colarinho
    for (const a of [0.55, Math.PI - 0.55, Math.PI + 0.55, -0.55]) {
      g.add(k.box(0.1, 0.085, 0.075, accentBlue, [Math.cos(a) * 0.88, collarY + 0.01, 0.08 + Math.sin(a) * 0.88], 0.02, [0, -a, 0]))
    }

    // Módulos laterais de comunicação (encaixados rentes à esfera de vidro em ±X)
    for (const sx of [-1, 1]) {
      const pod = k.group([sx * 1.08, 0.08, 0.06])
      pod.add(k.cyl(0.16, 0.18, 0.13, whiteMat, [0, 0, 0], 24, [0, 0, Math.PI / 2]))
      pod.add(k.cyl(0.105, 0.105, 0.16, silverMat, [0, 0, 0], 20, [0, 0, Math.PI / 2]))
      pod.add(k.cyl(0.055, 0.055, 0.175, accentBlue, [0, 0, 0], 16, [0, 0, Math.PI / 2]))
      g.add(pod)
    }

    // Antena no lado direito (+X) com luz piscando (fase ajustada para acesa nos snapshots!)
    const antX = 1.1
    g.add(k.cyl(0.035, 0.045, 0.095, silverMat, [antX, 0.24, 0.06], 16))
    g.add(k.cyl(0.018, 0.025, 0.54, silverMat, [antX, 0.54, 0.06], 14))
    const beacon = k.sph(0.07, beaconMat, [antX, 0.83, 0.06])
    beacon.castShadow = false
    const haloMat = k.basic('#fca5a5', 0.35)
    const beaconHalo = k.sph(0.12, haloMat, [antX, 0.83, 0.06])
    beaconHalo.castShadow = false
    g.add(beacon, beaconHalo)

    k.onFrame(t => {
      const pulse = 0.5 + 0.5 * Math.cos((t - 0.9) * 5.5)
      const on = Math.pow(pulse, 1.8)
      beaconMat.emissiveIntensity = 0.4 + on * 2.2
      haloMat.opacity = 0.08 + on * 0.38
      beaconHalo.scale.setScalar(0.85 + on * 0.35)
    })

    rig.head.add(g)
  },

  /** 👑 Coroa Real — ouro metálico com 5 pontas arredondadas, gemas brilhantes e veludo vermelho visível; pulsar suave; cores fixas. */
  crown: ({ k, rig }) => {
    const baseY = headTopY(0, 0) - 0.03
    const g = k.group([0, baseY, -0.01])

    const goldMat = k.std('#fbbf24', {
      rough: 0.22,
      metal: 0.9,
      emissive: '#d97706',
      emissiveIntensity: 0.18,
    })
    const velvetMat = k.std('#991b1b', { rough: 0.85 })
    const pearlMat = k.std('#fefce8', { rough: 0.28, metal: 0.15 })

    const rubyMat = k.glow('#ff2d55', 1.65, { rough: 0.18 })
    const sapphireMat = k.glow('#3b82f6', 1.55, { rough: 0.18 })
    const emeraldMat = k.glow('#10b981', 1.55, { rough: 0.18 })
    const gemMats = [rubyMat, sapphireMat, emeraldMat, emeraldMat, sapphireMat]

    // Aro dourado principal com borda inferior torneada
    const bandProfile: Array<[number, number]> = [
      [0.44, 0.0],
      [0.47, 0.04],
      [0.45, 0.08],
      [0.49, 0.2],
      [0.44, 0.2],
      [0.41, 0.02],
    ]
    g.add(k.lathe(bandProfile, goldMat, [0, 0, 0], 40))
    g.add(k.tor(0.455, 0.032, goldMat, [0, 0.025, 0], TAU, [Math.PI / 2, 0, 0]))

    // Almofada/arco de veludo vermelho interno visível entre as pontas
    g.add(k.dome(1, velvetMat, [0, 0.08, 0], [0.43, 0.35, 0.43]))
    g.add(k.sph(0.06, goldMat, [0, 0.44, 0]))

    // 5 pontas arredondadas com esferinhas na ponta e gemas na base
    const pointShape = new THREE.Shape()
    pointShape.moveTo(-0.145, 0)
    pointShape.quadraticCurveTo(-0.115, 0.2, -0.048, 0.35)
    pointShape.quadraticCurveTo(0, 0.4, 0.048, 0.35)
    pointShape.quadraticCurveTo(0.115, 0.2, 0.145, 0)
    pointShape.closePath()

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU
      const prong = k.group([0, 0.14, 0], [0, a, 0])

      // Ponta dourada levemente aberta para fora
      const fin = k.extrude(pointShape, 0.045, goldMat, [0, 0, 0.46], 0.014, [-0.18, 0, 0])
      prong.add(fin)

      // Esferinha dourada + pérola no topo da ponta
      prong.add(k.sph(0.056, goldMat, [0, 0.37, 0.525]))
      prong.add(k.sph(0.03, pearlMat, [0, 0.41, 0.54]))

      // Gema colorida brilhante em moldura dourada
      const gm = gemMats[i]
      prong.add(k.cyl(0.072, 0.078, 0.036, goldMat, [0, -0.02, 0.465], 16, [Math.PI / 2, 0, 0]))
      const gem = k.sph(0.058, gm, [0, -0.02, 0.488], [0.95, 1.15, 0.65])
      gem.castShadow = false
      prong.add(gem)

      g.add(prong)
    }

    // Brilhinhos reais suaves ao redor da coroa
    const sparkles = particleField(
      k,
      5,
      glowSprite('#fde047'),
      0.16,
      (i, t, out) => {
        const a = t * 1.1 + (i / 5) * TAU
        const r = 0.62 + 0.05 * Math.sin(t * 2.5 + i)
        out[0] = Math.sin(a) * r
        out[1] = 0.28 + Math.sin(t * 3.0 + i * 1.4) * 0.12
        out[2] = Math.cos(a) * r
      },
      { additive: true, opacity: 0.85 }
    )
    g.add(sparkles)

    k.onFrame(t => {
      const p = 0.5 + 0.5 * Math.sin(t * 3.0)
      goldMat.emissiveIntensity = 0.14 + p * 0.22
      rubyMat.emissiveIntensity = 1.35 + p * 0.65
      sapphireMat.emissiveIntensity = 1.3 + 0.6 * (0.5 + 0.5 * Math.sin(t * 3.0 + 1.2))
      emeraldMat.emissiveIntensity = 1.3 + 0.6 * (0.5 + 0.5 * Math.sin(t * 3.0 + 2.4))
    })

    rig.head.add(g)
  },
}

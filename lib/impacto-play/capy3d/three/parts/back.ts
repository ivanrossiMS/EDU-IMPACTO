import * as THREE from 'three'
import { glowSprite, glyphSprite, hash01, mix, particleField, shade, type Kit, type V3 } from '../kit'
import type { PartBuilders } from '../types'

// ── helpers de superfície do torso (respeitam pelagem, barriga e roupas grow≤1.06) ──

function ellipZ(
  x: number,
  y: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  dir: 1 | -1
): number | null {
  const k = 1 - (x / rx) ** 2 - ((y - cy) / ry) ** 2
  return k > 0 ? cz + dir * rz * Math.sqrt(k) : null
}

/** Retorna z na superfície frontal (+1) ou traseira (-1) do torso + folga `pad`. */
function bodyZ(x: number, y: number, dir: 1 | -1, pad = 0.036): number {
  const cands: number[] = []
  const zMain = ellipZ(x, y, 1.0, 0, 0.62 * 1.05, 0.72 * 1.05, 0.55 * 1.05, dir)
  const zHips = ellipZ(x, y, 0.64, 0, 0.60 * 1.05, 0.44 * 1.05, 0.54 * 1.05, dir)
  if (zMain !== null) cands.push(zMain)
  if (zHips !== null) cands.push(zHips)
  if (dir > 0) {
    const zBelly = ellipZ(x, y, 0.92, 0.2, 0.46, 0.56, 0.42, 1)
    if (zBelly !== null) cands.push(zBelly)
    return (cands.length ? Math.max(...cands) : 0.15) + pad
  }
  return (cands.length ? Math.min(...cands) : -0.25) - pad
}

/** Cria correia diagonal fechada (peito + ombro + costas) do ombro `fromSide` ao quadril oposto. */
function addCrossStrap(k: Kit, parent: THREE.Group, mat: THREE.Material, fromSide: 1 | -1, r = 0.044): void {
  const s = fromSide
  const pts: V3[] = [
    [s * 0.40, 1.38, -0.36],
    [s * 0.45, 1.44, 0.04],
    [s * 0.38, 1.32, bodyZ(s * 0.38, 1.32, 1, 0.024)],
    [s * 0.12, 1.12, bodyZ(s * 0.12, 1.12, 1, 0.026)],
    [-s * 0.18, 0.89, bodyZ(-s * 0.18, 0.89, 1, 0.026)],
    [-s * 0.46, 0.72, bodyZ(-s * 0.46, 0.72, 1, 0.024)],
    [-s * 0.54, 0.64, -0.05],
    [-s * 0.42, 0.60, bodyZ(-s * 0.42, 0.60, -1, 0.024)],
    [-s * 0.06, 0.94, bodyZ(-s * 0.06, 0.94, -1, 0.026)],
    [s * 0.24, 1.22, bodyZ(s * 0.24, 1.22, -1, 0.026)],
    [s * 0.40, 1.38, -0.36],
  ]
  parent.add(k.tube(pts, r, mat, 52))
}

/** Cria geometria de asa de morcego/dragão com membrana recortada. */
function makeBatMembrane(k: Kit, sx: 1 | -1, mat: THREE.Material): THREE.Mesh {
  const pts: Array<[number, number]> = [
    [0, 0.02],
    [0.38, 0.44],
    [0.88, 0.88],
    [1.56, 1.08],
    [1.46, 0.34],
    [1.10, -0.18],
    [0.60, -0.46],
    [0.08, -0.36],
  ]
  const sh = new THREE.Shape()
  const p = (i: number): [number, number] => [sx * pts[i][0], pts[i][1]]
  if (sx > 0) {
    sh.moveTo(...p(0))
    sh.lineTo(...p(1))
    sh.lineTo(...p(2))
    sh.lineTo(...p(3))
    sh.quadraticCurveTo(1.36, 0.64, ...p(4))
    sh.quadraticCurveTo(1.16, 0.14, ...p(5))
    sh.quadraticCurveTo(0.78, -0.22, ...p(6))
    sh.quadraticCurveTo(0.32, -0.26, ...p(7))
    sh.closePath()
  } else {
    sh.moveTo(...p(0))
    sh.lineTo(...p(7))
    sh.quadraticCurveTo(-0.32, -0.26, ...p(6))
    sh.quadraticCurveTo(-0.78, -0.22, ...p(5))
    sh.quadraticCurveTo(-1.16, 0.14, ...p(4))
    sh.quadraticCurveTo(-1.36, 0.64, ...p(3))
    sh.lineTo(...p(2))
    sh.lineTo(...p(1))
    sh.closePath()
  }
  return k.extrude(sh, 0.024, mat, [0, 0, 0], 0.008)
}

/** Cria textura iridescente arco-íris suave de asa de libélula/fada com veios em canvas. */
function makeFairyWingTex(k: Kit): THREE.CanvasTexture {
  return k.canvasTex('back_fairy_wing_v3', 256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h)

    const traceWing = () => {
      ctx.beginPath()
      ctx.moveTo(8, h * 0.56)
      ctx.bezierCurveTo(w * 0.22, h * 0.12, w * 0.72, h * 0.04, w * 0.96, h * 0.26)
      ctx.bezierCurveTo(w * 1.01, h * 0.44, w * 0.86, h * 0.74, w * 0.58, h * 0.86)
      ctx.bezierCurveTo(w * 0.34, h * 0.94, w * 0.15, h * 0.82, 8, h * 0.56)
      ctx.closePath()
    }

    traceWing()
    const grad = ctx.createLinearGradient(8, h * 0.3, w * 0.95, h * 0.75)
    grad.addColorStop(0, 'rgba(125, 211, 252, 0.86)')
    grad.addColorStop(0.24, 'rgba(56, 189, 248, 0.74)')
    grad.addColorStop(0.48, 'rgba(244, 114, 182, 0.70)')
    grad.addColorStop(0.72, 'rgba(250, 204, 21, 0.66)')
    grad.addColorStop(1, 'rgba(168, 85, 247, 0.74)')
    ctx.fillStyle = grad
    ctx.fill()

    // Clip para desenhar reflexos iridescentes, veios e brilhos internos
    ctx.save()
    traceWing()
    ctx.clip()

    const glow = ctx.createRadialGradient(w * 0.65, h * 0.32, 6, w * 0.65, h * 0.32, w * 0.48)
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.38)')
    glow.addColorStop(0.55, 'rgba(110, 231, 183, 0.26)')
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)

    // Veios principais estilo libélula
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)'
    ctx.lineCap = 'round'
    const veins: Array<[number, number, number, number, number, number, number]> = [
      [8, h * 0.55, w * 0.32, h * 0.28, w * 0.72, h * 0.20, 3.2],
      [8, h * 0.56, w * 0.38, h * 0.44, w * 0.90, h * 0.40, 2.6],
      [8, h * 0.57, w * 0.36, h * 0.58, w * 0.80, h * 0.62, 2.4],
      [8, h * 0.58, w * 0.30, h * 0.70, w * 0.62, h * 0.80, 2.1],
      [w * 0.34, h * 0.34, w * 0.48, h * 0.19, w * 0.66, h * 0.12, 1.8],
      [w * 0.46, h * 0.42, w * 0.62, h * 0.30, w * 0.82, h * 0.24, 1.8],
      [w * 0.44, h * 0.53, w * 0.58, h * 0.46, w * 0.84, h * 0.50, 1.6],
      [w * 0.36, h * 0.64, w * 0.50, h * 0.68, w * 0.70, h * 0.72, 1.6],
    ]
    for (const [x0, y0, cx, cy, x1, y1, lw] of veins) {
      ctx.lineWidth = lw
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.quadraticCurveTo(cx, cy, x1, y1)
      ctx.stroke()
    }

    // Células transversais delicadas
    ctx.lineWidth = 1.4
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.74)'
    for (let i = 1; i <= 6; i++) {
      const u = 0.22 + i * 0.1
      ctx.beginPath()
      ctx.moveTo(w * u, h * (0.20 + i * 0.015))
      ctx.quadraticCurveTo(w * (u + 0.04), h * 0.48, w * (u - 0.02), h * (0.76 - i * 0.01))
      ctx.stroke()
    }

    // Pontinhos cintilantes dentro da membrana
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)'
    for (let i = 0; i < 24; i++) {
      const px = w * (0.22 + hash01(i * 3 + 1) * 0.68)
      const py = h * (0.20 + hash01(i * 3 + 2) * 0.58)
      const pr = 1.2 + hash01(i * 3 + 3) * 2.2
      ctx.beginPath()
      ctx.arc(px, py, pr, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    // Borda luminosa perolada
    traceWing()
    ctx.lineWidth = 4.5
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)'
    ctx.stroke()
  })
}

/** Malha de asa de fada suavemente arqueada com origem na ponta interna (x=0). */
function makeFairyWingMesh(k: Kit, w: number, h: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, h, 8, 6)
  geo.translate(w / 2, 0, 0)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const u = x / w
    const v = y / h
    const arch = Math.sin(u * Math.PI) * 0.07 - Math.abs(v) * 0.03 * u
    pos.setZ(i, arch)
  }
  geo.computeVertexNormals()
  k.disposables.push(geo)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = false
  mesh.receiveShadow = false
  return mesh
}

export const BACK: PartBuilders = {
  /** 🎒 Mochila Escolar — mochila gordinha com bolso, zíper, alças, garrafinha e chaveirinho animado. */
  backpack: ({ k, rig, color }) => {
    const main = k.std(color, { rough: 0.54 })
    const dark = k.std(shade(color, -0.14), { rough: 0.62 })
    const light = k.std(shade(color, 0.12), { rough: 0.52 })
    const strap = k.std(shade(color, -0.2), { rough: 0.68 })
    const silver = k.metal('#e2e8f0', 0.24)
    const gold = k.metal('#facc15', 0.24)
    const bottleMat = k.std('#38bdf8', { rough: 0.22 })
    const capMat = k.std('#f8fafc', { rough: 0.35 })

    const g = k.group()
    // Corpo gordinho da mochila
    g.add(k.box(1.34, 1.04, 0.44, main, [0, 0.99, -0.74], 0.18))
    // Tampo superior arredondado
    g.add(k.box(1.24, 0.30, 0.46, light, [0, 1.32, -0.73], 0.14))
    // Bolso traseiro (voltado para fora das costas)
    g.add(k.box(0.96, 0.52, 0.18, dark, [0, 0.79, -0.98], 0.09))
    // Zíper do bolso traseiro e faixa de zíper horizontal no topo
    g.add(k.box(0.86, 0.036, 0.036, silver, [0, 0.98, -1.05], 0.014))
    g.add(k.box(0.055, 0.09, 0.035, gold, [0.18, 0.94, -1.07], 0.012))
    g.add(k.box(1.06, 0.036, 0.04, silver, [0, 1.36, -0.94], 0.014))
    // Alça de mão no topo (bem nítida e firme)
    g.add(k.tor(0.145, 0.038, strap, [0, 1.49, -0.73], Math.PI))

    // Bolsos laterais visíveis pelos lados + garrafinha azul inclinada no lado direito
    for (const sx of [-1, 1] as const) {
      g.add(k.cyl(0.135, 0.125, 0.38, dark, [sx * 0.74, 0.76, -0.68], 20))
    }
    const bottle = k.group([0.75, 1.05, -0.68], [0, 0, -0.14])
    bottle.add(k.cyl(0.092, 0.092, 0.38, bottleMat, [0, 0, 0], 20))
    bottle.add(k.cyl(0.056, 0.072, 0.08, capMat, [0, 0.22, 0], 18))
    g.add(bottle)

    // Chaveirinho estrelado que balança na lateral esquerda (visível de frente também)
    const keyPivot = k.group([-0.85, 1.04, -0.64])
    keyPivot.add(k.tor(0.048, 0.015, silver, [0, -0.02, 0]))
    keyPivot.add(k.extrude(k.starShape(0.12, 0.054, 5), 0.036, gold, [0, -0.16, 0], 0.008))
    g.add(keyPivot)
    k.onFrame(t => {
      keyPivot.rotation.z = Math.sin(t * 3.8) * 0.22 - 0.16
      keyPivot.rotation.x = Math.cos(t * 2.9) * 0.10
    })

    // Alças passando sobre os ombros e descendo pelo peito
    for (const sx of [-1, 1] as const) {
      const pts: V3[] = [
        [sx * 0.32, 1.38, -0.56],
        [sx * 0.41, 1.45, -0.12],
        [sx * 0.40, 1.37, bodyZ(sx * 0.40, 1.37, 1, 0.028)],
        [sx * 0.40, 1.15, bodyZ(sx * 0.40, 1.15, 1, 0.028)],
        [sx * 0.43, 0.90, bodyZ(sx * 0.43, 0.90, 1, 0.028)],
        [sx * 0.52, 0.71, 0.02],
        [sx * 0.52, 0.68, -0.56],
      ]
      g.add(k.tube(pts, 0.044, strap, 40))
      g.add(k.box(0.105, 0.062, 0.042, silver, [sx * 0.41, 1.07, bodyZ(sx * 0.41, 1.07, 1, 0.04)], 0.012))
    }

    rig.body.add(g)
  },

  /** 🎈 Balões de Festa — 3 balões (vermelho/amarelo/azul) com cordinhas amarradas atrás. */
  balloons: ({ k, rig }) => {
    const knotPos: V3 = [0, 0.84, -0.56]
    const ribbonMat = k.std('#f8fafc', { rough: 0.45 })
    const cordMat = k.std('#f1f5f9', { rough: 0.55 })

    const base = k.group()
    base.add(k.sph(0.065, ribbonMat, knotPos, [1.1, 0.9, 0.8]))
    for (const sx of [-1, 1] as const) {
      base.add(k.sph(0.075, ribbonMat, [sx * 0.08, 0.86, -0.59], [1.2, 0.7, 0.45], [0, 0, sx * 0.45]))
    }

    const profile: Array<[number, number]> = [
      [0.01, -0.34],
      [0.045, -0.31],
      [0.14, -0.22],
      [0.24, -0.08],
      [0.285, 0.08],
      [0.27, 0.22],
      [0.18, 0.31],
      [0.07, 0.35],
      [0.0, 0.36],
    ]

    const specs: Array<{ col: string; pos: V3; phase: number; scale: number }> = [
      { col: '#ef4444', pos: [-1.14, 2.34, -0.68], phase: 0.0, scale: 0.96 },
      { col: '#facc15', pos: [-0.74, 2.86, -0.84], phase: 2.1, scale: 0.92 },
      { col: '#3b82f6', pos: [1.10, 2.54, -0.74], phase: 4.2, scale: 0.96 },
    ]

    const pivots: Array<{ piv: THREE.Group; top: THREE.Group; phase: number }> = []
    for (const sp of specs) {
      const piv = k.group(knotPos)
      const dx = sp.pos[0] - knotPos[0]
      const dy = sp.pos[1] - knotPos[1]
      const dz = sp.pos[2] - knotPos[2]
      const endY = dy - 0.34 * sp.scale

      const pts: V3[] = [
        [0, 0, 0],
        [dx * 0.34, dy * 0.34, dz * 0.5 - 0.14],
        [dx * 0.72, dy * 0.68, dz * 0.8 - 0.06],
        [dx, endY, dz],
      ]
      piv.add(k.tube(pts, 0.02, cordMat, 32))

      const top = k.group([dx, dy, dz])
      const mat = k.std(sp.col, { rough: 0.14 })
      const b = k.lathe(profile, mat, [0, 0, 0], 28)
      b.scale.setScalar(sp.scale)
      top.add(b)
      top.add(k.cone(0.042 * sp.scale, 0.05 * sp.scale, mat, [0, -0.35 * sp.scale, 0], 16))
      top.add(k.tor(0.028 * sp.scale, 0.011 * sp.scale, mat, [0, -0.33 * sp.scale, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
      piv.add(top)

      base.add(piv)
      pivots.push({ piv, top, phase: sp.phase })
    }

    k.onFrame(t => {
      for (const { piv, top, phase } of pivots) {
        piv.rotation.z = Math.sin(t * 1.5 + phase) * 0.036
        piv.rotation.x = Math.cos(t * 1.2 + phase * 0.8) * 0.024
        top.rotation.z = Math.sin(t * 2.4 + phase) * 0.075
      }
    })

    rig.body.add(base)
  },

  /** 🗡️ Katana Nas Costas — bainha diagonal curva, cabo com fita, guarda dourada e tira no peito. */
  katana: ({ k, rig, color }) => {
    const sayaMat = k.std(color, { rough: 0.28 })
    const wrapMat = k.std(shade(color, 0.12), { rough: 0.62 })
    const gripDark = k.std('#1f2937', { rough: 0.72 })
    const gold = k.metal('#facc15', 0.22)
    const strapMat = k.std('#1e293b', { rough: 0.72 })

    const g = k.group()

    const sayaPts: V3[] = [
      [-0.90, 0.34, -0.62],
      [-0.36, 0.68, -0.66],
      [0.20, 1.10, -0.66],
      [0.74, 1.54, -0.58],
    ]
    const saya = k.tube(sayaPts, 0.064, sayaMat, 36)
    saya.scale.z = 0.65
    saya.position.z = -0.63 * (1 - 0.65)
    g.add(saya)

    const hiltAngle = -0.82
    const hiltBase: V3 = [0.74, 1.54, -0.58]
    const hiltGroup = k.group(hiltBase, [0, 0, hiltAngle])

    hiltGroup.add(k.cyl(0.155, 0.155, 0.036, gold, [0, 0.02, 0], 28))
    hiltGroup.add(k.tor(0.152, 0.018, gold, [0, 0.02, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
    hiltGroup.add(k.cyl(0.064, 0.064, 0.07, gold, [0, -0.028, 0], 20))

    const grip = k.cyl(0.052, 0.048, 0.60, gripDark, [0, 0.33, 0], 20)
    grip.scale.z = 0.74
    hiltGroup.add(grip)

    for (let i = 0; i < 6; i++) {
      const y = 0.11 + i * 0.088
      for (const tilt of [-0.42, 0.42]) {
        const ring = k.tor(0.052, 0.018, wrapMat, [0, y, 0], Math.PI * 2, [Math.PI / 2 + tilt, 0, 0], 20)
        ring.scale.z = 0.76
        hiltGroup.add(ring)
      }
    }
    const pommel = k.cyl(0.056, 0.052, 0.065, gold, [0, 0.64, 0], 20)
    pommel.scale.z = 0.76
    hiltGroup.add(pommel)
    g.add(hiltGroup)

    const tip = k.group([-0.90, 0.34, -0.62], [0, 0, -0.94])
    tip.add(k.sph(0.052, gold, [0, 0, 0], [1, 1.35, 0.68]))
    g.add(tip)

    const clamp = k.group([0.14, 1.06, -0.65], [0, 0, -0.82])
    clamp.add(k.cyl(0.072, 0.072, 0.13, gold, [0, 0, 0], 20))
    g.add(clamp)

    addCrossStrap(k, g, strapMat, 1, 0.042)
    g.add(k.cyl(0.065, 0.065, 0.042, gold, [0.12, 1.13, bodyZ(0.12, 1.13, 1, 0.045)], 20, [Math.PI / 2, 0, 0]))

    rig.body.add(g)
  },

  /** 🎸 Violão — violão madeira nas costas com braço acima do ombro, boca preta, cordas e correia. */
  guitar: ({ k, rig, color }) => {
    const wood = k.std(color, { rough: 0.40 })
    const woodDark = k.std(shade(color, -0.13), { rough: 0.46 })
    const woodLight = k.std(shade(color, 0.12), { rough: 0.38 })
    const cream = k.std('#fef3c7', { rough: 0.45 })
    const black = k.std('#0f0d0c', { rough: 0.6 })
    const fretboard = k.std('#1c1917', { rough: 0.55 })
    const silver = k.metal('#e2e8f0', 0.25)
    const strapMat = k.std('#78350f', { rough: 0.66 })
    const gold = k.metal('#facc15', 0.25)

    const bodyShape = new THREE.Shape()
    bodyShape.moveTo(0, -0.56)
    bodyShape.bezierCurveTo(0.52, -0.56, 0.58, -0.20, 0.40, -0.02)
    bodyShape.bezierCurveTo(0.26, 0.09, 0.26, 0.18, 0.36, 0.29)
    bodyShape.bezierCurveTo(0.44, 0.42, 0.35, 0.58, 0, 0.58)
    bodyShape.bezierCurveTo(-0.35, 0.58, -0.44, 0.42, -0.36, 0.29)
    bodyShape.bezierCurveTo(-0.26, 0.18, -0.26, 0.09, -0.40, -0.02)
    bodyShape.bezierCurveTo(-0.58, -0.20, -0.52, -0.56, 0, -0.56)

    const tilt = k.group([-0.22, 0.88, -0.66], [0, 0, -0.82])
    const faceBack = k.group([0, 0, 0], [0, Math.PI, 0])

    faceBack.add(k.extrude(bodyShape, 0.22, woodDark, [0, 0, -0.01], 0.03))
    faceBack.add(k.extrude(bodyShape, 0.04, wood, [0, 0, 0.105], 0.012, undefined, [0.97, 0.97, 1]))

    faceBack.add(k.cyl(0.16, 0.16, 0.032, black, [0, 0.16, 0.128], 28, [Math.PI / 2, 0, 0]))
    faceBack.add(k.tor(0.178, 0.02, cream, [0, 0.16, 0.138], Math.PI * 2))
    faceBack.add(k.box(0.36, 0.095, 0.04, woodDark, [0, -0.22, 0.135], 0.012))
    faceBack.add(k.box(0.26, 0.026, 0.048, cream, [0, -0.21, 0.142], 0.006))

    faceBack.add(k.box(0.165, 1.18, 0.068, woodLight, [0, 1.09, 0.06], 0.02))
    faceBack.add(k.box(0.14, 1.22, 0.03, fretboard, [0, 1.01, 0.108], 0.005))
    for (let i = 0; i < 7; i++) {
      faceBack.add(k.box(0.135, 0.02, 0.018, silver, [0, 0.52 + i * 0.165, 0.12], 0.004))
    }
    faceBack.add(k.box(0.145, 0.028, 0.034, cream, [0, 1.62, 0.114], 0.006))
    faceBack.add(k.box(0.25, 0.34, 0.06, woodDark, [0, 1.81, 0.065], 0.04))
    for (let i = 0; i < 3; i++) {
      const py = 1.71 + i * 0.092
      for (const sx of [-1, 1] as const) {
        faceBack.add(k.cyl(0.018, 0.018, 0.095, silver, [sx * 0.145, py, 0.065], 12, [0, 0, Math.PI / 2]))
        faceBack.add(k.sph(0.032, silver, [sx * 0.195, py, 0.065], [0.7, 1.15, 0.9]))
      }
    }

    for (let i = 0; i < 4; i++) {
      const cx = -0.045 + i * 0.03
      faceBack.add(k.cyl(0.01, 0.01, 1.83, silver, [cx, 0.71, 0.138], 8))
    }

    tilt.add(faceBack)

    const g = k.group()
    g.add(tilt)
    addCrossStrap(k, g, strapMat, 1, 0.052)
    g.add(k.box(0.13, 0.085, 0.048, gold, [0.12, 1.13, bodyZ(0.12, 1.13, 1, 0.048)], 0.016, [0, -0.1, -0.64]))

    rig.body.add(g)
  },

  /** 🦹 Capa de Herói — plano segmentado dupla face ondulando ao vento com fecho dourado. */
  cape: ({ k, rig, color }) => {
    const capeMat = k.std(color, { rough: 0.62, side: THREE.DoubleSide })
    const collarMat = k.std(shade(color, -0.1), { rough: 0.58 })
    const gold = k.metal('#facc15', 0.22)
    const gem = k.glow('#fef08a', 0.9)

    const g = k.group()

    for (const sx of [-1, 1] as const) {
      const cz = bodyZ(sx * 0.36, 1.38, 1, 0.032)
      g.add(k.cyl(0.078, 0.078, 0.038, gold, [sx * 0.36, 1.38, cz], 22, [Math.PI / 2, 0, 0]))
      g.add(k.sph(0.042, gem, [sx * 0.36, 1.38, cz + 0.018], [1, 1, 0.55]))
    }
    g.add(
      k.tube(
        [
          [-0.36, 1.38, bodyZ(-0.36, 1.38, 1, 0.038)],
          [-0.18, 1.31, bodyZ(-0.18, 1.31, 1, 0.04)],
          [0, 1.28, bodyZ(0, 1.28, 1, 0.042)],
          [0.18, 1.31, bodyZ(0.18, 1.31, 1, 0.04)],
          [0.36, 1.38, bodyZ(0.36, 1.38, 1, 0.038)],
        ],
        0.024,
        gold,
        28
      )
    )

    // Gola/manto passando POR FORA dos ombros da roupa até o alto das costas sem penetrar o torso
    g.add(
      k.tube(
        [
          [-0.36, 1.39, bodyZ(-0.36, 1.39, 1, 0.024)],
          [-0.41, 1.46, bodyZ(-0.41, 1.46, 1, 0.035)],
          [-0.42, 1.47, bodyZ(-0.42, 1.47, -1, 0.035)],
          [0, 1.46, bodyZ(0, 1.46, -1, 0.035)],
          [0.42, 1.47, bodyZ(0.42, 1.47, -1, 0.035)],
          [0.41, 1.46, bodyZ(0.41, 1.46, 1, 0.035)],
          [0.36, 1.39, bodyZ(0.36, 1.39, 1, 0.024)],
        ],
        0.046,
        collarMat,
        40
      )
    )

    const segW = 18
    const segH = 22
    const geo = new THREE.PlaneGeometry(1, 1, segW, segH)
    k.disposables.push(geo)
    const mesh = new THREE.Mesh(geo, capeMat)
    mesh.castShadow = true
    mesh.receiveShadow = true
    g.add(mesh)

    const pos = geo.attributes.position as THREE.BufferAttribute
    const yTop = 1.45
    const yBot = 0.24

    const updateCape = (t: number) => {
      for (let iy = 0; iy <= segH; iy++) {
        const v = iy / segH
        const pin = Math.pow(v, 1.12)
        const halfW = 0.48 + 0.50 * Math.pow(v, 0.62)
        for (let ix = 0; ix <= segW; ix++) {
          const u = (ix / segW) * 2 - 1
          const idx = iy * (segW + 1) + ix
          const xSway = Math.sin(t * 2.6 - v * 2.8) * 0.045 * pin
          const x = u * halfW * (1 + 0.04 * Math.sin(t * 2.3 - v * 2.5) * pin) + xSway

          const sideWrap = 0.26 * Math.pow(Math.abs(u), 1.8) * (1 - 0.35 * v)
          const zBase = -0.52 - 0.38 * v + sideWrap
          const wave =
            (Math.sin(v * 5.0 - t * 3.8 + u * 1.3) * 0.09 + Math.sin(v * 8.5 - t * 5.4 - u * 2.1) * 0.028) * pin
          const pleats = Math.cos(u * Math.PI * 3.0) * 0.03 * pin
          const z = zBase + wave + pleats

          const yLift = (Math.sin(t * 3.8 - v * 2.2) * 0.025 + 0.02) * pin
          const y = yTop - v * (yTop - yBot) + yLift

          pos.setXYZ(idx, x, y, z)
        }
      }
      pos.needsUpdate = true
      geo.computeVertexNormals()
    }

    updateCape(0)
    k.onFrame(t => updateCape(t))

    rig.body.add(g)
  },

  /** 🦇 Asas de Dragão — membrana colorida com dedos ossudos, garra no topo e bater lento. */
  wings_bat: ({ k, rig, color }) => {
    const membrane = k.std(color, { rough: 0.42 })
    const bone = k.std(shade(color, -0.26), { rough: 0.5 })
    const claw = k.std('#fef3c7', { rough: 0.26 })

    const root = k.group()
    root.add(k.sph(0.12, bone, [0, 1.24, -0.52], [1.2, 1.5, 0.7]))

    const wings: Array<{ grp: THREE.Group; sx: 1 | -1 }> = []
    for (const sx of [-1, 1] as const) {
      const wg = k.group([sx * 0.24, 1.24, -0.50])
      wg.add(makeBatMembrane(k, sx, membrane))

      wg.add(
        k.tube(
          [
            [0, 0.02, 0],
            [sx * 0.38, 0.44, 0],
            [sx * 0.88, 0.88, 0],
          ],
          0.044,
          bone,
          20
        )
      )
      const tips: Array<[number, number, number]> = [
        [1.22, 1.00, 1.56],
        [1.18, 0.60, 1.46],
        [1.00, 0.28, 1.10],
        [0.72, 0.16, 0.60],
      ]
      const endY = [1.08, 0.34, -0.18, -0.46]
      tips.forEach(([mx, my, ex], i) => {
        wg.add(
          k.tube(
            [
              [sx * 0.88, 0.88, 0],
              [sx * mx, my, 0],
              [sx * ex, endY[i], 0],
            ],
            0.032 - i * 0.002,
            bone,
            18
          )
        )
      })

      wg.add(k.cone(0.05, 0.20, claw, [sx * 0.90, 1.00, 0.03], 16, [0.24, 0, sx * -0.28]))
      wg.add(k.sph(0.054, bone, [sx * 0.88, 0.88, 0]))

      root.add(wg)
      wings.push({ grp: wg, sx })
    }

    k.onFrame(t => {
      const flap = Math.sin(t * 2.1)
      for (const { grp, sx } of wings) {
        grp.rotation.y = sx * (0.28 + flap * 0.22)
        grp.rotation.z = -sx * flap * 0.05
      }
    })

    rig.body.add(root)
  },

  /** 🪽 Asas de Anjo — penas em leque (elipsoides alongados) com brilho dourado sutil. */
  wings_angel: ({ k, rig, color }) => {
    const featherMain = k.std(color, { rough: 0.42, emissive: '#fef3c7', emissiveIntensity: 0.12 })
    const featherSoft = k.std(mix(color, '#fef3c7', 0.22), { rough: 0.36, emissive: '#fde68a', emissiveIntensity: 0.24 })
    const gold = k.metal('#facc15', 0.22)

    const root = k.group()
    // Pequena estrela/insígnia dourada discreta entre as asas
    root.add(k.extrude(k.starShape(0.11, 0.05, 4), 0.04, gold, [0, 1.24, -0.53], 0.01))

    const wings: Array<{ grp: THREE.Group; sx: 1 | -1 }> = []
    for (const sx of [-1, 1] as const) {
      const wg = k.group([sx * 0.18, 1.24, -0.51])

      // Fileira externa de penas longas em leque
      const primaryCount = 8
      for (let i = 0; i < primaryCount; i++) {
        const u = i / (primaryCount - 1)
        const ang = 0.48 - u * 1.66
        const len = 0.70 - u * 0.28
        const ax = sx * (0.36 + (1 - u) * 0.54)
        const ay = 0.34 - u * 0.62
        wg.add(k.sph(1, featherMain, [ax, ay, -0.015 * (i % 2)], [len, 0.122, 0.05], [0, 0, sx * ang], 22))
      }

      // Fileira interna de penas penugentas com brilho dourado sutil (sem hastes sobrando)
      const covertCount = 6
      for (let i = 0; i < covertCount; i++) {
        const u = i / (covertCount - 1)
        const ang = 0.42 - u * 1.38
        const len = 0.40 - u * 0.11
        const ax = sx * (0.22 + (1 - u) * 0.36)
        const ay = 0.22 - u * 0.40
        wg.add(k.sph(1, featherSoft, [ax, ay, -0.032 - u * 0.004], [len, 0.112, 0.048], [0, 0, sx * ang], 20))
      }

      root.add(wg)
      wings.push({ grp: wg, sx })
    }

    k.onFrame(t => {
      const flap = Math.sin(t * 2.4)
      for (const { grp, sx } of wings) {
        grp.rotation.y = sx * (0.26 + flap * 0.16)
        grp.rotation.z = -sx * flap * 0.04
      }
    })

    rig.body.add(root)
  },

  /** 🚀 Jetpack Turbo — 2 tanques metálicos, faixas, bicos, chamas animadas e luz piscando. */
  jetpack: ({ k, rig, color }) => {
    const tankMat = k.metal(color, 0.28)
    const bodyDark = k.std('#1e293b', { rough: 0.45, metal: 0.35 })
    const stripeMat = k.std('#f59e0b', { rough: 0.36 })
    const nozzleMat = k.metal('#334155', 0.32)
    // Chama externa laranja-fogo aditiva + núcleo azul-ciano brilhante (sem sombreamento sólido)
    const flameOuterMat = new THREE.MeshBasicMaterial({
      color: '#ff5500',
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const flameInnerMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
    k.disposables.push(flameOuterMat, flameInnerMat)
    const coreGlow = k.glow('#0ea5e9', 1.15)
    const beaconLMat = k.glow('#ef4444', 1.9)
    const beaconRMat = k.glow('#22d3ee', 1.9)

    const g = k.group()

    g.add(k.box(0.88, 0.42, 0.22, bodyDark, [0, 1.06, -0.72], 0.05))
    g.add(k.cyl(0.115, 0.115, 0.06, coreGlow, [0, 1.08, -0.84], 20, [Math.PI / 2, 0, 0]))
    g.add(k.tor(0.125, 0.02, nozzleMat, [0, 1.08, -0.85]))

    const flames: Array<{ grp: THREE.Group; sx: 1 | -1 }> = []
    for (const sx of [-1, 1] as const) {
      const tx = sx * 0.64
      const tz = -0.72

      g.add(k.cyl(0.20, 0.20, 0.66, tankMat, [tx, 1.06, tz], 26))
      g.add(k.dome(0.20, tankMat, [tx, 1.39, tz], [1, 0.72, 1]))
      g.add(k.sph(0.20, bodyDark, [tx, 0.73, tz], [1, 0.38, 1]))

      g.add(k.cyl(0.206, 0.206, 0.09, stripeMat, [tx, 1.24, tz], 26))
      g.add(k.cyl(0.205, 0.205, 0.06, bodyDark, [tx, 0.88, tz], 26))

      g.add(k.box(0.24, 0.32, 0.06, stripeMat, [sx * 0.88, 1.02, tz], 0.02, [0, 0, sx * -0.22]))
      const bMat = sx < 0 ? beaconLMat : beaconRMat
      g.add(k.cyl(0.05, 0.06, 0.05, nozzleMat, [sx * 0.82, 1.46, tz], 16))
      g.add(k.sph(0.056, bMat, [sx * 0.82, 1.50, tz]))

      // Bico inclinado levemente para fora para destacar as chamas dos dois lados das pernas
      const nozzle = k.group([tx, 0.62, tz], [0, 0, sx * 0.14])
      nozzle.add(k.cyl(0.105, 0.165, 0.16, nozzleMat, [0, 0, 0], 24))
      nozzle.add(k.tor(0.162, 0.022, bodyDark, [0, -0.08, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))

      // Núcleo azul primeiro, aura laranja depois (fogo não projeta sombra sólida)
      const fGrp = k.group([0, -0.08, 0])
      const fIn = k.cone(0.088, 0.34, flameInnerMat, [0, -0.17, 0], 18, [Math.PI, 0, 0])
      const fOut = k.cone(0.155, 0.56, flameOuterMat, [0, -0.28, 0], 20, [Math.PI, 0, 0])
      fIn.castShadow = false
      fIn.receiveShadow = false
      fOut.castShadow = false
      fOut.receiveShadow = false
      fGrp.add(fIn, fOut)
      nozzle.add(fGrp)
      g.add(nozzle)
      flames.push({ grp: fGrp, sx })

      g.add(
        k.tube(
          [
            [sx * 0.44, 1.32, -0.58],
            [sx * 0.40, 1.44, -0.14],
            [sx * 0.36, 1.36, bodyZ(sx * 0.36, 1.36, 1, 0.028)],
            [sx * 0.14, 1.18, bodyZ(sx * 0.14, 1.18, 1, 0.028)],
          ],
          0.038,
          bodyDark,
          24
        )
      )
    }

    const cz = bodyZ(0, 1.16, 1, 0.04)
    g.add(k.box(0.24, 0.18, 0.055, bodyDark, [0, 1.16, cz], 0.03))
    g.add(k.cyl(0.052, 0.052, 0.04, coreGlow, [0, 1.16, cz + 0.02], 20, [Math.PI / 2, 0, 0]))

    k.onFrame(t => {
      const s = Math.sin(t * 7.5)
      beaconLMat.emissiveIntensity = s > 0 ? 2.4 : 0.25
      beaconRMat.emissiveIntensity = s <= 0 ? 2.4 : 0.25
      for (const { grp, sx } of flames) {
        const stretch = 1 + Math.sin(t * 28 + sx * 1.3) * 0.22 + Math.cos(t * 45) * 0.09
        const wide = 1 + Math.cos(t * 32 + sx) * 0.11
        grp.scale.set(wide, stretch, wide)
      }
    })

    rig.body.add(g)
  },

  /** 🧚 Asas de Fada — 4 asas translúcidas iridescentes com veios em canvas e poeira mágica. */
  wings_fairy: ({ k, rig, color }) => {
    const tex = makeFairyWingTex(k)
    const wingTint = mix('#ffffff', color, 0.32)
    const wingMat = k.std(wingTint, {
      map: tex,
      rough: 0.16,
      metal: 0.06,
      opacity: 0.94,
      side: THREE.DoubleSide,
      emissive: mix('#ffffff', color, 0.22),
      emissiveIntensity: 0.42,
    })
    wingMat.emissiveMap = tex
    wingMat.alphaTest = 0.03

    const gold = k.metal('#fde047', 0.2)
    const gem = k.glow(mix(color, '#f472b6', 0.45), 1.8)

    const root = k.group()
    // Broche ornamental dourado com gema brilhante no centro das costas
    root.add(k.tor(0.088, 0.02, gold, [0, 1.24, -0.54]))
    root.add(k.sph(0.072, gem, [0, 1.24, -0.55], [0.9, 1.25, 0.55]))

    const pairs: Array<{ upper: THREE.Group; lower: THREE.Group; sx: 1 | -1 }> = []
    for (const sx of [-1, 1] as const) {
      const upper = k.group([sx * 0.14, 1.30, -0.52])
      const uMesh = makeFairyWingMesh(k, 1.62, 0.94, wingMat)
      if (sx < 0) uMesh.rotation.y = Math.PI
      uMesh.rotation.z = sx * 0.42
      upper.add(uMesh)

      const lower = k.group([sx * 0.14, 1.16, -0.53])
      const lMesh = makeFairyWingMesh(k, 1.24, 0.74, wingMat)
      if (sx < 0) lMesh.rotation.y = Math.PI
      lMesh.rotation.z = sx * -0.34
      lower.add(lMesh)

      root.add(upper, lower)
      pairs.push({ upper, lower, sx })
    }

    k.onFrame(t => {
      const f1 = Math.sin(t * 16.5)
      const f2 = Math.sin(t * 16.5 - 0.5)
      for (const { upper, lower, sx } of pairs) {
        upper.rotation.y = sx * (0.24 + f1 * 0.22)
        upper.rotation.z = -sx * f1 * 0.05
        lower.rotation.y = sx * (0.30 + f2 * 0.18)
        lower.rotation.z = sx * f2 * 0.04
      }
    })

    const dustColor = mix(color, '#fef08a', 0.45)
    const dust = particleField(
      k,
      36,
      glowSprite('#ffffff'),
      0.14,
      (i, t, out) => {
        const seed = hash01(i * 5 + 1)
        const side = i % 2 === 0 ? 1 : -1
        const a = seed * Math.PI * 2 + t * (0.6 + hash01(i * 5 + 2) * 0.5)
        const rad = 0.85 + hash01(i * 5 + 3) * 0.75
        out[0] = side * (0.55 + Math.abs(Math.cos(a)) * rad * 0.75)
        out[1] = 0.85 + hash01(i * 5 + 4) * 1.65 + Math.sin(t * 2.2 + i) * 0.14
        out[2] = -0.56 + Math.sin(a) * 0.42
      },
      { color: dustColor, additive: true, opacity: 0.92 }
    )
    const stars = particleField(
      k,
      18,
      glyphSprite('✦', 64, '#fef9c3'),
      0.13,
      (i, t, out) => {
        const a = hash01(i * 7 + 2) * Math.PI * 2 + t * 0.45
        const sx = i % 2 === 0 ? 1 : -1
        out[0] = sx * (0.85 + hash01(i * 7 + 3) * 0.78)
        out[1] = 1.0 + ((hash01(i * 7 + 4) + t * 0.14) % 1) * 1.6
        out[2] = -0.42 + Math.sin(a) * 0.45
      },
      { additive: true, opacity: 0.95 }
    )
    root.add(dust, stars)

    rig.body.add(root)
  },
}

import * as THREE from 'three'
import { HEAD, headSurfaceZ, muzzleZ } from '../anatomy'
import { col, mix, shade, type Kit, type V3 } from '../kit'
import type { PartBuilders } from '../types'

/**
 * Acessórios de rosto (`rig.head`).
 * Centro da cabeça em (0, 0, 0); frente = +Z; +X = direita da tela.
 * Olhos em (±0.43, 0.14, z ≈ 0.76); nariz em (0, -0.05, 0.93).
 */

const CORE_MIN: V3 = [
  -(HEAD.half[0] - HEAD.rad),
  -(HEAD.half[1] - HEAD.rad),
  -(HEAD.half[2] - HEAD.rad),
]
const CORE_MAX: V3 = [
  HEAD.half[0] - HEAD.rad,
  HEAD.half[1] - HEAD.rad,
  HEAD.half[2] - HEAD.rad,
]

/** Projeta um ponto na superfície exata da caixa arredondada do crânio + `pad`. */
function skullSurf(x: number, y: number, z: number, pad = 0.02): V3 {
  const cx = Math.min(CORE_MAX[0], Math.max(CORE_MIN[0], x))
  const cy = Math.min(CORE_MAX[1], Math.max(CORE_MIN[1], y))
  const cz = Math.min(CORE_MAX[2], Math.max(CORE_MIN[2], z))
  let dx = x - cx
  let dy = y - cy
  let dz = z - cz
  const len = Math.hypot(dx, dy, dz) || 1
  const r = HEAD.rad + pad
  dx = (dx / len) * r
  dy = (dy / len) * r
  dz = (dz / len) * r
  return [cx + dx, cy + dy, cz + dz]
}

/** Hastes padrão de óculos indo das dobradiças até atrás das laterais da cabeça. */
function addTemples(
  k: Kit,
  parent: THREE.Object3D,
  mat: THREE.Material,
  hingeX: number,
  hingeY: number,
  hingeZ: number,
  radius = 0.022,
  accentMat?: THREE.Material
): void {
  for (const sx of [-1, 1]) {
    const pts: V3[] = [
      [sx * hingeX, hingeY, hingeZ],
      [sx * (hingeX + 0.14), hingeY, hingeZ - 0.12],
      [sx * 0.875, hingeY + 0.01, 0.42],
      [sx * 0.875, hingeY + 0.01, 0.04],
      [sx * 0.865, hingeY - 0.05, -0.14],
    ]
    parent.add(k.tube(pts, radius, mat, 24))
    if (accentMat) {
      parent.add(k.box(0.05, 0.045, 0.045, accentMat, [sx * hingeX, hingeY, hingeZ + 0.005], 0.012))
    }
  }
}

/** Forma retangular arredondada para lentes/armações de óculos. */
function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w / 2
  const hh = h / 2
  const rad = Math.min(r, hw, hh)
  const sh = new THREE.Shape()
  sh.moveTo(-hw + rad, -hh)
  sh.lineTo(hw - rad, -hh)
  sh.quadraticCurveTo(hw, -hh, hw, -hh + rad)
  sh.lineTo(hw, hh - rad)
  sh.quadraticCurveTo(hw, hh, hw - rad, hh)
  sh.lineTo(-hw + rad, hh)
  sh.quadraticCurveTo(-hw, hh, -hw, hh - rad)
  sh.lineTo(-hw, -hh + rad)
  sh.quadraticCurveTo(-hw, -hh, -hw + rad, -hh)
  return sh
}

/** Forma estilo wayfarer/estilosa (topo largo, base suavemente afunilada). */
function wayfarerShape(w: number, h: number): THREE.Shape {
  const hw = w / 2
  const hh = h / 2
  const sh = new THREE.Shape()
  sh.moveTo(-hw * 0.72, -hh)
  sh.quadraticCurveTo(0, -hh * 1.06, hw * 0.72, -hh)
  sh.quadraticCurveTo(hw * 1.02, -hh * 0.9, hw * 1.04, hh * 0.45)
  sh.quadraticCurveTo(hw * 1.04, hh, hw * 0.75, hh)
  sh.quadraticCurveTo(0, hh * 1.04, -hw * 0.75, hh)
  sh.quadraticCurveTo(-hw * 1.04, hh, -hw * 1.04, hh * 0.45)
  sh.quadraticCurveTo(-hw * 1.02, -hh * 0.9, -hw * 0.72, -hh)
  return sh
}

/** Cria um `THREE.Path` de furo com orientação inversa para `Shape.holes`. */
function toHole(shape: THREE.Shape, divisions = 24): THREE.Path {
  const pts = shape.getPoints(divisions).reverse()
  const path = new THREE.Path()
  path.moveTo(pts[0].x, pts[0].y)
  for (let i = 1; i < pts.length; i++) path.lineTo(pts[i].x, pts[i].y)
  path.closePath()
  return path
}

/** Deforma uma malha extrudada no espaço XY da cabeça para acompanhar `headSurfaceZ`. */
function curveMeshToHead(mesh: THREE.Mesh, zOffset: number, yOrigin = 0): void {
  const pos = mesh.geometry.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i) + yOrigin
    const z = pos.getZ(i)
    const cx = Math.min(0.82, Math.max(-0.82, x))
    const cy = Math.min(0.6, Math.max(-0.6, y))
    pos.setY(i, y)
    pos.setZ(i, z + headSurfaceZ(cx, cy) + zOffset)
  }
  pos.needsUpdate = true
  mesh.geometry.computeVertexNormals()
}

export const FACE: PartBuilders = {
  /** 🤓 Óculos Redondos — aros grossos + ponte + lentes de vidro + hastes. */
  nerd: ({ k, rig, color }) => {
    const frameMat = k.std(color, { rough: 0.3, metal: 0.15 })
    const accentMat = k.metal('#cbd5e1', 0.22)
    const lensMat = k.glass('#e0f2fe', 0.24)
    const ex = HEAD.eyeX
    const ey = HEAD.eyeY + 0.005
    const ez = headSurfaceZ(ex, ey) + 0.125

    for (const sx of [-1, 1]) {
      const g = k.group([sx * ex, ey, ez], [0, sx * 0.1, 0])
      g.add(k.tor(0.215, 0.032, frameMat, [0, 0, 0], Math.PI * 2, undefined, 40))
      g.add(k.cyl(0.2, 0.2, 0.014, lensMat, [0, 0, 0], 32, [Math.PI / 2, 0, 0]))
      // pequeno reflexo sutil na lente
      g.add(k.box(0.03, 0.12, 0.008, k.basic('#ffffff', 0.22), [-0.07, 0.05, 0.012], 0.004, [0, 0, -0.45]))
      rig.head.add(g)
    }

    // ponte arqueada acima do nariz
    const bridge = k.tube(
      [
        [-0.22, ey + 0.02, ez + 0.012],
        [-0.1, ey + 0.06, ez + 0.025],
        [0, ey + 0.07, ez + 0.028],
        [0.1, ey + 0.06, ez + 0.025],
        [0.22, ey + 0.02, ez + 0.012],
      ],
      0.024,
      frameMat,
      18
    )
    rig.head.add(bridge)
    addTemples(k, rig.head, frameMat, 0.65, ey + 0.02, ez - 0.02, 0.022, accentMat)
  },

  /** 😎 Óculos Escuros — lentes escuras arredondadas com brilho e armação grossa. */
  shades: ({ k, rig, color }) => {
    const c = col(color)
    const lum = c.r * 0.299 + c.g * 0.587 + c.b * 0.114
    const frameMat = k.std(lum < 0.12 ? mix(c, '#334155', 0.22) : c, { rough: 0.28, metal: 0.2 })
    const lensMat = k.std('#050811', { rough: 0.04, metal: 0.35 })
    const shineMat = k.basic('#ffffff', 0.34)
    const studMat = k.metal('#e2e8f0', 0.18)

    const ex = HEAD.eyeX
    const ey = HEAD.eyeY + 0.005
    const ez = headSurfaceZ(ex, ey) + 0.13

    const outer = wayfarerShape(0.45, 0.31)
    const inner = wayfarerShape(0.36, 0.225)
    const frameShape = wayfarerShape(0.45, 0.31)
    frameShape.holes.push(toHole(inner, 20))
    void outer

    for (const sx of [-1, 1]) {
      const g = k.group([sx * ex, ey, ez], [0, sx * 0.12, 0])
      g.add(k.extrude(frameShape, 0.036, frameMat, [0, 0, 0], 0.015))
      g.add(k.extrude(inner, 0.022, lensMat, [0, 0, -0.002], 0.008))
      // faixas diagonais de reflexo estiloso
      g.add(k.box(0.042, 0.16, 0.008, shineMat, [-0.06, 0.01, 0.018], 0.004, [0, 0, -0.5]))
      g.add(k.box(0.022, 0.12, 0.008, k.basic('#ffffff', 0.22), [-0.01, -0.01, 0.018], 0.004, [0, 0, -0.5]))
      // detalhe metálico no cantinho superior externo
      g.add(k.box(0.042, 0.022, 0.014, studMat, [sx * 0.195, 0.115, 0.026], 0.005))
      rig.head.add(g)
    }

    // ponte grossa no topo (estilo browline)
    const bridge = k.tube(
      [
        [-0.23, ey + 0.09, ez + 0.015],
        [0, ey + 0.11, ez + 0.032],
        [0.23, ey + 0.09, ez + 0.015],
      ],
      0.032,
      frameMat,
      16
    )
    rig.head.add(bridge)
    addTemples(k, rig.head, frameMat, 0.67, ey + 0.075, ez - 0.028, 0.028)
  },

  /** 🎬 Óculos 3D — armação preta, lente esquerda (-X) vermelha e direita (+X) ciano; cores fixas. */
  glasses3d: ({ k, rig }) => {
    const frameMat = k.std('#18181b', { rough: 0.78 })
    const rimHighlight = k.std('#e2e8f0', { rough: 0.65 })
    const redLens = k.std('#ff1736', { rough: 0.08, opacity: 0.78, emissive: '#ef4444', emissiveIntensity: 0.36 })
    const cyanLens = k.std('#00e5ff', { rough: 0.08, opacity: 0.78, emissive: '#06b6d4', emissiveIntensity: 0.36 })

    const ex = HEAD.eyeX
    const ey = HEAD.eyeY + 0.01
    const ez = headSurfaceZ(ex, ey) + 0.13

    const frameOuter = roundedRectShape(0.45, 0.3, 0.045)
    const lensShape = roundedRectShape(0.36, 0.21, 0.028)
    frameOuter.holes.push(toHole(lensShape, 16))

    for (const sx of [-1, 1]) {
      const g = k.group([sx * ex, ey, ez], [0, sx * 0.11, 0])
      g.add(k.extrude(frameOuter, 0.028, frameMat, [0, 0, 0], 0.008))
      // borda fininha de papelão claro atrás para dar destaque sobre pelo escuro
      g.add(k.extrude(frameOuter, 0.01, rimHighlight, [0, 0, -0.016], 0.003))
      g.add(k.extrude(lensShape, 0.014, sx < 0 ? redLens : cyanLens, [0, 0, 0.002], 0.004))
      g.add(k.box(0.03, 0.14, 0.006, k.basic('#ffffff', 0.28), [-0.08, 0.01, 0.015], 0.003, [0, 0, -0.42]))
      rig.head.add(g)
    }

    // ponte reta estilo óculos de papelão
    rig.head.add(k.box(0.46, 0.07, 0.032, frameMat, [0, ey + 0.105, ez + 0.02], 0.01))
    // hastes retas de papelão dobráveis
    for (const sx of [-1, 1]) {
      const armPts: V3[] = [
        [sx * 0.66, ey + 0.05, ez - 0.03],
        [sx * 0.875, ey + 0.04, 0.38],
        [sx * 0.875, ey + 0.03, -0.08],
      ]
      rig.head.add(k.tube(armPts, 0.026, frameMat, 16))
    }
  },

  /** 🥸 Bigodão — bigode farto enrolado nas pontas sobre o focinho, abaixo do nariz; usa `color`. */
  mustache: ({ k, rig, color }) => {
    const mainMat = k.std(color, { rough: 0.48 })
    const knotMat = k.std(shade(color, -0.07), { rough: 0.52 })

    // centro logo abaixo da base do nariz (-0.05 - 0.14 = -0.19) e acima da boca
    const cy = -0.175
    const cz = muzzleZ(0, cy) + 0.045

    // pequena divisão central fofa
    rig.head.add(k.sph(0.07, knotMat, [0, cy + 0.01, cz], [1.05, 0.78, 0.68]))

    for (const sx of [-1, 1]) {
      // corpo principal gordinho do bigode
      rig.head.add(k.sph(0.115, mainMat, [sx * 0.12, cy - 0.008, cz - 0.025], [1.35, 0.82, 0.68], [0, sx * 0.18, -sx * 0.12]))
      rig.head.add(k.sph(0.092, mainMat, [sx * 0.26, cy - 0.025, cz - 0.075], [1.25, 0.76, 0.65], [0, sx * 0.38, -sx * 0.08]))

      // ponta enrolada em espiral para cima
      const curlPts: V3[] = [
        [sx * 0.24, cy - 0.028, cz - 0.07],
        [sx * 0.37, cy - 0.022, cz - 0.115],
        [sx * 0.47, cy + 0.035, cz - 0.135],
        [sx * 0.49, cy + 0.11, cz - 0.135],
        [sx * 0.44, cy + 0.145, cz - 0.13],
        [sx * 0.405, cy + 0.105, cz - 0.125],
      ]
      rig.head.add(k.tube(curlPts, 0.042, mainMat, 28))
      rig.head.add(k.sph(0.04, mainMat, [sx * 0.405, cy + 0.102, cz - 0.125]))
    }
  },

  /** 🏴‍☠️ Tapa-olho Pirata — cobre o olho do lado -X da tela + tira diagonal em volta da cabeça. */
  eyepatch: ({ k, rig, color }) => {
    const c = col(color)
    const lum = c.r * 0.299 + c.g * 0.587 + c.b * 0.114
    const patchMat = k.std(lum < 0.12 ? mix(c, '#334155', 0.18) : c, { rough: 0.45 })
    const rimMat = k.std(shade(c, lum < 0.15 ? 0.15 : -0.14), { rough: 0.5 })
    const strapMat = k.std(shade(c, -0.05), { rough: 0.6 })
    const rivetMat = k.metal('#fbbf24', 0.25)

    const ex = -HEAD.eyeX
    const ey = HEAD.eyeY
    const ez = headSurfaceZ(HEAD.eyeX, ey) + 0.115

    // escudo arredondado do tapa-olho
    const sh = new THREE.Shape()
    sh.moveTo(0, -0.15)
    sh.bezierCurveTo(-0.19, -0.14, -0.2, 0.07, -0.15, 0.13)
    sh.bezierCurveTo(-0.07, 0.17, 0.07, 0.17, 0.15, 0.13)
    sh.bezierCurveTo(0.2, 0.07, 0.19, -0.14, 0, -0.15)

    const patchGroup = k.group([ex, ey, ez], [0, -0.13, 0.05])
    patchGroup.add(k.extrude(sh, 0.036, patchMat, [0, 0, 0], 0.018))
    patchGroup.add(k.extrude(sh, 0.018, rimMat, [0, 0, -0.012], 0.022, undefined, 1.07))
    // rebites dourados nas pontas da tira
    patchGroup.add(k.sph(0.024, rivetMat, [-0.14, 0.08, 0.022]))
    patchGroup.add(k.sph(0.024, rivetMat, [0.14, 0.08, 0.022]))
    rig.head.add(patchGroup)

    // tira diagonal fechada abraçando a cabeça inteira sem cortar o crânio
    const strapPts: V3[] = [
      [ex, ey + 0.02, ez],
      skullSurf(-0.22, 0.24, 0.78, 0.026),
      skullSurf(0.08, 0.33, 0.75, 0.026),
      skullSurf(0.45, 0.38, 0.6, 0.026),
      skullSurf(0.82, 0.33, 0.22, 0.026),
      skullSurf(0.85, 0.22, -0.32, 0.026),
      skullSurf(0.45, 0.12, -0.75, 0.026),
      skullSurf(0.0, 0.04, -0.82, 0.026),
      skullSurf(-0.5, 0.0, -0.72, 0.026),
      skullSurf(-0.85, 0.04, -0.25, 0.026),
      skullSurf(-0.85, 0.1, 0.25, 0.026),
      skullSurf(-0.68, 0.14, 0.6, 0.026),
      [ex - 0.1, ey + 0.03, ez - 0.02],
    ]
    rig.head.add(k.tube(strapPts, 0.026, strapMat, 64))
  },

  /** 🧐 Monóculo Chique — aro dourado num olho + lente + correntinha pendurada. */
  monocle: ({ k, rig, color }) => {
    const goldMat = k.std(color, { rough: 0.22, metal: 0.85 })
    const beadMat = k.std(shade(color, 0.08), { rough: 0.2, metal: 0.9 })
    const lensMat = k.glass('#e0f2fe', 0.26)

    const ex = HEAD.eyeX
    const ey = HEAD.eyeY + 0.005
    const ez = headSurfaceZ(ex, ey) + 0.125

    const g = k.group([ex, ey, ez], [0, 0.12, 0])
    g.add(k.tor(0.21, 0.028, goldMat, [0, 0, 0], Math.PI * 2, undefined, 40))
    g.add(k.tor(0.182, 0.012, beadMat, [0, 0, 0.014], Math.PI * 2, undefined, 36))
    g.add(k.cyl(0.195, 0.195, 0.014, lensMat, [0, 0, 0], 32, [Math.PI / 2, 0, 0]))
    g.add(k.box(0.028, 0.12, 0.008, k.basic('#ffffff', 0.26), [-0.06, 0.05, 0.014], 0.004, [0, 0, -0.45]))
    // alça lateral onde prende a correntinha
    g.add(k.tor(0.038, 0.014, goldMat, [0.225, -0.05, 0], Math.PI * 2, [0, Math.PI / 2, 0], 20))
    rig.head.add(g)

    // correntinha elegante descendo pela bochecha direita até perto do maxilar
    const chainPts: V3[] = [
      [ex + 0.225, ey - 0.05, ez - 0.025],
      skullSurf(0.72, -0.04, 0.62, 0.038),
      skullSurf(0.78, -0.22, 0.48, 0.034),
      skullSurf(0.74, -0.42, 0.35, 0.03),
      skullSurf(0.6, -0.56, 0.24, 0.025),
    ]
    rig.head.add(k.tube(chainPts, 0.013, goldMat, 28))
    const curve = new THREE.CatmullRomCurve3(chainPts.map(p => new THREE.Vector3(...p)))
    for (let i = 1; i <= 7; i++) {
      const p = curve.getPoint(i / 8)
      rig.head.add(k.sph(0.021, beadMat, [p.x, p.y, p.z]))
    }
  },

  /** 😍 Óculos de Coração — lentes translúcidas brilhantes em `extrude(heartShape)` + armação. */
  hearts: ({ k, rig, color }) => {
    const frameMat = k.std(shade(color, -0.06), { rough: 0.24, metal: 0.18 })
    const bridgeMat = k.metal('#f8fafc', 0.2)
    const lensMat = k.std(shade(color, 0.08), {
      rough: 0.06,
      metal: 0.1,
      opacity: 0.68,
      emissive: color,
      emissiveIntensity: 0.38,
    })

    const outerHeart = k.heartShape(0.49)
    const innerHeart = k.heartShape(0.39)
    const frameHeart = k.heartShape(0.49)
    frameHeart.holes.push(toHole(innerHeart, 22))
    void outerHeart

    const ex = HEAD.eyeX
    const ey = HEAD.eyeY + 0.035
    const ez = headSurfaceZ(ex, HEAD.eyeY) + 0.13

    for (const sx of [-1, 1]) {
      const g = k.group([sx * ex, ey, ez], [0, sx * 0.12, -sx * 0.06])
      g.add(k.extrude(frameHeart, 0.03, frameMat, [0, 0, 0], 0.012))
      g.add(k.extrude(innerHeart, 0.018, lensMat, [0, 0, 0.002], 0.006))
      g.add(k.box(0.028, 0.11, 0.008, k.basic('#ffffff', 0.34), [-0.08, 0.01, 0.016], 0.004, [0, 0, -0.45]))
      rig.head.add(g)
    }

    // ponte metálica delicada + hastes
    rig.head.add(
      k.tube(
        [
          [-0.21, ey + 0.02, ez + 0.012],
          [0, ey + 0.05, ez + 0.025],
          [0.21, ey + 0.02, ez + 0.012],
        ],
        0.018,
        bridgeMat,
        14
      )
    )
    addTemples(k, rig.head, frameMat, 0.67, ey + 0.015, ez - 0.028, 0.02)
  },

  /** 🦸 Máscara de Herói — máscara domino curva com furos deixando os olhos visíveis e pontas laterais. */
  mask: ({ k, rig, color }) => {
    const c = col(color)
    const lum = c.r * 0.299 + c.g * 0.587 + c.b * 0.114
    const maskMat = k.std(lum < 0.12 ? mix(c, '#334155', 0.18) : c, { rough: 0.38, metal: 0.08 })
    const rimMat = k.std(shade(c, lum < 0.15 ? 0.16 : -0.15), { rough: 0.45 })
    const strapMat = k.std(shade(c, -0.08), { rough: 0.55 })

    // silhueta domino (centrada no eixo Y dos olhos = 0.14)
    const sh = new THREE.Shape()
    sh.moveTo(0, -0.015)
    sh.bezierCurveTo(0.14, -0.015, 0.22, -0.155, 0.43, -0.155)
    sh.bezierCurveTo(0.61, -0.155, 0.72, -0.08, 0.78, 0.06)
    sh.quadraticCurveTo(0.84, 0.17, 0.8, 0.24)
    sh.quadraticCurveTo(0.7, 0.16, 0.58, 0.18)
    sh.bezierCurveTo(0.45, 0.2, 0.28, 0.19, 0.12, 0.145)
    sh.quadraticCurveTo(0, 0.12, -0.12, 0.145)
    sh.bezierCurveTo(-0.28, 0.19, -0.45, 0.2, -0.58, 0.18)
    sh.quadraticCurveTo(-0.7, 0.16, -0.8, 0.24)
    sh.quadraticCurveTo(-0.84, 0.17, -0.78, 0.06)
    sh.bezierCurveTo(-0.72, -0.08, -0.61, -0.155, -0.43, -0.155)
    sh.bezierCurveTo(-0.22, -0.155, -0.14, -0.015, 0, -0.015)

    // furos ovais generosos centrados nos olhos (0.43, 0.145 -> y local = +0.005)
    for (const sx of [-1, 1]) {
      const eyeHole = new THREE.Path()
      const cx = sx * HEAD.eyeX
      const cy = 0.008
      const rx = 0.176
      const ry = 0.138
      const segs = 28
      for (let i = 0; i <= segs; i++) {
        // sentido anti-horário no Path para recortar o furo corretamente
        const a = (i / segs) * Math.PI * 2
        const px = cx + Math.cos(a) * rx
        const py = cy + Math.sin(a) * ry
        if (i === 0) eyeHole.moveTo(px, py)
        else eyeHole.lineTo(px, py)
      }
      sh.holes.push(eyeHole)
    }

    const maskMesh = k.extrude(sh, 0.026, maskMat, [0, 0, 0], 0.012)
    curveMeshToHead(maskMesh, 0.036, HEAD.eyeY)
    rig.head.add(maskMesh)

    // faixa fina atrás da cabeça ligando as pontas laterais
    void rimMat
    const bandPts: V3[] = [
      skullSurf(-0.77, 0.2, 0.34, 0.026),
      skullSurf(-0.85, 0.2, -0.1, 0.026),
      skullSurf(-0.62, 0.2, -0.62, 0.026),
      skullSurf(0, 0.2, -0.8, 0.026),
      skullSurf(0.62, 0.2, -0.62, 0.026),
      skullSurf(0.85, 0.2, -0.1, 0.026),
      skullSurf(0.77, 0.2, 0.34, 0.026),
    ]
    rig.head.add(k.tube(bandPts, 0.024, strapMat, 40))
  },

  /** 🥽 Óculos de Aviador — proteção grande redonda, lentes âmbar e tira elástica. */
  aviator: ({ k, rig, color }) => {
    const leatherMat = k.std(color, { rough: 0.52 })
    const brassMat = k.metal('#eab308', 0.24)
    const strapMat = k.std('#1f2937', { rough: 0.72 })
    const amberLens = k.std('#f59e0b', {
      rough: 0.06,
      metal: 0.1,
      opacity: 0.56,
      emissive: '#d97706',
      emissiveIntensity: 0.22,
    })

    const ex = HEAD.eyeX
    const ey = HEAD.eyeY + 0.01
    const ez = headSurfaceZ(ex, ey) + 0.11

    for (const sx of [-1, 1]) {
      const g = k.group([sx * ex, ey, ez], [0, sx * 0.13, 0])
      // copo acolchoado de couro
      g.add(k.cyl(0.24, 0.255, 0.095, leatherMat, [0, 0, -0.02], 32, [Math.PI / 2, 0, 0]))
      // aro metálico de latão na frente
      g.add(k.tor(0.235, 0.028, brassMat, [0, 0, 0.028], Math.PI * 2, undefined, 36))
      // lente âmbar levemente abaulada
      g.add(k.sph(0.225, amberLens, [0, 0, 0.02], [1, 1, 0.28]))
      // reflexo na lente
      g.add(k.box(0.035, 0.15, 0.01, k.basic('#fffbeb', 0.34), [-0.075, 0.03, 0.062], 0.004, [0, 0, -0.45]))
      // presilha lateral da tira
      g.add(k.box(0.06, 0.1, 0.055, brassMat, [sx * 0.245, 0, -0.02], 0.012))
      rig.head.add(g)
    }

    // ponte de couro + rebites
    rig.head.add(k.box(0.22, 0.08, 0.04, leatherMat, [0, ey + 0.02, ez + 0.022], 0.016))
    rig.head.add(k.sph(0.02, brassMat, [-0.07, ey + 0.02, ez + 0.042]))
    rig.head.add(k.sph(0.02, brassMat, [0.07, ey + 0.02, ez + 0.042]))

    // tira elástica grossa abraçando a cabeça (abaixo das orelhas)
    const strapPts: V3[] = [
      skullSurf(-0.67, ey, 0.6, 0.028),
      skullSurf(-0.86, ey + 0.02, 0.22, 0.03),
      skullSurf(-0.86, ey + 0.02, -0.25, 0.03),
      skullSurf(-0.55, ey + 0.02, -0.7, 0.03),
      skullSurf(0, ey + 0.02, -0.81, 0.03),
      skullSurf(0.55, ey + 0.02, -0.7, 0.03),
      skullSurf(0.86, ey + 0.02, -0.25, 0.03),
      skullSurf(0.86, ey + 0.02, 0.22, 0.03),
      skullSurf(0.67, ey, 0.6, 0.028),
    ]
    rig.head.add(k.tube(strapPts, 0.042, strapMat, 48))
  },

  /** 🤩 Óculos Estrela — armação e lentes em forma de estrela dourada/colorida. */
  starshades: ({ k, rig, color }) => {
    const frameMat = k.std(color, {
      rough: 0.2,
      metal: 0.78,
      emissive: color,
      emissiveIntensity: 0.2,
    })
    const lensMat = k.std(color, {
      rough: 0.06,
      metal: 0.18,
      opacity: 0.65,
      emissive: color,
      emissiveIntensity: 0.36,
    })

    const outerStar = k.starShape(0.285, 0.135, 5)
    const innerStar = k.starShape(0.215, 0.098, 5)
    const frameStar = k.starShape(0.285, 0.135, 5)
    frameStar.holes.push(toHole(innerStar, 1))
    void outerStar

    const ex = HEAD.eyeX + 0.01
    const ey = HEAD.eyeY + 0.015
    const ez = headSurfaceZ(HEAD.eyeX, HEAD.eyeY) + 0.13

    for (const sx of [-1, 1]) {
      const g = k.group([sx * ex, ey, ez], [0, sx * 0.12, -sx * 0.08])
      g.add(k.extrude(frameStar, 0.03, frameMat, [0, 0, 0], 0.012))
      g.add(k.extrude(innerStar, 0.018, lensMat, [0, 0, 0.002], 0.006))
      g.add(k.box(0.025, 0.12, 0.008, k.basic('#ffffff', 0.35), [-0.04, 0.01, 0.016], 0.004, [0, 0, -0.45]))
      rig.head.add(g)
    }

    rig.head.add(
      k.tube(
        [
          [-0.22, ey + 0.03, ez + 0.012],
          [0, ey + 0.06, ez + 0.026],
          [0.22, ey + 0.03, ez + 0.012],
        ],
        0.02,
        frameMat,
        14
      )
    )
    addTemples(k, rig.head, frameMat, 0.67, ey + 0.025, ez - 0.025, 0.022)
  },

  /** 🤖 Visor Futurista — faixa curva ciano translúcida emissiva, contornos escuros, LEDs laterais e pulso. */
  visor: ({ k, rig, color }) => {
    // Textura opaca (alpha = 1 em toda a área!) para que `opacity` funcione uniformemente no visor
    const tex = k.canvasTex(`visor-scan-v2:${color}`, 256, 64, (ctx, w, h) => {
      ctx.fillStyle = '#c8f8ff'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#9be7f7'
      for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 2)
      const grad = ctx.createLinearGradient(0, 0, w, 0)
      grad.addColorStop(0, 'rgba(255,255,255,0.1)')
      grad.addColorStop(0.28, 'rgba(255,255,255,0.55)')
      grad.addColorStop(0.5, 'rgba(255,255,255,0.15)')
      grad.addColorStop(0.72, 'rgba(255,255,255,0.55)')
      grad.addColorStop(1, 'rgba(255,255,255,0.1)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 14, w, 12)
    })

    const glassMat = k.std(color, {
      rough: 0.06,
      metal: 0.12,
      opacity: 0.68,
      emissive: color,
      emissiveIntensity: 0.95,
      map: tex,
    })
    const rimMat = k.std('#0f172a', { rough: 0.3, metal: 0.72 })
    const ledMat = k.glow(color, 1.8)

    // faixa frontal curva (forma em XZ extrudada verticalmente)
    const buildCurveStrip = (pad: number, thick: number, height: number, mat: THREE.Material, yPos: number) => {
      const N = 24
      const frontPts: Array<[number, number]> = []
      const backPts: Array<[number, number]> = []
      for (let i = 0; i <= N; i++) {
        const u = (i / N) * 2 - 1 // -1 .. +1
        const x = u * 0.79
        const z = headSurfaceZ(x, HEAD.eyeY) + pad
        // normal aproximada para engrossar na direção externa
        const nx = u * 0.55
        const nz = Math.sqrt(Math.max(0.2, 1 - nx * nx))
        frontPts.push([x + nx * thick * 0.5, z + nz * thick * 0.5])
        backPts.push([x - nx * thick * 0.5, z - nz * thick * 0.5])
      }
      const sh = new THREE.Shape()
      sh.moveTo(frontPts[0][0], -frontPts[0][1])
      for (let i = 1; i < frontPts.length; i++) sh.lineTo(frontPts[i][0], -frontPts[i][1])
      for (let i = backPts.length - 1; i >= 0; i--) sh.lineTo(backPts[i][0], -backPts[i][1])
      sh.closePath()
      // extrude no plano XY (onde shapeY = -Z), depois gira -PI/2 em X para Y virar altura
      return k.extrude(sh, height, mat, [0, yPos, 0], 0.008, [-Math.PI / 2, 0, 0])
    }

    const screenMesh = buildCurveStrip(0.11, 0.024, 0.25, glassMat, HEAD.eyeY + 0.015)
    const topRim = buildCurveStrip(0.114, 0.032, 0.032, rimMat, HEAD.eyeY + 0.142)
    const botRim = buildCurveStrip(0.114, 0.032, 0.03, rimMat, HEAD.eyeY - 0.112)
    rig.head.add(screenMesh, topRim, botRim)

    // cápsulas laterais tecnológicas + luzinhas + faixa traseira
    for (const sx of [-1, 1]) {
      const podZ = headSurfaceZ(0.79, HEAD.eyeY) + 0.075
      const pod = k.group([sx * 0.835, HEAD.eyeY + 0.015, podZ], [0, sx * 0.26, 0])
      pod.add(k.box(0.065, 0.2, 0.12, rimMat, [0, 0, 0], 0.024))
      pod.add(k.box(0.024, 0.11, 0.046, ledMat, [sx * 0.028, 0.018, 0.01], 0.009))
      pod.add(k.sph(0.02, ledMat, [sx * 0.03, -0.055, -0.02]))
      rig.head.add(pod)
    }

    const backBand: V3[] = [
      skullSurf(-0.83, HEAD.eyeY + 0.02, 0.24, 0.026),
      skullSurf(-0.84, HEAD.eyeY + 0.02, -0.22, 0.026),
      skullSurf(-0.5, HEAD.eyeY + 0.02, -0.72, 0.026),
      skullSurf(0, HEAD.eyeY + 0.02, -0.81, 0.026),
      skullSurf(0.5, HEAD.eyeY + 0.02, -0.72, 0.026),
      skullSurf(0.84, HEAD.eyeY + 0.02, -0.22, 0.026),
      skullSurf(0.83, HEAD.eyeY + 0.02, 0.24, 0.026),
    ]
    rig.head.add(k.tube(backBand, 0.028, rimMat, 40))

    // leve pulso de brilho (função pura do tempo t)
    k.onFrame(t => {
      glassMat.emissiveIntensity = 0.85 + Math.sin(t * 3.2) * 0.25
      ledMat.emissiveIntensity = 1.45 + Math.sin(t * 4.5) * 0.45
    })
  },
}

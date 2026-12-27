import * as THREE from 'three'
import { BODY } from '../anatomy'
import { col, shade, type V3 } from '../kit'
import type { PartBuilders } from '../types'

/**
 * Acessórios de pescoço (`rig.body`, origem no chão y=0).
 * Torso: elipsoide centro (0, 1.0, 0), raios (0.62, 0.72, 0.55), topo 1.72.
 * Barriguinha: centro (0, 0.92, 0.2), raios (0.46, 0.56, 0.42).
 * Cabeça fica logo acima (queixo em y ≈ 1.47); view=bust corta em y ≈ 1.12,
 * então pingentes principais ficam entre y ≈ 1.18–1.42 à frente do peito (z ≈ 0.50–0.65).
 */

/** Z da superfície frontal (máximo entre torso c/ margem de roupa e barriguinha). */
function chestFrontZ(x: number, y: number, pad = 0.035): number {
  const tx = x / BODY.r[0]
  const ty = (y - BODY.y) / BODY.r[1]
  const t2 = 1 - tx * tx - ty * ty
  const tz = t2 > 0 ? BODY.r[2] * Math.sqrt(t2) * 1.055 : 0
  const bx = x / 0.46
  const by = (y - 0.92) / 0.56
  const b2 = 1 - bx * bx - by * by
  const bz = b2 > 0 ? 0.2 + 0.42 * Math.sqrt(b2) : 0
  return Math.max(tz, bz) + pad
}

/** Gera pontos fechados de um colarinho justo ao pescoço inclinando para baixo na frente. */
function collarLoop(yFront: number, yBack: number, pad = 0.025, segs = 28): V3[] {
  const pts: V3[] = []
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2 // 0 = +Z (frente), PI = -Z (costas)
    const f = (Math.cos(a) + 1) * 0.5 // 1 na frente, 0 atrás
    const y = yBack + (yFront - yBack) * f
    const s = Math.sqrt(Math.max(0.08, 1 - ((y - BODY.y) / BODY.r[1]) ** 2))
    const rx = BODY.r[0] * s * 1.02 + pad
    const rz = BODY.r[2] * s * 1.02 + pad
    pts.push([Math.sin(a) * rx, y, Math.cos(a) * rz])
  }
  return pts
}

/** Gera pontos de uma fita em V (atrás do pescoço até um ponto frontal em `vY`). */
function vRibbonPoints(vY: number, vZ: number, yBack = 1.5, pad = 0.042): V3[] {
  return [
    [0, vY, vZ],
    [-0.16, (vY + 1.43) * 0.5, chestFrontZ(-0.16, (vY + 1.43) * 0.5, pad)],
    [-0.36, 1.44, chestFrontZ(-0.36, 1.44, pad)],
    [-0.41, 1.48, 0.05],
    [-0.3, 1.5, -0.32],
    [0, yBack, -0.44],
    [0.3, 1.5, -0.32],
    [0.41, 1.48, 0.05],
    [0.36, 1.44, chestFrontZ(0.36, 1.44, pad)],
    [0.16, (vY + 1.43) * 0.5, chestFrontZ(0.16, (vY + 1.43) * 0.5, pad)],
    [0, vY, vZ],
  ]
}

/** Curva uma malha extrudada (em coords do corpo) para abraçar a superfície frontal peito+barriga. */
function bendToChest(mesh: THREE.Mesh, pad = 0.048): void {
  const pos = mesh.geometry.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    pos.setZ(i, z + chestFrontZ(x, y, pad))
  }
  pos.needsUpdate = true
  mesh.geometry.computeVertexNormals()
}

/** Forma de flor tropical de 5 pétalas arredondadas para `lei`. */
function flowerShape(r = 0.1): THREE.Shape {
  const sh = new THREE.Shape()
  const petals = 5
  const steps = petals * 10
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2
    const wave = Math.abs(Math.sin((a * petals) / 2))
    const rad = r * (0.36 + 0.64 * Math.pow(wave, 0.65))
    const x = Math.cos(a) * rad
    const y = Math.sin(a) * rad
    if (i === 0) sh.moveTo(x, y)
    else sh.lineTo(x, y)
  }
  sh.closePath()
  return sh
}

export const NECK: PartBuilders = {
  /** 🔔 Coleira com Sino — coleira ajustável + sininho dourado que balança. */
  bell: ({ k, rig, color }) => {
    const strapMat = k.std(color, { rough: 0.45 })
    const goldMat = k.metal('#fbbf24', 0.2)
    const goldGlow = k.std('#facc15', {
      rough: 0.2,
      metal: 0.82,
      emissive: '#f59e0b',
      emissiveIntensity: 0.18,
      side: THREE.DoubleSide,
    })
    const darkMat = k.std('#291808', { rough: 0.6 })

    // coleira envolvendo o pescoço rente
    rig.body.add(k.tube(collarLoop(1.43, 1.51, 0.026, 32), 0.038, strapMat, 48))

    // argola frontal bem à frente da gola da camisa
    const frontZ = chestFrontZ(0, 1.39, 0.095)
    rig.body.add(k.tor(0.044, 0.015, goldMat, [0, 1.39, frontZ], Math.PI * 2, [0, Math.PI / 2, 0]))

    // pivô do sininho pendurado (bem à frente do colarinho e botões)
    const bellPivot = k.group([0, 1.37, frontZ + 0.03])
    bellPivot.add(k.sph(0.028, goldMat, [0, -0.008, 0]))
    const profile: Array<[number, number]> = [
      [0, 0],
      [0.068, -0.014],
      [0.092, -0.075],
      [0.122, -0.135],
      [0.134, -0.156],
      [0.105, -0.16],
      [0.072, -0.128],
      [0, -0.125],
    ]
    bellPivot.add(k.lathe(profile, goldGlow, [0, -0.008, 0], 28))
    bellPivot.add(k.sph(0.038, darkMat, [0, -0.165, 0]))
    bellPivot.add(k.sph(0.026, goldMat, [0, -0.178, 0]))
    rig.body.add(bellPivot)

    k.onFrame(t => {
      bellPivot.rotation.z = Math.sin(t * 4.6) * 0.18
      bellPivot.rotation.x = 0.18 + Math.cos(t * 3.1) * 0.04
    })
  },

  /** 👔 Gravata — colarinho + nó + gravata comprida curvada sobre a barriguinha. */
  tie: ({ k, rig, color }) => {
    const mainMat = k.std(color, { rough: 0.48 })
    const darkMat = k.std(shade(color, -0.16), { rough: 0.52 })
    const lightMat = k.std(shade(color, 0.22), { rough: 0.45 })
    const clipMat = k.metal('#e2e8f0', 0.2)

    // faixa do colarinho justa sob o queixo
    rig.body.add(k.tube(collarLoop(1.44, 1.51, 0.015, 28), 0.02, darkMat, 40))

    // nó da gravata à frente do colarinho
    const knotZ = chestFrontZ(0, 1.4, 0.072)
    rig.body.add(k.box(0.125, 0.1, 0.082, darkMat, [0, 1.4, knotZ], 0.026, [-0.12, 0, 0]))

    // lâmina comprida da gravata curvada à frente dos botões da camisa
    const sh = new THREE.Shape()
    sh.moveTo(-0.048, 1.36)
    sh.lineTo(-0.062, 1.25)
    sh.lineTo(-0.082, 1.13)
    sh.lineTo(-0.098, 1.0)
    sh.lineTo(-0.106, 0.9)
    sh.lineTo(0, 0.79)
    sh.lineTo(0.106, 0.9)
    sh.lineTo(0.098, 1.0)
    sh.lineTo(0.082, 1.13)
    sh.lineTo(0.062, 1.25)
    sh.lineTo(0.048, 1.36)
    sh.closePath()

    const blade = k.extrude(sh, 0.03, mainMat, [0, 0, 0], 0.011)
    bendToChest(blade, 0.056)
    rig.body.add(blade)

    // listra diagonal + prendedor metálico
    const stripeZ = chestFrontZ(0, 1.2, 0.075)
    rig.body.add(k.box(0.14, 0.032, 0.022, lightMat, [0, 1.2, stripeZ], 0.008, [-0.2, 0, 0.35]))
    const clipZ = chestFrontZ(0, 1.09, 0.074)
    rig.body.add(k.box(0.165, 0.024, 0.024, clipMat, [0.01, 1.09, clipZ], 0.008, [-0.15, 0, 0]))
  },

  /** 🎀 Gravata-borboleta — laço fofo e volumoso logo abaixo do queixo. */
  bowtie: ({ k, rig, color }) => {
    const mainMat = k.std(color, { rough: 0.42 })
    const darkMat = k.std(shade(color, -0.14), { rough: 0.48 })
    const hiMat = k.std(shade(color, 0.14), { rough: 0.4 })

    rig.body.add(k.tube(collarLoop(1.44, 1.51, 0.014, 28), 0.018, darkMat, 40))

    const cz = chestFrontZ(0, 1.39, 0.072)
    const g = k.group([0, 1.39, cz], [-0.08, 0, 0])

    const wingShape = new THREE.Shape()
    wingShape.moveTo(0.02, 0.028)
    wingShape.quadraticCurveTo(0.14, 0.12, 0.225, 0.102)
    wingShape.quadraticCurveTo(0.265, 0, 0.225, -0.102)
    wingShape.quadraticCurveTo(0.14, -0.12, 0.02, -0.028)
    wingShape.closePath()

    for (const sx of [-1, 1]) {
      const w = k.extrude(wingShape, 0.058, mainMat, [0, 0, 0], 0.024, [0, sx < 0 ? Math.PI + 0.18 : -0.18, 0])
      g.add(w)
      g.add(k.sph(0.034, hiMat, [sx * 0.14, 0.012, 0.032], [1.4, 0.55, 0.6]))
    }

    g.add(k.box(0.1, 0.105, 0.095, darkMat, [0, 0, 0.014], 0.038))
    rig.body.add(g)
  },

  /** 🧣 Lenço de Escoteira — triângulo de tecido sobre o peito amarrado com anel/nó. */
  bandana: ({ k, rig, color }) => {
    const mainMat = k.std(color, { rough: 0.58 })
    const trimMat = k.std(shade(color, 0.25), { rough: 0.55 })
    const darkMat = k.std(shade(color, -0.15), { rough: 0.6 })
    const ringMat = k.metal('#fbbf24', 0.25)

    // dobra justa ao pescoço
    rig.body.add(k.tube(collarLoop(1.44, 1.51, 0.022, 30), 0.038, mainMat, 44))

    // babador triangular curvado sobre o peito à frente do colarinho
    const tri = new THREE.Shape()
    tri.moveTo(-0.32, 1.44)
    tri.lineTo(-0.23, 1.32)
    tri.lineTo(-0.14, 1.19)
    tri.lineTo(-0.06, 1.07)
    tri.quadraticCurveTo(0, 0.99, 0.06, 1.07)
    tri.lineTo(0.14, 1.19)
    tri.lineTo(0.23, 1.32)
    tri.lineTo(0.32, 1.44)
    tri.lineTo(0.16, 1.44)
    tri.lineTo(0, 1.43)
    tri.lineTo(-0.16, 1.44)
    tri.closePath()

    const bib = k.extrude(tri, 0.028, mainMat, [0, 0, 0], 0.011)
    bendToChest(bib, 0.052)
    rig.body.add(bib)

    // friso decorativo na borda do triângulo
    const borderPts: V3[] = [
      [-0.29, 1.42, chestFrontZ(-0.29, 1.42, 0.07)],
      [-0.16, 1.25, chestFrontZ(-0.16, 1.25, 0.07)],
      [0, 1.05, chestFrontZ(0, 1.05, 0.07)],
      [0.16, 1.25, chestFrontZ(0.16, 1.25, 0.07)],
      [0.29, 1.42, chestFrontZ(0.29, 1.42, 0.07)],
    ]
    rig.body.add(k.tube(borderPts, 0.014, trimMat, 28))

    // anel de escoteira + pontinhas amarradas
    const ringZ = chestFrontZ(0, 1.36, 0.084)
    rig.body.add(k.cyl(0.052, 0.052, 0.055, ringMat, [0, 1.36, ringZ], 20, [0.22, 0, 0]))
    for (const sx of [-1, 1]) {
      rig.body.add(
        k.box(0.055, 0.14, 0.028, darkMat, [sx * 0.04, 1.26, ringZ + 0.022], 0.012, [-0.15, 0, sx * 0.25])
      )
    }
  },

  /** 🧣 Cachecol — voltas grossas listradas + ponta longa pendente que balança. */
  scarf: ({ k, rig, color }) => {
    const c = col(color)
    const tex = k.canvasTex(`scarf:${color}`, 256, 64, (ctx, w, h) => {
      ctx.fillStyle = `#${c.getHexString()}`
      ctx.fillRect(0, 0, w, h)
      const stripe = `#${shade(c, 0.28).getHexString()}`
      const dark = `#${shade(c, -0.16).getHexString()}`
      for (let x = 0; x < w; x += 32) {
        ctx.fillStyle = stripe
        ctx.fillRect(x, 0, 10, h)
        ctx.fillStyle = dark
        ctx.fillRect(x + 22, 0, 6, h)
      }
    })
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(3, 1)

    const mainMat = k.std('#ffffff', { rough: 0.78, map: tex })
    const fringeMat = k.std('#f8fafc', { rough: 0.8 })

    // duas voltas grossas e fofinhas que abraçam até casacos volumosos como puffer
    rig.body.add(k.tube(collarLoop(1.4, 1.49, 0.068, 32), 0.072, mainMat, 48))
    rig.body.add(k.tube(collarLoop(1.46, 1.54, 0.062, 32), 0.064, mainMat, 48))

    // ponta curta sobreposta no peito
    const shortZ = chestFrontZ(0.08, 1.29, 0.1)
    rig.body.add(k.box(0.165, 0.22, 0.052, mainMat, [0.08, 1.29, shortZ], 0.024, [-0.22, 0.1, -0.12]))

    // ponta longa pendente com franjas animada (livre à frente do casaco)
    const tailZ = chestFrontZ(0.2, 1.38, 0.112)
    const tailPivot = k.group([0.19, 1.39, tailZ])
    const tail = k.box(0.175, 0.44, 0.052, mainMat, [0, -0.21, 0.02], 0.024, [-0.12, 0, 0])
    tailPivot.add(tail)
    for (let i = 0; i < 4; i++) {
      const fx = -0.058 + i * 0.039
      tailPivot.add(k.cap(0.015, 0.042, fringeMat, [fx, -0.45, 0.048]))
    }
    rig.body.add(tailPivot)

    k.onFrame(t => {
      tailPivot.rotation.z = 0.08 + Math.sin(t * 2.8) * 0.11
      tailPivot.rotation.x = -0.12 + Math.cos(t * 2.1) * 0.05
    })
  },

  /** 🌺 Colar Havaiano — guirlanda de flores tropicais coloridas; cores fixas. */
  lei: ({ k, rig }) => {
    const vineMat = k.std('#16a34a', { rough: 0.6 })
    const centerMat = k.std('#fde047', { rough: 0.35, emissive: '#facc15', emissiveIntensity: 0.2 })
    const petalPalette = ['#ff4d8d', '#fbbf24', '#fb7185', '#a855f7', '#38bdf8', '#f8fafc']
    const petalMats = petalPalette.map(hex => k.std(hex, { rough: 0.42 }))
    const flShape = flowerShape(0.1)

    // guirlanda justa nos ombros e caída em U na frente do peito (acima do corte bust)
    const loopPts: V3[] = []
    const segs = 24
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2
      const f = (Math.cos(a) + 1) * 0.5
      const y = 1.5 - 0.19 * Math.pow(f, 1.35)
      const s = Math.sqrt(Math.max(0.1, 1 - ((y - BODY.y) / BODY.r[1]) ** 2))
      const rx = BODY.r[0] * s * 0.96 + 0.025
      const px = Math.sin(a) * rx
      const frontZ = chestFrontZ(px, y, 0.06)
      const backZ = -(BODY.r[2] * s * 1.02 + 0.03)
      const pz = Math.cos(a) >= 0 ? Math.max(frontZ, Math.cos(a) * (BODY.r[2] * s + 0.05)) : Math.cos(a) * -backZ
      loopPts.push([px, y, pz])
    }

    rig.body.add(k.tube(loopPts, 0.022, vineMat, 48))

    const curve = new THREE.CatmullRomCurve3(loopPts.map(p => new THREE.Vector3(...p)), true)
    const count = 16
    for (let i = 0; i < count; i++) {
      const u = i / count
      const p = curve.getPointAt(u)
      const f = k.group([p.x, p.y, p.z])
      f.lookAt(p.x * 1.8, p.y + 0.2, p.z * 2.2)
      f.add(k.extrude(flShape, 0.028, petalMats[i % petalMats.length], [0, 0, 0], 0.009))
      f.add(k.sph(0.031, centerMat, [0, 0, 0.018]))
      rig.body.add(f)
    }

    for (const sx of [-1, 1]) {
      rig.body.add(k.sph(0.068, vineMat, [sx * 0.23, 1.33, chestFrontZ(sx * 0.23, 1.33, 0.055)], [1.35, 0.35, 0.7], [0, 0, sx * 0.4]))
    }
  },

  /** 🩺 Estetoscópio — tubo em U no pescoço + peça redonda metálica pendurada. */
  stethoscope: ({ k, rig, color }) => {
    const tubeMat = k.std(color, { rough: 0.45 })
    const steelMat = k.metal('#e2e8f0', 0.18)
    const darkMat = k.std('#0f172a', { rough: 0.4 })
    const diaphragmMat = k.std('#f8fafc', { rough: 0.25 })

    // tubo flexível passando atrás do pescoço e descendo em U na frente do peito
    const neckTube: V3[] = [
      [-0.25, 1.39, chestFrontZ(-0.25, 1.39, 0.048)],
      [-0.36, 1.44, chestFrontZ(-0.36, 1.44, 0.045)],
      [-0.42, 1.48, 0.05],
      [-0.3, 1.5, -0.32],
      [0, 1.51, -0.44],
      [0.3, 1.5, -0.32],
      [0.42, 1.48, 0.05],
      [0.36, 1.44, chestFrontZ(0.36, 1.44, 0.045)],
      [0.26, 1.38, chestFrontZ(0.26, 1.38, 0.052)],
      [0.15, 1.29, chestFrontZ(0.15, 1.29, 0.058)],
      [0, 1.26, chestFrontZ(0, 1.26, 0.062)],
    ]
    rig.body.add(k.tube(neckTube, 0.025, tubeMat, 48))

    // hastes auriculares metálicas repousando no ombro/peito esquerdo (-X)
    for (const dx of [-0.045, 0.045]) {
      const tipX = -0.25 + dx
      const tipY = 1.3
      const tipZ = chestFrontZ(tipX, tipY, 0.06)
      rig.body.add(
        k.tube(
          [
            [-0.25, 1.39, chestFrontZ(-0.25, 1.39, 0.048)],
            [tipX, tipY + 0.035, tipZ + 0.005],
            [tipX, tipY, tipZ + 0.012],
          ],
          0.016,
          steelMat,
          12
        )
      )
      rig.body.add(k.sph(0.025, darkMat, [tipX, tipY - 0.008, tipZ + 0.015]))
    }

    // peça redonda metálica (diafragma) visível tanto em bust quanto em full
    const bellZ = chestFrontZ(0.05, 1.21, 0.07)
    rig.body.add(
      k.tube(
        [
          [0, 1.26, chestFrontZ(0, 1.26, 0.062)],
          [0.04, 1.21, bellZ + 0.005],
        ],
        0.022,
        tubeMat,
        10
      )
    )
    const chestpiece = k.group([0.05, 1.21, bellZ + 0.012], [-0.15, 0.05, 0])
    chestpiece.add(k.cyl(0.112, 0.112, 0.04, steelMat, [0, 0, 0], 28, [Math.PI / 2, 0, 0]))
    chestpiece.add(k.tor(0.11, 0.016, tubeMat, [0, 0, 0.014], Math.PI * 2, undefined, 28))
    chestpiece.add(k.cyl(0.092, 0.092, 0.01, diaphragmMat, [0, 0, 0.02], 24, [Math.PI / 2, 0, 0]))
    chestpiece.add(k.sph(0.024, steelMat, [0, 0, 0.024]))
    rig.body.add(chestpiece)
  },

  /** 🥇 Medalha de Ouro — fita colorida em V + medalha dourada grande com estrela. */
  medal: ({ k, rig, color }) => {
    const ribbonMat = k.std(color, { rough: 0.45 })
    const stripeMat = k.std('#fef3c7', { rough: 0.4 })
    const goldMat = k.metal('#fbbf24', 0.18)
    const starMat = k.std('#fde047', {
      rough: 0.2,
      metal: 0.75,
      emissive: '#f59e0b',
      emissiveIntensity: 0.26,
    })

    const vY = 1.33
    const vZ = chestFrontZ(0, vY, 0.062)
    rig.body.add(k.tube(vRibbonPoints(vY, vZ, 1.5, 0.046), 0.034, ribbonMat, 48))
    for (const sx of [-1, 1]) {
      rig.body.add(
        k.tube(
          [
            [0, vY, vZ + 0.018],
            [sx * 0.16, (vY + 1.43) * 0.5, chestFrontZ(sx * 0.16, (vY + 1.43) * 0.5, 0.064)],
            [sx * 0.34, 1.44, chestFrontZ(sx * 0.34, 1.44, 0.064)],
          ],
          0.01,
          stripeMat,
          14
        )
      )
    }

    // medalha dourada grande centralizada em y=1.22 (totalmente visível em bust e full)
    const medalZ = chestFrontZ(0, 1.22, 0.074)
    const medalGroup = k.group([0, 1.22, medalZ], [-0.14, 0, 0])
    medalGroup.add(k.tor(0.038, 0.013, goldMat, [0, 0.155, 0], Math.PI * 2, [0, Math.PI / 2, 0]))
    medalGroup.add(k.cyl(0.155, 0.155, 0.036, goldMat, [0, 0, 0], 32, [Math.PI / 2, 0, 0]))
    medalGroup.add(k.tor(0.15, 0.02, goldMat, [0, 0, 0.01], Math.PI * 2, undefined, 36))
    medalGroup.add(k.extrude(k.starShape(0.11, 0.052, 5), 0.024, starMat, [0, 0, 0.022], 0.008))
    rig.body.add(medalGroup)
  },

  /** 💎 Colar de Diamante — corrente fina + gema grande facetada brilhante + leve pulso. */
  diamond: ({ k, rig }) => {
    const silverMat = k.metal('#94a3b8', 0.16)
    const seatMat = k.metal('#64748b', 0.25)
    const gemMat = k.std('#7dd3fc', {
      rough: 0.03,
      metal: 0.32,
      flat: true,
      emissive: '#0284c7',
      emissiveIntensity: 0.28,
    })
    const rimGemMat = k.std('#e0f2fe', {
      rough: 0.04,
      metal: 0.25,
      flat: true,
      emissive: '#38bdf8',
      emissiveIntensity: 0.35,
    })

    const vY = 1.36
    const vZ = chestFrontZ(0, vY, 0.062)
    const chainPts = vRibbonPoints(vY, vZ, 1.5, 0.044)
    rig.body.add(k.tube(chainPts, 0.015, silverMat, 48))

    for (const sx of [-1, 1]) {
      for (const u of [0.35, 0.72]) {
        const x = sx * u * 0.34
        const y = vY + u * 0.09
        const gz = chestFrontZ(x, y, 0.06)
        rig.body.add(k.sph(0.028, silverMat, [x, y, gz - 0.005], undefined, undefined, 8))
        rig.body.add(k.sph(0.022, rimGemMat, [x, y, gz + 0.008], undefined, undefined, 8))
      }
    }

    // grande diamante facetado em y=1.24 (inteiramente visível no bust e no full)
    const gemZ = chestFrontZ(0, 1.24, 0.078)
    const gemGroup = k.group([0, 1.24, gemZ], [-0.14, 0, 0])
    gemGroup.add(k.tor(0.138, 0.019, silverMat, [0, 0, -0.006], Math.PI * 2, undefined, 8))
    gemGroup.add(k.cyl(0.125, 0.08, 0.03, seatMat, [0, 0, -0.016], 8, [Math.PI / 2, Math.PI / 8, 0]))
    gemGroup.add(k.tor(0.032, 0.012, silverMat, [0, 0.148, -0.004], Math.PI * 2, [0, Math.PI / 2, 0]))
    for (const a of [0.45, 2.65, 3.65, 5.85]) {
      gemGroup.add(k.sph(0.022, silverMat, [Math.cos(a) * 0.138, Math.sin(a) * 0.138, 0.02]))
    }

    const diamondProfile: Array<[number, number]> = [
      [0, -0.09],
      [0.148, 0.008],
      [0.115, 0.048],
      [0.065, 0.076],
      [0, 0.076],
    ]
    gemGroup.add(k.lathe(diamondProfile, gemMat, [0, 0, 0.014], 8, [Math.PI / 2, Math.PI / 8, 0]))

    const spark1 = k.extrude(k.starShape(0.048, 0.013, 4), 0.01, k.glow('#e0f2fe', 1.4), [0.15, 0.085, 0.06], 0.002)
    const spark2 = k.extrude(k.starShape(0.035, 0.01, 4), 0.01, k.glow('#e0f2fe', 1.4), [-0.145, -0.055, 0.055], 0.002)
    gemGroup.add(spark1, spark2)
    rig.body.add(gemGroup)

    k.onFrame(t => {
      gemMat.emissiveIntensity = 0.24 + Math.sin(t * 3.4) * 0.18
      const s1 = 0.75 + Math.sin(t * 4.2) * 0.3
      const s2 = 0.75 + Math.cos(t * 4.2) * 0.3
      spark1.scale.setScalar(s1)
      spark2.scale.setScalar(s2)
    })
  },

  /** 🔗 Correntão Impacto — elos dourados grossos entrelaçados + pingente dourado de raio; fixas. */
  chain: ({ k, rig }) => {
    const goldMat = k.metal('#fbbf24', 0.18)
    const brightGold = k.std('#facc15', {
      rough: 0.16,
      metal: 0.85,
      emissive: '#f59e0b',
      emissiveIntensity: 0.22,
    })

    // trajetória contínua justa ao pescoço até o topo do peito
    const vY = 1.36
    const loopPts = vRibbonPoints(vY, chestFrontZ(0, vY, 0.068), 1.5, 0.048)
    const curve = new THREE.CatmullRomCurve3(loopPts.slice(0, -1).map(p => new THREE.Vector3(...p)), true)
    const links = 38
    const xAxis = new THREE.Vector3(1, 0, 0)
    const qBase = new THREE.Quaternion()
    const qTwist = new THREE.Quaternion()

    for (let i = 0; i < links; i++) {
      const u = i / links
      const p = curve.getPointAt(u)
      const tan = curve.getTangentAt(u).normalize()
      // alinha o eixo maior do elo (X) à tangente e alterna 90° em torno da tangente
      qBase.setFromUnitVectors(xAxis, tan)
      qTwist.setFromAxisAngle(tan, i % 2 === 0 ? 0.35 : Math.PI / 2 + 0.35)
      const link = k.tor(0.038, 0.017, goldMat, [p.x, p.y, p.z], Math.PI * 2, undefined, 16)
      link.scale.set(1.32, 0.86, 1)
      link.quaternion.multiplyQuaternions(qTwist, qBase)
      rig.body.add(link)
    }

    // pingente dourado grande em forma de raio em y=1.22 (visível em bust e full)
    const pZ = chestFrontZ(0, 1.22, 0.078)
    const pendant = k.group([0, 1.22, pZ], [-0.14, 0, 0])
    pendant.add(k.tor(0.036, 0.015, goldMat, [0, 0.14, 0], Math.PI * 2, [0, Math.PI / 2, 0]))

    const bolt = new THREE.Shape()
    bolt.moveTo(0.036, 0.135)
    bolt.lineTo(-0.078, 0.012)
    bolt.lineTo(-0.005, 0.012)
    bolt.lineTo(-0.05, -0.14)
    bolt.lineTo(0.088, -0.005)
    bolt.lineTo(0.01, -0.005)
    bolt.closePath()

    pendant.add(k.extrude(bolt, 0.034, brightGold, [0, 0, 0.008], 0.01))
    rig.body.add(pendant)
  },
}

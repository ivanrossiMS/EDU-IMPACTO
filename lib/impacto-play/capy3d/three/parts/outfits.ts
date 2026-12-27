import * as THREE from 'three'
import { ARM, BODY, LEG } from '../anatomy'
import { mix, shade, type Kit, type V3 } from '../kit'
import type { CapyRig, PartBuilders } from '../types'

// ── Envelope anatômico do tronco (união de torso + quadris + barriguinha) ───

function rayEllipsoid(
  dx: number,
  dz: number,
  y: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number
): number {
  const dy = (y - cy) / ry
  if (Math.abs(dy) >= 0.999) return 0
  const s = Math.sqrt(1 - dy * dy)
  const a = rx * s
  const b = rz * s
  if (cz === 0) return 1 / Math.sqrt((dx / a) ** 2 + (dz / b) ** 2)
  const A = (dx / a) ** 2 + (dz / b) ** 2
  const B = (-2 * dz * cz) / (b * b)
  const C = (cz / b) ** 2 - 1
  const disc = B * B - 4 * A * C
  if (disc < 0) return 0
  const t = (-B + Math.sqrt(disc)) / (2 * A)
  return t > 0 ? t : 0
}

function smax(a: number, b: number, k = 0.026): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.max(a, b) + h * h * k * 0.25
}

/** Raio horizontal da silhueta do corpo nu na direção θ (θ=0 é +Z frente) e altura y. */
function bodyRadiusAt(theta: number, y: number): number {
  const dx = Math.sin(theta)
  const dz = Math.cos(theta)
  const rTorso = rayEllipsoid(dx, dz, y, BODY.y, 0, BODY.r[0], BODY.r[1], BODY.r[2])
  const rHips = rayEllipsoid(dx, dz, y, 0.64, 0, 0.6, 0.44, 0.54)
  const rBelly = rayEllipsoid(dx, dz, y, BODY.y - 0.08, 0.2, 0.46, 0.56, 0.42)
  return smax(smax(rTorso, rHips, 0.028), rBelly, 0.022)
}

/** Ponto 3D na superfície do corpo (com folga `pad`) em ângulo θ (rad, 0=+Z) e altura y. */
function bodyPoint(theta: number, y: number, pad = 0.032): V3 {
  const r = bodyRadiusAt(theta, y) + pad
  return [Math.sin(theta) * r, y, Math.cos(theta) * r]
}

interface TorsoOpts {
  yTop: number
  yBot: number
  pad?: number
  padTop?: number
  padBot?: number
  padFn?: (u: number, v: number, theta: number, y: number) => number
  thetaGapFn?: (v: number, y: number) => number
  lipBot?: number
  lipTop?: number
  segR?: number
  segH?: number
}

/**
 * Malha de roupa que abraça perfeitamente tronco + barriga + quadris sem vazar pelo
 * e com bordas dobradas para dentro (espessura real sem artefatos).
 */
function torsoMesh(k: Kit, mat: THREE.Material, opts: TorsoOpts): THREE.Mesh {
  const segR = opts.segR ?? 48
  const segH = opts.segH ?? 24
  const padDef = opts.pad ?? 0.032
  const padTop = opts.padTop ?? padDef
  const padBot = opts.padBot ?? padDef
  const lipBot = opts.lipBot ?? 0.034
  const lipTop = opts.lipTop ?? 0.024
  const open = Boolean(opts.thetaGapFn)

  interface Ring {
    y: number
    v: number
    uvY: number
    inset: number
  }
  const rings: Ring[] = []
  if (lipBot > 0) {
    rings.push({ y: opts.yBot + 0.015, v: 0, uvY: 0, inset: lipBot })
    rings.push({ y: opts.yBot - 0.008, v: 0, uvY: 0, inset: lipBot * 0.35 })
  }
  for (let j = 0; j <= segH; j++) {
    const v = j / segH
    const y = opts.yBot + (opts.yTop - opts.yBot) * v
    rings.push({ y, v, uvY: v, inset: 0 })
  }
  if (lipTop > 0) {
    rings.push({ y: opts.yTop + 0.006, v: 1, uvY: 1, inset: lipTop * 0.35 })
    rings.push({ y: opts.yTop - 0.012, v: 1, uvY: 1, inset: lipTop })
  }

  const rows = rings.length
  const cols = segR + 1
  const positions = new Float32Array(rows * cols * 3)
  const uvs = new Float32Array(rows * cols * 2)
  const indices: number[] = []

  for (let r = 0; r < rows; r++) {
    const { y, v, uvY, inset } = rings[r]
    const gap = opts.thetaGapFn ? opts.thetaGapFn(v, y) : 0
    for (let c = 0; c < cols; c++) {
      const u = c / segR
      const theta = open ? gap + (Math.PI * 2 - 2 * gap) * u : -Math.PI + Math.PI * 2 * u
      const basePad = opts.padFn ? opts.padFn(u, v, theta, y) : padBot + (padTop - padBot) * v
      const rad = Math.max(0.05, bodyRadiusAt(theta, y) + basePad - inset)
      const idx = r * cols + c
      positions[idx * 3] = Math.sin(theta) * rad
      positions[idx * 3 + 1] = y
      positions[idx * 3 + 2] = Math.cos(theta) * rad
      uvs[idx * 2] = u
      uvs[idx * 2 + 1] = uvY
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < segR; c++) {
      const a = r * cols + c
      const b = a + 1
      const d = (r + 1) * cols + c
      const e = d + 1
      indices.push(a, b, e, a, e, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()

  // Suaviza normais na costura traseira (c=0 e c=segR) para peças fechadas
  if (!open) {
    const nAttr = geo.attributes.normal as THREE.BufferAttribute
    for (let r = 0; r < rows; r++) {
      const i0 = r * cols
      const i1 = r * cols + segR
      const nx = nAttr.getX(i0) + nAttr.getX(i1)
      const ny = nAttr.getY(i0) + nAttr.getY(i1)
      const nz = nAttr.getZ(i0) + nAttr.getZ(i1)
      const len = Math.hypot(nx, ny, nz) || 1
      nAttr.setXYZ(i0, nx / len, ny / len, nz / len)
      nAttr.setXYZ(i1, nx / len, ny / len, nz / len)
    }
    nAttr.needsUpdate = true
  }

  k.disposables.push(geo)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** Anexa mangas nos braços (`rig.armL`/`rig.armR`) acompanhando toda pose sem rasgar. */
function addSleeves(
  k: Kit,
  rig: CapyRig,
  mat: THREE.Material,
  opts: {
    kind: 'short' | 'long' | 'puff'
    r?: number
    cuffMat?: THREE.Material
    stripeMat?: THREE.Material
    gloveMat?: THREE.Material
    gloveCuffMat?: THREE.Material
  }
): void {
  const r = opts.r ?? (opts.kind === 'long' ? 0.194 : 0.198)
  for (const arm of [rig.armL, rig.armR]) {
    if (opts.kind === 'puff') {
      arm.add(k.sph(r, mat, [0, -0.075, 0], [1.22, 1.08, 1.22]))
      if (opts.cuffMat) {
        arm.add(k.tor(r * 0.96, 0.025, opts.cuffMat, [0, -0.195, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
      }
      continue
    }

    // Ombro arredondado para nunca abrir fresta quando o braço levanta
    arm.add(k.sph(r, mat, [0, 0, 0]))

    if (opts.kind === 'short') {
      const h = 0.22
      arm.add(k.cyl(r, r + 0.018, h, mat, [0, -h / 2, 0]))
      arm.add(k.cyl(r + 0.012, r + 0.012, 0.02, mat, [0, -h + 0.008, 0]))
      if (opts.stripeMat) {
        arm.add(k.tor(r + 0.008, 0.018, opts.stripeMat, [0, -h + 0.04, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
      }
      if (opts.cuffMat) {
        arm.add(k.tor(r + 0.015, 0.022, opts.cuffMat, [0, -h + 0.01, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
      }
    } else {
      const h = 0.365
      arm.add(k.cyl(r, r + 0.008, h, mat, [0, -h / 2, 0]))
      if (opts.stripeMat) {
        arm.add(k.tor(r + 0.005, 0.018, opts.stripeMat, [0, -0.26, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
      }
      if (opts.cuffMat) {
        arm.add(k.tor(r + 0.012, 0.028, opts.cuffMat, [0, -h + 0.01, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
      } else {
        arm.add(k.tor(r + 0.004, 0.022, mat, [0, -h + 0.01, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
      }
    }

    if (opts.gloveMat) {
      arm.add(k.sph(ARM.r + 0.018, opts.gloveMat, [0, ARM.handY - 0.02, 0.02], [1.02, 0.96, 1.02]))
      if (opts.gloveCuffMat) {
        arm.add(k.tor(r + 0.016, 0.032, opts.gloveCuffMat, [0, -0.37, 0.005], Math.PI * 2, [Math.PI / 2, 0, 0]))
      }
    }
  }
}

/** Anexa calças/perneiras/botas em `rig.legL`/`rig.legR`. */
function addLegGarment(
  k: Kit,
  rig: CapyRig,
  mat: THREE.Material,
  opts: {
    yBot?: number
    r?: number
    cuffMat?: THREE.Material
    bootMat?: THREE.Material
    soleMat?: THREE.Material
    bootCuffMat?: THREE.Material
  } = {}
): void {
  const yTop = 0.07
  const yBot = opts.yBot ?? -0.32
  const h = yTop - yBot
  const r = opts.r ?? LEG.r + 0.032
  for (const [leg, sx] of [
    [rig.legL, -1],
    [rig.legR, 1],
  ] as const) {
    leg.add(k.cyl(r + 0.012, r, h, mat, [0, yTop - h / 2, 0]))
    if (opts.cuffMat) {
      leg.add(k.tor(r, 0.025, opts.cuffMat, [0, yBot + 0.01, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
    }
    if (opts.bootMat) {
      leg.add(k.cyl(r + 0.012, r + 0.02, 0.2, opts.bootMat, [0, -0.31, 0.01]))
      leg.add(k.sph(1, opts.bootMat, [sx * 0.02, LEG.footY + 0.005, 0.1], [0.246, 0.132, 0.318]))
      if (opts.soleMat) {
        leg.add(k.sph(1, opts.soleMat, [sx * 0.02, LEG.footY - 0.055, 0.1], [0.25, 0.065, 0.322]))
      }
      if (opts.bootCuffMat) {
        leg.add(k.tor(r + 0.018, 0.028, opts.bootCuffMat, [0, -0.21, 0.005], Math.PI * 2, [Math.PI / 2, 0, 0]))
      }
    }
  }
}

/** Gola em anel assentada abaixo do queixo (y≈1.47) e envolvendo o pescoço. */
function addNeckCollar(
  k: Kit,
  rig: CapyRig,
  mat: THREE.Material,
  y = 1.44,
  R = 0.455,
  tube = 0.05,
  tiltX = 0.22
): THREE.Mesh {
  const m = k.tor(R, tube, mat, [0, y, 0.03], Math.PI * 2, [Math.PI / 2 + tiltX, 0, 0])
  m.scale.set(1.06, 0.94, 1)
  rig.body.add(m)
  return m
}

/** Pequeno laço 3D (usado no vestido). */
function buildBow(k: Kit, mat: THREE.Material, scale = 1): THREE.Group {
  const g = k.group()
  for (const sx of [-1, 1]) {
    const loop = k.sph(0.095 * scale, mat, [sx * 0.095 * scale, 0.015 * scale, 0], [1.28, 0.85, 0.58], [0, sx * -0.18, sx * 0.22])
    g.add(loop)
    const tail = k.box(0.058 * scale, 0.16 * scale, 0.024 * scale, mat, [sx * 0.058 * scale, -0.1 * scale, -0.005], 0.012, [0, 0, sx * 0.34])
    g.add(tail)
  }
  g.add(k.sph(0.052 * scale, mat, [0, 0.01 * scale, 0.025 * scale], [1, 0.95, 0.85]))
  return g
}

/** Escolhe cor de contraste que sempre destaca da cor base da roupa. */
function contrastAccent(color: THREE.Color): string {
  const hsl = { h: 0, s: 0, l: 0 }
  color.getHSL(hsl)
  if (hsl.s > 0.35 && (hsl.h < 0.12 || hsl.h > 0.9)) return '#0ea5e9'
  if (hsl.l < 0.16) return '#dc2626'
  return '#ef4444'
}

/** Ponto frontal central (θ=0). */
function frontSurfaceAt(y: number, pad = 0.032): V3 {
  return bodyPoint(0, y, pad)
}

// ── Peças do slot 'outfit' ──────────────────────────────────────────────────

export const OUTFITS: PartBuilders = {
  /** 🏫 Uniforme Impacto — visual padrão da capivara. */
  uniform: ({ k, rig, color, hex }) => {
    const mainHex = `#${color.getHexString()}`
    const darkHex = `#${shade(color, -0.18).getHexString()}`
    const tex = k.canvasTex(`uniform:${hex}:${mainHex}`, 512, 256, (ctx, w, h) => {
      ctx.fillStyle = mainHex
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#f8fafc'
      ctx.fillRect(0, h * 0.83, w, h * 0.065)
      ctx.fillStyle = darkHex
      ctx.fillRect(0, h * 0.91, w, h * 0.05)
    })
    const shirtMat = k.std('#ffffff', { rough: 0.52, map: tex })
    const whiteMat = k.std('#f8fafc', { rough: 0.45 })
    const darkMat = k.std(shade(color, -0.18), { rough: 0.52 })

    rig.body.add(torsoMesh(k, shirtMat, { yTop: 1.56, yBot: 0.58, pad: 0.034 }))
    addSleeves(k, rig, k.std(color, { rough: 0.52 }), {
      kind: 'short',
      cuffMat: whiteMat,
      stripeMat: darkMat,
    })

    // Gola polo branca visível abaixo do queixo (y≈1.47)
    addNeckCollar(k, rig, whiteMat, 1.445, 0.445, 0.045, 0.22)
    for (const sx of [-1, 1]) {
      const flap = k.box(0.165, 0.095, 0.045, whiteMat, [sx * 0.095, 1.39, 0.48], 0.018, [-0.32, sx * 0.22, sx * -0.35])
      rig.body.add(flap)
    }
    rig.body.add(k.box(0.088, 0.22, 0.035, whiteMat, [0, 1.29, bodyPoint(0, 1.29, 0.034)[2]], 0.012, [-0.28, 0, 0]))
    for (const by of [1.32, 1.23]) {
      rig.body.add(k.sph(0.022, darkMat, frontSurfaceAt(by, 0.048), [1, 1, 0.55]))
    }

    // Escudinho / emblema "I" estilizado bem nítido no peito esquerdo
    const crestTex = k.canvasTex(`uniform-crest-v2:${mainHex}`, 128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = '#0f172a'
      ctx.beginPath()
      ctx.moveTo(14, 12)
      ctx.lineTo(w - 14, 12)
      ctx.lineTo(w - 14, h * 0.62)
      ctx.quadraticCurveTo(w / 2, h - 6, w / 2, h - 6)
      ctx.quadraticCurveTo(w / 2, h - 6, 14, h * 0.62)
      ctx.closePath()
      ctx.fill()
      ctx.lineWidth = 10
      ctx.strokeStyle = '#facc15'
      ctx.stroke()
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(w * 0.31, h * 0.25, w * 0.38, h * 0.11)
      ctx.fillRect(w * 0.42, h * 0.25, w * 0.16, h * 0.49)
      ctx.fillRect(w * 0.31, h * 0.64, w * 0.38, h * 0.11)
    })
    const shieldShape = new THREE.Shape()
    shieldShape.moveTo(-0.1, 0.1)
    shieldShape.lineTo(0.1, 0.1)
    shieldShape.lineTo(0.1, -0.022)
    shieldShape.quadraticCurveTo(0, -0.12, 0, -0.12)
    shieldShape.quadraticCurveTo(0, -0.12, -0.1, -0.022)
    shieldShape.closePath()
    const shieldPos = bodyPoint(0.39, 1.19, 0.04)
    const shield = k.extrude(shieldShape, 0.024, k.std('#facc15', { rough: 0.35, metal: 0.35 }), shieldPos, 0.008, [-0.14, 0.32, 0])
    rig.body.add(shield)
    const badgeFace = k.plane(0.175, 0.185, k.std('#ffffff', { rough: 0.35, map: crestTex, opacity: 0.99 }), [
      shieldPos[0] + 0.008,
      shieldPos[1] + 0.002,
      shieldPos[2] + 0.022,
    ], [-0.14, 0.32, 0])
    rig.body.add(badgeFace)
  },

  /** 👕 Camiseta — lisa com estrelinha contrastante no peito. */
  tee: ({ k, rig, color }) => {
    const mainMat = k.std(color, { rough: 0.58 })
    const rimMat = k.std(shade(color, -0.16), { rough: 0.6 })
    const badgeBg = k.std(shade(color, -0.34), { rough: 0.45 })
    const ringMat = k.std('#ffffff', { rough: 0.35 })
    const starMat = k.glow('#facc15', 0.55, { rough: 0.25 })

    rig.body.add(torsoMesh(k, mainMat, { yTop: 1.56, yBot: 0.58, pad: 0.033 }))
    addSleeves(k, rig, mainMat, { kind: 'short', cuffMat: rimMat })
    addNeckCollar(k, rig, rimMat, 1.44, 0.445, 0.038, 0.22)

    // Estrela dourada nítida sobre medalhão contrastante
    const pos = frontSurfaceAt(1.16, 0.042)
    rig.body.add(k.cyl(0.165, 0.165, 0.022, ringMat, pos, 28, [Math.PI / 2 - 0.16, 0, 0]))
    rig.body.add(k.cyl(0.142, 0.142, 0.025, badgeBg, [pos[0], pos[1], pos[2] + 0.004], 28, [Math.PI / 2 - 0.16, 0, 0]))
    const star = k.extrude(k.starShape(0.115, 0.052, 5), 0.028, starMat, [pos[0], pos[1] + 0.004, pos[2] + 0.017], 0.009, [-0.16, 0, 0])
    rig.body.add(star)
  },

  /** 🌙 Pijama de Estrelas — manga e perna longas com luas e estrelas. */
  pajama: ({ k, rig, color, hex }) => {
    const mainHex = `#${color.getHexString()}`
    const tex = k.canvasTex(`pajama:${hex}:${mainHex}`, 512, 512, (ctx, w, h) => {
      ctx.fillStyle = mainHex
      ctx.fillRect(0, 0, w, h)
      const drawMoon = (cx: number, cy: number, r: number, rot: number) => {
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate(rot)
        ctx.fillStyle = '#fef08a'
        ctx.beginPath()
        ctx.arc(0, 0, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = mainHex
        ctx.beginPath()
        ctx.arc(r * 0.42, -r * 0.18, r * 0.84, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
      const drawStar = (cx: number, cy: number, r: number, colStr: string) => {
        ctx.save()
        ctx.translate(cx, cy)
        ctx.fillStyle = colStr
        ctx.beginPath()
        for (let i = 0; i < 10; i++) {
          const rad = i % 2 === 0 ? r : r * 0.45
          const a = (i * Math.PI) / 5 - Math.PI / 2
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad)
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad)
        }
        ctx.closePath()
        ctx.fill()
        ctx.restore()
      }
      const cols = 6
      const rows = 6
      for (let gy = 0; gy < rows; gy++) {
        for (let gx = 0; gx < cols; gx++) {
          const cx = ((gx + (gy % 2) * 0.5) * w) / cols
          const cy = ((gy + 0.5) * h) / rows
          if ((gx + gy) % 2 === 0) drawMoon(cx % w, cy, 16, ((gx * 3 + gy) % 5) * 0.35 - 0.5)
          else drawStar(cx % w, cy, 13, '#fef9c3')
          drawStar((cx + w / (cols * 2)) % w, (cy + h / (rows * 2)) % h, 6, '#e0e7ff')
        }
      }
    })
    const pjMat = k.std('#ffffff', { rough: 0.65, map: tex })
    const trimMat = k.std('#fef3c7', { rough: 0.5 })

    // Calça + camisa por cima na cintura (duas peças bem definidas)
    rig.body.add(torsoMesh(k, pjMat, { yTop: 0.68, yBot: 0.34, pad: 0.03, lipTop: 0 }))
    rig.body.add(torsoMesh(k, pjMat, { yTop: 1.56, yBot: 0.62, pad: 0.042 }))
    addSleeves(k, rig, pjMat, { kind: 'long', cuffMat: trimMat })
    addLegGarment(k, rig, pjMat, { yBot: -0.32, cuffMat: trimMat })

    // Gola redonda com viés creme + fileira de botões + barra do pijama
    addNeckCollar(k, rig, trimMat, 1.445, 0.445, 0.036, 0.22)
    for (const by of [1.34, 1.15, 0.96, 0.77]) {
      rig.body.add(k.sph(0.032, trimMat, frontSurfaceAt(by, 0.046), [1, 1, 0.5]))
    }
    const hemPts: V3[] = []
    for (let i = 0; i <= 32; i++) {
      hemPts.push(bodyPoint((i / 32) * Math.PI * 2, 0.625, 0.044))
    }
    rig.body.add(k.tube(hemPts, 0.015, trimMat, 36))
  },

  /** ⚽ Camisa de Torcida — listras verticais, número "10" e calção. */
  jersey: ({ k, rig, color, hex }) => {
    const mainHex = `#${color.getHexString()}`
    const darkHex = `#${shade(color, -0.22).getHexString()}`
    const tex = k.canvasTex(`jersey:${hex}:${mainHex}`, 512, 256, (ctx, w, h) => {
      const stripes = 12
      const sw = w / stripes
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? mainHex : '#f8fafc'
        ctx.fillRect(i * sw, 0, sw + 1, h)
      }
      const backW = w * 0.14
      ctx.fillStyle = mainHex
      ctx.fillRect(0, h * 0.15, backW, h * 0.7)
      ctx.fillRect(w - backW, h * 0.15, backW, h * 0.7)

      const drawNumber = (cx: number, cy: number, size: number) => {
        ctx.save()
        ctx.font = `900 ${size}px system-ui, -apple-system, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.lineWidth = Math.max(6, size * 0.12)
        ctx.strokeStyle = darkHex
        ctx.strokeText('10', cx, cy)
        ctx.fillStyle = '#ffffff'
        ctx.fillText('10', cx, cy)
        ctx.restore()
      }
      drawNumber(0, h * 0.48, 128)
      drawNumber(w, h * 0.48, 128)
      drawNumber(w * 0.5, h * 0.44, 72)
    })
    const jerseyMat = k.std('#ffffff', { rough: 0.48, map: tex })
    const solidMat = k.std(color, { rough: 0.48 })
    const whiteMat = k.std('#f8fafc', { rough: 0.45 })
    const shortsMat = k.std('#0f172a', { rough: 0.55 })

    rig.body.add(torsoMesh(k, jerseyMat, { yTop: 1.56, yBot: 0.62, pad: 0.036 }))
    addSleeves(k, rig, solidMat, { kind: 'short', cuffMat: whiteMat })
    addNeckCollar(k, rig, whiteMat, 1.445, 0.445, 0.04, 0.22)

    rig.body.add(torsoMesh(k, shortsMat, { yTop: 0.65, yBot: 0.34, pad: 0.032, lipTop: 0 }))
    addLegGarment(k, rig, shortsMat, { yBot: -0.21, r: LEG.r + 0.038, cuffMat: whiteMat })
  },

  /** 🧥 Moletom com Capuz — capuz volumoso atrás da cabeça, bolso canguru, cordinhas. */
  hoodie: ({ k, rig, color }) => {
    const mainMat = k.std(color, { rough: 0.72 })
    const ribMat = k.std(shade(color, -0.14), { rough: 0.76 })
    const insideMat = k.std(shade(color, -0.34), { rough: 0.82 })
    const stringMat = k.std('#f8fafc', { rough: 0.45 })

    rig.body.add(torsoMesh(k, mainMat, { yTop: 1.56, yBot: 0.56, pad: 0.04 }))
    const hem = k.tor(0.585, 0.045, ribMat, [0, 0.59, 0.015], Math.PI * 2, [Math.PI / 2, 0, 0])
    hem.scale.set(1.03, 0.94, 1)
    rig.body.add(hem)

    addSleeves(k, rig, mainMat, { kind: 'long', r: 0.205, cuffMat: ribMat })

    // Gola grossa + capuz dobrado atrás dos ombros/nuca (aparece de frente e assenta nas costas)
    addNeckCollar(k, rig, mainMat, 1.44, 0.47, 0.072, 0.22)
    const hoodBack = k.sph(0.54, mainMat, [0, 1.55, -0.53], [1.18, 0.68, 0.74], [0.35, 0, 0])
    rig.body.add(hoodBack)
    const hoodFold = k.tor(0.49, 0.092, mainMat, [0, 1.6, -0.45], Math.PI * 1.28, [0.55, 0, -Math.PI * 0.14])
    rig.body.add(hoodFold)
    rig.body.add(k.sph(0.32, insideMat, [0, 1.58, -0.4], [1.12, 0.5, 0.45]))

    // Bolso canguru bem assentado fora da barriguinha, com aberturas marcadas
    const pZ = bodyRadiusAt(0, 0.8) + 0.045
    rig.body.add(k.box(0.46, 0.22, 0.08, ribMat, [0, 0.8, pZ], 0.04, [0.1, 0, 0]))
    for (const sx of [-1, 1]) {
      rig.body.add(k.box(0.036, 0.16, 0.045, insideMat, [sx * 0.215, 0.8, pZ - 0.015], 0.015, [0.1, 0, sx * 0.22]))
    }

    // Cordinhas com pontinhas na frente
    for (const sx of [-1, 1]) {
      const pTop = bodyPoint(sx * 0.14, 1.4, 0.05)
      const pMid = bodyPoint(sx * 0.17, 1.25, 0.054)
      const pEnd = bodyPoint(sx * 0.18, 1.1, 0.054)
      rig.body.add(k.tube([pTop, pMid, pEnd], 0.02, stringMat, 16))
      rig.body.add(k.cap(0.025, 0.034, stringMat, [pEnd[0], pEnd[1] - 0.015, pEnd[2]]))
    }
  },

  /** 🛟 Boia de Patinho — boia plástica brilhante em volta da cintura com cabecinha de pato. */
  duckring: ({ k, rig, color }) => {
    const plastic = k.std(color, { rough: 0.14, metal: 0.06 })
    const beakMat = k.std('#f97316', { rough: 0.18 })
    const eyeMat = k.std('#0f172a', { rough: 0.08 })
    const whiteMat = k.basic('#ffffff')

    const ring = k.tor(0.71, 0.185, plastic, [0, 0.65, 0.02], Math.PI * 2, [Math.PI / 2, 0, 0])
    ring.scale.set(1.04, 0.98, 0.88)
    rig.body.add(ring)

    // Pescoço e cabecinha do pato na frente + topetinho fofo
    rig.body.add(k.cyl(0.11, 0.15, 0.2, plastic, [0, 0.81, 0.72], 24, [0.18, 0, 0]))
    rig.body.add(k.sph(0.185, plastic, [0, 0.96, 0.75], [1.02, 0.96, 1.04]))
    rig.body.add(k.sph(0.055, plastic, [0, 1.14, 0.73], [0.8, 1.1, 1.3], [-0.35, 0, 0]))

    // Bico laranja largo
    const darkBeakMat = k.std(shade('#f97316', -0.14), { rough: 0.22 })
    rig.body.add(k.sph(1, beakMat, [0, 0.92, 0.94], [0.135, 0.058, 0.125]))
    rig.body.add(k.sph(1, darkBeakMat, [0, 0.895, 0.92], [0.115, 0.032, 0.105]))

    // Olhinhos brilhantes
    for (const sx of [-1, 1]) {
      rig.body.add(k.sph(0.034, eyeMat, [sx * 0.088, 1.0, 0.89]))
      rig.body.add(k.sph(0.012, whiteMat, [sx * 0.098, 1.012, 0.918]))
    }

    // Asinhas laterais e rabinho arrebitado atrás da boia
    for (const sx of [-1, 1]) {
      rig.body.add(k.sph(0.12, plastic, [sx * 0.92, 0.68, -0.05], [0.55, 0.82, 1.28], [0.15, 0, sx * -0.25]))
    }
    rig.body.add(k.cone(0.125, 0.26, plastic, [0, 0.77, -0.89], 20, [-0.9, 0, 0]))
  },

  /** 🥼 Jaleco de Cientista — branco longo até as coxas, lapelas e bolsos com canetas. */
  labcoat: ({ k, rig, color }) => {
    const coatMat = k.std(color, { rough: 0.44, side: THREE.DoubleSide })
    const innerShirtMat = k.std('#38bdf8', { rough: 0.56 })
    const buttonMat = k.std('#334155', { rough: 0.3 })
    const pocketMat = k.std(shade(color, -0.1), { rough: 0.5 })
    const trimMat = k.std(shade(color, -0.24), { rough: 0.5 })

    rig.body.add(torsoMesh(k, innerShirtMat, { yTop: 1.56, yBot: 0.54, pad: 0.028 }))

    rig.body.add(
      torsoMesh(k, coatMat, {
        yTop: 1.56,
        yBot: 0.34,
        padBot: 0.072,
        padTop: 0.044,
        padFn: (_u, v) => 0.072 * (1 - v) + 0.044 * v,
        thetaGapFn: v => (v > 0.78 ? 0.21 + (v - 0.78) * 1.15 : 0.19 + (1 - v) * 0.06),
        lipBot: 0,
        lipTop: 0,
      })
    )

    addSleeves(k, rig, k.std(color, { rough: 0.44 }), {
      kind: 'long',
      r: 0.202,
      cuffMat: k.std(shade(color, -0.1), { rough: 0.5 }),
    })

    // Gola e lapelas nítidas
    rig.body.add(k.tor(0.455, 0.045, coatMat, [0, 1.47, 0.01], Math.PI * 1.45, [Math.PI / 2 + 0.18, 0, Math.PI * 0.775]))
    for (const sx of [-1, 1]) {
      const lapel = k.box(0.125, 0.33, 0.036, coatMat, [sx * 0.15, 1.27, 0.51], 0.015, [-0.24, sx * 0.22, sx * -0.24])
      rig.body.add(lapel)
    }

    // Dois bolsos inferiores com borda nítida
    for (const sx of [-1, 1]) {
      const pPos = bodyPoint(sx * 0.46, 0.68, 0.064)
      rig.body.add(k.box(0.19, 0.18, 0.036, pocketMat, pPos, 0.016, [0.1, sx * 0.45, 0]))
      rig.body.add(k.box(0.195, 0.025, 0.042, trimMat, [pPos[0], pPos[1] + 0.078, pPos[2] + 0.005], 0.008, [0.1, sx * 0.45, 0]))
    }

    // Bolso do peito com canetinhas coloridas bem visíveis
    const chestPPos = bodyPoint(0.44, 1.15, 0.05)
    rig.body.add(k.box(0.145, 0.14, 0.034, pocketMat, chestPPos, 0.014, [-0.14, 0.42, 0]))
    rig.body.add(k.box(0.15, 0.024, 0.04, trimMat, [chestPPos[0], chestPPos[1] + 0.06, chestPPos[2] + 0.008], 0.006, [-0.14, 0.42, 0]))
    rig.body.add(k.cyl(0.02, 0.02, 0.14, k.std('#ef4444', { rough: 0.25 }), [chestPPos[0] - 0.022, chestPPos[1] + 0.09, chestPPos[2] + 0.004], 12, [-0.14, 0, 0.12]))
    rig.body.add(k.cyl(0.02, 0.02, 0.15, k.std('#2563eb', { rough: 0.25 }), [chestPPos[0] + 0.022, chestPPos[1] + 0.095, chestPPos[2] + 0.01], 12, [-0.14, 0, -0.06]))

    // Botões nítidos sobre a aba do jaleco
    for (const by of [1.06, 0.88, 0.7]) {
      rig.body.add(k.sph(0.03, buttonMat, bodyPoint(0.28, by, 0.068), [1, 1, 0.55]))
    }
  },

  /** 👗 Vestido de Festa — corpete, saia rodada com camadas (sem vazar barriguinha!), laço e mangas bufantes. */
  dress: ({ k, rig, color }) => {
    const mainMat = k.std(color, { rough: 0.36 })
    const lightMat = k.std(shade(color, 0.18), { rough: 0.44 })
    const sashMat = k.std(shade(color, -0.2), { rough: 0.3 })
    const trimMat = k.std(mix(color, '#ffffff', 0.65), { rough: 0.38 })

    // Corpete + decote com babado + mangas bufantes
    rig.body.add(torsoMesh(k, mainMat, { yTop: 1.56, yBot: 0.82, pad: 0.034 }))
    addNeckCollar(k, rig, trimMat, 1.44, 0.445, 0.038, 0.22)
    addSleeves(k, rig, mainMat, { kind: 'puff', r: 0.192, cuffMat: trimMat })

    // Saiote inferior rodado seguindo a silhueta real (zero vazamento da barriga)
    rig.body.add(
      torsoMesh(k, lightMat, {
        yTop: 0.72,
        yBot: 0.34,
        padFn: (_u, v) => 0.06 + (1 - v) * 0.26,
        lipBot: 0.14,
        lipTop: 0,
      })
    )

    // Saia rodada principal em sino por cima do saiote
    rig.body.add(
      torsoMesh(k, mainMat, {
        yTop: 0.88,
        yBot: 0.45,
        padFn: (_u, v) => 0.044 + (1 - v) * 0.23,
        lipBot: 0.12,
        lipTop: 0.02,
      })
    )

    // Faixa na cintura seguindo exatamente o contorno + laço destacado na frente
    const beltPts: V3[] = []
    for (let i = 0; i <= 32; i++) {
      beltPts.push(bodyPoint((i / 32) * Math.PI * 2, 0.86, 0.048))
    }
    rig.body.add(k.tube(beltPts, 0.032, sashMat, 36))
    const bow = buildBow(k, sashMat, 1.15)
    bow.position.set(...frontSurfaceAt(0.86, 0.072))
    rig.body.add(bow)
  },

  /** 🧊 Casaco de Inverno — gomos acolchoados (toros empilhados), gola felpuda e zíper. */
  puffer: ({ k, rig, color }) => {
    const nylonMat = k.std(color, { rough: 0.34, metal: 0.05 })
    const innerMat = k.std(shade(color, -0.14), { rough: 0.45 })
    const fluffMat = k.std('#f8fafc', { rough: 0.88 })
    const zipMat = k.metal('#cbd5e1', 0.25)

    rig.body.add(torsoMesh(k, innerMat, { yTop: 1.54, yBot: 0.6, pad: 0.032 }))

    for (const [py, tube] of [
      [1.33, 0.092],
      [1.14, 0.1],
      [0.93, 0.105],
      [0.72, 0.098],
    ] as const) {
      const rx = bodyRadiusAt(Math.PI / 2, py)
      const zFront = bodyRadiusAt(0, py)
      const zBack = bodyRadiusAt(Math.PI, py)
      const R = rx - tube * 0.42
      const ring = k.tor(R, tube, nylonMat, [0, py, (zFront - zBack) * 0.5], Math.PI * 2, [Math.PI / 2, 0, 0])
      ring.scale.set(1.03, ((zFront + zBack) * 0.5 - tube * 0.42) / R, 1)
      rig.body.add(ring)
    }

    addNeckCollar(k, rig, fluffMat, 1.445, 0.47, 0.092, 0.18)

    const zPts: V3[] = [0.66, 0.84, 1.02, 1.2, 1.38].map(y => frontSurfaceAt(y, 0.088))
    rig.body.add(k.tube(zPts, 0.02, zipMat, 20))
    rig.body.add(k.box(0.038, 0.075, 0.022, zipMat, frontSurfaceAt(1.32, 0.108), 0.01, [-0.15, 0, 0]))

    for (const arm of [rig.armL, rig.armR]) {
      arm.add(k.cyl(0.194, 0.19, 0.35, innerMat, [0, -0.175, 0]))
      arm.add(k.sph(0.218, nylonMat, [0, -0.02, 0]))
      for (const ay of [-0.13, -0.25]) {
        arm.add(k.tor(0.148, 0.084, nylonMat, [0, ay, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
      }
      arm.add(k.tor(0.188, 0.035, innerMat, [0, -0.35, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
    }
  },

  /** 🤵 Terno Elegante — paletó abotoado, camisa branca em V, lapelas, botões e lencinho. */
  suit: ({ k, rig, color }) => {
    const suitMat = k.std(color, { rough: 0.48, side: THREE.DoubleSide })
    const lapelMat = k.std(shade(color, -0.08), { rough: 0.34 })
    const shirtMat = k.std('#f8fafc', { rough: 0.48 })
    const btnMat = k.metal('#cbd5e1', 0.32)

    // Camisa branca por baixo (cobre até a barra para não aparecer pelo na fenda)
    rig.body.add(torsoMesh(k, shirtMat, { yTop: 1.56, yBot: 0.45, pad: 0.028 }))

    // Paletó fechado na região dos botões (y∈0.76..1.03) com V no peito e fenda embaixo
    rig.body.add(
      torsoMesh(k, suitMat, {
        yTop: 1.56,
        yBot: 0.46,
        padBot: 0.056,
        padTop: 0.042,
        padFn: (_u, v) => 0.056 * (1 - v) + 0.042 * v,
        thetaGapFn: (_v, y) => {
          if (y > 1.03) return 0.002 + ((y - 1.03) / 0.53) * 0.42
          if (y < 0.76) return 0.002 + ((0.76 - y) / 0.3) * 0.14
          return 0.002
        },
        lipBot: 0,
        lipTop: 0,
      })
    )

    addSleeves(k, rig, k.std(color, { rough: 0.48 }), {
      kind: 'long',
      r: 0.202,
      cuffMat: shirtMat,
    })

    // Gola e lapelas amplas emoldurando o V branco
    rig.body.add(k.tor(0.455, 0.042, lapelMat, [0, 1.46, 0.015], Math.PI * 1.38, [Math.PI / 2 + 0.2, 0, Math.PI * 0.81]))
    for (const sx of [-1, 1]) {
      const lapel = k.box(0.135, 0.36, 0.036, lapelMat, [sx * 0.14, 1.24, 0.532], 0.014, [-0.2, sx * 0.22, sx * -0.34])
      rig.body.add(lapel)
    }

    for (const by of [0.99, 0.83]) {
      rig.body.add(k.sph(0.028, btnMat, frontSurfaceAt(by, 0.056), [1, 1, 0.5]))
    }

    // Bolso esquerdo com lencinho branco elegante de duas pontas
    const pocketPos = bodyPoint(0.45, 1.18, 0.05)
    rig.body.add(k.box(0.155, 0.036, 0.028, lapelMat, pocketPos, 0.008, [-0.14, 0.42, 0]))
    rig.body.add(k.cone(0.055, 0.1, shirtMat, [pocketPos[0] - 0.022, pocketPos[1] + 0.048, pocketPos[2] + 0.002], 4, [-0.14, 0.42, 0.2]))
    rig.body.add(k.cone(0.05, 0.085, shirtMat, [pocketPos[0] + 0.024, pocketPos[1] + 0.04, pocketPos[2] - 0.006], 4, [-0.14, 0.42, -0.22]))
  },

  /** 🦸 Uniforme de Herói — collant, emblema brilhante, cinto amarelo, luvas e botas. */
  hero: ({ k, rig, color }) => {
    const accentHex = contrastAccent(color)
    const suitMat = k.std(color, { rough: 0.4 })
    const accentMat = k.std(accentHex, { rough: 0.38 })
    const beltMat = k.std('#facc15', { rough: 0.32 })
    const glowGold = k.std('#facc15', { rough: 0.22, emissive: '#f59e0b', emissiveIntensity: 0.45 })

    rig.body.add(torsoMesh(k, suitMat, { yTop: 1.56, yBot: 0.34, pad: 0.03 }))
    addNeckCollar(k, rig, accentMat, 1.445, 0.445, 0.034, 0.22)

    addSleeves(k, rig, suitMat, {
      kind: 'long',
      gloveMat: accentMat,
      gloveCuffMat: beltMat,
    })
    addLegGarment(k, rig, suitMat, {
      yBot: -0.24,
      bootMat: accentMat,
      bootCuffMat: beltMat,
      soleMat: k.std('#1e293b', { rough: 0.7 }),
    })

    const belt = k.tor(0.615, 0.045, beltMat, [0, 0.76, 0.025], Math.PI * 2, [Math.PI / 2, 0, 0])
    belt.scale.set(1.03, 0.96, 1)
    rig.body.add(belt)
    rig.body.add(k.box(0.14, 0.1, 0.045, glowGold, frontSurfaceAt(0.76, 0.072), 0.02))

    const chestPos = frontSurfaceAt(1.17, 0.038)
    rig.body.add(k.cyl(0.165, 0.165, 0.026, accentMat, chestPos, 32, [Math.PI / 2 - 0.16, 0, 0]))
    const star = k.extrude(k.starShape(0.135, 0.058, 5), 0.032, glowGold, [chestPos[0], chestPos[1] + 0.005, chestPos[2] + 0.015], 0.01, [-0.16, 0, 0])
    rig.body.add(star)
  },

  /** ⚔️ Armadura Dourada — peitoral metálico, ombreiras grandes, cinto e saiote de placas. */
  armor: ({ k, rig, color }) => {
    const goldMat = k.metal(color, 0.28)
    const trimMat = k.metal(shade(color, -0.18), 0.34)
    const underMat = k.std('#334155', { rough: 0.72 })
    const leatherMat = k.std('#5c2d16', { rough: 0.62 })
    const gemMat = k.glow('#38bdf8', 1.35, { rough: 0.18 })

    rig.body.add(torsoMesh(k, underMat, { yTop: 1.56, yBot: 0.44, pad: 0.026 }))
    rig.body.add(torsoMesh(k, goldMat, { yTop: 1.55, yBot: 0.74, pad: 0.042 }))
    addNeckCollar(k, rig, trimMat, 1.445, 0.46, 0.045, 0.2)

    const gemPos = frontSurfaceAt(1.19, 0.052)
    rig.body.add(k.cyl(0.13, 0.145, 0.035, trimMat, gemPos, 8, [Math.PI / 2 - 0.16, 0, 0]))
    rig.body.add(k.sph(0.082, gemMat, [gemPos[0], gemPos[1] + 0.004, gemPos[2] + 0.016], [1, 1.12, 0.65]))

    for (const [arm, sx] of [
      [rig.armL, -1],
      [rig.armR, 1],
    ] as const) {
      arm.add(k.sph(0.222, goldMat, [0, 0, 0], [1.05, 1.02, 1.05]))
      arm.add(k.cyl(0.188, 0.188, 0.36, underMat, [0, -0.18, 0]))
      arm.add(k.dome(0.265, goldMat, [sx * 0.03, 0.015, 0], [1.05, 0.92, 1.08], [0, 0, sx * -0.25]))
      arm.add(k.tor(0.24, 0.028, trimMat, [sx * 0.02, -0.015, 0], Math.PI * 2, [Math.PI / 2, sx * -0.25, 0]))
      arm.add(k.cyl(0.205, 0.2, 0.14, goldMat, [0, -0.29, 0]))
    }

    const belt = k.tor(0.625, 0.048, leatherMat, [0, 0.72, 0.025], Math.PI * 2, [Math.PI / 2, 0, 0])
    belt.scale.set(1.03, 0.96, 1)
    rig.body.add(belt)
    rig.body.add(k.box(0.15, 0.11, 0.05, goldMat, frontSurfaceAt(0.72, 0.075), 0.02))

    // Saiote de 10 placas douradas inclinadas para fora ao redor dos quadris
    const nPlates = 10
    for (let i = 0; i < nPlates; i++) {
      const a = (i / nPlates) * Math.PI * 2
      const p = bodyPoint(a, 0.56, 0.072)
      const plate = k.box(0.22, 0.24, 0.044, goldMat, p, 0.022)
      plate.rotation.set(0, a, 0)
      plate.rotateX(-0.14)
      rig.body.add(plate)
    }
  },

  /** 🧑‍🚀 Traje Espacial — macacão acolchoado, painel com luzes animadas, luvas e botas. */
  astronaut: ({ k, rig, color }) => {
    const suitMat = k.std(color, { rough: 0.42 })
    const stripeMat = k.std('#f97316', { rough: 0.38 })
    const navyMat = k.std('#1e3a8a', { rough: 0.45 })
    const ringMat = k.metal('#94a3b8', 0.28)
    const bootMat = k.std('#cbd5e1', { rough: 0.45 })
    const soleMat = k.std('#334155', { rough: 0.75 })

    rig.body.add(torsoMesh(k, suitMat, { yTop: 1.56, yBot: 0.34, pad: 0.04 }))
    addNeckCollar(k, rig, ringMat, 1.46, 0.455, 0.055, 0.14)

    const waistBelt = k.tor(0.625, 0.042, navyMat, [0, 0.75, 0.025], Math.PI * 2, [Math.PI / 2, 0, 0])
    waistBelt.scale.set(1.03, 0.96, 1)
    rig.body.add(waistBelt)
    rig.body.add(k.box(0.14, 0.095, 0.048, ringMat, frontSurfaceAt(0.75, 0.068), 0.018))
    for (const sx of [-1, 1]) {
      const pts: V3[] = [1.44, 1.25, 1.0, 0.77].map(y => bodyPoint(sx * 0.42, y, 0.046))
      rig.body.add(k.tube(pts, 0.026, stripeMat, 16))
    }

    addSleeves(k, rig, suitMat, {
      kind: 'long',
      r: 0.205,
      stripeMat,
      gloveMat: bootMat,
      gloveCuffMat: ringMat,
    })
    rig.armL.add(k.box(0.022, 0.085, 0.11, navyMat, [-0.202, -0.14, 0], 0.008))
    rig.armL.add(k.box(0.024, 0.03, 0.09, stripeMat, [-0.206, -0.14, 0], 0.006))

    addLegGarment(k, rig, suitMat, {
      yBot: -0.24,
      r: LEG.r + 0.038,
      bootMat,
      bootCuffMat: stripeMat,
      soleMat,
    })

    const panelPos = frontSurfaceAt(1.14, 0.058)
    const panel = k.group(panelPos, [-0.14, 0, 0])
    panel.add(k.box(0.38, 0.26, 0.09, bootMat, [0, 0, 0], 0.03))
    panel.add(k.box(0.3, 0.155, 0.025, k.std('#0f172a', { rough: 0.22 }), [0, 0.022, 0.044], 0.012))

    const leds = [
      { x: -0.085, c: '#22c55e', speed: 4.0, phase: 0.0 },
      { x: 0.0, c: '#38bdf8', speed: 5.5, phase: 1.7 },
      { x: 0.085, c: '#f97316', speed: 3.2, phase: 3.1 },
    ].map(spec => {
      const mat = k.glow(spec.c, 1.35, { rough: 0.2 })
      panel.add(k.sph(0.032, mat, [spec.x, 0.022, 0.058]))
      return { mat, speed: spec.speed, phase: spec.phase }
    })
    panel.add(k.box(0.08, 0.036, 0.026, stripeMat, [-0.075, -0.074, 0.044], 0.01))
    panel.add(k.box(0.08, 0.036, 0.026, navyMat, [0.075, -0.074, 0.044], 0.01))

    k.onFrame(t => {
      for (const led of leds) {
        led.mat.emissiveIntensity = 0.4 + 1.6 * (0.5 + 0.5 * Math.sin(t * led.speed + led.phase))
      }
    })
    rig.body.add(panel)
  },
}

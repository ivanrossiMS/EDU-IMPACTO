import * as THREE from 'three'
import { col, mix, shade, type Kit, type V3 } from '../kit'
import type { CapyRig, PartBuilders } from '../types'

const _invArm = new THREE.Quaternion()
const _euler = new THREE.Euler()
const _qExtra = new THREE.Quaternion()

/**
 * Anexa um item à patinha (`rig.handR`) mantendo-o sempre orientado para fora e para a frente,
 * sem atravessar a cabeça em poses elevadas (`wave`, `cheer`, `dance`) e preservando o balanço da mão.
 * Função pura de `t` (depende apenas de `t` e da rotação atual de `rig.armR`).
 */
function attachHeld(
  k: Kit,
  rig: CapyRig,
  item: THREE.Object3D,
  opts: { rx?: number; ry?: number; rz?: number; waveScale?: number; sway?: number } = {}
): void {
  const rx = opts.rx ?? 0.44
  const ry = opts.ry ?? 0
  const rz = opts.rz ?? -0.24
  const waveScale = opts.waveScale ?? 0.22
  const sway = opts.sway ?? 0

  const apply = (t: number) => {
    _invArm.copy(rig.armR.quaternion).invert()
    const armZ = rig.armR.rotation.z
    // quando o braço sobe (wave/cheer), inclina levemente para fora (+X) e acompanha o aceno
    const raised = Math.max(0, armZ - 0.35)
    const outTilt = -Math.min(0.18, raised * 0.11) - Math.max(0, raised - 1.5) * waveScale
    const fwdTilt = Math.min(0.14, raised * 0.08)

    _euler.set(rx + fwdTilt, ry, rz + outTilt)
    _qExtra.setFromEuler(_euler)
    item.quaternion.copy(_invArm).multiply(_qExtra)

    if (sway > 0) {
      _euler.set(Math.cos(t * 1.6) * sway * 0.6, 0, Math.sin(t * 2.1) * sway)
      _qExtra.setFromEuler(_euler)
      item.quaternion.multiply(_qExtra)
    }
  }

  rig.handR.add(item)
  apply(0)
  k.onFrame(t => apply(t))
}

/** Cria textura em espiral de pirulito. */
function makeLollipopTex(k: Kit, hex: string): THREE.CanvasTexture {
  return k.canvasTex(`hand:lollipop:${hex}`, 256, 256, (ctx, w, h) => {
    const cx = w / 2
    const cy = h / 2
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    const accent = '#' + shade(hex, 0.16).getHexString()
    const warm = '#fde047'
    const colors = [hex, '#ffffff', accent, warm]

    const maxR = w * 0.56
    const turns = 3.2
    const bands = 4
    for (let r = maxR; r > 2; r -= 2) {
      const frac = r / maxR
      for (let b = 0; b < bands; b++) {
        const a0 = frac * Math.PI * 2 * turns + (b * Math.PI * 2) / bands
        const a1 = a0 + (Math.PI * 2) / bands + 0.08
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.arc(cx, cy, r, a0, a1)
        ctx.closePath()
        ctx.fillStyle = colors[b % colors.length]
        ctx.fill()
      }
    }
  })
}

/** Cria textura quadriculada de casquinha waffle. */
function makeWaffleTex(k: Kit): THREE.CanvasTexture {
  return k.canvasTex('hand:waffle', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#dfa04b'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#a8641e'
    ctx.lineWidth = 4
    const step = 22
    for (let i = -h; i < w + h; i += step) {
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(i + h, h)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(i, h)
      ctx.lineTo(i + h, 0)
      ctx.stroke()
    }
  })
}

/** Cria textura da tela de estudos do tablet. */
function makeTabletTex(k: Kit): THREE.CanvasTexture {
  return k.canvasTex('hand:tablet', 256, 320, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h)
    bg.addColorStop(0, '#1e1b4b')
    bg.addColorStop(1, '#0f172a')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)

    ctx.fillStyle = '#312e81'
    ctx.fillRect(16, 16, w - 32, 34)
    ctx.fillStyle = '#38bdf8'
    ctx.beginPath()
    ctx.arc(36, 33, 9, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#e0e7ff'
    ctx.fillRect(54, 27, 110, 12)

    ctx.fillStyle = '#1e293b'
    ctx.fillRect(16, 66, w - 32, 134)
    const bars = [
      { h: 46, c: '#38bdf8' },
      { h: 72, c: '#a855f7' },
      { h: 60, c: '#22c55e' },
      { h: 95, c: '#facc15' },
    ]
    bars.forEach((b, i) => {
      ctx.fillStyle = b.c
      ctx.fillRect(34 + i * 50, 184 - b.h, 30, b.h)
    })

    ctx.fillStyle = '#facc15'
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 22 : 10
      const a = (i * Math.PI) / 5 - Math.PI / 2
      const sx = 54 + Math.cos(a) * r
      const sy = 252 + Math.sin(a) * r
      if (i === 0) ctx.moveTo(sx, sy)
      else ctx.lineTo(sx, sy)
    }
    ctx.closePath()
    ctx.fill()

    ctx.fillStyle = '#334155'
    ctx.fillRect(92, 238, 130, 14)
    ctx.fillStyle = '#22c55e'
    ctx.fillRect(92, 238, 102, 14)
    ctx.fillStyle = '#38bdf8'
    ctx.fillRect(92, 262, 84, 10)
  })
}

/** Cria textura de bandeira da vitória com estrela dourada. */
function makeFlagTex(k: Kit, hex: string): THREE.CanvasTexture {
  return k.canvasTex(`hand:flag:${hex}`, 256, 160, (ctx, w, h) => {
    ctx.fillStyle = hex
    ctx.fillRect(0, 0, w, h)

    ctx.fillStyle = '#' + shade(hex, -0.14).getHexString()
    ctx.fillRect(0, h * 0.72, w, h * 0.28)
    ctx.fillStyle = '#fde047'
    ctx.fillRect(0, h * 0.68, w, 6)

    const cx = w * 0.48
    const cy = h * 0.4
    ctx.fillStyle = '#facc15'
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 38 : 16
      const a = (i * Math.PI) / 5 - Math.PI / 2
      const x = cx + Math.cos(a) * r
      const y = cy + Math.sin(a) * r
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
    ctx.fill()
  })
}

/** Cria textura metálica quadriculada da grade do microfone. */
function makeMicMeshTex(k: Kit): THREE.CanvasTexture {
  return k.canvasTex('hand:micgrid', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#e2e8f0'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#64748b'
    ctx.lineWidth = 3
    for (let i = -h; i < w + h; i += 12) {
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(i + h, h)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(i, h)
      ctx.lineTo(i + h, 0)
      ctx.stroke()
    }
  })
}

/**
 * Itens de patinha (`slot: 'hand'`).
 * Anexados a `rig.handR` (origem = centro da patinha, r ≈ 0.165).
 */
export const HAND: PartBuilders = {
  /** ✏️ Lápis Gigante — lápis hexagonal com ponta de madeira, grafite, ferrule e borracha rosa. */
  pencil: ({ k, rig, color }) => {
    const bodyMat = k.std(color, { rough: 0.42, flat: true })
    const woodMat = k.std('#ecc896', { rough: 0.65, flat: true })
    const graphiteMat = k.std('#1e293b', { rough: 0.3 })
    const ferruleMat = k.metal('#cbd5e1', 0.25)
    const eraserMat = k.std('#f472b6', { rough: 0.68 })

    const g = k.group()
    g.add(k.cyl(0.074, 0.074, 0.64, bodyMat, [0, 0.22, 0], 6))
    g.add(k.cone(0.074, 0.19, woodMat, [0, 0.635, 0], 6))
    g.add(k.cone(0.028, 0.076, graphiteMat, [0, 0.7, 0], 12))
    g.add(k.cyl(0.076, 0.076, 0.1, ferruleMat, [0, -0.14, 0], 20))
    g.add(k.tor(0.074, 0.012, ferruleMat, [0, -0.1, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
    g.add(k.tor(0.074, 0.012, ferruleMat, [0, -0.18, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
    g.add(k.cap(0.068, 0.065, eraserMat, [0, -0.235, 0]))

    attachHeld(k, rig, g, { rx: 0.42, rz: -0.28, waveScale: 0.2 })
  },

  /** 📘 Livro de Estudos — livro grosso fechado com capa, lombada, páginas e marcador. */
  book: ({ k, rig, color }) => {
    const coverMat = k.std(color, { rough: 0.48 })
    const spineMat = k.std(shade(color, -0.16), { rough: 0.5 })
    const pagesMat = k.std('#fef9c3', { rough: 0.82 })
    const goldMat = k.metal('#fbbf24', 0.25)
    const ribbonMat = k.std('#ef4444', { rough: 0.55 })

    const g = k.group()
    const holder = k.group([0.11, 0.22, 0.12], [0, -0.14, -0.05])

    holder.add(k.box(0.38, 0.52, 0.024, coverMat, [0.02, 0, 0.064], 0.01))
    holder.add(k.box(0.38, 0.52, 0.024, coverMat, [0.02, 0, -0.064], 0.01))
    holder.add(k.cap(0.076, 0.37, spineMat, [-0.165, 0, 0]))
    holder.add(k.box(0.34, 0.47, 0.105, pagesMat, [0.025, 0, 0], 0.008))
    holder.add(k.box(0.044, 0.15, 0.02, ribbonMat, [0.07, -0.27, 0], 0.006, [0.08, 0, 0.14]))

    holder.add(k.box(0.24, 0.34, 0.02, goldMat, [0.03, 0.01, 0.072], 0.008))
    holder.add(k.box(0.19, 0.29, 0.02, coverMat, [0.03, 0.01, 0.075], 0.006))
    holder.add(k.extrude(k.starShape(0.065, 0.028, 5), 0.022, goldMat, [0.03, 0.03, 0.082], 0.005))

    g.add(holder)
    attachHeld(k, rig, g, { rx: 0.22, rz: -0.2, waveScale: 0.12 })
  },

  /** 🍭 Pirulito — espiral colorida grande num palito branco. */
  lollipop: ({ k, rig, color, hex }) => {
    const tex = makeLollipopTex(k, hex)
    const faceMat = k.std('#ffffff', { map: tex, rough: 0.2 })
    const rimMat = k.std(color, { rough: 0.24 })
    const stickMat = k.std('#f8fafc', { rough: 0.35 })

    const g = k.group()
    g.add(k.cyl(0.025, 0.025, 0.56, stickMat, [0, 0.12, 0], 16))
    g.add(k.tor(0.036, 0.014, k.std('#facc15', { rough: 0.35 }), [0, 0.37, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
    g.add(k.cyl(0.245, 0.245, 0.088, faceMat, [0, 0.61, 0], 32, [Math.PI / 2, 0, 0]))
    g.add(k.tor(0.24, 0.048, rimMat, [0, 0.61, 0]))

    attachHeld(k, rig, g, { rx: 0.36, rz: -0.26, waveScale: 0.18 })
  },

  /** 🍦 Sorvete — casquinha waffle + 3 bolas coloridas + calda + cereja. */
  icecream: ({ k, rig, color }) => {
    const coneMat = k.std('#ffffff', { map: makeWaffleTex(k), rough: 0.68 })
    const rimMat = k.std('#d98a36', { rough: 0.65 })
    const scoopMain = k.std(color, { rough: 0.48 })
    const scoopVanilla = k.std('#fff7e6', { rough: 0.5 })
    const scoopBerry = k.std(
      color.getHSL({ h: 0, s: 0, l: 0 }).h > 0.85 ? '#34d399' : '#fb7185',
      { rough: 0.48 }
    )
    const fudgeMat = k.std('#451a03', { rough: 0.22 })

    const g = k.group()
    g.add(k.cone(0.145, 0.44, coneMat, [0, 0.07, 0], 24, [Math.PI, 0, 0]))
    g.add(k.tor(0.135, 0.025, rimMat, [0, 0.285, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))

    g.add(k.sph(0.14, scoopVanilla, [-0.045, 0.36, 0.025]))
    g.add(k.sph(0.135, scoopBerry, [0.055, 0.41, -0.02]))
    g.add(k.sph(0.145, scoopMain, [0, 0.55, 0]))

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      g.add(k.sph(0.048, i % 2 === 0 ? scoopVanilla : scoopBerry, [Math.cos(a) * 0.115, 0.31, Math.sin(a) * 0.115]))
    }

    g.add(k.dome(1, fudgeMat, [0, 0.57, 0], [0.138, 0.13, 0.138]))
    g.add(k.sph(0.048, k.std('#ef4444', { rough: 0.2 }), [0, 0.72, 0.01]))
    g.add(k.cyl(0.011, 0.011, 0.07, k.std('#16a34a'), [0.015, 0.77, 0.01], 8, [0, 0, -0.3]))

    attachHeld(k, rig, g, { rx: 0.3, rz: -0.24, waveScale: 0.12 })
  },

  /** 🎈 Balão — balão de festa flutuando acima da patinha preso por cordinha; balança suavemente. */
  balloon: ({ k, rig, color }) => {
    const balloonMat = k.std(color, { rough: 0.16, metal: 0.04 })
    const stringMat = k.std('#f8fafc', { rough: 0.65 })
    const shineMat = k.basic('#ffffff', 0.55)

    const g = k.group()
    const tipPos: V3 = [0.34, 0.68, 0.12]
    g.add(
      k.tube(
        [
          [0, 0, 0],
          [0.1, 0.21, 0.04],
          [0.26, 0.44, 0.09],
          tipPos,
        ],
        0.018,
        stringMat,
        28
      )
    )
    g.add(k.tor(0.035, 0.014, stringMat, [0, 0, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))

    const profile: Array<[number, number]> = [
      [0.0, 0.0],
      [0.04, 0.025],
      [0.02, 0.045],
      [0.12, 0.11],
      [0.23, 0.24],
      [0.26, 0.36],
      [0.22, 0.48],
      [0.12, 0.56],
      [0.0, 0.58],
    ]
    g.add(k.lathe(profile, balloonMat, [tipPos[0], tipPos[1] - 0.02, tipPos[2]], 32))
    const shine = k.sph(1, shineMat, [tipPos[0] - 0.11, tipPos[1] + 0.37, tipPos[2] + 0.17], [0.048, 0.082, 0.025], [-0.35, -0.45, 0.3])
    shine.renderOrder = 2
    g.add(shine)

    attachHeld(k, rig, g, { rx: 0, rz: 0, waveScale: 0, sway: 0.09 })
  },

  /** 🔍 Lupa de Detetive — cabo de madeira, aro metálico grosso e lente de vidro. */
  magnifier: ({ k, rig, color }) => {
    const handleMat = k.std(color, { rough: 0.45 })
    const brassMat = k.metal('#fbbf24', 0.22)
    const trimMat = k.metal('#fde68a', 0.18)
    const lensMat = k.glass('#bae6fd', 0.45)

    const g = k.group()
    g.add(k.cap(0.046, 0.34, handleMat, [0, 0.04, 0]))
    g.add(k.sph(0.056, brassMat, [0, -0.15, 0]))
    g.add(k.cyl(0.054, 0.046, 0.08, brassMat, [0, 0.26, 0], 20))

    const centerY = 0.53
    g.add(k.tor(0.23, 0.044, brassMat, [0, centerY, 0]))
    g.add(k.tor(0.23, 0.024, trimMat, [0, centerY, 0.028]))
    const lens = k.sph(0.215, lensMat, [0, centerY, 0], [1, 1, 0.16])
    lens.renderOrder = 2
    g.add(lens)

    const glare = k.box(0.04, 0.17, 0.015, k.basic('#ffffff', 0.58), [-0.075, centerY + 0.04, 0.036], 0.006, [0, 0, -0.55])
    glare.renderOrder = 3
    g.add(glare)

    attachHeld(k, rig, g, { rx: 0.38, rz: -0.26, waveScale: 0.18 })
  },

  /** 📱 Tablet de Estudos — tablet fino com tela emissiva mostrando gráfico e ícone de estudo. */
  tablet: ({ k, rig, color }) => {
    const bodyMat = k.std(color, { rough: 0.35, metal: 0.35 })
    const rimMat = k.std(shade(color, 0.18), { rough: 0.3, metal: 0.4 })
    const tex = makeTabletTex(k)
    const screenMat = k.std('#ffffff', { map: tex, rough: 0.18 })
    screenMat.emissiveMap = tex
    screenMat.emissive = col('#ffffff')
    screenMat.emissiveIntensity = 0.78

    const g = k.group()
    const holder = k.group([0.12, 0.22, 0.13], [-0.1, -0.14, -0.04])
    holder.add(k.box(0.45, 0.58, 0.046, bodyMat, [0, 0, 0], 0.02))
    holder.add(k.box(0.42, 0.55, 0.048, rimMat, [0, 0, -0.003], 0.016))
    holder.add(k.plane(0.38, 0.49, screenMat, [0, 0.01, 0.026]))
    holder.add(k.cyl(0.02, 0.02, 0.01, rimMat, [0, -0.26, 0.023], 16, [Math.PI / 2, 0, 0]))
    holder.add(k.cyl(0.028, 0.028, 0.014, k.metal('#64748b', 0.25), [-0.13, 0.2, -0.026], 16, [Math.PI / 2, 0, 0]))

    g.add(holder)
    attachHeld(k, rig, g, { rx: 0.2, rz: -0.18, waveScale: 0.1 })
  },

  /** ☂️ Guarda-chuva — aberto, calota colorida com gomos, varetas e cabo curvo. */
  umbrella: ({ k, rig, color }) => {
    const l = color.getHSL({ h: 0, s: 0, l: 0 }).l
    const altColor = l > 0.78 ? shade(color, -0.16) : mix(color, '#ffffff', 0.68)
    const goreMatA = k.std(color, { rough: 0.4, side: THREE.DoubleSide })
    const goreMatB = k.std(altColor, { rough: 0.4, side: THREE.DoubleSide })
    const metalMat = k.metal('#94a3b8', 0.28)
    const handleMat = k.std('#92400e', { rough: 0.45 })

    const gores = 8
    const radius = 0.44
    const goreGeo = new THREE.SphereGeometry(radius, 5, 10, 0, (Math.PI * 2) / gores, 0, Math.PI * 0.45)
    goreGeo.scale(1, 0.62, 1)
    k.disposables.push(goreGeo)

    const g = k.group()
    const canopyY = 0.88

    g.add(k.cyl(0.022, 0.022, 1.02, metalMat, [0, 0.43, 0], 14))
    g.add(k.cone(0.028, 0.11, metalMat, [0, 0.98, 0], 12))

    g.add(
      k.tube(
        [
          [0, -0.06, 0],
          [0, -0.19, 0],
          [0.05, -0.25, 0],
          [0.12, -0.23, 0],
          [0.14, -0.16, 0],
        ],
        0.028,
        handleMat,
        24
      )
    )

    const hubY = canopyY - 0.17
    g.add(k.cyl(0.036, 0.036, 0.05, metalMat, [0, hubY, 0], 14))
    const rimR = radius * Math.sin(Math.PI * 0.45)
    const rimY = canopyY + radius * 0.62 * Math.cos(Math.PI * 0.45)

    for (let i = 0; i < gores; i++) {
      const a = (i / gores) * Math.PI * 2
      const wedge = new THREE.Mesh(goreGeo, i % 2 === 0 ? goreMatA : goreMatB)
      wedge.position.set(0, canopyY, 0)
      wedge.rotation.y = a
      wedge.castShadow = true
      wedge.receiveShadow = true
      g.add(wedge)

      const rx = Math.cos(a) * rimR
      const rz = -Math.sin(a) * rimR
      g.add(k.tube([[0, hubY, 0], [rx * 0.96, rimY, rz * 0.96]], 0.011, metalMat, 6))
      g.add(k.sph(0.021, metalMat, [rx, rimY, rz]))
    }

    attachHeld(k, rig, g, { rx: 0.24, rz: -0.32, waveScale: 0.06 })
  },

  /** 🎤 Microfone — cabeça esférica com grade metálica, corpo colorido e anel/botão LED. */
  mic: ({ k, rig, color }) => {
    const bodyMat = k.std(color, { rough: 0.28, metal: 0.15 })
    const darkMat = k.std('#1e293b', { rough: 0.4 })
    const meshMat = k.metal('#f1f5f9', 0.3)
    meshMat.map = makeMicMeshTex(k)
    const chromeMat = k.metal('#94a3b8', 0.2)
    const ledMat = k.glow('#22d3ee', 2.0)

    const g = k.group()
    g.add(k.cyl(0.064, 0.04, 0.52, bodyMat, [0, 0.1, 0], 24))
    g.add(k.sph(0.04, chromeMat, [0, -0.16, 0]))
    g.add(k.cyl(0.076, 0.065, 0.065, darkMat, [0, 0.35, 0], 24))
    g.add(k.tor(0.068, 0.016, ledMat, [0, 0.3, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
    g.add(k.sph(0.021, k.glow('#4ade80', 1.9), [0, 0.16, 0.06]))
    g.add(k.sph(0.142, meshMat, [0, 0.49, 0]))
    g.add(k.tor(0.142, 0.016, chromeMat, [0, 0.49, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))

    attachHeld(k, rig, g, { rx: 0.42, rz: -0.26, waveScale: 0.16 })
  },

  /** 🚩 Bandeira da Vitória — mastro + bandeira segmentada ondulando via função pura de t. */
  flag: ({ k, rig, color, hex }) => {
    const poleMat = k.metal('#cbd5e1', 0.25)
    const goldMat = k.metal('#fbbf24', 0.2)
    const flagMat = k.std('#ffffff', {
      map: makeFlagTex(k, hex),
      rough: 0.55,
      side: THREE.DoubleSide,
    })

    const g = k.group()
    g.add(k.cyl(0.026, 0.026, 1.08, poleMat, [0, 0.38, 0], 16))
    g.add(k.sph(0.05, goldMat, [0, 0.94, 0]))
    g.add(k.tor(0.038, 0.013, goldMat, [0, 0.87, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
    g.add(k.tor(0.038, 0.013, goldMat, [0, 0.53, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))

    const flagW = 0.58
    const flagH = 0.38
    const flagGeo = new THREE.PlaneGeometry(flagW, flagH, 16, 6)
    flagGeo.translate(flagW / 2 + 0.02, 0, 0)
    k.disposables.push(flagGeo)

    const posAttr = flagGeo.attributes.position as THREE.BufferAttribute
    const basePos = new Float32Array(posAttr.array)
    const flagMesh = new THREE.Mesh(flagGeo, flagMat)
    flagMesh.position.set(0, 0.7, 0)
    flagMesh.castShadow = true
    flagMesh.receiveShadow = true
    g.add(flagMesh)

    const deformFlag = (t: number) => {
      for (let i = 0; i < posAttr.count; i++) {
        const x0 = basePos[i * 3]
        const y0 = basePos[i * 3 + 1]
        const z0 = basePos[i * 3 + 2]
        const u = Math.max(0, (x0 - 0.02) / flagW)
        const amp = Math.pow(u, 1.15)
        const waveZ = Math.sin(u * 5.8 - t * 6.5) * 0.08 * amp
        const waveY = Math.cos(u * 4.2 - t * 6.5 + y0 * 3.0) * 0.022 * u
        posAttr.setXYZ(i, x0, y0 + waveY, z0 + waveZ)
      }
      posAttr.needsUpdate = true
      flagGeo.computeVertexNormals()
    }

    deformFlag(0)
    k.onFrame(t => deformFlag(t))
    void color

    attachHeld(k, rig, g, { rx: 0.32, rz: -0.24, waveScale: 0.05 })
  },

  /** 🧪 Poção Borbulhante — frasco de vidro com líquido emissivo, rolha e bolhinhas subindo. */
  potion: ({ k, rig, color }) => {
    const glassMat = k.glass('#dff6ff', 0.34)
    const liqMat = k.std(color, { emissive: color, emissiveIntensity: 0.85, rough: 0.22 })
    const liqTopMat = k.glow(shade(color, 0.16), 1.35, { rough: 0.2 })
    const corkMat = k.std('#b45309', { rough: 0.85 })
    const leatherMat = k.std('#78350f', { rough: 0.7 })

    const g = k.group()
    const flask = k.group([0.05, 0.06, 0.09])

    flask.add(k.cyl(0.052, 0.044, 0.14, leatherMat, [-0.03, -0.05, -0.05], 16))
    flask.add(k.sph(0.165, liqMat, [0, 0.19, 0], [1, 0.92, 1]))
    flask.add(k.cyl(0.14, 0.14, 0.024, liqTopMat, [0, 0.25, 0], 24))

    const bulb = k.sph(0.195, glassMat, [0, 0.21, 0])
    bulb.renderOrder = 2
    const neck = k.cyl(0.068, 0.078, 0.17, glassMat, [0, 0.43, 0], 24)
    neck.renderOrder = 2
    const lip = k.tor(0.074, 0.02, glassMat, [0, 0.515, 0], Math.PI * 2, [Math.PI / 2, 0, 0])
    lip.renderOrder = 2
    flask.add(bulb, neck, lip)

    flask.add(k.cyl(0.062, 0.05, 0.1, corkMat, [0, 0.55, 0], 18))

    const bubbles: Array<{ mesh: THREE.Mesh; x: number; z: number; speed: number; phase: number; inside: boolean }> = []
    for (let i = 0; i < 7; i++) {
      const inside = i < 4
      const bm = k.sph(inside ? 0.026 : 0.023, inside ? liqTopMat : glassMat, [0, 0.2, 0], 1, undefined, 14)
      if (!inside) bm.renderOrder = 3
      flask.add(bm)
      const ang = i * 1.9
      const rad = inside ? 0.065 : 0.045
      bubbles.push({
        mesh: bm,
        x: Math.cos(ang) * rad,
        z: Math.sin(ang) * rad,
        speed: 0.45 + (i % 3) * 0.18,
        phase: i * 0.27,
        inside,
      })
    }

    const updateBubbles = (t: number) => {
      for (const b of bubbles) {
        const u = (t * b.speed + b.phase) % 1
        const y = b.inside ? 0.1 + u * 0.17 : 0.58 + u * 0.28
        const s = Math.sin(u * Math.PI) * 0.9 + 0.3
        b.mesh.position.set(b.x + Math.sin(t * 3 + b.phase) * 0.015, y, b.z)
        b.mesh.scale.setScalar(s)
      }
    }
    updateBubbles(0)
    k.onFrame(t => updateBubbles(t))

    g.add(flask)
    attachHeld(k, rig, g, { rx: 0.22, rz: -0.22, waveScale: 0.12 })
  },

  /** 🎮 Controle de Videogame — corpo com alças, direcional, 4 botões coloridos e analógicos. */
  gamepad: ({ k, rig, color }) => {
    const bodyMat = k.std(color, { rough: 0.38, metal: 0.12 })
    const gripMat = k.std(shade(color, -0.14), { rough: 0.45 })
    const darkMat = k.std('#1e293b', { rough: 0.5 })
    const ledMat = k.glow('#22d3ee', 1.6)

    const g = k.group()
    // alça esquerda apoiada na patinha; corpo se projeta para fora (+X) e à frente (+Z)
    const pad = k.group([0.18, 0.16, 0.17], [-0.36, -0.14, 0.06])

    pad.add(k.box(0.38, 0.21, 0.105, bodyMat, [0, 0.02, 0], 0.048))
    pad.add(k.cap(0.068, 0.15, gripMat, [-0.18, -0.075, 0.01], [0.16, 0, -0.36]))
    pad.add(k.cap(0.068, 0.15, gripMat, [0.18, -0.075, 0.01], [0.16, 0, 0.36]))

    pad.add(k.box(0.095, 0.04, 0.075, darkMat, [-0.12, 0.125, -0.01], 0.015))
    pad.add(k.box(0.095, 0.04, 0.075, darkMat, [0.12, 0.125, -0.01], 0.015))

    pad.add(k.box(0.09, 0.028, 0.024, darkMat, [-0.115, 0.035, 0.056], 0.008))
    pad.add(k.box(0.028, 0.09, 0.024, darkMat, [-0.115, 0.035, 0.056], 0.008))

    const btns: Array<{ dx: number; dy: number; c: string }> = [
      { dx: 0, dy: 0.036, c: '#facc15' },
      { dx: 0.036, dy: 0, c: '#ef4444' },
      { dx: 0, dy: -0.036, c: '#22c55e' },
      { dx: -0.036, dy: 0, c: '#3b82f6' },
    ]
    for (const b of btns) {
      pad.add(k.cyl(0.019, 0.019, 0.024, k.std(b.c, { rough: 0.3 }), [0.115 + b.dx, 0.035 + b.dy, 0.056], 16, [Math.PI / 2, 0, 0]))
    }

    for (const sx of [-1, 1] as const) {
      pad.add(k.cyl(0.018, 0.018, 0.026, darkMat, [sx * 0.055, -0.045, 0.056], 14, [Math.PI / 2, 0, 0]))
      pad.add(k.sph(0.034, darkMat, [sx * 0.055, -0.045, 0.07], [1, 1, 0.45]))
    }
    pad.add(k.box(0.06, 0.022, 0.016, ledMat, [0, 0.085, 0.054], 0.006))

    g.add(pad)
    attachHeld(k, rig, g, { rx: 0.14, rz: -0.14, waveScale: 0.08 })
  },

  /** 🏆 Troféu Dourado — taça dourada metálica com alças, base de madeira e brilho. */
  trophy: ({ k, rig }) => {
    const gold = k.metal('#fbbf24', 0.18)
    const goldWarm = k.metal('#f59e0b', 0.24)
    const wood = k.std('#3b1f14', { rough: 0.35, metal: 0.08 })
    const gleamMat = k.glow('#fef08a', 1.9)

    const g = k.group([0.07, 0, 0.06])
    g.add(k.cyl(0.046, 0.042, 0.18, goldWarm, [0, 0.01, 0], 18))

    g.add(k.box(0.24, 0.1, 0.24, wood, [0, 0.13, 0], 0.02))
    g.add(k.box(0.14, 0.048, 0.02, gold, [0, 0.13, 0.12], 0.005))

    const profile: Array<[number, number]> = [
      [0.09, 0.18],
      [0.075, 0.21],
      [0.038, 0.26],
      [0.048, 0.3],
      [0.038, 0.34],
      [0.12, 0.4],
      [0.17, 0.52],
      [0.19, 0.62],
      [0.165, 0.63],
      [0.145, 0.53],
      [0.0, 0.43],
    ]
    g.add(k.lathe(profile, gold, [0, 0, 0], 32))

    for (const sx of [-1, 1] as const) {
      g.add(
        k.tube(
          [
            [sx * 0.165, 0.58, 0],
            [sx * 0.265, 0.56, 0],
            [sx * 0.275, 0.44, 0],
            [sx * 0.145, 0.39, 0],
          ],
          0.022,
          goldWarm,
          24
        )
      )
    }

    g.add(k.extrude(k.starShape(0.055, 0.024, 5), 0.02, gleamMat, [0, 0.49, 0.16], 0.004))

    const sparkles: THREE.Mesh[] = []
    for (let i = 0; i < 4; i++) {
      const sp = k.extrude(k.starShape(0.036, 0.014, 4), 0.012, gleamMat, [0, 0.66, 0], 0.003)
      g.add(sp)
      sparkles.push(sp)
    }
    const updateSparkles = (t: number) => {
      sparkles.forEach((sp, i) => {
        const a = t * 1.4 + (i * Math.PI) / 2
        sp.position.set(Math.cos(a) * 0.22, 0.66 + Math.sin(t * 3 + i) * 0.04, Math.sin(a) * 0.16)
        const s = 0.45 + 0.65 * Math.abs(Math.sin(t * 4.2 + i * 1.4))
        sp.scale.setScalar(s)
        sp.rotation.z = t * 1.8 + i
      })
    }
    updateSparkles(0)
    k.onFrame(t => updateSparkles(t))

    attachHeld(k, rig, g, { rx: 0.22, rz: -0.26, waveScale: 0.12 })
  },

  /** 🪄 Varinha Estrelada — haste elegante + estrela emissiva na ponta + brilhos piscando ao redor. */
  wand: ({ k, rig, color }) => {
    const shaftMat = k.std('#f8fafc', { rough: 0.3 })
    const goldMat = k.metal('#fbbf24', 0.22)
    const starMat = k.glow(color, 1.25, { rough: 0.25 })
    const gemMat = k.glow('#fef08a', 1.85, { rough: 0.15 })

    const g = k.group()
    g.add(k.cyl(0.028, 0.022, 0.68, shaftMat, [0, 0.23, 0], 18))
    g.add(k.sph(0.036, goldMat, [0, -0.11, 0]))
    g.add(k.tor(0.035, 0.014, goldMat, [0, 0.53, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))

    const star = k.extrude(k.starShape(0.21, 0.095, 5), 0.058, starMat, [0, 0.66, 0], 0.016)
    g.add(star)
    g.add(k.sph(0.062, gemMat, [0, 0.66, 0.032], [1, 1, 0.6]))

    const sparks: THREE.Mesh[] = []
    for (let i = 0; i < 6; i++) {
      const sp = k.extrude(k.starShape(0.044, 0.016, 4), 0.015, i % 2 === 0 ? gemMat : starMat, [0, 0.66, 0], 0.004)
      g.add(sp)
      sparks.push(sp)
    }
    const updateMagic = (t: number) => {
      star.rotation.z = Math.sin(t * 2.2) * 0.15
      sparks.forEach((sp, i) => {
        const a = t * 2.1 + (i / sparks.length) * Math.PI * 2
        const rad = 0.27 + Math.sin(t * 3 + i) * 0.04
        sp.position.set(Math.cos(a) * rad, 0.66 + Math.sin(a) * rad, Math.sin(t * 2.6 + i) * 0.09)
        const pulse = 0.35 + 0.75 * Math.abs(Math.sin(t * 4.8 + i * 1.1))
        sp.scale.setScalar(pulse)
        sp.rotation.z = -a
      })
    }
    updateMagic(0)
    k.onFrame(t => updateMagic(t))

    attachHeld(k, rig, g, { rx: 0.4, rz: -0.26, waveScale: 0.18 })
  },

  /** ⚔️ Espada Lendária — lâmina azulada com borda emissiva, guarda dourada e joia; lâmina para cima. */
  sword: ({ k, rig, color }) => {
    const bladeMetal = k.std(mix(color, '#e0f2fe', 0.42), { rough: 0.2, metal: 0.72 })
    const edgeGlow = k.glow(color, 1.75, { rough: 0.22 })
    const gold = k.metal('#fbbf24', 0.2)
    const gripMat = k.std('#1e293b', { rough: 0.68 })

    const g = k.group()
    g.add(k.cyl(0.038, 0.036, 0.25, gripMat, [0, -0.02, 0], 16))
    g.add(k.sph(0.058, gold, [0, -0.16, 0]))
    g.add(k.tor(0.042, 0.012, gold, [0, -0.1, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))

    g.add(k.box(0.3, 0.072, 0.09, gold, [0, 0.11, 0], 0.02))
    for (const sx of [-1, 1] as const) {
      g.add(k.cone(0.044, 0.11, gold, [sx * 0.17, 0.14, 0], 12, [0, 0, -sx * 1.1]))
    }
    g.add(k.sph(0.05, edgeGlow, [0, 0.11, 0.05], [0.85, 1.15, 0.55]))

    const bladeShape = new THREE.Shape()
    bladeShape.moveTo(-0.084, 0)
    bladeShape.lineTo(0.084, 0)
    bladeShape.lineTo(0.068, 0.61)
    bladeShape.lineTo(0, 0.78)
    bladeShape.lineTo(-0.068, 0.61)
    bladeShape.closePath()

    g.add(k.extrude(bladeShape, 0.026, edgeGlow, [0, 0.13, 0], 0.008))
    g.add(k.extrude(bladeShape, 0.04, bladeMetal, [0, 0.145, 0], 0.004, undefined, [0.76, 0.94, 1]))
    g.add(k.box(0.03, 0.48, 0.05, edgeGlow, [0, 0.45, 0], 0.01))

    attachHeld(k, rig, g, { rx: 0.4, rz: -0.3, waveScale: 0.2 })
  },

  /** 🔆 Sabre de Luz — cabo metálico genérico + lâmina de luz emissiva com halo na cor do slot. */
  lightsaber: ({ k, rig, color }) => {
    const hiltMat = k.metal('#94a3b8', 0.26)
    const gripMat = k.std('#1e293b', { rough: 0.65 })
    const coreMat = k.glow('#ffffff', 2.4, { rough: 0.1 })
    const haloInner = k.std(color, { emissive: color, emissiveIntensity: 2.1, opacity: 0.55 })
    const haloOuter = k.std(color, { emissive: color, emissiveIntensity: 1.5, opacity: 0.24 })

    const g = k.group()
    g.add(k.cyl(0.044, 0.044, 0.34, hiltMat, [0, 0.01, 0], 20))
    for (const dy of [-0.09, -0.03, 0.03]) {
      g.add(k.tor(0.044, 0.013, gripMat, [0, dy, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
    }
    g.add(k.cyl(0.058, 0.046, 0.075, hiltMat, [0, 0.19, 0], 20))
    g.add(k.tor(0.056, 0.014, gripMat, [0, 0.16, 0], Math.PI * 2, [Math.PI / 2, 0, 0]))
    g.add(k.sph(0.019, k.glow(color, 2.0), [0, 0.1, 0.046]))

    g.add(k.cap(0.026, 0.76, coreMat, [0, 0.61, 0]))
    const h1 = k.cap(0.054, 0.78, haloInner, [0, 0.61, 0])
    h1.renderOrder = 2
    const h2 = k.cap(0.082, 0.79, haloOuter, [0, 0.61, 0])
    h2.renderOrder = 3
    g.add(h1, h2)

    k.onFrame(t => {
      const p = 1 + Math.sin(t * 16) * 0.055
      h1.scale.set(p, 1, p)
      h2.scale.set(p * 1.04, 1, p * 1.04)
    })

    attachHeld(k, rig, g, { rx: 0.4, rz: -0.3, waveScale: 0.2 })
  },
}

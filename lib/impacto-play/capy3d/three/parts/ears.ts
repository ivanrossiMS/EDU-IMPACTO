import * as THREE from 'three'
import { headTopY } from '../anatomy'
import { shade, type Kit, type V3 } from '../kit'
import type { PartBuilders } from '../types'

/** Gera pontos seguindo o contorno do topo do crânio no plano `z`. */
function headArchPoints(xMax: number, z: number, yOffset: number, steps = 18): V3[] {
  const pts: V3[] = []
  for (let i = 0; i <= steps; i++) {
    const x = -xMax + (2 * xMax * i) / steps
    pts.push([x, headTopY(x, z) + yOffset, z])
  }
  return pts
}

/** Cria uma folha simples arredondada (esfera achatada). */
function makeLeaf(k: Kit, pos: V3, rot: V3, scale: V3 = [0.1, 0.05, 0.025]): THREE.Mesh {
  return k.sph(1, k.std('#22c55e', { rough: 0.5 }), pos, scale, rot)
}

/**
 * Acessórios de orelha (`slot: 'ears'`).
 * `rig.earL` / `rig.earR` têm origem na base da orelha em (±0.66, 0.5, -0.1) e rotação Z ±0.42.
 * `rig.head` tem origem no centro da cabeça (frente = +Z, +X = direita da tela).
 */
export const EARS: PartBuilders = {
  /** 🌺 Florzinha na Orelha — flor grande de 5 pétalas na orelha +X com miolo amarelo. */
  flower: ({ k, rig, color }) => {
    const main = k.std(color, { rough: 0.42 })
    const inner = k.std(shade(color, 0.14), { rough: 0.4 })
    const center = k.std('#facc15', { rough: 0.35 })
    const pollen = k.std('#f59e0b', { rough: 0.4 })

    const g = k.group([0.04, 0.05, 0.095], [-0.14, 0.24, -0.15])
    const petals = 5
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2 + 0.2
      const px = Math.cos(a) * 0.118
      const py = Math.sin(a) * 0.118
      g.add(k.sph(1, main, [px, py, 0], [0.104, 0.128, 0.048], [0, 0, a - Math.PI / 2]))
      g.add(k.sph(1, inner, [px * 0.72, py * 0.72, 0.026], [0.058, 0.072, 0.026], [0, 0, a - Math.PI / 2]))
    }

    // folhinhas verdes atrás da flor
    g.add(makeLeaf(k, [-0.14, -0.1, -0.03], [0, 0, -0.6], [0.12, 0.06, 0.025]))
    g.add(makeLeaf(k, [0.14, -0.08, -0.03], [0, 0, 0.45], [0.11, 0.055, 0.025]))

    // miolo amarelo fofo
    g.add(k.sph(0.09, center, [0, 0, 0.03], [1, 1, 0.62]))
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      g.add(k.sph(0.017, pollen, [Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.072]))
    }

    rig.earR.add(g)
  },

  /** 🎀 Laço Fofo — laço grande na orelha +X. */
  bow: ({ k, rig, color }) => {
    const main = k.std(color, { rough: 0.36 })
    const shadow = k.std(shade(color, -0.16), { rough: 0.42 })
    const highlight = k.std(shade(color, 0.14), { rough: 0.34 })

    const g = k.group([0.03, 0.08, 0.098], [-0.12, 0.24, -0.24])
    g.scale.setScalar(1.08)

    for (const sx of [-1, 1] as const) {
      g.add(k.sph(1, main, [sx * 0.145, 0.025, 0], [0.145, 0.115, 0.065], [0, -sx * 0.18, sx * 0.22]))
      g.add(k.sph(1, shadow, [sx * 0.095, 0.015, 0.035], [0.065, 0.045, 0.025], [0, 0, sx * 0.22]))
      g.add(k.sph(1, highlight, [sx * 0.17, 0.065, 0.042], [0.045, 0.032, 0.02]))
      g.add(k.box(0.072, 0.18, 0.034, shadow, [sx * 0.065, -0.12, -0.01], 0.014, [0.12, 0, -sx * 0.34]))
    }

    g.add(k.box(0.105, 0.1, 0.088, main, [0, 0.015, 0.02], 0.038))
    rig.earR.add(g)
  },

  /** ⭕ Brincos de Argola — argolas metálicas nas duas orelhas que balançam. */
  earrings: ({ k, rig, color }) => {
    const metal = k.metal(color, 0.2)
    const accent = k.metal(shade(color, 0.18), 0.16)
    const swings: Array<{ grp: THREE.Group; sx: number }> = []

    for (const [ear, sx] of [[rig.earL, -1], [rig.earR, 1]] as const) {
      const piv = k.group([sx * 0.132, 0.02, 0.068])
      piv.add(k.sph(0.028, accent, [0, 0, 0]))

      // orienta para pendurar para baixo e ligeiramente à frente da lateral da cabeça
      const orient = k.group(undefined, [0.14, 0, sx * 0.62])
      const swing = k.group()
      const hoop = k.tor(0.11, 0.028, metal, [0, -0.115, 0], Math.PI * 2, [0, sx * 0.26, 0])
      const bead = k.sph(0.03, accent, [0, -0.225, 0])
      swing.add(hoop, bead)
      orient.add(swing)
      piv.add(orient)
      ear.add(piv)
      swings.push({ grp: swing, sx })
    }

    k.onFrame(t => {
      for (const { grp, sx } of swings) {
        const phase = sx > 0 ? 0 : 0.7
        grp.rotation.z = Math.sin(t * 3.4 + phase) * 0.14
        grp.rotation.x = Math.cos(t * 2.5 + phase) * 0.08
      }
    })
  },

  /** 🧸 Protetor de Orelhas — faixa por cima da cabeça + duas bolas felpudas cobrindo as orelhas. */
  earmuffs: ({ k, rig, color }) => {
    const fluff = k.std(color, { rough: 0.84 })
    const fluffLight = k.std(shade(color, 0.09), { rough: 0.84 })
    const bandMat = k.std(shade(color, -0.2), { rough: 0.52 })

    // arco macio acompanhando o topo da cabeça em z = -0.1
    rig.head.add(k.tube(headArchPoints(0.73, -0.1, 0.05), 0.044, bandMat, 40))
    rig.head.add(k.tube(headArchPoints(0.56, -0.1, 0.088), 0.025, fluffLight, 32))

    for (const sx of [-1, 1] as const) {
      const muff = k.group([sx * 0.76, 0.57, -0.1], [0, 0, -sx * 0.42])
      // bola felpuda principal cobrindo toda a orelha
      muff.add(k.sph(1, fluff, [0, 0.01, 0], [0.19, 0.24, 0.22]))
      muff.add(k.tor(0.165, 0.036, bandMat, [-sx * 0.06, 0, 0], Math.PI * 2, [0, Math.PI / 2, 0]))

      // tufos felpudos ao redor para silhueta fofa e irregular
      const puffCount = 7
      for (let i = 0; i < puffCount; i++) {
        const a = (i / puffCount) * Math.PI * 2
        muff.add(
          k.sph(0.096, i % 2 === 0 ? fluff : fluffLight, [
            sx * 0.045,
            Math.cos(a) * 0.145,
            Math.sin(a) * 0.135,
          ])
        )
      }
      rig.head.add(muff)
    }
  },

  /** 👽 Antenas Alienígenas — tiara fina + duas antenas em mola com bolinhas luminosas que balançam. */
  antenna: ({ k, rig, color }) => {
    const bandMat = k.std(shade(color, -0.26), { rough: 0.42, metal: 0.22 })
    const stemMat = k.metal(shade(color, -0.1), 0.28)
    const orbMat = k.glow(color, 1.45, { rough: 0.22 })
    const coreMat = k.glow(shade(color, 0.24), 1.9, { rough: 0.18 })
    const haloMat = k.std(color, { emissive: color, emissiveIntensity: 1.15, opacity: 0.3 })

    rig.head.add(k.tube(headArchPoints(0.68, -0.1, 0.032), 0.028, bandMat, 36))

    const pivots: Array<{ grp: THREE.Group; sx: number }> = []

    for (const sx of [-1, 1] as const) {
      const baseX = sx * 0.32
      const baseY = headTopY(baseX, -0.1) + 0.035
      const piv = k.group([baseX, baseY, -0.1], [0, 0, -sx * 0.16])

      const pts: V3[] = []
      const steps = 26
      for (let i = 0; i <= steps; i++) {
        const u = i / steps
        const coilR = (1 - u * 0.72) * 0.054
        const ang = u * Math.PI * 6
        pts.push([Math.cos(ang) * coilR + sx * u * 0.09, u * 0.48, Math.sin(ang) * coilR])
      }
      piv.add(k.tube(pts, 0.022, stemMat, 40))

      const tip: V3 = [sx * 0.095, 0.51, 0]
      piv.add(k.cyl(0.038, 0.025, 0.042, bandMat, [tip[0], tip[1] - 0.06, tip[2]]))
      piv.add(k.sph(0.106, orbMat, tip))
      piv.add(k.sph(0.058, coreMat, [tip[0], tip[1] + 0.01, tip[2] + 0.025]))
      const halo = k.sph(0.15, haloMat, tip)
      halo.renderOrder = 2
      piv.add(halo)

      rig.head.add(piv)
      pivots.push({ grp: piv, sx })
    }

    k.onFrame(t => {
      for (const { grp, sx } of pivots) {
        const phase = sx > 0 ? 0 : 0.85
        grp.rotation.z = -sx * 0.16 + Math.sin(t * 5.2 + phase) * 0.14
        grp.rotation.x = Math.cos(t * 4.1 + phase) * 0.09
      }
      orbMat.emissiveIntensity = 1.45 + Math.sin(t * 4.2) * 0.25
    })
  },

  /** 🎧 Fone Gamer — arco por cima da cabeça + conchas grandes sobre as orelhas, almofadas e anel LED. */
  headphones: ({ k, rig, color }) => {
    const shellMat = k.std(color, { rough: 0.32, metal: 0.28 })
    const accentMat = k.std(shade(color, 0.14), { rough: 0.36, metal: 0.25 })
    const cushionMat = k.std('#111827', { rough: 0.78 })
    const metalMat = k.metal('#94a3b8', 0.24)
    const ledMat = k.glow('#22d3ee', 2.0, { rough: 0.18 })

    rig.head.add(k.tube(headArchPoints(0.75, -0.09, 0.07), 0.05, shellMat, 40))
    rig.head.add(k.tube(headArchPoints(0.46, -0.09, 0.044), 0.034, cushionMat, 30))

    for (const sx of [-1, 1] as const) {
      // girado ligeiramente para +Z para exibir bem a concha e o anel LED na vista frontal
      const cup = k.group([sx * 0.78, 0.52, -0.08], [0, -sx * 0.24, -sx * 0.42])

      cup.add(k.box(0.058, 0.12, 0.058, metalMat, [sx * 0.03, 0.2, 0], 0.015))

      cup.add(k.tor(0.19, 0.064, cushionMat, [-sx * 0.04, 0, 0], Math.PI * 2, [0, Math.PI / 2, 0]))
      cup.add(k.cyl(0.19, 0.19, 0.064, cushionMat, [-sx * 0.03, 0, 0], 28, [0, 0, Math.PI / 2]))

      cup.add(k.cyl(0.24, 0.215, 0.12, shellMat, [sx * 0.06, 0, 0], 32, [0, 0, Math.PI / 2]))
      cup.add(k.dome(1, accentMat, [sx * 0.115, 0, 0], [0.225, 0.08, 0.225], [0, 0, -sx * Math.PI / 2]))

      cup.add(k.tor(0.18, 0.024, ledMat, [sx * 0.145, 0, 0], Math.PI * 2, [0, Math.PI / 2, 0]))
      cup.add(k.cyl(0.052, 0.052, 0.026, ledMat, [sx * 0.185, 0, 0], 20, [0, 0, Math.PI / 2]))

      rig.head.add(cup)
    }
  },
}

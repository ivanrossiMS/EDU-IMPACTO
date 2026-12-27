import * as THREE from 'three'
import { shade, type ColorLike, type Kit } from '../kit'
import type { PartBuilders } from '../types'

/**
 * Companheiros (slot `buddy`).
 * Espaço do mundo: +Y cima, +Z frente, +X direita da tela.
 * Chão em y = 0; capivara ocupa |x| ≤ 0.9, y ∈ [0, 2.8]; enquadramento seguro |x| ≤ 1.7.
 * Todas as animações em `k.onFrame(t)` são funções PURAS de `t` (segundos).
 */

interface EyePair {
  eyeL: THREE.Group
  eyeR: THREE.Group
}

/** Olhos estilo brinquedo com brilho branco especular + bochechas rosadas opcionais. */
function addToyEyes(
  k: Kit,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  r: number,
  opts: { iris?: ColorLike; yaw?: number; cheeks?: { x: number; y: number; z: number; r?: number } } = {}
): EyePair {
  const mat = k.std(opts.iris ?? '#17111a', { rough: 0.12 })
  const shine = k.basic('#ffffff')
  const make = (sx: number) => {
    const g = k.group([sx * x, y, z], [0, sx * (opts.yaw ?? 0.16), 0])
    g.add(k.sph(r, mat, [0, 0, 0], [1, 1, 0.78], undefined, 20))
    g.add(k.sph(r * 0.34, shine, [r * 0.28, r * 0.32, r * 0.56], undefined, undefined, 12))
    g.add(k.sph(r * 0.16, shine, [-r * 0.24, -r * 0.26, r * 0.58], undefined, undefined, 10))
    parent.add(g)
    return g
  }
  const eyeL = make(-1)
  const eyeR = make(1)
  if (opts.cheeks) {
    const c = opts.cheeks
    const blush = k.basic('#ff7aa2', 0.48)
    for (const sx of [-1, 1]) {
      const m = k.sph(c.r ?? r * 1.1, blush, [sx * c.x, c.y, c.z], [1, 0.68, 0.3], [0, sx * 0.45, 0], 14)
      m.castShadow = false
      parent.add(m)
    }
  }
  return { eyeL, eyeR }
}

/** Pisca determinístico; nunca fecha nos instantes de snapshot (0.17, 0.449, 0.62, 0.9). */
function blinkScale(t: number, period = 3.5, offset = 0.2): number {
  const p = (t + offset) % period
  const start = period - 0.16
  return p > start ? 1 - Math.sin(((p - start) / 0.16) * Math.PI) * 0.92 : 1
}

export const BUDDY: PartBuilders = {
  /** 🐥 Pintinho — fofinho amarelo com asinhas, bico e tufinho; pula e pia. */
  chick: ({ k, rig }) => {
    const root = k.group([1.14, 0, 0.42], [0, -0.34, 0])
    root.scale.setScalar(1.18)
    const body = k.group()
    root.add(body)

    const yellow = k.std('#fde047', { rough: 0.45 })
    const belly = k.std('#fef9c3', { rough: 0.55 })
    const beakMat = k.std('#fb923c', { rough: 0.4 })
    const footMat = k.std('#f97316', { rough: 0.45 })

    // corpinho gordinho + barriguinha + rabinho
    body.add(k.sph(0.18, yellow, [0, 0.2, 0], [0.96, 1.04, 0.98]))
    body.add(k.sph(0.13, belly, [0, 0.18, 0.08], [0.85, 0.88, 0.68]))
    body.add(k.sph(0.06, yellow, [0, 0.19, -0.17], [0.8, 0.7, 1.2], [-0.4, 0, 0]))

    // cabecinha + topete
    const head = k.group([0, 0.37, 0.03])
    head.add(k.sph(0.145, yellow, [0, 0, 0], [1.05, 0.95, 1.0]))
    head.add(k.cone(0.032, 0.085, yellow, [-0.015, 0.155, 0], 14, [0.1, 0, 0.25]))
    head.add(k.cone(0.025, 0.065, yellow, [0.02, 0.145, -0.01], 14, [-0.1, 0, -0.3]))
    addToyEyes(k, head, 0.065, 0.025, 0.125, 0.029, { cheeks: { x: 0.095, y: -0.02, z: 0.105, r: 0.033 } })

    // bico articulado (abre ao piar)
    head.add(k.cone(0.044, 0.08, beakMat, [0, -0.015, 0.155], 16, [Math.PI / 2 - 0.1, 0, 0]))
    const lowerBeak = k.sph(0.032, k.std(shade('#fb923c', -0.08), { rough: 0.4 }), [0, -0.038, 0.142], [1.0, 0.45, 1.15])
    head.add(lowerBeak)
    body.add(head)

    // asinhas laterais
    const wingMat = k.std(shade('#fde047', -0.05), { rough: 0.45 })
    const mkWing = (sx: number) => {
      const w = k.group([sx * 0.16, 0.24, 0.01])
      w.add(k.sph(0.082, wingMat, [sx * 0.035, -0.03, 0], [0.55, 1.05, 0.85], [0, 0, sx * -0.25]))
      body.add(w)
      return w
    }
    const wingL = mkWing(-1)
    const wingR = mkWing(1)

    // pezinhos
    for (const sx of [-1, 1]) {
      body.add(k.cyl(0.016, 0.016, 0.05, footMat, [sx * 0.065, 0.035, 0.02]))
      body.add(k.sph(0.042, footMat, [sx * 0.065, 0.015, 0.045], [1.0, 0.36, 1.35]))
    }

    rig.root.add(root)
    k.onFrame(t => {
      const hop = Math.abs(Math.sin(t * 4.2))
      const peep = Math.max(0, Math.sin(t * 8.4))
      body.position.y = hop * 0.09
      const sq = 1 + (hop - 0.35) * 0.14
      body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq))
      wingL.rotation.z = -0.15 - hop * 0.55
      wingR.rotation.z = 0.15 + hop * 0.55
      head.rotation.x = -hop * 0.12
      lowerBeak.rotation.x = peep * 0.35
      lowerBeak.position.y = -0.038 - peep * 0.01
    })
  },

  /** 🦆 Patinho — corpo alongado, bico chato largo, anda no lugar com balanço de cabeça. */
  duckling: ({ k, rig }) => {
    const root = k.group([1.15, 0, 0.42], [0, -0.4, 0])
    root.scale.setScalar(1.18)
    const body = k.group()
    root.add(body)

    const yellow = k.std('#facc15', { rough: 0.45 })
    const wingMat = k.std('#eab308', { rough: 0.5 })
    const billMat = k.std('#f97316', { rough: 0.35 })

    // corpo alongado de pato + rabinho empinado
    body.add(k.sph(0.17, yellow, [0, 0.2, -0.02], [0.95, 0.9, 1.25]))
    body.add(k.cone(0.068, 0.14, yellow, [0, 0.27, -0.22], 16, [-0.95, 0, 0]))
    body.add(k.cap(0.082, 0.09, yellow, [0, 0.31, 0.08], [0.15, 0, 0]))

    // asas dobradas nas laterais
    for (const sx of [-1, 1]) {
      body.add(k.sph(0.11, wingMat, [sx * 0.145, 0.21, -0.02], [0.4, 0.72, 1.15], [0.15, sx * 0.15, sx * -0.15]))
    }

    // cabeça com bico largo e chato
    const head = k.group([0, 0.4, 0.1])
    head.add(k.sph(0.13, yellow, [0, 0, 0], [1.02, 0.95, 1.02]))
    addToyEyes(k, head, 0.065, 0.025, 0.105, 0.026, { cheeks: { x: 0.088, y: -0.02, z: 0.09, r: 0.03 } })
    head.add(k.sph(0.08, billMat, [0, -0.02, 0.14], [1.18, 0.34, 1.18], [0.06, 0, 0]))
    head.add(k.sph(0.06, k.std(shade('#f97316', -0.1), { rough: 0.35 }), [0, -0.04, 0.128], [1.0, 0.26, 1.0]))
    body.add(head)

    // pés palmados que marcham no lugar
    const mkFoot = (sx: number) => {
      const f = k.group([sx * 0.075, 0.04, 0.02])
      f.add(k.cyl(0.016, 0.016, 0.06, billMat, [0, 0.01, 0]))
      f.add(k.sph(0.055, billMat, [0, -0.025, 0.04], [1.15, 0.28, 1.35]))
      root.add(f)
      return f
    }
    const footL = mkFoot(-1)
    const footR = mkFoot(1)

    rig.root.add(root)
    k.onFrame(t => {
      const walk = t * 6.0
      const stepL = Math.max(0, Math.sin(walk))
      const stepR = Math.max(0, -Math.sin(walk))
      footL.position.y = 0.04 + stepL * 0.05
      footL.rotation.x = -stepL * 0.35
      footR.position.y = 0.04 + stepR * 0.05
      footR.rotation.x = -stepR * 0.35

      body.rotation.z = Math.sin(walk) * 0.09
      body.position.y = Math.abs(Math.sin(walk)) * 0.025
      head.rotation.x = Math.sin(walk * 2) * 0.12
      head.position.z = 0.1 + Math.cos(walk * 2) * 0.02
    })
  },

  /** 🐸 Sapinho — verde vibrante, olhos saltados no topo, papo que infla e pulinhos. */
  frog: ({ k, rig }) => {
    const root = k.group([1.15, 0, 0.42], [0, -0.34, 0])
    root.scale.setScalar(1.26)
    const body = k.group()
    root.add(body)

    const green = k.std('#22c55e', { rough: 0.35 })
    const spot = k.std('#15803d', { rough: 0.45 })
    const belly = k.std('#fef08a', { rough: 0.5 })
    const throatMat = k.std('#bef264', { rough: 0.42 })
    const dark = k.std('#111827', { rough: 0.2 })

    // corpo gordinho + barriguinha + manchinhas nas costas
    body.add(k.sph(0.185, green, [0, 0.15, 0], [1.14, 0.8, 1.05]))
    body.add(k.sph(0.145, belly, [0, 0.14, 0.06], [0.95, 0.72, 0.85]))
    body.add(k.sph(0.045, spot, [-0.08, 0.23, -0.11], [1, 0.5, 1]))
    body.add(k.sph(0.035, spot, [0.09, 0.2, -0.13], [1, 0.5, 1]))

    // cabeça larga e sorriso
    body.add(k.sph(0.16, green, [0, 0.26, 0.05], [1.18, 0.68, 0.96]))
    body.add(k.tor(0.105, 0.015, dark, [0, 0.255, 0.165], Math.PI * 0.82, [0.25, 0, Math.PI + (Math.PI * 0.18) / 2]))
    const blush = k.basic('#fb7185', 0.45)
    for (const sx of [-1, 1]) {
      body.add(k.sph(0.034, blush, [sx * 0.135, 0.23, 0.14], [1, 0.65, 0.4]))
    }

    // olhos saltados característicos
    const white = k.std('#ffffff', { rough: 0.15 })
    const shine = k.basic('#ffffff')
    for (const sx of [-1, 1]) {
      const bump = k.group([sx * 0.1, 0.37, 0.07])
      bump.add(k.sph(0.068, green, [0, 0, 0]))
      bump.add(k.sph(0.052, white, [0, 0.005, 0.03], [1, 1, 0.85]))
      bump.add(k.sph(0.029, dark, [0, 0.005, 0.06], [1.1, 0.78, 0.65]))
      bump.add(k.sph(0.013, shine, [0.012, 0.018, 0.074]))
      body.add(bump)
    }

    // papo que infla
    const throat = k.sph(0.098, throatMat, [0, 0.19, 0.165], [1.15, 0.85, 0.95])
    body.add(throat)

    // patinhas traseiras dobradas + frontais apoiadas
    for (const sx of [-1, 1]) {
      body.add(k.sph(0.085, green, [sx * 0.175, 0.09, -0.02], [0.75, 0.9, 1.3], [0, sx * 0.35, 0]))
      body.add(k.sph(0.06, green, [sx * 0.19, 0.022, 0.06], [1.1, 0.34, 1.3], [0, sx * -0.25, 0]))
      body.add(k.cap(0.028, 0.09, green, [sx * 0.1, 0.08, 0.13], [0.35, 0, sx * -0.15]))
      body.add(k.sph(0.04, green, [sx * 0.11, 0.02, 0.17], [1.1, 0.35, 1.2]))
    }

    rig.root.add(root)
    k.onFrame(t => {
      const puff = 0.5 + 0.5 * Math.sin(t * 3.8 - 1.8)
      throat.scale.set(1.0 + puff * 0.6, 0.78 + puff * 0.52, 0.82 + puff * 0.6)
      throat.position.z = 0.155 + puff * 0.038

      const cyc = t % 2.4
      let hop = 0
      if (cyc > 1.1 && cyc < 1.7) {
        hop = Math.sin(((cyc - 1.1) / 0.6) * Math.PI)
      }
      body.position.y = hop * 0.22
      const sy = 1 + hop * 0.18 - puff * 0.02
      const sxz = 1 / Math.sqrt(sy)
      body.scale.set(sxz, sy, sxz)
    })
  },

  /** 🐦 Passarinho — azulzinho pousado no ombro esquerdo (-X) no espaço do corpo. */
  bird: ({ k, rig }) => {
    // Apoiado num pequeno poleiro no ombro externo (-X) para ficar 100% fora da bochecha.
    const perch = k.group([-0.86, 1.44, 0.25], [0, 0.4, 0.04])
    perch.scale.setScalar(1.22)
    const bird = k.group()
    perch.add(bird)

    const blue = k.std('#38bdf8', { rough: 0.38 })
    const darkBlue = k.std('#0284c7', { rough: 0.42 })
    const chest = k.std('#e0f2fe', { rough: 0.55 })
    const beakMat = k.std('#f59e0b', { rough: 0.35 })
    const perchWood = k.std('#92400e', { rough: 0.6 })

    // poleirinho discreto que encaixa no ombro (-X) sem deixar as patinhas flutuarem
    perch.add(k.cap(0.022, 0.22, perchWood, [0.09, -0.005, -0.04], [0.25, 0, Math.PI / 2 - 0.15]))

    // pezinhos pousados
    for (const sx of [-1, 1]) {
      bird.add(k.cyl(0.011, 0.011, 0.032, beakMat, [sx * 0.036, 0.015, 0.01]))
      bird.add(k.sph(0.024, beakMat, [sx * 0.036, 0.002, 0.025], [1.1, 0.42, 1.4]))
    }

    // corpo redondinho + peito claro + asinhas dobradas
    bird.add(k.sph(0.115, blue, [0, 0.125, -0.01], [0.95, 0.92, 1.15], [-0.18, 0, 0]))
    bird.add(k.sph(0.088, chest, [0, 0.115, 0.045], [0.84, 0.86, 0.8]))
    for (const sx of [-1, 1]) {
      bird.add(k.sph(0.078, darkBlue, [sx * 0.098, 0.13, -0.02], [0.38, 0.68, 1.15], [-0.15, sx * 0.15, sx * -0.15]))
    }

    // cauda articulada (balança)
    const tailSideMat = k.std(shade('#0284c7', -0.1), { rough: 0.42 })
    const tail = k.group([0, 0.11, -0.11])
    tail.add(k.box(0.058, 0.018, 0.14, darkBlue, [0, 0.02, -0.06], 0.008, [0.35, 0, 0]))
    tail.add(k.box(0.034, 0.014, 0.115, tailSideMat, [-0.022, 0.015, -0.055], 0.006, [0.28, 0.2, 0]))
    tail.add(k.box(0.034, 0.014, 0.115, tailSideMat, [0.022, 0.015, -0.055], 0.006, [0.28, -0.2, 0]))
    bird.add(tail)

    // cabeça inclinável + penacho + bico
    const head = k.group([0, 0.235, 0.04])
    head.add(k.sph(0.09, blue, [0, 0, 0], [1.02, 0.96, 1.0]))
    head.add(k.cone(0.024, 0.065, darkBlue, [0, 0.098, -0.01], 12, [-0.35, 0, 0]))
    head.add(k.cone(0.028, 0.06, beakMat, [0, -0.01, 0.098], 14, [Math.PI / 2, 0, 0]))
    addToyEyes(k, head, 0.048, 0.015, 0.074, 0.021, { cheeks: { x: 0.064, y: -0.015, z: 0.06, r: 0.023 } })
    bird.add(head)

    rig.body.add(perch)
    k.onFrame(t => {
      tail.rotation.x = Math.sin(t * 7.2) * 0.22
      head.rotation.z = Math.sin(t * 2.1) * 0.2
      head.rotation.y = 0.12 + Math.sin(t * 1.4) * 0.22
      bird.position.y = Math.abs(Math.sin(t * 3.2)) * 0.012
    })
  },

  /** 🦋 Borboleta — asas coloridas estampadas que batem enquanto orbita suavemente. */
  butterfly: ({ k, rig }) => {
    const root = k.group()
    root.scale.setScalar(1.38)
    const bodyMat = k.std('#311042', { rough: 0.4 })
    const tipMat = k.glow('#fde047', 1.1)

    // corpo + antenas
    root.add(k.cap(0.026, 0.14, bodyMat, [0, 0, 0], [Math.PI / 2, 0, 0]))
    root.add(k.sph(0.036, bodyMat, [0, 0.012, 0.095]))
    for (const sx of [-1, 1]) {
      root.add(k.tube([[sx * 0.012, 0.03, 0.11], [sx * 0.045, 0.1, 0.16], [sx * 0.075, 0.135, 0.18]], 0.008, bodyMat, 12))
      root.add(k.sph(0.014, tipMat, [sx * 0.075, 0.135, 0.18], undefined, undefined, 10))
    }

    // forma de asa superior + inferior extrudadas
    const upperShape = new THREE.Shape()
    upperShape.moveTo(0, 0)
    upperShape.bezierCurveTo(0.08, 0.16, 0.29, 0.23, 0.29, 0.08)
    upperShape.bezierCurveTo(0.28, -0.02, 0.14, -0.04, 0, -0.02)

    const lowerShape = new THREE.Shape()
    lowerShape.moveTo(0, -0.01)
    lowerShape.bezierCurveTo(0.12, -0.02, 0.23, -0.08, 0.19, -0.18)
    lowerShape.bezierCurveTo(0.13, -0.24, 0.03, -0.14, 0, -0.04)

    const upperMat = k.std('#ec4899', { rough: 0.32, emissive: '#db2777', emissiveIntensity: 0.18 })
    const lowerMat = k.std('#8b5cf6', { rough: 0.32, emissive: '#7c3aed', emissiveIntensity: 0.18 })
    const spotCyan = k.glow('#22d3ee', 0.85)
    const spotGold = k.glow('#facc15', 0.9)

    const mkWing = (sx: number) => {
      const w = k.group([sx * 0.02, 0.01, 0.01])
      const up = k.extrude(upperShape, 0.014, upperMat, [0, 0, 0], 0.005, [Math.PI / 2, 0, 0])
      const lo = k.extrude(lowerShape, 0.014, lowerMat, [0, 0, 0], 0.005, [Math.PI / 2, 0, 0])
      if (sx < 0) {
        up.scale.x = -1
        lo.scale.x = -1
      }
      w.add(up, lo)
      w.add(k.sph(0.045, spotCyan, [sx * 0.165, 0.014, 0.088], [1.1, 0.45, 0.85], undefined, 14))
      w.add(k.sph(0.026, spotGold, [sx * 0.22, 0.014, 0.03], [1, 0.45, 1], undefined, 12))
      w.add(k.sph(0.032, spotGold, [sx * 0.1, 0.014, -0.105], [1, 0.45, 1], undefined, 12))
      root.add(w)
      return w
    }
    const wingL = mkWing(-1)
    const wingR = mkWing(1)

    rig.root.add(root)
    k.onFrame(t => {
      // órbita suave na frente/laterais com asas inclinadas para a câmera
      const a = t * 0.85 - 0.55
      const x = Math.cos(a) * 1.16
      const z = Math.sin(a) * 0.65 + 0.38
      const y = 2.34 + Math.sin(t * 2.4) * 0.18
      const dx = -Math.sin(a) * 1.16 * 0.85
      const dz = Math.cos(a) * 0.65 * 0.85
      root.position.set(x, y, z)
      root.rotation.set(0.72, Math.atan2(dx, dz) * 0.4 - 0.42, Math.sin(t * 2.4) * 0.14)

      const flap = 0.2 + Math.sin(t * 14) * 0.48
      wingL.rotation.z = -flap
      wingR.rotation.z = flap
    })
  },

  /** 🐱 Gatinho — laranja sentado com listras, bigodes finos, rabo balançando e piscada. */
  cat: ({ k, rig }) => {
    const root = k.group([1.15, 0, 0.42], [0, -0.34, 0])
    root.scale.setScalar(1.14)
    const orange = k.std('#f97316', { rough: 0.48 })
    const stripe = k.std('#c2410c', { rough: 0.55 })
    const cream = k.std('#fef3c7', { rough: 0.55 })
    const pink = k.std('#fb7185', { rough: 0.45 })
    const dark = k.std('#1f2937', { rough: 0.35 })

    // corpo sentado + peitinho claro + coxas laterais + patinhas
    root.add(k.sph(0.16, orange, [0, 0.19, 0], [0.92, 1.15, 0.96]))
    root.add(k.sph(0.11, cream, [0, 0.2, 0.08], [0.78, 0.95, 0.72]))
    for (const sx of [-1, 1]) {
      root.add(k.sph(0.085, orange, [sx * 0.11, 0.1, 0.01], [0.72, 0.95, 1.05]))
      root.add(k.cyl(0.032, 0.028, 0.16, orange, [sx * 0.06, 0.1, 0.1], 16, [0.15, 0, 0]))
      root.add(k.sph(0.036, cream, [sx * 0.06, 0.025, 0.135], [1, 0.7, 1.15]))
    }

    // coleirinha com guizo dourado
    root.add(k.tor(0.105, 0.018, k.std('#ef4444', { rough: 0.4 }), [0, 0.295, 0.02], Math.PI * 2, [Math.PI / 2, 0, 0]))
    root.add(k.sph(0.028, k.metal('#fbbf24', 0.2), [0, 0.27, 0.125]))

    // cabeça + orelhas pontudas + listras + focinho + bigodes
    const head = k.group([0, 0.41, 0.04])
    head.add(k.sph(0.16, orange, [0, 0, 0], [1.08, 0.94, 0.98]))
    head.add(k.sph(0.075, cream, [0, -0.045, 0.12], [1.15, 0.7, 0.75]))
    head.add(k.sph(0.024, pink, [0, -0.022, 0.17], [1.1, 0.75, 0.65]))

    for (const sx of [-1, 0, 1]) {
      head.add(k.box(0.018, 0.055, 0.025, stripe, [sx * 0.038, 0.1, 0.115], 0.006, [-0.35, 0, sx * -0.15]))
    }

    for (const sx of [-1, 1]) {
      const ear = k.group([sx * 0.105, 0.135, -0.01], [0.08, sx * -0.15, sx * -0.35])
      ear.add(k.cone(0.058, 0.115, orange, [0, 0.03, 0], 16))
      ear.add(k.cone(0.035, 0.075, pink, [0, 0.025, 0.025], 16))
      head.add(ear)
    }

    const { eyeL, eyeR } = addToyEyes(k, head, 0.068, 0.015, 0.135, 0.029, {
      iris: '#10b981',
      cheeks: { x: 0.105, y: -0.035, z: 0.115, r: 0.03 },
    })

    for (const sx of [-1, 1]) {
      for (const a of [-0.12, 0.12]) {
        head.add(k.cyl(0.01, 0.01, 0.12, dark, [sx * 0.115, -0.045 + a * 0.05, 0.13], 8, [0, 0, Math.PI / 2 + sx * a]))
      }
    }
    root.add(head)

    // rabo curvado bem visível na lateral direita (+X)
    const tail = k.group([0.04, 0.09, -0.11])
    tail.add(k.tube([[0, 0, 0], [0.12, 0.14, -0.08], [0.2, 0.28, -0.02], [0.18, 0.37, 0.04]], 0.03, orange, 24))
    tail.add(k.sph(0.034, cream, [0.18, 0.37, 0.04]))
    root.add(tail)

    rig.root.add(root)
    k.onFrame(t => {
      tail.rotation.z = Math.sin(t * 3.1) * 0.24
      tail.rotation.y = Math.sin(t * 1.55) * 0.16
      head.rotation.z = Math.sin(t * 1.4) * 0.07
      const bl = blinkScale(t, 3.4, 0.15)
      eyeL.scale.y = bl
      eyeR.scale.y = bl
    })
  },

  /** 🫧 Gosminha — blob translúcido verde/rosa com núcleo fofo que pula e achata. */
  slime: ({ k, rig }) => {
    const root = k.group([1.15, 0, 0.42], [0, -0.34, 0])
    root.scale.setScalar(1.18)
    const jelly = k.group()
    root.add(jelly)

    // núcleo interno rosa vibrante + bolhinhas internas
    const core = k.sph(0.13, k.glow('#ff2d85', 0.9, { rough: 0.2 }), [0, 0.15, 0.0], [1.1, 0.85, 1.0])
    core.renderOrder = 1
    jelly.add(core)
    const bubMat = k.glow('#ff70b8', 0.8, { rough: 0.15 })
    for (const p of [
      [-0.085, 0.24, 0.03, 0.032],
      [0.09, 0.21, -0.02, 0.028],
      [0.01, 0.3, 0.02, 0.024],
    ] as const) {
      const b = k.sph(p[3], bubMat, [p[0], p[1], p[2]], undefined, undefined, 14)
      b.renderOrder = 1
      jelly.add(b)
    }

    // corpo externo translúcido verde-esmeralda cristalino
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#22c55e'),
      emissive: new THREE.Color('#16a34a'),
      emissiveIntensity: 0.16,
      roughness: 0.06,
      metalness: 0,
      transparent: true,
      opacity: 0.44,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      depthWrite: false,
    })
    k.disposables.push(shellMat)
    const shell = k.lathe(
      [
        [0.001, 0],
        [0.215, 0],
        [0.245, 0.08],
        [0.215, 0.21],
        [0.145, 0.33],
        [0.055, 0.39],
        [0.001, 0.41],
      ],
      shellMat,
      [0, 0, 0],
      32
    )
    shell.renderOrder = 2
    jelly.add(shell)

    // gotinha brilhante de destaque no topo
    const drop = k.sph(0.038, k.basic('#ecfdf5', 0.92), [-0.075, 0.3, 0.105], [1.2, 0.7, 0.6], [0.4, -0.4, 0.4], 12)
    drop.renderOrder = 3
    jelly.add(drop)

    // carinha fofa na frente
    const face = k.group([0, 0.17, 0.205])
    const { eyeL, eyeR } = addToyEyes(k, face, 0.072, 0.02, 0.0, 0.026, {
      cheeks: { x: 0.105, y: -0.02, z: -0.015, r: 0.034 },
    })
    const smile = k.tor(0.032, 0.01, k.std('#111827'), [0, -0.025, 0.005], Math.PI * 0.85, [0, 0, Math.PI + (Math.PI * 0.15) / 2])
    face.add(smile)
    face.traverse(o => {
      o.renderOrder = 3
    })
    jelly.add(face)

    rig.root.add(root)
    k.onFrame(t => {
      // em t=0.9 fica com leve achatamento fofo (squash) bem apoiado no chão
      const u = (t * 1.4 + 0.35) % 1
      let y = 0
      let sy = 1
      if (u < 0.55) {
        const arc = Math.sin((u / 0.55) * Math.PI)
        y = arc * 0.24
        sy = 1 + arc * 0.22
      } else {
        const land = Math.sin(((u - 0.55) / 0.45) * Math.PI)
        sy = 1 - land * 0.22
      }
      const sxz = 1 / Math.sqrt(sy)
      jelly.position.y = y
      jelly.scale.set(sxz, sy, sxz)
      const bl = blinkScale(t, 3.6, 0.25)
      eyeL.scale.y = bl
      eyeR.scale.y = bl
    })
  },

  /** 🤖 Robozinho Voador — esférico branco/ciano flutuando ao lado da cabeça com rotor e olho LED. */
  drone: ({ k, rig }) => {
    const root = k.group([1.26, 2.34, 0.3], [0, -0.34, 0])
    root.scale.setScalar(1.16)
    const white = k.std('#f8fafc', { rough: 0.22 })
    const metal = k.metal('#94a3b8', 0.25)
    const visor = k.std('#0f172a', { rough: 0.12 })
    const cyanGlow = k.glow('#06b6d4', 1.25)
    const ledGlow = k.glow('#22d3ee', 1.55)

    // esfera principal + visor frontal + aros laterais metálicos
    root.add(k.sph(0.17, white))
    root.add(k.sph(0.125, visor, [0, 0.01, 0.075], [1.12, 0.78, 0.8]))
    for (const sx of [-1, 1]) {
      root.add(k.cyl(0.055, 0.055, 0.045, metal, [sx * 0.165, 0, 0], 18, [0, 0, Math.PI / 2]))
      root.add(k.tor(0.042, 0.01, cyanGlow, [sx * 0.188, 0, 0], Math.PI * 2, [0, Math.PI / 2, 0]))
    }

    // olhos LED cianos que piscam
    const eyeL = k.box(0.036, 0.048, 0.02, ledGlow, [-0.048, 0.015, 0.168], 0.014)
    const eyeR = k.box(0.036, 0.048, 0.02, ledGlow, [0.048, 0.015, 0.168], 0.014)
    root.add(eyeL, eyeR)

    // anel luminoso ao redor
    const halo = k.tor(0.245, 0.018, cyanGlow, [0, -0.02, 0], Math.PI * 2, [Math.PI / 2 + 0.12, 0, 0])
    root.add(halo)

    // mastro + hélice no topo
    root.add(k.cyl(0.02, 0.026, 0.08, metal, [0, 0.19, 0]))
    const rotor = k.group([0, 0.23, 0])
    rotor.add(k.sph(0.028, ledGlow))
    rotor.add(k.box(0.28, 0.012, 0.036, metal, [0, 0, 0], 0.005, [0.15, 0, 0]))
    rotor.add(k.box(0.036, 0.012, 0.28, metal, [0, 0, 0], 0.005, [0, 0, -0.15]))
    root.add(rotor)

    // propulsor inferior brilhante
    root.add(k.cone(0.068, 0.085, cyanGlow, [0, -0.195, 0], 16, [Math.PI, 0, 0]))

    rig.root.add(root)
    k.onFrame(t => {
      root.position.y = 2.34 + Math.sin(t * 2.8) * 0.08
      root.rotation.z = Math.sin(t * 1.9) * 0.08
      rotor.rotation.y = t * 18
      halo.rotation.z = t * 1.5
      const bl = blinkScale(t, 3.2, 0.3)
      eyeL.scale.y = bl
      eyeR.scale.y = bl
    })
  },

  /** 👻 Fantasminha — branco translúcido-azulado flutuando com barra ondulada e carinha tímida. */
  ghost: ({ k, rig }) => {
    const root = k.group([-1.18, 1.62, 0.34], [0, 0.34, 0])
    root.scale.setScalar(1.16)

    const core = k.sph(0.115, k.glow('#dbeafe', 0.55, { rough: 0.4 }), [0, 0.04, -0.01], [0.95, 1.15, 0.95])
    core.renderOrder = 1
    core.castShadow = false
    root.add(core)

    const ghostMat = k.std('#eff6ff', {
      rough: 0.22,
      emissive: '#60a5fa',
      emissiveIntensity: 0.45,
      opacity: 0.8,
    })

    const dome = k.dome(0.175, ghostMat, [0, 0.05, 0], [1, 1.15, 1])
    const skirt = k.cyl(0.175, 0.2, 0.22, ghostMat, [0, -0.06, 0], 28, undefined, true)
    dome.renderOrder = 2
    skirt.renderOrder = 2
    dome.castShadow = false
    skirt.castShadow = false
    root.add(dome, skirt)

    // barra ondulada animada (8 lóbulos arredondados)
    const lobes: THREE.Mesh[] = []
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const l = k.sph(0.068, ghostMat, [Math.cos(a) * 0.145, -0.17, Math.sin(a) * 0.145], [1, 1.15, 1], undefined, 14)
      l.renderOrder = 2
      l.castShadow = false
      root.add(l)
      lobes.push(l)
    }

    const mkArm = (sx: number) => {
      const a = k.cap(0.04, 0.08, ghostMat, [sx * 0.18, -0.01, 0.04], [0, 0, sx * -0.85])
      a.renderOrder = 2
      a.castShadow = false
      root.add(a)
      return a
    }
    const armL = mkArm(-1)
    const armR = mkArm(1)

    const face = k.group([0, 0.06, 0.16])
    addToyEyes(k, face, 0.058, 0.02, 0, 0.026, {
      cheeks: { x: 0.095, y: -0.022, z: -0.02, r: 0.034 },
    })
    face.add(k.sph(0.02, k.std('#1e293b'), [0, -0.03, 0.008], [1, 1.25, 0.6]))
    face.traverse(o => {
      o.renderOrder = 3
      o.castShadow = false
    })
    root.add(face)

    rig.root.add(root)
    k.onFrame(t => {
      root.position.y = 1.62 + Math.sin(t * 2.4) * 0.09
      root.rotation.z = Math.sin(t * 1.6) * 0.08
      armL.rotation.z = 0.85 + Math.sin(t * 3.0) * 0.18
      armR.rotation.z = -0.85 - Math.sin(t * 3.0 + 0.6) * 0.18
      for (let i = 0; i < lobes.length; i++) {
        lobes[i].position.y = -0.17 + Math.sin(t * 5.2 + i * 0.85) * 0.035
      }
    })
  },
}

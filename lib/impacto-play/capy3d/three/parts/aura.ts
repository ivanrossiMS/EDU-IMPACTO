import * as THREE from 'three'
import { glowSprite, hash01, particleField, type Kit, type V3 } from '../kit'
import type { PartBuilders } from '../types'

/**
 * Auras e efeitos (slot `aura`).
 * Anexadas a `rig.root` (espaço do mundo).
 * Limites visíveis: |x| < 1.8, 0 < y < 3.4, z ∈ [-1, 1.2].
 * IMPORTANTE: em qualquer instante `t` (incluindo snapshots t ≈ 0.4–0.9s),
 * todas as partículas devem estar bem distribuídas ao redor da capivara.
 */

const TAU = Math.PI * 2

/** Estrelinha 4 pontas nítida em canvas (billboard para brilhos e magia). */
function starSparkleTex(k: Kit, color = '#ffffff'): THREE.CanvasTexture {
  return k.canvasTex(`aura_sparkle:${color}`, 96, 96, (ctx, w, h) => {
    const cx = w / 2
    const cy = h / 2
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.46)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.28, color)
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    const rOut = w * 0.44
    const rIn = w * 0.1
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? rOut : rIn
      const a = (i / 8) * TAU
      const px = cx + Math.cos(a) * r
      const py = cy + Math.sin(a) * r
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fill()
  })
}

/** Floco de neve cristalino 6 pontas bem legível. */
function snowflakeTex(k: Kit): THREE.CanvasTexture {
  return k.canvasTex('aura_snowflake_v2', 96, 96, (ctx, w, h) => {
    const cx = w / 2
    const cy = h / 2
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, w * 0.45)
    g.addColorStop(0, 'rgba(224,242,254,0.45)')
    g.addColorStop(1, 'rgba(224,242,254,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)

    ctx.strokeStyle = '#ffffff'
    ctx.lineCap = 'round'
    ctx.lineWidth = 6
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.lineTo(cx + ca * 38, cy + sa * 38)
      ctx.stroke()
      for (const d of [19, 30]) {
        const bx = cx + ca * d
        const by = cy + sa * d
        for (const s of [-1, 1]) {
          const ba = a + s * 0.72
          ctx.beginPath()
          ctx.moveTo(bx, by)
          ctx.lineTo(bx + Math.cos(ba) * 11, by + Math.sin(ba) * 11)
          ctx.stroke()
        }
      }
    }
  })
}

/** Coração branco nítido para colorir via PointsMaterial. */
function heartTex(k: Kit): THREE.CanvasTexture {
  return k.canvasTex('aura_heart_v2', 96, 96, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    const cx = w / 2
    const cy = h * 0.44
    const s = w * 0.36
    ctx.moveTo(cx, cy + s * 1.05)
    ctx.bezierCurveTo(cx - s * 1.45, cy + s * 0.1, cx - s * 1.1, cy - s * 0.95, cx, cy - s * 0.35)
    ctx.bezierCurveTo(cx + s * 1.1, cy - s * 0.95, cx + s * 1.45, cy + s * 0.1, cx, cy + s * 1.05)
    ctx.fill()
  })
}

/** Notas musicais desenhadas em branco puro com brilho suave para destacar em qualquer fundo. */
function musicNoteTex(k: Kit, beamed: boolean): THREE.CanvasTexture {
  return k.canvasTex(`aura_note_v2:${beamed ? 'double' : 'single'}`, 96, 96, (ctx, w, h) => {
    ctx.shadowColor = 'rgba(255,255,255,0.85)'
    ctx.shadowBlur = 10
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#ffffff'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    if (!beamed) {
      ctx.beginPath()
      ctx.ellipse(w * 0.38, h * 0.72, 17, 13, -0.35, 0, TAU)
      ctx.fill()
      ctx.lineWidth = 9
      ctx.beginPath()
      ctx.moveTo(w * 0.5, h * 0.7)
      ctx.lineTo(w * 0.5, h * 0.2)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(w * 0.5, h * 0.2)
      ctx.quadraticCurveTo(w * 0.84, h * 0.28, w * 0.73, h * 0.46)
      ctx.stroke()
    } else {
      ctx.beginPath()
      ctx.ellipse(w * 0.25, h * 0.74, 14, 11, -0.35, 0, TAU)
      ctx.ellipse(w * 0.7, h * 0.66, 14, 11, -0.35, 0, TAU)
      ctx.fill()
      ctx.lineWidth = 8
      ctx.beginPath()
      ctx.moveTo(w * 0.34, h * 0.72)
      ctx.lineTo(w * 0.34, h * 0.26)
      ctx.lineTo(w * 0.79, h * 0.18)
      ctx.lineTo(w * 0.79, h * 0.64)
      ctx.stroke()
      ctx.lineWidth = 11
      ctx.beginPath()
      ctx.moveTo(w * 0.34, h * 0.28)
      ctx.lineTo(w * 0.79, h * 0.2)
      ctx.stroke()
    }
  })
}

/** Bolha de sabão translúcida com reflexo arco-íris. */
function bubbleTex(k: Kit): THREE.CanvasTexture {
  return k.canvasTex('aura_bubble_v2', 96, 96, (ctx, w, h) => {
    const cx = w / 2
    const cy = h / 2
    const r = w * 0.42
    const g = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, r)
    g.addColorStop(0, 'rgba(255,255,255,0.06)')
    g.addColorStop(0.7, 'rgba(125,211,252,0.34)')
    g.addColorStop(0.92, 'rgba(244,180,255,0.72)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, TAU)
    ctx.fill()

    ctx.strokeStyle = 'rgba(255,255,255,0.85)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(cx, cy, r * 0.9, 0, TAU)
    ctx.stroke()

    ctx.fillStyle = 'rgba(255,255,255,0.95)'
    ctx.beginPath()
    ctx.ellipse(cx - r * 0.36, cy - r * 0.36, r * 0.22, r * 0.11, -0.7, 0, TAU)
    ctx.fill()
  })
}

/** Chama estilizada em gota para aura de fogo. */
function flameTex(k: Kit): THREE.CanvasTexture {
  return k.canvasTex('aura_flame_v2', 96, 96, (ctx, w, h) => {
    const cx = w / 2
    const g = ctx.createRadialGradient(cx, h * 0.65, 4, cx, h * 0.55, w * 0.44)
    g.addColorStop(0, 'rgba(255,245,180,1)')
    g.addColorStop(0.42, 'rgba(255,155,30,0.9)')
    g.addColorStop(0.82, 'rgba(255,70,0,0.45)')
    g.addColorStop(1, 'rgba(255,50,0,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(cx, h * 0.08)
    ctx.bezierCurveTo(w * 0.88, h * 0.45, w * 0.82, h * 0.9, cx, h * 0.92)
    ctx.bezierCurveTo(w * 0.18, h * 0.9, w * 0.12, h * 0.45, cx, h * 0.08)
    ctx.fill()
  })
}

/** Anel cilíndrico fora do corpo (r ∈ [rMin, rMax]) para não esconder atrás da capivara. */
function ringOrbit(i: number, t: number, speed: number, rMin: number, rMax: number, yMin: number, yMax: number, out: V3): void {
  const a0 = hash01(i * 7 + 1) * TAU
  const dir = i % 2 === 0 ? 1 : -1
  const a = a0 + dir * t * speed * (0.6 + hash01(i * 11 + 3) * 0.7)
  const rad = rMin + hash01(i * 13 + 5) * (rMax - rMin)
  const y = yMin + hash01(i * 17 + 7) * (yMax - yMin) + Math.sin(t * 2 + i) * 0.12
  out[0] = Math.cos(a) * rad
  out[1] = Math.max(0.15, Math.min(3.32, y))
  out[2] = Math.sin(a) * rad * 0.72 + 0.15
}

/** Segmentos retos angulosos entre pontos 3D (para raios elétricos pontiagudos). */
function addJaggedBolt(k: Kit, parent: THREE.Group, pts: V3[], radius: number, mat: THREE.Material): void {
  const up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < pts.length - 1; i++) {
    const a = new THREE.Vector3(...pts[i])
    const b = new THREE.Vector3(...pts[i + 1])
    const dir = new THREE.Vector3().subVectors(b, a)
    const len = dir.length()
    if (len < 0.001) continue
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5)
    const seg = k.cyl(radius, radius * 0.9, len + radius * 0.4, mat, [mid.x, mid.y, mid.z], 8)
    seg.quaternion.setFromUnitVectors(up, dir.normalize())
    seg.castShadow = false
    parent.add(seg)
  }
}

export const AURA: PartBuilders = {
  /** ✨ Brilhinhos — estrelinhas douradas e brancas que piscam e giram em volta. */
  sparkles: ({ k, rig }) => {
    const goldTex = starSparkleTex(k, '#fde047')
    const whiteTex = starSparkleTex(k, '#ffffff')
    rig.root.add(
      particleField(
        k,
        24,
        goldTex,
        0.52,
        (i, t, out) => ringOrbit(i, t, 0.55, 0.96, 1.56, 0.3, 3.05, out),
        { color: '#fde047', additive: true }
      )
    )
    rig.root.add(
      particleField(
        k,
        20,
        whiteTex,
        0.34,
        (i, t, out) => ringOrbit(i + 50, t, 0.72, 0.92, 1.6, 0.35, 3.15, out),
        { color: '#ffffff', additive: true }
      )
    )

    // estrelinhas 3D em octaedro brilhante (nunca achatam de lado) que piscam e giram
    const starMat = k.glow('#fef08a', 1.35)
    const stars: Array<{ g: THREE.Group; i: number }> = []
    for (let i = 0; i < 8; i++) {
      const g = k.group()
      const v = k.sph(0.055, starMat, undefined, [0.35, 1.85, 0.35], undefined, 10)
      const h = k.sph(0.055, starMat, undefined, [1.85, 0.35, 0.35], undefined, 10)
      const d = k.sph(0.055, starMat, undefined, [0.35, 0.35, 1.85], undefined, 10)
      v.castShadow = h.castShadow = d.castShadow = false
      g.add(v, h, d)
      rig.root.add(g)
      stars.push({ g, i })
    }
    const pos: V3 = [0, 0, 0]
    k.onFrame(t => {
      for (const { g, i } of stars) {
        ringOrbit(i * 3 + 12, t, 0.5, 1.04, 1.5, 0.45, 2.95, pos)
        g.position.set(pos[0], pos[1], pos[2])
        const pulse = 0.5 + 0.65 * Math.max(0, Math.sin(t * 4.5 + i * 1.15))
        g.scale.setScalar(pulse)
        g.rotation.y = t * 2.0 + i
      }
    })
  },

  /** 🫧 Bolhas — bolhas de sabão translúcidas subindo e oscilando. */
  bubbles: ({ k, rig }) => {
    const tex = bubbleTex(k)
    rig.root.add(
      particleField(
        k,
        22,
        tex,
        0.44,
        (i, t, out) => {
          const u = (t * (0.16 + hash01(i * 5) * 0.14) + hash01(i * 19 + 2)) % 1
          const a = hash01(i * 11) * TAU + Math.sin(t * 1.3 + i) * 0.3
          const rad = 0.98 + hash01(i * 17) * 0.58
          out[0] = Math.cos(a) * rad + Math.sin(t * 2.1 + i) * 0.09
          out[1] = 0.2 + u * 3.05
          out[2] = Math.sin(a) * rad * 0.65 + 0.2
        },
        { opacity: 0.95 }
      )
    )

    // bolhas 3D esféricas translúcidas com fade suave por escala
    const bMat = k.glass('#bae6fd', 0.46)
    const shineMat = k.basic('#ffffff', 0.85)
    const bubbles: Array<{ g: THREE.Group; i: number }> = []
    for (let i = 0; i < 12; i++) {
      const r = 0.1 + hash01(i * 23) * 0.075
      const g = k.group()
      const s = k.sph(r, bMat, undefined, undefined, undefined, 20)
      s.castShadow = false
      const hi = k.sph(r * 0.25, shineMat, [-r * 0.36, r * 0.38, r * 0.56], [1.2, 0.7, 0.5], undefined, 10)
      hi.castShadow = false
      g.add(s, hi)
      rig.root.add(g)
      bubbles.push({ g, i })
    }
    k.onFrame(t => {
      for (const { g, i } of bubbles) {
        const u = (t * (0.15 + hash01(i * 9) * 0.1) + hash01(i * 31 + 4)) % 1
        const a = hash01(i * 13 + 7) * TAU
        const rad = 1.02 + hash01(i * 29) * 0.52
        g.position.set(
          Math.cos(a) * rad + Math.sin(t * 2.0 + i * 1.7) * 0.12,
          0.22 + u * 3.0,
          Math.sin(a) * rad * 0.65 + 0.22
        )
        const s = 0.35 + 0.75 * Math.sin(u * Math.PI)
        g.scale.setScalar(s)
      }
    })
  },

  /** 💖 Corações — corações rosados/vermelhos subindo, balançando e sumindo com o tamanho. */
  hearts: ({ k, rig }) => {
    const tex = heartTex(k)
    // distribui nas laterais para não tampar o rosto/focinho da capivara
    const sideAngle = (idx: number) => (idx % 2 === 0 ? 0 : Math.PI) + (hash01(idx * 17 + 3) - 0.5) * 1.45
    const place = (offset: number) => (i: number, t: number, out: V3) => {
      const idx = i + offset
      const u = (t * (0.18 + hash01(idx * 7) * 0.12) + hash01(idx * 13 + 1)) % 1
      const a = sideAngle(idx)
      const rad = 1.05 + hash01(idx * 23) * 0.52
      out[0] = Math.cos(a) * rad + Math.sin(t * 2.4 + idx) * 0.1
      out[1] = 0.24 + u * 2.98
      out[2] = Math.sin(a) * rad * 0.65 + 0.18
    }
    rig.root.add(particleField(k, 18, tex, 0.48, place(0), { color: '#ff3b8d', opacity: 0.96 }))
    rig.root.add(particleField(k, 14, tex, 0.34, place(100), { color: '#fb7185', opacity: 0.92 }))

    const shape = k.heartShape(0.26)
    const matPink = k.glow('#ff4d8d', 0.95)
    const matRed = k.glow('#f43f5e', 0.95)
    const hearts: Array<{ m: THREE.Mesh; i: number }> = []
    for (let i = 0; i < 12; i++) {
      const m = k.extrude(shape, 0.04, i % 2 === 0 ? matPink : matRed, [0, 1, 0], 0.01)
      m.castShadow = false
      rig.root.add(m)
      hearts.push({ m, i })
    }
    k.onFrame(t => {
      for (const { m, i } of hearts) {
        const u = (t * (0.18 + hash01(i * 11) * 0.1) + hash01(i * 29 + 5)) % 1
        const a = sideAngle(i + 200)
        const rad = 1.12 + hash01(i * 37) * 0.46
        m.position.set(
          Math.cos(a) * rad + Math.sin(t * 2.5 + i * 1.4) * 0.1,
          0.26 + u * 2.96,
          Math.sin(a) * rad * 0.6 + 0.22
        )
        const s = 0.25 + 0.95 * Math.sin(u * Math.PI)
        m.scale.setScalar(s)
        m.rotation.z = Math.sin(t * 2.8 + i) * 0.24
        m.rotation.y = Math.sin(t * 1.5 + i) * 0.32
      }
    })
  },

  /** 🎵 Notas Musicais — notas ♪ ♫ coloridas flutuando em ondas suaves. */
  music: ({ k, rig }) => {
    const eighth = musicNoteTex(k, false)
    const beamed = musicNoteTex(k, true)
    const palette = [
      { tex: eighth, color: '#67e8f9', offset: 0 },
      { tex: beamed, color: '#f9a8d4', offset: 30 },
      { tex: eighth, color: '#fef08a', offset: 60 },
      { tex: beamed, color: '#d8b4fe', offset: 90 },
    ]
    for (const p of palette) {
      rig.root.add(
        particleField(
          k,
          8,
          p.tex,
          0.64,
          (i, t, out) => {
            const idx = i + p.offset
            const u = (t * 0.15 + hash01(idx * 13 + 3)) % 1
            const baseSide = idx % 2 === 0 ? 0 : Math.PI
            const a = baseSide + (hash01(idx * 19 + 1) - 0.5) * 1.5 + Math.sin(t * 0.6 + idx) * 0.22
            const rad = 1.06 + hash01(idx * 23) * 0.52
            out[0] = Math.cos(a) * rad + Math.sin(t * 2.6 + idx) * 0.1
            out[1] = 0.32 + u * 2.9 + Math.sin(t * 3.2 + idx) * 0.12
            out[2] = Math.sin(a) * rad * 0.65 + 0.18
          },
          { color: p.color, additive: true }
        )
      )
    }
  },

  /** ⭐ Estrelas Orbitais — 6 estrelas 3D extrudadas douradas emissivas em anel inclinado. */
  stars: ({ k, rig }) => {
    const starShape = k.starShape(0.18, 0.08, 5)
    const starMat = k.glow('#f59e0b', 1.05, { rough: 0.22, metal: 0.35 })
    const ringPivot = k.group([0, 1.54, 0.08], [0.38, 0, -0.24])
    const stars: THREE.Mesh[] = []
    const count = 6
    const R = 1.36
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU
      const m = k.extrude(starShape, 0.055, starMat, [Math.cos(a) * R, 0, Math.sin(a) * R], 0.012)
      m.castShadow = false
      ringPivot.add(m)
      stars.push(m)
    }
    rig.root.add(ringPivot)

    rig.root.add(
      particleField(
        k,
        26,
        glowSprite('#fde047'),
        0.24,
        (i, t, out) => {
          const a = (i / 26) * TAU + t * 0.95
          const rr = R + (hash01(i * 11) - 0.5) * 0.26
          const lx = Math.cos(a) * rr
          const lz = Math.sin(a) * rr
          const ly = (hash01(i * 17) - 0.5) * 0.16
          out[0] = lx * Math.cos(-0.24) - ly * Math.sin(-0.24)
          out[1] = 1.54 + lx * Math.sin(-0.24) + ly * Math.cos(-0.24) + lz * Math.sin(0.38)
          out[2] = 0.08 + lz * Math.cos(0.38)
        },
        { color: '#fde047', additive: true }
      )
    )

    k.onFrame(t => {
      ringPivot.rotation.y = t * 0.95
      for (let i = 0; i < stars.length; i++) {
        stars[i].rotation.y = t * 2.4 + i
        stars[i].rotation.z = Math.sin(t * 2 + i) * 0.25
      }
    })
  },

  /** 🎉 Confete — papeizinhos coloridos girando e caindo ao redor. */
  confetti: ({ k, rig }) => {
    const colors = ['#ec4899', '#22d3ee', '#facc15', '#4ade80', '#f97316', '#a855f7']
    const mats = colors.map(c =>
      k.std(c, { rough: 0.35, emissive: c, emissiveIntensity: 0.35, side: THREE.DoubleSide })
    )
    const pieces: Array<{ m: THREE.Mesh; i: number }> = []
    for (let i = 0; i < 40; i++) {
      const w = i % 3 === 0 ? 0.11 : 0.14
      const h = i % 3 === 0 ? 0.11 : 0.072
      const m = k.plane(w, h, mats[i % mats.length], [0, 1, 0])
      m.castShadow = false
      rig.root.add(m)
      pieces.push({ m, i })
    }
    rig.root.add(
      particleField(
        k,
        24,
        glowSprite('#ffffff'),
        0.18,
        (i, t, out) => {
          const u = (t * (0.2 + hash01(i * 5) * 0.14) + hash01(i * 19)) % 1
          const a = hash01(i * 11) * TAU
          const rad = 0.95 + hash01(i * 23) * 0.65
          out[0] = Math.cos(a) * rad + Math.sin(t * 2.2 + i) * 0.1
          out[1] = 3.28 - u * 3.08
          out[2] = Math.sin(a) * rad * 0.65 + 0.2
        },
        { color: '#fde047', opacity: 0.95 }
      )
    )
    k.onFrame(t => {
      for (const { m, i } of pieces) {
        const u = (t * (0.22 + hash01(i * 7) * 0.14) + hash01(i * 31 + 2)) % 1
        const a = hash01(i * 13 + 5) * TAU
        const rad = 0.96 + hash01(i * 17) * 0.66
        m.position.set(
          Math.cos(a) * rad + Math.sin(t * 2.4 + i) * 0.14,
          3.28 - u * 3.08,
          Math.sin(a) * rad * 0.68 + 0.2
        )
        m.rotation.set(t * 4.5 + i, t * 3.2 + i * 0.7, t * 2.7 + i * 1.3)
      }
    })
  },

  /** ❄️ Neve Mágica — flocos brancos cristalinos e brilho azulado caindo suavemente. */
  snow: ({ k, rig }) => {
    const flake = snowflakeTex(k)
    const soft = glowSprite('#e0f2fe')
    const fallPlace = (offset: number, speedBase: number) => (i: number, t: number, out: V3) => {
      const idx = i + offset
      const u = (t * (speedBase + hash01(idx * 9) * 0.08) + hash01(idx * 19 + 4)) % 1
      const a = hash01(idx * 13 + 1) * TAU
      const rad = 0.94 + hash01(idx * 29) * 0.68
      out[0] = Math.cos(a) * rad + Math.sin(t * 1.4 + idx * 0.8) * 0.15
      out[1] = 3.3 - u * 3.12
      out[2] = Math.sin(a) * rad * 0.68 + 0.18
    }
    rig.root.add(particleField(k, 28, flake, 0.44, fallPlace(0, 0.12), { color: '#ffffff', opacity: 0.96 }))
    rig.root.add(particleField(k, 22, soft, 0.26, fallPlace(80, 0.16), { color: '#bae6fd', additive: true }))
  },

  /** 🔥 Aura de Fogo — chamas aditivas e faíscas subindo dos pés e laterais (laranja → amarelo). */
  fire: ({ k, rig }) => {
    const tex = flameTex(k)
    const ember = glowSprite('#facc15')
    // camada de base densa nos pés e tornozelos
    rig.root.add(
      particleField(
        k,
        36,
        tex,
        0.92,
        (i, t, out) => {
          const u = (t * (0.48 + hash01(i * 11) * 0.25) + hash01(i * 19 + 1)) % 1
          const a = hash01(i * 7 + 3) * TAU + Math.sin(t * 3.4 + i) * 0.18
          const rad = 0.8 + hash01(i * 13) * 0.38
          out[0] = Math.cos(a) * rad
          out[1] = 0.14 + u * 1.15
          out[2] = Math.sin(a) * rad * 0.72 + 0.12
        },
        { color: '#ff5500', additive: true }
      )
    )
    // línguas de fogo laranja-amarelo subindo ao redor do corpo
    rig.root.add(
      particleField(
        k,
        36,
        tex,
        0.68,
        (i, t, out) => {
          const u = (t * (0.42 + hash01(i * 7) * 0.24) + hash01(i * 23 + 3)) % 1
          const a = hash01(i * 11 + 2) * TAU + Math.sin(t * 3 + i) * 0.15
          const rad = (0.86 + hash01(i * 17) * 0.4) * (1 + u * 0.14)
          out[0] = Math.cos(a) * rad
          out[1] = 0.24 + u * 2.25
          out[2] = Math.sin(a) * rad * 0.7 + 0.1
        },
        { color: '#ff8c00', additive: true }
      )
    )
    // faíscas brilhantes amarelas subindo mais alto
    rig.root.add(
      particleField(
        k,
        30,
        ember,
        0.34,
        (i, t, out) => {
          const u = (t * (0.55 + hash01(i * 13) * 0.3) + hash01(i * 31 + 5)) % 1
          const a = hash01(i * 19 + 1) * TAU
          const rad = 0.9 + hash01(i * 29) * 0.54
          out[0] = Math.cos(a) * rad + Math.sin(t * 4.5 + i) * 0.08
          out[1] = 0.22 + u * 2.95
          out[2] = Math.sin(a) * rad * 0.7 + 0.14
        },
        { color: '#fde047', additive: true }
      )
    )

    // chamas 3D translúcidas em AdditiveBlending (brilho suave sem parecer cone sólido)
    const outerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ff4500'),
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const innerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffae00'),
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    k.disposables.push(outerMat, innerMat)
    const profile: Array<[number, number]> = [
      [0.001, 0],
      [0.14, 0.08],
      [0.16, 0.22],
      [0.11, 0.42],
      [0.045, 0.65],
      [0.001, 0.85],
    ]
    const tongues: Array<{ m: THREE.Mesh; a: number; i: number }> = []
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + 0.2
      const r = 0.86 + (i % 2) * 0.14
      const m = k.lathe(profile, i % 2 === 0 ? outerMat : innerMat, [Math.cos(a) * r, 0.04, Math.sin(a) * r * 0.76], 14)
      m.castShadow = false
      rig.root.add(m)
      tongues.push({ m, a, i })
    }
    k.onFrame(t => {
      for (const fl of tongues) {
        const flick = 0.85 + 0.42 * Math.sin(t * 10 + fl.i * 1.9)
        fl.m.scale.set(0.95 + 0.14 * Math.cos(t * 8 + fl.i), flick, 0.95)
        fl.m.rotation.z = Math.sin(t * 7 + fl.i) * 0.18 - Math.cos(fl.a) * 0.14
        fl.m.rotation.x = Math.sin(fl.a) * 0.14
      }
    })
  },

  /** ⚡ Raios — zigue-zagues elétricos azul-ciano angulosos com flashes aleatórios determinísticos. */
  lightning: ({ k, rig }) => {
    const outerGlowMat = k.glow('#06b6d4', 1.55)
    const coreMat = k.glow('#e0f7ff', 2.0)
    const bolts: Array<{ g: THREE.Group; i: number }> = []

    // distribui os raios nas laterais para emoldurar a capivara sem cobrir o rosto
    const boltAngles = [-0.45, 0.15, 0.6, Math.PI - 0.6, Math.PI - 0.15, Math.PI + 0.45, -0.8, Math.PI + 0.8]
    for (let i = 0; i < 8; i++) {
      const g = k.group()
      const a = boltAngles[i]
      const rad = 1.04 + (i % 2) * 0.2
      const bx = Math.cos(a) * rad
      const bz = Math.sin(a) * rad * 0.6 + 0.06
      const y0 = 0.35 + (i % 3) * 0.52
      const pts: V3[] = []
      const segs = 6
      for (let s = 0; s <= segs; s++) {
        const u = s / segs
        const dir = s % 2 === 0 ? 1 : -1
        const jx = s === 0 || s === segs ? 0 : dir * (0.1 + hash01(i * 31 + s * 7) * 0.14)
        const jz = s === 0 || s === segs ? 0 : (hash01(i * 41 + s * 11) - 0.5) * 0.16
        pts.push([bx + jx, y0 + u * 1.2, bz + jz])
      }
      addJaggedBolt(k, g, pts, 0.026, outerGlowMat)
      addJaggedBolt(k, g, pts, 0.012, coreMat)
      // raminho lateral curto
      const branchStart = pts[2]
      const branchEnd: V3 = [branchStart[0] + (bx >= 0 ? 0.22 : -0.22), branchStart[1] + 0.28, branchStart[2] + 0.08]
      addJaggedBolt(k, g, [branchStart, branchEnd], 0.014, outerGlowMat)
      rig.root.add(g)
      bolts.push({ g, i })
    }

    // brilho elétrico ciano ao redor dos raios
    rig.root.add(
      particleField(
        k,
        28,
        glowSprite('#22d3ee'),
        0.44,
        (i, t, out) => {
          const tick = Math.floor(t * 9 + i * 0.3)
          const a = hash01(tick * 13 + i * 7) * TAU
          const rad = 0.94 + hash01(tick * 19 + i * 11) * 0.58
          out[0] = Math.cos(a) * rad
          out[1] = 0.35 + hash01(tick * 23 + i * 5) * 2.75
          out[2] = Math.sin(a) * rad * 0.68 + 0.15
        },
        { color: '#22d3ee', additive: true }
      )
    )

    k.onFrame(t => {
      for (const { g, i } of bolts) {
        const step = Math.floor(t * 8)
        const h = hash01(step * 29 + i * 17)
        const on = h > 0.42 || (step + i) % 2 === 0
        g.visible = on
        const s = 0.85 + hash01(step * 7 + i) * 0.32
        g.scale.set(s, 1, s)
      }
    })
  },

  /** 💫 Anel de Poder — dois anéis emissivos dourado/violeta girando + brilho no chão + partículas. */
  ring: ({ k, rig }) => {
    const goldMat = k.glow('#f59e0b', 1.15, { rough: 0.25, metal: 0.35 })
    const violetMat = k.glow('#9333ea', 1.25, { rough: 0.25, metal: 0.25 })

    // anel 1: dourado inclinado
    const ring1 = k.group([0, 1.48, 0.04], [0.46, 0, -0.32])
    const t1 = k.tor(1.24, 0.034, goldMat, undefined, TAU, [Math.PI / 2, 0, 0], 56)
    t1.castShadow = false
    ring1.add(t1)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU
      const gem = k.sph(0.072, violetMat, [Math.cos(a) * 1.24, 0, Math.sin(a) * 1.24], undefined, undefined, 14)
      gem.castShadow = false
      ring1.add(gem)
    }

    // anel 2: violeta em eixo oposto
    const ring2 = k.group([0, 1.52, 0.04], [-0.52, 0, 0.38])
    const t2 = k.tor(1.16, 0.03, violetMat, undefined, TAU, [Math.PI / 2, 0, 0], 56)
    t2.castShadow = false
    ring2.add(t2)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4
      const gem = k.sph(0.062, goldMat, [Math.cos(a) * 1.16, 0, Math.sin(a) * 1.16], undefined, undefined, 14)
      gem.castShadow = false
      ring2.add(gem)
    }
    rig.root.add(ring1, ring2)

    // brilho mágico no chão (disco radial + anel rúnico)
    const floorTex = k.canvasTex('aura_ring_floor', 256, 256, (ctx, w, h) => {
      const cx = w / 2
      const cy = h / 2
      const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, w * 0.48)
      g.addColorStop(0, 'rgba(251,191,36,0.55)')
      g.addColorStop(0.45, 'rgba(168,85,247,0.42)')
      g.addColorStop(0.82, 'rgba(251,191,36,0.22)')
      g.addColorStop(1, 'rgba(168,85,247,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)

      ctx.strokeStyle = 'rgba(253,224,71,0.78)'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.arc(cx, cy, w * 0.38, 0, TAU)
      ctx.stroke()

      ctx.strokeStyle = 'rgba(192,132,252,0.85)'
      ctx.lineWidth = 3
      ctx.setLineDash([14, 10])
      ctx.beginPath()
      ctx.arc(cx, cy, w * 0.31, 0, TAU)
      ctx.stroke()
    })
    const floorMat = new THREE.MeshBasicMaterial({
      map: floorTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    k.disposables.push(floorMat)
    const floorDisc = k.plane(2.4, 2.4, floorMat, [0, 0.014, 0], [-Math.PI / 2, 0, 0])
    floorDisc.castShadow = false
    const floorRing = k.tor(1.02, 0.02, goldMat, [0, 0.02, 0], TAU, [Math.PI / 2, 0, 0], 48)
    floorRing.castShadow = false
    rig.root.add(floorDisc, floorRing)

    // partículas luminosas douradas e violetas subindo em espiral
    const spiralPlace = (offset: number) => (i: number, t: number, out: V3) => {
      const idx = i + offset
      const u = (t * 0.22 + hash01(idx * 17 + 1)) % 1
      const a = hash01(idx * 11) * TAU + t * 1.15
      const rad = 0.94 + hash01(idx * 23) * 0.56
      out[0] = Math.cos(a) * rad
      out[1] = 0.16 + u * 2.95
      out[2] = Math.sin(a) * rad * 0.72 + 0.08
    }
    rig.root.add(particleField(k, 22, glowSprite('#fde047'), 0.28, spiralPlace(0), { color: '#fde047', additive: true }))
    rig.root.add(particleField(k, 18, starSparkleTex(k, '#e879f9'), 0.38, spiralPlace(60), { color: '#c084fc', additive: true }))

    k.onFrame(t => {
      ring1.rotation.y = t * 1.15
      ring2.rotation.y = -t * 1.45
      floorDisc.rotation.z = t * 0.4
      const pulse = 1 + Math.sin(t * 3.0) * 0.04
      floorDisc.scale.setScalar(pulse)
    })
  },
}

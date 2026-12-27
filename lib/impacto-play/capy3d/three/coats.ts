/**
 * Pelagens (acabamentos do pelo). Cada coat devolve o conjunto de materiais do corpo:
 * fur (corpo/cabeça/braços/pernas), belly (barriguinha), muzzle (focinho), paw (patinhas/orelhas).
 */
import * as THREE from 'three'
import { hash01, mix, shade, type Kit } from './kit'
import type { CoatMaterials } from './types'

/** Pelo "pelúcia" padrão: levemente aveludado (sheen) para parecer fofinho. */
export function plush(k: Kit, color: THREE.ColorRepresentation, o: { rough?: number; sheen?: number; map?: THREE.Texture | null } = {}): THREE.MeshPhysicalMaterial {
  const c = new THREE.Color(color)
  const m = new THREE.MeshPhysicalMaterial({
    color: c,
    roughness: o.rough ?? 0.86,
    metalness: 0,
    sheen: o.sheen ?? 0.9,
    sheenRoughness: 0.55,
    sheenColor: shade(c, 0.22),
    map: o.map ?? null,
  })
  k.disposables.push(m)
  return m
}

export function classicCoat(k: Kit, fur: THREE.Color): CoatMaterials {
  return {
    fur: plush(k, fur),
    belly: plush(k, mix(fur, '#f6dcae', 0.42)),
    muzzle: plush(k, mix(fur, '#f6dcae', 0.16)),
    paw: plush(k, shade(fur, -0.09)),
  }
}

/** Ponto de entrada: escolhe o acabamento de pelagem pelo id do catálogo. */
export function buildCoat(k: Kit, fur: THREE.Color, id: string): CoatMaterials {
  const special = SPECIAL_COATS[id]
  return special ? special(k, fur) : classicCoat(k, fur)
}

type CoatFn = (k: Kit, fur: THREE.Color) => CoatMaterials

// ── Helpers para pelagens especiais ─────────────────────────────────────────

function makePhys(k: Kit, params: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial(params)
  k.disposables.push(m)
  return m
}

function seamlessTex(
  k: Kit,
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  clamp = false
): THREE.CanvasTexture {
  const t = k.canvasTex(key, w, h, draw)
  t.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping
  t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping
  return t
}

/** Desenha uma função repetida nas 3 cópias horizontais (x-w, x, x+w) para eliminar costura vertical. */
function drawWrappedX(w: number, fn: (ox: number) => void): void {
  fn(-w)
  fn(0)
  fn(w)
}

/** Desenha nas 9 cópias 2D (tiling em X e Y) para eliminar costuras horizontais e verticais. */
function drawWrapped2D(w: number, h: number, fn: (ox: number, oy: number) => void): void {
  for (const ox of [-w, 0, w]) {
    for (const oy of [-h, 0, h]) fn(ox, oy)
  }
}

/**
 * Aplica amostragem contínua da textura `map` ao longo da altura do corpo (ou diagonal suave),
 * evitando costuras entre cabeça, tronco, barriga e membros.
 */
function applyWorldGradient(m: THREE.MeshPhysicalMaterial, diagX = 0, minY = 0.14, spanY = 2.62): THREE.MeshPhysicalMaterial {
  const key = `capy_wgrad:${diagX.toFixed(2)}:${minY.toFixed(2)}:${spanY.toFixed(2)}`
  m.customProgramCacheKey = () => key
  m.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCapyWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvCapyWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCapyWorld;')
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          float capyCoord = (vCapyWorld.y + (${diagX.toFixed(4)}) * vCapyWorld.x - (${minY.toFixed(4)})) / (${spanY.toFixed(4)});
          diffuseColor *= texture2D( map, vec2(0.5, clamp(capyCoord, 0.015, 0.985)) );
        #endif`
      )
  }
  return m
}

function drawGradientCanvas(ctx: CanvasRenderingContext2D, w: number, h: number, stops: Array<[number, string]>): void {
  const g = ctx.createLinearGradient(0, 0, 0, h)
  for (const [pos, color] of stops) g.addColorStop(pos, color)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

function drawStar4(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x, y - r)
  ctx.quadraticCurveTo(x + r * 0.18, y - r * 0.18, x + r, y)
  ctx.quadraticCurveTo(x + r * 0.18, y + r * 0.18, x, y + r)
  ctx.quadraticCurveTo(x - r * 0.18, y + r * 0.18, x - r, y)
  ctx.quadraticCurveTo(x - r * 0.18, y - r * 0.18, x, y - r)
  ctx.closePath()
  ctx.fill()
}

// ── Pelagens especiais ──────────────────────────────────────────────────────

/** 🐶 Pintadinha (dalmata) — manchinhas escuras multiplicadas pela cor do pelo. */
function dalmataCoat(k: Kit, fur: THREE.Color): CoatMaterials {
  const spotDraw = (spotColor: string, count: number, seed: number) => (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = spotColor
    for (let i = 0; i < count; i++) {
      const cx = hash01(i * 11 + seed) * w
      const cy = (0.1 + hash01(i * 17 + seed + 3) * 0.8) * h
      const rx = (0.042 + hash01(i * 23 + seed + 5) * 0.055) * w
      const ry = rx * (0.72 + hash01(i * 29 + seed + 7) * 0.45)
      const rot = hash01(i * 31 + seed + 9) * Math.PI
      const lobes = 2 + Math.floor(hash01(i * 37 + seed) * 2)
      drawWrappedX(w, ox => {
        for (let l = 0; l < lobes; l++) {
          const dx = (hash01(i * 41 + l * 7 + seed) - 0.5) * rx * 0.75
          const dy = (hash01(i * 43 + l * 13 + seed) - 0.5) * ry * 0.65
          const sc = l === 0 ? 1 : 0.62 + hash01(i * 47 + l) * 0.28
          ctx.beginPath()
          ctx.ellipse(cx + ox + dx, cy + dy, rx * sc, ry * sc, rot + l * 0.5, 0, Math.PI * 2)
          ctx.fill()
        }
      })
    }
  }

  const furMap = seamlessTex(k, 'coat:dalmata:fur:v1', 512, 512, spotDraw('#1f1613', 24, 1))
  const bellyMap = seamlessTex(k, 'coat:dalmata:belly:v1', 512, 512, spotDraw('#8a7e79', 14, 99))

  return {
    fur: plush(k, fur, { map: furMap }),
    belly: plush(k, mix(fur, '#f6dcae', 0.44), { map: bellyMap }),
    muzzle: plush(k, mix(fur, '#f6dcae', 0.2)),
    paw: plush(k, shade(fur, -0.14)),
  }
}

/** 🍭 Algodão-doce (candy) — degradê rosa, lavanda e azul celeste contínuo. */
function candyCoat(k: Kit): CoatMaterials {
  const furMap = seamlessTex(
    k,
    'coat:candy:fur:v1',
    16,
    512,
    (ctx, w, h) =>
      drawGradientCanvas(ctx, w, h, [
        [0.0, '#ff8ec7'],
        [0.32, '#f9a8d4'],
        [0.54, '#d8b4fe'],
        [0.78, '#93c5fd'],
        [1.0, '#67d4fc'],
      ]),
    true
  )
  const bellyMap = seamlessTex(
    k,
    'coat:candy:belly:v1',
    16,
    512,
    (ctx, w, h) =>
      drawGradientCanvas(ctx, w, h, [
        [0.0, '#ffd6ec'],
        [0.5, '#f3e8ff'],
        [1.0, '#d6f1ff'],
      ]),
    true
  )

  return {
    fur: applyWorldGradient(
      makePhys(k, {
        color: '#ffffff',
        map: furMap,
        roughness: 0.78,
        metalness: 0,
        sheen: 1.0,
        sheenRoughness: 0.5,
        sheenColor: '#ffffff',
      }),
      0.24
    ),
    belly: applyWorldGradient(
      makePhys(k, {
        color: '#ffffff',
        map: bellyMap,
        roughness: 0.8,
        metalness: 0,
        sheen: 1.0,
        sheenRoughness: 0.5,
        sheenColor: '#ffffff',
      }),
      0.24
    ),
    muzzle: plush(k, '#ffd6ec', { rough: 0.78, sheen: 1.0 }),
    paw: plush(k, '#8fa6fb', { rough: 0.82, sheen: 0.95 }),
  }
}

/** 🥇 Dourada Metálica (golden) — metalness alto, ouro brilhante, ignora a cor do pelo. */
function goldenCoat(k: Kit): CoatMaterials {
  const sheenTex = seamlessTex(k, 'coat:golden:brush:v1', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 160; i++) {
      const y = hash01(i * 7) * h
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,230,0.22)' : 'rgba(217,175,85,0.12)'
      ctx.fillRect(0, y, w, 1.5)
    }
  })

  return {
    fur: makePhys(k, {
      color: '#fbbf24',
      map: sheenTex,
      metalness: 0.9,
      roughness: 0.22,
      clearcoat: 0.45,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.35,
      emissive: '#78350f',
      emissiveIntensity: 0.12,
    }),
    belly: makePhys(k, {
      color: '#fde68a',
      metalness: 0.85,
      roughness: 0.25,
      clearcoat: 0.35,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.25,
      emissive: '#92400e',
      emissiveIntensity: 0.1,
    }),
    muzzle: makePhys(k, {
      color: '#fcd34d',
      metalness: 0.82,
      roughness: 0.26,
      clearcoat: 0.3,
      envMapIntensity: 1.2,
      emissive: '#92400e',
      emissiveIntensity: 0.1,
    }),
    paw: makePhys(k, {
      color: '#d97706',
      metalness: 0.92,
      roughness: 0.26,
      clearcoat: 0.4,
      envMapIntensity: 1.3,
      emissive: '#451a03',
      emissiveIntensity: 0.1,
    }),
  }
}

/** 🧊 Cristal de Gelo (ice) — azul claro cristalino, clearcoat alto e brilhante. */
function iceCoat(k: Kit): CoatMaterials {
  const iceMap = seamlessTex(k, 'coat:ice:fur:v1', 512, 512, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h)
    bg.addColorStop(0, '#c7ecff')
    bg.addColorStop(0.5, '#9be0ff')
    bg.addColorStop(1, '#c7ecff')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)

    // Facetas de gelo suaves + brilhos cristalinos sem costura
    for (let i = 0; i < 28; i++) {
      const cx = hash01(i * 13 + 1) * w
      const cy = (0.08 + hash01(i * 17 + 2) * 0.84) * h
      const r = (0.06 + hash01(i * 19 + 3) * 0.09) * w
      const ang = hash01(i * 23 + 4) * Math.PI
      const sides = 5 + (i % 2)
      const light = i % 2 === 0
      drawWrapped2D(w, h, (ox, oy) => {
        ctx.beginPath()
        for (let s = 0; s < sides; s++) {
          const a = ang + (s / sides) * Math.PI * 2
          const rr = r * (0.78 + hash01(i * 31 + s) * 0.35)
          const px = cx + ox + Math.cos(a) * rr
          const py = cy + oy + Math.sin(a) * rr
          if (s === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        }
        ctx.closePath()
        ctx.fillStyle = light ? 'rgba(255,255,255,0.28)' : 'rgba(56,189,248,0.22)'
        ctx.fill()
        ctx.strokeStyle = 'rgba(255,255,255,0.34)'
        ctx.lineWidth = 2
        ctx.stroke()
      })
    }
    for (let i = 0; i < 36; i++) {
      const sx = hash01(i * 41 + 9) * w
      const sy = (0.08 + hash01(i * 43 + 11) * 0.84) * h
      const sr = 5 + hash01(i * 47) * 9
      drawWrappedX(w, ox => drawStar4(ctx, sx + ox, sy, sr, 'rgba(255,255,255,0.75)'))
    }
  })

  return {
    fur: makePhys(k, {
      color: '#e0f7ff',
      map: iceMap,
      roughness: 0.1,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      iridescence: 0.45,
      iridescenceIOR: 1.33,
      sheen: 0.55,
      sheenColor: '#ffffff',
      emissive: '#38bdf8',
      emissiveIntensity: 0.18,
    }),
    belly: makePhys(k, {
      color: '#f0f9ff',
      roughness: 0.16,
      metalness: 0.04,
      clearcoat: 0.95,
      clearcoatRoughness: 0.07,
      sheen: 0.8,
      sheenColor: '#ffffff',
      emissive: '#7dd3fc',
      emissiveIntensity: 0.14,
    }),
    muzzle: makePhys(k, {
      color: '#dff4ff',
      roughness: 0.16,
      metalness: 0.04,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      emissive: '#7dd3fc',
      emissiveIntensity: 0.12,
    }),
    paw: makePhys(k, {
      color: '#38bdf8',
      roughness: 0.12,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      iridescence: 0.5,
      emissive: '#0284c7',
      emissiveIntensity: 0.22,
    }),
  }
}

/** 🌌 Galáxia (galaxy) — roxo/azul profundo com nebulosas e estrelas emissivas. */
function galaxyCoat(k: Kit): CoatMaterials {
  const nebulae: Array<[number, number, number, string]> = [
    [0.2, 0.28, 0.26, 'rgba(168,85,247,0.48)'],
    [0.72, 0.34, 0.28, 'rgba(219,39,119,0.42)'],
    [0.48, 0.65, 0.3, 'rgba(6,182,212,0.40)'],
    [0.85, 0.72, 0.24, 'rgba(124,58,237,0.46)'],
    [0.14, 0.74, 0.22, 'rgba(59,130,246,0.42)'],
  ]

  const paintStars = (ctx: CanvasRenderingContext2D, w: number, h: number, emissivePass: boolean) => {
    // Estrelas pequenas
    for (let i = 0; i < 95; i++) {
      const x = hash01(i * 19 + 5) * w
      const y = (0.06 + hash01(i * 23 + 9) * 0.88) * h
      const r = 1.2 + hash01(i * 29) * 2.2
      const tint = i % 5 === 0 ? '#67e8f9' : i % 4 === 0 ? '#fde047' : i % 6 === 0 ? '#f9a8d4' : '#ffffff'
      ctx.fillStyle = tint
      drawWrappedX(w, ox => {
        ctx.beginPath()
        ctx.arc(x + ox, y, r, 0, Math.PI * 2)
        ctx.fill()
      })
    }
    // Estrelas brilhantes de 4 pontas
    for (let i = 0; i < 18; i++) {
      const x = hash01(i * 37 + 17) * w
      const y = (0.1 + hash01(i * 41 + 19) * 0.8) * h
      const r = (emissivePass ? 9 : 8) + hash01(i * 43) * 9
      const tint = i % 3 === 0 ? '#fef08a' : i % 3 === 1 ? '#a5f3fc' : '#ffffff'
      drawWrappedX(w, ox => {
        if (emissivePass) {
          const halo = ctx.createRadialGradient(x + ox, y, 0, x + ox, y, r * 1.4)
          halo.addColorStop(0, tint)
          halo.addColorStop(1, 'rgba(0,0,0,0)')
          ctx.fillStyle = halo
          ctx.beginPath()
          ctx.arc(x + ox, y, r * 1.4, 0, Math.PI * 2)
          ctx.fill()
        }
        drawStar4(ctx, x + ox, y, r, tint)
      })
    }
  }

  const galaxyMap = seamlessTex(k, 'coat:galaxy:fur:v1', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#0c0829'
    ctx.fillRect(0, 0, w, h)
    for (const [nx, ny, nr, colStr] of nebulae) {
      drawWrapped2D(w, h, (ox, oy) => {
        const g = ctx.createRadialGradient(nx * w + ox, ny * h + oy, 0, nx * w + ox, ny * h + oy, nr * w)
        g.addColorStop(0, colStr)
        g.addColorStop(1, 'rgba(12,8,41,0)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, w, h)
      })
    }
    paintStars(ctx, w, h, false)
  })

  const galaxyEmissive = seamlessTex(k, 'coat:galaxy:emissive:v1', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, w, h)
    for (const [nx, ny, nr] of nebulae) {
      drawWrapped2D(w, h, (ox, oy) => {
        const g = ctx.createRadialGradient(nx * w + ox, ny * h + oy, 0, nx * w + ox, ny * h + oy, nr * w * 0.7)
        g.addColorStop(0, 'rgba(109,40,217,0.22)')
        g.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, w, h)
      })
    }
    paintStars(ctx, w, h, true)
  })

  const bellyMap = seamlessTex(k, 'coat:galaxy:belly:v1', 256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, w * 0.55)
    g.addColorStop(0, '#9333ea')
    g.addColorStop(0.6, '#5b21b6')
    g.addColorStop(1, '#312e81')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 24; i++) {
      const sx = hash01(i * 13 + 77) * w
      const sy = (0.1 + hash01(i * 17 + 79) * 0.8) * h
      drawStar4(ctx, sx, sy, 3 + hash01(i * 19) * 4, 'rgba(255,255,255,0.8)')
    }
  })

  return {
    fur: makePhys(k, {
      color: '#ffffff',
      map: galaxyMap,
      emissive: '#ffffff',
      emissiveMap: galaxyEmissive,
      emissiveIntensity: 1.35,
      roughness: 0.62,
      metalness: 0.05,
      sheen: 0.75,
      sheenColor: '#c084fc',
    }),
    belly: makePhys(k, {
      color: '#ffffff',
      map: bellyMap,
      roughness: 0.68,
      metalness: 0.04,
      sheen: 0.85,
      sheenColor: '#e9d5ff',
      emissive: '#9333ea',
      emissiveIntensity: 0.28,
    }),
    muzzle: plush(k, '#818cf8', { rough: 0.68, sheen: 0.8 }),
    paw: plush(k, '#1e1b4b', { rough: 0.68, sheen: 0.75 }),
  }
}

/** 🌋 Magma (lava) — rocha vulcânica escura com rachaduras de lava emissivas laranja. */
function lavaCoat(k: Kit): CoatMaterials {
  const sites: Array<[number, number]> = []
  for (let i = 0; i < 22; i++) {
    sites.push([hash01(i * 13 + 2), hash01(i * 29 + 7)])
  }

  const paintVoronoiLava = (emissivePass: boolean) => (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const img = ctx.createImageData(w, h)
    const d = img.data
    const TAU = Math.PI * 2
    for (let py = 0; py < h; py++) {
      const v = py / h
      for (let px = 0; px < w; px++) {
        const u = px / w
        // Distorção periódica suave para rachaduras orgânicas e sem costura
        const wu = u + 0.028 * Math.sin(v * TAU * 3 + Math.cos(u * TAU * 2))
        const wv = v + 0.028 * Math.cos(u * TAU * 3 + Math.sin(v * TAU * 2))
        let d1 = 9
        let d2 = 9
        for (let i = 0; i < sites.length; i++) {
          let dx = Math.abs(wu - sites[i][0])
          let dy = Math.abs(wv - sites[i][1])
          if (dx > 0.5) dx = 1 - dx
          if (dy > 0.5) dy = 1 - dy
          const dist = Math.sqrt(dx * dx + dy * dy)
          if (dist < d1) {
            d2 = d1
            d1 = dist
          } else if (dist < d2) {
            d2 = dist
          }
        }
        const edge = d2 - d1
        const idx = (py * w + px) * 4
        const rockGrain = Math.sin(u * TAU * 12) * Math.cos(v * TAU * 12) * 5
        if (edge < 0.048) {
          const t = 1 - edge / 0.048 // 1 = centro da rachadura, 0 = borda
          const r = Math.min(255, Math.round(170 + t * 85))
          const g = Math.min(255, Math.round(36 + t * t * 195))
          const b = Math.min(255, Math.round(8 + Math.pow(t, 3.2) * 145))
          d[idx] = r
          d[idx + 1] = g
          d[idx + 2] = b
        } else if (emissivePass) {
          d[idx] = 0
          d[idx + 1] = 0
          d[idx + 2] = 0
        } else {
          d[idx] = Math.max(18, Math.round(34 + rockGrain))
          d[idx + 1] = Math.max(14, Math.round(24 + rockGrain))
          d[idx + 2] = Math.max(14, Math.round(23 + rockGrain))
        }
        d[idx + 3] = 255
      }
    }
    ctx.putImageData(img, 0, 0)
  }

  const lavaMap = seamlessTex(k, 'coat:lava:fur:v1', 384, 384, paintVoronoiLava(false))
  const lavaEmissive = seamlessTex(k, 'coat:lava:emissive:v1', 384, 384, paintVoronoiLava(true))

  return {
    fur: makePhys(k, {
      color: '#ffffff',
      map: lavaMap,
      emissive: '#ffffff',
      emissiveMap: lavaEmissive,
      emissiveIntensity: 1.75,
      roughness: 0.72,
      metalness: 0.06,
      sheen: 0.45,
      sheenColor: '#fb923c',
    }),
    belly: makePhys(k, {
      color: '#7c2d12',
      roughness: 0.68,
      sheen: 0.6,
      sheenColor: '#fb923c',
      emissive: '#ea580c',
      emissiveIntensity: 0.34,
    }),
    muzzle: plush(k, '#3d2724', { rough: 0.74, sheen: 0.4 }),
    paw: plush(k, '#181110', { rough: 0.78, sheen: 0.3 }),
  }
}

/** 💠 Neon Cyber (neon) — fundo escuro com linhas de grade ciano/magenta emissivas. */
function neonCoat(k: Kit): CoatMaterials {
  const paintGrid = (emissivePass: boolean) => (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = emissivePass ? '#000000' : '#09081b'
    ctx.fillRect(0, 0, w, h)

    // Grade simétrica 4×4: linhas em 0.125, 0.375, 0.625, 0.875 alinham nas faces da cabeça e esferas
    const pos = [0.125, 0.375, 0.625, 0.875]

    // Sub-circuitos magenta em cada célula
    ctx.strokeStyle = 'rgba(236, 72, 153, 0.42)'
    ctx.lineWidth = emissivePass ? 10 : 8
    for (let ix = 0; ix < 4; ix++) {
      for (let iy = 0; iy < 4; iy++) {
        const cx = (ix * 0.25 + 0.125) * w
        const cy = (iy * 0.25 + 0.125) * h
        const sz = w * 0.085
        ctx.strokeRect(cx - sz, cy - sz, sz * 2, sz * 2)
      }
    }
    ctx.strokeStyle = '#f43f8e'
    ctx.lineWidth = 3
    for (let ix = 0; ix < 4; ix++) {
      for (let iy = 0; iy < 4; iy++) {
        const cx = (ix * 0.25 + 0.125) * w
        const cy = (iy * 0.25 + 0.125) * h
        const sz = w * 0.085
        ctx.strokeRect(cx - sz, cy - sz, sz * 2, sz * 2)
      }
    }

    // Linhas principais ciano brilhante com halo
    for (const [lw, colStr] of [
      [14, 'rgba(6, 182, 212, 0.38)'],
      [7, '#22d3ee'],
      [2.5, '#cffafe'],
    ] as const) {
      ctx.strokeStyle = colStr
      ctx.lineWidth = lw
      for (const p of pos) {
        ctx.beginPath()
        ctx.moveTo(p * w, 0)
        ctx.lineTo(p * w, h)
        ctx.stroke()

        ctx.beginPath()
        ctx.moveTo(0, p * h)
        ctx.lineTo(w, p * h)
        ctx.stroke()
      }
    }

    // Nós luminosos magenta/branco nas interseções
    for (const px of pos) {
      for (const py of pos) {
        ctx.fillStyle = '#f43f8e'
        ctx.beginPath()
        ctx.arc(px * w, py * h, 7, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(px * w, py * h, 3.2, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  const neonMap = seamlessTex(k, 'coat:neon:fur:v1', 512, 512, paintGrid(false))
  const neonEmissive = seamlessTex(k, 'coat:neon:emissive:v1', 512, 512, paintGrid(true))

  return {
    fur: makePhys(k, {
      color: '#ffffff',
      map: neonMap,
      emissive: '#ffffff',
      emissiveMap: neonEmissive,
      emissiveIntensity: 1.65,
      roughness: 0.28,
      metalness: 0.15,
      clearcoat: 0.65,
      clearcoatRoughness: 0.15,
    }),
    belly: makePhys(k, {
      color: '#1b1448',
      roughness: 0.35,
      metalness: 0.1,
      clearcoat: 0.5,
      sheen: 0.6,
      sheenColor: '#ec4899',
      emissive: '#06b6d4',
      emissiveIntensity: 0.28,
    }),
    muzzle: makePhys(k, {
      color: '#221f4d',
      roughness: 0.38,
      clearcoat: 0.4,
      sheen: 0.55,
      sheenColor: '#22d3ee',
    }),
    paw: makePhys(k, {
      color: '#0b0a1c',
      roughness: 0.42,
      clearcoat: 0.4,
      sheen: 0.6,
      sheenColor: '#ec4899',
    }),
  }
}

/** 🌈 Arco-íris (rainbow) — arco-íris vertical contínuo ao longo do corpo. */
function rainbowCoat(k: Kit): CoatMaterials {
  const stops: Array<[number, string]> = [
    [0.0, '#ff476f'],
    [0.16, '#ff8e3c'],
    [0.33, '#fde047'],
    [0.5, '#4ade80'],
    [0.67, '#22d3ee'],
    [0.83, '#3b82f6'],
    [1.0, '#a855f7'],
  ]
  const furMap = seamlessTex(k, 'coat:rainbow:fur:v1', 16, 512, (ctx, w, h) => drawGradientCanvas(ctx, w, h, stops), true)
  const bellyMap = seamlessTex(
    k,
    'coat:rainbow:belly:v1',
    16,
    512,
    (ctx, w, h) =>
      drawGradientCanvas(
        ctx,
        w,
        h,
        stops.map(([p, hex]) => [p, `#${mix(hex, '#fff8fc', 0.48).getHexString()}`])
      ),
    true
  )
  const muzzleMap = seamlessTex(
    k,
    'coat:rainbow:muzzle:v1',
    16,
    512,
    (ctx, w, h) =>
      drawGradientCanvas(
        ctx,
        w,
        h,
        stops.map(([p, hex]) => [p, `#${mix(hex, '#fff5ec', 0.58).getHexString()}`])
      ),
    true
  )
  const pawMap = seamlessTex(
    k,
    'coat:rainbow:paw:v1',
    16,
    512,
    (ctx, w, h) =>
      drawGradientCanvas(
        ctx,
        w,
        h,
        stops.map(([p, hex]) => [p, `#${shade(hex, -0.11).getHexString()}`])
      ),
    true
  )

  const mkRainbow = (map: THREE.CanvasTexture, rough = 0.72) =>
    applyWorldGradient(
      makePhys(k, {
        color: '#ffffff',
        map,
        roughness: rough,
        metalness: 0,
        sheen: 0.75,
        sheenRoughness: 0.5,
        sheenColor: '#ffffff',
      }),
      0
    )

  return {
    fur: mkRainbow(furMap, 0.72),
    belly: mkRainbow(bellyMap, 0.78),
    muzzle: mkRainbow(muzzleMap, 0.8),
    paw: mkRainbow(pawMap, 0.76),
  }
}

/** Acabamentos especiais — implementados abaixo/por extensão. */
export const SPECIAL_COATS: Record<string, CoatFn> = {
  dalmata: dalmataCoat,
  candy: candyCoat,
  golden: goldenCoat,
  ice: iceCoat,
  galaxy: galaxyCoat,
  lava: lavaCoat,
  neon: neonCoat,
  rainbow: rainbowCoat,
}

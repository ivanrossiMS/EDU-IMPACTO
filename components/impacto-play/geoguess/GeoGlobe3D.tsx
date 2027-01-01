'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AdditiveBlending,
  AmbientLight,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  QuadraticBezierCurve3,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { GeoContinent } from '@/lib/impacto-play/geoguess/types'

export interface GlobePin {
  id: string
  name: string
  country: string
  continent: GeoContinent
  lat: number
  lng: number
  color?: string
}

interface GeoGlobe3DProps {
  pins?: GlobePin[]
  focusContinent?: GeoContinent | null
  className?: string
  height?: number
  onSelectPin?: (pin: GlobePin) => void
  interactive?: boolean
  showArcs?: boolean
}

const CONTINENT_VIEW: Record<GeoContinent, { lat: number; lng: number }> = {
  'América do Sul': { lat: -16, lng: -56 },
  'América do Norte': { lat: 40, lng: -98 },
  'América Central': { lat: 17, lng: -80 },
  Europa: { lat: 50, lng: 14 },
  África: { lat: 4, lng: 20 },
  Ásia: { lat: 30, lng: 100 },
  Oceania: { lat: -24, lng: 140 },
  Antártida: { lat: -72, lng: 0 },
}

// Polígonos simplificados de continentes reais para textura nítida sem depender de imagem externa
const WORLD_POLYS: Array<{ color: string; pts: Array<[number, number]> }> = [
  // América do Sul (destaque sutil)
  { color: '#10b981', pts: [[-78, 10], [-62, 11], [-50, 1], [-35, -6], [-38, -14], [-42, -23], [-52, -33], [-62, -41], [-67, -55], [-74, -52], [-73, -38], [-71, -18], [-81, -5], [-78, 10]] },
  // Brasil interno
  { color: '#34d399', pts: [[-70, 2], [-60, 4], [-50, 1], [-35, -6], [-39, -15], [-42, -23], [-49, -27], [-53, -33], [-57, -28], [-58, -18], [-64, -11], [-72, -7], [-70, 2]] },
  // América do Norte
  { color: '#0ea5e9', pts: [[-166, 65], [-140, 70], [-110, 71], [-82, 65], [-60, 52], [-68, 44], [-76, 35], [-81, 25], [-90, 29], [-97, 26], [-95, 19], [-88, 18], [-104, 19], [-117, 32], [-125, 48], [-138, 58], [-156, 60], [-166, 65]] },
  // Groenlândia
  { color: '#93c5fd', pts: [[-52, 60], [-42, 62], [-22, 72], [-26, 82], [-58, 82], [-70, 75], [-52, 60]] },
  // América Central
  { color: '#14b8a6', pts: [[-92, 16], [-83, 15], [-78, 9], [-80, 7], [-86, 11], [-92, 16]] },
  // Europa
  { color: '#6366f1', pts: [[-9, 37], [-9, 43], [-2, 48], [6, 53], [10, 58], [16, 68], [30, 70], [42, 66], [42, 46], [28, 41], [22, 37], [15, 39], [6, 43], [-5, 36], [-9, 37]] },
  // África
  { color: '#f59e0b', pts: [[-17, 15], [-13, 28], [-6, 36], [10, 37], [25, 32], [33, 31], [43, 12], [51, 12], [41, -4], [40, -16], [33, -26], [25, -34], [18, -34], [12, -16], [9, 4], [0, 5], [-10, 7], [-17, 15]] },
  // Madagascar
  { color: '#fbbf24', pts: [[44, -25], [47, -25], [50, -13], [48, -14], [44, -25]] },
  // Ásia
  { color: '#f43f5e', pts: [[28, 41], [42, 42], [42, 66], [68, 71], [105, 74], [140, 72], [172, 65], [144, 54], [134, 42], [126, 35], [121, 24], [108, 12], [103, 2], [95, 16], [86, 22], [77, 8], [68, 24], [55, 22], [44, 14], [35, 31], [28, 41]] },
  // Japão
  { color: '#fb7185', pts: [[130, 31], [135, 34], [141, 38], [145, 44], [142, 44], [138, 36], [130, 31]] },
  // Indonésia
  { color: '#fb7185', pts: [[96, 5], [106, -6], [120, -8], [126, -5], [116, 1], [102, 2], [96, 5]] },
  // Austrália
  { color: '#06b6d4', pts: [[114, -22], [129, -14], [142, -11], [153, -26], [150, -37], [138, -35], [116, -34], [114, -22]] },
  // Nova Zelândia
  { color: '#22d3ee', pts: [[167, -46], [174, -41], [178, -36], [173, -35], [169, -43], [167, -46]] },
  // Antártida
  { color: '#bae6fd', pts: [[-180, -70], [-120, -73], [-62, -64], [0, -70], [60, -68], [120, -66], [180, -70], [180, -90], [-180, -90], [-180, -70]] },
]

function buildEarthTexture(): CanvasTexture {
  const w = 1024
  const h = 512
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!

  // Deep ocean gradient
  const ocean = ctx.createLinearGradient(0, 0, 0, h)
  ocean.addColorStop(0, '#092447')
  ocean.addColorStop(0.25, '#072c58')
  ocean.addColorStop(0.5, '#053567')
  ocean.addColorStop(0.75, '#072c58')
  ocean.addColorStop(1, '#0b2548')
  ctx.fillStyle = ocean
  ctx.fillRect(0, 0, w, h)

  // Lat/Lng graticule grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)'
  ctx.lineWidth = 1
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * h
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(w, y)
    ctx.stroke()
  }
  for (let lng = -150; lng <= 180; lng += 30) {
    const x = ((lng + 180) / 360) * w
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, h)
    ctx.stroke()
  }

  // Continents
  for (const poly of WORLD_POLYS) {
    ctx.beginPath()
    poly.pts.forEach(([lng, lat], idx) => {
      const x = ((lng + 180) / 360) * w
      const y = ((90 - lat) / 180) * h
      if (idx === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.closePath()
    ctx.fillStyle = poly.color + 'cc'
    ctx.fill()
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)'
    ctx.lineWidth = 1.4
    ctx.stroke()
  }

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function latLngToVec3(lat: number, lng: number, radius: number): Vector3 {
  const phi = ((90 - lat) * Math.PI) / 180
  const theta = ((lng + 180) * Math.PI) / 180
  const x = -radius * Math.sin(phi) * Math.cos(theta)
  const z = radius * Math.sin(phi) * Math.sin(theta)
  const y = radius * Math.cos(phi)
  return new Vector3(x, y, z)
}

export const GeoGlobe3D: React.FC<GeoGlobe3DProps> = ({
  pins = [],
  focusContinent = null,
  className = '',
  height = 380,
  interactive = true,
  showArcs = true,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [webglFailed, setWebglFailed] = useState(false)
  const targetRotRef = useRef<{ x: number; y: number } | null>(null)
  const pinsRef = useRef<GlobePin[]>(pins)
  pinsRef.current = pins
  const pinsKey = useMemo(
    () => pins.slice(0, 36).map(p => `${p.id}:${p.lat}:${p.lng}:${p.color || ''}`).join('|'),
    [pins]
  )

  useEffect(() => {
    if (!focusContinent) {
      targetRotRef.current = null
      return
    }
    const v = CONTINENT_VIEW[focusContinent]
    targetRotRef.current = {
      x: (v.lat * Math.PI) / 180,
      y: -((v.lng + 90) * Math.PI) / 180,
    }
  }, [focusContinent])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    let renderer: WebGLRenderer | null = null
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      setWebglFailed(true)
      return
    }

    const width = el.clientWidth || 400
    const initialHeight = el.clientHeight || height
    renderer.setSize(width, initialHeight)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    el.innerHTML = ''
    el.appendChild(renderer.domElement)

    const scene = new Scene()
    const camera = new PerspectiveCamera(40, width / Math.max(1, initialHeight), 0.1, 100)
    camera.position.set(0, 0.15, 4.15)

    // Lighting
    scene.add(new AmbientLight(0xdbeafe, 1.3))
    const sun = new DirectionalLight(0xffffff, 1.4)
    sun.position.set(5, 3, 5)
    scene.add(sun)
    const rim = new DirectionalLight(0x22d3ee, 0.9)
    rim.position.set(-4, -2, -3)
    scene.add(rim)

    // Starfield
    const starCount = 420
    const starPositions = new Float32Array(starCount * 3)
    for (let i = 0; i < starCount; i++) {
      const r = 10 + Math.random() * 14
      const th = Math.random() * Math.PI * 2
      const ph = Math.acos(2 * Math.random() - 1)
      starPositions[i * 3] = r * Math.sin(ph) * Math.cos(th)
      starPositions[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th)
      starPositions[i * 3 + 2] = r * Math.cos(ph)
    }
    const starGeo = new BufferGeometry()
    starGeo.setAttribute('position', new BufferAttribute(starPositions, 3))
    const starMat = new PointsMaterial({ color: 0xe0f2fe, size: 0.06, transparent: true, opacity: 0.8 })
    scene.add(new Points(starGeo, starMat))

    // Globe Group
    const globeGroup = new Group()
    globeGroup.rotation.y = -(((-50) + 90) * Math.PI) / 180
    globeGroup.rotation.x = 0.25
    scene.add(globeGroup)

    const R = 1.32
    const earthTex = buildEarthTexture()
    const earthGeo = new SphereGeometry(R, 48, 36)
    const earthMat = new MeshPhongMaterial({
      map: earthTex,
      shininess: 18,
      emissive: new Color('#071a33'),
      emissiveIntensity: 0.35,
    })
    globeGroup.add(new Mesh(earthGeo, earthMat))

    // Fresnel atmospheric glow
    const atmoGeo = new SphereGeometry(R * 1.07, 40, 32)
    const atmoMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: BackSide,
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        void main() {
          float intensity = pow(0.68 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 2.8);
          gl_FragColor = vec4(0.18, 0.82, 0.98, 1.0) * intensity * 1.15;
        }
      `,
    })
    scene.add(new Mesh(atmoGeo, atmoMat))

    // Subtle orbital ring
    const ringGeo = new TorusGeometry(R * 1.24, 0.008, 8, 96)
    const ringMat = new MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28 })
    const ring = new Mesh(ringGeo, ringMat)
    ring.rotation.x = Math.PI * 0.42
    ring.rotation.y = 0.24
    scene.add(ring)

    // Pins & flight arcs
    const activePins = pinsRef.current
    const defaultPins: GlobePin[] =
      activePins.length > 0
        ? activePins.slice(0, 36)
        : [
            { id: 'rio', name: 'Rio de Janeiro', country: 'Brasil', continent: 'América do Sul', lat: -22.95, lng: -43.21, color: '#34d399' },
            { id: 'par', name: 'Paris', country: 'França', continent: 'Europa', lat: 48.85, lng: 2.29, color: '#a78bfa' },
            { id: 'tyo', name: 'Tóquio', country: 'Japão', continent: 'Ásia', lat: 35.66, lng: 139.7, color: '#fb7185' },
            { id: 'cai', name: 'Cairo', country: 'Egito', continent: 'África', lat: 29.98, lng: 31.13, color: '#fbbf24' },
            { id: 'nyc', name: 'Nova York', country: 'EUA', continent: 'América do Norte', lat: 40.69, lng: -74.04, color: '#38bdf8' },
            { id: 'syd', name: 'Sydney', country: 'Austrália', continent: 'Oceania', lat: -33.86, lng: 151.21, color: '#22d3ee' },
          ]

    const pinGeo = new SphereGeometry(0.036, 12, 12)
    const pinMats: MeshBasicMaterial[] = []
    defaultPins.forEach(p => {
      const mat = new MeshBasicMaterial({ color: p.color || '#facc15' })
      pinMats.push(mat)
      const m = new Mesh(pinGeo, mat)
      m.position.copy(latLngToVec3(p.lat, p.lng, R * 1.015))
      globeGroup.add(m)
    })

    const arcGeos: BufferGeometry[] = []
    const arcMats: LineBasicMaterial[] = []
    if (showArcs && defaultPins.length >= 2) {
      const origin = latLngToVec3(-22.95, -43.21, R * 1.01)
      defaultPins.slice(0, 6).forEach((p, idx) => {
        const dest = latLngToVec3(p.lat, p.lng, R * 1.01)
        if (origin.distanceTo(dest) < 0.15) return
        const mid = origin.clone().add(dest).multiplyScalar(0.5).normalize().multiplyScalar(R * (1.28 + (idx % 2) * 0.12))
        const curve = new QuadraticBezierCurve3(origin, mid, dest)
        const points = curve.getPoints(32)
        const lineGeo = new BufferGeometry().setFromPoints(points)
        const lineMat = new LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.5 })
        arcGeos.push(lineGeo)
        arcMats.push(lineMat)
        globeGroup.add(new Line(lineGeo, lineMat))
      })
    }

    // Pointer drag controls (allow vertical page scroll on touch)
    let dragging = false
    let isTouchDrag = false
    let lastX = 0
    let lastY = 0
    let velX = 0
    let velY = 0

    const onDown = (e: PointerEvent) => {
      if (!interactive) return
      dragging = true
      isTouchDrag = e.pointerType === 'touch'
      targetRotRef.current = null
      lastX = e.clientX
      lastY = e.clientY
    }
    const onMove = (e: PointerEvent) => {
      if (!dragging) return
      const dx = e.clientX - lastX
      const dy = e.clientY - lastY
      if (isTouchDrag && Math.abs(dy) > Math.abs(dx) * 1.15) return
      lastX = e.clientX
      lastY = e.clientY
      velY = dx * 0.006
      velX = isTouchDrag ? 0 : dy * 0.005
      globeGroup.rotation.y += velY
      globeGroup.rotation.x = Math.max(-1.1, Math.min(1.1, globeGroup.rotation.x + velX))
    }
    const onUp = () => {
      dragging = false
      isTouchDrag = false
    }

    renderer.domElement.style.touchAction = 'pan-y'
    renderer.domElement.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)

    const syncSize = () => {
      if (!el || !renderer) return
      const nw = el.clientWidth || 400
      const nh = Math.max(120, el.clientHeight || height)
      camera.aspect = nw / nh
      camera.updateProjectionMatrix()
      renderer.setSize(nw, nh)
    }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null
    ro?.observe(el)
    window.addEventListener('resize', syncSize)

    // Efficient background processing (content-visibility + IntersectionObserver + visibilitychange)
    let rafId = 0
    let active = true
    let skipped = false
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const render = () => {
      if (!active || skipped || document.hidden || !renderer) {
        rafId = 0
        return
      }
      if (!dragging) {
        if (targetRotRef.current) {
          globeGroup.rotation.y += (targetRotRef.current.y - globeGroup.rotation.y) * 0.06
          globeGroup.rotation.x += (targetRotRef.current.x - globeGroup.rotation.x) * 0.06
        } else {
          globeGroup.rotation.y += velY || (reduced ? 0 : 0.0028)
          velY *= 0.94
          velX *= 0.94
          globeGroup.rotation.x = Math.max(-1.1, Math.min(1.1, globeGroup.rotation.x + velX))
        }
      }
      ring.rotation.z += reduced ? 0 : 0.002
      renderer.render(scene, camera)
      rafId = requestAnimationFrame(render)
    }

    const startLoop = () => {
      if (!rafId && active && !skipped && !document.hidden) {
        rafId = requestAnimationFrame(render)
      }
    }

    const onVisChange = () => {
      if (document.hidden && rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      } else {
        startLoop()
      }
    }
    document.addEventListener('visibilitychange', onVisChange)

    const onContentVis = (ev: Event) => {
      const e = ev as Event & { skipped?: boolean }
      skipped = Boolean(e.skipped)
      if (skipped && rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      } else {
        startLoop()
      }
    }
    el.addEventListener('contentvisibilityautostatechange', onContentVis)

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(entries => {
            skipped = !entries.some(en => en.isIntersecting)
            if (skipped && rafId) {
              cancelAnimationFrame(rafId)
              rafId = 0
            } else {
              startLoop()
            }
          })
        : null
    io?.observe(el)

    startLoop()

    return () => {
      active = false
      if (rafId) cancelAnimationFrame(rafId)
      io?.disconnect()
      ro?.disconnect()
      el.removeEventListener('contentvisibilityautostatechange', onContentVis)
      document.removeEventListener('visibilitychange', onVisChange)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('resize', syncSize)
      earthTex.dispose()
      earthGeo.dispose()
      earthMat.dispose()
      atmoGeo.dispose()
      atmoMat.dispose()
      ringGeo.dispose()
      ringMat.dispose()
      starGeo.dispose()
      starMat.dispose()
      pinGeo.dispose()
      pinMats.forEach(m => m.dispose())
      arcGeos.forEach(g => g.dispose())
      arcMats.forEach(m => m.dispose())
      renderer?.dispose()
      try {
        renderer?.forceContextLoss()
      } catch {}
    }
  }, [height, interactive, pinsKey, showArcs])

  if (webglFailed) {
    return (
      <div
        className={`relative rounded-3xl bg-gradient-to-br from-sky-950 via-slate-950 to-indigo-950 border border-cyan-400/30 flex items-center justify-center ${className}`}
        style={className.includes('h-') ? undefined : { height }}
      >
        <div className="text-center space-y-2 p-6">
          <div className="text-6xl animate-pulse">🌍</div>
          <p className="text-xs font-bold text-cyan-200">Impacto - Geo • Globo Interativo</p>
          <p className="text-[11px] text-slate-400">{pins.length} destinos descobertos no seu passaporte</p>
        </div>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      style={{
        ...(className.includes('h-') ? {} : { height }),
        contentVisibility: 'auto',
        containIntrinsicSize: `auto ${height}px`,
      }}
      className={`w-full touch-pan-y cursor-grab active:cursor-grabbing select-none ${className}`}
      aria-label="Globo terrestre 3D interativo do Impacto - Geo"
    />
  )
}

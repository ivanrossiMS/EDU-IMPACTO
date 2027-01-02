'use client'

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ClampToEdgeWrapping,
  DataTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Mesh,
  PerspectiveCamera,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  UnsignedByteType,
  Vector2,
  WebGLRenderer,
} from 'three'
import {
  ArrowDown,
  ArrowUp,
  ChevronUp,
  Flag,
  Footprints,
  Loader2,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  Undo2,
} from 'lucide-react'
import { GeoDestinationStage } from './GeoDestinationStage'
import { GeoTopCompass, type GeoTopCompassHandle } from './GeoTopCompass'
import {
  fetchGeoPanoramaBlob,
  fetchGeoTileBlob,
  prewarmTileUrl,
  type GeoFetchPriority,
} from '@/lib/impacto-play/geoguess/clientMediaCache'
import {
  computePrioritizedTilesForCamera,
  getInitialCenterTileCoords,
  getPrioritizedTileCoordsForView,
  type GeoTileGrid,
  type PrioritizedTile,
} from '@/lib/impacto-play/geoguess/panoTiling'
import type {
  GeoEventId,
  GeoImageQuality,
  GeoStreetGraphClient,
  GeoStreetGraphEdge,
} from '@/lib/impacto-play/geoguess/types'

interface GeoPanorama360StageProps {
  mediaToken: string
  headingDeg?: number | null
  eventId?: GeoEventId | null
  superZoomUnlocked?: boolean
  isRevealed?: boolean
  elapsedRatio?: number
  fragmentedInitialBlocks?: number
  hasPrevStep?: boolean
  hasNextStep?: boolean
  stepIndex?: number
  maxSteps?: number
  stepping?: boolean
  sourceProvider?: string
  imageQuality?: GeoImageQuality
  hasHdImage?: boolean
  tileGrid?: GeoTileGrid | null
  allowStreetWalk?: boolean
  streetGraph?: GeoStreetGraphClient | null
  loadingStreetGraph?: boolean
  expandingGraph?: boolean
  onRequestExpandGraph?: (nodeId: string) => void
  onQualityStateChange?: (state: 'sd' | 'upgrading' | 'hd') => void
  onStep?: (direction: 'prev' | 'next') => void
  onZoomChange?: (zoomScale: number) => void
  onReady?: (mediaToken?: string) => void
  deferHdUpgrade?: boolean
  onPovEmit?: (pov: {
    yaw: number
    pitch: number
    fov: number
    headingDeg: number
    activeNodeId: string
    distanceWalkedM: number
  }) => void
  povRequestNonce?: number
  remotePov?: {
    yaw?: number
    pitch?: number
    fov?: number
    headingDeg?: number
    activeNodeId?: string | null
    ts: number
  } | null
  spectatorFollowLocked?: boolean
  onSyncMissingRemoteNode?: (nodeId: string) => void
  hideTopBadge?: boolean
  sunAzimuthDeg?: number | null
  compassTopClass?: string
  clockPausedLabel?: string
  className?: string
}

interface QualityPreset {
  maxDpr: number
  sphereW: number
  sphereH: number
  maxTexDim: number
  maxAnisotropy: number
  useMipmaps: boolean
}

const QUALITY_PRESETS: Record<GeoImageQuality, QualityPreset> = {
  eco: {
    maxDpr: 1.5,
    sphereW: 64,
    sphereH: 48,
    maxTexDim: 2048,
    maxAnisotropy: 4,
    useMipmaps: false,
  },
  balanced: {
    maxDpr: 2,
    sphereW: 96,
    sphereH: 64,
    maxTexDim: 8192,
    maxAnisotropy: 16,
    useMipmaps: true,
  },
  ultra: {
    maxDpr: 3,
    sphereW: 128,
    sphereH: 80,
    maxTexDim: 16384,
    maxAnisotropy: 16,
    useMipmaps: true,
  },
}

const VERTEX_SHADER = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const FRAGMENT_SHADER = `
uniform sampler2D uTexA;
uniform sampler2D uTexB;
uniform float uMix;
uniform float uOffsetB;
uniform vec2 uTexSizeA;
uniform vec2 uTexSizeB;
uniform float uBicubicWeight;
uniform float uSharpness;
uniform float uLodBias;
varying vec2 vUv;

vec2 clampPoleV(vec2 uv, vec2 invSize) {
  return vec2(uv.x, clamp(uv.y, invSize.y * 0.5, 1.0 - invSize.y * 0.5));
}

// 5-tap Catmull-Rom bicubic magnification filter (crisp zoom without ringing)
vec4 sampleBicubic5Tap(sampler2D tex, vec2 uv, vec2 texSize, vec2 invSize, float lodBias) {
  vec2 samplePos = uv * texSize;
  vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - texPos1;

  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);

  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(w12, vec2(1e-4));

  vec2 texPos0 = (texPos1 - 1.0) * invSize;
  vec2 texPos3 = (texPos1 + 2.0) * invSize;
  vec2 texPos12 = (texPos1 + offset12) * invSize;

  float cw0x = w0.x * w12.y;
  float cw12x = w12.x * w12.y;
  float cw3x = w3.x * w12.y;
  float cw0y = w12.x * w0.y;
  float cw3y = w12.x * w3.y;
  float totalW = cw0x + cw12x + cw3x + cw0y + cw3y;

  vec4 col = vec4(0.0);
  col += texture2D(tex, clampPoleV(vec2(texPos12.x, texPos0.y), invSize), lodBias) * cw0y;
  col += texture2D(tex, clampPoleV(vec2(texPos0.x, texPos12.y), invSize), lodBias) * cw0x;
  col += texture2D(tex, clampPoleV(vec2(texPos12.x, texPos12.y), invSize), lodBias) * cw12x;
  col += texture2D(tex, clampPoleV(vec2(texPos3.x, texPos12.y), invSize), lodBias) * cw3x;
  col += texture2D(tex, clampPoleV(vec2(texPos12.x, texPos3.y), invSize), lodBias) * cw3y;
  return col / max(totalW, 1e-4);
}

// FidelityFX-inspired Contrast Adaptive Sharpening in linear space with noise-floor gating & anti-ringing clamp
vec3 sampleEnhanced(sampler2D tex, vec2 uv, vec2 texSize) {
  vec2 safeSize = max(texSize, vec2(1.0));
  vec2 invSize = 1.0 / safeSize;
  vec2 cUv = clampPoleV(uv, invSize);
  vec3 baseCol = texture2D(tex, cUv, uLodBias).rgb;

  if (uBicubicWeight > 0.01 && safeSize.x > 4.0) {
    vec3 biCol = sampleBicubic5Tap(tex, cUv, safeSize, invSize, uLodBias).rgb;
    baseCol = mix(baseCol, biCol, clamp(uBicubicWeight, 0.0, 1.0));
  }

  if (uSharpness > 0.005 && safeSize.x > 4.0) {
    vec3 n = texture2D(tex, clampPoleV(cUv + vec2(0.0, invSize.y), invSize), uLodBias).rgb;
    vec3 s = texture2D(tex, clampPoleV(cUv - vec2(0.0, invSize.y), invSize), uLodBias).rgb;
    vec3 e = texture2D(tex, clampPoleV(cUv + vec2(invSize.x, 0.0), invSize), uLodBias).rgb;
    vec3 wTap = texture2D(tex, clampPoleV(cUv - vec2(invSize.x, 0.0), invSize), uLodBias).rgb;

    float lC = dot(baseCol, vec3(0.2126, 0.7152, 0.0722));
    float lN = dot(n, vec3(0.2126, 0.7152, 0.0722));
    float lS = dot(s, vec3(0.2126, 0.7152, 0.0722));
    float lE = dot(e, vec3(0.2126, 0.7152, 0.0722));
    float lW = dot(wTap, vec3(0.2126, 0.7152, 0.0722));

    float mn = min(lC, min(min(lN, lS), min(lE, lW)));
    float mx = max(lC, max(max(lN, lS), max(lE, lW)));
    float contrast = mx - mn;
    float noiseGate = smoothstep(0.015, 0.055, contrast);
    float amp = clamp(min(mn, 1.0 - mx) / max(mx, 1e-4), 0.0, 1.0);
    float w = -sqrt(amp) * mix(0.0, 0.24, clamp(uSharpness, 0.0, 1.0)) * noiseGate;
    vec3 sharpCol = (baseCol + w * (n + s + e + wTap)) / max(1.0 + 4.0 * w, 0.2);
    vec3 minRgb = min(baseCol, min(min(n, s), min(e, wTap)));
    vec3 maxRgb = max(baseCol, max(max(n, s), max(e, wTap)));
    baseCol = clamp(sharpCol, max(vec3(0.0), minRgb * 0.96), min(vec3(1.0), maxRgb * 1.04));
  }

  return baseCol;
}

void main() {
  vec3 colA = sampleEnhanced(uTexA, vUv, uTexSizeA);
  if (uMix > 0.001) {
    // Hardware RepeatWrapping handles U wrap seamlessly (no fract() seam artifacts)
    vec2 uvB = vec2(vUv.x + uOffsetB, vUv.y);
    vec3 colB = sampleEnhanced(uTexB, uvB, uTexSizeB);
    gl_FragColor = vec4(mix(colA, colB, clamp(uMix, 0.0, 1.0)), 1.0);
  } else {
    gl_FragColor = vec4(colA, 1.0);
  }
  #include <colorspace_fragment>
}
`

const TILE_FRAGMENT_SHADER = `
uniform sampler2D uTex;
uniform vec2 uTexSize;
uniform float uBicubicWeight;
uniform float uSharpness;
uniform float uLodBias;
uniform float uOpacity;
varying vec2 vUv;

vec2 clampTileUv(vec2 uv, vec2 invSize) {
  return clamp(uv, invSize * 0.5, vec2(1.0) - invSize * 0.5);
}

vec4 sampleTileBicubic5Tap(sampler2D tex, vec2 uv, vec2 texSize, vec2 invSize, float lodBias) {
  vec2 samplePos = uv * texSize;
  vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - texPos1;

  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);

  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(w12, vec2(1e-4));

  vec2 texPos0 = (texPos1 - 1.0) * invSize;
  vec2 texPos3 = (texPos1 + 2.0) * invSize;
  vec2 texPos12 = (texPos1 + offset12) * invSize;

  float cw0x = w0.x * w12.y;
  float cw12x = w12.x * w12.y;
  float cw3x = w3.x * w12.y;
  float cw0y = w12.x * w0.y;
  float cw3y = w12.x * w3.y;
  float totalW = cw0x + cw12x + cw3x + cw0y + cw3y;

  vec4 col = vec4(0.0);
  col += texture2D(tex, clampTileUv(vec2(texPos12.x, texPos0.y), invSize), lodBias) * cw0y;
  col += texture2D(tex, clampTileUv(vec2(texPos0.x, texPos12.y), invSize), lodBias) * cw0x;
  col += texture2D(tex, clampTileUv(vec2(texPos12.x, texPos12.y), invSize), lodBias) * cw12x;
  col += texture2D(tex, clampTileUv(vec2(texPos3.x, texPos12.y), invSize), lodBias) * cw3x;
  col += texture2D(tex, clampTileUv(vec2(texPos12.x, texPos3.y), invSize), lodBias) * cw3y;
  return col / max(totalW, 1e-4);
}

void main() {
  vec2 safeSize = max(uTexSize, vec2(1.0));
  vec2 invSize = 1.0 / safeSize;
  vec2 cUv = clampTileUv(vUv, invSize);
  vec3 baseCol = texture2D(uTex, cUv, uLodBias).rgb;

  if (uBicubicWeight > 0.01 && safeSize.x > 4.0) {
    vec3 biCol = sampleTileBicubic5Tap(uTex, cUv, safeSize, invSize, uLodBias).rgb;
    baseCol = mix(baseCol, biCol, clamp(uBicubicWeight, 0.0, 1.0));
  }

  // Smoothly fade CAS sharpening to 0 within 1.5 texels of tile border to prevent 1px seams
  float borderFade =
    smoothstep(0.0, invSize.x * 1.5, min(vUv.x, 1.0 - vUv.x)) *
    smoothstep(0.0, invSize.y * 1.5, min(vUv.y, 1.0 - vUv.y));
  float effSharp = uSharpness * borderFade;

  if (effSharp > 0.005 && safeSize.x > 4.0) {
    vec3 n = texture2D(uTex, clampTileUv(cUv + vec2(0.0, invSize.y), invSize), uLodBias).rgb;
    vec3 s = texture2D(uTex, clampTileUv(cUv - vec2(0.0, invSize.y), invSize), uLodBias).rgb;
    vec3 e = texture2D(uTex, clampTileUv(cUv + vec2(invSize.x, 0.0), invSize), uLodBias).rgb;
    vec3 wTap = texture2D(uTex, clampTileUv(cUv - vec2(invSize.x, 0.0), invSize), uLodBias).rgb;

    float lC = dot(baseCol, vec3(0.2126, 0.7152, 0.0722));
    float lN = dot(n, vec3(0.2126, 0.7152, 0.0722));
    float lS = dot(s, vec3(0.2126, 0.7152, 0.0722));
    float lE = dot(e, vec3(0.2126, 0.7152, 0.0722));
    float lW = dot(wTap, vec3(0.2126, 0.7152, 0.0722));

    float mn = min(lC, min(min(lN, lS), min(lE, lW)));
    float mx = max(lC, max(max(lN, lS), max(lE, lW)));
    float contrast = mx - mn;
    float noiseGate = smoothstep(0.015, 0.055, contrast);
    float amp = clamp(min(mn, 1.0 - mx) / max(mx, 1e-4), 0.0, 1.0);
    float w = -sqrt(amp) * mix(0.0, 0.24, clamp(effSharp, 0.0, 1.0)) * noiseGate;
    vec3 sharpCol = (baseCol + w * (n + s + e + wTap)) / max(1.0 + 4.0 * w, 0.2);
    vec3 minRgb = min(baseCol, min(min(n, s), min(e, wTap)));
    vec3 maxRgb = max(baseCol, max(max(n, s), max(e, wTap)));
    baseCol = clamp(sharpCol, max(vec3(0.0), minRgb * 0.96), min(vec3(1.0), maxRgb * 1.04));
  }

  gl_FragColor = vec4(baseCol, clamp(uOpacity, 0.0, 1.0));
  #include <colorspace_fragment>
}
`

const MAX_TEXTURE_CACHE = 14

function createOrientedTilePatchGeometry(col: number, row: number, cols: number, rows: number): SphereGeometry {
  const segW = cols >= 16 ? 8 : 12
  const segH = rows >= 8 ? 8 : 12
  const geo = new SphereGeometry(
    499,
    segW,
    segH,
    (col / cols) * Math.PI * 2,
    (1 / cols) * Math.PI * 2,
    (row / rows) * Math.PI,
    (1 / rows) * Math.PI
  )
  geo.scale(-1, 1, 1)
  geo.rotateY(Math.PI)
  return geo
}

function createPlaceholderTexture(): DataTexture {
  const data = new Uint8Array([2, 6, 23, 255])
  const tex = new DataTexture(data, 1, 1, RGBAFormat, UnsignedByteType)
  tex.colorSpace = SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function createOrientedSphereGeometry(w: number, h: number): SphereGeometry {
  const geo = new SphereGeometry(500, w, h)
  geo.scale(-1, 1, 1) // render from inside
  geo.rotateY(Math.PI) // put u=0.5 directly in front of camera at yaw=0 (+X)
  return geo
}

function angleDeltaSigned(targetDeg: number, currentDeg: number): number {
  return ((targetDeg - currentDeg + 540) % 360) - 180
}

function decodeImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(() => resolve(img)).catch(() => resolve(img))
      } else {
        resolve(img)
      }
    }
    img.onerror = () => reject(new Error('Falha ao decodificar imagem panorâmica.'))
    img.src = objectUrl
  })
}

function yieldToMain(): Promise<void> {
  const sched = (globalThis as any)?.scheduler
  if (sched && typeof sched.yield === 'function') {
    return sched.yield()
  }
  return new Promise(resolve => setTimeout(resolve, 0))
}

let bitmapFlipYSupportPromise: Promise<boolean> | null = null

function checkBitmapFlipYSupport(): Promise<boolean> {
  if (bitmapFlipYSupportPromise) return bitmapFlipYSupportPromise
  bitmapFlipYSupportPromise = (async () => {
    try {
      if (
        typeof createImageBitmap !== 'function' ||
        typeof document === 'undefined'
      ) {
        return false
      }
      const src = document.createElement('canvas')
      src.width = 2
      src.height = 2
      const sCtx = src.getContext('2d')
      if (!sCtx) return false
      sCtx.fillStyle = '#ff0000'
      sCtx.fillRect(0, 0, 2, 1)
      sCtx.fillStyle = '#0000ff'
      sCtx.fillRect(0, 1, 2, 1)

      const bmp = await createImageBitmap(src, { imageOrientation: 'flipY' })
      try {
        const dst = document.createElement('canvas')
        dst.width = 2
        dst.height = 2
        const dCtx = dst.getContext('2d')
        if (!dCtx) return false
        dCtx.drawImage(bmp, 0, 0)
        const px = dCtx.getImageData(0, 0, 1, 1).data
        return px[0] < 50 && px[2] > 200
      } finally {
        bmp.close?.()
      }
    } catch {
      return false
    }
  })()
  return bitmapFlipYSupportPromise
}

function disposeTextureWithBitmap(tex: Texture | null | undefined): void {
  if (!tex) return
  try {
    if (typeof ImageBitmap !== 'undefined' && tex.image instanceof ImageBitmap) {
      tex.image.close()
    }
  } catch {}
  tex.dispose()
}

async function decodeBlobForTexture(
  blob: Blob,
  opts?: { allowBitmapFastPath?: boolean }
): Promise<{
  source: ImageBitmap | HTMLImageElement
  width: number
  height: number
  flipY: boolean
  close?: () => void
}> {
  if (opts?.allowBitmapFastPath !== false && (await checkBitmapFlipYSupport())) {
    try {
      const bmp = await createImageBitmap(blob, {
        imageOrientation: 'flipY',
        premultiplyAlpha: 'none',
      })
      return {
        source: bmp,
        width: Math.max(1, bmp.width),
        height: Math.max(1, bmp.height),
        flipY: false,
        close: () => {
          try {
            bmp.close()
          } catch {}
        },
      }
    } catch {
      // Fall back to HTMLImageElement decoding below
    }
  }

  const objectUrl = URL.createObjectURL(blob)
  let img: HTMLImageElement
  try {
    img = await decodeImageElement(objectUrl)
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
  return {
    source: img,
    width: Math.max(1, img.naturalWidth || img.width),
    height: Math.max(1, img.naturalHeight || img.height),
    flipY: true,
  }
}

async function loadSphereTexture(params: {
  url: string
  signal: AbortSignal
  maxAllowedDim: number
  preset: QualityPreset
  maxGpuAniso: number
  priority?: GeoFetchPriority
  yieldBeforeGpu?: boolean
  forceNoMipmaps?: boolean
}): Promise<{
  skipped: boolean
  texture: Texture | null
  servedQuality: 'sd' | 'hd'
  width: number
  height: number
  tileGrid: GeoTileGrid | null
}> {
  const { blob, servedQuality, skipped, tileGrid } = await fetchGeoPanoramaBlob(
    params.url,
    params.signal,
    undefined,
    { priority: params.priority ?? 'high' }
  )
  if (skipped || params.signal.aborted) {
    return { skipped: true, texture: null, servedQuality, width: 1, height: 1, tileGrid }
  }

  // Decode off-main-thread with createImageBitmap when runtime flipY self-test passes, else HTMLImageElement.
  const decoded = await decodeBlobForTexture(blob, { allowBitmapFastPath: true })
  if (params.signal.aborted) {
    decoded.close?.()
    return { skipped: true, texture: null, servedQuality, width: 1, height: 1, tileGrid }
  }

  const nw = decoded.width
  const nh = decoded.height
  let texSource: ImageBitmap | HTMLImageElement | HTMLCanvasElement = decoded.source
  let texFlipY = decoded.flipY
  let finalW = nw
  let finalH = nh

  if (nw > params.maxAllowedDim || nh > params.maxAllowedDim) {
    if (params.yieldBeforeGpu) {
      await yieldToMain()
      if (params.signal.aborted) {
        decoded.close?.()
        return { skipped: true, texture: null, servedQuality, width: 1, height: 1, tileGrid }
      }
    }
    const scale = Math.min(params.maxAllowedDim / Math.max(1, nw), params.maxAllowedDim / Math.max(1, nh))
    const tw = Math.max(1, Math.round(nw * scale))
    const th = Math.max(1, Math.round(nh * scale))
    const canvas = document.createElement('canvas')
    canvas.width = tw
    canvas.height = th
    const c2d = canvas.getContext('2d')
    if (c2d) {
      c2d.imageSmoothingEnabled = true
      c2d.imageSmoothingQuality = 'high'
      if (!decoded.flipY) {
        // Bitmap is already pre-flipped vertically for WebGL flipY=false; flip back when rasterizing to 2D canvas
        c2d.translate(0, th)
        c2d.scale(1, -1)
      }
      c2d.drawImage(decoded.source, 0, 0, tw, th)
      decoded.close?.()
      texSource = canvas
      texFlipY = true
      finalW = tw
      finalH = th
    }
  }

  if (params.yieldBeforeGpu) {
    await yieldToMain()
    if (params.signal.aborted) {
      if (texSource === decoded.source) decoded.close?.()
      return { skipped: true, texture: null, servedQuality, width: 1, height: 1, tileGrid }
    }
  }

  const useMip = params.forceNoMipmaps ? false : params.preset.useMipmaps
  const tex = new Texture(texSource)
  tex.flipY = texFlipY
  tex.colorSpace = SRGBColorSpace
  tex.generateMipmaps = useMip
  tex.minFilter = useMip ? LinearMipmapLinearFilter : LinearFilter
  tex.magFilter = LinearFilter
  tex.anisotropy = Math.min(params.maxGpuAniso, params.preset.maxAnisotropy)
  // RepeatWrapping on U eliminates the vertical seam when mipmaps + anisotropy sample across the 360° edge.
  tex.wrapS = RepeatWrapping
  tex.wrapT = ClampToEdgeWrapping
  tex.needsUpdate = true

  return { skipped: false, texture: tex, servedQuality, width: finalW, height: finalH, tileGrid }
}

async function loadTilePatchTexture(params: {
  url: string
  signal: AbortSignal
  preset: QualityPreset
  maxGpuAniso: number
  expectedTileKey: string
  grid: GeoTileGrid
  priority?: GeoFetchPriority
}): Promise<{ texture: Texture; width: number; height: number } | null> {
  const res = await fetchGeoTileBlob(params.url, {
    signal: params.signal,
    priority: params.priority ?? 'auto',
  })
  if (res.skipped || params.signal.aborted) return null
  // Strict header guard: never paint a wrong/cached full-sphere response inside a tile patch
  const servedTile = res.headers.get('X-Geo-Tile')
  if (servedTile !== params.expectedTileKey) return null
  const blob = res.blob
  if (blob.size === 0 || params.signal.aborted) return null

  const decoded = await decodeBlobForTexture(blob, { allowBitmapFastPath: true })
  if (params.signal.aborted) {
    decoded.close?.()
    return null
  }

  const nw = decoded.width
  const nh = decoded.height
  // Aspect-ratio sanity check: reject full 2:1 equirectangular images mistakenly returned for a tile
  if (params.grid.cols >= 4 && params.grid.rows >= 2) {
    const ratio = nw / nh
    if (ratio >= 1.75) {
      decoded.close?.()
      return null
    }
  }

  const tex = new Texture(decoded.source)
  tex.flipY = decoded.flipY
  tex.colorSpace = SRGBColorSpace
  tex.generateMipmaps = params.preset.useMipmaps
  tex.minFilter = params.preset.useMipmaps ? LinearMipmapLinearFilter : LinearFilter
  tex.magFilter = LinearFilter
  tex.anisotropy = Math.min(params.maxGpuAniso, params.preset.maxAnisotropy)
  tex.wrapS = ClampToEdgeWrapping
  tex.wrapT = ClampToEdgeWrapping
  tex.needsUpdate = true

  return {
    texture: tex,
    width: nw,
    height: nh,
  }
}

interface TileTexCacheEntry {
  tex: Texture
  width: number
  height: number
  lastUsed: number
}

interface ActiveTileMeshEntry {
  mesh: Mesh
  mat: ShaderMaterial
  key: string
  nodeKey: string
  targetOpacity: number
  fadeStartAt: number
}

interface TexCacheEntry {
  tex: Texture
  quality: 'sd' | 'hd'
  width: number
  height: number
  lastUsed: number
}

export const GeoPanorama360Stage: React.FC<GeoPanorama360StageProps> = React.memo(({
  mediaToken,
  headingDeg = 0,
  eventId = null,
  superZoomUnlocked = false,
  isRevealed = false,
  elapsedRatio = 0,
  fragmentedInitialBlocks = 4,
  hasPrevStep = false,
  hasNextStep = false,
  stepIndex = 0,
  maxSteps = 10,
  stepping = false,
  sourceProvider = 'panoramax',
  imageQuality = 'balanced',
  hasHdImage = true,
  tileGrid = null,
  allowStreetWalk = true,
  streetGraph = null,
  loadingStreetGraph = false,
  expandingGraph = false,
  onRequestExpandGraph,
  onQualityStateChange,
  onStep,
  onZoomChange,
  onReady,
  deferHdUpgrade = false,
  onPovEmit,
  povRequestNonce = 0,
  remotePov = null,
  spectatorFollowLocked = false,
  onSyncMissingRemoteNode,
  hideTopBadge = false,
  sunAzimuthDeg = null,
  compassTopClass,
  clockPausedLabel,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady
  const deferHdUpgradeRef = useRef(deferHdUpgrade)
  deferHdUpgradeRef.current = deferHdUpgrade
  const pendingHdTokenRef = useRef<string>('')
  const onPovEmitRef = useRef(onPovEmit)
  onPovEmitRef.current = onPovEmit
  const spectatorFollowLockedRef = useRef(spectatorFollowLocked)
  spectatorFollowLockedRef.current = spectatorFollowLocked
  const onSyncMissingRemoteNodeRef = useRef(onSyncMissingRemoteNode)
  onSyncMissingRemoteNodeRef.current = onSyncMissingRemoteNode
  const povEmitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const povLastEmitAtRef = useRef(0)
  const remoteInterpRafRef = useRef(0)
  const lastRequestedMissingNodeRef = useRef('')
  const onQualityStateChangeRef = useRef(onQualityStateChange)
  onQualityStateChangeRef.current = onQualityStateChange
  const onExpandRef = useRef(onRequestExpandGraph)
  onExpandRef.current = onRequestExpandGraph
  const initialQualityRef = useRef<GeoImageQuality>(imageQuality)
  const loadedRootTokenRef = useRef<string>('')
  const prevRootTokenRef = useRef<string>('')
  const notifiedReadyTokenRef = useRef<string>('')

  const [loading, setLoading] = useState(true)
  const [webglFailed, setWebglFailed] = useState(false)
  const [loadFailedToken, setLoadFailedToken] = useState<string | null>(null)
  const show2dFallback = loadFailedToken === mediaToken
  const [fovUi, setFovUi] = useState(74)
  const [qualityState, setQualityState] = useState<'sd' | 'upgrading' | 'hd'>('sd')
  const [activeNodeId, setActiveNodeId] = useState<string>('n0')
  const [walkHistory, setWalkHistory] = useState<string[]>([])
  const [distanceWalkedM, setDistanceWalkedM] = useState(0)
  const distanceWalkedMRef = useRef(0)
  distanceWalkedMRef.current = distanceWalkedM
  const [pendingNodeId, setPendingNodeId] = useState<string | null>(null)
  const hoverHintElRef = useRef<HTMLDivElement | null>(null)
  const hoverArrowRef = useRef<HTMLDivElement | null>(null)
  const hoverDistRef = useRef<HTMLSpanElement | null>(null)
  const clickRippleElRef = useRef<HTMLDivElement | null>(null)
  const panVelRef = useRef({ yaw: 0, pitch: 0 })
  const lastMoveTsRef = useRef(0)
  const inertiaRafRef = useRef(0)
  const targetFovRef = useRef(74)
  const fovAnimRafRef = useRef(0)
  const queuedStepRef = useRef<{ nodeId?: string; dir?: 'forward' | 'backward' | 'left' | 'right' } | null>(null)
  const stepToNodeRef = useRef<((targetNodeId: string, opts?: { isUndo?: boolean; isReset?: boolean; isRemoteMirror?: boolean }) => Promise<void>) | null>(null)
  const stepByDirectionRef = useRef<((dir: 'forward' | 'backward' | 'left' | 'right') => void) | null>(null)
  const prewarmTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())

  const hideHoverHint = useCallback(() => {
    const el = hoverHintElRef.current
    if (el) el.style.opacity = '0'
  }, [])

  const stopInertia = useCallback(() => {
    if (inertiaRafRef.current) {
      cancelAnimationFrame(inertiaRafRef.current)
      inertiaRafRef.current = 0
    }
    panVelRef.current.yaw = 0
    panVelRef.current.pitch = 0
  }, [])

  const triggerClickRipple = useCallback((clientX: number, clientY: number) => {
    const el = clickRippleElRef.current
    const container = containerRef.current
    if (!el || !container) return
    const rect = container.getBoundingClientRect()
    const xPx = clientX - rect.left
    const yPx = clientY - rect.top
    el.style.transition = 'none'
    el.style.opacity = '0.9'
    el.style.transform = `translate3d(${xPx.toFixed(1)}px, ${yPx.toFixed(1)}px, 0) translate(-50%, -50%) scale(0.45)`
    void el.offsetWidth
    el.style.transition = 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1), opacity 340ms ease-out'
    el.style.opacity = '0'
    el.style.transform = `translate3d(${xPx.toFixed(1)}px, ${yPx.toFixed(1)}px, 0) translate(-50%, -50%) scale(1.45)`
  }, [])

  const compassRef = useRef<GeoTopCompassHandle | null>(null)
  const arrowBtnMapRef = useRef<Map<string, HTMLButtonElement>>(new Map())
  const backBtnRef = useRef<HTMLButtonElement | null>(null)
  const rafScheduledRef = useRef<number>(0)
  const transitionRafRef = useRef<number>(0)
  const yawAnimRafRef = useRef<number>(0)
  const tileFadeRafRef = useRef<number>(0)
  const hdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hdAbortRef = useRef<AbortController | null>(null)
  const hdPrewarmAbortRef = useRef<AbortController | null>(null)
  const tileSessionAbortRef = useRef<AbortController | null>(null)
  const tileReprioTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const neighborPreloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeAbortControllersRef = useRef<Set<AbortController>>(new Set())
  const texCacheRef = useRef<Map<string, TexCacheEntry>>(new Map())
  const tileTexCacheRef = useRef<Map<string, TileTexCacheEntry>>(new Map())
  const tileGeoCacheRef = useRef<Map<string, SphereGeometry>>(new Map())
  const activeTileMeshesRef = useRef<Map<string, ActiveTileMeshEntry>>(new Map())
  const tileGridsByNodeRef = useRef<Map<string, GeoTileGrid>>(new Map())
  const rootTileGridPropRef = useRef<GeoTileGrid | null>(tileGrid || null)
  rootTileGridPropRef.current = tileGrid || null
  const tileUploadQueueRef = useRef<Array<() => void>>([])
  const tileUploadRafRef = useRef<number>(0)
  const tileRetryTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())
  const pendingTileSessionRef = useRef<{
    nodeId: string
    token: string
    grid: GeoTileGrid
    visibleKeys: Set<string>
    failedKeys: Set<string>
    retryCounts: Map<string, number>
    inflight: Map<string, { ac: AbortController; tier: 0 | 1 | 2 }>
    completedTiles: Set<string>
    queue: PrioritizedTile[]
    isDoneHdBadge: boolean
    onTier0Done?: () => void
  } | null>(null)
  const tileOpacityScaleRef = useRef(1)
  const inflightSdRef = useRef<Map<string, Promise<Texture | null>>>(new Map())
  const qualityStateRef = useRef<'sd' | 'upgrading' | 'hd'>('sd')
  qualityStateRef.current = qualityState
  const transitionActiveRef = useRef(false)
  const activeNodeIdRef = useRef('n0')
  activeNodeIdRef.current = activeNodeId
  const graphRef = useRef<GeoStreetGraphClient | null>(streetGraph)
  graphRef.current = streetGraph
  const imageQualityRef = useRef<GeoImageQuality>(imageQuality)
  imageQualityRef.current = imageQuality
  const walkHistoryRef = useRef<string[]>(walkHistory)
  walkHistoryRef.current = walkHistory
  const maxTileCacheRef = useRef(96)

  const activeNode = useMemo(() => {
    if (!streetGraph) return null
    return streetGraph.nodes[activeNodeId] || streetGraph.nodes[streetGraph.rootNodeId] || null
  }, [streetGraph, activeNodeId])

  const graphEnabled = Boolean(
    allowStreetWalk &&
      !isRevealed &&
      !spectatorFollowLocked &&
      streetGraph &&
      activeNode &&
      activeNode.neighbors.length > 0
  )
  const graphNeighborsRef = useRef<GeoStreetGraphEdge[]>([])
  graphNeighborsRef.current = graphEnabled && activeNode ? activeNode.neighbors : []

  const yawRef = useRef(0)
  const pitchRef = useRef(0)
  const fovRef = useRef(74)
  const baseFovRef = useRef(74)
  const headingRef = useRef(headingDeg || 0)

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map())
  const pinchDistRef = useRef<number | null>(null)
  const downPtrRef = useRef<{ x: number; y: number; moved: number; id: number; targetTag: string } | null>(null)
  const lastPtrRef = useRef({ x: 0, y: 0 })

  const sceneTexRef = useRef<{
    renderer: WebGLRenderer | null
    mesh: Mesh | null
    mat: ShaderMaterial | null
    tileGroup: Group | null
    placeholderTex: DataTexture | null
    currentTex: Texture | null
    currentTexKey: string | null
    transitionTex: Texture | null
    maxGpuTex: number
    maxGpuAniso: number
    presetKey: GeoImageQuality
    aspect: number
    renderFrame: () => void
    scheduleRender: () => void
  }>({
    renderer: null,
    mesh: null,
    mat: null,
    tileGroup: null,
    placeholderTex: null,
    currentTex: null,
    currentTexKey: null,
    transitionTex: null,
    maxGpuTex: 4096,
    maxGpuAniso: 1,
    presetKey: initialQualityRef.current,
    aspect: 16 / 9,
    renderFrame: () => {},
    scheduleRender: () => {},
  })

  const minFov = superZoomUnlocked ? 20 : 28
  const minFovRef = useRef(minFov)
  minFovRef.current = minFov
  const maxFov = 92

  const updateQualityState = useCallback((next: 'sd' | 'upgrading' | 'hd') => {
    setQualityState(next)
    onQualityStateChangeRef.current?.(next)
  }, [])

  const emitLocalPov = useCallback((immediate = false) => {
    if (spectatorFollowLockedRef.current || !onPovEmitRef.current) return
    const flush = () => {
      povLastEmitAtRef.current = performance.now()
      onPovEmitRef.current?.({
        yaw: Number(yawRef.current.toFixed(2)),
        pitch: Number(pitchRef.current.toFixed(2)),
        fov: Number(fovRef.current.toFixed(2)),
        headingDeg: Number((headingRef.current || 0).toFixed(2)),
        activeNodeId: activeNodeIdRef.current || 'n0',
        distanceWalkedM: distanceWalkedMRef.current,
      })
    }
    if (immediate) {
      if (povEmitTimerRef.current) {
        clearTimeout(povEmitTimerRef.current)
        povEmitTimerRef.current = null
      }
      flush()
      return
    }
    const elapsed = performance.now() - povLastEmitAtRef.current
    if (elapsed >= 90) {
      if (povEmitTimerRef.current) {
        clearTimeout(povEmitTimerRef.current)
        povEmitTimerRef.current = null
      }
      flush()
    } else if (!povEmitTimerRef.current) {
      povEmitTimerRef.current = setTimeout(() => {
        povEmitTimerRef.current = null
        flush()
      }, 90 - elapsed)
    }
  }, [])

  useEffect(() => {
    return () => {
      if (povEmitTimerRef.current) {
        clearTimeout(povEmitTimerRef.current)
        povEmitTimerRef.current = null
      }
      if (remoteInterpRafRef.current) {
        cancelAnimationFrame(remoteInterpRafRef.current)
        remoteInterpRafRef.current = 0
      }
    }
  }, [])

  useEffect(() => {
    if (!povRequestNonce || spectatorFollowLocked) return
    emitLocalPov(true)
  }, [povRequestNonce, spectatorFollowLocked, emitLocalPov])

  const syncOverlayDom = useCallback(() => {
    const lookDeg = (((headingRef.current + yawRef.current) % 360) + 360) % 360
    compassRef.current?.setTargetHeading(lookDeg)

    const neighbors = graphNeighborsRef.current
    const isCompact = typeof window !== 'undefined' && window.innerWidth < 640
    const radiusX = isCompact ? 76 : 116
    const radiusY = isCompact ? 26 : 44
    let hasRearNeighbor = false

    neighbors.forEach((edge) => {
      const btn = arrowBtnMapRef.current.get(edge.to)
      if (!btn) return
      const rel = angleDeltaSigned(edge.bearingDeg, lookDeg)
      const absRel = Math.abs(rel)
      const rad = (rel * Math.PI) / 180
      const xPx = Math.sin(rad) * radiusX
      const yPx = -Math.cos(rad) * radiusY
      const depthNorm = (Math.cos(rad) + 1) / 2
      const scale = 0.86 + 0.16 * depthNorm
      const dirLabel = absRel <= 45 ? 'front' : absRel <= 135 ? 'side' : 'back'
      if (absRel > 135) hasRearNeighbor = true

      btn.dataset.dir = dirLabel
      btn.style.opacity = '1'
      btn.style.pointerEvents = 'auto'
      btn.style.transform = `translate3d(calc(-50% + ${xPx.toFixed(1)}px), calc(-50% + ${yPx.toFixed(1)}px), 0) scale(${scale.toFixed(2)})`
      const inner = btn.firstElementChild as HTMLElement | null
      if (inner) {
        inner.style.transform = `rotate(${rel.toFixed(1)}deg)`
      }
    })

    const backBtn = backBtnRef.current
    if (backBtn) {
      const history = walkHistoryRef.current
      if (history.length > 0 && !hasRearNeighbor) {
        backBtn.dataset.targetNode = history[history.length - 1]
        backBtn.style.opacity = '1'
        backBtn.style.pointerEvents = 'auto'
      } else {
        backBtn.style.opacity = '0'
        backBtn.style.pointerEvents = 'none'
      }
    }
  }, [])

  const animateCameraYawTo = useCallback(
    (targetYawDeg: number, durationMs = 260) => {
      if (yawAnimRafRef.current) {
        cancelAnimationFrame(yawAnimRafRef.current)
        yawAnimRafRef.current = 0
      }
      const startYaw = yawRef.current
      const delta = angleDeltaSigned(targetYawDeg, startYaw)
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      if (reduced || Math.abs(delta) < 0.35) {
        yawRef.current = targetYawDeg
        sceneTexRef.current.renderFrame()
        syncOverlayDom()
        emitLocalPov(true)
        return
      }
      const startTime = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - startTime) / durationMs)
        const eased = 1 - Math.pow(1 - t, 3)
        yawRef.current = startYaw + delta * eased
        sceneTexRef.current.renderFrame()
        syncOverlayDom()
        emitLocalPov(t >= 1)
        if (t < 1) {
          yawAnimRafRef.current = requestAnimationFrame(step)
        } else {
          yawAnimRafRef.current = 0
        }
      }
      yawAnimRafRef.current = requestAnimationFrame(step)
    },
    [syncOverlayDom, emitLocalPov]
  )

  const snapToNorth = useCallback(() => {
    const targetYaw = -headingRef.current
    animateCameraYawTo(targetYaw, 320)
  }, [animateCameraYawTo])

  const evictCacheIfNeeded = useCallback(() => {
    const cache = texCacheRef.current
    if (cache.size <= MAX_TEXTURE_CACHE) return
    const ctx = sceneTexRef.current
    const entries = Array.from(cache.entries()).sort((a, b) => a[1].lastUsed - b[1].lastUsed)
    for (const [k, entry] of entries) {
      if (cache.size <= MAX_TEXTURE_CACHE) break
      if (entry.tex === ctx.currentTex || entry.tex === ctx.transitionTex) continue
      disposeTextureWithBitmap(entry.tex)
      cache.delete(k)
    }
  }, [])

  const evictTileCacheIfNeeded = useCallback(() => {
    const cache = tileTexCacheRef.current
    const limit = maxTileCacheRef.current
    if (cache.size <= limit) return
    const activeNodePrefix = `${activeNodeIdRef.current}:`
    const entries = Array.from(cache.entries()).sort((a, b) => a[1].lastUsed - b[1].lastUsed)
    for (const [k, entry] of entries) {
      if (cache.size <= limit) break
      if (k.startsWith(activeNodePrefix)) continue
      disposeTextureWithBitmap(entry.tex)
      cache.delete(k)
    }
  }, [])

  const detachActiveTileMeshes = useCallback(() => {
    const ctx = sceneTexRef.current
    for (const entry of activeTileMeshesRef.current.values()) {
      ctx.tileGroup?.remove(entry.mesh)
      entry.mat.dispose()
    }
    activeTileMeshesRef.current.clear()
    tileOpacityScaleRef.current = 1
    if (tileFadeRafRef.current) {
      cancelAnimationFrame(tileFadeRafRef.current)
      tileFadeRafRef.current = 0
    }
  }, [])

  const abortTileSession = useCallback(() => {
    if (tileReprioTimerRef.current) {
      clearTimeout(tileReprioTimerRef.current)
      tileReprioTimerRef.current = null
    }
    if (neighborPreloadTimerRef.current) {
      clearTimeout(neighborPreloadTimerRef.current)
      neighborPreloadTimerRef.current = null
    }
    if (tileUploadRafRef.current) {
      cancelAnimationFrame(tileUploadRafRef.current)
      tileUploadRafRef.current = 0
    }
    tileUploadQueueRef.current.length = 0
    for (const rt of tileRetryTimersRef.current) {
      clearTimeout(rt)
    }
    tileRetryTimersRef.current.clear()
    const session = pendingTileSessionRef.current
    if (session) {
      for (const inf of session.inflight.values()) {
        inf.ac.abort()
      }
      session.inflight.clear()
      pendingTileSessionRef.current = null
    }
    if (tileSessionAbortRef.current) {
      tileSessionAbortRef.current.abort()
      tileSessionAbortRef.current = null
    }
  }, [])

  const scheduleTileGpuTask = useCallback((task: () => void) => {
    tileUploadQueueRef.current.push(task)
    if (tileUploadRafRef.current) return
    const flush = () => {
      tileUploadRafRef.current = 0
      const budget = 2
      for (let i = 0; i < budget; i++) {
        const next = tileUploadQueueRef.current.shift()
        if (!next) break
        next()
      }
      if (tileUploadQueueRef.current.length > 0) {
        tileUploadRafRef.current = requestAnimationFrame(flush)
      }
    }
    tileUploadRafRef.current = requestAnimationFrame(flush)
  }, [])

  const clearTexCache = useCallback(() => {
    abortTileSession()
    for (const t of prewarmTimersRef.current) clearTimeout(t)
    prewarmTimersRef.current.clear()
    detachActiveTileMeshes()
    for (const entry of tileTexCacheRef.current.values()) {
      disposeTextureWithBitmap(entry.tex)
    }
    tileTexCacheRef.current.clear()
    tileGridsByNodeRef.current.clear()
    const ctx = sceneTexRef.current
    for (const entry of texCacheRef.current.values()) {
      disposeTextureWithBitmap(entry.tex)
    }
    texCacheRef.current.clear()
    inflightSdRef.current.clear()
    if (ctx.mat && ctx.placeholderTex) {
      ctx.mat.uniforms.uTexA.value = ctx.placeholderTex
      ctx.mat.uniforms.uTexB.value = ctx.placeholderTex
      ctx.mat.uniforms.uTexSizeA.value.set(1, 1)
      ctx.mat.uniforms.uTexSizeB.value.set(1, 1)
      ctx.mat.uniforms.uMix.value = 0
      ctx.mat.uniforms.uOffsetB.value = 0
    }
    ctx.currentTex = null
    ctx.currentTexKey = null
    ctx.transitionTex = null
  }, [abortTileSession, detachActiveTileMeshes])

  const getTilePatchGeometry = useCallback((col: number, row: number, cols: number, rows: number): SphereGeometry => {
    const gKey = `${cols}x${rows}:${col}_${row}`
    let geo = tileGeoCacheRef.current.get(gKey)
    if (!geo) {
      geo = createOrientedTilePatchGeometry(col, row, cols, rows)
      tileGeoCacheRef.current.set(gKey, geo)
    }
    return geo
  }, [])

  const attachTileMesh = useCallback(
    (nodeId: string, col: number, row: number, grid: GeoTileGrid, entry: TileTexCacheEntry, instant: boolean) => {
      const ctx = sceneTexRef.current
      if (!ctx.tileGroup) return
      const key = `${col}_${row}`
      if (activeTileMeshesRef.current.has(key)) return

      const reduced =
        instant ||
        (typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      const geo = getTilePatchGeometry(col, row, grid.cols, grid.rows)
      const mat = new ShaderMaterial({
        uniforms: {
          uTex: { value: entry.tex },
          uTexSize: { value: new Vector2(entry.width, entry.height) },
          uBicubicWeight: { value: 0 },
          uSharpness: { value: 0.42 },
          uLodBias: { value: -0.85 },
          uOpacity: { value: reduced ? tileOpacityScaleRef.current : 0 },
        },
        vertexShader: VERTEX_SHADER,
        fragmentShader: TILE_FRAGMENT_SHADER,
        depthWrite: false,
        depthTest: false,
        transparent: true,
      })
      const mesh = new Mesh(geo, mat)
      mesh.renderOrder = 1
      ctx.tileGroup.add(mesh)
      activeTileMeshesRef.current.set(key, {
        mesh,
        mat,
        key,
        nodeKey: nodeId,
        targetOpacity: reduced ? 1 : 0,
        fadeStartAt: reduced ? 0 : performance.now(),
      })

      if (!reduced && !tileFadeRafRef.current) {
        const tickFade = (now: number) => {
          let anyAnimating = false
          const scale = tileOpacityScaleRef.current
          for (const tm of activeTileMeshesRef.current.values()) {
            if (tm.fadeStartAt > 0) {
              const t = Math.min(1, (now - tm.fadeStartAt) / 75)
              tm.targetOpacity = t
              tm.mat.uniforms.uOpacity.value = t * scale
              if (t >= 1) tm.fadeStartAt = 0
              else anyAnimating = true
            } else {
              tm.mat.uniforms.uOpacity.value = tm.targetOpacity * scale
            }
          }
          sceneTexRef.current.renderFrame()
          if (anyAnimating) {
            tileFadeRafRef.current = requestAnimationFrame(tickFade)
          } else {
            tileFadeRafRef.current = 0
          }
        }
        tileFadeRafRef.current = requestAnimationFrame(tickFade)
      }
    },
    [getTilePatchGeometry]
  )

  const mountCachedTilesForNode = useCallback(
    (nodeId: string, grid: GeoTileGrid) => {
      detachActiveTileMeshes()
      const prefix = `${nodeId}:`
      for (let row = 0; row < grid.rows; row++) {
        for (let col = 0; col < grid.cols; col++) {
          const cacheKey = `${prefix}${col}_${row}`
          const hit = tileTexCacheRef.current.get(cacheKey)
          if (hit) {
            hit.lastUsed = Date.now()
            attachTileMesh(nodeId, col, row, grid, hit, true)
          }
        }
      }
    },
    [attachTileMesh, detachActiveTileMeshes]
  )

  const resolveTileGridForNode = useCallback((nodeId: string): GeoTileGrid | null => {
    const remembered = tileGridsByNodeRef.current.get(nodeId)
    if (remembered) return remembered
    const gNode = graphRef.current?.nodes?.[nodeId]
    if (gNode?.tileGrid) {
      tileGridsByNodeRef.current.set(nodeId, gNode.tileGrid)
      return gNode.tileGrid
    }
    if (nodeId === 'n0' && rootTileGridPropRef.current) {
      tileGridsByNodeRef.current.set('n0', rootTileGridPropRef.current)
      return rootTileGridPropRef.current
    }
    return null
  }, [])

  const startMonolithicHdForNode = useCallback(
    (nodeId: string, token: string, immediate = false) => {
      if (hdTimerRef.current) {
        clearTimeout(hdTimerRef.current)
        hdTimerRef.current = null
      }
      if (hdAbortRef.current) {
        hdAbortRef.current.abort()
        hdAbortRef.current = null
      }
      const qMode = imageQualityRef.current
      if (qMode === 'eco') return
      const run = () => {
        if (activeNodeIdRef.current !== nodeId) return
        const ctx = sceneTexRef.current
        if (!ctx.mat) return
        const preset = QUALITY_PRESETS[qMode] || QUALITY_PRESETS.balanced
        const maxAllowedDim = Math.min(ctx.maxGpuTex, preset.maxTexDim)
        const maxW = qMode === 'ultra' ? 6144 : 5760
        const hdUrl = `/api/impacto-play/geoguess/media?t=${encodeURIComponent(token)}&slot=primary&quality=hd&strict=1&maxW=${maxW}&v=2`
        const ac = new AbortController()
        hdAbortRef.current = ac
        const timeout = setTimeout(() => ac.abort(), 24_000)

        updateQualityState('upgrading')
        loadSphereTexture({
          url: hdUrl,
          signal: ac.signal,
          maxAllowedDim,
          preset,
          maxGpuAniso: ctx.maxGpuAniso,
          yieldBeforeGpu: true,
        })
          .then(res => {
            if (ac.signal.aborted || activeNodeIdRef.current !== nodeId || transitionActiveRef.current) {
              disposeTextureWithBitmap(res.texture)
              return
            }
            if (!res.skipped && res.texture && res.servedQuality === 'hd') {
              const prevEntry = texCacheRef.current.get(nodeId)
              texCacheRef.current.set(nodeId, {
                tex: res.texture,
                quality: 'hd',
                width: res.width,
                height: res.height,
                lastUsed: Date.now(),
              })
              if (ctx.mat && activeNodeIdRef.current === nodeId) {
                ctx.currentTex = res.texture
                ctx.currentTexKey = nodeId
                ctx.mat.uniforms.uTexA.value = res.texture
                ctx.mat.uniforms.uTexSizeA.value.set(res.width, res.height)
                ctx.mat.uniforms.uMix.value = 0
                ctx.renderFrame()
              }
              if (prevEntry && prevEntry.tex !== res.texture && prevEntry.tex !== ctx.transitionTex) {
                disposeTextureWithBitmap(prevEntry.tex)
              }
              evictCacheIfNeeded()
              updateQualityState('hd')
            } else {
              disposeTextureWithBitmap(res.texture)
              updateQualityState('sd')
            }
          })
          .catch(() => {
            if (!ac.signal.aborted && activeNodeIdRef.current === nodeId) {
              updateQualityState('sd')
            }
          })
          .finally(() => {
            clearTimeout(timeout)
            if (hdAbortRef.current === ac) hdAbortRef.current = null
          })
      }

      if (immediate) run()
      else hdTimerRef.current = setTimeout(run, 80)
    },
    [evictCacheIfNeeded, updateQualityState]
  )

  const pumpTileSession = useCallback(() => {
    const session = pendingTileSessionRef.current
    if (!session || activeNodeIdRef.current !== session.nodeId) return
    const ctx = sceneTexRef.current
    const preset = QUALITY_PRESETS[imageQualityRef.current] || QUALITY_PRESETS.balanced

    const allVisibleDone = Array.from(session.visibleKeys).every(
      k => session.completedTiles.has(k) || session.failedKeys.has(k)
    )
    if (allVisibleDone && !session.isDoneHdBadge) {
      session.isDoneHdBadge = true
      const anyVisibleOk = Array.from(session.visibleKeys).some(k => session.completedTiles.has(k))
      if (anyVisibleOk) {
        qualityStateRef.current = 'hd'
        updateQualityState('hd')
      }
      session.onTier0Done?.()
      session.onTier0Done = undefined
    }

    const hasPendingTier0 = session.queue.some(
      t => t.tier === 0 && !session.completedTiles.has(t.key) && !session.failedKeys.has(t.key) && !session.inflight.has(t.key)
    )
    const maxConcurrency = hasPendingTier0 ? 6 : session.queue.some(t => t.tier === 1 && !session.completedTiles.has(t.key) && !session.failedKeys.has(t.key)) ? 4 : 2

    const handleTileFailure = (tileKey: string) => {
      const retries = session.retryCounts.get(tileKey) || 0
      if (retries < 1) {
        session.retryCounts.set(tileKey, retries + 1)
        const rt = setTimeout(() => {
          tileRetryTimersRef.current.delete(rt)
          if (pendingTileSessionRef.current === session) {
            pumpTileSession()
          }
        }, 450)
        tileRetryTimersRef.current.add(rt)
        return
      }
      session.failedKeys.add(tileKey)
      if (session.failedKeys.size > 2 && session.completedTiles.size < 2) {
        const { nodeId, token } = session
        abortTileSession()
        detachActiveTileMeshes()
        startMonolithicHdForNode(nodeId, token, true)
        return
      }
      pumpTileSession()
    }

    while (session.inflight.size < maxConcurrency) {
      const next = session.queue.find(
        t => !session.completedTiles.has(t.key) && !session.failedKeys.has(t.key) && !session.inflight.has(t.key)
      )
      if (!next) break

      const ac = new AbortController()
      session.inflight.set(next.key, { ac, tier: next.tier })
      const url = `/api/impacto-play/geoguess/media?t=${encodeURIComponent(session.token)}&slot=primary&tileCol=${next.col}&tileRow=${next.row}&v=2`
      const timeout = setTimeout(() => ac.abort(), 14_000)
      const priority: GeoFetchPriority = next.tier === 0 ? 'high' : next.tier === 1 ? 'auto' : 'low'

      void loadTilePatchTexture({
        url,
        signal: ac.signal,
        preset,
        maxGpuAniso: ctx.maxGpuAniso,
        expectedTileKey: next.key,
        grid: session.grid,
        priority,
      })
        .then(res => {
          clearTimeout(timeout)
          if (pendingTileSessionRef.current !== session || ac.signal.aborted) {
            disposeTextureWithBitmap(res?.texture)
            return
          }
          session.inflight.delete(next.key)
          if (!res) {
            handleTileFailure(next.key)
            return
          }

          const cacheKey = `${session.nodeId}:${next.key}`
          const prev = tileTexCacheRef.current.get(cacheKey)
          if (prev && prev.tex !== res.texture) disposeTextureWithBitmap(prev.tex)
          const cacheEntry: TileTexCacheEntry = {
            tex: res.texture,
            width: res.width,
            height: res.height,
            lastUsed: Date.now(),
          }
          tileTexCacheRef.current.set(cacheKey, cacheEntry)
          session.completedTiles.add(next.key)
          if (activeNodeIdRef.current === session.nodeId && !transitionActiveRef.current) {
            const tileCol = next.col
            const tileRow = next.row
            const sessionNodeId = session.nodeId
            const sessionGrid = session.grid
            scheduleTileGpuTask(() => {
              if (activeNodeIdRef.current !== sessionNodeId || transitionActiveRef.current) return
              if (sceneTexRef.current.renderer) {
                try {
                  sceneTexRef.current.renderer.initTexture(cacheEntry.tex)
                } catch {}
              }
              attachTileMesh(sessionNodeId, tileCol, tileRow, sessionGrid, cacheEntry, false)
              sceneTexRef.current.scheduleRender()
            })
          }
          evictTileCacheIfNeeded()
          pumpTileSession()
        })
        .catch(() => {
          clearTimeout(timeout)
          if (pendingTileSessionRef.current !== session || ac.signal.aborted) return
          session.inflight.delete(next.key)
          handleTileFailure(next.key)
        })
    }
  }, [abortTileSession, attachTileMesh, detachActiveTileMeshes, evictTileCacheIfNeeded, scheduleTileGpuTask, startMonolithicHdForNode, updateQualityState])

  const reprioritizeTiles = useCallback(() => {
    const session = pendingTileSessionRef.current
    if (!session || activeNodeIdRef.current !== session.nodeId) return
    const { visibleKeys, queue } = computePrioritizedTilesForCamera({
      yawDeg: yawRef.current,
      pitchDeg: pitchRef.current,
      fovDeg: fovRef.current,
      aspect: sceneTexRef.current.aspect,
      cols: session.grid.cols,
      rows: session.grid.rows,
    })
    session.visibleKeys = visibleKeys
    session.queue = queue

    // Allow zoomed-in users a fresh retry on previously failed visible tiles
    if (fovRef.current < 52) {
      for (const k of visibleKeys) {
        if (session.failedKeys.has(k) && (session.retryCounts.get(k) || 0) < 2) {
          session.failedKeys.delete(k)
          session.retryCounts.set(k, (session.retryCounts.get(k) || 0) + 1)
        }
      }
    }

    const needsVisible = queue.some(
      t => t.tier === 0 && !session.completedTiles.has(t.key) && !session.failedKeys.has(t.key) && !session.inflight.has(t.key)
    )
    if (needsVisible) {
      // Abort offscreen Tier 2 (and Tier 1 when congested) requests to free connection slots immediately
      for (const [k, inf] of Array.from(session.inflight.entries())) {
        if (!visibleKeys.has(k) && (inf.tier === 2 || (inf.tier === 1 && session.inflight.size >= 4))) {
          inf.ac.abort()
          session.inflight.delete(k)
        }
      }
      if (session.isDoneHdBadge) {
        session.isDoneHdBadge = false
        updateQualityState('upgrading')
      }
    }
    pumpTileSession()
  }, [pumpTileSession, updateQualityState])

  const scheduleTileReprioritize = useCallback(() => {
    if (!pendingTileSessionRef.current || tileReprioTimerRef.current) return
    tileReprioTimerRef.current = setTimeout(() => {
      tileReprioTimerRef.current = null
      reprioritizeTiles()
    }, 70)
  }, [reprioritizeTiles])

  const startTiledHdForNode = useCallback(
    (nodeId: string, token: string, grid: GeoTileGrid, onTier0Done?: () => void) => {
      abortTileSession()
      if (hdTimerRef.current) {
        clearTimeout(hdTimerRef.current)
        hdTimerRef.current = null
      }
      if (hdAbortRef.current) {
        hdAbortRef.current.abort()
        hdAbortRef.current = null
      }

      mountCachedTilesForNode(nodeId, grid)

      const { visibleKeys, queue } = computePrioritizedTilesForCamera({
        yawDeg: yawRef.current,
        pitchDeg: pitchRef.current,
        fovDeg: fovRef.current,
        aspect: sceneTexRef.current.aspect,
        cols: grid.cols,
        rows: grid.rows,
      })

      const completedTiles = new Set<string>()
      const prefix = `${nodeId}:`
      for (const t of queue) {
        if (tileTexCacheRef.current.has(`${prefix}${t.key}`)) {
          completedTiles.add(t.key)
        }
      }

      const allVisibleCached = Array.from(visibleKeys).every(k => completedTiles.has(k))
      if (allVisibleCached) {
        qualityStateRef.current = 'hd'
        updateQualityState('hd')
        sceneTexRef.current.renderFrame()
        onTier0Done?.()
      } else {
        updateQualityState('upgrading')
      }

      const ac = new AbortController()
      tileSessionAbortRef.current = ac
      pendingTileSessionRef.current = {
        nodeId,
        token,
        grid,
        visibleKeys,
        failedKeys: new Set<string>(),
        retryCounts: new Map<string, number>(),
        inflight: new Map(),
        completedTiles,
        queue,
        isDoneHdBadge: allVisibleCached,
        onTier0Done: allVisibleCached ? undefined : onTier0Done,
      }
      pumpTileSession()
    },
    [abortTileSession, mountCachedTilesForNode, pumpTileSession, updateQualityState]
  )

  const prewarmInitialTilesForNode = useCallback(
    (
      token: string,
      grid: GeoTileGrid,
      maxTiles = 6,
      viewOpts?: { yawDeg?: number; pitchDeg?: number; fovDeg?: number }
    ) => {
      const coords =
        typeof viewOpts?.yawDeg === 'number' && Number.isFinite(viewOpts.yawDeg)
          ? getPrioritizedTileCoordsForView({
              yawDeg: viewOpts.yawDeg,
              pitchDeg: viewOpts.pitchDeg ?? 0,
              fovDeg: viewOpts.fovDeg ?? 74,
              aspect: sceneTexRef.current.aspect,
              cols: grid.cols,
              rows: grid.rows,
              maxTiles,
            })
          : getInitialCenterTileCoords(grid.cols, grid.rows, maxTiles)
      const ac = new AbortController()
      activeAbortControllersRef.current.add(ac)
      const timer = setTimeout(() => {
        activeAbortControllersRef.current.delete(ac)
        prewarmTimersRef.current.delete(timer)
      }, 15_000)
      prewarmTimersRef.current.add(timer)
      for (const { col, row } of coords) {
        const url = `/api/impacto-play/geoguess/media?t=${encodeURIComponent(token)}&slot=primary&tileCol=${col}&tileRow=${row}&v=2`
        void prewarmTileUrl(url, ac.signal)
      }
    },
    []
  )

  const fetchNodeSdTexture = useCallback(
    (nodeId: string, token: string, priority: GeoFetchPriority = 'high'): Promise<Texture | null> => {
      const cached = texCacheRef.current.get(nodeId)
      if (cached) {
        cached.lastUsed = Date.now()
        return Promise.resolve(cached.tex)
      }
      const inflight = inflightSdRef.current.get(nodeId)
      if (inflight) return inflight

      const ctx = sceneTexRef.current
      const preset = QUALITY_PRESETS[imageQualityRef.current] || QUALITY_PRESETS.balanced
      const maxAllowedDim = Math.min(ctx.maxGpuTex, 2048)
      const url = `/api/impacto-play/geoguess/media?t=${encodeURIComponent(token)}&slot=primary&v=2`
      const controller = new AbortController()
      activeAbortControllersRef.current.add(controller)
      const timer = setTimeout(() => controller.abort(), 14_000)

      const promise = loadSphereTexture({
        url,
        signal: controller.signal,
        maxAllowedDim,
        preset,
        maxGpuAniso: ctx.maxGpuAniso,
        priority,
        yieldBeforeGpu: true,
        forceNoMipmaps: imageQualityRef.current === 'eco',
      })
        .then(res => {
          if (res.skipped || !res.texture) return null
          if (res.tileGrid) {
            tileGridsByNodeRef.current.set(nodeId, res.tileGrid)
          }
          texCacheRef.current.set(nodeId, {
            tex: res.texture,
            quality: res.servedQuality,
            width: res.width,
            height: res.height,
            lastUsed: Date.now(),
          })
          evictCacheIfNeeded()
          return res.texture
        })
        .catch(() => null)
        .finally(() => {
          clearTimeout(timer)
          activeAbortControllersRef.current.delete(controller)
          inflightSdRef.current.delete(nodeId)
        })

      inflightSdRef.current.set(nodeId, promise)
      return promise
    },
    [evictCacheIfNeeded]
  )

  const scheduleHdUpgradeForNode = useCallback(
    (nodeId: string, token: string, hasHd: boolean, onTier0Done?: () => void) => {
      if (hdTimerRef.current) {
        clearTimeout(hdTimerRef.current)
        hdTimerRef.current = null
      }
      if (hdAbortRef.current) {
        hdAbortRef.current.abort()
        hdAbortRef.current = null
      }
      const qMode = imageQualityRef.current
      if (qMode === 'eco' || !hasHd) {
        updateQualityState(texCacheRef.current.get(nodeId)?.quality || 'sd')
        onTier0Done?.()
        return
      }
      const cached = texCacheRef.current.get(nodeId)
      if (cached && cached.quality === 'hd') {
        updateQualityState('hd')
        onTier0Done?.()
        return
      }

      const grid = resolveTileGridForNode(nodeId)
      if (grid) {
        startTiledHdForNode(nodeId, token, grid, onTier0Done)
        return
      }
      startMonolithicHdForNode(nodeId, token, false)
    },
    [resolveTileGridForNode, startMonolithicHdForNode, startTiledHdForNode, updateQualityState]
  )

  const preloadNeighbors = useCallback(
    (nodeId: string) => {
      const g = graphRef.current
      if (!g || !allowStreetWalk) return
      const node = g.nodes[nodeId]
      if (!node) return
      const lookDeg = (((headingRef.current + yawRef.current) % 360) + 360) % 360

      // Pick up to 4 directionally diverse neighbors (front, left, right, back)
      const byAngle = [...node.neighbors].sort((a, b) => {
        const da = Math.abs(angleDeltaSigned(a.bearingDeg, lookDeg))
        const db = Math.abs(angleDeltaSigned(b.bearingDeg, lookDeg))
        return da - db
      })
      const quadrantPicks: GeoStreetGraphEdge[] = []
      const usedIds = new Set<string>()
      const buckets: Array<[number, number]> = [
        [-45, 45],
        [-135, -45],
        [45, 135],
        [135, 180],
      ]
      for (const [minA, maxA] of buckets) {
        const match = byAngle.find(e => {
          const rel = angleDeltaSigned(e.bearingDeg, lookDeg)
          if (minA === 135) return Math.abs(rel) > 135
          return rel >= minA && rel <= maxA
        })
        if (match && !usedIds.has(match.to)) {
          quadrantPicks.push(match)
          usedIds.add(match.to)
        }
      }
      for (const e of byAngle) {
        if (quadrantPicks.length >= 4) break
        if (!usedIds.has(e.to)) {
          quadrantPicks.push(e)
          usedIds.add(e.to)
        }
      }

      // Limit neighbor SD preloading to 2 concurrent, starting with the forward-aligned neighbor + 2-hop lookahead
      const pendingSdTargets = quadrantPicks
        .map(edge => g.nodes[edge.to])
        .filter((t): t is GeoStreetGraphClient['nodes'][string] => Boolean(t && !texCacheRef.current.has(t.id)))

      const topAlignedEdge = byAngle[0]
      const topTarget = topAlignedEdge ? g.nodes[topAlignedEdge.to] : null
      let hop2Target: GeoStreetGraphClient['nodes'][string] | null = null
      if (topTarget && topTarget.neighbors.length > 0) {
        const hop2Edge = [...topTarget.neighbors]
          .filter(e => e.to !== nodeId && !usedIds.has(e.to))
          .sort((a, b) => {
            const da = Math.abs(angleDeltaSigned(a.bearingDeg, topAlignedEdge.bearingDeg))
            const db = Math.abs(angleDeltaSigned(b.bearingDeg, topAlignedEdge.bearingDeg))
            return da - db
          })[0]
        if (hop2Edge) {
          const h2 = g.nodes[hop2Edge.to] || null
          if (h2) {
            hop2Target = h2
            if (!texCacheRef.current.has(h2.id) && !pendingSdTargets.some(p => p.id === h2.id)) {
              pendingSdTargets.push(h2)
            }
          }
        }
      }

      const runSdQueue = async () => {
        let cursor = 0
        const worker = async () => {
          while (cursor < pendingSdTargets.length) {
            if (activeNodeIdRef.current !== nodeId) return
            const target = pendingSdTargets[cursor++]
            if (!target || texCacheRef.current.has(target.id)) continue
            await fetchNodeSdTexture(target.id, target.mediaToken, 'low')
          }
        }
        await Promise.all(Array.from({ length: Math.min(2, pendingSdTargets.length) }, () => worker()))
      }
      void runSdQueue()

      // Low-priority HD prewarm for the #1 aligned neighbor
      if (hdPrewarmAbortRef.current) {
        hdPrewarmAbortRef.current.abort()
        hdPrewarmAbortRef.current = null
      }
      const qMode = imageQualityRef.current
      const isCurrentHd = qualityStateRef.current === 'hd' || texCacheRef.current.get(nodeId)?.quality === 'hd'
      const shouldPrewarmHd = qMode !== 'eco' && (qMode === 'ultra' || isCurrentHd)
      if (
        shouldPrewarmHd &&
        topTarget &&
        topTarget.hasHd &&
        texCacheRef.current.get(topTarget.id)?.quality !== 'hd'
      ) {
        const targetGrid = topTarget.tileGrid || tileGridsByNodeRef.current.get(topTarget.id) || null
        if (targetGrid) {
          // Heading-aware prewarm of the 6 viewport tiles the player will look at after stepping
          const expectedYaw = angleDeltaSigned(lookDeg, topTarget.headingDeg || 0)
          prewarmInitialTilesForNode(topTarget.mediaToken, targetGrid, 6, {
            yawDeg: expectedYaw,
            pitchDeg: pitchRef.current,
            fovDeg: fovRef.current,
          })
        } else {
          const ctx = sceneTexRef.current
          const preset = QUALITY_PRESETS[qMode] || QUALITY_PRESETS.balanced
          const maxAllowedDim = Math.min(ctx.maxGpuTex, preset.maxTexDim)
          const maxW = qMode === 'ultra' ? 6144 : 5760
          const ac = new AbortController()
          hdPrewarmAbortRef.current = ac
          const hdUrl = `/api/impacto-play/geoguess/media?t=${encodeURIComponent(topTarget.mediaToken)}&slot=primary&quality=hd&strict=1&maxW=${maxW}&v=2`
          loadSphereTexture({
            url: hdUrl,
            signal: ac.signal,
            maxAllowedDim,
            preset,
            maxGpuAniso: ctx.maxGpuAniso,
            priority: 'low',
            yieldBeforeGpu: true,
          })
            .then(res => {
              if (ac.signal.aborted || !res.texture || res.skipped || res.servedQuality !== 'hd') {
                disposeTextureWithBitmap(res.texture)
                return
              }
              const prev = texCacheRef.current.get(topTarget.id)
              texCacheRef.current.set(topTarget.id, {
                tex: res.texture,
                quality: 'hd',
                width: res.width,
                height: res.height,
                lastUsed: Date.now(),
              })
              if (prev && prev.tex !== res.texture && prev.tex !== ctx.currentTex && prev.tex !== ctx.transitionTex) {
                disposeTextureWithBitmap(prev.tex)
              }
              evictCacheIfNeeded()
            })
            .catch(() => {})
            .finally(() => {
              if (hdPrewarmAbortRef.current === ac) hdPrewarmAbortRef.current = null
            })
        }
      }

      if (node.canExpand) {
        onExpandRef.current?.(node.id)
      } else if (topTarget?.canExpand) {
        onExpandRef.current?.(topTarget.id)
      } else if (hop2Target?.canExpand) {
        onExpandRef.current?.(hop2Target.id)
      } else {
        const expandableNeighbor = quadrantPicks.find(e => g.nodes[e.to]?.canExpand)
        if (expandableNeighbor) {
          onExpandRef.current?.(expandableNeighbor.to)
        }
      }
    },
    [allowStreetWalk, evictCacheIfNeeded, fetchNodeSdTexture, prewarmInitialTilesForNode]
  )

  const scheduleDeferredNeighborPreload = useCallback(
    (nodeId: string, delayMs = 1200) => {
      if (neighborPreloadTimerRef.current) {
        clearTimeout(neighborPreloadTimerRef.current)
        neighborPreloadTimerRef.current = null
      }
      neighborPreloadTimerRef.current = setTimeout(() => {
        neighborPreloadTimerRef.current = null
        if (activeNodeIdRef.current === nodeId) {
          preloadNeighbors(nodeId)
        }
      }, delayMs)
    },
    [preloadNeighbors]
  )

  const stepToNode = useCallback(
    async (
      targetNodeId: string,
      opts?: { isUndo?: boolean; isReset?: boolean; isRemoteMirror?: boolean }
    ) => {
      const g = graphRef.current
      const ctx = sceneTexRef.current
      if ((!allowStreetWalk && !opts?.isRemoteMirror) || !g || !ctx.mat) return
      if (transitionActiveRef.current) {
        if (!opts?.isRemoteMirror) {
          queuedStepRef.current = { nodeId: targetNodeId }
        }
        return
      }
      stopInertia()
      const fromId = activeNodeIdRef.current
      if (targetNodeId === fromId) return
      const fromNode = g.nodes[fromId]
      const toNode = g.nodes[targetNodeId]
      if (!toNode) return

      const edge = fromNode?.neighbors.find(n => n.to === targetNodeId)
      const stepDistM = edge?.distanceM || 0

      if (hdTimerRef.current) {
        clearTimeout(hdTimerRef.current)
        hdTimerRef.current = null
      }
      if (hdAbortRef.current) {
        hdAbortRef.current.abort()
        hdAbortRef.current = null
      }
      if (hdPrewarmAbortRef.current) {
        hdPrewarmAbortRef.current.abort()
        hdPrewarmAbortRef.current = null
      }

      let nextTex = texCacheRef.current.get(targetNodeId)?.tex || null
      if (!nextTex) {
        setPendingNodeId(targetNodeId)
        nextTex = await fetchNodeSdTexture(targetNodeId, toNode.mediaToken)
        setPendingNodeId(null)
        if (!nextTex || activeNodeIdRef.current !== fromId) return
      }

      const cachedEntry = texCacheRef.current.get(targetNodeId)
      if (cachedEntry) cachedEntry.lastUsed = Date.now()

      const headingA = Number.isFinite(headingRef.current) ? headingRef.current : 0
      const headingB = Number.isFinite(toNode.headingDeg) ? toNode.headingDeg : headingA
      const offsetB = (headingA - headingB) / 360

      abortTileSession()
      ctx.transitionTex = nextTex
      ctx.mat.uniforms.uTexB.value = nextTex
      ctx.mat.uniforms.uTexSizeB.value.set(cachedEntry?.width || 2048, cachedEntry?.height || 1024)
      ctx.mat.uniforms.uOffsetB.value = offsetB
      ctx.mat.uniforms.uMix.value = 0

      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      const durationMs = reduced ? 85 : 180
      const startTime = performance.now()
      const startBaseFov = baseFovRef.current
      const distPush = Math.min(9, Math.max(4, stepDistM * 0.22))
      const pushDepth = reduced ? 0 : Math.min(distPush, Math.max(0, startBaseFov - minFovRef.current))
      transitionActiveRef.current = true

      const finishTransition = () => {
        if (!ctx.mat) {
          transitionActiveRef.current = false
          return
        }
        ctx.currentTex = nextTex
        ctx.currentTexKey = targetNodeId
        ctx.transitionTex = null
        ctx.mat.uniforms.uTexA.value = nextTex
        ctx.mat.uniforms.uTexSizeA.value.set(cachedEntry?.width || 2048, cachedEntry?.height || 1024)
        ctx.mat.uniforms.uTexB.value = ctx.placeholderTex || nextTex
        ctx.mat.uniforms.uTexSizeB.value.set(1, 1)
        ctx.mat.uniforms.uMix.value = 0
        ctx.mat.uniforms.uOffsetB.value = 0

        // Maintain world compass direction across curve changes (skip yaw rebase on remote mirror)
        if (!opts?.isRemoteMirror) {
          yawRef.current = ((yawRef.current + (headingA - headingB)) % 360 + 540) % 360 - 180
        }
        headingRef.current = headingB
        fovRef.current = opts?.isRemoteMirror ? fovRef.current : startBaseFov
        transitionActiveRef.current = false

        activeNodeIdRef.current = targetNodeId
        setActiveNodeId(targetNodeId)
        if (!opts?.isRemoteMirror) {
          if (opts?.isReset) {
            setWalkHistory([])
            setDistanceWalkedM(0)
          } else if (opts?.isUndo) {
            setWalkHistory(prev => prev.slice(0, -1))
            setDistanceWalkedM(prev => Math.max(0, prev - stepDistM))
          } else {
            setWalkHistory(prev => [...prev.slice(-39), fromId])
            if (stepDistM > 0) setDistanceWalkedM(prev => prev + stepDistM)
          }
        }

        // Detach outgoing node's HD tile patches before mounting incoming node's cached tiles
        detachActiveTileMeshes()
        const targetGrid = toNode.tileGrid || resolveTileGridForNode(targetNodeId)
        if (targetGrid) {
          tileGridsByNodeRef.current.set(targetNodeId, targetGrid)
          mountCachedTilesForNode(targetNodeId, targetGrid)
        }

        ctx.renderFrame()
        syncOverlayDom()
        if (!opts?.isRemoteMirror) emitLocalPov(true)
        updateQualityState(texCacheRef.current.get(targetNodeId)?.quality || 'sd')

        // Prioritize active node's Tier 0 viewport HD tiles before neighbor SD preloading
        if (imageQualityRef.current !== 'eco' && toNode.hasHd && targetGrid) {
          scheduleDeferredNeighborPreload(targetNodeId, 1200)
          scheduleHdUpgradeForNode(targetNodeId, toNode.mediaToken, toNode.hasHd, () => {
            if (neighborPreloadTimerRef.current) {
              clearTimeout(neighborPreloadTimerRef.current)
              neighborPreloadTimerRef.current = null
            }
            if (activeNodeIdRef.current === targetNodeId) {
              preloadNeighbors(targetNodeId)
            }
          })
        } else {
          preloadNeighbors(targetNodeId)
          scheduleHdUpgradeForNode(targetNodeId, toNode.mediaToken, toNode.hasHd)
        }

        // Flush queued rapid step (1-step input buffer)
        const queued = queuedStepRef.current
        if (queued && !opts?.isRemoteMirror) {
          queuedStepRef.current = null
          if (queued.nodeId && queued.nodeId !== targetNodeId) {
            void stepToNodeRef.current?.(queued.nodeId)
          } else if (queued.dir) {
            stepByDirectionRef.current?.(queued.dir)
          }
        }
      }

      if (transitionRafRef.current) cancelAnimationFrame(transitionRafRef.current)
      const tick = (now: number) => {
        const rawT = Math.min(1, (now - startTime) / durationMs)
        const eased = 1 - (1 - rawT) * (1 - rawT)
        if (ctx.mat) {
          ctx.mat.uniforms.uMix.value = eased
        }
        // Smoothly fade out outgoing node's HD tile patches alongside the SD sphere crossfade
        tileOpacityScaleRef.current = 1 - eased
        for (const tm of activeTileMeshesRef.current.values()) {
          tm.mat.uniforms.uOpacity.value = tm.targetOpacity * tileOpacityScaleRef.current
        }
        if (pushDepth > 0) {
          const fovWave = Math.sin(rawT * Math.PI)
          fovRef.current = Math.max(minFovRef.current, startBaseFov - pushDepth * fovWave)
        }
        ctx.renderFrame()
        if (rawT < 1) {
          transitionRafRef.current = requestAnimationFrame(tick)
        } else {
          transitionRafRef.current = 0
          finishTransition()
        }
      }
      transitionRafRef.current = requestAnimationFrame(tick)
    },
    [
      abortTileSession,
      allowStreetWalk,
      detachActiveTileMeshes,
      emitLocalPov,
      fetchNodeSdTexture,
      mountCachedTilesForNode,
      preloadNeighbors,
      resolveTileGridForNode,
      scheduleDeferredNeighborPreload,
      scheduleHdUpgradeForNode,
      stopInertia,
      syncOverlayDom,
      updateQualityState,
    ]
  )
  stepToNodeRef.current = stepToNode

  const stepByDirection = useCallback(
    (dir: 'forward' | 'backward' | 'left' | 'right') => {
      if (transitionActiveRef.current && allowStreetWalk) {
        queuedStepRef.current = { dir }
        return
      }
      const g = graphRef.current
      const lookDeg = (((headingRef.current + yawRef.current) % 360) + 360) % 360
      const cur = g?.nodes[activeNodeIdRef.current]

      if (allowStreetWalk && cur && cur.neighbors.length > 0) {
        const targetDeg =
          dir === 'forward'
            ? lookDeg
            : dir === 'backward'
              ? (lookDeg + 180) % 360
              : dir === 'left'
                ? (lookDeg + 270) % 360
                : (lookDeg + 90) % 360

        const maxAccept = dir === 'left' || dir === 'right' ? 60 : 85
        let bestEdge: GeoStreetGraphEdge | null = null
        let bestAbs = 999
        for (const e of cur.neighbors) {
          const abs = Math.abs(angleDeltaSigned(e.bearingDeg, targetDeg))
          if (abs < bestAbs) {
            bestAbs = abs
            bestEdge = e
          }
        }
        if (bestEdge && bestAbs <= maxAccept) {
          void stepToNode(bestEdge.to)
          return
        }
        if (dir === 'backward' && walkHistoryRef.current.length > 0) {
          const prevId = walkHistoryRef.current[walkHistoryRef.current.length - 1]
          void stepToNode(prevId, { isUndo: true })
          return
        }
        if (dir === 'forward' && cur.neighbors[0]) {
          void stepToNode(cur.neighbors[0].to)
          return
        }
      }

      if (dir === 'left') {
        animateCameraYawTo(yawRef.current - 35, 240)
      } else if (dir === 'right') {
        animateCameraYawTo(yawRef.current + 35, 240)
      }
    },
    [allowStreetWalk, animateCameraYawTo, stepToNode]
  )
  stepByDirectionRef.current = stepByDirection

  useEffect(() => {
    if (!streetGraph || !allowStreetWalk) return
    const curId = activeNodeIdRef.current
    if (!streetGraph.nodes[curId]) {
      activeNodeIdRef.current = streetGraph.rootNodeId
      setActiveNodeId(streetGraph.rootNodeId)
    }
    const rootNode = streetGraph.nodes[streetGraph.rootNodeId]
    if (rootNode && sceneTexRef.current.currentTex && !texCacheRef.current.has(streetGraph.rootNodeId)) {
      const sz = sceneTexRef.current.mat?.uniforms.uTexSizeA.value
      texCacheRef.current.set(streetGraph.rootNodeId, {
        tex: sceneTexRef.current.currentTex,
        quality: qualityState === 'hd' ? 'hd' : 'sd',
        width: sz?.x || 2048,
        height: sz?.y || 1024,
        lastUsed: Date.now(),
      })
    }
    // Late tileGrid discovery: if streetGraph supplies a tileGrid for rootNode that wasn't initially known, upgrade now
    if (
      activeNodeIdRef.current === streetGraph.rootNodeId &&
      rootNode?.tileGrid &&
      imageQualityRef.current !== 'eco' &&
      !deferHdUpgradeRef.current &&
      !pendingTileSessionRef.current &&
      qualityStateRef.current !== 'hd'
    ) {
      tileGridsByNodeRef.current.set(streetGraph.rootNodeId, rootNode.tileGrid)
      startTiledHdForNode(
        streetGraph.rootNodeId,
        rootNode.mediaToken || mediaToken,
        rootNode.tileGrid
      )
    }

    // Defer neighbor preload if current node is still actively streaming Tier 0 HD tiles
    const curSession = pendingTileSessionRef.current
    if (curSession && !curSession.isDoneHdBadge) {
      scheduleDeferredNeighborPreload(activeNodeIdRef.current, 1200)
    } else {
      preloadNeighbors(activeNodeIdRef.current)
    }
    syncOverlayDom()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streetGraph, allowStreetWalk])

  useEffect(() => {
    if (!streetGraph || !streetGraph.nodes[activeNodeId]) {
      headingRef.current = headingDeg || 0
    }
    syncOverlayDom()
  }, [headingDeg, streetGraph, activeNodeId, syncOverlayDom])

  // Re-position newly mounted neighbor chevron DOM refs synchronously before paint after node/history change
  useLayoutEffect(() => {
    syncOverlayDom()
  }, [activeNodeId, graphEnabled, activeNode, loading, walkHistory.length, syncOverlayDom])

  useEffect(() => {
    onZoomChange?.(Number((74 / Math.max(20, fovUi)).toFixed(2)))
  }, [fovUi, onZoomChange])

  // Smooth 60fps remote POV interpolation when spectator is locked onto a human player
  useEffect(() => {
    if (!spectatorFollowLocked || !remotePov) return
    if (
      typeof remotePov.yaw !== 'number' &&
      typeof remotePov.pitch !== 'number' &&
      typeof remotePov.fov !== 'number'
    ) {
      return
    }
    const targetYaw = typeof remotePov.yaw === 'number' ? remotePov.yaw : yawRef.current
    const targetPitch =
      typeof remotePov.pitch === 'number' ? Math.max(-72, Math.min(72, remotePov.pitch)) : pitchRef.current
    const targetFov =
      typeof remotePov.fov === 'number'
        ? Math.max(minFovRef.current, Math.min(maxFov, remotePov.fov))
        : fovRef.current
    if (typeof remotePov.headingDeg === 'number' && Number.isFinite(remotePov.headingDeg)) {
      headingRef.current = remotePov.headingDeg
    }

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    if (remoteInterpRafRef.current) {
      cancelAnimationFrame(remoteInterpRafRef.current)
      remoteInterpRafRef.current = 0
    }

    if (reduced) {
      yawRef.current = targetYaw
      pitchRef.current = targetPitch
      fovRef.current = targetFov
      baseFovRef.current = targetFov
      setFovUi(Math.round(targetFov))
      sceneTexRef.current.renderFrame()
      syncOverlayDom()
      return
    }

    let lastTime = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000))
      lastTime = now
      const alpha = 1 - Math.exp(-12 * dt)
      const dYaw = angleDeltaSigned(targetYaw, yawRef.current)
      const dPitch = targetPitch - pitchRef.current
      const dFov = targetFov - fovRef.current

      if (Math.abs(dYaw) < 0.05 && Math.abs(dPitch) < 0.05 && Math.abs(dFov) < 0.05) {
        yawRef.current = targetYaw
        pitchRef.current = targetPitch
        fovRef.current = targetFov
        baseFovRef.current = targetFov
        sceneTexRef.current.renderFrame()
        syncOverlayDom()
        remoteInterpRafRef.current = 0
        return
      }

      yawRef.current += dYaw * alpha
      pitchRef.current += dPitch * alpha
      fovRef.current += dFov * alpha
      baseFovRef.current = fovRef.current
      sceneTexRef.current.renderFrame()
      syncOverlayDom()
      remoteInterpRafRef.current = requestAnimationFrame(tick)
    }

    remoteInterpRafRef.current = requestAnimationFrame(tick)
    return () => {
      if (remoteInterpRafRef.current) {
        cancelAnimationFrame(remoteInterpRafRef.current)
        remoteInterpRafRef.current = 0
      }
    }
  }, [spectatorFollowLocked, remotePov, maxFov, syncOverlayDom])

  // Remote street-walk node mirroring for spectators
  useEffect(() => {
    if (!spectatorFollowLocked || !remotePov?.activeNodeId) return
    const targetNodeId = remotePov.activeNodeId
    if (targetNodeId === activeNodeIdRef.current) {
      lastRequestedMissingNodeRef.current = ''
      return
    }
    if (streetGraph?.nodes?.[targetNodeId]) {
      lastRequestedMissingNodeRef.current = ''
      void stepToNode(targetNodeId, { isRemoteMirror: true })
    } else if (lastRequestedMissingNodeRef.current !== targetNodeId) {
      lastRequestedMissingNodeRef.current = targetNodeId
      onSyncMissingRemoteNodeRef.current?.(targetNodeId)
    }
  }, [spectatorFollowLocked, remotePov?.activeNodeId, streetGraph, stepToNode])

  // Keyboard shortcuts: W/A/S/D & Arrows move 360°, Q/E rotate, N snap North, Z undo, R return to start
  useEffect(() => {
    if (isRevealed || spectatorFollowLocked || show2dFallback) return
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.code === 'KeyN') {
        e.preventDefault()
        snapToNorth()
        return
      }
      if (e.code === 'KeyQ') {
        e.preventDefault()
        animateCameraYawTo(yawRef.current - 35, 220)
        return
      }
      if (e.code === 'KeyE') {
        e.preventDefault()
        animateCameraYawTo(yawRef.current + 35, 220)
        return
      }
      if (!allowStreetWalk) {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
          e.preventDefault()
          animateCameraYawTo(yawRef.current - 35, 220)
        } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
          e.preventDefault()
          animateCameraYawTo(yawRef.current + 35, 220)
        }
        return
      }
      const g = graphRef.current
      if (g && Object.keys(g.nodes).length > 1) {
        if (e.code === 'ArrowUp' || e.code === 'KeyW') {
          e.preventDefault()
          stepByDirection('forward')
        } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
          e.preventDefault()
          stepByDirection('backward')
        } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
          e.preventDefault()
          stepByDirection('left')
        } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
          e.preventDefault()
          stepByDirection('right')
        } else if (e.code === 'KeyZ' && walkHistoryRef.current.length > 0) {
          e.preventDefault()
          const prevId = walkHistoryRef.current[walkHistoryRef.current.length - 1]
          void stepToNode(prevId, { isUndo: true })
        } else if (e.code === 'KeyR' && activeNodeIdRef.current !== g.rootNodeId) {
          e.preventDefault()
          void stepToNode(g.rootNodeId, { isReset: true })
        }
        return
      }
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault()
        animateCameraYawTo(yawRef.current - 35, 220)
        return
      }
      if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault()
        animateCameraYawTo(yawRef.current + 35, 220)
        return
      }
      if (!onStep) return
      if ((e.code === 'ArrowUp' || e.code === 'KeyW') && hasNextStep && !stepping) {
        e.preventDefault()
        onStep('next')
      } else if ((e.code === 'ArrowDown' || e.code === 'KeyS') && hasPrevStep && !stepping) {
        e.preventDefault()
        onStep('prev')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [allowStreetWalk, isRevealed, spectatorFollowLocked, show2dFallback, onStep, hasNextStep, hasPrevStep, stepping, stepByDirection, stepToNode, animateCameraYawTo, snapToNorth])

  // Initialize Three.js 360° sphere with single-pass crossfade ShaderMaterial
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let renderer: WebGLRenderer
    try {
      renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    } catch {
      setWebglFailed(true)
      return
    }

    const initPreset = QUALITY_PRESETS[initialQualityRef.current] || QUALITY_PRESETS.balanced
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, initPreset.maxDpr))
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 600)
    renderer.outputColorSpace = SRGBColorSpace
    container.innerHTML = ''
    container.appendChild(renderer.domElement)

    const maxGpuTex = Math.max(2048, renderer.capabilities.maxTextureSize || 4096)
    const maxGpuAniso = Math.max(1, renderer.capabilities.getMaxAnisotropy?.() || 1)

    const initW = container.clientWidth || 800
    const initH = Math.max(1, container.clientHeight || 600)
    const initAspect = initW / initH
    const isSmallDevice = typeof window !== 'undefined' && window.innerWidth < 768
    maxTileCacheRef.current = isSmallDevice ? 48 : 96

    const scene = new Scene()
    const camera = new PerspectiveCamera(fovRef.current, initAspect, 0.1, 1100)

    const placeholderTex = createPlaceholderTexture()
    const geo = createOrientedSphereGeometry(initPreset.sphereW, initPreset.sphereH)
    const mat = new ShaderMaterial({
      uniforms: {
        uTexA: { value: placeholderTex },
        uTexB: { value: placeholderTex },
        uTexSizeA: { value: new Vector2(1, 1) },
        uTexSizeB: { value: new Vector2(1, 1) },
        uMix: { value: 0 },
        uOffsetB: { value: 0 },
        uBicubicWeight: { value: 0 },
        uSharpness: { value: 0.34 },
        uLodBias: { value: -0.6 },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      depthWrite: false,
      depthTest: false,
    })
    const mesh = new Mesh(geo, mat)
    mesh.renderOrder = 0
    scene.add(mesh)

    const tileGroup = new Group()
    tileGroup.renderOrder = 1
    scene.add(tileGroup)

    const renderFrame = () => {
      if (document.hidden) return
      const lat = Math.max(-72, Math.min(72, pitchRef.current))
      const phi = MathUtils.degToRad(90 - lat)
      const theta = MathUtils.degToRad(yawRef.current)
      const x = 500 * Math.sin(phi) * Math.cos(theta)
      const y = 500 * Math.cos(phi)
      const z = 500 * Math.sin(phi) * Math.sin(theta)
      if (Math.abs(camera.fov - fovRef.current) > 0.01) {
        camera.fov = fovRef.current
        camera.updateProjectionMatrix()
      }

      // Adaptive texel-density bicubic magnification & CAS sharpening driven by display DPR, zoom, and SD/HD state
      const zoomNorm = MathUtils.clamp((74 - fovRef.current) / 46, 0, 1)
      const isHd = qualityStateRef.current === 'hd'
      const isTransitioning = mat.uniforms.uMix.value > 0.001
      const physH = Math.max(1, renderer.domElement.height || container.clientHeight || 600)
      let effSphereH = Math.max(512, mat.uniforms.uTexSizeA.value.y || 1024)
      if (activeTileMeshesRef.current.size > 0 && pendingTileSessionRef.current?.grid) {
        const firstTile = activeTileMeshesRef.current.values().next().value
        const sampleTileH = Math.max(256, firstTile?.mat?.uniforms?.uTexSize?.value?.y || 720)
        effSphereH = pendingTileSessionRef.current.grid.rows * sampleTileH
      }
      const visibleVertTexels = effSphereH * (fovRef.current / 180)
      const magRatio = physH / Math.max(1, visibleVertTexels)
      const bicubicW = isTransitioning ? 0 : MathUtils.clamp((magRatio - 0.85) / 0.85, 0, 1)
      const sharpHd = 0.42 + zoomNorm * 0.48
      mat.uniforms.uBicubicWeight.value = bicubicW
      mat.uniforms.uSharpness.value = isTransitioning ? 0 : isHd ? sharpHd : 0.45 + zoomNorm * 0.30
      mat.uniforms.uLodBias.value = isHd ? -0.85 : -0.55

      for (const tm of activeTileMeshesRef.current.values()) {
        tm.mat.uniforms.uBicubicWeight.value = bicubicW
        tm.mat.uniforms.uSharpness.value = sharpHd
        tm.mat.uniforms.uLodBias.value = -0.85
      }

      camera.lookAt(x, y, z)
      renderer.render(scene, camera)
    }

    const scheduleRender = () => {
      scheduleTileReprioritize()
      if (rafScheduledRef.current) return
      rafScheduledRef.current = requestAnimationFrame(() => {
        rafScheduledRef.current = 0
        renderFrame()
        syncOverlayDom()
      })
    }

    sceneTexRef.current = {
      renderer,
      mesh,
      mat,
      tileGroup,
      placeholderTex,
      currentTex: null,
      currentTexKey: null,
      transitionTex: null,
      maxGpuTex,
      maxGpuAniso,
      presetKey: initialQualityRef.current,
      aspect: initAspect,
      renderFrame,
      scheduleRender,
    }
    syncOverlayDom()

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth || 800
      const h = Math.max(1, container.clientHeight || 600)
      const curPreset = QUALITY_PRESETS[imageQualityRef.current] || QUALITY_PRESETS.balanced
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, curPreset.maxDpr))
      camera.aspect = w / h
      sceneTexRef.current.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
      scheduleRender()
    })
    ro.observe(container)

    const onVis = () => {
      if (!document.hidden) scheduleRender()
    }
    document.addEventListener('visibilitychange', onVis)

    let contextLost = false
    const onContextLost = (e: Event) => {
      e.preventDefault()
      contextLost = true
      if (rafScheduledRef.current) {
        cancelAnimationFrame(rafScheduledRef.current)
        rafScheduledRef.current = 0
      }
      setWebglFailed(true)
    }
    const onContextRestored = () => {
      contextLost = false
      setWebglFailed(false)
      scheduleRender()
    }
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false)
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false)

    const animateFovTo = (nextTarget: number, biasClientX?: number, biasClientY?: number) => {
      const clamped = Math.max(minFovRef.current, Math.min(maxFov, nextTarget))
      const zoomingIn = clamped < targetFovRef.current - 0.5
      targetFovRef.current = clamped
      baseFovRef.current = clamped
      setFovUi(Math.round(clamped))

      // Subtle Google Street View-style nudge toward cursor when zooming in
      if (zoomingIn && typeof biasClientX === 'number' && typeof biasClientY === 'number') {
        const rect = container.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) {
          const normX = (biasClientX - rect.left) / rect.width - 0.5
          const normY = (biasClientY - rect.top) / rect.height - 0.5
          const aspect = rect.width / rect.height
          const vFovRad = (fovRef.current * Math.PI) / 180
          const hFovDeg = (2 * Math.atan(Math.tan(vFovRad / 2) * aspect) * 180) / Math.PI
          yawRef.current += normX * hFovDeg * 0.12
          pitchRef.current = Math.max(-72, Math.min(72, pitchRef.current - normY * fovRef.current * 0.12))
        }
      }

      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      if (reduced) {
        fovRef.current = clamped
        scheduleRender()
        emitLocalPov(false)
        return
      }
      if (fovAnimRafRef.current) return
      let lastT = performance.now()
      const stepFov = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000))
        lastT = now
        const diff = targetFovRef.current - fovRef.current
        if (Math.abs(diff) < 0.08) {
          fovRef.current = targetFovRef.current
          fovAnimRafRef.current = 0
          scheduleRender()
          emitLocalPov(true)
          return
        }
        const alpha = 1 - Math.exp(-16 * dt)
        fovRef.current += diff * alpha
        scheduleRender()
        emitLocalPov(false)
        fovAnimRafRef.current = requestAnimationFrame(stepFov)
      }
      fovAnimRafRef.current = requestAnimationFrame(stepFov)
    }

    const onWheel = (e: WheelEvent) => {
      if (spectatorFollowLockedRef.current || contextLost) return
      e.preventDefault()
      stopInertia()
      const step = Math.sign(e.deltaY) * Math.min(12, Math.max(4, Math.abs(e.deltaY) * 0.08))
      animateFovTo(targetFovRef.current + step, e.clientX, e.clientY)
    }
    container.addEventListener('wheel', onWheel, { passive: false })

    return () => {
      if (rafScheduledRef.current) {
        cancelAnimationFrame(rafScheduledRef.current)
        rafScheduledRef.current = 0
      }
      if (transitionRafRef.current) {
        cancelAnimationFrame(transitionRafRef.current)
        transitionRafRef.current = 0
      }
      if (yawAnimRafRef.current) {
        cancelAnimationFrame(yawAnimRafRef.current)
        yawAnimRafRef.current = 0
      }
      if (inertiaRafRef.current) {
        cancelAnimationFrame(inertiaRafRef.current)
        inertiaRafRef.current = 0
      }
      if (fovAnimRafRef.current) {
        cancelAnimationFrame(fovAnimRafRef.current)
        fovAnimRafRef.current = 0
      }
      if (hdTimerRef.current) clearTimeout(hdTimerRef.current)
      if (tileFadeRafRef.current) {
        cancelAnimationFrame(tileFadeRafRef.current)
        tileFadeRafRef.current = 0
      }
      for (const t of prewarmTimersRef.current) clearTimeout(t)
      prewarmTimersRef.current.clear()
      abortTileSession()
      hdAbortRef.current?.abort()
      hdPrewarmAbortRef.current?.abort()
      for (const ac of activeAbortControllersRef.current) {
        ac.abort()
      }
      activeAbortControllersRef.current.clear()
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost, false)
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored, false)
      document.removeEventListener('visibilitychange', onVis)
      container.removeEventListener('wheel', onWheel)
      ro.disconnect()
      detachActiveTileMeshes()
      for (const entry of tileTexCacheRef.current.values()) {
        disposeTextureWithBitmap(entry.tex)
      }
      tileTexCacheRef.current.clear()
      for (const g of tileGeoCacheRef.current.values()) {
        g.dispose()
      }
      tileGeoCacheRef.current.clear()
      for (const entry of texCacheRef.current.values()) {
        disposeTextureWithBitmap(entry.tex)
      }
      texCacheRef.current.clear()
      inflightSdRef.current.clear()
      disposeTextureWithBitmap(sceneTexRef.current.currentTex)
      placeholderTex.dispose()
      mesh.geometry.dispose()
      mat.dispose()
      renderer.dispose()
      try {
        renderer.forceContextLoss()
      } catch {}
      container.innerHTML = ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Dynamically adapt DPR & sphere mesh tessellation when imageQuality changes
  useEffect(() => {
    const ctx = sceneTexRef.current
    if (!ctx.renderer || !ctx.mesh || ctx.presetKey === imageQuality) return
    const preset = QUALITY_PRESETS[imageQuality] || QUALITY_PRESETS.balanced
    ctx.presetKey = imageQuality
    ctx.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.maxDpr))
    const prevGeo = ctx.mesh.geometry
    ctx.mesh.geometry = createOrientedSphereGeometry(preset.sphereW, preset.sphereH)
    prevGeo.dispose()
    ctx.scheduleRender()
  }, [imageQuality])

  // Load initial round equirectangular texture (eco: SD only | balanced: SD -> HD hot-swap | ultra: HD with SD fallback)
  useEffect(() => {
    const ctx = sceneTexRef.current
    if (!ctx.mat || webglFailed) return
    if (!mediaToken) {
      loadedRootTokenRef.current = ''
      setLoading(false)
      updateQualityState('sd')
      onReadyRef.current?.(mediaToken)
      return
    }

    const isNewRound = prevRootTokenRef.current !== mediaToken
    if (isNewRound) {
      prevRootTokenRef.current = mediaToken
      notifiedReadyTokenRef.current = ''
      setLoadFailedToken(null)
      updateQualityState('sd')
      if (transitionRafRef.current) {
        cancelAnimationFrame(transitionRafRef.current)
        transitionRafRef.current = 0
      }
      if (yawAnimRafRef.current) {
        cancelAnimationFrame(yawAnimRafRef.current)
        yawAnimRafRef.current = 0
      }
      transitionActiveRef.current = false
      if (hdTimerRef.current) {
        clearTimeout(hdTimerRef.current)
        hdTimerRef.current = null
      }
      if (hdAbortRef.current) {
        hdAbortRef.current.abort()
        hdAbortRef.current = null
      }
      if (hdPrewarmAbortRef.current) {
        hdPrewarmAbortRef.current.abort()
        hdPrewarmAbortRef.current = null
      }
      for (const ac of activeAbortControllersRef.current) {
        ac.abort()
      }
      activeAbortControllersRef.current.clear()
      clearTexCache()
      yawRef.current = 0
      pitchRef.current = 0
      fovRef.current = 74
      targetFovRef.current = 74
      baseFovRef.current = 74
      setFovUi(74)
      headingRef.current = headingDeg || 0
      activeNodeIdRef.current = 'n0'
      setActiveNodeId('n0')
      setWalkHistory([])
      setDistanceWalkedM(0)
      setPendingNodeId(null)
    }

    const preset = QUALITY_PRESETS[imageQuality] || QUALITY_PRESETS.balanced
    const maxAllowedDim = Math.min(ctx.maxGpuTex, preset.maxTexDim)
    const maxW = imageQuality === 'ultra' ? 6144 : 5760
    const sdUrl = `/api/impacto-play/geoguess/media?t=${encodeURIComponent(mediaToken)}&slot=primary&v=2`
    const hdStrictUrl = `/api/impacto-play/geoguess/media?t=${encodeURIComponent(mediaToken)}&slot=primary&quality=hd&strict=1&maxW=${maxW}&v=2`
    const hdWithFallbackUrl = `/api/impacto-play/geoguess/media?t=${encodeURIComponent(mediaToken)}&slot=primary&quality=hd&maxW=${maxW}&v=2`

    const isSameTokenRendered = loadedRootTokenRef.current === mediaToken && Boolean(ctx.currentTex)
    if (!isSameTokenRendered) {
      setLoading(true)
    } else {
      setLoading(false)
      if (notifiedReadyTokenRef.current !== mediaToken) {
        notifiedReadyTokenRef.current = mediaToken
        onReadyRef.current?.(mediaToken)
      }
    }

    const controller = new AbortController()
    let cancelled = false
    let activeTimeout: ReturnType<typeof setTimeout> | null = null

    const clearActiveTimeout = () => {
      if (activeTimeout) {
        clearTimeout(activeTimeout)
        activeTimeout = null
      }
    }

    const applyTexture = (
      tex: Texture,
      width: number,
      height: number,
      nextQuality: 'sd' | 'hd',
      notifyReady: boolean
    ) => {
      if (cancelled) {
        disposeTextureWithBitmap(tex)
        return
      }
      if (activeNodeIdRef.current !== 'n0' && !notifyReady) {
        // Player already walked away before initial HD finished; cache it under n0 instead of hijacking view
        texCacheRef.current.set('n0', { tex, quality: nextQuality, width, height, lastUsed: Date.now() })
        evictCacheIfNeeded()
        return
      }
      const prev = texCacheRef.current.get('n0')?.tex || ctx.currentTex
      texCacheRef.current.set('n0', { tex, quality: nextQuality, width, height, lastUsed: Date.now() })
      ctx.currentTex = tex
      ctx.currentTexKey = 'n0'
      const keepHdState =
        nextQuality === 'sd' &&
        (pendingTileSessionRef.current?.nodeId === 'n0' && pendingTileSessionRef.current?.isDoneHdBadge)
      const effectiveQuality: 'sd' | 'hd' = keepHdState ? 'hd' : nextQuality
      qualityStateRef.current = effectiveQuality
      if (ctx.mat) {
        ctx.mat.uniforms.uTexA.value = tex
        ctx.mat.uniforms.uTexSizeA.value.set(width, height)
        ctx.mat.uniforms.uMix.value = 0
        ctx.mat.uniforms.uOffsetB.value = 0
      }
      if (prev && prev !== tex && prev !== ctx.transitionTex && prev !== ctx.placeholderTex) {
        disposeTextureWithBitmap(prev)
      }
      evictCacheIfNeeded()
      loadedRootTokenRef.current = mediaToken
      ctx.renderFrame()
      syncOverlayDom()
      updateQualityState(effectiveQuality)
      if (notifyReady && notifiedReadyTokenRef.current !== mediaToken) {
        setLoading(false)
        notifiedReadyTokenRef.current = mediaToken
        onReadyRef.current?.(mediaToken)
      }
    }

    const runWithTimeout = async <T,>(ms: number, fn: (sig: AbortSignal) => Promise<T>): Promise<T> => {
      const inner = new AbortController()
      const onOuterAbort = () => inner.abort()
      controller.signal.addEventListener('abort', onOuterAbort, { once: true })
      clearActiveTimeout()
      activeTimeout = setTimeout(() => inner.abort(), ms)
      try {
        return await fn(inner.signal)
      } finally {
        clearActiveTimeout()
        controller.signal.removeEventListener('abort', onOuterAbort)
      }
    }

    const waitMs = (ms: number): Promise<boolean> =>
      new Promise(resolve => {
        if (cancelled || controller.signal.aborted) {
          resolve(false)
          return
        }
        const onAbort = () => {
          clearTimeout(t)
          resolve(false)
        }
        const t = setTimeout(() => {
          controller.signal.removeEventListener('abort', onAbort)
          resolve(true)
        }, ms)
        controller.signal.addEventListener('abort', onAbort, { once: true })
      })

    const loadSdWithRetry = async (timeoutMs: number) => {
      try {
        const first = await runWithTimeout(timeoutMs, sig =>
          loadSphereTexture({ url: sdUrl, signal: sig, maxAllowedDim, preset, maxGpuAniso: ctx.maxGpuAniso })
        )
        if (!first.skipped && first.texture) return first
      } catch {
        // retry once below
      }
      const canRetry = await waitMs(650)
      if (!canRetry || cancelled || controller.signal.aborted) {
        return { skipped: true, texture: null, servedQuality: 'sd' as const, width: 1, height: 1, tileGrid: null }
      }
      const retryUrl = `${sdUrl}${sdUrl.includes('?') ? '&' : '?'}retry=1`
      return runWithTimeout(timeoutMs, sig =>
        loadSphereTexture({ url: retryUrl, signal: sig, maxAllowedDim, preset, maxGpuAniso: ctx.maxGpuAniso })
      )
    }

    const runLoad = async () => {
      try {
        if (imageQuality === 'eco') {
          const sdRes = await loadSdWithRetry(12_000)
          if (cancelled) return
          if (sdRes.skipped || !sdRes.texture) {
            if (!isSameTokenRendered) {
              setLoading(false)
              setLoadFailedToken(mediaToken)
            }
            return
          }
          if (sdRes.tileGrid) tileGridsByNodeRef.current.set('n0', sdRes.tileGrid)
          applyTexture(sdRes.texture, sdRes.width, sdRes.height, 'sd', !isSameTokenRendered)
          return
        }

        if (imageQuality === 'ultra') {
          const knownGrid = rootTileGridPropRef.current || tileGridsByNodeRef.current.get('n0') || null
          if (knownGrid) {
            // Ultra + tiled: truly kick off Tier 0 HD tiles in parallel with fast SD base preview
            let tier0DonePromise: Promise<void> | null = null
            if (!deferHdUpgradeRef.current) {
              tier0DonePromise = new Promise<void>(resolve => {
                const capTimer = setTimeout(resolve, 2500)
                startTiledHdForNode('n0', mediaToken, knownGrid, () => {
                  clearTimeout(capTimer)
                  resolve()
                })
              })
            } else {
              prewarmInitialTilesForNode(mediaToken, knownGrid, 6)
            }

            const sdRes = await loadSdWithRetry(12_000)
            if (cancelled) return
            if (sdRes.skipped || !sdRes.texture) {
              if (!isSameTokenRendered) {
                setLoading(false)
                setLoadFailedToken(mediaToken)
              }
              return
            }
            const effGrid = sdRes.tileGrid || knownGrid
            tileGridsByNodeRef.current.set('n0', effGrid)
            applyTexture(sdRes.texture, sdRes.width, sdRes.height, qualityStateRef.current === 'hd' ? 'hd' : 'sd', false)
            if (deferHdUpgradeRef.current) {
              setLoading(false)
              notifiedReadyTokenRef.current = mediaToken
              onReadyRef.current?.(mediaToken)
              pendingHdTokenRef.current = mediaToken
              return
            }
            if (tier0DonePromise) {
              await tier0DonePromise
            }
            if (!cancelled && notifiedReadyTokenRef.current !== mediaToken) {
              setLoading(false)
              notifiedReadyTokenRef.current = mediaToken
              onReadyRef.current?.(mediaToken)
            }
            return
          }
          try {
            const hdRes = await runWithTimeout(18_000, sig =>
              loadSphereTexture({
                url: hdWithFallbackUrl,
                signal: sig,
                maxAllowedDim,
                preset,
                maxGpuAniso: ctx.maxGpuAniso,
              })
            )
            if (cancelled) return
            if (hdRes.skipped || !hdRes.texture) {
              throw new Error('HD skipped')
            }
            if (hdRes.tileGrid) tileGridsByNodeRef.current.set('n0', hdRes.tileGrid)
            applyTexture(hdRes.texture, hdRes.width, hdRes.height, hdRes.servedQuality, !isSameTokenRendered)
            return
          } catch {
            if (cancelled || controller.signal.aborted) return
            const fbRes = await loadSdWithRetry(10_000)
            if (cancelled) return
            if (fbRes.skipped || !fbRes.texture) {
              if (!isSameTokenRendered) {
                setLoading(false)
                setLoadFailedToken(mediaToken)
              }
              return
            }
            if (fbRes.tileGrid) tileGridsByNodeRef.current.set('n0', fbRes.tileGrid)
            applyTexture(fbRes.texture, fbRes.width, fbRes.height, 'sd', !isSameTokenRendered)
            return
          }
        }

        // 'balanced': parallel fast SD base + viewport-prioritized HD tiles (zero waterfall when grid is known)
        let resolvedGrid: GeoTileGrid | null =
          rootTileGridPropRef.current || tileGridsByNodeRef.current.get('n0') || null
        let tiledAlreadyStarted = false
        if (!isSameTokenRendered) {
          if (resolvedGrid) {
            if (!deferHdUpgradeRef.current) {
              tiledAlreadyStarted = true
              startTiledHdForNode('n0', mediaToken, resolvedGrid, () => {
                if (cancelled) return
                const hasTilesReady =
                  activeTileMeshesRef.current.size > 0 ||
                  (pendingTileSessionRef.current?.completedTiles.size ?? 0) > 0
                if (hasTilesReady && notifiedReadyTokenRef.current !== mediaToken) {
                  loadedRootTokenRef.current = mediaToken
                  setLoading(false)
                  notifiedReadyTokenRef.current = mediaToken
                  ctx.renderFrame()
                  syncOverlayDom()
                  onReadyRef.current?.(mediaToken)
                }
              })
            } else {
              prewarmInitialTilesForNode(mediaToken, resolvedGrid, 6)
            }
          }
          const sdRes = await loadSdWithRetry(12_000)
          if (cancelled) return
          if (sdRes.skipped || !sdRes.texture) {
            const hasTilesReady =
              activeTileMeshesRef.current.size > 0 ||
              (pendingTileSessionRef.current?.completedTiles.size ?? 0) > 0
            if (!hasTilesReady) {
              setLoading(false)
              setLoadFailedToken(mediaToken)
            }
            return
          }
          if (sdRes.tileGrid) {
            resolvedGrid = sdRes.tileGrid
            tileGridsByNodeRef.current.set('n0', sdRes.tileGrid)
          }
          applyTexture(sdRes.texture, sdRes.width, sdRes.height, 'sd', true)
        }

        if (hasHdImage === false && !resolvedGrid) return
        if (cancelled || controller.signal.aborted) return

        // Defer GPU decode/upload while takeoff overlay is active, but silently HTTP-prewarm front-center tiles
        if (deferHdUpgradeRef.current) {
          pendingHdTokenRef.current = mediaToken
          if (resolvedGrid) {
            prewarmInitialTilesForNode(mediaToken, resolvedGrid, 6)
          }
          return
        }

        pendingHdTokenRef.current = ''
        if (resolvedGrid) {
          if (!tiledAlreadyStarted) {
            startTiledHdForNode('n0', mediaToken, resolvedGrid)
          }
          return
        }

        updateQualityState('upgrading')
        try {
          const hdRes = await runWithTimeout(25_000, sig =>
            loadSphereTexture({
              url: hdStrictUrl,
              signal: sig,
              maxAllowedDim,
              preset,
              maxGpuAniso: ctx.maxGpuAniso,
              yieldBeforeGpu: true,
            })
          )
          if (cancelled || controller.signal.aborted) {
            disposeTextureWithBitmap(hdRes.texture)
            return
          }
          if (!hdRes.skipped && hdRes.texture && hdRes.servedQuality === 'hd') {
            applyTexture(hdRes.texture, hdRes.width, hdRes.height, 'hd', false)
          } else {
            disposeTextureWithBitmap(hdRes.texture)
            updateQualityState('sd')
          }
        } catch {
          if (!cancelled && !controller.signal.aborted) {
            updateQualityState('sd')
          }
        }
      } catch {
        if (!cancelled && !controller.signal.aborted && !isSameTokenRendered) {
          setLoading(false)
          setLoadFailedToken(mediaToken)
        }
      }
    }

    void runLoad()

    return () => {
      cancelled = true
      clearActiveTimeout()
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaToken, webglFailed, imageQuality, hasHdImage])

  // Trigger deferred HD tiles immediately (0ms) after countdown overlay finishes
  useEffect(() => {
    if (
      deferHdUpgrade ||
      webglFailed ||
      imageQuality === 'eco' ||
      !mediaToken ||
      pendingHdTokenRef.current !== mediaToken
    ) {
      return
    }
    const resolvedGrid =
      rootTileGridPropRef.current || tileGridsByNodeRef.current.get('n0') || null
    if (hasHdImage === false && !resolvedGrid) {
      pendingHdTokenRef.current = ''
      return
    }
    const ctx = sceneTexRef.current
    if (!ctx.mat || qualityStateRef.current === 'hd') {
      pendingHdTokenRef.current = ''
      return
    }

    pendingHdTokenRef.current = ''
    if (resolvedGrid) {
      startTiledHdForNode('n0', mediaToken, resolvedGrid)
      return
    }

    const preset = QUALITY_PRESETS[imageQuality] || QUALITY_PRESETS.balanced
    const maxAllowedDim = Math.min(ctx.maxGpuTex, preset.maxTexDim)
    const maxW = imageQuality === 'ultra' ? 6144 : 5760
    const hdStrictUrl = `/api/impacto-play/geoguess/media?t=${encodeURIComponent(mediaToken)}&slot=primary&quality=hd&strict=1&maxW=${maxW}&v=2`
    const controller = new AbortController()
    let cancelled = false

    const startTimer = setTimeout(() => {
      if (cancelled || controller.signal.aborted) return
      updateQualityState('upgrading')
      const timeoutTimer = setTimeout(() => controller.abort(), 25_000)
      void loadSphereTexture({
        url: hdStrictUrl,
        signal: controller.signal,
        maxAllowedDim,
        preset,
        maxGpuAniso: ctx.maxGpuAniso,
        yieldBeforeGpu: true,
      })
        .then(hdRes => {
          clearTimeout(timeoutTimer)
          if (cancelled || controller.signal.aborted) {
            hdRes.texture?.dispose()
            return
          }
          if (!hdRes.skipped && hdRes.texture && hdRes.servedQuality === 'hd') {
            if (activeNodeIdRef.current !== 'n0') {
              texCacheRef.current.set('n0', {
                tex: hdRes.texture,
                quality: 'hd',
                width: hdRes.width,
                height: hdRes.height,
                lastUsed: Date.now(),
              })
              evictCacheIfNeeded()
              return
            }
            const prev = texCacheRef.current.get('n0')?.tex || ctx.currentTex
            texCacheRef.current.set('n0', {
              tex: hdRes.texture,
              quality: 'hd',
              width: hdRes.width,
              height: hdRes.height,
              lastUsed: Date.now(),
            })
            ctx.currentTex = hdRes.texture
            ctx.currentTexKey = 'n0'
            qualityStateRef.current = 'hd'
            if (ctx.mat) {
              ctx.mat.uniforms.uTexA.value = hdRes.texture
              ctx.mat.uniforms.uTexSizeA.value.set(hdRes.width, hdRes.height)
              ctx.mat.uniforms.uMix.value = 0
              ctx.mat.uniforms.uOffsetB.value = 0
            }
            if (prev && prev !== hdRes.texture && prev !== ctx.transitionTex && prev !== ctx.placeholderTex) {
              prev.dispose()
            }
            evictCacheIfNeeded()
            ctx.renderFrame()
            updateQualityState('hd')
          } else {
            hdRes.texture?.dispose()
            updateQualityState('sd')
          }
        })
        .catch(() => {
          clearTimeout(timeoutTimer)
          if (!cancelled && !controller.signal.aborted) {
            updateQualityState('sd')
          }
        })
    }, 0)

    return () => {
      cancelled = true
      clearTimeout(startTimer)
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deferHdUpgrade, mediaToken, webglFailed, imageQuality, hasHdImage])

  const adjustFov = useCallback(
    (delta: number) => {
      stopInertia()
      const next = Math.max(minFov, Math.min(maxFov, targetFovRef.current + delta))
      targetFovRef.current = next
      baseFovRef.current = next
      setFovUi(Math.round(next))
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      if (reduced) {
        fovRef.current = next
        sceneTexRef.current.scheduleRender()
        emitLocalPov(false)
        return
      }
      if (fovAnimRafRef.current) return
      let lastT = performance.now()
      const stepFov = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000))
        lastT = now
        const diff = targetFovRef.current - fovRef.current
        if (Math.abs(diff) < 0.08) {
          fovRef.current = targetFovRef.current
          fovAnimRafRef.current = 0
          sceneTexRef.current.scheduleRender()
          emitLocalPov(true)
          return
        }
        const alpha = 1 - Math.exp(-16 * dt)
        fovRef.current += diff * alpha
        sceneTexRef.current.scheduleRender()
        emitLocalPov(false)
        fovAnimRafRef.current = requestAnimationFrame(stepFov)
      }
      fovAnimRafRef.current = requestAnimationFrame(stepFov)
    },
    [minFov, maxFov, emitLocalPov, stopInertia]
  )

  const findRoadNeighborForClick = useCallback((clientX: number, clientY: number) => {
    const el = containerRef.current
    const neighbors = graphNeighborsRef.current
    if (!el || neighbors.length === 0) return null
    const rect = el.getBoundingClientRect()
    const relY = (clientY - rect.top) / Math.max(1, rect.height)
    if (relY < 0.35) return null
    const normX = (clientX - rect.left) / Math.max(1, rect.width) - 0.5
    const lookDeg = (((headingRef.current + yawRef.current) % 360) + 360) % 360

    // Click near bottom center -> step backward
    const isRearZone = relY >= 0.85 && Math.abs(normX) < 0.22
    let clickAngleDeg: number
    if (isRearZone) {
      clickAngleDeg = (lookDeg + 180) % 360
    } else {
      const aspect = rect.width / Math.max(1, rect.height)
      const vFovRad = (fovRef.current * Math.PI) / 180
      const hFovDeg = ((2 * Math.atan(Math.tan(vFovRad / 2) * aspect)) * 180) / Math.PI
      clickAngleDeg = (lookDeg + normX * hFovDeg + 360) % 360
    }

    let best: GeoStreetGraphEdge | null = null
    let bestDiff = 999
    for (const edge of neighbors) {
      const diff = Math.abs(angleDeltaSigned(edge.bearingDeg, clickAngleDeg))
      if (diff < bestDiff) {
        bestDiff = diff
        best = edge
      }
    }
    return best && bestDiff <= 60 ? best : null
  }, [])

  if (webglFailed) {
    return (
      <GeoDestinationStage
        mediaToken={mediaToken}
        hasSecondaryImage={false}
        hasHistoricalImage={false}
        historicalYear={null}
        eventId={eventId}
        isMysteryZoom={false}
        isHistoricalMode={false}
        isAerialMode={false}
        superZoomUnlocked={superZoomUnlocked}
        isRevealed={isRevealed}
        fullBleed
        hideBottomHint
        elapsedRatio={elapsedRatio}
        imageQuality={imageQuality}
        allowFallback={false}
        onZoomChange={onZoomChange}
        onReady={onReady}
        hideTopBadge={hideTopBadge}
        compassTopClass={compassTopClass}
        clockPausedLabel={clockPausedLabel}
        className={className}
      />
    )
  }

  const isFragmented = eventId === 'imagem_fragmentada' && !isRevealed
  const initBlocks = Math.min(8, Math.max(1, Math.round(fragmentedInitialBlocks || 4)))
  const revealedBlocks = Math.min(
    12,
    Math.max(initBlocks, Math.floor(initBlocks + elapsedRatio * (12 - initBlocks + 0.5)))
  )
  const revealOrder = [5, 6, 9, 10, 1, 2, 4, 7, 0, 3, 8, 11]
  const visibleNeighbors = graphEnabled && activeNode ? activeNode.neighbors : []

  return (
    <div
      className={`relative overflow-hidden bg-slate-950 select-none touch-none ${className}`}
      onPointerDown={e => {
        if (spectatorFollowLocked) return
        const target = e.target as HTMLElement | null
        const targetTag = target?.closest('button') ? 'BUTTON' : target?.tagName || ''
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (activePointersRef.current.size === 2) {
          const pts = Array.from(activePointersRef.current.values())
          pinchDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
          downPtrRef.current = null
          return
        }
        stopInertia()
        lastPtrRef.current = { x: e.clientX, y: e.clientY }
        lastMoveTsRef.current = performance.now()
        downPtrRef.current = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId, targetTag }
        if (targetTag !== 'BUTTON') {
          try {
            e.currentTarget.setPointerCapture(e.pointerId)
          } catch {}
        }
      }}
      onPointerMove={e => {
        if (spectatorFollowLocked) return
        if (activePointersRef.current.has(e.pointerId)) {
          activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        }
        if (activePointersRef.current.size === 2) {
          const pts = Array.from(activePointersRef.current.values())
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
          if (pinchDistRef.current !== null && Math.abs(dist - pinchDistRef.current) > 1.5) {
            const delta = (pinchDistRef.current - dist) * 0.16
            pinchDistRef.current = dist
            const next = Math.max(minFovRef.current, Math.min(maxFov, fovRef.current + delta))
            fovRef.current = next
            baseFovRef.current = next
            setFovUi(Math.round(next))
            sceneTexRef.current.scheduleRender()
            emitLocalPov(false)
          }
          return
        }
        if (activePointersRef.current.size === 1 && downPtrRef.current) {
          const now = performance.now()
          const dtSec = Math.max(0.008, Math.min(0.08, (now - (lastMoveTsRef.current || now)) / 1000))
          lastMoveTsRef.current = now
          const dx = e.clientX - lastPtrRef.current.x
          const dy = e.clientY - lastPtrRef.current.y
          lastPtrRef.current = { x: e.clientX, y: e.clientY }
          downPtrRef.current.moved += Math.hypot(dx, dy)
          const sens = fovRef.current / 560
          const dYaw = -dx * sens
          const dPitch = dy * sens
          yawRef.current += dYaw
          pitchRef.current = Math.max(-72, Math.min(72, pitchRef.current + dPitch))
          panVelRef.current.yaw = panVelRef.current.yaw * 0.4 + (dYaw / dtSec) * 0.6
          panVelRef.current.pitch = panVelRef.current.pitch * 0.4 + (dPitch / dtSec) * 0.6
          hideHoverHint()
          sceneTexRef.current.scheduleRender()
          emitLocalPov(false)
          return
        }
        // Desktop road hover disc (imperative DOM update — zero React re-renders)
        if (e.pointerType === 'mouse' && graphEnabled && !isRevealed) {
          const best = findRoadNeighborForClick(e.clientX, e.clientY)
          const rect = containerRef.current?.getBoundingClientRect()
          const hintEl = hoverHintElRef.current
          if (best && rect && hintEl) {
            const lookDeg = (((headingRef.current + yawRef.current) % 360) + 360) % 360
            const rel = Math.max(-68, Math.min(68, angleDeltaSigned(best.bearingDeg, lookDeg)))
            const xPx = e.clientX - rect.left
            const yPx = e.clientY - rect.top
            hintEl.style.transform = `translate3d(${xPx.toFixed(1)}px, ${yPx.toFixed(1)}px, 0) translate(-50%, -50%)`
            hintEl.style.opacity = '1'
            if (hoverArrowRef.current) {
              hoverArrowRef.current.style.transform = `rotate(${rel.toFixed(1)}deg)`
            }
            if (hoverDistRef.current) {
              hoverDistRef.current.textContent = `${best.distanceM}m`
            }
          } else {
            hideHoverHint()
          }
        }
      }}
      onPointerUp={e => {
        try {
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId)
          }
        } catch {}
        activePointersRef.current.delete(e.pointerId)
        if (activePointersRef.current.size < 2) pinchDistRef.current = null
        const down = downPtrRef.current
        downPtrRef.current = null
        const moveThreshold = e.pointerType === 'touch' ? 12 : 8
        if (
          down &&
          down.id === e.pointerId &&
          down.moved < moveThreshold &&
          down.targetTag !== 'BUTTON' &&
          graphEnabled &&
          !isRevealed
        ) {
          const best = findRoadNeighborForClick(e.clientX, e.clientY)
          if (best) {
            triggerClickRipple(e.clientX, e.clientY)
            void stepToNode(best.to)
          }
        } else if (down && down.id === e.pointerId && down.moved >= moveThreshold && !spectatorFollowLocked) {
          const reduced =
            typeof window !== 'undefined' &&
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
          const ageMs = performance.now() - lastMoveTsRef.current
          if (
            !reduced &&
            ageMs < 90 &&
            (Math.abs(panVelRef.current.yaw) > 8 || Math.abs(panVelRef.current.pitch) > 8)
          ) {
            let lastT = performance.now()
            const glide = (now: number) => {
              const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000))
              lastT = now
              const decay = Math.exp(-10 * dt)
              panVelRef.current.yaw *= decay
              panVelRef.current.pitch *= decay
              if (Math.abs(panVelRef.current.yaw) < 0.8 && Math.abs(panVelRef.current.pitch) < 0.8) {
                inertiaRafRef.current = 0
                emitLocalPov(true)
                return
              }
              yawRef.current += panVelRef.current.yaw * dt
              pitchRef.current = Math.max(-72, Math.min(72, pitchRef.current + panVelRef.current.pitch * dt))
              sceneTexRef.current.scheduleRender()
              emitLocalPov(false)
              inertiaRafRef.current = requestAnimationFrame(glide)
            }
            if (inertiaRafRef.current) cancelAnimationFrame(inertiaRafRef.current)
            inertiaRafRef.current = requestAnimationFrame(glide)
          }
        }
      }}
      onPointerCancel={e => {
        try {
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId)
          }
        } catch {}
        activePointersRef.current.delete(e.pointerId)
        if (activePointersRef.current.size < 2) pinchDistRef.current = null
        downPtrRef.current = null
      }}
      onPointerLeave={() => {
        if (activePointersRef.current.size === 0) {
          pinchDistRef.current = null
          downPtrRef.current = null
        }
        hideHoverHint()
      }}
      onDoubleClick={e => {
        if (spectatorFollowLocked) return
        if (graphEnabled) {
          const rect = containerRef.current?.getBoundingClientRect()
          if (rect && (e.clientY - rect.top) / Math.max(1, rect.height) > 0.45) {
            return
          }
        }
        adjustFov(fovRef.current < 50 ? 30 : -24)
      }}
    >
      {/* Three.js Canvas Mount (kept mounted during 2D fallback so WebGL survives subsequent rounds) */}
      <div
        ref={containerRef}
        className={`w-full h-full ${show2dFallback ? 'invisible pointer-events-none' : 'cursor-grab active:cursor-grabbing'} transition-[filter] ease-out ${
          !isRevealed && eventId === 'misterio_noturno'
            ? 'duration-500 brightness-[0.32] contrast-[1.32] saturate-[0.72] hue-rotate-[8deg]'
            : !isRevealed && eventId === 'mundo_sem_cores'
              ? `duration-[1400ms] ${elapsedRatio < 0.5 ? 'grayscale contrast-[1.12]' : 'grayscale-0'}`
              : 'duration-300'
        }`}
      />

      {/* Subtle Street View hover disc on road (imperative DOM, zero React re-renders) */}
      <div
        ref={clickRippleElRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 z-[10] w-14 h-14 rounded-full border-2 border-emerald-300/90 bg-emerald-400/20 will-change-transform"
        style={{ opacity: 0 }}
      />
      <div
        ref={hoverHintElRef}
        aria-hidden="true"
        className="hidden md:flex pointer-events-none absolute top-0 left-0 z-[9] items-center justify-center will-change-transform"
        style={{ opacity: 0, transition: 'opacity 90ms ease-out' }}
      >
        <div className="w-14 h-9 rounded-[100%] border-2 border-cyan-200/80 bg-cyan-400/18 backdrop-blur-[1px] flex items-center justify-center shadow-[0_0_22px_rgba(34,211,238,0.45)]">
          <div ref={hoverArrowRef}>
            <ChevronUp size={18} className="text-white drop-shadow" />
          </div>
        </div>
        <span
          ref={hoverDistRef}
          className="absolute -bottom-5 px-1.5 py-0.5 rounded-full bg-slate-950/80 border border-white/15 text-[9px] font-black text-cyan-100 tabular-nums whitespace-nowrap"
        />
      </div>

      {/* Loading overlay (only on initial round load, NEVER while walking!) */}
      {loading && !show2dFallback && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#020617] bg-[radial-gradient(circle_at_50%_45%,rgba(6,182,212,0.16),rgba(2,6,23,0.96)_62%)] gap-3.5 pointer-events-none px-4 text-center">
          <div className="relative w-16 h-16 flex items-center justify-center">
            <div aria-hidden="true" className="absolute inset-0 rounded-full border-2 border-cyan-500/20" />
            <div aria-hidden="true" className="geo-orbit-spin absolute inset-0 rounded-full border-2 border-transparent border-t-cyan-300 border-r-emerald-300" />
            <div aria-hidden="true" className="geo-orbit-spin-reverse absolute inset-2.5 rounded-full border border-dashed border-cyan-400/55" />
            <span className="text-lg leading-none" aria-hidden="true">🌐</span>
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-black text-cyan-100 tracking-wide">
              Carregando Street View 360° real...
            </p>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/85 border border-emerald-400/35 text-[10px] font-black text-emerald-200 shadow-lg">
              <span aria-hidden="true">⏱️</span>
              <span>{clockPausedLabel || 'Relógio pausado até carregar'}</span>
            </div>
          </div>
        </div>
      )}

      {/* Night darkness & vignette are handled cleanly by the canvas filter + GeoEventAtmosphereLayer */}

      {/* Fragmented event glass mosaic overlay */}
      {isFragmented && (
        <div className="pointer-events-none absolute inset-0 grid grid-cols-4 grid-rows-3 gap-px p-px">
          {Array.from({ length: 12 }).map((_, idx) => {
            const rank = revealOrder.indexOf(idx)
            const open = rank < revealedBlocks
            return (
              <div
                key={idx}
                className={`rounded-lg transition-all duration-700 ease-out flex items-center justify-center ${
                  open
                    ? 'bg-transparent border border-transparent scale-95 opacity-0'
                    : 'bg-slate-950/92 border border-orange-400/25 backdrop-blur-xl opacity-100 scale-100 shadow-[inset_0_0_24px_rgba(251,146,60,0.08)]'
                }`}
              >
                {!open && (
                  <span className="text-orange-300/60 text-xs font-mono font-black">
                    #{idx + 1}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Ultra-Modern Animated 360° Top Compass HUD */}
      {!isRevealed && !show2dFallback && (
        <GeoTopCompass
          ref={compassRef}
          initialHeadingDeg={headingDeg || 0}
          neighbors={visibleNeighbors}
          sunAzimuthDeg={sunAzimuthDeg}
          onSnapToNorth={snapToNorth}
          topClassName={compassTopClass}
        />
      )}

      {/* 360° Perspective Ground Navigation Rose (Front, Sides, Diagonals & Back) */}
      {graphEnabled && !loading && !isRevealed && !show2dFallback && (
        <div
          aria-label="Navegação na rua 360°"
          className="pointer-events-none absolute inset-x-0 bottom-[calc(var(--geo-hud-bottom,14px)+58px)] sm:bottom-12 z-10 h-28 sm:h-36 flex items-center justify-center"
        >
          <div className="relative w-[240px] sm:w-[340px] max-w-[96vw] h-full flex items-center justify-center">
            {/* Subtle radial compass guide ring on the ground plane */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[156px] sm:w-[238px] h-[60px] sm:h-[92px] rounded-[100%] border border-white/15 bg-slate-950/20 backdrop-blur-[1px]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-cyan-300/60 shadow-[0_0_10px_rgba(34,211,238,0.65)]"
            />

            {visibleNeighbors.map((edge) => {
              const isPending = pendingNodeId === edge.to
              return (
                <button
                  key={`${activeNodeId}-${edge.to}`}
                  ref={el => {
                    if (el) arrowBtnMapRef.current.set(edge.to, el)
                    else arrowBtnMapRef.current.delete(edge.to)
                  }}
                  type="button"
                  onPointerDown={e => e.stopPropagation()}
                  onClick={e => {
                    e.stopPropagation()
                    void stepToNode(edge.to)
                  }}
                  title={`Andar ${edge.distanceM}m (${edge.kind === 'turn' ? 'virar para a rua ao lado' : 'seguir pela rua'})`}
                  aria-label={`Andar ${edge.distanceM} metros`}
                  style={{ left: '50%', top: '50%', opacity: 0, pointerEvents: 'none' }}
                  className="group absolute w-10 h-10 sm:w-12 sm:h-12 rounded-full border-2 backdrop-blur-md flex flex-col items-center justify-center shadow-[0_8px_24px_rgba(2,6,23,0.68)] transition-colors cursor-pointer bg-slate-950/65 hover:bg-emerald-500/45 border-white/80 hover:border-emerald-200 data-[dir=side]:bg-cyan-950/70 data-[dir=side]:border-cyan-300/85 data-[dir=side]:hover:bg-cyan-500/50 data-[dir=back]:bg-amber-950/70 data-[dir=back]:border-amber-300/80 data-[dir=back]:hover:bg-amber-500/45"
                >
                  <span className="inline-flex items-center justify-center">
                    {isPending ? (
                      <Loader2 size={17} className="animate-spin text-white" />
                    ) : (
                      <ChevronUp size={21} className="text-white drop-shadow" />
                    )}
                  </span>
                  <span className="opacity-95 group-hover:opacity-100 absolute -bottom-4 px-1.5 py-[1px] rounded-full bg-slate-950/88 border border-white/15 text-[8.5px] font-black text-white tabular-nums whitespace-nowrap pointer-events-none">
                    {edge.distanceM}m
                  </span>
                </button>
              )
            })}

            {/* History back button only shown when no graph neighbor sits in rear sector */}
            <button
              ref={backBtnRef}
              type="button"
              onPointerDown={e => e.stopPropagation()}
              onClick={e => {
                e.stopPropagation()
                const target = e.currentTarget.dataset.targetNode
                if (target) void stepToNode(target, { isUndo: true })
              }}
              style={{ opacity: 0, pointerEvents: 'none' }}
              title="Voltar para o ponto anterior (S / ↓)"
              aria-label="Voltar para trás na rua"
              className="absolute bottom-1 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-slate-950/80 hover:bg-cyan-500/35 border border-white/30 text-white text-[10px] font-black inline-flex items-center gap-1 backdrop-blur-md shadow-xl cursor-pointer transition-colors"
            >
              <ArrowDown size={12} />
              <span>Voltar</span>
            </button>
          </div>
        </div>
      )}

      {/* Top-Left 360° Verification Badge */}
      {show2dFallback ? null : !hideTopBadge ? (
        <div className="absolute top-16 left-3 z-10 flex flex-wrap items-center gap-1.5 pointer-events-none">
          <span className="px-2.5 py-1 rounded-full bg-slate-950/82 border border-cyan-400/50 text-cyan-200 text-[10px] font-black inline-flex items-center gap-1.5 backdrop-blur-md shadow-lg">
            <ShieldCheck size={11} /> Street View 360° • {sourceProvider === 'mapillary' ? 'Mapillary' : 'Panoramax'}
            {qualityState === 'hd' ? (
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 text-[9px] leading-none">
                {imageQuality === 'ultra' ? 'Ultra' : 'HD'}
              </span>
            ) : qualityState === 'upgrading' ? (
              <span className="px-1.5 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[9px] leading-none animate-pulse">
                HD…
              </span>
            ) : imageQuality === 'eco' ? (
              <span className="px-1.5 py-0.5 rounded-md bg-slate-500/25 border border-slate-400/40 text-slate-300 text-[9px] leading-none">
                SD
              </span>
            ) : null}
          </span>
          <span className="hidden sm:inline-flex px-2 py-1 rounded-full bg-slate-950/75 border border-white/10 text-slate-300 text-[10px] font-bold backdrop-blur-md">
            {allowStreetWalk ? 'Arraste para girar • Clique na rua para andar' : 'Arraste para girar 360° (Fixo)'}
          </span>
          {superZoomUnlocked && (
            <span className="px-2.5 py-1 rounded-full bg-violet-600/85 border border-violet-300/60 text-white text-[10px] font-black shadow-lg">
              🔭 Lupa 4.5× Ativa
            </span>
          )}
          {isFragmented && (
            <span className="px-2.5 py-1 rounded-full bg-orange-950/88 border border-orange-400/55 text-orange-200 text-[10px] font-black tabular-nums backdrop-blur-md shadow-lg">
              🧩 {revealedBlocks}/12 blocos revelados
            </span>
          )}
        </div>
      ) : (superZoomUnlocked || isFragmented) ? (
        <div className="absolute top-[var(--geo-below-compass-top,162px)] left-1/2 -translate-x-1/2 z-10 flex flex-wrap items-center justify-center gap-1.5 pointer-events-none">
          {superZoomUnlocked && (
            <span className="px-2.5 py-1 rounded-full bg-violet-600/85 border border-violet-300/60 text-white text-[10px] font-black shadow-lg">
              🔭 Lupa 4.5× Ativa
            </span>
          )}
          {isFragmented && (
            <span className="px-2.5 py-1 rounded-full bg-orange-950/88 border border-orange-400/55 text-orange-200 text-[10px] font-black tabular-nums backdrop-blur-md shadow-lg">
              🧩 {revealedBlocks}/12 blocos revelados
            </span>
          )}
        </div>
      ) : null}

      {/* Super Zoom discrete optical reticle */}
      {superZoomUnlocked && !isRevealed && !show2dFallback && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center z-[8]">
          <div className="w-28 h-28 rounded-full border border-violet-300/35" />
          <div className="w-2 h-2 rounded-full border border-violet-300/65 absolute" />
        </div>
      )}

      {/* Bottom-Left Controls: Zoom + Instant Walk Actions (hidden while locked to spectator POV or 2D fallback) */}
      {!spectatorFollowLocked && !show2dFallback && (
      <div
        style={{ bottom: 'var(--geo-hud-bottom, max(0.875rem, env(safe-area-inset-bottom, 0px)))' }}
        onPointerDown={e => e.stopPropagation()}
        onDoubleClick={e => e.stopPropagation()}
        className="absolute left-3 sm:left-4 z-20 h-11 sm:h-10 flex items-center gap-1 sm:gap-1.5 bg-slate-950/85 border border-white/15 rounded-2xl p-1 backdrop-blur-md shadow-xl"
      >
        <button
          type="button"
          onClick={() => adjustFov(10)}
          className="w-8 h-8 sm:w-7 sm:h-7 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          aria-label="Afastar visão"
        >
          <Minus size={13} />
        </button>
        <span className="text-[10px] font-black text-slate-200 w-9 text-center tabular-nums">
          {(74 / Math.max(20, fovUi)).toFixed(1)}×
        </span>
        <button
          type="button"
          onClick={() => adjustFov(-10)}
          className="w-8 h-8 sm:w-7 sm:h-7 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          aria-label="Aproximar visão"
        >
          <Plus size={13} />
        </button>
        <button
          type="button"
          onClick={() => {
            if (yawAnimRafRef.current) {
              cancelAnimationFrame(yawAnimRafRef.current)
              yawAnimRafRef.current = 0
            }
            yawRef.current = 0
            pitchRef.current = 0
            fovRef.current = 74
            targetFovRef.current = 74
            baseFovRef.current = 74
            setFovUi(74)
            sceneTexRef.current.scheduleRender()
            emitLocalPov(true)
          }}
          className="w-8 h-8 sm:w-7 sm:h-7 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          aria-label="Resetar ângulo"
        >
          <RotateCcw size={12} />
        </button>

        {!allowStreetWalk && (
          <>
            <div className="w-px h-5 bg-white/15 mx-0.5" />
            <span
              className="px-2 py-1 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-200 text-[10px] font-black inline-flex items-center gap-1"
              title="Modo Fixo (No Move) — apenas girar 360°"
            >
              <Lock size={11} />
              <span className="hidden sm:inline">Fixo</span>
            </span>
          </>
        )}

        {allowStreetWalk && streetGraph && Object.keys(streetGraph.nodes).length > 1 && (
          <>
            <div className="w-px h-5 bg-white/15 mx-0.5" />
            {walkHistory.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const prevId = walkHistoryRef.current[walkHistoryRef.current.length - 1]
                  if (prevId) void stepToNode(prevId, { isUndo: true })
                }}
                title="Desfazer passo (Z)"
                aria-label="Desfazer último passo"
                className="w-8 h-8 sm:w-7 sm:h-7 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 flex items-center justify-center cursor-pointer"
              >
                <Undo2 size={13} />
              </button>
            )}
            {activeNodeId !== streetGraph.rootNodeId && (
              <button
                type="button"
                onClick={() => void stepToNode(streetGraph.rootNodeId, { isReset: true })}
                title="Voltar ao ponto inicial (R)"
                aria-label="Voltar ao início"
                className="w-8 h-8 sm:w-7 sm:h-7 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 flex items-center justify-center cursor-pointer"
              >
                <Flag size={12} />
              </button>
            )}
            <span
              className="px-2 py-1 rounded-xl bg-white/[0.06] text-emerald-200 text-[10px] font-black inline-flex items-center gap-1 tabular-nums"
              title="Distância percorrida nesta rodada (caminhada ilimitada)"
            >
              <Footprints size={11} className="text-emerald-300" />
              <span>{distanceWalkedM >= 1000 ? `${(distanceWalkedM / 1000).toFixed(1)}km` : `${distanceWalkedM}m`}</span>
              {expandingGraph && <Loader2 size={10} className="animate-spin text-cyan-300" />}
            </span>
          </>
        )}

        {allowStreetWalk && (!streetGraph || Object.keys(streetGraph.nodes).length <= 1) && (loadingStreetGraph || (onStep && (hasPrevStep || hasNextStep))) && (
          <>
            <div className="w-px h-5 bg-white/15 mx-0.5" />
            {loadingStreetGraph && (
              <span
                className="w-7 h-7 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-200 flex items-center justify-center"
                title="Carregando pontos da rua..."
                aria-label="Carregando pontos da rua"
              >
                <Loader2 size={12} className="animate-spin" />
              </span>
            )}
            {onStep && (hasPrevStep || hasNextStep) && (
              <>
                <button
                  type="button"
                  disabled={!hasPrevStep || stepping || stepIndex >= maxSteps}
                  onClick={() => onStep('prev')}
                  title="Voltar na rua (S / ↓)"
                  className="w-8 h-8 sm:w-7 sm:h-7 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 disabled:opacity-35 text-cyan-200 flex items-center justify-center cursor-pointer"
                  aria-label="Voltar na rua"
                >
                  {stepping ? <Loader2 size={12} className="animate-spin" /> : <ArrowDown size={13} />}
                </button>
                <button
                  type="button"
                  disabled={!hasNextStep || stepping || stepIndex >= maxSteps}
                  onClick={() => onStep('next')}
                  title="Avançar na rua (W / ↑)"
                  className="w-8 h-8 sm:w-7 sm:h-7 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 disabled:opacity-35 text-emerald-200 flex items-center justify-center cursor-pointer"
                  aria-label="Avançar na rua"
                >
                  {stepping ? <Loader2 size={12} className="animate-spin" /> : <ArrowUp size={13} />}
                </button>
              </>
            )}
          </>
        )}
      </div>
      )}

      {show2dFallback && (
        <GeoDestinationStage
          mediaToken={mediaToken}
          hasSecondaryImage={false}
          hasHistoricalImage={false}
          historicalYear={null}
          eventId={eventId}
          isMysteryZoom={false}
          isHistoricalMode={false}
          isAerialMode={false}
          superZoomUnlocked={superZoomUnlocked}
          isRevealed={isRevealed}
          fullBleed
          hideBottomHint
          elapsedRatio={elapsedRatio}
          imageQuality={imageQuality}
          allowFallback
          onZoomChange={onZoomChange}
          onReady={onReady}
          hideTopBadge={hideTopBadge}
          compassTopClass={compassTopClass}
          clockPausedLabel={clockPausedLabel}
          className="absolute inset-0 z-30 w-full h-full"
        />
      )}
    </div>
  )
})

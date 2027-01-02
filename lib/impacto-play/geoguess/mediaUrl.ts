import type { GeoImageQuality } from './types'

export function buildGeoPanoramaSdUrl(token: string, opts?: { retry?: number }): string {
  const retryParam = opts?.retry ? `&retry=${opts.retry}` : ''
  return `/api/impacto-play/geoguess/media?t=${encodeURIComponent(token)}&slot=primary&v=2${retryParam}`
}

export function buildGeoPanoramaHdUrl(
  token: string,
  quality: GeoImageQuality,
  opts?: { strict?: boolean }
): string {
  const maxW = quality === 'ultra' ? 6144 : 5760
  const strictParam = opts?.strict ? '&strict=1' : ''
  return `/api/impacto-play/geoguess/media?t=${encodeURIComponent(token)}&slot=primary&quality=hd${strictParam}&maxW=${maxW}&v=2`
}

export function buildGeoPanoramaTileUrl(token: string, col: number, row: number): string {
  return `/api/impacto-play/geoguess/media?t=${encodeURIComponent(token)}&slot=primary&tileCol=${col}&tileRow=${row}&v=2`
}

/**
 * Single source of truth for preload URLs so room preloads ALWAYS hit
 * clientMediaCache (`panoBlobCache`) and the browser HTTP cache when
 * GeoPanorama360Stage or GeoDestinationStage mounts.
 */
export function buildGeoPreloadUrl(
  token: string,
  opts: {
    isPanorama360: boolean
    isHistoricalMode?: boolean
    hasHistoricalImage?: boolean
    isMysteryZoom?: boolean
    imageQuality: GeoImageQuality
    hasTileGrid?: boolean
  }
): { url: string; mode: 'pano' | 'img' } {
  const isHist = Boolean(opts.isHistoricalMode && opts.hasHistoricalImage)
  const isPano = Boolean(opts.isPanorama360 && !isHist && !opts.isMysteryZoom)

  if (isPano) {
    if (opts.imageQuality === 'ultra' && !opts.hasTileGrid) {
      return {
        url: buildGeoPanoramaHdUrl(token, 'ultra', { strict: false }),
        mode: 'pano',
      }
    }
    return {
      url: buildGeoPanoramaSdUrl(token),
      mode: 'pano',
    }
  }

  const slot = isHist ? 'historical' : 'primary'
  const qualityParam = slot === 'primary' && opts.imageQuality !== 'eco' ? '&quality=hd' : ''
  return {
    url: `/api/impacto-play/geoguess/media?t=${encodeURIComponent(token)}&slot=${slot}${qualityParam}`,
    mode: 'img',
  }
}

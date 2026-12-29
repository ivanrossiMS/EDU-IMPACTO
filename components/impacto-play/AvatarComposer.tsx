'use client'

import React, { useRef, useState } from 'react'
import {
  motion,
  AnimatePresence,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion'
import { cn } from '@/lib/utils'
import { PassiveAvatarCrestDock } from '@/components/impacto-play/PassivePowerBadges'
import type { PassivePowerId } from '@/lib/impacto-play/passivePowers'

export interface AvatarPreviewTransform {
  target: 'avatar' | 'background' | 'border' | 'sticker'
  zoom: number
  offsetX: number
  offsetY: number
}

interface AvatarComposerProps {
  avatarUrl?: string | null
  backgroundUrl?: string | null
  borderUrl?: string | null
  stickerUrls?: string[]
  maxStickers?: number
  passivePowerIds?: PassivePowerId[]
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl'
  className?: string
  animate?: boolean
  isFloating?: boolean
  interactiveGlow?: boolean
  previewTransform?: AvatarPreviewTransform
}

const STICKER_SIZE_CLASSES = {
  xs: 'w-4 h-4',
  sm: 'w-6 h-6',
  md: 'w-10 h-10',
  lg: 'w-14 h-14',
  xl: 'w-[74px] h-[74px]',
  '2xl': 'w-20 h-20 sm:w-24 sm:h-24',
} as const

const STICKER_POSITIONS: Array<React.CSSProperties> = [
  { bottom: '4%', right: '4%' },
  { bottom: '4%', left: '4%' },
  { top: '4%', right: '4%' },
  { top: '36%', right: '3%' },
  { top: '36%', left: '3%' },
  { bottom: '4%', left: '38%' },
  { top: '4%', left: '38%' },
  { top: '4%', left: '4%' },
]

const SIZE_CLASSES = {
  xs: 'w-10 h-10 rounded-xl',
  sm: 'w-14 h-14 rounded-2xl',
  md: 'w-24 h-24 rounded-3xl',
  lg: 'w-36 h-36 rounded-[2rem] border-2 border-white/25',
  xl: 'w-48 h-48 rounded-[2.5rem] border-4 border-white/30',
  '2xl': 'w-52 h-52 sm:w-60 sm:h-60 rounded-[2.75rem] border-4 border-white/30',
} as const

interface InteractiveAvatarCardProps {
  isFloating: boolean
  sizeClass: string
  className?: string
  children: (glareLayer: React.ReactNode) => React.ReactNode
}

const InteractiveAvatarCard: React.FC<InteractiveAvatarCardProps> = ({
  isFloating,
  sizeClass,
  className,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const [hovered, setHovered] = useState(false)

  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const glareX = useMotionValue(50)
  const glareY = useMotionValue(35)

  const mouseXSpring = useSpring(x, { stiffness: 260, damping: 24 })
  const mouseYSpring = useSpring(y, { stiffness: 260, damping: 24 })
  const rotateX = useTransform(mouseYSpring, [-0.5, 0.5], ['11deg', '-11deg'])
  const rotateY = useTransform(mouseXSpring, [-0.5, 0.5], ['-11deg', '11deg'])
  const glareBackground = useMotionTemplate`radial-gradient(circle at ${glareX}% ${glareY}%, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.06) 35%, transparent 68%)`

  const handleMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const nx = (event.clientX - rect.left) / rect.width
    const ny = (event.clientY - rect.top) / rect.height
    x.set(nx - 0.5)
    y.set(ny - 0.5)
    glareX.set(Math.round(nx * 100))
    glareY.set(Math.round(ny * 100))
  }

  const handleMouseEnter = () => {
    setHovered(true)
  }

  const handleMouseLeave = () => {
    x.set(0)
    y.set(0)
    glareX.set(50)
    glareY.set(35)
    setHovered(false)
  }

  const glareLayer = (
    <motion.div
      aria-hidden="true"
      className="absolute inset-0 z-30 pointer-events-none transition-opacity duration-300"
      style={{
        background: glareBackground,
        opacity: hovered ? 1 : 0,
      }}
    />
  )

  return (
    <div className="relative inline-flex items-center justify-center" style={{ perspective: '950px' }}>
      <motion.div
        ref={containerRef}
        onMouseMove={handleMouseMove}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        animate={
          isFloating
            ? {
                y: [0, -8, 0],
                rotateZ: [-1.2, 1.2, -1.2],
              }
            : undefined
        }
        transition={
          isFloating
            ? {
                y: { duration: 3.2, repeat: Infinity, ease: 'easeInOut' },
                rotateZ: { duration: 5.2, repeat: Infinity, ease: 'easeInOut' },
              }
            : undefined
        }
        style={{
          rotateX,
          rotateY,
          transformStyle: 'preserve-3d',
        }}
        className={cn(
          'relative shadow-xl bg-gradient-to-br from-indigo-950/90 via-slate-900 to-purple-950/90 ring-1 ring-white/15 shrink-0',
          sizeClass,
          className
        )}
      >
        {children(glareLayer)}
      </motion.div>
    </div>
  )
}

export const AvatarComposer: React.FC<AvatarComposerProps> = React.memo(({
  avatarUrl,
  backgroundUrl,
  borderUrl,
  stickerUrls = [],
  maxStickers,
  passivePowerIds = [],
  size = 'md',
  className,
  animate = true,
  isFloating = false,
  interactiveGlow = false,
  previewTransform,
}) => {
  const getLayerTransformStyle = (layer: AvatarPreviewTransform['target']): React.CSSProperties | undefined => {
    if (!previewTransform || previewTransform.target !== layer) return undefined
    const { zoom, offsetX, offsetY } = previewTransform
    if (Math.abs(zoom - 1) <= 0.005 && Math.abs(offsetX) <= 0.1 && Math.abs(offsetY) <= 0.1) {
      return undefined
    }
    return {
      transform: `translate(${offsetX}%, ${offsetY}%) scale(${zoom})`,
      transformOrigin: 'center center',
    }
  }
  const reducedMotion = useReducedMotion()
  const canAnimate = animate && !reducedMotion

  const rawAvatar = avatarUrl || '/play/avatars/default-impacto.png'
  const bustLocalPng = (url: string) =>
    url.startsWith('/play/avatars/') && url.endsWith('.png') && !url.includes('?') ? `${url}?v=2` : url
  const resolvedAvatar = bustLocalPng(rawAvatar)
  const stickerCap =
    typeof maxStickers === 'number' && Number.isFinite(maxStickers)
      ? Math.max(0, Math.min(STICKER_POSITIONS.length, Math.round(maxStickers)))
      : STICKER_POSITIONS.length
  const visibleStickers = stickerCap <= 0 ? [] : Array.from(new Set(stickerUrls)).slice(-stickerCap)
  const sizeClass = SIZE_CLASSES[size]

  const renderInner = (glareLayer: React.ReactNode = null) => (
    <>
      <div className="relative w-full h-full overflow-hidden rounded-[inherit] flex items-center justify-center">
        {canAnimate ? (
          <>
            <AnimatePresence mode="wait" initial={false}>
              {backgroundUrl && (
                <motion.img
                  key={backgroundUrl}
                  initial={{ opacity: 0, scale: 1.05 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.28 }}
                  src={backgroundUrl}
                  alt="Fundo"
                  className="absolute inset-0 w-full h-full object-cover"
                  style={getLayerTransformStyle('background')}
                />
              )}
            </AnimatePresence>

            <AnimatePresence mode="wait" initial={false}>
              <motion.img
                key={resolvedAvatar}
                initial={{ opacity: 0, scale: 0.92, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                src={resolvedAvatar}
                alt="Capivara Avatar"
                onError={e => {
                  ;(e.target as HTMLImageElement).src = '/play/avatars/default-impacto.png'
                }}
                className={cn(
                  'relative z-10 object-contain pointer-events-none drop-shadow-[0_12px_18px_rgba(0,0,0,0.52)]',
                  size === 'xl' || size === '2xl' ? 'w-[90%] h-[90%]' : 'w-[86%] h-[86%]'
                )}
                style={getLayerTransformStyle('avatar')}
              />
            </AnimatePresence>

            <AnimatePresence mode="wait" initial={false}>
              {borderUrl && (
                <motion.img
                  key={borderUrl}
                  initial={{ opacity: 0, scale: 1.04 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.22 }}
                  src={borderUrl}
                  alt="Borda"
                  className="absolute inset-0 z-20 w-full h-full object-contain pointer-events-none"
                  style={getLayerTransformStyle('border')}
                />
              )}
            </AnimatePresence>

            {visibleStickers.map((url, idx) => (
              <motion.img
                key={url}
                initial={{ scale: 0.5, opacity: 0, rotate: -14 }}
                animate={{ scale: 1, opacity: 1, rotate: idx === 1 ? -8 : idx === 2 ? 10 : 6 }}
                transition={{ type: 'spring', stiffness: 380, damping: 20 }}
                src={bustLocalPng(url)}
                alt=""
                className={cn(
                  'absolute z-30 object-contain pointer-events-none drop-shadow-[0_4px_8px_rgba(0,0,0,0.65)]',
                  STICKER_SIZE_CLASSES[size]
                )}
                style={{
                  ...STICKER_POSITIONS[idx % STICKER_POSITIONS.length],
                  ...getLayerTransformStyle('sticker'),
                }}
              />
            ))}
          </>
        ) : (
          <>
            {backgroundUrl && (
              <img
                src={backgroundUrl}
                alt="Fundo"
                className="absolute inset-0 w-full h-full object-cover"
                style={getLayerTransformStyle('background')}
              />
            )}

            <img
              src={resolvedAvatar}
              alt="Capivara Avatar"
              onError={e => {
                ;(e.target as HTMLImageElement).src = '/play/avatars/default-impacto.png'
              }}
              className={cn(
                'relative z-10 object-contain pointer-events-none',
                size === 'xs' || size === 'sm' ? '' : 'drop-shadow-[0_12px_18px_rgba(0,0,0,0.52)]',
                size === 'xl' || size === '2xl' ? 'w-[90%] h-[90%]' : 'w-[86%] h-[86%]'
              )}
              style={getLayerTransformStyle('avatar')}
            />

            {borderUrl && (
              <img
                src={borderUrl}
                alt="Borda"
                className="absolute inset-0 z-20 w-full h-full object-contain pointer-events-none"
                style={getLayerTransformStyle('border')}
              />
            )}

            {visibleStickers.map((url, idx) => (
              <img
                key={url}
                src={bustLocalPng(url)}
                alt=""
                className={cn(
                  'absolute z-30 object-contain pointer-events-none',
                  STICKER_SIZE_CLASSES[size]
                )}
                style={{
                  ...STICKER_POSITIONS[idx % STICKER_POSITIONS.length],
                  transform: `rotate(${idx === 1 ? -8 : idx === 2 ? 10 : 6}deg)`,
                  ...getLayerTransformStyle('sticker'),
                }}
              />
            ))}
          </>
        )}

        {glareLayer}
      </div>

      {passivePowerIds.length > 0 && (
        <PassiveAvatarCrestDock passivePowerIds={passivePowerIds} size={size} />
      )}
    </>
  )

  if (canAnimate && interactiveGlow) {
    return (
      <InteractiveAvatarCard isFloating={isFloating} sizeClass={sizeClass} className={className}>
        {glareLayer => renderInner(glareLayer)}
      </InteractiveAvatarCard>
    )
  }

  if (canAnimate && isFloating) {
    return (
      <div className="relative inline-flex items-center justify-center">
        <motion.div
          animate={{ y: [0, -8, 0], rotateZ: [-1.2, 1.2, -1.2] }}
          transition={{
            y: { duration: 3.2, repeat: Infinity, ease: 'easeInOut' },
            rotateZ: { duration: 5.2, repeat: Infinity, ease: 'easeInOut' },
          }}
          className={cn(
            'relative shadow-xl bg-gradient-to-br from-indigo-950/90 via-slate-900 to-purple-950/90 ring-1 ring-white/15 shrink-0',
            sizeClass,
            className
          )}
        >
          {renderInner()}
        </motion.div>
      </div>
    )
  }

  return (
    <div className="relative inline-flex items-center justify-center">
      <div
        className={cn(
          'relative shadow-xl bg-gradient-to-br from-indigo-950/90 via-slate-900 to-purple-950/90 ring-1 ring-white/15 shrink-0',
          sizeClass,
          className
        )}
      >
        {renderInner()}
      </div>
    </div>
  )
})

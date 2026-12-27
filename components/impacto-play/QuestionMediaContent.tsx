'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import { X, ZoomIn } from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { parseQuestionTextAndImages } from '@/lib/impacto-play/questionMedia'
import type { PlayOptionClient } from '@/lib/impacto-play/types'

const apiImageBlobCache = new Map<string, string>()

function ResilientQuestionImg({
  src,
  alt,
  className,
  loading,
}: {
  src: string
  alt: string
  className?: string
  loading?: 'lazy' | 'eager'
}) {
  const [resolvedSrc, setResolvedSrc] = useState<string>(() => apiImageBlobCache.get(src) || src)
  const [loadFailed, setLoadFailed] = useState(false)
  const triedApiFetchRef = useRef(false)

  useEffect(() => {
    triedApiFetchRef.current = false
    setLoadFailed(false)
    setResolvedSrc(apiImageBlobCache.get(src) || src)
  }, [src])

  const handleError = () => {
    if (!triedApiFetchRef.current && src.startsWith('/api/')) {
      triedApiFetchRef.current = true
      const cached = apiImageBlobCache.get(src)
      if (cached) {
        setResolvedSrc(cached)
        return
      }
      void apiFetch(src)
        .then(async res => {
          if (!res.ok) {
            setLoadFailed(true)
            return
          }
          const blob = await res.blob()
          const objUrl = URL.createObjectURL(blob)
          apiImageBlobCache.set(src, objUrl)
          setResolvedSrc(objUrl)
        })
        .catch(() => {
          setLoadFailed(true)
        })
      return
    }
    setLoadFailed(true)
  }

  if (loadFailed) {
    return (
      <span className="inline-flex items-center px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg">
        Imagem indisponível
      </span>
    )
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading={loading}
      onError={handleError}
      className={className}
    />
  )
}

export type QuestionMediaVariant = 'preview' | 'compact' | 'room-host' | 'room-player'

interface QuestionStemWithImagesProps {
  questionText: string
  questionImages?: string[]
  variant?: QuestionMediaVariant
  centered?: boolean
  textClassName?: string
  className?: string
}

const VARIANT_IMAGE_BOX: Record<QuestionMediaVariant, string> = {
  compact: 'max-h-24',
  preview: 'max-h-52',
  'room-player': 'max-h-[34dvh]',
  'room-host': 'max-h-[38dvh]',
}

export function QuestionStemWithImages({
  questionText,
  questionImages,
  variant = 'room-player',
  centered = false,
  textClassName = 'text-base font-bold text-white leading-snug',
  className = '',
}: QuestionStemWithImagesProps) {
  const parts = parseQuestionTextAndImages(questionText, questionImages)
  const [zoomedSrc, setZoomedSrc] = useState<string | null>(null)
  const [zoomedLabel, setZoomedLabel] = useState<string>('Imagem da questão')
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const titleId = useId()

  useEffect(() => {
    const dlg = dialogRef.current
    if (!dlg) return
    if (zoomedSrc && !dlg.open) {
      dlg.showModal()
    } else if (!zoomedSrc && dlg.open) {
      dlg.close()
    }
  }, [zoomedSrc])

  // Safari fallback for closedby="any" (pointerdown + pointerup outside modal box)
  useEffect(() => {
    const dlg = dialogRef.current
    if (!dlg || typeof HTMLDialogElement === 'undefined') return
    if ('closedBy' in HTMLDialogElement.prototype) return

    const isOutside = (e: PointerEvent) => {
      const r = dlg.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }

    let pressedOutside = false
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e)
    }
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        setZoomedSrc(null)
      }
      pressedOutside = false
    }

    dlg.addEventListener('pointerdown', onDown)
    dlg.addEventListener('pointerup', onUp)
    return () => {
      dlg.removeEventListener('pointerdown', onDown)
      dlg.removeEventListener('pointerup', onUp)
    }
  }, [])

  const imgBoxClass = VARIANT_IMAGE_BOX[variant]
  const isCompact = variant === 'compact'

  return (
    <div className={`space-y-3 ${centered ? 'text-center' : ''} ${className}`}>
      {parts.map((part, idx) => {
        if (part.type === 'text') {
          return (
            <p key={`txt-${idx}`} className={textClassName}>
              {part.content}
            </p>
          )
        }

        return (
          <div
            key={`img-${part.index}-${idx}`}
            className={`flex ${centered ? 'justify-center' : 'justify-start'}`}
          >
            <button
              type="button"
              onClick={e => {
                e.preventDefault()
                e.stopPropagation()
                setZoomedLabel(`Imagem ${part.index + 1} da questão`)
                setZoomedSrc(part.url)
              }}
              aria-label={`Ampliar imagem ${part.index + 1} da questão`}
              className={`group relative inline-flex items-center justify-center rounded-2xl bg-white border border-white/25 shadow-lg overflow-hidden cursor-zoom-in transition-transform hover:scale-[1.01] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                isCompact ? 'p-1.5' : 'p-2.5 sm:p-3 max-w-full'
              }`}
            >
              <ResilientQuestionImg
                src={part.url}
                alt={`Imagem ${part.index + 1} da questão`}
                loading="lazy"
                className={`${imgBoxClass} w-auto max-w-full object-contain rounded-lg select-none`}
              />
              {!isCompact && (
                <span className="pointer-events-none absolute bottom-2 right-2 px-2 py-1 rounded-lg bg-slate-900/80 text-white text-[10px] font-bold inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">
                  <ZoomIn size={11} /> Ampliar
                </span>
              )}
            </button>
          </div>
        )
      })}

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        {...({ closedby: 'any' } as any)}
        onClose={() => setZoomedSrc(null)}
        onCancel={() => setZoomedSrc(null)}
        className="play-dialog w-full max-w-4xl"
      >
        <div className="play-card rounded-3xl p-4 sm:p-6 space-y-4 border border-white/20 shadow-2xl">
          <div className="flex items-center justify-between gap-3">
            <h1 id={titleId} className="text-sm sm:text-base font-black text-white">
              {zoomedLabel}
            </h1>
            <button
              type="button"
              autoFocus
              onClick={() => setZoomedSrc(null)}
              aria-label="Fechar visualização ampliada"
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
          {zoomedSrc && (
            <div className="rounded-2xl bg-white p-3 sm:p-4 flex items-center justify-center max-h-[78dvh] overflow-auto">
              <ResilientQuestionImg
                src={zoomedSrc}
                alt={zoomedLabel}
                className="max-h-[72dvh] w-auto max-w-full object-contain rounded-lg"
              />
            </div>
          )}
        </div>
      </dialog>
    </div>
  )
}

interface QuestionOptionContentProps {
  opt: Pick<PlayOptionClient, 'text' | 'imageUrl'>
  textClassName?: string
  imageClassName?: string
}

export function QuestionOptionContent({
  opt,
  textClassName = 'text-sm sm:text-base leading-snug',
  imageClassName = 'max-h-28',
}: QuestionOptionContentProps) {
  return (
    <div className="flex flex-col gap-2 min-w-0 flex-1">
      {opt.imageUrl && (
        <div className="inline-flex self-start rounded-xl bg-white p-1.5 shadow-sm border border-white/25 max-w-full">
          <ResilientQuestionImg
            src={opt.imageUrl}
            alt={opt.text ? `Imagem da alternativa: ${opt.text}` : 'Imagem da alternativa'}
            loading="lazy"
            className={`${imageClassName} w-auto max-w-full object-contain rounded-md select-none`}
          />
        </div>
      )}
      {opt.text && <span className={textClassName}>{opt.text}</span>}
    </div>
  )
}

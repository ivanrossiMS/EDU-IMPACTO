'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Coins,
  Eye,
  EyeOff,
  ImagePlus,
  Images,
  Link2,
  Loader2,
  Sparkles,
  Star,
  Upload,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { uploadFileToSupabase } from '@/lib/upload/uploadClient'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import {
  ShopImageAdjuster,
  DEFAULT_IMAGE_TRANSFORM,
  isImageTransformModified,
  renderAdjustedImageToFile,
  type ImageTransformState,
} from './ShopImageAdjuster'
import {
  RARITY_META,
  bustLocalAsset,
  type AvatarCatalogItem,
  type AvatarItemType,
  type AvatarRarity,
} from '@/lib/impacto-play/avatarStudioMeta'
import { applyShopPriceMultiplier } from '@/lib/impacto-play/playConfig'
import { cn } from '@/lib/utils'

export interface AdminShopItem extends AvatarCatalogItem {
  is_active: boolean
  effective_price_coins: number
  owned_count: number
}

export interface BuiltinShopAsset {
  type: AvatarItemType
  label: string
  url: string
}

interface ShopItemFormDialogProps {
  open: boolean
  mode: 'create' | 'edit' | 'duplicate'
  initialItem: AdminShopItem | null
  nextSortOrder: number
  shopPriceAdjustPct: number
  builtinAssets: BuiltinShopAsset[]
  saving: boolean
  onClose: () => void
  onSubmit: (payload: {
    id?: string
    name: string
    description: string
    type: AvatarItemType
    rarity: AvatarRarity
    asset_url: string
    price_coins: number
    is_free: boolean
    is_featured: boolean
    is_active: boolean
    sort_order: number
  }) => Promise<void>
}

const TYPE_OPTIONS: Array<{ id: AvatarItemType; label: string; emoji: string }> = [
  { id: 'avatar', label: 'Capivara', emoji: '🐾' },
  { id: 'background', label: 'Fundo', emoji: '🌌' },
  { id: 'border', label: 'Borda', emoji: '🖼️' },
  { id: 'sticker', label: 'Sticker', emoji: '🌟' },
]

const RARITY_OPTIONS: Array<{ id: AvatarRarity; label: string; symbol: string }> = [
  { id: 'common', label: 'Comum', symbol: '●' },
  { id: 'rare', label: 'Raro', symbol: '◆' },
  { id: 'epic', label: 'Épico', symbol: '★' },
  { id: 'legendary', label: 'Lendário', symbol: '👑' },
]

const QUICK_PRICES = [0, 80, 120, 160, 200, 280, 360, 500, 750]

export const ShopItemFormDialog: React.FC<ShopItemFormDialogProps> = ({
  open,
  mode,
  initialItem,
  nextSortOrder,
  shopPriceAdjustPct,
  builtinAssets,
  saving,
  onClose,
  onSubmit,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [type, setType] = useState<AvatarItemType>('avatar')
  const [rarity, setRarity] = useState<AvatarRarity>('common')
  const [assetUrl, setAssetUrl] = useState('/play/avatars/default-impacto.png')
  const [priceCoins, setPriceCoins] = useState(120)
  const [isFree, setIsFree] = useState(false)
  const [isFeatured, setIsFeatured] = useState(false)
  const [isActive, setIsActive] = useState(true)
  const [sortOrder, setSortOrder] = useState(nextSortOrder)

  const [imageSourceTab, setImageSourceTab] = useState<'upload' | 'gallery' | 'url'>('gallery')
  const [galleryFilter, setGalleryFilter] = useState<'matching' | 'all'>('matching')
  const [previewMode, setPreviewMode] = useState<'card' | 'stage'>('card')
  const [uploading, setUploading] = useState(false)
  const [applyingAdjustment, setApplyingAdjustment] = useState(false)
  const [imageTransform, setImageTransform] = useState<ImageTransformState>(DEFAULT_IMAGE_TRANSFORM)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    const dlg = dialogRef.current
    if (!dlg) return
    if (open && !dlg.open) {
      dlg.showModal()
    } else if (!open && dlg.open) {
      dlg.close()
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    setFormError(null)
    if (initialItem && (mode === 'edit' || mode === 'duplicate')) {
      setName(mode === 'duplicate' ? `${initialItem.name} (Cópia)`.slice(0, 60) : initialItem.name)
      setDescription(initialItem.description || '')
      setType(initialItem.type)
      setRarity(initialItem.rarity)
      setAssetUrl(initialItem.asset_url)
      setPriceCoins(initialItem.is_free ? 0 : Number(initialItem.price_coins || 0))
      setIsFree(Boolean(initialItem.is_free) || Number(initialItem.price_coins || 0) === 0)
      setIsFeatured(Boolean(initialItem.is_featured))
      setIsActive(initialItem.is_active !== false)
      setSortOrder(mode === 'duplicate' ? nextSortOrder : Number(initialItem.sort_order ?? 0))
      const isLocalBuiltin = initialItem.asset_url.startsWith('/play/avatars/')
      setImageSourceTab(isLocalBuiltin ? 'gallery' : 'url')
    } else {
      setName('')
      setDescription('')
      setType('avatar')
      setRarity('rare')
      setAssetUrl('/play/avatars/3d/capy_gamer.png')
      setPriceCoins(150)
      setIsFree(false)
      setIsFeatured(false)
      setIsActive(true)
      setSortOrder(nextSortOrder)
      setImageSourceTab('upload')
    }
    setGalleryFilter('matching')
    setPreviewMode('card')
    setImageTransform(DEFAULT_IMAGE_TRANSFORM)
    setApplyingAdjustment(false)
  }, [open, mode, initialItem, nextSortOrder])

  const filteredGalleryAssets = useMemo(() => {
    const seen = new Set<string>()
    return builtinAssets.filter(asset => {
      if (galleryFilter === 'matching' && asset.type !== type) return false
      if (seen.has(asset.url)) return false
      seen.add(asset.url)
      return true
    })
  }, [builtinAssets, galleryFilter, type])

  const effectivePrice = useMemo(() => {
    if (isFree || priceCoins <= 0) return 0
    return applyShopPriceMultiplier(priceCoins, shopPriceAdjustPct)
  }, [isFree, priceCoins, shopPriceAdjustPct])

  const rarityMeta = RARITY_META[rarity]
  const resolvedPreviewSrc = bustLocalAsset(assetUrl)

  const handleFileUpload = async (file: File | null) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('Selecione uma imagem PNG, JPG, WebP ou GIF.')
      return
    }
    if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
      toast.error('Por segurança, uploads externos aceitam PNG, JPG, WebP ou GIF. Para SVG use a Galeria do Sistema.')
      return
    }
    setUploading(true)
    try {
      const res = await uploadFileToSupabase({
        bucket: 'comunicados-midia',
        folder: 'impacto-play-loja',
        file,
        usageType: 'fixed',
      })
      if (!res.ok || !res.url) {
        throw new Error(res.error || 'Falha no upload da imagem.')
      }
      setAssetUrl(res.url)
      setImageTransform(DEFAULT_IMAGE_TRANSFORM)
      toast.success('Imagem enviada com sucesso!')
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao enviar imagem.')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = name.trim()
    const cleanUrl = assetUrl.trim()
    if (cleanName.length < 2) {
      setFormError('Informe um nome com pelo menos 2 caracteres.')
      return
    }
    if (!cleanUrl) {
      setFormError('Escolha ou envie uma imagem para o item.')
      return
    }
    setFormError(null)
    let finalAssetUrl = cleanUrl

    if (isImageTransformModified(imageTransform)) {
      setApplyingAdjustment(true)
      try {
        const adjustedFile = await renderAdjustedImageToFile({
          src: resolvedPreviewSrc,
          type,
          transform: imageTransform,
          fileNameBase: cleanName,
        })
        const uploadRes = await uploadFileToSupabase({
          bucket: 'comunicados-midia',
          folder: 'impacto-play-loja',
          file: adjustedFile,
          usageType: 'fixed',
        })
        if (!uploadRes.ok || !uploadRes.url) {
          throw new Error(uploadRes.error || 'Falha ao salvar a imagem ajustada.')
        }
        finalAssetUrl = uploadRes.url
      } catch (err: any) {
        const msg = err?.message || 'Erro ao aplicar zoom/posição na imagem.'
        setFormError(msg)
        toast.error(msg)
        setApplyingAdjustment(false)
        return
      } finally {
        setApplyingAdjustment(false)
      }
    }

    await onSubmit({
      id: mode === 'edit' && initialItem ? initialItem.id : undefined,
      name: cleanName,
      description: description.trim(),
      type,
      rarity,
      asset_url: finalAssetUrl,
      price_coins: isFree ? 0 : Math.max(0, Math.round(Number(priceCoins) || 0)),
      is_free: isFree || priceCoins <= 0,
      is_featured: isFeatured,
      is_active: isActive,
      sort_order: Math.round(Number(sortOrder) || 0),
    })
  }

  const titleText =
    mode === 'edit'
      ? `Editar Item: ${initialItem?.name || ''}`
      : mode === 'duplicate'
        ? 'Duplicar Item na Loja'
        : 'Novo Item na Loja de Capivaras'

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="shop-item-dialog-title"
      onClose={onClose}
      className="play-dialog w-full"
      style={{ maxWidth: 'min(95vw, 56rem)' }}
    >
      {open && (
        <form
          onSubmit={handleFormSubmit}
          className="play-card rounded-3xl border border-white/20 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
        >
          {/* Header */}
          <div className="px-5 sm:px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <h1 id="shop-item-dialog-title" className="text-lg sm:text-xl font-black text-white play-display truncate">
                {titleText}
              </h1>
              <p className="text-xs text-slate-300 mt-0.5">
                Configure imagem, raridade, preço em moedas e visibilidade na loja dos estudantes.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar janela"
              className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-slate-300 cursor-pointer shrink-0 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="p-5 sm:p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left 4 cols: Live Preview */}
            <div className="lg:col-span-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-slate-300">
                  Pré-visualização
                </span>
                <div className="inline-flex rounded-xl bg-slate-950/90 border border-white/12 p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('card')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer transition-colors',
                      previewMode === 'card' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
                    )}
                  >
                    Card Loja
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('stage')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer transition-colors',
                      previewMode === 'stage' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
                    )}
                  >
                    Na Capivara
                  </button>
                </div>
              </div>

              {previewMode === 'card' ? (
                <div
                  className={cn(
                    'play-card rounded-3xl p-3.5 space-y-3 border',
                    rarityMeta.cardBorderClass
                  )}
                >
                  <div
                    className={cn(
                      'relative aspect-[4/3] w-full rounded-2xl border border-white/10 flex items-center justify-center overflow-hidden',
                      type === 'background' ? 'p-0' : 'p-3'
                    )}
                    style={{ background: type === 'background' ? '#090d20' : rarityMeta.spotlightBg }}
                  >
                    <span
                      className={cn(
                        'absolute top-2 right-2 z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[9px] font-extrabold uppercase',
                        rarityMeta.pillClass
                      )}
                    >
                      <span>{rarityMeta.symbol}</span>
                      <span>{rarityMeta.label}</span>
                    </span>

                    <div className="absolute bottom-2 left-2 z-10 flex items-center gap-1">
                      {!isActive && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-500/90 text-white text-[10px] font-black">
                          Oculto
                        </span>
                      )}
                      {isFeatured && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-400/95 text-slate-950 text-[10px] font-black inline-flex items-center gap-0.5">
                          <Star size={9} fill="currentColor" /> Destaque
                        </span>
                      )}
                      {isFree && (
                        <span className="px-2 py-0.5 rounded-full bg-cyan-400/95 text-slate-950 text-[10px] font-black">
                          Grátis
                        </span>
                      )}
                    </div>

                    {resolvedPreviewSrc ? (
                      type === 'border' ? (
                        <div className="relative w-28 h-28 flex items-center justify-center">
                          <div className="w-[74%] h-[74%] rounded-2xl bg-slate-900/80 border border-white/10 flex items-center justify-center text-2xl opacity-45">
                            🐾
                          </div>
                          <img
                            src={resolvedPreviewSrc}
                            alt={name || 'Prévia'}
                            className="absolute inset-0 w-full h-full object-contain"
                            style={
                              isImageTransformModified(imageTransform)
                                ? {
                                    transform: `translate(${imageTransform.offsetX}%, ${imageTransform.offsetY}%) scale(${imageTransform.zoom})`,
                                    transformOrigin: 'center center',
                                  }
                                : undefined
                            }
                          />
                        </div>
                      ) : (
                        <img
                          src={resolvedPreviewSrc}
                          alt={name || 'Prévia'}
                          className={cn(
                            type === 'background'
                              ? 'w-full h-full object-cover'
                              : type === 'sticker'
                                ? 'w-24 h-24 object-contain drop-shadow-xl'
                                : 'w-full h-full object-contain drop-shadow-xl'
                          )}
                          style={
                            isImageTransformModified(imageTransform)
                              ? {
                                  transform: `translate(${imageTransform.offsetX}%, ${imageTransform.offsetY}%) scale(${imageTransform.zoom})`,
                                  transformOrigin: 'center center',
                                }
                              : undefined
                          }
                        />
                      )
                    ) : (
                      <span className="text-xs text-slate-400">Sem imagem</span>
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="text-sm font-black text-white leading-snug truncate">
                      {name.trim() || 'Nome do Item'}
                    </div>
                    <p className="text-xs text-slate-300 leading-snug line-clamp-2 min-h-[2rem]">
                      {description.trim() || 'Descrição exibida para o estudante na loja.'}
                    </p>
                  </div>

                  <div className="w-full py-2 px-3 rounded-xl bg-amber-500/20 border border-amber-400/45 text-amber-200 text-xs font-black flex items-center justify-center gap-1.5">
                    <Coins size={13} />
                    <span>
                      {isFree || priceCoins <= 0
                        ? 'Gratuito'
                        : shopPriceAdjustPct !== 0 && effectivePrice !== priceCoins
                          ? `${effectivePrice} 🪙 (base ${priceCoins})`
                          : `${priceCoins} 🪙`}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="play-subcard rounded-3xl p-5 flex flex-col items-center justify-center gap-3 border border-white/12">
                  <AvatarComposer
                    avatarUrl={type === 'avatar' ? assetUrl : '/play/avatars/default-impacto.png'}
                    backgroundUrl={type === 'background' ? assetUrl : '/play/avatars/bg/blue_gradient.svg'}
                    borderUrl={type === 'border' ? assetUrl : null}
                    stickerUrls={type === 'sticker' && assetUrl ? [assetUrl] : []}
                    size="xl"
                    animate={false}
                    previewTransform={{
                      target: type,
                      zoom: imageTransform.zoom,
                      offsetX: imageTransform.offsetX,
                      offsetY: imageTransform.offsetY,
                    }}
                  />
                  <p className="text-[11px] text-slate-300 text-center leading-snug">
                    Simulação combinada com Capivara Clássica para conferir enquadramento e contraste.
                  </p>
                </div>
              )}

              {mode === 'edit' && initialItem && (
                <div className="play-subcard rounded-2xl p-3 text-[11px] text-slate-300 space-y-1">
                  <div className="flex items-center justify-between">
                    <span>ID do Catálogo:</span>
                    <code className="text-cyan-200 font-bold">{initialItem.id}</code>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Alunos que possuem:</span>
                    <strong className="text-white tabular-nums">{initialItem.owned_count}</strong>
                  </div>
                </div>
              )}
            </div>

            {/* Right 8 cols: Form Controls */}
            <div className="lg:col-span-8 space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="rounded-2xl bg-rose-500/20 border border-rose-400/50 px-4 py-2.5 text-xs font-bold text-rose-100"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="shop-item-name" className="text-xs font-bold text-slate-200 block">
                    Nome do Item <span aria-hidden="true" className="text-rose-400">*</span>
                  </label>
                  <input
                    id="shop-item-name"
                    type="text"
                    required
                    autoFocus
                    maxLength={60}
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="Ex: Capy Astronauta"
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm font-bold focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="shop-item-order" className="text-xs font-bold text-slate-200 block">
                    Ordem na Loja
                  </label>
                  <input
                    id="shop-item-order"
                    type="number"
                    min={-9999}
                    max={99999}
                    value={sortOrder}
                    onChange={e => setSortOrder(Math.round(Number(e.target.value) || 0))}
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm font-black tabular-nums focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="shop-item-desc" className="text-xs font-bold text-slate-200 block">
                  Descrição curta
                </label>
                <input
                  id="shop-item-desc"
                  type="text"
                  maxLength={180}
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="Ex: Explorando o conhecimento além das estrelas!"
                  className="w-full rounded-xl px-3.5 py-2.5 text-xs font-semibold focus:outline-none focus:border-cyan-400"
                />
              </div>

              {/* Category & Rarity Radio Fieldsets */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <fieldset className="space-y-2">
                  <legend className="text-xs font-bold text-slate-200">Categoria</legend>
                  <div className="grid grid-cols-2 gap-1.5">
                    {TYPE_OPTIONS.map(opt => {
                      const active = type === opt.id
                      return (
                        <label
                          key={opt.id}
                          className={cn(
                            'rounded-xl px-3 py-2 border text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors',
                            active
                              ? 'bg-violet-500/25 border-violet-400 text-white'
                              : 'bg-slate-950/70 border-white/12 text-slate-300 hover:border-white/25'
                          )}
                        >
                          <input
                            type="radio"
                            name="shop-item-type"
                            value={opt.id}
                            checked={active}
                            onChange={() => setType(opt.id)}
                            className="sr-only"
                          />
                          <span>{opt.emoji}</span>
                          <span>{opt.label}</span>
                        </label>
                      )
                    })}
                  </div>
                </fieldset>

                <fieldset className="space-y-2">
                  <legend className="text-xs font-bold text-slate-200">Raridade</legend>
                  <div className="grid grid-cols-2 gap-1.5">
                    {RARITY_OPTIONS.map(opt => {
                      const active = rarity === opt.id
                      return (
                        <label
                          key={opt.id}
                          className={cn(
                            'rounded-xl px-3 py-2 border text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors',
                            active
                              ? RARITY_META[opt.id].pillClass
                              : 'bg-slate-950/70 border-white/12 text-slate-300 hover:border-white/25'
                          )}
                        >
                          <input
                            type="radio"
                            name="shop-item-rarity"
                            value={opt.id}
                            checked={active}
                            onChange={() => setRarity(opt.id)}
                            className="sr-only"
                          />
                          <span>{opt.symbol}</span>
                          <span>{opt.label}</span>
                        </label>
                      )
                    })}
                  </div>
                </fieldset>
              </div>

              {/* Price & Flags */}
              <div className="play-subcard rounded-2xl p-4 space-y-3 border border-white/12">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Coins size={16} className="text-amber-300" />
                    <span className="text-xs font-black text-white">Preço Base em Moedas</span>
                  </div>

                  <label className="inline-flex items-center gap-2 cursor-pointer px-3 py-1.5 rounded-xl bg-slate-900/90 border border-white/15">
                    <input
                      type="checkbox"
                      checked={isFree}
                      onChange={e => {
                        const checked = e.target.checked
                        setIsFree(checked)
                        if (checked) setPriceCoins(0)
                        else if (priceCoins <= 0) setPriceCoins(120)
                      }}
                      className="w-4 h-4 accent-cyan-400 cursor-pointer"
                    />
                    <span className="text-xs font-black text-cyan-200">Item Gratuito (0 🪙)</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <label htmlFor="shop-item-price" className="sr-only">
                      Preço em moedas
                    </label>
                    <input
                      id="shop-item-price"
                      type="number"
                      min={0}
                      max={999999}
                      disabled={isFree}
                      value={isFree ? 0 : priceCoins}
                      onChange={e => {
                        const val = Math.max(0, Math.min(999999, Math.round(Number(e.target.value) || 0)))
                        setPriceCoins(val)
                        if (val === 0) setIsFree(true)
                      }}
                      className="w-36 rounded-xl px-3.5 py-2 text-sm font-black tabular-nums disabled:opacity-50"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-300">
                      🪙
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_PRICES.map(p => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          setPriceCoins(p)
                          setIsFree(p === 0)
                        }}
                        className={cn(
                          'px-2.5 py-1.5 rounded-lg text-[11px] font-black border cursor-pointer transition-colors tabular-nums',
                          (isFree && p === 0) || (!isFree && priceCoins === p)
                            ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                            : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                        )}
                      >
                        {p === 0 ? 'Grátis' : p}
                      </button>
                    ))}
                  </div>
                </div>

                {shopPriceAdjustPct !== 0 && !isFree && priceCoins > 0 && (
                  <p className="text-[11px] text-cyan-200 font-semibold">
                    Ajuste global ativo ({shopPriceAdjustPct > 0 ? `+${shopPriceAdjustPct}%` : `${shopPriceAdjustPct}%`}): os estudantes verão{' '}
                    <strong className="text-white">{effectivePrice} 🪙</strong> na loja.
                  </p>
                )}
              </div>

              {/* Image Source Selector */}
              <div className="play-subcard rounded-2xl p-4 space-y-3 border border-white/12">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black text-white flex items-center gap-1.5">
                    <ImagePlus size={15} className="text-violet-300" />
                    Arte / Imagem do Item
                  </span>

                  <div className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-950/90 border border-white/12 p-1">
                    <button
                      type="button"
                      onClick={() => setImageSourceTab('upload')}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-black inline-flex items-center gap-1 cursor-pointer',
                        imageSourceTab === 'upload' ? 'bg-violet-600 text-white' : 'text-slate-300 hover:text-white'
                      )}
                    >
                      <Upload size={12} /> Enviar Arquivo
                    </button>
                    <button
                      type="button"
                      onClick={() => setImageSourceTab('gallery')}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-black inline-flex items-center gap-1 cursor-pointer',
                        imageSourceTab === 'gallery' ? 'bg-violet-600 text-white' : 'text-slate-300 hover:text-white'
                      )}
                    >
                      <Images size={12} /> Galeria ({builtinAssets.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setImageSourceTab('url')}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-black inline-flex items-center gap-1 cursor-pointer',
                        imageSourceTab === 'url' ? 'bg-violet-600 text-white' : 'text-slate-300 hover:text-white'
                      )}
                    >
                      <Link2 size={12} /> URL
                    </button>
                  </div>
                </div>

                {imageSourceTab === 'upload' && (
                  <div className="space-y-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="sr-only"
                      id="shop-item-file-upload"
                      onChange={e => void handleFileUpload(e.target.files?.[0] || null)}
                    />
                    <label
                      htmlFor="shop-item-file-upload"
                      className={cn(
                        'flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-violet-400/40 bg-slate-950/50 hover:bg-slate-900/70 p-5 text-center cursor-pointer transition-colors',
                        uploading && 'opacity-60 pointer-events-none'
                      )}
                    >
                      {uploading ? (
                        <>
                          <Loader2 size={24} className="animate-spin text-violet-300" />
                          <span className="text-xs font-black text-violet-200">Enviando imagem...</span>
                        </>
                      ) : (
                        <>
                          <Upload size={22} className="text-violet-300" />
                          <span className="text-xs font-black text-white">
                            Clique para enviar uma imagem (PNG, WebP, JPG ou GIF)
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Recomendado: fundo transparente (PNG/WebP) para Capivaras, Bordas e Stickers.
                          </span>
                        </>
                      )}
                    </label>
                  </div>
                )}

                {imageSourceTab === 'gallery' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-300">Escolha uma arte pronta do acervo:</span>
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => setGalleryFilter('matching')}
                          className={cn(
                            'px-2 py-0.5 rounded-lg text-[10px] font-black cursor-pointer border',
                            galleryFilter === 'matching'
                              ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
                              : 'bg-white/5 border-white/10 text-slate-300'
                          )}
                        >
                          Da categoria
                        </button>
                        <button
                          type="button"
                          onClick={() => setGalleryFilter('all')}
                          className={cn(
                            'px-2 py-0.5 rounded-lg text-[10px] font-black cursor-pointer border',
                            galleryFilter === 'all'
                              ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
                              : 'bg-white/5 border-white/10 text-slate-300'
                          )}
                        >
                          Todas
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-44 overflow-y-auto pr-1">
                      {filteredGalleryAssets.map(asset => {
                        const selected = assetUrl === asset.url
                        return (
                          <button
                            key={asset.url}
                            type="button"
                            onClick={() => {
                              setAssetUrl(asset.url)
                              setImageTransform(DEFAULT_IMAGE_TRANSFORM)
                            }}
                            title={asset.label}
                            className={cn(
                              'relative aspect-square rounded-xl border p-1.5 bg-slate-950/80 flex items-center justify-center cursor-pointer transition-all overflow-hidden',
                              selected
                                ? 'border-cyan-400 ring-2 ring-cyan-400/40'
                                : 'border-white/12 hover:border-white/35'
                            )}
                          >
                            <img
                              src={bustLocalAsset(asset.url)}
                              alt={asset.label}
                              loading="lazy"
                              className="max-w-full max-h-full object-contain"
                            />
                            {selected && (
                              <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-cyan-400 text-slate-950 flex items-center justify-center">
                                <Check size={10} strokeWidth={3} />
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {imageSourceTab === 'url' && (
                  <div className="space-y-1.5">
                    <label htmlFor="shop-item-url" className="text-[11px] font-bold text-slate-300 block">
                      Caminho local (/play/...) ou URL pública (https://...)
                    </label>
                    <input
                      id="shop-item-url"
                      type="text"
                      required
                      value={assetUrl}
                      onChange={e => {
                        setAssetUrl(e.target.value)
                        setImageTransform(DEFAULT_IMAGE_TRANSFORM)
                      }}
                      placeholder="/play/avatars/3d/capy_gamer.png ou https://..."
                      className="w-full rounded-xl px-3.5 py-2 text-xs font-mono focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                )}

                <ShopImageAdjuster
                  src={resolvedPreviewSrc}
                  type={type}
                  transform={imageTransform}
                  onChange={setImageTransform}
                  disabled={saving || uploading || applyingAdjustment}
                />
              </div>

              {/* Visibility & Featured Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="play-subcard rounded-2xl p-3.5 border border-white/12 flex items-center justify-between gap-3 cursor-pointer">
                  <div className="space-y-0.5">
                    <div className="text-xs font-black text-white flex items-center gap-1.5">
                      {isActive ? <Eye size={14} className="text-emerald-300" /> : <EyeOff size={14} className="text-rose-300" />}
                      <span>Ativo na Loja</span>
                    </div>
                    <p className="text-[11px] text-slate-400">Visível para compra pelos estudantes.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={e => setIsActive(e.target.checked)}
                    className="w-4 h-4 accent-emerald-400 cursor-pointer"
                  />
                </label>

                <label className="play-subcard rounded-2xl p-3.5 border border-white/12 flex items-center justify-between gap-3 cursor-pointer">
                  <div className="space-y-0.5">
                    <div className="text-xs font-black text-white flex items-center gap-1.5">
                      <Sparkles size={14} className="text-amber-300" />
                      <span>Item em Destaque</span>
                    </div>
                    <p className="text-[11px] text-slate-400">Marca o item como destaque no catálogo.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={e => setIsFeatured(e.target.checked)}
                    className="w-4 h-4 accent-amber-400 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-5 sm:px-6 py-4 border-t border-white/10 bg-slate-950/60 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={saving || applyingAdjustment}
              className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || uploading || applyingAdjustment}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-pink-600 hover:brightness-110 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-lg"
            >
              {(saving || applyingAdjustment) && <Loader2 size={14} className="animate-spin" />}
              <span>
                {applyingAdjustment
                  ? 'Aplicando ajuste...'
                  : mode === 'edit'
                    ? 'Salvar Alterações do Item'
                    : 'Adicionar Item à Loja'}
              </span>
            </button>
          </div>
        </form>
      )}
    </dialog>
  )
}
